import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  buildCharacterPoseFrameName,
  resolveCharacterRenderPlan,
} from '../src/rules/characterPoses.ts';

// Carga real de frames empacados en atlas_characters.json para validar presencia en disco
const atlasPath = path.resolve(process.cwd(), 'public/assets/atlas_characters.json');
const atlasData = JSON.parse(fs.readFileSync(atlasPath, 'utf-8')) as {
  frames: Record<string, unknown>;
};
const ATLAS_CHARACTER_FRAMES = new Set(Object.keys(atlasData.frames));

const ALL_BRAVO_POSES = new Set([
  'bravo_pose_salute',
  'bravo_pose_thumbsup',
  'bravo_pose_walk',
  'bravo_pose_walk_tablet',
  'bravo_pose_run',
  'bravo_pose_jump',
  'bravo_pose_board_car',
]);

const VICTORIA_CURRENT_POSES = new Set(['victoria_pose_salute']);

test('usa las nuevas siluetas de atlas_characters para saludar, pulgar, tableta, saltar y abordar', () => {
  const hasPose = (f: string) => ALL_BRAVO_POSES.has(f);
  const noLegacy = () => false;

  const salute = resolveCharacterRenderPlan({
    prefix: 'bravo',
    facing: 'front',
    gesture: 'salute',
    sitting: false,
    isMoving: false,
    visualMode: 'auto',
    hasPoseFrame: hasPose,
    hasLegacyFullFrame: noLegacy,
  });
  assert.deepEqual(salute, {
    kind: 'pose_atlas',
    atlasKey: 'atlas_characters',
    frame: 'bravo_pose_salute',
    flipX: false,
    pose: 'salute',
  });

  const thumbs = resolveCharacterRenderPlan({
    prefix: 'bravo',
    facing: 'front',
    gesture: 'thumbsup',
    sitting: false,
    isMoving: false,
    visualMode: 'auto',
    hasPoseFrame: hasPose,
    hasLegacyFullFrame: noLegacy,
  });
  assert.equal(thumbs.kind, 'pose_atlas');
  assert.equal(thumbs.frame, 'bravo_pose_thumbsup');

  const tabletLeft = resolveCharacterRenderPlan({
    prefix: 'bravo',
    facing: 'left',
    gesture: 'tablet',
    sitting: false,
    isMoving: false,
    visualMode: 'auto',
    hasPoseFrame: hasPose,
    hasLegacyFullFrame: noLegacy,
  });
  assert.deepEqual(tabletLeft, {
    kind: 'pose_atlas',
    atlasKey: 'atlas_characters',
    frame: 'bravo_pose_walk_tablet',
    flipX: true,
    pose: 'walk_tablet',
  });

  const jump = resolveCharacterRenderPlan({
    prefix: 'bravo',
    facing: 'right',
    gesture: 'jump',
    sitting: false,
    isMoving: false,
    visualMode: 'auto',
    hasPoseFrame: hasPose,
    hasLegacyFullFrame: noLegacy,
  });
  assert.equal(jump.kind, 'pose_atlas');
  assert.equal(jump.frame, 'bravo_pose_jump');
  assert.equal(jump.flipX, false);

  const board = resolveCharacterRenderPlan({
    prefix: 'bravo',
    facing: 'right',
    gesture: 'board_car',
    sitting: false,
    isMoving: false,
    visualMode: 'auto',
    hasPoseFrame: hasPose,
    hasLegacyFullFrame: noLegacy,
  });
  assert.equal(board.kind, 'pose_atlas');
  assert.equal(board.frame, 'bravo_pose_board_car');
});

