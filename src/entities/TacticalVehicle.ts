// Entidad modular TacticalVehicle basada en Phaser.GameObjects.Container (Phaser 4 + WebGL2)

import Phaser from 'phaser';
import { VEHICLE_SPECS, type VehicleSpec } from '@/config/vehicles';
import {
  computeTurretRhythm,
  createVehicleAirState,
  type VehicleAirState,
} from '@/rules/patrolGameplay';
import {
  ATLAS_KEYS,
  type VehicleId,
  type VehicleView,
  type WheelMode,
} from '@/types/game';

/** Contexto dinámico opcional de conducción para sincronizar torreta y vuelo 2.5D. */
export interface VehicleMotionContext {
  /** Entrada de aceleración (-1 frenando, 0 crucero, +1 acelerando). */
  throttleInput?: number;
  /** Velocidad vertical de cambio de carril (px/s). */
  lateralVelocity?: number;
  /** Estado aéreo 2.5D del vehículo (salto o vuelo en rampa). */
  airState?: Readonly<VehicleAirState>;
}

/** Opciones iniciales al instanciar un vehículo táctico navideño. */
export interface TacticalVehicleOptions {
  vehicleId: VehicleId;
  view?: VehicleView;
  wheelMode?: WheelMode;
  sirensOn?: boolean;
  xmasLightsOn?: boolean;
  headlightsOn?: boolean;
  holidayKitVisible?: boolean;
}

/**
 * Vehículo táctico modular para Operación Plan Navidad-III-E.
 * Ensambla chasis, puertas animables, torreta rotatoria, ruedas independientes
 * sincronizadas con `angularVelocity` y el módulo navideño completo.
 */
export class TacticalVehicle extends Phaser.GameObjects.Container {
  private spec: VehicleSpec;
  private currentView: VehicleView;
  private wheelMode: WheelMode;
  private doorsOpen = false;
  private sirensOn: boolean;
  private xmasLightsOn: boolean;
  private headlightsOn: boolean;
  private holidayKitVisible: boolean;
  private weatherHeadlightBoost = 0.7;

  /** Velocidad lineal actual en píxeles por segundo (controla rotación de ruedas y suspensión). */
  private linearSpeed = 0;
  /** Velocidad angular calculada en radianes/segundo. */
  public angularVelocity = 0;
  /** Ángulo objetivo de la torreta en grados. */
  private turretAngleDeg = 0;
  /** Ángulo manual suavizado de la torreta al combinar con movimiento rítmico. */
  private smoothedManualTurretDeg = 0;
  /** Activa el movimiento automático de la torreta al ritmo del vehículo (modo patrulla). */
  private turretRhythmEnabled = false;
  /** Telemetría de conducción y vuelo sincronizada desde la escena. */
  private throttleInput = 0;
  private lateralVelocity = 0;
  private airState: VehicleAirState = createVehicleAirState();
  /** Acumulador interno para parpadeo estroboscópico y luces navideñas. */
  private fxClock = 0;

  // Subcontenedores para separar vista modular lateral y vistas frontal/trasera
  private modularRoot!: Phaser.GameObjects.Container;
  private suspensionRoot!: Phaser.GameObjects.Container;
  private turnaroundRoot!: Phaser.GameObjects.Container;

  // Capas del rig modular lateral
  private shadowEllipse!: Phaser.GameObjects.Ellipse;
  private chassisSprite!: Phaser.GameObjects.Image;
  private cageSprite?: Phaser.GameObjects.Image;
  private giftSackSprite!: Phaser.GameObjects.Image;
  private turretContainer!: Phaser.GameObjects.Container;
  private turretSprite!: Phaser.GameObjects.Image;
  private doorFrontContainer!: Phaser.GameObjects.Container;
  private doorFrontSprite!: Phaser.GameObjects.Image;
  private doorFrontIntSprite!: Phaser.GameObjects.Image;
  private doorRearContainer!: Phaser.GameObjects.Container;
  private doorRearSprite!: Phaser.GameObjects.Image;
  private doorRearIntSprite!: Phaser.GameObjects.Image;
  private wheelFrontSprite!: Phaser.GameObjects.Image;
  private wheelRearSprite!: Phaser.GameObjects.Image;

