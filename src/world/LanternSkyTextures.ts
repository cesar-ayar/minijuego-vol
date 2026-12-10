// Generador de texturas cel-shaded cacheadas en GPU para Ruta de Faroles y Constelaciones

import Phaser from 'phaser';

/** Claves de texturas procedurales cacheadas para faroles, estrellas y cometas. */
export const LANTERN_SKY_TEXTURE_KEYS = {
  LANTERN_UNLIT: 'lantern_sky_post_unlit',
  LANTERN_LIT: 'lantern_sky_post_lit',
  STAR_DIM: 'lantern_sky_star_dim',
  STAR_TARGET: 'lantern_sky_star_target',
  STAR_LIT: 'lantern_sky_star_lit',
  STAR_GOLDEN: 'lantern_sky_star_golden',
  SHOOTING_STAR: 'lantern_sky_shooting_star',
  HALO_CYAN: 'lantern_sky_halo_cyan',
} as const;

const INK_OUTLINE = 0x101c2c;

/** Convierte pares `[x, y]` en `Phaser.Math.Vector2[]` compatibles con Phaser 4. */
function vecPoints(coords: Array<[number, number]>): Phaser.Math.Vector2[] {
  return coords.map(([x, y]) => new Phaser.Math.Vector2(x, y));
}

/** Construye puntos de una estrella simétrica de `tips` puntas centrada en `(cx, cy)`. */
function makeStarPolygon(
  cx: number,
  cy: number,
  tips: number,
  outerR: number,
  innerR: number
): Phaser.Math.Vector2[] {
  const pts: Phaser.Math.Vector2[] = [];
  const total = tips * 2;
  for (let i = 0; i < total; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const angle = -Math.PI / 2 + (i * Math.PI) / tips;
    pts.push(new Phaser.Math.Vector2(cx + Math.cos(angle) * r, cy + Math.sin(angle) * r));
  }
  return pts;
}

/**
 * Garantiza que todas las texturas del minijuego existan en caché GPU.
 * Se generan una sola vez por sesión y se reutilizan en cada reinicio.
 */
export function ensureLanternSkyTextures(scene: Phaser.Scene): void {
  if (!scene.textures.exists(LANTERN_SKY_TEXTURE_KEYS.LANTERN_UNLIT)) {
    buildLanternPostTexture(scene, LANTERN_SKY_TEXTURE_KEYS.LANTERN_UNLIT, false);
  }
  if (!scene.textures.exists(LANTERN_SKY_TEXTURE_KEYS.LANTERN_LIT)) {
    buildLanternPostTexture(scene, LANTERN_SKY_TEXTURE_KEYS.LANTERN_LIT, true);
  }
  if (!scene.textures.exists(LANTERN_SKY_TEXTURE_KEYS.STAR_DIM)) {
    buildStarNodeTexture(scene, LANTERN_SKY_TEXTURE_KEYS.STAR_DIM, 'dim');
  }
  if (!scene.textures.exists(LANTERN_SKY_TEXTURE_KEYS.STAR_TARGET)) {
    buildStarNodeTexture(scene, LANTERN_SKY_TEXTURE_KEYS.STAR_TARGET, 'target');
  }
  if (!scene.textures.exists(LANTERN_SKY_TEXTURE_KEYS.STAR_LIT)) {
    buildStarNodeTexture(scene, LANTERN_SKY_TEXTURE_KEYS.STAR_LIT, 'lit');
  }
  if (!scene.textures.exists(LANTERN_SKY_TEXTURE_KEYS.STAR_GOLDEN)) {
    buildStarNodeTexture(scene, LANTERN_SKY_TEXTURE_KEYS.STAR_GOLDEN, 'golden');
  }
  if (!scene.textures.exists(LANTERN_SKY_TEXTURE_KEYS.SHOOTING_STAR)) {
    buildShootingStarTexture(scene);
  }
  if (!scene.textures.exists(LANTERN_SKY_TEXTURE_KEYS.HALO_CYAN)) {
    buildCyanHaloTexture(scene);
  }
}

