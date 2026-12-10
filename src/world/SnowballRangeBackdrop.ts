// Escenario dedicado del Shooter: Campo Invernal del Convoy con paralaje y ciclo Día/Tarde/Noche

import Phaser from 'phaser';
import type { WeatherPalette } from '@/config/weather';
import { SHOOTER_ARENA } from '@/rules/snowballShooterGameplay';
import { ATLAS_KEYS } from '@/types/game';

interface ParallaxElement {
  sprite: Phaser.GameObjects.Image;
  speedFactor: number;
  wrapSpan: number;
  wrapThreshold: number;
  tintLayer: 'far' | 'mid' | 'pine' | 'ground';
}

/**
 * Escenario multicapa en paralaje (`0.0` cielo hasta `1.15` primer plano nevado)
 * para `SnowballShooterScene`, optimizado a 60 FPS con transición suave Día → Tarde → Noche.
 */
export class SnowballRangeBackdrop {
  private scene: Phaser.Scene;
  private skyGraphics!: Phaser.GameObjects.Graphics;
  private starsGraphics!: Phaser.GameObjects.Graphics;
  private moonSprite!: Phaser.GameObjects.Image;
  private groundGraphics!: Phaser.GameObjects.Graphics;
  private defenseLineGraphics!: Phaser.GameObjects.Graphics;
  private ambientOverlay!: Phaser.GameObjects.Rectangle;

