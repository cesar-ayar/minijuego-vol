// Reglas puras del minijuego Patrulla de Bolas de Nieve (Shooter) sin dependencias de Phaser

import type { VehicleId } from '@/types/game';

/** Modalidad oficial del shooter: historia (meta fija sin Game Over) o minijuego (3 vidas + ranking). */
export type SnowballShooterMode = 'story' | 'minigame';

/** Origen desde el cual se lanza el minijuego. */
export type SnowballShooterLaunchSource = 'letter' | 'minigames_panel' | 'showroom';

/** Tipos de blancos navideños en el campo de tiro invernal. */
export type ShooterTargetKind =
  | 'ice_target'
  | 'snowman_drone'
  | 'ice_mound'
  | 'golden_balloon'
  | 'frost_orb';

/** Configuración efectiva de modalidad (Modo Historia vs Modo Minijuego). */
export interface SnowballShooterModeRules {
  mode: SnowballShooterMode;
  label: string;
  /** Meta de blancos derribados en Modo Historia (`24`), `null` ilimitado en Modo Minijuego. */
  targetEliminations: number | null;
  /** Límite de 3 vidas en Modo Minijuego; desactivado en Modo Historia. */
  hasLifeLimit: boolean;
  /** En Modo Historia solo se registra tiempo y progreso, sin puntaje competitivo. */
  tracksTimeOnly: boolean;
  /** Habilita consulta y envío al ranking oficial. */
  rankingEnabled: boolean;
}

/** Perfil táctico de disparo por vehículo seleccionado (Ocelot, Cheyenne o Humvee). */
export interface VehicleShooterProfile {
  vehicleId: VehicleId;
  weaponLabel: string;
  perkLabel: string;
  /** Enfriamiento entre disparos en segundos. */
  fireCooldownSec: number;
  /** Velocidad de viaje de cada bola de nieve en px/s. */
  projectileSpeedPx: number;
  /** Radio efectivo del proyectil en px (Ocelot tiene bolas más grandes). */
  projectileRadiusPx: number;
  /** Daño base por bola de nieve. */
  projectileDamage: number;
  /** Factor de bonificación por precisión/tiros aéreos (Humvee). */
  scoreBonusFactor: number;
}

/** Parámetros dinámicos de dificultad por oleada. */
export interface SnowballWaveProfile {
  wave: number;
  /** Intervalo medio de aparición de nuevos blancos en segundos. */
  spawnIntervalSec: number;
  /** Máximo de blancos simultáneos activos en pantalla. */
  maxActiveTargets: number;
  /** Multiplicador de velocidad horizontal de avance de blancos. */
  speedMultiplier: number;
  /** Probabilidad [0..1] de generar un muñeco de nieve travieso (2 HP). */
  snowmanChance: number;
  /** Probabilidad [0..1] de generar un montículo de hielo reforzado (3 HP). */
  moundChance: number;
  /** Probabilidad [0..1] de generar un globo regalo dorado de bonificación. */
  goldenChance: number;
}

/** Modelo lógico de un blanco activo en el campo de tiro (`1280×720`). */
export interface ShooterTargetModel {
  id: number;
  kind: ShooterTargetKind;
  x: number;
  y: number;
  baseY: number;
  vx: number;
  bobAmp: number;
  bobFreq: number;
  phase: number;
  radius: number;
  hp: number;
  maxHp: number;
  basePoints: number;
  /** Indica si cruzar la línea de defensa daña al convoy (falso para el globo dorado). */
  damagesConvoy: boolean;
  /** Temporizador interno para que los muñecos lancen bolas de escarcha interceptables. */
  throwCooldownSec: number;
}

/** Modelo lógico de una bola de nieve disparada por el jugador. */
export interface SnowballProjectileModel {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  damage: number;
  /** Marca si proviene de una Súper Ráfaga Navideña. */
  isSuper: boolean;
}

