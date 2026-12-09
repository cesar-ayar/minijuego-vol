// MinigamePanelScene: Panel de selección de minijuegos (activa Modo Minijuego con 3 vidas y ranking)

import Phaser from 'phaser';
import { WEATHER_PALETTES } from '@/config/weather';
import { fetchRankingEntries, type RankingEntry } from '@/rules/patrolRanking';
import { ATLAS_KEYS, SCENE_KEYS } from '@/types/game';
import { TacticalButton } from '@/ui/TacticalButton';
import { WinterWorldMap } from '@/world/WinterWorldMap';

/** Metadatos de cada tarjeta en el panel de minijuegos del kiosco. */
interface MinigameCardSpec {
  id: string;
  title: string;
  subtitle: string;
  badge: string;
  accentColor: number;
  available: boolean;
  targetScene?: string;
  requiresVehicle?: boolean;
}

const MINIGAME_CATALOG: readonly MinigameCardSpec[] = [
  {
    id: 'patrol',
    title: 'Patrulla Invernal',
    subtitle: 'Salta obstáculos navideños, vuela en rampas y logra el puntaje más alto con 3 vidas.',
    badge: 'MODO MINIJUEGO • 3 VIDAS • RANKING',
    accentColor: 0xf2c14e,
    available: true,
    targetScene: SCENE_KEYS.PATROL_MISSION,
    requiresVehicle: true,
  },
  {
    id: 'gifts',
    title: 'Taller Exprés de Regalos',
    subtitle: 'Arma y carga paquetes al convoy táctico a contrarreloj.',
    badge: 'PRÓXIMAMENTE',
    accentColor: 0x45c4b0,
    available: false,
  },
  {
    id: 'lanterns',
    title: 'Ruta de Faroles y Constelaciones',
    subtitle: 'Enciende faroles invernales y traza constelaciones en el cielo nocturno.',
    badge: 'PRÓXIMAMENTE',
    accentColor: 0x6ea8fe,
    available: false,
  },
  {
    id: 'letters',
    title: 'Clasificador Exprés de Cartas',
    subtitle: 'Clasifica cartas en Esperanza, Entrega y Espíritu con respuesta del convoy.',
    badge: 'PRÓXIMAMENTE',
    accentColor: 0xe67e73,
    available: false,
  },
];

/**
 * Panel oficial de minijuegos para acceso directo en kiosco.
 * Todo minijuego iniciado desde aquí se configura automáticamente en `gameMode = 'minigame'`
 * (3 vidas y tabla de ranking habilitada).
 */
export class MinigamePanelScene extends Phaser.Scene {
  private worldMap!: WinterWorldMap;
  private snowEmitter!: Phaser.GameObjects.Particles.ParticleEmitter;
  private rankingListText!: Phaser.GameObjects.Text;
  private isTransitioning = false;

  constructor() {
    super(SCENE_KEYS.MINIGAME_PANEL);
  }

  public init(): void {
    this.isTransitioning = false;
  }

  public create(): void {
    this.cameras.main.setBackgroundColor('#091326');
    this.cameras.main.fadeIn(280, 6, 10, 18);

    this.buildBackdrop();
    this.buildHeader();
    this.buildMinigameCards();
    this.buildRankingSidebar();
    this.buildFooter();
    this.bindKeyboardShortcuts();

    void this.loadRankingPreview();
  }

  /** Construye el cuartel nocturno nevado y un velo sutil de contraste. */
  private buildBackdrop(): void {
    const { width, height } = this.scale;
    this.worldMap = new WinterWorldMap(this, 'kiosk-attract');
    this.worldMap.applyPalette(WEATHER_PALETTES.night);

    this.add.rectangle(width / 2, height / 2, width, height, 0x06101e, 0.46).setDepth(40);

    this.snowEmitter = this.add
      .particles(0, 0, ATLAS_KEYS.ENTITIES, {
        frame: 'fx_snowflake',
        x: { min: -40, max: width + 40 },
        y: -16,
        lifespan: 7600,
        speedY: { min: 28, max: 62 },
        speedX: { min: -24, max: 14 },
        scale: { start: 0.28, end: 0.1 },
        alpha: { start: 0.72, end: 0.12 },
        frequency: 110,
        quantity: 1,
      })
      .setDepth(42);
    this.snowEmitter.setParticleTint(WEATHER_PALETTES.night.snowTint);
  }

