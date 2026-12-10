import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SHOOTER_ARENA,
  SNOWBALL_SHOOTER_MAX_LIVES,
  SNOWBALL_STORY_TARGET_ELIMINATIONS,
  SNOWBALL_SUPER_CHARGE_MAX,
  computeShooterAccuracyPercent,
  computeSnowballComboMultiplier,
  computeSnowballStoryProgress,
  computeSnowballWaveProfile,
  createShooterTarget,
  createSnowballShooterState,
  fireSnowball,
  getSnowballShooterModeRules,
  getVehicleShooterProfile,
  resolveSnowballShooterMode,
  stepSnowballShooter,
  triggerSuperSnowballBurst,
} from '../src/rules/snowballShooterGameplay.ts';

test('resolución de modalidad separa Modo Historia (sin vidas) y Modo Minijuego (3 vidas + ranking)', () => {
  assert.equal(resolveSnowballShooterMode({ launchSource: 'letter' }), 'story');
  assert.equal(resolveSnowballShooterMode({ launchSource: 'minigames_panel' }), 'minigame');
  assert.equal(resolveSnowballShooterMode({ launchSource: 'showroom' }), 'minigame');
  assert.equal(resolveSnowballShooterMode({ hasChristmasLetter: true }), 'story');
  assert.equal(resolveSnowballShooterMode({ hasChristmasLetter: false }), 'minigame');

  const story = getSnowballShooterModeRules('story');
  assert.equal(story.targetEliminations, SNOWBALL_STORY_TARGET_ELIMINATIONS);
  assert.equal(story.hasLifeLimit, false);
  assert.equal(story.tracksTimeOnly, true);
  assert.equal(story.rankingEnabled, false);

  const minigame = getSnowballShooterModeRules('minigame');
  assert.equal(minigame.targetEliminations, null);
  assert.equal(minigame.hasLifeLimit, true);
  assert.equal(minigame.tracksTimeOnly, false);
  assert.equal(minigame.rankingEnabled, true);
});

test('perfiles de disparo por vehículo entregan características diferenciadas para Ocelot, Cheyenne y Humvee', () => {
  const ocelot = getVehicleShooterProfile('ocelot');
  const cheyenne = getVehicleShooterProfile('cheyenne');
  const humvee = getVehicleShooterProfile('humvee');

  assert.ok(ocelot.projectileRadiusPx > cheyenne.projectileRadiusPx);
  assert.ok(cheyenne.fireCooldownSec < ocelot.fireCooldownSec);
  assert.ok(humvee.scoreBonusFactor > 1);
});

test('oleadas escalan dificultad gradualmente respetando piso de spawn y tope de velocidad', () => {
  const w1 = computeSnowballWaveProfile(0);
  const w3 = computeSnowballWaveProfile(16);
  const w12 = computeSnowballWaveProfile(96);

  assert.equal(w1.wave, 1);
  assert.equal(w1.moundChance, 0);
  assert.ok(w3.spawnIntervalSec < w1.spawnIntervalSec);
  assert.ok(w3.speedMultiplier > w1.speedMultiplier);
  assert.ok(w3.moundChance > 0);
  assert.ok(w12.spawnIntervalSec >= 0.72);
  assert.ok(w12.speedMultiplier <= 1.85);
});

test('disparo respeta cooldown, detecta impacto, acumula combo, carga súper ráfaga y suma puntaje', () => {
  const state = createSnowballShooterState({
    mode: 'minigame',
    vehicleId: 'cheyenne',
  });
  state.spawnTimerSec = 99;

  // Coloca una diana de hielo frente al punto de disparo
  const target = createShooterTarget({
    id: 100,
    waveProfile: computeSnowballWaveProfile(0),
    forcedKind: 'ice_target',
    rng: () => 0.5,
  });
  target.x = 520;
  target.y = 360;
  target.baseY = 360;
  target.bobAmp = 0;
  state.targets.push(target);

  const shot1 = fireSnowball(state, 310, 360, 520, 360);
  assert.equal(shot1.fired, true);
  assert.equal(state.shotsFired, 1);

  // Un segundo disparo inmediato es bloqueado por el cooldown del arma
  const blockedShot = fireSnowball(state, 310, 360, 520, 360);
  assert.equal(blockedShot.fired, false);

  // Simula el vuelo del proyectil hasta impactar el blanco
  let hitFound = false;
  for (let i = 0; i < 6; i++) {
    const out = stepSnowballShooter(state, 0.05, () => 0.5);
    if (out.hits.length > 0) {
      hitFound = true;
      assert.equal(out.hits[0].eliminated, true);
      assert.equal(out.hits[0].pointsEarned, 100);
      break;
    }
  }

  assert.equal(hitFound, true);
  assert.equal(state.targetsEliminated, 1);
  assert.equal(state.combo, 1);
  assert.equal(state.score, 100);
  assert.ok(state.superCharge > 0);
  assert.equal(computeShooterAccuracyPercent(state.shotsHit, state.shotsFired), 100);
});

