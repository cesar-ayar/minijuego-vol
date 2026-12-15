import { defineConfig } from 'vite';
import { resolve } from 'node:path';

// Configuración de Vite optimizada para Phaser 4 y kiosco WebGL2 (1280x720)
export default defineConfig({
  resolve: {
    alias: {
      '@': resolve(__dirname, 'src'),
    },
  },
  server: {
    port: 5173,
    strictPort: false,
    proxy: {
      // Redirige las llamadas de ranking, correo y QR hacia el servidor Node local durante desarrollo
      '/api': {
        target: process.env.VITE_API_PROXY_TARGET || 'http://127.0.0.1:3001',
        changeOrigin: true,
      },
    },
  },
  build: {
    target: 'es2022',
    sourcemap: false,
    rollupOptions: {
      output: {
        // Separa Phaser en un chunk dedicado para aprovechar la caché del navegador
        manualChunks: {
          phaser: ['phaser'],
        },
      },
    },
  },
});
