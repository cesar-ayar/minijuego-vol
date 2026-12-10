// Reglas puras del minijuego Taller Exprés de Regalos (sin dependencias de Phaser)

import type { VehicleId } from '@/types/game';

/** Modalidad oficial del taller: historia (meta fija sin Game Over) o minijuego (3 vidas + ranking). */
export type GiftWorkshopMode = 'story' | 'minigame';

/** Origen desde el cual se lanza el minijuego. */
export type GiftWorkshopLaunchSource = 'letter' | 'minigames_panel' | 'showroom';

/** Etapas de armado de un paquete antes de cargarlo al vehículo táctico. */
export type GiftStepKind = 'box' | 'ribbon' | 'charm';

/** Paso activo de un pedido: una de las 3 piezas de armado o la carga final al vehículo. */
export type GiftActiveStage = GiftStepKind | 'load';

/** Índice fijo de botón/tecla rápida para cada paso (0 -> [1/A], 1 -> [2/S], 2 -> [3/D]). */
export type GiftPartChoiceIndex = 0 | 1 | 2;

/** Metadatos visuales y de control para cada opción de pieza en la mesa de armado. */
export interface GiftPartOption {
  index: GiftPartChoiceIndex;
  id: string;
  label: string;
  shortLabel: string;
  accentColor: number;
  hotkeyLabel: string;
}

/** Especificación de un pedido de regalo en la banda transportadora. */
export interface GiftOrder {
  id: number;
  boxIndex: GiftPartChoiceIndex;
  ribbonIndex: GiftPartChoiceIndex;
  /** `null` en la oleada 1 para arrancar con un armado ágil de 2 pasos. */
  charmIndex: GiftPartChoiceIndex | null;
  requiredSteps: readonly GiftStepKind[];
  /** Paquete dorado especial cada 5 pedidos (otorga puntaje doble). */
  isVip: boolean;
  timeLimitSec: number;
  timeRemainingSec: number;
  completedStepCount: number;
  mistakesOnOrder: number;
}

/** Configuración efectiva de modalidad (Modo Historia vs Modo Minijuego). */
export interface GiftWorkshopModeRules {
  mode: GiftWorkshopMode;
  label: string;
  /** Meta de paquetes a cargar (`10` en historia, `null` ilimitado en minijuego). */
  targetPackages: number | null;
  /** Límite de 3 vidas en modo minijuego; desactivado en modo historia. */
  hasLifeLimit: boolean;
  /** En modo historia solo se registra tiempo y avance, sin marcador competitivo. */
  tracksTimeOnly: boolean;
  /** Habilita guardado y consulta en el ranking oficial. */
  rankingEnabled: boolean;
}

/** Perfil dinámico de dificultad por oleada. */
export interface GiftWaveProfile {
  wave: number;
  stepCount: 2 | 3;
  orderTimeLimitSec: number;
  beltSpeedPx: number;
  basePoints: number;
  expressBonusPoints: number;
}

/** Estado completo de una partida de Taller Exprés de Regalos. */
export interface GiftWorkshopState {
  modeRules: GiftWorkshopModeRules;
  score: number;
  lives: number;
  maxLives: number;
  combo: number;
  bestCombo: number;
  wave: number;
  packagesLoaded: number;
  perfectPackages: number;
  expressLoads: number;
  mistakes: number;
  expiredOrders: number;
  elapsedSec: number;
  nextOrderId: number;
  activeOrder: GiftOrder;
  queue: GiftOrder[];
  finished: boolean;
  finishReason: 'none' | 'goal_reached' | 'out_of_lives';
}

/** Resultado de elegir una pieza en la estación de armado. */
export interface PartSelectionOutcome {
  status: 'ignored' | 'step_ok' | 'wrong_part';
  stepKind: GiftStepKind | null;
  expectedIndex: GiftPartChoiceIndex | null;
  chosenIndex: GiftPartChoiceIndex;
  readyToLoad: boolean;
  pointsDelta: number;
  timePenaltySec: number;
}

