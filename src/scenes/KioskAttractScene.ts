// KioskAttractScene: Protector de pantalla para modo kiosco con personajes animados y botón de arrancar

import Phaser from 'phaser';
import { CHARACTER_SPECS } from '@/config/characters';
import { WEATHER_ORDER, WEATHER_PALETTES, interpolateWeather, type WeatherPalette } from '@/config/weather';
import { TacticalCharacter } from '@/entities/TacticalCharacter';
import { DEFAULT_PLAYABLE_CHARACTER } from '@/rules/characterSelection';
import {
  STORY_DISTANCE_MAX_METERS,
  STORY_DISTANCE_MIN_METERS,
  STORY_DISTANCE_PRESETS,
  clearSavedStoryDistanceMeters,
  formatDistanceMeters,
  getDefaultStoryDistanceMeters,
  parseStoryDistanceInput,
  resolveStoryTargetDistanceMeters,
  saveStoryDistanceMeters,
} from '@/rules/patrolGameplay';
import {
  ATLAS_KEYS,
  SCENE_KEYS,
  type CharacterExpression,
  type CharacterGesture,
  type CharacterId,
} from '@/types/game';
import { TacticalButton } from '@/ui/TacticalButton';
import { WinterWorldMap } from '@/world/WinterWorldMap';

/** Estado y metadatos de cada personaje mostrado en el protector de pantalla. */
interface CastEntry {
  id: CharacterId;
  character: TacticalCharacter;
  homeX: number;
  homeY: number;
  plate: Phaser.GameObjects.Container;
  clickZone: Phaser.GameObjects.Zone;
}

/** Paso individual de la coreografía automática en bucle del protector de pantalla. */
interface ChoreographyStep {
  actor: CharacterId | 'all';
  gesture: CharacterGesture;
  expression: CharacterExpression;
  line: string;
  walkOffsetX?: number;
}

/** Frases rotativas del subtítulo superior para atraer a los visitantes del kiosco. */
const ATTRACT_SUBTITLES: string[] = [
  '¡Victoria, Bravo y Comandante Santa te esperan para la misión!',
  'Prepara tu carta navideña, elige tu vehículo y únete al convoy',
  'Presiona ARRANCAR para comenzar tu turno en el kiosco',
];

/** Secuencia en bucle que mantiene vivos a los personajes durante el modo espera. */
const CHOREOGRAPHY_STEPS: ChoreographyStep[] = [
  {
    actor: 'santa',
    gesture: 'thumbsup',
    expression: 'happy',
    line: '¡Jo, jo, jo! ¡La misión navideña te espera!',
  },
  {
    actor: 'victoria',
    gesture: 'tablet',
    expression: 'talk',
    line: '¡Convoy listo! Revisa tu ruta y despega.',
    walkOffsetX: 34,
  },
  {
    actor: 'bravo',
    gesture: 'salute',
    expression: 'alert',
    line: '¡Patrulla invernal lista! ¿Arrancamos?',
    walkOffsetX: -34,
  },
  {
    actor: 'all',
    gesture: 'salute',
    expression: 'happy',
    line: '¡Pulsa ARRANCAR para iniciar el Plan Navidad-III-E!',
  },
];

/**
 * Escena protector de pantalla (Attract Mode) pensada para kioscos.
 * Muestra el cuartel invernal con transición climática suave, nieve continua,
 * los 3 personajes principales con coreografía viva y un botón prominente de ARRANCAR.
 */
export class KioskAttractScene extends Phaser.Scene {
  private worldMap!: WinterWorldMap;
  private snowEmitter!: Phaser.GameObjects.Particles.ParticleEmitter;

  // Personajes en escena
  private cast: CastEntry[] = [];
  private castById = new Map<CharacterId, CastEntry>();

  // Elementos de interfaz del protector
  private subtitleText!: Phaser.GameObjects.Text;
  private speechBubble!: Phaser.GameObjects.Container;
  private speechBg!: Phaser.GameObjects.Graphics;
  private speechText!: Phaser.GameObjects.Text;
  private startBtnContainer!: Phaser.GameObjects.Container;
  private startBtnGlow!: Phaser.GameObjects.Graphics;
  private startBtnBg!: Phaser.GameObjects.Graphics;
  private startBtnHovered = false;
  private distanceConfigBtn!: TacticalButton;
  private distanceModalOverlay?: Phaser.GameObjects.Container;
  private distanceModalDom?: Phaser.GameObjects.DOMElement;
  private storyDistanceMeters = getDefaultStoryDistanceMeters();
  private isDistanceConfigOpen = false;

  // Relojes y control de flujo
  /** Inicia en Noche Navideña (2.0) para resaltar faroles, fogata y luces del cuartel. */
  private cycleProgress = 2.0;
  private subtitleIndex = 0;
  private choreoIndex = 0;
  private isTransitioning = false;

  constructor() {
    super(SCENE_KEYS.KIOSK_ATTRACT);
  }

