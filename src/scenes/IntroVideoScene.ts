// IntroVideoScene: Cinemática de apertura del juego con public/videos/intro/intro.mp4

import Phaser from 'phaser';
import { SCENE_KEYS, VIDEO_KEYS } from '@/types/game';
import { TacticalButton } from '@/ui/TacticalButton';

/**
 * Escena inicial que reproduce el video de introducción (`intro.mp4`)
 * a pantalla completa (1280×720) con respaldo automático ante bloqueo de
 * autoplay con audio, control de sonido y opción para saltar al Garage Showroom.
 */
export class IntroVideoScene extends Phaser.Scene {
  private introVideo!: Phaser.GameObjects.Video;
  private progressBar!: Phaser.GameObjects.Graphics;
  private soundBtn!: TacticalButton;
  private statusHint!: Phaser.GameObjects.Text;
  private isTransitioning = false;
  private mutedFallbackActive = false;

  constructor() {
    super(SCENE_KEYS.INTRO_VIDEO);
  }

  public create(): void {
    const { width, height } = this.scale;
    const cx = width / 2;
    const cy = height / 2;

    this.isTransitioning = false;
    this.mutedFallbackActive = false;

    // Fondo cinematográfico oscuro y entrada suave
    this.cameras.main.setBackgroundColor('#060a12');
    this.cameras.main.fadeIn(240, 6, 10, 18);

    // Instancia del video precargado en BootScene
    this.introVideo = this.add.video(cx, cy, VIDEO_KEYS.INTRO).setOrigin(0.5).setDepth(10);

    // Ajusta el tamaño del video al lienzo 1280×720 al crear la textura del primer cuadro
    this.introVideo.on(
      Phaser.GameObjects.Events.VIDEO_CREATED,
      (_video: Phaser.GameObjects.Video, videoWidth: number, videoHeight: number) => {
        if (videoWidth > 0 && videoHeight > 0) {
          const scale = Math.min(width / videoWidth, height / videoHeight);
          this.introVideo.setDisplaySize(videoWidth * scale, videoHeight * scale);
        } else {
          this.introVideo.setDisplaySize(width, height);
        }
        this.statusHint.setVisible(this.mutedFallbackActive);
      }
    );

    // Si el navegador bloquea autoplay con audio, reproduce en silencio y ofrece activar sonido
    this.introVideo.on(Phaser.GameObjects.Events.VIDEO_LOCKED, () => {
      this.mutedFallbackActive = true;
      this.introVideo.setMute(true);
      this.introVideo.createPlayPromise(false);
      this.refreshSoundControl();
      this.statusHint
        .setText('Audio silenciado por el navegador • Haz clic o pulsa [M] para activar sonido')
        .setVisible(true);
    });

    // Al desbloquear la reproducción, sincroniza el estado visual del botón de audio
    this.introVideo.on(Phaser.GameObjects.Events.VIDEO_UNLOCKED, () => {
      this.refreshSoundControl();
    });

    // Al terminar el video pasa automáticamente al Garage Showroom
    this.introVideo.once(Phaser.GameObjects.Events.VIDEO_COMPLETE, () => {
      this.proceedToNextScene();
    });

    // Resiliencia: si el video falla o no es compatible, continúa al juego sin bloquear el kiosco
    this.introVideo.once(Phaser.GameObjects.Events.VIDEO_ERROR, () => {
      this.proceedToNextScene();
    });
    this.introVideo.once(Phaser.GameObjects.Events.VIDEO_UNSUPPORTED, () => {
      this.proceedToNextScene();
    });

    // Zona interactiva sobre el video: si arrancó silenciado por autoplay, un clic activa el sonido
    const videoClickZone = this.add
      .zone(cx, cy, width, height)
      .setDepth(15)
      .setInteractive({ useHandCursor: false });

    videoClickZone.on('pointerdown', () => {
      if (this.mutedFallbackActive && this.introVideo.isMuted()) {
        this.toggleMute(false);
      }
    });

    // Construye controles mínimos de kiosco sobre el video
    this.buildOverlayControls();
    this.bindKeyboardShortcuts();

    // Limpieza ordenada de recursos multimedia al salir de la escena
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => {
      this.cleanupVideo();
    });

