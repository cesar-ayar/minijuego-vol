// Complejo de meta: Cuartel Militar del Polo Norte + Comandante Santa saludando a 60 FPS

import Phaser from 'phaser';
import type { WeatherPalette } from '@/config/weather';
import { TacticalCharacter } from '@/entities/TacticalCharacter';
import { STORY_TARGET_DISTANCE_METERS, formatDistanceMeters } from '@/rules/patrolGameplay';
import { ATLAS_KEYS } from '@/types/game';

/** Elemento de iluminación ambiental sincronizable con el ciclo Día/Tarde/Noche. */
interface BaseTintedProp {
  sprite: Phaser.GameObjects.Image;
  tintLayer: 'pine' | 'ground';
}

/**
 * Ensambla el Cuartel Militar del Polo Norte al alcanzar la meta de 3,000 m:
 * - Capa trasera (depth 19.2): aurora boreal, terraza nevada fortificada, fachada del cuartel
 *   con letrero "CUARTEL MILITAR • POLO NORTE", torre de vigilancia con reflector giratorio,
 *   garita, barrera elevada, asta a rayas de caramelo con bandera táctica y luces navideñas.
 * - Capa calzada (depth 20.4): franja ajedrezada de meta y arco dorado festivo.
 * - Capa bienvenida (depth 21.6): plataforma ceremonial y Comandante Santa saludando con la mano
 *   junto a su globo de bienvenida al Polo Norte.
 */
export class NorthPoleFinishBase {
  private scene: Phaser.Scene;
  private baseX: number;
  private targetDistanceMeters: number;

  private backdropLayer!: Phaser.GameObjects.Container;
  private finishStripLayer!: Phaser.GameObjects.Container;
  private welcomeLayer!: Phaser.GameObjects.Container;

  private santa!: TacticalCharacter;
  private speechBubble!: Phaser.GameObjects.Container;
  private speechShown = false;

  private auroraGraphics!: Phaser.GameObjects.Graphics;
  private searchlightPivot!: Phaser.GameObjects.Container;
  private searchlightGraphics!: Phaser.GameObjects.Graphics;
  private pennantGraphics!: Phaser.GameObjects.Graphics;
  private twinkleBulbs: Phaser.GameObjects.Arc[] = [];
  private lampGlows: Phaser.GameObjects.Image[] = [];
  private fireGlow?: Phaser.GameObjects.Image;
  private starHalo?: Phaser.GameObjects.Image;
  private tintedProps: BaseTintedProp[] = [];

  private animClock = 0;
  private celebrated = false;

  constructor(
    scene: Phaser.Scene,
    startX: number,
    targetDistanceMeters = STORY_TARGET_DISTANCE_METERS
  ) {
    this.scene = scene;
    this.baseX = startX;
    this.targetDistanceMeters = targetDistanceMeters;

    this.buildBackdropLayer();
    this.buildFinishStripLayer();
    this.buildWelcomeSantaLayer();
    this.setX(startX);
  }

