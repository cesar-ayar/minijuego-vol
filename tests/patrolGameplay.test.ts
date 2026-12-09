import test from 'node:test';
import assert from 'node:assert/strict';
import {
  KIOSK_TARGET_DISTANCE_METERS,
  PATROL_HAZARD_SPECS,
  RANKING_MAX_LIVES,
  STORY_DISTANCE_MAX_METERS,
  STORY_DISTANCE_MIN_METERS,
  STORY_TARGET_DISTANCE_METERS,
  addPatrolPoints,
  applyObstacleCollision,
  computeFinishBaseSpawnLeadMeters,
  computeKioskProgress,
  computeProgressiveSpeedProfile,
  computeTurretRhythm,
  createMissionFolio,
  createPatrolScoreState,
  createVehicleAirState,
  evaluateHazardInteraction,
  formatDistanceMeters,
  formatElapsedTime,
  formatLivesHearts,
  getPatrolModeRules,
  isKioskGoalReached,
  normalizeStoryDistanceMeters,
  parseStoryDistanceInput,
  pickNextHazardSpawn,
  readStoryDistanceFromSearch,
  requestVehicleJump,
  resolveLivesEnabledFromSession,
  resolvePatrolGameMode,
  resolveStoryTargetDistanceMeters,
  stepVehicleAir,
  triggerRampFlight,
} from '../src/rules/patrolGameplay.ts';
import { insertRankingEntry, sortRankingEntries } from '../src/rules/patrolRanking.ts';

test('salto manual eleva el vehículo, aplica gravedad y aterriza limpio', () => {
  const air = createVehicleAirState();
  assert.equal(requestVehicleJump(air), true);
  assert.ok(air.velocity > 0);
  assert.equal(air.isRampFlight, false);

  let maxHeight = 0;
  let landed = false;
  for (let i = 0; i < 120; i++) {
    const res = stepVehicleAir(air, 1 / 60);
    maxHeight = Math.max(maxHeight, air.height);
    if (res.justLanded) {
      landed = true;
      break;
    }
  }

  assert.ok(maxHeight > 85, `altura máxima esperada > 85, recibida ${maxHeight}`);
  assert.equal(landed, true);
  assert.equal(air.height, 0);
  assert.ok(air.landingSquash > 0);
});

test('rampa navideña impulsa un vuelo más alto y prolongado que el salto manual', () => {
  const jumpAir = createVehicleAirState();
  requestVehicleJump(jumpAir);
  let jumpMax = 0;
  for (let i = 0; i < 120; i++) {
    stepVehicleAir(jumpAir, 1 / 60);
    jumpMax = Math.max(jumpMax, jumpAir.height);
  }

  const rampAir = createVehicleAirState();
  assert.equal(triggerRampFlight(rampAir), true);
  assert.equal(rampAir.isRampFlight, true);
  assert.ok(rampAir.rampBoostSec > 1);

  let rampMax = 0;
  for (let i = 0; i < 180; i++) {
    stepVehicleAir(rampAir, 1 / 60);
    rampMax = Math.max(rampMax, rampAir.height);
  }

  assert.ok(rampMax > jumpMax * 1.6, `vuelo de rampa (${rampMax}) debe superar ampliamente al salto (${jumpMax})`);
});

test('búfer de salto encadena salto inmediato al tocar suelo', () => {
  const air = createVehicleAirState();
  requestVehicleJump(air);

  // Avanza hasta estar descendiendo muy cerca del suelo
  for (let i = 0; i < 120; i++) {
    stepVehicleAir(air, 1 / 60);
    if (air.velocity < 0 && air.height < 22) {
      assert.equal(requestVehicleJump(air), false);
      assert.ok(air.jumpBufferSec > 0);
      break;
    }
  }

  let triggered = false;
  for (let i = 0; i < 20; i++) {
    const res = stepVehicleAir(air, 1 / 60);
    if (res.bufferedJumpTriggered) {
      triggered = true;
      break;
    }
  }
  assert.equal(triggered, true);
  assert.ok(air.velocity > 0);
});