/** Estado completo de una partida de Patrulla de Bolas de Nieve. */
export interface SnowballShooterState {
  modeRules: SnowballShooterModeRules;
  vehicleProfile: VehicleShooterProfile;
  score: number;
  lives: number;
  maxLives: number;
  combo: number;
  bestCombo: number;
  wave: number;
  targetsEliminated: number;
  goldenHitCount: number;
  orbsIntercepted: number;
  shotsFired: number;
  shotsHit: number;
  convoyHitsTaken: number;
  /** Carga acumulada [0..100] para activar la Súper Ráfaga Navideña. */
  superCharge: number;
  superBurstsUsed: number;
  fireCooldownRemainingSec: number;
  spawnTimerSec: number;
  elapsedSec: number;
  nextEntityId: number;
  targets: ShooterTargetModel[];
  projectiles: SnowballProjectileModel[];
  finished: boolean;
  finishReason: 'none' | 'goal_reached' | 'out_of_lives';
}

/** Evento de impacto individual generado durante un paso de simulación. */
export interface ShooterHitEvent {
  targetId: number;
  kind: ShooterTargetKind;
  x: number;
  y: number;
  eliminated: boolean;
  pointsEarned: number;
  multiplier: number;
  remainingHp: number;
  maxHp: number;
}

/** Evento cuando un blanco o bola de escarcha cruza la línea del convoy. */
export interface ShooterBreachEvent {
  targetId: number;
  kind: ShooterTargetKind;
  x: number;
  y: number;
  damagedConvoy: boolean;
  remainingLives: number;
}

/** Resumen de eventos ocurridos al avanzar la simulación `dt` segundos. */
export interface SnowballStepOutcome {
  spawnedTargets: ShooterTargetModel[];
  hits: ShooterHitEvent[];
  breaches: ShooterBreachEvent[];
  missedProjectiles: number;
  waveAdvanced: boolean;
  newWave: number;
  goalReached: boolean;
  isGameOver: boolean;
}

/** Resultado de intentar disparar una bola de nieve hacia `(aimX, aimY)`. */
export interface FireSnowballOutcome {
  fired: boolean;
  projectile: SnowballProjectileModel | null;
}

/** Resultado de activar la Súper Ráfaga Navideña al tener 100% de carga. */
export interface SuperBurstOutcome {
  activated: boolean;
  projectiles: SnowballProjectileModel[];
}

/** Nombre oficial enviado al ranking JSON para este minijuego. */
export const SNOWBALL_SHOOTER_GAME_NAME = 'Patrulla de Bolas de Nieve';

/** Meta por defecto de blancos derribados para completar el Modo Historia. */
export const SNOWBALL_STORY_TARGET_ELIMINATIONS = 24;

/** Vidas oficiales en Modo Minijuego (coherente con el panel de ranking). */
export const SNOWBALL_SHOOTER_MAX_LIVES = 3;

/** Multiplicador máximo de puntaje por racha de aciertos consecutivos. */
export const SNOWBALL_MAX_COMBO_MULTIPLIER = 4;

/** Blancos derribados necesarios para escalar a la siguiente oleada. */
export const SNOWBALL_ELIMINATIONS_PER_WAVE = 8;

/** Carga máxima necesaria para disparar la Súper Ráfaga Navideña. */
export const SNOWBALL_SUPER_CHARGE_MAX = 100;

/** Coordenadas de la arena de tiro (`1280×720`). */
export const SHOOTER_ARENA = {
  DEFENSE_LINE_X: 332,
  SPAWN_X: 1318,
  MIN_TARGET_Y: 162,
  MAX_TARGET_Y: 598,
  GOLDEN_MIN_Y: 146,
  GOLDEN_MAX_Y: 256,
  DESPAWN_X: 1360,
  DESPAWN_TOP_Y: 40,
  DESPAWN_BOTTOM_Y: 700,
} as const;