test('al caminar o correr horizontalmente usa walk/run y espejea hacia la izquierda', () => {
  const hasPose = (f: string) => ALL_BRAVO_POSES.has(f);
  const noLegacy = () => false;

  const walkLeft = resolveCharacterRenderPlan({
    prefix: 'bravo',
    facing: 'left',
    gesture: 'idle',
    sitting: false,
    isMoving: true,
    visualMode: 'auto',
    hasPoseFrame: hasPose,
    hasLegacyFullFrame: noLegacy,
  });
  assert.deepEqual(walkLeft, {
    kind: 'pose_atlas',
    atlasKey: 'atlas_characters',
    frame: buildCharacterPoseFrameName('bravo', 'walk'),
    flipX: true,
    pose: 'walk',
  });

  const runRight = resolveCharacterRenderPlan({
    prefix: 'bravo',
    facing: 'right',
    gesture: 'idle',
    sitting: false,
    isMoving: true,
    isRunning: true,
    visualMode: 'auto',
    hasPoseFrame: hasPose,
    hasLegacyFullFrame: noLegacy,
  });
  assert.deepEqual(runRight, {
    kind: 'pose_atlas',
    atlasKey: 'atlas_characters',
    frame: 'bravo_pose_run',
    flipX: false,
    pose: 'run',
  });
});

test('resuelve todas las 7 poses de Victoria directamente desde atlas_characters.json', () => {
  const hasPose = (f: string) => ATLAS_CHARACTER_FRAMES.has(f);
  const noLegacy = () => false;

  const expectedStaticGestures = [
    { gesture: 'salute' as const, facing: 'front' as const, frame: 'victoria_pose_salute', flipX: false },
    { gesture: 'thumbsup' as const, facing: 'front' as const, frame: 'victoria_pose_thumbsup', flipX: false },
    { gesture: 'tablet' as const, facing: 'left' as const, frame: 'victoria_pose_walk_tablet', flipX: true },
    { gesture: 'jump' as const, facing: 'right' as const, frame: 'victoria_pose_jump', flipX: false },
    { gesture: 'board_car' as const, facing: 'right' as const, frame: 'victoria_pose_board_car', flipX: false },
  ];

  for (const item of expectedStaticGestures) {
    assert.equal(hasPose(item.frame), true, `falta frame en atlas_characters.json: ${item.frame}`);
    const plan = resolveCharacterRenderPlan({
      prefix: 'victoria',
      facing: item.facing,
      gesture: item.gesture,
      sitting: false,
      isMoving: false,
      visualMode: 'auto',
      hasPoseFrame: hasPose,
      hasLegacyFullFrame: noLegacy,
    });
    assert.equal(plan.kind, 'pose_atlas');
    assert.equal(plan.frame, item.frame);
    assert.equal(plan.flipX, item.flipX);
  }

  const walkLeft = resolveCharacterRenderPlan({
    prefix: 'victoria',
    facing: 'left',
    gesture: 'idle',
    sitting: false,
    isMoving: true,
    visualMode: 'auto',
    hasPoseFrame: hasPose,
    hasLegacyFullFrame: noLegacy,
  });
  assert.deepEqual(walkLeft, {
    kind: 'pose_atlas',
    atlasKey: 'atlas_characters',
    frame: 'victoria_pose_walk',
    flipX: true,
    pose: 'walk',
  });

  const runRight = resolveCharacterRenderPlan({
    prefix: 'victoria',
    facing: 'right',
    gesture: 'idle',
    sitting: false,
    isMoving: true,
    isRunning: true,
    visualMode: 'auto',
    hasPoseFrame: hasPose,
    hasLegacyFullFrame: noLegacy,
  });
  assert.deepEqual(runRight, {
    kind: 'pose_atlas',
    atlasKey: 'atlas_characters',
    frame: 'victoria_pose_run',
    flipX: false,
    pose: 'run',
  });
});

