// Componente reutilizable de botón táctico estilo cel-shading para kiosco Phaser 4

import Phaser from 'phaser';

/** Opciones de estilo y comportamiento para `TacticalButton`. */
export interface TacticalButtonOptions {
  label: string;
  width?: number;
  height?: number;
  accentColor?: number;
  active?: boolean;
  fontSize?: string;
  onClick: () => void;
}

/**
 * Botón interactivo basado en `Phaser.GameObjects.Container` con contorno nítido,
 * estado activo resaltado y respuesta táctil/ratón de 60 FPS.
 */
export class TacticalButton extends Phaser.GameObjects.Container {
  private bg: Phaser.GameObjects.Graphics;
  private labelText: Phaser.GameObjects.Text;
  private btnWidth: number;
  private btnHeight: number;
  private accentColor: number;
  private isActive: boolean;
  private isHovered = false;

  constructor(
    scene: Phaser.Scene,
    x: number,
    y: number,
    options: TacticalButtonOptions
  ) {
    super(scene, x, y);

    this.btnWidth = options.width ?? 142;
    this.btnHeight = options.height ?? 36;
    this.accentColor = options.accentColor ?? 0xd8a33a;
    this.isActive = options.active ?? false;

    this.bg = scene.add.graphics();
    this.labelText = scene.add
      .text(0, 0, options.label, {
        fontFamily: 'system-ui, -apple-system, Segoe UI, sans-serif',
        fontSize: options.fontSize ?? '13px',
        fontStyle: 'bold',
        color: '#f4f7fb',
      })
      .setOrigin(0.5);

    this.add([this.bg, this.labelText]);
    this.setSize(this.btnWidth, this.btnHeight);
    this.setInteractive({ useHandCursor: true });

    this.on('pointerover', () => {
      this.isHovered = true;
      this.redraw();
    });

    this.on('pointerout', () => {
      this.isHovered = false;
      this.setScale(1);
      this.redraw();
    });

    this.on('pointerdown', () => {
      this.setScale(0.96);
    });

    this.on('pointerup', () => {
      this.setScale(1);
      options.onClick();
    });

    this.redraw();
    scene.add.existing(this);
  }

  /** Actualiza el estado seleccionado del botón. */
  public setActiveState(active: boolean): this {
    this.isActive = active;
    this.redraw();
    return this;
  }

  /** Actualiza la etiqueta visible del botón. */
  public setLabel(label: string): this {
    this.labelText.setText(label);
    return this;
  }

  /** Dibuja el fondo, borde de tinta y brillo superior en estilo cel-shading. */
  private redraw(): void {
    const w = this.btnWidth;
    const h = this.btnHeight;
    const hw = w / 2;
    const hh = h / 2;

    const fill = this.isActive
      ? this.accentColor
      : this.isHovered
        ? 0x2e4359
        : 0x1c2b3b;

    const stroke = this.isActive ? 0xfff0b3 : this.isHovered ? 0x9ec4e6 : 0x0d151f;

    this.bg.clear();
    // Sombra inferior para efecto relieve kiosco
    this.bg.fillStyle(0x091019, 0.55);
    this.bg.fillRoundedRect(-hw, -hh + 3, w, h, 8);

    // Cuerpo del botón
    this.bg.fillStyle(fill, 0.96);
    this.bg.fillRoundedRect(-hw, -hh, w, h, 8);

    // Franja sutil de luz superior
    this.bg.fillStyle(0xffffff, this.isActive ? 0.2 : 0.08);
    this.bg.fillRoundedRect(-hw + 3, -hh + 2, w - 6, h * 0.42, 6);

    // Contorno definido
    this.bg.lineStyle(2, stroke, 1);
    this.bg.strokeRoundedRect(-hw, -hh, w, h, 8);

    this.labelText.setColor(this.isActive ? '#101820' : '#f1f6fc');
  }
}
