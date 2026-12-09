// Generador de texturas cel-shaded (una sola vez en GPU) para obstáculos navideños y rampas de vuelo

import Phaser from 'phaser';

/** Claves de texturas procedurales cacheadas para los obstáculos y efectos de `PatrolMissionScene`. */
export const PATROL_HAZARD_TEXTURE_KEYS = {
  GIFT_STACK: 'patrol_hazard_gift_stack',
  CANDY_BARRIER: 'patrol_hazard_candy_barrier',
  XMAS_TREE: 'patrol_hazard_xmas_tree',
  FESTIVE_RAMP: 'patrol_hazard_festive_ramp',
  STAR_SPARK: 'patrol_fx_star',
} as const;

const INK_OUTLINE = 0x122030;

/** Convierte pares `[x, y]` en `Phaser.Math.Vector2[]` compatibles con Graphics en Phaser 4. */
function vecPoints(coords: Array<[number, number]>): Phaser.Math.Vector2[] {
  return coords.map(([x, y]) => new Phaser.Math.Vector2(x, y));
}

/**
 * Garantiza que todas las texturas navideñas de obstáculos y rampas existan en el TextureManager.
 * Solo dibuja una vez por sesión; en reinicios de escena reutiliza las texturas cacheadas.
 */
export function ensurePatrolHazardTextures(scene: Phaser.Scene): void {
  if (!scene.textures.exists(PATROL_HAZARD_TEXTURE_KEYS.GIFT_STACK)) {
    buildGiftStackTexture(scene);
  }
  if (!scene.textures.exists(PATROL_HAZARD_TEXTURE_KEYS.CANDY_BARRIER)) {
    buildCandyBarrierTexture(scene);
  }
  if (!scene.textures.exists(PATROL_HAZARD_TEXTURE_KEYS.XMAS_TREE)) {
    buildXmasTreeTexture(scene);
  }
  if (!scene.textures.exists(PATROL_HAZARD_TEXTURE_KEYS.FESTIVE_RAMP)) {
    buildFestiveRampTexture(scene);
  }
  if (!scene.textures.exists(PATROL_HAZARD_TEXTURE_KEYS.STAR_SPARK)) {
    buildStarSparkTexture(scene);
  }
}

/** Dibuja una pila festiva de regalos navideños con moños dorados y contornos cel-shading. */
function buildGiftStackTexture(scene: Phaser.Scene): void {
  const g = scene.make.graphics({ x: 0, y: 0 }, false);

  // Caja base roja grande
  g.fillStyle(0xd9363e, 1);
  g.fillRoundedRect(12, 42, 72, 42, 6);
  g.fillStyle(0xb3222b, 1);
  g.fillRect(58, 44, 24, 38);
  g.fillStyle(0xf2c14e, 1);
  g.fillRect(42, 42, 12, 42);
  g.fillRect(12, 58, 72, 9);
  g.lineStyle(3, INK_OUTLINE, 1);
  g.strokeRoundedRect(12, 42, 72, 42, 6);

  // Caja intermedia verde esmeralda
  g.fillStyle(0x239e5c, 1);
  g.fillRoundedRect(24, 16, 48, 30, 5);
  g.fillStyle(0x187a46, 1);
  g.fillRect(54, 18, 16, 26);
  g.fillStyle(0xff5252, 1);
  g.fillRect(43, 16, 10, 30);
  g.fillRect(24, 27, 48, 7);
  g.lineStyle(3, INK_OUTLINE, 1);
  g.strokeRoundedRect(24, 16, 48, 30, 5);

  // Moño dorado superior
  g.fillStyle(0xffd54f, 1);
  g.fillEllipse(40, 12, 18, 11);
  g.fillEllipse(56, 12, 18, 11);
  g.fillCircle(48, 14, 6);
  g.lineStyle(2.5, INK_OUTLINE, 1);
  g.strokeEllipse(40, 12, 18, 11);
  g.strokeEllipse(56, 12, 18, 11);
  g.strokeCircle(48, 14, 6);

  // Detalle de nieve fresca en la base
  g.fillStyle(0xeef7ff, 0.95);
  g.fillEllipse(24, 82, 26, 10);
  g.fillEllipse(72, 82, 24, 9);

  g.generateTexture(PATROL_HAZARD_TEXTURE_KEYS.GIFT_STACK, 96, 88);
  g.destroy();
}

