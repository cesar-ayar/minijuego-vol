// Generador de texturas cel-shaded cacheadas en GPU para Taller Exprés de Regalos

import Phaser from 'phaser';
import type { GiftPartChoiceIndex, GiftStepKind } from '@/rules/giftWorkshopGameplay';

/** Claves de texturas procedurales para cajas, moños, sellos y efectos del taller. */
export const GIFT_WORKSHOP_TEXTURE_KEYS = {
  BOX_RED: 'gift_ws_box_red',
  BOX_GREEN: 'gift_ws_box_green',
  BOX_BLUE: 'gift_ws_box_blue',
  RIBBON_GOLD: 'gift_ws_ribbon_gold',
  RIBBON_RED: 'gift_ws_ribbon_red',
  RIBBON_CYAN: 'gift_ws_ribbon_cyan',
  CHARM_STAR: 'gift_ws_charm_star',
  CHARM_PINE: 'gift_ws_charm_pine',
  CHARM_CANDY: 'gift_ws_charm_candy',
  ICON_RIBBON_GOLD: 'gift_ws_icon_ribbon_gold',
  ICON_RIBBON_RED: 'gift_ws_icon_ribbon_red',
  ICON_RIBBON_CYAN: 'gift_ws_icon_ribbon_cyan',
  ICON_CHARM_STAR: 'gift_ws_icon_charm_star',
  ICON_CHARM_PINE: 'gift_ws_icon_charm_pine',
  ICON_CHARM_CANDY: 'gift_ws_icon_charm_candy',
} as const;

const INK_OUTLINE = 0x122030;

/** Convierte pares `[x, y]` en `Phaser.Math.Vector2[]` compatibles con Phaser 4. */
function vecPoints(coords: Array<[number, number]>): Phaser.Math.Vector2[] {
  return coords.map(([x, y]) => new Phaser.Math.Vector2(x, y));
}

/** Devuelve la clave de textura superponible (120×112) para una etapa y opción dada. */
export function getGiftLayerTextureKey(
  step: GiftStepKind,
  choice: GiftPartChoiceIndex
): string {
  if (step === 'box') {
    return [
      GIFT_WORKSHOP_TEXTURE_KEYS.BOX_RED,
      GIFT_WORKSHOP_TEXTURE_KEYS.BOX_GREEN,
      GIFT_WORKSHOP_TEXTURE_KEYS.BOX_BLUE,
    ][choice];
  }
  if (step === 'ribbon') {
    return [
      GIFT_WORKSHOP_TEXTURE_KEYS.RIBBON_GOLD,
      GIFT_WORKSHOP_TEXTURE_KEYS.RIBBON_RED,
      GIFT_WORKSHOP_TEXTURE_KEYS.RIBBON_CYAN,
    ][choice];
  }
  return [
    GIFT_WORKSHOP_TEXTURE_KEYS.CHARM_STAR,
    GIFT_WORKSHOP_TEXTURE_KEYS.CHARM_PINE,
    GIFT_WORKSHOP_TEXTURE_KEYS.CHARM_CANDY,
  ][choice];
}

/** Devuelve la clave de icono nítido para los botones de estación y tarjetas de pedido. */
export function getGiftChoiceIconKey(
  step: GiftStepKind,
  choice: GiftPartChoiceIndex
): string {
  if (step === 'box') {
    return getGiftLayerTextureKey('box', choice);
  }
  if (step === 'ribbon') {
    return [
      GIFT_WORKSHOP_TEXTURE_KEYS.ICON_RIBBON_GOLD,
      GIFT_WORKSHOP_TEXTURE_KEYS.ICON_RIBBON_RED,
      GIFT_WORKSHOP_TEXTURE_KEYS.ICON_RIBBON_CYAN,
    ][choice];
  }
  return [
    GIFT_WORKSHOP_TEXTURE_KEYS.ICON_CHARM_STAR,
    GIFT_WORKSHOP_TEXTURE_KEYS.ICON_CHARM_PINE,
    GIFT_WORKSHOP_TEXTURE_KEYS.ICON_CHARM_CANDY,
  ][choice];
}

