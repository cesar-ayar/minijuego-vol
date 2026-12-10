// Generador de texturas cel-shaded (una sola vez en GPU) para blancos, bolas de nieve y mira del shooter

import Phaser from 'phaser';

/** Claves de texturas procedurales cacheadas para `SnowballShooterScene`. */
export const SNOWBALL_TEXTURE_KEYS = {
  SNOWBALL: 'shooter_snowball',
  SUPER_SNOWBALL: 'shooter_super_snowball',
  ICE_TARGET: 'shooter_ice_target',
  SNOWMAN_DRONE: 'shooter_snowman_drone',
  SNOWMAN_CRACKED: 'shooter_snowman_cracked',
  ICE_MOUND: 'shooter_ice_mound',
  ICE_MOUND_CRACKED: 'shooter_ice_mound_cracked',
  GOLDEN_BALLOON: 'shooter_golden_balloon',
  FROST_ORB: 'shooter_frost_orb',
  CROSSHAIR: 'shooter_crosshair',
  ICE_SHARD: 'shooter_ice_shard',
} as const;

const INK_OUTLINE = 0x102033;

/** Convierte pares `[x, y]` en `Phaser.Math.Vector2[]` compatibles con Phaser 4 Graphics. */
function vecPoints(coords: Array<[number, number]>): Phaser.Math.Vector2[] {
  return coords.map(([x, y]) => new Phaser.Math.Vector2(x, y));
}

/**
 * Garantiza que todas las texturas del shooter de bolas de nieve existan en el TextureManager.
 * Solo dibuja una vez por sesión; en reinicios de escena reutiliza las texturas cacheadas.
 */
export function ensureSnowballShooterTextures(scene: Phaser.Scene): void {
  if (!scene.textures.exists(SNOWBALL_TEXTURE_KEYS.SNOWBALL)) {
    buildSnowballTexture(scene);
  }
  if (!scene.textures.exists(SNOWBALL_TEXTURE_KEYS.SUPER_SNOWBALL)) {
    buildSuperSnowballTexture(scene);
  }
  if (!scene.textures.exists(SNOWBALL_TEXTURE_KEYS.ICE_TARGET)) {
    buildIceTargetTexture(scene);
  }
  if (!scene.textures.exists(SNOWBALL_TEXTURE_KEYS.SNOWMAN_DRONE)) {
    buildSnowmanTexture(scene, false);
  }
  if (!scene.textures.exists(SNOWBALL_TEXTURE_KEYS.SNOWMAN_CRACKED)) {
    buildSnowmanTexture(scene, true);
  }
  if (!scene.textures.exists(SNOWBALL_TEXTURE_KEYS.ICE_MOUND)) {
    buildIceMoundTexture(scene, false);
  }
  if (!scene.textures.exists(SNOWBALL_TEXTURE_KEYS.ICE_MOUND_CRACKED)) {
    buildIceMoundTexture(scene, true);
  }
  if (!scene.textures.exists(SNOWBALL_TEXTURE_KEYS.GOLDEN_BALLOON)) {
    buildGoldenBalloonTexture(scene);
  }
  if (!scene.textures.exists(SNOWBALL_TEXTURE_KEYS.FROST_ORB)) {
    buildFrostOrbTexture(scene);
  }
  if (!scene.textures.exists(SNOWBALL_TEXTURE_KEYS.CROSSHAIR)) {
    buildCrosshairTexture(scene);
  }
  if (!scene.textures.exists(SNOWBALL_TEXTURE_KEYS.ICE_SHARD)) {
    buildIceShardTexture(scene);
  }
}

/** Bola de nieve táctico-festiva nítida con sombra celeste y contorno cel-shading. */
function buildSnowballTexture(scene: Phaser.Scene): void {
  const g = scene.make.graphics({ x: 0, y: 0 }, false);
  g.fillStyle(0xeaf7ff, 1);
  g.fillCircle(20, 20, 15);
  g.fillStyle(0xb9dcf5, 1);
  g.fillEllipse(22, 24, 22, 13);
  g.fillStyle(0xffffff, 1);
  g.fillCircle(15, 14, 5.5);
  g.lineStyle(3, INK_OUTLINE, 1);
  g.strokeCircle(20, 20, 15);
  g.generateTexture(SNOWBALL_TEXTURE_KEYS.SNOWBALL, 40, 40);
  g.destroy();
}

