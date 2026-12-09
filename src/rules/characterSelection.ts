// Reglas puras y catálogo del selector de personaje del Momento 3 (sin dependencias de Phaser)

import type { CharacterGesture, PlayableCharacterId } from '@/types/game';

/** Metadatos de presentación para cada sargento seleccionable. */
export interface PlayableCharacterOption {
  id: PlayableCharacterId;
  displayName: string;
  shortLabel: string;
  role: string;
  specialty: string;
  motto: string;
  accentColor: number;
  accentHex: string;
  selectedGesture: CharacterGesture;
}

/** Orden oficial de presentación en el Momento 3: Sargento Bravo y Sargento Victoria. */
export const PLAYABLE_CHARACTER_ORDER: readonly PlayableCharacterId[] = ['bravo', 'victoria'];

/** Personaje predeterminado al iniciar una sesión nueva en el kiosco. */
export const DEFAULT_PLAYABLE_CHARACTER: PlayableCharacterId = 'bravo';

/** Catálogo descriptivo de los dos sargentos jugables. */
export const PLAYABLE_CHARACTER_OPTIONS: Record<PlayableCharacterId, PlayableCharacterOption> = {
  bravo: {
    id: 'bravo',
    displayName: 'Sargento Bravo',
    shortLabel: 'SGTO. BRAVO',
    role: 'Jefe de Convoy y Seguridad Invernal',
    specialty: 'Escolta táctica y patrulla en nieve',
    motto: '«¡A sus órdenes! Guiaré el convoy seguro hasta el Polo Norte.»',
    accentColor: 0xe6a83a,
    accentHex: '#ffe082',
    selectedGesture: 'salute',
  },
  victoria: {
    id: 'victoria',
    displayName: 'Sargento Victoria',
    shortLabel: 'SGTO. VICTORIA',
    role: 'Coordinadora de Logística Navideña',
    specialty: 'Ruta exprés y precisión en misiones',
    motto: '«¡Ruta trazada! Juntos llevaremos la magia de esta Navidad.»',
    accentColor: 0x45c4b0,
    accentHex: '#9af5e6',
    selectedGesture: 'salute',
  },
};

/** Valida si un valor desconocido corresponde a un personaje jugable permitido. */
export function isPlayableCharacterId(value: unknown): value is PlayableCharacterId {
  return value === 'bravo' || value === 'victoria';
}

/** Normaliza un valor proveniente del registro de sesión a un personaje jugable válido. */
export function normalizePlayableCharacter(value: unknown): PlayableCharacterId {
  return isPlayableCharacterId(value) ? value : DEFAULT_PLAYABLE_CHARACTER;
}

/** Alterna entre Sargento Bravo y Sargento Victoria para navegación con teclado. */
export function togglePlayableCharacter(current: PlayableCharacterId): PlayableCharacterId {
  return current === 'bravo' ? 'victoria' : 'bravo';
}

/** Obtiene los metadatos de presentación del personaje seleccionado. */
export function getPlayableCharacterOption(id: PlayableCharacterId): PlayableCharacterOption {
  return PLAYABLE_CHARACTER_OPTIONS[id];
}
