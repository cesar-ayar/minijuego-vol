# Prompts de Video — Intro Plan Navidad-III-E (6 Variantes)

Colección de **6 variantes de guion y prompt** para los videos de introducción del **Plan Navidad-III-E** (Momentos 1 y 2: bienvenida en el Cuartel General, carta de Navidad y pase de revista), diseñadas para durar **entre 12 y 15 segundos** cada una y mantener identidad visual, narrativa y vocal consistente.

---

## Contexto Visual y Referencias Obligatorias

- **Image 1 (Escenario de fondo):** `imagenes/fondos/F_Intro.jpeg` — Cuartel General del Plan Navidad-III-E (hangar invernal con lona oficial `"PLAN NAVIDAD-III-E / CUARTEL GENERAL"`, guirnaldas con luces cálidas y muérdago, dos árboles de Navidad con regalos, consolas de radar y mapa de constelaciones navideñas, pizarrones de rutas, grandes ventanales con montañas nevadas y noche estrellada, cajas y regalos en primer plano).
- **Image 2 (Personajes de referencia):** `imagenes/V_Bravo_Victoria.jpg` — Hoja oficial de **Bravo** y **Victoria**.
  - **CONSERVA LOS PERSONAJES IDÉNTICOS A LA REFERENCIA (`Image 2`)** en rostro, proporciones 2D caricatura, contornos negros definidos, cel-shading limpio, uniforme camuflaje pixelado verde, gorra táctica con barras, chaleco táctico negro con parches y bandera de México en manga.
  - **PORTANOMBRES OBLIGATORIO Y LEGIBLE EN EL PECHO DEL CHALECO TÁCTICO:**
    - El **hombre** (bigote negro poblado, gorra pixelada) **DEBE llevar el portanombre que dice `BRAVO`** en letras claras y legibles.
    - La **mujer** (cabello oscuro recogido en chongo bajo, gorra pixelada) **DEBE llevar el portanombre que dice `VICTORIA`** en letras claras y legibles.
- **Vehículo insignia (cuando aparece en escena):** Pick-up **Cheyenne 3308031** verde olivo táctico con matrícula `3308031`, luces navideñas multicolores, corona navideña con moño rojo al frente, torreta estroboscópica rojo/azul y regalos en batea (referencia opcional: `imagenes/V_Cheyenne.jpg`).

## Especificaciones Técnicas Base

- **Estilo:** Animación 2D caricatura, contornos definidos y cel-shading limpio.
- **Formato objetivo:** `1280x720` (16:9), `60 FPS`, iluminación navideña cálida interior con contraste nocturno invernal exterior.
- **Idioma:** Español latinoamericano claro y natural, apto para niños.
- **Duración por variante:** Entre `12` y `15` segundos.
- **Salida esperada:** `public/videos/intro/Intro_01.mp4` a `public/videos/intro/Intro_06.mp4`.

## Dirección de Voces y Actuación Vocal

- **Sargento Bravo:** Voz masculina juvenil-adulta, firme, clara y de tono militar amigable (estilo comandante de patrulla cercano y entusiasta). Dicción limpia, ritmo enérgico pero pausado para que los niños entiendan cada instrucción, proyectando autoridad cálida y espíritu de equipo.
- **Sargento Victoria:** Voz femenina clara, expresiva, cálida y resolutiva (estilo coordinadora de estación amable y ágil). Tono acogedor, cercano y motivador, con énfasis natural en las indicaciones prácticas de la carta y el pase de revista.
- **Comandante Santa (cuando participa):** Voz grave, cordial, pausada y festiva, transmitiendo alegría navideña sin exagerar.

## Prompt Negativo Compartido

<!-- negative_prompt:start -->
estilo 3D fotorrealista, fotografía real, anime borroso, proporciones humanas realistas, personajes alterados distintos a Image 2, portanombre ilegible, portanombre intercambiado, texto corrupto en el pecho, sin bigote en Bravo, cabello suelto en Victoria, letras deformes en la lona PLAN NAVIDAD-III-E, dedos extra, parpadeo severo, desenfoque de movimiento excesivo, marca de agua, subtítulos quemados
<!-- negative_prompt:end -->

---

## Variante 01 — Despacho de Cartas Navideñas (Intro_01)

- **ID:** `01`
- **Archivo salida:** `public/videos/intro/Intro_01.mp4`
- **Duración:** `15` segundos
- **Enfoque de escena:** Llegada clásica del Cheyenne 3308031 al centro del hangar y entrada con rebote elástico de Bravo y Victoria.

