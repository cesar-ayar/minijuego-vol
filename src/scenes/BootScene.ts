// BootScene: carga de atlas_entities y atlas_world con barra de progreso e inicio limpio

import Phaser from 'phaser';
import { DEFAULT_PLAYABLE_CHARACTER } from '@/rules/characterSelection';
import { resolveStoryTargetDistanceMeters } from '@/rules/patrolGameplay';
import { ATLAS_KEYS, SCENE_KEYS, VIDEO_KEYS } from '@/types/game';

/**
 * Escena inicial encargada de precargar los Texture Atlases JSON Hash en WebGL2
 * y establecer el estado limpio de sesión en `this.registry`.
 */
export class BootScene extends Phaser.Scene {
  private progressBar!: Phaser.GameObjects.Graphics;
  private percentText!: Phaser.GameObjects.Text;
  private statusText!: Phaser.GameObjects.Text;

  constructor() {
    super(SCENE_KEYS.BOOT);
  }

  public preload(): void {
    const { width, height } = this.scale;
    const cx = width / 2;
    const cy = height / 2;

    // Fondo nocturno de cuartel para la carga inicial
    this.cameras.main.setBackgroundColor('#0c1726');

    // Panel central decorativo
    const frame = this.add.graphics();
    frame.fillStyle(0x132438, 0.94);
    frame.fillRoundedRect(cx - 320, cy - 120, 640, 240, 16);
    frame.lineStyle(3, 0xd8a33a, 1);
    frame.strokeRoundedRect(cx - 320, cy - 120, 640, 240, 16);

    this.add
      .text(cx, cy - 68, 'OPERACIÓN PLAN NAVIDAD-III-E', {
        fontFamily: 'system-ui, -apple-system, Segoe UI, sans-serif',
        fontSize: '28px',
        fontStyle: 'bold',
        color: '#ffe082',
      })
      .setOrigin(0.5);

    this.add
      .text(cx, cy - 32, 'Inicializando Texture Atlases WebGL2 (2048×2048 JSON Hash)', {
        fontFamily: 'system-ui, sans-serif',
        fontSize: '14px',
        color: '#9ec5e6',
      })
      .setOrigin(0.5);

    // Carril de la barra de progreso
    const barW = 480;
    const barH = 26;
    const barX = cx - barW / 2;
    const barY = cy + 6;

    const track = this.add.graphics();
    track.fillStyle(0x09111c, 1);
    track.fillRoundedRect(barX, barY, barW, barH, 8);
    track.lineStyle(2, 0x3b5875, 1);
    track.strokeRoundedRect(barX, barY, barW, barH, 8);

    this.progressBar = this.add.graphics();

    this.percentText = this.add
      .text(cx, barY + barH / 2, '0%', {
        fontFamily: 'system-ui, sans-serif',
        fontSize: '14px',
        fontStyle: 'bold',
        color: '#ffffff',
      })
      .setOrigin(0.5);

    this.statusText = this.add
      .text(cx, cy + 64, 'Preparando convoy táctico...', {
        fontFamily: 'system-ui, sans-serif',
        fontSize: '13px',
        color: '#b7d0e6',
      })
      .setOrigin(0.5);

    // Eventos de progreso del cargador de Phaser 4
    this.load.on('progress', (value: number) => {
      this.progressBar.clear();
      this.progressBar.fillStyle(0x2fb36c, 1);
      this.progressBar.fillRoundedRect(barX + 3, barY + 3, Math.max(8, (barW - 6) * value), barH - 6, 6);
      this.percentText.setText(`${Math.round(value * 100)}%`);
    });

    this.load.on('fileprogress', (file: Phaser.Loader.File) => {
      this.statusText.setText(`Cargando recurso: ${file.key} (${file.type})`);
    });

    this.load.on('complete', () => {
      this.statusText.setText('Recursos cargados. Activando protector de pantalla del kiosco...');
    });

    // Carga estricta de los Texture Atlases en formato JSON Hash
    this.load.atlas(
      ATLAS_KEYS.ENTITIES,
      '/assets/atlas_entities.png',
      '/assets/atlas_entities.json'
    );
    this.load.atlas(
      ATLAS_KEYS.CHARACTERS,
      '/assets/atlas_characters.png',
      '/assets/atlas_characters.json'
    );
    this.load.atlas(
      ATLAS_KEYS.WORLD,
      '/assets/atlas_world.png',
      '/assets/atlas_world.json'
    );

    // Registro de videos cinemáticos del juego (introducción y conclusión con audio habilitado)
    this.load.video(VIDEO_KEYS.INTRO, '/videos/intro/intro.mp4', false);
    this.load.video(VIDEO_KEYS.OUTRO, '/videos/intro/fin.mp4', false);
  }

  public create(): void {
    // Inicializa el registro efímero de sesión para el kiosco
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
      storyTargetDistanceMeters: resolveStoryTargetDistanceMeters(),
    });

    // Inicia en el protector de pantalla del kiosco con personajes y botón de arrancar
    this.time.delayedCall(120, () => {
      this.scene.start(SCENE_KEYS.KIOSK_ATTRACT);
    });
  }
}
