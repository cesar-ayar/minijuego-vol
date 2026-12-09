// CharacterSelectScene: Selector de personaje del Momento 3 (Sargento Bravo vs. Sargento Victoria)

import Phaser from 'phaser';
import { CHARACTER_SPECS } from '@/config/characters';
import { WEATHER_PALETTES } from '@/config/weather';
import { TacticalCharacter } from '@/entities/TacticalCharacter';
import {
  DEFAULT_PLAYABLE_CHARACTER,
  PLAYABLE_CHARACTER_ORDER,
  getPlayableCharacterOption,
  normalizePlayableCharacter,
  togglePlayableCharacter,
  type PlayableCharacterOption,
} from '@/rules/characterSelection';
import type { ChristmasLetterData } from '@/rules/christmasLetter';
import { getMinigameById, selectAutomaticMinigame } from '@/rules/minigameCatalog';
import {
  resolveSceneWithVehicleGate,
  type VehicleSelectSceneData,
} from '@/rules/vehicleSelection';
import { ATLAS_KEYS, SCENE_KEYS, type PlayableCharacterId } from '@/types/game';
import { TacticalButton } from '@/ui/TacticalButton';
import { WinterWorldMap } from '@/world/WinterWorldMap';

/** Datos opcionales de destino al entrar al selector de personaje. */
export interface CharacterSelectSceneData {
  /** Escena destino del minijuego/misión tras elegir personaje. */
  targetScene?: string;
  /** Escena previa a la que regresa el botón Volver (carta navideña o panel de minijuegos). */
  backScene?: string;
  /** Indica si la misión destino utiliza vehículo y debe pasar por `VehicleSelectScene`. */
  requiresVehicle?: boolean;
  /** Etiqueta de la misión para el selector de vehículo. */
  missionTitle?: string;
}

/** Referencias visuales de una tarjeta seleccionable de personaje. */
interface CharacterCardView {
  id: PlayableCharacterId;
  option: PlayableCharacterOption;
  x: number;
  y: number;
  bootsY: number;
  glow: Phaser.GameObjects.Graphics;
  cardBg: Phaser.GameObjects.Graphics;
  statusPillBg: Phaser.GameObjects.Graphics;
  statusPillText: Phaser.GameObjects.Text;
  stagePad: Phaser.GameObjects.Ellipse;
  character: TacticalCharacter;
  nameText: Phaser.GameObjects.Text;
  mottoText: Phaser.GameObjects.Text;
  hitZone: Phaser.GameObjects.Zone;
}

/** Dimensiones calibradas de cada tarjeta en lienzo 1280×720. */
const CARD_WIDTH = 420;
const CARD_HEIGHT = 420;
const CARD_CENTER_Y = 358;
const CARD_BOOTS_Y = 426;
const SELECTED_CHAR_SCALE = 0.64;
const IDLE_CHAR_SCALE = 0.57;

/**
 * Escena del Momento 3 (Plan Navidad-III-E).
 * Aparece inmediatamente después de sellar/enviar u omitir la carta navideña
 * y permite elegir al compañero de misión entre Sargento Bravo y Sargento Victoria
 * con soporte completo de ratón, teclado y pantalla táctil en kiosco.
 */
export class CharacterSelectScene extends Phaser.Scene {
  private worldMap!: WinterWorldMap;
  private snowEmitter!: Phaser.GameObjects.Particles.ParticleEmitter;

  // Tarjetas y estado de selección (reiniciado en init)
  private cards: CharacterCardView[] = [];
  private cardsById = new Map<PlayableCharacterId, CharacterCardView>();
  private selectedCharacter: PlayableCharacterId = DEFAULT_PLAYABLE_CHARACTER;
  private hoveredCardId: PlayableCharacterId | null = null;
  private isTransitioning = false;
  private targetScene: string = SCENE_KEYS.PATROL_MISSION;
  private backScene: string = SCENE_KEYS.LETTER_CREATOR;
  private requiresVehicle = true;
  private missionTitle = 'Patrulla Invernal';

