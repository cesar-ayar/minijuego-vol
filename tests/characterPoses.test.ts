import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildCharacterPoseFrameName,
  resolveCharacterRenderPlan,
} from '../src/rules/characterPoses.ts';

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

test('respalda limpiamente las poses aún pendientes de Victoria sin romper renderizado', () => {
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
