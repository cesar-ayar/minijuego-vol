// Escenario 4: Cielo y Sendero de Constelaciones con aurora boreal y capas paralaje nocturnas

import Phaser from 'phaser';
import { lerpHexColor } from '@/config/weather';
import { ATLAS_KEYS } from '@/types/game';

/** Paleta nocturna/invernal dedicada para preservar contraste alto en estrellas y constelaciones. */
export interface NightSkyMood {
  id: 'polar_night' | 'aurora_borealis' | 'winter_twilight';
  label: string;
  skyTop: number;
  skyMid: number;
  skyBottom: number;
  auroraPrimary: number;
  auroraSecondary: number;
  auroraAlpha: number;
  farTint: number;
  midTint: number;
  pineTint: number;
  groundTint: number;
  snowTint: number;
}

/** Tres atmósferas nocturnas suaves que ciclan sin perder legibilidad celeste. */
export const NIGHT_SKY_MOODS: readonly NightSkyMood[] = [
  {
    id: 'polar_night',
    label: 'NOCHE POLAR',
    skyTop: 0x050b1a,
    skyMid: 0x0d1f3d,
    skyBottom: 0x1b3661,
    auroraPrimary: 0x38d9a9,
    auroraSecondary: 0x6ea8fe,
    auroraAlpha: 0.22,
    farTint: 0x4b6894,
    midTint: 0x3a547a,
    pineTint: 0x456080,
    groundTint: 0x7c97ba,
    snowTint: 0xd4ebff,
  },
  {
    id: 'aurora_borealis',
    label: 'AURORA BOREAL',
    skyTop: 0x061322,
    skyMid: 0x0c2c42,
    skyBottom: 0x164759,
    auroraPrimary: 0x45f2b6,
    auroraSecondary: 0x7c8cff,
    auroraAlpha: 0.34,
    farTint: 0x4a7b8c,
    midTint: 0x356073,
    pineTint: 0x3f6b7a,
    groundTint: 0x7daab8,
    snowTint: 0xcffcf2,
  },
  {
    id: 'winter_twilight',
    label: 'CREPÚSCULO ESTELAR',
    skyTop: 0x0f102b,
    skyMid: 0x20224f,
    skyBottom: 0x35376e,
    auroraPrimary: 0x9b8cff,
    auroraSecondary: 0x5eead4,
    auroraAlpha: 0.26,
    farTint: 0x5e5f91,
    midTint: 0x4a4c7a,
    pineTint: 0x535680,
    groundTint: 0x8b8eb8,
    snowTint: 0xe3e0ff,
  },
];

interface TwinkleStar {
  x: number;
  y: number;
  radius: number;
  phase: number;
  speed: number;
}

interface ParallaxSpriteProp {
  sprite: Phaser.GameObjects.Image;
  tintLayer: 'far' | 'mid' | 'pine' | 'ground';
  parallaxFactor: number;
  driftSpeed: number;
  wrapWidth: number;
}

/**
 * Construye y anima el escenario dedicado *Cielo y Sendero de Constelaciones* (1280×720):
 * cielo estrellado con titileo, luna invernal, cortinas de aurora boreal, nubes nocturnas,
 * cordillera nevada, bosque de pinos y sendero nevado en paralaje suave.
 */
export class LanternSkyBackdrop {
  private scene: Phaser.Scene;
  private skyGraphics!: Phaser.GameObjects.Graphics;
  private starfieldGraphics!: Phaser.GameObjects.Graphics;
  private auroraGraphics!: Phaser.GameObjects.Graphics;
  private moonSprite!: Phaser.GameObjects.Image;
  private trailSnowGraphics!: Phaser.GameObjects.Graphics;

  private twinkleStars: TwinkleStar[] = [];
  private props: ParallaxSpriteProp[] = [];
  private activeMood: NightSkyMood = NIGHT_SKY_MOODS[0];

  private animClock = 0;
  private trailScrollPx = 0;
  private pendingAdvancePx = 0;

  constructor(scene: Phaser.Scene) {
    this.scene = scene;
    this.buildSkyAndAurora();
    this.buildMountainAndForestParallax();
    this.buildSnowyTrail();
    this.applyMood(NIGHT_SKY_MOODS[0]);
  }

