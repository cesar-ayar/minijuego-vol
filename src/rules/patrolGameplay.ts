// Reglas puras de física 2.5D (salto/vuelo en rampa), ritmo de torreta y obstáculos navideños (sin Phaser)

/** Tipos de elementos navideños en calzada (obstáculos y rampa de vuelo). */
export type PatrolHazardKind =
  | 'snowman'
  | 'gift_stack'
  | 'candy_barrier'
  | 'xmas_tree'
  | 'festive_ramp';

/** Especificación física y visual de cada obstáculo navideño o rampa. */
export interface PatrolHazardSpec {
  kind: PatrolHazardKind;
  label: string;
  isRamp: boolean;
  /** Semiancho horizontal efectivo en px para colisión/superposición. */
  halfWidth: number;
  /** Tolerancia vertical de carril (eje Y de suelo) en px. */
  laneTolerance: number;
  /** Altura mínima de vuelo (`airHeight`) para librar el obstáculo por arriba. */
  clearanceHeight: number;
  /** Puntos otorgados al librar el obstáculo o despegar en rampa. */
  bonusPoints: number;
  /** Puntos restados del marcador al chocar contra el obstáculo (`0` en rampas). */
  collisionPenalty: number;
}

/** Estado vertical 2.5D del vehículo (altura sobre la calzada, velocidad y turbo de vuelo). */
export interface VehicleAirState {
  /** Altura actual sobre la calzada en píxeles (`0` = ruedas en el suelo). */
  height: number;
  /** Velocidad vertical actual en px/s (positivo = subiendo). */
  velocity: number;
  /** Indica si el vuelo actual fue impulsado por una rampa navideña. */
  isRampFlight: boolean;
  /** Tiempo restante del búfer de salto en segundos (permite pulsar Espacio justo antes de aterrizar). */
  jumpBufferSec: number;
  /** Tiempo restante de turbo aéreo/velocidad extra tras despegar en una rampa. */
  rampBoostSec: number;
  /** Ángulo de cabeceo (pitch) del chasis en grados (+ = nariz arriba). */
  pitchDeg: number;
  /** Intensidad de compresión de suspensión al aterrizar [0..1], decae rápidamente. */
  landingSquash: number;
}

/** Resultado de un paso de simulación aérea del vehículo. */
export interface AirStepResult {
  /** `true` exactamente en el cuadro en que el vehículo aterriza. */
  justLanded: boolean;
  /** `true` si se disparó un salto normal desde el búfer al tocar suelo. */
  bufferedJumpTriggered: boolean;
  /** Magnitud del impacto al aterrizar [0..1] para partículas y sacudida. */
  impactStrength: number;
}

/** Entrada para calcular el movimiento rítmico de la torreta según el vehículo. */
export interface TurretRhythmInput {
  /** Reloj acumulado en segundos. */
  clockSec: number;
  /** Velocidad lineal de avance en px/s. */
  linearSpeed: number;
  /** Aceleración longitudinal aproximada (-1 frenando, 0 crucero, +1 acelerando). */
  throttleInput: number;
  /** Velocidad de cambio de carril vertical en px/s. */
  lateralVelocity: number;
  /** Estado aéreo 2.5D del vehículo (altura, velocidad vertical, aterrizaje). */
  airState: Readonly<VehicleAirState>;
  /** Ángulo base o barrido manual actual en grados. */
  manualOffsetDeg: number;
}

/** Salida cinemática de la torreta en coordenadas de pantalla (+ = horario, Y+ = abajo). */
export interface TurretRhythmOutput {
  /** Ángulo total deseado en grados (en espacio de pantalla). */
  screenAngleDeg: number;
  /** Desplazamiento vertical secundario por inercia/suspensión en px locales. */
  offsetY: number;
  /** Desplazamiento horizontal mínimo por inercia de aceleración/frenado en px locales. */
  offsetX: number;
}

/** Resultado de evaluar la interacción entre el vehículo y un obstáculo o rampa. */
export type HazardInteractionResult = 'none' | 'cleared' | 'hit' | 'ramp_launch';

