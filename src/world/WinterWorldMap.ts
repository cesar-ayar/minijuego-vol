// Componente modular de mapa invernal (BaseMilitar + CaminoNevado) basado en atlas_world

import Phaser from 'phaser';
import type { WeatherPalette } from '@/config/weather';
import { ATLAS_KEYS } from '@/types/game';

/** Modos de mapa soportados por `WinterWorldMap`. */
export type WorldMapMode = 'base-showroom' | 'kiosk-attract' | 'patrol-route';

/** Elemento desplazable en parallax con luz cálida opcional sincronizada. */
interface ParallaxProp {
  sprite: Phaser.GameObjects.Image;
  factor: number;
  wrapSpan: number;
  wrapThreshold: number;
  tintLayer: 'far' | 'mid' | 'pine' | 'ground';
  glow?: {
    sprite: Phaser.GameObjects.Image;
    offsetX: number;
    offsetY: number;
    flicker?: boolean;
  };
}

/**
 * Ensambla y controla el nuevo mapa multicapa combinando el arte de `BaseMilitar`
 * y `CaminoNevado` desde `atlas_world` (Phaser 4 + WebGL2).
 */
export class WinterWorldMap {
  private scene: Phaser.Scene;
  private mode: WorldMapMode;

  private skyGraphics!: Phaser.GameObjects.Graphics;
  private starsGraphics!: Phaser.GameObjects.Graphics;
  private moonSprite!: Phaser.GameObjects.Image;
  private ambientOverlay!: Phaser.GameObjects.Rectangle;

  private props: ParallaxProp[] = [];
  private roadTiles: Phaser.GameObjects.Image[] = [];
  private fireGlows: Phaser.GameObjects.Image[] = [];
  private lampGlows: Phaser.GameObjects.Image[] = [];
  private animClock = 0;

  /** Distancia recorrida en píxeles de carretera para detectar transición Cuartel -> Camino Nevado. */
  private traveledPx = 0;

  constructor(scene: Phaser.Scene, mode: WorldMapMode) {
    this.scene = scene;
    this.mode = mode;

    this.buildSkyLayer();
    if (mode === 'base-showroom') {
      this.buildBaseShowroomMap(true);
    } else if (mode === 'kiosk-attract') {
      this.buildBaseShowroomMap(false);
    } else {
      this.buildPatrolRouteMap();
    }
  }

  /** Crea cielo degradado dinámico, estrellas y luna invernal (capa 0.0). */
  private buildSkyLayer(): void {
    const { width } = this.scene.scale;

    this.skyGraphics = this.scene.add.graphics().setDepth(0);
    this.starsGraphics = this.scene.add.graphics().setDepth(1);
    this.starsGraphics.fillStyle(0xffffff, 1);
    for (let i = 0; i < 46; i++) {
      const sx = (i * 193 + 37) % width;
      const sy = 20 + ((i * 83) % 195);
      const sr = i % 3 === 0 ? 2.2 : 1.3;
      this.starsGraphics.fillCircle(sx, sy, sr);
    }

    this.moonSprite = this.scene.add
      .image(1110, 114, ATLAS_KEYS.WORLD, 'world_moon')
      .setScale(0.84)
      .setDepth(2);

    // En showroom deja libre la consola inferior; en protector y patrulla cubre los 720 px completos
    const overlayHeight = this.mode === 'base-showroom' ? 550 : 720;
    this.ambientOverlay = this.scene.add
      .rectangle(width / 2, overlayHeight / 2, width, overlayHeight, 0x0b1a36, 0.2)
      .setDepth(38);
  }

