// VehicleSelectScene: Momento exclusivo para juegos con vehículo (selector + giro 4 posiciones + controles)

import Phaser from 'phaser';
import { CHARACTER_SPECS } from '@/config/characters';
import { VEHICLE_SPECS } from '@/config/vehicles';
import { WEATHER_PALETTES } from '@/config/weather';
import { TacticalCharacter } from '@/entities/TacticalCharacter';
import { TacticalVehicle } from '@/entities/TacticalVehicle';
import { getPlayableCharacterOption, normalizePlayableCharacter } from '@/rules/characterSelection';
import type { ChristmasLetterData } from '@/rules/christmasLetter';
import {
  DEFAULT_VEHICLE_ID,
  DEFAULT_VEHICLE_VIEW,
  SELECTABLE_VEHICLE_ORDER,
  VEHICLE_CARD_META,
  VEHICLE_TURNTABLE_ORDER,
  getVehicleViewMeta,
  normalizeVehicleId,
  stepVehicleSelection,
  stepVehicleTurntable,
  type VehicleSelectSceneData,
} from '@/rules/vehicleSelection';
import {
  ATLAS_KEYS,
  SCENE_KEYS,
  type PlayableCharacterId,
  type VehicleId,
  type VehicleView,
  type WheelMode,
} from '@/types/game';
import { TacticalButton } from '@/ui/TacticalButton';
import { WinterWorldMap } from '@/world/WinterWorldMap';

/** Referencias visuales de cada tarjeta de vehículo en la franja inferior. */
interface VehicleCardView {
  id: VehicleId;
  x: number;
  y: number;
  hotkeyLabel: string;
  bg: Phaser.GameObjects.Graphics;
  nameText: Phaser.GameObjects.Text;
  statusText: Phaser.GameObjects.Text;
  thumb: Phaser.GameObjects.Image;
  hitZone: Phaser.GameObjects.Zone;
}

/** Ciclo de modos de rueda seleccionables en el exhibidor. */
const WHEEL_MODE_CYCLE: readonly WheelMode[] = ['chains', 'static', 'motion'];

/** Etiquetas cortas para cada modo de rueda. */
const WHEEL_MODE_LABELS: Record<WheelMode, string> = {
  chains: 'Ruedas: Cadenas',
  static: 'Ruedas: Estática',
  motion: 'Ruedas: Motion',
};

/** Ángulos predefinidos de barrido de la torreta superior. */
const TURRET_SWEEP_ANGLES = [0, -14, 14, -6] as const;

/** Dimensiones calibradas de la plataforma giratoria, panel lateral y tarjetas en 1280×720. */
const STAGE_X = 640;
const STAGE_Y = 288;
const STAGE_W = 780;
const STAGE_H = 314;
const VEHICLE_Y = 276;
const CONTROLS_X = 1153;
const CONTROLS_W = 214;
const CARD_W = 296;
const CARD_H = 102;
const CARD_Y = 515;
const DRAG_STEP_PX = 52;
const AUTO_ROTATE_INTERVAL_MS = 1450;

/**
 * Escena dedicada exclusivamente a minijuegos/misiones que utilizan vehículo.
 * Permite elegir vehículo, girar el auto en sus 4 posiciones (Frontal 0°, Lateral Derecha 90°,
 * Trasera 180° y Lateral Izquierda 270°) y probar controles adicionales en vivo:
 * torreta, puertas, rodamiento, ruedas, faros, sirena, luces navideñas y kit N-III-E.
 */
export class VehicleSelectScene extends Phaser.Scene {
  private worldMap!: WinterWorldMap;
  private snowEmitter!: Phaser.GameObjects.Particles.ParticleEmitter;
  private escortCharacter!: TacticalCharacter;
  private vehicle!: TacticalVehicle;

  // Datos de navegación y estado reiniciados en init()
  private nextScene: string = SCENE_KEYS.PATROL_MISSION;
  private backScene: string = SCENE_KEYS.CHARACTER_SELECT;
  private missionTitle = 'Misión con Vehículo';
  private requiresVehicle = true;
  private activeCharacterId: PlayableCharacterId = 'bravo';
  private selectedVehicle: VehicleId = DEFAULT_VEHICLE_ID;
  private activeView: VehicleView = DEFAULT_VEHICLE_VIEW;
  private hoveredCardId: VehicleId | null = null;
  private autoRotateEnabled = false;
  private autoRotateElapsedMs = 0;
  private isTransitioning = false;

  // Estado de controles adicionales del vehículo
  private wheelMode: WheelMode = 'chains';
  private doorsOpen = false;
  private rollSpeed = 0;
  private turretSweepIndex = 0;
  private sirensOn = true;
  private xmasLightsOn = true;
  private headlightsOn = true;
  private holidayKitVisible = true;

  // Estado de arrastre horizontal directo sobre la plataforma giratoria
  private dragStartX: number | null = null;
  private dragConsumed = false;
  private activePointerId: number | null = null;

  // Referencias de UI reactiva
  private vehicleTitleText!: Phaser.GameObjects.Text;
  private vehicleRoleText!: Phaser.GameObjects.Text;
  private viewIndicatorText!: Phaser.GameObjects.Text;
  private autoRotateBtn!: TacticalButton;
  private turntableRing!: Phaser.GameObjects.Graphics;
  private viewButtons = new Map<VehicleView, TacticalButton>();
  private cards: VehicleCardView[] = [];

  // Botones del panel lateral de controles adicionales
  private turretBtn!: TacticalButton;
  private doorsBtn!: TacticalButton;
  private rollBtn!: TacticalButton;
  private wheelsBtn!: TacticalButton;
  private headlightsBtn!: TacticalButton;
  private sirensBtn!: TacticalButton;
  private xmasBtn!: TacticalButton;
  private holidayKitBtn!: TacticalButton;

  // Botón principal de confirmación
  private confirmContainer!: Phaser.GameObjects.Container;
  private confirmGlow!: Phaser.GameObjects.Graphics;
  private confirmBg!: Phaser.GameObjects.Graphics;
  private confirmLabel!: Phaser.GameObjects.Text;
  private confirmHovered = false;
  private confirmIdlePulse?: Phaser.Tweens.Tween;

  constructor() {
    super(SCENE_KEYS.VEHICLE_SELECT);
  }

