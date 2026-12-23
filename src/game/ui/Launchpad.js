import { describeRecovery } from "../systems/FlightReport.js";
import { readLandingProgress } from "../systems/LandingModel.js";
import { ROCKETS, describeChallenge, saveSelectedRocketId, getFlightOptions } from "../data/rockets.js";
import MissionSystem from "../systems/MissionSystem.js";
import FlightJournal from "../systems/FlightJournal.js";
import FlightPredictor from "../systems/FlightPredictor.js";
import { AiClient } from "../ai/AiClient.js";
import { buildChallengeUrl } from "../systems/FlightChallenge.js";
import { getShareUrl, shareFlight } from "../systems/ShareFlight.js";
import { trackScreen } from "../systems/Analytics.js";
import { formatSeconds } from "./theme.js";
import { LANG, tr, setLanguage, formatDecimal } from "../i18n.js";
import "./launchpad.css";

const predictions = new Map();
const COACH_INTRO = tr(
  "Empieza en vertical, gira suavemente y sigue la marca. Yo te acompaño hasta la órbita.",
  "Start straight up, turn gently and follow the marker. I'll be with you all the way to orbit.",
);
const icon = (name) => {
  const paths = {
    orbit: '<ellipse cx="12" cy="12" rx="10" ry="5" transform="rotate(-35 12 12)"/><circle cx="12" cy="12" r="3"/>',
    arrow: '<path d="M5 12h14m-6-6 6 6-6 6"/>',
    globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18"/>',
    sound: '<path d="m11 5-6 4H2v6h3l6 4V5Zm4 3a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14"/>',
    help: '<circle cx="12" cy="12" r="9"/><path d="M9 9a3 3 0 1 1 4 3c-1 .4-1 1-1 2m0 2v1"/>',
    share: '<path d="M12 15V3m-4 4 4-4 4 4M5 11v9h14v-9"/>',
    lock: '<rect x="5" y="10" width="14" height="11" rx="3"/><path d="M8 10V7a4 4 0 0 1 8 0v3m-4 4v3"/>',
  };
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name] || paths.orbit}</svg>`;
};
const asset = (path) => `${import.meta.env.BASE_URL}assets/${path}`;

export default class Launchpad {
  constructor(scene, rocketId) {
    this.scene = scene;
    this.index = Math.max(0, ROCKETS.findIndex((rocket) => rocket.id === rocketId));
    this.controller = new AbortController();
    this.requestId = 0;
    this.progress = MissionSystem.getProgress();
    this.root = document.createElement("main");
    this.root.className = "launchpad";
    this.root.setAttribute("aria-label", tr("Base de lanzamiento Last Loop", "Last Loop launch base"));
    this.root.innerHTML = `
      <header class="lp-header">
        <a class="lp-brand" href="#" aria-label="${tr("Last Loop, primera misión", "Last Loop, first mission")}">${icon("orbit")}<span>LAST<span class="lp-brand-light">LOOP</span><small>${tr("CONTROL DE MISIÓN", "MISSION CONTROL")}</small></span></a>
        <div class="lp-header-center"><span class="lp-dot"></span> ${tr("BASE DE LANZAMIENTO", "LAUNCH BASE")} <span class="lp-divider">/</span> ${tr("TIERRA", "EARTH")}</div>
        <nav class="lp-tools" aria-label="${tr("Preferencias", "Preferences")}"><button data-action="lang" lang="${LANG === "en" ? "es" : "en"}" title="${tr("Play in English", "Jugar en español")}" aria-label="${tr("Play in English", "Jugar en español")}">${icon("globe")}<span>${LANG === "en" ? "ES" : "EN"}</span></button><button data-action="help" title="${tr("Cómo jugar", "How to play")}">${icon("help")}<span>${tr("Cómo jugar", "How to play")}</span></button><button data-action="sound" title="${tr("Activar o desactivar sonido", "Toggle sound")}">${icon("sound")}<span data-sound></span></button></nav>
      </header>
      <div class="lp-content">
        <div class="lp-intro"><div><p class="lp-eyebrow">${tr("TU PRÓXIMA GRAN MISIÓN", "YOUR NEXT GREAT MISSION")}</p><h1>${tr("El cielo es solo <br>el principio", "The sky is only <br>the beginning")}<span>.</span></h1><p>${tr("Diez cohetes legendarios. Tú a los mandos.", "Ten legendary rockets. You at the controls.")}</p></div><div class="lp-career"><span class="lp-rank">${this.rank()}</span><strong>${this.progress.completed.length}<span> / 10</span></strong><span>${tr("insignias de misión", "mission patches")}</span><div class="lp-progress"><i style="width:${Math.min(100, this.progress.completed.length * 10)}%"></i></div></div></div>
        <section class="lp-invitation" hidden aria-live="polite"></section>
        <div class="lp-main-grid">
          <section class="lp-hero" aria-label="${tr("Cohete seleccionado", "Selected rocket")}">
            <div class="lp-hero-grid"></div><div class="lp-orbit lp-orbit-one"></div><div class="lp-orbit lp-orbit-two"></div>
            <div class="lp-hero-copy"><span class="lp-eyebrow lp-serial"></span><h2 class="lp-rocket-name"></h2><p class="lp-rocket-meta"></p><p class="lp-rocket-fact"></p><div class="lp-specs"></div></div>
            <div class="lp-rocket-stage"><span class="lp-stage-word" aria-hidden="true">ORBIT</span><div class="lp-rocket-glow"></div><img class="lp-rocket" alt=""><div class="lp-pad"></div></div>
            <div class="lp-hero-bottom"><span class="lp-availability"></span><span class="lp-hero-coordinate">${tr("TIERRA &nbsp; / &nbsp; ÓRBITA BAJA", "EARTH &nbsp; / &nbsp; LOW ORBIT")}</span></div>
          </section>
          <aside class="lp-mission" aria-label="${tr("Plan de vuelo", "Flight plan")}"><div class="lp-mission-top"><span class="lp-eyebrow">${tr("PLAN DE VUELO", "FLIGHT PLAN")}</span><img class="lp-patch" alt="${tr("Insignia de la misión", "Mission patch")}"></div><h2 class="lp-mission-name"></h2><p class="lp-mission-description"></p><div class="lp-objectives"><div><span>01</span><p><strong>${tr("Alcanza la órbita", "Reach orbit")}</strong><small>${tr("170 km · 6 km/s de velocidad lateral", "170 km · 6 km/s sideways speed")}</small></p></div><div><span>02</span><p><strong class="lp-next-title"></strong><small class="lp-next-description"></small></p></div></div><div class="lp-record"><span>${tr("Tu mejor vuelo", "Your best flight")}<strong data-record></strong></span><span>${tr("Vuelo de referencia", "Reference flight")}<strong data-reference></strong></span></div><button class="lp-launch" data-action="launch">${tr("Despegar", "Launch")} ${icon("arrow")}</button><button class="lp-return" data-action="return" hidden></button><p class="lp-launch-note"></p></aside>
        </div>
        <section class="lp-fleet" aria-label="${tr("Seleccionar cohete", "Choose a rocket")}"><div class="lp-section-title"><h2>${tr("Tu flota<span> / 10 cohetes, 10 historias</span>", "Your fleet<span> / 10 rockets, 10 stories</span>")}</h2><span class="lp-fleet-hint">${tr("EXPLORA LA COLECCIÓN →", "EXPLORE THE COLLECTION →")}</span></div><div class="lp-rocket-list" role="group" aria-label="${tr("Cohetes", "Rockets")}">${ROCKETS.map((rocket, index) => `<button class="lp-rocket-card" data-rocket="${index}" aria-pressed="false"><span class="lp-card-number">${String(index + 1).padStart(2, "0")}</span><span class="lp-card-status">${MissionSystem.isCompleted(rocket.id) ? "★" : MissionSystem.isUnlocked(rocket.id) ? "↗" : icon("lock")}</span><img src="${asset(`rockets/${rocket.id}.png`)}" alt=""><strong>${rocket.shortName || rocket.name}</strong><small>${rocket.year} · ${MissionSystem.isCompleted(rocket.id) ? tr("Completada", "Completed") : MissionSystem.isUnlocked(rocket.id) ? tr("Disponible", "Available") : tr("Por desbloquear", "Locked")}</small></button>`).join("")}</div></section>
        <div class="lp-bottom-grid"><section class="lp-control"><div class="lp-control-heading"><span class="lp-control-icon">✳</span><div><h2>${tr("Tu copiloto tiene mucho que contarte.", "Your copilot has a lot to tell you.")}</h2><p data-ai-status aria-live="polite">${tr("Conectando con Control de Misión…", "Connecting to Mission Control…")}</p></div></div><p class="lp-coach-response" aria-live="polite">${COACH_INTRO}</p><div class="lp-coach-questions"><button data-question="orbit">${tr("¿Cómo llego a la órbita?", "How do I reach orbit?")}</button><button data-question="rocket">${tr("Háblame de este cohete", "Tell me about this rocket")}</button></div></section><button class="lp-training" data-action="landing"><span class="lp-eyebrow">${tr("OTRA FORMA DE TOCAR EL CIELO", "ANOTHER WAY TO TOUCH THE SKY")}</span><strong>${tr("Subir es solo la mitad.", "Going up is only half of it.")}</strong><p>${tr("Aprende a aterrizar un Falcon 9.", "Learn to land a Falcon 9.")}</p><span class="lp-training-link">${tr("Entrenar aterrizaje", "Landing training")} ${icon("arrow")}</span></button></div>
        <footer class="lp-footer"><span>${tr("Hecho para intentarlo una vez más.", "Made for one more try.")}</span><button data-action="share">${icon("share")} ${tr("Invita a un piloto", "Invite a pilot")}</button><span>${tr("Progreso guardado en este navegador", "Progress saved in this browser")}</span></footer>
      </div>
      <div class="lp-mobile-launch"><div><strong data-mobile-rocket></strong><small data-mobile-hint>${tr("Tu próxima misión", "Your next mission")}</small></div><button class="lp-launch" data-action="launch" data-mobile-button>${tr("Despegar", "Launch")} ${icon("arrow")}</button></div>
      <dialog class="lp-help" aria-labelledby="lp-help-title"><form method="dialog"><button class="lp-close" aria-label="${tr("Cerrar ayuda", "Close help")}">×</button></form><p class="lp-eyebrow">${tr("TU PRIMER VUELO", "YOUR FIRST FLIGHT")}</p><h2 id="lp-help-title">${tr("De la plataforma<br>a la órbita.", "From the pad<br>to orbit.")}</h2><ol><li><span>01</span><div>${tr("<strong>Mantén el impulso</strong><p><kbd>ESPACIO</kbd> o <kbd>W</kbd>. En móvil, mantén la palanca. Con mando, <kbd>A</kbd> o <kbd>RT</kbd>.</p>", "<strong>Hold thrust</strong><p><kbd>SPACE</kbd> or <kbd>W</kbd>. On mobile, hold the lever. On a gamepad, <kbd>A</kbd> or <kbd>RT</kbd>.</p>")}</div></li><li><span>02</span><div>${tr("<strong>Sigue la marca verde</strong><p>Gira con <kbd>A</kbd> <kbd>D</kbd>, las flechas o el stick izquierdo. En móvil, usa ◀ y ▶ a la vez que impulsas.</p>", "<strong>Follow the green marker</strong><p>Steer with <kbd>A</kbd> <kbd>D</kbd>, the arrow keys or the left stick. On mobile, use ◀ and ▶ while you thrust.</p>")}</div></li><li><span>03</span><div>${tr("<strong>Separa cada etapa vacía</strong><p>Pulsa <kbd>S</kbd>, SOLTAR o <kbd>X</kbd> en el mando cuando el círculo se cierre y se ponga verde.</p>", "<strong>Drop each empty stage</strong><p>Press <kbd>S</kbd>, DROP or <kbd>X</kbd> on a gamepad when the circle closes and turns green.</p>")}</div></li><li><span>04</span><div>${tr("<strong>Suelta el motor al llegar</strong><p>Sigue la indicación del HUD y mantente en el anillo verde.</p>", "<strong>Cut the engine on arrival</strong><p>Follow the HUD's cue and stay inside the green ring.</p>")}</div></li><li><span>05</span><div>${tr("<strong>Cuida el cohete</strong><p>Si sube la carga del aire, afloja con <kbd>SHIFT</kbd>, bajando la palanca o soltando RT a medias. Así también se cierra una fuga. Si falla el motor, suelta y vuelve a impulsar.</p>", "<strong>Look after the rocket</strong><p>When the air load climbs, ease off with <kbd>SHIFT</kbd>, by lowering the lever or with half RT. That also seals a leak. If the engine fails, let go and thrust again.</p>")}</div></li></ol><p class="lp-help-tip">${tr("P pausa · R reintenta desde pausa · ESC vuelve al hangar · M sonido", "P pause · R retry from pause · ESC back to hangar · M sound")}</p><form method="dialog"><button class="lp-launch">${tr("Entendido. Vamos allá", "Got it. Let's fly")} ${icon("arrow")}</button></form></dialog>`;
    document.getElementById("game-container").append(this.root);
    this.createHistory();
    this.bind();
    this.render();
    this.updateSound();
    this.onMute = () => this.updateSound();
    scene.game.events.on("mute-changed", this.onMute);
    AiClient.isEnabled().then((enabled) => {
      if (!this.root.isConnected) return;
      this.root.querySelector("[data-ai-status]").textContent = enabled ? tr("Con OpenAI · radio en vuelo y análisis de tu partida", "Powered by OpenAI · live flight radio and post-flight analysis") : tr("Radio local activa · los consejos siguen disponibles", "Local radio active · tips are still available");
    });
    if (scene.revealId) scene.game.events.emit("toast", tr("¡Nuevo cohete desbloqueado! Tu flota sigue creciendo.", "New rocket unlocked! Your fleet keeps growing."));
  }

  rank() {
    const count = this.progress.completed.length;
    return count >= 10 ? tr("LEYENDA", "LEGEND") : count >= 6 ? tr("VETERANO", "VETERAN") : count >= 3 ? tr("COMANDANTE", "COMMANDER") : count >= 1 ? tr("PILOTO", "PILOT") : tr("CADETE", "CADET");
  }

  createHistory() {
    const recent = FlightJournal.getRecent().slice(0, 3);
    if (!recent.length) return;
    const section = document.createElement("section");
    section.className = "lp-history";
    section.setAttribute("aria-label", tr("Últimos vuelos", "Recent flights"));
    section.innerHTML = `<div class="lp-section-title"><h2>${tr("Tu bitácora<span> / Cada intento cuenta</span>", "Your logbook<span> / Every attempt counts</span>")}</h2><span class="lp-fleet-hint">${tr("ÚLTIMOS VUELOS", "RECENT FLIGHTS")}</span></div><div class="lp-history-list"></div>`;
    for (const entry of recent) {
      const rocket = ROCKETS.find((rocket) => rocket.id === entry.rocketId);
      if (!rocket) continue;
      const button = document.createElement("button");
      button.className = "lp-history-flight";
      button.dataset.historyRocket = rocket.id;
      button.setAttribute("aria-label", tr(`Preparar otro vuelo con ${rocket.name}`, `Fly ${rocket.name} again`));
      const patch = document.createElement("img");
      patch.src = asset(`patches/${rocket.id}.webp`);
      patch.alt = "";
      const description = document.createElement("span");
      const name = document.createElement("strong");
      name.textContent = rocket.shortName || rocket.name;
      const status = document.createElement("small");
      status.textContent = entry.achieved ? tr("★ Misión completada", "★ Mission complete") : entry.orbited ? tr("Órbita alcanzada", "Orbit reached") : tr("Un paso más cerca", "One step closer");
      description.append(name, status);
      const stats = document.createElement("span");
      stats.className = "lp-history-stats";
      const time = document.createElement("strong");
      time.textContent = formatSeconds(entry.time);
      const altitude = document.createElement("small");
      altitude.textContent = `${entry.maxAltitude} km · ${tr("Volver a volar", "Fly again")} ↗`;
      stats.append(time, altitude);
      button.append(patch, description, stats);
      section.querySelector(".lp-history-list").append(button);
    }
    this.root.querySelector(".lp-bottom-grid").before(section);
  }

  bind() {
    const signal = this.controller.signal;
    this.root.addEventListener("click", (event) => {
      const card = event.target.closest("[data-rocket]");
      if (card) this.select(Number(card.dataset.rocket));
      const history = event.target.closest("[data-history-rocket]");
      if (history) {
        this.select(ROCKETS.findIndex((rocket) => rocket.id === history.dataset.historyRocket));
        this.root.querySelector(".lp-main-grid").scrollIntoView({ block: "start" });
      }
      const question = event.target.closest("[data-question]");
      if (question) this.askEngineer(question.dataset.question);
      const action = event.target.closest("[data-action]")?.dataset.action;
      if (action === "launch") this.launch();
      if (action === "return") this.leave("RecoveryScene", { rocketId: ROCKETS[this.index].id });
      if (action === "landing") this.leave("LandingScene");
      if (action === "sound") this.scene.game.events.emit("toggle-mute");
      if (action === "help") this.root.querySelector("dialog").showModal();
      if (action === "lang") setLanguage(LANG === "en" ? "es" : "en");
      if (action === "share") this.share();
      if (event.target.closest(".lp-brand")) { event.preventDefault(); this.select(0); }
    }, { signal });
    document.addEventListener("keydown", (event) => {
      if (event.repeat || event.ctrlKey || event.metaKey || event.altKey || this.root.querySelector("dialog").open) return;
      if (event.target.closest("button, a, input, textarea, select")) return;
      if (event.key === "Enter") { event.preventDefault(); this.launch(); }
      if (event.key === "ArrowRight" || event.key === "ArrowLeft") {
        event.preventDefault();
        this.select((this.index + (event.key === "ArrowRight" ? 1 : ROCKETS.length - 1)) % ROCKETS.length);
      }
    }, { signal });
  }

  select(index) {
    if (this.leaving) return;
    this.index = index;
    this.scene.audio?.playClick?.();
    this.render();
  }

  render() {
    const rocket = ROCKETS[this.index];
    const unlocked = MissionSystem.isUnlocked(rocket.id);
    if (unlocked) saveSelectedRocketId(rocket.id);
    this.requestId += 1;
    this.root.querySelectorAll("[data-question]").forEach((button) => { button.disabled = false; });
    this.root.querySelector(".lp-coach-response").textContent = COACH_INTRO;
    const set = (selector, text) => { this.root.querySelector(selector).textContent = text; };
    set(".lp-serial", `${tr("VEHÍCULO", "VEHICLE")} ${String(this.index + 1).padStart(2, "0")} / 10 · ${unlocked ? tr("LISTO PARA VOLAR", "READY TO FLY") : tr("POR DESBLOQUEAR", "LOCKED")}`);
    set(".lp-rocket-name", rocket.shortName || rocket.name);
    set(".lp-rocket-meta", `${rocket.country} / ${rocket.year}`);
    set(".lp-rocket-fact", rocket.fact);
    set(".lp-availability", MissionSystem.isCompleted(rocket.id) ? tr("★ MISIÓN COMPLETADA", "★ MISSION COMPLETE") : unlocked ? tr("● SISTEMAS EN VERDE", "● ALL SYSTEMS GO") : tr("○ EXPLORA · DESBLOQUEA · VUELA", "○ EXPLORE · UNLOCK · FLY"));
    const image = this.root.querySelector(".lp-rocket");
    image.src = asset(`rockets/${rocket.id}.png`);
    image.alt = rocket.name;
    this.root.querySelector(".lp-patch").src = asset(`patches/${rocket.id}.webp`);
    this.root.querySelector(".lp-specs").innerHTML = `<span><strong>${rocket.realHeight}<small> m</small></strong>${tr("ALTURA REAL", "REAL HEIGHT")}</span><span><strong>${rocket.stages.length}</strong>${tr("ETAPAS", "STAGES")}</span><span><strong>${formatDecimal(rocket.stats.twr)}<small>×</small></strong>${tr("EMPUJE / PESO", "THRUST / WEIGHT")}</span>`;
    set(".lp-mission-name", rocket.challenge.title);
    set(".lp-mission-description", describeChallenge(rocket.challenge));
    set(".lp-next-title", this.index < ROCKETS.length - 1 ? `${tr("Desbloquea", "Unlock")} ${ROCKETS[this.index + 1].shortName || ROCKETS[this.index + 1].name}` : tr("Completa tu colección", "Complete your collection"));
    set(".lp-next-description", tr("La órbita abre el siguiente cohete. La misión te da la estrella.", "Orbit unlocks the next rocket. The full mission earns the star."));
    const best = MissionSystem.getBest(rocket.id);
    set("[data-record]", best ? formatSeconds(best.time) : tr("Tu marca empieza aquí", "Your record starts here"));
    if (!predictions.has(rocket.id)) predictions.set(rocket.id, FlightPredictor.predict(rocket.stats, getFlightOptions(rocket)));
    const prediction = predictions.get(rocket.id);
    set("[data-reference]", prediction?.success ? formatSeconds(prediction.time) : tr("Alcanza la órbita", "Reach orbit"));
    const launch = this.root.querySelector("[data-action=launch]");
    launch.disabled = !unlocked;
    launch.innerHTML = unlocked ? `${this.progress.launches ? tr("Lanzar misión", "Launch mission") : tr("Mi primer despegue", "My first launch")} ${icon("arrow")}` : `${tr("Cohete bloqueado", "Rocket locked")} ${icon("lock")}`;
    const recovery = describeRecovery(rocket.id);
    const comeback = this.root.querySelector(".lp-return");
    comeback.hidden = !recovery || !MissionSystem.hasOrbited(rocket.id);
    if (recovery) {
      const score = readLandingProgress().best[recovery.levelId];
      comeback.innerHTML = `<span>${tr("Pilotar la vuelta", "Fly the booster home")}<small>${recovery.title}${score ? ` · ${score}/1000` : ""}</small></span>${icon("arrow")}`;
    }
    const touch = window.matchMedia("(pointer: coarse)").matches;
    set(".lp-launch-note", unlocked ? (touch ? tr("En vuelo: mantén la palanca y sigue la marca verde.", "In flight: hold the lever and follow the green marker.") : tr("ENTER para empezar · Mantén ESPACIO para impulsar", "ENTER to start · Hold SPACE to thrust")) : tr(`Llega a la órbita con ${ROCKETS[this.index - 1]?.name} para desbloquearlo.`, `Reach orbit with ${ROCKETS[this.index - 1]?.name} to unlock it.`));
    set("[data-mobile-rocket]", rocket.shortName || rocket.name);
    set("[data-mobile-hint]", unlocked ? tr("Tu próxima misión", "Your next mission") : `${tr("Requiere", "Requires")} ${ROCKETS[this.index - 1]?.shortName || ROCKETS[this.index - 1]?.name}`);
    const mobileLaunch = this.root.querySelector("[data-mobile-button]");
    mobileLaunch.disabled = !unlocked;
    mobileLaunch.innerHTML = `${unlocked ? tr("Despegar", "Launch") : tr("Bloqueado", "Locked")} ${icon(unlocked ? "arrow" : "lock")}`;
    this.root.querySelectorAll("[data-rocket]").forEach((card, index) => {
      card.setAttribute("aria-pressed", String(index === this.index));
      card.classList.toggle("is-locked", !MissionSystem.isUnlocked(ROCKETS[index].id));
    });
    const invitation = this.scene.registry.get("invitation");
    const banner = this.root.querySelector(".lp-invitation");
    banner.hidden = !invitation || invitation.rocketId !== rocket.id;
    banner.textContent = invitation?.time ? tr(`↗ Reto de un amigo: completa «${rocket.challenge.title}» en menos de ${formatSeconds(invitation.time)}.`, `↗ A friend's challenge: complete “${rocket.challenge.title}” in under ${formatSeconds(invitation.time)}.`) : tr("↗ Un piloto te ha invitado a volar este cohete. ¿Llegarás a la órbita?", "↗ A pilot invited you to fly this rocket. Can you make it to orbit?");
  }

  updateSound() {
    const muted = Boolean(this.scene.audio?.muted);
    this.root.querySelector("[data-sound]").textContent = muted ? tr("Sin sonido", "Muted") : tr("Sonido", "Sound");
    this.root.querySelector("[data-action=sound]").setAttribute("aria-pressed", String(!muted));
  }

  async askEngineer(kind) {
    const requestId = ++this.requestId;
    const rocket = ROCKETS[this.index];
    const question = kind === "orbit" ? tr("¿Cómo consigo llegar a la órbita con este cohete?", "How do I get to orbit with this rocket?") : tr("¿Qué tiene de especial este cohete?", "What's special about this rocket?");
    const response = this.root.querySelector(".lp-coach-response");
    const buttons = [...this.root.querySelectorAll("[data-question]")];
    buttons.forEach((button) => { button.disabled = true; });
    response.textContent = tr("Control de Misión está preparando tu respuesta…", "Mission Control is preparing your answer…");
    const reply = await AiClient.ask("engineer", { history: [{ role: "user", content: question }], rocket: { name: rocket.name, challenge: rocket.challenge } });
    if (!this.root.isConnected || requestId !== this.requestId) return;
    const fallback = kind === "rocket" ? rocket.fact : tr("Mantén el impulso, gira poco a poco hacia la derecha y sigue la marca verde. Separa cada etapa vacía. Cuando el HUD indique soltar el motor, deja de impulsar para entrar en órbita.", "Hold thrust, ease gently to the right and follow the green marker. Drop each empty stage. When the HUD tells you to cut the engine, let go of thrust to settle into orbit.");
    response.textContent = `${reply.text ? "Control · OpenAI" : tr("Consejo local", "Local tip")}: ${reply.text || fallback}`;
    buttons.forEach((button) => { button.disabled = false; });
  }

  launch() {
    if (MissionSystem.isUnlocked(ROCKETS[this.index].id)) this.leave("FlightScene", { rocketId: ROCKETS[this.index].id });
  }

  leave(scene, data) {
    if (this.leaving) return;
    this.leaving = true;
    this.scene.audio?.resume?.();
    this.scene.audio?.playClick?.();
    this.scene.scene.start(scene, data);
  }

  async share() {
    if (this.sharing) return;
    this.sharing = true;
    const rocket = ROCKETS[this.index];
    const url = buildChallengeUrl(getShareUrl(), rocket.id);
    const result = await shareFlight({ text: tr(`🚀 Te reto a llegar a la órbita con ${rocket.name}. Juega a Last Loop, gratis y sin registro.\n${url}`, `🚀 I dare you to reach orbit with ${rocket.name}. Play Last Loop, free and no sign-up.\n${url}`), native: Boolean(navigator.share) });
    this.sharing = false;
    if (!this.root.isConnected) return;
    if (["shared", "copied"].includes(result)) trackScreen(`/compartir/${rocket.id}`);
    if (result === "copied") this.scene.game.events.emit("toast", tr("Invitación copiada. ¡Reta a un amigo!", "Invite copied. Challenge a friend!"));
    if (result === "failed") this.scene.game.events.emit("toast", tr("No se pudo copiar. Prueba desde un navegador con HTTPS.", "Couldn't copy. Try a browser on HTTPS."));
  }

  destroy() {
    this.controller.abort();
    this.requestId += 1;
    this.scene.game.events.off("mute-changed", this.onMute);
    this.root.querySelector("dialog").close();
    this.root.remove();
  }
}