  /** Registra un sprite del atlas de mundo dentro de la lista de parallax/iluminación. */
  private addWorldProp(
    x: number,
    y: number,
    frame: string,
    options: {
      scale?: number;
      originX?: number;
      originY?: number;
      depth: number;
      factor?: number;
      wrapSpan?: number;
      wrapThreshold?: number;
      tintLayer: 'far' | 'mid' | 'pine' | 'ground';
      alpha?: number;
      flipX?: boolean;
      glow?: { offsetX: number; offsetY: number; scale?: number; flicker?: boolean };
    }
  ): Phaser.GameObjects.Image {
    const sprite = this.scene.add
      .image(x, y, ATLAS_KEYS.WORLD, frame)
      .setOrigin(options.originX ?? 0.5, options.originY ?? 1)
      .setScale(options.scale ?? 1)
      .setAlpha(options.alpha ?? 1)
      .setFlipX(Boolean(options.flipX))
      .setDepth(options.depth);

    let glowObj: ParallaxProp['glow'];
    if (options.glow) {
      const g = this.scene.add
        .image(
          x + options.glow.offsetX,
          y + options.glow.offsetY,
          ATLAS_KEYS.ENTITIES,
          'fx_glow_warm'
        )
        .setScale(options.glow.scale ?? 1.2)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setDepth(options.depth + 0.5);
      glowObj = {
        sprite: g,
        offsetX: options.glow.offsetX,
        offsetY: options.glow.offsetY,
        flicker: options.glow.flicker,
      };
      if (options.glow.flicker) {
        this.fireGlows.push(g);
      } else {
        this.lampGlows.push(g);
      }
    }

    this.props.push({
      sprite,
      factor: options.factor ?? 0,
      wrapSpan: options.wrapSpan ?? 0,
      wrapThreshold: options.wrapThreshold ?? -400,
      tintLayer: options.tintLayer,
      glow: glowObj,
    });
    return sprite;
  }