/** Constantes físicas calibradas para sensación arcade navideña a 60 FPS. */
export const PATROL_AIR_PHYSICS = {
  /** Impulso vertical del salto manual (Espacio). */
  JUMP_VELOCITY: 520,
  /** Impulso vertical potente al subir a una rampa navideña (vuelo prolongado). */
  RAMP_LAUNCH_VELOCITY: 785,
  /** Gravedad estándar al subir o bajar (px/s²). */
  GRAVITY: 1320,
  /** Factor de gravedad reducida cerca del ápice para mayor tiempo suspendido («hang time»). */
  APEX_GRAVITY_FACTOR: 0.62,
  /** Umbral de velocidad vertical para considerar que el vehículo está en el ápice. */
  APEX_VELOCITY_THRESHOLD: 115,
  /** Gravedad reducida adicional durante vuelo de rampa para planeo cinematográfico. */
  RAMP_GLIDE_GRAVITY_FACTOR: 0.84,
  /** Ventana de búfer de salto antes de aterrizar (segundos). */
  JUMP_BUFFER_WINDOW_SEC: 0.14,
  /** Duración del turbo de velocidad al despegar en rampa (segundos). */
  RAMP_BOOST_DURATION_SEC: 1.45,
  /** Altura máxima para poder activar una rampa (evita reactivarla volando muy alto). */
  RAMP_ENGAGE_MAX_HEIGHT: 34,
} as const;

/** Catálogo oficial de obstáculos navideños y rampa de vuelo para `PatrolMissionScene`. */
export const PATROL_HAZARD_SPECS: Record<PatrolHazardKind, PatrolHazardSpec> = {
  snowman: {
    kind: 'snowman',
    label: 'Muñeco de Nieve',
    isRamp: false,
    halfWidth: 34,
    laneTolerance: 30,
    clearanceHeight: 54,
    bonusPoints: 100,
    collisionPenalty: 60,
  },
  gift_stack: {
    kind: 'gift_stack',
    label: 'Pila de Regalos',
    isRamp: false,
    halfWidth: 40,
    laneTolerance: 30,
    clearanceHeight: 48,
    bonusPoints: 100,
    collisionPenalty: 75,
  },
  candy_barrier: {
    kind: 'candy_barrier',
    label: 'Barrera Navideña',
    isRamp: false,
    halfWidth: 48,
    laneTolerance: 32,
    clearanceHeight: 44,
    bonusPoints: 120,
    collisionPenalty: 80,
  },
  xmas_tree: {
    kind: 'xmas_tree',
    label: 'Pino Festivo',
    isRamp: false,
    halfWidth: 36,
    laneTolerance: 30,
    clearanceHeight: 62,
    bonusPoints: 130,
    collisionPenalty: 90,
  },
  festive_ramp: {
    kind: 'festive_ramp',
    label: 'Rampa de Vuelo',
    isRamp: true,
    halfWidth: 58,
    laneTolerance: 36,
    clearanceHeight: 0,
    bonusPoints: 250,
    collisionPenalty: 0,
  },
};

/** Vidas iniciales del jugador en el modo de ranking (sin experiencia de carta previa). */
export const RANKING_MAX_LIVES = 3;

/** Metros recorridos necesarios para otorgar +5 puntos continuos de patrulla. */
export const PATROL_DISTANCE_POINTS_STEP_METERS = 25;

/** Metros entre cada escalón de aumento de velocidad anunciado en pantalla. */
export const SPEED_TIER_STEP_METERS = 500;

/** Perfil dinámico de velocidad calculado según la distancia recorrida. */
export interface ProgressiveSpeedProfile {
  /** Velocidad crucero objetivo (px/s) que incrementa de forma continua con la distancia. */
  cruiseSpeed: number;
  /** Velocidad máxima alcanzable acelerando (px/s). */
  maxSpeed: number;
  /** Velocidad mínima al frenar (px/s). */
  minSpeed: number;
  /** Nivel discreto de ritmo (1, 2, 3...) cada 500 m. */
  tier: number;
  /** Distancia sugerida mínima/máxima entre obstáculos (px) para mantener tiempo de reacción justo. */
  spawnGapMinPx: number;
  spawnGapMaxPx: number;
}