  /** Capa 0.0–0.18: Cielo nocturno degradado, campo estelar titilante, luna y aurora boreal. */
  private buildSkyAndAurora(): void {
    const { width } = this.scene.scale;

    this.skyGraphics = this.scene.add.graphics().setDepth(0);
    this.starfieldGraphics = this.scene.add.graphics().setDepth(1);
    this.auroraGraphics = this.scene.add.graphics().setDepth(2);

    // Campo estelar determinístico para consistencia visual
    for (let i = 0; i < 76; i++) {
      this.twinkleStars.push({
        x: (i * 197 + 31) % width,
        y: 68 + ((i * 89) % 368),
        radius: i % 5 === 0 ? 2.2 : i % 2 === 0 ? 1.5 : 1.0,
        phase: (i * 0.73) % (Math.PI * 2),
        speed: 1.4 + (i % 4) * 0.55,
      });
    }

    this.moonSprite = this.scene.add
      .image(1152, 128, ATLAS_KEYS.WORLD, 'world_moon')
      .setScale(0.84)
      .setAlpha(0.95)
      .setDepth(3);

    // Halo lunar suave
    this.scene.add
      .image(1152, 128, ATLAS_KEYS.ENTITIES, 'fx_glow_warm')
      .setScale(2.1)
      .setAlpha(0.24)
      .setTint(0x9ec5ff)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setDepth(2.5);

    // Nubes nocturnas con deriva lenta
    this.addProp(210, 152, 'base_cloud_1', {
      depth: 4,
      scale: 0.76,
      originY: 0.5,
      tintLayer: 'far',
      alpha: 0.34,
      parallaxFactor: 0.14,
      driftSpeed: 9,
      wrapWidth: width + 440,
    });
    this.addProp(860, 144, 'base_cloud_3', {
      depth: 4,
      scale: 0.72,
      originY: 0.5,
      tintLayer: 'far',
      alpha: 0.3,
      parallaxFactor: 0.18,
      driftSpeed: 13,
      wrapWidth: width + 440,
    });
  }

  /** Capa 0.35–0.82: Cordillera nevada, neblina alpina y bosque de pinos alrededor del sendero. */
  private buildMountainAndForestParallax(): void {
    const { width } = this.scene.scale;
    const span = width + 460;

    // Picos lejanos (paralaje 0.32)
    this.addProp(200, 520, 'road_peaks_far', {
      depth: 5,
      scale: 1.24,
      tintLayer: 'far',
      parallaxFactor: 0.32,
      wrapWidth: span,
    });
    this.addProp(740, 520, 'road_peaks_far', {
      depth: 5,
      scale: 1.2,
      flipX: true,
      tintLayer: 'far',
      parallaxFactor: 0.32,
      wrapWidth: span,
    });
    this.addProp(1240, 520, 'road_peaks_far', {
      depth: 5,
      scale: 1.18,
      tintLayer: 'far',
      parallaxFactor: 0.32,
      wrapWidth: span,
    });

    // Montañas cercanas y neblina (paralaje 0.48)
    this.addProp(380, 534, 'base_mountains_near', {
      depth: 6,
      scale: 1.38,
      tintLayer: 'mid',
      parallaxFactor: 0.48,
      wrapWidth: span,
    });
    this.addProp(1040, 534, 'base_mountains_near', {
      depth: 6,
      scale: 1.32,
      flipX: true,
      tintLayer: 'mid',
      parallaxFactor: 0.48,
      wrapWidth: span,
    });
    this.addProp(640, 538, 'road_mountain_mist', {
      depth: 6.5,
      scale: 2.3,
      alpha: 0.42,
      tintLayer: 'mid',
      parallaxFactor: 0.36,
      wrapWidth: span,
    });

    // Bosque de pinos (paralaje 0.65)
    for (const px of [140, 520, 910, 1280]) {
      this.addProp(px, 558, 'road_pine_forest', {
        depth: 7,
        scale: 0.94,
        flipX: px % 260 === 0,
        tintLayer: 'pine',
        parallaxFactor: 0.65,
        wrapWidth: span,
      });
    }

    // Pinos altos de encuadre lateral (paralaje 0.8)
    this.addProp(52, 574, 'base_pines_tall_1', {
      depth: 8,
      scale: 0.88,
      tintLayer: 'pine',
      parallaxFactor: 0.8,
      wrapWidth: span,
    });
    this.addProp(1228, 574, 'base_pines_tall_2', {
      depth: 8,
      scale: 0.86,
      tintLayer: 'pine',
      parallaxFactor: 0.8,
      wrapWidth: span,
    });

    // Señalización invernal y arbustos nevados con luces junto al sendero
    this.addProp(108, 566, 'road_sign_trail', {
      depth: 9,
      scale: 0.72,
      tintLayer: 'ground',
      parallaxFactor: 0.92,
      wrapWidth: span,
    });
    this.addProp(1176, 568, 'base_bush_lights', {
      depth: 9,
      scale: 0.76,
      tintLayer: 'ground',
      parallaxFactor: 0.92,
      wrapWidth: span,
    });
  }