  /**
   * Construye el patio festivo de la Base Militar para `GarageShowroomScene`
   * o `KioskAttractScene` usando Fachada del Cuartel, Torre de Vigilancia,
   * Garita, Letrero, Fogata y Muñeco de Nieve.
   */
  private buildBaseShowroomMap(includeTurntable: boolean): void {
    const { width, height } = this.scene.scale;

    // Nubes y bancos invernales
    this.addWorldProp(220, 148, 'base_cloud_1', { depth: 3, scale: 0.9, originY: 0.5, tintLayer: 'far', alpha: 0.85 });
    this.addWorldProp(920, 128, 'base_cloud_3', { depth: 3, scale: 0.88, originY: 0.5, tintLayer: 'far', alpha: 0.85 });
    this.addWorldProp(640, 290, 'road_cloud_bank', { depth: 3, scale: 1.4, tintLayer: 'far', alpha: 0.45 });

    // Cordillera alpina de fondo (CaminoNevado + BaseMilitar)
    this.addWorldProp(220, 412, 'road_peaks_far', { depth: 4, scale: 1.28, tintLayer: 'far' });
    this.addWorldProp(740, 412, 'base_mountains_near', { depth: 4, scale: 1.48, tintLayer: 'far' });
    this.addWorldProp(1130, 412, 'road_peaks_far', { depth: 4, scale: 1.18, flipX: true, tintLayer: 'far' });
    this.addWorldProp(640, 424, 'road_mountain_mist', { depth: 5, scale: 2.2, alpha: 0.55, tintLayer: 'mid' });

    // Bosque de pinos detrás del Cuartel
    this.addWorldProp(150, 444, 'road_pine_forest', { depth: 6, scale: 1.02, tintLayer: 'mid' });
    this.addWorldProp(1110, 444, 'road_pine_forest', { depth: 6, scale: 1.02, flipX: true, tintLayer: 'mid' });

    // Arquitectura principal de BaseMilitar
    this.addWorldProp(640, 450, 'base_hq_facade', { depth: 10, scale: 0.88, tintLayer: 'pine' });
    this.addWorldProp(1134, 452, 'base_watchtower', {
      depth: 11,
      scale: 0.86,
      tintLayer: 'pine',
      glow: { offsetX: -48, offsetY: -162, scale: 1.0 },
    });
    this.addWorldProp(144, 454, 'base_gatehouse', { depth: 11, scale: 0.86, tintLayer: 'pine' });

    // Banderines, faroles cálidos, pinos laterales y utilería navideña
    this.addWorldProp(346, 454, 'base_bunting', { depth: 12, scale: 0.72, tintLayer: 'pine' });
    this.addWorldProp(940, 454, 'base_bunting', { depth: 12, scale: 0.72, tintLayer: 'pine' });
    this.addWorldProp(64, 464, 'base_pines_tall_1', { depth: 13, scale: 0.95, tintLayer: 'pine' });
    this.addWorldProp(1224, 464, 'base_pines_tall_2', { depth: 13, scale: 0.95, tintLayer: 'pine' });

    this.addWorldProp(418, 456, 'base_lamp_post_1', {
      depth: 13,
      scale: 0.86,
      tintLayer: 'pine',
      glow: { offsetX: 16, offsetY: -82, scale: 1.25 },
    });
    this.addWorldProp(864, 456, 'base_lamp_post_3', {
      depth: 13,
      scale: 0.86,
      tintLayer: 'pine',
      glow: { offsetX: -16, offsetY: -82, scale: 1.25 },
    });

    // Piso nevado y loseta del patio táctico
    const floor = this.scene.add.graphics().setDepth(14);
    floor.fillStyle(0xd9e8f5, 1);
    floor.fillRect(0, 444, width, height - 444);
    floor.fillStyle(0x4a5b6c, 1);
    floor.fillRect(0, 456, width, height - 456);
    floor.lineStyle(3, 0x162230, 1);
    floor.lineBetween(0, 456, width, 456);

    // Superficie de estacionamiento / losetas del cuartel bajo la plataforma
    this.addWorldProp(220, 514, 'base_ground_tiles', { depth: 15, scale: 1.05, originY: 0.5, tintLayer: 'ground' });
    this.addWorldProp(640, 514, 'base_ground_parking', { depth: 15, scale: 1.08, originY: 0.5, tintLayer: 'ground' });
    this.addWorldProp(1060, 514, 'base_ground_tiles', { depth: 15, scale: 1.05, originY: 0.5, tintLayer: 'ground' });

    // Elementos de base en los costados del patio
    this.addWorldProp(108, 520, 'base_sign', { depth: 17, scale: 0.68, tintLayer: 'ground' });
    this.addWorldProp(342, 496, 'base_snowman', { depth: 17, scale: 0.66, tintLayer: 'ground' });
    this.addWorldProp(942, 502, 'base_fire_barrel', {
      depth: 17,
      scale: 0.68,
      tintLayer: 'ground',
      glow: { offsetX: 0, offsetY: -64, scale: 1.45, flicker: true },
    });
    this.addWorldProp(1174, 522, 'base_barrier', { depth: 17, scale: 0.56, tintLayer: 'ground' });

    // Plataforma giratoria central en Showroom; en modo protector decora patio despejado hasta el borde inferior
    if (includeTurntable) {
      this.scene.add
        .image(640, 488, ATLAS_KEYS.WORLD, 'world_garage_turntable')
        .setScale(1.18)
        .setDepth(18);
    } else {
      // Adornos navideños adicionales en fachada y patio inferior despejado para los personajes
      this.addWorldProp(488, 354, 'base_lights_string_1', { depth: 12, scale: 0.9, tintLayer: 'pine' });
      this.addWorldProp(792, 354, 'base_lights_string_2', { depth: 12, scale: 0.9, tintLayer: 'pine' });
      this.addWorldProp(274, 466, 'base_bush_lights', { depth: 16, scale: 0.85, tintLayer: 'ground' });
      this.addWorldProp(1008, 466, 'base_bush_lights', { depth: 16, scale: 0.85, flipX: true, tintLayer: 'ground' });

      // Segunda hilera de losetas y nieve compacta en el tercio inferior (y = 560..720)
      this.addWorldProp(220, 610, 'base_ground_tiles', { depth: 15, scale: 1.08, originY: 0.5, tintLayer: 'ground' });
      this.addWorldProp(640, 610, 'base_ground_snow', { depth: 15, scale: 1.12, originY: 0.5, tintLayer: 'ground' });
      this.addWorldProp(1060, 610, 'base_ground_tiles', { depth: 15, scale: 1.08, originY: 0.5, tintLayer: 'ground' });

      this.addWorldProp(110, 728, 'road_snow_mound_1', { depth: 34, scale: 0.92, tintLayer: 'ground' });
      this.addWorldProp(1170, 728, 'road_snow_mound_2', { depth: 34, scale: 0.94, tintLayer: 'ground' });
    }
  }