/**
 * Determina si aplican las 3 vidas de ranking:
 * si el jugador completó previamente la carta de Navidad, no hay límite de vidas (`false`);
 * en caso contrario (ruta exprés sin carta o acceso directo a ranking), aplican 3 vidas (`true`).
 */
export function resolveLivesEnabledFromSession(options: {
  hasChristmasLetter: boolean;
  explicitRankingMode?: boolean;
}): boolean {
  if (options.hasChristmasLetter) {
    return false;
  }
  return options.explicitRankingMode ?? true;
}

/**
 * Calcula el perfil de velocidad progresiva conforme avanza la distancia de patrulla.
 * Aumenta suavemente hasta un tope seguro para conservar control y legibilidad a 60 FPS.
 */
export function computeProgressiveSpeedProfile(
  distanceMeters: number,
  isRampBoost = false
): ProgressiveSpeedProfile {
  const safeDist = Math.max(0, distanceMeters);
  // Incremento continuo de velocidad: +68 px/s cada 1,000 m hasta tope de +230 px/s
  const speedBonus = Math.min(230, safeDist * 0.068);
  const boostExtra = isRampBoost ? 160 : 0;

  const baseCruise = 210 + speedBonus;
  const cruiseSpeed = baseCruise + boostExtra;
  const maxSpeed = 420 + speedBonus + (isRampBoost ? 85 : 0);
  const minSpeed = 75 + speedBonus * 0.35;
  const tier = 1 + Math.floor(safeDist / SPEED_TIER_STEP_METERS);

  // Escala el espaciado entre obstáculos con la velocidad para mantener ventana de reacción justa
  const speedFactor = baseCruise / 210;
  const spawnGapMinPx = Math.round(450 * (0.65 + speedFactor * 0.35));
  const spawnGapMaxPx = Math.round(630 * (0.65 + speedFactor * 0.35));

  return {
    cruiseSpeed,
    maxSpeed,
    minSpeed,
    tier,
    spawnGapMinPx,
    spawnGapMaxPx,
  };
}

/** Estado de marcador y vidas del jugador durante la patrulla. */
export interface PatrolScoreState {
  score: number;
  lives: number;
  maxLives: number;
  rankingMode: boolean;
  collisions: number;
}

/** Resultado al aplicar un choque contra un obstáculo navideño. */
export interface ObstacleCollisionOutcome {
  /** Penalización nominal del obstáculo (px/puntos a mostrar en el aviso). */
  penaltyPoints: number;
  /** Puntos efectivamente descontados del marcador (limitado a no bajar de 0). */
  actualPointsLost: number;
  /** Vidas restantes tras el impacto. */
  remainingLives: number;
  /** `true` cuando el modo ranking agota todas las vidas (`remainingLives === 0`). */
  isGameOver: boolean;
}

/** Crea el estado inicial de puntaje y 3 vidas para modo ranking (o sin límite de vidas si se desactiva). */
export function createPatrolScoreState(
  rankingMode = true,
  maxLives = RANKING_MAX_LIVES
): PatrolScoreState {
  const safeMax = Math.max(1, Math.floor(maxLives));
  return {
    score: 0,
    lives: safeMax,
    maxLives: safeMax,
    rankingMode,
    collisions: 0,
  };
}

/** Suma puntos positivos al marcador de patrulla y retorna el puntaje actualizado. */
export function addPatrolPoints(state: PatrolScoreState, points: number): number {
  if (points > 0) {
    state.score += Math.round(points);
  }
  return state.score;
}

/**
 * Aplica un choque contra obstáculo: siempre resta puntos del marcador (mínimo 0)
 * y, en modo ranking, descuenta 1 vida hasta activar fin de partida en 0 vidas.
 */