/** Dibuja una barrera navideña estilo bastón de caramelo con luces y muérdago. */
function buildCandyBarrierTexture(scene: Phaser.Scene): void {
  const g = scene.make.graphics({ x: 0, y: 0 }, false);

  // Soportes laterales metálicos con nieve
  g.fillStyle(0x3a4c60, 1);
  g.fillRoundedRect(14, 18, 14, 46, 4);
  g.fillRoundedRect(88, 18, 14, 46, 4);
  g.lineStyle(3, INK_OUTLINE, 1);
  g.strokeRoundedRect(14, 18, 14, 46, 4);
  g.strokeRoundedRect(88, 18, 14, 46, 4);

  // Balizas doradas en la cima de los postes
  g.fillStyle(0xffd54f, 1);
  g.fillCircle(21, 14, 8);
  g.fillCircle(95, 14, 8);
  g.lineStyle(2.5, INK_OUTLINE, 1);
  g.strokeCircle(21, 14, 8);
  g.strokeCircle(95, 14, 8);

  // Travesaño principal con franjas de caramelo rojo y blanco
  g.fillStyle(0xf8fbff, 1);
  g.fillRoundedRect(8, 22, 100, 24, 6);
  g.fillStyle(0xd9323a, 1);
  const stripeXs = [14, 34, 54, 74, 92];
  for (const sx of stripeXs) {
    g.fillPoints(
      vecPoints([
        [sx, 45],
        [sx + 10, 45],
        [sx + 16, 23],
        [sx + 6, 23],
      ]),
      true
    );
  }
  g.lineStyle(3, INK_OUTLINE, 1);
  g.strokeRoundedRect(8, 22, 100, 24, 6);

  // Corona verde festiva al centro
  g.fillStyle(0x1f8a4c, 1);
  g.fillCircle(58, 34, 11);
  g.fillStyle(0xf8fbff, 1);
  g.fillCircle(58, 34, 4);
  g.fillStyle(0xe53935, 1);
  g.fillCircle(58, 24, 3.5);
  g.lineStyle(2.5, INK_OUTLINE, 1);
  g.strokeCircle(58, 34, 11);

  // Bases de nieve compacta
  g.fillStyle(0xeaf5ff, 1);
  g.fillEllipse(21, 63, 28, 10);
  g.fillEllipse(95, 63, 28, 10);

  g.generateTexture(PATROL_HAZARD_TEXTURE_KEYS.CANDY_BARRIER, 116, 68);
  g.destroy();
}

/** Dibuja un pino navideño festivo con esferas, guirnalda, nieve y estrella dorada. */
function buildXmasTreeTexture(scene: Phaser.Scene): void {
  const g = scene.make.graphics({ x: 0, y: 0 }, false);

  // Maceta/base festiva roja
  g.fillStyle(0xb72830, 1);
  g.fillRoundedRect(30, 82, 32, 18, 4);
  g.fillStyle(0xf2c14e, 1);
  g.fillRect(30, 88, 32, 5);
  g.lineStyle(3, INK_OUTLINE, 1);
  g.strokeRoundedRect(30, 82, 32, 18, 4);

  // Tres niveles de follaje con sombreado cel-shading
  const tiers = [
    { topY: 48, botY: 84, halfW: 38, color: 0x1d7a47 },
    { topY: 30, botY: 64, halfW: 30, color: 0x249456 },
    { topY: 14, botY: 44, halfW: 21, color: 0x2fae67 },
  ];
  for (const tier of tiers) {
    g.fillStyle(tier.color, 1);
    g.fillTriangle(46, tier.topY, 46 - tier.halfW, tier.botY, 46 + tier.halfW, tier.botY);
    // Borde de nieve en las puntas
    g.fillStyle(0xedf7ff, 0.92);
    g.fillTriangle(46, tier.topY, 46 - tier.halfW * 0.42, tier.topY + 12, 46 + tier.halfW * 0.42, tier.topY + 12);
    g.lineStyle(3, INK_OUTLINE, 1);
    g.strokeTriangle(46, tier.topY, 46 - tier.halfW, tier.botY, 46 + tier.halfW, tier.botY);
  }

  // Esferas navideñas brillantes
  const ornaments = [
    { x: 34, y: 74, c: 0xff4b4b },
    { x: 56, y: 72, c: 0xffd54f },
    { x: 46, y: 60, c: 0x4fc3f7 },
    { x: 36, y: 50, c: 0xffd54f },
    { x: 54, y: 48, c: 0xff4b4b },
    { x: 45, y: 34, c: 0xffeb3b },
  ];
  for (const o of ornaments) {
    g.fillStyle(o.c, 1);
    g.fillCircle(o.x, o.y, 4.5);
    g.lineStyle(1.8, INK_OUTLINE, 1);
    g.strokeCircle(o.x, o.y, 4.5);
  }

  // Estrella dorada en la punta
  const starPts = vecPoints([
    [46, 2],
    [49, 10],
    [57, 11],
    [51, 16],
    [53, 23],
    [46, 19],
    [39, 23],
    [41, 16],
    [35, 11],
    [43, 10],
  ]);
  g.fillStyle(0xffe066, 1);
  g.fillPoints(starPts, true);
  g.lineStyle(2, INK_OUTLINE, 1);
  g.strokePoints(starPts, true, true);

  g.generateTexture(PATROL_HAZARD_TEXTURE_KEYS.XMAS_TREE, 92, 104);
  g.destroy();
}

