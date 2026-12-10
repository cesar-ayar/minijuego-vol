// Reglas puras del minijuego Ruta de Faroles y Constelaciones (sin dependencias de Phaser)

/** Modalidad oficial del minijuego: historia (meta fija sin Game Over) o minijuego (3 vidas + ranking). */
export type LanternRouteMode = 'story' | 'minigame';

/** Origen desde el cual se lanza el minijuego. */
export type LanternRouteLaunchSource = 'letter' | 'minigames_panel' | 'showroom';

/** Fase activa dentro de cada sector nocturno: primero encender faroles, luego trazar la constelación. */
export type LanternRoutePhase = 'lanterns' | 'constellation';

/** Coordenada normalizada `[0..1]` de una estrella dentro del lienzo celeste. */
export interface NormalizedStarPoint {
  readonly nx: number;
  readonly ny: number;
}

/** Plantilla de una constelación navideña con forma reconocible y orden de trazo. */
export interface ConstellationTemplate {
  readonly id: string;
  readonly name: string;
  readonly subtitle: string;
  /** Nivel mínimo de dificultad donde aparece de forma prioritaria (`1` = 4 estrellas, `2` = 5, `3` = 6). */
  readonly difficultyTier: 1 | 2 | 3;
  readonly nodes: readonly NormalizedStarPoint[];
  /** Aristas de guía visual (incluye opcionalmente cierre decorativo al completar la figura). */
  readonly decorativeClosingEdge?: readonly [number, number];
}

/** Estado de un farol individual colocado a lo largo del sendero invernal. */
export interface TrailLanternState {
  index: number;
  /** Posición normalizada `[0..1]` a lo largo del sendero horizontal. */
  pathRatio: number;
  lit: boolean;
  hotkeyLabel: string;
}

/** Estado de una estrella numerada perteneciente a la constelación activa. */
export interface StarNodeState {
  index: number;
  /** Número visible para el jugador (`1..N`). */
  orderNumber: number;
  /** Coordenada normalizada `[0..1]` en X dentro del cielo jugable. */
  nx: number;
  /** Coordenada normalizada `[0..1]` en Y dentro del cielo jugable. */
  ny: number;
  lit: boolean;
}

/** Desafío de un sector nocturno: faroles del sendero + constelación en el cielo. */
export interface LanternSectorChallenge {
  sectorNumber: number;
  wave: number;
  template: ConstellationTemplate;
  /** Constelación Dorada especial cada 4 sectores (otorga puntaje doble). */
  isGolden: boolean;
  lanterns: TrailLanternState[];
  stars: StarNodeState[];
  phase: LanternRoutePhase;
  nextStarIndex: number;
  timeLimitSec: number;
  timeRemainingSec: number;
  mistakesOnSector: number;
}

/** Configuración efectiva de modalidad (Modo Historia vs Modo Minijuego). */
export interface LanternRouteModeRules {
  mode: LanternRouteMode;
  label: string;
  /** Meta de constelaciones/sectores a iluminar (`6` en historia, `null` ilimitado en minijuego). */
  targetSectors: number | null;
  /** Límite de 3 vidas en Modo Minijuego; desactivado en Modo Historia. */
  hasLifeLimit: boolean;
  /** En Modo Historia solo se registra tiempo y progreso, sin puntaje competitivo. */
  tracksTimeOnly: boolean;
  /** Habilita consulta y envío al ranking oficial. */
  rankingEnabled: boolean;
}

/** Perfil dinámico de dificultad por oleada/sector. */
export interface LanternWaveProfile {
  wave: number;
  lanternCount: 2 | 3 | 4;
  maxTier: 1 | 2 | 3;
  minTier: 1 | 2 | 3;
  sectorTimeLimitSec: number;
  basePoints: number;
  swiftBonusPoints: number;
  shootingStarIntervalSec: number;
}