<!-- prompt:01:start -->
Genera un video animado en español de 15 segundos con estética 2D caricatura, contornos negros definidos y cel-shading limpio, en formato 1280x720 (16:9) fluido a 60 FPS. Usa Image 1 como escenario exacto del Cuartel General del Plan Navidad-III-E y conserva los personajes IDÉNTICOS a Image 2 en diseño, proporciones, uniforme camuflaje pixelado verde, gorra táctica y chaleco negro con insignias. REGLA OBLIGATORIA DE PORTANOMBRES: el hombre con bigote negro DEBE llevar en su chaleco el portanombre legible que dice "BRAVO" y la mujer con chongo bajo DEBE llevar en su chaleco el portanombre legible que dice "VICTORIA".

[0s-3s] Plano general del Cuartel General (Image 1) con luces navideñas parpadeando suavemente bajo la lona "PLAN NAVIDAD-III-E / CUARTEL GENERAL". El pick-up Cheyenne 3308031 verde olivo con luces navideñas multicolores y corona con moño rojo al frente entra suavemente en el centro del hangar y se detiene con un ligero rebote de suspensión.
[3s-9s] Bravo (con portanombre "BRAVO") y Victoria (con portanombre "VICTORIA") entran desde ambos lados hacia primer plano medio con rebote elástico caricaturesco. Bravo hace saludo táctico amigable y habla con voz masculina firme, clara, entusiasta y pausada: "¡Atención, recluta! Hoy nuestra base recibe cartas de Navidad y cada deseo entra al Plan Navidad-III-E."
[9s-14s] Victoria sonríe, señala una carta navideña brillante y la estación de despacho, y habla con voz femenina cálida, expresiva y resolutiva: "Primero escribe tu carta con tu nombre y lo que pides esta Navidad; aquí todo se llena rápido y al terminar dejamos el equipo limpio para el siguiente."
[14s-15s] Ambos hacen gesto de invitación hacia la cámara mientras un destello dorado cálido enmarca el área central habilitando el formato de carta de Navidad y el pase de revista. Música navideña militar ligera y efectos suaves de cascabeles y radio.
<!-- prompt:01:end -->

---

## Variante 02 — Alerta en el Radar de Deseos (Intro_02)

- **ID:** `02`
- **Archivo salida:** `public/videos/intro/Intro_02.mp4`
- **Duración:** `13` segundos
- **Enfoque de escena:** Apertura en consolas de radar y constelaciones navideñas detectando la llegada de una nueva carta.

<!-- prompt:02:start -->
Genera un video animado en español de 13 segundos con estética 2D caricatura, contornos negros definidos y cel-shading limpio, en formato 1280x720 (16:9) fluido a 60 FPS. Usa Image 1 como escenario exacto del Cuartel General del Plan Navidad-III-E y conserva los personajes IDÉNTICOS a Image 2 en rostro, uniforme camuflaje pixelado verde, gorra táctica y chaleco negro con parches. REGLA OBLIGATORIA DE PORTANOMBRES: el hombre con bigote negro DEBE mostrar en su chaleco el portanombre claro y legible "BRAVO" y la mujer con chongo bajo DEBE mostrar en su chaleco el portanombre claro y legible "VICTORIA".

[0s-3s] Cámara inicia en plano medio sobre las consolas centrales de Image 1: el radar verde emite un pulso luminoso y la pantalla derecha de constelaciones navideñas enciende tres estrellas doradas. Por los ventanales nevados se reflejan las luces navideñas del Cheyenne 3308031.
[3s-7s] La cámara retrocede suavemente revelando a Bravo (portanombre "BRAVO") junto al monitor del radar girando hacia el espectador con entusiasmo y voz masculina firme, cálida y pausada: "¡Señal confirmada en el radar, recluta! Tu deseo ya tiene lugar en el Plan Navidad-III-E."
[7s-12s] Victoria (portanombre "VICTORIA") da un paso ágil junto a la consola central sosteniendo un sobre navideño sellado y habla con voz femenina clara, cercana y motivadora: "Anota tu nombre y tu carta ahora mismo; completamos el pase de revista y dejamos la estación lista para el siguiente."
[12s-13s] Bravo levanta el pulgar y Victoria señala al frente mientras brillan las consolas y se abre el espacio para iniciar la carta de Navidad. Audio con pitido amigable de radar, cascabeles suaves y fondo musical navideño táctico.
<!-- prompt:02:end -->

---

## Variante 03 — Pase de Revista en el Hangar (Intro_03)

