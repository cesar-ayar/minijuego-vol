// GarageShowroomScene: Sandbox interactivo de inspección de vehículos, personajes y clima

import Phaser from 'phaser';
import { VEHICLE_ORDER, VEHICLE_SPECS } from '@/config/vehicles';
import { WEATHER_ORDER, WEATHER_PALETTES, interpolateWeather, type WeatherPalette } from '@/config/weather';
import { TacticalCharacter } from '@/entities/TacticalCharacter';
import { TacticalVehicle } from '@/entities/TacticalVehicle';
import {
  DEFAULT_PLAYABLE_CHARACTER,
  getPlayableCharacterOption,
  normalizePlayableCharacter,
} from '@/rules/characterSelection';
import {
  ATLAS_KEYS,
  SCENE_KEYS,
  type CharacterGesture,
  type PlayableCharacterId,
  type VehicleId,
  type VehicleView,
  type WeatherPhase,
  type WheelMode,
} from '@/types/game';
import { TacticalButton } from '@/ui/TacticalButton';
import { WinterWorldMap } from '@/world/WinterWorldMap';

/**
 * Escena sandbox de hangar/showroom para inspeccionar el Ocelot 6000672,
 * la Pick-up Cheyenne 3308031 y el Humvee en sus 4 vistas, probar apertura
 * de puertas, rotación de ruedas, torreta, sirenas/luces navideñas y ciclo
 * climático Día / Tarde / Noche.
 */
export class GarageShowroomScene extends Phaser.Scene {
  // Entidades principales
  private vehicle!: TacticalVehicle;
  private victoria!: TacticalCharacter;
  private bravo!: TacticalCharacter;

  // Estado actual del showroom
  private activeCharacterId: PlayableCharacterId = DEFAULT_PLAYABLE_CHARACTER;
  private activeVehicleId: VehicleId = 'ocelot';
  private activeView: VehicleView = 'left';
  private activeWheelMode: WheelMode = 'chains';
  private activeWeather: WeatherPhase = 'night';
  private rollSpeed = 0;
  private doorsOpen = false;
  private sirensOn = true;
  private xmasLightsOn = true;
  private headlightsOn = true;
  private holidayKitVisible = true;
  private turretSweepIndex = 0;
  private victoriaGestureIndex = 0;
  private bravoGestureIndex = 0;
  private bravoManualMoving = false;
  private keyJ!: Phaser.Input.Keyboard.Key;
  private keyL!: Phaser.Input.Keyboard.Key;
  private keyI!: Phaser.Input.Keyboard.Key;
  private keyK!: Phaser.Input.Keyboard.Key;
  private cursors!: Phaser.Types.Input.Keyboard.CursorKeys;
  private bravoPatrolBtn!: TacticalButton;
  private walkMarker!: Phaser.GameObjects.Ellipse;

  // Mapa modular del Cuartel Base y partículas de nieve
  private worldMap!: WinterWorldMap;
  private snowEmitter!: Phaser.GameObjects.Particles.ParticleEmitter;
  private currentPalette: WeatherPalette = { ...WEATHER_PALETTES.night };
  private weatherTweenObj = { t: 1 };
  private fromPalette: WeatherPalette = { ...WEATHER_PALETTES.night };
  private toPalette: WeatherPalette = { ...WEATHER_PALETTES.night };

  // Referencias de HUD para actualizar estados activos
  private vehicleTitleText!: Phaser.GameObjects.Text;
  private vehicleMetaText!: Phaser.GameObjects.Text;
  private telemetryText!: Phaser.GameObjects.Text;
  private vehicleButtons = new Map<VehicleId, TacticalButton>();
  private viewButtons = new Map<VehicleView, TacticalButton>();
  private wheelButtons = new Map<WheelMode, TacticalButton>();
  private weatherButtons = new Map<WeatherPhase, TacticalButton>();
  private doorsBtn!: TacticalButton;
  private rollBtn!: TacticalButton;
  private sirensBtn!: TacticalButton;
  private xmasBtn!: TacticalButton;
  private headlightsBtn!: TacticalButton;
  private holidayKitBtn!: TacticalButton;

  constructor() {
    super(SCENE_KEYS.GARAGE_SHOWROOM);
  }

