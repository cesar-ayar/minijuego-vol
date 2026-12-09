# Art direction brief — Plan Navidad-III-E (Vistas de Personajes)

## Game frame

- Player fantasy: Niños colaboran con Comandante Santa, Sargento Bravo y Sargento Victoria en misiones tácticas navideñas desde kioscos de escritorio.
- Core verbs: Abordar vehículos tácticos, saltar obstáculos, caminar/patrullar, correr, saludar militarmente, aprobar misión (pulgar arriba), revisar órdenes en tableta militar en marcha.
- Engine and renderer: Phaser 4 (WebGL2) en canvas `1280x720` con `Phaser.Scale.FIT`, 60 FPS.
- Target platforms: Kioscos de escritorio (ratón/teclado, soporte táctil secundario).
- Camera/view/facing: Vista 2D ortográfica lateral y frontal para compositing sobre escenarios paralaje y vehículos tácticos:
  - `salute`, `thumbsup`: vista frontal (`front`) mirando al jugador.
  - `board_car`, `jump`, `walk`, `run`, `walk_tablet`: vista lateral / tres cuartos mirando a la derecha (`right`, espejeable horizontalmente en motor para `left`).
- Native viewport and common display scale: `1280x720`, sprites de personaje renderizados a escala `~0.56` desde atlas (`~180–220 px` ancho × `~325–345 px` alto en atlas, `~185 px` en pantalla).
- Typical asset size on screen: `~105–130 px` de ancho × `~185–200 px` de alto.

## Visual system

- Shape language: Proporciones chibi/cartoon heroicas (~1:2.2 cabeza a cuerpo), siluetas robustas y amigables, extremidades legibles y botas tácticas anchas.
- Silhouette priorities: Gorra táctica con visera, bigote/barba o chongo distintivo, chaleco táctico oscuro, postura de acción inconfundible incluso reducida al 25%.
- Value structure: Colores saturados limpios de rango medio-alto con chaleco carbón/verde oscuro para contraste y piel cálida luminosa.
- Palette roles and exact swatches:
  - Contorno universal (*ink*): negro carbón `#15181C` uniforme y nítido.
  - **Santa:** camuflaje navideño rojo `#B9342B` + verde oliva `#4E6B3A` + verde bosque `#2E4629`, barba/pelo/puños de peluche blanco `#F4F6F8` con sombra fría `#CBD4DE`, chaleco verde oscuro `#2F422D`, guantes oliva `#445638`, hebilla dorada `#E8C14F`, botas café oscuro `#47362D`.
  - **Bravo y Victoria:** camuflaje digital mexicano verde oliva `#6F7E56` + arena `#B5AE88` + verde oscuro `#3D4A34`, chaleco táctico carbón `#252A30`, piel cálida `#E3A47E` con sombra `#C47F5B`, botas oliva-carbón `#383F34`, parches con bandera mexicana (verde `#006847`, blanco `#FFFFFF`, rojo `#CE1126`) e insignias circulares doradas/azules/naranjas.
  - **Tableta militar:** carcasa rugerizada carbón/oliva `#2B332C` con esquinas reforzadas `#1B201C` y brillo sutil de pantalla táctica verde-cian `#7EE6B8` (sin texto ilegible).
- Materials and surface cues: *Cel-shading* limpio de 2 pasos (color base + 1 sombra plana definida), sin texturas fotorrealistas ni ruido pictórico.
- Edge/line treatment: Contorno exterior e interior negro sólido de grosor medio-grueso (~4–6 px a 768 px de alto), limpio y continuo.
- Lighting direction and contrast: Luz principal suave frontal-superior izquierda; sombreado plano sutil en lado opuesto y bajo visera/chaleco.
- Detail density and focal hierarchy: Rostro y acción principal con máxima claridad; parches de uniforme consistentes con `V_Bravo_Victoria.jpg` y `V_Santa.jpg` sin microdetalles ruidosos.
- Motion character: Enérgico, claro y amigable para público infantil; poses clave con arcos y separación clara de extremidades (sin brazos fusionados al torso).
- Explicit exclusions: Sin texto ni etiquetas flotantes, sin vehículos ni fondos dibujados, sin suelo/sombras proyectadas en el piso, sin marcos ni cuadrículas, sin firmas, sin armas de fuego, sin texto garabateado en la tableta.

## Technical contract

- Asset dimensions/aspect: `640x768` px (múltiplo de 4 para WebGL2, espacio amplio para zancadas, saltos y brazos levantados sin recortes).
- Alpha/background: PNG RGBA8888 con canal alfa real y fondo 100% transparente (verificado con `asset_report.py --require-alpha`, sin tablero falso ni halos grises).
- Grid/tile/frame size: 1 pose clave por archivo PNG individual.
- Anchor/pivot/baseline: Bottom-center (`origin(0.5, 1.0)`); línea base de botas en `y = 754` para poses en suelo (`board_car` pie de apoyo, `walk`, `run`, `salute`, `thumbsup`, `walk_tablet`) y elevada (`y ≈ 690`) para `jump`. Altura de personaje normalizada (~680 px de gorra a suela).
- Filtering/mipmaps/compression: Filtrado bilineal en WebGL2 con extrusión de 2 px al empaquetar en atlas.
- Color space: sRGB.
- Texture/poly/material budgets: PNG optimizado listo para empaquetado en Texture Atlas de Phaser 4 (`scripts/build-atlas.py`).
- Naming and folders:
  - `assets/characters/{santa,bravo,victoria}/{char}_{pose}.png`
  - Poses: `board_car`, `jump`, `walk`, `run`, `salute`, `thumbsup`, `walk_tablet`
  - Hojas de contacto: `assets/characters/{char}_preview_sheet.png` y `assets/characters/all_characters_preview.png`.
  - UI / utilería de carta (pendiente): `assets/ui/letter_stamp.png` (`512x512` RGBA, pivote `center`, sello circular navideño militar para `LetterCreatorScene`).

## Visual target

- Approved seed/reference paths:
  - `imagenes/V_Santa.jpg` (fila inferior: turnaround canónico de Comandante Santa)
  - `imagenes/V_Bravo_Victoria.jpg` (fila superior: Sargento Bravo; fila inferior: Sargento Victoria)
  - `scripts/overrides/bravo_full_salute.png` y `scripts/overrides/victoria_full_salute.png` (poses de saludo ya aprobadas en el proyecto)
- Required do/don't examples:
  - DO: Mantener proporciones chibi idénticas, contorno negro uniforme, uniforme y parches fieles al turnaround, extremidades bien separadas del torso para lectura clara de silueta.
  - DON'T: Cambiar estilo a realista/3D, omitir gorra/bigote/barba/chongo, dibujar el vehículo en `board_car`, dejar halos grises o texto corrupto en la tableta, no cambiar los nombres de VICTORIA y BRAVO.
- Native-scale gameplay capture: Revisión mediante hojas de contacto (`build_preview_sheet.py`) y validación de usuario en escena del juego a `1280x720`.
- Approval owner/date: Pendiente revisión final de usuario en ejecución (2026-12-08).