/** Perfiles tácticos de disparo adaptados a cada vehículo jugable. */
export const VEHICLE_SHOOTER_PROFILES: Record<VehicleId, VehicleShooterProfile> = {
  ocelot: {
    vehicleId: 'ocelot',
    weaponLabel: 'Cañón Bola Blindada',
    perkLabel: 'Impacto amplio (+6 px de radio)',
    fireCooldownSec: 0.27,
    projectileSpeedPx: 980,
    projectileRadiusPx: 22,
    projectileDamage: 1,
    scoreBonusFactor: 1.0,
  },
  cheyenne: {
    vehicleId: 'cheyenne',
    weaponLabel: 'Lanzador Ráfaga Polar',
    perkLabel: 'Cadencia rápida en batea',
    fireCooldownSec: 0.19,
    projectileSpeedPx: 1120,
    projectileRadiusPx: 16,
    projectileDamage: 1,
    scoreBonusFactor: 1.0,
  },
  humvee: {
    vehicleId: 'humvee',
    weaponLabel: 'Torreta Precisión Ártica',
    perkLabel: '+15% puntos en blancos especiales',
    fireCooldownSec: 0.23,
    projectileSpeedPx: 1080,
    projectileRadiusPx: 18,
    projectileDamage: 1,
    scoreBonusFactor: 1.15,
  },
};

/** Devuelve el perfil de disparo para el vehículo elegido. */
export function getVehicleShooterProfile(vehicleId: VehicleId): VehicleShooterProfile {
  return VEHICLE_SHOOTER_PROFILES[vehicleId] ?? VEHICLE_SHOOTER_PROFILES.ocelot;
}

/**
 * Resuelve la modalidad efectiva según el origen de entrada:
 * - Carta navideña (`letter`) -> `'story'` (meta fija, sin Game Over punitivo).
 * - Panel de minijuegos (`minigames_panel` / `showroom`) -> `'minigame'` (3 vidas + ranking).
 */