    // Inicia reproducción inmediata (sin bucle)
    this.introVideo.play(false);
  }

  /** Construye barra de progreso inferior, botón de sonido y botón para saltar intro. */
  private buildOverlayControls(): void {
    const { width, height } = this.scale;

    // Degradado sutil inferior para garantizar legibilidad de los controles
    const bottomShade = this.add.graphics().setDepth(20);
    bottomShade.fillStyle(0x060a12, 0.55);
    bottomShade.fillRect(0, height - 68, width, 68);

    // Barra de progreso dorada en el borde inferior
    this.progressBar = this.add.graphics().setDepth(24);

    // Aviso breve en la zona inferior central (visible mientras carga o si inicia silenciado)
    this.statusHint = this.add
      .text(width / 2, height - 34, 'Cargando cinemática de apertura...', {
        fontFamily: 'system-ui, -apple-system, Segoe UI, sans-serif',
        fontSize: '13px',
        color: '#d9e8f5',
      })
      .setOrigin(0.5)
      .setDepth(26);

    // Botón para alternar silencio/sonido del video
    this.soundBtn = new TacticalButton(this, 120, height - 34, {
      label: 'Sonido: ON [M]',
      width: 196,
      height: 36,
      accentColor: 0x3b6e8c,
      active: false,
      fontSize: '12px',
      onClick: () => this.toggleMute(),
    }).setDepth(30);

    // Botón táctico para saltar la cinemática e ir al juego
    new TacticalButton(this, width - 122, height - 34, {
      label: 'SALTAR INTRO →',
      width: 200,
      height: 36,
      accentColor: 0xd8a33a,
      active: true,
      fontSize: '13px',
      onClick: () => this.proceedToNextScene(),
    }).setDepth(30);
  }

  /** Registra atajos de teclado para kiosco (Espacio/Enter/Esc saltan; M alterna audio). */
  private bindKeyboardShortcuts(): void {
    const kb = this.input.keyboard;
    if (!kb) return;

    kb.on('keydown-SPACE', () => this.proceedToNextScene());
    kb.on('keydown-ENTER', () => this.proceedToNextScene());
    kb.on('keydown-ESC', () => this.proceedToNextScene());
    kb.on('keydown-M', () => this.toggleMute());
  }

  /** Activa o desactiva el audio del video de introducción. */
  private toggleMute(forceMute?: boolean): void {
    if (!this.introVideo) return;
    const nextMuted = forceMute ?? !this.introVideo.isMuted();
    this.introVideo.setMute(nextMuted);

    if (!nextMuted) {
      this.mutedFallbackActive = false;
      this.statusHint.setVisible(false);
    }

    this.refreshSoundControl();
  }

  /** Sincroniza texto y estado visual del botón de sonido. */
  private refreshSoundControl(): void {
    if (!this.soundBtn || !this.introVideo) return;
    const muted = this.introVideo.isMuted();
    this.soundBtn
      .setActiveState(muted)
      .setLabel(muted ? 'Activar Sonido [M]' : 'Sonido: ON [M]');
  }

  /** Detiene y libera el elemento HTMLVideoElement para evitar fugas de memoria/audio. */
  private cleanupVideo(): void {
    if (!this.introVideo) return;
    this.introVideo.stop(false);
    this.introVideo.removeVideoElement();
  }

  /** Realiza transición suave hacia el Creador de Cartas evitando disparos duplicados. */
  private proceedToNextScene(): void {
    if (this.isTransitioning) return;
    this.isTransitioning = true;

    if (this.introVideo) {
      this.introVideo.stop(false);
    }

    this.cameras.main.fadeOut(280, 6, 10, 18);
    this.cameras.main.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, () => {
      this.scene.start(SCENE_KEYS.LETTER_CREATOR);
    });
  }

  public update(): void {
    if (!this.introVideo || this.isTransitioning) return;

    // Dibuja el avance real de reproducción en el borde inferior
    const progress = Phaser.Math.Clamp(this.introVideo.getProgress(), 0, 1);
    const { width, height } = this.scale;

    this.progressBar.clear();
    this.progressBar.fillStyle(0x162436, 0.9);
    this.progressBar.fillRect(0, height - 5, width, 5);
    this.progressBar.fillStyle(0xd8a33a, 1);
    this.progressBar.fillRect(0, height - 5, width * progress, 5);
  }
}
