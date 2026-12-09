// OutroVideoScene: Cinemática de conclusión del Modo Historia (/videos/intro/fin.mp4)

import Phaser from 'phaser';
import { DEFAULT_PLAYABLE_CHARACTER } from '@/rules/characterSelection';
import { SCENE_KEYS, VIDEO_KEYS } from '@/types/game';
import { TacticalButton } from '@/ui/TacticalButton';

/** Ruta oficial del video de conclusión del Modo Historia servido desde `public/`. */
export const OUTRO_VIDEO_URL = '/videos/intro/fin.mp4';

/** Datos opcionales recibidos desde `PatrolMissionScene` al completar los 3,000 m en Modo Historia. */
export interface OutroVideoSceneData {
  elapsedTimeLabel?: string;
  folio?: string;
  videoUrl?: string;
}

/**
 * Escena final del Modo Historia que reproduce el video de conclusión a pantalla completa (1280×720).
 * Incluye respaldo ante bloqueo de autoplay con audio, control de sonido, barra de progreso,
 * respaldo elegante si aún no se coloca el archivo MP4 y relevo limpio de kiosco al finalizar.
 */
export class OutroVideoScene extends Phaser.Scene {
  private outroVideo?: Phaser.GameObjects.Video;
  private progressBar!: Phaser.GameObjects.Graphics;
  private soundBtn!: TacticalButton;
  private statusHint!: Phaser.GameObjects.Text;
  private fallbackContainer?: Phaser.GameObjects.Container;
  private isTransitioning = false;
  private mutedFallbackActive = false;
  private videoFailed = false;
  private videoUrl = OUTRO_VIDEO_URL;
  private elapsedTimeLabel?: string;
  private folio?: string;

  constructor() {
    super(SCENE_KEYS.OUTRO_VIDEO);
  }

  public init(data?: OutroVideoSceneData): void {
    this.isTransitioning = false;
    this.mutedFallbackActive = false;
    this.videoFailed = false;
    this.videoUrl = data?.videoUrl ?? OUTRO_VIDEO_URL;
    this.elapsedTimeLabel = data?.elapsedTimeLabel;
    this.folio = data?.folio;
  }