export function applyObstacleCollision(
  state: PatrolScoreState,
  penaltyPoints: number
): ObstacleCollisionOutcome {
  const safePenalty = Math.max(0, Math.round(penaltyPoints));
  const beforeScore = state.score;
  state.score = Math.max(0, state.score - safePenalty);
  state.collisions += 1;

  if (state.rankingMode) {
    state.lives = Math.max(0, state.lives - 1);
  }

  return {
    penaltyPoints: safePenalty,
    actualPointsLost: beforeScore - state.score,
    remainingLives: state.lives,
    isGameOver: state.rankingMode && state.lives <= 0,
  };
}

/** Formatea las vidas actuales como corazones llenos/vacíos para el HUD. */
export function formatLivesHearts(lives: number, maxLives = RANKING_MAX_LIVES): string {
  const clampedMax = Math.max(1, Math.floor(maxLives));
  const clampedLives = Math.max(0, Math.min(clampedMax, Math.floor(lives)));
  const icons: string[] = [];
  for (let i = 0; i < clampedMax; i++) {
    icons.push(i < clampedLives ? '♥' : '♡');
  }
  return icons.join(' ');
}

/** Carriles de suelo (coordenada Y del vehículo en calzada nevada) calibrados para 1280×720. */
export const PATROL_LANE_Y = [498, 538, 578] as const;

/** Modalidad oficial de ejecución de la patrulla: historia o minijuego. */
export type PatrolGameMode = 'story' | 'minigame';

/** Origen de lanzamiento utilizado para determinar el modo de juego. */
export type PatrolLaunchSource = 'letter' | 'minigames_panel' | 'showroom';

/** Configuración derivada para cada modalidad de juego. */
export interface PatrolModeRules {
  mode: PatrolGameMode;
  label: string;
  /** Meta de distancia en metros (`3000` en historia, `null` ilimitado en minijuego). */
  targetDistanceMeters: number | null;
  /** Indica si existe límite de vidas (3 vidas en minijuego, sin límite en historia). */
  hasLifeLimit: boolean;
  /** En modo historia solo se cronometra el tiempo sin puntaje ni ranking. */
  tracksTimeOnly: boolean;
  /** Habilita guardado y consulta de ranking (solo en modo minijuego). */
  rankingEnabled: boolean;
}

/** Meta oficial de distancia para finalizar el modo historia (metros). */
export const STORY_TARGET_DISTANCE_METERS = 3000;

/** Alias mantenido por compatibilidad para la meta de 3,000 metros. */
export const KIOSK_TARGET_DISTANCE_METERS = STORY_TARGET_DISTANCE_METERS;

/** Tiempo de relevo automático en la pantalla de cierre del kiosco (segundos). */
export const KIOSK_FINISH_AUTO_RETURN_SEC = 18;

/**
 * Resuelve el modo de juego según el origen de entrada:
 * - Desde la carta navideña (`letter`) -> `'story'` (modo historia).
 * - Desde el panel de minijuegos (`minigames_panel` / `showroom`) -> `'minigame'` (modo minijuego).
 */