test('torreta responde al ritmo de velocidad, aceleración y vuelo del vehículo', () => {
  const air = createVehicleAirState();
  const idle = computeTurretRhythm({
    clockSec: 0.4,
    linearSpeed: 0,
    throttleInput: 0,
    lateralVelocity: 0,
    airState: air,
    manualOffsetDeg: 0,
  });
  const fast = computeTurretRhythm({
    clockSec: 0.4,
    linearSpeed: 340,
    throttleInput: 1,
    lateralVelocity: 120,
    airState: air,
    manualOffsetDeg: 0,
  });

  assert.notEqual(idle.screenAngleDeg, fast.screenAngleDeg);
  assert.ok(Math.abs(fast.offsetY) > Math.abs(idle.offsetY) || fast.offsetX !== idle.offsetX);

  triggerRampFlight(air);
  stepVehicleAir(air, 0.1);
  const flying = computeTurretRhythm({
    clockSec: 0.5,
    linearSpeed: 380,
    throttleInput: 0,
    lateralVelocity: 0,
    airState: air,
    manualOffsetDeg: 0,
  });
  assert.ok(flying.screenAngleDeg >= -24 && flying.screenAngleDeg <= 24);
});

test('evaluación de obstáculos distingue choque en tierra, salto por encima y despegue en rampa', () => {
  const snowman = PATROL_HAZARD_SPECS.snowman;
  assert.equal(
    evaluateHazardInteraction({
      vehicleX: 340,
      vehicleY: 538,
      vehicleHalfWidth: 80,
      airHeight: 0,
      hazardX: 360,
      hazardY: 538,
      spec: snowman,
      alreadyResolved: false,
    }),
    'hit'
  );

  assert.equal(
    evaluateHazardInteraction({
      vehicleX: 340,
      vehicleY: 538,
      vehicleHalfWidth: 80,
      airHeight: 80,
      hazardX: 360,
      hazardY: 538,
      spec: snowman,
      alreadyResolved: false,
    }),
    'cleared'
  );

  const ramp = PATROL_HAZARD_SPECS.festive_ramp;
  assert.equal(
    evaluateHazardInteraction({
      vehicleX: 340,
      vehicleY: 538,
      vehicleHalfWidth: 80,
      airHeight: 6,
      hazardX: 360,
      hazardY: 538,
      spec: ramp,
      alreadyResolved: false,
    }),
    'ramp_launch'
  );
});

test('generador de obstáculos incluye rampas periódicas y carriles válidos', () => {
  const rampPick = pickNextHazardSpawn({
    spawnCount: 2,
    lastLaneIndex: 1,
    randomValue: 0.9,
    laneRandomValue: 0.5,
  });
  assert.equal(rampPick.kind, 'festive_ramp');
  assert.ok(rampPick.laneIndex >= 0 && rampPick.laneIndex <= 2);
});

test('modo kiosco finaliza exactamente al alcanzar 3000 metros y no en modo libre', () => {
  assert.equal(KIOSK_TARGET_DISTANCE_METERS, 3000);
  assert.equal(isKioskGoalReached(2999.9, true), false);
  assert.equal(isKioskGoalReached(3000, true), true);
  assert.equal(isKioskGoalReached(3450, true), true);
  assert.equal(isKioskGoalReached(3450, false), false);

  assert.equal(computeKioskProgress(0), 0);
  assert.equal(computeKioskProgress(1500), 0.5);
  assert.equal(computeKioskProgress(3500), 1);

  assert.match(createMissionFolio(0.42), /^PN3E-2026-\d{4}$/);
});

