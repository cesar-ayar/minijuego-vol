// Reglas puras de resolución de siluetas y poses para TacticalCharacter (sin dependencias de Phaser)

import type {
  CharacterFacing,
  CharacterGesture,
  CharacterPoseName,
} from '@/types/game';

/** Modo visual soportado por TacticalCharacter. */
export type CharacterVisualMode = 'auto' | 'static' | 'modular';

/** Entrada de estado del personaje para decidir qué textura/frame renderizar. */
export interface CharacterPoseLookupInput {
  prefix: string;
  facing: CharacterFacing;
  gesture: CharacterGesture;
  sitting: boolean;
  isMoving: boolean;
  isRunning?: boolean;
  visualMode: CharacterVisualMode;
  /** Comprueba si `atlas_characters` contiene el frame de pose indicado. */
  hasPoseFrame: (frameName: string) => boolean;
  /** Comprueba si `atlas_entities` contiene el frame completo legacy indicado. */
  hasLegacyFullFrame: (frameName: string) => boolean;
}

/** Plan de renderizado resuelto para un personaje en un instante dado. */
export type CharacterRenderPlan =
  | {
      kind: 'pose_atlas';
      atlasKey: 'atlas_characters';
      frame: string;
      flipX: boolean;
      pose: CharacterPoseName;
    }
  | {
      kind: 'legacy_static';
      atlasKey: 'atlas_entities';
      frame: string;
      flipX: boolean;
    }
  | {
      kind: 'modular';
    };

/** Construye el nombre canónico de frame dentro de `atlas_characters`. */
export function buildCharacterPoseFrameName(prefix: string, pose: CharacterPoseName): string {
  return `${prefix}_pose_${pose}`;
}

/**
 * Resuelve si el personaje debe renderizarse con una de las nuevas siluetas de
 * `atlas_characters`, con su vista estática de `atlas_entities` o con el rig modular.
 *
 * Las siluetas laterales (`walk`, `run`, `walk_tablet`, `jump`, `board_car`) miran
 * a la derecha por defecto y se espejean (`flipX = true`) cuando `facing === 'left'`.
 */
export function resolveCharacterRenderPlan(
  input: CharacterPoseLookupInput
): CharacterRenderPlan {
  const {
    prefix,
    facing,
    gesture,
    sitting,
    isMoving,
    isRunning = false,
    visualMode,
    hasPoseFrame,
    hasLegacyFullFrame,
  } = input;

  if (visualMode === 'modular') {
    return { kind: 'modular' };
  }

  const legacyFull = (dir: CharacterFacing = facing): CharacterRenderPlan => ({
    kind: 'legacy_static',
    atlasKey: 'atlas_entities',
    frame: `${prefix}_full_${dir}`,
    flipX: false,
  });

  if (sitting) {
    return visualMode === 'static' ? legacyFull() : { kind: 'modular' };
  }

  const tryPose = (pose: CharacterPoseName, allowFlip: boolean): CharacterRenderPlan | null => {
    const frame = buildCharacterPoseFrameName(prefix, pose);
    if (!hasPoseFrame(frame)) return null;
    return {
      kind: 'pose_atlas',
      atlasKey: 'atlas_characters',
      frame,
      flipX: allowFlip && facing === 'left',
      pose,
    };
  };

  // 1. En movimiento: prioriza poses dinámicas laterales (run / walk_tablet / walk)
  if (isMoving) {
    if (gesture === 'tablet') {
      const tabletWalk = tryPose('walk_tablet', true) ?? tryPose('walk', true);
      if (tabletWalk) return tabletWalk;
    }

    if (isRunning || gesture === 'run') {
      const runPose = tryPose('run', true) ?? tryPose('walk', true);
      if (runPose) return runPose;
    }

    if (facing === 'left' || facing === 'right') {
      const walkPose = tryPose('walk', true);
      if (walkPose) return walkPose;
    }

    return legacyFull();
  }

  // 2. Detenido: resuelve según el gesto activo priorizando las nuevas siluetas
  switch (gesture) {
    case 'idle':
      return legacyFull();

    case 'salute': {
      const pose = tryPose('salute', false);
      if (pose) return pose;
      const legacySalute = `${prefix}_full_salute`;
      if (facing === 'front' && hasLegacyFullFrame(legacySalute)) {
        return {
          kind: 'legacy_static',
          atlasKey: 'atlas_entities',
          frame: legacySalute,
          flipX: false,
        };
      }
      return visualMode === 'static' ? legacyFull() : { kind: 'modular' };
    }

    case 'wave': {
      const pose = tryPose('salute', false) ?? tryPose('thumbsup', false);
      if (pose) return pose;
      return visualMode === 'static' ? legacyFull() : { kind: 'modular' };
    }

    case 'thumbsup': {
      const pose = tryPose('thumbsup', false);
      if (pose) return pose;
      return visualMode === 'static' ? legacyFull() : { kind: 'modular' };
    }

    case 'tablet': {
      const pose = tryPose('walk_tablet', true);
      if (pose) return pose;
      return visualMode === 'static' ? legacyFull() : { kind: 'modular' };
    }

    case 'walk':
      return tryPose('walk', true) ?? legacyFull();

    case 'run':
      return tryPose('run', true) ?? tryPose('walk', true) ?? legacyFull();

    case 'jump':
      return tryPose('jump', true) ?? tryPose('thumbsup', false) ?? legacyFull();

    case 'board_car':
      return (
        tryPose('board_car', true) ??
        tryPose('thumbsup', false) ??
        tryPose('salute', false) ??
        legacyFull()
      );

    case 'aim':
    case 'drive':
      return visualMode === 'static' ? legacyFull() : { kind: 'modular' };
  }
}
