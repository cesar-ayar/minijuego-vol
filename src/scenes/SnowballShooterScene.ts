// SnowballShooterScene: Minijuego 4 — Patrulla de Bolas de Nieve (Shooter táctico navideño)

import Phaser from 'phaser';
import {
  WEATHER_ORDER,
  WEATHER_PALETTES,
  interpolateWeather,
  type WeatherPalette,
} from '@/config/weather';
import { TacticalCharacter } from '@/entities/TacticalCharacter';
import { TacticalVehicle } from '@/entities/TacticalVehicle';
import {
  DEFAULT_PLAYABLE_CHARACTER,
  getPlayableCharacterOption,
  normalizePlayableCharacter,
} from '@/rules/characterSelection';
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
import {
  SHOOTER_ARENA,
  SNOWBALL_SHOOTER_GAME_NAME,
  SNOWBALL_SHOOTER_MAX_LIVES,
  SNOWBALL_STORY_TARGET_ELIMINATIONS,
  SNOWBALL_SUPER_CHARGE_MAX,
  computeShooterAccuracyPercent,
  computeSnowballComboMultiplier,
  computeSnowballStoryProgress,
  createSnowballShooterState,
  fireSnowball,
  resolveSnowballShooterMode,
  stepSnowballShooter,
  triggerSuperSnowballBurst,
  type ShooterTargetKind,
  type ShooterTargetModel,
  type SnowballShooterLaunchSource,
  type SnowballShooterMode,
  type SnowballShooterState,
} from '@/rules/snowballShooterGameplay';
import { normalizeVehicleId } from '@/rules/vehicleSelection';
import {
  ATLAS_KEYS,
  SCENE_KEYS,
  type CharacterExpression,
  type CharacterGesture,
  type PlayableCharacterId,
  type VehicleId,
  type WeatherPhase,
  type WheelMode,
} from '@/types/game';
import { TacticalButton } from '@/ui/TacticalButton';
import {
  PATROL_HAZARD_TEXTURE_KEYS,
  ensurePatrolHazardTextures,
} from '@/world/PatrolHazardTextures';
import { SnowballRangeBackdrop } from '@/world/SnowballRangeBackdrop';
import {
  SNOWBALL_TEXTURE_KEYS,
  ensureSnowballShooterTextures,
} from '@/world/SnowballShooterTextures';

/** Datos opcionales al iniciar o reiniciar `SnowballShooterScene`. */
export interface SnowballShooterSceneData {
  kioskMode?: boolean;
  gameMode?: SnowballShooterMode;
  launchSource?: SnowballShooterLaunchSource;
  storyTargetEliminations?: number;
}

/** Ranura reciclable (object pooling) para dibujar blancos navideños sin allocs por frame. */
interface TargetVisualSlot {
  assignedId: number | null;
  container: Phaser.GameObjects.Container;
  glow: Phaser.GameObjects.Image;
  sprite: Phaser.GameObjects.Image;
  hpBarGraphics: Phaser.GameObjects.Graphics;
  flashRemainingSec: number;
}

/** Ranura reciclable (object pooling) para proyectiles de bola de nieve. */
interface ProjectileVisualSlot {
  assignedId: number | null;
  sprite: Phaser.GameObjects.Image;
  trailGlow: Phaser.GameObjects.Image;
}

const TARGET_POOL_SIZE = 18;
const PROJECTILE_POOL_SIZE = 28;
const VEHICLE_BASE_X = 188;
const VEHICLE_BASE_Y = 556;
const ESCORT_X = 68;
const ESCORT_Y = 638;
const CONVOY_CRUISE_SPEED = 175;
const KEYBOARD_AIM_SPEED = 560;

/**
 * Minijuego 4: Patrulla de Bolas de Nieve (`snowball`).
 * Shooter táctico navideño adaptado al vehículo elegido (Ocelot, Cheyenne o Humvee):
 * - Apunta con ratón o teclas de dirección / `WASD`.
 * - Dispara bolas de nieve con clic izquierdo o `Espacio`.
 * - Carga y libera la **Súper Ráfaga Navideña** con clic derecho, `[E]` o el botón HUD.
 * - Modo Historia: 24 blancos sin Game Over punitivo hacia el video final y carta PNG.
 * - Modo Minijuego: oleadas ilimitadas con ciclo Día/Tarde/Noche, 3 vidas y ranking oficial.
 */
export class SnowballShooterScene extends Phaser.Scene {
  private backdrop!: SnowballRangeBackdrop;
  private vehicle!: TacticalVehicle;
  private escort!: TacticalCharacter;

  private selectedCharacter: PlayableCharacterId = DEFAULT_PLAYABLE_CHARACTER;
  private selectedVehicle: VehicleId = 'ocelot';
  private wheelMode: WheelMode = 'chains';

  // Estado puro de reglas
  private state!: SnowballShooterState;
  private kioskMode = true;
  private gameMode: SnowballShooterMode = 'story';
  private launchSource: SnowballShooterLaunchSource = 'letter';
  private storyTargetEliminations = SNOWBALL_STORY_TARGET_ELIMINATIONS;

  // Ciclo climático suave Día → Tarde → Noche
  private weatherProgress = 2; // Inicia en noche invernal y cicla suavemente
  private autoWeatherEnabled = true;

  // Partículas
  private snowEmitter!: Phaser.GameObjects.Particles.ParticleEmitter;
  private iceBurstEmitter!: Phaser.GameObjects.Particles.ParticleEmitter;
  private starBurstEmitter!: Phaser.GameObjects.Particles.ParticleEmitter;
  private muzzlePuffEmitter!: Phaser.GameObjects.Particles.ParticleEmitter;

  // Pools visuales reutilizables
  private targetPool: TargetVisualSlot[] = [];
  private projectilePool: ProjectileVisualSlot[] = [];

  // Mira táctica y línea de apuntado
  private aimX = 820;
  private aimY = 360;
  private crosshair!: Phaser.GameObjects.Image;
  private sightlineGraphics!: Phaser.GameObjects.Graphics;
  private isPointerFireHeld = false;
  private cursors?: Phaser.Types.Input.Keyboard.CursorKeys;
  private wasdKeys?: {
    W: Phaser.Input.Keyboard.Key;
    A: Phaser.Input.Keyboard.Key;
    S: Phaser.Input.Keyboard.Key;
    D: Phaser.Input.Keyboard.Key;
    SPACE: Phaser.Input.Keyboard.Key;
    E: Phaser.Input.Keyboard.Key;
  };

