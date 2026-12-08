// Punto de entrada de Operación Plan Navidad-III-E (Phaser 4 + WebGL2 + Vite)

import Phaser from 'phaser';
import './style.css';
import { BootScene } from '@/scenes/BootScene';
import { GarageShowroomScene } from '@/scenes/GarageShowroomScene';
import { PatrolMissionScene } from '@/scenes/PatrolMissionScene';

// Configuración del motor Phaser 4 optimizada para WebGL2 y estilo ilustrado/vectorial nítido
const gameConfig: Phaser.Types.Core.GameConfig = {
  type: Phaser.WEBGL,
  parent: 'game-container',
  width: 1280,
  height: 720,
  backgroundColor: '#0c1726',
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
  scene: [BootScene, GarageShowroomScene, PatrolMissionScene],
};

// Inicializa una única instancia del juego en el contenedor del kiosco
new Phaser.Game(gameConfig);
