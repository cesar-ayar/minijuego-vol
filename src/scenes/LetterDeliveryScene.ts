// LetterDeliveryScene: Momento final tras el video outro — carta sellada para enviar por correo o guardar

import Phaser from 'phaser';
import { CHARACTER_SPECS } from '@/config/characters';
import { VEHICLE_SPECS } from '@/config/vehicles';
import { WEATHER_PALETTES } from '@/config/weather';
import { TacticalCharacter } from '@/entities/TacticalCharacter';
import { DEFAULT_PLAYABLE_CHARACTER } from '@/rules/characterSelection';
import type { ChristmasLetterData } from '@/rules/christmasLetter';
import { renderLetterCardToDataUrl, triggerPngDownload } from '@/rules/letterCardRenderer';
import {
  MAX_EMAIL_LENGTH,
  buildLetterFileName,
  escapeHtml,
  formatDeliveryDate,
  formatQrExpirationLabel,
  generateLetterQr,
  sendLetterByEmail,
  validateRecipientEmail,
  type LetterDeliverySummary,
  type LetterQrResult,
} from '@/rules/letterDelivery';
import { createMissionFolio } from '@/rules/patrolGameplay';
import { ATLAS_KEYS, SCENE_KEYS, type PlayableCharacterId, type VehicleId } from '@/types/game';
import { WinterWorldMap } from '@/world/WinterWorldMap';

/** Datos recibidos desde `OutroVideoScene` al terminar el video final. */
export interface LetterDeliverySceneData {
  elapsedTimeLabel?: string;
  folio?: string;
}

/** Resumen de la última corrida en Modo Historia almacenado temporalmente en `this.registry`. */
interface LastStoryRunSnapshot {
  elapsedTimeLabel?: string;
  folio?: string;
  characterId?: PlayableCharacterId;
  vehicleId?: VehicleId;
}

/**
 * Momento final del Modo Historia (después de `OutroVideoScene`).
 * Presenta la carta oficial del niño ya sellada como entregada a Comandante Santa y permite:
 *  1) Enviarla a un correo electrónico (API `/api/letter-email` con respaldo `mailto:`).
 *  2) Guardarla como tarjeta conmemorativa PNG en alta nitidez.
 *  3) Finalizar el turno purgando la sesión efímera del kiosco.
 */
export class LetterDeliveryScene extends Phaser.Scene {
  private worldMap!: WinterWorldMap;
  private snowEmitter!: Phaser.GameObjects.Particles.ParticleEmitter;
  private santa!: TacticalCharacter;
  private escort!: TacticalCharacter;
  private deliveryDom?: Phaser.GameObjects.DOMElement;

  private summary!: LetterDeliverySummary;
  private cachedCardDataUrl = '';
  private cachedQrResult: Extract<LetterQrResult, { ok: true }> | null = null;
  private isSendingEmail = false;
  private isGeneratingQr = false;
  private isTransitioning = false;
  private escortId: PlayableCharacterId = DEFAULT_PLAYABLE_CHARACTER;

  constructor() {
    super(SCENE_KEYS.LETTER_DELIVERY);
  }

  public init(data?: LetterDeliverySceneData): void {
    this.isTransitioning = false;
    this.isSendingEmail = false;
    this.isGeneratingQr = false;
    this.cachedCardDataUrl = '';
    this.cachedQrResult = null;

    const letter =
      (this.registry.get('christmasLetter') as ChristmasLetterData | null | undefined) ?? null;
    const lastStoryRun =
      (this.registry.get('lastStoryRun') as LastStoryRunSnapshot | null | undefined) ?? null;

    const rawCharacter =
      lastStoryRun?.characterId ??
      (this.registry.get('selectedCharacter') as PlayableCharacterId | undefined) ??
      DEFAULT_PLAYABLE_CHARACTER;
    this.escortId = rawCharacter === 'bravo' || rawCharacter === 'victoria' ? rawCharacter : 'victoria';

    const rawVehicle =
      lastStoryRun?.vehicleId ??
      (this.registry.get('selectedVehicle') as VehicleId | undefined) ??
      'ocelot';
    const vehicleSpec = VEHICLE_SPECS[rawVehicle] ?? VEHICLE_SPECS.ocelot;
    const characterSpec = CHARACTER_SPECS[this.escortId];

    const folio = data?.folio ?? lastStoryRun?.folio ?? createMissionFolio();
    const elapsedTimeLabel = data?.elapsedTimeLabel ?? lastStoryRun?.elapsedTimeLabel;

    this.summary = {
      folio,
      letter,
      elapsedTimeLabel,
      characterName: characterSpec.displayName,
      vehicleName: vehicleSpec.displayName,
      deliveredAtIso: new Date().toISOString(),
    };
  }