  private parallaxItems: ParallaxElement[] = [];
  private roadTiles: Phaser.GameObjects.Image[] = [];
  private lampGlows: Phaser.GameObjects.Image[] = [];
  private animClock = 0;

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
    this.buildSkyLayer();
    this.buildParallaxTerrain();
    this.buildRoadAndDefenseLine();
  }

  /** Capa 0.0: Cielo degradado, estrellas y luna modulables por paleta climática. */
  private buildSkyLayer(): void {
    const { width, height } = this.scene.scale;
    this.skyGraphics = this.scene.add.graphics().setDepth(0);

    this.starsGraphics = this.scene.add.graphics().setDepth(1);
    this.starsGraphics.fillStyle(0xffffff, 1);
    for (let i = 0; i < 42; i++) {
      const sx = (i * 197 + 41) % width;
      const sy = 22 + ((i * 79) % 185);
      const sr = i % 3 === 0 ? 2.1 : 1.3;
      this.starsGraphics.fillCircle(sx, sy, sr);
    }

    this.moonSprite = this.scene.add
      .image(1108, 112, ATLAS_KEYS.WORLD, 'world_moon')
      .setScale(0.78)
      .setDepth(2);

    this.ambientOverlay = this.scene.add
      .rectangle(width / 2, height / 2, width, height, 0x0b1a36, 0.14)
      .setDepth(34);
  }

  /** Registra un elemento del `atlas_world` en las capas paralaje del campo invernal. */
  private addParallaxProp(
    x: number,
    y: number,
    frame: string,
    opts: {
      scale?: number;
      depth: number;
      speedFactor: number;
      wrapSpan: number;
      wrapThreshold: number;
      tintLayer: 'far' | 'mid' | 'pine' | 'ground';
      alpha?: number;
      flipX?: boolean;
    }
  ): Phaser.GameObjects.Image {
    const sprite = this.scene.add
      .image(x, y, ATLAS_KEYS.WORLD, frame)
      .setOrigin(0.5, 1)
      .setScale(opts.scale ?? 1)
      .setAlpha(opts.alpha ?? 1)
      .setFlipX(Boolean(opts.flipX))
      .setDepth(opts.depth);

    this.parallaxItems.push({
      sprite,
      speedFactor: opts.speedFactor,
      wrapSpan: opts.wrapSpan,
      wrapThreshold: opts.wrapThreshold,
      tintLayer: opts.tintLayer,
    });
    return sprite;
  }

  /** Capas 0.08–0.72: Nubes, cordillera lejana, bosque de pinos y lomas nevadas del campo de tiro. */
  private buildParallaxTerrain(): void {
    // Nubes lentas (capa 0.06)
    const cloudFrames = ['base_cloud_1', 'road_cloud_bank', 'base_cloud_2'];
    for (let i = 0; i < 4; i++) {
      this.addParallaxProp(160 + i * 420, 178 + (i % 2) * 28, cloudFrames[i % cloudFrames.length], {
        scale: 0.72,
        depth: 4,
        speedFactor: 0.06,
        wrapSpan: 1700,
        wrapThreshold: -260,
        tintLayer: 'far',
        alpha: 0.72,
      });
    }

    // Cordillera lejana (capa 0.14)
    for (let i = 0; i < 3; i++) {
      this.addParallaxProp(240 + i * 640, 396, i % 2 === 0 ? 'road_peaks_far' : 'road_range_far', {
        scale: 1.04,
        depth: 6,
        speedFactor: 0.14,
        wrapSpan: 1920,
        wrapThreshold: -380,
        tintLayer: 'far',
      });
    }

    // Montañas medias (capa 0.28)
    for (let i = 0; i < 3; i++) {
      this.addParallaxProp(260 + i * 620, 444, 'base_mountains_near', {
        scale: 0.96,
        depth: 8,
        speedFactor: 0.28,
        wrapSpan: 1860,
        wrapThreshold: -380,
        tintLayer: 'mid',
      });
    }

    // Bosque de pinos nevados (capa 0.48)
    const pineFrames = ['road_pine_forest', 'road_pine_tall', 'road_pine_mid'];
    for (let i = 0; i < 7; i++) {
      this.addParallaxProp(120 + i * 260, 492, pineFrames[i % pineFrames.length], {
        scale: i % 3 === 0 ? 0.94 : 0.76,
        depth: 10,
        speedFactor: 0.48,
        wrapSpan: 1820,
        wrapThreshold: -240,
        tintLayer: 'pine',
      });
    }

    // Cercas de madera y montículos de nieve en borde medio (capa 0.68)
    for (let i = 0; i < 5; i++) {
      this.addParallaxProp(
        180 + i * 360,
        526,
        i % 2 === 0 ? 'road_fence_wood_1' : 'road_snow_mound_1',
        {
          scale: 0.78,
          depth: 12,
          speedFactor: 0.68,
          wrapSpan: 1800,
          wrapThreshold: -220,
          tintLayer: 'ground',
        }
      );
    }

    // Faroles navideños cálidos a lo largo de la pista
    for (let i = 0; i < 3; i++) {
      const lampX = 280 + i * 460;
      const lamp = this.addParallaxProp(lampX, 512, 'base_lamp_post_1', {
        scale: 0.56,
        depth: 13,
        speedFactor: 0.74,
        wrapSpan: 1520,
        wrapThreshold: -180,
        tintLayer: 'ground',
      });
      const glow = this.scene.add
        .image(lamp.x, lamp.y - 108, ATLAS_KEYS.ENTITIES, 'fx_glow_warm')
        .setScale(0.75)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setAlpha(0.55)
        .setDepth(14);
      this.lampGlows.push(glow);
    }
  }

  /** Construye el suelo nevado del campo de tiro, pista del convoy y línea luminosa de defensa. */
  private buildRoadAndDefenseLine(): void {
    const { width, height } = this.scene.scale;

    // Lomas nevadas suaves de base detrás de la carretera
    this.groundGraphics = this.scene.add.graphics().setDepth(11);
    this.groundGraphics.fillStyle(0xdceeff, 1);
    this.groundGraphics.fillRect(0, 480, width, height - 480);

    // Pista de carretera nevada desplazable (capa 1.0)
    const tileW = 640;
    for (let i = 0; i < 3; i++) {
      const road = this.scene.add
        .image(i * tileW + tileW / 2, 622, ATLAS_KEYS.WORLD, 'world_road_snow')
        .setScale(1.06, 0.92)
        .setDepth(15);
      this.roadTiles.push(road);
    }

    // Nieve en primer plano inferior (capa 1.15)
    for (let i = 0; i < 4; i++) {
      this.addParallaxProp(190 + i * 420, 728, 'road_snow_drift', {
        scale: 0.96,
        depth: 32,
        speedFactor: 1.15,
        wrapSpan: 1680,
        wrapThreshold: -260,
        tintLayer: 'ground',
        alpha: 0.92,
      });
    }

    // Línea táctica luminosa que delimita la zona segura del convoy
    this.defenseLineGraphics = this.scene.add.graphics().setDepth(17);
    this.drawDefenseLine(0x69d2ff, 0.35);
  }

  /** Dibuja o pulsa la línea punteada de defensa frente al vehículo táctico. */
  public drawDefenseLine(color = 0x69d2ff, alpha = 0.38): void {
    const x = SHOOTER_ARENA.DEFENSE_LINE_X;
    this.defenseLineGraphics.clear();
    this.defenseLineGraphics.lineStyle(3, color, alpha);
    for (let y = 138; y < 646; y += 26) {
      this.defenseLineGraphics.beginPath();
      this.defenseLineGraphics.moveTo(x, y);
      this.defenseLineGraphics.lineTo(x, Math.min(646, y + 14));
      this.defenseLineGraphics.strokePath();
    }
    this.defenseLineGraphics.fillStyle(color, alpha * 0.45);
    this.defenseLineGraphics.fillRect(x - 2, 138, 4, 508);
  }

  /** Aplica una paleta climática (Día / Tarde / Noche o interpolada) manteniendo contraste alto. */
  public applyPalette(palette: WeatherPalette): void {
    const { width } = this.scene.scale;

    this.skyGraphics.clear();
    this.skyGraphics.fillGradientStyle(
      palette.skyTop,
      palette.skyTop,
      palette.skyMid,
      palette.skyMid,
      1
    );
    this.skyGraphics.fillRect(0, 0, width, 280);
    this.skyGraphics.fillGradientStyle(
      palette.skyMid,
      palette.skyMid,
      palette.skyBottom,
      palette.skyBottom,
      1
    );
    this.skyGraphics.fillRect(0, 280, width, 220);

    this.starsGraphics.setAlpha(palette.starsAlpha);
    this.moonSprite.setAlpha(palette.moonAlpha);
    this.ambientOverlay.setFillStyle(palette.ambientOverlay, palette.ambientAlpha * 0.72);

    for (const item of this.parallaxItems) {
      const tint =
        item.tintLayer === 'far'
          ? palette.mountainFarTint
          : item.tintLayer === 'mid'
            ? palette.mountainMidTint
            : item.tintLayer === 'pine'
              ? palette.pineTint
              : palette.groundTint;
      item.sprite.setTint(tint);
    }

    for (const road of this.roadTiles) {
      road.setTint(palette.groundTint);
    }

    const glowAlpha = Phaser.Math.Clamp(0.18 + palette.headlightBoost * 0.62, 0.18, 0.8);
    for (const glow of this.lampGlows) {
      glow.setAlpha(glowAlpha);
    }
  }

  /** Desplaza todas las capas paralaje según la velocidad del convoy táctico. */
  public update(deltaMs: number, scrollSpeedPxPerSec: number): void {
    const dt = deltaMs / 1000;
    this.animClock += dt;

    let lampIdx = 0;
    for (const item of this.parallaxItems) {
      item.sprite.x -= scrollSpeedPxPerSec * item.speedFactor * dt;
      if (item.sprite.x < item.wrapThreshold) {
        item.sprite.x += item.wrapSpan;
      }

      // Sincroniza los halos cálidos de los postes de luz
      if (item.sprite.frame.name === 'base_lamp_post_1' && lampIdx < this.lampGlows.length) {
        const glow = this.lampGlows[lampIdx++];
        glow.x = item.sprite.x;
        glow.y = item.sprite.y - 108;
        const pulse = 0.92 + Math.sin(this.animClock * 4.2 + lampIdx) * 0.08;
        glow.setScale(0.75 * pulse);
      }
    }

    const tileW = 640;
    for (const road of this.roadTiles) {
      road.x -= scrollSpeedPxPerSec * dt;
      if (road.x < -tileW / 2) {
        road.x += tileW * this.roadTiles.length;
      }
    }
  }
}