test('cada choque resta puntos sin bajar de 0 y descuenta hasta 3 vidas en modo ranking', () => {
  assert.equal(RANKING_MAX_LIVES, 3);
  const state = createPatrolScoreState(true);
  assert.equal(state.lives, 3);
  assert.equal(formatLivesHearts(state.lives, state.maxLives), '♥ ♥ ♥');

  addPatrolPoints(state, 180);
  const hit1 = applyObstacleCollision(state, PATROL_HAZARD_SPECS.gift_stack.collisionPenalty);
  assert.equal(state.score, 105);
  assert.equal(hit1.actualPointsLost, 75);
  assert.equal(hit1.remainingLives, 2);
  assert.equal(hit1.isGameOver, false);
  assert.equal(formatLivesHearts(state.lives, state.maxLives), '♥ ♥ ♡');

  const hit2 = applyObstacleCollision(state, PATROL_HAZARD_SPECS.xmas_tree.collisionPenalty);
  assert.equal(state.score, 15);
  assert.equal(hit2.remainingLives, 1);
  assert.equal(hit2.isGameOver, false);

  const hit3 = applyObstacleCollision(state, PATROL_HAZARD_SPECS.candy_barrier.collisionPenalty);
  assert.equal(state.score, 0);
  assert.equal(hit3.actualPointsLost, 15);
  assert.equal(hit3.remainingLives, 0);
  assert.equal(hit3.isGameOver, true);
  assert.equal(state.collisions, 3);
  assert.equal(formatLivesHearts(state.lives, state.maxLives), '♡ ♡ ♡');
});

test('sin modo ranking cada choque resta puntos pero no activa fin de partida por vidas', () => {
  const state = createPatrolScoreState(false);
  addPatrolPoints(state, 200);
  for (let i = 0; i < 4; i++) {
    const res = applyObstacleCollision(state, 60);
    assert.equal(res.isGameOver, false);
  }
  assert.equal(state.score, 0);
  assert.equal(state.lives, 3);
});

test('experiencia con carta previa desactiva límite de vidas y sin carta activa 3 vidas', () => {
  assert.equal(resolveLivesEnabledFromSession({ hasChristmasLetter: true }), false);
  assert.equal(
    resolveLivesEnabledFromSession({ hasChristmasLetter: true, explicitRankingMode: true }),
    false
  );
  assert.equal(resolveLivesEnabledFromSession({ hasChristmasLetter: false }), true);
  assert.equal(
    resolveLivesEnabledFromSession({ hasChristmasLetter: false, explicitRankingMode: true }),
    true
  );
  assert.equal(
    resolveLivesEnabledFromSession({ hasChristmasLetter: false, explicitRankingMode: false }),
    false
  );
});

test('velocidad progresiva aumenta con la distancia y respeta tope máximo', () => {
  const start = computeProgressiveSpeedProfile(0, false);
  const mid = computeProgressiveSpeedProfile(1500, false);
  const late = computeProgressiveSpeedProfile(3000, false);
  const far = computeProgressiveSpeedProfile(10000, false);
  const rampBoosted = computeProgressiveSpeedProfile(1500, true);

  assert.equal(start.tier, 1);
  assert.equal(mid.tier, 4);
  assert.equal(late.tier, 7);
  assert.ok(mid.cruiseSpeed > start.cruiseSpeed);
  assert.ok(late.cruiseSpeed > mid.cruiseSpeed);
  assert.ok(far.cruiseSpeed >= late.cruiseSpeed);
  assert.ok(far.cruiseSpeed <= 450, `velocidad crucero debe tener tope seguro, recibida ${far.cruiseSpeed}`);
  assert.ok(rampBoosted.cruiseSpeed > mid.cruiseSpeed);
  assert.ok(late.spawnGapMinPx > start.spawnGapMinPx);
});

test('modo historia (desde carta) usa 3000 m, sin límite de vidas y solo toma tiempo', () => {
  const mode = resolvePatrolGameMode({ launchSource: 'letter' });
  assert.equal(mode, 'story');

  const rules = getPatrolModeRules(mode);
  assert.equal(rules.targetDistanceMeters, STORY_TARGET_DISTANCE_METERS);
  assert.equal(rules.hasLifeLimit, false);
  assert.equal(rules.tracksTimeOnly, true);
  assert.equal(rules.rankingEnabled, false);

  assert.equal(formatElapsedTime(0), '00:00.0');
  assert.equal(formatElapsedTime(75.46), '01:15.4');
});