  /** Construye el cuartel militar navideño del Polo Norte detrás de la calzada (depth 19.2). */
  private buildBackdropLayer(): void {
    const layer = this.scene.add.container(this.baseX, 0).setDepth(19.2);
    this.backdropLayer = layer;

    // 1. Aurora boreal suave coronando el cielo sobre el cuartel del Polo Norte
    this.auroraGraphics = this.scene.add.graphics();
    this.drawAuroraRibbon(0);
    layer.add(this.auroraGraphics);

    // 2. Terraza nevada y muro perimetral táctico que enmarca el complejo sobre el camino
    const terrace = this.scene.add.graphics();
    terrace.fillStyle(0x203448, 0.96);
    terrace.fillRoundedRect(-120, 444, 1020, 62, 10);
    terrace.lineStyle(3, 0x0e1824, 1);
    terrace.strokeRoundedRect(-120, 444, 1020, 62, 10);
    // Cima nevada del muro perimetral
    terrace.fillStyle(0xe6f2fc, 1);
    terrace.fillRoundedRect(-124, 440, 1028, 16, 8);
    // Suelo de patio militar nevado al pie de la fachada
    terrace.fillStyle(0xd5e6f5, 1);
    terrace.fillRect(-130, 486, 1040, 26);
    layer.add(terrace);

    // 3. Reja militar perimetral y arboleda nevada flanqueando el complejo
    this.addBackdropSprite(layer, -74, 496, 'base_pines_tall_1', 0.92, 'pine');
    this.addBackdropSprite(layer, 60, 494, 'road_fence_mesh_1', 0.78, 'pine');
    this.addBackdropSprite(layer, 710, 494, 'road_fence_mesh_2', 0.78, 'pine');
    this.addBackdropSprite(layer, 856, 498, 'base_pines_tall_2', 0.94, 'pine');

    // 4. Reflector táctico giratorio pivotado exactamente en la cabina de la torre de vigilancia
    this.searchlightPivot = this.scene.add.container(736, 336);
    this.searchlightGraphics = this.scene.add
      .graphics()
      .setBlendMode(Phaser.BlendModes.ADD);
    this.searchlightGraphics.fillStyle(0xfff0a6, 0.16);
    this.searchlightGraphics.fillTriangle(0, 0, -290, -140, -205, -225);
    this.searchlightPivot.add(this.searchlightGraphics);
    layer.add(this.searchlightPivot);

    // 5. Arquitectura militar principal: Garita, Fachada del Cuartel y Torre de Vigilancia
    this.addBackdropSprite(layer, 84, 496, 'base_gatehouse', 0.74, 'pine');
    this.addBackdropSprite(layer, 468, 494, 'base_hq_facade', 0.88, 'pine');
    this.addBackdropSprite(layer, 774, 496, 'base_watchtower', 0.86, 'pine', {
      glow: { offsetX: -40, offsetY: -162, scale: 1.15 },
    });

    // 6. Decoración navideña de cuartel: luces, guirnaldas y banderines
    this.addBackdropSprite(layer, 336, 376, 'base_lights_string_1', 0.9, 'pine');
    this.addBackdropSprite(layer, 602, 376, 'base_lights_string_2', 0.9, 'pine');
    this.addBackdropSprite(layer, 374, 412, 'base_garland_1', 0.86, 'pine');
    this.addBackdropSprite(layer, 562, 412, 'base_garland_2', 0.86, 'pine');
    this.addBackdropSprite(layer, 204, 470, 'base_bunting', 0.64, 'pine');
    this.addBackdropSprite(layer, 682, 470, 'base_bunting', 0.64, 'pine');

    // 7. Letrero militar monumental del Polo Norte en la azotea del cuartel
    this.buildNorthPoleHqSign(layer, 468, 250);

    // 8. Asta militar del Polo Norte con rayas de caramelo, estrella dorada y bandera ondeante
    this.buildCandyCaneFlagpole(layer, 202, 498);

    // 9. Poste señalizador clásico "POLO NORTE" junto a la garita militar y barrera levantada
    this.buildNorthPoleSignpost(layer, 146, 500);
    this.addBackdropSprite(layer, 160, 502, 'base_barrier', 0.52, 'ground');

    // 10. Utilería cálida del patio militar: faroles, arbustos iluminados, muñeco y barril con fuego
    this.addBackdropSprite(layer, 240, 498, 'base_lamp_post_1', 0.84, 'pine', {
      glow: { offsetX: 16, offsetY: -82, scale: 1.3 },
    });
    this.addBackdropSprite(layer, 624, 498, 'base_lamp_post_3', 0.84, 'pine', {
      glow: { offsetX: -16, offsetY: -82, scale: 1.3 },
    });
    this.addBackdropSprite(layer, 372, 498, 'base_bush_lights', 0.78, 'ground');
    this.addBackdropSprite(layer, 568, 498, 'base_bush_lights', 0.78, 'ground', { flipX: true });
    this.addBackdropSprite(layer, 526, 500, 'base_snowman', 0.62, 'ground');
    this.addBackdropSprite(layer, 668, 502, 'base_fire_barrel', 0.64, 'ground', {
      glow: { offsetX: 0, offsetY: -62, scale: 1.45, flicker: true },
    });

    // 11. Focos festivos parpadeantes a lo largo del alero del cuartel militar
    const bulbColors = [0xff5252, 0xffd54f, 0x4caf50, 0x40c4ff];
    for (let i = 0; i < 15; i++) {
      const bx = 178 + i * 42;
      const by = 326 + Math.sin(i * 0.8) * 4;
      const bulb = this.scene.add.circle(bx, by, 4.2, bulbColors[i % bulbColors.length], 1);
      layer.add(bulb);
      this.twinkleBulbs.push(bulb);
    }
  }

