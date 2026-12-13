// Reglas puras y cliente resiliente de ranking multi-juego para modo minijuego (API JSON con respaldo local)

import { MINIGAME_CATALOG, type MinigameId } from './minigameCatalog.ts';

/** Registro oficial de marcador: únicamente nombre, juego, puntaje e id técnico. */
export interface RankingEntry {
  id: string;
  nombre: string;
  juego: string;
  puntaje: number;
}

/** Filtro oficial de vista del ranking: global (`'all'`) o uno de los 4 minijuegos. */
export type RankingGameFilter = 'all' | MinigameId;

/** Metadatos de presentación y filtrado para cada pestaña del ranking multi-juego. */
export interface RankingFilterOption {
  id: RankingGameFilter;
  label: string;
  shortLabel: string;
  tag: string;
  accentColor: number;
  gameName?: string;
}

/** Opciones oficiales de filtro del ranking (global + los 4 minijuegos habilitados). */
export const RANKING_FILTER_OPTIONS: readonly RankingFilterOption[] = [
  {
    id: 'all',
    label: 'Todos los minijuegos',
    shortLabel: 'Todos',
    tag: '[TODO]',
    accentColor: 0xf2c14e,
  },
  {
    id: 'patrol',
    label: 'Patrulla Invernal',
    shortLabel: 'Patrulla',
    tag: '[PATR]',
    accentColor: 0xf2c14e,
    gameName: 'Patrulla Invernal',
  },
  {
    id: 'gifts',
    label: 'Taller Exprés de Regalos',
    shortLabel: 'Taller',
    tag: '[TALL]',
    accentColor: 0x45c4b0,
    gameName: 'Taller Exprés de Regalos',
  },
  {
    id: 'lanterns',
    label: 'Ruta de Faroles y Constelaciones',
    shortLabel: 'Faroles',
    tag: '[FARO]',
    accentColor: 0x6ea8fe,
    gameName: 'Ruta de Faroles y Constelaciones',
  },
  {
    id: 'snowball',
    label: 'Patrulla de Bolas de Nieve',
    shortLabel: 'Nieve',
    tag: '[NIEV]',
    accentColor: 0xe67e73,
    gameName: 'Patrulla de Bolas de Nieve',
  },
];

/** Nombre canónico por defecto cuando un registro llega sin campo `juego`. */
export const DEFAULT_RANKING_GAME_NAME = 'Patrulla Invernal';

const LOCAL_STORAGE_KEY = 'pn3e_ranking_entries_v1';
/** Máximo de registros conservados por minijuego para evitar que un juego desplace a los demás. */
export const MAX_STORED_ENTRIES_PER_GAME = 20;
/** Tope global de almacenamiento local (4 minijuegos × 20 entradas). */
export const MAX_STORED_ENTRIES = 80;
const API_TIMEOUT_MS = 1800;