  // Módulo navideño y luces (perfil lateral)
  private holidayGroup!: Phaser.GameObjects.Container;
  private wreathSprite!: Phaser.GameObjects.Image;
  private pennantSprite!: Phaser.GameObjects.Image;
  private xmasLightsSprite!: Phaser.GameObjects.Image;
  private policeBarSprite!: Phaser.GameObjects.Image;
  private strobeRedSide!: Phaser.GameObjects.Image;
  private strobeBlueSide!: Phaser.GameObjects.Image;
  private headlightBeamSide!: Phaser.GameObjects.Image;
  private bulbGlowsSide: Phaser.GameObjects.Image[] = [];

  // Vista frontal / trasera (turnaround) + efectos sincronizados
  private turnaroundSprite!: Phaser.GameObjects.Image;
  private turnaroundHeadlights: Phaser.GameObjects.Image[] = [];
  private turnaroundStrobeRed!: Phaser.GameObjects.Image;
  private turnaroundStrobeBlue!: Phaser.GameObjects.Image;

  constructor(
    scene: Phaser.Scene,
    x: number,
    y: number,
    options: TacticalVehicleOptions
  ) {
    super(scene, x, y);

    this.spec = VEHICLE_SPECS[options.vehicleId];
    this.currentView = options.view ?? 'left';
    this.wheelMode = options.wheelMode ?? 'chains';
    this.sirensOn = options.sirensOn ?? true;
    this.xmasLightsOn = options.xmasLightsOn ?? true;
    this.headlightsOn = options.headlightsOn ?? true;
    this.holidayKitVisible = options.holidayKitVisible ?? true;

    this.buildRig();
    this.applyViewLayout();
    this.setScale(this.spec.baseScale);

    scene.add.existing(this);
  }