/** Estado completo de una partida de Ruta de Faroles y Constelaciones. */
export interface LanternRouteState {
  modeRules: LanternRouteModeRules;
  score: number;
  lives: number;
  maxLives: number;
  combo: number;
  bestCombo: number;
  wave: number;
  sectorsCompleted: number;
  perfectSectors: number;
  swiftSectors: number;
  lanternsLitTotal: number;
  starsTracedTotal: number;
  shootingStarsCaught: number;
  mistakes: number;
  expiredSectors: number;
  elapsedSec: number;
  activeSector: LanternSectorChallenge;
  finished: boolean;
  finishReason: 'none' | 'goal_reached' | 'out_of_lives';
}

/** Resultado de encender un farol del sendero. */
export interface LanternIgniteOutcome {
  status: 'ignored' | 'lit';
  lanternIndex: number;
  allLanternsLit: boolean;
  pointsDelta: number;
}

/** Resultado de seleccionar o trazar una estrella de la constelación activa. */
export interface StarTraceOutcome {
  status: 'ignored' | 'star_lit' | 'wrong_star';
  starIndex: number;
  expectedStarIndex: number;
  constellationCompleted: boolean;
  pointsEarned: number;
  pointsDelta: number;
  timePenaltySec: number;
  multiplier: number;
  isPerfect: boolean;
  isSwift: boolean;
  isGolden: boolean;
  waveAdvanced: boolean;
  newWave: number;
  goalReached: boolean;
  completedTemplateName: string | null;
}

/** Resultado de atrapar una estrella fugaz de bonificación en el cielo nocturno. */
export interface ShootingStarBonusOutcome {
  collected: boolean;
  pointsEarned: number;
  multiplier: number;
  timeRestoredSec: number;
}

/** Resultado de avanzar el reloj del sector activo en un paso de simulación. */
export interface LanternTimerStepOutcome {
  sectorExpired: boolean;
  remainingLives: number;
  isGameOver: boolean;
  expiredSectorNumber: number | null;
}

/** Nombre oficial enviado al ranking JSON para este minijuego. */
export const LANTERN_ROUTE_GAME_NAME = 'Ruta de Faroles y Constelaciones';

/** Meta por defecto de constelaciones guiadas para completar el Modo Historia. */
export const LANTERN_STORY_TARGET_SECTORS = 6;

/** Vidas oficiales en Modo Minijuego (coherente con el resto del panel de ranking). */
export const LANTERN_ROUTE_MAX_LIVES = 3;

/** Multiplicador máximo por racha consecutiva de constelaciones limpias. */
export const LANTERN_MAX_COMBO_MULTIPLIER = 4;

/** Sectores completados requeridos para escalar a la siguiente oleada. */
export const LANTERN_SECTORS_PER_WAVE = 2;

/** Puntos por encender cada farol en Modo Minijuego. */
export const LANTERN_IGNITE_POINTS = 25;

/** Puntos por conectar cada estrella en orden en Modo Minijuego. */
export const STAR_TRACE_POINTS = 30;

/** Penalización de puntos por pulsar una estrella fuera de orden en Modo Minijuego. */
export const STAR_MISTAKE_PENALTY_POINTS = 20;

/** Penalización de reloj por estrella fuera de orden en Modo Minijuego. */
export const STAR_MISTAKE_TIME_PENALTY_SEC = 1.2;

/** Bono base de una estrella fugaz (se multiplica por la racha vigente). */
export const SHOOTING_STAR_BASE_POINTS = 100;

/** Tiempo recuperado al atrapar una estrella fugaz en Modo Minijuego. */
export const SHOOTING_STAR_TIME_BONUS_SEC = 2.0;

