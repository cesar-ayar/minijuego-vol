// Reglas puras del selector de vehículo y plataforma giratoria de 4 posiciones (sin Phaser)

import type { VehicleId, VehicleView } from '@/types/game';

/** Clave de la escena del selector de vehículo (evita dependencia de runtime con módulos de motor). */
export const VEHICLE_SELECT_SCENE_KEY = 'VehicleSelectScene';

/** Metadatos legibles para cada una de las 4 posiciones de giro del vehículo. */
export interface VehicleViewMeta {
  view: VehicleView;
  label: string;
  shortLabel: string;
  angleLabel: string;
  stepNumber: number;
}

/** Metadatos breves de presentación para tarjetas del selector de vehículos. */
export interface VehicleCardMeta {
  id: VehicleId;
  shortTag: string;
  showcaseScale: number;
}

/** Datos opcionales de navegación al abrir el momento de selección de vehículo. */
export interface VehicleSelectSceneData {
  /** Escena de juego con vehículo que iniciará tras confirmar el auto. */
  nextScene?: string;
  /** Escena a la que se regresa al pulsar «Volver». */
  backScene?: string;
  /** Nombre corto de la misión/minijuego con vehículo mostrado en el encabezado. */
  missionTitle?: string;
  /** Bandera explícita para omitir este momento si el juego no utiliza vehículo. */
  requiresVehicle?: boolean;
}

/** Orden circular de 360° de las 4 posiciones del vehículo (giro a la derecha = +1). */
export const VEHICLE_TURNTABLE_ORDER: readonly VehicleView[] = ['front', 'right', 'rear', 'left'];

/** Orden oficial de vehículos seleccionables en la plataforma. */
export const SELECTABLE_VEHICLE_ORDER: readonly VehicleId[] = ['ocelot', 'cheyenne', 'humvee'];

/** Vehículo predeterminado al iniciar una sesión nueva. */
export const DEFAULT_VEHICLE_ID: VehicleId = 'ocelot';

/** Posición inicial en la plataforma giratoria (vista frontal). */
export const DEFAULT_VEHICLE_VIEW: VehicleView = 'front';

/** Etiquetas y ángulos de las 4 posiciones de giro del vehículo. */
export const VEHICLE_VIEW_META: Record<VehicleView, VehicleViewMeta> = {
  front: {
    view: 'front',
    label: 'Frontal',
    shortLabel: 'Frontal',
    angleLabel: '0°',
    stepNumber: 1,
  },
  right: {
    view: 'right',
    label: 'Lateral Derecha',
    shortLabel: 'Lat. Der.',
    angleLabel: '90°',
    stepNumber: 2,
  },
  rear: {
    view: 'rear',
    label: 'Trasera',
    shortLabel: 'Trasera',
    angleLabel: '180°',
    stepNumber: 3,
  },
  left: {
    view: 'left',
    label: 'Lateral Izquierda',
    shortLabel: 'Lat. Izq.',
    angleLabel: '270°',
    stepNumber: 4,
  },
};

/** Metadatos de tarjeta y escala calibrada para la plataforma giratoria en 1280×720. */
export const VEHICLE_CARD_META: Record<VehicleId, VehicleCardMeta> = {
  ocelot: {
    id: 'ocelot',
    shortTag: 'Escolta blindada',
    showcaseScale: 0.82,
  },
  cheyenne: {
    id: 'cheyenne',
    shortTag: 'Patrulla rápida',
    showcaseScale: 0.9,
  },
  humvee: {
    id: 'humvee',
    shortTag: 'Todo terreno',
    showcaseScale: 0.86,
  },
};

/** Valida si un valor desconocido corresponde a un vehículo jugable permitido. */
export function isVehicleId(value: unknown): value is VehicleId {
  return value === 'ocelot' || value === 'cheyenne' || value === 'humvee';
}

/** Normaliza el vehículo leído desde `this.registry` a un identificador válido. */
export function normalizeVehicleId(value: unknown): VehicleId {
  return isVehicleId(value) ? value : DEFAULT_VEHICLE_ID;
}

/** Gira el vehículo un paso hacia la izquierda (-1) o derecha (+1) entre sus 4 posiciones. */
export function stepVehicleTurntable(current: VehicleView, direction: -1 | 1): VehicleView {
  const idx = VEHICLE_TURNTABLE_ORDER.indexOf(current);
  const safeIdx = idx === -1 ? 0 : idx;
  const nextIdx =
    (safeIdx + direction + VEHICLE_TURNTABLE_ORDER.length) % VEHICLE_TURNTABLE_ORDER.length;
  return VEHICLE_TURNTABLE_ORDER[nextIdx];
}

/** Avanza o retrocede entre los vehículos disponibles en el selector. */
export function stepVehicleSelection(current: VehicleId, direction: -1 | 1): VehicleId {
  const idx = SELECTABLE_VEHICLE_ORDER.indexOf(current);
  const safeIdx = idx === -1 ? 0 : idx;
  const nextIdx =
    (safeIdx + direction + SELECTABLE_VEHICLE_ORDER.length) % SELECTABLE_VEHICLE_ORDER.length;
  return SELECTABLE_VEHICLE_ORDER[nextIdx];
}

/** Devuelve los metadatos legibles de una vista del vehículo. */
export function getVehicleViewMeta(view: VehicleView): VehicleViewMeta {
  return VEHICLE_VIEW_META[view];
}

/**
 * Resuelve la escena siguiente aplicando el filtro de vehículos:
 * solo los juegos que utilizan vehículo pasan por `VehicleSelectScene`.
 */
export function resolveSceneWithVehicleGate(options: {
  requiresVehicle: boolean;
  targetScene: string;
}): string {
  return options.requiresVehicle ? VEHICLE_SELECT_SCENE_KEY : options.targetScene;
}
