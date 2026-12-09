// Entidad TacticalCharacter unificada: nuevas siluetas (atlas_characters) + vistas base + rig modular

import Phaser from 'phaser';
import { CHARACTER_SPECS, type CharacterSpec } from '@/config/characters';
import {
  buildCharacterPoseFrameName,
  resolveCharacterRenderPlan,
  type CharacterRenderPlan,
  type CharacterVisualMode,
} from '@/rules/characterPoses';
import {
  ATLAS_KEYS,
  type CharacterExpression,
  type CharacterFacing,
  type CharacterGesture,
  type CharacterId,
  type CharacterPoseName,
} from '@/types/game';

export type { CharacterVisualMode };

/** Opciones de creación para un personaje táctico. */
export interface TacticalCharacterOptions {
  characterId: CharacterId;
  facing?: CharacterFacing;
  gesture?: CharacterGesture;
  sitting?: boolean;
  expression?: CharacterExpression;
  visualMode?: CharacterVisualMode;
  moveSpeed?: number;
}

/** Opciones opcionales al ordenar desplazamiento hacia un punto destino. */
export interface WalkToOptions {
  run?: boolean;
  keepGesture?: boolean;
}

/**
 * Personaje táctico con cuerpo unificado sin separaciones.
 * Prioriza las nuevas siluetas de cuerpo completo (`atlas_characters`: saludo,
 * pulgar arriba, caminata, tableta en marcha, carrera, salto y abordaje),
 * complementadas por vistas base (`atlas_entities`) y el rig modular como
 * respaldo automático para poses pendientes o postura sentado.
 */
export class TacticalCharacter extends Phaser.GameObjects.Container {
  private spec: CharacterSpec;
  private facing: CharacterFacing;
  private gesture: CharacterGesture;
  private sitting: boolean;
  private expression: CharacterExpression;
  private visualMode: CharacterVisualMode;

  // Estado de animación y movimiento
  private animClock = 0;
  private walkPhase = 0;
  private moveSpeed: number;
  private moveTarget: Phaser.Math.Vector2 | null = null;
  private isMoving = false;
  private isRunning = false;
  private patrolActive = false;
  private patrolBounds = { minX: 140, maxX: 1140 };
  private patrolDirection: -1 | 1 = -1;
  private patrolPauseSec = 0;
  private activeRenderPlan: CharacterRenderPlan = { kind: 'modular' };

  // Capas visuales
  private shadow!: Phaser.GameObjects.Ellipse;
  private bodyPivot!: Phaser.GameObjects.Container;
  private staticBodySprite!: Phaser.GameObjects.Image;
  private modularGroup!: Phaser.GameObjects.Container;
  private legsSprite!: Phaser.GameObjects.Image;
  private leftArmSprite!: Phaser.GameObjects.Image;
  private rightArmSprite!: Phaser.GameObjects.Image;
  private torsoSprite!: Phaser.GameObjects.Image;
  private frontArmSprite!: Phaser.GameObjects.Image;
  private headContainer!: Phaser.GameObjects.Container;
  private headSprite!: Phaser.GameObjects.Image;
  private expressionBadge!: Phaser.GameObjects.Text;

  constructor(
    scene: Phaser.Scene,
    x: number,
    y: number,
    options: TacticalCharacterOptions
  ) {
    super(scene, x, y);

    this.spec = CHARACTER_SPECS[options.characterId];
    this.facing = options.facing ?? 'front';
    this.gesture = options.gesture ?? 'idle';
    this.sitting = options.sitting ?? false;
    this.expression = options.expression ?? 'neutral';
    this.visualMode = options.visualMode ?? 'auto';
    this.moveSpeed = options.moveSpeed ?? 145;

    this.buildCharacter();
    this.setScale(this.spec.baseScale);
    scene.add.existing(this);
  }