  /** Construye todas las capas del contenedor modular y de turnaround. */
  private buildRig(): void {
    this.removeAll(true);
    this.bulbGlowsSide = [];
    this.turnaroundHeadlights = [];

    const { frames, anchors } = this.spec;
    const atlas = ATLAS_KEYS.ENTITIES;

    // Sombra de contacto en suelo
    this.shadowEllipse = this.scene.add.ellipse(0, 74, 330, 34, 0x060b14, 0.36);
    this.add(this.shadowEllipse);

    // ------------------------------------------------------------------
    // 1. RIG MODULAR LATERAL (chasis, puertas, torreta, ruedas, navidad)
    // ------------------------------------------------------------------
    this.modularRoot = this.scene.add.container(0, 0);
    this.suspensionRoot = this.scene.add.container(0, 0);
    this.modularRoot.add(this.suspensionRoot);

    // Carga de sacos de regalos en batea (detrás de la jaula)
    this.giftSackSprite = this.scene.add
      .image(anchors.giftSack.x, anchors.giftSack.y, atlas, frames.giftSack)
      .setScale(anchors.giftSack.scale ?? 1);

    // Jaula tubular navideña (Cheyenne)
    if (frames.cage && anchors.cage) {
      this.cageSprite = this.scene.add
        .image(anchors.cage.x, anchors.cage.y, atlas, frames.cage)
        .setScale(anchors.cage.scale ?? 1);
    } else {
      this.cageSprite = undefined;
    }

    // Torreta superior rotatoria sobre su pivote base
    this.turretContainer = this.scene.add.container(anchors.turret.x, anchors.turret.y);
    this.turretSprite = this.scene.add
      .image(0, 0, atlas, frames.turretSide)
      .setOrigin(0.5, 0.72)
      .setScale(anchors.turret.scale ?? 1);
    this.turretContainer.add(this.turretSprite);

    // Carrocería/chasis base
    this.chassisSprite = this.scene.add
      .image(0, 0, atlas, frames.chassisSide)
      .setOrigin(0.5, 0.5);

    // Puerta trasera independiente (exterior + interior oculto hasta abrir)
    this.doorRearContainer = this.scene.add.container(anchors.doorRear.x, anchors.doorRear.y);
    this.doorRearIntSprite = this.scene.add
      .image(0, 0, atlas, frames.doorRearInt)
      .setScale(anchors.doorRear.scale ?? 1)
      .setAlpha(0);
    this.doorRearSprite = this.scene.add
      .image(0, 0, atlas, frames.doorRear)
      .setScale(anchors.doorRear.scale ?? 1);
    this.doorRearContainer.add([this.doorRearIntSprite, this.doorRearSprite]);

    // Puerta delantera independiente
    this.doorFrontContainer = this.scene.add.container(anchors.doorFront.x, anchors.doorFront.y);
    this.doorFrontIntSprite = this.scene.add
      .image(0, 0, atlas, frames.doorFrontInt)
      .setScale(anchors.doorFront.scale ?? 1)
      .setAlpha(0);
    this.doorFrontSprite = this.scene.add
      .image(0, 0, atlas, frames.doorFront)
      .setScale(anchors.doorFront.scale ?? 1);
    this.doorFrontContainer.add([this.doorFrontIntSprite, this.doorFrontSprite]);

    // Módulo Navideño ("Plan Navidad-III-E"): corona, banderín N-III-E, serie de luces y barra SEDENA
    this.holidayGroup = this.scene.add.container(0, 0);

    this.wreathSprite = this.scene.add
      .image(anchors.wreath.x, anchors.wreath.y, atlas, frames.wreath)
      .setScale(anchors.wreath.scale ?? 1);

    this.pennantSprite = this.scene.add
      .image(anchors.pennant.x, anchors.pennant.y, atlas, frames.pennant)
      .setOrigin(0.5, 0.92)
      .setScale(anchors.pennant.scale ?? 1)
      .setFlipX(Boolean(anchors.pennant.flipX));

    this.xmasLightsSprite = this.scene.add
      .image(anchors.xmasLights.x, anchors.xmasLights.y, atlas, frames.xmasLights)
      .setScale(anchors.xmasLights.scale ?? 1);

    this.policeBarSprite = this.scene.add
      .image(anchors.policeBar.x, anchors.policeBar.y, atlas, frames.policeBar)
      .setScale(anchors.policeBar.scale ?? 1);

    this.holidayGroup.add([
      this.xmasLightsSprite,
      this.wreathSprite,
      this.pennantSprite,
      this.policeBarSprite,
    ]);

    // Foquitos navideños luminosos en modo aditivo (parpadeo alternado)
    const bulbFrames = ['fx_strobe_red', 'fx_glow_warm', 'fx_glow_green', 'fx_strobe_blue'];
    anchors.bulbPointsSide.forEach((pt, idx) => {
      const glow = this.scene.add
        .image(pt.x, pt.y, atlas, bulbFrames[idx % bulbFrames.length])
        .setScale(0.24)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setAlpha(0.8);
      this.holidayGroup.add(glow);
      this.bulbGlowsSide.push(glow);
    });

    // Destellos estroboscópicos rojo y azul sobre la barra SEDENA
    this.strobeRedSide = this.scene.add
      .image(anchors.policeBar.x - 14, anchors.policeBar.y - 4, atlas, 'fx_strobe_red')
      .setScale(0.72)
      .setBlendMode(Phaser.BlendModes.ADD);
    this.strobeBlueSide = this.scene.add
      .image(anchors.policeBar.x + 14, anchors.policeBar.y - 4, atlas, 'fx_strobe_blue')
      .setScale(0.72)
      .setBlendMode(Phaser.BlendModes.ADD);

    // Haz de faros delanteros con BlendModes.ADD
    this.headlightBeamSide = this.scene.add
      .image(anchors.headlightSide.x, anchors.headlightSide.y, atlas, 'fx_headlight_beam')
      .setOrigin(0.04, 0.5)
      .setScale(anchors.headlightSide.scale ?? 1)
      .setRotation(anchors.headlightSide.rotation ?? 0)
      .setBlendMode(Phaser.BlendModes.ADD);

    // Orden de capas sobre la suspensión (de fondo a primer plano)
    const bodyLayers: Phaser.GameObjects.GameObject[] = [
      this.giftSackSprite,
      this.turretContainer,
    ];
    if (this.cageSprite) {
      bodyLayers.push(this.cageSprite);
    }
    bodyLayers.push(
      this.chassisSprite,
      this.doorRearContainer,
      this.doorFrontContainer,
      this.holidayGroup,
      this.strobeRedSide,
      this.strobeBlueSide,
      this.headlightBeamSide
    );
    this.suspensionRoot.add(bodyLayers);

    // Ruedas independientes en ejes delantero y trasero (fuera del rebote vertical de suspensión)
    const wheelFrame = this.resolveWheelFrame();
    this.wheelRearSprite = this.scene.add
      .image(anchors.wheelRear.x, anchors.wheelRear.y, atlas, wheelFrame)
      .setScale(anchors.wheelRear.scale ?? 1);
    this.wheelFrontSprite = this.scene.add
      .image(anchors.wheelFront.x, anchors.wheelFront.y, atlas, wheelFrame)
      .setScale(anchors.wheelFront.scale ?? 1);

    this.modularRoot.add([this.wheelRearSprite, this.wheelFrontSprite]);

    // ------------------------------------------------------------------
    // 2. VISTA TURNAROUND FRONTAL / TRASERA CON EFECTOS SINCRONIZADOS
    // ------------------------------------------------------------------
    this.turnaroundRoot = this.scene.add.container(0, -10);
    this.turnaroundSprite = this.scene.add
      .image(0, 0, atlas, frames.viewFront)
      .setOrigin(0.5, 0.55)
      .setScale(0.86);
    this.turnaroundRoot.add(this.turnaroundSprite);

    anchors.frontHeadlights.forEach((pt) => {
      const glow = this.scene.add
        .image(pt.x, pt.y, atlas, 'fx_glow_warm')
        .setScale(1.15)
        .setBlendMode(Phaser.BlendModes.ADD);
      this.turnaroundRoot.add(glow);
      this.turnaroundHeadlights.push(glow);
    });

    this.turnaroundStrobeRed = this.scene.add
      .image(anchors.frontStrobes.red.x, anchors.frontStrobes.red.y, atlas, 'fx_strobe_red')
      .setScale(0.85)
      .setBlendMode(Phaser.BlendModes.ADD);
    this.turnaroundStrobeBlue = this.scene.add
      .image(anchors.frontStrobes.blue.x, anchors.frontStrobes.blue.y, atlas, 'fx_strobe_blue')
      .setScale(0.85)
      .setBlendMode(Phaser.BlendModes.ADD);
    this.turnaroundRoot.add([this.turnaroundStrobeRed, this.turnaroundStrobeBlue]);

    this.add([this.modularRoot, this.turnaroundRoot]);
    this.syncVisibilityStates();
  }

