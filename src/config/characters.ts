// Configuración de rigging modular por piezas para Teniente Victoria, Bravo y Santa

import type { CharacterId } from '@/types/game';

/** Puntos de articulación relativos al centro del torso para cada personaje. */
export interface CharacterSpec {
  id: CharacterId;
  displayName: string;
  rank: string;
  prefix: string;
  baseScale: number;
  offsets: {
    headY: number;
    torsoY: number;
    legsY: number;
    leftArmX: number;
    rightArmX: number;
    armY: number;
  };
}

/** Especificaciones de ensamblaje de los personajes principales del Plan Navidad-III-E. */
export const CHARACTER_SPECS: Record<CharacterId, CharacterSpec> = {
  victoria: {
    id: 'victoria',
    displayName: 'Teniente Victoria',
    rank: 'Coordinadora de Logística Navideña',
    prefix: 'victoria',
    baseScale: 0.62,
    offsets: {
      headY: -98,
      torsoY: -10,
      legsY: 66,
      leftArmX: -48,
      rightArmX: 48,
      armY: -30,
    },
  },
  bravo: {
    id: 'bravo',
    displayName: 'Teniente Bravo',
    rank: 'Jefe de Convoy y Seguridad Invernal',
    prefix: 'bravo',
    baseScale: 0.62,
    offsets: {
      headY: -108,
      torsoY: -8,
      legsY: 72,
      leftArmX: -56,
      rightArmX: 56,
      armY: -32,
    },
  },
  santa: {
    id: 'santa',
    displayName: 'Comandante Santa',
    rank: 'Mando Supremo del Polo Norte',
    prefix: 'santa',
    baseScale: 0.6,
    offsets: {
      headY: -116,
      torsoY: -6,
      legsY: 78,
      leftArmX: -66,
      rightArmX: 66,
      armY: -28,
    },
  },
};