  /** Ensambla la capa estática (V_Bravo_Victoria) y el rig modular unido en un solo cuerpo. */
  private buildCharacter(): void {
    const atlas = ATLAS_KEYS.ENTITIES;
    const p = this.spec.prefix;
    const { offsets, feetY } = this.spec;

    // Sombra fija en el suelo bajo las botas
    this.shadow = this.scene.add.ellipse(0, feetY + 2, 140, 28, 0x060b14, 0.34);

    // Pivote corporal anclado a los pies para respiración, caminata y balanceo natural
    this.bodyPivot = this.scene.add.container(0, feetY);

    // 1. Sprite estático de cuerpo completo (`V_Bravo_Victoria` / `V_Santa`)
    this.staticBodySprite = this.scene.add
      .image(0, 0, atlas, `${p}_full_${this.facing}`)
      .setOrigin(0.5, 1.0);

    // 2. Rig modular unido (desplazado -feetY porque vive dentro de bodyPivot)
    this.modularGroup = this.scene.add.container(0, -feetY);

    this.legsSprite = this.scene.add
      .image(0, offsets.legsY, atlas, `${p}_legs_stand_${this.facing}`)
      .setOrigin(0.5, 1.0);

    this.leftArmSprite = this.scene.add
      .image(offsets.leftArmX, offsets.armY, atlas, `${p}_arm_down_l`)
      .setOrigin(0.5, 0.08);

    this.rightArmSprite = this.scene.add
      .image(offsets.rightArmX, offsets.armY, atlas, `${p}_arm_down_r`)
      .setOrigin(0.5, 0.08);

    this.torsoSprite = this.scene.add
      .image(0, offsets.torsoY, atlas, `${p}_torso_${this.facing}`)
      .setOrigin(0.5, 0.5);

    // Capa frontal para brazos que cruzan delante del chaleco (saludo militar o tableta)
    this.frontArmSprite = this.scene.add
      .image(offsets.rightArmX, offsets.armY, atlas, `${p}_arm_salute`)
      .setVisible(false);

    // Cabeza con pivote cervical exacto sobre el cuello del chaleco (sin hueco)
    this.headContainer = this.scene.add.container(0, offsets.headY);
    this.headSprite = this.scene.add
      .image(0, 0, atlas, `${p}_head_${this.facing}`)
      .setOrigin(0.5, 1.0);

    this.headContainer.add(this.headSprite);

    this.modularGroup.add([
      this.legsSprite,
      this.leftArmSprite,
      this.rightArmSprite,
      this.torsoSprite,
      this.headContainer,
      this.frontArmSprite,
    ]);

    // Indicador ligero de expresión sobre la gorra (visible en ambos modos)
    this.expressionBadge = this.scene.add
      .text(68, -326, '', {
        fontFamily: 'system-ui, sans-serif',
        fontSize: '30px',
        fontStyle: 'bold',
        color: '#ffe37a',
        stroke: '#16202a',
        strokeThickness: 6,
      })
      .setOrigin(0.5)
      .setVisible(false);

    this.bodyPivot.add([this.staticBodySprite, this.modularGroup, this.expressionBadge]);
    this.add([this.shadow, this.bodyPivot]);

    this.refreshParts();
  }

  /** Verifica si el atlas de siluetas nuevas contiene un frame específico. */
  private hasPoseAtlasFrame(frameName: string): boolean {
    if (!this.scene.textures.exists(ATLAS_KEYS.CHARACTERS)) return false;
    return this.scene.textures.get(ATLAS_KEYS.CHARACTERS).has(frameName);
  }

  /** Verifica si el atlas de entidades contiene un frame estático legacy específico. */
  private hasLegacyEntityFrame(frameName: string): boolean {
    if (!this.scene.textures.exists(ATLAS_KEYS.ENTITIES)) return false;
    return this.scene.textures.get(ATLAS_KEYS.ENTITIES).has(frameName);
  }

  /** Indica si este personaje cuenta con una silueta nueva disponible para la pose indicada. */
  public hasPose(pose: CharacterPoseName): boolean {
    return this.hasPoseAtlasFrame(buildCharacterPoseFrameName(this.spec.prefix, pose));
  }