test('resuelve todas las 7 poses de Santa y Bravo directamente desde atlas_characters.json', () => {
  const hasPose = (f: string) => ATLAS_CHARACTER_FRAMES.has(f);
  const noLegacy = () => false;

  for (const prefix of ['santa', 'bravo'] as const) {
    const expectedStaticGestures = [
      { gesture: 'salute' as const, facing: 'front' as const, frame: `${prefix}_pose_salute`, flipX: false },
      { gesture: 'thumbsup' as const, facing: 'front' as const, frame: `${prefix}_pose_thumbsup`, flipX: false },
      { gesture: 'tablet' as const, facing: 'left' as const, frame: `${prefix}_pose_walk_tablet`, flipX: true },
      { gesture: 'jump' as const, facing: 'right' as const, frame: `${prefix}_pose_jump`, flipX: false },
      { gesture: 'board_car' as const, facing: 'right' as const, frame: `${prefix}_pose_board_car`, flipX: false },
    ];

    for (const item of expectedStaticGestures) {
      assert.equal(hasPose(item.frame), true, `falta frame en atlas_characters.json: ${item.frame}`);
      const plan = resolveCharacterRenderPlan({
        prefix,
        facing: item.facing,
        gesture: item.gesture,
        sitting: false,
        isMoving: false,
        visualMode: 'auto',
        hasPoseFrame: hasPose,
        hasLegacyFullFrame: noLegacy,
      });
      assert.equal(plan.kind, 'pose_atlas');
      assert.equal(plan.frame, item.frame);
      assert.equal(plan.flipX, item.flipX);
    }

    const walkLeft = resolveCharacterRenderPlan({
      prefix,
      facing: 'left',
      gesture: 'idle',
      sitting: false,
      isMoving: true,
      visualMode: 'auto',
      hasPoseFrame: hasPose,
      hasLegacyFullFrame: noLegacy,
    });
    assert.deepEqual(walkLeft, {
      kind: 'pose_atlas',
      atlasKey: 'atlas_characters',
      frame: `${prefix}_pose_walk`,
      flipX: true,
      pose: 'walk',
    });

    const runRight = resolveCharacterRenderPlan({
      prefix,
      facing: 'right',
      gesture: 'idle',
      sitting: false,
      isMoving: true,
      isRunning: true,
      visualMode: 'auto',
      hasPoseFrame: hasPose,
      hasLegacyFullFrame: noLegacy,
    });
    assert.deepEqual(runRight, {
      kind: 'pose_atlas',
      atlasKey: 'atlas_characters',
      frame: `${prefix}_pose_run`,
      flipX: false,
      pose: 'run',
    });
  }
});

test('respalda limpiamente cuando falta una pose en atlas_characters sin romper renderizado', () => {
  const hasPose = (f: string) => VICTORIA_CURRENT_POSES.has(f);
  const hasLegacy = (f: string) => f === 'victoria_full_salute';

  // Saludo sí existe en las nuevas siluetas
  const salute = resolveCharacterRenderPlan({
    prefix: 'victoria',
    facing: 'front',
    gesture: 'salute',
    sitting: false,
    isMoving: false,
    visualMode: 'auto',
    hasPoseFrame: hasPose,
    hasLegacyFullFrame: hasLegacy,
  });
  assert.equal(salute.kind, 'pose_atlas');
  assert.equal(salute.frame, 'victoria_pose_salute');

  // Pulgar arriba y tableta usan rig modular hasta que se agreguen los PNG de Victoria
  const thumbs = resolveCharacterRenderPlan({
    prefix: 'victoria',
    facing: 'front',
    gesture: 'thumbsup',
    sitting: false,
    isMoving: false,
    visualMode: 'auto',
    hasPoseFrame: hasPose,
    hasLegacyFullFrame: hasLegacy,
  });
  assert.deepEqual(thumbs, { kind: 'modular' });

  // Caminata lateral respalda en vista estática full_right hasta generar victoria_walk.png
  const walk = resolveCharacterRenderPlan({
    prefix: 'victoria',
    facing: 'right',
    gesture: 'idle',
    sitting: false,
    isMoving: true,
    visualMode: 'auto',
    hasPoseFrame: hasPose,
    hasLegacyFullFrame: hasLegacy,
  });
  assert.deepEqual(walk, {
    kind: 'legacy_static',
    atlasKey: 'atlas_entities',
    frame: 'victoria_full_right',
    flipX: false,
  });

  // Abordar vehículo respalda en su silueta de saludo para evitar saltos de estilo
  const board = resolveCharacterRenderPlan({
    prefix: 'victoria',
    facing: 'right',
    gesture: 'board_car',
    sitting: false,
    isMoving: false,
    visualMode: 'auto',
    hasPoseFrame: hasPose,
    hasLegacyFullFrame: hasLegacy,
  });
  assert.equal(board.kind, 'pose_atlas');
  assert.equal(board.frame, 'victoria_pose_salute');
});
