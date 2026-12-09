/// <reference types="vite/client" />

// Tipado de variables de entorno expuestas al cliente por Vite
interface ImportMetaEnv {
  /** Distancia objetivo por defecto del Modo Historia en metros (200 a 20000). */
  readonly VITE_STORY_DISTANCE_METERS?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