export function resolveSnowballShooterMode(options: {
  launchSource?: SnowballShooterLaunchSource | null;
  explicitMode?: SnowballShooterMode | null;
  hasChristmasLetter?: boolean;
}): SnowballShooterMode {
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
export function getSnowballShooterModeRules(
  mode: SnowballShooterMode,
  storyTargetEliminations = SNOWBALL_STORY_TARGET_ELIMINATIONS
): SnowballShooterModeRules {
  if (mode === 'story') {
    const safeTarget = Math.max(8, Math.min(60, Math.round(storyTargetEliminations)));
    return {
      mode: 'story',
      label: 'MODO HISTORIA',
      targetEliminations: safeTarget,
      hasLifeLimit: false,
      tracksTimeOnly: true,
      rankingEnabled: false,
    };
  }

  return {
    mode: 'minigame',
    label: 'MODO MINIJUEGO',
    targetEliminations: null,
    hasLifeLimit: true,
    tracksTimeOnly: false,
    rankingEnabled: true,
  };
}

/** Calcula la dificultad progresiva por oleada a partir de los blancos derribados. */
export function computeSnowballWaveProfile(targetsEliminated: number): SnowballWaveProfile {
  const safeEliminated = Math.max(0, Math.floor(targetsEliminated));
  const wave = 1 + Math.floor(safeEliminated / SNOWBALL_ELIMINATIONS_PER_WAVE);

  // Acorta el intervalo de spawn con un piso justo y cómodo para kiosco
  const spawnIntervalSec = Number(Math.max(0.72, 1.62 - (wave - 1) * 0.13).toFixed(2));
  const maxActiveTargets = Math.min(9, 4 + Math.floor(wave * 0.8));
  const speedMultiplier = Number(Math.min(1.85, 1 + (wave - 1) * 0.11).toFixed(2));
  const snowmanChance = wave === 1 ? 0.16 : Math.min(0.36, 0.2 + (wave - 1) * 0.04);
  const moundChance = wave === 1 ? 0.0 : Math.min(0.24, 0.1 + (wave - 2) * 0.035);
  const goldenChance = 0.14;

  return {
    wave,
    spawnIntervalSec,
    maxActiveTargets,
    speedMultiplier,
    snowmanChance,
    moundChance,
    goldenChance,
  };
}

/** Devuelve el multiplicador de combo vigente (`x1` hasta `x4`). */
export function computeSnowballComboMultiplier(combo: number): number {
  const safeCombo = Math.max(0, Math.floor(combo));
  return Math.min(SNOWBALL_MAX_COMBO_MULTIPLIER, 1 + Math.floor(safeCombo / 3));
}

/** Calcula el porcentaje de precisión `[0..100]` del jugador. */
export function computeShooterAccuracyPercent(shotsHit: number, shotsFired: number): number {
  if (shotsFired <= 0) return 100;
  return Math.max(0, Math.min(100, Math.round((shotsHit / shotsFired) * 100)));
}

/** Calcula el progreso normalizado `[0..1]` hacia la meta de Modo Historia. */
export function computeSnowballStoryProgress(
  targetsEliminated: number,
  targetEliminations = SNOWBALL_STORY_TARGET_ELIMINATIONS
): number {
  if (targetEliminations <= 0) return 0;
  return Math.max(0, Math.min(1, targetsEliminated / targetEliminations));
}

/** Normaliza un valor aleatorio en `[0, 1)`. */
function nextUnitRandom(rng: () => number): number {
  const raw = rng();
  if (!Number.isFinite(raw)) return 0;
  return Math.max(0, Math.min(0.999999, Math.abs(raw % 1)));
}

/** Crea un nuevo blanco navideño configurado según la oleada vigente. */
export function createShooterTarget(params: {
  id: number;
  waveProfile: SnowballWaveProfile;
  forcedKind?: ShooterTargetKind;
  rng?: () => number;
}): ShooterTargetModel {
  const rng = params.rng ?? Math.random;
  const roll = nextUnitRandom(rng);
  const yRoll = nextUnitRandom(rng);
  const phaseRoll = nextUnitRandom(rng);

  let kind: ShooterTargetKind;
  if (params.forcedKind) {
    kind = params.forcedKind;
  } else if (roll < params.waveProfile.goldenChance) {
    kind = 'golden_balloon';
  } else if (roll < params.waveProfile.goldenChance + params.waveProfile.moundChance) {
    kind = 'ice_mound';
  } else if (
    roll <
    params.waveProfile.goldenChance +
      params.waveProfile.moundChance +
      params.waveProfile.snowmanChance
  ) {
    kind = 'snowman_drone';
  } else {
    kind = 'ice_target';
  }

  const speedMult = params.waveProfile.speedMultiplier;

  if (kind === 'golden_balloon') {
    const baseY =
      SHOOTER_ARENA.GOLDEN_MIN_Y +
      yRoll * (SHOOTER_ARENA.GOLDEN_MAX_Y - SHOOTER_ARENA.GOLDEN_MIN_Y);
    return {
      id: params.id,
      kind,
      x: SHOOTER_ARENA.SPAWN_X,
      y: baseY,
      baseY,
      vx: -(165 * speedMult),
      bobAmp: 24,
      bobFreq: 2.6,
      phase: phaseRoll * Math.PI * 2,
      radius: 34,
      hp: 1,
      maxHp: 1,
      basePoints: 300,
      damagesConvoy: false,
      throwCooldownSec: 999,
    };
  }

  if (kind === 'ice_mound') {
    // Los bloques de hielo avanzan en la zona baja/media como montículos pesados
    const baseY = 390 + yRoll * (SHOOTER_ARENA.MAX_TARGET_Y - 400);
    return {
      id: params.id,
      kind,
      x: SHOOTER_ARENA.SPAWN_X,
      y: baseY,
      baseY,
      vx: -(78 * speedMult),
      bobAmp: 4,
      bobFreq: 1.4,
      phase: phaseRoll * Math.PI * 2,
      radius: 46,
      hp: 3,
      maxHp: 3,
      basePoints: 220,
      damagesConvoy: true,
      throwCooldownSec: 999,
    };
  }

  if (kind === 'snowman_drone') {
    const baseY =
      SHOOTER_ARENA.MIN_TARGET_Y +
      50 +
      yRoll * (SHOOTER_ARENA.MAX_TARGET_Y - SHOOTER_ARENA.MIN_TARGET_Y - 90);
    return {
      id: params.id,
      kind,
      x: SHOOTER_ARENA.SPAWN_X,
      y: baseY,
      baseY,
      vx: -(102 * speedMult),
      bobAmp: 20,
      bobFreq: 2.1,
      phase: phaseRoll * Math.PI * 2,
      radius: 40,
      hp: 2,
      maxHp: 2,
      basePoints: 180,
      damagesConvoy: true,
      throwCooldownSec: Math.max(2.4, 3.8 - (params.waveProfile.wave - 1) * 0.2),
    };
  }

  if (kind === 'frost_orb') {
    const baseY =
      SHOOTER_ARENA.MIN_TARGET_Y +
      yRoll * (SHOOTER_ARENA.MAX_TARGET_Y - SHOOTER_ARENA.MIN_TARGET_Y);
    return {
      id: params.id,
      kind,
      x: SHOOTER_ARENA.SPAWN_X,
      y: baseY,
      baseY,
      vx: -(235 * speedMult),
      bobAmp: 12,
      bobFreq: 4.0,
      phase: phaseRoll * Math.PI * 2,
      radius: 24,
      hp: 1,
      maxHp: 1,
      basePoints: 85,
      damagesConvoy: true,
      throwCooldownSec: 999,
    };
  }

  // Diana de hielo estándar (`ice_target`)
  const baseY =
    SHOOTER_ARENA.MIN_TARGET_Y +
    yRoll * (SHOOTER_ARENA.MAX_TARGET_Y - SHOOTER_ARENA.MIN_TARGET_Y);
  return {
    id: params.id,
    kind: 'ice_target',
    x: SHOOTER_ARENA.SPAWN_X,
    y: baseY,
    baseY,
    vx: -(128 * speedMult),
    bobAmp: 18,
    bobFreq: 1.9,
    phase: phaseRoll * Math.PI * 2,
    radius: 36,
    hp: 1,
    maxHp: 1,
    basePoints: 100,
    damagesConvoy: true,
    throwCooldownSec: 999,
  };
}

/** Crea el estado inicial completo de una partida de Patrulla de Bolas de Nieve. */
export function createSnowballShooterState(options: {
  mode: SnowballShooterMode;
  vehicleId?: VehicleId;
  storyTargetEliminations?: number;
  maxLives?: number;
}): SnowballShooterState {
  const modeRules = getSnowballShooterModeRules(options.mode, options.storyTargetEliminations);
  const vehicleProfile = getVehicleShooterProfile(options.vehicleId ?? 'ocelot');
  const maxLives = Math.max(1, Math.floor(options.maxLives ?? SNOWBALL_SHOOTER_MAX_LIVES));

  return {
    modeRules,
    vehicleProfile,
    score: 0,
    lives: maxLives,
    maxLives,
    combo: 0,
    bestCombo: 0,
    wave: 1,
    targetsEliminated: 0,
    goldenHitCount: 0,
    orbsIntercepted: 0,
    shotsFired: 0,
    shotsHit: 0,
    convoyHitsTaken: 0,
    superCharge: 0,
    superBurstsUsed: 0,
    fireCooldownRemainingSec: 0,
    spawnTimerSec: 0.45,
    elapsedSec: 0,
    nextEntityId: 1,
    targets: [],
    projectiles: [],
    finished: false,
    finishReason: 'none',
  };
}

/**
 * Dispara una bola de nieve desde `(originX, originY)` dirigida hacia `(aimX, aimY)`.
 * Respeta el enfriamiento por vehículo y evita disparos hacia atrás del convoy.
 */
export function fireSnowball(
  state: SnowballShooterState,
  originX: number,
  originY: number,
  aimX: number,
  aimY: number
): FireSnowballOutcome {
  if (state.finished || state.fireCooldownRemainingSec > 0) {
    return { fired: false, projectile: null };
  }

  // Asegura que el proyectil avance siempre hacia el campo de tiro derecho
  const safeAimX = Math.max(originX + 60, aimX);
  const dx = safeAimX - originX;
  const dy = aimY - originY;
  const dist = Math.hypot(dx, dy) || 1;
  const speed = state.vehicleProfile.projectileSpeedPx;

  const projectile: SnowballProjectileModel = {
    id: state.nextEntityId++,
    x: originX,
    y: originY,
    vx: (dx / dist) * speed,
    vy: (dy / dist) * speed,
    radius: state.vehicleProfile.projectileRadiusPx,
    damage: state.vehicleProfile.projectileDamage,
    isSuper: false,
  };

  state.projectiles.push(projectile);
  state.shotsFired += 1;
  state.fireCooldownRemainingSec = state.vehicleProfile.fireCooldownSec;

  return { fired: true, projectile };
}

/**
 * Activa la Súper Ráfaga Navideña cuando `superCharge >= 100`:
 * lanza un abanico de 5 bolas reforzadas de 2 de daño dirigidas alrededor del punto de mira.
 */
export function triggerSuperSnowballBurst(
  state: SnowballShooterState,
  originX: number,
  originY: number,
  aimX: number,
  aimY: number
): SuperBurstOutcome {
  if (state.finished || state.superCharge < SNOWBALL_SUPER_CHARGE_MAX) {
    return { activated: false, projectiles: [] };
  }

  state.superCharge = 0;
  state.superBurstsUsed += 1;

  const safeAimX = Math.max(originX + 80, aimX);
  const baseAngle = Math.atan2(aimY - originY, safeAimX - originX);
  const spreadDeg = [-18, -9, 0, 9, 18];
  const speed = state.vehicleProfile.projectileSpeedPx * 1.12;
  const created: SnowballProjectileModel[] = [];

  for (const offsetDeg of spreadDeg) {
    const angle = baseAngle + (offsetDeg * Math.PI) / 180;
    const proj: SnowballProjectileModel = {
      id: state.nextEntityId++,
      x: originX,
      y: originY,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      radius: state.vehicleProfile.projectileRadiusPx + 6,
      damage: 2,
      isSuper: true,
    };
    state.projectiles.push(proj);
    created.push(proj);
  }

  state.shotsFired += created.length;
  return { activated: true, projectiles: created };
}

/**
 * Avanza la simulación completa del shooter en `dt` segundos:
 * enfriamiento, generación de oleadas, movimiento de proyectiles y blancos,
 * ataques de muñecos de nieve, colisiones circulares, combos, metas y vidas.
 */
export function stepSnowballShooter(
  state: SnowballShooterState,
  dt: number,
  rng: () => number = Math.random
): SnowballStepOutcome {
  const emptyOutcome: SnowballStepOutcome = {
    spawnedTargets: [],
    hits: [],
    breaches: [],
    missedProjectiles: 0,
    waveAdvanced: false,
    newWave: state.wave,
    goalReached: false,
    isGameOver: state.finished && state.finishReason === 'out_of_lives',
  };

  if (state.finished || !Number.isFinite(dt) || dt <= 0) {
    return emptyOutcome;
  }

  const safeDt = Math.min(0.1, dt);
  state.elapsedSec += safeDt;
  state.fireCooldownRemainingSec = Math.max(0, state.fireCooldownRemainingSec - safeDt);

  const spawnedTargets: ShooterTargetModel[] = [];
  const hits: ShooterHitEvent[] = [];
  const breaches: ShooterBreachEvent[] = [];
  let missedProjectiles = 0;

  // 1. Generación progresiva de blancos según perfil de oleada
  const waveProfile = computeSnowballWaveProfile(state.targetsEliminated);
  state.spawnTimerSec -= safeDt;
  if (state.spawnTimerSec <= 0 && state.targets.length < waveProfile.maxActiveTargets) {
    const created = createShooterTarget({
      id: state.nextEntityId++,
      waveProfile,
      rng,
    });
    state.targets.push(created);
    spawnedTargets.push(created);
    // Pequeña variación orgánica en el siguiente intervalo de spawn
    const jitter = 0.85 + nextUnitRandom(rng) * 0.3;
    state.spawnTimerSec = Number((waveProfile.spawnIntervalSec * jitter).toFixed(2));
  }

  // 2. Movimiento de blancos existentes y lanzamiento periódico de bolas de escarcha
  for (const target of state.targets) {
    target.x += target.vx * safeDt;
    target.phase += target.bobFreq * safeDt;
    const rawY = target.baseY + Math.sin(target.phase) * target.bobAmp;
    target.y = Math.max(
      SHOOTER_ARENA.GOLDEN_MIN_Y - 10,
      Math.min(SHOOTER_ARENA.MAX_TARGET_Y + 12, rawY)
    );

    // Los muñecos traviesos lanzan una bola de escarcha interceptable si están a buena distancia
    if (target.kind === 'snowman_drone' && target.x > 640 && target.x < 1180) {
      target.throwCooldownSec -= safeDt;
      if (target.throwCooldownSec <= 0 && state.targets.length < waveProfile.maxActiveTargets + 2) {
        const orb: ShooterTargetModel = {
          id: state.nextEntityId++,
          kind: 'frost_orb',
          x: target.x - 30,
          y: target.y - 6,
          baseY: target.y - 6,
          vx: -(245 * waveProfile.speedMultiplier),
          bobAmp: 10,
          bobFreq: 4.2,
          phase: 0,
          radius: 22,
          hp: 1,
          maxHp: 1,
          basePoints: 85,
          damagesConvoy: true,
          throwCooldownSec: 999,
        };
        state.targets.push(orb);
        spawnedTargets.push(orb);
        target.throwCooldownSec = Math.max(2.6, 4.0 - (waveProfile.wave - 1) * 0.22);
      }
    }
  }

  // 3. Movimiento de bolas de nieve y detección de colisiones proyectil -> blanco
  const survivingProjectiles: SnowballProjectileModel[] = [];
  for (const proj of state.projectiles) {
    proj.x += proj.vx * safeDt;
    proj.y += proj.vy * safeDt;

    // Descarta proyectiles que salieron del lienzo
    if (
      proj.x > SHOOTER_ARENA.DESPAWN_X ||
      proj.y < SHOOTER_ARENA.DESPAWN_TOP_Y ||
      proj.y > SHOOTER_ARENA.DESPAWN_BOTTOM_Y
    ) {
      if (!proj.isSuper) {
        missedProjectiles += 1;
      }
      continue;
    }

    // Busca el blanco vivo más cercano en contacto circular
    let hitTarget: ShooterTargetModel | null = null;
    for (const target of state.targets) {
      if (target.hp <= 0) continue;
      const dist = Math.hypot(proj.x - target.x, proj.y - target.y);
      if (dist <= proj.radius + target.radius) {
        hitTarget = target;
        break;
      }
    }

    if (!hitTarget) {
      survivingProjectiles.push(proj);
      continue;
    }

    // Aplica daño y registra acierto
    state.shotsHit += 1;
    hitTarget.hp = Math.max(0, hitTarget.hp - proj.damage);
    const eliminated = hitTarget.hp === 0;

    let pointsEarned = 0;
    let multiplier = computeSnowballComboMultiplier(state.combo);

    if (eliminated) {
      state.combo += 1;
      state.bestCombo = Math.max(state.bestCombo, state.combo);
      multiplier = computeSnowballComboMultiplier(state.combo);

      // Los globos dorados otorgan gran bonificación de carga; los demás suman carga estándar
      const chargeGain = hitTarget.kind === 'golden_balloon' ? 28 : 14;
      state.superCharge = Math.min(SNOWBALL_SUPER_CHARGE_MAX, state.superCharge + chargeGain);

      if (hitTarget.kind === 'golden_balloon') {
        state.goldenHitCount += 1;
      } else if (hitTarget.kind === 'frost_orb') {
        state.orbsIntercepted += 1;
      }

      // Todos los blancos derribados cuentan hacia el progreso de misión / oleadas
      state.targetsEliminated += 1;

      if (!state.modeRules.tracksTimeOnly) {
        const specialFactor =
          hitTarget.kind === 'golden_balloon' || hitTarget.kind === 'snowman_drone'
            ? state.vehicleProfile.scoreBonusFactor
            : 1.0;
        pointsEarned = Math.round(hitTarget.basePoints * multiplier * specialFactor);
        state.score += pointsEarned;
      }
    } else if (!state.modeRules.tracksTimeOnly) {
      // Pequeña recompensa por agrietar blancos reforzados
      pointsEarned = 25;
      state.score += pointsEarned;
      state.superCharge = Math.min(SNOWBALL_SUPER_CHARGE_MAX, state.superCharge + 6);
    }

    hits.push({
      targetId: hitTarget.id,
      kind: hitTarget.kind,
      x: hitTarget.x,
      y: hitTarget.y,
      eliminated,
      pointsEarned,
      multiplier,
      remainingHp: hitTarget.hp,
      maxHp: hitTarget.maxHp,
    });
  }
  state.projectiles = survivingProjectiles;

  // 4. Filtra blancos derribados y evalúa cruces de la línea de defensa del convoy
  const remainingTargets: ShooterTargetModel[] = [];
  for (const target of state.targets) {
    if (target.hp <= 0) {
      continue;
    }

    if (target.x <= SHOOTER_ARENA.DEFENSE_LINE_X) {
      let damagedConvoy = false;
      if (target.damagesConvoy) {
        damagedConvoy = true;
        state.convoyHitsTaken += 1;
        state.combo = 0;

        if (state.modeRules.hasLifeLimit) {
          state.lives = Math.max(0, state.lives - 1);
        }
      }

      breaches.push({
        targetId: target.id,
        kind: target.kind,
        x: target.x,
        y: target.y,
        damagedConvoy,
        remainingLives: state.lives,
      });
      continue;
    }

    remainingTargets.push(target);
  }
  state.targets = remainingTargets;

  // 5. Actualiza oleada y verifica cierre por meta (Historia) o fin de vidas (Minijuego)
  const nextWaveProfile = computeSnowballWaveProfile(state.targetsEliminated);
  const waveAdvanced = nextWaveProfile.wave > state.wave;
  state.wave = nextWaveProfile.wave;

  const targetGoal = state.modeRules.targetEliminations;
  const goalReached = targetGoal !== null && state.targetsEliminated >= targetGoal;
  const isGameOver = state.modeRules.hasLifeLimit && state.lives <= 0;

  if (goalReached) {
    state.finished = true;
    state.finishReason = 'goal_reached';
  } else if (isGameOver) {
    state.finished = true;
    state.finishReason = 'out_of_lives';
  }

  return {
    spawnedTargets,
    hits,
    breaches,
    missedProjectiles,
    waveAdvanced,
    newWave: state.wave,
    goalReached,
    isGameOver,
  };
}