/** Catálogo oficial de 8 constelaciones navideñas con coordenadas normalizadas `[0..1]`. */
export const CONSTELLATION_TEMPLATES: readonly ConstellationTemplate[] = [
  {
    id: 'polar_star',
    name: 'Estrella Polar',
    subtitle: 'El faro del norte guía el camino hacia Santa',
    difficultyTier: 1,
    nodes: [
      { nx: 0.5, ny: 0.12 },
      { nx: 0.72, ny: 0.5 },
      { nx: 0.5, ny: 0.88 },
      { nx: 0.28, ny: 0.5 },
    ],
    decorativeClosingEdge: [3, 0],
  },
  {
    id: 'christmas_comet',
    name: 'Cometa Navideño',
    subtitle: 'Traza la estela brillante que cruza la noche',
    difficultyTier: 1,
    nodes: [
      { nx: 0.16, ny: 0.74 },
      { nx: 0.39, ny: 0.56 },
      { nx: 0.62, ny: 0.36 },
      { nx: 0.84, ny: 0.2 },
    ],
  },
  {
    id: 'santa_sleigh',
    name: 'Trineo de Santa',
    subtitle: 'Marca el trineo en las alturas invernales',
    difficultyTier: 2,
    nodes: [
      { nx: 0.16, ny: 0.62 },
      { nx: 0.34, ny: 0.78 },
      { nx: 0.62, ny: 0.76 },
      { nx: 0.82, ny: 0.52 },
      { nx: 0.68, ny: 0.28 },
    ],
  },
  {
    id: 'winter_pine',
    name: 'Pino Invernal',
    subtitle: 'Enciende el árbol estelar sobre las montañas',
    difficultyTier: 2,
    nodes: [
      { nx: 0.5, ny: 0.12 },
      { nx: 0.73, ny: 0.52 },
      { nx: 0.62, ny: 0.84 },
      { nx: 0.38, ny: 0.84 },
      { nx: 0.27, ny: 0.52 },
    ],
    decorativeClosingEdge: [4, 0],
  },
  {
    id: 'holiday_bell',
    name: 'Campana de Nochebuena',
    subtitle: 'Suena la señal luminosa del convoy navideño',
    difficultyTier: 2,
    nodes: [
      { nx: 0.5, ny: 0.14 },
      { nx: 0.68, ny: 0.42 },
      { nx: 0.78, ny: 0.8 },
      { nx: 0.22, ny: 0.8 },
      { nx: 0.32, ny: 0.42 },
    ],
    decorativeClosingEdge: [4, 0],
  },
  {
    id: 'north_compass',
    name: 'Brújula del Polo Norte',
    subtitle: 'Alinea el rumbo exacto hacia el Cuartel de Santa',
    difficultyTier: 3,
    nodes: [
      { nx: 0.5, ny: 0.1 },
      { nx: 0.64, ny: 0.38 },
      { nx: 0.86, ny: 0.52 },
      { nx: 0.5, ny: 0.88 },
      { nx: 0.14, ny: 0.52 },
      { nx: 0.36, ny: 0.38 },
    ],
    decorativeClosingEdge: [5, 0],
  },
  {
    id: 'candy_cane',
    name: 'Bastón de Caramelo',
    subtitle: 'Dibuja la curva dulce en el firmamento ártico',
    difficultyTier: 3,
    nodes: [
      { nx: 0.32, ny: 0.44 },
      { nx: 0.36, ny: 0.2 },
      { nx: 0.56, ny: 0.14 },
      { nx: 0.68, ny: 0.34 },
      { nx: 0.64, ny: 0.62 },
      { nx: 0.6, ny: 0.88 },
    ],
  },
  {
    id: 'winter_wreath',
    name: 'Corona Invernal',
    subtitle: 'Completa el círculo dorado de esperanza navideña',
    difficultyTier: 3,
    nodes: [
      { nx: 0.5, ny: 0.12 },
      { nx: 0.76, ny: 0.32 },
      { nx: 0.76, ny: 0.68 },
      { nx: 0.5, ny: 0.88 },
      { nx: 0.24, ny: 0.68 },
      { nx: 0.24, ny: 0.32 },
    ],
    decorativeClosingEdge: [5, 0],
  },
];

