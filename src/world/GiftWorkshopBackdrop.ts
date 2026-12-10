// Escenario 3: Estación de Armado y Carga con capas paralaje e iluminación Día/Tarde/Noche

import Phaser from 'phaser';
import type { WeatherPalette } from '@/config/weather';
import { ATLAS_KEYS } from '@/types/game';

interface AmbientProp {
  sprite: Phaser.GameObjects.Image;
  tintLayer: 'far' | 'mid' | 'pine' | 'ground';
  driftSpeed: number;
  wrapSpan: number;
}

/**
 * Construye y anima el escenario dedicado *Estación de Armado y Carga* (1280×720):
 * cielo degradado, nubes con deriva suave, cordillera nevada, fachada del Cuartel/Taller,
 * pórtico luminoso de carga, piso de muelle táctico y banda transportadora animada.
 */
export class GiftWorkshopBackdrop {
  private scene: Phaser.Scene;
  private skyGraphics!: Phaser.GameObjects.Graphics;
  private starsGraphics!: Phaser.GameObjects.Graphics;
  private moonSprite!: Phaser.GameObjects.Image;
  private ambientOverlay!: Phaser.GameObjects.Rectangle;

  private props: AmbientProp[] = [];
  private lampGlows: Phaser.GameObjects.Image[] = [];
  private fireGlows: Phaser.GameObjects.Image[] = [];
  private beltPatternGraphics!: Phaser.GameObjects.Graphics;
  private beltRollersGraphics!: Phaser.GameObjects.Graphics;

