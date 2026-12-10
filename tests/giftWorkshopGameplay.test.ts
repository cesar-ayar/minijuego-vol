import test from 'node:test';
import assert from 'node:assert/strict';
import {
  GIFT_PACKAGES_PER_WAVE,
  GIFT_STORY_TARGET_PACKAGES,
  GIFT_WORKSHOP_MAX_LIVES,
  applyPartSelection,
  computeComboMultiplier,
  computeGiftWaveProfile,
  computeWorkshopProgress,
  createGiftOrder,
  createGiftWorkshopState,
  getActiveOrderStage,
  getExpectedChoiceForStep,
  getGiftWorkshopModeRules,
  getVehicleWorkshopProfile,
  isOrderReadyToLoad,
  loadCompletedPackage,
  resolveGiftWorkshopMode,
  stepGiftWorkshopTimer,
  type GiftPartChoiceIndex,
} from '../src/rules/giftWorkshopGameplay.ts';

function makeDeterministicRng(seed = 0.17): () => number {
  let state = seed;
  return () => {
    state = (state * 9301 + 49297) % 233280;
    return state / 233280;
  };
}

test('resolución de modalidad separa Modo Historia (sin vidas) y Modo Minijuego (3 vidas y ranking)', () => {
  assert.equal(resolveGiftWorkshopMode({ launchSource: 'letter' }), 'story');
  assert.equal(resolveGiftWorkshopMode({ launchSource: 'minigames_panel' }), 'minigame');
  assert.equal(resolveGiftWorkshopMode({ launchSource: 'showroom' }), 'minigame');
  assert.equal(resolveGiftWorkshopMode({ hasChristmasLetter: true }), 'story');
  assert.equal(resolveGiftWorkshopMode({ hasChristmasLetter: false }), 'minigame');
  assert.equal(
    resolveGiftWorkshopMode({ launchSource: 'letter', explicitMode: 'minigame' }),
    'minigame'
  );

  const story = getGiftWorkshopModeRules('story');
  assert.equal(story.targetPackages, GIFT_STORY_TARGET_PACKAGES);
  assert.equal(story.hasLifeLimit, false);
  assert.equal(story.tracksTimeOnly, true);
  assert.equal(story.rankingEnabled, false);

  const minigame = getGiftWorkshopModeRules('minigame');
  assert.equal(minigame.targetPackages, null);
  assert.equal(minigame.hasLifeLimit, true);
  assert.equal(minigame.tracksTimeOnly, false);
  assert.equal(minigame.rankingEnabled, true);
});

test('oleadas escalan de 2 pasos a 3 pasos y reducen tiempo respetando piso justo', () => {
  const w1 = computeGiftWaveProfile(0);
  const w2 = computeGiftWaveProfile(GIFT_PACKAGES_PER_WAVE);
  const w12 = computeGiftWaveProfile(GIFT_PACKAGES_PER_WAVE * 11);

  assert.equal(w1.wave, 1);
  assert.equal(w1.stepCount, 2);
  assert.equal(w2.wave, 2);
  assert.equal(w2.stepCount, 3);
  assert.ok(w2.orderTimeLimitSec < w1.orderTimeLimitSec);
  assert.ok(w2.beltSpeedPx > w1.beltSpeedPx);
  assert.ok(w2.basePoints > w1.basePoints);
  assert.ok(w12.orderTimeLimitSec >= 7.5);
});

test('pedidos VIP aparecen cada 5 órdenes y multiplicador de combo escala de x1 a x4', () => {
  const normalOrder = createGiftOrder({ orderId: 3, wave: 2, randomBox: 0.1, randomRibbon: 0.5, randomCharm: 0.9 });
  const vipOrder = createGiftOrder({ orderId: 5, wave: 2, randomBox: 0.1, randomRibbon: 0.5, randomCharm: 0.9 });

  assert.equal(normalOrder.isVip, false);
  assert.equal(vipOrder.isVip, true);
  assert.ok(vipOrder.timeLimitSec > normalOrder.timeLimitSec);

  assert.equal(computeComboMultiplier(0), 1);
  assert.equal(computeComboMultiplier(1), 1);
  assert.equal(computeComboMultiplier(2), 2);
  assert.equal(computeComboMultiplier(4), 3);
  assert.equal(computeComboMultiplier(6), 4);
  assert.equal(computeComboMultiplier(20), 4);
});