  /** Dibuja el letrero blindado con emblema del Cuartel Militar del Polo Norte. */
  private buildNorthPoleHqSign(parent: Phaser.GameObjects.Container, x: number, y: number): void {
    const sign = this.scene.add.container(x, y);
    const g = this.scene.add.graphics();

    // Soportes metálicos anclados al techo del cuartel
    g.fillStyle(0x28384a, 1);
    g.fillRect(-170, 24, 14, 34);
    g.fillRect(156, 24, 14, 34);
    g.lineStyle(2.5, 0x0e1824, 1);
    g.strokeRect(-170, 24, 14, 34);
    g.strokeRect(156, 24, 14, 34);

    // Marco táctico oliva-marino con franja festiva y borde dorado
    g.fillStyle(0x162b26, 0.98);
    g.fillRoundedRect(-236, -34, 472, 68, 12);
    g.lineStyle(4, 0xf2c14e, 1);
    g.strokeRoundedRect(-236, -34, 472, 68, 12);

    // Franja superior roja militar navideña
    g.fillStyle(0xb72830, 1);
    g.fillRoundedRect(-226, -26, 452, 26, 7);

    // Detalle de nieve acumulada sobre las esquinas superiores del letrero
    g.fillStyle(0xf0f8ff, 0.96);
    g.fillRoundedRect(-228, -38, 118, 9, 5);
    g.fillRoundedRect(104, -38, 124, 9, 5);

    const title = this.scene.add
      .text(0, -13, '★  CUARTEL MILITAR • POLO NORTE  ★', {
        fontFamily: 'system-ui, sans-serif',
        fontSize: '18px',
        fontStyle: 'bold',
        color: '#ffe680',
        stroke: '#1a0a0c',
        strokeThickness: 3,
      })
      .setOrigin(0.5);

    const subtitle = this.scene.add
      .text(0, 14, 'BASE CENTRAL • OPERACIÓN PLAN NAVIDAD-III-E', {
        fontFamily: 'system-ui, sans-serif',
        fontSize: '12px',
        fontStyle: 'bold',
        color: '#c8f0d8',
      })
      .setOrigin(0.5);

    sign.add([g, title, subtitle]);
    parent.add(sign);
  }

  /** Construye el asta clásica del Polo Norte a rayas de caramelo con bandera táctica ondeante. */
  private buildCandyCaneFlagpole(parent: Phaser.GameObjects.Container, x: number, y: number): void {
    const pole = this.scene.add.container(x, y);
    const g = this.scene.add.graphics();

    // Pedestal blindado nevado
    g.fillStyle(0x3a4d5c, 1);
    g.fillRoundedRect(-22, -18, 44, 20, 5);
    g.lineStyle(2.5, 0x101c28, 1);
    g.strokeRoundedRect(-22, -18, 44, 20, 5);

    // Poste vertical a rayas rojas y blancas estilo Polo Norte
    const poleH = 224;
    const poleW = 14;
    g.fillStyle(0xf8fbff, 1);
    g.fillRect(-poleW / 2, -poleH - 16, poleW, poleH);
    g.fillStyle(0xd62839, 1);
    for (let sy = -poleH - 12; sy < -22; sy += 22) {
      g.fillRect(-poleW / 2, sy, poleW, 11);
    }
    g.lineStyle(2.5, 0x121d2b, 1);
    g.strokeRect(-poleW / 2, -poleH - 16, poleW, poleH);

    // Esfera dorada y estrella de mando en la cima del asta
    g.fillStyle(0xffd54f, 1);
    g.fillCircle(0, -poleH - 24, 12);
    g.lineStyle(2.5, 0x6b4500, 1);
    g.strokeCircle(0, -poleH - 24, 12);

    this.starHalo = this.scene.add
      .image(0, -poleH - 24, ATLAS_KEYS.ENTITIES, 'fx_glow_warm')
      .setScale(0.95)
      .setAlpha(0.75)
      .setBlendMode(Phaser.BlendModes.ADD);

    const starGlyph = this.scene.add
      .text(0, -poleH - 24, '★', {
        fontFamily: 'system-ui, sans-serif',
        fontSize: '15px',
        fontStyle: 'bold',
        color: '#8c1d18',
      })
      .setOrigin(0.5);

    // Bandera táctica del Polo Norte dibujada dinámicamente para ondear suavemente
    this.pennantGraphics = this.scene.add.graphics();
    this.drawFlagPennant(0);

    pole.add([this.starHalo, g, starGlyph, this.pennantGraphics]);
    parent.add(pole);
  }