  public create(): void {
    const { width, height } = this.scale;
    const cx = width / 2;
    const cy = height / 2;

    this.cameras.main.setBackgroundColor('#060a12');
    this.cameras.main.fadeIn(300, 6, 10, 18);

    // Usa el video precargado en BootScene si existe; de lo contrario carga directo desde `public/videos/intro/fin.mp4`
    const hasCached = this.cache.video.exists(VIDEO_KEYS.OUTRO);
    const video = hasCached
      ? this.add.video(cx, cy, VIDEO_KEYS.OUTRO)
      : this.add.video(cx, cy).loadURL(this.videoUrl, false);

    this.outroVideo = video.setOrigin(0.5).setDepth(10);

    // Ajusta el video al lienzo 1280×720 manteniendo proporción al crear la textura del primer cuadro
    video.on(
      Phaser.GameObjects.Events.VIDEO_CREATED,
      (_vid: Phaser.GameObjects.Video, videoWidth: number, videoHeight: number) => {
        if (videoWidth > 0 && videoHeight > 0) {
          const scale = Math.min(width / videoWidth, height / videoHeight);
          video.setDisplaySize(videoWidth * scale, videoHeight * scale);
        } else {
          video.setDisplaySize(width, height);
        }
        this.statusHint.setVisible(this.mutedFallbackActive);
      }
    );

    // Si el navegador bloquea autoplay con audio, reproduce silenciado y ofrece activar sonido
    video.on(Phaser.GameObjects.Events.VIDEO_LOCKED, () => {
      this.mutedFallbackActive = true;
      video.setMute(true);
      video.createPlayPromise(false);
      this.refreshSoundControl();
      this.statusHint
        .setText('Audio silenciado por el navegador • Haz clic o pulsa [M] para activar sonido')
        .setVisible(true);
    });

    video.on(Phaser.GameObjects.Events.VIDEO_UNLOCKED, () => {
      this.refreshSoundControl();
    });

    // Al concluir el video, purga la sesión del turno y vuelve al protector del kiosco
    video.once(Phaser.GameObjects.Events.VIDEO_COMPLETE, () => {
      this.finishAndReturnToKiosk();
    });

    // Si el archivo aún no existe o falla la decodificación, muestra respaldo limpio sin bloquear el kiosco
    video.once(Phaser.GameObjects.Events.VIDEO_ERROR, () => {
      this.showMissingVideoFallback();
    });
    video.once(Phaser.GameObjects.Events.VIDEO_UNSUPPORTED, () => {
      this.showMissingVideoFallback();
    });

    // Clic sobre el lienzo desbloquea sonido cuando arrancó silenciado por autoplay
    const videoClickZone = this.add
      .zone(cx, cy, width, height)
      .setDepth(15)
      .setInteractive({ useHandCursor: false });

    videoClickZone.on('pointerdown', () => {
      if (this.mutedFallbackActive && this.outroVideo?.isMuted()) {
        this.toggleMute(false);
      }
    });

    this.buildOverlayControls();
    this.bindKeyboardShortcuts();

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.cleanupVideo();
    });

    video.play(false);
  }

  /** Construye barra de progreso inferior, control de sonido y botón para concluir. */
  private buildOverlayControls(): void {
    const { width, height } = this.scale;

    const bottomShade = this.add.graphics().setDepth(20);
    bottomShade.fillStyle(0x060a12, 0.58);
    bottomShade.fillRect(0, height - 68, width, 68);

    this.progressBar = this.add.graphics().setDepth(24);

    this.statusHint = this.add
      .text(width / 2, height - 34, 'Cargando video de conclusión...', {
        fontFamily: 'system-ui, -apple-system, Segoe UI, sans-serif',
        fontSize: '13px',
        color: '#d9e8f5',
      })
      .setOrigin(0.5)
      .setDepth(26);

    this.soundBtn = new TacticalButton(this, 120, height - 34, {
      label: 'Sonido: ON [M]',
      width: 196,
      height: 36,
      accentColor: 0x3b6e8c,
      active: false,
      fontSize: '12px',
      onClick: () => this.toggleMute(),
    }).setDepth(30);

    new TacticalButton(this, width - 134, height - 34, {
      label: 'FINALIZAR TURNO →',
      width: 220,
      height: 36,
      accentColor: 0xd8a33a,
      active: true,
      fontSize: '13px',
      onClick: () => this.finishAndReturnToKiosk(),
    }).setDepth(30);
  }

  /** Muestra un respaldo sobrio si el video de conclusión aún no está disponible en `public/`. */
  private showMissingVideoFallback(): void {
    if (this.videoFailed || this.isTransitioning) return;
    this.videoFailed = true;

    const { width, height } = this.scale;
    const cx = width / 2;
    const cy = height / 2 - 12;

    this.statusHint.setVisible(false);
    this.soundBtn.setVisible(false);

    const box = this.add.container(cx, cy).setDepth(28);
    const bg = this.add.graphics();
    bg.fillStyle(0x0d1c30, 0.94);
    bg.fillRoundedRect(-360, -130, 720, 260, 18);
    bg.lineStyle(3, 0xf2c14e, 1);
    bg.strokeRoundedRect(-360, -130, 720, 260, 18);

    const title = this.add
      .text(0, -74, '★  VIDEO DE CONCLUSIÓN — PLAN NAVIDAD-III-E  ★', {
        fontFamily: 'system-ui, sans-serif',
        fontSize: '21px',
        fontStyle: 'bold',
        color: '#ffe680',
      })
      .setOrigin(0.5);

    const metaBits: string[] = [];
    if (this.elapsedTimeLabel) metaBits.push(`Tiempo: ${this.elapsedTimeLabel}`);
    if (this.folio) metaBits.push(`Folio: ${this.folio}`);

    const info = this.add
      .text(
        0,
        -12,
        [
          '¡Misión completada en el Cuartel Militar del Polo Norte!',
          metaBits.length > 0 ? metaBits.join('  •  ') : '',
          `Coloca el archivo de video en: public${this.videoUrl}`,
        ]
          .filter(Boolean)
          .join('\n\n'),
        {
          fontFamily: 'system-ui, sans-serif',
          fontSize: '15px',
          color: '#d4ebff',
          align: 'center',
          lineSpacing: 4,
        }
      )
      .setOrigin(0.5);

    const continueBtn = new TacticalButton(this, 0, 82, {
      label: 'Nuevo Turno (Kiosco) [ENTER]',
      width: 280,
      height: 44,
      accentColor: 0x2fb36c,
      active: true,
      onClick: () => this.finishAndReturnToKiosk(),
    });

    box.add([bg, title, info, continueBtn]);
    this.fallbackContainer = box;
  }

  /** Registra atajos de teclado para kiosco (Espacio/Enter/Esc cierran; M alterna sonido). */
  private bindKeyboardShortcuts(): void {
    const kb = this.input.keyboard;
    if (!kb) return;

    kb.on('keydown-SPACE', () => this.finishAndReturnToKiosk());
    kb.on('keydown-ENTER', () => this.finishAndReturnToKiosk());
    kb.on('keydown-ESC', () => this.finishAndReturnToKiosk());
    kb.on('keydown-M', () => this.toggleMute());
  }

  /** Activa o desactiva el audio del video de conclusión. */
  private toggleMute(forceMute?: boolean): void {
    if (!this.outroVideo || this.videoFailed) return;
    const nextMuted = forceMute ?? !this.outroVideo.isMuted();
    this.outroVideo.setMute(nextMuted);

    if (!nextMuted) {
      this.mutedFallbackActive = false;
      this.statusHint.setVisible(false);
    }

    this.refreshSoundControl();
  }

  /** Sincroniza texto y estado visual del botón de audio. */
  private refreshSoundControl(): void {
    if (!this.soundBtn || !this.outroVideo) return;
    const muted = this.outroVideo.isMuted();
    this.soundBtn
      .setActiveState(muted)
      .setLabel(muted ? 'Activar Sonido [M]' : 'Sonido: ON [M]');
  }

  /** Detiene y libera el elemento HTMLVideoElement para evitar fugas de memoria/audio. */
  private cleanupVideo(): void {
    if (!this.outroVideo) return;
    this.outroVideo.stop(false);
    this.outroVideo.removeVideoElement();
    this.outroVideo = undefined;
    this.fallbackContainer?.destroy(true);
    this.fallbackContainer = undefined;
  }

  /** Purga la sesión efímera del turno y regresa suavemente a `KioskAttractScene`. */
  private finishAndReturnToKiosk(): void {
    if (this.isTransitioning) return;
    this.isTransitioning = true;

    if (this.outroVideo) {
      this.outroVideo.stop(false);
    }

    // Purga estado efímero del turno al completar la historia del kiosco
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
    });

    this.cameras.main.fadeOut(320, 6, 10, 18);
    this.cameras.main.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, () => {
      this.scene.start(SCENE_KEYS.KIOSK_ATTRACT);
    });
  }

  public update(): void {
    if (!this.outroVideo || this.videoFailed || this.isTransitioning) return;

    const progress = Phaser.Math.Clamp(this.outroVideo.getProgress(), 0, 1);
    const { width, height } = this.scale;

    this.progressBar.clear();
    this.progressBar.fillStyle(0x162436, 0.9);
    this.progressBar.fillRect(0, height - 5, width, 5);
    this.progressBar.fillStyle(0xd8a33a, 1);
    this.progressBar.fillRect(0, height - 5, width * progress, 5);
  }
}