/** Normaliza texto eliminando diacríticos y espacios redundantes para comparaciones estables. */
function normalizeGameKey(raw: string): string {
  return raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Resuelve el identificador oficial (`MinigameId`) a partir del nombre del campo `juego`
 * o de un identificador directo. Evalúa `snowball` antes que `patrol` porque ambos contienen "Patrulla".
 */
export function resolveRankingGameId(gameNameOrId: unknown): MinigameId | null {
  if (typeof gameNameOrId !== 'string') return null;
  const key = normalizeGameKey(gameNameOrId);
  if (!key) return null;

  // Coincidencia directa por id o título del catálogo oficial
  for (const spec of MINIGAME_CATALOG) {
    if (key === spec.id || key === normalizeGameKey(spec.title)) {
      return spec.id;
    }
  }

  // Coincidencia por palabras clave (shooter de nieve antes de patrulla invernal)
  if (key.includes('nieve') || key.includes('bola') || key.includes('shooter') || key === 'niev') {
    return 'snowball';
  }
  if (key.includes('taller') || key.includes('regalo') || key === 'tall') {
    return 'gifts';
  }
  if (key.includes('farol') || key.includes('constela') || key === 'faro') {
    return 'lanterns';
  }
  if (key.includes('patrulla') || key.includes('invernal') || key === 'patr') {
    return 'patrol';
  }
  return null;
}

/** Devuelve el nombre oficial legible del minijuego para encabezados y guardado en ranking. */
export function getRankingGameDisplayName(gameNameOrId: string): string {
  const resolvedId = resolveRankingGameId(gameNameOrId);
  if (resolvedId) {
    const option = RANKING_FILTER_OPTIONS.find((item) => item.id === resolvedId);
    if (option?.gameName) return option.gameName;
  }
  const cleaned = gameNameOrId.replace(/\s+/g, ' ').trim();
  return cleaned || DEFAULT_RANKING_GAME_NAME;
}

/** Devuelve la etiqueta corta (`[PATR]`, `[TALL]`, `[FARO]`, `[NIEV]`) para tablas compactas. */
export function formatRankingGameTag(gameNameOrId: string): string {
  const resolvedId = resolveRankingGameId(gameNameOrId);
  if (resolvedId) {
    const option = RANKING_FILTER_OPTIONS.find((item) => item.id === resolvedId);
    if (option) return option.tag;
  }
  const key = normalizeGameKey(gameNameOrId);
  if (key.includes('carta') || key.includes('clasif')) {
    return '[CART]';
  }
  return '[OTRO]';
}

/** Devuelve la opción de filtro correspondiente a un `RankingGameFilter`. */
export function getRankingFilterOption(filter: RankingGameFilter): RankingFilterOption {
  return (
    RANKING_FILTER_OPTIONS.find((option) => option.id === filter) ?? RANKING_FILTER_OPTIONS[0]
  );
}

/**
 * Normaliza y ordena una lista de puntajes de mayor a menor.
 * Conserva hasta `MAX_STORED_ENTRIES_PER_GAME` entradas por minijuego y un tope global de `MAX_STORED_ENTRIES`
 * para que ningún minijuego desplace los puntajes de los otros 3 al filtrar.
 */
export function sortRankingEntries(entries: readonly RankingEntry[]): RankingEntry[] {
  const sorted = [...entries]
    .filter(
      (entry) =>
        typeof entry.nombre === 'string' &&
        entry.nombre.trim().length > 0 &&
        typeof entry.juego === 'string' &&
        typeof entry.puntaje === 'number' &&
        Number.isFinite(entry.puntaje)
    )
    .map((entry) => ({
      id: entry.id || `${entry.nombre}-${entry.juego}-${entry.puntaje}`,
      nombre: sanitizeRankingName(entry.nombre),
      juego: entry.juego.trim() || DEFAULT_RANKING_GAME_NAME,
      puntaje: Math.max(0, Math.round(entry.puntaje)),
    }))
    .sort((a, b) => b.puntaje - a.puntaje);

  const perGameCount = new Map<string, number>();
  const balanced: RankingEntry[] = [];
  for (const entry of sorted) {
    const bucket = resolveRankingGameId(entry.juego) ?? normalizeGameKey(entry.juego);
    const count = perGameCount.get(bucket) ?? 0;
    if (count >= MAX_STORED_ENTRIES_PER_GAME) continue;
    perGameCount.set(bucket, count + 1);
    balanced.push(entry);
    if (balanced.length >= MAX_STORED_ENTRIES) break;
  }
  return balanced;
}

/**
 * Filtra y ordena el ranking por minijuego (`'all'`, `MinigameId` o nombre de juego).
 * Siempre devuelve las entradas ordenadas de mayor a menor `puntaje`.
 */
export function filterRankingEntries(
  entries: readonly RankingEntry[],
  filter: RankingGameFilter | string = 'all'
): RankingEntry[] {
  const sorted = sortRankingEntries(entries);
  const trimmedFilter = typeof filter === 'string' ? filter.trim() : '';
  if (!trimmedFilter || trimmedFilter === 'all') {
    return sorted;
  }

  const targetId = resolveRankingGameId(trimmedFilter);
  if (targetId) {
    return sorted.filter((entry) => resolveRankingGameId(entry.juego) === targetId);
  }

  const normalizedFilter = normalizeGameKey(trimmedFilter);
  return sorted.filter((entry) => normalizeGameKey(entry.juego) === normalizedFilter);
}

/** Opciones de formateo de filas monoespaciadas para el panel y modales de ranking. */
export interface FormatRankingRowsOptions {
  limit?: number;
  includeGameTag?: boolean;
  nameWidth?: number;
  scoreWidth?: number;
  scoreSuffix?: string;
}

/** Formatea filas monoespaciadas claras del ranking mostrando posición, nombre, juego opcional y puntaje. */
export function formatRankingRows(
  entries: readonly RankingEntry[],
  options: FormatRankingRowsOptions = {}
): string[] {
  const limit = Math.max(1, options.limit ?? 8);
  const includeGameTag = options.includeGameTag ?? true;
  const nameWidth = Math.max(6, options.nameWidth ?? (includeGameTag ? 11 : 16));
  const scoreWidth = Math.max(4, options.scoreWidth ?? 5);
  const scoreSuffix = options.scoreSuffix ?? '';

  return entries.slice(0, limit).map((entry, idx) => {
    const pos = String(idx + 1).padStart(2, ' ');
    const name = entry.nombre.slice(0, nameWidth).padEnd(nameWidth, ' ');
    const pts = String(entry.puntaje).padStart(scoreWidth, ' ');
    if (includeGameTag) {
      const tag = formatRankingGameTag(entry.juego);
      return `#${pos} ${name} ${tag} ${pts}${scoreSuffix}`;
    }
    return `#${pos} ${name}  ${pts}${scoreSuffix}`;
  });
}

/** Limpia y acota el nombre del jugador antes de persistir en el ranking. */
export function sanitizeRankingName(rawName: string): string {
  const cleaned = rawName.replace(/\s+/g, ' ').trim();
  if (!cleaned) {
    return 'Cadete Navideño';
  }
  return cleaned.slice(0, 20);
}

/** Inserta un nuevo puntaje y devuelve lista ordenada, posición global y posición dentro del juego. */
export function insertRankingEntry(
  entries: readonly RankingEntry[],
  payload: { nombre: string; juego: string; puntaje: number }
): {
  updated: RankingEntry[];
  created: RankingEntry;
  rankPosition: number;
  gameRankPosition: number;
} {
  const created: RankingEntry = {
    id: `rk-${Date.now()}-${Math.floor(Math.random() * 9000 + 1000)}`,
    nombre: sanitizeRankingName(payload.nombre),
    juego: payload.juego.trim() || DEFAULT_RANKING_GAME_NAME,
    puntaje: Math.max(0, Math.round(payload.puntaje)),
  };
  const updated = sortRankingEntries([...entries, created]);
  const rankPosition = updated.findIndex((item) => item.id === created.id) + 1;
  const sameGameEntries = filterRankingEntries(updated, created.juego);
  const gameRankPosition = sameGameEntries.findIndex((item) => item.id === created.id) + 1;
  return { updated, created, rankPosition, gameRankPosition };
}

/** Lee el respaldo local del ranking (seguro en entornos sin `localStorage`). */
export function readLocalRanking(): RankingEntry[] {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return [];
    const raw = window.localStorage.getItem(LOCAL_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? sortRankingEntries(parsed as RankingEntry[]) : [];
  } catch {
    return [];
  }
}

/** Guarda el respaldo local del ranking ordenando de mayor a menor puntaje. */
export function writeLocalRanking(entries: readonly RankingEntry[]): RankingEntry[] {
  const sorted = sortRankingEntries(entries);
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(sorted));
    }
  } catch {
    // Ignora cuotas de almacenamiento para nunca bloquear el kiosco
  }
  return sorted;
}