  /** Resuelve qué textura/frame o rig modular corresponde al estado actual del personaje. */
  private computeRenderPlan(): CharacterRenderPlan {
    return resolveCharacterRenderPlan({
      prefix: this.spec.prefix,
      facing: this.facing,
      gesture: this.gesture,
      sitting: this.sitting,
      isMoving: this.isMoving,
      isRunning: this.isRunning,
      visualMode: this.visualMode,
      hasPoseFrame: (frameName) => this.hasPoseAtlasFrame(frameName),
      hasLegacyFullFrame: (frameName) => this.hasLegacyEntityFrame(frameName),
    });
  }

  /** Actualiza visibilidad, frames y articulaciones de cada pieza sin huecos. */
  private refreshParts(): void {
    const p = this.spec.prefix;
    const { offsets, gestures } = this.spec;
    const plan = this.computeRenderPlan();
    this.activeRenderPlan = plan;
    const useStatic = plan.kind !== 'modular';

    this.staticBodySprite.setVisible(useStatic);
    this.modularGroup.setVisible(!useStatic);

    if (plan.kind !== 'modular') {
      // Aplica la silueta nueva (`atlas_characters`) o la vista base (`atlas_entities`)
      this.staticBodySprite
        .setTexture(plan.atlasKey, plan.frame)
        .setOrigin(0.5, 1.0)
        .setFlipX(plan.flipX);
    }

    if (!useStatic) {
      const legMode = this.sitting ? 'sit' : 'stand';
      // Reafirma `.setOrigin()` tras `.setFrame()` para garantizar unión exacta en todos los gestos
      this.legsSprite.setFrame(`${p}_legs_${legMode}_${this.facing}`).setOrigin(0.5, 1.0);
      this.torsoSprite.setFrame(`${p}_torso_${this.facing}`).setOrigin(0.5, 0.5);
      this.headSprite.setFrame(`${p}_head_${this.facing}`).setOrigin(0.5, 1.0);

      // Restablece ambos brazos de reposo en sus hombros exactos
      this.leftArmSprite
        .setFrame(`${p}_arm_down_l`)
        .setOrigin(0.5, 0.08)
        .setPosition(offsets.leftArmX, offsets.armY)
        .setRotation(0)
        .setVisible(this.facing === 'front' || this.facing === 'back' || this.facing === 'right');

      this.rightArmSprite
        .setFrame(`${p}_arm_down_r`)
        .setOrigin(0.5, 0.08)
        .setPosition(offsets.rightArmX, offsets.armY)
        .setRotation(0)
        .setVisible(this.facing === 'front' || this.facing === 'back' || this.facing === 'left');

      this.frontArmSprite.setVisible(false).setRotation(0).setScale(1, 1);

      // Aplica gesto articulado en el hombro correspondiente
      if (
        this.gesture === 'salute' ||
        this.gesture === 'wave' ||
        this.gesture === 'thumbsup' ||
        this.gesture === 'tablet'
      ) {
        const anchorKey = this.gesture === 'wave' ? 'salute' : this.gesture;
        const g = gestures[anchorKey];
        const frame = `${p}_arm_${anchorKey}`;
        if (g.replacesSide === 'left') {
          this.leftArmSprite.setVisible(false);
        } else {
          this.rightArmSprite.setVisible(false);
        }

        const scaleX = g.scaleX ?? 1;
        const scaleY = g.scaleY ?? 1;
        const angleDeg = (g.angleDeg ?? 0) + (this.gesture === 'wave' ? -20 : 0);

        if (g.inFrontOfTorso) {
          this.frontArmSprite
            .setFrame(frame)
            .setOrigin(g.originX, g.originY)
            .setPosition(g.x, g.y)
            .setScale(scaleX, scaleY)
            .setAngle(angleDeg)
            .setVisible(true);
        } else {
          const targetArm = g.replacesSide === 'left' ? this.leftArmSprite : this.rightArmSprite;
          targetArm
            .setFrame(frame)
            .setOrigin(g.originX, g.originY)
            .setPosition(g.x, g.y)
            .setScale(scaleX, scaleY)
            .setAngle(angleDeg)
            .setVisible(true);
        }
      } else if (this.gesture === 'aim') {
        this.rightArmSprite.setOrigin(0.5, 0.14).setPosition(offsets.rightArmX - 2, offsets.armY + 4);
        this.rightArmSprite.setRotation(-1.12);
      } else if (this.gesture === 'drive') {
        this.rightArmSprite.setRotation(-0.82);
        this.leftArmSprite.setRotation(-0.72);
      }
    }

    this.applyExpressionVisual();
  }