  /** Construye el letrero indicador de madera y metal "POLO NORTE 0 m" junto al acceso. */
  private buildNorthPoleSignpost(parent: Phaser.GameObjects.Container, x: number, y: number): void {
    const post = this.scene.add.container(x, y);
    const g = this.scene.add.graphics();

    // Poste caramelo compacto
    g.fillStyle(0xf8fbff, 1);
    g.fillRect(-5, -104, 10, 104);
    g.fillStyle(0xd62839, 1);
    for (let sy = -98; sy < -10; sy += 18) {
      g.fillRect(-5, sy, 10, 9);
    }
    g.lineStyle(2, 0x101b27, 1);
    g.strokeRect(-5, -104, 10, 104);

    // Flecha direccional hacia el cuartel
    g.fillStyle(0xb72830, 1);
    g.beginPath();
    g.moveTo(-46, -96);
    g.lineTo(44, -96);
    g.lineTo(58, -81);
    g.lineTo(44, -66);
    g.lineTo(-46, -66);
    g.closePath();
    g.fillPath();
    g.lineStyle(2.5, 0xffd54f, 1);
    g.strokePath();

    const text = this.scene.add
      .text(2, -81, 'POLO NORTE', {
        fontFamily: 'system-ui, sans-serif',
        fontSize: '11px',
        fontStyle: 'bold',
        color: '#fff8d6',
      })
      .setOrigin(0.5);

    post.add([g, text]);
    parent.add(post);
  }

  /** Construye la franja ajedrezada de meta sobre la calzada y el arco dorado superior (depth 20.4). */
  private buildFinishStripLayer(): void {
    const layer = this.scene.add.container(this.baseX, 584).setDepth(20.4);
    this.finishStripLayer = layer;

    const strip = this.scene.add.graphics();
    // Franja ajedrezada roja/blanca sobre la calzada nevada
    for (let row = 0; row < 12; row++) {
      for (let col = 0; col < 2; col++) {
        const isLight = (row + col) % 2 === 0;
        strip.fillStyle(isLight ? 0xf8fbff : 0xd63038, 0.94);
        strip.fillRect(-14 + col * 14, -84 + row * 14, 14, 14);
      }
    }
    strip.lineStyle(2, 0x101c28, 0.85);
    strip.strokeRect(-14, -84, 28, 168);

    // Postes dorados con rayas festivas y arco superior de meta
    strip.fillStyle(0xd8a33a, 1);
    strip.fillRoundedRect(-14, -278, 12, 198, 4);
    strip.fillRoundedRect(2, -278, 12, 198, 4);
    strip.lineStyle(2, 0x3b2605, 0.9);
    strip.strokeRoundedRect(-14, -278, 12, 198, 4);
    strip.strokeRoundedRect(2, -278, 12, 198, 4);

    // Cartel superior del arco de meta
    strip.fillStyle(0x0f253d, 0.96);
    strip.fillRoundedRect(-124, -298, 248, 48, 11);
    strip.lineStyle(3, 0xffd54f, 1);
    strip.strokeRoundedRect(-124, -298, 248, 48, 11);

    const bannerText = this.scene.add
      .text(0, -274, `★ META ${formatDistanceMeters(this.targetDistanceMeters)} • POLO NORTE ★`, {
        fontFamily: 'system-ui, sans-serif',
        fontSize: '14px',
        fontStyle: 'bold',
        color: '#ffe680',
      })
      .setOrigin(0.5);

    layer.add([strip, bannerText]);
  }