- **ID:** `03`
- **Archivo salida:** `public/videos/intro/Intro_03.mp4`
- **Duración:** `14` segundos
- **Enfoque de escena:** Paneo horizontal por el hangar navideño con inspección rápida del Cheyenne 3308031 y lista de revista.

<!-- prompt:03:start -->
Genera un video animado en español de 14 segundos con estética 2D caricatura, contornos negros definidos y cel-shading limpio, en formato 1280x720 (16:9) fluido a 60 FPS. Usa Image 1 como escenario exacto del Cuartel General del Plan Navidad-III-E y conserva los personajes IDÉNTICOS a Image 2 en diseño, uniforme camuflaje pixelado verde, gorra táctica y chaleco negro con insignias. REGLA OBLIGATORIA DE PORTANOMBRES: el hombre con bigote negro DEBE llevar el portanombre perfectamente legible "BRAVO" en el pecho y la mujer con chongo bajo DEBE llevar el portanombre perfectamente legible "VICTORIA" en el pecho.

[0s-3s] Paneo horizontal suave desde el árbol de Navidad izquierdo y las cajas de regalos de Image 1 hacia el centro del hangar, donde el Cheyenne 3308031 con luces navideñas, corona al frente y regalos en batea espera encendido en segundo plano.
[3s-8s] Bravo (portanombre "BRAVO") revisa una tableta táctica, levanta la vista con sonrisa de mando amigable y habla con voz masculina firme, clara y pausada: "¡Firmes para el pase de revista! Convoy 3308031 listo para llevar tu carta directo al Plan Navidad-III-E."
[8s-13s] Victoria (portanombre "VICTORIA") revisa con agilidad la lista de revista junto a Bravo y dice con voz femenina cálida, expresiva y resolutiva: "Escribe tu carta con tu nombre y deseo; recuerda que el turno es ágil y al cerrar dejamos todo impecable."
[13s-14s] Ambos cuadran un saludo festivo coordinado mientras destellan las guirnaldas del techo y aparece el brillo dorado que da paso a la carta y pase de revista. Música de cuartel navideño y chispa suave de luces.
<!-- prompt:03:end -->

---

## Variante 04 — Llamado de Misión Nocturna (Intro_04)

- **ID:** `04`
- **Archivo salida:** `public/videos/intro/Intro_04.mp4`
- **Duración:** `12` segundos
- **Enfoque de escena:** Apertura vertical desde la nieve nocturna y la lona oficial del Cuartel General bajando hacia Bravo y Victoria.

<!-- prompt:04:start -->
Genera un video animado en español de 12 segundos con estética 2D caricatura, contornos negros definidos y cel-shading limpio, en formato 1280x720 (16:9) fluido a 60 FPS. Usa Image 1 como escenario exacto del Cuartel General del Plan Navidad-III-E y conserva los personajes IDÉNTICOS a Image 2 en rostro, uniforme camuflaje pixelado verde, gorra táctica y chaleco negro con parches. REGLA OBLIGATORIA DE PORTANOMBRES: el hombre con bigote negro DEBE portar el portanombre legible "BRAVO" en su chaleco y la mujer con chongo bajo DEBE portar el portanombre legible "VICTORIA" en su chaleco.

[0s-2.5s] La cámara arranca enfocando los ventanales nevados con estrellas brillantes y la lona "PLAN NAVIDAD-III-E / CUARTEL GENERAL" de Image 1, haciendo un descenso suave (tilt down) hacia el centro iluminado del hangar.
[2.5s-6.5s] Bravo (portanombre "BRAVO") aparece al centro con postura firme y energía contagiosa, señalando la lona oficial mientras dice con voz masculina clara, entusiasta y pausada: "¡Bienvenido al Cuartel General! La nieve ya cayó y comienza tu misión del Plan Navidad-III-E."
[6.5s-11s] Victoria (portanombre "VICTORIA") entra con movimiento elástico al lado derecho mostrando una hoja de carta navideña luminosa y habla con voz femenina cálida y motivadora: "Tu primer paso es escribir tu carta y pasar revista; ¡en minutos estarás en ruta!"
[11s-12s] Ambos sonríen al frente mientras copos suaves se iluminan tras las ventanas y las luces navideñas destellan para habilitar el formato de carta. Audio invernal acogedor con campanillas y tema navideño ágil.
<!-- prompt:04:end -->

---

## Variante 05 — Estación de Sobres y Folio Oficial (Intro_05)