/**
 * Resuelve la modalidad efectiva según el origen de entrada:
 * - Carta navideña (`letter`) -> `'story'` (meta fija, sin Game Over punitivo).
 * - Panel de minijuegos (`minigames_panel` / `showroom`) -> `'minigame'` (3 vidas + ranking).
 */
export function resolveLanternRouteMode(options: {
  launchSource?: LanternRouteLaunchSource | null;
  explicitMode?: LanternRouteMode | null;
  hasChristmasLetter?: boolean;
}): LanternRouteMode {
  if (options.explicitMode === 'story' || options.explicitMode === 'minigame') {
    return options.explicitMode;
  }
  if (options.launchSource === 'letter') {
    return 'story';
  }
  if (options.launchSource === 'minigames_panel' || options.launchSource === 'showroom') {
    return 'minigame';
  }
  return options.hasChristmasLetter ? 'story' : 'minigame';
}

/** Devuelve las reglas efectivas para Modo Historia o Modo Minijuego. */
export function getLanternRouteModeRules(
  mode: LanternRouteMode,
  storyTargetSectors = LANTERN_STORY_TARGET_SECTORS
): LanternRouteModeRules {
  if (mode === 'story') {
    const safeTarget = Math.max(3, Math.min(20, Math.round(storyTargetSectors)));
    return {
      mode: 'story',
      label: 'MODO HISTORIA',
      targetSectors: safeTarget,
      hasLifeLimit: false,
      tracksTimeOnly: true,
      rankingEnabled: false,
    };
  }

  return {
    mode: 'minigame',
    label: 'MODO MINIJUEGO',
    targetSectors: null,
    hasLifeLimit: true,
    tracksTimeOnly: false,
    rankingEnabled: true,
  };
}

/** Calcula el perfil de dificultad progresiva por oleada a partir de los sectores completados. */
export function computeLanternWaveProfile(sectorsCompleted: number): LanternWaveProfile {
  const safeCompleted = Math.max(0, Math.floor(sectorsCompleted));
  const wave = 1 + Math.floor(safeCompleted / LANTERN_SECTORS_PER_WAVE);

  const lanternCount: 2 | 3 | 4 = wave === 1 ? 2 : wave <= 3 ? 3 : 4;
  const minTier: 1 | 2 | 3 = wave === 1 ? 1 : wave === 2 ? 2 : wave >= 4 ? 3 : 2;
  const maxTier: 1 | 2 | 3 = wave === 1 ? 1 : wave === 2 ? 2 : 3;

  // Reduce el margen de tiempo gradualmente preservando siempre un piso justo de 11.0 s
  const sectorTimeLimitSec = Number(Math.max(11.0, 22.0 - (wave - 1) * 1.45).toFixed(2));
  const basePoints = 120 + Math.min(180, (wave - 1) * 25);
  const swiftBonusPoints = 60;
  const shootingStarIntervalSec = Number(Math.max(5.5, 9.5 - (wave - 1) * 0.55).toFixed(2));

  return {
    wave,
    lanternCount,
    minTier,
    maxTier,
    sectorTimeLimitSec,
    basePoints,
    swiftBonusPoints,
    shootingStarIntervalSec,
  };
}

/** Devuelve el multiplicador de combo vigente (`x1` hasta `x4`). */
export function computeLanternComboMultiplier(combo: number): number {
  const safeCombo = Math.max(0, Math.floor(combo));
  return Math.min(LANTERN_MAX_COMBO_MULTIPLIER, 1 + Math.floor(safeCombo / 2));
}

/** Calcula el progreso normalizado `[0..1]` hacia la meta de constelaciones en Modo Historia. */
export function computeLanternStoryProgress(
  sectorsCompleted: number,
  targetSectors = LANTERN_STORY_TARGET_SECTORS
): number {
  if (targetSectors <= 0) return 0;
  return Math.max(0, Math.min(1, sectorsCompleted / targetSectors));
}

