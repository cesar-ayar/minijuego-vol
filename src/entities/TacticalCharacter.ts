// Entidad modular TacticalCharacter (Teniente Victoria, Bravo y Santa) en Phaser 4

import Phaser from 'phaser';
import { CHARACTER_SPECS, type CharacterSpec } from '@/config/characters';
import {
  ATLAS_KEYS,
  type CharacterExpression,
  type CharacterFacing,
  type CharacterGesture,
  type CharacterId,
} from '@/types/game';

/** Opciones de creación para un personaje táctico modular. */
export interface TacticalCharacterOptions {
  characterId: CharacterId;
  facing?: CharacterFacing;
  gesture?: CharacterGesture;
  sitting?: boolean;
  expression?: CharacterExpression;
}

/**
 * Rig modular por piezas para Teniente Victoria, Teniente Bravo y Comandante Santa.
 * Separa piernas, torso con chaleco táctico, brazos articulados y cabeza direccionable.
 */
export class TacticalCharacter extends Phaser.GameObjects.Container {
  private spec: CharacterSpec;
  private facing: CharacterFacing;
  private gesture: CharacterGesture;
  private sitting: boolean;
  private expression: CharacterExpression;
  private animClock = 0;

  private shadow!: Phaser.GameObjects.Ellipse;
  private legsSprite!: Phaser.GameObjects.Image;
  private torsoSprite!: Phaser.GameObjects.Image;
  private leftArmSprite!: Phaser.GameObjects.Image;
  private rightArmSprite!: Phaser.GameObjects.Image;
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