  // Botón principal de confirmación en el pie de escena
  private confirmContainer!: Phaser.GameObjects.Container;
  private confirmGlow!: Phaser.GameObjects.Graphics;
  private confirmBg!: Phaser.GameObjects.Graphics;
  private confirmLabel!: Phaser.GameObjects.Text;
  private confirmHovered = false;
  private confirmIdlePulse?: Phaser.Tweens.Tween;

  constructor() {
    super(SCENE_KEYS.CHARACTER_SELECT);
  }

  public init(data?: CharacterSelectSceneData): void {
    this.cards = [];
    this.cardsById.clear();
    this.selectedCharacter = normalizePlayableCharacter(this.registry.get('selectedCharacter'));
    this.hoveredCardId = null;
    this.isTransitioning = false;

    const launchSource = this.registry.get('launchSource');
    const isFromPanel = launchSource === 'minigames_panel';
    const fallbackMinigame =
      getMinigameById(this.registry.get('selectedMinigameId')) ?? selectAutomaticMinigame();

    this.targetScene = data?.targetScene ?? fallbackMinigame.targetScene ?? SCENE_KEYS.PATROL_MISSION;
    this.backScene =
      data?.backScene ?? (isFromPanel ? SCENE_KEYS.MINIGAME_PANEL : SCENE_KEYS.LETTER_CREATOR);
    this.requiresVehicle = data?.requiresVehicle ?? fallbackMinigame.requiresVehicle;
    this.missionTitle =
      data?.missionTitle ??
      `${fallbackMinigame.title} (${isFromPanel ? 'Modo Minijuego' : 'Modo Historia'})`;
    this.confirmHovered = false;
    this.confirmIdlePulse = undefined;
  }

  public create(): void {
    this.cameras.main.setBackgroundColor('#091326');
    this.cameras.main.fadeIn(300, 6, 10, 18);

    this.buildBackdrop();
    this.buildHeader();
    this.buildCharacterCards();
    this.buildFooterControls();
    this.bindKeyboardShortcuts();

    // Aplica el estado visual inicial para el personaje activo sin disparar animación de entrada brusca
    this.applySelectionState(false);
  }

