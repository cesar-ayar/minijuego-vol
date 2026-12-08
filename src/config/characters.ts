// Configuración calibrada de rigging modular y vistas estáticas (V_Bravo_Victoria / V_Santa)

import type { CharacterId } from '@/types/game';

/** Anclaje fino de un brazo de gesto respecto al origen del personaje. */
export interface GestureArmAnchor {
  x: number;
  y: number;
  originX: number;
  originY: number;
  scaleX?: number;
  scaleY?: number;
  angleDeg?: number;
  /** True si el brazo debe dibujarse por delante del chaleco/cabeza (ej. saludo, tableta o pulgar). */
  inFrontOfTorso: boolean;
  /** Qué brazo de reposo queda oculto al activar este gesto. */
  replacesSide: 'left' | 'right';
}

/** Especificación completa de ensamblaje y cuerpo estático para cada personaje. */
export interface CharacterSpec {
  id: CharacterId;
  displayName: string;
  rank: string;
  prefix: string;
  baseScale: number;
  /** Coordenada Y local de la planta de las botas (referencia común entre estático y modular). */
  feetY: number;
  /** Desplazamientos calibrados al píxel para unir cabeza, torso, brazos y piernas en un solo cuerpo. */
  offsets: {
    headY: number;
    torsoY: number;
    legsY: number;
    leftArmX: number;
    rightArmX: number;
    armY: number;
  };
  gestures: {
    salute: GestureArmAnchor;
    thumbsup: GestureArmAnchor;
    tablet: GestureArmAnchor;
  };
}

/** Especificaciones calibradas de Bravo, Victoria y Comandante Santa. */
export const CHARACTER_SPECS: Record<CharacterId, CharacterSpec> = {
  victoria: {
    id: 'victoria',
    displayName: 'Teniente Victoria',
    rank: 'Coordinadora de Logística Navideña',
    prefix: 'victoria',
    baseScale: 0.56,
    feetY: 170,
    offsets: {
      headY: -22,
      torsoY: 14,
      legsY: 170,
      leftArmX: -38,
      rightArmX: 38,
      armY: -20,
    },
    gestures: {
      salute: {
        x: -35,
        y: -26,
        originX: 0.8,
        originY: 0.85,
        scaleX: 1.02,
        scaleY: 1.16,
        angleDeg: 4,
        inFrontOfTorso: true,
        replacesSide: 'left',
      },
      thumbsup: {
        x: 35,
        y: -8,
        originX: 0.16,
        originY: 0.16,
        inFrontOfTorso: true,
        replacesSide: 'right',
      },
      tablet: {
        x: 36,
        y: -14,
        originX: 0.22,
        originY: 0.2,
        inFrontOfTorso: true,
        replacesSide: 'right',
      },
    },
  },

  bravo: {
    id: 'bravo',
    displayName: 'Sargento Bravo',
    rank: 'Jefe de Convoy y Seguridad Invernal',
    prefix: 'bravo',
    baseScale: 0.56,
    feetY: 170,
    offsets: {
      headY: -19,
      torsoY: 20,
      legsY: 170,
      leftArmX: -48,
      rightArmX: 48,
      armY: -16,
    },
    gestures: {
      salute: {
        x: -46,
        y: -24,
        originX: 0.8,
        originY: 0.86,
        scaleX: 1.05,
        scaleY: 1.24,
        angleDeg: 6,
        inFrontOfTorso: true,
        replacesSide: 'left',
      },
      thumbsup: {
        x: 47,
        y: -10,
        originX: 0.16,
        originY: 0.16,
        inFrontOfTorso: true,
        replacesSide: 'right',
      },
      tablet: {
        x: 46,
        y: -14,
        originX: 0.78,
        originY: 0.2,
        inFrontOfTorso: true,
        replacesSide: 'right',
      },
    },
  },

  santa: {
    id: 'santa',
    displayName: 'Comandante Santa',
    rank: 'Mando Supremo del Polo Norte',
    prefix: 'santa',
    baseScale: 0.56,
    feetY: 170,
    offsets: {
      headY: -22,
      torsoY: 18,
      legsY: 170,
      leftArmX: -62,
      rightArmX: 62,
      armY: -16,
    },
    gestures: {
      salute: {
        x: -52,
        y: -24,
        originX: 0.8,
        originY: 0.86,
        scaleX: 1.08,
        scaleY: 1.28,
        angleDeg: 6,
        inFrontOfTorso: true,
        replacesSide: 'left',
      },
      thumbsup: {
        x: 56,
        y: -12,
        originX: 0.16,
        originY: 0.16,
        inFrontOfTorso: true,
        replacesSide: 'right',
      },
      tablet: {
        x: 54,
        y: -14,
        originX: 0.78,
        originY: 0.2,
        inFrontOfTorso: true,
        replacesSide: 'right',
      },
    },
  },
};
