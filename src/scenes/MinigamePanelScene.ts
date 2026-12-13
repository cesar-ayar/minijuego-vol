// MinigamePanelScene: Panel de selección de minijuegos (activa Modo Minijuego con 3 vidas y ranking)

import Phaser from 'phaser';
import { WEATHER_PALETTES } from '@/config/weather';
import { MINIGAME_CATALOG, type MinigameSpec } from '@/rules/minigameCatalog';
import {
  RANKING_FILTER_OPTIONS,
  fetchRankingEntries,
  filterRankingEntries,
  formatRankingRows,
  getRankingFilterOption,
  type RankingEntry,
  type RankingGameFilter,
} from '@/rules/patrolRanking';
import { ATLAS_KEYS, SCENE_KEYS } from '@/types/game';
import { TacticalButton } from '@/ui/TacticalButton';
import { WinterWorldMap } from '@/world/WinterWorldMap';

/**
 * Panel oficial de minijuegos para acceso directo en kiosco.
 * Todo minijuego iniciado desde aquí se configura automáticamente en `gameMode = 'minigame'`
 * (3 vidas y tabla de ranking habilitada).
 */
export class MinigamePanelScene extends Phaser.Scene {
  private worldMap!: WinterWorldMap;
  private snowEmitter!: Phaser.GameObjects.Particles.ParticleEmitter;
  private rankingSubtitleText!: Phaser.GameObjects.Text;
  private rankingListText!: Phaser.GameObjects.Text;
  private rankingLegendText!: Phaser.GameObjects.Text;
  private rankingEntries: RankingEntry[] = [];
  private rankingLoaded = false;
  private activeRankingFilter: RankingGameFilter = 'all';
  private filterTabRedraws = new Map<RankingGameFilter, () => void>();
  private isTransitioning = false;

  constructor() {
    super(SCENE_KEYS.MINIGAME_PANEL);
  }