/** Resultado al lanzar/cargar un paquete terminado hacia el vehículo elegido. */
export interface PackageLoadOutcome {
  loaded: boolean;
  pointsEarned: number;
  multiplier: number;
  isPerfect: boolean;
  isExpress: boolean;
  isVip: boolean;
  waveAdvanced: boolean;
  newWave: number;
  goalReached: boolean;
  orderSnapshot: GiftOrder | null;
}

/** Resultado de avanzar el reloj del pedido activo en un cuadro de simulación. */
export interface TimerStepOutcome {
  orderExpired: boolean;
  remainingLives: number;
  isGameOver: boolean;
  expiredOrderId: number | null;
}

/** Perfil temático de respuesta y carga según el vehículo seleccionado. */
export interface VehicleWorkshopProfile {
  vehicleId: VehicleId;
  cargoBayLabel: string;
  loadCallout: string;
  /** Escala calibrada del vehículo estacionado en el muelle de carga. */
  dockScaleFactor: number;
  /** Elevación del arco parabólico al lanzar el paquete hacia el compartimento. */
  arcPeakPx: number;
}

/** Nombre oficial enviado al ranking JSON para este minijuego. */
export const GIFT_WORKSHOP_GAME_NAME = 'Taller Exprés de Regalos';

/** Cantidad por defecto de regalos a cargar para completar el Modo Historia. */
export const GIFT_STORY_TARGET_PACKAGES = 10;

/** Vidas oficiales del Modo Minijuego (idéntico al resto del panel de ranking). */
export const GIFT_WORKSHOP_MAX_LIVES = 3;

/** Multiplicador máximo de racha por armados perfectos consecutivos. */
export const GIFT_MAX_COMBO_MULTIPLIER = 4;

/** Paquetes cargados necesarios para escalar a la siguiente oleada. */
export const GIFT_PACKAGES_PER_WAVE = 4;

/** Penalización de puntos por pieza equivocada en Modo Minijuego. */
export const GIFT_MISTAKE_PENALTY_POINTS = 25;

/** Recorte de paciencia en segundos por pieza equivocada en Modo Minijuego. */
export const GIFT_MISTAKE_TIME_PENALTY_SEC = 1.4;

/** Puntos inmediatos otorgados al acertar cada pieza en Modo Minijuego. */
export const GIFT_STEP_POINTS = 15;

/** Catálogo fijo de las 3 opciones por etapa de armado (coincide con teclas 1/2/3 y A/S/D). */
export const GIFT_STEP_OPTIONS: Record<
  GiftStepKind,
  readonly [GiftPartOption, GiftPartOption, GiftPartOption]
> = {
  box: [
    {
      index: 0,
      id: 'red',
      label: 'Caja Roja',
      shortLabel: 'ROJA',
      accentColor: 0xd9363e,
      hotkeyLabel: '1 / A',
    },
    {
      index: 1,
      id: 'green',
      label: 'Caja Verde',
      shortLabel: 'VERDE',
      accentColor: 0x26a65b,
      hotkeyLabel: '2 / S',
    },
    {
      index: 2,
      id: 'blue',
      label: 'Caja Azul',
      shortLabel: 'AZUL',
      accentColor: 0x3b86d6,
      hotkeyLabel: '3 / D',
    },
  ],
  ribbon: [
    {
      index: 0,
      id: 'gold',
      label: 'Moño Dorado',
      shortLabel: 'DORADO',
      accentColor: 0xf2c14e,
      hotkeyLabel: '1 / A',
    },
    {
      index: 1,
      id: 'red',
      label: 'Moño Rojo',
      shortLabel: 'ROJO',
      accentColor: 0xe74c5c,
      hotkeyLabel: '2 / S',
    },
    {
      index: 2,
      id: 'cyan',
      label: 'Moño Celeste',
      shortLabel: 'CELESTE',
      accentColor: 0x4fc3f7,
      hotkeyLabel: '3 / D',
    },
  ],
  charm: [
    {
      index: 0,
      id: 'star',
      label: 'Sello Estrella',
      shortLabel: 'ESTRELLA',
      accentColor: 0xffd54f,
      hotkeyLabel: '1 / A',
    },
    {
      index: 1,
      id: 'pine',
      label: 'Sello Pino',
      shortLabel: 'PINO',
      accentColor: 0x3bd17f,
      hotkeyLabel: '2 / S',
    },
    {
      index: 2,
      id: 'candy',
      label: 'Sello Bastón',
      shortLabel: 'BASTÓN',
      accentColor: 0xff7b89,
      hotkeyLabel: '3 / D',
    },
  ],
};