  /** Construye el podio nevado de recepción y a Comandante Santa saludando (depth 21.6). */
  private buildWelcomeSantaLayer(): void {
    const layer = this.scene.add.container(this.baseX, 0).setDepth(21.6);
    this.welcomeLayer = layer;

    const santaX = 282;
    const groundY = 514;

    // Plataforma ceremonial militar con alfombra roja de bienvenida junto al acceso del cuartel
    const pad = this.scene.add.graphics();
    pad.fillStyle(0x1b2d42, 0.95);
    pad.fillRoundedRect(santaX - 66, groundY - 12, 132, 22, 8);
    pad.lineStyle(2.5, 0xf2c14e, 1);
    pad.strokeRoundedRect(santaX - 66, groundY - 12, 132, 22, 8);
    pad.fillStyle(0xb72830, 0.95);
    pad.fillRoundedRect(santaX - 54, groundY - 8, 108, 12, 5);
    layer.add(pad);

    // Halo cálido de foco ceremonial detrás de Comandante Santa
    const santaHalo = this.scene.add
      .image(santaX, groundY - 84, ATLAS_KEYS.ENTITIES, 'fx_glow_warm')
      .setScale(1.85)
      .setAlpha(0.45)
      .setBlendMode(Phaser.BlendModes.ADD);
    layer.add(santaHalo);
    this.lampGlows.push(santaHalo);

    // Comandante Santa con las nuevas siluetas dando la bienvenida en la meta
    const santaScale = 0.56;
    const santaY = groundY - Math.round(170 * santaScale);
    this.santa = new TacticalCharacter(this.scene, santaX, santaY, {
      characterId: 'santa',
      facing: 'front',
      gesture: 'wave',
      expression: 'happy',
      visualMode: 'auto',
    });
    this.santa.setScale(santaScale);
    layer.add(this.santa);

    // Placa militar compacta al pie de Comandante Santa
    const plateBg = this.scene.add.graphics();
    plateBg.fillStyle(0x0b1a2d, 0.92);
    plateBg.fillRoundedRect(santaX - 74, groundY + 12, 148, 22, 7);
    plateBg.lineStyle(1.8, 0xf2c14e, 0.95);
    plateBg.strokeRoundedRect(santaX - 74, groundY + 12, 148, 22, 7);
    const plateLabel = this.scene.add
      .text(santaX, groundY + 23, '★ COMANDANTE SANTA ★', {
        fontFamily: 'system-ui, sans-serif',
        fontSize: '10px',
        fontStyle: 'bold',
        color: '#ffe680',
      })
      .setOrigin(0.5);
    layer.add([plateBg, plateLabel]);

    // Globo festivo de saludo sobre Santa (aparece con rebote alegre al acercarse a la meta)
    this.speechBubble = this.scene.add.container(santaX, 276).setAlpha(0).setScale(0.75);
    const bubbleG = this.scene.add.graphics();
    bubbleG.fillStyle(0x0d1f35, 0.96);
    bubbleG.fillRoundedRect(-124, -30, 248, 56, 12);
    bubbleG.lineStyle(2.5, 0xffd54f, 1);
    bubbleG.strokeRoundedRect(-124, -30, 248, 56, 12);
    // Cola del globo apuntando a Santa
    bubbleG.fillStyle(0x0d1f35, 0.96);
    bubbleG.fillTriangle(-10, 25, 10, 25, 0, 38);
    bubbleG.lineStyle(2.5, 0xffd54f, 1);
    bubbleG.lineBetween(-10, 26, 0, 38);
    bubbleG.lineBetween(10, 26, 0, 38);

    const bubbleText = this.scene.add
      .text(0, -2, '¡JO, JO, JO!\n¡BIENVENIDO AL POLO NORTE!', {
        fontFamily: 'system-ui, sans-serif',
        fontSize: '13px',
        fontStyle: 'bold',
        color: '#ffe89a',
        align: 'center',
        lineSpacing: 3,
      })
      .setOrigin(0.5);

    this.speechBubble.add([bubbleG, bubbleText]);
    layer.add(this.speechBubble);
  }