  public init(): void {
    this.isTransitioning = false;
    this.rankingEntries = [];
    this.rankingLoaded = false;
    this.activeRankingFilter = 'all';
    this.filterTabRedraws.clear();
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

  /** Construye el panel lateral derecho con los mejores puntajes y filtros por minijuego. */
  private buildRankingSidebar(): void {
    const panelX = 1068;
    const panelY = 357;
    const panelW = 368;
    const panelH = 406;
    const panelTop = panelY - panelH / 2;
    const panelBottom = panelY + panelH / 2;

    const frame = this.add.graphics().setDepth(50);
    frame.fillStyle(0x0c1b2e, 0.94);
    frame.fillRoundedRect(panelX - panelW / 2, panelTop, panelW, panelH, 16);
    frame.lineStyle(2.5, 0x5c9ce6, 0.92);
    frame.strokeRoundedRect(panelX - panelW / 2, panelTop, panelW, panelH, 16);

    this.add
      .text(panelX, panelTop + 26, '★  TOP RANKING  ★', {
        fontFamily: 'system-ui, sans-serif',
        fontSize: '19px',
        fontStyle: 'bold',
        color: '#ffe082',
      })
      .setOrigin(0.5)
      .setDepth(52);

    this.rankingSubtitleText = this.add
      .text(panelX, panelTop + 50, 'Global • 4 minijuegos disponibles', {
        fontFamily: 'system-ui, sans-serif',
        fontSize: '12px',
        fontStyle: 'bold',
        color: '#9ec5e6',
      })
      .setOrigin(0.5)
      .setDepth(52);

    // Barra de pestañas interactivas para filtrar por Todos o por cada uno de los 4 minijuegos
    const tabW = 64;
    const tabH = 26;
    const tabGap = 4;
    const totalTabsW =
      RANKING_FILTER_OPTIONS.length * tabW + (RANKING_FILTER_OPTIONS.length - 1) * tabGap;
    const firstTabX = panelX - totalTabsW / 2 + tabW / 2;
    const tabY = panelTop + 80;

    RANKING_FILTER_OPTIONS.forEach((option, index) => {
      const tx = firstTabX + index * (tabW + tabGap);
      const tabContainer = this.add.container(tx, tabY).setDepth(53);
      const tabBg = this.add.graphics();
      const tabLabel = this.add
        .text(0, 0, option.shortLabel, {
          fontFamily: 'system-ui, sans-serif',
          fontSize: '11px',
          fontStyle: 'bold',
          color: '#d9f0ff',
        })
        .setOrigin(0.5);

      let hovered = false;
      const redraw = (): void => {
        const isActive = this.activeRankingFilter === option.id;
        tabBg.clear();
        tabBg.fillStyle(
          isActive ? option.accentColor : hovered ? 0x1e3958 : 0x132842,
          isActive ? 1 : 0.96
        );
        tabBg.fillRoundedRect(-tabW / 2, -tabH / 2, tabW, tabH, 7);
        tabBg.lineStyle(1.5, isActive ? 0xffffff : option.accentColor, isActive ? 0.95 : 0.65);
        tabBg.strokeRoundedRect(-tabW / 2, -tabH / 2, tabW, tabH, 7);
        tabLabel.setColor(isActive ? '#0a1628' : '#e1f2ff');
      };

      this.filterTabRedraws.set(option.id, redraw);
      redraw();

      const hitZone = this.add
        .zone(0, 0, tabW, tabH)
        .setInteractive({ useHandCursor: true });
      hitZone.on('pointerover', () => {
        hovered = true;
        redraw();
      });
      hitZone.on('pointerout', () => {
        hovered = false;
        redraw();
      });
      hitZone.on('pointerdown', () => {
        this.setRankingFilter(option.id);
      });

      tabContainer.add([tabBg, tabLabel, hitZone]);
    });

    this.rankingListText = this.add
      .text(panelX - panelW / 2 + 22, panelTop + 106, 'Cargando marcador...', {
        fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace',
        fontSize: '13px',
        fontStyle: 'bold',
        color: '#d9f0ff',
        lineSpacing: 11,
      })
      .setOrigin(0, 0)
      .setDepth(52);

    this.rankingLegendText = this.add
      .text(
        panelX,
        panelBottom - 26,
        'PATR: Patrulla • TALL: Taller • FARO: Faroles • NIEV: Nieve\nUsa clic o [← / →] para filtrar el marcador',
        {
          fontFamily: 'system-ui, sans-serif',
          fontSize: '10px',
          color: '#8bb4d6',
          align: 'center',
          lineSpacing: 3,
        }
      )
      .setOrigin(0.5)
      .setDepth(52);
  }

  /** Cambia el filtro activo del ranking y refresca las filas visibles. */
  private setRankingFilter(filter: RankingGameFilter): void {
    if (this.activeRankingFilter === filter && this.rankingLoaded) return;
    this.activeRankingFilter = filter;
    this.filterTabRedraws.forEach((redraw) => redraw());
    this.renderRankingEntries();
  }

  /** Avanza o retrocede entre los filtros del ranking con teclado. */
  private cycleRankingFilter(delta: -1 | 1): void {
    const idx = RANKING_FILTER_OPTIONS.findIndex((o) => o.id === this.activeRankingFilter);
    const nextIdx =
      (idx + delta + RANKING_FILTER_OPTIONS.length) % RANKING_FILTER_OPTIONS.length;
    this.setRankingFilter(RANKING_FILTER_OPTIONS[nextIdx].id);
  }

  /** Consulta el ranking (API con respaldo local) y renderiza el Top 8 filtrado. */
  private async loadRankingPreview(): Promise<void> {
    const entries = await fetchRankingEntries();
    if (!this.scene.isActive() || !this.rankingListText) return;
    this.rankingEntries = entries;
    this.rankingLoaded = true;
    this.renderRankingEntries();
  }

  /** Pinta las filas del ranking según el filtro activo, destacando el juego en vista global. */
  private renderRankingEntries(): void {
    const filterOption = getRankingFilterOption(this.activeRankingFilter);
    const isGlobal = this.activeRankingFilter === 'all';
    const filtered = filterRankingEntries(this.rankingEntries, this.activeRankingFilter);

    this.rankingSubtitleText.setText(
      isGlobal ? 'Global • 4 minijuegos disponibles' : `${filterOption.label} • Top 8`
    );
    this.rankingLegendText.setText(
      isGlobal
        ? 'PATR: Patrulla • TALL: Taller • FARO: Faroles • NIEV: Nieve\nUsa clic o [← / →] para filtrar por minijuego'
        : `Mostrando campo juego: ${filterOption.label}\nUsa clic o [← / →] para cambiar de vista`
    );

    if (!this.rankingLoaded) {
      this.rankingListText.setText('Cargando marcador...');
      return;
    }

    if (filtered.length === 0) {
      this.rankingListText.setText(
        isGlobal
          ? 'Aún no hay puntajes registrados.\n\n¡Inicia un minijuego\npara estrenar el ranking!'
          : `Sin puntajes todavía en\n${filterOption.label}.\n\n¡Juega ahora para ser #1!`
      );
      return;
    }

    const lines = formatRankingRows(filtered, {
      limit: 8,
      includeGameTag: isGlobal,
      nameWidth: isGlobal ? 11 : 17,
      scoreWidth: 5,
      scoreSuffix: isGlobal ? '' : ' pts',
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

  /** Configura atajos de teclado para iniciar minijuegos disponibles o volver al inicio. */
  private bindKeyboardShortcuts(): void {
    const kb = this.input.keyboard;
    if (!kb) return;

    kb.on('keydown-ENTER', () => {
      const firstAvailable = MINIGAME_CATALOG.find((m) => m.available);
      if (firstAvailable) this.launchFromMinigamePanel(firstAvailable);
    });
    kb.on('keydown-ONE', () => {
      const spec = MINIGAME_CATALOG[0];
      if (spec?.available) this.launchFromMinigamePanel(spec);
    });
    kb.on('keydown-TWO', () => {
      const spec = MINIGAME_CATALOG[1];
      if (spec?.available) this.launchFromMinigamePanel(spec);
    });
    kb.on('keydown-THREE', () => {
      const spec = MINIGAME_CATALOG[2];
      if (spec?.available) this.launchFromMinigamePanel(spec);
    });
    kb.on('keydown-FOUR', () => {
      const spec = MINIGAME_CATALOG[3];
      if (spec?.available) this.launchFromMinigamePanel(spec);
    });
    kb.on('keydown-LEFT', () => this.cycleRankingFilter(-1));
    kb.on('keydown-RIGHT', () => this.cycleRankingFilter(1));
    kb.on('keydown-ESC', () => this.goToKioskAttract());
  }

  /**
   * Inicia el minijuego seleccionado configurando explícitamente `gameMode = 'minigame'`
   * y `launchSource = 'minigames_panel'` (3 vidas y ranking habilitado).
   */
  private launchFromMinigamePanel(spec: MinigameSpec): void {
    if (this.isTransitioning || !spec.available || !spec.targetScene) return;
    this.isTransitioning = true;

    this.registry.set({
      kioskMode: true,
      gameMode: 'minigame',
      launchSource: 'minigames_panel',
      rankingMode: true,
      selectedMinigameId: spec.id,
      christmasLetter: null,
    });

    this.cameras.main.fadeOut(280, 6, 10, 18);
    this.cameras.main.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, () => {
      this.scene.start(SCENE_KEYS.CHARACTER_SELECT, {
        targetScene: spec.targetScene,
        backScene: SCENE_KEYS.MINIGAME_PANEL,
        requiresVehicle: spec.requiresVehicle,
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