/** Consulta `GET /api/ranking` con timeout corto y respaldo local automático si la API no responde. */
export async function fetchRankingEntries(): Promise<RankingEntry[]> {
  const local = readLocalRanking();
  if (typeof fetch !== 'function') {
    return local;
  }

  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timerId = controller
    ? globalThis.setTimeout(() => controller.abort(), API_TIMEOUT_MS)
    : undefined;

  try {
    const res = await fetch('/api/ranking', {
      method: 'GET',
      headers: { Accept: 'application/json' },
      signal: controller?.signal,
    });
    if (!res.ok) return local;
    const data = (await res.json()) as unknown;
    const list = Array.isArray(data)
      ? (data as RankingEntry[])
      : Array.isArray((data as { entries?: unknown })?.entries)
        ? (data as { entries: RankingEntry[] }).entries
        : null;
    if (!list) return local;
    return writeLocalRanking(list);
  } catch {
    return local;
  } finally {
    if (timerId !== undefined) globalThis.clearTimeout(timerId);
  }
}

/** Envía `{ nombre, juego, puntaje }` a `POST /api/ranking` con respaldo local sin bloquear la UI. */
export async function submitRankingScore(payload: {
  nombre: string;
  juego: string;
  puntaje: number;
}): Promise<{
  entries: RankingEntry[];
  rankPosition: number;
  gameRankPosition: number;
  syncedToApi: boolean;
}> {
  const localCurrent = readLocalRanking();
  const { updated, created, rankPosition, gameRankPosition } = insertRankingEntry(
    localCurrent,
    payload
  );
  writeLocalRanking(updated);

  if (typeof fetch !== 'function') {
    return { entries: updated, rankPosition, gameRankPosition, syncedToApi: false };
  }

  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timerId = controller
    ? globalThis.setTimeout(() => controller.abort(), API_TIMEOUT_MS)
    : undefined;

  try {
    const res = await fetch('/api/ranking', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify({
        nombre: created.nombre,
        juego: created.juego,
        puntaje: created.puntaje,
      }),
      signal: controller?.signal,
    });
    if (!res.ok) {
      return { entries: updated, rankPosition, gameRankPosition, syncedToApi: false };
    }
    const data = (await res.json()) as unknown;
    const apiList = Array.isArray(data)
      ? (data as RankingEntry[])
      : Array.isArray((data as { entries?: unknown })?.entries)
        ? (data as { entries: RankingEntry[] }).entries
        : null;
    if (apiList) {
      const merged = writeLocalRanking(apiList);
      const pos =
        merged.findIndex(
          (item) =>
            item.nombre === created.nombre &&
            normalizeGameKey(item.juego) === normalizeGameKey(created.juego) &&
            item.puntaje === created.puntaje
        ) + 1;
      const sameGameMerged = filterRankingEntries(merged, created.juego);
      const gamePos =
        sameGameMerged.findIndex(
          (item) => item.nombre === created.nombre && item.puntaje === created.puntaje
        ) + 1;
      return {
        entries: merged,
        rankPosition: pos > 0 ? pos : rankPosition,
        gameRankPosition: gamePos > 0 ? gamePos : gameRankPosition,
        syncedToApi: true,
      };
    }
    return { entries: updated, rankPosition, gameRankPosition, syncedToApi: true };
  } catch {
    return { entries: updated, rankPosition, gameRankPosition, syncedToApi: false };
  } finally {
    if (timerId !== undefined) globalThis.clearTimeout(timerId);
  }
}
