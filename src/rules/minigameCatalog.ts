// Catálogo compartido de minijuegos y selección automática para el flujo ARRANCAR (sin Phaser)

/** Identificadores oficiales de los 4 minijuegos de Plan Navidad-III-E. */
export type MinigameId = 'patrol' | 'gifts' | 'lanterns' | 'letters';

/** Especificación compartida de cada minijuego para el panel y el flujo automático. */
export interface MinigameSpec {
  id: MinigameId;
  title: string;
  subtitle: string;
  badge: string;
  accentColor: number;
  available: boolean;
  /** Clave de escena Phaser destino cuando el minijuego está implementado. */
  targetScene?: string;
  /** Indica si requiere pasar por `VehicleSelectScene` tras elegir personaje. */
  requiresVehicle: boolean;
}

/** Catálogo oficial de minijuegos del kiosco. */
export const MINIGAME_CATALOG: readonly MinigameSpec[] = [
  {
    id: 'patrol',
    title: 'Patrulla Invernal',
    subtitle: 'Salta obstáculos navideños, vuela en rampas y logra el puntaje más alto con 3 vidas.',
    badge: 'MODO MINIJUEGO • 3 VIDAS • RANKING',
    accentColor: 0xf2c14e,
    available: true,
    targetScene: 'PatrolMissionScene',
    requiresVehicle: true,
  },
  {
    id: 'gifts',
    title: 'Taller Exprés de Regalos',
    subtitle: 'Arma y carga paquetes al convoy táctico a contrarreloj.',
    badge: 'PRÓXIMAMENTE',
    accentColor: 0x45c4b0,
    available: false,
    requiresVehicle: true,
  },
  {
    id: 'lanterns',
    title: 'Ruta de Faroles y Constelaciones',
    subtitle: 'Enciende faroles invernales y traza constelaciones en el cielo nocturno.',
    badge: 'PRÓXIMAMENTE',
    accentColor: 0x6ea8fe,
    available: false,
    requiresVehicle: false,
  },
  {
    id: 'letters',
    title: 'Clasificador Exprés de Cartas',
    subtitle: 'Clasifica cartas en Esperanza, Entrega y Espíritu con respuesta del convoy.',
    badge: 'PRÓXIMAMENTE',
    accentColor: 0xe67e73,
    available: false,
    requiresVehicle: false,
  },
];

/** Devuelve los minijuegos habilitados y con escena destino lista para ejecutarse. */
export function getAvailableMinigames(
  catalog: readonly MinigameSpec[] = MINIGAME_CATALOG
): MinigameSpec[] {
  return catalog.filter((item) => item.available && Boolean(item.targetScene));
}

/** Busca un minijuego del catálogo por su identificador. */
export function getMinigameById(
  id: unknown,
  catalog: readonly MinigameSpec[] = MINIGAME_CATALOG
): MinigameSpec | undefined {
  if (typeof id !== 'string') return undefined;
  return catalog.find((item) => item.id === id);
}

/**
 * Selecciona en automático un minijuego disponible para el flujo del botón ARRANCAR.
 * Cuando exista más de un minijuego disponible, elige de forma uniforme según `randomValue`.
 */
export function selectAutomaticMinigame(
  randomValue = Math.random(),
  catalog: readonly MinigameSpec[] = MINIGAME_CATALOG
): MinigameSpec {
  const available = getAvailableMinigames(catalog);
  if (available.length === 0) {
    throw new Error('No hay minijuegos disponibles configurados en MINIGAME_CATALOG.');
  }
  const normalized = Number.isFinite(randomValue)
    ? Math.max(0, Math.min(0.999999, randomValue))
    : 0;
  const index = Math.floor(normalized * available.length);
  return available[index];
}