/** Súper bola de nieve navideña dorada-celeste con halo brillante. */
function buildSuperSnowballTexture(scene: Phaser.Scene): void {
  const g = scene.make.graphics({ x: 0, y: 0 }, false);
  g.fillStyle(0xffe066, 0.35);
  g.fillCircle(26, 26, 24);
  g.fillStyle(0xfff4c2, 1);
  g.fillCircle(26, 26, 17);
  g.fillStyle(0x69e2ff, 1);
  g.fillEllipse(28, 30, 22, 12);
  g.fillStyle(0xffffff, 1);
  g.fillCircle(20, 19, 6);
  g.lineStyle(3.2, 0xd88b16, 1);
  g.strokeCircle(26, 26, 17);
  g.generateTexture(SNOWBALL_TEXTURE_KEYS.SUPER_SNOWBALL, 52, 52);
  g.destroy();
}

/** Diana de hielo navideña con anillos rojo/blanco y copo central. */
function buildIceTargetTexture(scene: Phaser.Scene): void {
  const g = scene.make.graphics({ x: 0, y: 0 }, false);
  // Base de cristal helado hexagonal
  const hex = vecPoints([
    [42, 4],
    [76, 22],
    [76, 62],
    [42, 80],
    [8, 62],
    [8, 22],
  ]);
  g.fillStyle(0x88d4ff, 1);
  g.fillPoints(hex, true);
  g.lineStyle(3.2, INK_OUTLINE, 1);
  g.strokePoints(hex, true, true);

  // Anillos concéntricos de diana navideña
  g.fillStyle(0xd9363e, 1);
  g.fillCircle(42, 42, 27);
  g.fillStyle(0xf8fbff, 1);
  g.fillCircle(42, 42, 18);
  g.fillStyle(0xd9363e, 1);
  g.fillCircle(42, 42, 10);
  g.fillStyle(0xffe066, 1);
  g.fillCircle(42, 42, 4.5);

  g.lineStyle(2.4, INK_OUTLINE, 1);
  g.strokeCircle(42, 42, 27);
  g.strokeCircle(42, 42, 18);

  // Destello superior de escarcha
  g.fillStyle(0xffffff, 0.85);
  g.fillEllipse(30, 16, 16, 6);

  g.generateTexture(SNOWBALL_TEXTURE_KEYS.ICE_TARGET, 84, 84);
  g.destroy();
}