  /**
   * Construye el mapa continuo completo de `PatrolMissionScene`:
   * inicia frente a la Base Militar (`BaseMilitar`) y enlaza con el bosque,
   * cercas, postes eléctricos, señalamientos y nieve de `CaminoNevado`.
   */
  private buildPatrolRouteMap(): void {
    const { width } = this.scene.scale;

    // Capa 0.06: Nubes suaves y bancos en horizonte
    const cloudFrames = ['base_cloud_1', 'base_cloud_3', 'base_cloud_2', 'base_cloud_1'];
    cloudFrames.forEach((f, i) => {
      this.addWorldProp(180 + i * 360, 108 + (i % 2) * 44, f, {
        depth: 3,
        scale: 0.86,
        originY: 0.5,
        factor: 0.06,
        wrapSpan: 1520,
        wrapThreshold: -220,
        tintLayer: 'far',
        alpha: 0.84,
      });
    });

    // Capa 0.14: Cumbres nevadas y cordillera lejana
    for (let i = 0; i < 4; i++) {
      const frame = i % 2 === 0 ? 'road_peaks_far' : 'base_mountains_near';
      this.addWorldProp(i * 460 + 220, 444, frame, {
        depth: 5,
        scale: i % 2 === 0 ? 1.16 : 1.42,
        factor: 0.14,
        wrapSpan: 1840,
        wrapThreshold: -320,
        tintLayer: 'far',
      });
    }

    // Capa 0.24: Bruma de montaña + cordillera baja
    for (let i = 0; i < 4; i++) {
      const frame = i % 2 === 0 ? 'road_mountain_mist' : 'road_range_far';
      this.addWorldProp(i * 440 + 200, 458, frame, {
        depth: 7,
        scale: 1.12,
        factor: 0.24,
        wrapSpan: 1760,
        wrapThreshold: -300,
        tintLayer: 'mid',
        alpha: i % 2 === 0 ? 0.65 : 0.9,
      });
    }

    // Capa 0.38: Bosque de pinos panorámico continuo (`road_pine_forest`)
    for (let i = 0; i < 4; i++) {
      this.addWorldProp(i * 425 + 210, 476, 'road_pine_forest', {
        depth: 9,
        scale: 1.06,
        factor: 0.38,
        wrapSpan: 1700,
        wrapThreshold: -280,
        tintLayer: 'mid',
      });
    }

    // Capa 0.58: Zona de salida Cuartel Militar (BaseMilitar) -> enlaza con pinos de CaminoNevado
    // Span total de ciclo = 3400 px (pasa por la base al inicio y reaparece como puesto de control)
    const midSpan = 3400;
    this.addWorldProp(340, 492, 'base_hq_facade', {
      depth: 11,
      scale: 0.78,
      factor: 0.58,
      wrapSpan: midSpan,
      wrapThreshold: -460,
      tintLayer: 'pine',
    });
    this.addWorldProp(785, 492, 'base_watchtower', {
      depth: 12,
      scale: 0.76,
      factor: 0.58,
      wrapSpan: midSpan,
      wrapThreshold: -460,
      tintLayer: 'pine',
      glow: { offsetX: -42, offsetY: -144, scale: 1.05 },
    });
    this.addWorldProp(1040, 494, 'base_gatehouse', {
      depth: 12,
      scale: 0.78,
      factor: 0.58,
      wrapSpan: midSpan,
      wrapThreshold: -460,
      tintLayer: 'pine',
    });
    this.addWorldProp(1265, 496, 'base_sign', {
      depth: 12,
      scale: 0.66,
      factor: 0.58,
      wrapSpan: midSpan,
      wrapThreshold: -460,
      tintLayer: 'pine',
    });

    // Arboleda alpina de CaminoNevado a lo largo del resto de la ruta
    const roadTrees: Array<{ x: number; frame: string; scale: number }> = [
      { x: 1470, frame: 'road_pine_tall', scale: 0.92 },
      { x: 1620, frame: 'road_pine_mid', scale: 0.96 },
      { x: 1775, frame: 'road_bush_snow', scale: 0.95 },
      { x: 1960, frame: 'base_pines_tall_1', scale: 0.94 },
      { x: 2150, frame: 'road_pine_tall', scale: 1.0 },
      { x: 2310, frame: 'road_pine_mid', scale: 0.9 },
      { x: 2495, frame: 'base_bush_lights', scale: 0.88 },
      { x: 2680, frame: 'base_pines_tall_2', scale: 0.96 },
      { x: 2880, frame: 'road_pine_tall', scale: 0.94 },
      { x: 3060, frame: 'road_pine_mid', scale: 0.96 },
      { x: 3240, frame: 'base_pines_low', scale: 0.92 },
    ];
    for (const t of roadTrees) {
      this.addWorldProp(t.x, 496, t.frame, {
        depth: 12,
        scale: t.scale,
        factor: 0.58,
        wrapSpan: midSpan,
        wrapThreshold: -460,
        tintLayer: 'pine',
      });
    }

    // Capa 0.82: Acotamiento superior con utilería de Base + Cercas, Postes Nevados y Señalamientos
    const propSpan = 3000;
    this.addWorldProp(220, 504, 'base_bunting', {
      depth: 15,
      scale: 0.72,
      factor: 0.82,
      wrapSpan: propSpan,
      wrapThreshold: -360,
      tintLayer: 'pine',
    });
    this.addWorldProp(470, 504, 'base_snowman', {
      depth: 16,
      scale: 0.64,
      factor: 0.82,
      wrapSpan: propSpan,
      wrapThreshold: -360,
      tintLayer: 'pine',
    });
    this.addWorldProp(620, 506, 'base_fire_barrel', {
      depth: 16,
      scale: 0.62,
      factor: 0.82,
      wrapSpan: propSpan,
      wrapThreshold: -360,
      tintLayer: 'pine',
      glow: { offsetX: 0, offsetY: -58, scale: 1.35, flicker: true },
    });
    this.addWorldProp(810, 506, 'base_barrier', {
      depth: 16,
      scale: 0.58,
      factor: 0.82,
      wrapSpan: propSpan,
      wrapThreshold: -360,
      tintLayer: 'pine',
    });

    // Postes con farol cálido de Base + Cercas y postes nevados de CaminoNevado
    const roadsideProps: Array<{
      x: number;
      frame: string;
      scale: number;
      glow?: { offsetX: number; offsetY: number; scale?: number };
    }> = [
      { x: 1020, frame: 'base_lamp_post_1', scale: 0.82, glow: { offsetX: 16, offsetY: -78, scale: 1.25 } },
      { x: 1220, frame: 'road_fence_wood_1', scale: 0.72 },
      { x: 1470, frame: 'road_utility_poles', scale: 0.84 },
      { x: 1710, frame: 'road_sign_warn', scale: 0.68 },
      { x: 1920, frame: 'road_fence_mesh_1', scale: 0.72 },
      { x: 2140, frame: 'base_lamp_post_2', scale: 0.82, glow: { offsetX: 12, offsetY: -78, scale: 1.25 } },
      { x: 2340, frame: 'road_sign_yield', scale: 0.68 },
      { x: 2540, frame: 'road_fence_wood_2', scale: 0.74 },
      { x: 2780, frame: 'road_sign_posts', scale: 0.78 },
      { x: 2940, frame: 'road_sign_trail', scale: 0.78 },
    ];
    for (const rp of roadsideProps) {
      this.addWorldProp(rp.x, 506, rp.frame, {
        depth: 16,
        scale: rp.scale,
        factor: 0.82,
        wrapSpan: propSpan,
        wrapThreshold: -360,
        tintLayer: 'pine',
        glow: rp.glow,
      });
    }

    // Capa 1.00: Calzada nevada continua (`world_road_snow`) + bordes de nieve (`road_snow_edge_1..3`)
    this.roadTiles = [];
    for (let i = 0; i < 4; i++) {
      const tile = this.scene.add
        .image(i * 512, 582, ATLAS_KEYS.WORLD, 'world_road_snow')
        .setOrigin(0, 0.5)
        .setDisplaySize(512, 184)
        .setDepth(20);
      this.roadTiles.push(tile);
    }

    // Franja inferior de nieve compacta bajo la calzada
    this.scene.add.rectangle(width / 2, 696, width, 58, 0xd8e8f6, 1).setDepth(21);

    // Bordes de nieve esculpidos a lo largo de la berma inferior
    const edgeFrames = ['road_snow_edge_1', 'road_snow_edge_2', 'road_snow_edge_3'];
    for (let i = 0; i < 12; i++) {
      this.addWorldProp(i * 155 + 60, 718, edgeFrames[i % 3], {
        depth: 33,
        scale: 1.22,
        factor: 1.08,
        wrapSpan: 1860,
        wrapThreshold: -180,
        tintLayer: 'ground',
      });
    }

    // Capa 1.22: Montículos, acumulaciones y rocas nevadas en primer plano
    const fgSpecs = [
      { x: 160, frame: 'road_snow_mound_1', scale: 0.94 },
      { x: 520, frame: 'road_snow_pile', scale: 0.88 },
      { x: 860, frame: 'road_snow_mound_2', scale: 0.96 },
      { x: 1210, frame: 'road_snow_rocks', scale: 0.84 },
      { x: 1550, frame: 'road_snow_drift', scale: 0.92 },
    ];
    for (const fg of fgSpecs) {
      this.addWorldProp(fg.x, 732, fg.frame, {
        depth: 36,
        scale: fg.scale,
        factor: 1.22,
        wrapSpan: 1850,
        wrapThreshold: -240,
        tintLayer: 'ground',
      });
    }
  }

