// PatrolMissionScene: Patrulla invernal 2.5D con torreta rítmica, obstáculos navideños, salto y rampas de vuelo

import Phaser from 'phaser';
import { WEATHER_ORDER, WEATHER_PALETTES, interpolateWeather, type WeatherPalette } from '@/config/weather';
import { TacticalVehicle } from '@/entities/TacticalVehicle';
import { DEFAULT_PLAYABLE_CHARACTER, getPlayableCharacterOption, normalizePlayableCharacter } from '@/rules/characterSelection';
import {
  PATROL_DISTANCE_POINTS_STEP_METERS,
  PATROL_HAZARD_SPECS,
  RANKING_MAX_LIVES,
  STORY_TARGET_DISTANCE_METERS,
  addPatrolPoints,
  applyObstacleCollision,
  computeFinishBaseSpawnLeadMeters,
  computeKioskProgress,
  computeProgressiveSpeedProfile,
  createMissionFolio,
  createPatrolScoreState,
  createVehicleAirState,
  evaluateHazardInteraction,
  formatElapsedTime,
  formatLivesHearts,
  getPatrolModeRules,
  isKioskGoalReached,
  pickNextHazardSpawn,
  requestVehicleJump,
  resolvePatrolGameMode,
  resolveStoryTargetDistanceMeters,
  stepVehicleAir,
  triggerRampFlight,
  type PatrolGameMode,
  type PatrolHazardKind,
  type PatrolHazardSpec,
  type PatrolLaunchSource,
  type PatrolModeRules,
  type PatrolScoreState,
  type VehicleAirState,
} from '@/rules/patrolGameplay';
import {
  fetchRankingEntries,
  submitRankingScore,
  type RankingEntry,
} from '@/rules/patrolRanking';
import {
  ATLAS_KEYS,
  SCENE_KEYS,
  type PlayableCharacterId,
  type VehicleId,
  type WeatherPhase,
  type WheelMode,
} from '@/types/game';
import { TacticalButton } from '@/ui/TacticalButton';
import { NorthPoleFinishBase } from '@/world/NorthPoleFinishBase';
import { PATROL_HAZARD_TEXTURE_KEYS, ensurePatrolHazardTextures } from '@/world/PatrolHazardTextures';
import { WinterWorldMap } from '@/world/WinterWorldMap';

/** Elemento reciclable de obstáculo navideño o rampa de vuelo sobre la calzada. */
interface HazardPoolItem {
  container: Phaser.GameObjects.Container;
  shadow: Phaser.GameObjects.Ellipse;
  sprite: Phaser.GameObjects.Image;
  glow: Phaser.GameObjects.Image;
  active: boolean;
  kind: PatrolHazardKind;
  spec: PatrolHazardSpec;
  laneY: number;
  resolved: boolean;
  scattering: boolean;
  wobblePhase: number;
  baseScale: number;
}

/** Desfase vertical entre la coordenada Y del vehículo y su línea de contacto con el pavimento. */
const VEHICLE_GROUND_OFFSET_Y = 76;

/** Distancia previa a la meta (m) donde se despliega el Cuartel Militar del Polo Norte. */
const FINISH_BASE_SPAWN_LEAD_METERS = 120;

/** Coordenada X objetivo de la línea de meta justo al alcanzar los 3,000 m. */
const FINISH_LINE_GOAL_X = 560;

/** Límite mínimo en X del complejo de meta al frenar para mantener a Santa y el cuartel encuadrados. */
const FINISH_BASE_REST_MIN_X = 420;

/**
 * Escena central de patrulla invernal (Gameplay Core).
 * Combina capas en parallax (0.0 a 1.22), desplazamiento Arcade,
 * torreta animada al ritmo del vehículo, obstáculos navideños,
 * salto manual 2.5D y rampas festivas de vuelo.
 */
export class PatrolMissionScene extends Phaser.Scene {
  private vehicle!: TacticalVehicle;
  private vehicleBody!: Phaser.Physics.Arcade.Body;
  private selectedCharacter: PlayableCharacterId = 'bravo';
  private preferredWheelMode: WheelMode = 'chains';

  // Mapa modular multicapa (BaseMilitar -> CaminoNevado)
  private worldMap!: WinterWorldMap;

  // Pool de obstáculos navideños y rampas
  private hazardPool: HazardPoolItem[] = [];
  private spawnDistanceAcc = 0;
  private nextSpawnDistance = 420;
  private spawnCount = 0;
  private lastSpawnLane = 1;
  private pendingFollowUp: { kind: PatrolHazardKind; laneIndex: number; laneY: number; delayPx: number } | null =
    null;

  // Estado aéreo 2.5D, marcador con 3 vidas (modo ranking), colisiones y sacudida de cámara
  private airState: VehicleAirState = createVehicleAirState();
  private scoreState: PatrolScoreState = createPatrolScoreState(true, RANKING_MAX_LIVES);
  private nextDistancePointsMark = PATROL_DISTANCE_POINTS_STEP_METERS;
  private hitInvulnSec = 0;
  private cameraTrauma = 0;
  private traumaClock = 0;
  private flightTrailClock = 0;
  private jumpsCleared = 0;
  private rampFlights = 0;

  // Efectos climáticos y partículas
  private snowEmitter!: Phaser.GameObjects.Particles.ParticleEmitter;
  private exhaustEmitter!: Phaser.GameObjects.Particles.ParticleEmitter;
  private burstSnowEmitter!: Phaser.GameObjects.Particles.ParticleEmitter;
  private starSparkEmitter!: Phaser.GameObjects.Particles.ParticleEmitter;

  // Controles e indicadores
  private cursors!: Phaser.Types.Input.Keyboard.CursorKeys;
  private keyA!: Phaser.Input.Keyboard.Key;
  private keyD!: Phaser.Input.Keyboard.Key;
  private keyW!: Phaser.Input.Keyboard.Key;
  private keyS!: Phaser.Input.Keyboard.Key;
  private hudStatusText!: Phaser.GameObjects.Text;
  private hudLivesText!: Phaser.GameObjects.Text;
  private hudCycleText!: Phaser.GameObjects.Text;

  // Estado dinámico de patrulla, Modo Historia (distancia configurable, tiempo) vs Modo Minijuego (3 vidas, ranking)
  private kioskMode = true;
  private gameMode: PatrolGameMode = 'story';
  private launchSource: PatrolLaunchSource = 'letter';
  private storyTargetDistanceMeters = STORY_TARGET_DISTANCE_METERS;
  private finishBaseSpawnLeadMeters = FINISH_BASE_SPAWN_LEAD_METERS;
  private modeRules: PatrolModeRules = getPatrolModeRules('story');
  private rankingMode = false;
  private elapsedTimeSec = 0;
  private missionCompleted = false;
  private finishReason: 'goal_reached' | 'out_of_lives' = 'goal_reached';
  private finishBannerSpawned = false;
  private finishInputReady = false;
  private isTypingRankingName = false;
  private isTransitioningOutro = false;
  private northPoleFinishBase?: NorthPoleFinishBase;
  private rankingFormDom?: Phaser.GameObjects.DOMElement;
  private kioskProgressBarBg?: Phaser.GameObjects.Graphics;
  private kioskProgressBarFill?: Phaser.GameObjects.Graphics;
  private scrollSpeed = 210;
  private currentSpeedTier = 1;
  private distanceMeters = 0;
  /** Reloj normalizado [0, 3) del ciclo continuo: 0=Día, 1=Tarde, 2=Noche. */
  private cycleProgress = 0;
  private autoCycleEnabled = true;
  private sirensOn = true;
  private xmasLightsOn = true;
  private headlightsOn = true;
  private holidayKitVisible = true;
  private currentGroundTint = 0xffffff;
  private currentWeatherPalette?: WeatherPalette;

  constructor() {
    super(SCENE_KEYS.PATROL_MISSION);
  }

