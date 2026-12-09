// PatrolMissionScene: Escenario principal con parallax multicapa, física arcade, nieve y ciclo Día->Tarde->Noche

import Phaser from 'phaser';
import { WEATHER_ORDER, WEATHER_PALETTES, interpolateWeather, type WeatherPalette } from '@/config/weather';
import { TacticalVehicle } from '@/entities/TacticalVehicle';
import { getPlayableCharacterOption, normalizePlayableCharacter } from '@/rules/characterSelection';
import {
  ATLAS_KEYS,
  SCENE_KEYS,
  type PlayableCharacterId,
  type VehicleId,
  type WeatherPhase,
  type WheelMode,
} from '@/types/game';
import { TacticalButton } from '@/ui/TacticalButton';
import { WinterWorldMap } from '@/world/WinterWorldMap';

/**
 * Escena central de patrulla invernal (Gameplay Core).
 * Combina capas en parallax (0.0 a 1.2), desplazamiento con física Arcade,
 * partículas de nieve y transición continua Día -> Tarde -> Noche.
 */
export class PatrolMissionScene extends Phaser.Scene {
  private vehicle!: TacticalVehicle;
  private vehicleBody!: Phaser.Physics.Arcade.Body;
  private selectedCharacter: PlayableCharacterId = 'bravo';
  private preferredWheelMode: WheelMode = 'chains';

  // Mapa modular multicapa (BaseMilitar -> CaminoNevado)
  private worldMap!: WinterWorldMap;

  // Efectos climáticos y partículas
  private snowEmitter!: Phaser.GameObjects.Particles.ParticleEmitter;
  private exhaustEmitter!: Phaser.GameObjects.Particles.ParticleEmitter;

  // Controles e indicadores
  private cursors!: Phaser.Types.Input.Keyboard.CursorKeys;
  private keyA!: Phaser.Input.Keyboard.Key;
  private keyD!: Phaser.Input.Keyboard.Key;
  private keyW!: Phaser.Input.Keyboard.Key;
  private keyS!: Phaser.Input.Keyboard.Key;
  private hudStatusText!: Phaser.GameObjects.Text;
  private hudCycleText!: Phaser.GameObjects.Text;

  // Estado dinámico de patrulla y ciclo Día -> Tarde -> Noche
  private scrollSpeed = 190;
  private distanceMeters = 0;
  /** Reloj normalizado [0, 3) del ciclo continuo: 0=Día, 1=Tarde, 2=Noche. */
  private cycleProgress = 0;
  private autoCycleEnabled = true;
  private sirensOn = true;
  private xmasLightsOn = true;
  private headlightsOn = true;
  private holidayKitVisible = true;

  constructor() {
    super(SCENE_KEYS.PATROL_MISSION);
  }

  public create(): void {
    this.selectedCharacter = normalizePlayableCharacter(this.registry.get('selectedCharacter'));
    const selectedVehicle = (this.registry.get('selectedVehicle') as VehicleId) ?? 'ocelot';
    const initialPhase = (this.registry.get('weatherPhase') as WeatherPhase) ?? 'day';
    this.preferredWheelMode = (this.registry.get('wheelMode') as WheelMode) ?? 'chains';
    this.sirensOn = (this.registry.get('sirensOn') as boolean) ?? true;
    this.xmasLightsOn = (this.registry.get('xmasLightsOn') as boolean) ?? true;
    this.headlightsOn = (this.registry.get('headlightsOn') as boolean) ?? true;
    this.holidayKitVisible = (this.registry.get('holidayKitVisible') as boolean) ?? true;
    this.cycleProgress = WEATHER_ORDER.indexOf(initialPhase);
    this.distanceMeters = 0;
    this.scrollSpeed = 200;

    this.buildParallaxWorld();
    this.buildPlayerVehicle(selectedVehicle);
    this.buildParticles();
    this.buildHud();
    this.bindControls();
    this.updateWeatherCycle(0);
  }

  /** Instancia el mapa multicapa continuo BaseMilitar -> CaminoNevado. */
  private buildParallaxWorld(): void {
    this.worldMap = new WinterWorldMap(this, 'patrol-route');
  }