  public create(): void {
    // Recupera preferencias guardadas en el registro de sesión
    this.activeCharacterId = normalizePlayableCharacter(this.registry.get('selectedCharacter'));
    this.activeVehicleId = (this.registry.get('selectedVehicle') as VehicleId) ?? 'ocelot';
    this.activeWeather = (this.registry.get('weatherPhase') as WeatherPhase) ?? 'night';
    this.activeWheelMode = (this.registry.get('wheelMode') as WheelMode) ?? 'chains';
    this.currentPalette = { ...WEATHER_PALETTES[this.activeWeather] };
    this.fromPalette = { ...this.currentPalette };
    this.toPalette = { ...this.currentPalette };

    this.buildBackdrop();
    this.buildEntities();
    this.buildControlPanel();
    this.bindKeyboardShortcuts();
    this.applyPalette(this.currentPalette);
    this.refreshHeaderInfo();
  }

  /** Construye el mapa del Cuartel Base (BaseMilitar + CaminoNevado) y nieve ambiental. */
  private buildBackdrop(): void {
    const { width } = this.scale;
    this.worldMap = new WinterWorldMap(this, 'base-showroom');

    // Partículas de nieve suaves con Phaser 4 ParticleEmitter
    this.snowEmitter = this.add
      .particles(0, 0, ATLAS_KEYS.ENTITIES, {
        frame: 'fx_snowflake',
        x: { min: -40, max: width + 40 },
        y: -15,
        lifespan: 7600,
        speedY: { min: 28, max: 62 },
        speedX: { min: -22, max: 14 },
        scale: { start: 0.28, end: 0.1 },
        alpha: { start: 0.72, end: 0.1 },
        frequency: 110,
        quantity: 1,
      })
      .setDepth(42);
  }