  public init(data?: VehicleSelectSceneData): void {
    this.nextScene = data?.nextScene ?? SCENE_KEYS.PATROL_MISSION;
    this.backScene = data?.backScene ?? SCENE_KEYS.CHARACTER_SELECT;
    this.missionTitle = data?.missionTitle ?? 'Misión con Vehículo';
    this.requiresVehicle = data?.requiresVehicle ?? true;

    this.activeCharacterId = normalizePlayableCharacter(this.registry.get('selectedCharacter'));
    this.selectedVehicle = normalizeVehicleId(this.registry.get('selectedVehicle'));
    this.activeView = DEFAULT_VEHICLE_VIEW;
    this.hoveredCardId = null;
    this.autoRotateEnabled = false;
    this.autoRotateElapsedMs = 0;
    this.isTransitioning = false;

    // Recupera preferencias actuales de equipamiento del vehículo en la sesión
    const savedWheel = this.registry.get('wheelMode') as WheelMode | undefined;
    this.wheelMode =
      savedWheel === 'static' || savedWheel === 'chains' || savedWheel === 'motion'
        ? savedWheel
        : 'chains';
    this.doorsOpen = false;
    this.rollSpeed = 0;
    this.turretSweepIndex = 0;
    this.sirensOn = (this.registry.get('sirensOn') as boolean | undefined) ?? true;
    this.xmasLightsOn = (this.registry.get('xmasLightsOn') as boolean | undefined) ?? true;
    this.headlightsOn = (this.registry.get('headlightsOn') as boolean | undefined) ?? true;
    this.holidayKitVisible = (this.registry.get('holidayKitVisible') as boolean | undefined) ?? true;

    this.dragStartX = null;
    this.dragConsumed = false;
    this.activePointerId = null;

    this.viewButtons.clear();
    this.cards = [];
    this.confirmHovered = false;
    this.confirmIdlePulse = undefined;
  }

  public create(): void {
    // Resguardo: si el juego actual no usa vehículo, omite este momento directamente
    if (!this.requiresVehicle) {
      this.scene.start(this.nextScene);
      return;
    }

    this.cameras.main.setBackgroundColor('#091326');
    this.cameras.main.fadeIn(300, 6, 10, 18);

    this.buildBackdrop();
    this.buildHeader();
    this.buildEscortCharacter();
    this.buildTurntableStage();
    this.buildExtraControlsPanel();
    this.buildVehicleCards();
    this.buildFooterControls();
    this.bindKeyboardShortcuts();

    this.refreshVehicleInfo();
    this.refreshViewButtons();
    this.refreshExtraControlLabels();
    this.refreshCards();
  }

  /** Construye el fondo invernal nocturno, partículas de nieve y velo de contraste. */
  private buildBackdrop(): void {
    const { width, height } = this.scale;
    this.worldMap = new WinterWorldMap(this, 'kiosk-attract');
    this.worldMap.applyPalette(WEATHER_PALETTES.night);

    this.snowEmitter = this.add
      .particles(0, 0, ATLAS_KEYS.ENTITIES, {
        frame: 'fx_snowflake',
        x: { min: -40, max: width + 40 },
        y: -16,
        lifespan: 8000,
        speedY: { min: 22, max: 50 },
        speedX: { min: -18, max: 12 },
        scale: { start: 0.28, end: 0.1 },
        alpha: { start: 0.72, end: 0.1 },
        frequency: 112,
        quantity: 1,
      })
      .setDepth(42);
    this.snowEmitter.setParticleTint(WEATHER_PALETTES.night.snowTint);

    this.add.rectangle(width / 2, height / 2, width, height, 0x07101c, 0.42).setDepth(44);
  }

  /** Construye el encabezado superior indicando el momento exclusivo de vehículos. */
  private buildHeader(): void {
    const { width } = this.scale;
    const cx = width / 2;

    const banner = this.add.graphics().setDepth(48);
    banner.fillStyle(0x081322, 0.85);
    banner.fillRoundedRect(cx - 460, 14, 920, 102, 18);
    banner.lineStyle(2.5, 0xd8a33a, 0.92);
    banner.strokeRoundedRect(cx - 460, 14, 920, 102, 18);

    // Pastilla superior de misión con vehículo
    const pill = this.add.graphics().setDepth(50);
    pill.fillStyle(0x1b3a59, 0.96);
    pill.fillRoundedRect(cx - 230, 22, 460, 22, 11);
    pill.lineStyle(1.5, 0xffe082, 0.85);
    pill.strokeRoundedRect(cx - 230, 22, 460, 22, 11);

    this.add
      .text(cx, 33, `★  SELECCIÓN DE VEHÍCULO • ${this.missionTitle.toUpperCase()}  ★`, {
        fontFamily: 'system-ui, -apple-system, Segoe UI, sans-serif',
        fontSize: '11px',
        fontStyle: 'bold',
        color: '#ffe8a3',
      })
      .setOrigin(0.5)
      .setDepth(52);

    this.add
      .text(cx, 67, 'ELIGE Y PERSONALIZA TU VEHÍCULO', {
        fontFamily: 'system-ui, -apple-system, Segoe UI, sans-serif',
        fontSize: '30px',
        fontStyle: 'bold',
        color: '#ffe082',
        stroke: '#0a1320',
        strokeThickness: 6,
      })
      .setOrigin(0.5)
      .setDepth(52);

    const charOption = getPlayableCharacterOption(this.activeCharacterId);
    const letter = this.registry.get('christmasLetter') as ChristmasLetterData | null | undefined;
    const subtitle = letter?.name
      ? `¡Adelante, ${letter.name}! ${charOption.displayName} te espera — gira el auto y prueba luces, puertas y torreta.`
      : `${charOption.displayName} te acompaña — gira el auto en 4 posiciones y prueba luces, puertas y torreta.`;

    this.add
      .text(cx, 99, subtitle, {
        fontFamily: 'system-ui, -apple-system, Segoe UI, sans-serif',
        fontSize: '14px',
        fontStyle: 'bold',
        color: '#d4ebff',
      })
      .setOrigin(0.5)
      .setDepth(52);
  }