  /** Devuelve el frame del atlas correspondiente al modo actual de ruedas. */
  private resolveWheelFrame(): string {
    if (this.wheelMode === 'static') return this.spec.frames.wheelStatic;
    if (this.wheelMode === 'motion') return this.spec.frames.wheelMotion;
    return this.spec.frames.wheelChains;
  }

  /** Aplica la orientación y visibilidad según la vista seleccionada (Frontal, Lateral, Trasera). */
  private applyViewLayout(): void {
    const isSide = this.currentView === 'left' || this.currentView === 'right';
    this.modularRoot.setVisible(isSide);
    this.turnaroundRoot.setVisible(!isSide);

    if (isSide) {
      const desiredFacing = this.currentView === 'left' ? -1 : 1;
      const flip = desiredFacing === this.spec.naturalFacing ? 1 : -1;
      this.modularRoot.setScale(flip, 1);
      this.shadowEllipse.setDisplaySize(340, 34);
      this.shadowEllipse.setY(76);
    } else {
      const frame =
        this.currentView === 'front'
          ? this.spec.frames.viewFront
          : this.spec.frames.viewRear;
      this.turnaroundSprite.setFrame(frame);
      // Los faros delanteros solo brillan en vista frontal
      const isFront = this.currentView === 'front';
      this.turnaroundHeadlights.forEach((h) => h.setVisible(isFront && this.headlightsOn));
      this.shadowEllipse.setDisplaySize(210, 32);
      this.shadowEllipse.setY(82);
    }
  }

  /** Sincroniza visibilidad de módulo navideño, faros y sirenas. */
  private syncVisibilityStates(): void {
    this.holidayGroup.setVisible(this.holidayKitVisible);
    this.giftSackSprite.setVisible(this.holidayKitVisible);
    if (this.cageSprite) {
      this.cageSprite.setVisible(this.holidayKitVisible);
    }
    this.xmasLightsSprite.setVisible(this.holidayKitVisible);
    this.bulbGlowsSide.forEach((g) => g.setVisible(this.holidayKitVisible && this.xmasLightsOn));
    this.headlightBeamSide.setVisible(this.headlightsOn);
    this.strobeRedSide.setVisible(this.sirensOn);
    this.strobeBlueSide.setVisible(this.sirensOn);
    this.turnaroundStrobeRed.setVisible(this.sirensOn);
    this.turnaroundStrobeBlue.setVisible(this.sirensOn);
    const isFront = this.currentView === 'front';
    this.turnaroundHeadlights.forEach((h) => h.setVisible(isFront && this.headlightsOn));
  }