  public init(data?: {
    kioskMode?: boolean;
    gameMode?: PatrolGameMode;
    launchSource?: PatrolLaunchSource;
    rankingMode?: boolean;
    storyTargetDistanceMeters?: number;
  }): void {
    const registryKiosk = this.registry.get('kioskMode');
    this.kioskMode =
      typeof data?.kioskMode === 'boolean' ? data.kioskMode : registryKiosk !== false;

    const rawSource = (data?.launchSource ?? this.registry.get('launchSource')) as
      | PatrolLaunchSource
      | undefined;
    const rawExplicitMode = (data?.gameMode ?? this.registry.get('gameMode')) as
      | PatrolGameMode
      | undefined;
    const hasChristmasLetter = Boolean(this.registry.get('christmasLetter'));

    // Resuelve la distancia objetivo configurable para Modo Historia
    this.storyTargetDistanceMeters = resolveStoryTargetDistanceMeters({
      explicitDistance: data?.storyTargetDistanceMeters,
      registryDistance: this.registry.get('storyTargetDistanceMeters'),
    });
    this.finishBaseSpawnLeadMeters = computeFinishBaseSpawnLeadMeters(
      this.storyTargetDistanceMeters,
      FINISH_BASE_SPAWN_LEAD_METERS
    );

    // Resuelve modo oficial: desde carta navideña -> 'story'; desde panel de minijuegos -> 'minigame'
    this.gameMode = resolvePatrolGameMode({
      launchSource: rawSource ?? null,
      explicitMode: rawExplicitMode ?? null,
      hasChristmasLetter,
    });
    this.launchSource =
      rawSource ?? (this.gameMode === 'story' ? 'letter' : 'minigames_panel');
    this.modeRules = getPatrolModeRules(this.gameMode, this.storyTargetDistanceMeters);
    this.rankingMode = this.modeRules.hasLifeLimit && this.modeRules.rankingEnabled;
  }

