# OpenAI Showcase submission kit

Ready-to-paste answers for the form at <https://openai.com/form/showcase-submission> (linked from <https://developers.openai.com/showcase/games>). Each field is within the form's character limit; `npm test` does not check this file, so re-count if you edit it (`node tools/check_showcase.mjs`).

> **Before submitting:** deploy this version so the hosted URL serves the English build and the cover below.

## About the project

**Project type**
Game

**Did you use Codex to build this?**
Yes

**Did you use another coding agent to build this?**
Yes (Claude Code)

**Tech stack**
JavaScript, Phaser 3, Vite, Web Audio API, Node.js + Express, Vercel Functions

**Use cases showcased** (max 255)
<!-- field:use-cases -->
A browser arcade game with an AI co-pilot: live radio calls written from flight telemetry, a pre-launch briefing with real space news, post-flight coaching and a hangar engineer you can ask anything.
<!-- /field -->

**Capability showcased** (max 1000)
<!-- field:capability -->
Low-latency, in-game text generation with the Responses API. Mission Control reacts to what the player is doing right now: each flight event (liftoff, Max-Q, staging, crossing 100 km, orbit, failure) sends compact telemetry and gets back one radio line of 6-18 words. Those calls run with reasoning effort "none" so they arrive inside the 4.5 s the game waits; if they don't, a built-in line goes out instead, so the game never stalls. Before launch, a briefing blends the player's mission with real data fetched in the browser (next launches from Launch Library 2, the ISS position). After the flight, a low-effort reasoning call turns the full telemetry log into a three-sentence debrief with one concrete tip. In the hangar, a multi-turn "engineer" answers questions about the selected rocket. Replies follow the player's language (English or Spanish). The key stays on the server, with per-IP rate limits and graceful offline fallbacks.
<!-- /field -->

**OpenAI models and APIs used** (max 500)
<!-- field:models -->
Responses API with gpt-6-luna (configurable through OPENAI_MODEL) for four routes: real-time radio comms (reasoning effort none), pre-launch briefing, post-flight debrief and the hangar engineer chat (reasoning effort low). Instructions per route, store: false, bounded max_output_tokens.
<!-- /field -->

**Other models or APIs used** (max 255)
<!-- field:other -->
ElevenLabs Flash v2.5 text-to-speech for the radio voice (optional; falls back to the browser's Web Speech API). Launch Library 2 for upcoming real launches and wheretheiss.at for the live ISS position.
<!-- /field -->

**Building process** (max 500)
<!-- field:process -->
Built with Codex and Claude Code since April 2026, one playable slice at a time: a fixed-step flight model with real staging, ten rocket missions built from reusable rules, a Falcon 9 landing trainer, and an AI Mission Control (first prototyped on another provider, then moved to the OpenAI Responses API). Each feature landed with node tests for its physics or rules. A final Claude Code pass added English, gamepad support and these showcase assets.
<!-- /field -->

## Project details

**Public GitHub repo**
https://github.com/AndrewUru/last-loop

**Hosted URL**
https://last-loop.vercel.app/

**Setup steps to run or try it** (max 500)
<!-- field:setup -->
Play instantly at https://last-loop.vercel.app/ (no sign-up; EN/ES button top right). Hold SPACE (or A on a gamepad, THRUST on touch) to lift off, steer with A/D, drop empty stages with S. To run locally: Node 22+, npm install, npm run dev. For AI Mission Control, set OPENAI_API_KEY in .env.local; without it the game uses built-in radio lines.
<!-- /field -->

**Title** (max 255, no tech-stack words)
<!-- field:title -->
Last Loop: Rocket to Orbit
<!-- /field -->

**Tagline** (max 255)
<!-- field:tagline -->
Fly ten legendary rockets to orbit, stage by stage, while an AI Mission Control talks you through every flight.
<!-- /field -->

**Description** (max 1000)
<!-- field:description -->
Last Loop is a browser arcade game about getting to orbit. Pick a rocket, from the 1966 Soyuz to Starship, hold thrust, follow the guidance arrow and drop each stage as its tank runs dry. Reach 170 km with 6 km/s of sideways speed and you're in orbit; some missions then push on to a higher orbit or toward the Moon, through rings, storms, debris fields and a night launch.

Mission Control, powered by the OpenAI Responses API, briefs you with real launch news, calls out your flight on the radio from live telemetry and coaches you afterward with one concrete tip. There is also a Falcon 9 booster landing trainer with medals and a ghost of your best attempt.

It plays with keyboard, touch or gamepad, in English or Spanish, saves progress in the browser, and lets you send friends a time to beat.
<!-- /field -->

**Author name(s) to display** (max 500)
<!-- field:author -->
Andres Tobio
<!-- /field -->

**Public link to a cover image**
https://last-loop.vercel.app/assets/showcase-cover.webp
(1600×900, also in the repo at `public/assets/showcase-cover.webp`; rebuild with `python tools/make_cover.py`.)

## Pre-submit checklist

- [ ] Deploy this branch to Vercel and open https://last-loop.vercel.app/?lang=en in a private window: hangar, a full Soyuz flight, the flight report and the landing trainer.
- [ ] `https://last-loop.vercel.app/api/ai/status` answers `enabled: true`, and an OpenAI spending limit is set (every visitor uses the server key).
- [ ] The cover URL above loads.
- [ ] Try it on a phone (touch) and, if you have one, with a gamepad.
- [ ] Submit. The form's terms grant OpenAI a licence to show the submission; placement is not guaranteed.
