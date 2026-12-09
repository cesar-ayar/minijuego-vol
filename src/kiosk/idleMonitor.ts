// Monitor de inactividad para kiosco: purga sesión y vuelve al protector de pantalla tras idleTimeout

import Phaser from 'phaser';
import { DEFAULT_PLAYABLE_CHARACTER } from '@/rules/characterSelection';
import { SCENE_KEYS } from '@/types/game';

/** Tiempo de inactividad por defecto (90 segundos) antes de volver al protector de pantalla. */
const DEFAULT_IDLE_TIMEOUT_MS = 90_000;

/** Intervalo de revisión periódica del reloj de inactividad. */
const CHECK_INTERVAL_MS = 5_000;

/** Escenas protegidas que nunca deben interrumpirse por inactividad. */
const EXEMPT_SCENES = new Set<string>([
  SCENE_KEYS.BOOT,
  SCENE_KEYS.KIOSK_ATTRACT,
  SCENE_KEYS.INTRO_VIDEO,
  SCENE_KEYS.OUTRO_VIDEO,
]);

/**
 * Vincula un monitor global de inactividad al juego Phaser para operación en kiosco.
 * Ante falta de interacción (ratón, toque o teclado), purga la sesión en `registry`
 * y devuelve el kiosco limpiamente a `KioskAttractScene`.
 */
export function attachKioskIdleMonitor(
  game: Phaser.Game,
  idleTimeoutMs = DEFAULT_IDLE_TIMEOUT_MS
): () => void {
  let lastActivityAt = Date.now();

  const markActive = (): void => {
    lastActivityAt = Date.now();
  };

  const activityEvents: Array<keyof WindowEventMap> = [
    'pointerdown',
    'pointermove',
    'keydown',
    'wheel',
    'touchstart',
  ];
  for (const evt of activityEvents) {
    window.addEventListener(evt, markActive, { passive: true });
  }

  const intervalId = window.setInterval(() => {
    const elapsed = Date.now() - lastActivityAt;
    if (elapsed < idleTimeoutMs) return;

    const activeScenes = game.scene.getScenes(true);
    if (activeScenes.length === 0) return;

    // No interrumpe carga inicial, protector ya activo ni cinemática de apertura
    const isExempt = activeScenes.some((scene) => EXEMPT_SCENES.has(scene.scene.key));
    if (isExempt) {
      lastActivityAt = Date.now();
      return;
    }

    // Purga estado efímero de sesión antes del relevo de kiosco
    game.registry.set({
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

    // Detiene escenas activas y lanza limpiamente el protector de pantalla
    for (const scene of activeScenes) {
      game.scene.stop(scene.scene.key);
    }
    game.scene.start(SCENE_KEYS.KIOSK_ATTRACT);
    lastActivityAt = Date.now();
  }, CHECK_INTERVAL_MS);

  return () => {
    window.clearInterval(intervalId);
    for (const evt of activityEvents) {
      window.removeEventListener(evt, markActive);
    }
  };
}
