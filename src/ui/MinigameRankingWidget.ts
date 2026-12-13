// Widget DOM reutilizable de envío y consulta multi-juego para el ranking oficial en Modo Minijuego

import type Phaser from 'phaser';
import {
  fetchRankingEntries,
  filterRankingEntries,
  formatRankingRows,
  getRankingGameDisplayName,
  submitRankingScore,
  type RankingEntry,
} from '@/rules/patrolRanking';

/** Parámetros para montar el widget de ranking en el modal de fin de partida de un minijuego. */
export interface MountMinigameRankingWidgetOptions {
  scene: Phaser.Scene;
  centerX: number;
  centerY: number;
  /** Nombre oficial del campo `juego` a registrar y filtrar por defecto. */
  gameName: string;
  /** Puntaje final de la partida en curso. */
  score: number;
  /** Color de acento en formato CSS hexadecimal para el borde del campo y pestaña activa. */
  accentHex: string;
  /** Color de fondo del contenedor en formato CSS RGBA. */
  backgroundCss?: string;
  /** Profundidad Phaser del elemento DOM (por defecto `86`). */
  depth?: number;
  /** Notifica cuando el jugador escribe su nombre para pausar atajos de teclado de la escena. */
  onTypingChange?: (typing: boolean) => void;
}

type WidgetViewMode = 'game' | 'all';

/**
 * Monta el widget DOM de registro y consulta del ranking oficial con selector de vista
 * entre el minijuego actual (`Este juego`) y la tabla combinada de los 4 minijuegos (`Global`).
 */
