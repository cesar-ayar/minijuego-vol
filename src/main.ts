// Punto de entrada de Operación Plan Navidad-III-E (Phaser 4 + WebGL2 + Vite)

import Phaser from 'phaser';
import './style.css';
import { attachKioskIdleMonitor } from '@/kiosk/idleMonitor';
import { BootScene } from '@/scenes/BootScene';
import { KioskAttractScene } from '@/scenes/KioskAttractScene';
import { IntroVideoScene } from '@/scenes/IntroVideoScene';
import { OutroVideoScene } from '@/scenes/OutroVideoScene';
import { LetterDeliveryScene } from '@/scenes/LetterDeliveryScene';
import { LetterCreatorScene } from '@/scenes/LetterCreatorScene';
import { MinigamePanelScene } from '@/scenes/MinigamePanelScene';
import { CharacterSelectScene } from '@/scenes/CharacterSelectScene';
import { VehicleSelectScene } from '@/scenes/VehicleSelectScene';
import { GarageShowroomScene } from '@/scenes/GarageShowroomScene';
import { PatrolMissionScene } from '@/scenes/PatrolMissionScene';
import { GiftWorkshopScene } from '@/scenes/GiftWorkshopScene';
import { LanternConstellationScene } from '@/scenes/LanternConstellationScene';
import { SnowballShooterScene } from '@/scenes/SnowballShooterScene';

// Configuración del motor Phaser 4 optimizada para WebGL2 y estilo ilustrado/vectorial nítido
const gameConfig: Phaser.Types.Core.GameConfig = {
  type: Phaser.WEBGL,
  parent: 'game-container',
  width: 1280,
  height: 720,
  backgroundColor: '#0c1726',
  dom: {
    createContainer: true,
  },
  scale: {
    mode: Phaser.Scale.FIT,
    autoCenter: Phaser.Scale.CENTER_BOTH,
    width: 1280,
    height: 720,
  },
  render: {
    antialias: true,
    antialiasGL: true,
    roundPixels: false,
    powerPreference: 'high-performance',
  },
  physics: {
    default: 'arcade',
    arcade: {
      gravity: { x: 0, y: 0 },
      debug: false,
    },
  },
  scene: [
    BootScene,
    KioskAttractScene,
    IntroVideoScene,
    LetterCreatorScene,
    MinigamePanelScene,
    CharacterSelectScene,
    VehicleSelectScene,
    GarageShowroomScene,
    PatrolMissionScene,
    GiftWorkshopScene,
    LanternConstellationScene,
    SnowballShooterScene,
    OutroVideoScene,
    LetterDeliveryScene,
  ],
};

// Inicializa una única instancia del juego en el contenedor del kiosco
const game = new Phaser.Game(gameConfig);

// Expone la instancia en desarrollo para pruebas QA y verificación en motor
if (import.meta.env.DEV) {
  (window as Window & { __PHASER_GAME__?: Phaser.Game }).__PHASER_GAME__ = game;
}

// Activa el retorno automático al protector de pantalla tras inactividad en el kiosco
attachKioskIdleMonitor(game);