  /** Construye el fondo del Cuartel Navideño nocturno, nieve continua y velo de legibilidad. */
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
        alpha: { start: 0.74, end: 0.1 },
        frequency: 108,
        quantity: 1,
      })
      .setDepth(42);
    this.snowEmitter.setParticleTint(WEATHER_PALETTES.night.snowTint);

    // Velo oscuro sutil para destacar ambas tarjetas tácticas sobre el cuartel
    this.add.rectangle(width / 2, height / 2, width, height, 0x07101c, 0.42).setDepth(44);
  }

  /** Construye el encabezado del Momento 3 personalizado con el nombre del recluta si llenó carta. */
  private buildHeader(): void {
    const { width } = this.scale;
    const cx = width / 2;

    const banner = this.add.graphics().setDepth(48);
    banner.fillStyle(0x081322, 0.84);
    banner.fillRoundedRect(cx - 460, 16, 920, 116, 18);
    banner.lineStyle(2.5, 0xd8a33a, 0.92);
    banner.strokeRoundedRect(cx - 460, 16, 920, 116, 18);

    // Pastilla de momento
    const pill = this.add.graphics().setDepth(50);
    pill.fillStyle(0x1b3a59, 0.96);
    pill.fillRoundedRect(cx - 210, 24, 420, 24, 12);
    pill.lineStyle(1.5, 0xffe082, 0.85);
    pill.strokeRoundedRect(cx - 210, 24, 420, 24, 12);

    this.add
      .text(cx, 36, '★  MOMENTO 3 • SELECCIÓN DE PERSONAJE  ★', {
        fontFamily: 'system-ui, -apple-system, Segoe UI, sans-serif',
        fontSize: '12px',
        fontStyle: 'bold',
        color: '#ffe8a3',
      })
      .setOrigin(0.5)
      .setDepth(52);

    this.add
      .text(cx, 74, 'ELIGE A TU PERSONAJE DE MISIÓN', {
        fontFamily: 'system-ui, -apple-system, Segoe UI, sans-serif',
        fontSize: '34px',
        fontStyle: 'bold',
        color: '#ffe082',
        stroke: '#0a1320',
        strokeThickness: 6,
      })
      .setOrigin(0.5)
      .setDepth(52);

    const letter = this.registry.get('christmasLetter') as ChristmasLetterData | null | undefined;
    const subtitle = letter?.name
      ? `¡Carta registrada, ${letter.name}! Elige entre Sargento Bravo o Sargento Victoria.`
      : 'Elige entre Sargento Bravo o Sargento Victoria para iniciar el recorrido.';

    this.add
      .text(cx, 111, subtitle, {
        fontFamily: 'system-ui, -apple-system, Segoe UI, sans-serif',
        fontSize: '15px',
        fontStyle: 'bold',
        color: '#d4ebff',
      })
      .setOrigin(0.5)
      .setDepth(52);
  }

  /** Construye las dos tarjetas interactivas de Sargento Bravo (izquierda) y Sargento Victoria (derecha). */
  private buildCharacterCards(): void {
    const slotX: Record<PlayableCharacterId, number> = {
      bravo: 390,
      victoria: 890,
    };

    for (const id of PLAYABLE_CHARACTER_ORDER) {
      const option = getPlayableCharacterOption(id);
      const spec = CHARACTER_SPECS[id];
      const cx = slotX[id];
      const cy = CARD_CENTER_Y;

      // Halo exterior luminoso visible en la tarjeta seleccionada
      const glow = this.add.graphics().setPosition(cx, cy).setDepth(46);

      // Cuerpo principal de la tarjeta cel-shading
      const cardBg = this.add.graphics().setPosition(cx, cy).setDepth(48);

      // Pastilla superior de estado dentro de la tarjeta
      const statusPillBg = this.add.graphics().setPosition(cx, cy - CARD_HEIGHT / 2 + 26).setDepth(52);
      const statusPillText = this.add
        .text(cx, cy - CARD_HEIGHT / 2 + 26, '', {
          fontFamily: 'system-ui, -apple-system, Segoe UI, sans-serif',
          fontSize: '12px',
          fontStyle: 'bold',
          color: '#101820',
        })
        .setOrigin(0.5)
        .setDepth(53);

      // Plataforma luminosa bajo las botas del personaje
      const stagePad = this.add
        .ellipse(cx, CARD_BOOTS_Y, 174, 30, option.accentColor, 0.24)
        .setDepth(50);

      // Personaje táctico en vivo anclado por la planta de las botas sobre la plataforma
      const initialScale = id === this.selectedCharacter ? SELECTED_CHAR_SCALE : IDLE_CHAR_SCALE;
      const charY = CARD_BOOTS_Y - spec.feetY * initialScale;
      const character = new TacticalCharacter(this, cx, charY, {
        characterId: id,
        facing: 'front',
        gesture: 'idle',
        expression: 'neutral',
        visualMode: 'auto',
      });
      character.setScale(initialScale).setDepth(54);

      // Nombre, rango y frase heroica debajo de las botas (sin solapamiento)
      const nameText = this.add
        .text(cx, 462, option.displayName.toUpperCase(), {
          fontFamily: 'system-ui, -apple-system, Segoe UI, sans-serif',
          fontSize: '25px',
          fontStyle: 'bold',
          color: '#ffffff',
          stroke: '#09121e',
          strokeThickness: 5,
        })
        .setOrigin(0.5)
        .setDepth(54);

      this.add
        .text(cx, 489, option.role, {
          fontFamily: 'system-ui, -apple-system, Segoe UI, sans-serif',
          fontSize: '13px',
          fontStyle: 'bold',
          color: '#9fd0f2',
        })
        .setOrigin(0.5)
        .setDepth(54);

      this.add
        .text(cx, 511, `★ ${option.specialty}`, {
          fontFamily: 'system-ui, -apple-system, Segoe UI, sans-serif',
          fontSize: '12px',
          fontStyle: 'bold',
          color: option.accentHex,
        })
        .setOrigin(0.5)
        .setDepth(54);

      const mottoText = this.add
        .text(cx, 540, option.motto, {
          fontFamily: 'system-ui, -apple-system, Segoe UI, sans-serif',
          fontSize: '12px',
          fontStyle: 'italic',
          color: '#dcebf8',
          align: 'center',
          wordWrap: { width: CARD_WIDTH - 46 },
        })
        .setOrigin(0.5)
        .setDepth(54);

      // Zona interactiva completa de la tarjeta
      const hitZone = this.add
        .zone(cx, cy, CARD_WIDTH, CARD_HEIGHT)
        .setDepth(58)
        .setInteractive({ useHandCursor: true });

      hitZone.on('pointerover', () => {
        if (this.isTransitioning) return;
        this.hoveredCardId = id;
        this.redrawCard(card);
      });

      hitZone.on('pointerout', () => {
        if (this.hoveredCardId === id) {
          this.hoveredCardId = null;
          this.redrawCard(card);
        }
      });

      hitZone.on('pointerdown', () => {
        if (this.isTransitioning) return;
        this.selectCharacter(id);
      });

      const card: CharacterCardView = {
        id,
        option,
        x: cx,
        y: cy,
        bootsY: CARD_BOOTS_Y,
        glow,
        cardBg,
        statusPillBg,
        statusPillText,
        stagePad,
        character,
        nameText,
        mottoText,
        hitZone,
      };

      this.cards.push(card);
      this.cardsById.set(id, card);
    }

    // Insignia central discreta entre ambas tarjetas
    const dividerBadge = this.add.container(640, CARD_CENTER_Y - 12).setDepth(52);
    const badgeCircle = this.add.graphics();
    badgeCircle.fillStyle(0x0c192b, 0.94);
    badgeCircle.fillCircle(0, 0, 26);
    badgeCircle.lineStyle(2.5, 0xd8a33a, 0.92);
    badgeCircle.strokeCircle(0, 0, 26);
    const badgeLabel = this.add
      .text(0, 0, 'O', {
        fontFamily: 'system-ui, -apple-system, Segoe UI, sans-serif',
        fontSize: '18px',
        fontStyle: 'bold',
        color: '#ffe082',
      })
      .setOrigin(0.5);
    dividerBadge.add([badgeCircle, badgeLabel]);
  }

  /** Dibuja el aspecto cel-shading de una tarjeta según selección y hover. */
  private redrawCard(card: CharacterCardView): void {
    const isSelected = card.id === this.selectedCharacter;
    const isHovered = card.id === this.hoveredCardId;
    const hw = CARD_WIDTH / 2;
    const hh = CARD_HEIGHT / 2;

    // Halo exterior animado solo cuando está seleccionada
    card.glow.clear();
    if (isSelected) {
      card.glow.fillStyle(card.option.accentColor, 0.24);
      card.glow.fillRoundedRect(-hw - 10, -hh - 10, CARD_WIDTH + 20, CARD_HEIGHT + 20, 24);
    } else if (isHovered) {
      card.glow.fillStyle(0x8ec5f0, 0.14);
      card.glow.fillRoundedRect(-hw - 6, -hh - 6, CARD_WIDTH + 12, CARD_HEIGHT + 12, 22);
    }

    // Fondo de tarjeta
    const bgFill = isSelected ? 0x102338 : isHovered ? 0x122234 : 0x0b1625;
    const borderColor = isSelected ? 0xffd54f : isHovered ? 0x8ec5f0 : 0x344e69;
    const borderWidth = isSelected ? 4 : 2.5;

    card.cardBg.clear();
    // Sombra de elevación
    card.cardBg.fillStyle(0x040912, 0.6);
    card.cardBg.fillRoundedRect(-hw, -hh + 6, CARD_WIDTH, CARD_HEIGHT, 18);

    // Panel principal
    card.cardBg.fillStyle(bgFill, isSelected ? 0.96 : 0.88);
    card.cardBg.fillRoundedRect(-hw, -hh, CARD_WIDTH, CARD_HEIGHT, 18);

    // Foco ambiental detrás del personaje en la zona de escenario
    card.cardBg.fillStyle(card.option.accentColor, isSelected ? 0.14 : 0.05);
    card.cardBg.fillCircle(0, -42, 112);

    // Banda superior suave de brillo cel-shading
    card.cardBg.fillStyle(0xffffff, isSelected ? 0.08 : 0.04);
    card.cardBg.fillRoundedRect(-hw + 8, -hh + 6, CARD_WIDTH - 16, 42, 14);

    // Separador sutil entre personaje y ficha informativa
    const dividerLocalY = 442 - card.y;
    card.cardBg.lineStyle(2, isSelected ? card.option.accentColor : 0x2c455e, isSelected ? 0.85 : 0.65);
    card.cardBg.lineBetween(-hw + 24, dividerLocalY, hw - 24, dividerLocalY);

    // Contorno principal de la tarjeta
    card.cardBg.lineStyle(borderWidth, borderColor, 1);
    card.cardBg.strokeRoundedRect(-hw, -hh, CARD_WIDTH, CARD_HEIGHT, 18);

    // Pastilla superior de estado
    const pillW = isSelected ? 210 : 196;
    const pillH = 26;
    card.statusPillBg.clear();
    card.statusPillBg.fillStyle(isSelected ? 0xffd54f : 0x1a2e44, 0.98);
    card.statusPillBg.fillRoundedRect(-pillW / 2, -pillH / 2, pillW, pillH, 13);
    card.statusPillBg.lineStyle(1.5, isSelected ? 0xfff5c2 : 0x4c6f91, 1);
    card.statusPillBg.strokeRoundedRect(-pillW / 2, -pillH / 2, pillW, pillH, 13);

    card.statusPillText
      .setText(isSelected ? '★  SELECCIONADO  ★' : 'CLIC PARA ELEGIR')
      .setColor(isSelected ? '#101820' : '#b8d4ec');

    // Plataforma bajo las botas y énfasis tipográfico
    card.stagePad.setFillStyle(card.option.accentColor, isSelected ? 0.34 : 0.12);
    card.stagePad.setScale(isSelected ? 1.06 : 0.92);
    card.nameText.setColor(isSelected ? card.option.accentHex : '#d9e8f5');
    card.mottoText.setAlpha(isSelected ? 1 : 0.72);
  }

  /** Construye la barra inferior con el botón principal de confirmación y regreso a la carta. */
  private buildFooterControls(): void {
    const { width, height } = this.scale;
    const cx = width / 2;
    const btnY = 638;
    const btnW = 436;
    const btnH = 58;

    const footerShade = this.add.graphics().setDepth(48);
    footerShade.fillStyle(0x07111e, 0.84);
    footerShade.fillRect(0, 586, width, height - 586);
    footerShade.lineStyle(2, 0xd8a33a, 0.72);
    footerShade.lineBetween(0, 586, width, 586);

    // Botón secundario para regresar a la escena previa (Carta o Panel de Minijuegos según origen)
    const backLabel =
      this.backScene === SCENE_KEYS.MINIGAME_PANEL ? '← Panel Minijuegos' : '← Volver a la carta';
    new TacticalButton(this, 122, btnY, {
      label: backLabel,
      width: 186,
      height: 42,
      accentColor: 0x3b6e8c,
      active: false,
      fontSize: '13px',
      onClick: () => this.returnToLetterCreator(),
    }).setDepth(56);

    // Halo pulsante detrás del botón de confirmación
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
        fontSize: '21px',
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

    // Guía de controles de teclado para kiosco de escritorio
    this.add
      .text(cx, 694, 'Haz clic o usa [←] / [→] (o [1] / [2]) para elegir  •  Pulsa [ENTER] o [ESPACIO] para continuar', {
        fontFamily: 'system-ui, -apple-system, Segoe UI, sans-serif',
        fontSize: '13px',
        fontStyle: 'bold',
        color: '#c4def5',
      })
      .setOrigin(0.5)
      .setDepth(54);
  }

  /** Dibuja el botón principal de confirmar personaje en estilo cel-shading. */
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

  /** Registra atajos de teclado para elegir entre Bravo y Victoria y confirmar. */
  private bindKeyboardShortcuts(): void {
    const kb = this.input.keyboard;
    if (!kb) return;

    kb.on('keydown-LEFT', () => this.selectCharacter('bravo'));
    kb.on('keydown-A', () => this.selectCharacter('bravo'));
    kb.on('keydown-ONE', () => this.selectCharacter('bravo'));

    kb.on('keydown-RIGHT', () => this.selectCharacter('victoria'));
    kb.on('keydown-D', () => this.selectCharacter('victoria'));
    kb.on('keydown-TWO', () => this.selectCharacter('victoria'));

    kb.on('keydown-TAB', (evt: KeyboardEvent) => {
      evt.preventDefault();
      this.selectCharacter(togglePlayableCharacter(this.selectedCharacter));
    });

    kb.on('keydown-ENTER', () => this.confirmSelection());
    kb.on('keydown-SPACE', () => this.confirmSelection());
  }

  /** Selecciona a Sargento Bravo o Sargento Victoria y actualiza poses y estado visual. */
  private selectCharacter(id: PlayableCharacterId): void {
    if (this.isTransitioning) return;
    const changed = this.selectedCharacter !== id;
    this.selectedCharacter = id;
    this.registry.set('selectedCharacter', id);
    this.applySelectionState(changed);
  }

  /** Sincroniza tarjetas, poses de personajes y etiqueta del botón confirmar. */
  private applySelectionState(animate: boolean): void {
    for (const card of this.cards) {
      const isSelected = card.id === this.selectedCharacter;
      const spec = CHARACTER_SPECS[card.id];
      const targetScale = isSelected ? SELECTED_CHAR_SCALE : IDLE_CHAR_SCALE;
      const targetY = card.bootsY - spec.feetY * targetScale;

      this.redrawCard(card);

      card.character.setGesture(isSelected ? card.option.selectedGesture : 'idle');
      card.character.setExpression(isSelected ? 'happy' : 'neutral');

      this.tweens.killTweensOf(card.character);
      if (animate) {
        this.tweens.add({
          targets: card.character,
          scale: targetScale,
          y: targetY,
          alpha: isSelected ? 1 : 0.84,
          duration: 210,
          ease: 'Back.easeOut',
        });
      } else {
        card.character.setScale(targetScale);
        card.character.setY(targetY);
        card.character.setAlpha(isSelected ? 1 : 0.84);
      }
    }

    const activeOption = getPlayableCharacterOption(this.selectedCharacter);
    this.confirmLabel.setText(`▶  CONTINUAR CON ${activeOption.shortLabel} →`);
  }

  /** Confirma el personaje elegido y abre el selector de vehículo solo si el juego usa auto. */
  private confirmSelection(): void {
    if (this.isTransitioning) return;
    this.isTransitioning = true;

    this.registry.set('selectedCharacter', this.selectedCharacter);

    // Reacción de aprobación del personaje elegido antes de la transición
    const chosenCard = this.cardsById.get(this.selectedCharacter);
    if (chosenCard) {
      chosenCard.character.setGesture('thumbsup');
      chosenCard.character.setExpression('happy');
      this.tweens.add({
        targets: chosenCard.character,
        scale: SELECTED_CHAR_SCALE * 1.06,
        duration: 160,
        yoyo: true,
        ease: 'Quad.easeOut',
      });
    }

    const nextSceneKey = resolveSceneWithVehicleGate({
      requiresVehicle: this.requiresVehicle,
      targetScene: this.targetScene,
    });
    const nextSceneData: VehicleSelectSceneData | undefined =
      nextSceneKey === SCENE_KEYS.VEHICLE_SELECT
        ? {
            nextScene: this.targetScene,
            backScene: SCENE_KEYS.CHARACTER_SELECT,
            missionTitle: this.missionTitle,
            requiresVehicle: true,
          }
        : undefined;

    this.time.delayedCall(340, () => {
      this.cameras.main.fadeOut(300, 6, 10, 18);
      this.cameras.main.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, () => {
        this.scene.start(nextSceneKey, nextSceneData);
      });
    });
  }

  /** Regresa a la escena previa (Carta Navideña en modo historia o Panel de Minijuegos). */
  private returnToLetterCreator(): void {
    if (this.isTransitioning) return;
    this.isTransitioning = true;

    this.cameras.main.fadeOut(260, 6, 10, 18);
    this.cameras.main.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, () => {
      this.scene.start(this.backScene);
    });
  }

  public update(time: number, delta: number): void {
    this.worldMap.update(delta, 0);
    for (const card of this.cards) {
      card.character.updateCharacter(time, delta);
    }
  }
}
