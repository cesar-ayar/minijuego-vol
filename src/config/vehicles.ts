// Configuración modular de pivotes, frames y dimensiones para cada vehículo táctico

import type { PartAnchor, VehicleId } from '@/types/game';

/** Especificación completa de ensamblaje modular para `TacticalVehicle`. */
export interface VehicleSpec {
  id: VehicleId;
  displayName: string;
  code: string;
  role: string;
  /** Dirección natural del frame `chassis_side` en el atlas (-1 = izquierda, +1 = derecha). */
  naturalFacing: -1 | 1;
  /** Radio físico aproximado de la rueda en px para sincronizar `angularVelocity`. */
  wheelRadius: number;
  /** Escala base para igualar presencia visual en pantalla 1280x720. */
  baseScale: number;
  /** Frames del atlas `atlas_entities`. */
  frames: {
    viewFront: string;
    viewLeft: string;
    viewRight: string;
    viewRear: string;
    chassisSide: string;
    doorFront: string;
    doorFrontInt: string;
    doorRear: string;
    doorRearInt: string;
    turretSide: string;
    cage?: string;
    wreath: string;
    xmasLights: string;
    giftSack: string;
    pennant: string;
    policeBar: string;
    wheelStatic: string;
    wheelChains: string;
    wheelMotion: string;
  };
  /** Anclajes relativos al centro del chasis lateral (`chassis_side`). */
  anchors: {
    wheelFront: PartAnchor;
    wheelRear: PartAnchor;
    doorFront: PartAnchor;
    doorRear: PartAnchor;
    turret: PartAnchor;
    cage?: PartAnchor;
    giftSack: PartAnchor;
    wreath: PartAnchor;
    pennant: PartAnchor;
    xmasLights: PartAnchor;
    policeBar: PartAnchor;
    headlightSide: PartAnchor;
    exhaust: PartAnchor;
    /** Puntos locales de foquitos navideños parpadeantes sobre el perfil lateral. */
    bulbPointsSide: Array<{ x: number; y: number }>;
    /** Puntos de faros y barra estroboscópica en vista frontal. */
    frontHeadlights: Array<{ x: number; y: number }>;
    frontStrobes: { red: { x: number; y: number }; blue: { x: number; y: number } };
  };
}