/** Garantiza que todas las texturas del taller existan en caché GPU (se generan una sola vez). */
export function ensureGiftWorkshopTextures(scene: Phaser.Scene): void {
  const boxSpecs = [
    { key: GIFT_WORKSHOP_TEXTURE_KEYS.BOX_RED, main: 0xd9363e, shade: 0xa61f29, lid: 0xf04d54 },
    { key: GIFT_WORKSHOP_TEXTURE_KEYS.BOX_GREEN, main: 0x249c57, shade: 0x16733d, lid: 0x34bd6e },
    { key: GIFT_WORKSHOP_TEXTURE_KEYS.BOX_BLUE, main: 0x357fd1, shade: 0x225a9c, lid: 0x4f9cf0 },
  ];
  for (const spec of boxSpecs) {
    if (!scene.textures.exists(spec.key)) {
      buildBoxTexture(scene, spec.key, spec.main, spec.shade, spec.lid);
    }
  }

  const ribbonSpecs = [
    {
      layerKey: GIFT_WORKSHOP_TEXTURE_KEYS.RIBBON_GOLD,
      iconKey: GIFT_WORKSHOP_TEXTURE_KEYS.ICON_RIBBON_GOLD,
      main: 0xf4c542,
      shade: 0xc9931c,
      highlight: 0xfff0a6,
    },
    {
      layerKey: GIFT_WORKSHOP_TEXTURE_KEYS.RIBBON_RED,
      iconKey: GIFT_WORKSHOP_TEXTURE_KEYS.ICON_RIBBON_RED,
      main: 0xe63946,
      shade: 0xa81d29,
      highlight: 0xff8a93,
    },
    {
      layerKey: GIFT_WORKSHOP_TEXTURE_KEYS.RIBBON_CYAN,
      iconKey: GIFT_WORKSHOP_TEXTURE_KEYS.ICON_RIBBON_CYAN,
      main: 0x4fc3f7,
      shade: 0x1f8bc0,
      highlight: 0xc9f1ff,
    },
  ];
  for (const spec of ribbonSpecs) {
    if (!scene.textures.exists(spec.layerKey)) {
      buildRibbonLayerTexture(scene, spec.layerKey, spec.main, spec.shade, spec.highlight);
    }
    if (!scene.textures.exists(spec.iconKey)) {
      buildRibbonIconTexture(scene, spec.iconKey, spec.main, spec.shade, spec.highlight);
    }
  }

  if (!scene.textures.exists(GIFT_WORKSHOP_TEXTURE_KEYS.CHARM_STAR)) {
    buildCharmLayerTexture(scene, GIFT_WORKSHOP_TEXTURE_KEYS.CHARM_STAR, 'star');
  }
  if (!scene.textures.exists(GIFT_WORKSHOP_TEXTURE_KEYS.CHARM_PINE)) {
    buildCharmLayerTexture(scene, GIFT_WORKSHOP_TEXTURE_KEYS.CHARM_PINE, 'pine');
  }
  if (!scene.textures.exists(GIFT_WORKSHOP_TEXTURE_KEYS.CHARM_CANDY)) {
    buildCharmLayerTexture(scene, GIFT_WORKSHOP_TEXTURE_KEYS.CHARM_CANDY, 'candy');
  }

  if (!scene.textures.exists(GIFT_WORKSHOP_TEXTURE_KEYS.ICON_CHARM_STAR)) {
    buildCharmIconTexture(scene, GIFT_WORKSHOP_TEXTURE_KEYS.ICON_CHARM_STAR, 'star');
  }
  if (!scene.textures.exists(GIFT_WORKSHOP_TEXTURE_KEYS.ICON_CHARM_PINE)) {
    buildCharmIconTexture(scene, GIFT_WORKSHOP_TEXTURE_KEYS.ICON_CHARM_PINE, 'pine');
  }
  if (!scene.textures.exists(GIFT_WORKSHOP_TEXTURE_KEYS.ICON_CHARM_CANDY)) {
    buildCharmIconTexture(scene, GIFT_WORKSHOP_TEXTURE_KEYS.ICON_CHARM_CANDY, 'candy');
  }
}

/** Dibuja una caja de regalo cel-shaded (120×112) con tapa, brillo lateral y contorno definido. */
function buildBoxTexture(
  scene: Phaser.Scene,
  key: string,
  main: number,
  shade: number,
  lid: number
): void {
  const g = scene.make.graphics({ x: 0, y: 0 }, false);

  // Cuerpo inferior de la caja
  g.fillStyle(main, 1);
  g.fillRoundedRect(16, 42, 88, 60, 8);
  // Sombra cel-shading en el tercio derecho
  g.fillStyle(shade, 1);
  g.fillRoundedRect(74, 44, 28, 56, 6);
  // Brillo especular izquierdo
  g.fillStyle(0xffffff, 0.22);
  g.fillRoundedRect(22, 48, 12, 46, 5);
  // Contorno del cuerpo
  g.lineStyle(3.5, INK_OUTLINE, 1);
  g.strokeRoundedRect(16, 42, 88, 60, 8);

  // Tapa superior sobresaliente
  g.fillStyle(lid, 1);
  g.fillRoundedRect(10, 28, 100, 22, 7);
  g.fillStyle(shade, 0.6);
  g.fillRect(78, 30, 30, 18);
  g.fillStyle(0xffffff, 0.28);
  g.fillRoundedRect(16, 31, 56, 7, 4);
  g.lineStyle(3.5, INK_OUTLINE, 1);
  g.strokeRoundedRect(10, 28, 100, 22, 7);

  g.generateTexture(key, 120, 112);
  g.destroy();
}