    this.buildCharacter();
    this.setScale(this.spec.baseScale);
    scene.add.existing(this);
  }

  /** Ensambla el esqueleto modular desde `atlas_entities`. */
  private buildCharacter(): void {
    const atlas = ATLAS_KEYS.ENTITIES;
    const p = this.spec.prefix;
    const { offsets } = this.spec;

    this.shadow = this.scene.add.ellipse(0, offsets.legsY + 108, 128, 28, 0x060b14, 0.34);

    // Piernas (de pie o sentado para cabina/torreta)
    this.legsSprite = this.scene.add
      .image(0, offsets.legsY, atlas, `${p}_legs_stand_${this.facing}`)
      .setOrigin(0.5, 0.12);

    // Brazo izquierdo (articulado desde el hombro)
    this.leftArmSprite = this.scene.add
      .image(offsets.leftArmX, offsets.armY, atlas, `${p}_arm_down_l`)
      .setOrigin(0.5, 0.16);

    // Torso con chaleco táctico e insignias
    this.torsoSprite = this.scene.add
      .image(0, offsets.torsoY, atlas, `${p}_torso_${this.facing}`)
      .setOrigin(0.5, 0.5);

    // Brazo derecho (soporta saludo militar, pulgar arriba, tableta Plan N-III-E, apuntar o conducir)
    this.rightArmSprite = this.scene.add
      .image(offsets.rightArmX, offsets.armY, atlas, `${p}_arm_down_r`)
      .setOrigin(0.5, 0.16);

    // Cabeza montada sobre pivote cervical para gestos de habla/alerta
    this.headContainer = this.scene.add.container(0, offsets.headY);
    this.headSprite = this.scene.add
      .image(0, 0, atlas, `${p}_head_${this.facing}`)
      .setOrigin(0.5, 0.78);

    // Indicador expresivo ligero (oculto en estado neutral)
    this.expressionBadge = this.scene.add
      .text(64, -124, '', {
        fontFamily: 'system-ui, sans-serif',
        fontSize: '28px',
        fontStyle: 'bold',
        color: '#ffe37a',
        stroke: '#16202a',
        strokeThickness: 6,
      })
      .setOrigin(0.5)
      .setVisible(false);

    this.headContainer.add([this.headSprite, this.expressionBadge]);

    this.add([
      this.shadow,
      this.legsSprite,
      this.leftArmSprite,
      this.torsoSprite,
      this.rightArmSprite,
      this.headContainer,
    ]);

    this.refreshParts();
  }

  /** Actualiza los frames y ángulos de cada pieza según orientación, postura y gesto. */
  private refreshParts(): void {
    const p = this.spec.prefix;
    const { offsets } = this.spec;
    const legMode = this.sitting ? 'sit' : 'stand';

    this.legsSprite.setFrame(`${p}_legs_${legMode}_${this.facing}`);
    this.torsoSprite.setFrame(`${p}_torso_${this.facing}`);
    this.headSprite.setFrame(`${p}_head_${this.facing}`);

    // Oculta un brazo en perfiles laterales puros si estorba la silueta
    const isFrontOrBack = this.facing === 'front' || this.facing === 'back';
    this.leftArmSprite.setVisible(isFrontOrBack || this.facing === 'right');

    // Configura el gesto articulado del brazo derecho
    this.rightArmSprite.setPosition(offsets.rightArmX, offsets.armY);
    this.rightArmSprite.setRotation(0);
    this.leftArmSprite.setRotation(0);

    switch (this.gesture) {
      case 'salute':
        this.rightArmSprite.setFrame(`${p}_arm_salute`);
        this.rightArmSprite.setPosition(offsets.rightArmX + 6, offsets.armY - 26);
        break;
      case 'thumbsup':
        this.rightArmSprite.setFrame(`${p}_arm_thumbsup`);
        this.rightArmSprite.setPosition(offsets.rightArmX + 18, offsets.armY + 4);
        break;
      case 'tablet':
        this.rightArmSprite.setFrame(`${p}_arm_tablet`);
        this.rightArmSprite.setPosition(offsets.rightArmX + 8, offsets.armY + 8);
        break;
      case 'aim':
        this.rightArmSprite.setFrame(`${p}_arm_down_r`);
        this.rightArmSprite.setRotation(-1.25);
        this.leftArmSprite.setRotation(0.35);
        break;
      case 'drive':
        this.rightArmSprite.setFrame(`${p}_arm_down_r`);
        this.rightArmSprite.setRotation(-0.85);
        this.leftArmSprite.setRotation(-0.75);
        break;
      default:
        this.rightArmSprite.setFrame(`${p}_arm_down_r`);
        break;
    }

    this.applyExpressionVisual();
  }

  /** Aplica respuesta visual de cabeza según la expresión seleccionada. */
  private applyExpressionVisual(): void {
    this.scene.tweens.killTweensOf(this.headContainer);
    this.headContainer.setScale(1);
    this.headContainer.setAngle(0);

    if (this.expression === 'neutral') {
      this.expressionBadge.setVisible(false);
      return;
    }

    if (this.expression === 'alert') {
      this.expressionBadge.setText('!').setColor('#ff6a5b').setVisible(true);
      this.scene.tweens.add({
        targets: this.headContainer,
        angle: { from: -4, to: 4 },
        duration: 180,
        yoyo: true,
        repeat: 2,
      });
    } else if (this.expression === 'happy') {
      this.expressionBadge.setText('★').setColor('#ffe169').setVisible(true);
      this.scene.tweens.add({
        targets: this.headContainer,
        scaleY: 1.06,
        scaleX: 0.96,
        duration: 240,
        yoyo: true,
        repeat: 1,
      });
    } else if (this.expression === 'talk') {
      this.expressionBadge.setText('...').setColor('#8ce6ff').setVisible(true);
      this.scene.tweens.add({
        targets: this.headContainer,
        y: this.spec.offsets.headY - 5,
        duration: 190,
        yoyo: true,
        repeat: -1,
      });
    }
  }

  /** Cambia la orientación del personaje. */
  public setFacing(facing: CharacterFacing): void {
    this.facing = facing;
    this.refreshParts();
  }

  /** Cambia el gesto articulado de los brazos. */
  public setGesture(gesture: CharacterGesture): void {
    this.gesture = gesture;
    this.refreshParts();
  }

  /** Alterna entre postura de pie y sentado. */
  public setSitting(sitting: boolean): void {
    this.sitting = sitting;
    this.refreshParts();
  }

  /** Cambia la expresión reactiva de cabeza. */
  public setExpression(expression: CharacterExpression): void {
    this.expression = expression;
    this.refreshParts();
  }

  /** Actualiza respiración sutil y balanceo natural de brazos a 60 FPS. */
  public updateCharacter(_time: number, delta: number): void {
    this.animClock += delta / 1000;
    const breath = Math.sin(this.animClock * 2.8);
    this.torsoSprite.y = this.spec.offsets.torsoY + breath * 1.8;
    if (this.expression !== 'talk') {
      this.headContainer.y = this.spec.offsets.headY + breath * 2.2;
    }
    if (this.gesture === 'idle') {
      this.leftArmSprite.rotation = breath * 0.04;
      this.rightArmSprite.rotation = -breath * 0.04;
    }
  }
}
