import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CONSTELLATION_TEMPLATES,
  LANTERN_IGNITE_POINTS,
  LANTERN_ROUTE_MAX_LIVES,
  LANTERN_SECTORS_PER_WAVE,
  LANTERN_STORY_TARGET_SECTORS,
  SHOOTING_STAR_BASE_POINTS,
  STAR_TRACE_POINTS,
  collectShootingStarBonus,
  computeLanternComboMultiplier,
  computeLanternStoryProgress,
  computeLanternWaveProfile,
  createLanternRouteState,
  createSectorChallenge,
  getLanternRouteModeRules,
  igniteTrailLantern,
  resolveLanternRouteMode,
  stepLanternRouteTimer,
  traceConstellationStar,
} from '../src/rules/lanternConstellationGameplay.ts';

function makeDeterministicRng(seed = 0.31): () => number {
  let state = seed;
  return () => {
    state = (state * 9301 + 49297) % 233280;
    return state / 233280;
  };
}

test('resolución de modalidad separa Modo Historia (sin vidas) y Modo Minijuego (3 vidas + ranking)', () => {
  assert.equal(resolveLanternRouteMode({ launchSource: 'letter' }), 'story');
  assert.equal(resolveLanternRouteMode({ launchSource: 'minigames_panel' }), 'minigame');
  assert.equal(resolveLanternRouteMode({ launchSource: 'showroom' }), 'minigame');
  assert.equal(resolveLanternRouteMode({ hasChristmasLetter: true }), 'story');
  assert.equal(resolveLanternRouteMode({ hasChristmasLetter: false }), 'minigame');
  assert.equal(
    resolveLanternRouteMode({ launchSource: 'letter', explicitMode: 'minigame' }),
    'minigame'
  );

  const story = getLanternRouteModeRules('story');
  assert.equal(story.targetSectors, LANTERN_STORY_TARGET_SECTORS);
  assert.equal(story.hasLifeLimit, false);
  assert.equal(story.tracksTimeOnly, true);
  assert.equal(story.rankingEnabled, false);

  const minigame = getLanternRouteModeRules('minigame');
  assert.equal(minigame.targetSectors, null);
  assert.equal(minigame.hasLifeLimit, true);
  assert.equal(minigame.tracksTimeOnly, false);
  assert.equal(minigame.rankingEnabled, true);
});

test('catálogo de constelaciones navideñas mantiene coordenadas normalizadas válidas', () => {
  assert.ok(CONSTELLATION_TEMPLATES.length >= 8);
  for (const tpl of CONSTELLATION_TEMPLATES) {
    assert.ok(tpl.name.length > 0);
    assert.ok(tpl.nodes.length >= 4 && tpl.nodes.length <= 6);
    for (const pt of tpl.nodes) {
      assert.ok(pt.nx >= 0.05 && pt.nx <= 0.95);
      assert.ok(pt.ny >= 0.05 && pt.ny <= 0.95);
    }
    if (tpl.decorativeClosingEdge) {
      const [a, b] = tpl.decorativeClosingEdge;
      assert.ok(a >= 0 && a < tpl.nodes.length);
      assert.ok(b >= 0 && b < tpl.nodes.length);
    }
  }
});

test('dificultad progresiva escala faroles, nivel de constelación, puntaje base y respeta piso de tiempo', () => {
  const w1 = computeLanternWaveProfile(0);
  const w2 = computeLanternWaveProfile(LANTERN_SECTORS_PER_WAVE);
  const w4 = computeLanternWaveProfile(LANTERN_SECTORS_PER_WAVE * 3);
  const w15 = computeLanternWaveProfile(LANTERN_SECTORS_PER_WAVE * 14);

  assert.equal(w1.wave, 1);
  assert.equal(w1.lanternCount, 2);
  assert.equal(w1.maxTier, 1);

  assert.equal(w2.wave, 2);
  assert.equal(w2.lanternCount, 3);
  assert.equal(w2.maxTier, 2);
  assert.ok(w2.sectorTimeLimitSec < w1.sectorTimeLimitSec);
  assert.ok(w2.basePoints > w1.basePoints);

  assert.equal(w4.wave, 4);
  assert.equal(w4.lanternCount, 4);
  assert.equal(w4.maxTier, 3);

  assert.ok(w15.sectorTimeLimitSec >= 11.0);
});