  /** Construye encabezado del Panel de Minijuegos destacando el modo competitivo con ranking. */
  private buildHeader(): void {
    const { width } = this.scale;
    const cx = width / 2;

    const topBar = this.add.graphics().setDepth(48);
    topBar.fillStyle(0x0a1628, 0.9);
    topBar.fillRoundedRect(28, 18, width - 56, 92, 16);
    topBar.lineStyle(2.5, 0xf2c14e, 0.92);
    topBar.strokeRoundedRect(28, 18, width - 56, 92, 16);

    this.add
      .text(cx, 46, '★  PANEL DE MINIJUEGOS • MODO RANKING  ★', {
        fontFamily: 'system-ui, sans-serif',
        fontSize: '28px',
        fontStyle: 'bold',
        color: '#ffe082',
      })
      .setOrigin(0.5)
      .setDepth(50);

    this.add
      .text(
        cx,
        82,
        'Juega en Modo Minijuego con límite de 3 vidas y registra tu puntaje en el ranking oficial',
        {
          fontFamily: 'system-ui, sans-serif',
          fontSize: '14px',
          fontStyle: 'bold',
          color: '#b7dbf7',
        }
      )
      .setOrigin(0.5)
      .setDepth(50);
  }

  /** Dibuja las tarjetas de minijuegos en una cuadrícula 2×2 a la izquierda del panel. */
  private buildMinigameCards(): void {
    const startX = 246;
    const startY = 250;
    const colStep = 414;
    const rowStep = 214;
    const cardW = 392;
    const cardH = 192;

    MINIGAME_CATALOG.forEach((spec, idx) => {
      const col = idx % 2;
      const row = Math.floor(idx / 2);
      const x = startX + col * colStep;
      const y = startY + row * rowStep;

      const card = this.add.container(x, y).setDepth(52);
      const bg = this.add.graphics();

      const drawCard = (hovered: boolean): void => {
        bg.clear();
        bg.fillStyle(spec.available ? (hovered ? 0x16314f : 0x10233a) : 0x0d1929, 0.95);
        bg.fillRoundedRect(-cardW / 2, -cardH / 2, cardW, cardH, 16);
        bg.lineStyle(
          hovered && spec.available ? 3.5 : 2.5,
          spec.available ? spec.accentColor : 0x354d66,
          spec.available ? 1 : 0.7
        );
        bg.strokeRoundedRect(-cardW / 2, -cardH / 2, cardW, cardH, 16);
      };
      drawCard(false);

      const badgeBg = this.add.graphics();
      badgeBg.fillStyle(spec.available ? 0xb72830 : 0x243447, 1);
      badgeBg.fillRoundedRect(-cardW / 2 + 16, -cardH / 2 + 16, cardW - 32, 26, 8);

      const badgeText = this.add
        .text(0, -cardH / 2 + 29, spec.badge, {
          fontFamily: 'system-ui, sans-serif',
          fontSize: '11px',
          fontStyle: 'bold',
          color: spec.available ? '#ffe680' : '#8aa2ba',
        })
        .setOrigin(0.5);

      const titleText = this.add
        .text(-cardW / 2 + 20, -cardH / 2 + 56, spec.title, {
          fontFamily: 'system-ui, sans-serif',
          fontSize: '21px',
          fontStyle: 'bold',
          color: spec.available ? '#ffffff' : '#8ea3b8',
        })
        .setOrigin(0, 0);

      const descText = this.add
        .text(-cardW / 2 + 20, -cardH / 2 + 88, spec.subtitle, {
          fontFamily: 'system-ui, sans-serif',
          fontSize: '13px',
          color: spec.available ? '#cbe4fa' : '#748a9e',
          wordWrap: { width: cardW - 40 },
          lineSpacing: 4,
        })
        .setOrigin(0, 0);

      card.add([bg, badgeBg, badgeText, titleText, descText]);

      if (spec.available) {
        const playBtn = new TacticalButton(this, 0, cardH / 2 - 28, {
          label: '▶  Jugar en Modo Minijuego',
          width: 268,
          height: 36,
          accentColor: 0x2fb36c,
          active: true,
          onClick: () => this.launchFromMinigamePanel(spec),
        });
        card.add(playBtn);

        const hitZone = this.add
          .zone(0, -14, cardW, cardH - 44)
          .setInteractive({ useHandCursor: true });
        hitZone.on('pointerover', () => drawCard(true));
        hitZone.on('pointerout', () => drawCard(false));
        hitZone.on('pointerdown', () => this.launchFromMinigamePanel(spec));
        card.add(hitZone);
      }
    });
  }

  /** Construye el panel lateral derecho con los mejores puntajes del ranking. */
  private buildRankingSidebar(): void {
    const panelX = 1068;
    const panelY = 357;
    const panelW = 368;
    const panelH = 406;

    const frame = this.add.graphics().setDepth(50);
    frame.fillStyle(0x0c1b2e, 0.94);
    frame.fillRoundedRect(panelX - panelW / 2, panelY - panelH / 2, panelW, panelH, 16);
    frame.lineStyle(2.5, 0x5c9ce6, 0.92);
    frame.strokeRoundedRect(panelX - panelW / 2, panelY - panelH / 2, panelW, panelH, 16);

    this.add
      .text(panelX, panelY - panelH / 2 + 28, '★  TOP RANKING  ★', {
        fontFamily: 'system-ui, sans-serif',
        fontSize: '19px',
        fontStyle: 'bold',
        color: '#ffe082',
      })
      .setOrigin(0.5)
      .setDepth(52);

    this.add
      .text(panelX, panelY - panelH / 2 + 54, 'Mejores puntajes en Modo Minijuego', {
        fontFamily: 'system-ui, sans-serif',
        fontSize: '12px',
        color: '#9ec5e6',
      })
      .setOrigin(0.5)
      .setDepth(52);

    this.rankingListText = this.add
      .text(panelX - panelW / 2 + 24, panelY - panelH / 2 + 86, 'Cargando marcador...', {
        fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
        fontSize: '13px',
        fontStyle: 'bold',
        color: '#d9f0ff',
        lineSpacing: 12,
      })
      .setOrigin(0, 0)
      .setDepth(52);
  }

