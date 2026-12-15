// Almacén persistente en ranking.json con escritura atómica y sanitización estricta

import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import {
  DEFAULT_RANKING_GAME_NAME,
  filterRankingEntries,
  getRankingGameDisplayName,
  insertRankingEntry,
  sanitizeRankingName,
  sortRankingEntries,
  type RankingEntry,
} from '../src/rules/patrolRanking.ts';

/** Límite superior razonable para puntajes aceptados por la API. */
const MAX_ACCEPTED_SCORE = 10_000_000;

/** Error de validación tipado para rechazar cargas mal formadas con HTTP 400. */
export class RankingValidationError extends Error {
  public readonly statusCode = 400;

  constructor(message: string) {
    super(message);
    this.name = 'RankingValidationError';
  }
}

/** Resultado al insertar una nueva puntuación en `ranking.json`. */
export interface RankingInsertResult {
  created: RankingEntry;
  entries: RankingEntry[];
  rankPosition: number;
  gameRankPosition: number;
}

/**
 * Sanitiza un arreglo crudo leído desde `ranking.json`, conservando exclusivamente
 * `{ id, nombre, juego, puntaje }` y descartando cualquier campo extra.
 */
function sanitizeStoredEntries(raw: unknown): RankingEntry[] {
  if (!Array.isArray(raw)) return [];
  const cleaned: RankingEntry[] = [];

  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const record = item as Record<string, unknown>;
    if (typeof record.nombre !== 'string' || !record.nombre.trim()) continue;
    if (typeof record.puntaje !== 'number' || !Number.isFinite(record.puntaje)) continue;

    const rawGame =
      typeof record.juego === 'string' && record.juego.trim()
        ? record.juego
        : DEFAULT_RANKING_GAME_NAME;
    const rawId =
      typeof record.id === 'string' && record.id.trim()
        ? record.id.trim().slice(0, 64)
        : `rk-${crypto.randomUUID().slice(0, 12)}`;

    cleaned.push({
      id: rawId,
      nombre: sanitizeRankingName(record.nombre),
      juego: getRankingGameDisplayName(rawGame),
      puntaje: Math.min(MAX_ACCEPTED_SCORE, Math.max(0, Math.round(record.puntaje))),
    });
  }

  return sortRankingEntries(cleaned);
}

/**
 * Gestiona `ranking.json` garantizando:
 *  - Escrituras atómicas (archivo temporal en el mismo directorio + `rename`).
 *  - Cola serializada para evitar condiciones de carrera ante solicitudes simultáneas.
 *  - Almacenamiento exclusivo de `id`, `nombre`, `juego` y `puntaje`.
 */
export class RankingStore {
  public readonly filePath: string;
  private writeQueue: Promise<void> = Promise.resolve();

  constructor(filePath: string) {
    this.filePath = path.resolve(filePath);
  }

  /** Lee todas las entradas válidas de `ranking.json` ordenadas de mayor a menor puntaje. */
  public async readAll(): Promise<RankingEntry[]> {
    try {
      const raw = await fs.readFile(this.filePath, 'utf8');
      const parsed = JSON.parse(raw) as unknown;
      return sanitizeStoredEntries(parsed);
    } catch (error) {
      const code = (error as NodeJS.ErrnoException | undefined)?.code;
      if (code === 'ENOENT') {
        return [];
      }
      // Si el JSON se corrompió por un corte de energía previo, intenta respaldarlo y continuar
      await this.backupCorruptFile();
      return [];
    }
  }

  /** Consulta el ranking con filtro opcional por minijuego y tope opcional de resultados. */
  public async list(options: { juego?: string; limit?: number } = {}): Promise<RankingEntry[]> {
    const entries = await this.readAll();
    const filtered = options.juego ? filterRankingEntries(entries, options.juego) : entries;
    if (typeof options.limit === 'number' && Number.isFinite(options.limit) && options.limit > 0) {
      return filtered.slice(0, Math.floor(options.limit));
    }
    return filtered;
  }

  /** Valida, sanitiza y persiste atómicamente un nuevo puntaje en `ranking.json`. */
  public async addScore(payload: {
    nombre: unknown;
    juego: unknown;
    puntaje: unknown;
  }): Promise<RankingInsertResult> {
    if (typeof payload.nombre !== 'string' || !payload.nombre.trim()) {
      throw new RankingValidationError('El campo "nombre" es obligatorio.');
    }

    const numericScore =
      typeof payload.puntaje === 'number'
        ? payload.puntaje
        : typeof payload.puntaje === 'string' && payload.puntaje.trim()
          ? Number(payload.puntaje)
          : Number.NaN;

    if (!Number.isFinite(numericScore) || numericScore < 0 || numericScore > MAX_ACCEPTED_SCORE) {
      throw new RankingValidationError(
        `El campo "puntaje" debe ser un número finito entre 0 y ${MAX_ACCEPTED_SCORE}.`
      );
    }

    const gameInput =
      typeof payload.juego === 'string' && payload.juego.trim()
        ? payload.juego.trim()
        : DEFAULT_RANKING_GAME_NAME;

    const sanitizedPayload = {
      nombre: sanitizeRankingName(payload.nombre),
      juego: getRankingGameDisplayName(gameInput),
      puntaje: Math.round(numericScore),
    };

    // Encola la mutación para garantizar consistencia entre peticiones concurrentes
    let result!: RankingInsertResult;
    const operation = this.writeQueue.then(async () => {
      const current = await this.readAll();
      const inserted = insertRankingEntry(current, sanitizedPayload);
      // Garantiza que únicamente los 4 campos permitidos se escriban en disco
      const strictEntries: RankingEntry[] = inserted.updated.map((entry) => ({
        id: entry.id,
        nombre: entry.nombre,
        juego: entry.juego,
        puntaje: entry.puntaje,
      }));
      await this.writeAtomically(strictEntries);
      result = {
        created: {
          id: inserted.created.id,
          nombre: inserted.created.nombre,
          juego: inserted.created.juego,
          puntaje: inserted.created.puntaje,
        },
        entries: strictEntries,
        rankPosition: inserted.rankPosition,
        gameRankPosition: inserted.gameRankPosition,
      };
    });

    this.writeQueue = operation.catch(() => {
      // Mantiene la cola sana aunque una operación falle
    });

    await operation;
    return result;
  }

  /** Escribe el arreglo JSON mediante archivo temporal + `fs.rename` atómico en el mismo directorio. */
  private async writeAtomically(entries: readonly RankingEntry[]): Promise<void> {
    const dir = path.dirname(this.filePath);
    await fs.mkdir(dir, { recursive: true });

    const tmpFile = path.join(
      dir,
      `${path.basename(this.filePath)}.${process.pid}.${crypto.randomBytes(6).toString('hex')}.tmp`
    );
    const serialized = `${JSON.stringify(entries, null, 2)}\n`;

    try {
      await fs.writeFile(tmpFile, serialized, { encoding: 'utf8', mode: 0o644 });
      await fs.rename(tmpFile, this.filePath);
    } catch (error) {
      await fs.rm(tmpFile, { force: true }).catch(() => {});
      throw error;
    }
  }

  /** Respalda un `ranking.json` corrupto para diagnóstico sin detener el kiosco. */
  private async backupCorruptFile(): Promise<void> {
    try {
      const backupPath = `${this.filePath}.corrupt-${Date.now()}`;
      await fs.rename(this.filePath, backupPath);
    } catch {
      // Ignora si no se pudo renombrar
    }
  }
}