/** Elige una plantilla de constelación acorde a la oleada evitando repetir la inmediata anterior. */
function pickConstellationTemplate(
  wave: number,
  previousTemplateId: string | null,
  rng: () => number
): ConstellationTemplate {
  const profile = computeLanternWaveProfile((Math.max(1, wave) - 1) * LANTERN_SECTORS_PER_WAVE);
  let pool = CONSTELLATION_TEMPLATES.filter(
    (tpl) => tpl.difficultyTier >= profile.minTier && tpl.difficultyTier <= profile.maxTier
  );
  if (pool.length === 0) {
    pool = [...CONSTELLATION_TEMPLATES];
  }

  const nonRepeating =
    previousTemplateId && pool.length > 1
      ? pool.filter((tpl) => tpl.id !== previousTemplateId)
      : pool;

  const raw = rng();
  const normalized = Number.isFinite(raw) ? Math.max(0, Math.min(0.999999, Math.abs(raw % 1))) : 0;
  const idx = Math.floor(normalized * nonRepeating.length);
  return nonRepeating[idx] ?? pool[0];
}

/** Genera la lista de faroles uniformemente distribuidos a lo largo del sendero nevado. */
function buildTrailLanterns(count: 2 | 3 | 4): TrailLanternState[] {
  const presets: Record<2 | 3 | 4, readonly number[]> = {
    2: [0.3, 0.7],
    3: [0.22, 0.5, 0.78],
    4: [0.16, 0.39, 0.62, 0.85],
  };
  const ratios = presets[count];
  return ratios.map((pathRatio, index) => ({
    index,
    pathRatio,
    lit: false,
    hotkeyLabel: String(index + 1),
  }));
}

/** Construye un desafío completo de sector (faroles + constelación + reloj + estado dorado). */
export function createSectorChallenge(params: {
  sectorNumber: number;
  wave: number;
  previousTemplateId?: string | null;
  rng?: () => number;
}): LanternSectorChallenge {
  const rng = params.rng ?? Math.random;
  const safeSector = Math.max(1, Math.floor(params.sectorNumber));
  const safeWave = Math.max(1, Math.floor(params.wave));
  const profile = computeLanternWaveProfile((safeWave - 1) * LANTERN_SECTORS_PER_WAVE);
  const template = pickConstellationTemplate(safeWave, params.previousTemplateId ?? null, rng);
  const isGolden = safeSector % 4 === 0;
  // Las constelaciones doradas conceden 2 segundos adicionales para recompensar precisión
  const timeLimitSec = Number((profile.sectorTimeLimitSec + (isGolden ? 2.0 : 0)).toFixed(2));

  const lanterns = buildTrailLanterns(profile.lanternCount);
  const stars: StarNodeState[] = template.nodes.map((pt, index) => ({
    index,
    orderNumber: index + 1,
    nx: pt.nx,
    ny: pt.ny,
    lit: false,
  }));

  return {
    sectorNumber: safeSector,
    wave: safeWave,
    template,
    isGolden,
    lanterns,
    stars,
    phase: 'lanterns',
    nextStarIndex: 0,
    timeLimitSec,
    timeRemainingSec: timeLimitSec,
    mistakesOnSector: 0,
  };
}