  /** Crea el vehículo táctico con cuerpo físico Arcade para desplazamiento y cambio de carril. */
  private buildPlayerVehicle(vehicleId: VehicleId): void {
    this.vehicle = new TacticalVehicle(this, 360, 524, {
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

    // Activa física Arcade en el Container del vehículo
    this.physics.add.existing(this.vehicle);
    this.vehicleBody = this.vehicle.body as Phaser.Physics.Arcade.Body;
    this.vehicleBody.setCollideWorldBounds(true);
    this.vehicleBody.setDamping(true);
    this.vehicleBody.setDrag(0.08, 0.08);
    this.vehicleBody.setMaxVelocity(280, 170);
    this.vehicleBody.setSize(280, 90);
    this.vehicleBody.setOffset(-140, -30);

    // Limita el desplazamiento físico al ancho de la calzada nevada
    this.physics.world.setBounds(140, 488, 920, 118);
  }

  /** Configura emisores de partículas de nieve invernal y vapor frío de escape. */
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
  }

  /** Crea el HUD limpio superior con controles rápidos y botón de regreso al Showroom. */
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

    this.hudCycleText = this.add
      .text(width - 372, 31, '', {
        fontFamily: 'system-ui, sans-serif',
        fontSize: '13px',
        fontStyle: 'bold',
        color: '#95f2c0',
      })
      .setOrigin(1, 0.5)
      .setDepth(52);

    new TacticalButton(this, width - 270, 31, {
      label: 'Ciclo Clima [C]',
      width: 138,
      height: 34,
      accentColor: 0x5c9ce6,
      onClick: () => {
        this.cycleProgress = (Math.floor(this.cycleProgress) + 1) % 3;
        this.updateWeatherCycle(0);
      },
    }).setDepth(54);

    new TacticalButton(this, width - 110, 31, {
      label: '← Garage Showroom',
      width: 168,
      height: 34,
      accentColor: 0xd8a33a,
      active: true,
      onClick: () => this.scene.start(SCENE_KEYS.GARAGE_SHOWROOM),
    }).setDepth(54);

    // Guía inferior discreta de teclado
    this.add
      .text(
        width / 2,
        704,
        'Flechas / WASD: Conducir y cambiar carril  •  Espacio: Barrido de torreta  •  L: Faros  •  K: Sirenas  •  C: Día/Tarde/Noche  •  ESC: Showroom',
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

  /** Vincula teclado para conducción Arcade y acciones tácticas. */
  private bindControls(): void {
    const kb = this.input.keyboard;
    if (!kb) return;

    this.cursors = kb.createCursorKeys();
    this.keyA = kb.addKey(Phaser.Input.Keyboard.KeyCodes.A);
    this.keyD = kb.addKey(Phaser.Input.Keyboard.KeyCodes.D);
    this.keyW = kb.addKey(Phaser.Input.Keyboard.KeyCodes.W);
    this.keyS = kb.addKey(Phaser.Input.Keyboard.KeyCodes.S);

    kb.on('keydown-SPACE', () => {
      this.vehicle.setTurretAngle(-16);
      this.time.delayedCall(260, () => this.vehicle.setTurretAngle(12));
      this.time.delayedCall(540, () => this.vehicle.setTurretAngle(0));
    });

    kb.on('keydown-L', () => {
      this.headlightsOn = !this.headlightsOn;
      this.vehicle.setHeadlightsActive(this.headlightsOn);
    });

    kb.on('keydown-K', () => {
      this.sirensOn = !this.sirensOn;
      this.vehicle.setSirensActive(this.sirensOn);
    });

    kb.on('keydown-C', () => {
      this.cycleProgress = (Math.floor(this.cycleProgress) + 1) % 3;
      this.updateWeatherCycle(0);
    });

    kb.on('keydown-ESC', () => {
      this.scene.start(SCENE_KEYS.GARAGE_SHOWROOM);
    });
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

    this.worldMap.applyPalette(p);
    this.snowEmitter.setParticleTint(p.snowTint);
    this.vehicle.setWeatherHeadlightBoost(p.headlightBoost);
    this.hudCycleText.setText(`${this.worldMap.getCurrentZoneLabel()}  •  ${p.label}`);
  }

  public update(time: number, delta: number): void {
    const dt = delta / 1000;

    // 1. Entrada de conducción Arcade (velocidad horizontal y cambio suave de carril)
    const accelRight = this.cursors.right.isDown || this.keyD.isDown;
    const brakeLeft = this.cursors.left.isDown || this.keyA.isDown;
    const moveUp = this.cursors.up.isDown || this.keyW.isDown;
    const moveDown = this.cursors.down.isDown || this.keyS.isDown;

    if (accelRight) {
      this.scrollSpeed = Phaser.Math.Clamp(this.scrollSpeed + 260 * dt, 60, 440);
      this.vehicleBody.setVelocityX(140);
    } else if (brakeLeft) {
      this.scrollSpeed = Phaser.Math.Clamp(this.scrollSpeed - 310 * dt, 45, 440);
      this.vehicleBody.setVelocityX(-140);
    } else {
      // Velocidad crucero de patrulla estable
      this.scrollSpeed = Phaser.Math.Linear(this.scrollSpeed, 210, dt * 1.8);
      this.vehicleBody.setVelocityX(0);
    }

    if (moveUp) {
      this.vehicleBody.setVelocityY(-135);
    } else if (moveDown) {
      this.vehicleBody.setVelocityY(135);
    } else {
      this.vehicleBody.setVelocityY(0);
    }

    // 2. Desplazamiento parallax multicapa del nuevo mapa BaseMilitar -> CaminoNevado
    const baseDx = this.scrollSpeed * dt;
    this.distanceMeters += baseDx * 0.08;
    this.worldMap.update(delta, this.scrollSpeed);

    // 3. Sincroniza ruedas (incluye cambio automático a motion blur a alta velocidad)
    const effectiveSpeed = this.scrollSpeed + this.vehicleBody.velocity.x * 0.5;
    this.vehicle.setSpeed(effectiveSpeed);
    const desiredWheel: WheelMode = effectiveSpeed > 320 ? 'motion' : this.preferredWheelMode;
    if (this.vehicle.getWheelMode() !== desiredWheel) {
      this.vehicle.setWheelMode(desiredWheel);
    }
    this.vehicle.updateVehicle(time, delta);

    // 4. Actualiza emisor de vapor desde el escape real del vehículo
    const exhaust = this.vehicle.getExhaustWorldPoint();
    this.exhaustEmitter.setPosition(exhaust.x, exhaust.y);

    // 5. Ciclo climático Día -> Tarde -> Noche y telemetría HUD
    this.updateWeatherCycle(dt);

    const fps = Math.round(this.game.loop.actualFps);
    const kmh = Math.round(effectiveSpeed * 0.18);
    this.hudStatusText.setText(
      `VEL: ${kmh} km/h  |  DIST: ${Math.floor(this.distanceMeters)} m  |  ω=${Math.abs(this.vehicle.angularVelocity).toFixed(1)} rad/s  |  ${fps} FPS`
    );
  }
}