  /** Cambia el modelo de vehículo reconstruyendo el contenedor con los mismos estados activos. */
  public setVehicle(vehicleId: VehicleId): void {
    if (this.spec.id === vehicleId) return;
    this.spec = VEHICLE_SPECS[vehicleId];
    this.doorsOpen = false;
    this.buildRig();
    this.applyViewLayout();
    this.setScale(this.spec.baseScale);
  }

  /** Retorna la especificación del vehículo activo. */
  public getSpec(): VehicleSpec {
    return this.spec;
  }

  /** Cambia la vista activa (Frontal, Lateral Izquierda, Lateral Derecha o Trasera). */
  public setView(view: VehicleView): void {
    this.currentView = view;
    this.applyViewLayout();
  }

  /** Retorna la vista activa. */
  public getView(): VehicleView {
    return this.currentView;
  }

  /** Cambia el tipo de rueda entre estática, con cadenas para nieve y motion blur. */
  public setWheelMode(mode: WheelMode): void {
    this.wheelMode = mode;
    const frame = this.resolveWheelFrame();
    this.wheelFrontSprite.setFrame(frame);
    this.wheelRearSprite.setFrame(frame);
  }

  /** Retorna el modo de rueda actual. */
  public getWheelMode(): WheelMode {
    return this.wheelMode;
  }

  /** Anima la apertura o cierre independiente de las puertas delantera y trasera. */
  public setDoorsOpen(open: boolean): void {
    if (this.doorsOpen === open) return;
    this.doorsOpen = open;

    // Detiene tweens previos en puertas para evitar solapamientos
    this.scene.tweens.killTweensOf([
      this.doorFrontContainer,
      this.doorRearContainer,
      this.doorFrontSprite,
      this.doorRearSprite,
      this.doorFrontIntSprite,
      this.doorRearIntSprite,
    ]);

    const { doorFront, doorRear } = this.spec.anchors;
    // Dirección de apertura hacia el frente de la bisagra de cada puerta
    const dir = this.spec.naturalFacing;

    this.scene.tweens.add({
      targets: this.doorFrontContainer,
      x: open ? doorFront.x + dir * 24 : doorFront.x,
      y: open ? doorFront.y + 4 : doorFront.y,
      scaleX: open ? 0.56 : 1,
      duration: 320,
      ease: 'Back.easeOut',
    });

    this.scene.tweens.add({
      targets: this.doorRearContainer,
      x: open ? doorRear.x + dir * 22 : doorRear.x,
      y: open ? doorRear.y + 4 : doorRear.y,
      scaleX: open ? 0.58 : 1,
      duration: 360,
      delay: 45,
      ease: 'Back.easeOut',
    });

    // Muestra el interior de la puerta al abrirla para mayor realismo cut-out
    this.scene.tweens.add({
      targets: [this.doorFrontSprite, this.doorRearSprite],
      alpha: open ? 0.25 : 1,
      duration: 240,
    });
    this.scene.tweens.add({
      targets: [this.doorFrontIntSprite, this.doorRearIntSprite],
      alpha: open ? 0.95 : 0,
      duration: 240,
    });
  }

  /** Indica si las puertas se encuentran abiertas. */
  public areDoorsOpen(): boolean {
    return this.doorsOpen;
  }

  /** Gira la torreta superior a un ángulo en grados (con inclinación suave). */
  public setTurretAngle(angleDeg: number): void {
    this.turretAngleDeg = Phaser.Math.Clamp(angleDeg, -22, 22);
    if (this.turretRhythmEnabled) {
      return;
    }
    this.scene.tweens.killTweensOf(this.turretContainer);
    this.scene.tweens.add({
      targets: this.turretContainer,
      angle: this.turretAngleDeg,
      duration: 220,
      ease: 'Sine.easeOut',
    });
  }