  public create(): void {
    // Reinicia el estado de la corrida al entrar o reiniciar la escena
    this.selectedCharacter = normalizePlayableCharacter(this.registry.get('selectedCharacter'));
    const selectedVehicle = (this.registry.get('selectedVehicle') as VehicleId) ?? 'ocelot';
    const initialPhase = (this.registry.get('weatherPhase') as WeatherPhase) ?? 'day';
    this.preferredWheelMode = (this.registry.get('wheelMode') as WheelMode) ?? 'chains';
    this.sirensOn = (this.registry.get('sirensOn') as boolean) ?? true;
    this.xmasLightsOn = (this.registry.get('xmasLightsOn') as boolean) ?? true;
    this.headlightsOn = (this.registry.get('headlightsOn') as boolean) ?? true;
    this.holidayKitVisible = (this.registry.get('holidayKitVisible') as boolean) ?? true;
    this.cycleProgress = Math.max(0, WEATHER_ORDER.indexOf(initialPhase));
    this.distanceMeters = 0;
    this.elapsedTimeSec = 0;
    this.scrollSpeed = 210;
    this.currentSpeedTier = 1;
    this.missionCompleted = false;
    this.finishReason = 'goal_reached';
    this.finishBannerSpawned = false;
    this.finishInputReady = false;
    this.isTypingRankingName = false;
    this.isTransitioningOutro = false;
    this.northPoleFinishBase = undefined;
    this.rankingFormDom = undefined;
    this.kioskProgressBarBg = undefined;
    this.kioskProgressBarFill = undefined;
    this.airState = createVehicleAirState();
    this.scoreState = createPatrolScoreState(this.rankingMode, RANKING_MAX_LIVES);
    this.nextDistancePointsMark = PATROL_DISTANCE_POINTS_STEP_METERS;
    this.hazardPool = [];
    this.spawnDistanceAcc = 0;
    this.nextSpawnDistance = 380;
    this.spawnCount = 0;
    this.lastSpawnLane = 1;
    this.pendingFollowUp = null;
    this.hitInvulnSec = 0;
    this.cameraTrauma = 0;
    this.traumaClock = 0;
    this.flightTrailClock = 0;
    this.jumpsCleared = 0;
    this.rampFlights = 0;
    this.currentGroundTint = 0xffffff;
    this.currentWeatherPalette = undefined;

    // Genera texturas cel-shaded navideñas una sola vez en caché GPU
    ensurePatrolHazardTextures(this);

    this.buildParallaxWorld();
    this.buildHazardPool();
    this.buildPlayerVehicle(selectedVehicle);
    this.buildParticles();
    this.buildHud();
    this.bindControls();
    this.updateWeatherCycle(0);

    // Limpieza segura de cámara, complejo de meta y formulario DOM al salir de la escena
    // Nota: en Phaser 4, CameraManager.shutdown() limpia `cameras.main` antes de los listeners de escena
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.cameras?.main?.setScroll(0, 0);
      this.northPoleFinishBase?.destroy();
      this.northPoleFinishBase = undefined;
      this.rankingFormDom?.destroy();
      this.rankingFormDom = undefined;
    });
  }

  /** Instancia el mapa multicapa continuo BaseMilitar -> CaminoNevado. */
  private buildParallaxWorld(): void {
    this.worldMap = new WinterWorldMap(this, 'patrol-route');
  }

  /** Preasigna un pool fijo de contenedores para obstáculos navideños y rampas (sin GC en vuelo). */
  private buildHazardPool(): void {
    const poolSize = 14;
    for (let i = 0; i < poolSize; i++) {
      const container = this.add.container(-300, 610).setVisible(false).setActive(false);
      const shadow = this.add.ellipse(0, -2, 84, 18, 0x08111e, 0.34);
      const sprite = this.add
        .image(0, 0, PATROL_HAZARD_TEXTURE_KEYS.GIFT_STACK)
        .setOrigin(0.5, 1);
      const glow = this.add
        .image(0, -44, ATLAS_KEYS.ENTITIES, 'fx_glow_warm')
        .setBlendMode(Phaser.BlendModes.ADD)
        .setScale(0.7)
        .setAlpha(0.6);

      container.add([shadow, sprite, glow]);

      this.hazardPool.push({
        container,
        shadow,
        sprite,
        glow,
        active: false,
        kind: 'gift_stack',
        spec: PATROL_HAZARD_SPECS.gift_stack,
        laneY: 538,
        resolved: false,
        scattering: false,
        wobblePhase: i * 1.1,
        baseScale: 1,
      });
    }
  }

  /** Crea el vehículo táctico con física Arcade y torreta sincronizada al ritmo del vehículo. */
  private buildPlayerVehicle(vehicleId: VehicleId): void {
    this.vehicle = new TacticalVehicle(this, 340, 538, {
      vehicleId,
      view: 'right',
      wheelMode: this.preferredWheelMode,
      sirensOn: this.sirensOn,
      xmasLightsOn: this.xmasLightsOn,
      headlightsOn: this.headlightsOn,
      holidayKitVisible: this.holidayKitVisible,
    });
    this.vehicle.setScale(this.vehicle.getSpec().baseScale * 0.82);
    this.vehicle.setDepth(26);
    // Activa el movimiento automático de la torreta acoplado a velocidad, suspensión, carril y vuelo
    this.vehicle.setTurretRhythmEnabled(true);

    // Activa física Arcade en el Container del vehículo
    this.physics.add.existing(this.vehicle);
    this.vehicleBody = this.vehicle.body as Phaser.Physics.Arcade.Body;
    this.vehicleBody.setCollideWorldBounds(true);
    this.vehicleBody.setDamping(true);
    this.vehicleBody.setDrag(0.08, 0.08);
    this.vehicleBody.setMaxVelocity(290, 210);
    // Huella física centrada en la zona de ruedas para permitir moverse cómodamente entre los 3 carriles
    this.vehicleBody.setSize(220, 44);
    this.vehicleBody.setOffset(-110, 26);

    // Limita el desplazamiento a la calzada nevada (permite vehicle.y entre 490 y 584)
    this.physics.world.setBounds(140, 516, 960, 138);
  }

  /** Configura emisores de nieve, vapor de escape, salpicaduras de salto y chispas doradas de vuelo. */
  private buildParticles(): void {
    const { width } = this.scale;

    this.snowEmitter = this.add
      .particles(0, 0, ATLAS_KEYS.ENTITIES, {
        frame: 'fx_snowflake',
        x: { min: 0, max: width + 240 },
        y: -20,
        lifespan: 5400,
        speedY: { min: 55, max: 120 },
        speedX: { min: -220, max: -120 },
        scale: { start: 0.36, end: 0.14 },
        alpha: { start: 0.85, end: 0.15 },
        frequency: 42,
        quantity: 2,
      })
      .setDepth(39);

    this.exhaustEmitter = this.add
      .particles(0, 0, ATLAS_KEYS.ENTITIES, {
        frame: 'fx_exhaust_puff',
        lifespan: 680,
        speedX: { min: -160, max: -90 },
        speedY: { min: -24, max: -6 },
        scale: { start: 0.35, end: 0.95 },
        alpha: { start: 0.55, end: 0 },
        frequency: 95,
        emitting: true,
      })
      .setDepth(24);

    // Emisor bajo demanda para nieve levantada al saltar, aterrizar o impactar obstáculos
    this.burstSnowEmitter = this.add
      .particles(0, 0, ATLAS_KEYS.ENTITIES, {
        frame: 'fx_snowflake',
        lifespan: { min: 320, max: 620 },
        speedX: { min: -190, max: 90 },
        speedY: { min: -150, max: -30 },
        gravityY: 320,
        scale: { start: 0.52, end: 0.12 },
        alpha: { start: 0.95, end: 0 },
        emitting: false,
      })
      .setDepth(32);

    // Emisor bajo demanda para estrellas doradas de rampa y bonos por librar obstáculos
    this.starSparkEmitter = this.add
      .particles(0, 0, PATROL_HAZARD_TEXTURE_KEYS.STAR_SPARK, {
        lifespan: { min: 360, max: 700 },
        speedX: { min: -220, max: 80 },
        speedY: { min: -140, max: 40 },
        rotate: { min: 0, max: 360 },
        scale: { start: 0.95, end: 0.15 },
        alpha: { start: 1, end: 0 },
        blendMode: Phaser.BlendModes.ADD,
        emitting: false,
      })
      .setDepth(34);
  }

  /** Crea el HUD limpio superior con controles rápidos, botón de salto y guía de teclado. */
  private buildHud(): void {
    const { width } = this.scale;

    const hudBar = this.add.graphics().setDepth(50);
    hudBar.fillStyle(0x0b1523, 0.84);
    hudBar.fillRect(0, 0, width, 62);
    hudBar.lineStyle(2, 0xd8a33a, 0.9);
    hudBar.lineBetween(0, 62, width, 62);

    const spec = this.vehicle.getSpec();
    const characterOption = getPlayableCharacterOption(this.selectedCharacter);
    this.add
      .text(
        22,
        11,
        `PATRULLA INVERNAL  |  ${characterOption.shortLabel}  •  ${spec.displayName.toUpperCase()} (${spec.code})`,
        {
          fontFamily: 'system-ui, sans-serif',
          fontSize: '18px',
          fontStyle: 'bold',
          color: '#ffe082',
        }
      )
      .setDepth(52);

    this.hudStatusText = this.add
      .text(22, 36, '', {
        fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
        fontSize: '12px',
        color: '#a8d6f0',
      })
      .setDepth(52);

    this.hudLivesText = this.add
      .text(width - 480, 17, '', {
        fontFamily: 'system-ui, sans-serif',
        fontSize: '15px',
        fontStyle: 'bold',
        color: '#ff6b7a',
      })
      .setOrigin(1, 0.5)
      .setDepth(52);
    this.refreshLivesHud();

    this.hudCycleText = this.add
      .text(width - 480, 44, '', {
        fontFamily: 'system-ui, sans-serif',
        fontSize: '12px',
        fontStyle: 'bold',
        color: '#95f2c0',
      })
      .setOrigin(1, 0.5)
      .setDepth(52);

    new TacticalButton(this, width - 404, 31, {
      label: 'Saltar [Espacio]',
      width: 126,
      height: 34,
      accentColor: 0x35c47c,
      onClick: () => this.triggerManualJump(),
    }).setDepth(54);

    new TacticalButton(this, width - 266, 31, {
      label: 'Ciclo Clima [C]',
      width: 132,
      height: 34,
      accentColor: 0x5c9ce6,
      onClick: () => {
        this.cycleProgress = (Math.floor(this.cycleProgress) + 1) % 3;
        this.updateWeatherCycle(0);
      },
    }).setDepth(54);

    const exitBtnLabel =
      this.launchSource === 'showroom'
        ? '← Garage Showroom'
        : this.launchSource === 'minigames_panel'
          ? '← Panel Minijuegos'
          : '← Inicio Kiosco';
    new TacticalButton(this, width - 108, 31, {
      label: exitBtnLabel,
      width: 168,
      height: 34,
      accentColor: 0xd8a33a,
      active: true,
      onClick: () => this.exitPatrolScene(),
    }).setDepth(54);

    // En Modo Historia muestra barra de progreso hacia la meta de 3,000 m justo debajo del HUD
    if (this.modeRules.targetDistanceMeters !== null) {
      this.kioskProgressBarBg = this.add.graphics().setDepth(51);
      this.kioskProgressBarBg.fillStyle(0x091321, 0.9);
      this.kioskProgressBarBg.fillRect(0, 62, width, 8);
      this.kioskProgressBarFill = this.add.graphics().setDepth(52);
      this.drawKioskProgressBar();
    }

    // Guía inferior discreta de teclado y ratón
    const exitHint =
      this.launchSource === 'showroom'
        ? 'ESC: Showroom'
        : this.launchSource === 'minigames_panel'
          ? 'ESC: Panel Minijuegos'
          : 'ESC: Kiosco';
    this.add
      .text(
        width / 2,
        704,
        `Flechas / WASD: Conducir y carril  •  Espacio / Clic: Saltar  •  Rampas: ¡Volar!  •  T: Barrido torreta  •  L: Faros  •  K: Sirenas  •  C: Clima  •  ${exitHint}`,
        {
          fontFamily: 'system-ui, sans-serif',
          fontSize: '12px',
          fontStyle: 'bold',
          color: '#102030',
          backgroundColor: '#e8f3fcbb',
          padding: { x: 12, y: 4 },
        }
      )
      .setOrigin(0.5)
      .setDepth(52);
  }

  /** Vincula teclado y clic en calzada para conducción Arcade, salto y acciones tácticas. */
  private bindControls(): void {
    const kb = this.input.keyboard;
    if (kb) {
      this.cursors = kb.createCursorKeys();
      this.keyA = kb.addKey(Phaser.Input.Keyboard.KeyCodes.A);
      this.keyD = kb.addKey(Phaser.Input.Keyboard.KeyCodes.D);
      this.keyW = kb.addKey(Phaser.Input.Keyboard.KeyCodes.W);
      this.keyS = kb.addKey(Phaser.Input.Keyboard.KeyCodes.S);

      // Espacio o J: saltar (o cerrar/reintentar pantalla final tras pausa de seguridad)
      kb.on('keydown-SPACE', () => {
        if (this.isTypingRankingName) return;
        if (this.missionCompleted) {
          if (this.finishInputReady) {
            if (this.finishReason === 'out_of_lives') {
              this.restartCurrentMode();
            } else {
              this.exitPatrolScene();
            }
          }
          return;
        }
        this.triggerManualJump();
      });
      kb.on('keydown-J', () => {
        if (!this.missionCompleted && !this.isTypingRankingName) this.triggerManualJump();
      });

      // ENTER en pantalla final vuelve al destino de salida; R reinicia la patrulla
      kb.on('keydown-ENTER', () => {
        if (this.missionCompleted && this.finishInputReady && !this.isTypingRankingName) {
          this.exitPatrolScene();
        }
      });
      kb.on('keydown-R', () => {
        if (this.missionCompleted && this.finishInputReady && !this.isTypingRankingName) {
          this.restartCurrentMode();
        }
      });

      // T: barrido táctico manual superpuesto al ritmo automático de la torreta
      kb.on('keydown-T', () => {
        if (!this.missionCompleted && !this.isTypingRankingName) this.triggerTurretSweep();
      });

      kb.on('keydown-L', () => {
        if (this.isTypingRankingName) return;
        this.headlightsOn = !this.headlightsOn;
        this.vehicle.setHeadlightsActive(this.headlightsOn);
      });

      kb.on('keydown-K', () => {
        if (this.isTypingRankingName) return;
        this.sirensOn = !this.sirensOn;
        this.vehicle.setSirensActive(this.sirensOn);
      });

      kb.on('keydown-C', () => {
        if (this.isTypingRankingName) return;
        this.cycleProgress = (Math.floor(this.cycleProgress) + 1) % 3;
        this.updateWeatherCycle(0);
      });

      kb.on('keydown-ESC', () => {
        if (this.isTypingRankingName) return;
        this.exitPatrolScene();
      });
    }

    // Soporte de ratón / pantalla táctil en kiosco: clic en la calzada dispara salto
    this.input.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      if (!this.missionCompleted && pointer.y > 70) {
        this.triggerManualJump();
      }
    });
  }

  /** Actualiza el indicador superior: Modo Historia (sin límite de vidas) o Modo Minijuego (3 vidas). */
  private refreshLivesHud(pulseLoss = false): void {
    if (!this.hudLivesText) return;
    if (!this.modeRules.hasLifeLimit) {
      this.hudLivesText.setVisible(true);
      this.hudLivesText.setText('MODO HISTORIA  •  VIDAS: ∞');
      this.hudLivesText.setColor('#ffe082');
      return;
    }

    const hearts = formatLivesHearts(this.scoreState.lives, this.scoreState.maxLives);
    this.hudLivesText.setVisible(true);
    this.hudLivesText.setText(`MODO MINIJUEGO  •  ${hearts}`);
    this.hudLivesText.setColor(this.scoreState.lives <= 1 ? '#ff4757' : '#ff7b89');

    if (pulseLoss) {
      this.tweens.killTweensOf(this.hudLivesText);
      this.hudLivesText.setScale(1.22);
      this.tweens.add({
        targets: this.hudLivesText,
        scale: 1,
        duration: 240,
        ease: 'Back.easeOut',
      });
    }
  }

  /** Reinicia la patrulla preservando el modo, origen y distancia configurada activos. */
  private restartCurrentMode(): void {
    this.scene.restart({
      kioskMode: this.kioskMode,
      gameMode: this.gameMode,
      launchSource: this.launchSource,
      storyTargetDistanceMeters: this.storyTargetDistanceMeters,
    });
  }

  /** Redibuja la barra superior de progreso hacia los 3,000 metros en Modo Historia. */
  private drawKioskProgressBar(): void {
    if (!this.kioskProgressBarFill || this.modeRules.targetDistanceMeters === null) return;
    const { width } = this.scale;
    const progress = computeKioskProgress(this.distanceMeters, this.modeRules.targetDistanceMeters);
    const fillW = Math.max(0, Math.round(width * progress));
    this.kioskProgressBarFill.clear();
    if (fillW > 0) {
      this.kioskProgressBarFill.fillStyle(progress >= 1 ? 0x35d483 : 0xf2c14e, 1);
      this.kioskProgressBarFill.fillRect(0, 62, fillW, 8);
    }
  }

  /** Sale de la patrulla regresando al Panel de Minijuegos (solo si se entró desde él), Showroom o Kiosco. */
  private exitPatrolScene(): void {
    if (this.launchSource === 'showroom') {
      this.scene.start(SCENE_KEYS.GARAGE_SHOWROOM);
      return;
    }
    if (this.launchSource === 'minigames_panel') {
      this.scene.start(SCENE_KEYS.MINIGAME_PANEL);
      return;
    }
    this.returnToKioskAttract();
  }

  /** Purga los datos efímeros del turno y devuelve el kiosco limpiamente a `KioskAttractScene`. */
  private returnToKioskAttract(): void {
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
    });
    this.scene.start(SCENE_KEYS.KIOSK_ATTRACT);
  }

  /** Despliega el Cuartel Militar del Polo Norte con Comandante Santa saludando en la meta configurada. */
  private spawnFinishLineBanner(goalMeters: number): NorthPoleFinishBase | undefined {
    if (this.finishBannerSpawned) return this.northPoleFinishBase;
    this.finishBannerSpawned = true;

    const initialX = FINISH_LINE_GOAL_X + Math.max(0, goalMeters - this.distanceMeters) * 12.5;
    this.northPoleFinishBase = new NorthPoleFinishBase(this, initialX, goalMeters);
    if (this.currentWeatherPalette) {
      this.northPoleFinishBase.applyWeatherTint(this.currentWeatherPalette);
    }
    return this.northPoleFinishBase;
  }

  /** Finaliza el turno por meta de distancia (Modo Historia) o por agotar 3 vidas (Modo Minijuego). */
  private finishPatrolRun(reason: 'goal_reached' | 'out_of_lives'): void {
    if (this.missionCompleted) return;
    this.missionCompleted = true;
    this.finishReason = reason;
    const activeGoalMeters = this.modeRules.targetDistanceMeters ?? this.storyTargetDistanceMeters;
    if (reason === 'goal_reached') {
      this.distanceMeters = activeGoalMeters;
    }
    this.drawKioskProgressBar();

    // Limpia obstáculos pendientes en pantalla con destello festivo
    for (const item of this.hazardPool) {
      if (item.active) {
        this.starSparkEmitter.explode(6, item.container.x, item.container.y - 30);
        this.recycleHazard(item);
      }
    }
    this.pendingFollowUp = null;

    const { width } = this.scale;
    if (reason === 'goal_reached') {
      // Garantiza que el Cuartel Militar del Polo Norte esté visible y activa el saludo de Santa
      const finishBase =
        this.northPoleFinishBase ?? this.spawnFinishLineBanner(activeGoalMeters);
      if (finishBase && finishBase.getX() > FINISH_LINE_GOAL_X) {
        finishBase.setX(FINISH_LINE_GOAL_X);
      }
      finishBase?.triggerCelebration();

      // Fuegos artificiales navideños de llegada sobre el convoy, el cuartel y Santa
      this.starSparkEmitter.explode(26, this.vehicle.x + 20, this.vehicle.y - 60);
      this.starSparkEmitter.explode(24, width * 0.45, 220);
      this.starSparkEmitter.explode(24, width * 0.68, 195);
      const santaPos = finishBase?.getSantaWorldPosition();
      if (santaPos) {
        this.starSparkEmitter.explode(20, santaPos.x, santaPos.y - 70);
      }
      this.spawnFloatingCallout(
        this.vehicle.x + 10,
        this.vehicle.y - 96,
        `¡LLEGASTE AL POLO NORTE!  ${formatElapsedTime(this.elapsedTimeSec)}`,
        '#ffe680'
      );
    } else {
      this.burstSnowEmitter.explode(24, this.vehicle.x, this.vehicle.y);
      this.spawnFloatingCallout(
        this.vehicle.x + 10,
        this.vehicle.y - 90,
        'SIN VIDAS — FIN DE MINIJUEGO',
        '#ff7b89'
      );
    }

    // En Modo Historia no se muestra modal final: tras admirar el Cuartel y a Santa pasa al video de conclusión
    if (this.gameMode === 'story' || reason === 'goal_reached') {
      this.time.delayedCall(1850, () => {
        if (!this.scene.isActive() || !this.missionCompleted) return;
        this.transitionToOutroVideo();
      });
      return;
    }

    // En Modo Minijuego presenta la tarjeta de cierre con puntaje y registro en el ranking oficial
    this.time.delayedCall(520, () => {
      if (!this.scene.isActive() || !this.missionCompleted) return;
      this.showPatrolSummaryOverlay();
      this.time.delayedCall(500, () => {
        if (this.scene.isActive()) this.finishInputReady = true;
      });
    });
  }

  /** Guarda el resumen del recorrido historia y realiza transición suave al video de conclusión. */
  private transitionToOutroVideo(): void {
    if (this.isTransitioningOutro) return;
    this.isTransitioningOutro = true;

    const elapsedTimeLabel = formatElapsedTime(this.elapsedTimeSec);
    const folio = createMissionFolio();
    this.registry.set('lastStoryRun', {
      elapsedTimeSec: this.elapsedTimeSec,
      elapsedTimeLabel,
      distanceMeters: this.modeRules.targetDistanceMeters ?? this.storyTargetDistanceMeters,
      jumpsCleared: this.jumpsCleared,
      rampFlights: this.rampFlights,
      folio,
      characterId: this.selectedCharacter,
      vehicleId: this.vehicle.getSpec().id,
    });

    this.cameras.main.fadeOut(420, 6, 10, 18);
    this.cameras.main.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, () => {
      this.scene.start(SCENE_KEYS.OUTRO_VIDEO, {
        elapsedTimeLabel,
        folio,
      });
    });
  }

  /** Construye el panel modal de cierre para Modo Minijuego (puntaje, 3 vidas y registro en ranking). */
  private showPatrolSummaryOverlay(): void {
    const { width, height } = this.scale;
    const cx = width / 2;
    const cy = height / 2 + 10;
    const timeLabel = formatElapsedTime(this.elapsedTimeSec);

    const overlay = this.add.container(0, 0).setDepth(80).setAlpha(0);

    // Fondo oscurecido que bloquea clics hacia la calzada
    const backdrop = this.add
      .rectangle(width / 2, height / 2, width, height, 0x07111f, 0.78)
      .setInteractive();
    overlay.add(backdrop);

    // Tarjeta principal del Modo Minijuego con espacio para el formulario de ranking
    const cardW = 860;
    const cardH = 510;
    const cardBg = this.add.graphics();
    cardBg.fillStyle(0x102236, 0.97);
    cardBg.fillRoundedRect(cx - cardW / 2, cy - cardH / 2, cardW, cardH, 20);
    cardBg.lineStyle(4, 0xff6b7a, 1);
    cardBg.strokeRoundedRect(cx - cardW / 2, cy - cardH / 2, cardW, cardH, 20);
    cardBg.fillStyle(0x7a1c2d, 1);
    cardBg.fillRoundedRect(cx - cardW / 2 + 14, cy - cardH / 2 + 14, cardW - 28, 60, 12);
    overlay.add(cardBg);

    const headerTitle = this.add
      .text(cx, cy - cardH / 2 + 44, '★  FIN DE MINIJUEGO — RANKING OFICIAL  ★', {
        fontFamily: 'system-ui, sans-serif',
        fontSize: '25px',
        fontStyle: 'bold',
        color: '#ffe680',
      })
      .setOrigin(0.5);
    overlay.add(headerTitle);

    // Comandante Santa animando a la izquierda de la tarjeta
    const santaSprite = this.add
      .image(cx - 294, cy + 12, ATLAS_KEYS.ENTITIES, 'santa_full_front')
      .setScale(0.66);
    overlay.add(santaSprite);

    const characterOption = getPlayableCharacterOption(this.selectedCharacter);
    const folio = createMissionFolio();

    const greetingLine = `¡Gran corrida, ${characterOption.displayName}!\nRegistra tu puntaje de ${this.scoreState.score} pts en el ranking oficial.`;
    const greetingText = this.add
      .text(cx - 154, cy - cardH / 2 + 92, greetingLine, {
        fontFamily: 'system-ui, sans-serif',
        fontSize: '17px',
        fontStyle: 'bold',
        color: '#eef7ff',
        lineSpacing: 5,
      })
      .setOrigin(0, 0);
    overlay.add(greetingText);

    // Panel de estadísticas del recorrido en Modo Minijuego
    const statsTop = cy - cardH / 2 + 150;
    const statsH = 112;
    const statsBg = this.add.graphics();
    statsBg.fillStyle(0x091626, 0.92);
    statsBg.fillRoundedRect(cx - 154, statsTop, 548, statsH, 12);
    statsBg.lineStyle(2, 0x3b6388, 1);
    statsBg.strokeRoundedRect(cx - 154, statsTop, 548, statsH, 12);
    overlay.add(statsBg);

    const statsLines = [
      `PUNTAJE FINAL:   ${this.scoreState.score} pts`,
      `DISTANCIA / TIEMPO:  ${Math.floor(this.distanceMeters).toLocaleString('es-MX')} m  •  ${timeLabel}`,
      `VIDAS / ACCIÓN:  ${formatLivesHearts(this.scoreState.lives, this.scoreState.maxLives)}  •  ${this.jumpsCleared} saltos  •  ${this.rampFlights} vuelos`,
      `FOLIO OFICIAL:   ${folio}`,
    ];
    const statsText = this.add
      .text(cx - 136, statsTop + 12, statsLines.join('\n'), {
        fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
        fontSize: '14px',
        fontStyle: 'bold',
        color: '#95f2c0',
        lineSpacing: 6,
      })
      .setOrigin(0, 0);
    overlay.add(statsText);

    // Monta formulario de envío y vista previa del Top Ranking
    if (this.modeRules.rankingEnabled) {
      this.mountMinigameRankingWidget(cx + 120, statsTop + statsH + 62);
    }

    // Botones inferiores de salida y reintento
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
      onClick: () => this.exitPatrolScene(),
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

  /** Monta el widget DOM para registrar puntaje en el ranking oficial (solo Modo Minijuego). */
  private mountMinigameRankingWidget(centerX: number, centerY: number): void {
    this.rankingFormDom?.destroy();
    const html = `
      <div style="width:548px;background:rgba(9,22,38,0.96);border:2px solid #f2c14e;border-radius:12px;padding:10px 12px;box-sizing:border-box;font-family:system-ui,sans-serif;color:#eef7ff;">
        <div style="display:flex;gap:8px;align-items:center;margin-bottom:6px;">
          <input id="ranking-name-input" type="text" maxlength="20" placeholder="Tu nombre para el ranking..."
            style="flex:1;padding:7px 10px;border-radius:8px;border:1.5px solid #5c9ce6;background:#0e2036;color:#ffffff;font-size:14px;font-weight:600;outline:none;" />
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
        .map((e, i) => `#${i + 1} ${e.nombre.slice(0, 14).padEnd(14, ' ')}  ${String(e.puntaje).padStart(5, ' ')} pts`)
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
          juego: 'Patrulla Invernal',
          puntaje: this.scoreState.score,
        }).then((result) => {
          if (!this.scene.isActive()) return;
          renderTop(result.entries);
          statusEl.textContent = `★ ¡Guardado! Posición #${result.rankPosition} en el ranking.`;
        });
      });
    }
  }

  /** Ejecuta un salto manual 2.5D con efectos de nieve y respuesta en la torreta. */
  private triggerManualJump(): void {
    const jumpedNow = requestVehicleJump(this.airState);
    if (!jumpedNow) {
      return;
    }
    const groundY = this.vehicle.y + VEHICLE_GROUND_OFFSET_Y * this.vehicle.scaleY;
    this.burstSnowEmitter.explode(10, this.vehicle.x - 24, groundY - 4);
    this.burstSnowEmitter.explode(8, this.vehicle.x + 36, groundY - 4);
    this.addCameraTrauma(0.11);
  }

  /** Ejecuta un barrido táctico suave de la torreta sin interrumpir su movimiento rítmico. */
  private triggerTurretSweep(): void {
    this.vehicle.setTurretAngle(-14);
    this.time.delayedCall(240, () => {
      if (this.scene.isActive()) this.vehicle.setTurretAngle(11);
    });
    this.time.delayedCall(520, () => {
      if (this.scene.isActive()) this.vehicle.setTurretAngle(0);
    });
  }

  /** Configura y activa un elemento del pool como obstáculo navideño o rampa de vuelo. */
  private spawnHazard(kind: PatrolHazardKind, laneY: number, spawnX: number): void {
    const slot = this.hazardPool.find((item) => !item.active);
    if (!slot) {
      return;
    }

    const spec = PATROL_HAZARD_SPECS[kind];
    slot.active = true;
    slot.kind = kind;
    slot.spec = spec;
    slot.laneY = laneY;
    slot.resolved = false;
    slot.scattering = false;
    slot.wobblePhase = Math.random() * Math.PI * 2;

    this.tweens.killTweensOf([slot.container, slot.sprite]);

    const groundY = laneY + VEHICLE_GROUND_OFFSET_Y;
    slot.container.setPosition(spawnX, groundY);
    slot.container.setScale(1).setAlpha(1).setAngle(0).setVisible(true).setActive(true);
    slot.sprite.setAngle(0).setAlpha(1).setPosition(0, 0).setTint(this.currentGroundTint);

    // Selecciona sprite del atlas o textura procedural cel-shaded según el tipo navideño
    if (kind === 'snowman') {
      slot.sprite.setTexture(ATLAS_KEYS.WORLD, 'base_snowman');
      slot.baseScale = 0.62;
      slot.shadow.setDisplaySize(76, 16);
      slot.glow.setPosition(0, -56).setScale(0.68).setTint(0xffd27d).setVisible(true);
    } else if (kind === 'gift_stack') {
      slot.sprite.setTexture(PATROL_HAZARD_TEXTURE_KEYS.GIFT_STACK);
      slot.baseScale = 0.92;
      slot.shadow.setDisplaySize(86, 18);
      slot.glow.setPosition(0, -64).setScale(0.62).setTint(0xffe082).setVisible(true);
    } else if (kind === 'candy_barrier') {
      slot.sprite.setTexture(PATROL_HAZARD_TEXTURE_KEYS.CANDY_BARRIER);
      slot.baseScale = 0.96;
      slot.shadow.setDisplaySize(104, 18);
      slot.glow.setPosition(0, -48).setScale(0.58).setTint(0xff6b6b).setVisible(true);
    } else if (kind === 'xmas_tree') {
      slot.sprite.setTexture(PATROL_HAZARD_TEXTURE_KEYS.XMAS_TREE);
      slot.baseScale = 0.96;
      slot.shadow.setDisplaySize(82, 18);
      slot.glow.setPosition(0, -86).setScale(0.84).setTint(0xffe680).setVisible(true);
    } else {
      // Rampa navideña de vuelo: brillante, limpia y ligeramente debajo del coche en profundidad
      slot.sprite.setTexture(PATROL_HAZARD_TEXTURE_KEYS.FESTIVE_RAMP);
      slot.baseScale = 1.04;
      slot.shadow.setDisplaySize(126, 20);
      slot.glow.setPosition(28, -36).setScale(1.05).setTint(0xffe680).setVisible(true);
    }

    slot.sprite.setScale(slot.baseScale);
    slot.container.setDepth(this.computeRoadDepth(groundY, spec.isRamp ? -0.45 : 0));
  }

  /** Devuelve un elemento de obstáculo o rampa al pool inactivo. */
  private recycleHazard(item: HazardPoolItem): void {
    this.tweens.killTweensOf([item.container, item.sprite]);
    item.active = false;
    item.scattering = false;
    item.resolved = false;
    item.container.setVisible(false).setActive(false);
  }

  /** Calcula profundidad 2.5D en el rango [22..30] para ordenar correctamente vehículo y obstáculos. */
  private computeRoadDepth(groundY: number, bias = 0): number {
    const t = Phaser.Math.Clamp((groundY - 560) / 110, 0, 1);
    return 22 + t * 7.2 + bias;
  }

  /** Muestra un aviso flotante corto y alegre al despegar, librar o chocar un obstáculo. */
  private spawnFloatingCallout(x: number, y: number, message: string, color: string): void {
    const label = this.add
      .text(x, y, message, {
        fontFamily: 'system-ui, sans-serif',
        fontSize: '19px',
        fontStyle: 'bold',
        color,
        stroke: '#0d1a2a',
        strokeThickness: 5,
      })
      .setOrigin(0.5)
      .setDepth(45);

    this.tweens.add({
      targets: label,
      y: y - 56,
      alpha: 0,
      scale: 1.12,
      duration: 820,
      ease: 'Cubic.easeOut',
      onComplete: () => label.destroy(),
    });
  }

  /** Añade trauma de sacudida de cámara (se aplica con senos suaves y decae a cero). */
  private addCameraTrauma(amount: number): void {
    this.cameraTrauma = Phaser.Math.Clamp(this.cameraTrauma + amount, 0, 1);
  }

  /** Actualiza la sacudida suave de cámara basada en `trauma^2`. */
  private updateCameraShake(dt: number): void {
    if (this.cameraTrauma <= 0) {
      return;
    }
    this.cameraTrauma = Math.max(0, this.cameraTrauma - dt * 1.45);
    const shake = this.cameraTrauma * this.cameraTrauma;
    this.traumaClock += dt * 34;

    if (this.cameraTrauma <= 0.001) {
      this.cameraTrauma = 0;
      this.cameras.main.setScroll(0, 0);
      return;
    }

    const ox = Math.sin(this.traumaClock * 1.7) * 9 * shake;
    const oy = Math.sin(this.traumaClock * 2.3) * 6 * shake;
    this.cameras.main.setScroll(ox, oy);
  }

  /** Gestiona generación, desplazamiento y colisiones de obstáculos navideños y rampas. */
  private updateHazards(dt: number, baseDx: number): void {
    const { width } = this.scale;

    // 1. Generación espaciada por distancia recorrida (se detiene al divisar el Cuartel del Polo Norte)
    const allowNewSpawns =
      this.modeRules.targetDistanceMeters === null ||
      this.distanceMeters < this.modeRules.targetDistanceMeters - this.finishBaseSpawnLeadMeters;

    if (allowNewSpawns) {
      this.spawnDistanceAcc += baseDx;
      if (this.pendingFollowUp) {
        this.pendingFollowUp.delayPx -= baseDx;
        if (this.pendingFollowUp.delayPx <= 0) {
          this.spawnHazard(this.pendingFollowUp.kind, this.pendingFollowUp.laneY, width + 110);
          this.pendingFollowUp = null;
        }
      } else if (this.spawnDistanceAcc >= this.nextSpawnDistance) {
        this.spawnDistanceAcc = 0;
        const pick = pickNextHazardSpawn({
          spawnCount: this.spawnCount,
          lastLaneIndex: this.lastSpawnLane,
          randomValue: Math.random(),
          laneRandomValue: Math.random(),
        });
        this.spawnCount += 1;
        this.lastSpawnLane = pick.laneIndex;

        this.spawnHazard(pick.kind, pick.laneY, width + 120);

        // Si apareció una rampa navideña, coloca un obstáculo detrás para poder volarlo por encima
        const speedProfile = computeProgressiveSpeedProfile(this.distanceMeters, false);
        if (pick.kind === 'festive_ramp') {
          const followKinds: PatrolHazardKind[] = ['gift_stack', 'candy_barrier', 'snowman', 'xmas_tree'];
          const followKind = followKinds[this.spawnCount % followKinds.length];
          this.pendingFollowUp = {
            kind: followKind,
            laneIndex: pick.laneIndex,
            laneY: pick.laneY,
            delayPx: Math.round(255 + (speedProfile.cruiseSpeed - 210) * 0.35),
          };
          this.nextSpawnDistance = Phaser.Math.Between(
            speedProfile.spawnGapMinPx + 170,
            speedProfile.spawnGapMaxPx + 170
          );
        } else {
          this.nextSpawnDistance = Phaser.Math.Between(
            speedProfile.spawnGapMinPx,
            speedProfile.spawnGapMaxPx
          );
        }
      }
    }

    // 2. Desplazamiento sobre calzada, animación ligera y detección 2.5D con el vehículo
    const vehicleHalfWidth = 86 * this.vehicle.scaleX;
    for (const item of this.hazardPool) {
      if (!item.active) continue;

      if (!item.scattering) {
        item.container.x -= baseDx;
      }

      // Recicla al salir por el borde izquierdo
      if (item.container.x < -170) {
        this.recycleHazard(item);
        continue;
      }

      // Micro-animación festiva (balanceo en muñeco/pino y pulso brillante en rampas)
      item.wobblePhase += dt * (item.spec.isRamp ? 6.5 : 3.6);
      if (!item.scattering) {
        if (item.kind === 'snowman' || item.kind === 'xmas_tree') {
          item.sprite.setAngle(Math.sin(item.wobblePhase) * 2.8);
        }
        item.glow.setAlpha(
          item.spec.isRamp
            ? 0.55 + Math.sin(item.wobblePhase * 1.4) * 0.35
            : 0.35 + Math.sin(item.wobblePhase) * 0.22
        );
      }

      if (item.scattering) continue;

      const interaction = evaluateHazardInteraction({
        vehicleX: this.vehicle.x,
        vehicleY: this.vehicle.y,
        vehicleHalfWidth,
        airHeight: this.airState.height,
        hazardX: item.container.x,
        hazardY: item.laneY,
        spec: item.spec,
        alreadyResolved: item.resolved,
      });

      if (interaction === 'ramp_launch') {
        this.handleRampLaunch(item);
      } else if (interaction === 'cleared') {
        this.handleObstacleCleared(item);
      } else if (interaction === 'hit') {
        this.handleObstacleHit(item);
      }
    }
  }

  /** Lanza el vehículo a un vuelo cinematográfico al subir por una rampa navideña. */
  private handleRampLaunch(item: HazardPoolItem): void {
    const launched = triggerRampFlight(this.airState);
    if (!launched) {
      return;
    }

    item.resolved = true;
    if (!this.modeRules.tracksTimeOnly) {
      addPatrolPoints(this.scoreState, item.spec.bonusPoints);
    }
    this.rampFlights += 1;
    const boostProfile = computeProgressiveSpeedProfile(this.distanceMeters, true);
    this.scrollSpeed = Math.max(this.scrollSpeed, boostProfile.cruiseSpeed);

    const launchX = item.container.x + 28;
    const launchY = item.container.y - 26;
    this.starSparkEmitter.explode(22, launchX, launchY);
    this.burstSnowEmitter.explode(14, launchX - 18, item.container.y - 6);
    this.addCameraTrauma(0.28);
    const launchLabel = this.modeRules.tracksTimeOnly
      ? '¡VUELO NAVIDEÑO!'
      : `¡VUELO NAVIDEÑO! +${item.spec.bonusPoints}`;
    this.spawnFloatingCallout(this.vehicle.x + 20, this.vehicle.y - 76, launchLabel, '#ffe680');

    // Pulso alegre de la torreta acompañando el despegue
    this.vehicle.setTurretAngle(-15);
    this.time.delayedCall(340, () => {
      if (this.scene.isActive()) this.vehicle.setTurretAngle(8);
    });
    this.time.delayedCall(780, () => {
      if (this.scene.isActive()) this.vehicle.setTurretAngle(0);
    });
  }

  /** Otorga bonificación visual cuando el coche salta o vuela limpiamente sobre un obstáculo navideño. */
  private handleObstacleCleared(item: HazardPoolItem): void {
    item.resolved = true;
    const pts = this.airState.isRampFlight ? item.spec.bonusPoints + 40 : item.spec.bonusPoints;
    if (!this.modeRules.tracksTimeOnly) {
      addPatrolPoints(this.scoreState, pts);
    }
    this.jumpsCleared += 1;

    this.starSparkEmitter.explode(12, item.container.x, item.container.y - 54);
    const tag = this.modeRules.tracksTimeOnly
      ? this.airState.isRampFlight
        ? '¡VUELO!'
        : '¡SALTO!'
      : this.airState.isRampFlight
        ? `¡VUELO! +${pts}`
        : `¡SALTO! +${pts}`;
    this.spawnFloatingCallout(item.container.x, item.container.y - 84, tag, '#95f2c0');
  }

  /** Maneja el impacto festivo y amigable contra un obstáculo navideño sin bloquear el turno del kiosco. */
  private handleObstacleHit(item: HazardPoolItem): void {
    item.resolved = true;
    item.scattering = true;

    const hitX = item.container.x;
    const hitY = item.container.y - 28;
    this.burstSnowEmitter.explode(18, hitX, hitY);
    this.starSparkEmitter.explode(8, hitX, hitY - 10);

    // El obstáculo sale despedido de forma caricaturesca y luego regresa al pool
    this.tweens.add({
      targets: item.container,
      x: hitX + 185,
      y: item.container.y - 125,
      angle: 260,
      alpha: 0,
      duration: 540,
      ease: 'Cubic.easeOut',
      onComplete: () => this.recycleHazard(item),
    });

    if (this.hitInvulnSec > 0) {
      return;
    }

    // En Modo Minijuego resta puntos del marcador y descuenta 1 vida; en Modo Historia solo frena sin vidas
    const collision = this.modeRules.tracksTimeOnly
      ? null
      : applyObstacleCollision(this.scoreState, item.spec.collisionPenalty);
    if (collision) {
      this.refreshLivesHud(this.modeRules.hasLifeLimit);
    }

    this.hitInvulnSec = 0.9;
    const currentProfile = computeProgressiveSpeedProfile(this.distanceMeters, false);
    this.scrollSpeed = Math.max(currentProfile.minSpeed, this.scrollSpeed * 0.66);
    this.addCameraTrauma(0.38);

    const penaltyLabel = !collision
      ? '¡CUIDADO! SALTA CON ESPACIO'
      : `¡CHOQUE! -${collision.penaltyPoints} PTS  •  -1 VIDA`;
    this.spawnFloatingCallout(this.vehicle.x + 28, this.vehicle.y - 54, penaltyLabel, '#ff6b7a');

    // Parpadeo breve de invulnerabilidad para evitar choques consecutivos injustos
    this.tweens.killTweensOf(this.vehicle);
    this.vehicle.setAlpha(1);
    this.tweens.add({
      targets: this.vehicle,
      alpha: 0.52,
      duration: 95,
      yoyo: true,
      repeat: 3,
      onComplete: () => this.vehicle.setAlpha(1),
    });

    if (collision?.isGameOver) {
      this.finishPatrolRun('out_of_lives');
    }
  }

  /** Avanza y aplica la transición continua Día -> Tarde -> Noche -> Día. */
  private updateWeatherCycle(dt: number): void {
    if (this.autoCycleEnabled) {
      // Un ciclo completo Día -> Tarde -> Noche dura ~42 segundos
      this.cycleProgress = (this.cycleProgress + dt / 14) % 3;
    }

    const idxA = Math.floor(this.cycleProgress) % 3;
    const idxB = (idxA + 1) % 3;
    const frac = this.cycleProgress - Math.floor(this.cycleProgress);

    const palA = WEATHER_PALETTES[WEATHER_ORDER[idxA]];
    const palB = WEATHER_PALETTES[WEATHER_ORDER[idxB]];
    const p: WeatherPalette = interpolateWeather(palA, palB, frac);

    this.currentGroundTint = p.groundTint;
    this.currentWeatherPalette = p;
    this.worldMap.applyPalette(p);
    this.northPoleFinishBase?.applyWeatherTint(p);
    this.snowEmitter.setParticleTint(p.snowTint);
    this.vehicle.setWeatherHeadlightBoost(p.headlightBoost);
    for (const item of this.hazardPool) {
      if (item.active) {
        item.sprite.setTint(p.groundTint);
      }
    }
    const zoneLabel = this.northPoleFinishBase
      ? 'CUARTEL POLO NORTE'
      : this.worldMap.getCurrentZoneLabel();
    this.hudCycleText.setText(`${zoneLabel}  •  ${p.label}`);
  }

  public update(time: number, delta: number): void {
    const dt = Math.min(delta / 1000, 0.05);

    if (this.hitInvulnSec > 0) {
      this.hitInvulnSec = Math.max(0, this.hitInvulnSec - dt);
    }

    // 1. Entrada de conducción Arcade (o desaceleración suave si ya se completó la meta de 3,000 m)
    let throttleInput = 0;
    if (this.missionCompleted) {
      this.scrollSpeed = Phaser.Math.Linear(this.scrollSpeed, 0, dt * 3.4);
      if (this.scrollSpeed < 2) this.scrollSpeed = 0;
      this.vehicleBody.setVelocity(0, 0);
    } else {
      const accelRight = this.cursors.right.isDown || this.keyD.isDown;
      const brakeLeft = this.cursors.left.isDown || this.keyA.isDown;
      const moveUp = this.cursors.up.isDown || this.keyW.isDown;
      const moveDown = this.cursors.down.isDown || this.keyS.isDown;
      throttleInput = accelRight ? 1 : brakeLeft ? -1 : 0;

      const isRampBoost = this.airState.rampBoostSec > 0;
      const speedProfile = computeProgressiveSpeedProfile(this.distanceMeters, isRampBoost);

      // Anuncia de forma clara cada nuevo nivel de velocidad progresiva (cada 500 m)
      if (speedProfile.tier > this.currentSpeedTier) {
        this.currentSpeedTier = speedProfile.tier;
        this.spawnFloatingCallout(
          this.vehicle.x + 24,
          this.vehicle.y - 84,
          `⚡ ¡VELOCIDAD NIVEL ${this.currentSpeedTier}!`,
          '#7ce8ff'
        );
      }

      if (accelRight) {
        this.scrollSpeed = Phaser.Math.Clamp(
          this.scrollSpeed + 280 * dt,
          speedProfile.minSpeed,
          speedProfile.maxSpeed
        );
        this.vehicleBody.setVelocityX(145);
      } else if (brakeLeft) {
        this.scrollSpeed = Phaser.Math.Clamp(
          this.scrollSpeed - 310 * dt,
          speedProfile.minSpeed,
          speedProfile.maxSpeed
        );
        this.vehicleBody.setVelocityX(-145);
      } else {
        // Velocidad crucero progresiva que aumenta conforme avanza el recorrido
        this.scrollSpeed = Phaser.Math.Linear(this.scrollSpeed, speedProfile.cruiseSpeed, dt * 1.9);
        this.vehicleBody.setVelocityX(0);
      }

      const laneControlFactor = this.airState.height > 4 ? 0.72 : 1;
      if (moveUp) {
        this.vehicleBody.setVelocityY(-165 * laneControlFactor);
      } else if (moveDown) {
        this.vehicleBody.setVelocityY(165 * laneControlFactor);
      } else {
        this.vehicleBody.setVelocityY(0);
      }
    }

    // 2. Simulación vertical 2.5D (salto manual, planeo de rampa y aterrizaje amortiguado)
    const airResult = stepVehicleAir(this.airState, dt);
    const vehicleGroundY = this.vehicle.y + VEHICLE_GROUND_OFFSET_Y * this.vehicle.scaleY;

    if (airResult.bufferedJumpTriggered) {
      this.burstSnowEmitter.explode(10, this.vehicle.x, vehicleGroundY - 4);
      this.addCameraTrauma(0.11);
    } else if (airResult.justLanded) {
      const snowCount = Math.round(10 + airResult.impactStrength * 14);
      this.burstSnowEmitter.explode(snowCount, this.vehicle.x - 18, vehicleGroundY - 4);
      this.burstSnowEmitter.explode(Math.round(snowCount * 0.7), this.vehicle.x + 42, vehicleGroundY - 4);
      this.addCameraTrauma(0.12 + airResult.impactStrength * 0.22);
    }

    // Estela de chispas doradas mientras vuela impulsado por una rampa
    if (this.airState.isRampFlight && this.airState.height > 14) {
      this.flightTrailClock += dt;
      if (this.flightTrailClock >= 0.045) {
        this.flightTrailClock = 0;
        const exhaust = this.vehicle.getExhaustWorldPoint();
        this.starSparkEmitter.explode(2, exhaust.x, exhaust.y);
      }
    }

    // 3. Desplazamiento parallax multicapa del mapa, cronómetro, arco de meta y obstáculos navideños
    const baseDx = this.scrollSpeed * dt;
    if (!this.missionCompleted) {
      this.elapsedTimeSec += dt;
      this.distanceMeters += baseDx * 0.08;

      if (!this.modeRules.tracksTimeOnly) {
        // En Modo Minijuego otorga +5 pts por cada 25 m de avance continuo para el ranking
        while (this.distanceMeters >= this.nextDistancePointsMark) {
          addPatrolPoints(this.scoreState, 5);
          this.nextDistancePointsMark += PATROL_DISTANCE_POINTS_STEP_METERS;
        }
      }

      if (this.modeRules.targetDistanceMeters !== null) {
        const goalMeters = this.modeRules.targetDistanceMeters;
        this.drawKioskProgressBar();
        // Despliega el Cuartel Militar del Polo Norte al entrar al tramo final antes de la meta
        if (this.distanceMeters >= goalMeters - this.finishBaseSpawnLeadMeters) {
          this.spawnFinishLineBanner(goalMeters);
        }
        if (isKioskGoalReached(this.distanceMeters, true, goalMeters)) {
          this.finishPatrolRun('goal_reached');
        }
      }
    }
    this.worldMap.update(delta, this.scrollSpeed);
    if (this.northPoleFinishBase) {
      const targetMeters = this.modeRules.targetDistanceMeters ?? this.storyTargetDistanceMeters;
      if (!this.missionCompleted) {
        // Sincroniza exactamente el avance del cuartel con los metros restantes hacia la meta
        const syncedX = FINISH_LINE_GOAL_X + Math.max(0, targetMeters - this.distanceMeters) * 12.5;
        this.northPoleFinishBase.setX(syncedX);
      } else {
        // Al frenar tras cruzar la meta mantiene el cuartel y a Santa centrados en cuadro
        const nextX = Math.max(FINISH_BASE_REST_MIN_X, this.northPoleFinishBase.getX() - baseDx);
        this.northPoleFinishBase.setX(nextX);
      }
      this.northPoleFinishBase.update(time, delta);
    }
    if (!this.missionCompleted) {
      this.updateHazards(dt, baseDx);
    }

    // 4. Sincroniza ruedas, vuelo 2.5D y torreta rítmica del vehículo
    const effectiveSpeed = this.scrollSpeed + this.vehicleBody.velocity.x * 0.5;
    this.vehicle.setSpeed(effectiveSpeed);
    this.vehicle.setMotionContext({
      throttleInput,
      lateralVelocity: this.vehicleBody.velocity.y,
      airState: this.airState,
    });
    const desiredWheel: WheelMode = effectiveSpeed > 320 ? 'motion' : this.preferredWheelMode;
    if (this.vehicle.getWheelMode() !== desiredWheel) {
      this.vehicle.setWheelMode(desiredWheel);
    }
    this.vehicle.updateVehicle(time, delta);

    // Ordenamiento de profundidad 2.5D según carril (eleva ligeramente el coche al cruzar en el aire)
    const airDepthBias = this.airState.height > 34 ? 1.35 : 0;
    this.vehicle.setDepth(this.computeRoadDepth(vehicleGroundY, airDepthBias));

    // 5. Actualiza emisor de vapor desde el escape real (incluyendo altura de vuelo)
    const exhaust = this.vehicle.getExhaustWorldPoint();
    this.exhaustEmitter.setPosition(exhaust.x, exhaust.y);

    // 6. Sacudida de cámara por trauma, ciclo climático y telemetría HUD
    this.updateCameraShake(dt);
    this.updateWeatherCycle(dt);

    const fps = Math.round(this.game.loop.actualFps);
    const kmh = Math.round(effectiveSpeed * 0.18);
    const targetMeters = this.modeRules.targetDistanceMeters;
    const distLabel =
      targetMeters !== null
        ? `${Math.min(targetMeters, Math.floor(this.distanceMeters))}/${targetMeters}m`
        : `${Math.floor(this.distanceMeters)}m`;
    const airBadge = this.missionCompleted
      ? this.finishReason === 'goal_reached'
        ? ' | ★ META'
        : ' | ✕ FIN'
      : this.airState.isRampFlight
        ? ' | ✦ VUELO'
        : this.airState.height > 2
          ? ' | ▲ AIRE'
          : '';
    const metricLabel = this.modeRules.tracksTimeOnly
      ? `TIEMPO: ${formatElapsedTime(this.elapsedTimeSec)}`
      : `PTS: ${this.scoreState.score}`;
    this.hudStatusText.setText(
      `VEL: ${kmh} km/h | DIST: ${distLabel} | ${metricLabel} | S:${this.jumpsCleared} R:${this.rampFlights}${airBadge} | ${fps} FPS`
    );
  }
}