  /** Registra un sprite del atlas de mundo dentro del complejo del Polo Norte. */
  private addBackdropSprite(
    parent: Phaser.GameObjects.Container,
    x: number,
    y: number,
    frame: string,
    scale: number,
    tintLayer: 'pine' | 'ground',
    options?: {
      flipX?: boolean;
      glow?: { offsetX: number; offsetY: number; scale?: number; flicker?: boolean };
    }
  ): Phaser.GameObjects.Image {
    const sprite = this.scene.add
      .image(x, y, ATLAS_KEYS.WORLD, frame)
      .setOrigin(0.5, 1)
      .setScale(scale)
      .setFlipX(Boolean(options?.flipX));
    parent.add(sprite);
    this.tintedProps.push({ sprite, tintLayer });

    if (options?.glow) {
      const g = this.scene.add
        .image(x + options.glow.offsetX, y + options.glow.offsetY, ATLAS_KEYS.ENTITIES, 'fx_glow_warm')
        .setScale(options.glow.scale ?? 1.2)
        .setBlendMode(Phaser.BlendModes.ADD);
      parent.add(g);
      if (options.glow.flicker) {
        this.fireGlow = g;
      } else {
        this.lampGlows.push(g);
      }
    }

    return sprite;
  }

  /** Dibuja la cinta de aurora boreal sobre el cuartel con ondas suaves. */
  private drawAuroraRibbon(phase: number): void {
    const g = this.auroraGraphics;
    g.clear();

    // Banda esmeralda superior
    g.fillStyle(0x3ce8b5, 0.14);
    g.beginPath();
    g.moveTo(-40, 154);
    for (let i = 0; i <= 8; i++) {
      const px = -40 + i * 115;
      const py = 122 + Math.sin(phase * 1.1 + i * 0.7) * 18;
      g.lineTo(px, py);
    }
    for (let i = 8; i >= 0; i--) {
      const px = -40 + i * 115;
      const py = 182 + Math.cos(phase * 0.9 + i * 0.65) * 14;
      g.lineTo(px, py);
    }
    g.closePath();
    g.fillPath();

    // Banda celeste-violeta secundaria
    g.fillStyle(0x6eb8ff, 0.11);
    g.beginPath();
    g.moveTo(40, 188);
    for (let i = 0; i <= 7; i++) {
      const px = 40 + i * 115;
      const py = 152 + Math.cos(phase * 1.3 + i * 0.8) * 14;
      g.lineTo(px, py);
    }
    for (let i = 7; i >= 0; i--) {
      const px = 40 + i * 115;
      const py = 204 + Math.sin(phase * 1.1 + i * 0.7) * 12;
      g.lineTo(px, py);
    }
    g.closePath();
    g.fillPath();
  }

  /** Dibuja el banderín militar navideño ondeando en la parte alta del asta. */
  private drawFlagPennant(phase: number): void {
    const g = this.pennantGraphics;
    g.clear();
    const topY = -236;
    const wave1 = Math.sin(phase * 5.2) * 5;
    const wave2 = Math.cos(phase * 5.2 + 0.8) * 7;

    g.fillStyle(0xc62828, 1);
    g.beginPath();
    g.moveTo(7, topY);
    g.lineTo(48, topY + 3 + wave1);
    g.lineTo(86, topY + 14 + wave2);
    g.lineTo(48, topY + 28 + wave1);
    g.lineTo(7, topY + 30);
    g.closePath();
    g.fillPath();
    g.lineStyle(2, 0xffd54f, 1);
    g.strokePath();

    // Franja dorada central del estandarte táctico
    g.fillStyle(0xffd54f, 0.95);
    g.fillRect(14, topY + 11 + wave1 * 0.35, 32, 6);
  }

  /** Actualiza la coordenada horizontal sincronizada de todas las capas del complejo. */
  public setX(x: number): void {
    this.baseX = x;
    this.backdropLayer.setX(x);
    this.finishStripLayer.setX(x);
    this.welcomeLayer.setX(x);

    // Revela el globo de saludo de Santa cuando entra cómodamente en pantalla
    if (!this.speechShown && x < this.scene.scale.width - 140) {
      this.revealSantaSpeech();
    }
  }