  /** Activa o desactiva el movimiento rítmico automático de la torreta según el vehículo. */
  public setTurretRhythmEnabled(enabled: boolean): void {
    this.turretRhythmEnabled = enabled;
    if (enabled) {
      this.scene.tweens.killTweensOf(this.turretContainer);
      this.smoothedManualTurretDeg = this.turretAngleDeg;
    } else {
      this.turretContainer.setPosition(this.spec.anchors.turret.x, this.spec.anchors.turret.y);
      this.turretContainer.setAngle(this.turretAngleDeg);
    }
  }

  /** Actualiza la telemetría de marcha, cambio de carril y vuelo 2.5D para animar el chasis y torreta. */
  public setMotionContext(context: VehicleMotionContext): void {
    if (context.throttleInput !== undefined) {
      this.throttleInput = Phaser.Math.Clamp(context.throttleInput, -1, 1);
    }
    if (context.lateralVelocity !== undefined) {
      this.lateralVelocity = context.lateralVelocity;
    }
    if (context.airState) {
      this.airState.height = context.airState.height;
      this.airState.velocity = context.airState.velocity;
      this.airState.isRampFlight = context.airState.isRampFlight;
      this.airState.jumpBufferSec = context.airState.jumpBufferSec;
      this.airState.rampBoostSec = context.airState.rampBoostSec;
      this.airState.pitchDeg = context.airState.pitchDeg;
      this.airState.landingSquash = context.airState.landingSquash;
    }
  }

  /** Establece la velocidad lineal (px/s) que controla el giro físico de las ruedas. */
  public setSpeed(pxPerSec: number): void {
    this.linearSpeed = pxPerSec;
  }

  /** Activa o desactiva la barra de luces de policía SEDENA estroboscópica. */
  public setSirensActive(active: boolean): void {
    this.sirensOn = active;
    this.syncVisibilityStates();
  }

  /** Activa o desactiva el parpadeo alternado de la serie navideña. */
  public setXmasLightsActive(active: boolean): void {
    this.xmasLightsOn = active;
    this.syncVisibilityStates();
  }

  /** Activa o desactiva los haces de faros en modo aditivo. */
  public setHeadlightsActive(active: boolean): void {
    this.headlightsOn = active;
    this.syncVisibilityStates();
  }

  /** Muestra u oculta el paquete completo del módulo navideño. */
  public setHolidayKitVisible(visible: boolean): void {
    this.holidayKitVisible = visible;
    this.syncVisibilityStates();
  }

  /** Ajusta la intensidad de los faros según la hora del día (Día/Tarde/Noche). */
  public setWeatherHeadlightBoost(boost: number): void {
    this.weatherHeadlightBoost = Phaser.Math.Clamp(boost, 0.15, 1.0);
  }

  /** Retorna la posición mundial aproximada del tubo de escape para emitir vapor/nieve. */
  public getExhaustWorldPoint(): Phaser.Math.Vector2 {
    const flip = this.modularRoot.scaleX;
    const localX = this.spec.anchors.exhaust.x * flip * this.scaleX;
    const localY = (this.spec.anchors.exhaust.y + this.modularRoot.y) * this.scaleY;
    return new Phaser.Math.Vector2(this.x + localX, this.y + localY);
  }

  /** Retorna la posición mundial aproximada de la batea/compartimento de carga de regalos. */
  public getCargoWorldPoint(): Phaser.Math.Vector2 {
    const flip = this.modularRoot.scaleX;
    const localX = this.spec.anchors.giftSack.x * flip * this.scaleX;
    const localY =
      (this.spec.anchors.giftSack.y + this.suspensionRoot.y + this.modularRoot.y) * this.scaleY;
    return new Phaser.Math.Vector2(this.x + localX, this.y + localY);
  }

  /** Aplica un rebote breve de suspensión y pulso en el saco de carga al recibir un paquete. */
  public pulseCargoLoad(): void {
    this.airState.landingSquash = Math.max(this.airState.landingSquash, 0.52);
    this.scene.tweens.killTweensOf(this.giftSackSprite);
    const baseScale = this.spec.anchors.giftSack.scale ?? 1;
    this.giftSackSprite.setScale(baseScale * 1.18, baseScale * 0.88);
    this.scene.tweens.add({
      targets: this.giftSackSprite,
      scaleX: baseScale,
      scaleY: baseScale,
      duration: 240,
      ease: 'Back.easeOut',
    });
  }