  public create(): void {
    this.isTransitioning = false;
    this.startBtnHovered = false;
    this.isDistanceConfigOpen = false;
    this.distanceModalOverlay = undefined;
    this.distanceModalDom = undefined;
    this.storyDistanceMeters = resolveStoryTargetDistanceMeters({
      registryDistance: this.registry.get('storyTargetDistanceMeters'),
    });
    this.registry.set('storyTargetDistanceMeters', this.storyDistanceMeters);
    this.cycleProgress = 2.0;
    this.subtitleIndex = 0;
    this.choreoIndex = 0;
    this.cast = [];
    this.castById.clear();

    this.cameras.main.setBackgroundColor('#091326');
    this.cameras.main.fadeIn(360, 9, 19, 38);

    this.buildBackdrop();
    this.buildHeader();
    this.buildCharacters();
    this.buildSpeechBubble();
    this.buildStartButton();
    this.bindKeyboardShortcuts();
    this.startAttractLoops();
    this.updateWeatherCycle(0);

    // Limpia el modal DOM si la escena se detiene o reinicia
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.closeDistanceConfigModal();
    });
  }

  /** Construye el escenario invernal completo del Cuartel Base Militar y partículas de nieve. */
  private buildBackdrop(): void {
    const { width } = this.scale;
    this.worldMap = new WinterWorldMap(this, 'kiosk-attract');

    // Nieve invernal continua y ligera a 60 FPS
    this.snowEmitter = this.add
      .particles(0, 0, ATLAS_KEYS.ENTITIES, {
        frame: 'fx_snowflake',
        x: { min: -40, max: width + 40 },
        y: -16,
        lifespan: 7800,
        speedY: { min: 26, max: 58 },
        speedX: { min: -24, max: 14 },
        scale: { start: 0.3, end: 0.1 },
        alpha: { start: 0.78, end: 0.12 },
        frequency: 95,
        quantity: 1,
      })
      .setDepth(42);
  }

  /** Construye el encabezado emblemático del kiosco con título y subtítulo rotativo. */
  private buildHeader(): void {
    const { width } = this.scale;
    const cx = width / 2;

    // Banda superior translúcida para asegurar legibilidad en Día, Tarde y Noche
    const topBanner = this.add.graphics().setDepth(48);
    topBanner.fillStyle(0x081322, 0.76);
    topBanner.fillRoundedRect(cx - 450, 18, 900, 126, 18);
    topBanner.lineStyle(2.5, 0xd8a33a, 0.92);
    topBanner.strokeRoundedRect(cx - 450, 18, 900, 126, 18);

    // Pastilla superior de modo kiosco
    const badge = this.add.graphics().setDepth(50);
    badge.fillStyle(0x1b3a59, 0.96);
    badge.fillRoundedRect(cx - 178, 28, 356, 26, 13);
    badge.lineStyle(1.5, 0xffe082, 0.85);
    badge.strokeRoundedRect(cx - 178, 28, 356, 26, 13);

    this.add
      .text(cx, 41, '★  MODO KIOSCO • CUARTEL NAVIDEÑO  ★', {
        fontFamily: 'system-ui, -apple-system, Segoe UI, sans-serif',
        fontSize: '12px',
        fontStyle: 'bold',
        color: '#ffe8a3',
      })
      .setOrigin(0.5)
      .setDepth(52);

    // Título principal del proyecto
    this.add
      .text(cx, 82, 'OPERACIÓN PLAN NAVIDAD-III-E', {
        fontFamily: 'system-ui, -apple-system, Segoe UI, sans-serif',
        fontSize: '40px',
        fontStyle: 'bold',
        color: '#ffe082',
        stroke: '#0a1320',
        strokeThickness: 6,
      })
      .setOrigin(0.5)
      .setDepth(52);

    // Subtítulo dinámico con rotación suave
    this.subtitleText = this.add
      .text(cx, 122, ATTRACT_SUBTITLES[0], {
        fontFamily: 'system-ui, -apple-system, Segoe UI, sans-serif',
        fontSize: '16px',
        fontStyle: 'bold',
        color: '#d4ebff',
      })
      .setOrigin(0.5)
      .setDepth(52);
  }

  /** Instancia a Victoria, Comandante Santa y Bravo en primer plano con placas interactivas. */
  private buildCharacters(): void {
    const lineup: Array<{ id: CharacterId; x: number; y: number; scale: number; depth: number }> = [
      { id: 'victoria', x: 290, y: 444, scale: 0.62, depth: 29 },
      { id: 'santa', x: 640, y: 434, scale: 0.68, depth: 31 },
      { id: 'bravo', x: 990, y: 444, scale: 0.62, depth: 29 },
    ];

    for (const slot of lineup) {
      const spec = CHARACTER_SPECS[slot.id];
      const char = new TacticalCharacter(this, slot.x, slot.y, {
        characterId: slot.id,
        facing: 'front',
        gesture: 'idle',
        expression: 'neutral',
        visualMode: 'auto',
        moveSpeed: 120,
      });
      char.setScale(slot.scale);
      char.setDepth(slot.depth);

      // Placa compacta con nombre debajo de las botas del personaje
      const plateY = slot.y + spec.feetY * slot.scale + 22;
      const plate = this.createNamePlate(slot.x, plateY, spec.displayName.toUpperCase(), slot.id === 'santa');
      plate.setDepth(45);

      // Zona interactiva sobre el personaje para saludar si un visitante hace clic en él
      const clickZone = this.add
        .zone(slot.x, slot.y + 10, 165, 250)
        .setDepth(46)
        .setInteractive({ useHandCursor: true });

      clickZone.on('pointerdown', () => {
        this.triggerCharacterGreeting(slot.id);
      });

      const entry: CastEntry = {
        id: slot.id,
        character: char,
        homeX: slot.x,
        homeY: slot.y,
        plate,
        clickZone,
      };
      this.cast.push(entry);
      this.castById.set(slot.id, entry);
    }
  }

  /** Crea una placa limpia con el nombre del personaje bajo sus pies. */
  private createNamePlate(x: number, y: number, label: string, highlight: boolean): Phaser.GameObjects.Container {
    const container = this.add.container(x, y);
    const w = highlight ? 218 : 196;
    const h = 28;
    const bg = this.add.graphics();
    bg.fillStyle(0x0b1626, 0.86);
    bg.fillRoundedRect(-w / 2, -h / 2, w, h, 10);
    bg.lineStyle(2, highlight ? 0xffd54f : 0x5d8eb8, 0.95);
    bg.strokeRoundedRect(-w / 2, -h / 2, w, h, 10);

    const text = this.add
      .text(0, 0, label, {
        fontFamily: 'system-ui, -apple-system, Segoe UI, sans-serif',
        fontSize: '12px',
        fontStyle: 'bold',
        color: highlight ? '#ffe380' : '#e1f0fc',
      })
      .setOrigin(0.5);

    container.add([bg, text]);
    return container;
  }

  /** Crea el globo de diálogo compartido que acompaña al personaje activo en la coreografía. */
  private buildSpeechBubble(): void {
    this.speechBubble = this.add.container(640, 220).setDepth(52).setAlpha(0);
    this.speechBg = this.add.graphics();
    this.speechText = this.add
      .text(0, -4, '', {
        fontFamily: 'system-ui, -apple-system, Segoe UI, sans-serif',
        fontSize: '15px',
        fontStyle: 'bold',
        color: '#102033',
        align: 'center',
      })
      .setOrigin(0.5);

    this.speechBubble.add([this.speechBg, this.speechText]);
  }

  /** Muestra el globo de diálogo sobre un personaje (o centrado si hablan los tres). */
  private showSpeech(target: CharacterId | 'all', message: string): void {
    const entry = target === 'all' ? undefined : this.castById.get(target);
    const bubbleX = entry ? Phaser.Math.Clamp(entry.character.x, 220, 1060) : 640;
    const bubbleY = target === 'all' ? 204 : entry ? entry.homeY - 168 : 268;

    this.speechText.setText(message);
    const padX = 22;
    const padY = 12;
    const boxW = Math.max(220, this.speechText.width + padX * 2);
    const boxH = this.speechText.height + padY * 2;

    this.speechBg.clear();
    // Sombra sutil del globo
    this.speechBg.fillStyle(0x07101c, 0.35);
    this.speechBg.fillRoundedRect(-boxW / 2, -boxH / 2 + 4, boxW, boxH, 14);
    // Cuerpo claro de alta legibilidad
    this.speechBg.fillStyle(0xf6fbff, 0.97);
    this.speechBg.fillRoundedRect(-boxW / 2, -boxH / 2, boxW, boxH, 14);
    this.speechBg.lineStyle(2.5, 0xd8a33a, 1);
    this.speechBg.strokeRoundedRect(-boxW / 2, -boxH / 2, boxW, boxH, 14);

    // Puntero inferior hacia el personaje cuando habla uno en particular
    if (target !== 'all') {
      this.speechBg.fillStyle(0xf6fbff, 0.97);
      this.speechBg.fillTriangle(-10, boxH / 2 - 2, 10, boxH / 2 - 2, 0, boxH / 2 + 12);
      this.speechBg.lineStyle(2.5, 0xd8a33a, 1);
      this.speechBg.lineBetween(-10, boxH / 2, 0, boxH / 2 + 12);
      this.speechBg.lineBetween(10, boxH / 2, 0, boxH / 2 + 12);
    }

    this.speechText.setPosition(0, 0);
    this.speechBubble.setPosition(bubbleX, bubbleY + 8);

    this.tweens.killTweensOf(this.speechBubble);
    this.speechBubble.setAlpha(0);
    this.tweens.add({
      targets: this.speechBubble,
      alpha: 1,
      y: bubbleY,
      duration: 240,
      ease: 'Back.easeOut',
    });
  }

  /** Construye el botón principal de ARRANCAR con halo pulsante llamativo para kiosco. */
  private buildStartButton(): void {
    const { width, height } = this.scale;
    const cx = width / 2;
    const btnY = 636;
    const btnW = 356;
    const btnH = 66;

    // Franja inferior translúcida que enmarca el botón principal
    const footerShade = this.add.graphics().setDepth(48);
    footerShade.fillStyle(0x07111e, 0.72);
    footerShade.fillRect(0, 586, width, height - 586);
    footerShade.lineStyle(2, 0xd8a33a, 0.65);
    footerShade.lineBetween(0, 586, width, 586);

    // Halo exterior pulsante detrás del botón
    this.startBtnGlow = this.add.graphics().setPosition(cx, btnY).setDepth(52);
    this.startBtnGlow.fillStyle(0xffd54f, 0.28);
    this.startBtnGlow.fillRoundedRect(-(btnW + 22) / 2, -(btnH + 20) / 2, btnW + 22, btnH + 20, 22);

    this.tweens.add({
      targets: this.startBtnGlow,
      scaleX: 1.07,
      scaleY: 1.14,
      alpha: { from: 0.9, to: 0.25 },
      duration: 1150,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    });

    // Contenedor interactivo del botón ARRANCAR
    this.startBtnContainer = this.add.container(cx, btnY).setDepth(56);
    this.startBtnBg = this.add.graphics();

    const label = this.add
      .text(0, -1, '▶   ARRANCAR', {
        fontFamily: 'system-ui, -apple-system, Segoe UI, sans-serif',
        fontSize: '28px',
        fontStyle: 'bold',
        color: '#ffffff',
        stroke: '#0d2617',
        strokeThickness: 5,
      })
      .setOrigin(0.5);

    this.startBtnContainer.add([this.startBtnBg, label]);
    this.startBtnContainer.setSize(btnW, btnH);
    this.startBtnContainer.setInteractive({ useHandCursor: true });

    this.redrawStartButton(btnW, btnH);

    // Pulso suave de llamada a la acción en reposo
    const idlePulse = this.tweens.add({
      targets: this.startBtnContainer,
      scaleX: 1.025,
      scaleY: 1.025,
      duration: 1150,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    });

    this.startBtnContainer.on('pointerover', () => {
      this.startBtnHovered = true;
      idlePulse.pause();
      this.startBtnContainer.setScale(1.04);
      this.redrawStartButton(btnW, btnH);
    });

    this.startBtnContainer.on('pointerout', () => {
      this.startBtnHovered = false;
      this.startBtnContainer.setScale(1);
      idlePulse.resume();
      this.redrawStartButton(btnW, btnH);
    });

    this.startBtnContainer.on('pointerdown', () => {
      this.startBtnContainer.setScale(0.96);
    });

    this.startBtnContainer.on('pointerup', () => {
      this.startBtnContainer.setScale(1);
      this.startExperience();
    });

    // Botón para configurar la distancia a recorrer del Modo Historia
    this.distanceConfigBtn = new TacticalButton(this, 154, btnY, {
      label: this.getDistanceButtonLabel(),
      width: 244,
      height: 48,
      accentColor: 0x5c9ce6,
      onClick: () => this.openDistanceConfigModal(),
    }).setDepth(56);

    // Botón directo al Panel de Minijuegos (Modo Minijuego con 3 vidas y ranking)
    new TacticalButton(this, width - 154, btnY, {
      label: '★ Panel de Minijuegos [M]',
      width: 244,
      height: 48,
      accentColor: 0xf2c14e,
      onClick: () => this.openMinigamePanel(),
    }).setDepth(56);

    // Indicador de teclado debajo del botón
    this.add
      .text(
        cx,
        694,
        'Toca ARRANCAR [ESPACIO / ENTER] (Historia)  •  [D] Distancia Historia  •  [M] Panel de Minijuegos (Ranking)',
        {
          fontFamily: 'system-ui, -apple-system, Segoe UI, sans-serif',
          fontSize: '13px',
          fontStyle: 'bold',
          color: '#c4def5',
        }
      )
      .setOrigin(0.5)
      .setDepth(54);
  }

  /** Construye la etiqueta actual del botón de distancia objetivo para el Modo Historia. */
  private getDistanceButtonLabel(): string {
    return `⚙ Meta: ${formatDistanceMeters(this.storyDistanceMeters)} [D]`;
  }

  /** Abre el modal táctico para configurar la distancia a recorrer en Modo Historia. */
  private openDistanceConfigModal(): void {
    if (this.isTransitioning || this.isDistanceConfigOpen) return;
    this.isDistanceConfigOpen = true;

    const { width, height } = this.scale;
    const cx = width / 2;
    const cy = height / 2;
    const defaultDistance = getDefaultStoryDistanceMeters();

    // Capa oscurecida que bloquea interacción con la escena detrás del modal
    const overlay = this.add.container(0, 0).setDepth(90);
    const backdrop = this.add
      .rectangle(cx, cy, width, height, 0x06101d, 0.78)
      .setInteractive();
    // Solo cierra al hacer clic/toque real sobre el lienzo fuera del modal DOM
    let backdropPressedOnCanvas = false;
    backdrop.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      backdropPressedOnCanvas = pointer.event?.target === this.game.canvas;
    });
    backdrop.on('pointerup', (pointer: Phaser.Input.Pointer) => {
      const endedOnCanvas = pointer.event?.target === this.game.canvas;
      if (backdropPressedOnCanvas && endedOnCanvas) {
        this.closeDistanceConfigModal();
      }
      backdropPressedOnCanvas = false;
    });
    overlay.add(backdrop);
    this.distanceModalOverlay = overlay;

    const presetsHtml = STORY_DISTANCE_PRESETS.map((meters) => {
      const isSelected = meters === this.storyDistanceMeters;
      const bg = isSelected ? '#f2c14e' : '#142a44';
      const fg = isSelected ? '#0d1b2c' : '#e6f3ff';
      const border = isSelected ? '#fff2b2' : '#4a76a1';
      return `<button type="button" data-preset="${meters}"
        style="padding:9px 10px;border-radius:10px;border:2px solid ${border};background:${bg};color:${fg};font-size:14px;font-weight:800;cursor:pointer;">
        ${formatDistanceMeters(meters)}
      </button>`;
    }).join('');

    const html = `
      <div style="width:540px;background:rgba(13,28,46,0.98);border:3px solid #f2c14e;border-radius:18px;padding:20px 22px;box-sizing:border-box;font-family:system-ui,-apple-system,Segoe UI,sans-serif;color:#eef7ff;box-shadow:0 22px 54px rgba(0,0,0,0.65);">
        <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:8px;">
          <span style="font-size:19px;font-weight:900;color:#ffe082;letter-spacing:0.02em;">⚙ DISTANCIA DEL MODO HISTORIA</span>
          <button id="story-dist-close" type="button"
            style="width:32px;height:32px;border-radius:8px;border:1.5px solid #4a76a1;background:#12263e;color:#cfe6fb;font-size:16px;font-weight:800;cursor:pointer;">
            ✕
          </button>
        </div>
        <p style="font-size:13px;color:#b8d7f2;line-height:1.4;margin-bottom:14px;">
          Ajusta cuántos metros debe recorrer el convoy hasta llegar al Cuartel del Polo Norte con Comandante Santa.
          Rango permitido: <strong>${formatDistanceMeters(STORY_DISTANCE_MIN_METERS)}</strong> a <strong>${formatDistanceMeters(STORY_DISTANCE_MAX_METERS)}</strong>.
        </p>

        <div style="font-size:12px;font-weight:800;color:#93c5ee;text-transform:uppercase;letter-spacing:0.06em;margin-bottom:8px;">
          Distancias rápidas
        </div>
        <div id="story-dist-presets" style="display:grid;grid-template-columns:repeat(3,1fr);gap:8px;margin-bottom:16px;">
          ${presetsHtml}
        </div>

        <label for="story-dist-input" style="display:block;font-size:12px;font-weight:800;color:#93c5ee;text-transform:uppercase;letter-spacing:0.06em;margin-bottom:6px;">
          Distancia personalizada (metros)
        </label>
        <div style="display:flex;gap:10px;align-items:center;margin-bottom:8px;">
          <input id="story-dist-input" type="number" min="${STORY_DISTANCE_MIN_METERS}" max="${STORY_DISTANCE_MAX_METERS}" step="1" value="${this.storyDistanceMeters}"
            style="flex:1;padding:10px 12px;border-radius:10px;border:2px solid #5c9ce6;background:#091728;color:#ffffff;font-size:17px;font-weight:800;outline:none;user-select:text;-webkit-user-select:text;" />
          <span style="font-size:15px;font-weight:800;color:#ffe082;">metros</span>
        </div>

        <div id="story-dist-feedback" style="font-size:12px;font-weight:700;min-height:18px;color:#95f2c0;margin-bottom:14px;">
          Meta actual: ${formatDistanceMeters(this.storyDistanceMeters)}
        </div>

        <div style="display:flex;gap:10px;justify-content:flex-end;">
          <button id="story-dist-reset" type="button"
            style="padding:10px 14px;border-radius:10px;border:2px solid #4a76a1;background:#132840;color:#d6ebff;font-size:13px;font-weight:800;cursor:pointer;">
            Restaurar (${formatDistanceMeters(defaultDistance)})
          </button>
          <button id="story-dist-cancel" type="button"
            style="padding:10px 14px;border-radius:10px;border:2px solid #586c82;background:#1a2736;color:#d6e3f0;font-size:13px;font-weight:800;cursor:pointer;">
            Cancelar
          </button>
          <button id="story-dist-save" type="button"
            style="padding:10px 18px;border-radius:10px;border:2px solid #ffe8a3;background:#229954;color:#ffffff;font-size:14px;font-weight:900;cursor:pointer;">
            ✓ Guardar
          </button>
        </div>
      </div>
    `;

    const dom = this.add.dom(cx, cy).createFromHTML(html).setDepth(96);
    this.distanceModalDom = dom;

    const root = dom.node as HTMLElement;
    // Aísla eventos de ratón, toque y teclado del modal para que Phaser no dispare el backdrop
    const stopModalEvent = (evt: Event): void => {
      evt.stopPropagation();
    };
    for (const eventName of [
      'mousedown',
      'mouseup',
      'pointerdown',
      'pointerup',
      'touchstart',
      'touchend',
      'click',
      'keyup',
    ] as const) {
      root.addEventListener(eventName, stopModalEvent);
    }
    root.addEventListener('keydown', (evt) => {
      evt.stopPropagation();
      if (evt.key === 'Escape') {
        evt.preventDefault();
        this.closeDistanceConfigModal();
      }
    });

    const input = root.querySelector<HTMLInputElement>('#story-dist-input');
    const feedback = root.querySelector<HTMLElement>('#story-dist-feedback');
    const saveBtn = root.querySelector<HTMLButtonElement>('#story-dist-save');
    const resetBtn = root.querySelector<HTMLButtonElement>('#story-dist-reset');
    const cancelBtn = root.querySelector<HTMLButtonElement>('#story-dist-cancel');
    const closeBtn = root.querySelector<HTMLButtonElement>('#story-dist-close');
    const presetButtons = Array.from(root.querySelectorAll<HTMLButtonElement>('[data-preset]'));

    const highlightPresets = (activeValue: number | null): void => {
      for (const btn of presetButtons) {
        const val = Number(btn.dataset.preset);
        const isSelected = activeValue === val;
        btn.style.background = isSelected ? '#f2c14e' : '#142a44';
        btn.style.color = isSelected ? '#0d1b2c' : '#e6f3ff';
        btn.style.borderColor = isSelected ? '#fff2b2' : '#4a76a1';
      }
    };

    const applyAndClose = (meters: number, persistAsOverride = true): void => {
      const normalized = persistAsOverride
        ? saveStoryDistanceMeters(meters)
        : (clearSavedStoryDistanceMeters(), getDefaultStoryDistanceMeters());
      this.storyDistanceMeters = normalized;
      this.registry.set('storyTargetDistanceMeters', normalized);
      this.distanceConfigBtn.setLabel(this.getDistanceButtonLabel());
      this.closeDistanceConfigModal();
    };

    const handleSave = (): void => {
      if (!input || !feedback) return;
      const rawNum = Number(input.value.trim().replace(/[,\s_]/g, ''));
      if (!Number.isFinite(rawNum) || rawNum < STORY_DISTANCE_MIN_METERS || rawNum > STORY_DISTANCE_MAX_METERS) {
        feedback.style.color = '#ff8a95';
        feedback.textContent = `Ingresa un valor entre ${formatDistanceMeters(STORY_DISTANCE_MIN_METERS)} y ${formatDistanceMeters(STORY_DISTANCE_MAX_METERS)}.`;
        input.focus();
        return;
      }
      const parsed = parseStoryDistanceInput(rawNum);
      if (parsed === null) return;
      applyAndClose(parsed, true);
    };

    for (const btn of presetButtons) {
      btn.addEventListener('click', () => {
        const val = Number(btn.dataset.preset);
        if (!input || !feedback || !Number.isFinite(val)) return;
        input.value = String(val);
        highlightPresets(val);
        feedback.style.color = '#95f2c0';
        feedback.textContent = `Seleccionado: ${formatDistanceMeters(val)} (pulsa Guardar para aplicar)`;
      });
    }

    if (input) {
      input.addEventListener('input', () => {
        const rawNum = Number(input.value.trim().replace(/[,\s_]/g, ''));
        const inRange =
          Number.isFinite(rawNum) &&
          rawNum >= STORY_DISTANCE_MIN_METERS &&
          rawNum <= STORY_DISTANCE_MAX_METERS;
        const exactVal = inRange ? Math.round(rawNum) : null;
        highlightPresets(exactVal);
        if (feedback) {
          if (exactVal !== null) {
            feedback.style.color = '#95f2c0';
            feedback.textContent = `Nueva meta: ${formatDistanceMeters(exactVal)}`;
          } else {
            feedback.style.color = '#ff8a95';
            feedback.textContent = `Rango válido: ${formatDistanceMeters(STORY_DISTANCE_MIN_METERS)} a ${formatDistanceMeters(STORY_DISTANCE_MAX_METERS)}.`;
          }
        }
      });
      input.addEventListener('keydown', (evt) => {
        evt.stopPropagation();
        if (evt.key === 'Enter') {
          evt.preventDefault();
          handleSave();
        } else if (evt.key === 'Escape') {
          evt.preventDefault();
          this.closeDistanceConfigModal();
        }
      });
      input.addEventListener('keyup', (evt) => evt.stopPropagation());
      window.requestAnimationFrame(() => {
        if (!this.isDistanceConfigOpen) return;
        input.focus();
        input.select();
      });
    }

    saveBtn?.addEventListener('click', handleSave);
    resetBtn?.addEventListener('click', () => applyAndClose(defaultDistance, false));
    cancelBtn?.addEventListener('click', () => this.closeDistanceConfigModal());
    closeBtn?.addEventListener('click', () => this.closeDistanceConfigModal());
  }

  /** Cierra y limpia el modal de configuración de distancia del Modo Historia. */
  private closeDistanceConfigModal(): void {
    this.isDistanceConfigOpen = false;
    this.distanceModalDom?.destroy();
    this.distanceModalDom = undefined;
    this.distanceModalOverlay?.destroy();
    this.distanceModalOverlay = undefined;
  }

  /** Dibuja el estilo cel-shading del botón principal de arrancar. */
  private redrawStartButton(w: number, h: number): void {
    const hw = w / 2;
    const hh = h / 2;
    const fill = this.startBtnHovered ? 0x2ec26b : 0x229954;
    const stroke = this.startBtnHovered ? 0xfff3b0 : 0xffd54f;

    this.startBtnBg.clear();
    // Relieve inferior
    this.startBtnBg.fillStyle(0x0b2615, 0.85);
    this.startBtnBg.fillRoundedRect(-hw, -hh + 5, w, h, 16);

    // Cuerpo principal verde festivo táctico
    this.startBtnBg.fillStyle(fill, 1);
    this.startBtnBg.fillRoundedRect(-hw, -hh, w, h, 16);

    // Brillo superior cel-shading
    this.startBtnBg.fillStyle(0xffffff, this.startBtnHovered ? 0.24 : 0.16);
    this.startBtnBg.fillRoundedRect(-hw + 6, -hh + 4, w - 12, h * 0.42, 12);

    // Contorno dorado nítido
    this.startBtnBg.lineStyle(3.5, stroke, 1);
    this.startBtnBg.strokeRoundedRect(-hw, -hh, w, h, 16);
  }

  /** Registra atajos de kiosco para arrancar con teclado o ajustar la distancia historia. */
  private bindKeyboardShortcuts(): void {
    const kb = this.input.keyboard;
    if (!kb) return;

    kb.on('keydown-SPACE', () => {
      if (!this.isDistanceConfigOpen) this.startExperience();
    });
    kb.on('keydown-ENTER', () => {
      if (!this.isDistanceConfigOpen) this.startExperience();
    });
    kb.on('keydown-M', () => {
      if (!this.isDistanceConfigOpen) this.openMinigamePanel();
    });
    kb.on('keydown-D', () => {
      if (!this.isDistanceConfigOpen) this.openDistanceConfigModal();
    });
    kb.on('keydown-ESC', () => {
      if (this.isDistanceConfigOpen) this.closeDistanceConfigModal();
    });
  }

  /** Inicia los ciclos automáticos de coreografía de personajes y rotación de subtítulos. */
  private startAttractLoops(): void {
    // Dispara el primer saludo poco después del fade-in
    this.time.delayedCall(650, () => {
      if (!this.isTransitioning) {
        this.runNextChoreographyStep();
      }
    });

    // Coreografía continua de personajes cada 4.4 segundos
    this.time.addEvent({
      delay: 4400,
      loop: true,
      callback: () => {
        if (!this.isTransitioning) {
          this.runNextChoreographyStep();
        }
      },
    });

    // Rotación suave de subtítulos cada 5.2 segundos
    this.time.addEvent({
      delay: 5200,
      loop: true,
      callback: () => {
        if (this.isTransitioning) return;
        this.subtitleIndex = (this.subtitleIndex + 1) % ATTRACT_SUBTITLES.length;
        this.tweens.add({
          targets: this.subtitleText,
          alpha: 0,
          duration: 220,
          onComplete: () => {
            this.subtitleText.setText(ATTRACT_SUBTITLES[this.subtitleIndex]);
            this.tweens.add({
              targets: this.subtitleText,
              alpha: 1,
              duration: 260,
            });
          },
        });
      },
    });
  }

  /** Ejecuta el siguiente paso de la coreografía alternando gestos, diálogos y breves pasos. */
  private runNextChoreographyStep(): void {
    const step = CHOREOGRAPHY_STEPS[this.choreoIndex];
    this.choreoIndex = (this.choreoIndex + 1) % CHOREOGRAPHY_STEPS.length;

    // Restablece a postura en reposo y devuelve suavemente a casa a quienes no actúan
    for (const entry of this.cast) {
      if (step.actor !== 'all' && entry.id !== step.actor) {
        if (Math.abs(entry.character.x - entry.homeX) > 4) {
          entry.character.walkTo(entry.homeX, entry.homeY);
        } else {
          entry.character.setGesture('idle');
          entry.character.setExpression('neutral');
        }
      }
    }

    if (step.actor === 'all') {
      for (const entry of this.cast) {
        entry.character.stopMoving(true);
        entry.character.setGesture(entry.id === 'santa' ? 'thumbsup' : step.gesture);
        entry.character.setExpression(step.expression);
      }
      this.showSpeech('all', step.line);
      return;
    }

    const active = this.castById.get(step.actor);
    if (!active) return;

    if (step.walkOffsetX) {
      // Da unos pasos cortos hacia el centro del patio y luego realiza su gesto mirando al frente
      const targetX = active.homeX + step.walkOffsetX;
      active.character.walkTo(targetX, active.homeY);
      this.time.delayedCall(620, () => {
        if (this.isTransitioning) return;
        active.character.stopMoving(true);
        active.character.setGesture(step.gesture);
        active.character.setExpression(step.expression);
        this.showSpeech(active.id, step.line);
      });
    } else {
      active.character.stopMoving(true);
      active.character.setGesture(step.gesture);
      active.character.setExpression(step.expression);
      this.showSpeech(active.id, step.line);
    }
  }

  /** Reacción directa cuando un visitante hace clic o toca directamente a un personaje. */
  private triggerCharacterGreeting(id: CharacterId): void {
    if (this.isTransitioning || this.isDistanceConfigOpen) return;
    const entry = this.castById.get(id);
    if (!entry) return;

    const greetings: Record<CharacterId, { gesture: CharacterGesture; line: string }> = {
      victoria: { gesture: 'salute', line: '¡Hola! Toca ARRANCAR para empezar.' },
      santa: { gesture: 'thumbsup', line: '¡Jo, jo, jo! ¡Pulsa ARRANCAR!' },
      bravo: { gesture: 'salute', line: '¡A sus órdenes! Listos para despegar.' },
    };

    const g = greetings[id];
    entry.character.stopMoving(true);
    entry.character.setGesture(g.gesture);
    entry.character.setExpression('happy');
    this.showSpeech(id, g.line);
  }

  /** Purga el estado efímero del kiosco y arranca la experiencia desde la cinemática de apertura. */
  private startExperience(): void {
    if (this.isTransitioning || this.isDistanceConfigOpen) return;
    this.isTransitioning = true;

    // Restablece sesión limpia en `this.registry` para el nuevo turno del kiosco (ruta historia)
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
      storyTargetDistanceMeters: this.storyDistanceMeters,
    });

    // Los tres personajes despiden con saludo entusiasta antes del fundido
    for (const entry of this.cast) {
      entry.character.stopMoving(true);
      entry.character.setGesture(entry.id === 'santa' ? 'thumbsup' : 'salute');
      entry.character.setExpression('happy');
    }

    this.cameras.main.fadeOut(320, 6, 10, 18);
    this.cameras.main.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, () => {
      this.scene.start(SCENE_KEYS.INTRO_VIDEO);
    });
  }

  /** Abre directamente el Panel de Minijuegos configurando el modo minijuego (3 vidas + ranking). */
  private openMinigamePanel(): void {
    if (this.isTransitioning || this.isDistanceConfigOpen) return;
    this.isTransitioning = true;

    this.registry.set({
      kioskMode: true,
      gameMode: 'minigame',
      launchSource: 'minigames_panel',
      rankingMode: true,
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
    });

    this.cameras.main.fadeOut(280, 6, 10, 18);
    this.cameras.main.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, () => {
      this.scene.start(SCENE_KEYS.MINIGAME_PANEL);
    });
  }

  /** Avanza suavemente el ciclo Día -> Tarde -> Noche durante el modo protector. */
  private updateWeatherCycle(dt: number): void {
    // Ciclo pausado (~75 segundos vuelta completa) ideal para pantalla en espera
    this.cycleProgress = (this.cycleProgress + dt / 25) % 3;

    const idxA = Math.floor(this.cycleProgress) % 3;
    const idxB = (idxA + 1) % 3;
    const frac = this.cycleProgress - Math.floor(this.cycleProgress);

    const palA = WEATHER_PALETTES[WEATHER_ORDER[idxA]];
    const palB = WEATHER_PALETTES[WEATHER_ORDER[idxB]];
    const palette: WeatherPalette = interpolateWeather(palA, palB, frac);

    this.worldMap.applyPalette(palette);
    this.snowEmitter.setParticleTint(palette.snowTint);
  }

  public update(time: number, delta: number): void {
    const dt = delta / 1000;
    this.worldMap.update(delta, 0);
    this.updateWeatherCycle(dt);

    // Actualiza animación física y mantiene placas/zonas de clic sincronizadas con cada personaje
    for (const entry of this.cast) {
      entry.character.updateCharacter(time, delta);
      entry.plate.x = entry.character.x;
      entry.clickZone.x = entry.character.x;
    }
  }
}