/** Crea el estado inicial completo de una partida de Ruta de Faroles y Constelaciones. */
export function createLanternRouteState(options: {
  mode: LanternRouteMode;
  storyTargetSectors?: number;
  maxLives?: number;
  rng?: () => number;
}): LanternRouteState {
  const rng = options.rng ?? Math.random;
  const modeRules = getLanternRouteModeRules(options.mode, options.storyTargetSectors);
  const maxLives = Math.max(1, Math.floor(options.maxLives ?? LANTERN_ROUTE_MAX_LIVES));

  const firstSector = createSectorChallenge({
    sectorNumber: 1,
    wave: 1,
    previousTemplateId: null,
    rng,
  });

  return {
    modeRules,
    score: 0,
    lives: maxLives,
    maxLives,
    combo: 0,
    bestCombo: 0,
    wave: 1,
    sectorsCompleted: 0,
    perfectSectors: 0,
    swiftSectors: 0,
    lanternsLitTotal: 0,
    starsTracedTotal: 0,
    shootingStarsCaught: 0,
    mistakes: 0,
    expiredSectors: 0,
    elapsedSec: 0,
    activeSector: firstSector,
    finished: false,
    finishReason: 'none',
  };
}

/**
 * Enciende un farol del sendero durante la fase `'lanterns'`.
 * Al encender el último farol del sector, desbloquea automáticamente el trazo de la constelación.
 */
export function igniteTrailLantern(
  state: LanternRouteState,
  lanternIndex: number
): LanternIgniteOutcome {
  const sector = state.activeSector;
  if (
    state.finished ||
    sector.phase !== 'lanterns' ||
    lanternIndex < 0 ||
    lanternIndex >= sector.lanterns.length
  ) {
    return {
      status: 'ignored',
      lanternIndex,
      allLanternsLit: false,
      pointsDelta: 0,
    };
  }

  const lantern = sector.lanterns[lanternIndex];
  if (lantern.lit) {
    return {
      status: 'ignored',
      lanternIndex,
      allLanternsLit: false,
      pointsDelta: 0,
    };
  }

  lantern.lit = true;
  state.lanternsLitTotal += 1;

  let pointsDelta = 0;
  if (!state.modeRules.tracksTimeOnly) {
    pointsDelta = LANTERN_IGNITE_POINTS;
    state.score += pointsDelta;
  }

  const allLanternsLit = sector.lanterns.every((item) => item.lit);
  if (allLanternsLit) {
    sector.phase = 'constellation';
  }

  return {
    status: 'lit',
    lanternIndex,
    allLanternsLit,
    pointsDelta,
  };
}

/**
 * Traza/enciende una estrella de la constelación activa en orden (`0 -> 1 -> ... -> N-1`).
 * - Estrella esperada: ilumina el nodo, suma puntos y, si era la última, completa el sector.
 * - Estrella fuera de orden: rompe combo; en Modo Minijuego resta puntos/tiempo; en Historia no penaliza.
 */