  /** Retorna la posición mundial de salida del cañón/torreta para lanzar bolas de nieve. */
  public getTurretMuzzleWorldPoint(): Phaser.Math.Vector2 {
    const flip = this.modularRoot.scaleX;
    const pivotX = this.x + this.spec.anchors.turret.x * flip * this.scaleX;
    const pivotY =
      this.y +
      (this.spec.anchors.turret.y + this.suspensionRoot.y + this.modularRoot.y) * this.scaleY;
    const facingDir = this.currentView === 'left' ? -1 : 1;
    const rad = Phaser.Math.DegToRad(this.turretContainer.angle * flip);
    const barrelLen = 38 * this.scaleX;
    return new Phaser.Math.Vector2(
      pivotX + Math.cos(rad) * barrelLen * facingDir,
      pivotY + Math.sin(rad) * barrelLen - 4 * this.scaleY
    );
  }

  /** Apunta directamente la torreta superior hacia una coordenada mundial `(targetX, targetY)`. */
  public aimTurretAtWorldPoint(targetX: number, targetY: number): void {
    const flip = this.modularRoot.scaleX;
    const pivotX = this.x + this.spec.anchors.turret.x * flip * this.scaleX;
    const pivotY =
      this.y +
      (this.spec.anchors.turret.y + this.suspensionRoot.y + this.modularRoot.y) * this.scaleY;
    const dx = Math.max(40, Math.abs(targetX - pivotX));
    const dy = targetY - pivotY;
    const deg = Phaser.Math.Clamp(Phaser.Math.RadToDeg(Math.atan2(dy, dx)), -34, 24);
    this.turretAngleDeg = deg;
    this.turretContainer.setAngle(deg * flip);
  }

  /** Aplica retroceso táctico breve en la torreta y la suspensión al disparar una bola de nieve. */
  public pulseTurretRecoil(heavy = false): void {
    this.airState.landingSquash = Math.max(this.airState.landingSquash, heavy ? 0.36 : 0.16);
    this.scene.tweens.killTweensOf(this.turretSprite);
    const kickX = -this.spec.naturalFacing * (heavy ? 12 : 7);
    this.turretSprite.setPosition(kickX, heavy ? 2 : 1);
    this.scene.tweens.add({
      targets: this.turretSprite,
      x: 0,
      y: 0,
      duration: heavy ? 180 : 120,
      ease: 'Back.easeOut',
    });
  }