/** Dibuja un farol invernal cel-shading (84×128) apagado o encendido con nieve en el techo. */
function buildLanternPostTexture(scene: Phaser.Scene, key: string, lit: boolean): void {
  const g = scene.make.graphics({ x: 0, y: 0 }, false);
  const cx = 42;

  // Base nevada del poste
  g.fillStyle(0xdbeeff, 0.96);
  g.fillEllipse(cx, 118, 48, 14);
  g.lineStyle(2.5, INK_OUTLINE, 1);
  g.strokeEllipse(cx, 118, 48, 14);

  // Pedestal y columna de hierro forjado
  g.fillStyle(0x28384a, 1);
  g.fillRoundedRect(cx - 10, 104, 20, 14, 4);
  g.fillRect(cx - 5, 62, 10, 44);
  g.fillStyle(0x4b637d, 0.75);
  g.fillRect(cx - 3, 64, 3, 40);
  g.lineStyle(3, INK_OUTLINE, 1);
  g.strokeRoundedRect(cx - 10, 104, 20, 14, 4);
  g.strokeRect(cx - 5, 62, 10, 44);

  // Cuello y ménsula debajo de la linterna
  g.fillStyle(0x1f2f40, 1);
  g.fillRoundedRect(cx - 14, 58, 28, 8, 4);
  g.lineStyle(2.6, INK_OUTLINE, 1);
  g.strokeRoundedRect(cx - 14, 58, 28, 8, 4);

  // Cuerpo de cristal trapezoidal de la linterna
  const glassPts = vecPoints([
    [cx - 18, 26],
    [cx + 18, 26],
    [cx + 13, 58],
    [cx - 13, 58],
  ]);

  if (lit) {
    // Cristal encendido cálido con degradado visual en capas
    g.fillStyle(0xffb830, 1);
    g.fillPoints(glassPts, true);
    g.fillStyle(0xffe680, 1);
    g.fillEllipse(cx, 42, 22, 24);
    g.fillStyle(0xfffdf0, 1);
    g.fillEllipse(cx, 41, 10, 14);
  } else {
    // Cristal apagado escarchado
    g.fillStyle(0x3a526e, 0.92);
    g.fillPoints(glassPts, true);
    g.fillStyle(0x6382a6, 0.65);
    g.fillPoints(
      vecPoints([
        [cx - 14, 29],
        [cx - 3, 29],
        [cx - 5, 54],
        [cx - 11, 54],
      ]),
      true
    );
  }

  // Contorno y costillas metálicas de la linterna
  g.lineStyle(3, INK_OUTLINE, 1);
  g.strokePoints(glassPts, true, true);
  g.lineStyle(2.4, INK_OUTLINE, 1);
  g.lineBetween(cx, 26, cx, 58);

  // Cúpula/techo de la linterna
  const roofPts = vecPoints([
    [cx, 10],
    [cx + 24, 26],
    [cx - 24, 26],
  ]);
  g.fillStyle(lit ? 0xa62632 : 0x26374a, 1);
  g.fillPoints(roofPts, true);
  g.lineStyle(3, INK_OUTLINE, 1);
  g.strokePoints(roofPts, true, true);

  // Copo de nieve posado sobre el techo
  g.fillStyle(0xf2f8ff, 1);
  g.fillEllipse(cx - 5, 18, 20, 7);
  g.fillEllipse(cx + 9, 21, 16, 6);
  g.lineStyle(2, INK_OUTLINE, 0.9);
  g.strokeEllipse(cx - 5, 18, 20, 7);

  // Remate dorado en la punta
  g.fillStyle(lit ? 0xffe066 : 0x8ea4bd, 1);
  g.fillCircle(cx, 8, 5);
  g.lineStyle(2.2, INK_OUTLINE, 1);
  g.strokeCircle(cx, 8, 5);

  // Lazo navideño rojo en el poste
  g.fillStyle(0xd9363e, 1);
  g.fillEllipse(cx - 8, 72, 12, 8);
  g.fillEllipse(cx + 8, 72, 12, 8);
  g.fillCircle(cx, 72, 4.5);
  g.lineStyle(2, INK_OUTLINE, 1);
  g.strokeEllipse(cx - 8, 72, 12, 8);
  g.strokeEllipse(cx + 8, 72, 12, 8);

  g.generateTexture(key, 84, 128);
  g.destroy();
}

