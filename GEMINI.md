# Contexto y Reglas del Proyecto: Plan Navidad-III-E

## 1. Identidad y Propósito
- **Proyecto:** **Plan Navidad-III-E**, experiencia web interactiva navideña para niños enfocada en la **carta de Navidad**, el **pase de revista**, **4 minijuegos** adaptados a múltiples vehículos (con opción de modo ilimitado para ranking y ciclo suave de día/tarde/noche), un **ranking de posiciones** persistido en JSON mediante API y la entrega de un **comprobante oficial** con folio único (`PN3E-2026-XXXX`).
- **Entorno principal:** Kioscos en **computadoras de escritorio** (ratón y teclado como control principal; soporte táctil secundario).
- **Lienzo y escalado:** `1280x720` con `Phaser.Scale.FIT` centrado, optimizado a **60 FPS** con *cel-shading* limpio, contornos definidos, *Texture Atlas* agrupados por familia, piezas *cut-out* y `Phaser.Tweens`.

## 2. Rutas de Entrada y Modos de Juego
- **Ruta Completa:** Carta de Navidad + pase de revista + selección de vehículo y minijuego + recorrido sin *Game Over* punitivo + llegada con Santa (**Momento 4**) + comprobante con folio `PN3E-2026-XXXX` (**Momento 5**) y opción de enviar puntaje al ranking.
- **Ruta Exprés ("Jugar sin Carta"):** Acceso directo a elegir vehículo y minijuego omitiendo carta y pase de revista; opera con vidas/oportunidades y *Game Over* arcade. Tras finalizar (por *Game Over* o cierre), enlaza con llegada con Santa / cierre, ranking y reintento o relevo de kiosco.
- **Modo ilimitado para ranking:** Avance continuo por oleadas/ciclos con reciclaje de objetos (*object pooling*), dificultad escalonada gradual y transición suave de iluminación (día/tarde/noche) sin degradar el rendimiento ni la legibilidad.

## 3. Reparto y Guiones por Momento (6 guiones cortos por momento)
- **Momentos 1 (Llamado en el Cuartel) y 2 (Carta y Pase de Revista):** Guiados por **Teniente Bravo** y **Teniente Victoria** en `BriefingScene`.
- **Momento 3 (Despegue y Ruta):** Guiado por **Teniente Bravo** y **Teniente Victoria** en `ConvoyScene`, adaptado a los 4 minijuegos actuales y al vehículo seleccionado.
- **Momento 4 (Encuentro con Santa):** **Comandante Santa** aparece en la llegada final junto a Bravo y Victoria en `ConvoyScene`, cerrando la ruta o el intento de Ruta Exprés.
- **Momento 5 (Entrega del Comprobante, Ranking y Relevo de Kiosco):** En `CertificateScene`, muestra comprobante con folio `PN3E-2026-XXXX`, gestiona envío/consulta del ranking y limpia la sesión.

## 4. Vehículos y Los 4 Minijuegos (`ConvoyScene`)
- **Vehículos:** El Cheyenne táctico navideño (`3308031`) y demás unidades seleccionables, adaptados mediante configuración/adaptador (puntos de disparo/carga, luces/estela y animaciones de respuesta).
- **Minijuegos:**
  1. **Patrulla de Bolas de Nieve (*Shooter*):** Apuntar/disparar con ratón o `Espacio` contra hielo, montículos/blancos y amenazas (vidas en Ruta Exprés).
  2. **Taller Exprés de Regalos:** Armar y cargar paquetes hacia el vehículo elegido con clic o teclas rápidas.
  3. **Ruta de Faroles y Constelaciones:** Encender faroles y constelaciones en escenario nocturno/invernal para guiar el avance.
  4. **Clasificador Exprés de Cartas:** Clasificar cartas según *Esperanza*, *Entrega* y *Espíritu* con respuesta del vehículo elegido.