/** Dibuja la capa superponible de cinta y moño (120×112) alineada exactamente con la caja. */
function buildRibbonLayerTexture(
  scene: Phaser.Scene,
  key: string,
  main: number,
  shade: number,
  highlight: number
): void {
  const g = scene.make.graphics({ x: 0, y: 0 }, false);

  // Cinta horizontal sobre el cuerpo
  g.fillStyle(main, 1);
  g.fillRect(16, 65, 88, 13);
  g.fillStyle(shade, 0.55);
  g.fillRect(76, 65, 28, 13);
  g.lineStyle(2.5, INK_OUTLINE, 1);
  g.strokeRect(16, 65, 88, 13);

  // Cinta vertical desde la tapa hasta la base
  g.fillStyle(main, 1);
  g.fillRect(52, 28, 16, 74);
  g.fillStyle(highlight, 0.55);
  g.fillRect(54, 30, 5, 70);
  g.lineStyle(2.5, INK_OUTLINE, 1);
  g.strokeRect(52, 28, 16, 74);

  // Lazos superiores del moño
  drawBowAt(g, 60, 22, 1, main, shade, highlight);

  g.generateTexture(key, 120, 112);
  g.destroy();
}

/** Dibuja un icono grande y claro de moño (88×72) para botones de estación. */
function buildRibbonIconTexture(
  scene: Phaser.Scene,
  key: string,
  main: number,
  shade: number,
  highlight: number
): void {
  const g = scene.make.graphics({ x: 0, y: 0 }, false);
  // Colas colgantes del moño
  g.fillStyle(shade, 1);
  g.fillPoints(
    vecPoints([
      [38, 36],
      [20, 62],
      [30, 62],
      [44, 42],
    ]),
    true
  );
  g.fillPoints(
    vecPoints([
      [50, 36],
      [68, 62],
      [58, 62],
      [44, 42],
    ]),
    true
  );
  g.lineStyle(2.8, INK_OUTLINE, 1);
  g.strokePoints(
    vecPoints([
      [38, 36],
      [20, 62],
      [30, 62],
      [44, 42],
    ]),
    true,
    true
  );
  g.strokePoints(
    vecPoints([
      [50, 36],
      [68, 62],
      [58, 62],
      [44, 42],
    ]),
    true,
    true
  );

  drawBowAt(g, 44, 30, 1.38, main, shade, highlight);

  g.generateTexture(key, 88, 72);
  g.destroy();
}

/** Helper compartido para trazar un moño navideño cel-shading en `(cx, cy)`. */
function drawBowAt(
  g: Phaser.GameObjects.Graphics,
  cx: number,
  cy: number,
  scale: number,
  main: number,
  shade: number,
  highlight: number
): void {
  const lw = 24 * scale;
  const lh = 16 * scale;
  const ox = 14 * scale;

  g.fillStyle(main, 1);
  g.fillEllipse(cx - ox, cy, lw, lh);
  g.fillEllipse(cx + ox, cy, lw, lh);

  g.fillStyle(highlight, 0.55);
  g.fillEllipse(cx - ox - 2 * scale, cy - 3 * scale, lw * 0.48, lh * 0.36);
  g.fillEllipse(cx + ox - 2 * scale, cy - 3 * scale, lw * 0.48, lh * 0.36);

  g.lineStyle(3, INK_OUTLINE, 1);
  g.strokeEllipse(cx - ox, cy, lw, lh);
  g.strokeEllipse(cx + ox, cy, lw, lh);

  // Nudo central
  g.fillStyle(shade, 1);
  g.fillCircle(cx, cy + 2 * scale, 8 * scale);
  g.fillStyle(main, 1);
  g.fillCircle(cx - 1 * scale, cy + 1 * scale, 6 * scale);
  g.lineStyle(2.8, INK_OUTLINE, 1);
  g.strokeCircle(cx, cy + 2 * scale, 8 * scale);
}