test('constelaciones doradas salen cada 4 sectores y multiplicador escala de x1 a x4', () => {
  const rng = makeDeterministicRng(0.19);
  const normal = createSectorChallenge({ sectorNumber: 3, wave: 2, rng });
  const golden = createSectorChallenge({ sectorNumber: 4, wave: 2, rng });

  assert.equal(normal.isGolden, false);
  assert.equal(golden.isGolden, true);
  assert.ok(golden.timeLimitSec > normal.timeLimitSec);

  assert.equal(computeLanternComboMultiplier(0), 1);
  assert.equal(computeLanternComboMultiplier(1), 1);
  assert.equal(computeLanternComboMultiplier(2), 2);
  assert.equal(computeLanternComboMultiplier(4), 3);
  assert.equal(computeLanternComboMultiplier(6), 4);
  assert.equal(computeLanternComboMultiplier(18), 4);
});

test('encender todos los faroles desbloquea el trazo de constelación y completa sectores con racha', () => {
  const rng = makeDeterministicRng(0.42);
  const state = createLanternRouteState({ mode: 'minigame', rng });

  assert.equal(state.lives, LANTERN_ROUTE_MAX_LIVES);
  assert.equal(state.activeSector.phase, 'lanterns');

  // Intentar trazar estrellas antes de encender faroles se ignora limpiamente
  const premature = traceConstellationStar(state, 0, rng);
  assert.equal(premature.status, 'ignored');

  let sawWaveAdvance = false;
  for (let s = 0; s < LANTERN_SECTORS_PER_WAVE; s++) {
    // Fase 1: encender faroles del sector
    const totalLanterns = state.activeSector.lanterns.length;
    for (let i = 0; i < totalLanterns; i++) {
      const litRes = igniteTrailLantern(state, i);
      assert.equal(litRes.status, 'lit');
      assert.equal(litRes.pointsDelta, LANTERN_IGNITE_POINTS);
      assert.equal(litRes.allLanternsLit, i === totalLanterns - 1);
    }
    // Re-encender un farol ya prendido se ignora
    assert.equal(igniteTrailLantern(state, 0).status, 'ignored');
    assert.equal(state.activeSector.phase, 'constellation');

    // Fase 2: trazar estrellas en secuencia
    const totalStars = state.activeSector.stars.length;
    for (let k = 0; k < totalStars; k++) {
      const traceRes = traceConstellationStar(state, k, rng);
      assert.equal(traceRes.status, 'star_lit');
      if (k < totalStars - 1) {
        assert.equal(traceRes.constellationCompleted, false);
        assert.equal(traceRes.pointsEarned, STAR_TRACE_POINTS);
      } else {
        assert.equal(traceRes.constellationCompleted, true);
        assert.equal(traceRes.isPerfect, true);
        assert.equal(traceRes.isSwift, true);
        assert.ok(traceRes.pointsEarned > STAR_TRACE_POINTS);
        assert.ok(traceRes.completedTemplateName !== null);
        if (traceRes.waveAdvanced) {
          sawWaveAdvance = true;
          assert.equal(traceRes.newWave, 2);
        }
      }
    }
  }

  assert.equal(sawWaveAdvance, true);
  assert.equal(state.sectorsCompleted, LANTERN_SECTORS_PER_WAVE);
  assert.equal(state.combo, LANTERN_SECTORS_PER_WAVE);
  assert.equal(state.bestCombo, LANTERN_SECTORS_PER_WAVE);
  assert.ok(state.score > 450);
});