  /** Consulta el ranking (API con respaldo local) y renderiza el Top 8. */
  private async loadRankingPreview(): Promise<void> {
    const entries = await fetchRankingEntries();
    if (!this.scene.isActive() || !this.rankingListText) return;
    this.renderRankingEntries(entries);
  }

  /** Pinta las filas del ranking en la barra lateral derecha. */
  private renderRankingEntries(entries: readonly RankingEntry[]): void {
    if (entries.length === 0) {
      this.rankingListText.setText(
        'Aún no hay puntajes registrados.\n\n¡Inicia Patrulla Invernal\npara estrenar el ranking!'
      );
      return;
    }

    const lines = entries.slice(0, 8).map((entry, idx) => {
      const pos = String(idx + 1).padStart(2, ' ');
      const name = entry.nombre.slice(0, 14).padEnd(14, ' ');
      const pts = String(entry.puntaje).padStart(5, ' ');
      return `#${pos}  ${name}  ${pts} pts`;
    });
    this.rankingListText.setText(lines.join('\n'));
  }

  /** Construye botones inferiores de navegación del panel. */
  private buildFooter(): void {
    const { width } = this.scale;

    new TacticalButton(this, 148, 660, {
      label: '← Inicio Kiosco [ESC]',
      width: 210,
      height: 44,
      accentColor: 0x5c9ce6,
      onClick: () => this.goToKioskAttract(),
    }).setDepth(54);

    new TacticalButton(this, width - 166, 660, {
      label: 'Ir a Carta (Historia)',
      width: 224,
      height: 44,
      accentColor: 0xd8a33a,
      onClick: () => this.goToStoryLetter(),
    }).setDepth(54);
  }

  /** Configura atajos de teclado para iniciar Patrulla o volver al inicio. */
  private bindKeyboardShortcuts(): void {
    const kb = this.input.keyboard;
    if (!kb) return;

    kb.on('keydown-ENTER', () => {
      const firstAvailable = MINIGAME_CATALOG.find((m) => m.available);
      if (firstAvailable) this.launchFromMinigamePanel(firstAvailable);
    });
    kb.on('keydown-ESC', () => this.goToKioskAttract());
  }

  /**
   * Inicia el minijuego seleccionado configurando explícitamente `gameMode = 'minigame'`
   * y `launchSource = 'minigames_panel'` (3 vidas y ranking habilitado).
   */
  private launchFromMinigamePanel(spec: MinigameCardSpec): void {
    if (this.isTransitioning || !spec.available || !spec.targetScene) return;
    this.isTransitioning = true;

    this.registry.set({
      kioskMode: true,
      gameMode: 'minigame',
      launchSource: 'minigames_panel',
      rankingMode: true,
      christmasLetter: null,
    });

    this.cameras.main.fadeOut(280, 6, 10, 18);
    this.cameras.main.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, () => {
      this.scene.start(SCENE_KEYS.CHARACTER_SELECT, {
        targetScene: spec.targetScene,
        backScene: SCENE_KEYS.MINIGAME_PANEL,
        requiresVehicle: spec.requiresVehicle ?? true,
        missionTitle: `${spec.title} (Modo Minijuego)`,
      });
    });
  }

  /** Regresa al protector principal del kiosco. */
  private goToKioskAttract(): void {
    if (this.isTransitioning) return;
    this.isTransitioning = true;
    this.cameras.main.fadeOut(240, 6, 10, 18);
    this.cameras.main.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, () => {
      this.scene.start(SCENE_KEYS.KIOSK_ATTRACT);
    });
  }

  /** Lleva al visitante a la experiencia de Carta Navideña (Modo Historia). */
  private goToStoryLetter(): void {
    if (this.isTransitioning) return;
    this.isTransitioning = true;
    this.registry.set({
      kioskMode: true,
      gameMode: 'story',
      launchSource: 'letter',
      rankingMode: false,
    });
    this.cameras.main.fadeOut(240, 6, 10, 18);
    this.cameras.main.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, () => {
      this.scene.start(SCENE_KEYS.LETTER_CREATOR);
    });
  }

  public update(_time: number, delta: number): void {
    this.worldMap.update(delta, 0);
  }
}