  /** Devuelve la posición X actual de la línea de meta del complejo. */
  public getX(): number {
    return this.baseX;
  }

  /** Devuelve las coordenadas de pantalla actuales de Comandante Santa para efectos de chispas. */
  public getSantaWorldPosition(): { x: number; y: number } {
    return {
      x: this.baseX + this.santa.x,
      y: this.santa.y + 40,
    };
  }

  /** Aplica el tinte climático Día/Tarde/Noche para integrar el cuartel con el mapa invernal. */
  public applyWeatherTint(palette: WeatherPalette): void {
    for (const item of this.tintedProps) {
      item.sprite.setTint(item.tintLayer === 'pine' ? palette.pineTint : palette.groundTint);
    }
    const glowAlpha = 0.28 + palette.headlightBoost * 0.72;
    for (const glow of this.lampGlows) {
      glow.setAlpha(glowAlpha);
    }
    // La aurora boreal brilla más fuerte al anochecer y de noche
    this.auroraGraphics.setAlpha(0.28 + palette.starsAlpha * 0.72);
    this.searchlightPivot.setAlpha(0.25 + palette.headlightBoost * 0.75);
  }

  /** Despliega el globo de saludo de Santa con una animación elástica. */
  private revealSantaSpeech(): void {
    if (this.speechShown) return;
    this.speechShown = true;
    this.scene.tweens.add({
      targets: this.speechBubble,
      alpha: 1,
      scale: 1,
      duration: 360,
      ease: 'Back.easeOut',
    });
  }

  /** Activa la celebración final cuando el vehículo cruza la meta de 3,000 m. */
  public triggerCelebration(): void {
    if (this.celebrated) return;
    this.celebrated = true;
    this.revealSantaSpeech();
    this.santa.setFacing('left');
    this.santa.setGesture('jump');
    this.santa.setExpression('happy');

    // Salto alegre de bienvenida de Comandante Santa al recibir el convoy
    this.scene.tweens.add({
      targets: this.santa,
      y: this.santa.y - 14,
      duration: 210,
      yoyo: true,
      repeat: 2,
      ease: 'Sine.easeOut',
      onComplete: () => {
        this.santa.setFacing('front');
        this.santa.setGesture('thumbsup');
      },
    });
  }

  /** Anima a Santa saludando, luces festivas, reflector, fogata, bandera y aurora a 60 FPS. */
  public update(time: number, delta: number): void {
    const dt = delta / 1000;
    this.animClock += dt;

    // 1. Animación continua de Comandante Santa saludando con la mano
    this.santa.updateCharacter(time, delta);

    // 2. Barrido del reflector de la torre de vigilancia del Polo Norte
    this.searchlightPivot.setRotation(Math.sin(this.animClock * 1.45) * 0.34);

    // 3. Parpadeo cálido del barril con fogata y brillo de la estrella del asta
    if (this.fireGlow) {
      this.fireGlow.setAlpha(0.72 + Math.sin(this.animClock * 11) * 0.16);
      this.fireGlow.setScale(1.36 + Math.cos(this.animClock * 9) * 0.12);
    }
    if (this.starHalo) {
      this.starHalo.setScale(0.92 + Math.sin(this.animClock * 4.2) * 0.16);
    }

    // 4. Parpadeo rítmico de focos navideños en el alero del cuartel
    for (let i = 0; i < this.twinkleBulbs.length; i++) {
      const wave = 0.55 + 0.45 * Math.sin(this.animClock * 5.2 + i * 0.9);
      this.twinkleBulbs[i].setAlpha(wave);
    }

    // 5. Ondeo suave de bandera táctica y aurora boreal (redibujo liviano)
    this.drawFlagPennant(this.animClock);
    this.drawAuroraRibbon(this.animClock);
  }

  /** Destruye todas las capas y libera recursos al salir o reiniciar la escena. */
  public destroy(): void {
    this.scene?.tweens?.killTweensOf([this.speechBubble, this.santa]);
    this.backdropLayer?.destroy(true);
    this.finishStripLayer?.destroy(true);
    this.welcomeLayer?.destroy(true);
    this.twinkleBulbs = [];
    this.lampGlows = [];
    this.tintedProps = [];
  }
}
