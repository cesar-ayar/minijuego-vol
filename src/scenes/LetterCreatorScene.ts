// LetterCreatorScene: Creador de Carta Navideña Militar con firma dibujable tras el video intro

import Phaser from 'phaser';
import { CHARACTER_SPECS } from '@/config/characters';
import { WEATHER_PALETTES } from '@/config/weather';
import { TacticalCharacter } from '@/entities/TacticalCharacter';
import {
  LETTER_LIMITS,
  buildChristmasLetterData,
  validateChristmasLetter,
  type ChristmasLetterDraft,
  type LetterFieldKey,
} from '@/rules/christmasLetter';
import { ATLAS_KEYS, SCENE_KEYS } from '@/types/game';
import { WinterWorldMap } from '@/world/WinterWorldMap';

/** Colores de tinta disponibles para la firma dibujada. */
const SIGNATURE_INKS = [
  { id: 'navy', label: 'Tinta azul pluma', color: '#162844' },
  { id: 'tactical', label: 'Tinta negra táctica', color: '#181c18' },
  { id: 'festive', label: 'Tinta roja navideña', color: '#a81e1b' },
] as const;

/**
 * Escena del Creador de Cartas (Momento 2 — Plan Navidad-III-E).
 * Aparece inmediatamente después del video de introducción y permite llenar
 * Nombre, Edad, Qué quiero pedir esta Navidad y Firma dibujada con ratón o tacto,
 * enmarcada por el Cuartel Navideño y los sargentos Victoria y Bravo.
 */
export class LetterCreatorScene extends Phaser.Scene {
  private worldMap!: WinterWorldMap;
  private snowEmitter!: Phaser.GameObjects.Particles.ParticleEmitter;
  private victoria!: TacticalCharacter;
  private bravo!: TacticalCharacter;
  private letterDom?: Phaser.GameObjects.DOMElement;

  // Estado de firma y transición (reiniciado en init)
  private isTransitioning = false;
  private isDrawing = false;
  private hasSignature = false;
  private selectedInk: string = SIGNATURE_INKS[0].color;
  private lastPoint: { x: number; y: number } | null = null;
  private activePointerId: number | null = null;

  constructor() {
    super(SCENE_KEYS.LETTER_CREATOR);
  }

  public init(): void {
    this.isTransitioning = false;
    this.isDrawing = false;
    this.hasSignature = false;
    this.selectedInk = SIGNATURE_INKS[0].color;
    this.lastPoint = null;
    this.activePointerId = null;
  }

