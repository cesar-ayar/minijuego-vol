// GiftWorkshopScene: Minijuego Taller Exprés de Regalos (Estación de Armado y Carga)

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
  GIFT_STEP_OPTIONS,
  GIFT_STEP_TITLES,
  GIFT_STORY_TARGET_PACKAGES,
  GIFT_WORKSHOP_GAME_NAME,
  GIFT_WORKSHOP_MAX_LIVES,
  applyPartSelection,
  computeComboMultiplier,
  computeGiftWaveProfile,
  computeWorkshopProgress,
  createGiftWorkshopState,
  getActiveOrderStage,
  getExpectedChoiceForStep,
  getVehicleWorkshopProfile,
  isOrderReadyToLoad,
  loadCompletedPackage,
  resolveGiftWorkshopMode,
  stepGiftWorkshopTimer,
  type GiftOrder,
  type GiftPartChoiceIndex,
  type GiftStepKind,
  type GiftWorkshopLaunchSource,
  type GiftWorkshopMode,
  type GiftWorkshopState,
  type VehicleWorkshopProfile,
} from '@/rules/giftWorkshopGameplay';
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
  type PlayableCharacterId,
  type VehicleId,
  type WeatherPhase,
  type WheelMode,
} from '@/types/game';
import { TacticalButton } from '@/ui/TacticalButton';
import { GiftWorkshopBackdrop } from '@/world/GiftWorkshopBackdrop';
import {
  ensureGiftWorkshopTextures,
  getGiftChoiceIconKey,
  getGiftLayerTextureKey,
} from '@/world/GiftWorkshopTextures';
import {
  PATROL_HAZARD_TEXTURE_KEYS,
  ensurePatrolHazardTextures,
} from '@/world/PatrolHazardTextures';

/** Referencias visuales de una tarjeta seleccionable de pieza en la parte inferior. */
interface ChoiceCardView {
  index: GiftPartChoiceIndex;
  container: Phaser.GameObjects.Container;
  bg: Phaser.GameObjects.Graphics;
  hotkeyPill: Phaser.GameObjects.Graphics;
  hotkeyText: Phaser.GameObjects.Text;
  icon: Phaser.GameObjects.Image;
  labelText: Phaser.GameObjects.Text;
  hitZone: Phaser.GameObjects.Zone;
  hovered: boolean;
}

/** Referencias de una tarjeta de pedido en cola sobre la banda transportadora. */
interface QueueCardView {
  container: Phaser.GameObjects.Container;
  bg: Phaser.GameObjects.Graphics;
  tagText: Phaser.GameObjects.Text;
  boxImg: Phaser.GameObjects.Image;
  ribbonImg: Phaser.GameObjects.Image;
  charmImg: Phaser.GameObjects.Image;
}

/** Paso individual mostrado dentro del plano del pedido activo. */
interface BlueprintSlotView {
  container: Phaser.GameObjects.Container;
  bg: Phaser.GameObjects.Graphics;
  icon: Phaser.GameObjects.Image;
  label: Phaser.GameObjects.Text;
  checkText: Phaser.GameObjects.Text;
}

/** Contenedor reciclable (object pooling) para paquetes lanzados en arco hacia el vehículo. */
interface FlyingGiftSlot {
  active: boolean;
  container: Phaser.GameObjects.Container;
  halo: Phaser.GameObjects.Image;
  box: Phaser.GameObjects.Image;
  ribbon: Phaser.GameObjects.Image;
  charm: Phaser.GameObjects.Image;
  elapsed: number;
  duration: number;
  startX: number;
  startY: number;
  targetX: number;
  targetY: number;
  peakHeight: number;
  isVip: boolean;
}

/** Datos opcionales al iniciar o reiniciar `GiftWorkshopScene`. */
export interface GiftWorkshopSceneData {
  kioskMode?: boolean;
  gameMode?: GiftWorkshopMode;
  launchSource?: GiftWorkshopLaunchSource;
  storyTargetPackages?: number;
}

const ASSEMBLY_PAD_X = 236;
const ASSEMBLY_PAD_Y = 352;
const LAUNCH_BTN_X = 576;
const LAUNCH_BTN_Y = 352;
const LAUNCH_BTN_W = 308;
const LAUNCH_BTN_H = 114;
const CHOICE_CARD_W = 234;
const CHOICE_CARD_H = 160;
const CHOICE_CARD_Y = 548;

/**
 * Minijuego 2: Taller Exprés de Regalos (`gifts`).
 * Permite armar paquetes por etapas (Caja -> Moño -> Sello) con clic o teclas rápidas
 * (`1/2/3`, `A/S/D`) y cargarlos en arco hacia el vehículo táctico elegido (`ESPACIO` / clic).
 * Opera en Modo Historia (sin Game Over punitivo, rumbo al video final y carta)
 * y en Modo Minijuego (oleadas ilimitadas, combos, 3 vidas y ranking oficial).
 */
export class GiftWorkshopScene extends Phaser.Scene {
  private backdrop!: GiftWorkshopBackdrop;
  private vehicle!: TacticalVehicle;
  private escort!: TacticalCharacter;
  private vehicleProfile!: VehicleWorkshopProfile;
  private selectedCharacter: PlayableCharacterId = DEFAULT_PLAYABLE_CHARACTER;
  private selectedVehicle: VehicleId = 'ocelot';
  private preferredWheelMode: WheelMode = 'chains';

  // Estado puro de la partida (reglas sin Phaser)
  private state!: GiftWorkshopState;
  private kioskMode = true;
  private gameMode: GiftWorkshopMode = 'story';
  private launchSource: GiftWorkshopLaunchSource = 'letter';
  private storyTargetPackages = GIFT_STORY_TARGET_PACKAGES;

  // Iluminación Día -> Tarde -> Noche y partículas
  private cycleProgress = 2.0;
  private autoCycleEnabled = true;
  private snowEmitter!: Phaser.GameObjects.Particles.ParticleEmitter;
  private starSparkEmitter!: Phaser.GameObjects.Particles.ParticleEmitter;
  private exhaustEmitter!: Phaser.GameObjects.Particles.ParticleEmitter;

  // Sacudida de cámara por trauma y control de cierre
  private cameraTrauma = 0;
  private traumaClock = 0;
  private isTypingRankingName = false;
  private isTransitioningOutro = false;
  private finishInputReady = false;
  private rankingFormDom?: Phaser.GameObjects.DOMElement;

  // HUD superior
  private hudStatusText!: Phaser.GameObjects.Text;
  private hudLivesText!: Phaser.GameObjects.Text;
  private hudCycleText!: Phaser.GameObjects.Text;
  private storyProgressFill?: Phaser.GameObjects.Graphics;

  // Banda transportadora y plano del pedido activo
  private queueCards: QueueCardView[] = [];
  private activeBlueprintBg!: Phaser.GameObjects.Graphics;
  private activeBlueprintTitle!: Phaser.GameObjects.Text;
  private activeTimerFill!: Phaser.GameObjects.Graphics;
  private blueprintSlots: BlueprintSlotView[] = [];

  // Mesa de armado y paquete en construcción
  private stepHeaderText!: Phaser.GameObjects.Text;
  private comboBadgeText!: Phaser.GameObjects.Text;
  private assemblyPadGlow!: Phaser.GameObjects.Graphics;
  private assemblyContainer!: Phaser.GameObjects.Container;
  private assemblyBox!: Phaser.GameObjects.Image;
  private assemblyRibbon!: Phaser.GameObjects.Image;
  private assemblyCharm!: Phaser.GameObjects.Image;
  private assemblyHintText!: Phaser.GameObjects.Text;

  // Botón de carga al convoy
  private launchContainer!: Phaser.GameObjects.Container;
  private launchGlow!: Phaser.GameObjects.Graphics;
  private launchBg!: Phaser.GameObjects.Graphics;
  private launchTitle!: Phaser.GameObjects.Text;
  private launchSub!: Phaser.GameObjects.Text;
  private launchHovered = false;
  private launchPulseTween?: Phaser.Tweens.Tween;

  // Estación de 3 opciones táctiles/teclado
  private choiceCards: ChoiceCardView[] = [];

  // Placa de estado en el muelle de carga del vehículo
  private vehicleBayText!: Phaser.GameObjects.Text;
  private escortResetTimer?: Phaser.Time.TimerEvent;
  private vehicleDeparting = false;

  // Object pooling de paquetes volando hacia la batea del vehículo
  private flyingPool: FlyingGiftSlot[] = [];

  constructor() {
    super(SCENE_KEYS.GIFT_WORKSHOP);
  }