export function traceConstellationStar(
  state: LanternRouteState,
  starIndex: number,
  rng: () => number = Math.random
): StarTraceOutcome {
  const sector = state.activeSector;
  const expectedStarIndex = sector.nextStarIndex;

  if (
    state.finished ||
    sector.phase !== 'constellation' ||
    starIndex < 0 ||
    starIndex >= sector.stars.length ||
    sector.stars[starIndex].lit
  ) {
    return {
      status: 'ignored',
      starIndex,
      expectedStarIndex,
      constellationCompleted: false,
      pointsEarned: 0,
      pointsDelta: 0,
      timePenaltySec: 0,
      multiplier: computeLanternComboMultiplier(state.combo),
      isPerfect: false,
      isSwift: false,
      isGolden: sector.isGolden,
      waveAdvanced: false,
      newWave: state.wave,
      goalReached: false,
      completedTemplateName: null,
    };
  }

  // Estrella fuera de secuencia
  if (starIndex !== expectedStarIndex) {
    state.mistakes += 1;
    sector.mistakesOnSector += 1;
    state.combo = 0;

    let pointsDelta = 0;
    let timePenaltySec = 0;

    if (!state.modeRules.tracksTimeOnly) {
      const before = state.score;
      state.score = Math.max(0, state.score - STAR_MISTAKE_PENALTY_POINTS);
      pointsDelta = -(before - state.score);
    }

    if (state.modeRules.hasLifeLimit) {
      const nextRemaining = Math.max(0.5, sector.timeRemainingSec - STAR_MISTAKE_TIME_PENALTY_SEC);
      timePenaltySec = Number((sector.timeRemainingSec - nextRemaining).toFixed(2));
      sector.timeRemainingSec = nextRemaining;
    }

    return {
      status: 'wrong_star',
      starIndex,
      expectedStarIndex,
      constellationCompleted: false,
      pointsEarned: 0,
      pointsDelta,
      timePenaltySec,
      multiplier: computeLanternComboMultiplier(state.combo),
      isPerfect: false,
      isSwift: false,
      isGolden: sector.isGolden,
      waveAdvanced: false,
      newWave: state.wave,
      goalReached: false,
      completedTemplateName: null,
    };
  }

  // Estrella correcta en secuencia
  sector.stars[starIndex].lit = true;
  sector.nextStarIndex += 1;
  state.starsTracedTotal += 1;

  let stepPoints = 0;
  if (!state.modeRules.tracksTimeOnly) {
    stepPoints = STAR_TRACE_POINTS;
    state.score += stepPoints;
  }

  const constellationCompleted = sector.nextStarIndex >= sector.stars.length;
  if (!constellationCompleted) {
    return {
      status: 'star_lit',
      starIndex,
      expectedStarIndex,
      constellationCompleted: false,
      pointsEarned: stepPoints,
      pointsDelta: stepPoints,
      timePenaltySec: 0,
      multiplier: computeLanternComboMultiplier(state.combo),
      isPerfect: false,
      isSwift: false,
      isGolden: sector.isGolden,
      waveAdvanced: false,
      newWave: state.wave,
      goalReached: false,
      completedTemplateName: null,
    };
  }

  // Constelación completa: aplica multiplicadores, avanza oleada o cierra el Modo Historia
  const completedTemplateName = sector.template.name;
  const isPerfect = sector.mistakesOnSector === 0;
  const isSwift = sector.timeRemainingSec >= sector.timeLimitSec * 0.45;
  const isGolden = sector.isGolden;

  state.sectorsCompleted += 1;
  if (isPerfect) {
    state.combo += 1;
    state.perfectSectors += 1;
  } else {
    state.combo = 1;
  }
  state.bestCombo = Math.max(state.bestCombo, state.combo);
  if (isSwift) {
    state.swiftSectors += 1;
  }

  const multiplier = computeLanternComboMultiplier(state.combo);
  const currentProfile = computeLanternWaveProfile(state.sectorsCompleted - 1);
  let completionBonus = 0;

  if (!state.modeRules.tracksTimeOnly) {
    const perfectBonus = isPerfect ? 40 : 0;
    const swiftBonus = isSwift ? currentProfile.swiftBonusPoints : 0;
    const goldenFactor = isGolden ? 2 : 1;
    completionBonus = (currentProfile.basePoints + perfectBonus + swiftBonus) * multiplier * goldenFactor;
    state.score += completionBonus;
  }

  const nextProfile = computeLanternWaveProfile(state.sectorsCompleted);
  const waveAdvanced = nextProfile.wave > state.wave;
  state.wave = nextProfile.wave;

  const targetSectors = state.modeRules.targetSectors;
  const goalReached = targetSectors !== null && state.sectorsCompleted >= targetSectors;
  if (goalReached) {
    state.finished = true;
    state.finishReason = 'goal_reached';
  } else {
    state.activeSector = createSectorChallenge({
      sectorNumber: sector.sectorNumber + 1,
      wave: state.wave,
      previousTemplateId: sector.template.id,
      rng,
    });
  }

  return {
    status: 'star_lit',
    starIndex,
    expectedStarIndex,
    constellationCompleted: true,
    pointsEarned: stepPoints + completionBonus,
    pointsDelta: stepPoints + completionBonus,
    timePenaltySec: 0,
    multiplier,
    isPerfect,
    isSwift,
    isGolden,
    waveAdvanced,
    newWave: state.wave,
    goalReached,
    completedTemplateName,
  };
}

