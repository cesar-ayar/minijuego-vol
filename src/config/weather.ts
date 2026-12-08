// Configuración de paletas e iluminación para la transición Día -> Tarde -> Noche

import type { WeatherPhase } from '@/types/game';

/** Parámetros visuales de cielo, tinte ambiental y faros para cada fase climática. */
export interface WeatherPalette {
  id: WeatherPhase;
  label: string;
  skyTop: number;
  skyMid: number;
  skyBottom: number;
  ambientOverlay: number;
  ambientAlpha: number;
  mountainFarTint: number;
  mountainMidTint: number;
  pineTint: number;
  groundTint: number;
  starsAlpha: number;
  moonAlpha: number;
  headlightBoost: number;
  snowTint: number;
}

/** Paletas predefinidas con transiciones limpias que preservan la legibilidad infantil. */
export const WEATHER_PALETTES: Record<WeatherPhase, WeatherPalette> = {
  day: {
    id: 'day',
    label: 'DÍA INVERNAL',
    skyTop: 0x4b93d6,
    skyMid: 0x8cc6ee,
    skyBottom: 0xd9eefc,
    ambientOverlay: 0xffffff,
    ambientAlpha: 0.0,
    mountainFarTint: 0xdbe9f7,
    mountainMidTint: 0xeaf2fa,
    pineTint: 0xffffff,
    groundTint: 0xffffff,
    starsAlpha: 0.0,
    moonAlpha: 0.12,
    headlightBoost: 0.25,
    snowTint: 0xffffff,
  },
  afternoon: {
    id: 'afternoon',
    label: 'ATARDECER ÁRTICO',
    skyTop: 0x3b356b,
    skyMid: 0xc2695b,
    skyBottom: 0xf4b672,
    ambientOverlay: 0xff924c,
    ambientAlpha: 0.16,
    mountainFarTint: 0xd5a49f,
    mountainMidTint: 0xe6b599,
    pineTint: 0xe3b9a0,
    groundTint: 0xf2ccb3,
    starsAlpha: 0.35,
    moonAlpha: 0.55,
    headlightBoost: 0.65,
    snowTint: 0xffe4cc,
  },
  night: {
    id: 'night',
    label: 'NOCHE NAVIDEÑA',
    skyTop: 0x091326,
    skyMid: 0x132645,
    skyBottom: 0x223c63,
    ambientOverlay: 0x0b1a36,
    ambientAlpha: 0.36,
    mountainFarTint: 0x5c759e,
    mountainMidTint: 0x4b6488,
    pineTint: 0x627c9c,
    groundTint: 0x8aa2c2,
    starsAlpha: 1.0,
    moonAlpha: 1.0,
    headlightBoost: 1.0,
    snowTint: 0xc9e2ff,
  },
};

/** Orden cíclico de transición climática. */
export const WEATHER_ORDER: WeatherPhase[] = ['day', 'afternoon', 'night'];

/** Interpola linealmente entre dos colores RGB de 24 bits (0xRRGGBB). */
export function lerpHexColor(colorA: number, colorB: number, t: number): number {
  const clamped = Math.max(0, Math.min(1, t));
  const rA = (colorA >> 16) & 0xff;
  const gA = (colorA >> 8) & 0xff;
  const bA = colorA & 0xff;

  const rB = (colorB >> 16) & 0xff;
  const gB = (colorB >> 8) & 0xff;
  const bB = colorB & 0xff;

  const r = Math.round(rA + (rB - rA) * clamped);
  const g = Math.round(gA + (gB - gA) * clamped);
  const b = Math.round(bA + (bB - bA) * clamped);
  return (r << 16) | (g << 8) | b;
}

/** Interpola todos los parámetros entre dos paletas climáticas para transiciones continuas. */
export function interpolateWeather(a: WeatherPalette, b: WeatherPalette, t: number): WeatherPalette {
  const k = Math.max(0, Math.min(1, t));
  return {
    id: k < 0.5 ? a.id : b.id,
    label: k < 0.5 ? a.label : b.label,
    skyTop: lerpHexColor(a.skyTop, b.skyTop, k),
    skyMid: lerpHexColor(a.skyMid, b.skyMid, k),
    skyBottom: lerpHexColor(a.skyBottom, b.skyBottom, k),
    ambientOverlay: lerpHexColor(a.ambientOverlay, b.ambientOverlay, k),
    ambientAlpha: a.ambientAlpha + (b.ambientAlpha - a.ambientAlpha) * k,
    mountainFarTint: lerpHexColor(a.mountainFarTint, b.mountainFarTint, k),
    mountainMidTint: lerpHexColor(a.mountainMidTint, b.mountainMidTint, k),
    pineTint: lerpHexColor(a.pineTint, b.pineTint, k),
    groundTint: lerpHexColor(a.groundTint, b.groundTint, k),
    starsAlpha: a.starsAlpha + (b.starsAlpha - a.starsAlpha) * k,
    moonAlpha: a.moonAlpha + (b.moonAlpha - a.moonAlpha) * k,
    headlightBoost: a.headlightBoost + (b.headlightBoost - a.headlightBoost) * k,
    snowTint: lerpHexColor(a.snowTint, b.snowTint, k),
  };
}