- **ID:** `05`
- **Archivo salida:** `public/videos/intro/Intro_05.mp4`
- **Duración:** `14` segundos
- **Enfoque de escena:** Composición dinámica desde las cajas de regalos en primer plano hacia el despacho de sobres y sellos.

<!-- prompt:05:start -->
Genera un video animado en español de 14 segundos con estética 2D caricatura, contornos negros definidos y cel-shading limpio, en formato 1280x720 (16:9) fluido a 60 FPS. Usa Image 1 como escenario exacto del Cuartel General del Plan Navidad-III-E y conserva los personajes IDÉNTICOS a Image 2 en proporciones, uniforme camuflaje pixelado verde, gorra táctica y chaleco negro con insignias. REGLA OBLIGATORIA DE PORTANOMBRES: el hombre con bigote negro DEBE llevar el portanombre visible y nítido "BRAVO" en el pecho y la mujer con chongo bajo DEBE llevar el portanombre visible y nítido "VICTORIA" en el pecho.

[0s-3s] Toma dinámica que se eleva desde detrás de las cajas de madera y regalos en primer plano de Image 1, mostrando el Cuartel General con el Cheyenne 3308031 al fondo encendiendo suavemente sus luces navideñas y faros cálidos.
[3s-8s] Victoria (portanombre "VICTORIA") acomoda sobres rojos y dorados sobre la mesa de despacho, mira a cámara y explica con voz femenina cálida, clara y ágil: "¡Estación de despacho abierta! Escribe tu carta de Navidad con tu nombre y deseo para registrarla en el convoy."
[8s-12.5s] Bravo (portanombre "BRAVO") llega a su lado con paso firme y rebote animado, mostrando un sello oficial dorado y hablando con voz masculina entusiasta y pausada: "¡Cada recluta recibe su pase de revista y comprobante! Al terminar, dejamos el equipo limpio para el siguiente."
[12.5s-14s] Victoria estampa un brillo dorado en el aire y Bravo hace saludo amigable mientras la escena se despeja para mostrar la carta de Navidad. SFX de sello postal amigable, motor suave al fondo y música festiva.
<!-- prompt:05:end -->

---

## Variante 06 — Enlace Especial con Comandante Santa (Intro_06)

- **ID:** `06`
- **Archivo salida:** `public/videos/intro/Intro_06.mp4`
- **Duración:** `15` segundos
- **Enfoque de escena:** Enlace de radio en el Cuartel General con breve aparición festiva de Comandante Santa en pantalla de despacho.

<!-- prompt:06:start -->
Genera un video animado en español de 15 segundos con estética 2D caricatura, contornos negros definidos y cel-shading limpio, en formato 1280x720 (16:9) fluido a 60 FPS. Usa Image 1 como escenario exacto del Cuartel General del Plan Navidad-III-E y conserva los personajes IDÉNTICOS a Image 2 en diseño, uniforme camuflaje pixelado verde, gorra táctica y chaleco negro con parches. REGLA OBLIGATORIA DE PORTANOMBRES: el hombre con bigote negro DEBE llevar en su chaleco el portanombre legible "BRAVO" y la mujer con chongo bajo DEBE llevar en su chaleco el portanombre legible "VICTORIA".

[0s-3s] Plano medio-abierto en el Cuartel General (Image 1) con las luces de los dos árboles y guirnaldas brillando. Bravo (portanombre "BRAVO") presiona su radio táctica con energía y la pantalla derecha de la consola se ilumina con una transmisión en vivo del Comandante Santa (estética 2D caricatura, saco de regalos y bastón de caramelo).
[3s-6s] En pantalla, Comandante Santa saluda alegremente y dice con voz grave, cordial, pausada y festiva: "¡Jo, jo, jo! Reclutas del Plan Navidad-III-E, ¡espero sus cartas en la meta!"
[6s-10s] Bravo mira a cámara con entusiasmo y postura firme, hablando con voz masculina clara y militar amigable: "¡Escuchaste al Comandante Santa! Nuestro Cheyenne 3308031 está listo para iniciar la ruta."
[10s-14s] Victoria (portanombre "VICTORIA") se acerca con sonrisa acogedora señalando el panel frontal y dice con voz femenina cálida y resolutiva: "Escribe tu nombre y tu carta de Navidad, completa el pase de revista y al finalizar deja limpia la estación."
[14s-15s] Bravo, Victoria y Santa en el monitor hacen gesto de aprobación mientras un resplandor cálido habilita el formato de carta de Navidad y el pase de revista. Audio de radio amigable, cascabeles navideños y música oficial del cuartel.
<!-- prompt:06:end -->