  public create(): void {
    this.cameras.main.setBackgroundColor('#091326');
    this.cameras.main.fadeIn(300, 6, 10, 18);

    this.buildBackdrop();
    this.buildEscortCharacters();
    this.buildLetterDomOverlay();

    // Limpia el nodo DOM al salir de la escena para no dejar controles huérfanos en kiosco
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.letterDom?.destroy();
      this.letterDom = undefined;
    });
  }

  /** Construye el fondo del Cuartel Navideño nocturno con nieve suave y velo de contraste. */
  private buildBackdrop(): void {
    const { width, height } = this.scale;
    this.worldMap = new WinterWorldMap(this, 'kiosk-attract');
    this.worldMap.applyPalette(WEATHER_PALETTES.night);

    // Nieve ligera ambiental
    this.snowEmitter = this.add
      .particles(0, 0, ATLAS_KEYS.ENTITIES, {
        frame: 'fx_snowflake',
        x: { min: -40, max: width + 40 },
        y: -16,
        lifespan: 8200,
        speedY: { min: 22, max: 48 },
        speedX: { min: -18, max: 12 },
        scale: { start: 0.26, end: 0.1 },
        alpha: { start: 0.72, end: 0.1 },
        frequency: 115,
        quantity: 1,
      })
      .setDepth(42);
    this.snowEmitter.setParticleTint(WEATHER_PALETTES.night.snowTint);

    // Velo oscuro sutil para destacar la carpeta oficial de la carta en el centro
    this.add
      .rectangle(width / 2, height / 2, width, height, 0x07101c, 0.34)
      .setDepth(44);
  }

  /** Coloca a Victoria y Bravo custodiando ambos costados de la carta oficial. */
  private buildEscortCharacters(): void {
    const victoriaSpec = CHARACTER_SPECS.victoria;
    this.victoria = new TacticalCharacter(this, 130, 476, {
      characterId: 'victoria',
      facing: 'front',
      gesture: 'tablet',
      expression: 'happy',
      visualMode: 'auto',
    });
    this.victoria.setScale(0.55).setDepth(46);

    const bravoSpec = CHARACTER_SPECS.bravo;
    this.bravo = new TacticalCharacter(this, 1150, 476, {
      characterId: 'bravo',
      facing: 'front',
      gesture: 'salute',
      expression: 'neutral',
      visualMode: 'auto',
    });
    this.bravo.setScale(0.55).setDepth(46);

    // Placas identificadoras discretas bajo las botas de cada personaje
    this.createSidePlate(130, 476 + victoriaSpec.feetY * 0.55 + 22, 'SGTO. VICTORIA');
    this.createSidePlate(1150, 476 + bravoSpec.feetY * 0.55 + 22, 'SGTO. BRAVO');
  }

  /** Crea una placa táctica limpia debajo de los personajes laterales. */
  private createSidePlate(x: number, y: number, label: string): void {
    const container = this.add.container(x, y).setDepth(48);
    const w = 156;
    const h = 26;
    const bg = this.add.graphics();
    bg.fillStyle(0x162417, 0.9);
    bg.fillRoundedRect(-w / 2, -h / 2, w, h, 8);
    bg.lineStyle(2, 0xd8a33a, 0.95);
    bg.strokeRoundedRect(-w / 2, -h / 2, w, h, 8);

    const text = this.add
      .text(0, 0, label, {
        fontFamily: 'system-ui, -apple-system, Segoe UI, sans-serif',
        fontSize: '11px',
        fontStyle: 'bold',
        color: '#ffe38a',
      })
      .setOrigin(0.5);

    container.add([bg, text]);
  }

  /** Construye el formulario HTML/Canvas de la carta militar navideña sobre el lienzo Phaser. */
  private buildLetterDomOverlay(): void {
    const { width, height } = this.scale;
    const swatchButtonsHtml = SIGNATURE_INKS.map(
      (ink, idx) =>
        `<button type="button" class="ink-swatch${idx === 0 ? ' is-active' : ''}" ` +
        `data-ink="${ink.color}" title="${ink.label}" aria-label="${ink.label}" ` +
        `style="background:${ink.color}"></button>`
    ).join('');

    const html = `
      <div class="letter-creator-root">
        <div class="letter-folder">
          <div class="letter-clasp">★ PLAN NAVIDAD-III-E • DESPACHO OFICIAL ★</div>
          <div class="letter-festive-stripe"></div>

          <div class="letter-paper">
            <div class="letter-header">
              <div class="letter-title-group">
                <span class="letter-kicker">Cuartel General del Polo Norte • Correo Prioritario</span>
                <h1 class="letter-title">CARTA PARA COMANDANTE SANTA</h1>
              </div>
              <div class="letter-dispatch-tag">
                <div>FORM: CARTA-III-E</div>
                <div>DESTINO: POLO NORTE</div>
              </div>
            </div>

            <form class="letter-form" id="christmas-letter-form" novalidate>
              <div class="letter-row-two">
                <div class="letter-field" data-field="name">
                  <div class="letter-label-row">
                    <label class="letter-label" for="letter-name">Nombre del recluta</label>
                    <span class="letter-meta">OBLIGATORIO</span>
                  </div>
                  <input
                    id="letter-name"
                    name="name"
                    type="text"
                    class="letter-input"
                    maxlength="${LETTER_LIMITS.NAME_MAX}"
                    autocomplete="off"
                    placeholder="Escribe tu nombre aquí..."
                  />
                </div>

                <div class="letter-field" data-field="age">
                  <div class="letter-label-row">
                    <label class="letter-label" for="letter-age">Edad</label>
                    <span class="letter-meta">1–99</span>
                  </div>
                  <div class="letter-age-wrap">
                    <input
                      id="letter-age"
                      name="age"
                      type="text"
                      inputmode="numeric"
                      pattern="[0-9]*"
                      maxlength="2"
                      class="letter-input"
                      autocomplete="off"
                      placeholder="Ej. 8"
                    />
                    <span class="letter-age-suffix">años</span>
                  </div>
                </div>
              </div>

              <div class="letter-field" data-field="wish">
                <div class="letter-label-row">
                  <label class="letter-label" for="letter-wish">¿Qué quiero pedir esta Navidad?</label>
                  <span class="letter-meta" id="letter-wish-count">0 / ${LETTER_LIMITS.WISH_MAX}</span>
                </div>
                <textarea
                  id="letter-wish"
                  name="wish"
                  rows="4"
                  maxlength="${LETTER_LIMITS.WISH_MAX}"
                  class="letter-textarea"
                  placeholder="Querido Comandante Santa, esta Navidad quiero pedir..."
                ></textarea>
              </div>

              <div class="letter-field" data-field="signature">
                <div class="letter-label-row">
                  <span class="letter-label">Firma oficial (dibuja con ratón o dedo)</span>
                  <div class="letter-signature-toolbar">
                    ${swatchButtonsHtml}
                    <span class="letter-meta" id="letter-sig-status">Sin firmar</span>
                    <button type="button" class="letter-clear-btn" id="letter-clear-sig">Borrar firma</button>
                  </div>
                </div>
                <div class="letter-signature-box" id="letter-sig-box">
                  <canvas
                    id="letter-sig-canvas"
                    class="letter-signature-canvas"
                    width="700"
                    height="126"
                    aria-label="Área para dibujar tu firma"
                  ></canvas>
                  <span class="letter-signature-x">X</span>
                  <div class="letter-signature-line"></div>
                  <div class="letter-signature-placeholder">
                    <span>Dibuja tu firma aquí</span>
                  </div>
                </div>
              </div>

              <div class="letter-feedback" id="letter-feedback" role="status" aria-live="polite"></div>

              <div class="letter-actions">
                <button type="button" class="letter-btn-secondary" id="letter-skip-btn">
                  Jugar sin carta
                </button>
                <button type="submit" class="letter-btn-primary" id="letter-submit-btn">
                  ★ Sellar y enviar carta →
                </button>
              </div>
            </form>

            <div class="letter-stamp" id="letter-stamp" aria-hidden="true">
              <span class="letter-stamp-top">★ Polo Norte ★</span>
              <span class="letter-stamp-main">RECIBIDA</span>
              <span class="letter-stamp-sub">Plan Navidad-III-E</span>
            </div>
          </div>
        </div>
      </div>
    `;

    this.letterDom = this.add.dom(width / 2, height / 2 + 8).createFromHTML(html);
    this.letterDom.setDepth(60);

    // Evita que Phaser capture teclas (Espacio, flechas, etc.) mientras el niño escribe
    const rootEl = this.letterDom.node as HTMLElement;
    rootEl.addEventListener('keydown', (evt) => evt.stopPropagation());
    rootEl.addEventListener('keyup', (evt) => evt.stopPropagation());

    this.bindLetterInteractions(rootEl);
  }

  /** Vincula validaciones en vivo, lienzo de firma y envío del formulario de la carta. */
  private bindLetterInteractions(rootEl: HTMLElement): void {
    const form = rootEl.querySelector<HTMLFormElement>('#christmas-letter-form');
    const nameInput = rootEl.querySelector<HTMLInputElement>('#letter-name');
    const ageInput = rootEl.querySelector<HTMLInputElement>('#letter-age');
    const wishInput = rootEl.querySelector<HTMLTextAreaElement>('#letter-wish');
    const wishCount = rootEl.querySelector<HTMLElement>('#letter-wish-count');
    const sigBox = rootEl.querySelector<HTMLElement>('#letter-sig-box');
    const sigCanvas = rootEl.querySelector<HTMLCanvasElement>('#letter-sig-canvas');
    const sigStatus = rootEl.querySelector<HTMLElement>('#letter-sig-status');
    const clearSigBtn = rootEl.querySelector<HTMLButtonElement>('#letter-clear-sig');
    const feedbackEl = rootEl.querySelector<HTMLElement>('#letter-feedback');
    const skipBtn = rootEl.querySelector<HTMLButtonElement>('#letter-skip-btn');
    const submitBtn = rootEl.querySelector<HTMLButtonElement>('#letter-submit-btn');
    const stampEl = rootEl.querySelector<HTMLElement>('#letter-stamp');

    if (
      !form ||
      !nameInput ||
      !ageInput ||
      !wishInput ||
      !wishCount ||
      !sigBox ||
      !sigCanvas ||
      !sigStatus ||
      !clearSigBtn ||
      !feedbackEl ||
      !skipBtn ||
      !submitBtn ||
      !stampEl
    ) {
      return;
    }

    const ctx = sigCanvas.getContext('2d');
    if (!ctx) return;

    const clearFieldError = (field: LetterFieldKey): void => {
      rootEl.querySelector(`[data-field="${field}"]`)?.classList.remove('has-error');
    };

    const showFeedback = (text: string, ok = false): void => {
      feedbackEl.textContent = text;
      feedbackEl.classList.toggle('is-ok', ok);
    };

    // Actualiza campos y limpia errores conforme el visitante escribe
    nameInput.addEventListener('input', () => {
      clearFieldError('name');
      if (feedbackEl.textContent) showFeedback('');
    });

    ageInput.addEventListener('input', () => {
      // Mantiene únicamente dígitos en el campo de edad (1–99)
      const digitsOnly = ageInput.value.replace(/\D/g, '').slice(0, 2);
      if (ageInput.value !== digitsOnly) {
        ageInput.value = digitsOnly;
      }
      clearFieldError('age');
      if (feedbackEl.textContent) showFeedback('');
    });

    wishInput.addEventListener('input', () => {
      wishCount.textContent = `${wishInput.value.length} / ${LETTER_LIMITS.WISH_MAX}`;
      clearFieldError('wish');
      if (feedbackEl.textContent) showFeedback('');
    });

    // Selección de color de tinta para la firma
    const swatches = Array.from(rootEl.querySelectorAll<HTMLButtonElement>('.ink-swatch'));
    for (const swatch of swatches) {
      swatch.addEventListener('click', () => {
        if (this.isTransitioning) return;
        const nextInk = swatch.dataset.ink;
        if (!nextInk) return;
        this.selectedInk = nextInk;
        for (const s of swatches) {
          s.classList.toggle('is-active', s === swatch);
        }
      });
    }

    // Conversión exacta de coordenadas del puntero respetando el escalado CSS de Phaser.Scale.FIT
    const getCanvasPoint = (evt: PointerEvent): { x: number; y: number } => {
      const rect = sigCanvas.getBoundingClientRect();
      const scaleX = sigCanvas.width / Math.max(rect.width, 1);
      const scaleY = sigCanvas.height / Math.max(rect.height, 1);
      return {
        x: (evt.clientX - rect.left) * scaleX,
        y: (evt.clientY - rect.top) * scaleY,
      };
    };

    const markSigned = (): void => {
      if (!this.hasSignature) {
        this.hasSignature = true;
        sigBox.classList.add('has-ink');
        sigStatus.textContent = '✓ Firmada';
        clearFieldError('signature');
        if (feedbackEl.textContent) showFeedback('');
      }
    };

    // Eventos Pointer unificados para ratón, lápiz y pantalla táctil
    sigCanvas.addEventListener('pointerdown', (evt: PointerEvent) => {
      if (this.isTransitioning) return;
      evt.preventDefault();
      this.isDrawing = true;
      this.activePointerId = evt.pointerId;
      sigCanvas.setPointerCapture(evt.pointerId);

      const pt = getCanvasPoint(evt);
      this.lastPoint = pt;

      // Dibuja un punto inicial limpio incluso si el usuario hace un toque corto
      ctx.fillStyle = this.selectedInk;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, 1.9, 0, Math.PI * 2);
      ctx.fill();
      markSigned();
    });

    sigCanvas.addEventListener('pointermove', (evt: PointerEvent) => {
      if (!this.isDrawing || this.isTransitioning || evt.pointerId !== this.activePointerId) return;
      evt.preventDefault();

      const pt = getCanvasPoint(evt);
      if (!this.lastPoint) {
        this.lastPoint = pt;
        return;
      }

      const midX = (this.lastPoint.x + pt.x) * 0.5;
      const midY = (this.lastPoint.y + pt.y) * 0.5;

      ctx.strokeStyle = this.selectedInk;
      ctx.lineWidth = 3.8;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(this.lastPoint.x, this.lastPoint.y);
      ctx.quadraticCurveTo(this.lastPoint.x, this.lastPoint.y, midX, midY);
      ctx.lineTo(pt.x, pt.y);
      ctx.stroke();

      this.lastPoint = pt;
      markSigned();
    });

    const stopStroke = (evt: PointerEvent): void => {
      if (!this.isDrawing || evt.pointerId !== this.activePointerId) return;
      this.isDrawing = false;
      this.lastPoint = null;
      this.activePointerId = null;
      if (sigCanvas.hasPointerCapture(evt.pointerId)) {
        sigCanvas.releasePointerCapture(evt.pointerId);
      }
    };

    sigCanvas.addEventListener('pointerup', stopStroke);
    sigCanvas.addEventListener('pointercancel', stopStroke);

    // Botón para borrar el trazo de la firma
    clearSigBtn.addEventListener('click', () => {
      if (this.isTransitioning) return;
      ctx.clearRect(0, 0, sigCanvas.width, sigCanvas.height);
      this.hasSignature = false;
      this.lastPoint = null;
      sigBox.classList.remove('has-ink');
      sigStatus.textContent = 'Sin firmar';
    });

    // Opción exprés para jugar sin carta: abre el Panel de Minijuegos (Modo Minijuego + ranking)
    skipBtn.addEventListener('click', () => {
      if (this.isTransitioning) return;
      this.registry.set({
        christmasLetter: null,
        gameMode: 'minigame',
        launchSource: 'minigames_panel',
        rankingMode: true,
      });
      this.proceedToMinigamePanel();
    });

    // Envío y sellado oficial de la carta
    form.addEventListener('submit', (evt: SubmitEvent) => {
      evt.preventDefault();
      if (this.isTransitioning) return;

      const draft: ChristmasLetterDraft = {
        name: nameInput.value,
        ageText: ageInput.value,
        wish: wishInput.value,
        hasSignature: this.hasSignature,
        signatureDataUrl: this.hasSignature ? sigCanvas.toDataURL('image/png') : '',
      };

      const validation = validateChristmasLetter(draft);
      const allFields: LetterFieldKey[] = ['name', 'age', 'wish', 'signature'];
      for (const f of allFields) {
        rootEl
          .querySelector(`[data-field="${f}"]`)
          ?.classList.toggle('has-error', validation.missingFields.includes(f));
      }

      if (!validation.valid) {
        showFeedback(validation.errorMessage, false);
        this.victoria.setExpression('alert');
        // Enfoca el primer campo de texto faltante para agilizar la captura en kiosco
        const firstMissing = validation.missingFields[0];
        if (firstMissing === 'name') nameInput.focus();
        else if (firstMissing === 'age') ageInput.focus();
        else if (firstMissing === 'wish') wishInput.focus();
        return;
      }

      const finalLetter = buildChristmasLetterData(draft);
      if (!finalLetter) return;

      // Guarda la carta en memoria efímera del turno y activa Modo Historia (3000 m, sin límite de vidas)
      this.registry.set({
        christmasLetter: finalLetter,
        gameMode: 'story',
        launchSource: 'letter',
        rankingMode: false,
      });
      this.isTransitioning = true;

      // Bloquea controles durante la animación del sello oficial
      nameInput.disabled = true;
      ageInput.disabled = true;
      wishInput.disabled = true;
      clearSigBtn.disabled = true;
      skipBtn.disabled = true;
      submitBtn.disabled = true;

      stampEl.classList.add('is-stamped');
      showFeedback('★ ¡Carta sellada y registrada para Comandante Santa! Elige a tu personaje...', true);

      // Reacción festiva de Victoria y Bravo al sellar la carta
      this.victoria.setGesture('thumbsup');
      this.victoria.setExpression('happy');
      this.bravo.setGesture('salute');
      this.bravo.setExpression('happy');

      this.time.delayedCall(980, () => {
        this.proceedToCharacterSelect(true);
      });
    });

    // Foco inicial en el campo Nombre tras terminar el fade-in de entrada
    this.time.delayedCall(340, () => {
      if (!this.isTransitioning) {
        nameInput.focus();
      }
    });
  }

  /** Transiciona suavemente al selector de personaje en Modo Historia tras sellar la carta. */
  private proceedToCharacterSelect(alreadyLocked = false): void {
    if (!alreadyLocked && this.isTransitioning) return;
    this.isTransitioning = true;

    this.cameras.main.fadeOut(320, 6, 10, 18);
    this.cameras.main.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, () => {
      this.scene.start(SCENE_KEYS.CHARACTER_SELECT, {
        targetScene: SCENE_KEYS.PATROL_MISSION,
        backScene: SCENE_KEYS.LETTER_CREATOR,
        requiresVehicle: true,
        missionTitle: 'Patrulla Invernal (Modo Historia)',
      });
    });
  }

  /** Abre el Panel de Minijuegos cuando el visitante elige jugar sin carta navideña. */
  private proceedToMinigamePanel(): void {
    if (this.isTransitioning) return;
    this.isTransitioning = true;

    this.cameras.main.fadeOut(280, 6, 10, 18);
    this.cameras.main.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, () => {
      this.scene.start(SCENE_KEYS.MINIGAME_PANEL);
    });
  }

  public update(time: number, delta: number): void {
    this.worldMap.update(delta, 0);
    this.victoria.updateCharacter(time, delta);
    this.bravo.updateCharacter(time, delta);
  }
}