/** Catálogo oficial de los 3 vehículos tácticos navideños. */
export const VEHICLE_SPECS: Record<VehicleId, VehicleSpec> = {
  ocelot: {
    id: 'ocelot',
    displayName: 'Ocelot Blindado',
    code: '6000672',
    role: 'Escolta blindada de convoy y entrega de alta montaña',
    naturalFacing: -1,
    wheelRadius: 31,
    baseScale: 1.26,
    frames: {
      viewFront: 'ocelot_view_front',
      viewLeft: 'ocelot_view_left',
      viewRight: 'ocelot_view_right',
      viewRear: 'ocelot_view_rear',
      chassisSide: 'ocelot_chassis_side',
      doorFront: 'ocelot_door_front',
      doorFrontInt: 'ocelot_door_front_int',
      doorRear: 'ocelot_door_rear',
      doorRearInt: 'ocelot_door_rear_int',
      turretSide: 'ocelot_turret_side',
      wreath: 'ocelot_wreath',
      xmasLights: 'ocelot_xmas_lights',
      giftSack: 'ocelot_gift_sack',
      pennant: 'ocelot_pennant',
      policeBar: 'cheyenne_police_bar',
      wheelStatic: 'ocelot_wheel_static',
      wheelChains: 'ocelot_wheel_chains',
      wheelMotion: 'ocelot_wheel_motion',
    },
    anchors: {
      wheelFront: { x: -84, y: 44, scale: 1.0 },
      wheelRear: { x: 75, y: 44, scale: 1.0 },
      doorFront: { x: -27, y: -5, scale: 0.92 },
      doorRear: { x: 23, y: -3, scale: 0.92 },
      turret: { x: -8, y: -56, scale: 0.92 },
      giftSack: { x: 96, y: -35, scale: 0.96 },
      wreath: { x: -130, y: 12, scale: 0.48 },
      pennant: { x: -116, y: -12, scale: 0.84 },
      xmasLights: { x: 22, y: -46, scale: 0.95 },
      policeBar: { x: -4, y: -48, scale: 0.45 },
      headlightSide: { x: -132, y: 10, scale: 0.95, rotation: Math.PI },
      exhaust: { x: 128, y: 34 },
      bulbPointsSide: [
        { x: -50, y: -42 },
        { x: -12, y: -44 },
        { x: 26, y: -42 },
        { x: 68, y: -22 },
        { x: 106, y: -20 },
        { x: -42, y: 34 },
        { x: 18, y: 34 },
      ],
      frontHeadlights: [
        { x: -58, y: 34 },
        { x: 58, y: 34 },
      ],
      frontStrobes: {
        red: { x: -26, y: -46 },
        blue: { x: 26, y: -46 },
      },
    },
  },

  cheyenne: {
    id: 'cheyenne',
    displayName: 'Pick-up Cheyenne',
    code: '3308031',
    role: 'Patrulla rápida de nieve y reparto táctico en batea',
    naturalFacing: -1,
    wheelRadius: 31,
    baseScale: 1.18,
    frames: {
      viewFront: 'cheyenne_view_front',
      viewLeft: 'cheyenne_view_left',
      viewRight: 'cheyenne_view_right',
      viewRear: 'cheyenne_view_rear',
      chassisSide: 'cheyenne_chassis_side',
      doorFront: 'cheyenne_door_front',
      doorFrontInt: 'cheyenne_door_front_int',
      doorRear: 'cheyenne_door_rear',
      doorRearInt: 'cheyenne_door_rear_int',
      turretSide: 'cheyenne_turret_side',
      cage: 'cheyenne_cage',
      wreath: 'cheyenne_wreath',
      xmasLights: 'cheyenne_xmas_lights',
      giftSack: 'cheyenne_gift_sack',
      pennant: 'ocelot_pennant',
      policeBar: 'cheyenne_police_bar',
      wheelStatic: 'cheyenne_wheel_static',
      wheelChains: 'cheyenne_wheel_chains',
      wheelMotion: 'cheyenne_wheel_motion',
    },
    anchors: {
      wheelFront: { x: -115, y: 36, scale: 0.92 },
      wheelRear: { x: 106, y: 36, scale: 0.92 },
      doorFront: { x: -43, y: -6, scale: 0.86 },
      doorRear: { x: 14, y: -5, scale: 0.86 },
      cage: { x: 108, y: -46, scale: 0.86 },
      turret: { x: 52, y: -56, scale: 0.64 },
      giftSack: { x: 118, y: -28, scale: 0.78 },
      wreath: { x: -168, y: 12, scale: 0.44 },
      pennant: { x: -146, y: -8, scale: 0.64 },
      xmasLights: { x: 108, y: -56, scale: 0.95 },
      policeBar: { x: -12, y: -50, scale: 0.62 },
      headlightSide: { x: -168, y: 6, scale: 1.0, rotation: Math.PI },
      exhaust: { x: 168, y: 28 },
      bulbPointsSide: [
        { x: -138, y: 2 },
        { x: -104, y: -2 },
        { x: -42, y: -44 },
        { x: 6, y: -44 },
        { x: 68, y: -48 },
        { x: 112, y: -52 },
        { x: 150, y: -46 },
        { x: 96, y: -4 },
        { x: 142, y: -4 },
      ],
      frontHeadlights: [
        { x: -54, y: 20 },
        { x: 54, y: 20 },
      ],
      frontStrobes: {
        red: { x: 24, y: -42 },
        blue: { x: -24, y: -42 },
      },
    },
  },

  humvee: {
    id: 'humvee',
    displayName: 'Humvee Táctico',
    code: '3308031',
    role: 'Vehículo multipropósito todo terreno para zonas nevadas',
    naturalFacing: 1,
    wheelRadius: 34,
    baseScale: 1.22,
    frames: {
      viewFront: 'humvee_view_front',
      viewLeft: 'humvee_view_left',
      viewRight: 'humvee_view_right',
      viewRear: 'humvee_view_rear',
      chassisSide: 'humvee_chassis_side',
      doorFront: 'humvee_door_front',
      doorFrontInt: 'humvee_door_front_int',
      doorRear: 'humvee_door_rear',
      doorRearInt: 'humvee_door_rear_int',
      turretSide: 'humvee_turret_side',
      wreath: 'humvee_wreath',
      xmasLights: 'humvee_xmas_lights',
      giftSack: 'humvee_gift_sack',
      pennant: 'ocelot_pennant',
      policeBar: 'cheyenne_police_bar',
      wheelStatic: 'humvee_wheel_static',
      wheelChains: 'humvee_wheel_chains',
      wheelMotion: 'humvee_wheel_motion',
    },
    anchors: {
      wheelFront: { x: 104, y: 44, scale: 0.94 },
      wheelRear: { x: -100, y: 44, scale: 0.94 },
      doorFront: { x: 21, y: 1, scale: 0.78 },
      doorRear: { x: -32, y: 2, scale: 0.78 },
      turret: { x: -6, y: -54, scale: 0.8 },
      giftSack: { x: -102, y: -42, scale: 0.84 },
      wreath: { x: 140, y: 16, scale: 0.44 },
      pennant: { x: 120, y: 2, scale: 0.68, flipX: true },
      xmasLights: { x: -8, y: -40, scale: 0.96 },
      policeBar: { x: 16, y: -46, scale: 0.48 },
      headlightSide: { x: 142, y: 12, scale: 0.96, rotation: 0 },
      exhaust: { x: -138, y: 34 },
      bulbPointsSide: [
        { x: -112, y: 6 },
        { x: -62, y: -38 },
        { x: -18, y: -40 },
        { x: 26, y: -38 },
        { x: 74, y: -12 },
        { x: 118, y: -4 },
      ],
      frontHeadlights: [
        { x: -56, y: 24 },
        { x: 56, y: 24 },
      ],
      frontStrobes: {
        red: { x: -24, y: -40 },
        blue: { x: 24, y: -40 },
      },
    },
  },
};

export const VEHICLE_ORDER: VehicleId[] = ['ocelot', 'cheyenne', 'humvee'];