  public create(): void {
    this.cameras.main.setBackgroundColor('#091326');
    this.cameras.main.fadeIn(320, 6, 10, 18);

    this.buildBackdrop();
    this.buildCelebrationCharacters();
    this.buildDeliveryDomOverlay();

    // Limpia el nodo DOM al salir de la escena para no dejar elementos huérfanos en el kiosco
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.deliveryDom?.destroy();
      this.deliveryDom = undefined;
    });
  }

  /** Construye el fondo nocturno festivo del Polo Norte con nieve suave y velo de contraste. */
  private buildBackdrop(): void {
    const { width, height } = this.scale;
    this.worldMap = new WinterWorldMap(this, 'kiosk-attract');
    this.worldMap.applyPalette(WEATHER_PALETTES.night);

    this.snowEmitter = this.add
      .particles(0, 0, ATLAS_KEYS.ENTITIES, {
        frame: 'fx_snowflake',
        x: { min: -40, max: width + 40 },
        y: -16,
        lifespan: 8200,
        speedY: { min: 20, max: 46 },
        speedX: { min: -16, max: 14 },
        scale: { start: 0.26, end: 0.1 },
        alpha: { start: 0.72, end: 0.1 },
        frequency: 110,
        quantity: 1,
      })
      .setDepth(42);
    this.snowEmitter.setParticleTint(WEATHER_PALETTES.night.snowTint);

    this.add
      .rectangle(width / 2, height / 2, width, height, 0x07101c, 0.4)
      .setDepth(44);
  }

  /** Ubica a Comandante Santa y al personaje escolta celebrando a ambos lados de la carta. */
  private buildCelebrationCharacters(): void {
    const santaSpec = CHARACTER_SPECS.santa;
    this.santa = new TacticalCharacter(this, 108, 476, {
      characterId: 'santa',
      facing: 'front',
      gesture: 'thumbsup',
      expression: 'happy',
      visualMode: 'auto',
    });
    this.santa.setScale(0.54).setDepth(46);
    this.createSidePlate(108, 476 + santaSpec.feetY * 0.54 + 22, 'CMDTE. SANTA');

    const escortSpec = CHARACTER_SPECS[this.escortId];
    this.escort = new TacticalCharacter(this, 1172, 476, {
      characterId: this.escortId,
      facing: 'front',
      gesture: 'salute',
      expression: 'happy',
      visualMode: 'auto',
    });
    this.escort.setScale(0.54).setDepth(46);
    const escortShortPlate = this.escortId === 'bravo' ? 'SGTO. BRAVO' : 'SGTO. VICTORIA';
    this.createSidePlate(1172, 476 + escortSpec.feetY * 0.54 + 22, escortShortPlate);
  }

  /** Crea una placa táctica limpia debajo de los personajes laterales. */
  private createSidePlate(x: number, y: number, label: string): void {
    const container = this.add.container(x, y).setDepth(48);
    const w = 152;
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

  /** Construye el overlay HTML con la vista final de la carta y opciones de envío o descarga. */
  private buildDeliveryDomOverlay(): void {
    const { width, height } = this.scale;
    const { letter, folio, elapsedTimeLabel, characterName, vehicleName, deliveredAtIso } =
      this.summary;

    const safeFolio = escapeHtml(folio);
    const safeDate = escapeHtml(formatDeliveryDate(deliveredAtIso));
    const safeChildName = escapeHtml(letter ? letter.name : 'Recluta Navideño');
    const safeAge = letter ? `${letter.age} años` : 'Misión Especial';
    const safeWish = escapeHtml(
      letter
        ? letter.wish
        : '¡Misión completada con éxito! El convoy navideño llegó hasta el Cuartel Militar del Polo Norte para celebrar la Navidad junto a Comandante Santa.'
    );
    const escortLine = escapeHtml(
      [characterName, vehicleName, elapsedTimeLabel ? `Tiempo ${elapsedTimeLabel}` : '']
        .filter(Boolean)
        .join(' • ')
    );

    const signatureBlockHtml = letter?.signatureDataUrl
      ? `<img class="letter-final-sig-img" src="${escapeHtml(letter.signatureDataUrl)}" alt="Firma oficial del recluta" />`
      : `<div class="letter-final-sig-fallback">Verificado en el Cuartel Militar del Polo Norte</div>`;

    const html = `
      <div class="letter-delivery-root">
        <div class="letter-folder letter-delivery-folder">
          <div class="letter-clasp">★ PLAN NAVIDAD-III-E • CARTA ENTREGADA AL POLO NORTE ★</div>
          <div class="letter-festive-stripe"></div>

          <div class="letter-delivery-grid">
            <section class="letter-paper letter-final-paper" aria-label="Carta oficial del niño">
              <div class="letter-header letter-final-header">
                <div class="letter-title-group">
                  <span class="letter-kicker">Entrega confirmada • Polo Norte</span>
                  <h1 class="letter-title letter-final-title">CARTA PARA COMANDANTE SANTA</h1>
                </div>
                <div class="letter-dispatch-tag">
                  <div>FOLIO: ${safeFolio}</div>
                  <div>${safeDate}</div>
                </div>
              </div>

              <div class="letter-final-meta-strip">
                <div class="letter-final-sender">
                  <span class="letter-final-tag-label">Remitente oficial</span>
                  <strong class="letter-final-sender-name">${safeChildName} <span class="letter-final-age">(${safeAge})</span></strong>
                </div>
                <div class="letter-final-escort">${escortLine}</div>
              </div>

              <div class="letter-final-wish-box">
                <div class="letter-final-tag-label">Mi deseo de Navidad</div>
                <div class="letter-final-wish-text">${safeWish}</div>
              </div>

              <div class="letter-final-sig-box">
                <div class="letter-final-tag-label">Firma oficial del recluta</div>
                <div class="letter-final-sig-stage">
                  ${signatureBlockHtml}
                  <span class="letter-signature-x">X</span>
                  <div class="letter-signature-line"></div>
                </div>
              </div>

              <div class="letter-stamp letter-final-stamp" id="letter-delivered-stamp" aria-hidden="true">
                <span class="letter-stamp-top">★ Polo Norte ★</span>
                <span class="letter-stamp-main">ENTREGADA</span>
                <span class="letter-stamp-sub">Comandante Santa</span>
              </div>
            </section>

            <aside class="letter-delivery-panel" aria-label="Opciones para enviar o guardar la carta">
              <div class="letter-delivery-panel-head">
                <span class="letter-delivery-badge">★ MISIÓN CUMPLIDA</span>
                <h2 class="letter-delivery-heading">Guarda o envía tu carta</h2>
                <p class="letter-delivery-sub">
                  Comandante Santa ya recibió tu carta. Llévatela por correo, escaneando un código QR o guardándola en PNG.
                </p>
              </div>

              <form class="letter-delivery-card" id="letter-email-form" novalidate>
                <label class="letter-delivery-card-title" for="letter-email-input">
                  ✉ Enviar a correo electrónico
                </label>
                <p class="letter-delivery-card-hint">
                  Escribe el correo de mamá, papá o tutor para recibir la carta oficial adjunta.
                </p>
                <input
                  id="letter-email-input"
                  name="email"
                  type="email"
                  class="letter-input letter-delivery-email-input"
                  maxlength="${MAX_EMAIL_LENGTH}"
                  autocomplete="off"
                  placeholder="familia@correo.com"
                />
                <button type="submit" class="letter-btn-primary letter-delivery-btn-full" id="letter-email-btn">
                  ✉ Enviar carta por correo
                </button>
                <div class="letter-delivery-feedback" id="letter-email-feedback" role="status" aria-live="polite"></div>
              </form>

              <div class="letter-delivery-card">
                <div class="letter-delivery-card-title">📱 Código QR o descarga PNG</div>
                <p class="letter-delivery-card-hint">
                  Genera un QR para escanear con el celular o descarga la tarjeta oficial en este equipo.
                </p>
                <div class="letter-delivery-btn-row">
                  <button type="button" class="letter-btn-qr" id="letter-qr-btn">
                    📱 Generar QR
                  </button>
                  <button type="button" class="letter-btn-save" id="letter-save-btn">
                    💾 Guardar PNG
                  </button>
                </div>
                <div class="letter-delivery-feedback" id="letter-save-feedback" role="status" aria-live="polite"></div>
              </div>

              <div class="letter-delivery-footer-actions">
                <button type="button" class="letter-btn-secondary letter-delivery-btn-full" id="letter-finish-btn">
                  ★ Finalizar turno (Nuevo niño) →
                </button>
              </div>
            </aside>
          </div>
        </div>

        <div class="letter-qr-modal" id="letter-qr-modal" role="dialog" aria-modal="true" aria-labelledby="letter-qr-modal-title" aria-hidden="true">
          <div class="letter-qr-modal-card">
            <div class="letter-qr-modal-badge">★ POLO NORTE • FOLIO ${safeFolio}</div>
            <h3 class="letter-qr-modal-title" id="letter-qr-modal-title">Escanea tu carta navideña</h3>
            <p class="letter-qr-modal-sub">
              Apunta la cámara de tu celular al código QR para abrir y descargar la carta oficial sellada.
            </p>
            <div class="letter-qr-frame">
              <img class="letter-qr-img" id="letter-qr-img" alt="Código QR para descargar la carta de Navidad" />
            </div>
            <div class="letter-qr-meta" id="letter-qr-meta"></div>
            <button type="button" class="letter-btn-primary letter-delivery-btn-full" id="letter-qr-close-btn">
              ✓ Listo, volver a la carta
            </button>
          </div>
        </div>
      </div>
    `;

    this.deliveryDom = this.add.dom(width / 2, height / 2 + 8).createFromHTML(html);
    this.deliveryDom.setDepth(60);

    // Evita que Phaser intercepte teclas mientras se escribe el correo electrónico
    const rootEl = this.deliveryDom.node as HTMLElement;
    rootEl.addEventListener('keydown', (evt) => evt.stopPropagation());
    rootEl.addEventListener('keyup', (evt) => evt.stopPropagation());

    this.bindDeliveryInteractions(rootEl);

    // Aplica el sello animado "ENTREGADA" tras el fade-in de entrada
    const stampEl = rootEl.querySelector<HTMLElement>('#letter-delivered-stamp');
    this.time.delayedCall(260, () => {
      stampEl?.classList.add('is-stamped');
    });
  }

  /** Vincula los controles de envío por correo, generación de QR (S3), descarga PNG y relevo de kiosco. */
  private bindDeliveryInteractions(rootEl: HTMLElement): void {
    const emailForm = rootEl.querySelector<HTMLFormElement>('#letter-email-form');
    const emailInput = rootEl.querySelector<HTMLInputElement>('#letter-email-input');
    const emailBtn = rootEl.querySelector<HTMLButtonElement>('#letter-email-btn');
    const emailFeedback = rootEl.querySelector<HTMLElement>('#letter-email-feedback');
    const qrBtn = rootEl.querySelector<HTMLButtonElement>('#letter-qr-btn');
    const saveBtn = rootEl.querySelector<HTMLButtonElement>('#letter-save-btn');
    const saveFeedback = rootEl.querySelector<HTMLElement>('#letter-save-feedback');
    const finishBtn = rootEl.querySelector<HTMLButtonElement>('#letter-finish-btn');
    const qrModal = rootEl.querySelector<HTMLElement>('#letter-qr-modal');
    const qrImg = rootEl.querySelector<HTMLImageElement>('#letter-qr-img');
    const qrMeta = rootEl.querySelector<HTMLElement>('#letter-qr-meta');
    const qrCloseBtn = rootEl.querySelector<HTMLButtonElement>('#letter-qr-close-btn');

    if (
      !emailForm ||
      !emailInput ||
      !emailBtn ||
      !emailFeedback ||
      !qrBtn ||
      !saveBtn ||
      !saveFeedback ||
      !finishBtn ||
      !qrModal ||
      !qrImg ||
      !qrMeta ||
      !qrCloseBtn
    ) {
      return;
    }

    const closeQrModal = (): void => {
      qrModal.classList.remove('is-open');
      qrModal.setAttribute('aria-hidden', 'true');
    };

    const openQrModal = (result: Extract<LetterQrResult, { ok: true }>): void => {
      qrImg.src = result.qrDataUrl;
      qrMeta.textContent = formatQrExpirationLabel(result.expiresInSeconds);
      qrModal.classList.add('is-open');
      qrModal.setAttribute('aria-hidden', 'false');
    };

    qrCloseBtn.addEventListener('click', closeQrModal);
    qrModal.addEventListener('click', (evt) => {
      if (evt.target === qrModal) {
        closeQrModal();
      }
    });
    rootEl.addEventListener('keydown', (evt) => {
      if (evt.key === 'Escape' && qrModal.classList.contains('is-open')) {
        closeQrModal();
      }
    });

    const setFeedback = (
      target: HTMLElement,
      text: string,
      tone: 'idle' | 'ok' | 'info' | 'error'
    ): void => {
      target.textContent = text;
      target.classList.remove('is-ok', 'is-info', 'is-error');
      if (tone !== 'idle') {
        target.classList.add(`is-${tone}`);
      }
    };

    emailInput.addEventListener('input', () => {
      emailInput.classList.remove('is-invalid');
      if (emailFeedback.textContent) {
        setFeedback(emailFeedback, '', 'idle');
      }
    });

    // Acción 1A: Subir la carta PNG al bucket S3 y mostrar código QR escaneable
    qrBtn.addEventListener('click', async () => {
      if (this.isTransitioning || this.isGeneratingQr) return;

      if (this.cachedQrResult) {
        openQrModal(this.cachedQrResult);
        setFeedback(saveFeedback, this.cachedQrResult.message, 'ok');
        return;
      }

      this.isGeneratingQr = true;
      qrBtn.disabled = true;
      saveBtn.disabled = true;
      setFeedback(saveFeedback, 'Subiendo carta segura y generando código QR...', 'info');

      try {
        const imageDataUrl = await this.getOrRenderCardDataUrl();
        const result = await generateLetterQr({
          summary: this.summary,
          imageDataUrl,
        });

        if (result.ok) {
          this.cachedQrResult = result;
          qrBtn.textContent = '📱 Ver código QR';
          openQrModal(result);
          setFeedback(saveFeedback, result.message, 'ok');
          this.santa.setGesture('thumbsup');
          this.santa.setExpression('happy');
        } else {
          setFeedback(
            saveFeedback,
            result.message,
            result.reason === 'unavailable' ? 'info' : 'error'
          );
        }
      } catch {
        setFeedback(
          saveFeedback,
          'No se pudo generar el código QR. Puedes guardarla en PNG o enviarla por correo.',
          'error'
        );
      } finally {
        this.isGeneratingQr = false;
        if (!this.isTransitioning) {
          qrBtn.disabled = false;
          saveBtn.disabled = false;
        }
      }
    });

    // Acción 1B: Guardar la carta conmemorativa en PNG
    saveBtn.addEventListener('click', async () => {
      if (this.isTransitioning) return;
      saveBtn.disabled = true;
      setFeedback(saveFeedback, 'Generando tarjeta oficial...', 'info');

      try {
        const dataUrl = await this.getOrRenderCardDataUrl();
        const fileName = buildLetterFileName(this.summary.letter?.name, this.summary.folio);
        const downloaded = triggerPngDownload(dataUrl, fileName);

        if (downloaded) {
          setFeedback(saveFeedback, `✓ Carta guardada: ${fileName}`, 'ok');
          this.santa.setGesture('thumbsup');
          this.santa.setExpression('happy');
        } else {
          setFeedback(saveFeedback, 'No se pudo generar el archivo PNG en este navegador.', 'error');
        }
      } catch {
        setFeedback(saveFeedback, 'Error al guardar la carta. Intenta nuevamente.', 'error');
      } finally {
        if (!this.isTransitioning) {
          saveBtn.disabled = false;
        }
      }
    });

    // Acción 2: Enviar la carta a un correo electrónico (API con respaldo mailto:)
    emailForm.addEventListener('submit', async (evt: SubmitEvent) => {
      evt.preventDefault();
      if (this.isTransitioning || this.isSendingEmail) return;

      const check = validateRecipientEmail(emailInput.value);
      if (!check.valid) {
        emailInput.classList.add('is-invalid');
        setFeedback(emailFeedback, check.errorMessage, 'error');
        emailInput.focus();
        return;
      }

      this.isSendingEmail = true;
      emailBtn.disabled = true;
      emailInput.disabled = true;
      setFeedback(emailFeedback, 'Preparando y enviando carta oficial...', 'info');

      try {
        const imageDataUrl = await this.getOrRenderCardDataUrl();
        const result = await sendLetterByEmail({
          email: check.normalizedEmail,
          summary: this.summary,
          imageDataUrl,
        });

        if (result.ok && result.mode === 'api') {
          setFeedback(emailFeedback, result.message, 'ok');
          this.santa.setGesture('salute');
          this.santa.setExpression('happy');
        } else if (result.mode === 'mailto-fallback' && result.mailtoUrl) {
          this.openMailtoClient(result.mailtoUrl);
          setFeedback(
            emailFeedback,
            `${result.message} También puedes guardarla como PNG.`,
            'info'
          );
          this.santa.setGesture('thumbsup');
        } else {
          setFeedback(emailFeedback, result.message, 'error');
        }
      } catch {
        setFeedback(
          emailFeedback,
          'No se pudo contactar el servicio de correo. Puedes guardar la carta como PNG.',
          'error'
        );
      } finally {
        this.isSendingEmail = false;
        if (!this.isTransitioning) {
          emailBtn.disabled = false;
          emailInput.disabled = false;
        }
      }
    });

    // Acción 3: Finalizar turno y purgar sesión efímera del kiosco
    finishBtn.addEventListener('click', () => {
      this.finishTurnAndReturnToKiosk();
    });
  }

  /** Genera (o reutiliza en caché) la tarjeta PNG oficial de la carta para descarga o envío. */
  private async getOrRenderCardDataUrl(): Promise<string> {
    if (this.cachedCardDataUrl) {
      return this.cachedCardDataUrl;
    }
    this.cachedCardDataUrl = await renderLetterCardToDataUrl(this.summary);
    return this.cachedCardDataUrl;
  }

  /** Abre el cliente de correo predeterminado sin descargar ni cerrar la aplicación Phaser. */
  private openMailtoClient(mailtoUrl: string): void {
    if (typeof document === 'undefined') return;
    const anchor = document.createElement('a');
    anchor.href = mailtoUrl;
    anchor.rel = 'noopener';
    document.body.appendChild(anchor);
    anchor.click();
    document.body.removeChild(anchor);
  }

  /** Purga los datos efímeros del niño y regresa suavemente al protector de pantalla del kiosco. */
  private finishTurnAndReturnToKiosk(): void {
    if (this.isTransitioning) return;
    this.isTransitioning = true;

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
      lastStoryRun: null,
    });

    this.cameras.main.fadeOut(320, 6, 10, 18);
    this.cameras.main.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, () => {
      this.scene.start(SCENE_KEYS.KIOSK_ATTRACT);
    });
  }

  public update(time: number, delta: number): void {
    this.worldMap.update(delta, 0);
    this.santa.updateCharacter(time, delta);
    this.escort.updateCharacter(time, delta);
  }
}