  /** Coloca al sargento elegido en el Momento 3 dentro de un panel equilibrado a la izquierda. */
  private buildEscortCharacter(): void {
    const spec = CHARACTER_SPECS[this.activeCharacterId];
    const option = getPlayableCharacterOption(this.activeCharacterId);
    const panelX = 127;
    const panelLeft = panelX - CONTROLS_W / 2;
    const panelTop = STAGE_Y - STAGE_H / 2;

    // Marco lateral izquierdo simétrico al panel de controles derecho
    const escortFrame = this.add.graphics().setDepth(46);
    escortFrame.fillStyle(0x050b14, 0.56);
    escortFrame.fillRoundedRect(panelLeft, panelTop + 5, CONTROLS_W, STAGE_H, 16);
    escortFrame.fillStyle(0x0b1727, 0.88);
    escortFrame.fillRoundedRect(panelLeft, panelTop, CONTROLS_W, STAGE_H, 16);
    escortFrame.lineStyle(2, 0x3b5875, 0.9);
    escortFrame.strokeRoundedRect(panelLeft, panelTop, CONTROLS_W, STAGE_H, 16);

    this.add
      .text(panelX, panelTop + 18, 'TU COMPAÑERO', {
        fontFamily: 'system-ui, -apple-system, Segoe UI, sans-serif',
        fontSize: '11px',
        fontStyle: 'bold',
        color: '#8fb4d4',
      })
      .setOrigin(0.5)
      .setDepth(52);

    const scale = 0.54;
    const bootsY = 392;
    const charY = bootsY - spec.feetY * scale;

    this.add.ellipse(panelX, bootsY, 128, 22, option.accentColor, 0.22).setDepth(48);

    this.escortCharacter = new TacticalCharacter(this, panelX, charY, {
      characterId: this.activeCharacterId,
      facing: 'front',
      gesture: 'salute',
      expression: 'happy',
      visualMode: 'auto',
    });
    this.escortCharacter.setScale(scale).setDepth(50);

    // Placa bajo las botas del personaje elegido
    const plate = this.add.container(panelX, bootsY + 26).setDepth(52);
    const bg = this.add.graphics();
    bg.fillStyle(0x0c192b, 0.94);
    bg.fillRoundedRect(-82, -13, 164, 26, 8);
    bg.lineStyle(2, option.accentColor, 0.95);
    bg.strokeRoundedRect(-82, -13, 164, 26, 8);
    const label = this.add
      .text(0, 0, option.shortLabel, {
        fontFamily: 'system-ui, -apple-system, Segoe UI, sans-serif',
        fontSize: '11px',
        fontStyle: 'bold',
        color: option.accentHex,
      })
      .setOrigin(0.5);
    plate.add([bg, label]);
  }