  public init(data?: GiftWorkshopSceneData): void {
    const registryKiosk = this.registry.get('kioskMode');
    this.kioskMode =
      typeof data?.kioskMode === 'boolean' ? data.kioskMode : registryKiosk !== false;

    const rawSource = (data?.launchSource ?? this.registry.get('launchSource')) as
      | GiftWorkshopLaunchSource
      | undefined;
    const rawExplicitMode = (data?.gameMode ?? this.registry.get('gameMode')) as
      | GiftWorkshopMode
      | undefined;
    const hasChristmasLetter = Boolean(this.registry.get('christmasLetter'));

    this.gameMode = resolveGiftWorkshopMode({
      launchSource: rawSource ?? null,
      explicitMode: rawExplicitMode ?? null,
      hasChristmasLetter,
    });
    this.launchSource =
      rawSource ?? (this.gameMode === 'story' ? 'letter' : 'minigames_panel');
    this.storyTargetPackages = data?.storyTargetPackages ?? GIFT_STORY_TARGET_PACKAGES;

    this.selectedCharacter = normalizePlayableCharacter(this.registry.get('selectedCharacter'));
    this.selectedVehicle = normalizeVehicleId(this.registry.get('selectedVehicle'));
    this.vehicleProfile = getVehicleWorkshopProfile(this.selectedVehicle);
    this.preferredWheelMode = (this.registry.get('wheelMode') as WheelMode) ?? 'chains';

    const initialPhase = (this.registry.get('weatherPhase') as WeatherPhase) ?? 'night';
    this.cycleProgress = Math.max(0, WEATHER_ORDER.indexOf(initialPhase));
    this.autoCycleEnabled = true;

    this.state = createGiftWorkshopState({
      mode: this.gameMode,
      storyTargetPackages: this.storyTargetPackages,
      maxLives: GIFT_WORKSHOP_MAX_LIVES,
    });

    this.cameraTrauma = 0;
    this.traumaClock = 0;
    this.isTypingRankingName = false;
    this.isTransitioningOutro = false;
    this.finishInputReady = false;
    this.rankingFormDom = undefined;
    this.storyProgressFill = undefined;
    this.queueCards = [];
    this.blueprintSlots = [];
    this.choiceCards = [];
    this.flyingPool = [];
    this.launchHovered = false;
    this.launchPulseTween = undefined;
    this.escortResetTimer = undefined;
    this.vehicleDeparting = false;
  }