export function resolvePatrolGameMode(options: {
  launchSource?: PatrolLaunchSource | null;
  explicitMode?: PatrolGameMode | null;
  hasChristmasLetter?: boolean;
}): PatrolGameMode {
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

/** Devuelve las reglas efectivas de meta, vidas, tiempo y ranking para el modo elegido. */
export function getPatrolModeRules(mode: PatrolGameMode): PatrolModeRules {
  if (mode === 'story') {
    return {
      mode: 'story',
      label: 'MODO HISTORIA',
      targetDistanceMeters: STORY_TARGET_DISTANCE_METERS,
      hasLifeLimit: false,
      tracksTimeOnly: true,
      rankingEnabled: false,
    };
  }
  return {
    mode: 'minigame',
    label: 'MODO MINIJUEGO',
    targetDistanceMeters: null,
    hasLifeLimit: true,
    tracksTimeOnly: false,
    rankingEnabled: true,
  };
}

/** Formatea segundos transcurridos como `MM:SS.d` para cronómetro de modo historia. */
export function formatElapsedTime(elapsedSec: number): string {
  const safe = Math.max(0, elapsedSec);
  const totalTenths = Math.floor(safe * 10);
  const tenths = totalTenths % 10;
  const totalSec = Math.floor(totalTenths / 10);
  const secs = totalSec % 60;
  const mins = Math.floor(totalSec / 60);
  const mm = String(mins).padStart(2, '0');
  const ss = String(secs).padStart(2, '0');
  return `${mm}:${ss}.${tenths}`;
}

/** Evalúa si la corrida en modo historia alcanzó la meta de distancia (3000 m por defecto). */
export function isKioskGoalReached(
  distanceMeters: number,
  storyGoalActive: boolean,
  targetMeters = STORY_TARGET_DISTANCE_METERS
): boolean {
  if (!storyGoalActive || targetMeters <= 0) {
    return false;
  }
  return distanceMeters >= targetMeters;
}

/** Calcula el avance normalizado [0..1] hacia la meta de distancia del kiosco. */
export function computeKioskProgress(
  distanceMeters: number,
  targetMeters = KIOSK_TARGET_DISTANCE_METERS
): number {
  if (targetMeters <= 0) return 0;
  return Math.max(0, Math.min(1, distanceMeters / targetMeters));
}

/** Genera un folio navideño legible de comprobante (`PN3E-2026-XXXX`). */
export function createMissionFolio(seedValue = Math.random()): string {
  const normalized = Math.abs(seedValue) % 1;
  const code = Math.floor(1000 + normalized * 9000);
  return `PN3E-2026-${code}`;
}

/** Crea un estado aéreo inicial en tierra firme. */
export function createVehicleAirState(): VehicleAirState {
  return {
    height: 0,
    velocity: 0,
    isRampFlight: false,
    jumpBufferSec: 0,
    rampBoostSec: 0,
    pitchDeg: 0,
    landingSquash: 0,
  };
}

/** Registra una petición de salto (se ejecuta de inmediato si está en suelo o se guarda en búfer). */
export function requestVehicleJump(state: VehicleAirState): boolean {
  if (state.height <= 0.5) {
    state.height = 0;
    state.velocity = PATROL_AIR_PHYSICS.JUMP_VELOCITY;
    state.isRampFlight = false;
    state.jumpBufferSec = 0;
    state.landingSquash = 0;
    return true;
  }
  state.jumpBufferSec = PATROL_AIR_PHYSICS.JUMP_BUFFER_WINDOW_SEC;
  return false;
}

/** Dispara el despegue cinematográfico al pasar sobre una rampa navideña. */
export function triggerRampFlight(state: VehicleAirState): boolean {
  if (state.height > PATROL_AIR_PHYSICS.RAMP_ENGAGE_MAX_HEIGHT) {
    return false;
  }
  state.height = Math.max(state.height, 8);
  state.velocity = PATROL_AIR_PHYSICS.RAMP_LAUNCH_VELOCITY;
  state.isRampFlight = true;
  state.jumpBufferSec = 0;
  state.rampBoostSec = PATROL_AIR_PHYSICS.RAMP_BOOST_DURATION_SEC;
  state.landingSquash = 0;
  return true;
}

/** Avanza la física vertical 2.5D del vehículo en un paso de tiempo `dt` (segundos). */
export function stepVehicleAir(state: VehicleAirState, dt: number): AirStepResult {
  const safeDt = Math.max(0, Math.min(dt, 0.05));
  let justLanded = false;
  let bufferedJumpTriggered = false;
  let impactStrength = 0;

  // Decae temporizadores de búfer, turbo y compresión de aterrizaje
  if (state.jumpBufferSec > 0) {
    state.jumpBufferSec = Math.max(0, state.jumpBufferSec - safeDt);
  }
  if (state.rampBoostSec > 0) {
    state.rampBoostSec = Math.max(0, state.rampBoostSec - safeDt);
  }
  if (state.landingSquash > 0) {
    state.landingSquash = Math.max(0, state.landingSquash - safeDt * 4.8);
  }

  const wasAirborne = state.height > 0 || state.velocity > 0;
  if (wasAirborne) {
    // Gravedad suavizada en el ápice y durante vuelos de rampa para una curva elegante
    let gravity = PATROL_AIR_PHYSICS.GRAVITY;
    if (Math.abs(state.velocity) < PATROL_AIR_PHYSICS.APEX_VELOCITY_THRESHOLD) {
      gravity *= PATROL_AIR_PHYSICS.APEX_GRAVITY_FACTOR;
    }
    if (state.isRampFlight) {
      gravity *= PATROL_AIR_PHYSICS.RAMP_GLIDE_GRAVITY_FACTOR;
    }

    state.velocity -= gravity * safeDt;
    state.height += state.velocity * safeDt;

    if (state.height <= 0) {
      const landingSpeed = Math.abs(state.velocity);
      impactStrength = Math.min(1, landingSpeed / PATROL_AIR_PHYSICS.RAMP_LAUNCH_VELOCITY);
      state.height = 0;
      state.velocity = 0;
      state.isRampFlight = false;
      state.landingSquash = Math.max(0.38, impactStrength);
      justLanded = true;

      // Si el jugador pulsó Espacio justo antes de aterrizar, encadena el salto al instante
      if (state.jumpBufferSec > 0) {
        state.velocity = PATROL_AIR_PHYSICS.JUMP_VELOCITY;
        state.jumpBufferSec = 0;
        state.landingSquash = 0.25;
        bufferedJumpTriggered = true;
      }
    }
  }

  // Calcula cabeceo (pitch) suave del chasis: nariz arriba al despegar, descenso controlado al caer
  const maxPitch = state.isRampFlight ? 24 : 15;
  const targetPitch =
    state.height > 0.5
      ? Math.max(-maxPitch * 0.65, Math.min(maxPitch, (state.velocity / 520) * maxPitch))
      : -state.landingSquash * 5.5;
  const pitchLerp = Math.min(1, safeDt * 12);
  state.pitchDeg += (targetPitch - state.pitchDeg) * pitchLerp;

  return {
    justLanded,
    bufferedJumpTriggered,
    impactStrength,
  };
}

/**
 * Calcula el movimiento rítmico de la torreta sincronizado con la marcha del vehículo:
 * velocidad, suspensión, aceleración/frenado, cambio de carril y salto/vuelo en rampa.
 */
export function computeTurretRhythm(input: TurretRhythmInput): TurretRhythmOutput {
  const speedRatio = Math.max(0, Math.min(1.5, Math.abs(input.linearSpeed) / 260));
  const isMoving = Math.abs(input.linearSpeed) > 8;

  // Frecuencia principal acoplada al ritmo del motor y las ruedas
  const cadenceHz = isMoving ? 3.2 + speedRatio * 4.4 : 1.4;
  const phase = input.clockSec * cadenceHz;

  // Oscilación de barrido rítmico + armónico secundario de chasis
  const rhythmicSweepDeg = isMoving
    ? Math.sin(phase) * (4.2 + speedRatio * 4.6) + Math.cos(phase * 0.5) * (1.6 + speedRatio * 1.4)
    : Math.sin(phase) * 1.2;

  // Inercia longitudinal: al acelerar la torreta se inclina ligeramente atrás; al frenar cabecea adelante
  const throttleTiltDeg = -input.throttleInput * 3.8;

  // Balanceo suave al cambiar de carril arriba/abajo
  const laneSwayDeg = Math.max(-5.5, Math.min(5.5, (input.lateralVelocity / 160) * 4.5));

  // Reacción aérea: acompaña el salto/vuelo en rampa con elevación y asentamiento al aterrizar
  const airRatio = Math.min(1, input.airState.height / 140);
  const airPitchDeg =
    input.airState.height > 0.5
      ? Math.max(-14, Math.min(14, -(input.airState.velocity / 620) * 11.5)) +
        (input.airState.isRampFlight ? Math.sin(input.clockSec * 12) * 3.2 : 0)
      : input.airState.landingSquash * 8.5;

  const totalAngle = Math.max(
    -24,
    Math.min(24, input.manualOffsetDeg + rhythmicSweepDeg + throttleTiltDeg + laneSwayDeg + airPitchDeg)
  );

  // Rebote vertical secundario ligeramente desfasado detrás de la suspensión
  const suspensionBounceY = isMoving
    ? Math.sin(input.clockSec * 18 - 0.55) * Math.min(3.4, speedRatio * 2.4)
    : Math.sin(input.clockSec * 6.5 - 0.4) * 0.55;

  // Elevación sutil durante vuelo y compresión firme al aterrizar
  const airFloatY = -airRatio * 3.6 + input.airState.landingSquash * 5.2;
  const offsetY = suspensionBounceY + airFloatY;

  // Micro-desplazamiento horizontal por inercia de aceleración/frenado
  const offsetX = -input.throttleInput * 2.4 + Math.cos(phase) * (isMoving ? 0.9 * speedRatio : 0);

  return {
    screenAngleDeg: totalAngle,
    offsetY,
    offsetX,
  };
}

/**
 * Evalúa si el vehículo interactúa con un obstáculo navideño o rampa en su posición actual.
 * Usa distancia horizontal (`dx`), diferencia de carril (`dy`) y altura 2.5D (`airHeight`).
 */
export function evaluateHazardInteraction(params: {
  vehicleX: number;
  vehicleY: number;
  vehicleHalfWidth: number;
  airHeight: number;
  hazardX: number;
  hazardY: number;
  spec: PatrolHazardSpec;
  alreadyResolved: boolean;
}): HazardInteractionResult {
  if (params.alreadyResolved) {
    return 'none';
  }

  const dx = Math.abs(params.vehicleX - params.hazardX);
  if (dx > params.vehicleHalfWidth + params.spec.halfWidth) {
    return 'none';
  }

  const dy = Math.abs(params.vehicleY - params.hazardY);
  if (dy > params.spec.laneTolerance) {
    return 'none';
  }

  if (params.spec.isRamp) {
    return params.airHeight <= PATROL_AIR_PHYSICS.RAMP_ENGAGE_MAX_HEIGHT ? 'ramp_launch' : 'none';
  }

  if (params.airHeight >= params.spec.clearanceHeight) {
    return 'cleared';
  }

  return 'hit';
}

/** Catálogo de obstáculos puros (sin la rampa) para generación aleatoria equilibrada. */
export const OBSTACLE_ONLY_KINDS: readonly PatrolHazardKind[] = [
  'snowman',
  'gift_stack',
  'candy_barrier',
  'xmas_tree',
];

/**
 * Decide el siguiente tipo de elemento (obstáculo navideño o rampa) y su carril,
 * asegurando ritmo variado y evitando repetir siempre el mismo carril.
 */
export function pickNextHazardSpawn(params: {
  spawnCount: number;
  lastLaneIndex: number;
  randomValue: number;
  laneRandomValue: number;
}): { kind: PatrolHazardKind; laneIndex: number; laneY: number } {
  // Cada 3 o 4 apariciones (o con ~24% de probabilidad) aparece una rampa navideña de vuelo
  const forceRamp = params.spawnCount > 0 && params.spawnCount % 4 === 2;
  const isRamp = forceRamp || params.randomValue < 0.22;

  const kind: PatrolHazardKind = isRamp
    ? 'festive_ramp'
    : OBSTACLE_ONLY_KINDS[
        Math.floor(Math.max(0, Math.min(0.9999, params.randomValue)) * OBSTACLE_ONLY_KINDS.length)
      ];

  // Evita bloquear repetidamente el mismo carril de forma monótona
  let laneIndex = Math.floor(Math.max(0, Math.min(0.9999, params.laneRandomValue)) * PATROL_LANE_Y.length);
  if (laneIndex === params.lastLaneIndex && params.spawnCount % 2 === 1) {
    laneIndex = (laneIndex + 1) % PATROL_LANE_Y.length;
  }

  return {
    kind,
    laneIndex,
    laneY: PATROL_LANE_Y[laneIndex],
  };
}