  /** Construye el escenario central con plataforma giratoria de 4 posiciones y controles de giro. */
  private buildTurntableStage(): void {
    const left = STAGE_X - STAGE_W / 2;
    const top = STAGE_Y - STAGE_H / 2;

    // Marco del hangar/exhibidor
    const stageFrame = this.add.graphics().setDepth(46);
    stageFrame.fillStyle(0x050b14, 0.62);
    stageFrame.fillRoundedRect(left, top + 6, STAGE_W, STAGE_H, 20);
    stageFrame.fillStyle(0x0c1a2c, 0.92);
    stageFrame.fillRoundedRect(left, top, STAGE_W, STAGE_H, 20);
    stageFrame.fillStyle(0xffffff, 0.05);
    stageFrame.fillRoundedRect(left + 10, top + 8, STAGE_W - 20, 48, 14);
    stageFrame.lineStyle(3, 0xd8a33a, 0.92);
    stageFrame.strokeRoundedRect(left, top, STAGE_W, STAGE_H, 20);

    // Foco suave ambiental detrás del vehículo
    const spotlight = this.add.graphics().setDepth(47);
    spotlight.fillStyle(0x3a76a8, 0.16);
    spotlight.fillCircle(STAGE_X, VEHICLE_Y, 142);

    // Plataforma circular giratoria debajo de las ruedas
    this.turntableRing = this.add.graphics().setDepth(48);
    this.drawTurntablePlatform();

    // Título, rol e indicador de posición dentro del exhibidor
    this.vehicleTitleText = this.add
      .text(left + 24, top + 15, '', {
        fontFamily: 'system-ui, -apple-system, Segoe UI, sans-serif',
        fontSize: '20px',
        fontStyle: 'bold',
        color: '#ffe082',
      })
      .setDepth(52);

    this.vehicleRoleText = this.add
      .text(left + 24, top + 40, '', {
        fontFamily: 'system-ui, -apple-system, Segoe UI, sans-serif',
        fontSize: '12px',
        color: '#a8d6f0',
      })
      .setDepth(52);

    this.viewIndicatorText = this.add
      .text(STAGE_X, top + STAGE_H - 58, '', {
        fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
        fontSize: '12px',
        fontStyle: 'bold',
        color: '#95f2c0',
      })
      .setOrigin(0.5)
      .setDepth(52);

    // Botón para activar/desactivar giro automático continuo por las 4 posiciones
    this.autoRotateBtn = new TacticalButton(this, left + STAGE_W - 88, top + 30, {
      label: 'Giro 360°: OFF',
      width: 142,
      height: 30,
      fontSize: '11px',
      accentColor: 0x4fc3f7,
      active: false,
      onClick: () => this.toggleAutoRotate(),
    }).setDepth(56);

    // Instancia viva del vehículo táctico con la configuración de equipamiento actual
    this.vehicle = new TacticalVehicle(this, STAGE_X, VEHICLE_Y, {
      vehicleId: this.selectedVehicle,
      view: this.activeView,
      wheelMode: this.wheelMode,
      sirensOn: this.sirensOn,
      xmasLightsOn: this.xmasLightsOn,
      headlightsOn: this.headlightsOn,
      holidayKitVisible: this.holidayKitVisible,
    });
    this.vehicle.setScale(VEHICLE_CARD_META[this.selectedVehicle].showcaseScale);
    this.vehicle.setWeatherHeadlightBoost(WEATHER_PALETTES.night.headlightBoost);
    this.vehicle.setDepth(51);

    // Zona interactiva sobre el vehículo: permite arrastrar horizontalmente o hacer clic para girar
    const dragZone = this.add
      .zone(STAGE_X, VEHICLE_Y + 4, 500, 204)
      .setDepth(54)
      .setInteractive({ useHandCursor: true });

    dragZone.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      if (this.isTransitioning) return;
      this.dragStartX = pointer.x;
      this.dragConsumed = false;
      this.activePointerId = pointer.id;
    });

    this.input.on('pointermove', (pointer: Phaser.Input.Pointer) => {
      if (
        this.isTransitioning ||
        this.dragStartX === null ||
        pointer.id !== this.activePointerId ||
        !pointer.isDown
      ) {
        return;
      }

      const dx = pointer.x - this.dragStartX;
      if (Math.abs(dx) >= DRAG_STEP_PX) {
        const direction: -1 | 1 = dx > 0 ? 1 : -1;
        this.dragStartX = pointer.x;
        this.dragConsumed = true;
        this.disableAutoRotate();
        this.rotateVehicle(direction);
      }
    });

    const endDrag = (pointer: Phaser.Input.Pointer, insideZone: boolean): void => {
      if (pointer.id !== this.activePointerId) return;
      const shouldTapRotate = !this.dragConsumed && insideZone && !this.isTransitioning;
      this.dragStartX = null;
      this.dragConsumed = false;
      this.activePointerId = null;

      if (shouldTapRotate) {
        this.disableAutoRotate();
        this.rotateVehicle(1);
      }
    };

    dragZone.on('pointerup', (pointer: Phaser.Input.Pointer) => endDrag(pointer, true));
    this.input.on('pointerup', (pointer: Phaser.Input.Pointer) => endDrag(pointer, false));

    // Botones laterales prominentes para girar izquierda / derecha
    new TacticalButton(this, left + 66, VEHICLE_Y + 8, {
      label: '⟲  Girar',
      width: 102,
      height: 44,
      fontSize: '13px',
      accentColor: 0x3b6e8c,
      active: false,
      onClick: () => {
        this.disableAutoRotate();
        this.rotateVehicle(-1);
      },
    }).setDepth(56);

    new TacticalButton(this, left + STAGE_W - 66, VEHICLE_Y + 8, {
      label: 'Girar  ⟳',
      width: 102,
      height: 44,
      fontSize: '13px',
      accentColor: 0x3b6e8c,
      active: false,
      onClick: () => {
        this.disableAutoRotate();
        this.rotateVehicle(1);
      },
    }).setDepth(56);

    // 4 botones directos para cada una de las 4 posiciones del vehículo
    const startX = STAGE_X - ((VEHICLE_TURNTABLE_ORDER.length - 1) * 142) / 2;
    VEHICLE_TURNTABLE_ORDER.forEach((view, idx) => {
      const meta = getVehicleViewMeta(view);
      const btn = new TacticalButton(this, startX + idx * 142, top + STAGE_H - 26, {
        label: `${meta.shortLabel} (${meta.angleLabel})`,
        width: 132,
        height: 32,
        fontSize: '11px',
        accentColor: 0xd8a33a,
        active: view === this.activeView,
        onClick: () => {
          this.disableAutoRotate();
          this.setVehicleView(view, true);
        },
      }).setDepth(56);
      this.viewButtons.set(view, btn);
    });
  }

  /** Construye el panel lateral derecho con controles adicionales de torreta, puertas, ruedas y luces. */
  private buildExtraControlsPanel(): void {
    const panelLeft = CONTROLS_X - CONTROLS_W / 2;
    const panelTop = STAGE_Y - STAGE_H / 2;

    const frame = this.add.graphics().setDepth(46);
    frame.fillStyle(0x050b14, 0.56);
    frame.fillRoundedRect(panelLeft, panelTop + 5, CONTROLS_W, STAGE_H, 16);
    frame.fillStyle(0x0b1727, 0.92);
    frame.fillRoundedRect(panelLeft, panelTop, CONTROLS_W, STAGE_H, 16);
    frame.lineStyle(2, 0x3b5875, 0.95);
    frame.strokeRoundedRect(panelLeft, panelTop, CONTROLS_W, STAGE_H, 16);

    this.add
      .text(CONTROLS_X, panelTop + 18, 'CONTROLES DEL AUTO', {
        fontFamily: 'system-ui, -apple-system, Segoe UI, sans-serif',
        fontSize: '11px',
        fontStyle: 'bold',
        color: '#ffe082',
      })
      .setOrigin(0.5)
      .setDepth(52);

    const btnW = 188;
    const btnH = 28;
    const startY = panelTop + 46;
    const rowStep = 33;

    // 1. Mover torreta superior
    this.turretBtn = new TacticalButton(this, CONTROLS_X, startY + rowStep * 0, {
      label: 'Girar Torreta [T]',
      width: btnW,
      height: btnH,
      fontSize: '11px',
      accentColor: 0x90a4ae,
      active: false,
      onClick: () => this.sweepTurret(),
    }).setDepth(56);

    // 2. Abrir / cerrar puertas laterales
    this.doorsBtn = new TacticalButton(this, CONTROLS_X, startY + rowStep * 1, {
      label: 'Puertas: Cerradas',
      width: btnW,
      height: btnH,
      fontSize: '11px',
      accentColor: 0xe6a83a,
      active: this.doorsOpen,
      onClick: () => this.toggleDoors(),
    }).setDepth(56);

    // 3. Probar rodamiento de ruedas y suspensión
    this.rollBtn = new TacticalButton(this, CONTROLS_X, startY + rowStep * 2, {
      label: 'Rodar: Detenido',
      width: btnW,
      height: btnH,
      fontSize: '11px',
      accentColor: 0x4fc3f7,
      active: false,
      onClick: () => this.cycleRollSpeed(),
    }).setDepth(56);

    // 4. Cambiar tipo de ruedas (Cadenas / Estática / Motion)
    this.wheelsBtn = new TacticalButton(this, CONTROLS_X, startY + rowStep * 3, {
      label: WHEEL_MODE_LABELS[this.wheelMode],
      width: btnW,
      height: btnH,
      fontSize: '11px',
      accentColor: 0x5c9ce6,
      active: true,
      onClick: () => this.cycleWheelMode(),
    }).setDepth(56);

    // 5. Encender / apagar faros delanteros
    this.headlightsBtn = new TacticalButton(this, CONTROLS_X, startY + rowStep * 4, {
      label: 'Faros: ON [L]',
      width: btnW,
      height: btnH,
      fontSize: '11px',
      accentColor: 0xffd54f,
      active: this.headlightsOn,
      onClick: () => this.toggleHeadlights(),
    }).setDepth(56);

    // 6. Encender / apagar sirenas SEDENA
    this.sirensBtn = new TacticalButton(this, CONTROLS_X, startY + rowStep * 5, {
      label: 'Sirena: ON [K]',
      width: btnW,
      height: btnH,
      fontSize: '11px',
      accentColor: 0xef5350,
      active: this.sirensOn,
      onClick: () => this.toggleSirens(),
    }).setDepth(56);

    // 7. Encender / apagar serie de luces navideñas
    this.xmasBtn = new TacticalButton(this, CONTROLS_X, startY + rowStep * 6, {
      label: 'Luces Nav.: ON [N]',
      width: btnW,
      height: btnH,
      fontSize: '11px',
      accentColor: 0x66bb6a,
      active: this.xmasLightsOn,
      onClick: () => this.toggleXmasLights(),
    }).setDepth(56);

    // 8. Mostrar / ocultar kit navideño N-III-E
    this.holidayKitBtn = new TacticalButton(this, CONTROLS_X, startY + rowStep * 7, {
      label: 'Kit N-III-E: ON [H]',
      width: btnW,
      height: btnH,
      fontSize: '11px',
      accentColor: 0xd8a33a,
      active: this.holidayKitVisible,
      onClick: () => this.toggleHolidayKit(),
    }).setDepth(56);
  }

  /** Asegura vista lateral al accionar piezas visibles solo en perfil (torreta, puertas o rodado). */
  private ensureSideViewForMechanic(): void {
    this.disableAutoRotate();
    if (this.activeView === 'front' || this.activeView === 'rear') {
      this.setVehicleView('right', true);
    }
  }

  /** Rota la torreta superior entre ángulos de vigilancia. */
  private sweepTurret(): void {
    if (this.isTransitioning) return;
    this.ensureSideViewForMechanic();
    this.turretSweepIndex = (this.turretSweepIndex + 1) % TURRET_SWEEP_ANGLES.length;
    const angle = TURRET_SWEEP_ANGLES[this.turretSweepIndex];
    this.vehicle.setTurretAngle(angle);
    this.refreshExtraControlLabels();
  }

  /** Abre o cierra las puertas laterales animadas del vehículo. */
  private toggleDoors(): void {
    if (this.isTransitioning) return;
    this.ensureSideViewForMechanic();
    this.doorsOpen = !this.doorsOpen;
    this.vehicle.setDoorsOpen(this.doorsOpen);
    this.refreshExtraControlLabels();
  }

  /** Alterna velocidad de prueba de rodamiento de ruedas (0 -> 140 -> 340 px/s). */
  private cycleRollSpeed(): void {
    if (this.isTransitioning) return;
    this.ensureSideViewForMechanic();
    if (this.rollSpeed === 0) {
      this.rollSpeed = 140;
    } else if (this.rollSpeed === 140) {
      this.rollSpeed = 340;
    } else {
      this.rollSpeed = 0;
    }
    this.vehicle.setSpeed(this.rollSpeed);
    this.refreshExtraControlLabels();
  }

  /** Cambia el tipo de ruedas entre cadenas para nieve, estática y motion blur. */
  private cycleWheelMode(): void {
    if (this.isTransitioning) return;
    this.ensureSideViewForMechanic();
    const nextIdx = (WHEEL_MODE_CYCLE.indexOf(this.wheelMode) + 1) % WHEEL_MODE_CYCLE.length;
    this.wheelMode = WHEEL_MODE_CYCLE[nextIdx];
    this.vehicle.setWheelMode(this.wheelMode);
    this.registry.set('wheelMode', this.wheelMode);
    this.refreshExtraControlLabels();
  }

  /** Enciende o apaga los faros delanteros del vehículo. */
  private toggleHeadlights(): void {
    if (this.isTransitioning) return;
    if (this.activeView === 'rear') {
      this.disableAutoRotate();
      this.setVehicleView('front', true);
    }
    this.headlightsOn = !this.headlightsOn;
    this.vehicle.setHeadlightsActive(this.headlightsOn);
    this.registry.set('headlightsOn', this.headlightsOn);
    this.refreshExtraControlLabels();
  }

  /** Enciende o apaga las sirenas estroboscópicas rojo/azul. */
  private toggleSirens(): void {
    if (this.isTransitioning) return;
    this.sirensOn = !this.sirensOn;
    this.vehicle.setSirensActive(this.sirensOn);
    this.registry.set('sirensOn', this.sirensOn);
    this.refreshExtraControlLabels();
  }

  /** Enciende o apaga el parpadeo de las luces navideñas. */
  private toggleXmasLights(): void {
    if (this.isTransitioning) return;
    this.ensureSideViewForMechanic();
    this.xmasLightsOn = !this.xmasLightsOn;
    this.vehicle.setXmasLightsActive(this.xmasLightsOn);
    this.registry.set('xmasLightsOn', this.xmasLightsOn);
    this.refreshExtraControlLabels();
  }

  /** Muestra u oculta el módulo completo del Kit Navideño N-III-E. */
  private toggleHolidayKit(): void {
    if (this.isTransitioning) return;
    this.ensureSideViewForMechanic();
    this.holidayKitVisible = !this.holidayKitVisible;
    this.vehicle.setHolidayKitVisible(this.holidayKitVisible);
    this.registry.set('holidayKitVisible', this.holidayKitVisible);
    this.refreshExtraControlLabels();
  }

  /** Sincroniza etiquetas y estados activos de todos los controles adicionales del panel. */
  private refreshExtraControlLabels(): void {
    const turretAngle = TURRET_SWEEP_ANGLES[this.turretSweepIndex];
    this.turretBtn
      .setActiveState(turretAngle !== 0)
      .setLabel(turretAngle === 0 ? 'Torreta: 0° [T]' : `Torreta: ${turretAngle > 0 ? '+' : ''}${turretAngle}° [T]`);

    this.doorsBtn
      .setActiveState(this.doorsOpen)
      .setLabel(this.doorsOpen ? 'Puertas: Abiertas' : 'Puertas: Cerradas');

    const rollLabel =
      this.rollSpeed === 0
        ? 'Rodar: Detenido'
        : this.rollSpeed === 140
          ? 'Rodar: Lento'
          : 'Rodar: Patrulla';
    this.rollBtn.setActiveState(this.rollSpeed > 0).setLabel(rollLabel);

    this.wheelsBtn.setActiveState(true).setLabel(WHEEL_MODE_LABELS[this.wheelMode]);

    this.headlightsBtn
      .setActiveState(this.headlightsOn)
      .setLabel(this.headlightsOn ? 'Faros: ON [L]' : 'Faros: OFF [L]');

    this.sirensBtn
      .setActiveState(this.sirensOn)
      .setLabel(this.sirensOn ? 'Sirena: ON [K]' : 'Sirena: OFF [K]');

    this.xmasBtn
      .setActiveState(this.xmasLightsOn)
      .setLabel(this.xmasLightsOn ? 'Luces Nav.: ON [N]' : 'Luces Nav.: OFF [N]');

    this.holidayKitBtn
      .setActiveState(this.holidayKitVisible)
      .setLabel(this.holidayKitVisible ? 'Kit N-III-E: ON [H]' : 'Kit N-III-E: OFF [H]');
  }

  /** Dibuja el disco de plataforma giratoria resaltando el cuadrante de la vista actual. */
  private drawTurntablePlatform(): void {
    const cx = STAGE_X;
    const cy = 344;
    const activeIndex = VEHICLE_TURNTABLE_ORDER.indexOf(this.activeView);

    this.turntableRing.clear();
    // Base exterior de plataforma
    this.turntableRing.fillStyle(0x11243a, 0.9);
    this.turntableRing.fillEllipse(cx, cy, 380, 62);
    this.turntableRing.lineStyle(2.5, 0x4b7499, 0.85);
    this.turntableRing.strokeEllipse(cx, cy, 380, 62);

    // Anillo dorado interior
    this.turntableRing.fillStyle(0x183452, 0.65);
    this.turntableRing.fillEllipse(cx, cy, 308, 46);
    this.turntableRing.lineStyle(2, 0xd8a33a, 0.78);
    this.turntableRing.strokeEllipse(cx, cy, 308, 46);

    // 4 marcadores cardinales de posición sobre el borde del disco
    const markerAngles = [Math.PI * 0.5, 0, -Math.PI * 0.5, Math.PI];
    markerAngles.forEach((rad, idx) => {
      const mx = cx + Math.cos(rad) * 180;
      const my = cy + Math.sin(rad) * 28;
      const isCurrent = idx === activeIndex;
      this.turntableRing.fillStyle(isCurrent ? 0xffd54f : 0x5d8eb8, isCurrent ? 1 : 0.75);
      this.turntableRing.fillCircle(mx, my, isCurrent ? 6.5 : 4);
    });
  }

  /** Construye las 3 tarjetas inferiores para elegir entre Ocelot, Pick-up Cheyenne y Humvee. */
  private buildVehicleCards(): void {
    const xs = [316, 640, 964];

    SELECTABLE_VEHICLE_ORDER.forEach((id, idx) => {
      const spec = VEHICLE_SPECS[id];
      const meta = VEHICLE_CARD_META[id];
      const cx = xs[idx];
      const cy = CARD_Y;

      const bg = this.add.graphics().setPosition(cx, cy).setDepth(48);

      // Miniatura completa del vehículo escalada proporcionalmente sin deformar
      const thumb = this.add
        .image(cx - 82, cy + 2, ATLAS_KEYS.ENTITIES, spec.frames.viewLeft)
        .setOrigin(0.5)
        .setDepth(52);
      const fitScale = Math.min(108 / Math.max(thumb.width, 1), 68 / Math.max(thumb.height, 1));
      thumb.setScale(fitScale);

      const nameText = this.add
        .text(cx - 18, cy - 28, spec.displayName, {
          fontFamily: 'system-ui, -apple-system, Segoe UI, sans-serif',
          fontSize: '16px',
          fontStyle: 'bold',
          color: '#ffffff',
        })
        .setOrigin(0, 0.5)
        .setDepth(52);

      this.add
        .text(cx - 18, cy - 4, `${spec.code} • ${meta.shortTag}`, {
          fontFamily: 'system-ui, -apple-system, Segoe UI, sans-serif',
          fontSize: '11px',
          fontStyle: 'bold',
          color: '#9fd0f2',
        })
        .setOrigin(0, 0.5)
        .setDepth(52);

      const statusText = this.add
        .text(cx - 18, cy + 24, '', {
          fontFamily: 'system-ui, -apple-system, Segoe UI, sans-serif',
          fontSize: '11px',
          fontStyle: 'bold',
          color: '#ffe082',
        })
        .setOrigin(0, 0.5)
        .setDepth(52);

      const hitZone = this.add
        .zone(cx, cy, CARD_W, CARD_H)
        .setDepth(56)
        .setInteractive({ useHandCursor: true });

      const card: VehicleCardView = {
        id,
        x: cx,
        y: cy,
        hotkeyLabel: `Tecla [${idx + 1}] • Clic para elegir`,
        bg,
        nameText,
        statusText,
        thumb,
        hitZone,
      };

      hitZone.on('pointerover', () => {
        if (this.isTransitioning) return;
        this.hoveredCardId = id;
        this.drawVehicleCard(card);
      });

      hitZone.on('pointerout', () => {
        if (this.hoveredCardId === id) {
          this.hoveredCardId = null;
          this.drawVehicleCard(card);
        }
      });

      hitZone.on('pointerdown', () => {
        if (this.isTransitioning) return;
        this.selectVehicle(id);
      });

      this.cards.push(card);
    });
  }

  /** Dibuja una tarjeta de selección de vehículo según estado activo y hover. */
  private drawVehicleCard(card: VehicleCardView): void {
    const isSelected = card.id === this.selectedVehicle;
    const isHovered = card.id === this.hoveredCardId;
    const hw = CARD_W / 2;
    const hh = CARD_H / 2;

    const fill = isSelected ? 0x132b45 : isHovered ? 0x132539 : 0x0b1625;
    const border = isSelected ? 0xffd54f : isHovered ? 0x8ec5f0 : 0x344e69;

    card.bg.clear();
    card.bg.fillStyle(0x040912, 0.55);
    card.bg.fillRoundedRect(-hw, -hh + 4, CARD_W, CARD_H, 14);
    card.bg.fillStyle(fill, isSelected ? 0.96 : 0.9);
    card.bg.fillRoundedRect(-hw, -hh, CARD_W, CARD_H, 14);

    // Fondo sutil detrás de la miniatura del auto
    card.bg.fillStyle(isSelected ? 0xd8a33a : 0x2a4563, isSelected ? 0.16 : 0.22);
    card.bg.fillRoundedRect(-hw + 12, -hh + 12, 112, CARD_H - 24, 10);

    card.bg.lineStyle(isSelected ? 3.5 : 2, border, 1);
    card.bg.strokeRoundedRect(-hw, -hh, CARD_W, CARD_H, 14);

    card.nameText.setColor(isSelected ? '#ffe082' : '#e4f0fa');
    card.statusText
      .setText(isSelected ? '★  VEHÍCULO ELEGIDO' : card.hotkeyLabel)
      .setColor(isSelected ? '#95f2c0' : '#8fb4d4');
    card.thumb.setAlpha(isSelected ? 1 : 0.86);
  }

  /** Construye el pie de escena con botón de regreso y botón principal para confirmar el auto. */
  private buildFooterControls(): void {
    const { width, height } = this.scale;
    const cx = width / 2;
    const btnY = 638;
    const btnW = 456;
    const btnH = 58;

    const footerShade = this.add.graphics().setDepth(48);
    footerShade.fillStyle(0x07111e, 0.85);
    footerShade.fillRect(0, 586, width, height - 586);
    footerShade.lineStyle(2, 0xd8a33a, 0.72);
    footerShade.lineBetween(0, 586, width, 586);

    // Botón para volver a cambiar de personaje (o escena anterior configurada)
    new TacticalButton(this, 122, btnY, {
      label: '← Volver',
      width: 168,
      height: 42,
      accentColor: 0x3b6e8c,
      active: false,
      fontSize: '13px',
      onClick: () => this.goBack(),
    }).setDepth(56);

    // Halo pulsante detrás del botón confirmar
    this.confirmGlow = this.add.graphics().setPosition(cx, btnY).setDepth(52);
    this.confirmGlow.fillStyle(0xffd54f, 0.26);
    this.confirmGlow.fillRoundedRect(-(btnW + 20) / 2, -(btnH + 18) / 2, btnW + 20, btnH + 18, 20);

    this.tweens.add({
      targets: this.confirmGlow,
      scaleX: 1.05,
      scaleY: 1.12,
      alpha: { from: 0.88, to: 0.24 },
      duration: 1150,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    });

    this.confirmContainer = this.add.container(cx, btnY).setDepth(56);
    this.confirmBg = this.add.graphics();
    this.confirmLabel = this.add
      .text(0, -1, '', {
        fontFamily: 'system-ui, -apple-system, Segoe UI, sans-serif',
        fontSize: '20px',
        fontStyle: 'bold',
        color: '#ffffff',
        stroke: '#0d2617',
        strokeThickness: 4,
      })
      .setOrigin(0.5);

    this.confirmContainer.add([this.confirmBg, this.confirmLabel]);
    this.confirmContainer.setSize(btnW, btnH);
    this.confirmContainer.setInteractive({ useHandCursor: true });
    this.redrawConfirmButton(btnW, btnH);

    this.confirmIdlePulse = this.tweens.add({
      targets: this.confirmContainer,
      scaleX: 1.02,
      scaleY: 1.02,
      duration: 1150,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    });

    this.confirmContainer.on('pointerover', () => {
      if (this.isTransitioning) return;
      this.confirmHovered = true;
      this.confirmIdlePulse?.pause();
      this.confirmContainer.setScale(1.035);
      this.redrawConfirmButton(btnW, btnH);
    });

    this.confirmContainer.on('pointerout', () => {
      this.confirmHovered = false;
      this.confirmContainer.setScale(1);
      this.confirmIdlePulse?.resume();
      this.redrawConfirmButton(btnW, btnH);
    });

    this.confirmContainer.on('pointerdown', () => {
      if (this.isTransitioning) return;
      this.confirmContainer.setScale(0.97);
    });

    this.confirmContainer.on('pointerup', () => {
      if (this.isTransitioning) return;
      this.confirmContainer.setScale(1);
      this.confirmSelection();
    });

    this.add
      .text(
        cx,
        694,
        '[←]/[→] o [1-3]: Vehículo  •  [Q]/[E] o arrastra: Girar  •  [T] Torreta  •  [P] Puertas  •  [L] Faros  •  [K] Sirena  •  [ENTER] Continuar',
        {
          fontFamily: 'system-ui, -apple-system, Segoe UI, sans-serif',
          fontSize: '12px',
          fontStyle: 'bold',
          color: '#c4def5',
        }
      )
      .setOrigin(0.5)
      .setDepth(54);
  }

  /** Dibuja el botón de confirmación estilo cel-shading. */
  private redrawConfirmButton(w: number, h: number): void {
    const hw = w / 2;
    const hh = h / 2;
    const fill = this.confirmHovered ? 0x2ec26b : 0x229954;
    const stroke = this.confirmHovered ? 0xfff3b0 : 0xffd54f;

    this.confirmBg.clear();
    this.confirmBg.fillStyle(0x0b2615, 0.85);
    this.confirmBg.fillRoundedRect(-hw, -hh + 5, w, h, 15);
    this.confirmBg.fillStyle(fill, 1);
    this.confirmBg.fillRoundedRect(-hw, -hh, w, h, 15);
    this.confirmBg.fillStyle(0xffffff, this.confirmHovered ? 0.24 : 0.16);
    this.confirmBg.fillRoundedRect(-hw + 6, -hh + 4, w - 12, h * 0.42, 11);
    this.confirmBg.lineStyle(3, stroke, 1);
    this.confirmBg.strokeRoundedRect(-hw, -hh, w, h, 15);
  }

  /** Registra atajos de teclado para elegir vehículo, girar 4 posiciones y accionar controles. */
  private bindKeyboardShortcuts(): void {
    const kb = this.input.keyboard;
    if (!kb) return;

    kb.on('keydown-ONE', () => this.selectVehicle('ocelot'));
    kb.on('keydown-TWO', () => this.selectVehicle('cheyenne'));
    kb.on('keydown-THREE', () => this.selectVehicle('humvee'));

    kb.on('keydown-LEFT', () => this.selectVehicle(stepVehicleSelection(this.selectedVehicle, -1)));
    kb.on('keydown-RIGHT', () => this.selectVehicle(stepVehicleSelection(this.selectedVehicle, 1)));

    kb.on('keydown-Q', () => {
      this.disableAutoRotate();
      this.rotateVehicle(-1);
    });
    kb.on('keydown-E', () => {
      this.disableAutoRotate();
      this.rotateVehicle(1);
    });
    kb.on('keydown-A', () => {
      this.disableAutoRotate();
      this.rotateVehicle(-1);
    });
    kb.on('keydown-D', () => {
      this.disableAutoRotate();
      this.rotateVehicle(1);
    });

    // Atajos de controles adicionales del vehículo
    kb.on('keydown-T', () => this.sweepTurret());
    kb.on('keydown-P', () => this.toggleDoors());
    kb.on('keydown-V', () => this.cycleRollSpeed());
    kb.on('keydown-W', () => this.cycleWheelMode());
    kb.on('keydown-L', () => this.toggleHeadlights());
    kb.on('keydown-K', () => this.toggleSirens());
    kb.on('keydown-N', () => this.toggleXmasLights());
    kb.on('keydown-H', () => this.toggleHolidayKit());

    kb.on('keydown-R', () => this.toggleAutoRotate());
    kb.on('keydown-ENTER', () => this.confirmSelection());
    kb.on('keydown-SPACE', () => this.confirmSelection());
    kb.on('keydown-ESC', () => this.goBack());
  }

  /** Cambia el vehículo activo en la plataforma manteniendo giro y equipamiento configurados. */
  private selectVehicle(id: VehicleId): void {
    if (this.isTransitioning) return;
    const changed = this.selectedVehicle !== id;
    this.selectedVehicle = id;
    this.doorsOpen = false;
    this.turretSweepIndex = 0;
    this.registry.set('selectedVehicle', id);

    const targetScale = VEHICLE_CARD_META[id].showcaseScale;
    this.tweens.killTweensOf(this.vehicle);
    this.vehicle.setVehicle(id);
    this.vehicle.setView(this.activeView);
    this.vehicle.setWheelMode(this.wheelMode);
    this.vehicle.setSpeed(this.rollSpeed);
    this.vehicle.setWeatherHeadlightBoost(WEATHER_PALETTES.night.headlightBoost);
    this.vehicle.setScale(targetScale);

    if (changed) {
      this.vehicle.setScale(targetScale * 0.88);
      this.tweens.add({
        targets: this.vehicle,
        scaleX: targetScale,
        scaleY: targetScale,
        duration: 240,
        ease: 'Back.easeOut',
      });

      // Reacción breve del sargento acompañante al cambiar de vehículo
      this.escortCharacter.setGesture('thumbsup');
      this.escortCharacter.setExpression('happy');
      this.time.delayedCall(650, () => {
        if (!this.isTransitioning) {
          this.escortCharacter.setGesture('salute');
        }
      });
    }

    this.refreshVehicleInfo();
    this.refreshExtraControlLabels();
    this.refreshCards();
  }

  /** Gira el vehículo un paso hacia la izquierda (-1) o derecha (+1) entre sus 4 posiciones. */
  private rotateVehicle(direction: -1 | 1): void {
    if (this.isTransitioning) return;
    const nextView = stepVehicleTurntable(this.activeView, direction);
    this.setVehicleView(nextView, true);
  }

  /** Establece una de las 4 posiciones con una transición visual de giro sobre la plataforma. */
  private setVehicleView(view: VehicleView, animate: boolean): void {
    if (this.isTransitioning) return;
    if (this.activeView === view && animate) return;

    this.activeView = view;
    this.autoRotateElapsedMs = 0;
    const targetScale = VEHICLE_CARD_META[this.selectedVehicle].showcaseScale;

    this.tweens.killTweensOf(this.vehicle);
    if (!animate) {
      this.vehicle.setView(view);
      this.vehicle.setScale(targetScale);
    } else {
      // Animación rápida de giro horizontal en el eje Y simulado para dar sensación 360°
      this.tweens.add({
        targets: this.vehicle,
        scaleX: targetScale * 0.16,
        duration: 85,
        ease: 'Sine.easeIn',
        onComplete: () => {
          this.vehicle.setView(view);
          this.tweens.add({
            targets: this.vehicle,
            scaleX: targetScale,
            scaleY: targetScale,
            duration: 155,
            ease: 'Back.easeOut',
          });
        },
      });
    }

    this.drawTurntablePlatform();
    this.refreshVehicleInfo();
    this.refreshViewButtons();
  }

  /** Activa o desactiva el giro automático continuo por las 4 posiciones del auto. */
  private toggleAutoRotate(): void {
    if (this.isTransitioning) return;
    this.autoRotateEnabled = !this.autoRotateEnabled;
    this.autoRotateElapsedMs = 0;
    this.autoRotateBtn
      .setActiveState(this.autoRotateEnabled)
      .setLabel(this.autoRotateEnabled ? 'Giro 360°: ON' : 'Giro 360°: OFF');
  }

  /** Pausa el giro automático si el usuario gira el vehículo manualmente. */
  private disableAutoRotate(): void {
    if (!this.autoRotateEnabled) return;
    this.autoRotateEnabled = false;
    this.autoRotateElapsedMs = 0;
    this.autoRotateBtn.setActiveState(false).setLabel('Giro 360°: OFF');
  }

  /** Actualiza textos de ficha del vehículo, ángulo actual y botón confirmar. */
  private refreshVehicleInfo(): void {
    const spec = VEHICLE_SPECS[this.selectedVehicle];
    const viewMeta = getVehicleViewMeta(this.activeView);

    this.vehicleTitleText.setText(`${spec.displayName.toUpperCase()}  •  ${spec.code}`);
    this.vehicleRoleText.setText(spec.role);
    this.viewIndicatorText.setText(
      `POSICIÓN ${viewMeta.stepNumber}/4  •  ${viewMeta.label.toUpperCase()} (${viewMeta.angleLabel})`
    );
    this.confirmLabel.setText(`▶  CONDUCIR ${spec.displayName.toUpperCase()} →`);
  }

  /** Sincroniza el resaltado de los 4 botones de posición. */
  private refreshViewButtons(): void {
    this.viewButtons.forEach((btn, view) => {
      btn.setActiveState(view === this.activeView);
    });
  }

  /** Redibuja las 3 tarjetas inferiores de selección de vehículo. */
  private refreshCards(): void {
    for (const card of this.cards) {
      this.drawVehicleCard(card);
    }
  }

  /** Confirma el vehículo y su configuración de luces/ruedas y lanza la misión con vehículo. */
  private confirmSelection(): void {
    if (this.isTransitioning) return;
    this.isTransitioning = true;
    this.disableAutoRotate();

    this.registry.set({
      selectedVehicle: this.selectedVehicle,
      wheelMode: this.wheelMode,
      sirensOn: this.sirensOn,
      xmasLightsOn: this.xmasLightsOn,
      headlightsOn: this.headlightsOn,
      holidayKitVisible: this.holidayKitVisible,
    });

    // Cierra puertas y muestra al escolta abordando rumbo al vehículo antes del fundido
    if (this.doorsOpen) {
      this.doorsOpen = false;
      this.vehicle.setDoorsOpen(false);
    }
    this.escortCharacter.setFacing('right');
    this.escortCharacter.setGesture('board_car');
    this.escortCharacter.setExpression('happy');
    this.vehicle.setSpeed(Math.max(this.rollSpeed, 180));

    this.time.delayedCall(340, () => {
      this.cameras.main.fadeOut(300, 6, 10, 18);
      this.cameras.main.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, () => {
        this.scene.start(this.nextScene);
      });
    });
  }

  /** Regresa a la escena anterior (por defecto, selección de personaje). */
  private goBack(): void {
    if (this.isTransitioning) return;
    this.isTransitioning = true;

    this.cameras.main.fadeOut(260, 6, 10, 18);
    this.cameras.main.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, () => {
      this.scene.start(this.backScene);
    });
  }

  public update(time: number, delta: number): void {
    this.worldMap.update(delta, 0);
    this.escortCharacter.updateCharacter(time, delta);
    this.vehicle.updateVehicle(time, delta);

    if (this.autoRotateEnabled && !this.isTransitioning) {
      this.autoRotateElapsedMs += delta;
      if (this.autoRotateElapsedMs >= AUTO_ROTATE_INTERVAL_MS) {
        this.autoRotateElapsedMs = 0;
        this.rotateVehicle(1);
      }
    }
  }
}