/** Dibuja un nodo de estrella cel-shading (64×64) según su estado en la constelación. */
function buildStarNodeTexture(
  scene: Phaser.Scene,
  key: string,
  variant: 'dim' | 'target' | 'lit' | 'golden'
): void {
  const g = scene.make.graphics({ x: 0, y: 0 }, false);
  const cx = 32;
  const cy = 32;

  if (variant === 'dim') {
    g.fillStyle(0x6ea8fe, 0.18);
    g.fillCircle(cx, cy, 22);
    const pts = makeStarPolygon(cx, cy, 4, 18, 7.5);
    g.fillStyle(0x9bc0e8, 0.94);
    g.fillPoints(pts, true);
    g.lineStyle(2.6, INK_OUTLINE, 1);
    g.strokePoints(pts, true, true);
    g.fillStyle(0xe8f4ff, 0.95);
    g.fillCircle(cx, cy, 5.5);
  } else if (variant === 'target') {
    g.fillStyle(0xffd54f, 0.28);
    g.fillCircle(cx, cy, 27);
    const pts = makeStarPolygon(cx, cy, 5, 23, 10.5);
    g.fillStyle(0xffd54f, 1);
    g.fillPoints(pts, true);
    g.lineStyle(2.8, INK_OUTLINE, 1);
    g.strokePoints(pts, true, true);
    g.fillStyle(0xfffbe0, 1);
    g.fillCircle(cx, cy, 7.5);
  } else if (variant === 'lit') {
    g.fillStyle(0x5eead4, 0.28);
    g.fillCircle(cx, cy, 27);
    const pts = makeStarPolygon(cx, cy, 5, 22, 9.5);
    g.fillStyle(0x7be0ff, 1);
    g.fillPoints(pts, true);
    g.lineStyle(2.6, INK_OUTLINE, 1);
    g.strokePoints(pts, true, true);
    g.fillStyle(0xffffff, 1);
    g.fillCircle(cx, cy, 8);
  } else {
    g.fillStyle(0xffe066, 0.34);
    g.fillCircle(cx, cy, 29);
    const pts = makeStarPolygon(cx, cy, 6, 25, 11);
    g.fillStyle(0xffc933, 1);
    g.fillPoints(pts, true);
    g.lineStyle(2.8, INK_OUTLINE, 1);
    g.strokePoints(pts, true, true);
    g.fillStyle(0xfffef0, 1);
    g.fillCircle(cx, cy, 8.5);
  }

  g.generateTexture(key, 64, 64);
  g.destroy();
}

/** Dibuja una estrella fugaz navideña (128×44) con cola luminosa cel-shading. */
function buildShootingStarTexture(scene: Phaser.Scene): void {
  const g = scene.make.graphics({ x: 0, y: 0 }, false);

  // Cola luminosa estilizada (de izquierda hacia la cabeza a la derecha)
  g.fillStyle(0x5eead4, 0.45);
  g.fillPoints(
    vecPoints([
      [4, 22],
      [96, 10],
      [96, 34],
    ]),
    true
  );
  g.fillStyle(0xffe066, 0.85);
  g.fillPoints(
    vecPoints([
      [28, 22],
      [98, 14],
      [98, 30],
    ]),
    true
  );

  // Cabeza de estrella dorada
  const starPts = makeStarPolygon(102, 22, 5, 18, 8);
  g.fillStyle(0xffd54f, 1);
  g.fillPoints(starPts, true);
  g.lineStyle(2.6, INK_OUTLINE, 1);
  g.strokePoints(starPts, true, true);
  g.fillStyle(0xffffff, 1);
  g.fillCircle(102, 22, 5.5);

  g.generateTexture(LANTERN_SKY_TEXTURE_KEYS.SHOOTING_STAR, 128, 44);
  g.destroy();
}

/** Dibuja un halo radial cian suave (96×96) para resplandor aditivo de estrellas. */
function buildCyanHaloTexture(scene: Phaser.Scene): void {
  const g = scene.make.graphics({ x: 0, y: 0 }, false);
  const cx = 48;
  const cy = 48;
  const rings = [
    { r: 44, a: 0.08, c: 0x6ea8fe },
    { r: 34, a: 0.14, c: 0x5eead4 },
    { r: 24, a: 0.24, c: 0x9ef0ff },
    { r: 14, a: 0.42, c: 0xffffff },
  ];
  for (const ring of rings) {
    g.fillStyle(ring.c, ring.a);
    g.fillCircle(cx, cy, ring.r);
  }
  g.generateTexture(LANTERN_SKY_TEXTURE_KEYS.HALO_CYAN, 96, 96);
  g.destroy();
}