/** Otorga recompensa al atrapar una estrella fugaz en el cielo nocturno. */
export function collectShootingStarBonus(state: LanternRouteState): ShootingStarBonusOutcome {
  if (state.finished) {
    return {
      collected: false,
      pointsEarned: 0,
      multiplier: computeLanternComboMultiplier(state.combo),
      timeRestoredSec: 0,
    };
  }

  state.shootingStarsCaught += 1;
  const multiplier = computeLanternComboMultiplier(state.combo);
  let pointsEarned = 0;
  let timeRestoredSec = 0;

  if (!state.modeRules.tracksTimeOnly) {
    pointsEarned = SHOOTING_STAR_BASE_POINTS * multiplier;
    state.score += pointsEarned;
  }

  if (state.modeRules.hasLifeLimit) {
    const sector = state.activeSector;
    const nextRemaining = Math.min(
      sector.timeLimitSec,
      sector.timeRemainingSec + SHOOTING_STAR_TIME_BONUS_SEC
    );
    timeRestoredSec = Number((nextRemaining - sector.timeRemainingSec).toFixed(2));
    sector.timeRemainingSec = nextRemaining;
  }

  return {
    collected: true,
    pointsEarned,
    multiplier,
    timeRestoredSec,
  };
}

/**
 * Avanza el tiempo del sector en `dt` segundos.
 * - Modo Historia: nunca expira ni descuenta vidas (sin Game Over punitivo).
 * - Modo Minijuego: al llegar a 0 descuenta 1 vida, rompe la racha y abre el siguiente sector hasta 0 vidas.
 */
export function stepLanternRouteTimer(
  state: LanternRouteState,
  dt: number,
  rng: () => number = Math.random
): LanternTimerStepOutcome {
  if (state.finished) {
    return {
      sectorExpired: false,
      remainingLives: state.lives,
      isGameOver: state.finishReason === 'out_of_lives',
      expiredSectorNumber: null,
    };
  }

  const safeDt = Math.max(0, Math.min(dt, 0.1));
  state.elapsedSec += safeDt;

  if (!state.modeRules.hasLifeLimit) {
    const floorSec = state.activeSector.timeLimitSec * 0.38;
    if (state.activeSector.timeRemainingSec > floorSec) {
      state.activeSector.timeRemainingSec = Math.max(
        floorSec,
        state.activeSector.timeRemainingSec - safeDt * 0.45
      );
    }
    return {
      sectorExpired: false,
      remainingLives: state.lives,
      isGameOver: false,
      expiredSectorNumber: null,
    };
  }

  state.activeSector.timeRemainingSec = Math.max(0, state.activeSector.timeRemainingSec - safeDt);
  if (state.activeSector.timeRemainingSec > 0) {
    return {
      sectorExpired: false,
      remainingLives: state.lives,
      isGameOver: false,
      expiredSectorNumber: null,
    };
  }

  // Sector expirado en Modo Minijuego: pierde 1 vida y rompe el combo
  const expiredSectorNumber = state.activeSector.sectorNumber;
  state.expiredSectors += 1;
  state.combo = 0;
  state.lives = Math.max(0, state.lives - 1);

  if (state.lives <= 0) {
    state.finished = true;
    state.finishReason = 'out_of_lives';
    return {
      sectorExpired: true,
      remainingLives: 0,
      isGameOver: true,
      expiredSectorNumber,
    };
  }

  state.activeSector = createSectorChallenge({
    sectorNumber: expiredSectorNumber + 1,
    wave: state.wave,
    previousTemplateId: state.activeSector.template.id,
    rng,
  });

  return {
    sectorExpired: true,
    remainingLives: state.lives,
    isGameOver: false,
    expiredSectorNumber,
  };
}