  // HUD superior y barra de Súper Ráfaga
  private hudStatusText!: Phaser.GameObjects.Text;
  private hudLivesText!: Phaser.GameObjects.Text;
  private hudWeatherText!: Phaser.GameObjects.Text;
  private storyProgressFill?: Phaser.GameObjects.Graphics;
  private superBarFill!: Phaser.GameObjects.Graphics;
  private superBarLabel!: Phaser.GameObjects.Text;
  private superTriggerZone!: Phaser.GameObjects.Zone;
  private defenseFlashSec = 0;

  // Cámara, temporizadores y cierre
  private cameraTrauma = 0;
  private traumaClock = 0;
  private pulseClock = 0;
  private escortReactionTimer?: Phaser.Time.TimerEvent;
  private isTypingRankingName = false;
  private isTransitioningOutro = false;
  private finishInputReady = false;
  private rankingFormDom?: Phaser.GameObjects.DOMElement;

  constructor() {
    super(SCENE_KEYS.SNOWBALL_SHOOTER);
  }

  public init(data?: SnowballShooterSceneData): void {
    const registryKiosk = this.registry.get('kioskMode');
    this.kioskMode =
      typeof data?.kioskMode === 'boolean' ? data.kioskMode : registryKiosk !== false;

    const rawSource = (data?.launchSource ?? this.registry.get('launchSource')) as
      | SnowballShooterLaunchSource
      | undefined;
    const rawExplicitMode = (data?.gameMode ?? this.registry.get('gameMode')) as
      | SnowballShooterMode
      | undefined;
    const hasChristmasLetter = Boolean(this.registry.get('christmasLetter'));

    this.gameMode = resolveSnowballShooterMode({
      launchSource: rawSource ?? null,
      explicitMode: rawExplicitMode ?? null,
      hasChristmasLetter,
    });
    this.launchSource =
      rawSource ?? (this.gameMode === 'story' ? 'letter' : 'minigames_panel');
    this.storyTargetEliminations =
      data?.storyTargetEliminations ?? SNOWBALL_STORY_TARGET_ELIMINATIONS;

    this.selectedCharacter = normalizePlayableCharacter(this.registry.get('selectedCharacter'));
    this.selectedVehicle = normalizeVehicleId(this.registry.get('selectedVehicle'));
    this.wheelMode = (this.registry.get('wheelMode') as WheelMode) || 'chains';

    const initialWeather = (this.registry.get('weatherPhase') as WeatherPhase) || 'night';
    const weatherIdx = WEATHER_ORDER.indexOf(initialWeather);
    this.weatherProgress = weatherIdx >= 0 ? weatherIdx : 2;
    this.autoWeatherEnabled = true;

    this.state = createSnowballShooterState({
      mode: this.gameMode,
      vehicleId: this.selectedVehicle,
      storyTargetEliminations: this.storyTargetEliminations,
      maxLives: SNOWBALL_SHOOTER_MAX_LIVES,
    });

    this.targetPool = [];
    this.projectilePool = [];
    this.aimX = 820;
    this.aimY = 360;
    this.isPointerFireHeld = false;
    this.defenseFlashSec = 0;
    this.cameraTrauma = 0;
    this.traumaClock = 0;
    this.pulseClock = 0;
    this.escortReactionTimer = undefined;
    this.isTypingRankingName = false;
    this.isTransitioningOutro = false;
    this.finishInputReady = false;
    this.rankingFormDom = undefined;
    this.storyProgressFill = undefined;
  }

