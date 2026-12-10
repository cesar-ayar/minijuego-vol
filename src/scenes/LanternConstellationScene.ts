// LanternConstellationScene: Minijuego Ruta de Faroles y Constelaciones (Cielo y Sendero de Constelaciones)

import Phaser from 'phaser';
import { CHARACTER_SPECS } from '@/config/characters';
import { TacticalCharacter } from '@/entities/TacticalCharacter';
import {
  DEFAULT_PLAYABLE_CHARACTER,
  getPlayableCharacterOption,
  normalizePlayableCharacter,
} from '@/rules/characterSelection';
import {
  LANTERN_ROUTE_GAME_NAME,
  LANTERN_ROUTE_MAX_LIVES,
  LANTERN_STORY_TARGET_SECTORS,
  collectShootingStarBonus,
  computeLanternComboMultiplier,
  computeLanternStoryProgress,
  computeLanternWaveProfile,
  createLanternRouteState,
  igniteTrailLantern,
  resolveLanternRouteMode,
  stepLanternRouteTimer,
  traceConstellationStar,
  type LanternRouteLaunchSource,
  type LanternRouteMode,
  type LanternRouteState,
  type LanternSectorChallenge,
} from '@/rules/lanternConstellationGameplay';
import {
  createMissionFolio,
  formatElapsedTime,
  formatLivesHearts,
} from '@/rules/patrolGameplay';
import {
  fetchRankingEntries,
  submitRankingScore,
  type RankingEntry,
} from '@/rules/patrolRanking';
import { normalizeVehicleId } from '@/rules/vehicleSelection';
import {
  ATLAS_KEYS,
  SCENE_KEYS,
  type CharacterExpression,
  type CharacterGesture,
  type PlayableCharacterId,
  type VehicleId,
} from '@/types/game';
import { TacticalButton } from '@/ui/TacticalButton';
import {
  LANTERN_SKY_TEXTURE_KEYS,
  ensureLanternSkyTextures,
} from '@/world/LanternSkyTextures';
import { LanternSkyBackdrop, NIGHT_SKY_MOODS } from '@/world/LanternSkyBackdrop';
import {
  PATROL_HAZARD_TEXTURE_KEYS,
  ensurePatrolHazardTextures,
} from '@/world/PatrolHazardTextures';

/** Datos opcionales al iniciar o reiniciar `LanternConstellationScene`. */
export interface LanternConstellationSceneData {
  kioskMode?: boolean;
  gameMode?: LanternRouteMode;
  launchSource?: LanternRouteLaunchSource;
  storyTargetSectors?: number;
}

/** Referencias visuales de un farol interactivo sobre el sendero invernal. */
interface TrailLanternView {
  index: number;
  x: number;
  y: number;
  container: Phaser.GameObjects.Container;
  snowPool: Phaser.GameObjects.Ellipse;
  glow: Phaser.GameObjects.Image;
  sprite: Phaser.GameObjects.Image;
  ring: Phaser.GameObjects.Graphics;
  hotkeyBg: Phaser.GameObjects.Graphics;
  hotkeyText: Phaser.GameObjects.Text;
  hitZone: Phaser.GameObjects.Zone;
}

/** Referencias visuales de una estrella numerada dentro del cielo de constelaciones. */
interface StarNodeView {
  index: number;
  x: number;
  y: number;
  container: Phaser.GameObjects.Container;
  halo: Phaser.GameObjects.Image;
  ring: Phaser.GameObjects.Graphics;
  sprite: Phaser.GameObjects.Image;
  badgeBg: Phaser.GameObjects.Graphics;
  badgeText: Phaser.GameObjects.Text;
  hitZone: Phaser.GameObjects.Zone;
}

/** Estado visual de la estrella fugaz de bonificación reutilizable (object pooling simple). */
interface ShootingStarEntity {
  active: boolean;
  container: Phaser.GameObjects.Container;
  sprite: Phaser.GameObjects.Image;
  hitZone: Phaser.GameObjects.Zone;
  vx: number;
  vy: number;
  spawnCooldownSec: number;
}

/** Área jugable del cielo nocturno donde se proyectan las constelaciones (1280×720). */
const SKY_LEFT = 190;
const SKY_TOP = 152;
const SKY_WIDTH = 900;
const SKY_HEIGHT = 296;

/** Coordenadas base del sendero nevado para faroles y personaje guía. */
const TRAIL_LANTERN_LEFT = 228;
const TRAIL_LANTERN_RIGHT = 1052;
const TRAIL_LANTERN_Y = 588;
const ESCORT_BOOTS_Y = 644;
const ESCORT_SCALE = 0.44;

/**
 * Minijuego 3: Ruta de Faroles y Constelaciones (`lanterns`).
 * Escenario *Cielo y Sendero de Constelaciones* en estética nocturna/invernal:
 * 1) Enciende los faroles del sendero invernal (clic, arrastre o teclas `1–4`).
 * 2) Traza la constelación navideña en el cielo nocturno en orden (`1 → N`)
 *    haciendo clic, arrastrando una estela luminosa o con teclas `1–6`.
 * 3) Atrapa estrellas fugaces para sumar multiplicadores y recuperar tiempo.
 * Opera en Modo Historia (sin Game Over punitivo hacia el video final y carta)
 * y Modo Minijuego (oleadas ilimitadas, 3 vidas y ranking oficial).
 */
export class LanternConstellationScene extends Phaser.Scene {
  private backdrop!: LanternSkyBackdrop;
  private escort!: TacticalCharacter;
  private selectedCharacter: PlayableCharacterId = DEFAULT_PLAYABLE_CHARACTER;
  private selectedVehicle: VehicleId = 'ocelot';

  // Estado puro de reglas
  private state!: LanternRouteState;
  private kioskMode = true;
  private gameMode: LanternRouteMode = 'story';
  private launchSource: LanternRouteLaunchSource = 'letter';
  private storyTargetSectors = LANTERN_STORY_TARGET_SECTORS;

  // Atmósfera nocturna y partículas
  private moodProgress = 0;
  private autoMoodEnabled = true;
  private snowEmitter!: Phaser.GameObjects.Particles.ParticleEmitter;
  private starSparkEmitter!: Phaser.GameObjects.Particles.ParticleEmitter;
  private warmSparkEmitter!: Phaser.GameObjects.Particles.ParticleEmitter;

  // Capas de trazado y nodos del sector activo
  private beamsGraphics!: Phaser.GameObjects.Graphics;
  private guideLinesGraphics!: Phaser.GameObjects.Graphics;
  private tracedLinesGraphics!: Phaser.GameObjects.Graphics;
  private liveTraceGraphics!: Phaser.GameObjects.Graphics;
  private lanternViews: TrailLanternView[] = [];
  private starViews: StarNodeView[] = [];
  private shootingStar!: ShootingStarEntity;

  // Interacción de arrastre celeste y celebraciones
  private isPointerTracing = false;
  private pointerX = 640;
  private pointerY = 300;
  private isCelebratingSector = false;
  private pulseClock = 0;

  // HUD superior y cinta de sector
  private hudStatusText!: Phaser.GameObjects.Text;
  private hudLivesText!: Phaser.GameObjects.Text;
  private hudMoodText!: Phaser.GameObjects.Text;
  private storyProgressFill?: Phaser.GameObjects.Graphics;
  private sectorTitleText!: Phaser.GameObjects.Text;
  private sectorSubText!: Phaser.GameObjects.Text;
  private sectorGoldenBadge!: Phaser.GameObjects.Text;
  private sectorTimerFill!: Phaser.GameObjects.Graphics;

  // Cámara, temporizadores y cierre
  private cameraTrauma = 0;
  private traumaClock = 0;
  private escortReactionTimer?: Phaser.Time.TimerEvent;
  private isTypingRankingName = false;
  private isTransitioningOutro = false;
  private finishInputReady = false;
  private rankingFormDom?: Phaser.GameObjects.DOMElement;

  constructor() {
    super(SCENE_KEYS.LANTERN_CONSTELLATION);
  }