/** Dibuja una rampa navideña de salto/vuelo con inclinación ascendente hacia la derecha y flechas luminosas. */
function buildFestiveRampTexture(scene: Phaser.Scene): void {
  const g = scene.make.graphics({ x: 0, y: 0 }, false);

  // Cuerpo lateral principal de la cuña (sube de izquierda a derecha)
  g.fillStyle(0xb72830, 1);
  g.fillPoints(
    vecPoints([
      [8, 60],
      [128, 60],
      [128, 16],
      [112, 16],
    ]),
    true
  );

  // Franjas diagonales blancas estilo caramelo sobre el costado
  g.fillStyle(0xf7fbff, 1);
  g.fillPoints(
    vecPoints([
      [44, 60],
      [58, 60],
      [74, 36],
      [64, 40],
    ]),
    true
  );
  g.fillPoints(
    vecPoints([
      [82, 60],
      [96, 60],
      [116, 21],
      [103, 26],
    ]),
    true
  );

  // Estructura de soporte oscura en la parte trasera
  g.fillStyle(0x283a4d, 1);
  g.fillRect(114, 22, 14, 38);

  // Superficie superior de rodadura dorada/hielo con flechas de impulso
  g.fillStyle(0xffd54f, 1);
  g.fillPoints(
    vecPoints([
      [6, 58],
      [112, 12],
      [128, 12],
      [128, 20],
      [22, 60],
    ]),
    true
  );

  // Flechas brillantes de dirección hacia arriba-derecha
  g.lineStyle(4, 0xfff8dc, 1);
  g.beginPath();
  g.moveTo(46, 46);
  g.lineTo(62, 39);
  g.lineTo(54, 51);
  g.moveTo(76, 33);
  g.lineTo(94, 26);
  g.lineTo(85, 38);
  g.strokePath();

  // Contorno cel-shading limpio de toda la rampa
  g.lineStyle(3.2, INK_OUTLINE, 1);
  g.strokePoints(
    vecPoints([
      [6, 60],
      [128, 60],
      [128, 12],
      [112, 12],
    ]),
    true,
    true
  );

  // Nieve acumulada en el pie de entrada y borde trasero
  g.fillStyle(0xeef7ff, 0.95);
  g.fillEllipse(18, 60, 26, 9);
  g.fillEllipse(122, 60, 20, 8);

  g.generateTexture(PATROL_HAZARD_TEXTURE_KEYS.FESTIVE_RAMP, 136, 66);
  g.destroy();
}

/** Dibuja una chispa/estrella dorada de 4 puntas para estela de vuelo y bonificaciones. */
function buildStarSparkTexture(scene: Phaser.Scene): void {
  const g = scene.make.graphics({ x: 0, y: 0 }, false);
  g.fillStyle(0xffe680, 1);
  g.fillPoints(
    vecPoints([
      [12, 1],
      [15, 9],
      [23, 12],
      [15, 15],
      [12, 23],
      [9, 15],
      [1, 12],
      [9, 9],
    ]),
    true
  );
  g.fillStyle(0xffffff, 0.95);
  g.fillCircle(12, 12, 3.2);
  g.generateTexture(PATROL_HAZARD_TEXTURE_KEYS.STAR_SPARK, 24, 24);
  g.destroy();
}