test('súper ráfaga solo se activa al 100% de carga y lanza 5 proyectiles reforzados', () => {
  const state = createSnowballShooterState({ mode: 'minigame', vehicleId: 'ocelot' });
  const denied = triggerSuperSnowballBurst(state, 300, 360, 800, 360);
  assert.equal(denied.activated, false);

  state.superCharge = SNOWBALL_SUPER_CHARGE_MAX;
  const burst = triggerSuperSnowballBurst(state, 300, 360, 800, 360);
  assert.equal(burst.activated, true);
  assert.equal(burst.projectiles.length, 5);
  assert.equal(state.superCharge, 0);
  assert.equal(state.superBurstsUsed, 1);
  assert.ok(burst.projectiles.every((p) => p.isSuper && p.damage === 2));
});

test('en Modo Minijuego 3 amenazas que cruzan la defensa descuentan 3 vidas y activan Game Over', () => {
  const state = createSnowballShooterState({
    mode: 'minigame',
    maxLives: SNOWBALL_SHOOTER_MAX_LIVES,
  });
  state.spawnTimerSec = 99;

  // Un globo dorado que cruza la línea NO debe descontar vidas
  const balloon = createShooterTarget({
    id: 200,
    waveProfile: computeSnowballWaveProfile(0),
    forcedKind: 'golden_balloon',
    rng: () => 0.5,
  });
  balloon.x = SHOOTER_ARENA.DEFENSE_LINE_X + 2;
  state.targets.push(balloon);
  const balloonStep = stepSnowballShooter(state, 0.05, () => 0.5);
  assert.equal(balloonStep.breaches.length, 1);
  assert.equal(balloonStep.breaches[0].damagedConvoy, false);
  assert.equal(state.lives, 3);

  // Tres amenazas sí agotan las 3 vidas y disparan Game Over
  for (let i = 0; i < 3; i++) {
    const threat = createShooterTarget({
      id: 300 + i,
      waveProfile: computeSnowballWaveProfile(0),
      forcedKind: 'ice_target',
      rng: () => 0.5,
    });
    threat.x = SHOOTER_ARENA.DEFENSE_LINE_X + 1;
    state.targets.push(threat);
    const out = stepSnowballShooter(state, 0.05, () => 0.5);
    assert.equal(out.breaches[0]?.damagedConvoy, true);
    if (i < 2) {
      assert.equal(out.isGameOver, false);
      assert.equal(state.finished, false);
    } else {
      assert.equal(out.isGameOver, true);
      assert.equal(state.finished, true);
      assert.equal(state.finishReason, 'out_of_lives');
      assert.equal(state.lives, 0);
    }
  }
});

test('en Modo Historia nunca hay Game Over por impactos y finaliza al alcanzar la meta de blancos', () => {
  const state = createSnowballShooterState({
    mode: 'story',
    storyTargetEliminations: 8,
  });
  state.spawnTimerSec = 99;

  // Incluso tras 5 cruces de amenaza, las vidas no se descuentan ni acaba el juego
  for (let i = 0; i < 5; i++) {
    const threat = createShooterTarget({
      id: 400 + i,
      waveProfile: computeSnowballWaveProfile(0),
      forcedKind: 'ice_target',
      rng: () => 0.5,
    });
    threat.x = SHOOTER_ARENA.DEFENSE_LINE_X + 1;
    state.targets.push(threat);
    const out = stepSnowballShooter(state, 0.05, () => 0.5);
    assert.equal(out.isGameOver, false);
    assert.equal(state.finished, false);
    assert.equal(state.lives, SNOWBALL_SHOOTER_MAX_LIVES);
  }

  // Al derribar 8 blancos alcanza la meta de historia (sin puntaje competitivo)
  for (let k = 0; k < 8; k++) {
    state.fireCooldownRemainingSec = 0;
    const t = createShooterTarget({
      id: 500 + k,
      waveProfile: computeSnowballWaveProfile(k),
      forcedKind: 'ice_target',
      rng: () => 0.5,
    });
    t.x = 390;
    t.y = 320;
    t.baseY = 320;
    t.bobAmp = 0;
    state.targets.push(t);
    fireSnowball(state, 310, 320, 390, 320);
    stepSnowballShooter(state, 0.08, () => 0.5);
  }

  assert.equal(state.finished, true);
  assert.equal(state.finishReason, 'goal_reached');
  assert.equal(state.score, 0);
  assert.equal(computeSnowballStoryProgress(state.targetsEliminated, 8), 1);
  assert.equal(computeSnowballComboMultiplier(9), 4);
});