  public init(data?: LanternConstellationSceneData): void {
    const registryKiosk = this.registry.get('kioskMode');
    this.kioskMode =
      typeof data?.kioskMode === 'boolean' ? data.kioskMode : registryKiosk !== false;

    const rawSource = (data?.launchSource ?? this.registry.get('launchSource')) as
      | LanternRouteLaunchSource
      | undefined;
    const rawExplicitMode = (data?.gameMode ?? this.registry.get('gameMode')) as
      | LanternRouteMode
      | undefined;
    const hasChristmasLetter = Boolean(this.registry.get('christmasLetter'));

    this.gameMode = resolveLanternRouteMode({
      launchSource: rawSource ?? null,
      explicitMode: rawExplicitMode ?? null,
      hasChristmasLetter,
    });
    this.launchSource =
      rawSource ?? (this.gameMode === 'story' ? 'letter' : 'minigames_panel');
    this.storyTargetSectors = data?.storyTargetSectors ?? LANTERN_STORY_TARGET_SECTORS;

    this.selectedCharacter = normalizePlayableCharacter(this.registry.get('selectedCharacter'));
    this.selectedVehicle = normalizeVehicleId(this.registry.get('selectedVehicle'));

    this.state = createLanternRouteState({
      mode: this.gameMode,
      storyTargetSectors: this.storyTargetSectors,
      maxLives: LANTERN_ROUTE_MAX_LIVES,
    });

    this.moodProgress = 0;
    this.autoMoodEnabled = true;
    this.lanternViews = [];
    this.starViews = [];
    this.isPointerTracing = false;
    this.isCelebratingSector = false;
    this.pulseClock = 0;
    this.cameraTrauma = 0;
    this.traumaClock = 0;
    this.escortReactionTimer = undefined;
    this.isTypingRankingName = false;
    this.isTransitioningOutro = false;
    this.finishInputReady = false;
    this.rankingFormDom = undefined;
    this.storyProgressFill = undefined;
  }