/** Muñeco de nieve travieso (versión intacta y versión agrietada tras 1 impacto). */
function buildSnowmanTexture(scene: Phaser.Scene, cracked: boolean): void {
  const g = scene.make.graphics({ x: 0, y: 0 }, false);

  // Cuerpo inferior y superior
  g.fillStyle(0xeef7ff, 1);
  g.fillCircle(46, 68, 25);
  g.fillCircle(46, 36, 18);
  g.fillStyle(0xc5e0f5, 1);
  g.fillEllipse(52, 74, 24, 18);
  g.fillEllipse(50, 40, 16, 12);

  g.lineStyle(3, INK_OUTLINE, 1);
  g.strokeCircle(46, 68, 25);
  g.strokeCircle(46, 36, 18);

  // Bufanda roja navideña
  g.fillStyle(0xd9323a, 1);
  g.fillRoundedRect(30, 46, 32, 9, 4);
  g.fillRoundedRect(54, 49, 9, 17, 3);
  g.lineStyle(2.4, INK_OUTLINE, 1);
  g.strokeRoundedRect(30, 46, 32, 9, 4);
  g.strokeRoundedRect(54, 49, 9, 17, 3);

  // Sombrero táctico / copa (inclinado si ya recibió un impacto)
  const hatOffset = cracked ? 6 : 0;
  g.fillStyle(0x1f354d, 1);
  g.fillRoundedRect(26 + hatOffset, 15, 40, 7, 3);
  g.fillRoundedRect(33 + hatOffset, 3, 26, 14, 4);
  g.fillStyle(0xf2c14e, 1);
  g.fillRect(33 + hatOffset, 11, 26, 4);
  g.lineStyle(2.4, INK_OUTLINE, 1);
  g.strokeRoundedRect(26 + hatOffset, 15, 40, 7, 3);
  g.strokeRoundedRect(33 + hatOffset, 3, 26, 14, 4);

  // Ojos traviesos y nariz de zanahoria
  g.fillStyle(INK_OUTLINE, 1);
  g.fillCircle(40, 32, 2.8);
  g.fillCircle(52, 32, 2.8);
  g.fillStyle(0xff8c2b, 1);
  g.fillTriangle(46, 35, 31, 39, 46, 41);
  g.lineStyle(1.8, INK_OUTLINE, 1);
  g.strokeTriangle(46, 35, 31, 39, 46, 41);

  // Botones frontales
  g.fillStyle(0x1e334a, 1);
  g.fillCircle(46, 62, 3);
  g.fillCircle(46, 73, 3);

  // Grietas de hielo si está dañado
  if (cracked) {
    g.lineStyle(2.6, 0x3b82c4, 1);
    g.beginPath();
    g.moveTo(32, 62);
    g.lineTo(42, 69);
    g.lineTo(36, 78);
    g.moveTo(54, 30);
    g.lineTo(60, 37);
    g.strokePath();
  }

  g.generateTexture(
    cracked ? SNOWBALL_TEXTURE_KEYS.SNOWMAN_CRACKED : SNOWBALL_TEXTURE_KEYS.SNOWMAN_DRONE,
    92,
    98
  );
  g.destroy();
}

/** Montículo/bloque de hielo cristalino de 3 HP (normal y agrietado). */
function buildIceMoundTexture(scene: Phaser.Scene, cracked: boolean): void {
  const g = scene.make.graphics({ x: 0, y: 0 }, false);

  const mainPoly = vecPoints([
    [10, 86],
    [18, 42],
    [36, 14],
    [60, 10],
    [82, 36],
    [94, 86],
  ]);
  g.fillStyle(cracked ? 0x5fb8ee : 0x7bd3ff, 1);
  g.fillPoints(mainPoly, true);

  // Faceta clara izquierda
  const facet = vecPoints([
    [18, 84],
    [26, 44],
    [40, 20],
    [54, 84],
  ]);
  g.fillStyle(0xd9f4ff, 0.72);
  g.fillPoints(facet, true);

  // Faceta sombreada derecha
  const shade = vecPoints([
    [58, 16],
    [78, 38],
    [90, 84],
    [56, 84],
  ]);
  g.fillStyle(0x3a8bc4, 0.52);
  g.fillPoints(shade, true);

  // Nieve acumulada en la base
  g.fillStyle(0xf2faff, 1);
  g.fillEllipse(52, 86, 86, 14);

  g.lineStyle(3.2, INK_OUTLINE, 1);
  g.strokePoints(mainPoly, true, true);

  if (cracked) {
    g.lineStyle(3, 0x0e2f52, 1);
    g.beginPath();
    g.moveTo(46, 18);
    g.lineTo(54, 42);
    g.lineTo(40, 62);
    g.lineTo(52, 78);
    g.moveTo(54, 42);
    g.lineTo(74, 52);
    g.strokePath();
  }

  g.generateTexture(
    cracked ? SNOWBALL_TEXTURE_KEYS.ICE_MOUND_CRACKED : SNOWBALL_TEXTURE_KEYS.ICE_MOUND,
    104,
    98
  );
  g.destroy();
}