  public create(): void {
    this.cameras.main.setBackgroundColor('#091426');
    this.cameras.main.fadeIn(260, 6, 10, 18);

    // Garantiza texturas cel-shaded cacheadas una sola vez en GPU
    ensurePatrolHazardTextures(this);
    ensureSnowballShooterTextures(this);

    this.backdrop = new SnowballRangeBackdrop(this);
    this.buildParticles();
    this.buildConvoyAndEscort();
    this.buildObjectPools();
    this.buildCrosshairAndSightline();
    this.buildTopHud();
    this.buildSuperChargeWidget();
    this.buildFooterHints();
    this.bindInputs();

    this.updateWeatherCycle(0);
    this.refreshHudMetrics();

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.cleanupSceneResources());
  }

  /** Construye emisores de nieve ambiental, chispas doradas, fragmentos de hielo y vapor de cañón. */
  private buildParticles(): void {
    const { width } = this.scale;

    this.snowEmitter = this.add
      .particles(0, 0, ATLAS_KEYS.ENTITIES, {
        frame: 'fx_snowflake',
        x: { min: -40, max: width + 40 },
        y: -16,
        lifespan: 6800,
        speedY: { min: 38, max: 82 },
        speedX: { min: -70, max: -22 },
        scale: { start: 0.3, end: 0.1 },
        alpha: { start: 0.78, end: 0.15 },
        frequency: 85,
        quantity: 1,
      })
      .setDepth(33);

    this.iceBurstEmitter = this.add
      .particles(0, 0, SNOWBALL_TEXTURE_KEYS.ICE_SHARD, {
        speed: { min: 90, max: 270 },
        angle: { min: 0, max: 360 },
        scale: { start: 0.95, end: 0.15 },
        alpha: { start: 1, end: 0 },
        rotate: { min: 0, max: 360 },
        lifespan: { min: 280, max: 520 },
        gravityY: 220,
        emitting: false,
      })
      .setDepth(42);

    this.starBurstEmitter = this.add
      .particles(0, 0, PATROL_HAZARD_TEXTURE_KEYS.STAR_SPARK, {
        speed: { min: 80, max: 260 },
        angle: { min: 0, max: 360 },
        scale: { start: 1.05, end: 0.15 },
        alpha: { start: 1, end: 0 },
        lifespan: { min: 340, max: 620 },
        blendMode: Phaser.BlendModes.ADD,
        emitting: false,
      })
      .setDepth(43);

    this.muzzlePuffEmitter = this.add
      .particles(0, 0, ATLAS_KEYS.ENTITIES, {
        frame: 'fx_exhaust_puff',
        speed: { min: 60, max: 160 },
        angle: { min: -35, max: 35 },
        scale: { start: 0.48, end: 0.9 },
        alpha: { start: 0.72, end: 0 },
        lifespan: { min: 180, max: 320 },
        tint: 0xdff4ff,
        emitting: false,
      })
      .setDepth(28);
  }

  /** Instancia el vehículo táctico elegido con torreta apuntable y al comandante guía (Bravo/Victoria). */
  private buildConvoyAndEscort(): void {
    const sirensOn = this.registry.get('sirensOn') !== false;
    const xmasLightsOn = this.registry.get('xmasLightsOn') !== false;
    const headlightsOn = this.registry.get('headlightsOn') !== false;
    const holidayKitVisible = this.registry.get('holidayKitVisible') !== false;

    this.vehicle = new TacticalVehicle(this, VEHICLE_BASE_X, VEHICLE_BASE_Y, {
      vehicleId: this.selectedVehicle,
      view: 'right',
      wheelMode: this.wheelMode,
      sirensOn,
      xmasLightsOn,
      headlightsOn,
      holidayKitVisible,
    });
    this.vehicle.setScale(this.vehicle.scaleX * 0.74);
    this.vehicle.setDepth(24);
    this.vehicle.setTurretRhythmEnabled(false);
    this.vehicle.setSpeed(CONVOY_CRUISE_SPEED);

    this.escort = new TacticalCharacter(this, ESCORT_X, ESCORT_Y, {
      characterId: this.selectedCharacter,
      facing: 'right',
      gesture: 'salute',
      expression: 'happy',
    });
    this.escort.setScale(0.42);
    this.escort.setDepth(26);
  }

  /** Pre-asigna los contenedores reciclables de blancos y proyectiles (object pooling a 60 FPS). */
  private buildObjectPools(): void {
    for (let i = 0; i < TARGET_POOL_SIZE; i++) {
      const container = this.add.container(-200, -200).setDepth(25).setVisible(false);
      const glow = this.add
        .image(0, 0, ATLAS_KEYS.ENTITIES, 'fx_glow_warm')
        .setScale(1.1)
        .setAlpha(0.28)
        .setBlendMode(Phaser.BlendModes.ADD);
      const sprite = this.add.image(0, 0, SNOWBALL_TEXTURE_KEYS.ICE_TARGET);
      const hpBarGraphics = this.add.graphics();
      container.add([glow, sprite, hpBarGraphics]);

      this.targetPool.push({
        assignedId: null,
        container,
        glow,
        sprite,
        hpBarGraphics,
        flashRemainingSec: 0,
      });
    }

    for (let i = 0; i < PROJECTILE_POOL_SIZE; i++) {
      const trailGlow = this.add
        .image(-200, -200, ATLAS_KEYS.ENTITIES, 'fx_glow_warm')
        .setScale(0.5)
        .setAlpha(0.45)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setDepth(27)
        .setVisible(false);
      const sprite = this.add
        .image(-200, -200, SNOWBALL_TEXTURE_KEYS.SNOWBALL)
        .setDepth(29)
        .setVisible(false);

      this.projectilePool.push({
        assignedId: null,
        sprite,
        trailGlow,
      });
    }
  }

  /** Crea la mira táctica navideña y la línea punteada de trayectoria desde la torreta. */
  private buildCrosshairAndSightline(): void {
    this.sightlineGraphics = this.add.graphics().setDepth(26);
    this.crosshair = this.add
      .image(this.aimX, this.aimY, SNOWBALL_TEXTURE_KEYS.CROSSHAIR)
      .setDepth(48);
  }

  /** Construye el HUD superior de telemetría, vidas/progreso y controles rápidos de kiosco. */
  private buildTopHud(): void {
    const { width } = this.scale;
    const isStory = this.state.modeRules.mode === 'story';

    const bar = this.add.graphics().setDepth(50);
    bar.fillStyle(0x091628, 0.9);
    bar.fillRoundedRect(16, 12, width - 32, 92, 14);
    bar.lineStyle(2.4, isStory ? 0x45c4b0 : 0xf2c14e, 0.94);
    bar.strokeRoundedRect(16, 12, width - 32, 92, 14);

    // Identidad del minijuego y arma del vehículo elegido
    const vehicleName = this.vehicle.getSpec().displayName;
    const modeTag = isStory ? 'MODO HISTORIA' : 'MODO MINIJUEGO • RANKING';
    this.add
      .text(
        34,
        24,
        `❄  PATRULLA DE BOLAS DE NIEVE  •  ${modeTag}`,
        {
          fontFamily: 'system-ui, sans-serif',
          fontSize: '18px',
          fontStyle: 'bold',
          color: '#ffe082',
        }
      )
      .setDepth(52);

    this.add
      .text(
        34,
        50,
        `${vehicleName} — ${this.state.vehicleProfile.weaponLabel} (${this.state.vehicleProfile.perkLabel})`,
        {
          fontFamily: 'system-ui, sans-serif',
          fontSize: '13px',
          fontStyle: 'bold',
          color: '#9fd8ff',
        }
      )
      .setDepth(52);

    this.hudStatusText = this.add
      .text(34, 72, '', {
        fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
        fontSize: '14px',
        fontStyle: 'bold',
        color: '#e8f6ff',
      })
      .setDepth(52);

    // Derecha superior: vidas (Minijuego) o barra de progreso hacia meta (Historia)
    this.hudWeatherText = this.add
      .text(width - 216, 26, 'NOCHE INVERNAL', {
        fontFamily: 'system-ui, sans-serif',
        fontSize: '12px',
        fontStyle: 'bold',
        color: '#a8d5ff',
      })
      .setOrigin(1, 0)
      .setDepth(52);

    if (this.state.modeRules.hasLifeLimit) {
      this.hudLivesText = this.add
        .text(width - 216, 52, '', {
          fontFamily: 'system-ui, sans-serif',
          fontSize: '18px',
          fontStyle: 'bold',
          color: '#ff909e',
        })
        .setOrigin(1, 0)
        .setDepth(52);
    } else {
      this.hudLivesText = this.add
        .text(width - 216, 46, 'SIN GAME OVER • PROGRESO HISTORIA', {
          fontFamily: 'system-ui, sans-serif',
          fontSize: '12px',
          fontStyle: 'bold',
          color: '#8cf0c8',
        })
        .setOrigin(1, 0)
        .setDepth(52);

      const track = this.add.graphics().setDepth(51);
      track.fillStyle(0x06101d, 0.95);
      track.fillRoundedRect(width - 456, 68, 240, 16, 7);
      track.lineStyle(1.8, 0x45c4b0, 0.85);
      track.strokeRoundedRect(width - 456, 68, 240, 16, 7);
      this.storyProgressFill = this.add.graphics().setDepth(52);
    }

    const exitLabel =
      this.launchSource === 'minigames_panel'
        ? '← Panel [ESC]'
        : this.launchSource === 'showroom'
          ? '← Showroom'
          : '← Salir [ESC]';
    new TacticalButton(this, width - 112, 58, {
      label: exitLabel,
      width: 164,
      height: 40,
      accentColor: 0x5c9ce6,
      onClick: () => this.exitScene(),
    }).setDepth(54);
  }

  /** Construye el medidor interactivo de Súper Ráfaga Navideña en la parte inferior izquierda. */
  private buildSuperChargeWidget(): void {
    const x = 32;
    const y = 654;
    const w = 310;
    const h = 44;

    const frame = this.add.graphics().setDepth(50);
    frame.fillStyle(0x0a192e, 0.92);
    frame.fillRoundedRect(x, y, w, h, 12);
    frame.lineStyle(2.2, 0xf2c14e, 0.9);
    frame.strokeRoundedRect(x, y, w, h, 12);

    this.superBarFill = this.add.graphics().setDepth(51);
    this.superBarLabel = this.add
      .text(x + w / 2, y + h / 2, '★ SÚPER RÁFAGA: 0%', {
        fontFamily: 'system-ui, sans-serif',
        fontSize: '13px',
        fontStyle: 'bold',
        color: '#ffe680',
      })
      .setOrigin(0.5)
      .setDepth(52);

    this.superTriggerZone = this.add
      .zone(x + w / 2, y + h / 2, w, h)
      .setDepth(53)
      .setInteractive({ useHandCursor: true });
    this.superTriggerZone.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      pointer.event?.stopPropagation();
      this.tryActivateSuperBurst();
    });
  }

  /** Construye la barra compacta de controles en la parte inferior derecha. */
  private buildFooterHints(): void {
    const hintBg = this.add.graphics().setDepth(50);
    hintBg.fillStyle(0x091628, 0.86);
    hintBg.fillRoundedRect(362, 658, 896, 36, 10);
    hintBg.lineStyle(1.6, 0x3b6388, 0.8);
    hintBg.strokeRoundedRect(362, 658, 896, 36, 10);

    this.add
      .text(
        810,
        676,
        'APUNTAR: Ratón / Flechas / WASD   •   DISPARAR: Clic Izq. / Espacio   •   SÚPER RÁFAGA: Clic Der. / [E]   •   CLIMA: [T]',
        {
          fontFamily: 'system-ui, sans-serif',
          fontSize: '12px',
          fontStyle: 'bold',
          color: '#c4e3ff',
        }
      )
      .setOrigin(0.5)
      .setDepth(52);
  }

  /** Enlaza controles de ratón (clic izquierdo/derecho) y teclado (`WASD`, flechas, `Espacio`, `E`, `T`, `R`, `ESC`). */
  private bindInputs(): void {
    this.input.mouse?.disableContextMenu();

    this.input.on('pointermove', (pointer: Phaser.Input.Pointer) => {
      if (this.state.finished) return;
      this.setAimPoint(pointer.x, pointer.y);
    });

    this.input.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      if (this.state.finished) return;
      // Ignora clics dentro de la barra superior o sobre el botón de súper ráfaga
      if (pointer.y < 108) return;
      if (pointer.y > 646 && pointer.x < 350) return;

      this.setAimPoint(pointer.x, pointer.y);
      if (pointer.rightButtonDown()) {
        this.tryActivateSuperBurst();
      } else {
        this.isPointerFireHeld = true;
        this.tryFirePrimarySnowball();
      }
    });

    this.input.on('pointerup', () => {
      this.isPointerFireHeld = false;
    });

    const kb = this.input.keyboard;
    if (!kb) return;

    this.cursors = kb.createCursorKeys();
    this.wasdKeys = {
      W: kb.addKey(Phaser.Input.Keyboard.KeyCodes.W),
      A: kb.addKey(Phaser.Input.Keyboard.KeyCodes.A),
      S: kb.addKey(Phaser.Input.Keyboard.KeyCodes.S),
      D: kb.addKey(Phaser.Input.Keyboard.KeyCodes.D),
      SPACE: kb.addKey(Phaser.Input.Keyboard.KeyCodes.SPACE),
      E: kb.addKey(Phaser.Input.Keyboard.KeyCodes.E),
    };

    kb.on('keydown-E', () => {
      if (this.isTypingRankingName || this.state.finished) return;
      this.tryActivateSuperBurst();
    });

    kb.on('keydown-T', () => {
      if (this.isTypingRankingName || this.state.finished) return;
      this.cycleManualWeather();
    });

    kb.on('keydown-R', () => {
      if (this.isTypingRankingName) return;
      if (this.state.finished && this.finishInputReady) {
        this.restartCurrentMode();
      }
    });

    kb.on('keydown-ESC', () => {
      if (this.isTypingRankingName) return;
      if (!this.state.finished || this.finishInputReady) {
        this.exitScene();
      }
    });
  }

  /** Actualiza la posición de mira acotada al campo de tiro derecho. */
  private setAimPoint(x: number, y: number): void {
    this.aimX = Phaser.Math.Clamp(x, SHOOTER_ARENA.DEFENSE_LINE_X + 20, 1252);
    this.aimY = Phaser.Math.Clamp(y, 124, 636);
  }

  /** Intenta lanzar una bola de nieve desde la torreta del vehículo hacia la mira. */
  private tryFirePrimarySnowball(): void {
    if (this.state.finished) return;
    const muzzle = this.vehicle.getTurretMuzzleWorldPoint();
    const outcome = fireSnowball(this.state, muzzle.x, muzzle.y, this.aimX, this.aimY);
    if (!outcome.fired) return;

    this.vehicle.pulseTurretRecoil(false);
    this.muzzlePuffEmitter.explode(4, muzzle.x + 8, muzzle.y);
    this.pulseCrosshairRecoil(1.24);
  }

  /** Intenta liberar la Súper Ráfaga Navideña cuando el medidor alcanza el 100%. */
  private tryActivateSuperBurst(): void {
    if (this.state.finished) return;
    const muzzle = this.vehicle.getTurretMuzzleWorldPoint();
    const burst = triggerSuperSnowballBurst(this.state, muzzle.x, muzzle.y, this.aimX, this.aimY);
    if (!burst.activated) return;

    this.vehicle.pulseTurretRecoil(true);
    this.muzzlePuffEmitter.explode(10, muzzle.x + 10, muzzle.y);
    this.starBurstEmitter.explode(14, muzzle.x + 14, muzzle.y);
    this.addCameraTrauma(0.32);
    this.pulseCrosshairRecoil(1.42);
    this.triggerEscortReaction('thumbsup', 'happy', 900);
    this.spawnFloatingCallout(muzzle.x + 90, muzzle.y - 42, '★ ¡SÚPER RÁFAGA NAVIDEÑA! ★', '#ffe680');
  }

  /** Aplica una expansión rápida con retorno elástico en la mira al disparar. */
  private pulseCrosshairRecoil(peakScale: number): void {
    this.tweens.killTweensOf(this.crosshair);
    this.crosshair.setScale(peakScale);
    this.tweens.add({
      targets: this.crosshair,
      scale: 1,
      duration: 130,
      ease: 'Back.easeOut',
    });
  }

  /** Resuelve la textura cel-shaded correspondiente al tipo de blanco y su estado de daño. */
  private getTargetTextureKey(target: ShooterTargetModel): string {
    const damaged = target.hp < target.maxHp;
    switch (target.kind) {
      case 'snowman_drone':
        return damaged
          ? SNOWBALL_TEXTURE_KEYS.SNOWMAN_CRACKED
          : SNOWBALL_TEXTURE_KEYS.SNOWMAN_DRONE;
      case 'ice_mound':
        return damaged
          ? SNOWBALL_TEXTURE_KEYS.ICE_MOUND_CRACKED
          : SNOWBALL_TEXTURE_KEYS.ICE_MOUND;
      case 'golden_balloon':
        return SNOWBALL_TEXTURE_KEYS.GOLDEN_BALLOON;
      case 'frost_orb':
        return SNOWBALL_TEXTURE_KEYS.FROST_ORB;
      default:
        return SNOWBALL_TEXTURE_KEYS.ICE_TARGET;
    }
  }

  /** Sincroniza el pool visual de blancos con `state.targets` sin crear ni destruir nodos por cuadro. */
  private syncTargetPool(dt: number): void {
    const activeIds = new Set(this.state.targets.map((t) => t.id));

    // Libera ranuras de blancos eliminados o que salieron del campo
    for (const slot of this.targetPool) {
      if (slot.assignedId !== null && !activeIds.has(slot.assignedId)) {
        slot.assignedId = null;
        slot.flashRemainingSec = 0;
        slot.sprite.clearTint();
        slot.container.setVisible(false);
      }
    }

    // Asigna y actualiza posiciones, barras de HP y destellos de impacto
    for (const target of this.state.targets) {
      let slot = this.targetPool.find((s) => s.assignedId === target.id);
      if (!slot) {
        slot = this.targetPool.find((s) => s.assignedId === null);
        if (!slot) continue;
        slot.assignedId = target.id;
        slot.flashRemainingSec = 0;
        slot.sprite.clearTint();
        slot.container.setScale(0.72);
        this.tweens.add({
          targets: slot.container,
          scale: 1,
          duration: 180,
          ease: 'Back.easeOut',
        });
      }

      slot.container.setPosition(target.x, target.y).setVisible(true);
      const texKey = this.getTargetTextureKey(target);
      if (slot.sprite.texture.key !== texKey) {
        slot.sprite.setTexture(texKey);
      }

      // Rotación suave para bolas de escarcha y balanceo sutil para globos dorados
      if (target.kind === 'frost_orb') {
        slot.sprite.rotation -= dt * 6.5;
        slot.glow.setTint(0x7c5cff).setAlpha(0.42).setScale(0.78);
      } else if (target.kind === 'golden_balloon') {
        slot.sprite.rotation = Math.sin(this.pulseClock * 3.5 + target.phase) * 0.1;
        slot.glow.setTint(0xffe066).setAlpha(0.5).setScale(1.15);
      } else {
        slot.sprite.rotation = Math.sin(this.pulseClock * 2.4 + target.phase) * 0.04;
        slot.glow.setTint(0x69d2ff).setAlpha(0.22).setScale(0.95);
      }

      // Destello blanco de impacto en Phaser 4 (nunca usar setTintFill)
      if (slot.flashRemainingSec > 0) {
        slot.flashRemainingSec = Math.max(0, slot.flashRemainingSec - dt);
        if (slot.flashRemainingSec <= 0) {
          slot.sprite.clearTint();
        }
      }

      // Indicador discreto de vida para blancos reforzados (2 o 3 HP)
      slot.hpBarGraphics.clear();
      if (target.maxHp > 1) {
        const pipW = 14;
        const gap = 4;
        const totalW = target.maxHp * pipW + (target.maxHp - 1) * gap;
        const startX = -totalW / 2;
        const barY = -target.radius - 16;
        for (let i = 0; i < target.maxHp; i++) {
          const filled = i < target.hp;
          slot.hpBarGraphics.fillStyle(filled ? 0xffe066 : 0x162b44, 0.95);
          slot.hpBarGraphics.fillRoundedRect(startX + i * (pipW + gap), barY, pipW, 6, 2);
          slot.hpBarGraphics.lineStyle(1.4, 0x0b1626, 1);
          slot.hpBarGraphics.strokeRoundedRect(startX + i * (pipW + gap), barY, pipW, 6, 2);
        }
      }
    }
  }

  /** Sincroniza el pool visual de bolas de nieve disparadas. */
  private syncProjectilePool(dt: number): void {
    const activeIds = new Set(this.state.projectiles.map((p) => p.id));

    for (const slot of this.projectilePool) {
      if (slot.assignedId !== null && !activeIds.has(slot.assignedId)) {
        slot.assignedId = null;
        slot.sprite.setVisible(false);
        slot.trailGlow.setVisible(false);
      }
    }

    for (const proj of this.state.projectiles) {
      let slot = this.projectilePool.find((s) => s.assignedId === proj.id);
      if (!slot) {
        slot = this.projectilePool.find((s) => s.assignedId === null);
        if (!slot) continue;
        slot.assignedId = proj.id;
      }

      const texKey = proj.isSuper
        ? SNOWBALL_TEXTURE_KEYS.SUPER_SNOWBALL
        : SNOWBALL_TEXTURE_KEYS.SNOWBALL;
      if (slot.sprite.texture.key !== texKey) {
        slot.sprite.setTexture(texKey);
      }

      const scale = proj.isSuper
        ? 1.05
        : Phaser.Math.Clamp(proj.radius / 18, 0.82, 1.24);
      slot.sprite.setPosition(proj.x, proj.y).setScale(scale).setVisible(true);
      slot.sprite.rotation += dt * (proj.isSuper ? 12 : 9);

      slot.trailGlow
        .setPosition(proj.x - 10, proj.y)
        .setTint(proj.isSuper ? 0xffe066 : 0x9fe6ff)
        .setScale(proj.isSuper ? 0.72 : 0.42)
        .setVisible(true);
    }
  }

  /** Aplica respuesta visual inmediata (flash, partículas, trauma y avisos) a un impacto. */
  private handleHitFeedback(
    targetId: number,
    kind: ShooterTargetKind,
    x: number,
    y: number,
    eliminated: boolean,
    pointsEarned: number,
    multiplier: number
  ): void {
    if (eliminated) {
      this.iceBurstEmitter.explode(kind === 'ice_mound' ? 16 : 10, x, y);
      if (kind === 'golden_balloon') {
        this.starBurstEmitter.explode(18, x, y);
        this.addCameraTrauma(0.24);
        this.triggerEscortReaction('thumbsup', 'happy', 850);
        const label = this.state.modeRules.tracksTimeOnly
          ? '★ ¡BONO DORADO! +SÚPER ★'
          : `★ ¡GLOBO DORADO! +${pointsEarned} ★`;
        this.spawnFloatingCallout(x, y - 16, label, '#ffe680');
      } else if (kind === 'frost_orb') {
        this.starBurstEmitter.explode(8, x, y);
        const label = this.state.modeRules.tracksTimeOnly
          ? '¡INTERCEPTADO!'
          : `¡INTERCEPTADO! +${pointsEarned}`;
        this.spawnFloatingCallout(x, y - 10, label, '#7ef7ff');
      } else {
        this.addCameraTrauma(kind === 'ice_mound' ? 0.22 : 0.12);
        const label = this.state.modeRules.tracksTimeOnly
          ? '¡BLANCO DERRIBADO!'
          : multiplier > 1
            ? `+${pointsEarned}  x${multiplier}`
            : `+${pointsEarned}`;
        this.spawnFloatingCallout(x, y - 10, label, multiplier >= 3 ? '#ffe066' : '#d6f5ff');
      }
      return;
    }

    // Impacto parcial (agrietó muñeco de nieve o montículo de hielo)
    this.iceBurstEmitter.explode(5, x, y);
    const slot = this.targetPool.find((s) => s.assignedId === targetId);
    if (slot) {
      slot.flashRemainingSec = 0.085;
      slot.sprite.setTint(0xffffff).setTintMode(Phaser.TintModes.FILL);
      this.tweens.killTweensOf(slot.container);
      slot.container.setScale(1.16, 0.86);
      this.tweens.add({
        targets: slot.container,
        scaleX: 1,
        scaleY: 1,
        duration: 140,
        ease: 'Back.easeOut',
      });
    }
  }

  /** Dispara una reacción temporal del comandante (Bravo o Victoria) y vuelve a postura alerta. */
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
      this.escort.setGesture('salute');
      this.escort.setExpression('happy');
    });
  }

  /** Dibuja la línea guía punteada entre el cañón del vehículo y la mira. */
  private drawAimSightline(): void {
    this.sightlineGraphics.clear();
    if (this.state.finished) return;
    const muzzle = this.vehicle.getTurretMuzzleWorldPoint();
    const dx = this.aimX - muzzle.x;
    const dy = this.aimY - muzzle.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 40) return;

    const readySuper = this.state.superCharge >= SNOWBALL_SUPER_CHARGE_MAX;
    const dotColor = readySuper ? 0xffe066 : 0x8be2ff;
    const steps = Math.min(18, Math.floor(dist / 36));
    this.sightlineGraphics.fillStyle(dotColor, readySuper ? 0.55 : 0.34);
    for (let i = 1; i < steps; i++) {
      const t = i / steps;
      const px = muzzle.x + dx * t;
      const py = muzzle.y + dy * t;
      this.sightlineGraphics.fillCircle(px, py, readySuper ? 3.2 : 2.2);
    }
  }

  /** Actualiza textos de telemetría, vidas/barra de progreso y medidor de Súper Ráfaga. */
  private refreshHudMetrics(): void {
    const fps = Math.round(this.game.loop.actualFps);
    const goal = this.state.modeRules.targetEliminations;
    const countLabel =
      goal !== null
        ? `${this.state.targetsEliminated}/${goal}`
        : `${this.state.targetsEliminated}`;
    const accuracy = computeShooterAccuracyPercent(this.state.shotsHit, this.state.shotsFired);

    const metricLabel = this.state.modeRules.tracksTimeOnly
      ? `TIEMPO: ${formatElapsedTime(this.state.elapsedSec)} | PRECISIÓN: ${accuracy}%`
      : `PTS: ${this.state.score} | RACHA: x${computeSnowballComboMultiplier(this.state.combo)} | PRECISIÓN: ${accuracy}%`;

    this.hudStatusText.setText(
      `BLANCOS: ${countLabel} | ${metricLabel} | OLEADA ${this.state.wave} | ${fps} FPS`
    );

    if (this.state.modeRules.hasLifeLimit) {
      const mult = computeSnowballComboMultiplier(this.state.combo);
      this.hudLivesText.setText(
        `${formatLivesHearts(this.state.lives, this.state.maxLives)}  •  x${mult}`
      );
    } else if (this.storyProgressFill && goal !== null) {
      const ratio = computeSnowballStoryProgress(this.state.targetsEliminated, goal);
      const { width } = this.scale;
      this.storyProgressFill.clear();
      this.storyProgressFill.fillStyle(0x2fb36c, 1);
      this.storyProgressFill.fillRoundedRect(
        width - 453,
        71,
        Math.max(8, 234 * ratio),
        10,
        5
      );
    }

    // Medidor de Súper Ráfaga
    const ratio = Phaser.Math.Clamp(this.state.superCharge / SNOWBALL_SUPER_CHARGE_MAX, 0, 1);
    const isReady = ratio >= 1;
    this.superBarFill.clear();
    this.superBarFill.fillStyle(isReady ? 0xf2c14e : 0x2f8de4, isReady ? 0.92 : 0.82);
    if (ratio > 0) {
      this.superBarFill.fillRoundedRect(37, 659, Math.max(10, 300 * ratio), 34, 8);
    }
    this.superBarLabel.setText(
      isReady
        ? '★ ¡SÚPER RÁFAGA LISTA! [E / CLIC DER.] ★'
        : `★ SÚPER RÁFAGA: ${Math.round(ratio * 100)}%`
    );
    this.superBarLabel.setColor(isReady ? '#102033' : '#ffe680');
  }

  /** Cierra la misión (meta de Modo Historia o fin de vidas en Modo Minijuego). */
  private finishShooterRun(reason: 'goal_reached' | 'out_of_lives'): void {
    this.isPointerFireHeld = false;
    this.sightlineGraphics.clear();
    this.crosshair.setVisible(false);

    if (reason === 'goal_reached') {
      this.escort.setGesture('thumbsup');
      this.escort.setExpression('happy');
      this.starBurstEmitter.explode(26, 640, 320);
      this.spawnFloatingCallout(640, 260, '★ ¡CAMPO DESPEJADO! RUMBO CON SANTA ★', '#ffe680');
      this.time.delayedCall(920, () => {
        if (!this.scene.isActive()) return;
        this.transitionToOutroVideo();
      });
      return;
    }

    this.addCameraTrauma(0.45);
    this.escort.setGesture('wave');
    this.escort.setExpression('alert');
    this.spawnFloatingCallout(640, 250, 'SIN VIDAS — FIN DE LA PATRULLA DE NIEVE', '#ff7b89');

    this.time.delayedCall(560, () => {
      if (!this.scene.isActive()) return;
      this.showMinigameSummaryOverlay();
      this.time.delayedCall(420, () => {
        if (this.scene.isActive()) this.finishInputReady = true;
      });
    });
  }

  /** Guarda el resumen del Modo Historia y avanza suavemente al video final y carta PNG. */
  private transitionToOutroVideo(): void {
    if (this.isTransitioningOutro) return;
    this.isTransitioningOutro = true;

    const elapsedTimeLabel = formatElapsedTime(this.state.elapsedSec);
    const folio = createMissionFolio();
    this.registry.set('lastStoryRun', {
      minigameId: 'snowball',
      elapsedTimeSec: this.state.elapsedSec,
      elapsedTimeLabel,
      targetsEliminated: this.state.targetsEliminated,
      accuracyPercent: computeShooterAccuracyPercent(this.state.shotsHit, this.state.shotsFired),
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

  /** Muestra el panel modal oficial de cierre con envío de puntaje al ranking JSON. */
  private showMinigameSummaryOverlay(): void {
    const { width, height } = this.scale;
    const cx = width / 2;
    const cy = height / 2 + 10;
    const timeLabel = formatElapsedTime(this.state.elapsedSec);
    const accuracy = computeShooterAccuracyPercent(this.state.shotsHit, this.state.shotsFired);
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
    cardBg.lineStyle(4, 0xe67e73, 1);
    cardBg.strokeRoundedRect(cx - cardW / 2, cy - cardH / 2, cardW, cardH, 20);
    cardBg.fillStyle(0x7c2029, 1);
    cardBg.fillRoundedRect(cx - cardW / 2 + 14, cy - cardH / 2 + 14, cardW - 28, 60, 12);
    overlay.add(cardBg);

    overlay.add(
      this.add
        .text(cx, cy - cardH / 2 + 44, '❄  PATRULLA DE BOLAS DE NIEVE — RANKING  ❄', {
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
          `¡Excelente puntería navideña, ${charOption.displayName}!\nRegistra tu puntaje de ${this.state.score} pts en el ranking oficial.`,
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
      `BLANCOS / OLEADA: ${this.state.targetsEliminated} derribados  •  Oleada ${this.state.wave}  •  ${timeLabel}`,
      `PRECISIÓN / RACHA:${String(accuracy).padStart(4, ' ')}%  •  Mejor racha ${this.state.bestCombo}  •  ${this.state.goldenHitCount} dorados`,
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

  /** Monta el widget DOM para registrar `{ nombre, juego, puntaje }` en el ranking JSON. */
  private mountMinigameRankingWidget(centerX: number, centerY: number): void {
    this.rankingFormDom?.destroy();
    const html = `
      <div style="width:548px;background:rgba(7,19,36,0.96);border:2px solid #f2c14e;border-radius:12px;padding:10px 12px;box-sizing:border-box;font-family:system-ui,sans-serif;color:#eef7ff;">
        <div style="display:flex;gap:8px;align-items:center;margin-bottom:6px;">
          <input id="ranking-name-input" type="text" maxlength="20" placeholder="Tu nombre para el ranking..."
            style="flex:1;padding:7px 10px;border-radius:8px;border:1.5px solid #e67e73;background:#0e2036;color:#ffffff;font-size:14px;font-weight:600;outline:none;" />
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
          juego: SNOWBALL_SHOOTER_GAME_NAME,
          puntaje: this.state.score,
        }).then((result) => {
          if (!this.scene.isActive()) return;
          renderTop(result.entries);
          statusEl.textContent = `★ ¡Guardado! Posición #${result.rankPosition} en el ranking.`;
        });
      });
    }
  }

  /** Reinicia el shooter preservando modalidad y origen. */
  private restartCurrentMode(): void {
    this.scene.restart({
      kioskMode: this.kioskMode,
      gameMode: this.gameMode,
      launchSource: this.launchSource,
      storyTargetEliminations: this.storyTargetEliminations,
    });
  }

  /** Regresa al Panel de Minijuegos, Showroom o Protector de Kiosco limpiando la sesión si aplica. */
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

  /** Cambia manualmente la hora del día (Día → Tarde → Noche). */
  private cycleManualWeather(): void {
    this.autoWeatherEnabled = false;
    this.weatherProgress = (Math.floor(this.weatherProgress) + 1) % WEATHER_ORDER.length;
    this.updateWeatherCycle(0);
  }

  /** Aplica transición suave de iluminación Día/Tarde/Noche sin perder contraste de blancos. */
  private updateWeatherCycle(dt: number): void {
    const count = WEATHER_ORDER.length;
    if (this.autoWeatherEnabled) {
      this.weatherProgress = (this.weatherProgress + dt / 24) % count;
    }
    const idxA = Math.floor(this.weatherProgress) % count;
    const idxB = (idxA + 1) % count;
    const frac = this.weatherProgress - Math.floor(this.weatherProgress);
    const palette: WeatherPalette = interpolateWeather(
      WEATHER_PALETTES[WEATHER_ORDER[idxA]],
      WEATHER_PALETTES[WEATHER_ORDER[idxB]],
      frac
    );
    this.backdrop.applyPalette(palette);
    this.vehicle.setWeatherHeadlightBoost(palette.headlightBoost);
    this.snowEmitter.setParticleTint(palette.snowTint);
    this.hudWeatherText.setText(palette.label);
  }

  /** Muestra un aviso flotante de puntaje, interceptación o nueva oleada. */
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
      y: y - 46,
      alpha: 0,
      scale: 1.06,
      duration: 820,
      ease: 'Cubic.easeOut',
      onComplete: () => label.destroy(),
    });
  }

  /** Suma trauma de cámara acotado `[0..1]` para sacudida suave sin afectar la mira. */
  private addCameraTrauma(amount: number): void {
    this.cameraTrauma = Phaser.Math.Clamp(this.cameraTrauma + amount, 0, 1);
  }

  /** Actualiza sacudida de cámara basada en `trauma^2` con decaimiento estable. */
  private updateCameraShake(dt: number): void {
    if (this.cameraTrauma <= 0) return;
    this.cameraTrauma = Math.max(0, this.cameraTrauma - dt * 1.9);
    const shake = this.cameraTrauma * this.cameraTrauma;
    this.traumaClock += dt * 34;

    if (this.cameraTrauma <= 0.001) {
      this.cameraTrauma = 0;
      this.cameras.main.setScroll(0, 0);
      return;
    }

    const ox = Math.sin(this.traumaClock * 1.7) * 8 * shake;
    const oy = Math.sin(this.traumaClock * 2.3) * 5 * shake;
    this.cameras.main.setScroll(ox, oy);
  }

  /** Procesa apuntado y disparo por teclado en paralelo al ratón. */
  private processKeyboardAimAndFire(dt: number): void {
    if (this.state.finished || this.isTypingRankingName) return;

    let moveX = 0;
    let moveY = 0;
    if (this.cursors?.left.isDown || this.wasdKeys?.A.isDown) moveX -= 1;
    if (this.cursors?.right.isDown || this.wasdKeys?.D.isDown) moveX += 1;
    if (this.cursors?.up.isDown || this.wasdKeys?.W.isDown) moveY -= 1;
    if (this.cursors?.down.isDown || this.wasdKeys?.S.isDown) moveY += 1;

    if (moveX !== 0 || moveY !== 0) {
      const len = Math.hypot(moveX, moveY) || 1;
      this.setAimPoint(
        this.aimX + (moveX / len) * KEYBOARD_AIM_SPEED * dt,
        this.aimY + (moveY / len) * KEYBOARD_AIM_SPEED * dt
      );
    }

    const spaceHeld = Boolean(this.wasdKeys?.SPACE.isDown);
    if (this.isPointerFireHeld || spaceHeld) {
      this.tryFirePrimarySnowball();
    }
  }

  public update(time: number, delta: number): void {
    const dt = Math.min(delta / 1000, 0.05);
    this.pulseClock += dt;

    // 1. Entrada de teclado y apuntado continuo de torreta y mira
    this.processKeyboardAimAndFire(dt);
    this.crosshair.setPosition(this.aimX, this.aimY);
    this.crosshair.rotation = Math.sin(this.pulseClock * 2.4) * 0.06;
    this.vehicle.aimTurretAtWorldPoint(this.aimX, this.aimY);
    this.drawAimSightline();

    // 2. Simulación pura del shooter (blancos, bolas de nieve, colisiones, oleadas y vidas)
    if (!this.state.finished) {
      const outcome = stepSnowballShooter(this.state, dt);

      for (const hit of outcome.hits) {
        this.handleHitFeedback(
          hit.targetId,
          hit.kind,
          hit.x,
          hit.y,
          hit.eliminated,
          hit.pointsEarned,
          hit.multiplier
        );
      }

      for (const breach of outcome.breaches) {
        if (!breach.damagedConvoy) continue;
        this.defenseFlashSec = 0.42;
        this.addCameraTrauma(0.36);
        this.iceBurstEmitter.explode(14, SHOOTER_ARENA.DEFENSE_LINE_X, breach.y);
        this.triggerEscortReaction('wave', 'alert', 850);
        const msg = this.state.modeRules.hasLifeLimit
          ? '¡IMPACTO AL CONVOY!  •  -1 VIDA'
          : '¡ESCUDO NEVADO ACTIVO!';
        this.spawnFloatingCallout(
          SHOOTER_ARENA.DEFENSE_LINE_X + 70,
          breach.y - 18,
          msg,
          this.state.modeRules.hasLifeLimit ? '#ff6b7a' : '#8ce3ff'
        );
      }

      if (outcome.waveAdvanced) {
        this.triggerEscortReaction('salute', 'happy', 900);
        this.spawnFloatingCallout(640, 174, `★ OLEADA ${outcome.newWave} ★`, '#ffe082');
      }

      if (outcome.goalReached) {
        this.finishShooterRun('goal_reached');
      } else if (outcome.isGameOver) {
        this.finishShooterRun('out_of_lives');
      }
    }

    // 3. Pulso de línea de defensa tras impacto
    if (this.defenseFlashSec > 0) {
      this.defenseFlashSec = Math.max(0, this.defenseFlashSec - dt);
      this.backdrop.drawDefenseLine(
        this.defenseFlashSec > 0 ? 0xff5a6e : 0x69d2ff,
        this.defenseFlashSec > 0 ? 0.78 : 0.36
      );
    }

    // 4. Sincronización visual de pools, escenario paralaje, vehículo, personaje y clima
    this.syncTargetPool(dt);
    this.syncProjectilePool(dt);
    this.backdrop.update(delta, this.state.finished ? 28 : CONVOY_CRUISE_SPEED);
    this.vehicle.setSpeed(this.state.finished ? 28 : CONVOY_CRUISE_SPEED);
    this.vehicle.updateVehicle(time, delta);
    this.escort.updateCharacter(time, delta);
    this.updateCameraShake(dt);
    this.updateWeatherCycle(dt);
    this.refreshHudMetrics();
  }
}