  /** Capa 0.95–1.18: Sendero invernal nevado donde descansan los faroles y camina el personaje. */
  private buildSnowyTrail(): void {
    const { width } = this.scene.scale;
    const span = width + 420;

    this.trailSnowGraphics = this.scene.add.graphics().setDepth(10);
    this.drawSnowyTrailGeometry();

    // Montículos suaves de nieve en primer plano inferior (capa 1.15)
    this.addProp(78, 728, 'road_snow_mound_1', {
      depth: 34,
      scale: 0.86,
      tintLayer: 'ground',
      parallaxFactor: 1.15,
      wrapWidth: span,
    });
    this.addProp(1204, 728, 'road_snow_mound_2', {
      depth: 34,
      scale: 0.86,
      tintLayer: 'ground',
      parallaxFactor: 1.15,
      wrapWidth: span,
    });
  }

  /** Dibuja el manto de nieve y el sendero táctico horizontal (`y: 534..720`). */
  private drawSnowyTrailGeometry(): void {
    const { width, height } = this.scene.scale;
    const g = this.trailSnowGraphics;
    g.clear();

    // Ladera nevada superior detrás del sendero
    g.fillStyle(0xbdd7f0, 1);
    g.fillRect(0, 534, width, height - 534);
    g.lineStyle(3, 0x16283f, 0.9);
    g.lineBetween(0, 534, width, 534);

    // Sendero principal compactado donde camina Bravo/Victoria y se instalan los faroles
    g.fillStyle(0x2d4361, 0.95);
    g.fillRect(0, 568, width, 96);
    g.fillStyle(0x3a5578, 0.55);
    g.fillRect(0, 578, width, 74);

    // Bordes nevados del sendero con contorno cel-shading
    g.fillStyle(0xd8ecff, 1);
    g.fillRect(0, 562, width, 10);
    g.fillRect(0, 660, width, height - 660);
    g.lineStyle(2.5, 0x142438, 1);
    g.lineBetween(0, 572, width, 572);
    g.lineBetween(0, 660, width, 660);

    // Piedras/marcas del sendero que se deslizan suavemente al avanzar de sector
    const step = 128;
    const offset = ((this.trailScrollPx % step) + step) % step;
    g.fillStyle(0x9bc0e6, 0.32);
    for (let x = -offset; x < width + step; x += step) {
      g.fillRoundedRect(x + 18, 610, 44, 8, 4);
      g.fillCircle(x + 88, 636, 4);
    }
  }