export function mountMinigameRankingWidget(
  options: MountMinigameRankingWidgetOptions
): Phaser.GameObjects.DOMElement {
  const {
    scene,
    centerX,
    centerY,
    gameName,
    score,
    accentHex,
    backgroundCss = 'rgba(7,19,36,0.96)',
    depth = 86,
    onTypingChange,
  } = options;

  const displayGameName = getRankingGameDisplayName(gameName);

  const html = `
    <div style="width:548px;background:${backgroundCss};border:2px solid #f2c14e;border-radius:12px;padding:10px 12px;box-sizing:border-box;font-family:system-ui,sans-serif;color:#eef7ff;">
      <div style="display:flex;gap:8px;align-items:center;margin-bottom:6px;">
        <input id="ranking-name-input" type="text" maxlength="20" placeholder="Tu nombre para el ranking..."
          style="flex:1;padding:7px 10px;border-radius:8px;border:1.5px solid ${accentHex};background:#0e2036;color:#ffffff;font-size:14px;font-weight:600;outline:none;" />
        <button id="ranking-save-btn" type="button"
          style="padding:8px 14px;border-radius:8px;border:none;background:#f2c14e;color:#102033;font-size:13px;font-weight:800;cursor:pointer;">
          ★ Guardar Ranking
        </button>
      </div>
      <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:5px;">
        <div id="ranking-status" style="font-size:12px;color:#ffe680;font-weight:700;min-height:16px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;"></div>
        <div style="display:flex;gap:4px;flex-shrink:0;">
          <button id="ranking-tab-game" type="button"
            style="padding:3px 9px;border-radius:6px;border:1px solid ${accentHex};background:${accentHex};color:#0a1628;font-size:11px;font-weight:800;cursor:pointer;">
            Este juego
          </button>
          <button id="ranking-tab-all" type="button"
            style="padding:3px 9px;border-radius:6px;border:1px solid #4a6b8c;background:#10233a;color:#cbe4fa;font-size:11px;font-weight:700;cursor:pointer;">
            Global (4)
          </button>
        </div>
      </div>
      <div id="ranking-top-list" style="font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:12px;color:#bde3ff;line-height:1.45;white-space:pre;">Cargando Top Ranking...</div>
    </div>
  `;

  const dom = scene.add.dom(centerX, centerY).createFromHTML(html).setDepth(depth);
  const root = dom.node as HTMLElement;
  const input = root.querySelector<HTMLInputElement>('#ranking-name-input');
  const saveBtn = root.querySelector<HTMLButtonElement>('#ranking-save-btn');
  const statusEl = root.querySelector<HTMLElement>('#ranking-status');
  const listEl = root.querySelector<HTMLElement>('#ranking-top-list');
  const tabGameBtn = root.querySelector<HTMLButtonElement>('#ranking-tab-game');
  const tabAllBtn = root.querySelector<HTMLButtonElement>('#ranking-tab-all');

  let viewMode: WidgetViewMode = 'game';
  let latestEntries: RankingEntry[] = [];
  let loaded = false;
  let savedStatusText = '';

  const applyTabStyles = (): void => {
    if (tabGameBtn) {
      const active = viewMode === 'game';
      tabGameBtn.style.background = active ? accentHex : '#10233a';
      tabGameBtn.style.color = active ? '#0a1628' : '#cbe4fa';
      tabGameBtn.style.borderColor = active ? accentHex : '#4a6b8c';
    }
    if (tabAllBtn) {
      const active = viewMode === 'all';
      tabAllBtn.style.background = active ? '#f2c14e' : '#10233a';
      tabAllBtn.style.color = active ? '#0a1628' : '#cbe4fa';
      tabAllBtn.style.borderColor = active ? '#f2c14e' : '#4a6b8c';
    }
  };

  const renderTop = (): void => {
    applyTabStyles();
    if (statusEl && !savedStatusText) {
      statusEl.textContent =
        viewMode === 'game'
          ? `Juego: ${displayGameName}`
          : 'Ranking Global • [PATR][TALL][FARO][NIEV]';
    }
    if (!listEl) return;
    if (!loaded) {
      listEl.textContent = 'Cargando Top Ranking...';
      return;
    }

    const filtered =
      viewMode === 'game'
        ? filterRankingEntries(latestEntries, displayGameName)
        : filterRankingEntries(latestEntries, 'all');

    if (filtered.length === 0) {
      listEl.textContent =
        viewMode === 'game'
          ? `Sin puntajes aún en ${displayGameName} — ¡sé el #1!`
          : 'Sin puntajes aún — ¡sé el #1 del ranking!';
      return;
    }

    const lines = formatRankingRows(filtered, {
      limit: 4,
      includeGameTag: viewMode === 'all',
      nameWidth: viewMode === 'all' ? 14 : 18,
      scoreWidth: 5,
      scoreSuffix: ' pts',
    });
    listEl.textContent = lines.join('\n');
  };

  renderTop();

  void fetchRankingEntries().then((entries) => {
    if (!scene.scene.isActive()) return;
    latestEntries = entries;
    loaded = true;
    renderTop();
  });

  if (tabGameBtn) {
    tabGameBtn.addEventListener('click', () => {
      viewMode = 'game';
      renderTop();
    });
  }
  if (tabAllBtn) {
    tabAllBtn.addEventListener('click', () => {
      viewMode = 'all';
      renderTop();
    });
  }

  if (input) {
    input.addEventListener('focus', () => onTypingChange?.(true));
    input.addEventListener('blur', () => onTypingChange?.(false));
    input.addEventListener('keydown', (evt) => evt.stopPropagation());
    input.addEventListener('keyup', (evt) => evt.stopPropagation());
  }

  if (saveBtn && input && statusEl) {
    let saved = false;
    saveBtn.addEventListener('click', () => {
      if (saved) return;
      saved = true;
      saveBtn.disabled = true;
      input.disabled = true;
      onTypingChange?.(false);
      savedStatusText = 'Guardando en ranking...';
      statusEl.textContent = savedStatusText;

      void submitRankingScore({
        nombre: input.value,
        juego: displayGameName,
        puntaje: score,
      }).then((result) => {
        if (!scene.scene.isActive()) return;
        latestEntries = result.entries;
        loaded = true;
        savedStatusText = `★ ¡Guardado! #${result.gameRankPosition} en este juego (#${result.rankPosition} global).`;
        statusEl.textContent = savedStatusText;
        renderTop();
      });
    });
  }

  return dom;
}