## 5. Arquitectura de Escenas (4 Escenas)
1. **`BootScene`:** Carga atlas por familia, audio/SFX y recursos base; inicializa estado limpio en `this.registry` y pasa a `BriefingScene`.
2. **`BriefingScene`:** Cubre Momentos 1 y 2, selector de Ruta Completa o Ruta Exprés, selección de vehículo/minijuego y acceso al ranking.
3. **`ConvoyScene`:** Cubre Momentos 3 y 4, ejecuta los 4 minijuegos (modo estándar o ilimitado para ranking, sin *Game Over* en Ruta Completa o con vidas/*Game Over* en Ruta Exprés) y enlaza con Santa.
4. **`CertificateScene`:** Cubre Momento 5, presenta comprobante (`PN3E-2026-XXXX`), gestiona ranking y purga la sesión.

## 6. Escenarios y Capas Paralaje
- **7 escenarios definidos:**
  1. *Cuartel y Estación de Despacho* (`BriefingScene` — Momentos 1 y 2)
  2. *Pista Nevada del Convoy* (`ConvoyScene` — Momento 3 y *Patrulla de Bolas de Nieve*)
  3. *Estación de Armado y Carga* (`ConvoyScene` — *Taller Exprés de Regalos*)
  4. *Cielo y Sendero de Constelaciones* (`ConvoyScene` — *Ruta de Faroles y Constelaciones*)
  5. *Centro de Clasificación Postal Navideña* (`ConvoyScene` — *Clasificador Exprés de Cartas*)
  6. *Estación de Encuentro con Santa* (`ConvoyScene` — Momento 4)
  7. *Salón de Comprobante y Marcador* (`CertificateScene` — Momento 5)
- Cada escenario utiliza capas escalonadas en paralaje (`0.0` fijo hasta `1.25` primer plano/HUD) con elementos reutilizables y limpieza de recursos.

## 7. Audio
- ***Loops* musicales:** `bgm_cuartel`, `bgm_convoy` y `bgm_encuentro_cierre`.
- **SFX:** Interfaz, carta, sello, ranking, folio, cierre de turno, radio de Bravo/Victoria, llegada de Santa, vehículos, *Game Over* exprés y efectos específicos de cada uno de los 4 minijuegos, con control de volumen/mute para kiosco.

## 8. Sesión Efímera y Ranking en JSON vía API
- **Sesión en `this.registry`:** Todos los datos del turno activo viven en `this.registry` y se purgan al finalizar el turno o al vencer el `idleTimeout`, devolviendo el kiosco a `BriefingScene`.
- **Ranking vía API:** Respaldado en `ranking.json` mediante **`GET /api/ranking`** y **`POST /api/ranking`**.
- **Campos del ranking:** Almacena únicamente `nombre`, `juego` y `puntaje` (más un identificador técnico si aplica), ordenado de mayor a menor `puntaje`. Nunca guardes deseos de la carta ni respuestas del pase de revista en el ranking.
- **Resiliencia:** Si la API falla o tarda, maneja el error sin bloquear el cierre del turno ni el comprobante.

## 9. Pila de Infraestructura y Tecnología
- **Motor de juego:** **Phaser 4** (escenas, *Texture Atlas*, *object pooling*, `Phaser.Tweens`, entrada de ratón/teclado y renderizado a 60 FPS en `1280x720`).
- **Framework web y API:** **Next.js** (aplicación web, integración del lienzo de Phaser en cliente y rutas de API `GET /api/ranking` y `POST /api/ranking` respaldadas en `ranking.json`).

## 10. Convenciones de Código y Control de Versiones
- **Comentarios en español:** Todo el código fuente deberá estar comentado en español de forma clara y concisa.
- **Commits:** Utilizar **Atomic Commits** (un único cambio lógico y autocontenido por commit) siguiendo el estándar **Conventional Commits** (`feat:`, `fix:`, `docs:`, `refactor:`, `chore:`, etc.).