  /** Aplica respuesta visual expresiva manteniendo el cuerpo unido. */
  private applyExpressionVisual(): void {
    this.scene.tweens.killTweensOf(this.headContainer);
    this.headContainer.setScale(1);
    this.headContainer.setAngle(0);
    this.headContainer.setY(this.spec.offsets.headY);

    if (this.expression === 'neutral') {
      this.expressionBadge.setVisible(false);
      return;
    }

    if (this.expression === 'alert') {
      this.expressionBadge.setText('!').setColor('#ff6a5b').setVisible(true);
      this.scene.tweens.add({
        targets: this.headContainer,
        angle: { from: -3, to: 3 },
        duration: 170,
        yoyo: true,
        repeat: 2,
      });
    } else if (this.expression === 'happy') {
      this.expressionBadge.setText('★').setColor('#ffe169').setVisible(true);
      this.scene.tweens.add({
        targets: this.bodyPivot,
        scaleY: 1.03,
        scaleX: 0.98,
        duration: 210,
        yoyo: true,
        repeat: 1,
      });
    } else if (this.expression === 'talk') {
      this.expressionBadge.setText('...').setColor('#8ce6ff').setVisible(true);
      this.scene.tweens.add({
        targets: this.headContainer,
        angle: { from: -2, to: 2 },
        duration: 220,
        yoyo: true,
        repeat: -1,
      });
    }
  }

  /** Cambia el modo visual entre automático (`V_Bravo_Victoria` + gestos), solo estático o solo modular. */
  public setVisualMode(mode: CharacterVisualMode): void {
    this.visualMode = mode;
    this.refreshParts();
  }

  /** Retorna el modo visual activo. */
  public getVisualMode(): CharacterVisualMode {
    return this.visualMode;
  }

  /** Cambia la orientación del personaje (`front`, `left`, `right`, `back`). */
  public setFacing(facing: CharacterFacing): void {
    if (this.facing === facing) return;
    this.facing = facing;
    this.refreshParts();
  }

  /** Retorna la orientación actual. */
  public getFacing(): CharacterFacing {
    return this.facing;
  }

  /** Cambia el gesto articulado de los brazos. */
  public setGesture(gesture: CharacterGesture): void {
    this.gesture = gesture;
    this.refreshParts();
  }

  /** Retorna el gesto actual. */
  public getGesture(): CharacterGesture {
    return this.gesture;
  }

  /** Alterna entre postura de pie y sentado. */
  public setSitting(sitting: boolean): void {
    this.sitting = sitting;
    this.refreshParts();
  }

  /** Cambia la expresión reactiva. */
  public setExpression(expression: CharacterExpression): void {
    this.expression = expression;
    this.refreshParts();
  }

  /** Ordena al personaje caminar o correr suavemente hasta un punto destino `(targetX, targetY)`. */
  public walkTo(targetX: number, targetY?: number, options?: WalkToOptions): void {
    this.patrolActive = false;
    this.moveTarget = new Phaser.Math.Vector2(targetX, targetY ?? this.y);
    this.isRunning = Boolean(options?.run);
    // Al iniciar desplazamiento regresa a postura de caminata salvo que se conserve el gesto (ej. tableta)
    if (!options?.keepGesture && this.gesture !== 'idle') {
      this.gesture = 'idle';
    }
    this.isMoving = true;
    this.refreshParts();
  }

  /** Ordena al personaje correr hasta `(targetX, targetY)` utilizando la silueta de carrera. */
  public runTo(targetX: number, targetY?: number): void {
    this.walkTo(targetX, targetY, { run: true });
  }