/** Globo regalo dorado de bonificación con estrella y paquete colgante. */
function buildGoldenBalloonTexture(scene: Phaser.Scene): void {
  const g = scene.make.graphics({ x: 0, y: 0 }, false);

  // Cuerda y paquete regalo inferior
  g.lineStyle(2.2, 0xfff0b3, 1);
  g.beginPath();
  g.moveTo(40, 56);
  g.lineTo(40, 68);
  g.strokePath();

  g.fillStyle(0xd9323a, 1);
  g.fillRoundedRect(27, 66, 26, 20, 4);
  g.fillStyle(0xffd54f, 1);
  g.fillRect(37, 66, 6, 20);
  g.fillRect(27, 73, 26, 5);
  g.lineStyle(2.4, INK_OUTLINE, 1);
  g.strokeRoundedRect(27, 66, 26, 20, 4);

  // Esfera/globo dorado
  g.fillStyle(0xffc93c, 1);
  g.fillCircle(40, 32, 25);
  g.fillStyle(0xffe98a, 1);
  g.fillEllipse(32, 23, 18, 12);
  g.fillStyle(0xd88b16, 0.55);
  g.fillEllipse(48, 40, 22, 14);
  g.lineStyle(3, INK_OUTLINE, 1);
  g.strokeCircle(40, 32, 25);

  // Estrella blanca al centro del globo
  const star = vecPoints([
    [40, 17],
    [44, 27],
    [54, 28],
    [46, 35],
    [49, 45],
    [40, 39],
    [31, 45],
    [34, 35],
    [26, 28],
    [36, 27],
  ]);
  g.fillStyle(0xffffff, 0.96);
  g.fillPoints(star, true);

  g.generateTexture(SNOWBALL_TEXTURE_KEYS.GOLDEN_BALLOON, 80, 92);
  g.destroy();
}

/** Bola de escarcha entrante lanzada por muñecos traviesos (interceptable en el aire). */
function buildFrostOrbTexture(scene: Phaser.Scene): void {
  const g = scene.make.graphics({ x: 0, y: 0 }, false);
  g.fillStyle(0x7c5cff, 0.35);
  g.fillCircle(26, 26, 23);
  g.fillStyle(0x52d1ff, 1);
  g.fillCircle(26, 26, 15);
  g.fillStyle(0xe8fbff, 1);
  g.fillCircle(22, 21, 6);
  g.lineStyle(3, 0x1a2654, 1);
  g.strokeCircle(26, 26, 15);
  g.generateTexture(SNOWBALL_TEXTURE_KEYS.FROST_ORB, 52, 52);
  g.destroy();
}

/** Mira táctica navideña limpia de alto contraste para apuntar con ratón o teclado. */
function buildCrosshairTexture(scene: Phaser.Scene): void {
  const g = scene.make.graphics({ x: 0, y: 0 }, false);
  g.lineStyle(4, INK_OUTLINE, 0.85);
  g.strokeCircle(32, 32, 20);
  g.lineStyle(2.5, 0xffe066, 1);
  g.strokeCircle(32, 32, 20);

  // Líneas cardinales
  g.lineStyle(3, 0xffffff, 0.96);
  g.beginPath();
  g.moveTo(32, 4);
  g.lineTo(32, 16);
  g.moveTo(32, 48);
  g.lineTo(32, 60);
  g.moveTo(4, 32);
  g.lineTo(16, 32);
  g.moveTo(48, 32);
  g.lineTo(60, 32);
  g.strokePath();

  // Punto central rojo navideño
  g.fillStyle(0xff4b5c, 1);
  g.fillCircle(32, 32, 4);
  g.lineStyle(1.6, INK_OUTLINE, 1);
  g.strokeCircle(32, 32, 4);

  g.generateTexture(SNOWBALL_TEXTURE_KEYS.CROSSHAIR, 64, 64);
  g.destroy();
}

/** Astilla/fragmento de hielo para explosiones de impacto. */
function buildIceShardTexture(scene: Phaser.Scene): void {
  const g = scene.make.graphics({ x: 0, y: 0 }, false);
  const shard = vecPoints([
    [10, 1],
    [18, 10],
    [10, 19],
    [2, 10],
  ]);
  g.fillStyle(0xccf2ff, 1);
  g.fillPoints(shard, true);
  g.lineStyle(1.8, 0x2d7ab8, 1);
  g.strokePoints(shard, true, true);
  g.generateTexture(SNOWBALL_TEXTURE_KEYS.ICE_SHARD, 20, 20);
  g.destroy();
}