test('armado correcto de piezas habilita carga, suma puntaje, combo y avanza oleada en Modo Minijuego', () => {
  const rng = makeDeterministicRng(0.23);
  const state = createGiftWorkshopState({ mode: 'minigame', rng });

  assert.equal(state.lives, GIFT_WORKSHOP_MAX_LIVES);
  assert.equal(state.queue.length, 2);

  // Carga 4 paquetes perfectos para cruzar a Oleada 2
  let sawWaveAdvance = false;
  for (let i = 0; i < GIFT_PACKAGES_PER_WAVE; i++) {
    while (!isOrderReadyToLoad(state.activeOrder)) {
      const stage = getActiveOrderStage(state.activeOrder);
      assert.notEqual(stage, 'load');
      const expected = getExpectedChoiceForStep(state.activeOrder, stage);
      const stepRes = applyPartSelection(state, expected);
      assert.equal(stepRes.status, 'step_ok');
      assert.ok(stepRes.pointsDelta > 0);
    }

    const loadRes = loadCompletedPackage(state, rng);
    assert.equal(loadRes.loaded, true);
    assert.equal(loadRes.isPerfect, true);
    assert.equal(loadRes.isExpress, true);
    assert.ok(loadRes.pointsEarned > 0);
    if (loadRes.waveAdvanced) {
      sawWaveAdvance = true;
      assert.equal(loadRes.newWave, 2);
    }
  }

  assert.equal(sawWaveAdvance, true);
  assert.equal(state.packagesLoaded, GIFT_PACKAGES_PER_WAVE);
  assert.equal(state.combo, GIFT_PACKAGES_PER_WAVE);
  assert.equal(state.bestCombo, GIFT_PACKAGES_PER_WAVE);
  assert.ok(state.score > 400);
});

test('pieza incorrecta rompe combo y descuenta puntos/tiempo en Modo Minijuego sin bajar de cero', () => {
  const rng = makeDeterministicRng(0.41);
  const state = createGiftWorkshopState({ mode: 'minigame', rng });
  const stage = getActiveOrderStage(state.activeOrder);
  assert.equal(stage, 'box');

  const expected = getExpectedChoiceForStep(state.activeOrder, stage);
  const wrong = ((expected + 1) % 3) as GiftPartChoiceIndex;
  const beforeTime = state.activeOrder.timeRemainingSec;

  const wrongRes = applyPartSelection(state, wrong);
  assert.equal(wrongRes.status, 'wrong_part');
  assert.equal(state.score, 0);
  assert.equal(state.mistakes, 1);
  assert.equal(state.combo, 0);
  assert.ok(state.activeOrder.timeRemainingSec < beforeTime);
  assert.equal(state.lives, GIFT_WORKSHOP_MAX_LIVES);
});

test('en Modo Minijuego expirar 3 pedidos agota las 3 vidas y dispara Game Over', () => {
  const rng = makeDeterministicRng(0.67);
  const state = createGiftWorkshopState({ mode: 'minigame', rng });

  for (let life = GIFT_WORKSHOP_MAX_LIVES - 1; life >= 0; life--) {
    let expired = false;
    let gameOver = false;
    for (let tick = 0; tick < 300; tick++) {
      const res = stepGiftWorkshopTimer(state, 0.1, rng);
      if (res.orderExpired) {
        expired = true;
        gameOver = res.isGameOver;
        assert.equal(res.remainingLives, life);
        break;
      }
    }
    assert.equal(expired, true);
    assert.equal(gameOver, life === 0);
  }

  assert.equal(state.finished, true);
  assert.equal(state.finishReason, 'out_of_lives');
  assert.equal(state.lives, 0);
});

test('en Modo Historia nunca hay Game Over punitivo por tiempo ni errores y concluye al cargar la meta', () => {
  const rng = makeDeterministicRng(0.11);
  const target = 4;
  const state = createGiftWorkshopState({ mode: 'story', storyTargetPackages: target, rng });

  // Simula 60 segundos de inactividad: nunca expira ni descuenta vidas
  for (let i = 0; i < 600; i++) {
    const res = stepGiftWorkshopTimer(state, 0.1, rng);
    assert.equal(res.orderExpired, false);
    assert.equal(res.isGameOver, false);
  }
  assert.equal(state.lives, GIFT_WORKSHOP_MAX_LIVES);
  assert.equal(state.finished, false);

  // Error de pieza en historia no descuenta tiempo ni vidas ni puntaje
  const firstStage = getActiveOrderStage(state.activeOrder);
  assert.notEqual(firstStage, 'load');
  const wrong = ((getExpectedChoiceForStep(state.activeOrder, firstStage) + 1) % 3) as GiftPartChoiceIndex;
  const errRes = applyPartSelection(state, wrong);
  assert.equal(errRes.status, 'wrong_part');
  assert.equal(errRes.timePenaltySec, 0);
  assert.equal(errRes.pointsDelta, 0);

  // Completa los 4 paquetes meta
  for (let i = 0; i < target; i++) {
    while (!isOrderReadyToLoad(state.activeOrder)) {
      const st = getActiveOrderStage(state.activeOrder);
      assert.notEqual(st, 'load');
      applyPartSelection(state, getExpectedChoiceForStep(state.activeOrder, st));
    }
    const loadRes = loadCompletedPackage(state, rng);
    assert.equal(loadRes.loaded, true);
    assert.equal(loadRes.pointsEarned, 0);
    assert.equal(loadRes.goalReached, i === target - 1);
  }

  assert.equal(state.finished, true);
  assert.equal(state.finishReason, 'goal_reached');
  assert.equal(computeWorkshopProgress(state.packagesLoaded, target), 1);
});

test('adaptador de vehículos entrega perfiles válidos para Ocelot, Cheyenne y Humvee', () => {
  for (const id of ['ocelot', 'cheyenne', 'humvee'] as const) {
    const profile = getVehicleWorkshopProfile(id);
    assert.equal(profile.vehicleId, id);
    assert.ok(profile.cargoBayLabel.length > 0);
    assert.ok(profile.dockScaleFactor > 0);
  }
});