  /** Instancia el vehículo táctico modular y a Victoria y Sargento Bravo con cuerpo unificado. */
  private buildEntities(): void {
    this.vehicle = new TacticalVehicle(this, 640, 404, {
      vehicleId: this.activeVehicleId,
      view: this.activeView,
      wheelMode: this.activeWheelMode,
      sirensOn: this.sirensOn,
      xmasLightsOn: this.xmasLightsOn,
      headlightsOn: this.headlightsOn,
      holidayKitVisible: this.holidayKitVisible,
    });
    this.vehicle.setDepth(25);

    // Sargento Victoria a la izquierda (usa V_Bravo_Victoria estático en reposo y rig unido en gestos)
    const victoriaSelected = this.activeCharacterId === 'victoria';
    this.victoria = new TacticalCharacter(this, 198, 412, {
      characterId: 'victoria',
      facing: 'front',
      gesture: victoriaSelected ? 'salute' : 'idle',
      expression: victoriaSelected ? 'happy' : 'neutral',
      visualMode: 'auto',
    });
    this.victoria.setDepth(28);

    // Sargento Bravo a la derecha con cuerpo unificado y capacidad de desplazamiento/patrullaje
    const bravoSelected = this.activeCharacterId === 'bravo';
    this.bravo = new TacticalCharacter(this, 1086, 412, {
      characterId: 'bravo',
      facing: 'front',
      gesture: bravoSelected ? 'salute' : 'idle',
      expression: bravoSelected ? 'happy' : 'neutral',
      visualMode: 'auto',
      moveSpeed: 165,
    });
    this.bravo.setDepth(30);

    // Marcador visual discreto cuando el usuario hace clic en el patio para mover a Bravo
    this.walkMarker = this.add
      .ellipse(1086, 506, 42, 14, 0xffe082, 0.75)
      .setDepth(22)
      .setVisible(false);

    // Zona interactiva del patio para caminar a Sargento Bravo con un clic
    const patioWalkZone = this.add
      .zone(640, 492, 1220, 96)
      .setDepth(19)
      .setInteractive({ useHandCursor: true });
    patioWalkZone.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      const targetX = Phaser.Math.Clamp(pointer.x, 120, 1160);
      const targetY = Phaser.Math.Clamp(pointer.y - 88, 378, 428);
      this.bravo.walkTo(targetX, targetY);
      this.bravoPatrolBtn.setActiveState(false).setLabel('Patrullar');

      this.walkMarker.setPosition(targetX, targetY + 95).setScale(1).setAlpha(0.85).setVisible(true);
      this.tweens.killTweensOf(this.walkMarker);
      this.tweens.add({
        targets: this.walkMarker,
        scale: 1.5,
        alpha: 0,
        duration: 520,
        onComplete: () => this.walkMarker.setVisible(false),
      });
    });

    // Botones compactos bajo las botas (resalta al personaje elegido en el Momento 3)
    this.createCharacterBadge(
      198,
      534,
      victoriaSelected ? '★ SGTO. VICTORIA (Gesto)' : 'SGTO. VICTORIA (Gesto)',
      204,
      () => {
        const gestures: CharacterGesture[] = [
          'idle',
          'salute',
          'thumbsup',
          'tablet',
          'walk',
          'run',
          'jump',
          'board_car',
        ];
        this.victoriaGestureIndex = (this.victoriaGestureIndex + 1) % gestures.length;
        const g = gestures[this.victoriaGestureIndex];
        this.victoria.setFacing(g === 'idle' || g === 'salute' || g === 'thumbsup' ? 'front' : 'right');
        this.victoria.setGesture(g);
        this.victoria.setExpression(g === 'idle' ? 'neutral' : this.victoriaGestureIndex % 2 === 0 ? 'happy' : 'talk');
      },
      victoriaSelected
    );

    this.createCharacterBadge(
      1020,
      534,
      bravoSelected ? '★ SGTO. BRAVO (Gesto)' : 'SGTO. BRAVO (Gesto)',
      180,
      () => {
        const gestures: CharacterGesture[] = [
          'idle',
          'salute',
          'thumbsup',
          'tablet',
          'walk',
          'run',
          'jump',
          'board_car',
        ];
        this.bravoGestureIndex = (this.bravoGestureIndex + 1) % gestures.length;
        const g = gestures[this.bravoGestureIndex];
        this.bravo.stopMoving(true);
        this.bravoPatrolBtn.setActiveState(false).setLabel('Patrullar');
        this.bravo.setFacing(g === 'idle' || g === 'salute' || g === 'thumbsup' ? 'front' : 'left');
        this.bravo.setGesture(g);
        this.bravo.setExpression(g === 'idle' ? 'neutral' : g === 'salute' ? 'alert' : 'happy');
      },
      bravoSelected
    );

    this.bravoPatrolBtn = new TacticalButton(this, 1166, 534, {
      label: 'Patrullar',
      width: 102,
      height: 28,
      fontSize: '11px',
      accentColor: 0x37b86d,
      active: false,
      onClick: () => {
        const next = !this.bravo.isPatrolling();
        this.bravo.setPatrol(next, 290, 1110);
        this.bravoPatrolBtn.setActiveState(next).setLabel(next ? 'Detener' : 'Patrullar');
      },
    }).setDepth(50);
  }

  /** Crea una placa interactiva debajo de cada personaje para alternar poses modulares. */
  private createCharacterBadge(
    x: number,
    y: number,
    text: string,
    width: number,
    onClick: () => void,
    highlighted = false
  ): void {
    const btn = new TacticalButton(this, x, y, {
      label: text,
      width,
      height: 28,
      fontSize: '11px',
      accentColor: highlighted ? 0xd8a33a : 0x3b6e8c,
      active: highlighted,
      onClick,
    });
    btn.setDepth(50);
  }

  /** Construye la barra superior y la consola de control inferior del Showroom. */
  private buildControlPanel(): void {
    const { width } = this.scale;

    // --- BARRA SUPERIOR ---
    const topBar = this.add.graphics().setDepth(50);
    topBar.fillStyle(0x0b1523, 0.86);
    topBar.fillRect(0, 0, width, 66);
    topBar.lineStyle(2, 0xd8a33a, 0.9);
    topBar.lineBetween(0, 66, width, 66);

    this.vehicleTitleText = this.add
      .text(24, 12, '', {
        fontFamily: 'system-ui, -apple-system, Segoe UI, sans-serif',
        fontSize: '21px',
        fontStyle: 'bold',
        color: '#ffe082',
      })
      .setDepth(52);

    this.vehicleMetaText = this.add
      .text(24, 39, '', {
        fontFamily: 'system-ui, sans-serif',
        fontSize: '13px',
        color: '#a8cbe8',
      })
      .setDepth(52);

    this.telemetryText = this.add
      .text(width - 372, 24, '', {
        fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
        fontSize: '12px',
        color: '#8ee6b5',
      })
      .setOrigin(1, 0.5)
      .setDepth(52);

    // Botón de kiosco para regresar al protector de pantalla y relevar turno
    new TacticalButton(this, width - 294, 33, {
      label: 'Protector',
      width: 118,
      height: 40,
      accentColor: 0x3b6e8c,
      active: false,
      fontSize: '12px',
      onClick: () => this.scene.start(SCENE_KEYS.KIOSK_ATTRACT),
    }).setDepth(54);

    // Botón para lanzar la escena de patrulla con el vehículo configurado
    new TacticalButton(this, width - 120, 33, {
      label: 'INICIAR PATRULLA →',
      width: 204,
      height: 40,
      accentColor: 0x37b86d,
      active: true,
      fontSize: '13px',
      onClick: () => this.launchPatrolMission(),
    }).setDepth(54);

    // --- CONSOLA INFERIOR DE CONTROLES (y = 556..720) ---
    const panel = this.add.graphics().setDepth(50);
    panel.fillStyle(0x0b1523, 0.94);
    panel.fillRoundedRect(16, 552, width - 32, 156, 12);
    panel.lineStyle(2, 0x344e69, 1);
    panel.strokeRoundedRect(16, 552, width - 32, 156, 12);

    const addSectionLabel = (x: number, y: number, label: string): void => {
      this.add
        .text(x, y, label, {
          fontFamily: 'system-ui, sans-serif',
          fontSize: '11px',
          fontStyle: 'bold',
          color: '#8fb4d4',
        })
        .setDepth(52);
    };

    // Fila 1 (Izquierda): Selector de Vehículos
    addSectionLabel(34, 562, '1. VEHÍCULO TÁCTICO [1-3]');
    VEHICLE_ORDER.forEach((vId, idx) => {
      const spec = VEHICLE_SPECS[vId];
      const label = vId === 'ocelot' ? 'Ocelot 6000672' : vId === 'cheyenne' ? 'Pick-up 3308031' : 'Humvee';
      const btn = new TacticalButton(this, 104 + idx * 144, 598, {
        label,
        width: 136,
        height: 34,
        active: vId === this.activeVehicleId,
        onClick: () => this.selectVehicle(vId),
      }).setDepth(54);
      this.vehicleButtons.set(vId, btn);
      void spec;
    });

    // Fila 1 (Centro): Selector de Vistas
    addSectionLabel(478, 562, '2. VISTA [Q/W/E/R]');
    const viewItems: Array<{ id: VehicleView; label: string }> = [
      { id: 'front', label: 'Frontal' },
      { id: 'left', label: 'Lat. Izq.' },
      { id: 'right', label: 'Lat. Der.' },
      { id: 'rear', label: 'Trasera' },
    ];
    viewItems.forEach((item, idx) => {
      const btn = new TacticalButton(this, 526 + idx * 96, 598, {
        label: item.label,
        width: 88,
        height: 34,
        active: item.id === this.activeView,
        onClick: () => this.selectView(item.id),
      }).setDepth(54);
      this.viewButtons.set(item.id, btn);
    });

    // Fila 1 (Derecha): Ciclo Climático Día / Tarde / Noche
    addSectionLabel(884, 562, '3. CLIMA / LUZ [C]');
    const weatherLabels: Record<WeatherPhase, string> = {
      day: 'Día',
      afternoon: 'Tarde',
      night: 'Noche',
    };
    WEATHER_ORDER.forEach((phase, idx) => {
      const btn = new TacticalButton(this, 944 + idx * 108, 598, {
        label: weatherLabels[phase],
        width: 98,
        height: 34,
        accentColor: phase === 'day' ? 0x73c2fb : phase === 'afternoon' ? 0xf29f58 : 0x6f8ce8,
        active: phase === this.activeWeather,
        onClick: () => this.transitionWeather(phase),
      }).setDepth(54);
      this.weatherButtons.set(phase, btn);
    });

    // Fila 2 (Izquierda): Ruedas (Estática / Cadenas / Motion Blur)
    addSectionLabel(34, 636, '4. RUEDAS Y TRACCIÓN');
    const wheelItems: Array<{ id: WheelMode; label: string }> = [
      { id: 'static', label: 'Estática' },
      { id: 'chains', label: 'Cadenas Nieve' },
      { id: 'motion', label: 'Motion Blur' },
    ];
    wheelItems.forEach((item, idx) => {
      const btn = new TacticalButton(this, 96 + idx * 124, 674, {
        label: item.label,
        width: 116,
        height: 34,
        active: item.id === this.activeWheelMode,
        onClick: () => this.selectWheelMode(item.id),
      }).setDepth(54);
      this.wheelButtons.set(item.id, btn);
    });

    // Fila 2 (Centro): Puertas, Rodamiento y Torreta
    addSectionLabel(418, 636, '5. MECÁNICA MODULAR [D/T]');
    this.doorsBtn = new TacticalButton(this, 480, 674, {
      label: 'Puertas: Cerradas',
      width: 132,
      height: 34,
      accentColor: 0xe6a83a,
      active: this.doorsOpen,
      onClick: () => this.toggleDoors(),
    }).setDepth(54);

    this.rollBtn = new TacticalButton(this, 618, 674, {
      label: 'Rodar: 0 px/s',
      width: 128,
      height: 34,
      accentColor: 0x4fc3f7,
      active: false,
      onClick: () => this.cycleRollSpeed(),
    }).setDepth(54);

    new TacticalButton(this, 738, 674, {
      label: 'Girar Torreta',
      width: 98,
      height: 34,
      accentColor: 0x90a4ae,
      onClick: () => this.sweepTurret(),
    }).setDepth(54);

    // Fila 2 (Derecha): Sirenas, Luces Navideñas, Faros y Módulo Navideño
    addSectionLabel(808, 636, '6. ILUMINACIÓN Y MÓDULO N-III-E');
    this.sirensBtn = new TacticalButton(this, 854, 674, {
      label: 'Sirena ON',
      width: 96,
      height: 34,
      accentColor: 0xef5350,
      active: this.sirensOn,
      onClick: () => {
        this.sirensOn = !this.sirensOn;
        this.vehicle.setSirensActive(this.sirensOn);
        this.sirensBtn.setActiveState(this.sirensOn).setLabel(this.sirensOn ? 'Sirena ON' : 'Sirena OFF');
      },
    }).setDepth(54);

    this.xmasBtn = new TacticalButton(this, 962, 674, {
      label: 'Luces ON',
      width: 104,
      height: 34,
      accentColor: 0x66bb6a,
      active: this.xmasLightsOn,
      onClick: () => {
        this.xmasLightsOn = !this.xmasLightsOn;
        this.vehicle.setXmasLightsActive(this.xmasLightsOn);
        this.xmasBtn.setActiveState(this.xmasLightsOn).setLabel(this.xmasLightsOn ? 'Luces ON' : 'Luces OFF');
      },
    }).setDepth(54);

    this.headlightsBtn = new TacticalButton(this, 1074, 674, {
      label: 'Faros ON',
      width: 104,
      height: 34,
      accentColor: 0xffd54f,
      active: this.headlightsOn,
      onClick: () => {
        this.headlightsOn = !this.headlightsOn;
        this.vehicle.setHeadlightsActive(this.headlightsOn);
        this.headlightsBtn
          .setActiveState(this.headlightsOn)
          .setLabel(this.headlightsOn ? 'Faros ON' : 'Faros OFF');
      },
    }).setDepth(54);

    this.holidayKitBtn = new TacticalButton(this, 1188, 674, {
      label: 'Kit N-III-E',
      width: 106,
      height: 34,
      accentColor: 0xd8a33a,
      active: this.holidayKitVisible,
      onClick: () => {
        this.holidayKitVisible = !this.holidayKitVisible;
        this.vehicle.setHolidayKitVisible(this.holidayKitVisible);
        this.holidayKitBtn.setActiveState(this.holidayKitVisible);
      },
    }).setDepth(54);
  }

  /** Registra atajos de teclado pensados para uso ágil en kiosco de escritorio. */
  private bindKeyboardShortcuts(): void {
    const kb = this.input.keyboard;
    if (!kb) return;

    this.cursors = kb.createCursorKeys();
    this.keyJ = kb.addKey(Phaser.Input.Keyboard.KeyCodes.J);
    this.keyL = kb.addKey(Phaser.Input.Keyboard.KeyCodes.L);
    this.keyI = kb.addKey(Phaser.Input.Keyboard.KeyCodes.I);
    this.keyK = kb.addKey(Phaser.Input.Keyboard.KeyCodes.K);

    kb.on('keydown-ONE', () => this.selectVehicle('ocelot'));
    kb.on('keydown-TWO', () => this.selectVehicle('cheyenne'));
    kb.on('keydown-THREE', () => this.selectVehicle('humvee'));
    kb.on('keydown-Q', () => this.selectView('front'));
    kb.on('keydown-W', () => this.selectView('left'));
    kb.on('keydown-E', () => this.selectView('right'));
    kb.on('keydown-R', () => this.selectView('rear'));
    kb.on('keydown-D', () => this.toggleDoors());
    kb.on('keydown-T', () => this.sweepTurret());
    kb.on('keydown-C', () => {
      const nextIdx = (WEATHER_ORDER.indexOf(this.activeWeather) + 1) % WEATHER_ORDER.length;
      this.transitionWeather(WEATHER_ORDER[nextIdx]);
    });
    kb.on('keydown-ENTER', () => this.launchPatrolMission());
  }

  /** Cambia el vehículo activo con pequeña animación de entrada en plataforma. */
  private selectVehicle(id: VehicleId): void {
    this.activeVehicleId = id;
    this.doorsOpen = false;
    this.vehicle.setVehicle(id);
    this.vehicle.setView(this.activeView);
    this.vehicle.setWheelMode(this.activeWheelMode);
    this.vehicle.setSpeed(this.rollSpeed);
    this.vehicle.setWeatherHeadlightBoost(this.currentPalette.headlightBoost);

    this.doorsBtn.setActiveState(false).setLabel('Puertas: Cerradas');
    this.vehicleButtons.forEach((btn, key) => btn.setActiveState(key === id));

    // Pulso de escala sutil al montar el nuevo vehículo
    const targetScale = this.vehicle.getSpec().baseScale;
    this.vehicle.setScale(targetScale * 0.92);
    this.tweens.add({
      targets: this.vehicle,
      scale: targetScale,
      duration: 240,
      ease: 'Back.easeOut',
    });

    this.registry.set('selectedVehicle', id);
    this.refreshHeaderInfo();
  }

  /** Cambia la vista activa del vehículo. */
  private selectView(view: VehicleView): void {
    this.activeView = view;
    this.vehicle.setView(view);
    this.viewButtons.forEach((btn, key) => btn.setActiveState(key === view));
    this.refreshHeaderInfo();
  }

  /** Intercambia el frame de las ruedas entre estática, cadenas y motion blur. */
  private selectWheelMode(mode: WheelMode): void {
    this.activeWheelMode = mode;
    this.vehicle.setWheelMode(mode);
    this.wheelButtons.forEach((btn, key) => btn.setActiveState(key === mode));
    this.registry.set('wheelMode', mode);
  }

  /** Abre o cierra las puertas independientes (si está en vista frontal/trasera, cambia a lateral). */
  private toggleDoors(): void {
    if (this.activeView === 'front' || this.activeView === 'rear') {
      this.selectView('left');
    }
    this.doorsOpen = !this.doorsOpen;
    this.vehicle.setDoorsOpen(this.doorsOpen);
    this.doorsBtn
      .setActiveState(this.doorsOpen)
      .setLabel(this.doorsOpen ? 'Puertas: Abiertas' : 'Puertas: Cerradas');
  }

  /** Alterna velocidad de prueba de rodamiento de ruedas (0 -> 140 -> 340 px/s). */
  private cycleRollSpeed(): void {
    if (this.activeView === 'front' || this.activeView === 'rear') {
      this.selectView('left');
    }
    if (this.rollSpeed === 0) {
      this.rollSpeed = 140;
      this.rollBtn.setActiveState(true).setLabel('Rodar: Lento');
    } else if (this.rollSpeed === 140) {
      this.rollSpeed = 340;
      this.rollBtn.setActiveState(true).setLabel('Rodar: Patrulla');
    } else {
      this.rollSpeed = 0;
      this.rollBtn.setActiveState(false).setLabel('Rodar: 0 px/s');
    }
    this.vehicle.setSpeed(this.rollSpeed);
  }

  /** Rota la torreta superior entre ángulos de vigilancia. */
  private sweepTurret(): void {
    const angles = [0, -14, 14, -6];
    this.turretSweepIndex = (this.turretSweepIndex + 1) % angles.length;
    this.vehicle.setTurretAngle(angles[this.turretSweepIndex]);
  }

  /** Interpola suavemente el ciclo climático Día / Tarde / Noche. */
  private transitionWeather(target: WeatherPhase): void {
    this.activeWeather = target;
    this.registry.set('weatherPhase', target);
    this.weatherButtons.forEach((btn, key) => btn.setActiveState(key === target));

    this.fromPalette = { ...this.currentPalette };
    this.toPalette = { ...WEATHER_PALETTES[target] };
    this.weatherTweenObj.t = 0;

    this.tweens.killTweensOf(this.weatherTweenObj);
    this.tweens.add({
      targets: this.weatherTweenObj,
      t: 1,
      duration: 750,
      ease: 'Sine.easeInOut',
      onUpdate: () => {
        this.currentPalette = interpolateWeather(
          this.fromPalette,
          this.toPalette,
          this.weatherTweenObj.t
        );
        this.applyPalette(this.currentPalette);
      },
    });
  }

  /** Aplica una paleta climática al mapa del Cuartel Base, nieve y faros. */
  private applyPalette(p: WeatherPalette): void {
    this.worldMap.applyPalette(p);
    this.snowEmitter.setParticleTint(p.snowTint);
    this.vehicle.setWeatherHeadlightBoost(p.headlightBoost);
  }

  /** Refresca los textos descriptivos de cabecera con la unidad, personaje y vista actuales. */
  private refreshHeaderInfo(): void {
    const spec = this.vehicle.getSpec();
    const characterOption = getPlayableCharacterOption(this.activeCharacterId);
    this.vehicleTitleText.setText(
      `GARAGE SHOWROOM  |  ${spec.displayName.toUpperCase()} (${spec.code})`
    );
    this.vehicleMetaText.setText(
      `Personaje: ${characterOption.displayName}  •  Vista: ${this.activeView.toUpperCase()}  •  Clima: ${WEATHER_PALETTES[this.activeWeather].label}`
    );
  }

  /** Guarda la configuración activa y pasa a la escena de patrulla en Modo Minijuego (ranking). */
  private launchPatrolMission(): void {
    this.registry.set({
      kioskMode: false,
      gameMode: 'minigame',
      launchSource: 'showroom',
      rankingMode: true,
      christmasLetter: null,
      selectedVehicle: this.activeVehicleId,
      weatherPhase: this.activeWeather,
      wheelMode: this.activeWheelMode,
      sirensOn: this.sirensOn,
      xmasLightsOn: this.xmasLightsOn,
      headlightsOn: this.headlightsOn,
    });
    this.scene.start(SCENE_KEYS.PATROL_MISSION);
  }

  public update(time: number, delta: number): void {
    this.worldMap.update(delta, 0);
    this.vehicle.updateVehicle(time, delta);
    this.victoria.updateCharacter(time, delta);

    // Control manual por teclado para mover a Sargento Bravo (Flechas o I/J/K/L)
    if (this.cursors) {
      const dx =
        (this.cursors.right.isDown || this.keyL.isDown ? 1 : 0) -
        (this.cursors.left.isDown || this.keyJ.isDown ? 1 : 0);
      const dy =
        (this.cursors.down.isDown || this.keyK.isDown ? 1 : 0) -
        (this.cursors.up.isDown || this.keyI.isDown ? 1 : 0);

      if (dx !== 0 || dy !== 0) {
        this.bravoManualMoving = true;
        this.bravoPatrolBtn.setActiveState(false).setLabel('Patrullar');
        this.bravo.stepManualMove(dx, dy, delta, {
          minX: 110,
          maxX: 1170,
          minY: 378,
          maxY: 428,
        });
      } else if (this.bravoManualMoving) {
        this.bravoManualMoving = false;
        this.bravo.stopMoving(true);
      }
    }

    this.bravo.updateCharacter(time, delta);

    const fps = Math.round(this.game.loop.actualFps);
    const omega = Math.abs(this.vehicle.angularVelocity).toFixed(1);
    const rendererName = this.game.renderer.type === Phaser.WEBGL ? 'WebGL2' : 'Canvas';
    this.telemetryText.setText(`${rendererName}  |  ${fps} FPS  |  ω=${omega} rad/s`);
  }
}