  /** Actualización cuadro a cuadro (60 FPS): ruedas, suspensión, vuelo, torreta rítmica, sirenas y faros. */
  public updateVehicle(_time: number, delta: number): void {
    const dt = delta / 1000;
    this.fxClock += dt;

    const airHeight = this.airState.height;
    const isAirborne = airHeight > 0.5;
    if (!isAirborne && this.airState.landingSquash > 0) {
      this.airState.landingSquash = Math.max(0, this.airState.landingSquash - dt * 4.8);
    }
    const landingSquash = this.airState.landingSquash;

    // 1. Rotación sincronizada de ruedas según velocidad lineal (w = v / r)
    const dirSign = this.spec.naturalFacing;
    const wheelSpeedFactor = isAirborne ? 1.15 : 1;
    this.angularVelocity = ((this.linearSpeed * wheelSpeedFactor) / this.spec.wheelRadius) * dirSign;
    if (Math.abs(this.linearSpeed) > 0.5) {
      this.wheelFrontSprite.rotation += this.angularVelocity * dt;
      this.wheelRearSprite.rotation += this.angularVelocity * dt;

      // Micro-vibración de suspensión en suelo y rebote amortiguado al despegar/aterrizar
      const groundBounce = isAirborne
        ? 0
        : Math.sin(this.fxClock * 18) * Math.min(2.6, Math.abs(this.linearSpeed) * 0.008);
      this.suspensionRoot.y = groundBounce + landingSquash * 8.5;
      this.giftSackSprite.y =
        this.spec.anchors.giftSack.y +
        groundBounce * 0.7 +
        (isAirborne ? -Math.min(4, airHeight * 0.025) : landingSquash * 4);
    } else {
      // Respiración mínima del motor en ralentí
      this.suspensionRoot.y = Math.sin(this.fxClock * 6.5) * 0.65 + landingSquash * 8.5;
      this.giftSackSprite.y = this.spec.anchors.giftSack.y;
    }

    // 1b. Elevación 2.5D (salto / vuelo en rampa), cabeceo, sombra dinámica y compresión de aterrizaje
    const isSide = this.currentView === 'left' || this.currentView === 'right';
    if (isSide) {
      this.modularRoot.y = -airHeight;
      const facingSign = this.currentView === 'left' ? -1 : 1;
      this.modularRoot.angle = -this.airState.pitchDeg * facingSign;

      // Squash & stretch suave en suspensión al aterrizar o elevarse
      const stretchY = isAirborne
        ? 1 + Phaser.Math.Clamp(this.airState.velocity / 14000, -0.025, 0.045)
        : 1 - landingSquash * 0.1;
      const stretchX = isAirborne ? 1 / stretchY : 1 + landingSquash * 0.055;
      this.suspensionRoot.setScale(stretchX, stretchY);

      // Sombra de contacto anclada al suelo que se reduce y suaviza con la altura de vuelo
      const shadowScale = Phaser.Math.Clamp(1 - airHeight / 340, 0.42, 1);
      this.shadowEllipse.setScale(shadowScale, shadowScale * 0.96);
      this.shadowEllipse.setAlpha(Phaser.Math.Clamp(0.36 - airHeight * 0.001, 0.13, 0.36));

      // 1c. Movimiento rítmico de la torreta acoplado a la marcha, carril y vuelo del vehículo
      if (this.turretRhythmEnabled) {
        this.smoothedManualTurretDeg = Phaser.Math.Linear(
          this.smoothedManualTurretDeg,
          this.turretAngleDeg,
          Math.min(1, dt * 10)
        );
        const rhythm = computeTurretRhythm({
          clockSec: this.fxClock,
          linearSpeed: this.linearSpeed,
          throttleInput: this.throttleInput,
          lateralVelocity: this.lateralVelocity,
          airState: this.airState,
          manualOffsetDeg: this.smoothedManualTurretDeg,
        });
        const flip = this.modularRoot.scaleX;
        this.turretContainer.setPosition(
          this.spec.anchors.turret.x + rhythm.offsetX * flip,
          this.spec.anchors.turret.y + rhythm.offsetY
        );
        this.turretContainer.setAngle(rhythm.screenAngleDeg * flip);
      }
    }

    // 2. Ondeo suave del banderín táctico "N-III-E"
    const windFreq = 4.2 + Math.min(8, Math.abs(this.linearSpeed) * 0.02) + (isAirborne ? 4.5 : 0);
    this.pennantSprite.rotation = Math.sin(this.fxClock * windFreq) * (isAirborne ? 0.14 : 0.08);

    // 3. Parpadeo estroboscópico alternado rojo / azul (barra SEDENA)
    if (this.sirensOn) {
      const phase = Math.floor(this.fxClock * 10) % 4;
      const redHot = phase === 0 || phase === 1;
      const pulse = 0.65 + 0.35 * Math.abs(Math.sin(this.fxClock * 26));

      this.strobeRedSide.setAlpha(redHot ? pulse : 0.08);
      this.strobeBlueSide.setAlpha(redHot ? 0.08 : pulse);
      this.strobeRedSide.setScale(redHot ? 0.78 : 0.45);
      this.strobeBlueSide.setScale(redHot ? 0.45 : 0.78);

      this.turnaroundStrobeRed.setAlpha(redHot ? pulse : 0.1);
      this.turnaroundStrobeBlue.setAlpha(redHot ? 0.1 : pulse);
    }

    // 4. Parpadeo alternado de la serie navideña
    if (this.xmasLightsOn && this.holidayKitVisible) {
      this.bulbGlowsSide.forEach((glow, idx) => {
        const wave = 0.35 + 0.65 * Math.pow(Math.max(0, Math.sin(this.fxClock * 4.5 + idx * 1.15)), 2);
        glow.setAlpha(wave * (0.6 + this.weatherHeadlightBoost * 0.4));
      });
    }

    // 5. Intensidad de haces de faros en BlendModes.ADD modulada por el ciclo Día/Tarde/Noche
    if (this.headlightsOn) {
      const flicker = 0.94 + Math.sin(this.fxClock * 12) * 0.04;
      const beamAlpha = this.weatherHeadlightBoost * 0.88 * flicker;
      this.headlightBeamSide.setAlpha(beamAlpha);
      this.turnaroundHeadlights.forEach((g) => g.setAlpha(beamAlpha));
    }
  }
}