  private animClock = 0;
  private beltOffsetPx = 0;

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
    this.buildSkyAndMountains();
    this.buildWorkshopArchitecture();
    this.buildLoadingDockFloor();
    this.buildConveyorVisuals();
  }

  /** Capa 0.0–0.35: Cielo dinámico, estrellas, luna, nubes con deriva y cordillera alpina. */
  private buildSkyAndMountains(): void {
    const { width } = this.scene.scale;

    this.skyGraphics = this.scene.add.graphics().setDepth(0);
    this.starsGraphics = this.scene.add.graphics().setDepth(1);
    this.starsGraphics.fillStyle(0xffffff, 1);
    for (let i = 0; i < 42; i++) {
      const sx = (i * 181 + 43) % width;
      const sy = 18 + ((i * 71) % 180);
      const sr = i % 3 === 0 ? 2.1 : 1.3;
      this.starsGraphics.fillCircle(sx, sy, sr);
    }

    this.moonSprite = this.scene.add
      .image(1124, 118, ATLAS_KEYS.WORLD, 'world_moon')
      .setScale(0.76)
      .setDepth(2);

    // Nubes con deriva horizontal lenta (paralaje ambiental 0.12)
    this.addProp(210, 134, 'base_cloud_1', {
      depth: 3,
      scale: 0.85,
      originY: 0.5,
      tintLayer: 'far',
      alpha: 0.82,
      driftSpeed: 10,
      wrapSpan: width + 420,
    });
    this.addProp(860, 122, 'base_cloud_3', {
      depth: 3,
      scale: 0.86,
      originY: 0.5,
      tintLayer: 'far',
      alpha: 0.8,
      driftSpeed: 14,
      wrapSpan: width + 420,
    });

    // Cordillera invernal lejana y media
    this.addProp(220, 414, 'road_peaks_far', { depth: 4, scale: 1.24, tintLayer: 'far' });
    this.addProp(740, 414, 'base_mountains_near', { depth: 4, scale: 1.44, tintLayer: 'far' });
    this.addProp(1150, 414, 'road_peaks_far', {
      depth: 4,
      scale: 1.15,
      flipX: true,
      tintLayer: 'far',
    });
    this.addProp(640, 426, 'road_mountain_mist', {
      depth: 5,
      scale: 2.2,
      alpha: 0.48,
      tintLayer: 'mid',
    });

    // Bosque de pinos detrás de la estación
    this.addProp(140, 448, 'road_pine_forest', { depth: 6, scale: 1.0, tintLayer: 'mid' });
    this.addProp(1120, 448, 'road_pine_forest', {
      depth: 6,
      scale: 1.0,
      flipX: true,
      tintLayer: 'mid',
    });

    // Velo de iluminación climática sobre el fondo (debajo de la estación interactiva)
    this.ambientOverlay = this.scene.add
      .rectangle(width / 2, 360, width, 720, 0x0b1a36, 0.24)
      .setDepth(17);
  }

  /** Capa 0.55–0.75: Fachada del cuartel/taller, pórtico de carga, faroles y adornos navideños. */
  private buildWorkshopArchitecture(): void {
    // Fachada principal a la izquierda-centro y torre de despacho a la derecha
    this.addProp(470, 456, 'base_hq_facade', { depth: 8, scale: 0.86, tintLayer: 'pine' });
    this.addProp(1148, 458, 'base_watchtower', {
      depth: 9,
      scale: 0.84,
      tintLayer: 'pine',
      glow: { offsetX: -44, offsetY: -156, scale: 0.95 },
    });
    this.addProp(84, 464, 'base_pines_tall_1', { depth: 10, scale: 0.92, tintLayer: 'pine' });
    this.addProp(1234, 464, 'base_pines_tall_2', { depth: 10, scale: 0.9, tintLayer: 'pine' });

    // Guirnaldas, banderines y luces cálidas del muelle de carga
    this.addProp(320, 356, 'base_lights_string_1', { depth: 10, scale: 0.86, tintLayer: 'pine' });
    this.addProp(624, 356, 'base_lights_string_2', { depth: 10, scale: 0.86, tintLayer: 'pine' });
    this.addProp(874, 456, 'base_bunting', { depth: 10, scale: 0.68, tintLayer: 'pine' });

    this.addProp(824, 462, 'base_lamp_post_1', {
      depth: 11,
      scale: 0.82,
      tintLayer: 'pine',
      glow: { offsetX: 14, offsetY: -78, scale: 1.25 },
    });
    this.addProp(1188, 462, 'base_lamp_post_3', {
      depth: 11,
      scale: 0.82,
      tintLayer: 'pine',
      glow: { offsetX: -14, offsetY: -78, scale: 1.25 },
    });

    // Techo / pórtico del muelle de carga sobre el área del vehículo (derecha)
    const canopy = this.scene.add.graphics().setDepth(12);
    // Columnas de soporte metálicas con contorno cel-shading
    canopy.fillStyle(0x283a4d, 1);
    canopy.fillRect(838, 174, 16, 286);
    canopy.fillRect(1224, 174, 16, 286);
    canopy.lineStyle(2.5, 0x101c28, 1);
    canopy.strokeRect(838, 174, 16, 286);
    canopy.strokeRect(1224, 174, 16, 286);

    // Marquesina superior del muelle
    canopy.fillStyle(0x8c232d, 1);
    canopy.fillRoundedRect(822, 146, 434, 34, 8);
    canopy.fillStyle(0xf2c14e, 1);
    canopy.fillRect(828, 172, 422, 6);
    canopy.lineStyle(3, 0x101c28, 1);
    canopy.strokeRoundedRect(822, 146, 434, 34, 8);

    // Focos cálidos colgantes en el techo del muelle
    for (const lx of [915, 1038, 1162]) {
      canopy.fillStyle(0x1f3042, 1);
      canopy.fillTriangle(lx, 178, lx - 14, 192, lx + 14, 192);
      canopy.fillStyle(0xffe680, 1);
      canopy.fillCircle(lx, 193, 5);
      const glow = this.scene.add
        .image(lx, 206, ATLAS_KEYS.ENTITIES, 'fx_glow_warm')
        .setScale(1.1)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setDepth(13);
      this.lampGlows.push(glow);
    }

    this.scene.add
      .text(1038, 162, 'MUELLE DE CARGA • CONVOY N-III-E', {
        fontFamily: 'system-ui, -apple-system, Segoe UI, sans-serif',
        fontSize: '12px',
        fontStyle: 'bold',
        color: '#ffe8a3',
      })
      .setOrigin(0.5)
      .setDepth(13);
  }

  /** Capa 0.85–1.0: Piso nevado, losetas de estacionamiento, barril de fuego y nieve en esquinas. */
  private buildLoadingDockFloor(): void {
    const { width, height } = this.scene.scale;

    const floor = this.scene.add.graphics().setDepth(14);
    // Franja de nieve al pie del cuartel
    floor.fillStyle(0xd9e8f5, 1);
    floor.fillRect(0, 448, width, height - 448);
    // Losa de muelle táctico
    floor.fillStyle(0x3f5061, 1);
    floor.fillRect(0, 462, width, height - 462);
    floor.lineStyle(3, 0x13202e, 1);
    floor.lineBetween(0, 462, width, 462);

    this.addProp(210, 524, 'base_ground_tiles', {
      depth: 15,
      scale: 1.08,
      originY: 0.5,
      tintLayer: 'ground',
    });
    this.addProp(640, 524, 'base_ground_parking', {
      depth: 15,
      scale: 1.1,
      originY: 0.5,
      tintLayer: 'ground',
    });
    this.addProp(1065, 524, 'base_ground_parking', {
      depth: 15,
      scale: 1.12,
      originY: 0.5,
      tintLayer: 'ground',
    });

    // Segunda fila de losetas hasta el borde inferior
    this.addProp(220, 640, 'base_ground_tiles', {
      depth: 15,
      scale: 1.1,
      originY: 0.5,
      tintLayer: 'ground',
    });
    this.addProp(640, 640, 'base_ground_snow', {
      depth: 15,
      scale: 1.14,
      originY: 0.5,
      tintLayer: 'ground',
    });
    this.addProp(1065, 640, 'base_ground_tiles', {
      depth: 15,
      scale: 1.1,
      originY: 0.5,
      tintLayer: 'ground',
    });

    // Utilería festiva de patio (muñeco de nieve y barril de calor)
    this.addProp(800, 496, 'base_snowman', { depth: 16, scale: 0.56, tintLayer: 'ground' });
    this.addProp(1228, 522, 'base_fire_barrel', {
      depth: 16,
      scale: 0.6,
      tintLayer: 'ground',
      glow: { offsetX: 0, offsetY: -56, scale: 1.3, flicker: true },
    });

    // Franja de seguridad amarilla/oscura marcando la bahía del vehículo (derecha)
    const bayMark = this.scene.add.graphics().setDepth(18);
    bayMark.fillStyle(0x162436, 0.72);
    bayMark.fillRoundedRect(824, 536, 430, 58, 12);
    bayMark.lineStyle(2.5, 0xf2c14e, 0.85);
    bayMark.strokeRoundedRect(824, 536, 430, 58, 12);

    // Montículos de nieve en primer plano inferior (capa 1.15)
    this.addProp(78, 728, 'road_snow_mound_1', { depth: 36, scale: 0.86, tintLayer: 'ground' });
    this.addProp(1204, 728, 'road_snow_mound_2', { depth: 36, scale: 0.86, tintLayer: 'ground' });
  }

  /** Construye el marco estructural y las capas dinámicas de la banda transportadora (izquierda-centro). */
  private buildConveyorVisuals(): void {
    const beltFrame = this.scene.add.graphics().setDepth(20);
    // Base metálica de la banda superior de pedidos (x: 34..786, y: 122..226)
    beltFrame.fillStyle(0x0c1929, 0.94);
    beltFrame.fillRoundedRect(34, 114, 756, 126, 16);
    beltFrame.lineStyle(3, 0x45c4b0, 0.92);
    beltFrame.strokeRoundedRect(34, 114, 756, 126, 16);

    // Pista de rodillos al pie de la banda (y: 214..234)
    beltFrame.fillStyle(0x1b2b3b, 1);
    beltFrame.fillRoundedRect(46, 212, 732, 20, 8);
    beltFrame.lineStyle(2, 0x0b141f, 1);
    beltFrame.strokeRoundedRect(46, 212, 732, 20, 8);

    this.beltPatternGraphics = this.scene.add.graphics().setDepth(21);
    this.beltRollersGraphics = this.scene.add.graphics().setDepth(22);
    this.drawBeltMotion();
  }

  /** Registra un sprite del atlas de mundo para tinte climático y deriva opcional. */
  private addProp(
    x: number,
    y: number,
    frame: string,
    options: {
      scale?: number;
      originY?: number;
      depth: number;
      tintLayer: 'far' | 'mid' | 'pine' | 'ground';
      alpha?: number;
      flipX?: boolean;
      driftSpeed?: number;
      wrapSpan?: number;
      glow?: { offsetX: number; offsetY: number; scale?: number; flicker?: boolean };
    }
  ): Phaser.GameObjects.Image {
    const sprite = this.scene.add
      .image(x, y, ATLAS_KEYS.WORLD, frame)
      .setOrigin(0.5, options.originY ?? 1)
      .setScale(options.scale ?? 1)
      .setAlpha(options.alpha ?? 1)
      .setFlipX(Boolean(options.flipX))
      .setDepth(options.depth);

    if (options.glow) {
      const g = this.scene.add
        .image(
          x + options.glow.offsetX,
          y + options.glow.offsetY,
          ATLAS_KEYS.ENTITIES,
          'fx_glow_warm'
        )
        .setScale(options.glow.scale ?? 1.15)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setDepth(options.depth + 0.5);
      if (options.glow.flicker) {
        this.fireGlows.push(g);
      } else {
        this.lampGlows.push(g);
      }
    }

    this.props.push({
      sprite,
      tintLayer: options.tintLayer,
      driftSpeed: options.driftSpeed ?? 0,
      wrapSpan: options.wrapSpan ?? 0,
    });
    return sprite;
  }

  /** Redibuja las marcas móviles y rodillos de la banda transportadora. */
  private drawBeltMotion(): void {
    const left = 52;
    const right = 772;
    const y = 216;
    const step = 36;
    const offset = ((this.beltOffsetPx % step) + step) % step;

    this.beltPatternGraphics.clear();
    this.beltPatternGraphics.fillStyle(0x45c4b0, 0.52);
    for (let x = left + offset; x < right - 8; x += step) {
      // Flecha chevron indicando dirección hacia el vehículo a la derecha
      this.beltPatternGraphics.fillTriangle(x, y + 2, x, y + 10, x + 8, y + 6);
    }

    this.beltRollersGraphics.clear();
    for (let rx = left + 12; rx < right - 8; rx += 48) {
      this.beltRollersGraphics.fillStyle(0x526b82, 1);
      this.beltRollersGraphics.fillCircle(rx, 227, 4.5);
      this.beltRollersGraphics.lineStyle(1.5, 0x0d1724, 1);
      this.beltRollersGraphics.strokeCircle(rx, 227, 4.5);
    }
  }

  /** Aplica la paleta de iluminación Día -> Tarde -> Noche a todas las capas del escenario. */
  public applyPalette(p: WeatherPalette): void {
    const { width } = this.scene.scale;

    this.skyGraphics.clear();
    this.skyGraphics.fillGradientStyle(p.skyTop, p.skyTop, p.skyMid, p.skyMid, 1);
    this.skyGraphics.fillRect(0, 0, width, 250);
    this.skyGraphics.fillGradientStyle(p.skyMid, p.skyMid, p.skyBottom, p.skyBottom, 1);
    this.skyGraphics.fillRect(0, 250, width, 215);

    this.starsGraphics.setAlpha(p.starsAlpha);
    this.moonSprite.setAlpha(p.moonAlpha);
    this.ambientOverlay.setFillStyle(p.ambientOverlay, p.ambientAlpha * 0.85);

    for (const prop of this.props) {
      const tint =
        prop.tintLayer === 'far'
          ? p.mountainFarTint
          : prop.tintLayer === 'mid'
            ? p.mountainMidTint
            : prop.tintLayer === 'pine'
              ? p.pineTint
              : p.groundTint;
      prop.sprite.setTint(tint);
    }

    const lampAlpha = 0.25 + p.headlightBoost * 0.65;
    for (const glow of this.lampGlows) {
      glow.setAlpha(lampAlpha);
    }
  }

  /** Actualiza nubes en paralaje, parpadeo cálido y desplazamiento de la banda transportadora. */
  public update(deltaMs: number, beltSpeedPx: number): void {
    const dt = Math.min(deltaMs / 1000, 0.05);
    this.animClock += dt;

    for (const prop of this.props) {
      if (prop.driftSpeed > 0 && prop.wrapSpan > 0) {
        prop.sprite.x += prop.driftSpeed * dt;
        if (prop.sprite.x > this.scene.scale.width + 210) {
          prop.sprite.x -= prop.wrapSpan;
        }
      }
    }

    // Parpadeo cálido del barril de fuego
    const flicker = 0.72 + Math.sin(this.animClock * 11) * 0.14 + Math.cos(this.animClock * 19) * 0.1;
    for (const fg of this.fireGlows) {
      fg.setAlpha(flicker);
    }

    if (beltSpeedPx > 0) {
      this.beltOffsetPx += beltSpeedPx * dt;
      this.drawBeltMotion();
    }
  }
}
