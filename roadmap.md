# Roadmap de Pendientes — Plan Navidad-III-E

> **Última actualización:** 2026-12-09  
> **Estado base verificado:** `tsc --noEmit` sin errores, 25/25 pruebas unitarias pasando (`tests/*.test.ts`), flujo de Modo Historia completo con carta PNG, videos cinemáticos (`intro.mp4`, `fin.mp4`), selector de personaje/vehículo, minijuego `Patrulla Invernal` (Historia + Ranking 3 vidas) y siluetas de Bravo y Santa integradas en `atlas_characters`.

---

## Fase 1 — Arte de Personajes, Utilería y QA Visual (Alta prioridad)

### 1.1 Completar siluetas de Sargento Victoria
Todas las 7 poses de Sargento Victoria (`salute`, `board_car`, `jump`, `walk`, `run`, `thumbsup`, `walk_tablet`) están normalizadas en `assets/characters/victoria/` y empacadas en `public/assets/atlas_characters.{png,json}` (21 frames totales junto a Bravo y Santa):

- [x] Generar y normalizar (`640x768` RGBA, `bottom-center`, baseline `y=754`) `assets/characters/victoria/victoria_board_car.png`
- [x] Generar y normalizar (`--jump`, baseline elevado) `assets/characters/victoria/victoria_jump.png`
- [x] Generar y normalizar `assets/characters/victoria/victoria_walk.png`
- [x] Generar y normalizar `assets/characters/victoria/victoria_run.png`
- [x] Generar y normalizar `assets/characters/victoria/victoria_thumbsup.png`
- [x] Generar y normalizar `assets/characters/victoria/victoria_walk_tablet.png`
- [x] Regenerar `public/assets/atlas_characters.{png,json}` (solo atlas de personajes, 21 frames)
- [x] Actualizar estado a `ready` en `docs/asset-manifest.json` y hojas de contacto (`assets/characters/victoria_preview_sheet.png` y `all_characters_preview.png`)
- [x] Verificar en pruebas (`tests/characterPoses.test.ts`) que Victoria resuelve todas sus poses desde `atlas_characters`

### 1.2 Sello oficial de la carta
- [ ] Crear `assets/ui/letter_stamp.png` (`512x512` RGBA, pivote `center`, estilo circular rojo/dorado sin texto corrupto) registrado como `letter-official-stamp` en `docs/asset-manifest.json`
- [ ] Integrar el sello en `src/scenes/LetterCreatorScene.ts` y en el render PNG de `src/rules/letterCardRenderer.ts`

### 1.3 Revisión en motor y retoques de QA
- [ ] Validar en ejecución (`1280x720`) las 13 poses nuevas de Santa y Bravo (`in_engine_reviewed: true` en `docs/asset-manifest.json`)
- [x] Limpiar texto menor heredado en el parche rojo de manga en `santa_board_car.png`, `santa_walk.png` y `santa_walk_tablet.png` (anotado en QA de `docs/asset-manifest.json`)

---

## Fase 2 — Sistema de Audio de Kiosco (Alta prioridad)

Actualmente solo existe audio embebido en `intro.mp4` y `fin.mp4`; `src/scenes/BootScene.ts` no precarga música ni efectos.

- [ ] Producir o integrar los 3 loops musicales definidos en `GEMINI.md`:
  - `bgm_cuartel` (protector de pantalla, carta y selección)
  - `bgm_convoy` (recorrido y minijuegos)
  - `bgm_encuentro_cierre` (encuentro con Santa y entrega de comprobante/carta)
- [ ] Integrar paquete de SFX:
  - Interfaz (hover, clic, confirmación, error)
  - Carta y cierre (escritura/sello, folio, envío/descarga, relevo de turno)
  - Personajes y vehículos (radio de Bravo/Victoria, llegada de Santa, arranque, sirenas, salto, rampa, choque)
  - Game Over exprés y efectos propios de cada minijuego
- [ ] Crear gestor centralizado de audio (transiciones con *fade*, ducking durante videos, control global de volumen y botón de silencio persistente en kiosco)
- [ ] Precargar pistas en `src/scenes/BootScene.ts` con manejo resiliente ante bloqueo de *autoplay* del navegador

---

## Fase 3 — Los 3 Minijuegos Pendientes (Prioridad media-alta)

En `src/rules/minigameCatalog.ts` solo `patrol` (`PatrolMissionScene`) está habilitado (`available: true`). Faltan los 3 minijuegos restantes junto con sus escenarios paralaje y reglas puras probadas:

### 3.1 Taller Exprés de Regalos (`gifts`)
- [x] Crear reglas puras en `src/rules/` (armado de paquetes, combos, ritmo de oleadas, 3 vidas en modo minijuego y sin *Game Over* punitivo en Modo Historia) + pruebas unitarias
- [x] Implementar escena dedicada con escenario *Estación de Armado y Carga* (capas paralaje y respuesta del vehículo elegido: Ocelot, Cheyenne o Humvee)
- [x] Habilitar `gifts` (`available: true`, `targetScene`) en `src/rules/minigameCatalog.ts` y conectar con `MinigamePanelScene` y flujo automático `ARRANCAR`

