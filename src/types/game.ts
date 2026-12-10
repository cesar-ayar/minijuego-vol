// Definiciones de tipos centrales para Operación Plan Navidad-III-E (Phaser 4 + WebGL2)

/** Identificadores de los vehículos tácticos jugables e inspeccionables. */
export type VehicleId = 'ocelot' | 'cheyenne' | 'humvee';

/** Modalidad activa de la patrulla: historia (desde carta) o minijuego (desde panel con ranking). */
export type GamePlayMode = 'story' | 'minigame';

/** Origen desde el cual se lanzó el minijuego para resolver automáticamente su modalidad. */
export type GameLaunchSource = 'letter' | 'minigames_panel' | 'showroom';

/** Vistas disponibles en el Garage Showroom. */
export type VehicleView = 'front' | 'left' | 'right' | 'rear';

/** Modos de rueda intercambiables en tiempo real. */
export type WheelMode = 'static' | 'chains' | 'motion';

/** Ciclos climáticos e iluminación ambiental. */
export type WeatherPhase = 'day' | 'afternoon' | 'night';

/** Identificadores de personajes modulares. */
export type CharacterId = 'victoria' | 'bravo' | 'santa';

/** Personajes jugables seleccionables en el Momento 3. */
export type PlayableCharacterId = 'bravo' | 'victoria';

/** Orientaciones disponibles para los personajes modulares. */
export type CharacterFacing = 'front' | 'left' | 'right' | 'back';

/** Poses completas disponibles en las siluetas normalizadas (`atlas_characters`). */
export type CharacterPoseName =
  | 'salute'
  | 'thumbsup'
  | 'walk'
  | 'walk_tablet'
  | 'run'
  | 'jump'
  | 'board_car';

/** Gestos y acciones articuladas o de silueta completa para los personajes. */
export type CharacterGesture =
  | 'idle'
  | 'salute'
  | 'wave'
  | 'thumbsup'
  | 'tablet'
  | 'walk'
  | 'run'
  | 'jump'
  | 'board_car'
  | 'aim'
  | 'drive';

/** Expresiones faciales/reacción de cabeza. */
export type CharacterExpression = 'neutral' | 'happy' | 'alert' | 'talk';

/** Claves globales de Texture Atlases cargados en BootScene. */
export const ATLAS_KEYS = {
  ENTITIES: 'atlas_entities',
  CHARACTERS: 'atlas_characters',
  WORLD: 'atlas_world',
} as const;

/** Claves globales de videos cinemáticos cargados en BootScene o escenas de video. */
export const VIDEO_KEYS = {
  INTRO: 'intro_video',
  OUTRO: 'outro_video',
} as const;

/** Claves de escenas registradas en Phaser 4. */
export const SCENE_KEYS = {
  BOOT: 'BootScene',
  KIOSK_ATTRACT: 'KioskAttractScene',
  INTRO_VIDEO: 'IntroVideoScene',
  OUTRO_VIDEO: 'OutroVideoScene',
  LETTER_DELIVERY: 'LetterDeliveryScene',
  LETTER_CREATOR: 'LetterCreatorScene',
  MINIGAME_PANEL: 'MinigamePanelScene',
  CHARACTER_SELECT: 'CharacterSelectScene',
  VEHICLE_SELECT: 'VehicleSelectScene',
  GARAGE_SHOWROOM: 'GarageShowroomScene',
  PATROL_MISSION: 'PatrolMissionScene',
  GIFT_WORKSHOP: 'GiftWorkshopScene',
  LANTERN_CONSTELLATION: 'LanternConstellationScene',
  SNOWBALL_SHOOTER: 'SnowballShooterScene',
} as const;

/** Punto local de anclaje (offset + escala opcional) dentro de un Container. */
export interface PartAnchor {
  x: number;
  y: number;
  scale?: number;
  flipX?: boolean;
  rotation?: number;
}