  /** Registra un sprite del atlas de mundo con capa de tinte y paralaje. */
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
      parallaxFactor: number;
      driftSpeed?: number;
      wrapWidth: number;
    }
  ): Phaser.GameObjects.Image {
    const sprite = this.scene.add
      .image(x, y, ATLAS_KEYS.WORLD, frame)
      .setOrigin(0.5, options.originY ?? 1)
      .setScale(options.scale ?? 1)
      .setAlpha(options.alpha ?? 1)
      .setFlipX(Boolean(options.flipX))
      .setDepth(options.depth);

    this.props.push({
      sprite,
      tintLayer: options.tintLayer,
      parallaxFactor: options.parallaxFactor,
      driftSpeed: options.driftSpeed ?? 0,
      wrapWidth: options.wrapWidth,
    });
    return sprite;
  }

  /** Interpola suavemente entre dos atmósferas nocturnas del cielo invernal. */
  public applyBlendedMood(moodA: NightSkyMood, moodB: NightSkyMood, t: number): NightSkyMood {
    const k = Phaser.Math.Clamp(t, 0, 1);
    const blended: NightSkyMood = {
      id: k < 0.5 ? moodA.id : moodB.id,
      label: k < 0.5 ? moodA.label : moodB.label,
      skyTop: lerpHexColor(moodA.skyTop, moodB.skyTop, k),
      skyMid: lerpHexColor(moodA.skyMid, moodB.skyMid, k),
      skyBottom: lerpHexColor(moodA.skyBottom, moodB.skyBottom, k),
      auroraPrimary: lerpHexColor(moodA.auroraPrimary, moodB.auroraPrimary, k),
      auroraSecondary: lerpHexColor(moodA.auroraSecondary, moodB.auroraSecondary, k),
      auroraAlpha: moodA.auroraAlpha + (moodB.auroraAlpha - moodA.auroraAlpha) * k,
      farTint: lerpHexColor(moodA.farTint, moodB.farTint, k),
      midTint: lerpHexColor(moodA.midTint, moodB.midTint, k),
      pineTint: lerpHexColor(moodA.pineTint, moodB.pineTint, k),
      groundTint: lerpHexColor(moodA.groundTint, moodB.groundTint, k),
      snowTint: lerpHexColor(moodA.snowTint, moodB.snowTint, k),
    };
    this.applyMood(blended);
    return blended;
  }

  /** Aplica una atmósfera nocturna a cielo, montañas, pinos y nieve. */
  public applyMood(mood: NightSkyMood): void {
    this.activeMood = mood;
    const { width } = this.scene.scale;

    this.skyGraphics.clear();
    this.skyGraphics.fillGradientStyle(mood.skyTop, mood.skyTop, mood.skyMid, mood.skyMid, 1);
    this.skyGraphics.fillRect(0, 0, width, 270);
    this.skyGraphics.fillGradientStyle(mood.skyMid, mood.skyMid, mood.skyBottom, mood.skyBottom, 1);
    this.skyGraphics.fillRect(0, 270, width, 280);
    this.moonSprite.setTint(mood.snowTint);

    for (const prop of this.props) {
      const tint =
        prop.tintLayer === 'far'
          ? mood.farTint
          : prop.tintLayer === 'mid'
            ? mood.midTint
            : prop.tintLayer === 'pine'
              ? mood.pineTint
              : mood.groundTint;
      prop.sprite.setTint(tint);
    }
  }

  /** Solicita un desplazamiento suave de paralaje al avanzar hacia el siguiente sector estelar. */
  public triggerTrailAdvance(distancePx = 240): void {
    this.pendingAdvancePx += Math.max(0, distancePx);
  }

  /** Redibuja las cortinas ondulantes de aurora boreal y el titileo estelar de fondo. */
  private drawDynamicSkyEffects(): void {
    const { width } = this.scene.scale;

    // 1. Titileo suave de estrellas de fondo
    this.starfieldGraphics.clear();
    for (const star of this.twinkleStars) {
      const a = 0.28 + 0.62 * (0.5 + 0.5 * Math.sin(this.animClock * star.speed + star.phase));
      this.starfieldGraphics.fillStyle(0xe8f4ff, a);
      this.starfieldGraphics.fillCircle(star.x, star.y, star.radius);
    }

    // 2. Cortinas ondulantes de aurora boreal (2 bandas suaves de bajo costo GPU)
    const g = this.auroraGraphics;
    g.clear();
    const bands = [
      { baseY: 162, amp: 24, height: 84, color: this.activeMood.auroraPrimary, speed: 0.72, alpha: this.activeMood.auroraAlpha },
      { baseY: 222, amp: 18, height: 68, color: this.activeMood.auroraSecondary, speed: -0.54, alpha: this.activeMood.auroraAlpha * 0.72 },
    ];

    const step = 48;
    for (const band of bands) {
      g.fillStyle(band.color, band.alpha);
      for (let x = 0; x < width; x += step) {
        const wave = Math.sin(x * 0.0065 + this.animClock * band.speed) * band.amp;
        const waveNext = Math.sin((x + step) * 0.0065 + this.animClock * band.speed) * band.amp;
        const y1 = band.baseY + wave;
        const y2 = band.baseY + waveNext;
        const h1 = band.height + Math.cos(x * 0.011 - this.animClock * 0.9) * 18;
        const h2 = band.height + Math.cos((x + step) * 0.011 - this.animClock * 0.9) * 18;

        g.fillPoints(
          [
            new Phaser.Math.Vector2(x, y1),
            new Phaser.Math.Vector2(x + step + 1, y2),
            new Phaser.Math.Vector2(x + step + 1, y2 + h2),
            new Phaser.Math.Vector2(x, y1 + h1),
          ],
          true
        );
      }
    }
  }

  /** Actualiza aurora, titileo de estrellas, deriva de nubes y desplazamiento de avance del sendero. */
  public update(deltaMs: number): void {
    const dt = Math.min(deltaMs / 1000, 0.05);
    this.animClock += dt;

    let advanceDelta = 0;
    if (this.pendingAdvancePx > 0.2) {
      advanceDelta = Math.min(this.pendingAdvancePx, Math.max(95 * dt, this.pendingAdvancePx * 3.2 * dt));
      this.pendingAdvancePx -= advanceDelta;
      this.trailScrollPx += advanceDelta;
      this.drawSnowyTrailGeometry();
    }

    const { width } = this.scene.scale;
    for (const prop of this.props) {
      if (prop.driftSpeed > 0) {
        prop.sprite.x += prop.driftSpeed * dt;
        if (prop.sprite.x > width + 220) {
          prop.sprite.x -= prop.wrapWidth;
        }
      }
      if (advanceDelta > 0) {
        prop.sprite.x -= advanceDelta * prop.parallaxFactor;
        if (prop.sprite.x < -220) {
          prop.sprite.x += prop.wrapWidth;
        }
      }
    }

    this.drawDynamicSkyEffects();
  }
}