/** Etiquetas amigables para cada etapa del armado. */
export const GIFT_STEP_TITLES: Record<GiftStepKind, string> = {
  box: 'PASO 1 • ELIGE LA CAJA',
  ribbon: 'PASO 2 • ELIGE EL MOÑO',
  charm: 'PASO 3 • ELIGE EL SELLO',
};

/** Adaptador de respuesta y comportamiento del muelle para Ocelot, Cheyenne y Humvee. */
export const VEHICLE_WORKSHOP_PROFILES: Record<VehicleId, VehicleWorkshopProfile> = {
  ocelot: {
    vehicleId: 'ocelot',
    cargoBayLabel: 'Compartimento Blindado Ocelot',
    loadCallout: '¡CARGA BLINDADA!',
    dockScaleFactor: 0.78,
    arcPeakPx: 145,
  },
  cheyenne: {
    vehicleId: 'cheyenne',
    cargoBayLabel: 'Batea Táctica Cheyenne 3308031',
    loadCallout: '¡DIRECTO A BATEA!',
    dockScaleFactor: 0.76,
    arcPeakPx: 155,
  },
  humvee: {
    vehicleId: 'humvee',
    cargoBayLabel: 'Rack Todo Terreno Humvee',
    loadCallout: '¡CARGA TODO TERRENO!',
    dockScaleFactor: 0.78,
    arcPeakPx: 148,
  },
};

/** Devuelve el perfil de muelle y carga para el vehículo elegido. */
export function getVehicleWorkshopProfile(vehicleId: VehicleId): VehicleWorkshopProfile {
  return VEHICLE_WORKSHOP_PROFILES[vehicleId] ?? VEHICLE_WORKSHOP_PROFILES.ocelot;
}

/**
 * Resuelve la modalidad del taller según el origen de entrada:
 * - Carta navideña (`letter`) -> `'story'` (sin Game Over punitivo, meta de paquetes).
 * - Panel de minijuegos (`minigames_panel` / `showroom`) -> `'minigame'` (3 vidas + ranking).
 */
