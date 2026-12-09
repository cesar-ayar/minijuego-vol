// Reglas puras y cliente resiliente de ranking para modo minijuego (API JSON con respaldo local)

/** Registro oficial de marcador: únicamente nombre, juego, puntaje e id técnico. */
export interface RankingEntry {
  id: string;
  nombre: string;
  juego: string;
  puntaje: number;
}

const LOCAL_STORAGE_KEY = 'pn3e_ranking_entries_v1';
const MAX_STORED_ENTRIES = 20;
const API_TIMEOUT_MS = 1800;

/** Normaliza y ordena una lista de puntajes de mayor a menor. */
export function sortRankingEntries(entries: readonly RankingEntry[]): RankingEntry[] {
  return [...entries]
    .filter(
      (entry) =>
        typeof entry.nombre === 'string' &&
        entry.nombre.trim().length > 0 &&
        typeof entry.juego === 'string' &&
        typeof entry.puntaje === 'number' &&
        Number.isFinite(entry.puntaje)
    )
    .map((entry) => ({
      id: entry.id || `${entry.nombre}-${entry.puntaje}`,
      nombre: sanitizeRankingName(entry.nombre),
      juego: entry.juego.trim() || 'Patrulla Invernal',
      puntaje: Math.max(0, Math.round(entry.puntaje)),
    }))
    .sort((a, b) => b.puntaje - a.puntaje)
    .slice(0, MAX_STORED_ENTRIES);
}

/** Limpia y acota el nombre del jugador antes de persistir en el ranking. */
export function sanitizeRankingName(rawName: string): string {
  const cleaned = rawName.replace(/\s+/g, ' ').trim();
  if (!cleaned) {
    return 'Cadete Navideño';
  }
  return cleaned.slice(0, 20);
}

/** Inserta un nuevo puntaje y devuelve la lista ordenada de mayor a menor. */
export function insertRankingEntry(
  entries: readonly RankingEntry[],
  payload: { nombre: string; juego: string; puntaje: number }
): { updated: RankingEntry[]; created: RankingEntry; rankPosition: number } {
  const created: RankingEntry = {
    id: `rk-${Date.now()}-${Math.floor(Math.random() * 9000 + 1000)}`,
    nombre: sanitizeRankingName(payload.nombre),
    juego: payload.juego.trim() || 'Patrulla Invernal',
    puntaje: Math.max(0, Math.round(payload.puntaje)),
  };
  const updated = sortRankingEntries([...entries, created]);
  const rankPosition = updated.findIndex((item) => item.id === created.id) + 1;
  return { updated, created, rankPosition };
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
        ? ((data as { entries: RankingEntry[] }).entries)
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
}): Promise<{ entries: RankingEntry[]; rankPosition: number; syncedToApi: boolean }> {
  const localCurrent = readLocalRanking();
  const { updated, created, rankPosition } = insertRankingEntry(localCurrent, payload);
  writeLocalRanking(updated);

  if (typeof fetch !== 'function') {
    return { entries: updated, rankPosition, syncedToApi: false };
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
      return { entries: updated, rankPosition, syncedToApi: false };
    }
    const data = (await res.json()) as unknown;
    const apiList = Array.isArray(data)
      ? (data as RankingEntry[])
      : Array.isArray((data as { entries?: unknown })?.entries)
        ? ((data as { entries: RankingEntry[] }).entries)
        : null;
    if (apiList) {
      const merged = writeLocalRanking(apiList);
      const pos =
        merged.findIndex(
          (item) => item.nombre === created.nombre && item.puntaje === created.puntaje
        ) + 1;
      return {
        entries: merged,
        rankPosition: pos > 0 ? pos : rankPosition,
        syncedToApi: true,
      };
    }
    return { entries: updated, rankPosition, syncedToApi: true };
  } catch {
    return { entries: updated, rankPosition, syncedToApi: false };
  } finally {
    if (timerId !== undefined) globalThis.clearTimeout(timerId);
  }
}