test('modo minijuego (desde panel de minijuegos) activa límite de vidas y ranking sin tope de 3000 m', () => {
  const mode = resolvePatrolGameMode({ launchSource: 'minigames_panel' });
  assert.equal(mode, 'minigame');

  const rules = getPatrolModeRules(mode);
  assert.equal(rules.targetDistanceMeters, null);
  assert.equal(rules.hasLifeLimit, true);
  assert.equal(rules.tracksTimeOnly, false);
  assert.equal(rules.rankingEnabled, true);

  const initial = sortRankingEntries([
    { id: '1', nombre: 'Leo', juego: 'Patrulla Invernal', puntaje: 420 },
    { id: '2', nombre: 'Sofía', juego: 'Patrulla Invernal', puntaje: 890 },
  ]);
  assert.equal(initial[0].nombre, 'Sofía');

  const inserted = insertRankingEntry(initial, {
    nombre: '  Mateo  ',
    juego: 'Patrulla Invernal',
    puntaje: 650,
  });
  assert.equal(inserted.rankPosition, 2);
  assert.equal(inserted.updated[1].nombre, 'Mateo');
});

test('distancia del modo historia valida rango, parseo, prioridad y anticipación de meta', () => {
  // Parseo y acotado a límites seguros [200..20000]
  assert.equal(parseStoryDistanceInput(1500), 1500);
  assert.equal(parseStoryDistanceInput(' 1,250 '), 1250);
  assert.equal(parseStoryDistanceInput(50), STORY_DISTANCE_MIN_METERS);
  assert.equal(parseStoryDistanceInput(999999), STORY_DISTANCE_MAX_METERS);
  assert.equal(parseStoryDistanceInput(-100), null);
  assert.equal(parseStoryDistanceInput('abc'), null);
  assert.equal(normalizeStoryDistanceMeters('invalid'), STORY_TARGET_DISTANCE_METERS);

  // Parámetros de URL (?storyDistance= y ?distancia=)
  assert.equal(readStoryDistanceFromSearch('?storyDistance=1200'), 1200);
  assert.equal(readStoryDistanceFromSearch('?distancia=850'), 850);
  assert.equal(readStoryDistanceFromSearch('?otro=500'), null);

  // Precedencia: explícito > registry > URL > guardado > entorno > defecto
  assert.equal(
    resolveStoryTargetDistanceMeters({
      explicitDistance: 900,
      registryDistance: 1200,
      search: '?storyDistance=1500',
      storedDistance: 1800,
      envDistance: '2400',
    }),
    900
  );
  assert.equal(
    resolveStoryTargetDistanceMeters({
      registryDistance: 1200,
      search: '?storyDistance=1500',
      storedDistance: 1800,
      envDistance: '2400',
    }),
    1200
  );
  assert.equal(
    resolveStoryTargetDistanceMeters({
      search: '?distancia=1500',
      storedDistance: 1800,
      envDistance: '2400',
    }),
    1500
  );
  assert.equal(
    resolveStoryTargetDistanceMeters({
      search: '',
      storedDistance: 1800,
      envDistance: '2400',
    }),
    1800
  );
  assert.equal(
    resolveStoryTargetDistanceMeters({
      search: '',
      storedDistance: null,
      envDistance: '2400',
    }),
    2400
  );
  assert.equal(
    resolveStoryTargetDistanceMeters({
      search: '',
      storedDistance: null,
      envDistance: undefined,
    }),
    STORY_TARGET_DISTANCE_METERS
  );

  // Reglas del modo historia reflejan la distancia configurada; minijuego permanece ilimitado
  assert.equal(getPatrolModeRules('story', 1200).targetDistanceMeters, 1200);
  assert.equal(getPatrolModeRules('minigame', 1200).targetDistanceMeters, null);
  assert.equal(isKioskGoalReached(1199, true, 1200), false);
  assert.equal(isKioskGoalReached(1200, true, 1200), true);
  assert.equal(computeKioskProgress(600, 1200), 0.5);

  // Anticipación del Cuartel del Polo Norte se adapta para metas cortas
  assert.equal(computeFinishBaseSpawnLeadMeters(3000), 120);
  assert.equal(computeFinishBaseSpawnLeadMeters(200), 80);

  // Formato legible en metros
  assert.match(formatDistanceMeters(1500), /1[.,\s]?500 m/);
});