### 3.2 Ruta de Faroles y Constelaciones (`lanterns`)
- [x] Crear reglas puras en `src/rules/` (encendido de faroles, trazo de constelaciones, multiplicadores, dificultad progresiva) + pruebas unitarias
- [x] Implementar escena dedicada con escenario *Cielo y Sendero de Constelaciones* en estética nocturna/invernal
- [x] Habilitar `lanterns` (`available: true`, `targetScene`) en `src/rules/minigameCatalog.ts`

### 3.3 Patrulla de Bolas de Nieve — Shooter (`snowball`)
- [x] Crear reglas puras en `src/rules/snowballShooterGameplay.ts` (blancos navideños, muñecos lanzadores, globos dorados, Súper Ráfaga, oleadas, perfiles por vehículo, 3 vidas en modo minijuego y sin *Game Over* punitivo en Modo Historia) + pruebas unitarias (`tests/snowballShooterGameplay.test.ts`)
- [x] Implementar escena dedicada `src/scenes/SnowballShooterScene.ts` con escenario *Campo Invernal del Convoy* (capas paralaje, ciclo Día/Tarde/Noche, torreta apuntable con retroceso y *object pooling* a 60 FPS)
- [x] Habilitar `snowball` (`available: true`, `targetScene: 'SnowballShooterScene'`) en `src/rules/minigameCatalog.ts`, panel y ranking `[NIEV]`

### 3.4 Integración de ranking multi-juego
- [x] Verificar que el ranking permita filtrar o mostrar claramente el campo `juego` para los 4 minijuegos y que `selectAutomaticMinigame` distribuya uniformemente entre los disponibles

---

## Fase 4 — Backend Real: Ranking JSON, Correo SMTP y QR con Bucket S3 (Prioridad media-alta)

Servidor API ligero en Node.js (`server/`) con proxy `/api` en Vite (`vite.config.ts`) y soporte para servir `dist/` en producción:

- [x] Definir arquitectura de servidor ligero en Node (`server/index.ts`, `server/app.ts`) compatible con proxy Vite en desarrollo y estáticos `dist/` en kiosco
- [x] Implementar `GET /api/ranking` y `POST /api/ranking` respaldados en `ranking.json` (`server/rankingStore.ts`):
  - Escritura atómica (`tmp` + `rename`) y cola serializada para evitar corrupción o condiciones de carrera
  - Sanitización estricta y almacenamiento exclusivo de `id`, `nombre`, `juego` y `puntaje` (nunca deseos ni datos personales de la carta)
  - Orden descendente por `puntaje` y filtro opcional por `juego`
- [x] Implementar `POST /api/letter-email` (`server/emailService.ts`):
  - Validación de correo, firma binaria PNG y límite de tamaño del PNG (`imageDataUrl`)
  - Envío vía SMTP (`nodemailer`, variables documentadas en `.env.example`) adjuntando la carta PNG con folio `PN3E-2026-XXXX`
  - Respuesta tolerante a fallos (`503` si SMTP no está configurado -> respaldo `mailto:`) sin bloquear el cierre de turno en kiosco
- [x] Implementar `POST /api/letter-qr` (`server/s3LetterStorage.ts`, `server/qrService.ts`) e integración en `LetterDeliveryScene.ts`:
  - Subida del PNG validado a cualquier bucket compatible con S3 (AWS S3, Cloudflare R2, MinIO, Spaces, B2, OSS)
  - Soporte de URL prefirmada (bucket privado) o URL pública/CDN configurable en `.env.example`
  - Generación de código QR de alto contraste y modal escaneable en kiosco junto a correo y descarga PNG

---

## Fase 5 — Narrativa, Pase de Revista y Pulido de Kiosco (Prioridad media)

- [ ] Definir y alinear con `GEMINI.md` si se incorpora explícitamente el **pase de revista** previo a la misión y los **guiones cortos por momento** (Momentos 1 a 5) guiados por Bravo, Victoria y Comandante Santa
- [ ] Unificar rangos/nombres de personajes entre `GEMINI.md` (*Teniente Bravo/Victoria*) y `src/config/characters.ts` (*Sargento Bravo/Victoria*) según versión oficial aprobada
- [ ] Evaluar modo de disparo de bolas de nieve en `PatrolMissionScene` si se desea acercar `Patrulla Invernal` al perfil *shooter* descrito en `GEMINI.md`, o documentar su mecánica actual de salto/rampas como diseño definitivo
- [ ] Verificar que `src/kiosk/idleMonitor.ts` purgue completamente `this.registry`, timers, overlays DOM y videos al vencer inactividad en cualquier escena (incluidos los nuevos minijuegos)

---

## Fase 6 — Ingeniería, Pruebas y Despliegue en Kiosco (Prioridad baja-media)

- [x] Añadir script `"test"` en `package.json` (`node --test tests/*.test.ts`) y script combinado de validación (`npm run check`: `typecheck` + `test` + `build`)
- [ ] Ampliar cobertura de pruebas unitarias para `christmasLetter.ts`, `characterSelection.ts`, `vehicleSelection.ts`, `patrolRanking.ts` y los nuevos minijuegos
- [ ] Realizar prueba de rendimiento en equipo kiosco destino (`1280x720`, 60 FPS sostenidos, sin fugas de memoria/texturas tras múltiples ciclos de relevo)
- [ ] Documentar guía breve de operación de kiosco (variables de entorno `.env`, distancia del Modo Historia con `Ctrl+Shift+D`, respaldo/limpieza de `ranking.json` y configuración SMTP)