  public create(): void {
    this.cameras.main.setBackgroundColor('#091326');
    this.cameras.main.fadeIn(280, 6, 10, 18);

    // Garantiza texturas cel-shaded cacheadas en GPU
    ensurePatrolHazardTextures(this);
    ensureGiftWorkshopTextures(this);

    this.backdrop = new GiftWorkshopBackdrop(this);
    this.buildParticles();
    this.buildDockCharacterAndVehicle();
    this.buildConveyorHud();
    this.buildWorkbenchAndLaunchButton();
    this.buildChoiceCards();
    this.buildFlyingGiftPool();
    this.buildTopHud();
    this.bindControls();

    this.syncAllVisuals(false);
    this.updateWeatherCycle(0);

    // Limpieza segura al cerrar o cambiar de escena en Phaser 4
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.cameras?.main?.setScroll(0, 0);
      this.rankingFormDom?.destroy();
      this.rankingFormDom = undefined;
      this.escortResetTimer?.remove(false);
      this.escortResetTimer = undefined;
    });
  }

  /** Crea nieve suave, chispas doradas de celebración y vapor de escape del vehículo. */
  private buildParticles(): void {
    const { width } = this.scale;

    this.snowEmitter = this.add
      .particles(0, 0, ATLAS_KEYS.ENTITIES, {
        frame: 'fx_snowflake',
        x: { min: -40, max: width + 40 },
        y: -16,
        lifespan: 7600,
        speedY: { min: 26, max: 60 },
        speedX: { min: -26, max: 14 },
        scale: { start: 0.28, end: 0.1 },
        alpha: { start: 0.72, end: 0.1 },
        frequency: 112,
        quantity: 1,
      })
      .setDepth(42);

    this.starSparkEmitter = this.add
      .particles(0, 0, PATROL_HAZARD_TEXTURE_KEYS.STAR_SPARK, {
        speed: { min: 70, max: 230 },
        angle: { min: 0, max: 360 },
        gravityY: 220,
        lifespan: { min: 340, max: 680 },
        scale: { start: 0.72, end: 0.08 },
        alpha: { start: 1, end: 0 },
        rotate: { min: 0, max: 360 },
        blendMode: Phaser.BlendModes.ADD,
        emitting: false,
      })
      .setDepth(48);

    this.exhaustEmitter = this.add
      .particles(0, 0, ATLAS_KEYS.ENTITIES, {
        frame: 'fx_exhaust_puff',
        lifespan: 760,
        speedX: { min: -75, max: -24 },
        speedY: { min: -26, max: -6 },
        scale: { start: 0.22, end: 0.85 },
        alpha: { start: 0.42, end: 0 },
        frequency: 145,
        quantity: 1,
      })
      .setDepth(25);
  }

  /** Coloca al personaje escolta y al vehículo táctico elegido en el muelle de carga derecho. */
  private buildDockCharacterAndVehicle(): void {
    const sirensOn = (this.registry.get('sirensOn') as boolean | undefined) ?? true;
    const xmasLightsOn = (this.registry.get('xmasLightsOn') as boolean | undefined) ?? true;
    const headlightsOn = (this.registry.get('headlightsOn') as boolean | undefined) ?? true;
    const holidayKitVisible =
      (this.registry.get('holidayKitVisible') as boolean | undefined) ?? true;

    // Compañero elegido (Bravo o Victoria) coordinando la carga junto al vehículo
    this.escort = new TacticalCharacter(this, 872, 468, {
      characterId: this.selectedCharacter,
      facing: 'front',
      gesture: 'salute',
      expression: 'happy',
      visualMode: 'auto',
    });
    this.escort.setScale(0.46).setDepth(27);

    // Vehículo elegido en vista 'right': su compartimento/batea mira directo hacia el taller
    this.vehicle = new TacticalVehicle(this, 1084, 484, {
      vehicleId: this.selectedVehicle,
      view: 'right',
      wheelMode: this.preferredWheelMode,
      sirensOn,
      xmasLightsOn,
      headlightsOn,
      holidayKitVisible,
    });
    const dockScale = this.vehicle.getSpec().baseScale * this.vehicleProfile.dockScaleFactor;
    this.vehicle.setScale(dockScale).setDepth(29);
    this.vehicle.setTurretRhythmEnabled(true);

    // Zona interactiva sobre el vehículo para poder cargar haciendo clic directo en él
    const vehicleZone = this.add
      .zone(1070, 466, 320, 175)
      .setDepth(35)
      .setInteractive({ useHandCursor: true });
    vehicleZone.on('pointerdown', () => {
      if (isOrderReadyToLoad(this.state.activeOrder)) {
        this.handleLoadAction();
      }
    });

    // Placa táctica inferior bajo el vehículo con el contador vivo de paquetes cargados
    this.vehicleBayText = this.add
      .text(1038, 565, '', {
        fontFamily: 'system-ui, -apple-system, Segoe UI, sans-serif',
        fontSize: '14px',
        fontStyle: 'bold',
        color: '#ffe8a3',
        align: 'center',
      })
      .setOrigin(0.5)
      .setDepth(32);

    // Etiqueta del compañero junto a sus botas
    const charOption = getPlayableCharacterOption(this.selectedCharacter);
    this.add
      .text(872, 565, charOption.shortLabel, {
        fontFamily: 'system-ui, -apple-system, Segoe UI, sans-serif',
        fontSize: '11px',
        fontStyle: 'bold',
        color: charOption.accentHex,
      })
      .setOrigin(0.5)
      .setDepth(32);
  }

  /** Construye las 2 tarjetas de pedidos en cola y la tarjeta principal del pedido activo sobre la banda. */
  private buildConveyorHud(): void {
    // 2 tarjetas de cola (izquierda -> centro)
    const queuePositions = [
      { x: 128, tag: 'EN FILA' },
      { x: 300, tag: 'SIGUIENTE ▶' },
    ];
    for (const slot of queuePositions) {
      const container = this.add.container(slot.x, 162).setDepth(26);
      const bg = this.add.graphics();
      const tagText = this.add
        .text(0, -34, slot.tag, {
          fontFamily: 'system-ui, -apple-system, Segoe UI, sans-serif',
          fontSize: '10px',
          fontStyle: 'bold',
          color: '#9ec5e6',
        })
        .setOrigin(0.5);

      const boxImg = this.add.image(0, 8, getGiftLayerTextureKey('box', 0)).setScale(0.54);
      const ribbonImg = this.add.image(0, 8, getGiftLayerTextureKey('ribbon', 0)).setScale(0.54);
      const charmImg = this.add.image(0, 8, getGiftLayerTextureKey('charm', 0)).setScale(0.54);

      container.add([bg, tagText, boxImg, ribbonImg, charmImg]);
      this.queueCards.push({ container, bg, tagText, boxImg, ribbonImg, charmImg });
    }

    // Tarjeta principal del pedido activo (derecha de la banda, x: 404..774)
    this.activeBlueprintBg = this.add.graphics().setDepth(26);
    this.activeBlueprintTitle = this.add
      .text(589, 130, 'PEDIDO ACTUAL', {
        fontFamily: 'system-ui, -apple-system, Segoe UI, sans-serif',
        fontSize: '12px',
        fontStyle: 'bold',
        color: '#ffe082',
      })
      .setOrigin(0.5)
      .setDepth(28);

    // 3 casillas del plano de armado (Caja, Moño, Sello)
    const slotXs = [474, 589, 704];
    for (let i = 0; i < 3; i++) {
      const container = this.add.container(slotXs[i], 167).setDepth(28);
      const bg = this.add.graphics();
      const icon = this.add.image(0, -6, getGiftChoiceIconKey('box', 0)).setScale(0.38);
      const label = this.add
        .text(0, 19, '', {
          fontFamily: 'system-ui, -apple-system, Segoe UI, sans-serif',
          fontSize: '10px',
          fontStyle: 'bold',
          color: '#e6f3ff',
        })
        .setOrigin(0.5);
      const checkText = this.add
        .text(34, -20, '✓', {
          fontFamily: 'system-ui, sans-serif',
          fontSize: '16px',
          fontStyle: 'bold',
          color: '#35d483',
        })
        .setOrigin(0.5)
        .setVisible(false);
      container.add([bg, icon, label, checkText]);
      this.blueprintSlots.push({ container, bg, icon, label, checkText });
    }

    // Barra de tiempo / paciencia debajo del pedido activo
    const timerBg = this.add.graphics().setDepth(27);
    timerBg.fillStyle(0x06101c, 0.95);
    timerBg.fillRoundedRect(416, 198, 346, 10, 5);
    this.activeTimerFill = this.add.graphics().setDepth(28);
  }

  /** Construye la mesa central de armado y el botón grande de carga al vehículo. */
  private buildWorkbenchAndLaunchButton(): void {
    // Marco de la mesa de armado (x: 34..790, y: 252..446)
    const bench = this.add.graphics().setDepth(24);
    bench.fillStyle(0x0b1829, 0.92);
    bench.fillRoundedRect(34, 252, 756, 194, 18);
    bench.lineStyle(2.5, 0x3b6388, 0.95);
    bench.strokeRoundedRect(34, 252, 756, 194, 18);

    // Cabecera de instrucción activa sobre la plataforma de armado
    this.stepHeaderText = this.add
      .text(ASSEMBLY_PAD_X, 274, 'PASO 1 • ELIGE LA CAJA', {
        fontFamily: 'system-ui, -apple-system, Segoe UI, sans-serif',
        fontSize: '15px',
        fontStyle: 'bold',
        color: '#ffe082',
      })
      .setOrigin(0.5)
      .setDepth(28);

    // Insignia de racha / combo sobre el botón de carga
    this.comboBadgeText = this.add
      .text(LAUNCH_BTN_X, 274, '', {
        fontFamily: 'system-ui, -apple-system, Segoe UI, sans-serif',
        fontSize: '14px',
        fontStyle: 'bold',
        color: '#95f2c0',
      })
      .setOrigin(0.5)
      .setDepth(28);

    // Base luminosa donde se arma el paquete en vivo
    this.assemblyPadGlow = this.add.graphics().setPosition(ASSEMBLY_PAD_X, ASSEMBLY_PAD_Y).setDepth(26);

    this.assemblyContainer = this.add
      .container(ASSEMBLY_PAD_X, ASSEMBLY_PAD_Y - 6)
      .setDepth(30);
    this.assemblyBox = this.add.image(0, 0, getGiftLayerTextureKey('box', 0)).setVisible(false);
    this.assemblyRibbon = this.add
      .image(0, 0, getGiftLayerTextureKey('ribbon', 0))
      .setVisible(false);
    this.assemblyCharm = this.add
      .image(0, 0, getGiftLayerTextureKey('charm', 0))
      .setVisible(false);
    this.assemblyContainer.add([this.assemblyBox, this.assemblyRibbon, this.assemblyCharm]);

    // Clic sobre el regalo ya armado también lo lanza hacia el vehículo
    const padZone = this.add
      .zone(ASSEMBLY_PAD_X, ASSEMBLY_PAD_Y, 210, 134)
      .setDepth(34)
      .setInteractive({ useHandCursor: true });
    padZone.on('pointerdown', () => {
      if (isOrderReadyToLoad(this.state.activeOrder)) {
        this.handleLoadAction();
      }
    });

    this.assemblyHintText = this.add
      .text(ASSEMBLY_PAD_X, 424, 'Selecciona la pieza abajo', {
        fontFamily: 'system-ui, -apple-system, Segoe UI, sans-serif',
        fontSize: '12px',
        fontStyle: 'bold',
        color: '#9ec5e6',
      })
      .setOrigin(0.5)
      .setDepth(28);

    // Flecha conectora entre la mesa y el botón de carga
    const connector = this.add.graphics().setDepth(26);
    connector.fillStyle(0x45c4b0, 0.5);
    connector.fillTriangle(376, 336, 376, 368, 404, 352);

    // Botón grande de lanzamiento hacia el vehículo
    this.launchGlow = this.add.graphics().setPosition(LAUNCH_BTN_X, LAUNCH_BTN_Y).setDepth(27);
    this.launchContainer = this.add.container(LAUNCH_BTN_X, LAUNCH_BTN_Y).setDepth(31);
    this.launchBg = this.add.graphics();
    this.launchTitle = this.add
      .text(0, -14, 'ARMANDO PAQUETE...', {
        fontFamily: 'system-ui, -apple-system, Segoe UI, sans-serif',
        fontSize: '20px',
        fontStyle: 'bold',
        color: '#8ca9c4',
      })
      .setOrigin(0.5);
    this.launchSub = this.add
      .text(0, 18, 'Completa los pasos abajo', {
        fontFamily: 'system-ui, -apple-system, Segoe UI, sans-serif',
        fontSize: '13px',
        fontStyle: 'bold',
        color: '#7391ad',
      })
      .setOrigin(0.5);

    this.launchContainer.add([this.launchBg, this.launchTitle, this.launchSub]);
    this.launchContainer.setSize(LAUNCH_BTN_W, LAUNCH_BTN_H);
    this.launchContainer.setInteractive({ useHandCursor: true });

    this.launchContainer.on('pointerover', () => {
      this.launchHovered = true;
      this.redrawLaunchButton();
    });
    this.launchContainer.on('pointerout', () => {
      this.launchHovered = false;
      this.redrawLaunchButton();
    });
    this.launchContainer.on('pointerdown', () => {
      if (isOrderReadyToLoad(this.state.activeOrder)) {
        this.launchContainer.setScale(0.96);
      }
    });
    this.launchContainer.on('pointerup', () => {
      this.launchContainer.setScale(1);
      if (isOrderReadyToLoad(this.state.activeOrder)) {
        this.handleLoadAction();
      }
    });
  }

  /** Construye los 3 botones grandes de selección de piezas (`[1/A]`, `[2/S]`, `[3/D]`). */
  private buildChoiceCards(): void {
    const xs = [152, 412, 672];

    for (let i = 0; i < 3; i++) {
      const idx = i as GiftPartChoiceIndex;
      const x = xs[i];
      const container = this.add.container(x, CHOICE_CARD_Y).setDepth(32);
      const bg = this.add.graphics();
      const hotkeyPill = this.add.graphics();
      const hotkeyText = this.add
        .text(0, -CHOICE_CARD_H / 2 + 21, '', {
          fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
          fontSize: '12px',
          fontStyle: 'bold',
          color: '#ffe8a3',
        })
        .setOrigin(0.5);
      const icon = this.add.image(0, 2, getGiftChoiceIconKey('box', idx)).setScale(0.76);
      const labelText = this.add
        .text(0, CHOICE_CARD_H / 2 - 22, '', {
          fontFamily: 'system-ui, -apple-system, Segoe UI, sans-serif',
          fontSize: '16px',
          fontStyle: 'bold',
          color: '#ffffff',
        })
        .setOrigin(0.5);

      const hitZone = this.add
        .zone(0, 0, CHOICE_CARD_W, CHOICE_CARD_H)
        .setInteractive({ useHandCursor: true });

      container.add([bg, hotkeyPill, hotkeyText, icon, labelText, hitZone]);

      const card: ChoiceCardView = {
        index: idx,
        container,
        bg,
        hotkeyPill,
        hotkeyText,
        icon,
        labelText,
        hitZone,
        hovered: false,
      };

      hitZone.on('pointerover', () => {
        if (this.state.finished) return;
        card.hovered = true;
        this.redrawChoiceCard(card);
      });
      hitZone.on('pointerout', () => {
        card.hovered = false;
        container.setScale(1);
        this.redrawChoiceCard(card);
      });
      hitZone.on('pointerdown', () => {
        if (this.state.finished) return;
        container.setScale(0.95);
        this.handleChoiceInput(idx);
      });
      hitZone.on('pointerup', () => {
        container.setScale(1);
      });

      this.choiceCards.push(card);
    }

    // Franja inferior de guía rápida de controles para kiosco
    const hintBg = this.add.graphics().setDepth(30);
    hintBg.fillStyle(0x071220, 0.86);
    hintBg.fillRoundedRect(34, 646, 756, 38, 12);
    hintBg.lineStyle(1.5, 0x3b6388, 0.8);
    hintBg.strokeRoundedRect(34, 646, 756, 38, 12);

    this.add
      .text(
        412,
        665,
        'Clic o teclas [1][2][3] / [A][S][D] para armar  •  [ESPACIO / ENTER] o clic en el vehículo para cargar',
        {
          fontFamily: 'system-ui, -apple-system, Segoe UI, sans-serif',
          fontSize: '13px',
          fontStyle: 'bold',
          color: '#c9e6ff',
        }
      )
      .setOrigin(0.5)
      .setDepth(32);
  }

  /** Preasigna un pool de 6 contenedores para lanzar paquetes en arco sin basura en memoria. */
  private buildFlyingGiftPool(): void {
    for (let i = 0; i < 6; i++) {
      const container = this.add.container(-200, -200).setDepth(45).setVisible(false);
      const halo = this.add
        .image(0, 0, ATLAS_KEYS.ENTITIES, 'fx_glow_warm')
        .setBlendMode(Phaser.BlendModes.ADD)
        .setScale(1.1);
      const box = this.add.image(0, 0, getGiftLayerTextureKey('box', 0)).setScale(0.76);
      const ribbon = this.add.image(0, 0, getGiftLayerTextureKey('ribbon', 0)).setScale(0.76);
      const charm = this.add.image(0, 0, getGiftLayerTextureKey('charm', 0)).setScale(0.76);
      container.add([halo, box, ribbon, charm]);

      this.flyingPool.push({
        active: false,
        container,
        halo,
        box,
        ribbon,
        charm,
        elapsed: 0,
        duration: 0.48,
        startX: 0,
        startY: 0,
        targetX: 0,
        targetY: 0,
        peakHeight: 140,
        isVip: false,
      });
    }
  }

  /** Construye el encabezado táctico HUD (progreso de historia o vidas de minijuego, clima y salida). */
  private buildTopHud(): void {
    const { width } = this.scale;

    const topBar = this.add.graphics().setDepth(50);
    topBar.fillStyle(0x0b1626, 0.9);
    topBar.fillRect(0, 0, width, 62);
    topBar.lineStyle(2, 0x45c4b0, 0.92);
    topBar.lineBetween(0, 62, width, 62);

    this.add
      .text(22, 10, `★  ${GIFT_WORKSHOP_GAME_NAME.toUpperCase()}`, {
        fontFamily: 'system-ui, -apple-system, Segoe UI, sans-serif',
        fontSize: '18px',
        fontStyle: 'bold',
        color: '#ffe082',
      })
      .setDepth(52);

    this.hudStatusText = this.add
      .text(22, 35, '', {
        fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
        fontSize: '13px',
        fontStyle: 'bold',
        color: '#9fe8df',
      })
      .setDepth(52);

    this.hudLivesText = this.add
      .text(856, 31, '', {
        fontFamily: 'system-ui, -apple-system, Segoe UI, sans-serif',
        fontSize: '16px',
        fontStyle: 'bold',
        color: '#ff7b89',
      })
      .setOrigin(0.5)
      .setDepth(52);

    this.hudCycleText = this.add
      .text(width - 24, 82, 'ESTACIÓN DE ARMADO Y CARGA', {
        fontFamily: 'system-ui, -apple-system, Segoe UI, sans-serif',
        fontSize: '12px',
        fontStyle: 'bold',
        color: '#cfe8ff',
        stroke: '#091322',
        strokeThickness: 4,
      })
      .setOrigin(1, 0.5)
      .setDepth(49);

    // Botón para cambiar fase Día/Tarde/Noche manualmente
    new TacticalButton(this, 1044, 31, {
      label: 'Clima [C]',
      width: 102,
      height: 32,
      fontSize: '12px',
      accentColor: 0x5c9ce6,
      onClick: () => this.cycleManualWeather(),
    }).setDepth(54);

    // Botón de salida contextual (Panel Minijuegos, Showroom o Inicio Kiosco)
    const exitLabel =
      this.launchSource === 'minigames_panel'
        ? '← Panel [ESC]'
        : this.launchSource === 'showroom'
          ? '← Garage [ESC]'
          : '← Inicio [ESC]';
    new TacticalButton(this, 1184, 31, {
      label: exitLabel,
      width: 146,
      height: 32,
      fontSize: '12px',
      accentColor: 0xd8a33a,
      onClick: () => this.exitWorkshopScene(),
    }).setDepth(54);

    // Barra de avance de paquetes en Modo Historia
    if (this.state.modeRules.targetPackages !== null) {
      const barBg = this.add.graphics().setDepth(51);
      barBg.fillStyle(0x091322, 0.92);
      barBg.fillRect(0, 62, width, 8);
      this.storyProgressFill = this.add.graphics().setDepth(52);
      this.drawStoryProgressBar();
    }

    this.refreshLivesHud(false);
  }

  /** Registra controles de teclado rápidos para kiosco de escritorio. */
  private bindControls(): void {
    const kb = this.input.keyboard;
    if (!kb) return;

    const onChoiceKey = (choice: GiftPartChoiceIndex): void => {
      if (this.isTypingRankingName || this.state.finished) return;
      this.handleChoiceInput(choice);
    };

    kb.on('keydown-ONE', () => onChoiceKey(0));
    kb.on('keydown-A', () => onChoiceKey(0));
    kb.on('keydown-TWO', () => onChoiceKey(1));
    kb.on('keydown-S', () => onChoiceKey(1));
    kb.on('keydown-THREE', () => onChoiceKey(2));
    kb.on('keydown-D', () => onChoiceKey(2));

    const onLoadKey = (): void => {
      if (this.isTypingRankingName || this.state.finished) return;
      if (isOrderReadyToLoad(this.state.activeOrder)) {
        this.handleLoadAction();
      }
    };
    kb.on('keydown-SPACE', onLoadKey);
    kb.on('keydown-ENTER', onLoadKey);

    kb.on('keydown-C', () => {
      if (this.isTypingRankingName) return;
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
      this.exitWorkshopScene();
    });
  }

  /** Procesa una elección de pieza (0, 1 o 2) por clic o tecla rápida. */
  private handleChoiceInput(choiceIndex: GiftPartChoiceIndex): void {
    const outcome = applyPartSelection(this.state, choiceIndex);
    if (outcome.status === 'ignored') {
      if (outcome.readyToLoad) {
        // Pulsa el botón de carga para guiar al niño cuando el regalo ya está armado
        this.tweens.add({
          targets: this.launchContainer,
          scale: 1.07,
          duration: 120,
          yoyo: true,
          ease: 'Quad.easeOut',
        });
      }
      return;
    }

    const card = this.choiceCards[choiceIndex];

    if (outcome.status === 'step_ok' && outcome.stepKind) {
      // Animación cel-shaded de ensamble con squash-and-stretch y destellos
      this.syncAssemblyPreview(true, outcome.stepKind);
      this.starSparkEmitter.explode(10, ASSEMBLY_PAD_X, ASSEMBLY_PAD_Y - 10);

      if (card) {
        this.tweens.killTweensOf(card.container);
        card.container.setScale(1.06, 0.94);
        this.tweens.add({
          targets: card.container,
          scaleX: 1,
          scaleY: 1,
          duration: 180,
          ease: 'Back.easeOut',
        });
      }

      if (outcome.pointsDelta > 0) {
        this.spawnFloatingCallout(
          ASSEMBLY_PAD_X,
          ASSEMBLY_PAD_Y - 62,
          `+${outcome.pointsDelta}`,
          '#95f2c0'
        );
      }

      if (outcome.readyToLoad) {
        this.starSparkEmitter.explode(14, LAUNCH_BTN_X, LAUNCH_BTN_Y);
        this.spawnFloatingCallout(
          LAUNCH_BTN_X,
          LAUNCH_BTN_Y - 68,
          '¡LISTO PARA CARGAR!',
          '#ffe680'
        );
      }

      this.syncAllVisuals(false);
      return;
    }

    // Pieza incorrecta: retroalimentación visual inmediata y amigable
    this.addCameraTrauma(0.24);
    this.triggerEscortReaction('alert', 'alert', 720);

    if (card) {
      const originX = card.container.x;
      this.tweens.killTweensOf(card.container);
      this.tweens.add({
        targets: card.container,
        x: originX + 10,
        duration: 55,
        yoyo: true,
        repeat: 3,
        onComplete: () => card.container.setX(originX),
      });
    }

    const expectedOption =
      outcome.stepKind && outcome.expectedIndex !== null
        ? GIFT_STEP_OPTIONS[outcome.stepKind][outcome.expectedIndex]
        : null;
    const hintMsg = this.state.modeRules.tracksTimeOnly
      ? expectedOption
        ? `¡Intenta con ${expectedOption.shortLabel}!`
        : '¡Intenta otra pieza!'
      : `¡PIEZA EQUIVOCADA! ${outcome.pointsDelta < 0 ? `${outcome.pointsDelta} PTS` : ''}`;

    this.spawnFloatingCallout(
      card ? card.container.x : ASSEMBLY_PAD_X,
      CHOICE_CARD_Y - 82,
      hintMsg.trim(),
      '#ff7b89'
    );
    this.syncAllVisuals(false);
  }

  /** Lanza el paquete terminado en arco hacia la batea del vehículo elegido. */
  private handleLoadAction(): void {
    const outcome = loadCompletedPackage(this.state);
    if (!outcome.loaded || !outcome.orderSnapshot) {
      return;
    }

    // Lanza el paquete visual reciclado del pool hacia el punto de carga del vehículo
    const cargoPoint = this.vehicle.getCargoWorldPoint();
    this.launchFlyingGift(outcome.orderSnapshot, cargoPoint.x, cargoPoint.y);

    // Mensajes flotantes de recompensa, combo y bono exprés
    const calloutParts: string[] = [];
    if (outcome.isVip) {
      calloutParts.push('★ DORADO x2');
    } else if (outcome.isExpress) {
      calloutParts.push('⚡ EXPRÉS');
    } else {
      calloutParts.push(this.vehicleProfile.loadCallout);
    }

    if (!this.state.modeRules.tracksTimeOnly && outcome.pointsEarned > 0) {
      calloutParts.push(`+${outcome.pointsEarned}`);
    }
    if (outcome.multiplier > 1) {
      calloutParts.push(`x${outcome.multiplier}`);
    }

    this.spawnFloatingCallout(
      LAUNCH_BTN_X + 70,
      LAUNCH_BTN_Y - 56,
      calloutParts.join(' • '),
      outcome.isVip ? '#ffe680' : '#95f2c0'
    );

    if (outcome.waveAdvanced && !outcome.goalReached) {
      this.spawnFloatingCallout(
        412,
        244,
        `★ ¡OLEADA ${outcome.newWave}! RITMO ACELERADO ★`,
        '#7ce8ff'
      );
    }

    this.drawStoryProgressBar();

    if (outcome.goalReached) {
      this.finishWorkshopRun('goal_reached');
      return;
    }

    this.syncAllVisuals(true);
  }

  /** Activa un paquete del pool para volar en arco parabólico hacia el vehículo táctico. */
  private launchFlyingGift(order: GiftOrder, targetX: number, targetY: number): void {
    const slot = this.flyingPool.find((item) => !item.active);
    if (!slot) {
      this.onGiftArrivedAtVehicle(targetX, targetY, order.isVip);
      return;
    }

    slot.active = true;
    slot.elapsed = 0;
    slot.duration = 0.44;
    slot.startX = ASSEMBLY_PAD_X;
    slot.startY = ASSEMBLY_PAD_Y - 8;
    slot.targetX = targetX;
    slot.targetY = targetY;
    slot.peakHeight = this.vehicleProfile.arcPeakPx;
    slot.isVip = order.isVip;

    slot.box.setTexture(getGiftLayerTextureKey('box', order.boxIndex));
    slot.ribbon.setTexture(getGiftLayerTextureKey('ribbon', order.ribbonIndex));
    if (order.charmIndex !== null) {
      slot.charm.setTexture(getGiftLayerTextureKey('charm', order.charmIndex)).setVisible(true);
    } else {
      slot.charm.setVisible(false);
    }
    slot.halo.setTint(order.isVip ? 0xffe066 : 0x7ce8ff).setAlpha(order.isVip ? 0.9 : 0.45);
    slot.container
      .setPosition(slot.startX, slot.startY)
      .setScale(1)
      .setAngle(0)
      .setVisible(true);
  }

  /** Reacción animada del vehículo y del compañero cuando el paquete aterriza en la carga. */
  private onGiftArrivedAtVehicle(x: number, y: number, isVip: boolean): void {
    this.vehicle.pulseCargoLoad();
    this.vehicle.setTurretAngle(-15);
    this.time.delayedCall(260, () => {
      if (this.scene.isActive()) this.vehicle.setTurretAngle(6);
    });
    this.time.delayedCall(540, () => {
      if (this.scene.isActive()) this.vehicle.setTurretAngle(0);
    });

    this.starSparkEmitter.explode(isVip ? 26 : 16, x, y - 10);
    this.addCameraTrauma(isVip ? 0.24 : 0.14);

    // El compañero celebra con salto en pedidos VIP/racha o pulgar arriba en carga normal
    const gesture = isVip || this.state.combo >= 3 ? 'jump' : 'thumbsup';
    this.triggerEscortReaction(gesture, 'happy', 880);
  }

  /** Dispara un gesto temporal en Bravo o Victoria y luego retorna a postura atenta. */
  private triggerEscortReaction(
    gesture: 'thumbsup' | 'jump' | 'salute' | 'alert',
    expression: 'happy' | 'alert' | 'neutral',
    durationMs: number
  ): void {
    this.escortResetTimer?.remove(false);
    this.escort.setGesture(gesture === 'alert' ? 'idle' : gesture);
    this.escort.setExpression(expression);

    this.escortResetTimer = this.time.delayedCall(durationMs, () => {
      if (!this.scene.isActive() || this.state.finished) return;
      this.escort.setGesture('salute');
      this.escort.setExpression('happy');
    });
  }

  /** Sincroniza tarjetas de banda, plano activo, vista previa del paquete y botones de estación. */
  private syncAllVisuals(animateConveyorAdvance: boolean): void {
    this.refreshQueueCards(animateConveyorAdvance);
    this.refreshActiveBlueprint();
    this.syncAssemblyPreview(false);
    this.redrawLaunchButton();
    this.refreshChoiceCards();
    this.refreshVehicleBayLabel();
  }

  /** Redibuja las 2 tarjetas de pedidos próximos sobre la banda transportadora. */
  private refreshQueueCards(animateSlide: boolean): void {
    // `queue[1]` entra a la izquierda y `queue[0]` está listo justo antes del pedido activo
    const orderedQueue = [this.state.queue[1], this.state.queue[0]];

    this.queueCards.forEach((card, idx) => {
      const order = orderedQueue[idx];
      if (!order) {
        card.container.setVisible(false);
        return;
      }
      card.container.setVisible(true);
      card.bg.clear();
      card.bg.fillStyle(order.isVip ? 0x2d2410 : 0x112338, 0.94);
      card.bg.fillRoundedRect(-76, -42, 152, 84, 12);
      card.bg.lineStyle(2, order.isVip ? 0xffd54f : 0x3b6388, 0.92);
      card.bg.strokeRoundedRect(-76, -42, 152, 84, 12);

      card.tagText
        .setText(order.isVip ? '★ DORADO x2' : idx === 1 ? 'SIGUIENTE ▶' : 'EN FILA')
        .setColor(order.isVip ? '#ffe082' : '#9ec5e6');

      card.boxImg.setTexture(getGiftLayerTextureKey('box', order.boxIndex));
      card.ribbonImg.setTexture(getGiftLayerTextureKey('ribbon', order.ribbonIndex));
      if (order.charmIndex !== null) {
        card.charmImg
          .setTexture(getGiftLayerTextureKey('charm', order.charmIndex))
          .setVisible(true);
      } else {
        card.charmImg.setVisible(false);
      }

      if (animateSlide) {
        const targetX = idx === 0 ? 128 : 300;
        this.tweens.killTweensOf(card.container);
        card.container.setX(targetX - 38);
        this.tweens.add({
          targets: card.container,
          x: targetX,
          duration: 240,
          ease: 'Cubic.easeOut',
        });
      }
    });
  }

  /** Actualiza la tarjeta del pedido activo y sus 3 casillas de receta. */
  private refreshActiveBlueprint(): void {
    const order = this.state.activeOrder;
    const stage = getActiveOrderStage(order);

    this.activeBlueprintBg.clear();
    this.activeBlueprintBg.fillStyle(order.isVip ? 0x29200d : 0x10243b, 0.97);
    this.activeBlueprintBg.fillRoundedRect(402, 118, 374, 96, 14);
    this.activeBlueprintBg.lineStyle(
      order.isVip || stage === 'load' ? 3 : 2.5,
      order.isVip ? 0xffd54f : stage === 'load' ? 0x35d483 : 0x45c4b0,
      1
    );
    this.activeBlueprintBg.strokeRoundedRect(402, 118, 374, 96, 14);

    const titleLabel = order.isVip
      ? `★ PEDIDO #${order.id} • PAQUETE DORADO (x2) ★`
      : `PEDIDO #${order.id}  •  OLEADA ${this.state.wave}`;
    this.activeBlueprintTitle
      .setText(titleLabel)
      .setColor(order.isVip ? '#ffe680' : '#9fe8df');

    const stepOrder: readonly GiftStepKind[] = ['box', 'ribbon', 'charm'];
    stepOrder.forEach((stepKind, idx) => {
      const slot = this.blueprintSlots[idx];
      const isRequired = idx < order.requiredSteps.length;
      const isDone = idx < order.completedStepCount;
      const isCurrent = stage === stepKind;

      slot.bg.clear();
      if (!isRequired) {
        slot.bg.fillStyle(0x0a1624, 0.55);
        slot.bg.fillRoundedRect(-50, -26, 100, 52, 10);
        slot.bg.lineStyle(1.5, 0x263c54, 0.65);
        slot.bg.strokeRoundedRect(-50, -26, 100, 52, 10);
        slot.icon.setVisible(false);
        slot.label.setText('SIN SELLO').setColor('#6984a0');
        slot.checkText.setVisible(false);
        return;
      }

      const choiceIdx = getExpectedChoiceForStep(order, stepKind);
      const option = GIFT_STEP_OPTIONS[stepKind][choiceIdx];

      slot.bg.fillStyle(isCurrent ? 0x1d3b5c : isDone ? 0x123828 : 0x0b1929, 0.96);
      slot.bg.fillRoundedRect(-50, -26, 100, 52, 10);
      slot.bg.lineStyle(
        isCurrent ? 2.5 : 1.5,
        isCurrent ? 0xffd54f : isDone ? 0x35d483 : 0x385b7d,
        1
      );
      slot.bg.strokeRoundedRect(-50, -26, 100, 52, 10);

      slot.icon
        .setTexture(getGiftChoiceIconKey(stepKind, choiceIdx))
        .setScale(stepKind === 'box' ? 0.34 : 0.42)
        .setVisible(true)
        .setAlpha(isDone ? 0.55 : 1);
      slot.label
        .setText(option.shortLabel)
        .setColor(isCurrent ? '#ffe8a3' : isDone ? '#80eba9' : '#d6ebff');
      slot.checkText.setVisible(isDone);
    });

    this.drawActiveOrderTimerBar();
  }

  /** Redibuja la barra de tiempo restante del pedido activo. */
  private drawActiveOrderTimerBar(): void {
    const order = this.state.activeOrder;
    const ratio =
      order.timeLimitSec > 0
        ? Phaser.Math.Clamp(order.timeRemainingSec / order.timeLimitSec, 0, 1)
        : 1;
    const barW = Math.round(346 * ratio);

    let fillColor = 0x35d483;
    if (!this.state.modeRules.hasLifeLimit) {
      fillColor = 0x45c4b0;
    } else if (ratio <= 0.25) {
      fillColor = 0xff5252;
    } else if (ratio <= 0.5) {
      fillColor = 0xf2c14e;
    }

    this.activeTimerFill.clear();
    if (barW > 0) {
      this.activeTimerFill.fillStyle(fillColor, 1);
      this.activeTimerFill.fillRoundedRect(416, 198, barW, 10, 5);
    }
  }

  /** Sincroniza el paquete en vivo sobre la plataforma de armado (con animación pop opcional). */
  private syncAssemblyPreview(popLatest: boolean, latestStep?: GiftStepKind): void {
    const order = this.state.activeOrder;
    const stage = getActiveOrderStage(order);
    const ready = stage === 'load';

    // Dibuja plataforma circular debajo del paquete
    this.assemblyPadGlow.clear();
    this.assemblyPadGlow.fillStyle(ready ? 0x35d483 : 0x3a76a8, ready ? 0.24 : 0.14);
    this.assemblyPadGlow.fillEllipse(0, 32, 186, 42);
    this.assemblyPadGlow.lineStyle(2.5, ready ? 0xffd54f : 0x4b7499, 0.9);
    this.assemblyPadGlow.strokeEllipse(0, 32, 174, 34);

    // Visibilidad acumulativa de capas (Caja -> Moño -> Sello)
    const hasBox = order.completedStepCount >= 1;
    const hasRibbon = order.completedStepCount >= 2;
    const hasCharm = order.charmIndex !== null && order.completedStepCount >= 3;

    this.assemblyBox
      .setTexture(getGiftLayerTextureKey('box', order.boxIndex))
      .setVisible(hasBox);
    this.assemblyRibbon
      .setTexture(getGiftLayerTextureKey('ribbon', order.ribbonIndex))
      .setVisible(hasRibbon);
    if (order.charmIndex !== null) {
      this.assemblyCharm
        .setTexture(getGiftLayerTextureKey('charm', order.charmIndex))
        .setVisible(hasCharm);
    } else {
      this.assemblyCharm.setVisible(false);
    }

    if (popLatest && latestStep) {
      const target =
        latestStep === 'box'
          ? this.assemblyBox
          : latestStep === 'ribbon'
            ? this.assemblyRibbon
            : this.assemblyCharm;
      this.tweens.killTweensOf(target);
      target.setScale(1.24, 0.78);
      this.tweens.add({
        targets: target,
        scaleX: 1,
        scaleY: 1,
        duration: 210,
        ease: 'Back.easeOut',
      });
    }

    // Cabecera de paso e indicador de combo
    if (ready) {
      this.stepHeaderText.setText('★  ¡PAQUETE LISTO! CÁRGALO AL CONVOY  ★').setColor('#80f2b0');
      this.assemblyHintText.setText('Clic aquí o pulsa [ESPACIO] para cargar').setColor('#ffe8a3');
    } else {
      this.stepHeaderText.setText(GIFT_STEP_TITLES[stage]).setColor('#ffe082');
      const expected = GIFT_STEP_OPTIONS[stage][getExpectedChoiceForStep(order, stage)];
      this.assemblyHintText
        .setText(`Busca: ${expected.label} (${expected.hotkeyLabel})`)
        .setColor('#b7dbf7');
    }

    const mult = computeComboMultiplier(this.state.combo);
    if (this.state.combo >= 2) {
      this.comboBadgeText
        .setText(`★ RACHA ${this.state.combo}  •  MULTIPLICADOR x${mult}`)
        .setColor(mult >= 3 ? '#ffe680' : '#95f2c0');
    } else {
      this.comboBadgeText
        .setText(
          this.state.modeRules.targetPackages !== null
            ? `META: ${this.state.packagesLoaded}/${this.state.modeRules.targetPackages} PAQUETES`
            : `OLEADA ${this.state.wave}  •  ARMADO SIN ERROR = RACHA`
        )
        .setColor('#9ec5e6');
    }
  }

  /** Dibuja el botón de carga en estado en progreso o listo pulsante. */
  private redrawLaunchButton(): void {
    const ready = isOrderReadyToLoad(this.state.activeOrder) && !this.state.finished;
    const hw = LAUNCH_BTN_W / 2;
    const hh = LAUNCH_BTN_H / 2;

    this.launchGlow.clear();
    if (ready) {
      this.launchGlow.fillStyle(0xffd54f, 0.28);
      this.launchGlow.fillRoundedRect(-hw - 10, -hh - 10, LAUNCH_BTN_W + 20, LAUNCH_BTN_H + 20, 22);
    }

    this.launchBg.clear();
    this.launchBg.fillStyle(0x06101b, 0.72);
    this.launchBg.fillRoundedRect(-hw, -hh + 5, LAUNCH_BTN_W, LAUNCH_BTN_H, 16);

    const fill = ready ? (this.launchHovered ? 0x2ec26b : 0x229954) : 0x132438;
    const border = ready ? (this.launchHovered ? 0xfff3b0 : 0xffd54f) : 0x304c69;

    this.launchBg.fillStyle(fill, ready ? 1 : 0.88);
    this.launchBg.fillRoundedRect(-hw, -hh, LAUNCH_BTN_W, LAUNCH_BTN_H, 16);
    this.launchBg.fillStyle(0xffffff, ready ? 0.2 : 0.05);
    this.launchBg.fillRoundedRect(-hw + 6, -hh + 4, LAUNCH_BTN_W - 12, LAUNCH_BTN_H * 0.4, 12);
    this.launchBg.lineStyle(ready ? 3.5 : 2, border, 1);
    this.launchBg.strokeRoundedRect(-hw, -hh, LAUNCH_BTN_W, LAUNCH_BTN_H, 16);

    if (ready) {
      this.launchTitle.setText('▶  ¡CARGAR AL CONVOY!').setColor('#ffffff');
      this.launchSub.setText('CLIC O PULSA [ESPACIO]').setColor('#fff3b0');
      if (!this.launchPulseTween) {
        this.launchPulseTween = this.tweens.add({
          targets: this.launchContainer,
          scaleX: 1.03,
          scaleY: 1.03,
          duration: 540,
          yoyo: true,
          repeat: -1,
          ease: 'Sine.easeInOut',
        });
      }
    } else {
      const done = this.state.activeOrder.completedStepCount;
      const total = this.state.activeOrder.requiredSteps.length;
      this.launchTitle.setText(`ARMANDO (${done}/${total})`).setColor('#8aa8c4');
      this.launchSub.setText('Elige las piezas de abajo').setColor('#6f8ea8');
      if (this.launchPulseTween) {
        this.launchPulseTween.stop();
        this.launchPulseTween = undefined;
        this.launchContainer.setScale(1);
      }
    }
  }

  /** Actualiza iconos, colores y etiquetas de los 3 botones inferiores según la etapa activa. */
  private refreshChoiceCards(): void {
    const stage = getActiveOrderStage(this.state.activeOrder);
    const activeStep: GiftStepKind = stage === 'load' ? 'box' : stage;
    const options = GIFT_STEP_OPTIONS[activeStep];
    const isLoadWait = stage === 'load' || this.state.finished;

    for (const card of this.choiceCards) {
      const opt = options[card.index];
      card.hotkeyText.setText(`TECLA [${opt.hotkeyLabel}]`);
      card.icon
        .setTexture(getGiftChoiceIconKey(activeStep, card.index))
        .setScale(activeStep === 'box' ? 0.78 : 0.94);
      card.labelText.setText(opt.label.toUpperCase());
      card.container.setAlpha(isLoadWait ? 0.48 : 1);
      this.redrawChoiceCard(card);
    }
  }

  /** Redibuja un botón individual de la estación de piezas. */
  private redrawChoiceCard(card: ChoiceCardView): void {
    const stage = getActiveOrderStage(this.state.activeOrder);
    const activeStep: GiftStepKind = stage === 'load' ? 'box' : stage;
    const opt = GIFT_STEP_OPTIONS[activeStep][card.index];
    const enabled = stage !== 'load' && !this.state.finished;
    const hw = CHOICE_CARD_W / 2;
    const hh = CHOICE_CARD_H / 2;

    card.bg.clear();
    card.bg.fillStyle(0x060f1a, 0.65);
    card.bg.fillRoundedRect(-hw, -hh + 5, CHOICE_CARD_W, CHOICE_CARD_H, 16);
    card.bg.fillStyle(card.hovered && enabled ? 0x183452 : 0x0f2136, 0.96);
    card.bg.fillRoundedRect(-hw, -hh, CHOICE_CARD_W, CHOICE_CARD_H, 16);
    card.bg.fillStyle(opt.accentColor, card.hovered && enabled ? 0.2 : 0.1);
    card.bg.fillRoundedRect(-hw + 8, -hh + 8, CHOICE_CARD_W - 16, CHOICE_CARD_H - 16, 12);
    card.bg.lineStyle(
      card.hovered && enabled ? 3.5 : 2.5,
      card.hovered && enabled ? 0xffe8a3 : opt.accentColor,
      1
    );
    card.bg.strokeRoundedRect(-hw, -hh, CHOICE_CARD_W, CHOICE_CARD_H, 16);

    card.hotkeyPill.clear();
    card.hotkeyPill.fillStyle(0x0a1626, 0.92);
    card.hotkeyPill.fillRoundedRect(-64, -hh + 10, 128, 22, 11);
    card.hotkeyPill.lineStyle(1.5, opt.accentColor, 0.85);
    card.hotkeyPill.strokeRoundedRect(-64, -hh + 10, 128, 22, 11);
  }

  /** Actualiza la placa del vehículo estacionado mostrando su nombre y cantidad de carga. */
  private refreshVehicleBayLabel(): void {
    const spec = this.vehicle.getSpec();
    const loaded = this.state.packagesLoaded;
    const target = this.state.modeRules.targetPackages;
    const countLabel = target !== null ? `${loaded}/${target}` : `${loaded}`;
    this.vehicleBayText.setText(`${spec.displayName.toUpperCase()}  •  CARGA: ${countLabel}`);
  }

  /** Actualiza el indicador superior de vidas (Modo Minijuego) o leyenda (Modo Historia). */
  private refreshLivesHud(pulseLoss: boolean): void {
    if (!this.state.modeRules.hasLifeLimit) {
      this.hudLivesText.setText('MODO HISTORIA  •  SIN LÍMITE DE VIDAS');
      this.hudLivesText.setColor('#95f2c0');
      return;
    }

    const hearts = formatLivesHearts(this.state.lives, this.state.maxLives);
    this.hudLivesText.setText(`MODO MINIJUEGO  •  ${hearts}`);
    this.hudLivesText.setColor(this.state.lives <= 1 ? '#ff4757' : '#ff7b89');

    if (pulseLoss) {
      this.tweens.killTweensOf(this.hudLivesText);
      this.hudLivesText.setScale(1.24);
      this.tweens.add({
        targets: this.hudLivesText,
        scale: 1,
        duration: 240,
        ease: 'Back.easeOut',
      });
    }
  }

  /** Dibuja la barra superior de avance hacia los 10 paquetes en Modo Historia. */
  private drawStoryProgressBar(): void {
    if (!this.storyProgressFill || this.state.modeRules.targetPackages === null) return;
    const { width } = this.scale;
    const progress = computeWorkshopProgress(
      this.state.packagesLoaded,
      this.state.modeRules.targetPackages
    );
    const fillW = Math.max(0, Math.round(width * progress));
    this.storyProgressFill.clear();
    if (fillW > 0) {
      this.storyProgressFill.fillStyle(progress >= 1 ? 0x35d483 : 0x45c4b0, 1);
      this.storyProgressFill.fillRect(0, 62, fillW, 8);
    }
  }

  /** Concluye la sesión del taller por meta de Historia o fin de 3 vidas en Minijuego. */
  private finishWorkshopRun(reason: 'goal_reached' | 'out_of_lives'): void {
    this.syncAllVisuals(false);
    this.refreshLivesHud(reason === 'out_of_lives');

    if (reason === 'goal_reached') {
      // Celebración en muelle: vehículo arranca rumbo al Polo Norte con fuegos artificiales
      this.vehicleDeparting = true;
      this.vehicle.setSpeed(360);
      this.vehicle.setDoorsOpen(false);
      this.escort.setGesture('salute');
      this.escort.setExpression('happy');

      this.starSparkEmitter.explode(26, this.vehicle.x, this.vehicle.y - 60);
      this.starSparkEmitter.explode(22, 640, 210);
      this.starSparkEmitter.explode(22, 980, 200);
      this.spawnFloatingCallout(
        640,
        246,
        `¡CONVOY CARGADO! RUMBO AL POLO NORTE • ${formatElapsedTime(this.state.elapsedSec)}`,
        '#ffe680'
      );

      this.tweens.add({
        targets: this.vehicle,
        x: 1520,
        duration: 1550,
        ease: 'Cubic.easeIn',
      });

      this.time.delayedCall(1680, () => {
        if (!this.scene.isActive()) return;
        this.transitionToOutroVideo();
      });
      return;
    }

    // Modo Minijuego sin vidas: abre panel de puntaje y registro en el ranking oficial
    this.addCameraTrauma(0.42);
    this.spawnFloatingCallout(589, 250, 'SIN VIDAS — FIN DEL TURNO EN TALLER', '#ff7b89');

    this.time.delayedCall(540, () => {
      if (!this.scene.isActive()) return;
      this.showMinigameSummaryOverlay();
      this.time.delayedCall(460, () => {
        if (this.scene.isActive()) this.finishInputReady = true;
      });
    });
  }

  /** Guarda el resumen del recorrido historia y realiza transición suave al video de conclusión. */
  private transitionToOutroVideo(): void {
    if (this.isTransitioningOutro) return;
    this.isTransitioningOutro = true;

    const elapsedTimeLabel = formatElapsedTime(this.state.elapsedSec);
    const folio = createMissionFolio();
    this.registry.set('lastStoryRun', {
      minigameId: 'gifts',
      elapsedTimeSec: this.state.elapsedSec,
      elapsedTimeLabel,
      packagesLoaded: this.state.packagesLoaded,
      perfectPackages: this.state.perfectPackages,
      folio,
      characterId: this.selectedCharacter,
      vehicleId: this.vehicle.getSpec().id,
    });

    this.cameras.main.fadeOut(400, 6, 10, 18);
    this.cameras.main.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, () => {
      this.scene.start(SCENE_KEYS.OUTRO_VIDEO, {
        elapsedTimeLabel,
        folio,
      });
    });
  }

  /** Presenta el panel modal de cierre para Modo Minijuego con formulario de ranking oficial. */
  private showMinigameSummaryOverlay(): void {
    const { width, height } = this.scale;
    const cx = width / 2;
    const cy = height / 2 + 10;
    const timeLabel = formatElapsedTime(this.state.elapsedSec);
    const folio = createMissionFolio();

    const overlay = this.add.container(0, 0).setDepth(80).setAlpha(0);
    const backdrop = this.add
      .rectangle(width / 2, height / 2, width, height, 0x07111f, 0.78)
      .setInteractive();
    overlay.add(backdrop);

    const cardW = 860;
    const cardH = 510;
    const cardBg = this.add.graphics();
    cardBg.fillStyle(0x102236, 0.97);
    cardBg.fillRoundedRect(cx - cardW / 2, cy - cardH / 2, cardW, cardH, 20);
    cardBg.lineStyle(4, 0x45c4b0, 1);
    cardBg.strokeRoundedRect(cx - cardW / 2, cy - cardH / 2, cardW, cardH, 20);
    cardBg.fillStyle(0x14524a, 1);
    cardBg.fillRoundedRect(cx - cardW / 2 + 14, cy - cardH / 2 + 14, cardW - 28, 60, 12);
    overlay.add(cardBg);

    overlay.add(
      this.add
        .text(cx, cy - cardH / 2 + 44, '★  TALLER EXPRÉS — RANKING OFICIAL  ★', {
          fontFamily: 'system-ui, sans-serif',
          fontSize: '25px',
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
          `¡Gran trabajo en el taller, ${charOption.displayName}!\nRegistra tu puntaje de ${this.state.score} pts en el ranking oficial.`,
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
    const statsH = 112;
    const statsBg = this.add.graphics();
    statsBg.fillStyle(0x091626, 0.92);
    statsBg.fillRoundedRect(cx - 154, statsTop, 548, statsH, 12);
    statsBg.lineStyle(2, 0x3b6388, 1);
    statsBg.strokeRoundedRect(cx - 154, statsTop, 548, statsH, 12);
    overlay.add(statsBg);

    const statsLines = [
      `PUNTAJE FINAL:    ${this.state.score} pts`,
      `PAQUETES / OLEADA: ${this.state.packagesLoaded} cargados  •  Oleada ${this.state.wave}  •  ${timeLabel}`,
      `PRECI./RACHA:     ${this.state.perfectPackages} perfectos  •  Mejor racha ${this.state.bestCombo}`,
      `FOLIO OFICIAL:    ${folio}`,
    ];
    overlay.add(
      this.add
        .text(cx - 136, statsTop + 12, statsLines.join('\n'), {
          fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
          fontSize: '14px',
          fontStyle: 'bold',
          color: '#95f2c0',
          lineSpacing: 6,
        })
        .setOrigin(0, 0)
    );

    if (this.state.modeRules.rankingEnabled) {
      this.mountMinigameRankingWidget(cx + 120, statsTop + statsH + 62);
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
      onClick: () => this.exitWorkshopScene(),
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

  /** Monta el widget DOM de envío de ranking (`juego: 'Taller Exprés de Regalos'`). */
  private mountMinigameRankingWidget(centerX: number, centerY: number): void {
    this.rankingFormDom?.destroy();
    const html = `
      <div style="width:548px;background:rgba(9,22,38,0.96);border:2px solid #f2c14e;border-radius:12px;padding:10px 12px;box-sizing:border-box;font-family:system-ui,sans-serif;color:#eef7ff;">
        <div style="display:flex;gap:8px;align-items:center;margin-bottom:6px;">
          <input id="ranking-name-input" type="text" maxlength="20" placeholder="Tu nombre para el ranking..."
            style="flex:1;padding:7px 10px;border-radius:8px;border:1.5px solid #45c4b0;background:#0e2036;color:#ffffff;font-size:14px;font-weight:600;outline:none;" />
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
          juego: GIFT_WORKSHOP_GAME_NAME,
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
      storyTargetPackages: this.storyTargetPackages,
    });
  }

  /** Regresa limpiamente al Panel de Minijuegos, Showroom o Protector de Kiosco. */
  private exitWorkshopScene(): void {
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

  /** Alterna manualmente la fase climática Día -> Tarde -> Noche. */
  private cycleManualWeather(): void {
    this.autoCycleEnabled = false;
    this.cycleProgress = (Math.floor(this.cycleProgress) + 1) % 3;
    this.updateWeatherCycle(0);
  }

  /** Aplica transición suave Día -> Tarde -> Noche sobre escenario, nieve y faros del vehículo. */
  private updateWeatherCycle(dt: number): void {
    if (this.autoCycleEnabled) {
      this.cycleProgress = (this.cycleProgress + dt / 18) % 3;
    }

    const idxA = Math.floor(this.cycleProgress) % 3;
    const idxB = (idxA + 1) % 3;
    const frac = this.cycleProgress - Math.floor(this.cycleProgress);

    const palA = WEATHER_PALETTES[WEATHER_ORDER[idxA]];
    const palB = WEATHER_PALETTES[WEATHER_ORDER[idxB]];
    const palette: WeatherPalette = interpolateWeather(palA, palB, frac);

    this.backdrop.applyPalette(palette);
    this.snowEmitter.setParticleTint(palette.snowTint);
    this.vehicle.setWeatherHeadlightBoost(palette.headlightBoost);
    this.hudCycleText.setText(`ESTACIÓN DE ARMADO Y CARGA  •  ${palette.label}`);
  }

  /** Muestra un aviso flotante corto al armar, cargar, subir oleada o cometer un error. */
  private spawnFloatingCallout(x: number, y: number, message: string, color: string): void {
    const label = this.add
      .text(x, y, message, {
        fontFamily: 'system-ui, sans-serif',
        fontSize: '18px',
        fontStyle: 'bold',
        color,
        stroke: '#0c1929',
        strokeThickness: 5,
      })
      .setOrigin(0.5)
      .setDepth(58);

    this.tweens.add({
      targets: label,
      y: y - 50,
      alpha: 0,
      scale: 1.08,
      duration: 840,
      ease: 'Cubic.easeOut',
      onComplete: () => label.destroy(),
    });
  }

  /** Suma trauma suave de cámara para retroalimentación de impactos/cargas. */
  private addCameraTrauma(amount: number): void {
    this.cameraTrauma = Phaser.Math.Clamp(this.cameraTrauma + amount, 0, 1);
  }

  /** Actualiza sacudida de cámara basada en `trauma^2` sin desfasar la simulación. */
  private updateCameraShake(dt: number): void {
    if (this.cameraTrauma <= 0) return;
    this.cameraTrauma = Math.max(0, this.cameraTrauma - dt * 1.65);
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

  /** Simula el vuelo parabólico de todos los paquetes activos en el pool hacia la batea. */
  private updateFlyingGifts(dt: number): void {
    for (const slot of this.flyingPool) {
      if (!slot.active) continue;
      slot.elapsed += dt;
      const t = Phaser.Math.Clamp(slot.elapsed / slot.duration, 0, 1);

      const x = Phaser.Math.Linear(slot.startX, slot.targetX, t);
      const linearY = Phaser.Math.Linear(slot.startY, slot.targetY, t);
      const arcOffset = 4 * slot.peakHeight * t * (1 - t);
      const y = linearY - arcOffset;

      slot.container.setPosition(x, y);
      slot.container.setAngle(t * 360);
      slot.container.setScale(Phaser.Math.Linear(1, 0.56, t));

      if (t >= 1) {
        slot.active = false;
        slot.container.setVisible(false);
        this.onGiftArrivedAtVehicle(slot.targetX, slot.targetY, slot.isVip);
      }
    }
  }

  public update(time: number, delta: number): void {
    const dt = Math.min(delta / 1000, 0.05);

    // 1. Avanza reloj del pedido y gestiona expiración de órdenes en Modo Minijuego
    if (!this.state.finished) {
      const tick = stepGiftWorkshopTimer(this.state, dt);
      this.drawActiveOrderTimerBar();

      if (tick.orderExpired) {
        this.addCameraTrauma(0.35);
        this.refreshLivesHud(true);
        this.triggerEscortReaction('alert', 'alert', 900);
        this.spawnFloatingCallout(
          589,
          196,
          `¡PEDIDO VENCIDO!  •  -1 VIDA`,
          '#ff6b7a'
        );

        if (tick.isGameOver) {
          this.finishWorkshopRun('out_of_lives');
        } else {
          this.syncAllVisuals(true);
        }
      }
    }

    // 2. Actualiza escenario paralaje, banda transportadora, paquetes volando, vehículo y personaje
    const waveProfile = computeGiftWaveProfile(this.state.packagesLoaded);
    const activeBeltSpeed = this.state.finished ? 0 : waveProfile.beltSpeedPx;
    this.backdrop.update(delta, activeBeltSpeed);
    this.updateFlyingGifts(dt);

    if (!this.vehicleDeparting) {
      this.vehicle.setSpeed(0);
    }
    this.vehicle.updateVehicle(time, delta);
    this.escort.updateCharacter(time, delta);

    const exhaust = this.vehicle.getExhaustWorldPoint();
    this.exhaustEmitter.setPosition(exhaust.x, exhaust.y);

    // 3. Cámara, clima y telemetría HUD a 60 FPS
    this.updateCameraShake(dt);
    this.updateWeatherCycle(dt);

    const fps = Math.round(this.game.loop.actualFps);
    const target = this.state.modeRules.targetPackages;
    const loadedLabel =
      target !== null ? `${this.state.packagesLoaded}/${target}` : `${this.state.packagesLoaded}`;
    const metricLabel = this.state.modeRules.tracksTimeOnly
      ? `TIEMPO: ${formatElapsedTime(this.state.elapsedSec)}`
      : `PTS: ${this.state.score} | RACHA: x${computeComboMultiplier(this.state.combo)}`;

    this.hudStatusText.setText(
      `CARGADOS: ${loadedLabel} | ${metricLabel} | OLEADA ${this.state.wave} | ${fps} FPS`
    );
  }
}