  /** Aplica la paleta climática Día / Tarde / Noche sobre todas las capas del mapa. */
  public applyPalette(p: WeatherPalette): void {
    const { width } = this.scene.scale;

    this.skyGraphics.clear();
    this.skyGraphics.fillGradientStyle(p.skyTop, p.skyTop, p.skyMid, p.skyMid, 1);
    this.skyGraphics.fillRect(0, 0, width, 240);
    this.skyGraphics.fillGradientStyle(p.skyMid, p.skyMid, p.skyBottom, p.skyBottom, 1);
    this.skyGraphics.fillRect(0, 240, width, 230);

    this.starsGraphics.setAlpha(p.starsAlpha);
    this.moonSprite.setAlpha(p.moonAlpha);

    const tintMap = {
      far: p.mountainFarTint,
      mid: p.mountainMidTint,
      pine: p.pineTint,
      ground: p.groundTint,
    };
    for (const prop of this.props) {
      prop.sprite.setTint(tintMap[prop.tintLayer]);
    }
    for (const tile of this.roadTiles) {
      tile.setTint(p.groundTint);
    }

    const lampAlpha = 0.22 + p.headlightBoost * 0.78;
    for (const g of this.lampGlows) {
      g.setAlpha(lampAlpha);
    }

    this.ambientOverlay.setFillStyle(p.ambientOverlay, p.ambientAlpha * 0.66);
  }