export function resolveGiftWorkshopMode(options: {
  launchSource?: GiftWorkshopLaunchSource | null;
  explicitMode?: GiftWorkshopMode | null;
  hasChristmasLetter?: boolean;
}): GiftWorkshopMode {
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
export function getGiftWorkshopModeRules(
  mode: GiftWorkshopMode,
  storyTargetPackages = GIFT_STORY_TARGET_PACKAGES
): GiftWorkshopModeRules {
  if (mode === 'story') {
    const safeTarget = Math.max(3, Math.min(30, Math.round(storyTargetPackages)));
    return {
      mode: 'story',
      label: 'MODO HISTORIA',
      targetPackages: safeTarget,
      hasLifeLimit: false,
      tracksTimeOnly: true,
      rankingEnabled: false,
    };
  }

  return {
    mode: 'minigame',
    label: 'MODO MINIJUEGO',
    targetPackages: null,
    hasLifeLimit: true,
    tracksTimeOnly: false,
    rankingEnabled: true,
  };
}

/** Calcula la dificultad, ritmo de oleada y recompensas según paquetes cargados. */
export function computeGiftWaveProfile(packagesLoaded: number): GiftWaveProfile {
  const safeLoaded = Math.max(0, Math.floor(packagesLoaded));
  const wave = 1 + Math.floor(safeLoaded / GIFT_PACKAGES_PER_WAVE);
  const stepCount: 2 | 3 = wave === 1 ? 2 : 3;
  // Reduce gradualmente la ventana por pedido manteniendo siempre un mínimo justo de 7.5 s
  const orderTimeLimitSec = Number(Math.max(7.5, 16.5 - (wave - 1) * 1.35).toFixed(2));
  const beltSpeedPx = Math.min(180, 62 + (wave - 1) * 16);
  const basePoints = 100 + Math.min(120, (wave - 1) * 20);

  return {
    wave,
    stepCount,
    orderTimeLimitSec,
    beltSpeedPx,
    basePoints,
    expressBonusPoints: 50,
  };
}

/** Convierte un valor `[0..1)` en un índice válido `0 | 1 | 2`. */
function pickChoiceIndex(randomValue: number): GiftPartChoiceIndex {
  const clamped = Number.isFinite(randomValue)
    ? Math.max(0, Math.min(0.999999, Math.abs(randomValue % 1)))
    : 0;
  return Math.floor(clamped * 3) as GiftPartChoiceIndex;
}

/** Genera un nuevo pedido de regalo acorde al ritmo de la oleada actual. */
export function createGiftOrder(params: {
  orderId: number;
  wave: number;
  randomBox?: number;
  randomRibbon?: number;
  randomCharm?: number;
}): GiftOrder {
  const safeWave = Math.max(1, Math.floor(params.wave));
  const waveProfile = computeGiftWaveProfile((safeWave - 1) * GIFT_PACKAGES_PER_WAVE);
  const boxIndex = pickChoiceIndex(params.randomBox ?? Math.random());
  const ribbonIndex = pickChoiceIndex(params.randomRibbon ?? Math.random());
  const usesCharm = waveProfile.stepCount === 3;
  const charmIndex = usesCharm ? pickChoiceIndex(params.randomCharm ?? Math.random()) : null;
  const isVip = params.orderId > 0 && params.orderId % 5 === 0;
  // Los pedidos VIP otorgan un respiro ligero extra para recompensar precisión
  const timeLimitSec = Number((waveProfile.orderTimeLimitSec + (isVip ? 1.5 : 0)).toFixed(2));

  return {
    id: params.orderId,
    boxIndex,
    ribbonIndex,
    charmIndex,
    requiredSteps: usesCharm ? (['box', 'ribbon', 'charm'] as const) : (['box', 'ribbon'] as const),
    isVip,
    timeLimitSec,
    timeRemainingSec: timeLimitSec,
    completedStepCount: 0,
    mistakesOnOrder: 0,
  };
}

/** Devuelve el multiplicador de combo vigente (`x1` hasta `x4`). */
export function computeComboMultiplier(combo: number): number {
  const safeCombo = Math.max(0, Math.floor(combo));
  return Math.min(GIFT_MAX_COMBO_MULTIPLIER, 1 + Math.floor(safeCombo / 2));
}

/** Devuelve la etapa activa de un pedido (`box`, `ribbon`, `charm` o `load` si ya está listo). */
export function getActiveOrderStage(order: Readonly<GiftOrder>): GiftActiveStage {
  if (order.completedStepCount >= order.requiredSteps.length) {
    return 'load';
  }
  return order.requiredSteps[order.completedStepCount];
}

/** Indica si el pedido actual tiene todas sus piezas colocadas y está listo para cargarse al vehículo. */
export function isOrderReadyToLoad(order: Readonly<GiftOrder>): boolean {
  return order.completedStepCount >= order.requiredSteps.length;
}

/** Devuelve el índice esperado (`0 | 1 | 2`) para una etapa específica del pedido. */
export function getExpectedChoiceForStep(
  order: Readonly<GiftOrder>,
  step: GiftStepKind
): GiftPartChoiceIndex {
  if (step === 'box') return order.boxIndex;
  if (step === 'ribbon') return order.ribbonIndex;
  return order.charmIndex ?? 0;
}

/** Calcula el avance normalizado `[0..1]` hacia la meta del Modo Historia. */
export function computeWorkshopProgress(
  packagesLoaded: number,
  targetPackages = GIFT_STORY_TARGET_PACKAGES
): number {
  if (targetPackages <= 0) return 0;
  return Math.max(0, Math.min(1, packagesLoaded / targetPackages));
}

/** Crea el estado inicial completo del Taller Exprés de Regalos con 1 pedido activo y 2 en banda. */
export function createGiftWorkshopState(options: {
  mode: GiftWorkshopMode;
  storyTargetPackages?: number;
  maxLives?: number;
  rng?: () => number;
}): GiftWorkshopState {
  const rng = options.rng ?? Math.random;
  const modeRules = getGiftWorkshopModeRules(options.mode, options.storyTargetPackages);
  const maxLives = Math.max(1, Math.floor(options.maxLives ?? GIFT_WORKSHOP_MAX_LIVES));

  const order1 = createGiftOrder({
    orderId: 1,
    wave: 1,
    randomBox: rng(),
    randomRibbon: rng(),
    randomCharm: rng(),
  });
  const order2 = createGiftOrder({
    orderId: 2,
    wave: 1,
    randomBox: rng(),
    randomRibbon: rng(),
    randomCharm: rng(),
  });
  const order3 = createGiftOrder({
    orderId: 3,
    wave: 1,
    randomBox: rng(),
    randomRibbon: rng(),
    randomCharm: rng(),
  });

  return {
    modeRules,
    score: 0,
    lives: maxLives,
    maxLives,
    combo: 0,
    bestCombo: 0,
    wave: 1,
    packagesLoaded: 0,
    perfectPackages: 0,
    expressLoads: 0,
    mistakes: 0,
    expiredOrders: 0,
    elapsedSec: 0,
    nextOrderId: 4,
    activeOrder: order1,
    queue: [order2, order3],
    finished: false,
    finishReason: 'none',
  };
}

/** Desplaza la banda transportadora al siguiente pedido y genera uno nuevo al final de la cola. */
function advanceConveyorOrder(state: GiftWorkshopState, rng: () => number): void {
  const nextActive = state.queue.shift();
  const nextWave = computeGiftWaveProfile(state.packagesLoaded).wave;

  if (nextActive) {
    // Ajusta el tiempo inicial del pedido entrante a la oleada actual si subió de nivel
    const profile = computeGiftWaveProfile(state.packagesLoaded);
    const updatedLimit = Number((profile.orderTimeLimitSec + (nextActive.isVip ? 1.5 : 0)).toFixed(2));
    nextActive.timeLimitSec = updatedLimit;
    nextActive.timeRemainingSec = updatedLimit;
    state.activeOrder = nextActive;
  } else {
    state.activeOrder = createGiftOrder({
      orderId: state.nextOrderId++,
      wave: nextWave,
      randomBox: rng(),
      randomRibbon: rng(),
      randomCharm: rng(),
    });
  }

  // El pedido que entra al fondo de la cola se precalcula para la oleada futura estimada
  const projectedWave = computeGiftWaveProfile(state.packagesLoaded + state.queue.length + 1).wave;
  while (state.queue.length < 2) {
    state.queue.push(
      createGiftOrder({
        orderId: state.nextOrderId++,
        wave: projectedWave,
        randomBox: rng(),
        randomRibbon: rng(),
        randomCharm: rng(),
      })
    );
  }
}

/**
 * Procesa la selección de una pieza (clic o tecla 1/2/3 - A/S/D) sobre el pedido activo.
 * - Acierto: avanza la etapa del regalo y otorga puntos parciales en Modo Minijuego.
 * - Error: rompe el combo; en Modo Minijuego descuenta puntos/tiempo; en Modo Historia no castiga vidas.
 */
export function applyPartSelection(
  state: GiftWorkshopState,
  choiceIndex: GiftPartChoiceIndex
): PartSelectionOutcome {
  if (state.finished) {
    return {
      status: 'ignored',
      stepKind: null,
      expectedIndex: null,
      chosenIndex: choiceIndex,
      readyToLoad: false,
      pointsDelta: 0,
      timePenaltySec: 0,
    };
  }

  const stage = getActiveOrderStage(state.activeOrder);
  if (stage === 'load') {
    return {
      status: 'ignored',
      stepKind: null,
      expectedIndex: null,
      chosenIndex: choiceIndex,
      readyToLoad: true,
      pointsDelta: 0,
      timePenaltySec: 0,
    };
  }

  const expectedIndex = getExpectedChoiceForStep(state.activeOrder, stage);
  if (choiceIndex === expectedIndex) {
    state.activeOrder.completedStepCount += 1;
    let pointsDelta = 0;
    if (!state.modeRules.tracksTimeOnly) {
      pointsDelta = GIFT_STEP_POINTS;
      state.score += pointsDelta;
    }
    return {
      status: 'step_ok',
      stepKind: stage,
      expectedIndex,
      chosenIndex: choiceIndex,
      readyToLoad: isOrderReadyToLoad(state.activeOrder),
      pointsDelta,
      timePenaltySec: 0,
    };
  }

  // Pieza incorrecta: retroalimentación inmediata sin bloquear a los niños en Modo Historia
  state.mistakes += 1;
  state.activeOrder.mistakesOnOrder += 1;
  state.combo = 0;

  let pointsDelta = 0;
  let timePenaltySec = 0;

  if (!state.modeRules.tracksTimeOnly) {
    const before = state.score;
    state.score = Math.max(0, state.score - GIFT_MISTAKE_PENALTY_POINTS);
    pointsDelta = -(before - state.score);
  }

  if (state.modeRules.hasLifeLimit) {
    // Deja un margen mínimo de 0.4 s para que el jugador perciba el error antes de agotar el pedido
    const nextRemaining = Math.max(0.4, state.activeOrder.timeRemainingSec - GIFT_MISTAKE_TIME_PENALTY_SEC);
    timePenaltySec = Number((state.activeOrder.timeRemainingSec - nextRemaining).toFixed(2));
    state.activeOrder.timeRemainingSec = nextRemaining;
  }

  return {
    status: 'wrong_part',
    stepKind: stage,
    expectedIndex,
    chosenIndex: choiceIndex,
    readyToLoad: false,
    pointsDelta,
    timePenaltySec,
  };
}

/**
 * Carga un paquete completamente armado al vehículo táctico, aplica combos/bonos,
 * verifica cambio de oleada o meta de Modo Historia y avanza la banda transportadora.
 */
export function loadCompletedPackage(
  state: GiftWorkshopState,
  rng: () => number = Math.random
): PackageLoadOutcome {
  if (state.finished || !isOrderReadyToLoad(state.activeOrder)) {
    return {
      loaded: false,
      pointsEarned: 0,
      multiplier: computeComboMultiplier(state.combo),
      isPerfect: false,
      isExpress: false,
      isVip: false,
      waveAdvanced: false,
      newWave: state.wave,
      goalReached: false,
      orderSnapshot: null,
    };
  }

  const completedOrder: GiftOrder = { ...state.activeOrder };
  const isPerfect = completedOrder.mistakesOnOrder === 0;
  const isExpress = completedOrder.timeRemainingSec >= completedOrder.timeLimitSec * 0.5;
  const isVip = completedOrder.isVip;

  state.packagesLoaded += 1;
  if (isPerfect) {
    state.combo += 1;
    state.perfectPackages += 1;
  } else {
    state.combo = 1;
  }
  state.bestCombo = Math.max(state.bestCombo, state.combo);
  if (isExpress) {
    state.expressLoads += 1;
  }

  const multiplier = computeComboMultiplier(state.combo);
  const currentProfile = computeGiftWaveProfile(state.packagesLoaded - 1);
  let pointsEarned = 0;

  if (!state.modeRules.tracksTimeOnly) {
    const base = currentProfile.basePoints;
    const perfectBonus = isPerfect ? 30 : 0;
    const expressBonus = isExpress ? currentProfile.expressBonusPoints : 0;
    const vipFactor = isVip ? 2 : 1;
    pointsEarned = (base + perfectBonus + expressBonus) * multiplier * vipFactor;
    state.score += pointsEarned;
  }

  const nextProfile = computeGiftWaveProfile(state.packagesLoaded);
  const waveAdvanced = nextProfile.wave > state.wave;
  state.wave = nextProfile.wave;

  const targetPackages = state.modeRules.targetPackages;
  const goalReached = targetPackages !== null && state.packagesLoaded >= targetPackages;
  if (goalReached) {
    state.finished = true;
    state.finishReason = 'goal_reached';
  } else {
    advanceConveyorOrder(state, rng);
  }

  return {
    loaded: true,
    pointsEarned,
    multiplier,
    isPerfect,
    isExpress,
    isVip,
    waveAdvanced,
    newWave: state.wave,
    goalReached,
    orderSnapshot: completedOrder,
  };
}

/**
 * Avanza el tiempo transcurrido y el reloj del pedido activo en `dt` segundos.
 * - Modo Historia: nunca expira ni descuenta vidas (sin Game Over punitivo).
 * - Modo Minijuego: si el pedido se vence, descuenta 1 vida y rota la banda hasta llegar a 0 vidas.
 */
export function stepGiftWorkshopTimer(
  state: GiftWorkshopState,
  dt: number,
  rng: () => number = Math.random
): TimerStepOutcome {
  if (state.finished) {
    return {
      orderExpired: false,
      remainingLives: state.lives,
      isGameOver: state.finishReason === 'out_of_lives',
      expiredOrderId: null,
    };
  }

  const safeDt = Math.max(0, Math.min(dt, 0.1));
  state.elapsedSec += safeDt;

  // En Modo Historia no hay límite punitivo ni pérdida de vidas
  if (!state.modeRules.hasLifeLimit) {
    const floorSec = state.activeOrder.timeLimitSec * 0.35;
    if (state.activeOrder.timeRemainingSec > floorSec) {
      state.activeOrder.timeRemainingSec = Math.max(
        floorSec,
        state.activeOrder.timeRemainingSec - safeDt * 0.5
      );
    }
    return {
      orderExpired: false,
      remainingLives: state.lives,
      isGameOver: false,
      expiredOrderId: null,
    };
  }

  state.activeOrder.timeRemainingSec = Math.max(0, state.activeOrder.timeRemainingSec - safeDt);
  if (state.activeOrder.timeRemainingSec > 0) {
    return {
      orderExpired: false,
      remainingLives: state.lives,
      isGameOver: false,
      expiredOrderId: null,
    };
  }

  // Pedido expirado en Modo Minijuego: descuenta 1 vida y rompe la racha
  const expiredOrderId = state.activeOrder.id;
  state.expiredOrders += 1;
  state.combo = 0;
  state.lives = Math.max(0, state.lives - 1);

  if (state.lives <= 0) {
    state.finished = true;
    state.finishReason = 'out_of_lives';
    return {
      orderExpired: true,
      remainingLives: 0,
      isGameOver: true,
      expiredOrderId,
    };
  }

  advanceConveyorOrder(state, rng);
  return {
    orderExpired: true,
    remainingLives: state.lives,
    isGameOver: false,
    expiredOrderId,
  };
}