test('estrella fuera de orden rompe combo y penaliza puntos/tiempo en Modo Minijuego sin bajar de 0', () => {
  const rng = makeDeterministicRng(0.55);
  const state = createLanternRouteState({ mode: 'minigame', rng });

  // Enciende los faroles para entrar a la fase de constelación
  for (let i = 0; i < state.activeSector.lanterns.length; i++) {
    igniteTrailLantern(state, i);
  }
  state.combo = 3;
  const beforeScore = state.score;
  const beforeTime = state.activeSector.timeRemainingSec;

  // Intenta marcar la estrella 3 cuando toca la estrella 1 (índice 0)
  const wrong = traceConstellationStar(state, 2, rng);
  assert.equal(wrong.status, 'wrong_star');
  assert.equal(wrong.expectedStarIndex, 0);
  assert.equal(state.combo, 0);
  assert.equal(state.mistakes, 1);
  assert.ok(state.score < beforeScore);
  assert.ok(state.score >= 0);
  assert.ok(state.activeSector.timeRemainingSec < beforeTime);
  assert.equal(state.lives, LANTERN_ROUTE_MAX_LIVES);
});

test('estrella fugaz otorga bono multiplicado y recupera tiempo acotado al límite del sector', () => {
  const rng = makeDeterministicRng(0.77);
  const state = createLanternRouteState({ mode: 'minigame', rng });
  state.combo = 4; // multiplicador x3
  state.activeSector.timeRemainingSec = Math.max(1, state.activeSector.timeLimitSec - 5);

  const bonus = collectShootingStarBonus(state);
  assert.equal(bonus.collected, true);
  assert.equal(bonus.multiplier, 3);
  assert.equal(bonus.pointsEarned, SHOOTING_STAR_BASE_POINTS * 3);
  assert.ok(bonus.timeRestoredSec > 0);
  assert.ok(state.activeSector.timeRemainingSec <= state.activeSector.timeLimitSec);
  assert.equal(state.shootingStarsCaught, 1);
});

test('en Modo Minijuego agotar 3 sectores descuenta 3 vidas y dispara Game Over', () => {
  const rng = makeDeterministicRng(0.83);
  const state = createLanternRouteState({ mode: 'minigame', rng });

  for (let remaining = LANTERN_ROUTE_MAX_LIVES - 1; remaining >= 0; remaining--) {
    let expired = false;
    let gameOver = false;
    for (let tick = 0; tick < 350; tick++) {
      const res = stepLanternRouteTimer(state, 0.1, rng);
      if (res.sectorExpired) {
        expired = true;
        gameOver = res.isGameOver;
        assert.equal(res.remainingLives, remaining);
        break;
      }
    }
    assert.equal(expired, true);
    assert.equal(gameOver, remaining === 0);
  }

  assert.equal(state.finished, true);
  assert.equal(state.finishReason, 'out_of_lives');
  assert.equal(state.lives, 0);
});

test('en Modo Historia nunca hay Game Over punitivo por tiempo ni errores y concluye al completar la meta', () => {
  const rng = makeDeterministicRng(0.14);
  const target = 3;
  const state = createLanternRouteState({ mode: 'story', storyTargetSectors: target, rng });

  // Simula 60 segundos sin actividad: jamás expira ni resta vidas
  for (let i = 0; i < 600; i++) {
    const res = stepLanternRouteTimer(state, 0.1, rng);
    assert.equal(res.sectorExpired, false);
    assert.equal(res.isGameOver, false);
  }
  assert.equal(state.lives, LANTERN_ROUTE_MAX_LIVES);
  assert.equal(state.finished, false);

  for (let s = 0; s < target; s++) {
    for (let l = 0; l < state.activeSector.lanterns.length; l++) {
      const lRes = igniteTrailLantern(state, l);
      assert.equal(lRes.pointsDelta, 0);
    }

    // Un error en historia no resta puntos ni tiempo
    const wrong = traceConstellationStar(state, 2, rng);
    assert.equal(wrong.status, 'wrong_star');
    assert.equal(wrong.pointsDelta, 0);
    assert.equal(wrong.timePenaltySec, 0);

    const totalStars = state.activeSector.stars.length;
    for (let k = 0; k < totalStars; k++) {
      const sRes = traceConstellationStar(state, k, rng);
      assert.equal(sRes.status, 'star_lit');
      assert.equal(sRes.pointsEarned, 0);
      if (k === totalStars - 1) {
        assert.equal(sRes.goalReached, s === target - 1);
      }
    }
  }

  assert.equal(state.finished, true);
  assert.equal(state.finishReason, 'goal_reached');
  assert.equal(computeLanternStoryProgress(state.sectorsCompleted, target), 1);
});