  public create(): void {
    this.cameras.main.setBackgroundColor('#050b1a');
    this.cameras.main.fadeIn(280, 5, 11, 26);

    ensurePatrolHazardTextures(this);
    ensureLanternSkyTextures(this);

    this.backdrop = new LanternSkyBackdrop(this);
    this.buildParticles();
    this.buildEscortCharacter();
    this.buildSkyGraphicsLayers();
    this.buildShootingStar();
    this.buildTopHud();
    this.buildSectorBanner();
    this.buildBottomControlBar();
    this.bindControls();

    this.rebuildSectorViews(this.state.activeSector, false);
    this.updateSkyMood(0);

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.cleanupSceneResources();
    });
  }

  /** Construye emisores de nieve nocturna, chispas estelares y destellos cálidos de farol. */
  private buildParticles(): void {
    const { width } = this.scale;

    this.snowEmitter = this.add
      .particles(0, 0, ATLAS_KEYS.ENTITIES, {
        frame: 'fx_snowflake',
        x: { min: -40, max: width + 40 },
        y: -16,
        lifespan: 8200,
        speedY: { min: 18, max: 46 },
        speedX: { min: -20, max: 12 },
        scale: { start: 0.24, end: 0.08 },
        alpha: { start: 0.65, end: 0.1 },
        frequency: 118,
        quantity: 1,
      })
      .setDepth(35);

    this.starSparkEmitter = this.add
      .particles(0, 0, PATROL_HAZARD_TEXTURE_KEYS.STAR_SPARK, {
        emitting: false,
        lifespan: { min: 420, max: 820 },
        speed: { min: 55, max: 210 },
        angle: { min: 0, max: 360 },
        scale: { start: 0.9, end: 0.05 },
        alpha: { start: 1, end: 0 },
        rotate: { min: 0, max: 360 },
        blendMode: Phaser.BlendModes.ADD,
      })
      .setDepth(42);

    this.warmSparkEmitter = this.add
      .particles(0, 0, PATROL_HAZARD_TEXTURE_KEYS.STAR_SPARK, {
        emitting: false,
        lifespan: { min: 380, max: 720 },
        speedY: { min: -160, max: -55 },
        speedX: { min: -65, max: 65 },
        scale: { start: 0.85, end: 0.1 },
        alpha: { start: 1, end: 0 },
        tint: [0xffd54f, 0xffab40, 0xfff5c2],
        blendMode: Phaser.BlendModes.ADD,
      })
      .setDepth(42);
  }

  /** Coloca a Sargento Bravo o Sargento Victoria sobre el sendero nevado para guiar la ruta. */
  private buildEscortCharacter(): void {
    const spec = CHARACTER_SPECS[this.selectedCharacter];
    const escortY = ESCORT_BOOTS_Y - spec.feetY * ESCORT_SCALE;
    this.escort = new TacticalCharacter(this, 134, escortY, {
      characterId: this.selectedCharacter,
      facing: 'right',
      gesture: 'tablet',
      expression: 'happy',
      visualMode: 'auto',
      moveSpeed: 230,
    });
    this.escort.setScale(ESCORT_SCALE).setDepth(30);
  }

  /** Crea las capas de gráficos vectoriales para haces de farol, guías y líneas de constelación. */
  private buildSkyGraphicsLayers(): void {
    this.beamsGraphics = this.add.graphics().setDepth(18);
    this.guideLinesGraphics = this.add.graphics().setDepth(20);
    this.tracedLinesGraphics = this.add.graphics().setDepth(22);
    this.liveTraceGraphics = this.add.graphics().setDepth(24);
  }

  /** Crea la estrella fugaz reciclable que cruza periódicamente el cielo con bono de puntos y tiempo. */
  private buildShootingStar(): void {
    const container = this.add.container(-160, 180).setDepth(32).setVisible(false);
    const glow = this.add
      .image(34, 0, ATLAS_KEYS.ENTITIES, 'fx_glow_warm')
      .setScale(1.25)
      .setAlpha(0.75)
      .setBlendMode(Phaser.BlendModes.ADD);
    const sprite = this.add
      .image(0, 0, LANTERN_SKY_TEXTURE_KEYS.SHOOTING_STAR)
      .setOrigin(0.5);
    const badge = this.add
      .text(32, -26, '★ BONUS', {
        fontFamily: 'system-ui, sans-serif',
        fontSize: '11px',
        fontStyle: 'bold',
        color: '#ffe680',
        stroke: '#091326',
        strokeThickness: 4,
      })
      .setOrigin(0.5);
    const hitZone = this.add
      .zone(14, 0, 154, 72)
      .setInteractive({ useHandCursor: true });

    hitZone.on('pointerdown', () => {
      this.handleShootingStarCatch();
    });

    container.add([glow, sprite, badge, hitZone]);

    this.shootingStar = {
      active: false,
      container,
      sprite,
      hitZone,
      vx: 0,
      vy: 0,
      spawnCooldownSec: 6.0,
    };
  }

  /** Construye el HUD táctico superior con salida, modalidad, vidas/progreso y clima nocturno. */
  private buildTopHud(): void {
    const { width } = this.scale;

    const topBar = this.add.graphics().setDepth(50);
    topBar.fillStyle(0x071224, 0.9);
    topBar.fillRect(0, 0, width, 64);
    topBar.lineStyle(2.5, 0x6ea8fe, 0.85);
    topBar.lineBetween(0, 64, width, 64);

    const exitLabel =
      this.launchSource === 'showroom'
        ? '← Showroom [ESC]'
        : this.launchSource === 'minigames_panel'
          ? '← Panel [ESC]'
          : '← Kiosco [ESC]';
    new TacticalButton(this, 96, 32, {
      label: exitLabel,
      width: 164,
      height: 36,
      accentColor: 0x3b6e8c,
      fontSize: '12px',
      onClick: () => this.exitScene(),
    }).setDepth(54);

    // Pastilla de modalidad
    const modePill = this.add.graphics().setDepth(52);
    const isStory = this.state.modeRules.mode === 'story';
    modePill.fillStyle(isStory ? 0x1e5c4c : 0x7c2030, 0.96);
    modePill.fillRoundedRect(190, 16, 174, 32, 10);
    modePill.lineStyle(1.8, isStory ? 0x5eead4 : 0xffd54f, 0.95);
    modePill.strokeRoundedRect(190, 16, 174, 32, 10);

    this.add
      .text(277, 32, isStory ? 'MODO HISTORIA' : 'MODO MINIJUEGO', {
        fontFamily: 'system-ui, sans-serif',
        fontSize: '12px',
        fontStyle: 'bold',
        color: isStory ? '#d2fff3' : '#ffe680',
      })
      .setOrigin(0.5)
      .setDepth(54);

    // Telemetría central
    this.hudStatusText = this.add
      .text(640, 21, '', {
        fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
        fontSize: '14px',
        fontStyle: 'bold',
        color: '#e8f5ff',
      })
      .setOrigin(0.5)
      .setDepth(54);

    if (this.state.modeRules.hasLifeLimit) {
      this.hudLivesText = this.add
        .text(640, 46, '', {
          fontFamily: 'system-ui, sans-serif',
          fontSize: '16px',
          fontStyle: 'bold',
          color: '#ff6b81',
        })
        .setOrigin(0.5)
        .setDepth(54);
      this.refreshLivesHud(false);
    } else {
      // Barra de avance hacia el Polo Norte en Modo Historia
      const track = this.add.graphics().setDepth(52);
      track.fillStyle(0x0c1b30, 1);
      track.fillRoundedRect(490, 41, 300, 12, 6);
      track.lineStyle(1.5, 0x5eead4, 0.85);
      track.strokeRoundedRect(490, 41, 300, 12, 6);

      this.storyProgressFill = this.add.graphics().setDepth(53);
      this.hudLivesText = this.add
        .text(808, 46, '', {
          fontFamily: 'system-ui, sans-serif',
          fontSize: '12px',
          fontStyle: 'bold',
          color: '#9ef0ff',
        })
        .setOrigin(0, 0.5)
        .setDepth(54);
      this.refreshStoryProgressHud();
    }

    // Etiqueta derecha de cielo nocturno
    this.hudMoodText = this.add
      .text(width - 20, 22, '', {
        fontFamily: 'system-ui, sans-serif',
        fontSize: '12px',
        fontStyle: 'bold',
        color: '#a8d1ff',
      })
      .setOrigin(1, 0.5)
      .setDepth(54);

    this.add
      .text(width - 20, 44, 'Pulsa [C] para cambiar cielo nocturno', {
        fontFamily: 'system-ui, sans-serif',
        fontSize: '11px',
        color: '#7da5cc',
      })
      .setOrigin(1, 0.5)
      .setDepth(54);
  }

  /** Construye el encabezado central del sector activo con instrucciones claras y barra de tiempo. */
  private buildSectorBanner(): void {
    const cx = this.scale.width / 2;
    const bannerW = 752;
    const bannerH = 54;
    const bx = cx - bannerW / 2;
    const by = 74;

    const frame = this.add.graphics().setDepth(44);
    frame.fillStyle(0x0a172b, 0.88);
    frame.fillRoundedRect(bx, by, bannerW, bannerH, 14);
    frame.lineStyle(2, 0x6ea8fe, 0.85);
    frame.strokeRoundedRect(bx, by, bannerW, bannerH, 14);

    // Carril de la barra de tiempo al pie de la cinta
    frame.fillStyle(0x050c17, 1);
    frame.fillRoundedRect(bx + 16, by + bannerH - 11, bannerW - 32, 6, 3);

    this.sectorTimerFill = this.add.graphics().setDepth(46);

    this.sectorTitleText = this.add
      .text(cx, by + 15, '', {
        fontFamily: 'system-ui, -apple-system, Segoe UI, sans-serif',
        fontSize: '16px',
        fontStyle: 'bold',
        color: '#ffe680',
      })
      .setOrigin(0.5)
      .setDepth(46);

    this.sectorSubText = this.add
      .text(cx, by + 34, '', {
        fontFamily: 'system-ui, sans-serif',
        fontSize: '12px',
        fontStyle: 'bold',
        color: '#c8e4ff',
      })
      .setOrigin(0.5)
      .setDepth(46);

    this.sectorGoldenBadge = this.add
      .text(bx + bannerW - 18, by + 16, '★ DORADA x2 ★', {
        fontFamily: 'system-ui, sans-serif',
        fontSize: '12px',
        fontStyle: 'bold',
        color: '#ffe066',
        backgroundColor: '#5c3b07',
        padding: { x: 8, y: 3 },
      })
      .setOrigin(1, 0.5)
      .setDepth(47)
      .setVisible(false);
  }

  /** Construye la franja inferior de controles accesibles para ratón, táctil y teclado. */
  private buildBottomControlBar(): void {
    const { width, height } = this.scale;
    const bar = this.add.graphics().setDepth(48);
    bar.fillStyle(0x060f1e, 0.86);
    bar.fillRect(0, height - 36, width, 36);
    bar.lineStyle(1.5, 0x36577d, 0.8);
    bar.lineBetween(0, height - 36, width, height - 36);

    this.add
      .text(
        width / 2,
        height - 18,
        'CLIC O ARRASTRA sobre Faroles (1–4) y Estrellas en orden (1→N)  •  TECLADO: [1–6] activar nodo  •  [ESPACIO] atrapar estrella fugaz',
        {
          fontFamily: 'system-ui, sans-serif',
          fontSize: '12px',
          fontStyle: 'bold',
          color: '#bfdcf5',
        }
      )
      .setOrigin(0.5)
      .setDepth(50);
  }

  /** Registra controles de puntero (trazo continuo) y atajos de teclado para kiosco. */
  private bindControls(): void {
    this.input.on('pointermove', (pointer: Phaser.Input.Pointer) => {
      this.pointerX = pointer.x;
      this.pointerY = pointer.y;
      if (this.isPointerTracing) {
        this.drawLiveTraceBeam();
      }
    });

    this.input.on('pointerup', () => {
      this.isPointerTracing = false;
      this.liveTraceGraphics.clear();
    });

    const kb = this.input.keyboard;
    if (!kb) return;

    const digitKeys = ['ONE', 'TWO', 'THREE', 'FOUR', 'FIVE', 'SIX'] as const;
    digitKeys.forEach((keyName, idx) => {
      kb.on(`keydown-${keyName}`, () => {
        if (this.isTypingRankingName) return;
        this.handleNumericShortcut(idx);
      });
    });

    kb.on('keydown-SPACE', () => {
      if (this.isTypingRankingName) return;
      if (this.shootingStar.active) {
        this.handleShootingStarCatch();
      }
    });

    kb.on('keydown-C', () => {
      if (this.isTypingRankingName) return;
      this.cycleManualSkyMood();
    });

    kb.on('keydown-R', () => {
      if (this.isTypingRankingName) return;
      if (this.state.finished && this.finishInputReady && this.state.modeRules.rankingEnabled) {
        this.restartCurrentMode();
      }
    });

    kb.on('keydown-ESC', () => {
      if (this.isTypingRankingName) return;
      this.exitScene();
    });
  }

  /** Atajo numérico `[1..6]`: enciende el farol correspondiente o traza la estrella numerada. */
  private handleNumericShortcut(index: number): void {
    if (this.state.finished || this.isCelebratingSector) return;
    if (this.state.activeSector.phase === 'lanterns') {
      this.handleLanternInteraction(index);
    } else {
      this.handleStarInteraction(index, false);
    }
  }

  /** Destruye vistas previas del sector y construye los faroles y estrellas del nuevo sector. */
  private rebuildSectorViews(sector: LanternSectorChallenge, animateEntrance: boolean): void {
    for (const lv of this.lanternViews) {
      lv.container.destroy(true);
    }
    for (const sv of this.starViews) {
      sv.container.destroy(true);
    }
    this.lanternViews = [];
    this.starViews = [];
    this.isPointerTracing = false;
    this.liveTraceGraphics.clear();

    // 1. Crea faroles sobre el sendero nevado
    for (const lantern of sector.lanterns) {
      const lx = Phaser.Math.Linear(TRAIL_LANTERN_LEFT, TRAIL_LANTERN_RIGHT, lantern.pathRatio);
      const ly = TRAIL_LANTERN_Y;
      const container = this.add.container(lx, ly).setDepth(26);

      const snowPool = this.add.ellipse(0, 52, 112, 26, 0xffd54f, 0.05);
      const glow = this.add
        .image(0, -18, ATLAS_KEYS.ENTITIES, 'fx_glow_warm')
        .setScale(0.6)
        .setAlpha(0.14)
        .setBlendMode(Phaser.BlendModes.ADD);
      const sprite = this.add
        .image(0, 0, LANTERN_SKY_TEXTURE_KEYS.LANTERN_UNLIT)
        .setOrigin(0.5);
      const ring = this.add.graphics();

      const hotkeyBg = this.add.graphics();
      hotkeyBg.fillStyle(0x0b1a2e, 0.95);
      hotkeyBg.fillRoundedRect(-18, 48, 36, 22, 7);
      hotkeyBg.lineStyle(2, 0xffd54f, 0.95);
      hotkeyBg.strokeRoundedRect(-18, 48, 36, 22, 7);

      const hotkeyText = this.add
        .text(0, 59, lantern.hotkeyLabel, {
          fontFamily: 'system-ui, sans-serif',
          fontSize: '12px',
          fontStyle: 'bold',
          color: '#ffe680',
        })
        .setOrigin(0.5);

      const hitZone = this.add
        .zone(0, -2, 102, 146)
        .setInteractive({ useHandCursor: true });

      const idx = lantern.index;
      hitZone.on('pointerdown', () => this.handleLanternInteraction(idx));
      hitZone.on('pointerover', (pointer: Phaser.Input.Pointer) => {
        if (pointer.isDown) {
          this.handleLanternInteraction(idx);
        } else if (!this.state.activeSector.lanterns[idx]?.lit) {
          sprite.setScale(1.08);
        }
      });
      hitZone.on('pointerout', () => {
        sprite.setScale(1);
      });

      container.add([snowPool, glow, ring, sprite, hotkeyBg, hotkeyText, hitZone]);

      if (animateEntrance) {
        container.setAlpha(0);
        container.setY(ly + 16);
        this.tweens.add({
          targets: container,
          alpha: 1,
          y: ly,
          duration: 280,
          delay: idx * 55,
          ease: 'Back.easeOut',
        });
      }

      this.lanternViews.push({
        index: idx,
        x: lx,
        y: ly,
        container,
        snowPool,
        glow,
        sprite,
        ring,
        hotkeyBg,
        hotkeyText,
        hitZone,
      });
    }

    // 2. Crea nodos de estrellas de la constelación en el cielo
    for (const star of sector.stars) {
      const sx = SKY_LEFT + star.nx * SKY_WIDTH;
      const sy = SKY_TOP + star.ny * SKY_HEIGHT;
      const container = this.add.container(sx, sy).setDepth(28);

      const halo = this.add
        .image(
          0,
          0,
          sector.isGolden ? ATLAS_KEYS.ENTITIES : LANTERN_SKY_TEXTURE_KEYS.HALO_CYAN,
          sector.isGolden ? 'fx_glow_warm' : undefined
        )
        .setScale(0.75)
        .setAlpha(0.2)
        .setBlendMode(Phaser.BlendModes.ADD);
      const ring = this.add.graphics();
      const sprite = this.add.image(0, 0, LANTERN_SKY_TEXTURE_KEYS.STAR_DIM).setOrigin(0.5);

      const badgeBg = this.add.graphics();
      const badgeText = this.add
        .text(19, 19, String(star.orderNumber), {
          fontFamily: 'system-ui, sans-serif',
          fontSize: '13px',
          fontStyle: 'bold',
          color: '#e8f4ff',
        })
        .setOrigin(0.5);

      const hitZone = this.add
        .zone(0, 0, 82, 82)
        .setInteractive({ useHandCursor: true });

      const idx = star.index;
      hitZone.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
        this.pointerX = pointer.x;
        this.pointerY = pointer.y;
        this.handleStarInteraction(idx, false);
      });
      hitZone.on('pointerover', (pointer: Phaser.Input.Pointer) => {
        if (pointer.isDown) {
          this.pointerX = pointer.x;
          this.pointerY = pointer.y;
          this.handleStarInteraction(idx, true);
        }
      });

      container.add([halo, ring, sprite, badgeBg, badgeText, hitZone]);

      if (animateEntrance) {
        container.setAlpha(0);
        container.setScale(0.6);
        this.tweens.add({
          targets: container,
          alpha: 1,
          scale: 1,
          duration: 300,
          delay: 60 + idx * 45,
          ease: 'Back.easeOut',
        });
      }

      this.starViews.push({
        index: idx,
        x: sx,
        y: sy,
        container,
        halo,
        ring,
        sprite,
        badgeBg,
        badgeText,
        hitZone,
      });
    }

    this.refreshSectorVisuals();
    this.drawSectorTimerBar();
  }

  /** Procesa el encendido de un farol del sendero y guía al personaje hacia su posición. */
  private handleLanternInteraction(lanternIndex: number): void {
    if (this.state.finished || this.isCelebratingSector) return;
    const outcome = igniteTrailLantern(this.state, lanternIndex);
    if (outcome.status !== 'lit') return;

    const view = this.lanternViews[lanternIndex];
    if (view) {
      view.sprite.setTexture(LANTERN_SKY_TEXTURE_KEYS.LANTERN_LIT);
      this.tweens.killTweensOf(view.sprite);
      view.sprite.setScale(1.24, 0.84);
      this.tweens.add({
        targets: view.sprite,
        scaleX: 1,
        scaleY: 1,
        duration: 220,
        ease: 'Back.easeOut',
      });

      this.warmSparkEmitter.explode(16, view.x, view.y - 18);
      this.addCameraTrauma(0.12);

      // El personaje camina hacia el farol recién encendido
      const targetCharX = Phaser.Math.Clamp(view.x - 54, 110, 1160);
      this.escort.walkTo(targetCharX, this.escort.y, { run: false });

      if (outcome.pointsDelta > 0) {
        this.spawnFloatingCallout(view.x, view.y - 68, `+${outcome.pointsDelta}`, '#ffe680');
      } else {
        this.spawnFloatingCallout(view.x, view.y - 68, '¡FAROL ENCENDIDO!', '#ffe680');
      }
    }

    if (outcome.allLanternsLit) {
      this.triggerEscortReaction('salute', 'happy', 850);
      this.spawnFloatingCallout(
        640,
        142,
        `★ ¡TRAZA LA CONSTELACIÓN: ${this.state.activeSector.template.name.toUpperCase()}! ★`,
        '#7be0ff'
      );
      this.addCameraTrauma(0.18);
    }

    this.refreshSectorVisuals();
  }

  /**
   * Procesa la interacción sobre una estrella (clic directo o paso arrastrando el puntero).
   * Al arrastrar solo conecta la estrella esperada para nunca penalizar roces accidentales.
   */
  private handleStarInteraction(starIndex: number, fromDragOver: boolean): void {
    if (this.state.finished || this.isCelebratingSector) return;
    const sector = this.state.activeSector;
    if (sector.phase !== 'constellation') {
      if (!fromDragOver) {
        this.spawnFloatingCallout(
          640,
          496,
          '¡Primero enciende todos los faroles del sendero!',
          '#ffe082'
        );
      }
      return;
    }

    // Durante arrastre libre, ignora nodos que no sean el siguiente esperado
    if (fromDragOver && starIndex !== sector.nextStarIndex) {
      return;
    }

    const activeView = this.starViews[starIndex];
    const outcome = traceConstellationStar(this.state, starIndex);

    if (outcome.status === 'ignored') return;

    if (outcome.status === 'wrong_star') {
      this.isPointerTracing = false;
      this.liveTraceGraphics.clear();
      this.addCameraTrauma(0.24);
      this.triggerEscortReaction('wave', 'alert', 720);

      if (activeView) {
        this.tweens.killTweensOf(activeView.container);
        const baseX = activeView.x;
        this.tweens.add({
          targets: activeView.container,
          x: baseX + 8,
          duration: 55,
          yoyo: true,
          repeat: 2,
          onComplete: () => activeView.container.setX(baseX),
        });
        const penaltyLabel =
          outcome.pointsDelta < 0
            ? `¡SIGUE EL #${outcome.expectedStarIndex + 1}! ${outcome.pointsDelta} pts`
            : `¡SIGUE LA ESTRELLA #${outcome.expectedStarIndex + 1}!`;
        this.spawnFloatingCallout(activeView.x, activeView.y - 36, penaltyLabel, '#ff8594');
      }

      // Resalta con un pulso extra la estrella que sí toca conectar
      const expectedView = this.starViews[outcome.expectedStarIndex];
      if (expectedView) {
        this.starSparkEmitter.explode(8, expectedView.x, expectedView.y);
      }

      this.drawSectorTimerBar();
      return;
    }

    // Estrella conectada correctamente
    if (activeView) {
      this.tweens.killTweensOf(activeView.sprite);
      activeView.sprite.setScale(1.32);
      this.tweens.add({
        targets: activeView.sprite,
        scale: 1,
        duration: 210,
        ease: 'Back.easeOut',
      });
      this.starSparkEmitter.explode(14, activeView.x, activeView.y);
      this.addCameraTrauma(0.11);
    }

    if (!outcome.constellationCompleted) {
      this.isPointerTracing = true;
      if (activeView && outcome.pointsEarned > 0) {
        this.spawnFloatingCallout(
          activeView.x,
          activeView.y - 34,
          `+${outcome.pointsEarned}`,
          '#9ef0ff'
        );
      }
      this.refreshSectorVisuals();
      this.drawLiveTraceBeam();
      return;
    }

    // Constelación completada: celebra antes de pasar al siguiente sector o cerrar el modo historia
    this.isPointerTracing = false;
    this.liveTraceGraphics.clear();
    this.celebrateCompletedConstellation(outcome);
  }

  /** Celebra la constelación iluminada, avanza el paralaje del sendero y carga el siguiente sector. */
  private celebrateCompletedConstellation(outcome: ReturnType<typeof traceConstellationStar>): void {
    this.isCelebratingSector = true;
    this.addCameraTrauma(outcome.isGolden ? 0.34 : 0.24);
    this.triggerEscortReaction(outcome.isGolden ? 'jump' : 'thumbsup', 'happy', 920);

    // Ilumina visualmente todas las estrellas actuales y traza la figura completa (con cierre decorativo)
    for (const sv of this.starViews) {
      sv.sprite.setTexture(
        outcome.isGolden ? LANTERN_SKY_TEXTURE_KEYS.STAR_GOLDEN : LANTERN_SKY_TEXTURE_KEYS.STAR_LIT
      );
      sv.halo.setAlpha(0.88).setScale(1.3);
      sv.ring.clear();
      this.starSparkEmitter.explode(14, sv.x, sv.y);
    }
    this.drawCompletedConstellationFlourish(outcome.isGolden);

    const tags: string[] = [];
    if (outcome.isGolden) tags.push('DORADA x2');
    if (outcome.isSwift) tags.push('DESTELLO RÁPIDO');
    if (outcome.isPerfect) tags.push(`RACHA x${outcome.multiplier}`);

    const mainTitle = outcome.completedTemplateName
      ? `★ ¡${outcome.completedTemplateName.toUpperCase()} ILUMINADA! ★`
      : '★ ¡CONSTELACIÓN ILUMINADA! ★';
    const scoreSuffix =
      outcome.pointsEarned > 0 ? `  +${outcome.pointsEarned} pts` : '  ¡SENDERO GUIADO!';
    this.spawnFloatingCallout(640, 224, `${mainTitle}${scoreSuffix}`, '#ffe680');

    if (tags.length > 0 && !this.state.modeRules.tracksTimeOnly) {
      this.spawnFloatingCallout(640, 260, tags.join('  •  '), '#7be0ff');
    }

    if (outcome.waveAdvanced && !outcome.goalReached) {
      this.spawnFloatingCallout(
        640,
        180,
        `▲ OLEADA ${outcome.newWave} — ¡NUEVAS CONSTELACIONES! ▲`,
        '#8affc1'
      );
    }

    this.refreshStoryProgressHud();
    this.backdrop.triggerTrailAdvance(260);

    if (outcome.goalReached) {
      this.time.delayedCall(920, () => {
        if (!this.scene.isActive()) return;
        this.finishLanternRoute('goal_reached');
      });
      return;
    }

    this.time.delayedCall(920, () => {
      if (!this.scene.isActive()) return;
      this.isCelebratingSector = false;
      this.rebuildSectorViews(this.state.activeSector, true);
    });
  }

  /** Dibuja las líneas radiantes de una constelación recién terminada (incluyendo arista de cierre). */
  private drawCompletedConstellationFlourish(isGolden: boolean): void {
    const g = this.tracedLinesGraphics;
    g.clear();
    const outerColor = isGolden ? 0xffd54f : 0x5eead4;
    const innerColor = isGolden ? 0xfff8cc : 0xffffff;

    const drawSegment = (a: StarNodeView, b: StarNodeView): void => {
      g.lineStyle(11, outerColor, 0.32);
      g.lineBetween(a.x, a.y, b.x, b.y);
      g.lineStyle(4, innerColor, 0.98);
      g.lineBetween(a.x, a.y, b.x, b.y);
    };

    for (let i = 0; i < this.starViews.length - 1; i++) {
      drawSegment(this.starViews[i], this.starViews[i + 1]);
    }
    if (this.starViews.length >= 3) {
      // Cierra el contorno cuando las estrellas forman una figura cerrada natural
      const first = this.starViews[0];
      const last = this.starViews[this.starViews.length - 1];
      const dist = Phaser.Math.Distance.Between(first.x, first.y, last.x, last.y);
      if (dist < 420) {
        drawSegment(last, first);
      }
    }
  }

  /** Procesa la captura de la estrella fugaz en vuelo. */
  private handleShootingStarCatch(): void {
    if (!this.shootingStar.active || this.state.finished) return;
    const x = this.shootingStar.container.x;
    const y = this.shootingStar.container.y;

    this.shootingStar.active = false;
    this.shootingStar.container.setVisible(false);

    const bonus = collectShootingStarBonus(this.state);
    if (!bonus.collected) return;

    this.starSparkEmitter.explode(24, x, y);
    this.addCameraTrauma(0.18);
    this.triggerEscortReaction('thumbsup', 'happy', 680);

    const msgParts: string[] = ['★ ¡ESTRELLA FUGAZ!'];
    if (bonus.pointsEarned > 0) msgParts.push(`+${bonus.pointsEarned} pts`);
    if (bonus.timeRestoredSec > 0) msgParts.push(`+${bonus.timeRestoredSec.toFixed(1)}s`);
    this.spawnFloatingCallout(Phaser.Math.Clamp(x, 180, 1100), Math.max(135, y - 20), msgParts.join('  '), '#ffe680');
    this.drawSectorTimerBar();
  }

  /** Sincroniza faroles, estrellas, líneas de constelación, haces de luz y cinta superior. */
  private refreshSectorVisuals(): void {
    const sector = this.state.activeSector;
    const isLanternPhase = sector.phase === 'lanterns';

    // 1. Cinta superior del sector
    const litLanterns = sector.lanterns.filter((l) => l.lit).length;
    if (isLanternPhase) {
      this.sectorTitleText.setText(
        `PASO 1 • ENCIENDE LOS FAROLES DEL SENDERO (${litLanterns}/${sector.lanterns.length})`
      );
      this.sectorSubText.setText(
        `Próxima constelación: ${sector.template.name} — Haz clic o pulsa [1–${sector.lanterns.length}] en cada farol`
      );
    } else {
      this.sectorTitleText.setText(
        `PASO 2 • TRAZA: ${sector.template.name.toUpperCase()} (${sector.nextStarIndex}/${sector.stars.length})`
      );
      this.sectorSubText.setText(
        `${sector.template.subtitle}  •  Conecta la estrella #${Math.min(sector.stars.length, sector.nextStarIndex + 1)}`
      );
    }
    this.sectorGoldenBadge.setVisible(sector.isGolden);

    // 2. Faroles del sendero y haces de luz hacia el cielo
    this.beamsGraphics.clear();
    for (const lv of this.lanternViews) {
      const model = sector.lanterns[lv.index];
      if (!model) continue;

      lv.sprite.setTexture(
        model.lit ? LANTERN_SKY_TEXTURE_KEYS.LANTERN_LIT : LANTERN_SKY_TEXTURE_KEYS.LANTERN_UNLIT
      );
      lv.snowPool.setAlpha(model.lit ? 0.34 : 0.06);
      lv.glow.setAlpha(model.lit ? 0.85 : 0.14).setScale(model.lit ? 1.55 : 0.6);
      lv.hotkeyBg.setAlpha(model.lit ? 0.35 : 1);
      lv.hotkeyText.setAlpha(model.lit ? 0.45 : 1);

      if (model.lit) {
        // Haz luminoso ascendente conectando la luz del farol con el cielo de constelaciones
        this.beamsGraphics.fillStyle(sector.isGolden ? 0xffd54f : 0xffe680, 0.08);
        this.beamsGraphics.fillTriangle(lv.x - 14, lv.y - 36, lv.x + 14, lv.y - 36, lv.x, 152);
        this.beamsGraphics.lineStyle(2, 0xffe680, 0.2);
        this.beamsGraphics.lineBetween(lv.x, lv.y - 38, lv.x, 175);
      }
    }

    // 3. Guías punteadas y segmentos trazados de la constelación
    this.guideLinesGraphics.clear();
    const guideAlpha = isLanternPhase ? 0.2 : 0.44;
    const guideColor = sector.isGolden ? 0xffd54f : 0x9ec5ff;
    for (let i = 0; i < this.starViews.length - 1; i++) {
      this.drawDashedLine(
        this.guideLinesGraphics,
        this.starViews[i].x,
        this.starViews[i].y,
        this.starViews[i + 1].x,
        this.starViews[i + 1].y,
        guideColor,
        guideAlpha
      );
    }
    if (sector.template.decorativeClosingEdge) {
      const [aIdx, bIdx] = sector.template.decorativeClosingEdge;
      const a = this.starViews[aIdx];
      const b = this.starViews[bIdx];
      if (a && b) {
        this.drawDashedLine(
          this.guideLinesGraphics,
          a.x,
          a.y,
          b.x,
          b.y,
          guideColor,
          guideAlpha * 0.55
        );
      }
    }

    this.tracedLinesGraphics.clear();
    const outerColor = sector.isGolden ? 0xffd54f : 0x5eead4;
    const innerColor = sector.isGolden ? 0xfff8cc : 0xffffff;
    for (let i = 0; i < sector.nextStarIndex - 1; i++) {
      const a = this.starViews[i];
      const b = this.starViews[i + 1];
      if (!a || !b) continue;
      this.tracedLinesGraphics.lineStyle(10, outerColor, 0.28);
      this.tracedLinesGraphics.lineBetween(a.x, a.y, b.x, b.y);
      this.tracedLinesGraphics.lineStyle(3.5, innerColor, 0.96);
      this.tracedLinesGraphics.lineBetween(a.x, a.y, b.x, b.y);
    }

    // 4. Apariencia de cada nodo de estrella
    for (const sv of this.starViews) {
      const model = sector.stars[sv.index];
      if (!model) continue;

      const isTarget = !isLanternPhase && sv.index === sector.nextStarIndex;
      if (model.lit) {
        sv.sprite.setTexture(
          sector.isGolden ? LANTERN_SKY_TEXTURE_KEYS.STAR_GOLDEN : LANTERN_SKY_TEXTURE_KEYS.STAR_LIT
        );
        sv.halo.setAlpha(0.72).setScale(1.1);
      } else if (isTarget) {
        sv.sprite.setTexture(LANTERN_SKY_TEXTURE_KEYS.STAR_TARGET);
        sv.halo.setAlpha(0.86).setScale(1.22);
      } else {
        sv.sprite.setTexture(LANTERN_SKY_TEXTURE_KEYS.STAR_DIM);
        sv.halo.setAlpha(isLanternPhase ? 0.14 : 0.28).setScale(0.75);
      }

      sv.sprite.setAlpha(isLanternPhase ? 0.56 : 1);

      // Pastilla numérica clara
      sv.badgeBg.clear();
      const fill = model.lit ? 0x1e6f63 : isTarget ? 0xffd54f : 0x0f223b;
      const stroke = model.lit ? 0x7be0ff : isTarget ? 0xfff7c2 : 0x5b82b0;
      sv.badgeBg.fillStyle(fill, isLanternPhase ? 0.6 : 0.96);
      sv.badgeBg.fillCircle(19, 19, 12);
      sv.badgeBg.lineStyle(2, stroke, 1);
      sv.badgeBg.strokeCircle(19, 19, 12);

      sv.badgeText.setColor(isTarget ? '#0c1829' : '#f2f9ff').setAlpha(isLanternPhase ? 0.65 : 1);
    }
  }

  /** Dibuja una línea guía punteada entre dos puntos celestes. */
  private drawDashedLine(
    g: Phaser.GameObjects.Graphics,
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    color: number,
    alpha: number
  ): void {
    const dist = Phaser.Math.Distance.Between(x1, y1, x2, y2);
    if (dist < 4) return;
    const dashLen = 10;
    const gapLen = 8;
    const step = dashLen + gapLen;
    const dx = (x2 - x1) / dist;
    const dy = (y2 - y1) / dist;

    g.lineStyle(2.2, color, alpha);
    for (let d = 16; d < dist - 16; d += step) {
      const end = Math.min(d + dashLen, dist - 16);
      g.lineBetween(x1 + dx * d, y1 + dy * d, x1 + dx * end, y1 + dy * end);
    }
  }

  /** Dibuja la estela viva desde la última estrella conectada hasta la posición actual del puntero. */
  private drawLiveTraceBeam(): void {
    this.liveTraceGraphics.clear();
    if (
      !this.isPointerTracing ||
      this.isCelebratingSector ||
      this.state.finished ||
      this.state.activeSector.phase !== 'constellation'
    ) {
      return;
    }

    const lastIdx = this.state.activeSector.nextStarIndex - 1;
    const anchor = this.starViews[lastIdx];
    if (!anchor) return;

    const color = this.state.activeSector.isGolden ? 0xffd54f : 0x7be0ff;
    this.liveTraceGraphics.lineStyle(8, color, 0.24);
    this.liveTraceGraphics.lineBetween(anchor.x, anchor.y, this.pointerX, this.pointerY);
    this.liveTraceGraphics.lineStyle(2.8, 0xffffff, 0.85);
    this.liveTraceGraphics.lineBetween(anchor.x, anchor.y, this.pointerX, this.pointerY);
  }

  /** Redibuja la barra de tiempo restante del sector activo. */
  private drawSectorTimerBar(): void {
    const cx = this.scale.width / 2;
    const bannerW = 752;
    const bx = cx - bannerW / 2 + 16;
    const by = 74 + 54 - 11;
    const maxW = bannerW - 32;

    const sector = this.state.activeSector;
    const ratio = Phaser.Math.Clamp(
      sector.timeLimitSec > 0 ? sector.timeRemainingSec / sector.timeLimitSec : 0,
      0,
      1
    );

    const color = !this.state.modeRules.hasLifeLimit
      ? 0x5eead4
      : ratio > 0.45
        ? 0x45d4a0
        : ratio > 0.22
          ? 0xf2c14e
          : 0xff6b7a;

    this.sectorTimerFill.clear();
    this.sectorTimerFill.fillStyle(color, 1);
    this.sectorTimerFill.fillRoundedRect(bx, by, Math.max(4, maxW * ratio), 6, 3);
  }

  /** Actualiza los corazones de vidas en Modo Minijuego. */
  private refreshLivesHud(pulseLoss: boolean): void {
    if (!this.state.modeRules.hasLifeLimit) return;
    const hearts = formatLivesHearts(this.state.lives, this.state.maxLives);
    const mult = computeLanternComboMultiplier(this.state.combo);
    this.hudLivesText.setText(`${hearts}   •   MULTIPLICADOR x${mult}`);

    if (pulseLoss) {
      this.tweens.killTweensOf(this.hudLivesText);
      this.hudLivesText.setScale(1.28);
      this.tweens.add({
        targets: this.hudLivesText,
        scale: 1,
        duration: 240,
        ease: 'Back.easeOut',
      });
    }
  }

  /** Actualiza la barra de avance de constelaciones en Modo Historia. */
  private refreshStoryProgressHud(): void {
    if (!this.storyProgressFill || this.state.modeRules.targetSectors === null) return;
    const progress = computeLanternStoryProgress(
      this.state.sectorsCompleted,
      this.state.modeRules.targetSectors
    );
    this.storyProgressFill.clear();
    this.storyProgressFill.fillStyle(0x5eead4, 1);
    this.storyProgressFill.fillRoundedRect(492, 43, Math.max(6, 296 * progress), 8, 4);
    this.hudLivesText.setText(
      `${this.state.sectorsCompleted}/${this.state.modeRules.targetSectors}`
    );
  }

  /** Activa un gesto expresivo breve de Bravo o Victoria y regresa a pose de guía. */
  private triggerEscortReaction(
    gesture: CharacterGesture,
    expression: CharacterExpression,
    durationMs: number
  ): void {
    this.escortReactionTimer?.remove(false);
    this.escort.setGesture(gesture);
    this.escort.setExpression(expression);

    this.escortReactionTimer = this.time.delayedCall(durationMs, () => {
      if (!this.scene.isActive() || this.state.finished) return;
      this.escort.setGesture('tablet');
      this.escort.setExpression('happy');
    });
  }

  /** Gestiona el vuelo y aparición periódica de la estrella fugaz de bonificación. */
  private updateShootingStar(dt: number): void {
    if (this.state.finished) {
      this.shootingStar.active = false;
      this.shootingStar.container.setVisible(false);
      return;
    }

    if (this.shootingStar.active) {
      this.shootingStar.container.x += this.shootingStar.vx * dt;
      this.shootingStar.container.y += this.shootingStar.vy * dt;

      if (Math.random() < 0.35) {
        this.starSparkEmitter.emitParticleAt(
          this.shootingStar.container.x - 28,
          this.shootingStar.container.y,
          1
        );
      }

      if (this.shootingStar.container.x > this.scale.width + 160) {
        this.shootingStar.active = false;
        this.shootingStar.container.setVisible(false);
      }
      return;
    }

    this.shootingStar.spawnCooldownSec -= dt;
    if (this.shootingStar.spawnCooldownSec <= 0) {
      const profile = computeLanternWaveProfile(this.state.sectorsCompleted);
      this.shootingStar.spawnCooldownSec = profile.shootingStarIntervalSec;
      this.shootingStar.active = true;
      this.shootingStar.container.setPosition(-120, Phaser.Math.Between(148, 250));
      this.shootingStar.vx = Phaser.Math.Between(290, 360);
      this.shootingStar.vy = Phaser.Math.Between(22, 54);
      this.shootingStar.container.setAngle(
        Phaser.Math.RadToDeg(Math.atan2(this.shootingStar.vy, this.shootingStar.vx))
      );
      this.shootingStar.container.setVisible(true);
    }
  }

  /** Anima los anillos pulsantes de los faroles pendientes y de la siguiente estrella objetivo. */
  private updateTargetPulses(dt: number): void {
    this.pulseClock += dt;
    const pulse = 0.5 + 0.5 * Math.sin(this.pulseClock * 5.2);
    const sector = this.state.activeSector;

    for (const lv of this.lanternViews) {
      lv.ring.clear();
      const model = sector.lanterns[lv.index];
      if (!model) continue;

      if (!model.lit && sector.phase === 'lanterns' && !this.isCelebratingSector) {
        lv.ring.lineStyle(3, 0xffe066, 0.38 + pulse * 0.52);
        lv.ring.strokeCircle(0, -14, 28 + pulse * 8);
      } else if (model.lit) {
        // Parpadeo cálido y natural de la llama del farol
        lv.glow.setAlpha(0.75 + Math.sin(this.pulseClock * 9 + lv.index * 1.7) * 0.14);
      }
    }

    for (const sv of this.starViews) {
      sv.ring.clear();
      if (this.isCelebratingSector) continue;
      if (sector.phase === 'constellation' && sv.index === sector.nextStarIndex) {
        const radius = 26 + pulse * 10;
        sv.ring.lineStyle(3.2, 0xffe066, 0.45 + pulse * 0.5);
        sv.ring.strokeCircle(0, 0, radius);
      }
    }
  }

  /** Cierra la partida por meta alcanzada (Historia) o sin vidas (Modo Minijuego). */
  private finishLanternRoute(reason: 'goal_reached' | 'out_of_lives'): void {
    this.isPointerTracing = false;
    this.liveTraceGraphics.clear();
    this.shootingStar.active = false;
    this.shootingStar.container.setVisible(false);

    if (reason === 'goal_reached') {
      this.escort.setGesture('salute');
      this.escort.setExpression('happy');
      this.starSparkEmitter.explode(34, 640, 240);
      this.starSparkEmitter.explode(26, 360, 210);
      this.starSparkEmitter.explode(26, 920, 210);

      this.spawnFloatingCallout(
        640,
        248,
        `¡SENDERO AL POLO NORTE ILUMINADO!  •  ${formatElapsedTime(this.state.elapsedSec)}`,
        '#ffe680'
      );

      this.escort.runTo(1380, this.escort.y);
      this.backdrop.triggerTrailAdvance(420);

      this.time.delayedCall(1580, () => {
        if (!this.scene.isActive()) return;
        this.transitionToOutroVideo();
      });
      return;
    }

    // Modo Minijuego sin vidas: abre panel de cierre con ranking oficial
    this.addCameraTrauma(0.4);
    this.spawnFloatingCallout(640, 250, 'SIN VIDAS — FIN DE LA RUTA ESTELAR', '#ff7b89');

    this.time.delayedCall(540, () => {
      if (!this.scene.isActive()) return;
      this.showMinigameSummaryOverlay();
      this.time.delayedCall(420, () => {
        if (this.scene.isActive()) this.finishInputReady = true;
      });
    });
  }

  /** Guarda el resumen del recorrido historia y avanza suavemente al video final y carta. */
  private transitionToOutroVideo(): void {
    if (this.isTransitioningOutro) return;
    this.isTransitioningOutro = true;

    const elapsedTimeLabel = formatElapsedTime(this.state.elapsedSec);
    const folio = createMissionFolio();
    this.registry.set('lastStoryRun', {
      minigameId: 'lanterns',
      elapsedTimeSec: this.state.elapsedSec,
      elapsedTimeLabel,
      sectorsCompleted: this.state.sectorsCompleted,
      perfectSectors: this.state.perfectSectors,
      folio,
      characterId: this.selectedCharacter,
      vehicleId: this.selectedVehicle,
    });

    this.cameras.main.fadeOut(400, 6, 10, 18);
    this.cameras.main.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, () => {
      this.scene.start(SCENE_KEYS.OUTRO_VIDEO, {
        elapsedTimeLabel,
        folio,
      });
    });
  }

  /** Presenta el panel modal de cierre para Modo Minijuego con envío de puntaje al ranking oficial. */
  private showMinigameSummaryOverlay(): void {
    const { width, height } = this.scale;
    const cx = width / 2;
    const cy = height / 2 + 10;
    const timeLabel = formatElapsedTime(this.state.elapsedSec);
    const folio = createMissionFolio();

    const overlay = this.add.container(0, 0).setDepth(80).setAlpha(0);
    const backdrop = this.add
      .rectangle(width / 2, height / 2, width, height, 0x050c19, 0.8)
      .setInteractive();
    overlay.add(backdrop);

    const cardW = 860;
    const cardH = 516;
    const cardBg = this.add.graphics();
    cardBg.fillStyle(0x0d1f36, 0.97);
    cardBg.fillRoundedRect(cx - cardW / 2, cy - cardH / 2, cardW, cardH, 20);
    cardBg.lineStyle(4, 0x6ea8fe, 1);
    cardBg.strokeRoundedRect(cx - cardW / 2, cy - cardH / 2, cardW, cardH, 20);
    cardBg.fillStyle(0x163863, 1);
    cardBg.fillRoundedRect(cx - cardW / 2 + 14, cy - cardH / 2 + 14, cardW - 28, 60, 12);
    overlay.add(cardBg);

    overlay.add(
      this.add
        .text(cx, cy - cardH / 2 + 44, '★  RUTA DE FAROLES Y CONSTELACIONES — RANKING  ★', {
          fontFamily: 'system-ui, sans-serif',
          fontSize: '23px',
          fontStyle: 'bold',
          color: '#ffe680',
        })
        .setOrigin(0.5)
    );

    const santaSprite = this.add
      .image(cx - 294, cy + 12, ATLAS_KEYS.ENTITIES, 'santa_full_front')
      .setScale(0.66);
    overlay.add(santaSprite);

    const charOption = getPlayableCharacterOption(this.selectedCharacter);
    overlay.add(
      this.add
        .text(
          cx - 154,
          cy - cardH / 2 + 92,
          `¡Iluminaste el cielo invernal, ${charOption.displayName}!\nRegistra tu puntaje de ${this.state.score} pts en el ranking oficial.`,
          {
            fontFamily: 'system-ui, sans-serif',
            fontSize: '17px',
            fontStyle: 'bold',
            color: '#eef7ff',
            lineSpacing: 5,
          }
        )
        .setOrigin(0, 0)
    );

    const statsTop = cy - cardH / 2 + 150;
    const statsH = 114;
    const statsBg = this.add.graphics();
    statsBg.fillStyle(0x071324, 0.92);
    statsBg.fillRoundedRect(cx - 154, statsTop, 548, statsH, 12);
    statsBg.lineStyle(2, 0x3b6388, 1);
    statsBg.strokeRoundedRect(cx - 154, statsTop, 548, statsH, 12);
    overlay.add(statsBg);

    const statsLines = [
      `PUNTAJE FINAL:    ${this.state.score} pts`,
      `CONSTELACIONES:   ${this.state.sectorsCompleted} trazadas  •  Oleada ${this.state.wave}  •  ${timeLabel}`,
      `RACHA / FUGACES:  Mejor racha ${this.state.bestCombo}  •  ${this.state.shootingStarsCaught} estrellas fugaces`,
      `FOLIO OFICIAL:    ${folio}`,
    ];
    overlay.add(
      this.add
        .text(cx - 136, statsTop + 12, statsLines.join('\n'), {
          fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
          fontSize: '14px',
          fontStyle: 'bold',
          color: '#9ef0ff',
          lineSpacing: 6,
        })
        .setOrigin(0, 0)
    );

    if (this.state.modeRules.rankingEnabled) {
      this.mountMinigameRankingWidget(cx + 120, statsTop + statsH + 64);
    }

    const btnY = cy + cardH / 2 - 44;
    const exitLabel =
      this.launchSource === 'showroom'
        ? '← Garage Showroom'
        : this.launchSource === 'minigames_panel'
          ? '← Panel Minijuegos'
          : '← Inicio Kiosco';
    const exitBtn = new TacticalButton(this, cx - 22, btnY, {
      label: exitLabel,
      width: 234,
      height: 44,
      accentColor: 0xd8a33a,
      active: false,
      onClick: () => this.exitScene(),
    });
    const replayBtn = new TacticalButton(this, cx + 230, btnY, {
      label: 'Volver a Jugar [R]',
      width: 210,
      height: 44,
      accentColor: 0x2fb36c,
      active: true,
      onClick: () => this.restartCurrentMode(),
    });
    overlay.add([exitBtn, replayBtn]);

    this.tweens.add({
      targets: overlay,
      alpha: 1,
      duration: 320,
      ease: 'Cubic.easeOut',
    });
  }

  /** Monta el widget DOM de envío de ranking (`juego: 'Ruta de Faroles y Constelaciones'`). */
  private mountMinigameRankingWidget(centerX: number, centerY: number): void {
    this.rankingFormDom?.destroy();
    const html = `
      <div style="width:548px;background:rgba(7,19,36,0.96);border:2px solid #f2c14e;border-radius:12px;padding:10px 12px;box-sizing:border-box;font-family:system-ui,sans-serif;color:#eef7ff;">
        <div style="display:flex;gap:8px;align-items:center;margin-bottom:6px;">
          <input id="ranking-name-input" type="text" maxlength="20" placeholder="Tu nombre para el ranking..."
            style="flex:1;padding:7px 10px;border-radius:8px;border:1.5px solid #6ea8fe;background:#0e2036;color:#ffffff;font-size:14px;font-weight:600;outline:none;" />
          <button id="ranking-save-btn" type="button"
            style="padding:8px 14px;border-radius:8px;border:none;background:#f2c14e;color:#102033;font-size:13px;font-weight:800;cursor:pointer;">
            ★ Guardar Ranking
          </button>
        </div>
        <div id="ranking-status" style="font-size:12px;color:#ffe680;font-weight:700;min-height:16px;margin-bottom:4px;"></div>
        <div id="ranking-top-list" style="font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:12px;color:#bde3ff;line-height:1.45;white-space:pre;">Cargando Top Ranking...</div>
      </div>
    `;
    const dom = this.add.dom(centerX, centerY).createFromHTML(html).setDepth(86);
    this.rankingFormDom = dom;

    const root = dom.node as HTMLElement;
    const input = root.querySelector<HTMLInputElement>('#ranking-name-input');
    const saveBtn = root.querySelector<HTMLButtonElement>('#ranking-save-btn');
    const statusEl = root.querySelector<HTMLElement>('#ranking-status');
    const listEl = root.querySelector<HTMLElement>('#ranking-top-list');

    const renderTop = (entries: readonly RankingEntry[]): void => {
      if (!listEl) return;
      if (entries.length === 0) {
        listEl.textContent = 'Sin puntajes aún — ¡sé el #1 del ranking!';
        return;
      }
      listEl.textContent = entries
        .slice(0, 4)
        .map(
          (e, i) =>
            `#${i + 1} ${e.nombre.slice(0, 14).padEnd(14, ' ')}  ${String(e.puntaje).padStart(5, ' ')} pts`
        )
        .join('\n');
    };

    void fetchRankingEntries().then((entries) => {
      if (this.scene.isActive()) renderTop(entries);
    });

    if (input) {
      input.addEventListener('focus', () => {
        this.isTypingRankingName = true;
      });
      input.addEventListener('blur', () => {
        this.isTypingRankingName = false;
      });
      input.addEventListener('keydown', (evt) => evt.stopPropagation());
      input.addEventListener('keyup', (evt) => evt.stopPropagation());
    }

    if (saveBtn && input && statusEl) {
      let saved = false;
      saveBtn.addEventListener('click', () => {
        if (saved) return;
        saved = true;
        saveBtn.disabled = true;
        input.disabled = true;
        this.isTypingRankingName = false;
        statusEl.textContent = 'Guardando en ranking...';

        void submitRankingScore({
          nombre: input.value,
          juego: LANTERN_ROUTE_GAME_NAME,
          puntaje: this.state.score,
        }).then((result) => {
          if (!this.scene.isActive()) return;
          renderTop(result.entries);
          statusEl.textContent = `★ ¡Guardado! Posición #${result.rankPosition} en el ranking.`;
        });
      });
    }
  }

  /** Reinicia el minijuego preservando modalidad, origen y meta configurada. */
  private restartCurrentMode(): void {
    this.scene.restart({
      kioskMode: this.kioskMode,
      gameMode: this.gameMode,
      launchSource: this.launchSource,
      storyTargetSectors: this.storyTargetSectors,
    });
  }

  /** Regresa limpiamente al Panel de Minijuegos, Showroom o Protector de Kiosco. */
  private exitScene(): void {
    if (this.launchSource === 'showroom') {
      this.scene.start(SCENE_KEYS.GARAGE_SHOWROOM);
      return;
    }
    if (this.launchSource === 'minigames_panel') {
      this.scene.start(SCENE_KEYS.MINIGAME_PANEL);
      return;
    }
    this.registry.set({
      kioskMode: true,
      gameMode: 'story',
      launchSource: 'letter',
      rankingMode: false,
      selectedMinigameId: null,
      selectedCharacter: DEFAULT_PLAYABLE_CHARACTER,
      selectedVehicle: 'ocelot',
      weatherPhase: 'night',
      wheelMode: 'chains',
      sirensOn: true,
      xmasLightsOn: true,
      headlightsOn: true,
      holidayKitVisible: true,
      christmasLetter: null,
      lastStoryRun: null,
    });
    this.scene.start(SCENE_KEYS.KIOSK_ATTRACT);
  }

  /** Limpia nodos DOM y temporizadores al abandonar o reiniciar la escena. */
  private cleanupSceneResources(): void {
    this.rankingFormDom?.destroy();
    this.rankingFormDom = undefined;
    this.escortReactionTimer?.remove(false);
    this.escortReactionTimer = undefined;
  }

  /** Alterna manualmente la atmósfera nocturna (Noche Polar -> Aurora Boreal -> Crepúsculo). */
  private cycleManualSkyMood(): void {
    this.autoMoodEnabled = false;
    this.moodProgress = (Math.floor(this.moodProgress) + 1) % NIGHT_SKY_MOODS.length;
    this.updateSkyMood(0);
  }

  /** Aplica transición suave entre las 3 atmósferas nocturnas manteniendo alto contraste estelar. */
  private updateSkyMood(dt: number): void {
    const count = NIGHT_SKY_MOODS.length;
    if (this.autoMoodEnabled) {
      this.moodProgress = (this.moodProgress + dt / 20) % count;
    }

    const idxA = Math.floor(this.moodProgress) % count;
    const idxB = (idxA + 1) % count;
    const frac = this.moodProgress - Math.floor(this.moodProgress);
    const mood = this.backdrop.applyBlendedMood(NIGHT_SKY_MOODS[idxA], NIGHT_SKY_MOODS[idxB], frac);
    this.snowEmitter.setParticleTint(mood.snowTint);
    this.hudMoodText.setText(`CIELO Y SENDERO  •  ${mood.label}`);
  }

  /** Muestra un aviso flotante legible al encender faroles, trazar constelaciones o sumar bonos. */
  private spawnFloatingCallout(x: number, y: number, message: string, color: string): void {
    const label = this.add
      .text(x, y, message, {
        fontFamily: 'system-ui, sans-serif',
        fontSize: '18px',
        fontStyle: 'bold',
        color,
        stroke: '#071224',
        strokeThickness: 5,
      })
      .setOrigin(0.5)
      .setDepth(60);

    this.tweens.add({
      targets: label,
      y: y - 48,
      alpha: 0,
      scale: 1.06,
      duration: 900,
      ease: 'Cubic.easeOut',
      onComplete: () => label.destroy(),
    });
  }

  /** Suma trauma suave de cámara para retroalimentación sin afectar colisiones ni puntero. */
  private addCameraTrauma(amount: number): void {
    this.cameraTrauma = Phaser.Math.Clamp(this.cameraTrauma + amount, 0, 1);
  }

  /** Actualiza sacudida de cámara basada en `trauma^2` con decaimiento estable. */
  private updateCameraShake(dt: number): void {
    if (this.cameraTrauma <= 0) return;
    this.cameraTrauma = Math.max(0, this.cameraTrauma - dt * 1.7);
    const shake = this.cameraTrauma * this.cameraTrauma;
    this.traumaClock += dt * 32;

    if (this.cameraTrauma <= 0.001) {
      this.cameraTrauma = 0;
      this.cameras.main.setScroll(0, 0);
      return;
    }

    const ox = Math.sin(this.traumaClock * 1.7) * 7 * shake;
    const oy = Math.sin(this.traumaClock * 2.3) * 4.5 * shake;
    this.cameras.main.setScroll(ox, oy);
  }

  public update(time: number, delta: number): void {
    const dt = Math.min(delta / 1000, 0.05);

    // 1. Avanza reloj del sector (pausado durante la breve celebración de constelación)
    if (!this.state.finished && !this.isCelebratingSector) {
      const tick = stepLanternRouteTimer(this.state, dt);
      this.drawSectorTimerBar();

      if (tick.sectorExpired) {
        this.isPointerTracing = false;
        this.liveTraceGraphics.clear();
        this.addCameraTrauma(0.35);
        this.refreshLivesHud(true);
        this.triggerEscortReaction('wave', 'alert', 900);
        this.spawnFloatingCallout(640, 210, '¡SECTOR APAGADO!  •  -1 VIDA', '#ff6b7a');

        if (tick.isGameOver) {
          this.finishLanternRoute('out_of_lives');
        } else {
          this.rebuildSectorViews(this.state.activeSector, true);
        }
      }
    }

    // 2. Actualiza escenario nocturno, aurora, pulsos, estrella fugaz y personaje guía
    this.backdrop.update(delta);
    this.updateTargetPulses(dt);
    this.updateShootingStar(dt);
    this.escort.updateCharacter(time, delta);
    this.updateCameraShake(dt);
    this.updateSkyMood(dt);

    // 3. Telemetría HUD a 60 FPS
    const fps = Math.round(this.game.loop.actualFps);
    const target = this.state.modeRules.targetSectors;
    const countLabel =
      target !== null
        ? `${this.state.sectorsCompleted}/${target}`
        : `${this.state.sectorsCompleted}`;
    const metricLabel = this.state.modeRules.tracksTimeOnly
      ? `TIEMPO: ${formatElapsedTime(this.state.elapsedSec)}`
      : `PTS: ${this.state.score} | RACHA: x${computeLanternComboMultiplier(this.state.combo)}`;

    this.hudStatusText.setText(
      `CONSTELACIONES: ${countLabel} | ${metricLabel} | OLEADA ${this.state.wave} | ${fps} FPS`
    );

    if (this.state.modeRules.hasLifeLimit) {
      const mult = computeLanternComboMultiplier(this.state.combo);
      this.hudLivesText.setText(
        `${formatLivesHearts(this.state.lives, this.state.maxLives)}   •   MULTIPLICADOR x${mult}`
      );
    }
  }
}