  /** Detiene cualquier desplazamiento activo y orienta al personaje al frente. */
  public stopMoving(faceFront = true): void {
    this.moveTarget = null;
    this.patrolActive = false;
    this.isRunning = false;
    if (this.isMoving) {
      this.isMoving = false;
      if (faceFront) {
        this.facing = 'front';
      }
      this.bodyPivot.setPosition(0, this.spec.feetY);
      this.bodyPivot.setRotation(0);
      this.bodyPivot.setScale(1, 1);
      this.refreshParts();
    }
  }

  /** Activa o desactiva una ronda automática de patrullaje caminando entre `minX` y `maxX`. */
  public setPatrol(enabled: boolean, minX = 180, maxX = 1100): void {
    this.patrolActive = enabled;
    this.patrolBounds = { minX, maxX };
    this.moveTarget = null;
    this.patrolPauseSec = 0;

    if (enabled) {
      this.patrolDirection = this.x > (minX + maxX) * 0.5 ? -1 : 1;
      this.gesture = 'idle';
      this.isMoving = true;
      this.facing = this.patrolDirection > 0 ? 'right' : 'left';
      this.refreshParts();
    } else {
      this.stopMoving(true);
    }
  }

  /** Indica si la patrulla automática está activa. */
  public isPatrolling(): boolean {
    return this.patrolActive;
  }

  /** Aplica movimiento manual directo (por ejemplo, teclado `J/L` o flechas) respetando límites. */
  public stepManualMove(
    dirX: number,
    dirY: number,
    delta: number,
    bounds: { minX: number; maxX: number; minY: number; maxY: number }
  ): void {
    const dt = delta / 1000;
    if (dirX === 0 && dirY === 0) return;

    this.patrolActive = false;
    this.moveTarget = null;
    const len = Math.hypot(dirX, dirY) || 1;
    this.x = Phaser.Math.Clamp(this.x + (dirX / len) * this.moveSpeed * dt, bounds.minX, bounds.maxX);
    this.y = Phaser.Math.Clamp(this.y + (dirY / len) * (this.moveSpeed * 0.55) * dt, bounds.minY, bounds.maxY);

    if (dirX < -0.1) {
      this.facing = 'left';
    } else if (dirX > 0.1) {
      this.facing = 'right';
    } else if (dirY < -0.1) {
      this.facing = 'back';
    } else {
      this.facing = 'front';
    }

    if (!this.isMoving) {
      this.isMoving = true;
      this.gesture = 'idle';
    }
    this.refreshParts();
  }

  /** Indica si el personaje se encuentra caminando en este instante. */
  public getIsMoving(): boolean {
    return this.isMoving;
  }