/** Dibuja la capa superponible del sello/adorno (120×112) pegada al frente de la caja. */
function buildCharmLayerTexture(
  scene: Phaser.Scene,
  key: string,
  kind: 'star' | 'pine' | 'candy'
): void {
  const g = scene.make.graphics({ x: 0, y: 0 }, false);
  // Medallón blanco cremoso detrás del sello para garantizar contraste sobre cualquier color de caja
  g.fillStyle(0xfdf8ec, 0.96);
  g.fillCircle(60, 72, 22);
  g.lineStyle(3, INK_OUTLINE, 1);
  g.strokeCircle(60, 72, 22);

  drawCharmGlyph(g, 60, 72, 0.92, kind);
  g.generateTexture(key, 120, 112);
  g.destroy();
}

/** Dibuja el icono grande del sello/adorno (80×80) para los botones de selección. */
function buildCharmIconTexture(
  scene: Phaser.Scene,
  key: string,
  kind: 'star' | 'pine' | 'candy'
): void {
  const g = scene.make.graphics({ x: 0, y: 0 }, false);
  g.fillStyle(0xfdf8ec, 0.96);
  g.fillCircle(40, 40, 32);
  g.lineStyle(3.2, INK_OUTLINE, 1);
  g.strokeCircle(40, 40, 32);

  drawCharmGlyph(g, 40, 40, 1.32, kind);
  g.generateTexture(key, 80, 80);
  g.destroy();
}

/** Traza el glifo cel-shading del sello elegido (Estrella, Pino o Bastón de caramelo). */
function drawCharmGlyph(
  g: Phaser.GameObjects.Graphics,
  cx: number,
  cy: number,
  scale: number,
  kind: 'star' | 'pine' | 'candy'
): void {
  if (kind === 'star') {
    const outer = 17 * scale;
    const inner = 7.5 * scale;
    const pts: Phaser.Math.Vector2[] = [];
    for (let i = 0; i < 10; i++) {
      const r = i % 2 === 0 ? outer : inner;
      const angle = -Math.PI / 2 + (i * Math.PI) / 5;
      pts.push(new Phaser.Math.Vector2(cx + Math.cos(angle) * r, cy + Math.sin(angle) * r));
    }
    g.fillStyle(0xffd54f, 1);
    g.fillPoints(pts, true);
    g.lineStyle(2.5, INK_OUTLINE, 1);
    g.strokePoints(pts, true, true);
    return;
  }

  if (kind === 'pine') {
    // Tronco
    g.fillStyle(0x7a4c2a, 1);
    g.fillRect(cx - 3.5 * scale, cy + 8 * scale, 7 * scale, 8 * scale);
    g.lineStyle(2, INK_OUTLINE, 1);
    g.strokeRect(cx - 3.5 * scale, cy + 8 * scale, 7 * scale, 8 * scale);

    // Dos niveles de pino
    const levels = [
      { top: -4, bot: 10, half: 14, color: 0x1e8f4e },
      { top: -15, bot: 1, half: 10.5, color: 0x2ec26b },
    ];
    for (const lv of levels) {
      g.fillStyle(lv.color, 1);
      g.fillTriangle(
        cx,
        cy + lv.top * scale,
        cx - lv.half * scale,
        cy + lv.bot * scale,
        cx + lv.half * scale,
        cy + lv.bot * scale
      );
      g.lineStyle(2.4, INK_OUTLINE, 1);
      g.strokeTriangle(
        cx,
        cy + lv.top * scale,
        cx - lv.half * scale,
        cy + lv.bot * scale,
        cx + lv.half * scale,
        cy + lv.bot * scale
      );
    }
    g.fillStyle(0xffd54f, 1);
    g.fillCircle(cx, cy - 15 * scale, 3.2 * scale);
    return;
  }

  // Bastón de caramelo navideño rojo y blanco
  g.lineStyle(8.5 * scale, INK_OUTLINE, 1);
  g.beginPath();
  g.moveTo(cx + 3 * scale, cy + 14 * scale);
  g.lineTo(cx + 3 * scale, cy - 5 * scale);
  g.arc(cx - 3.5 * scale, cy - 5 * scale, 6.5 * scale, 0, Math.PI, true);
  g.strokePath();

  g.lineStyle(5 * scale, 0xffffff, 1);
  g.beginPath();
  g.moveTo(cx + 3 * scale, cy + 14 * scale);
  g.lineTo(cx + 3 * scale, cy - 5 * scale);
  g.arc(cx - 3.5 * scale, cy - 5 * scale, 6.5 * scale, 0, Math.PI, true);
  g.strokePath();

  // Franjas rojas del caramelo
  g.fillStyle(0xe53935, 1);
  g.fillRect(cx + 0.5 * scale, cy + 5 * scale, 5 * scale, 4 * scale);
  g.fillRect(cx + 0.5 * scale, cy - 3 * scale, 5 * scale, 4 * scale);
  g.fillCircle(cx - 8 * scale, cy - 9 * scale, 2.8 * scale);
}