  /** Actualiza desplazamiento parallax (en modo patrulla) y parpadeo de fogatas. */
  public update(delta: number, scrollSpeedPxPerSec = 0): void {
    const dt = delta / 1000;
    this.animClock += dt;

    // Parpadeo orgánico de barriles con fuego
    const firePulse = 0.72 + Math.sin(this.animClock * 11) * 0.14 + Math.cos(this.animClock * 17) * 0.08;
    for (const fg of this.fireGlows) {
      fg.setAlpha(firePulse);
      fg.setScale(1.3 + Math.sin(this.animClock * 9) * 0.12);
    }

    if (this.mode !== 'patrol-route' || scrollSpeedPxPerSec === 0) {
      return;
    }

    const baseDx = scrollSpeedPxPerSec * dt;
    this.traveledPx += baseDx;

    for (const prop of this.props) {
      if (prop.factor <= 0) continue;
      prop.sprite.x -= baseDx * prop.factor;
      if (prop.wrapSpan > 0 && prop.sprite.x < prop.wrapThreshold) {
        prop.sprite.x += prop.wrapSpan;
      }
      if (prop.glow) {
        prop.glow.sprite.x = prop.sprite.x + prop.glow.offsetX;
      }
    }

    for (const tile of this.roadTiles) {
      tile.x -= baseDx;
      if (tile.x < -512) {
        tile.x += 2048;
      }
    }
  }

  /** Devuelve el sector actual del recorrido para mostrar en el HUD. */
  public getCurrentZoneLabel(): string {
    const cyclePos = (this.traveledPx * 0.58) % 3400;
    return cyclePos < 1150 ? 'CUARTEL MILITAR' : 'CAMINO NEVADO';
  }
}