  /** Actualiza desplazamiento, patrullaje, animación de paso y respiración sutil a 60 FPS. */
  public updateCharacter(_time: number, delta: number): void {
    const dt = delta / 1000;
    this.animClock += dt;

    // 1. Movimiento hacia destino puntual (`moveTo`)
    if (this.moveTarget) {
      const dx = this.moveTarget.x - this.x;
      const dy = this.moveTarget.y - this.y;
      const dist = Math.hypot(dx, dy);

      if (dist <= 6) {
        this.x = this.moveTarget.x;
        this.y = this.moveTarget.y;
        this.moveTarget = null;
        this.isMoving = false;
        this.isRunning = false;
        this.facing = 'front';
        this.refreshParts();
      } else {
        const activeSpeed = this.isRunning ? this.moveSpeed * 1.45 : this.moveSpeed;
        const step = Math.min(dist, activeSpeed * dt);
        this.x += (dx / dist) * step;
        this.y += (dy / dist) * step;
        const desiredFacing: CharacterFacing =
          Math.abs(dx) >= Math.abs(dy)
            ? dx < 0
              ? 'left'
              : 'right'
            : dy < 0
              ? 'back'
              : 'front';
        if (this.facing !== desiredFacing) {
          this.facing = desiredFacing;
          this.refreshParts();
        }
        this.isMoving = true;
      }
    } else if (this.patrolActive) {
      // 2. Ronda automática de patrullaje en el patio
      if (this.patrolPauseSec > 0) {
        this.patrolPauseSec -= dt;
        if (this.patrolPauseSec <= 0) {
          this.gesture = 'idle';
          this.isMoving = true;
          this.facing = this.patrolDirection > 0 ? 'right' : 'left';
          this.refreshParts();
        }
      } else {
        this.x += this.patrolDirection * (this.moveSpeed * 0.78) * dt;
        this.isMoving = true;
        if (this.x <= this.patrolBounds.minX) {
          this.x = this.patrolBounds.minX;
          this.patrolDirection = 1;
          this.patrolPauseSec = 1.6;
          this.isMoving = false;
          this.facing = 'front';
          this.gesture = 'salute';
          this.refreshParts();
        } else if (this.x >= this.patrolBounds.maxX) {
          this.x = this.patrolBounds.maxX;
          this.patrolDirection = -1;
          this.patrolPauseSec = 1.6;
          this.isMoving = false;
          this.facing = 'front';
          this.gesture = 'thumbsup';
          this.refreshParts();
        }
      }
    }

    // 3. Animación física de caminata/carrera o respiración unificada sin separar piezas
    if (this.isMoving) {
      const strideRate = this.isRunning ? 14.5 : 11.5;
      const bounceAmp = this.isRunning ? 11 : 8;
      const tiltAmp = this.isRunning ? 0.05 : 0.038;
      this.walkPhase += dt * strideRate;
      const bounce = Math.abs(Math.sin(this.walkPhase)) * bounceAmp;
      const tilt = Math.sin(this.walkPhase) * tiltAmp;
      const squash = 1 + Math.cos(this.walkPhase * 2) * 0.025;

      this.bodyPivot.setPosition(0, this.spec.feetY - bounce);
      this.bodyPivot.setRotation(tilt);
      this.bodyPivot.setScale(2 - squash, squash);
      this.shadow.setScale(1 - bounce * 0.012, 1);
    } else {
      const breath = Math.sin(this.animClock * 2.6);
      const isJumpPose =
        this.activeRenderPlan.kind === 'pose_atlas' && this.activeRenderPlan.pose === 'jump';
      const isModular = this.activeRenderPlan.kind === 'modular';

      this.bodyPivot.setPosition(0, this.spec.feetY);
      this.bodyPivot.setRotation(0);
      this.bodyPivot.setScale(1 - breath * 0.006, 1 + breath * 0.012);
      this.shadow.setScale(isJumpPose ? 0.78 : 1, isJumpPose ? 0.82 : 1);

      if (this.gesture === 'wave' && isModular) {
        // Oscilación alegre de brazo elevado saludando y balanceo sutil de cabeza/cuerpo
        const baseWaveAngle = (this.spec.gestures.salute.angleDeg ?? 0) - 20;
        const waveOsc = Math.sin(this.animClock * 9.5);
        this.frontArmSprite.setAngle(baseWaveAngle + waveOsc * 16);
        this.headContainer.setAngle(Math.sin(this.animClock * 4.75) * 3.5);
        this.bodyPivot.setRotation(Math.sin(this.animClock * 4.75) * 0.018);
        this.rightArmSprite.rotation = -0.05 + Math.sin(this.animClock * 4.75) * 0.07;
      } else if (this.gesture === 'wave' && !isModular) {
        // Saludo festivo suave sobre la nueva silueta de cuerpo completo
        const sway = Math.sin(this.animClock * 5.2);
        this.bodyPivot.setRotation(sway * 0.032);
        this.bodyPivot.setScale(1 - Math.abs(sway) * 0.01, 1 + Math.abs(sway) * 0.02);
      } else if (this.gesture === 'idle' && isModular) {
        this.leftArmSprite.rotation = breath * 0.03;
        this.rightArmSprite.rotation = -breath * 0.03;
      }
    }
  }
}
