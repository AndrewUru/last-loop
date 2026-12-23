# 🚀 Last Loop

[English](README.md) · **Español** · [Jugar](https://last-loop.vercel.app/)

![Last Loop: un cohete despegando al amanecer](docs/images/last-loop-cover.webp)

**Last Loop** es un arcade de cohetes: eliges uno de diez cohetes legendarios, mantienes pulsado el impulso y lo guías hasta la órbita. Algunas misiones continúan hacia una órbita alta o rumbo a la Luna. Los controles principales son impulso, izquierda, derecha y separación de etapas.

---

## 🕹️ Cómo se juega

1. **Elige** un cohete en el hangar. Cada uno vuela distinto: potencia, combustible y agilidad.
2. **Despega:** mantén pulsado el impulso. Los motores rugen un instante sujetos a la plataforma y el cohete se suelta.
3. **Sigue la flecha verde** que sale del cohete. Si te desvías se vuelve amarilla y el HUD te dice hacia dónde girar.
4. **Separa cada etapa** con `S` o el botón táctil cuando se agote su combustible. La siguiente etapa tiene su propio depósito.
5. **Suelta el motor** cuando el HUD lo indique. Para la primera órbita, el cohete planea hasta el **anillo verde**.
6. **Completa las fases:** algunas misiones terminan en la primera órbita; otras piden subir más o acelerar rumbo a la Luna. Sigue el nuevo objetivo del HUD.

### La regla de la órbita

La ventana orbital empieza a **170 km**, con una velocidad lateral de referencia de **6 km/s** y una trayectoria casi horizontal. Hay que mantener la ventana orbital durante un segundo y medio. El HUD muestra altitud, velocidad, combustible y la instrucción del momento.

La línea de puntos marca adónde irías si soltaras el motor ahora: **verde** si te quedas arriba y **roja** si acabarías cayendo.

### Cómo se pierde

- **Te estrellas:** soltaste el motor demasiado pronto o giraste demasiado bajo.
- **Te pierdes en el espacio:** subiste recto sin ganar velocidad lateral.
- **Te quedas sin combustible** antes de llegar a la velocidad orbital.

### Sensación arcade

- **Giro preciso:** un toque corto corrige el rumbo; mantener pulsado acelera suavemente el giro. Al soltar se detiene el giro y, al cambiar de dirección, responde de inmediato. Las ráfagas siguen desviando el cohete en las misiones con viento.
- **Despegue con fuerza:** sujeción en la plataforma, vibración de la cámara y una nube de humo que se extiende por el suelo. El cohete deja atrás la torre en pocos segundos.
- **Llamas según el combustible:** queroseno naranja con humo oscuro, hidrógeno casi invisible con vapor blanco, sólidos cegadores con humo espeso y metano limpio con borde azul.
- **Velocidad:** líneas de aire que aparecen gradualmente desde 12 km y 1,2 km/s, estrellas que pasan a distintas profundidades y un cono de vapor con estampido durante el ascenso, a partir de 20 km y 2 km/s.
- **Nubes:** cúmulos en el horizonte y una capa que atraviesas a 4 km. Con tormenta, cumulonimbos y relámpagos; de noche, nubes en azul grisáceo.
- **Del horizonte plano al planeta:** en la plataforma el suelo es plano y, al subir, se curva hasta convertirse en la Tierra vista desde el espacio.

---

## 🛬 Entrenamiento de aterrizaje

Desde el botón **ATERRIZAR / PRACTICAR ATERRIZAJE** del hangar puedes practicar la recuperación de la primera etapa del Falcon 9, incluso antes de desbloquearlo en la campaña orbital. Tiene su propia progresión: tierra firme, viento cruzado y barcaza móvil. No altera los desbloqueos de cohetes.

- Comienzas a 600 m, descendiendo, con combustible para 22, 20 o 18 segundos de motor según el nivel.
- Usa los mismos controles de impulso y giro que en el vuelo, o los botones táctiles.
- Aterriza con ambas patas dentro de la plataforma, velocidad vertical ≤ 4 m/s, lateral ≤ 3 m/s e inclinación ≤ 10°.
- Recibes hasta 1.000 puntos: precisión (400), suavidad (400) y combustible (200). La mejor puntuación se guarda en este navegador cuando el almacenamiento está disponible.
- El entrenamiento se pausa al perder el foco. ENTER comienza, continúa o reinicia; ESC vuelve al hangar.

La física está en `src/game/systems/LandingModel.js` y la escena en `src/game/scenes/LandingScene.js`. Se integra con pasos fijos de 1/120 s y conserva el intento al redimensionar la ventana. El propulsor se dibuja como una primera etapa con patas, sin reutilizar la ilustración del cohete completo.

Pruebas de física: `npm test`.

---

## 🌍 Cohetes y misiones

Cada cohete tiene una misión que solo cuenta si vuelas con ese cohete. Con llegar a la órbita se desbloquea el siguiente; al cumplir todas las fases y retos ganas además la estrella. En las misiones de órbita alta basta con apuntar a la flecha, impulsar y soltar el motor: el cohete frena solo al llegar. Todas empiezan por alcanzar la órbita:

| #   | Cohete                 | Año  | Misión                  | Qué hay que hacer                                                      |
| :-- | :--------------------- | :--- | :---------------------- | :--------------------------------------------------------------------- |
| 1   | Soyuz                  | 1966 | Primera órbita          | Llegar a la órbita                                                     |
| 2   | Saturno V              | 1967 | Rumbo a la Luna         | Tras alcanzar la órbita, acelerar hasta 10 km/s rumbo a la Luna |
| 3   | Transbordador espacial | 1981 | Misión Hubble           | Recoger las 4 piezas y subir a 300 km |
| 4   | Energía                | 1987 | Tormenta en Baikonur    | Volar con ráfagas de viento y subir a 280 km |
| 5   | Ariane 5               | 1996 | Carga delicada          | No pasar de 2,0 km/s entre 10 y 35 km (Max-Q) y subir a 340 km |
| 6   | Falcon 9               | 2010 | Noche en Cabo Cañaveral | Volar de noche hasta 260 km y terminar con ≥ 12% de combustible |
| 7   | Electron               | 2017 | Slalom                  | Pasar por los 5 anillos                                                |
| 8   | Falcon Heavy           | 2018 | Encendido único         | Un encendido por etapa durante el ascenso; después, subir a 360 km |
| 9   | SLS                    | 2022 | Campo de escombros      | Evitar los escombros y acelerar hasta 10,5 km/s rumbo a la Luna |
| 10  | Starship               | 2023 | Leyenda                 | Pasar por los 6 anillos y subir a 300 km en menos de 170 s |

Los anillos, las piezas y los escombros se colocan a lo largo del ascenso perfecto de cada cohete, alternando lados para que haya que corregir el rumbo. Durante el vuelo, bajo el HUD, se ve cómo va la misión. Si llegas a la órbita sin cumplirla, la pantalla final te dice qué faltó.

El seguimiento muestra la fase actual y si la estrella sigue en juego. Un choque, superar Max-Q, agotar el tiempo del reto o gastar la reserva exigida avisa de que ese vuelo ya no dará estrella; aún puedes alcanzar la órbita para desbloquear el siguiente cohete. Al terminar puedes volar directamente el cohete recién desbloqueado o reintentar para conseguir la estrella pendiente.

**Récords:** el hangar muestra para cada cohete lo que consigue un **vuelo perfecto** (tiempo y combustible sobrante) y **tu mejor marca**, para que siempre haya algo que mejorar aunque la misión ya esté cumplida.

## 🎮 Controles

### Base de lanzamiento

La portada y el hangar comparten una única pantalla: elige un cohete, consulta su misión y despega. En móvil el botón de lanzamiento permanece visible mientras exploras la colección. **Cómo jugar** explica los controles; los botones admiten teclado y la interfaz respeta la preferencia de movimiento reducido.

Control de Misión muestra si OpenAI está disponible. Puedes pedir consejos de vuelo o información sobre el cohete seleccionado; cuando la IA no responde, se muestra un consejo local identificado como tal.

**Invita a un piloto** comparte un enlace al cohete. Al terminar una misión, **Retar amigos** añade tu tiempo al enlace: quien lo abra verá la marca que debe superar y el resultado comparará ambos tiempos al completar la misma misión. Son retos amistosos sin clasificación global ni verificación del tiempo compartido. Los enlaces no desbloquean cohetes ni alteran la progresión.

| Acción          | Teclado               | Móvil              |
| :-------------- | :-------------------- | :----------------- |
| Impulso         | `ESPACIO`, `W` o `↑`  | Mantener `IMPULSO` |
| Girar           | `A` / `D` o `←` / `→` | Botones `◀` `▶`    |
| Separar etapa   | `S`                   | Botón de separación |
| Volver a hangar | `ESC`                 | Botón _Hangar_     |
| Lanzar / seguir | `ENTER`               | Botón              |
| Pausa           | `P`                   | Automática al salir de la app; toca para seguir |
| Reiniciar vuelo | `R` (en pausa o al terminar) | Botón _Reintentar_ |
| Sonido sí / no  | `M`                   | Botón _Sonido_ en la portada |

En el móvil se puede girar e impulsar a la vez con dos dedos.

### Mando

Cualquier mando con distribución estándar funciona en todas las pantallas (`src/game/systems/Gamepad.js`): **A** o **RT** impulsa y confirma, el **stick izquierdo** o la cruceta gira y cambia de cohete en el hangar, **X** separa la etapa, **Y** reintenta, **Start** pausa y **B** / **Back** vuelve atrás (B nunca abandona un vuelo en curso). Al usar el mando, el HUD muestra sus botones.

### Idiomas

El juego está en **inglés y español**. Elige el idioma del navegador; el botón **EN / ES** de la portada lo cambia y se recuerda. También se puede forzar con `?lang=en` o `?lang=es`. Los textos viven junto al código que los usa con `tr("español", "English")` (`src/game/i18n.js`), y Control de Misión (OpenAI) responde en el idioma del jugador.

---

## 🛠️ Stack tecnológico

- **Motor:** [Phaser 3](https://phaser.io/)
- **Build:** [Vite](https://vitejs.dev/)
- **Lenguaje:** JavaScript (ES Modules)

## 🚀 Instalación y uso local

La IA de Control de Misión está disponible para cualquier jugador que acceda al servidor, sin registro ni claves personales. Genera el briefing, las comunicaciones de radio y el análisis del vuelo. Las claves se configuran una sola vez en el servidor y no se envían al navegador.

Requiere **Node.js** v22 o superior.

Configura `OPENAI_API_KEY` en `.env.local` o en las variables privadas de tu alojamiento. El juego usa OpenAI (`gpt-6-luna` por defecto; `OPENAI_MODEL` lo cambia); la clave se crea en [platform.openai.com](https://platform.openai.com/api-keys). Como todas las partidas usan esa clave, fija un límite de gasto en tu cuenta de OpenAI. `.env.example` contiene las variables disponibles, sin secretos.

`ELEVENLABS_API_KEY` habilita la voz opcional; sin ella se usa la voz del navegador. Si la IA falla o no hay clave, el juego conserva sus comunicaciones locales.

| Acción                    | Comando           |
| :------------------------ | :---------------- |
| **Instalar dependencias** | `npm install`     |
| **Iniciar desarrollo**    | `npm run dev`     |
| **Generar build**         | `npm run build`   |
| **Previsualizar build**   | `npm run preview` |
| **Servir juego e IA en producción** | `npm start` |

### Acceso público a la IA

**Vercel:** el repositorio incluye las funciones `api/ai/[route].js` y `api/tts.js`. Configura `OPENAI_API_KEY` en las variables privadas del proyecto para Production (y Preview si quieres probar allí) y despliega esta versión. `vercel.json` mantiene el build Vite en `dist/` y añade las funciones Node.js; no necesitas ejecutar `npm start` en Vercel. El dominio público debe permitir visitas sin autenticación de Vercel.

En un alojamiento con Node.js, configura la clave privada, ejecuta `npm ci` y `npm run build`, y usa `npm start` como comando de arranque. El servidor escucha en `0.0.0.0` y en `PORT` (3000 por defecto), y sirve tanto `dist/` como `/api/ai/*` y `/api/tts` bajo el mismo dominio. El alojamiento debe exponer ese puerto mediante su URL pública HTTPS. Comprueba `/api/ai/status`: informa de `enabled`, `provider` y `model` sin revelar la clave.

En la red local, `npm run dev` también admite jugadores desde otros dispositivos usando la dirección de red que muestra Vite. `npm run preview -- --host 0.0.0.0` sirve el build y las mismas rutas para comprobarlo. Para publicación utiliza `npm start`.

Subir únicamente `dist/` a un alojamiento estático **no habilita la IA**: hace falta ejecutar el servidor. No copies `.env` al directorio público ni uses nombres `VITE_` para las claves.

Las peticiones tienen un límite de 60 por IP y 300 en total por minuto y proceso; al agotarlo, el juego usa sus respuestas locales. En el servidor Node.js, generación y voz comparten los contadores; en Vercel cada función tiene los suyos. Se limitan también el tamaño del JSON y los métodos HTTP. En Vercel se usa la IP proporcionada por su infraestructura. En otros alojamientos con proxy, configura `TRUST_PROXY_HOPS` con el número exacto de saltos de confianza para distinguir las IP; sin configurarlo, las conexiones que lleguen por el mismo proxy compartirán el límite. Con varias instancias, añade un límite compartido en el alojamiento: los contadores en memoria se reinician al reiniciar cada proceso y no constituyen un tope global de gasto.

### Estadísticas de uso

El juego publicado cuenta visitas con Vercel Web Analytics, de forma anónima y sin cookies (hay que activarlo en el proyecto). Cada pantalla aparece como una página:

- `/vuelo/<cohete>`: empieza un vuelo. `/vuelo/<cohete>/fallo`, `/orbita` o `/estrella`: cómo terminó. Los que no tienen final se abandonaron.
- `/aterrizaje/<nivel>/logrado` o `/fallo`: cada intento de aterrizaje.
- `/compartir/<cohete>`: alguien compartió su vuelo.

En desarrollo y en la red local no se envía nada.

## 📂 Estructura del proyecto

```text
src/
├── game/
│   ├── scenes/        # Portada (Boot), hangar (Hangar) y vuelo (Flight)
│   │   └── flight/    # Partes del vuelo: cámara, escape, nubes, velocidad, misión, entorno
│   ├── systems/       # Física de vuelo, fases, predicción del vuelo perfecto, misiones
│   ├── data/          # Los cohetes (estadísticas, datos reales, misiones) y el arte compartido
│   └── ui/            # HUD de vuelo, controles táctiles y tema visual
└── main.js            # Punto de entrada de Phaser
art/                   # Ilustraciones originales: cohetes, parches, Tierra, torre y nubes (no se publican)
public/assets/rockets/ # Cohetes recortados que carga el juego
public/assets/patches/ # Parches de misión, uno por cohete
public/assets/world/   # La Tierra, la torre de lanzamiento y las nubes
tools/                 # Script para preparar las ilustraciones
```

### Añadir o cambiar un cohete

1. Guarda la ilustración original en `art/rockets/` (PNG con fondo transparente, morro hacia arriba) y su parche de misión en `art/patches/`.
2. Prepáralos para el juego (necesita Python con Pillow):
   ```bash
   python tools/prepare_art.py "art/rockets/Mi cohete.png" public/assets/rockets/mi-cohete.png --height 768
   python tools/prepare_art.py "art/patches/Mi parche.png" public/assets/patches/mi-cohete.webp --box 320
   ```
   El script recorta el margen transparente y reduce la imagen (a 768 px de alto, o dentro de un cuadrado de 320 px).
3. Añádelo a la lista de `src/game/data/rockets.js` con el mismo `id`. El orden de la lista es el orden de desbloqueo.

Las misiones se definen en el mismo archivo combinando reglas (`targets`, `hazards`, `maxQ`, `wind`, `night`, `singleBurn`, `maxTime`, `minFuel`), así que es fácil crear nuevas.

### Vuelo con decisiones

Los diez cohetes comparten estas reglas, ajustadas a cada uno en `dynamics` (`data/rockets.js`):

- **Carga del aire:** en Max-Q hay que aflojar la potencia (`SHIFT`, bajar la palanca o el gatillo RT a medias) o el cohete se rompe.
- **Separaciones con ritmo:** la etapa y la cofia tienen un momento perfecto, marcado por un círculo que se cierra.
- **Balizas:** al planear en el espacio, `↑ ↓` mueven el cohete para cruzarlas.
- **Averías** (`systems/Incidents.js`): una fuga se cierra aflojando la potencia, un panel suelto se asienta manteniendo el rumbo y un motor que falla se arregla apagándolo y reencendiéndolo. El primer vuelo no tiene ninguna.
- **Precisión:** hasta 25 puntos por habilidad, sobre 100, con medalla en el informe.

Las piezas gráficas `hud-*.webp` salen de `art/incoming/hud/hud-sheet.png` con `python tools/prepare_hud.py`. Los valores están en `systems/FlightDynamics.js`, el HUD en `ui/FlightRingHud.js` y los mandos táctiles en `ui/FlightLeverControls.js`.

### La vuelta del propulsor

Al alcanzar la órbita con Falcon 9, Falcon Heavy o Starship, el informe (y después el hangar) permite pilotar la vuelta de la primera etapa:

1. **Vuelta:** girar y encender hasta que la caída prevista quede sobre el objetivo.
2. **Reentrada:** motores abajo y frenar antes de que el calor parta el propulsor.
3. **Aterrizaje:** barcaza (Falcon 9), dos propulsores en espejo (Falcon Heavy) o captura con la torre (Starship).

Una separación perfecta en la subida deja más combustible para la bajada. Las reglas y valores están en `systems/Recovery.js`, las dos primeras partes en `scenes/RecoveryScene.js` y la última en `scenes/LandingScene.js`.

### Ajustar el vuelo

- **Física:** `systems/FlightModel.js` (`FLIGHT_WORLD`). La gravedad se desvanece a medida que el cohete gana velocidad lateral, así que "ir de lado lo bastante rápido" es literalmente lo que lo mantiene en órbita.
- **Tiempo de simulación:** `systems/FlightSimulator.js` integra a 1/120 s y acumula el tiempo entre fotogramas. Las pausas largas del navegador se limitan a 250 ms por actualización para evitar saltos al volver.
- **Aspecto:** `scenes/flight/FlightSceneConstants.js`. Ahí se ajusta cuánto se exagera la subida cerca del suelo, cuándo desaparece la plataforma, cuándo se curva el horizonte y cómo encuadra la cámara.
- **Nubes:** las capas y la altitud a la que se atraviesan están al principio de `scenes/flight/FlightSceneClouds.js`.
