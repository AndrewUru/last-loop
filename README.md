# 🚀 Last Loop

**English** · [Español](README.es.md) · [Play now](https://last-loop.vercel.app/)

![Last Loop: a Saturn V in its hangar, ready to roll out](public/assets/showcase-cover.webp)

**Last Loop** is an arcade rocket game for the browser. Pick one of ten legendary rockets, from the 1966 Soyuz to Starship, hold thrust and steer it all the way to orbit, dropping each stage as it runs dry. Some missions keep going: up to a higher orbit or out toward the Moon. An AI Mission Control powered by OpenAI talks you through the flight on the radio and reviews your run when you land.

Free, no sign-up, in **English and Spanish**, on **keyboard, touch and gamepad**.

---

## 🕹️ How to play

1. **Pick** a rocket in the hangar. Each one flies differently: power, fuel and agility.
2. **Lift off:** hold thrust. The engines roar for a moment while the clamps hold, then the rocket lets go.
3. **Follow the green arrow** coming out of the rocket. If you drift it turns yellow and the HUD tells you which way to turn.
4. **Drop each stage** with `S` (or the touch button, or `X` on a gamepad) when its tank is empty. The next stage has its own.
5. **Cut the engine** when the HUD says so. For the first orbit, the rocket coasts into the **green ring**.
6. **Finish the phases:** some missions end at the first orbit; others ask you to climb higher or speed off toward the Moon.

**The orbit rule:** the orbit window starts at **170 km** with about **6 km/s** of sideways speed and a nearly level path, held for a second and a half. The dotted line shows where you would go if you cut the engine now: **green** if you would stay up, **red** if you would fall.

### Ten rockets, ten missions

Reaching orbit unlocks the next rocket; completing the whole mission earns its star and patch.

| #   | Rocket       | Year | Mission                 | What it asks                                                    |
| :-- | :----------- | :--- | :---------------------- | :-------------------------------------------------------------- |
| 1   | Soyuz        | 1966 | First Orbit             | Reach orbit                                                     |
| 2   | Saturn V     | 1967 | Bound for the Moon      | After orbit, speed up to 10 km/s toward the Moon                |
| 3   | Space Shuttle| 1981 | Hubble Mission          | Collect the 4 parts and climb to 300 km                         |
| 4   | Energia      | 1987 | Storm over Baikonur     | Fly through gusting winds and climb to 280 km                   |
| 5   | Ariane 5     | 1996 | Fragile Cargo           | Stay under 2.0 km/s between 10 and 35 km (Max-Q), then 340 km   |
| 6   | Falcon 9     | 2010 | Night at Cape Canaveral | Fly at night to 260 km with ≥ 12% fuel left                     |
| 7   | Electron     | 2017 | Slalom                  | Fly through all 5 rings                                         |
| 8   | Falcon Heavy | 2018 | Single Burn             | One burn per stage on the way up, then 360 km                   |
| 9   | SLS          | 2022 | Debris Field            | Dodge the debris and speed up to 10.5 km/s toward the Moon      |
| 10  | Starship     | 2023 | Legend                  | Fly through 6 rings and reach 300 km in under 170 s             |

The hangar shows a **reference flight** for each rocket (what a perfect pilot gets, computed by the same physics) next to **your best**, so there is always something to beat.

### Landing training

From the hangar you can also practise landing a Falcon 9 first stage: solid ground, crosswind and a moving droneship at sea. Touch down with both legs on the pad, under 4 m/s, nearly upright. Scored out of 1,000 with gold, silver and bronze medals, and your best attempt flies with you as a ghost.

### Controls

| Action           | Keyboard              | Touch              | Gamepad          |
| :--------------- | :-------------------- | :----------------- | :--------------- |
| Thrust           | `SPACE`, `W` or `↑`   | Hold `THRUST`      | `A` or `RT`      |
| Steer            | `A` / `D` or `←` / `→`| `◀` `▶` buttons    | Left stick / D-pad |
| Drop stage       | `S`                   | `STAGE` button     | `X`              |
| Pause            | `P`                   | Automatic          | `Start`          |
| Retry            | `R` (paused or done)  | _Retry_ button     | `Y`              |
| Launch / confirm | `ENTER`               | Button             | `A`              |
| Back to hangar   | `ESC`                 | _Hangar_ button    | `Back` (`B` in menus) |
| Zoom             | Wheel / `+` `−`       | Pinch              | —                |
| Sound on / off   | `M`                   | _Sound_ button     | —                |

On a phone you can steer and thrust at the same time with two thumbs. The HUD switches its hints to whatever you are holding.

---

## 🤖 AI Mission Control (OpenAI)

The game is fully playable offline, but with an OpenAI key on the server Mission Control comes alive. All of it runs through the **Responses API** from a small server route; the key never reaches the browser.

- **Pre-launch briefing** mixing your mission with **real space news**: the next real launches (Launch Library 2) and where the ISS is right now.
- **Live radio calls** on each flight event (liftoff, Max-Q, staging, Kármán line, orbit, failure) written from the actual telemetry, with no reasoning so they land within the 4.5 s the game waits.
- **Post-flight debrief**: what happened, why, and one concrete thing to try next.
- **Ask the engineer** in the hangar: questions about the selected rocket or how to reach orbit.
- Replies come in the player's language. If the AI is slow, off or rate-limited, the game falls back to its own lines and labels them as local.
- Optional ElevenLabs voice for the radio; without it the browser's speech synthesis reads the lines.

## 🛠️ Tech

- **Engine:** [Phaser 3](https://phaser.io/) with a hand-written flight model (`src/game/systems/FlightModel.js`) integrated at fixed 1/120 s steps.
- **UI:** the hangar and flight report are plain HTML/CSS over the canvas; the HUD is drawn in Phaser.
- **Audio:** procedural engine roar, staging bangs, sonic booms and radio static with the Web Audio API.
- **AI:** OpenAI Responses API (`server/ai.js`), shared by the Vite dev server, a Node/Express server and Vercel functions.
- **Build:** [Vite](https://vitejs.dev/), JavaScript ES modules. **Tests:** `node --test` (physics, missions, landing, AI routes, sharing, gamepad mapping).
- **Languages:** `src/game/i18n.js`. Strings live next to the code that uses them as `tr("español", "English")`; the browser language picks one, the **EN / ES** button switches, `?lang=en|es` forces it.

## 🚀 Run it locally

Requires **Node.js 22+**.

```bash
npm install
npm run dev
```

Open the address Vite prints. To enable the AI, copy `.env.example` to `.env.local` and set `OPENAI_API_KEY` (and optionally `OPENAI_MODEL`, `ELEVENLABS_API_KEY`). Every player shares that key, so set a spending limit on your OpenAI account.

| Task                        | Command           |
| :-------------------------- | :---------------- |
| Dev server                  | `npm run dev`     |
| Tests                       | `npm test`        |
| Production build            | `npm run build`   |
| Serve the build and the AI  | `npm start`       |

**Deploying:** on Vercel, set `OPENAI_API_KEY` in the project's environment variables and deploy; `vercel.json` builds Vite into `dist/` and serves `api/ai/[route].js` and `api/tts.js` as functions. On any Node host, run `npm ci && npm run build` and start with `npm start` (listens on `PORT`, default 3000). A static-only upload of `dist/` works but without the AI. AI routes are rate limited per IP and per process; see [README.es.md](README.es.md) for proxy settings and analytics details.

## 📂 Project layout

```text
src/
├── game/
│   ├── scenes/        # Boot, Hangar, Flight (split into flight/*) and Landing
│   ├── systems/       # Flight physics, phases, missions, staging, landing, audio, gamepad
│   ├── ai/            # Mission Control client and radio queue
│   ├── data/          # Rockets, missions and live space data
│   ├── ui/            # Hangar, HUD, touch controls, flight report, share card
│   └── i18n.js        # English / Spanish
└── main.js
server/                # OpenAI and TTS routes, request guard, production server
api/                   # The same routes as Vercel functions
public/assets/         # Rockets, patches, world art, UI kit, covers
tools/                 # Art preparation and cover generation (Python + Pillow)
tests/                 # node --test suites
```

To add a rocket, drop its art in `art/rockets/` and `art/patches/`, prepare it with `tools/prepare_art.py`, and add it to `src/game/data/rockets.js`. Missions are built from reusable rules (`targets`, `hazards`, `maxQ`, `wind`, `night`, `singleBurn`, `maxTime`, `minFuel`, `goal`).

## Credits

Game design and development by Andres Tobio. Rocket, patch and world illustrations are original artwork made for this project (sources in `art/`), prepared with the scripts in `tools/`. Real-time launch data from [Launch Library 2](https://thespacedevs.com/llapi) and ISS position from [wheretheiss.at](https://wheretheiss.at/).
