import { ROCKETS, describeChallenge, saveSelectedRocketId, getFlightOptions } from "../data/rockets.js";
import MissionSystem from "../systems/MissionSystem.js";
import FlightJournal from "../systems/FlightJournal.js";
import FlightPredictor from "../systems/FlightPredictor.js";
import { AiClient } from "../ai/AiClient.js";
import { buildChallengeUrl } from "../systems/FlightChallenge.js";
import { getShareUrl, shareFlight } from "../systems/ShareFlight.js";
import { trackScreen } from "../systems/Analytics.js";
import { formatSeconds } from "./theme.js";
import "./launchpad.css";

const predictions = new Map();
const icon = (name) => {
  const paths = {
    orbit: '<ellipse cx="12" cy="12" rx="10" ry="5" transform="rotate(-35 12 12)"/><circle cx="12" cy="12" r="3"/>',
    arrow: '<path d="M5 12h14m-6-6 6 6-6 6"/>',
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
    this.root.setAttribute("aria-label", "Base de lanzamiento Last Loop");
    this.root.innerHTML = `
      <header class="lp-header">
        <a class="lp-brand" href="#" aria-label="Last Loop, primera misión">${icon("orbit")}<span>LAST<span class="lp-brand-light">LOOP</span><small>CONTROL DE MISIÓN</small></span></a>
        <div class="lp-header-center"><span class="lp-dot"></span> BASE DE LANZAMIENTO <span class="lp-divider">/</span> TIERRA</div>
        <nav class="lp-tools" aria-label="Preferencias"><button data-action="help" title="Cómo jugar">${icon("help")}<span>Cómo jugar</span></button><button data-action="sound" title="Activar o desactivar sonido">${icon("sound")}<span data-sound></span></button></nav>
      </header>
      <div class="lp-content">
        <div class="lp-intro"><div><p class="lp-eyebrow">TU PRÓXIMA GRAN MISIÓN</p><h1>El cielo es solo <br>el principio<span>.</span></h1><p>Diez cohetes legendarios. Tú a los mandos.</p></div><div class="lp-career"><span class="lp-rank">${this.rank()}</span><strong>${this.progress.completed.length}<span> / 10</span></strong><span>insignias de misión</span><div class="lp-progress"><i style="width:${Math.min(100, this.progress.completed.length * 10)}%"></i></div></div></div>
        <section class="lp-invitation" hidden aria-live="polite"></section>
        <div class="lp-main-grid">
          <section class="lp-hero" aria-label="Cohete seleccionado">
            <div class="lp-hero-grid"></div><div class="lp-orbit lp-orbit-one"></div><div class="lp-orbit lp-orbit-two"></div>
            <div class="lp-hero-copy"><span class="lp-eyebrow lp-serial"></span><h2 class="lp-rocket-name"></h2><p class="lp-rocket-meta"></p><p class="lp-rocket-fact"></p><div class="lp-specs"></div></div>
            <div class="lp-rocket-stage"><span class="lp-stage-word" aria-hidden="true">ORBIT</span><div class="lp-rocket-glow"></div><img class="lp-rocket" alt=""><div class="lp-pad"></div></div>
            <div class="lp-hero-bottom"><span class="lp-availability"></span><span class="lp-hero-coordinate">TIERRA &nbsp; / &nbsp; ÓRBITA BAJA</span></div>
          </section>
          <aside class="lp-mission" aria-label="Plan de vuelo"><div class="lp-mission-top"><span class="lp-eyebrow">PLAN DE VUELO</span><img class="lp-patch" alt="Insignia de la misión"></div><h2 class="lp-mission-name"></h2><p class="lp-mission-description"></p><div class="lp-objectives"><div><span>01</span><p><strong>Alcanza la órbita</strong><small>170 km · 6 km/s de velocidad lateral</small></p></div><div><span>02</span><p><strong class="lp-next-title"></strong><small class="lp-next-description"></small></p></div></div><div class="lp-record"><span>Tu mejor vuelo<strong data-record></strong></span><span>Vuelo de referencia<strong data-reference></strong></span></div><button class="lp-launch" data-action="launch">Despegar ${icon("arrow")}</button><p class="lp-launch-note"></p></aside>
        </div>
        <section class="lp-fleet" aria-label="Seleccionar cohete"><div class="lp-section-title"><h2>Tu flota<span> / 10 cohetes, 10 historias</span></h2><span class="lp-fleet-hint">EXPLORA LA COLECCIÓN →</span></div><div class="lp-rocket-list" role="group" aria-label="Cohetes">${ROCKETS.map((rocket, index) => `<button class="lp-rocket-card" data-rocket="${index}" aria-pressed="false"><span class="lp-card-number">${String(index + 1).padStart(2, "0")}</span><span class="lp-card-status">${MissionSystem.isCompleted(rocket.id) ? "★" : MissionSystem.isUnlocked(rocket.id) ? "↗" : icon("lock")}</span><img src="${asset(`rockets/${rocket.id}.png`)}" alt=""><strong>${rocket.shortName || rocket.name}</strong><small>${rocket.year} · ${MissionSystem.isCompleted(rocket.id) ? "Completada" : MissionSystem.isUnlocked(rocket.id) ? "Disponible" : "Por desbloquear"}</small></button>`).join("")}</div></section>
        <div class="lp-bottom-grid"><section class="lp-control"><div class="lp-control-heading"><span class="lp-control-icon">✳</span><div><h2>Tu copiloto tiene mucho que contarte.</h2><p data-ai-status aria-live="polite">Conectando con Control de Misión…</p></div></div><p class="lp-coach-response" aria-live="polite">Empieza en vertical, gira suavemente y sigue la flecha. Yo te acompaño hasta la órbita.</p><div class="lp-coach-questions"><button data-question="orbit">¿Cómo llego a la órbita?</button><button data-question="rocket">Háblame de este cohete</button></div></section><button class="lp-training" data-action="landing"><span class="lp-eyebrow">OTRA FORMA DE TOCAR EL CIELO</span><strong>Subir es solo la mitad.</strong><p>Aprende a aterrizar un Falcon 9.</p><span class="lp-training-link">Entrenar aterrizaje ${icon("arrow")}</span></button></div>
        <footer class="lp-footer"><span>Hecho para intentarlo una vez más.</span><button data-action="share">${icon("share")} Invita a un piloto</button><span>Progreso guardado en este navegador</span></footer>
      </div>
      <div class="lp-mobile-launch"><div><strong data-mobile-rocket></strong><small data-mobile-hint>Tu próxima misión</small></div><button class="lp-launch" data-action="launch" data-mobile-button>Despegar ${icon("arrow")}</button></div>
      <dialog class="lp-help" aria-labelledby="lp-help-title"><form method="dialog"><button class="lp-close" aria-label="Cerrar ayuda">×</button></form><p class="lp-eyebrow">TU PRIMER VUELO</p><h2 id="lp-help-title">De la plataforma<br>a la órbita.</h2><ol><li><span>01</span><div><strong>Mantén el impulso</strong><p><kbd>ESPACIO</kbd> o <kbd>W</kbd>. En móvil, mantén IMPULSO.</p></div></li><li><span>02</span><div><strong>Sigue la flecha verde</strong><p>Gira con <kbd>A</kbd> <kbd>D</kbd> o las flechas. En móvil, usa ◀ y ▶ a la vez que impulsas.</p></div></li><li><span>03</span><div><strong>Separa cada etapa vacía</strong><p>Pulsa <kbd>S</kbd> o SEPARAR cuando se agote el depósito.</p></div></li><li><span>04</span><div><strong>Suelta el motor al llegar</strong><p>Sigue la indicación del HUD y mantente en el anillo verde.</p></div></li></ol><p class="lp-help-tip">P pausa · R reintenta desde pausa · ESC vuelve al hangar</p><form method="dialog"><button class="lp-launch">Entendido. Vamos allá ${icon("arrow")}</button></form></dialog>`;
    document.getElementById("game-container").append(this.root);
    this.createHistory();
    this.bind();
    this.render();
    this.updateSound();
    this.onMute = () => this.updateSound();
    scene.game.events.on("mute-changed", this.onMute);
    AiClient.isEnabled().then((enabled) => {
      if (!this.root.isConnected) return;
      this.root.querySelector("[data-ai-status]").textContent = enabled ? "Con OpenAI · radio en vuelo y análisis de tu partida" : "Radio local activa · los consejos siguen disponibles";
    });
    if (scene.revealId) scene.game.events.emit("toast", "¡Nuevo cohete desbloqueado! Tu flota sigue creciendo.");
  }

  rank() {
    const count = this.progress.completed.length;
    return count >= 10 ? "LEYENDA" : count >= 6 ? "VETERANO" : count >= 3 ? "COMANDANTE" : count >= 1 ? "PILOTO" : "CADETE";
  }

  createHistory() {
    const recent = FlightJournal.getRecent().slice(0, 3);
    if (!recent.length) return;
    const section = document.createElement("section");
    section.className = "lp-history";
    section.setAttribute("aria-label", "Últimos vuelos");
    section.innerHTML = '<div class="lp-section-title"><h2>Tu bitácora<span> / Cada intento cuenta</span></h2><span class="lp-fleet-hint">ÚLTIMOS VUELOS</span></div><div class="lp-history-list"></div>';
    for (const entry of recent) {
      const rocket = ROCKETS.find((rocket) => rocket.id === entry.rocketId);
      if (!rocket) continue;
      const button = document.createElement("button");
      button.className = "lp-history-flight";
      button.dataset.historyRocket = rocket.id;
      button.setAttribute("aria-label", `Preparar otro vuelo con ${rocket.name}`);
      const patch = document.createElement("img");
      patch.src = asset(`patches/${rocket.id}.webp`);
      patch.alt = "";
      const description = document.createElement("span");
      const name = document.createElement("strong");
      name.textContent = rocket.shortName || rocket.name;
      const status = document.createElement("small");
      status.textContent = entry.achieved ? "★ Misión completada" : entry.orbited ? "Órbita alcanzada" : "Un paso más cerca";
      description.append(name, status);
      const stats = document.createElement("span");
      stats.className = "lp-history-stats";
      const time = document.createElement("strong");
      time.textContent = formatSeconds(entry.time);
      const altitude = document.createElement("small");
      altitude.textContent = `${entry.maxAltitude} km · Volver a volar ↗`;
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
      if (action === "landing") this.leave("LandingScene");
      if (action === "sound") this.scene.game.events.emit("toggle-mute");
      if (action === "help") this.root.querySelector("dialog").showModal();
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
    this.root.querySelector(".lp-coach-response").textContent = "Empieza en vertical, gira suavemente y sigue la flecha. Yo te acompaño hasta la órbita.";
    const set = (selector, text) => { this.root.querySelector(selector).textContent = text; };
    set(".lp-serial", `VEHÍCULO ${String(this.index + 1).padStart(2, "0")} / 10 · ${unlocked ? "LISTO PARA VOLAR" : "POR DESBLOQUEAR"}`);
    set(".lp-rocket-name", rocket.shortName || rocket.name);
    set(".lp-rocket-meta", `${rocket.country} / ${rocket.year}`);
    set(".lp-rocket-fact", rocket.fact);
    set(".lp-availability", MissionSystem.isCompleted(rocket.id) ? "★ MISIÓN COMPLETADA" : unlocked ? "● SISTEMAS EN VERDE" : "○ EXPLORA · DESBLOQUEA · VUELA");
    const image = this.root.querySelector(".lp-rocket");
    image.src = asset(`rockets/${rocket.id}.png`);
    image.alt = rocket.name;
    this.root.querySelector(".lp-patch").src = asset(`patches/${rocket.id}.webp`);
    this.root.querySelector(".lp-specs").innerHTML = `<span><strong>${rocket.realHeight}<small> m</small></strong>ALTURA REAL</span><span><strong>${rocket.stages.length}</strong>ETAPAS</span><span><strong>${rocket.stats.twr.toFixed(1)}<small>×</small></strong>EMPUJE / PESO</span>`;
    set(".lp-mission-name", rocket.challenge.title);
    set(".lp-mission-description", describeChallenge(rocket.challenge));
    set(".lp-next-title", this.index < ROCKETS.length - 1 ? `Desbloquea ${ROCKETS[this.index + 1].shortName || ROCKETS[this.index + 1].name}` : "Completa tu colección");
    set(".lp-next-description", "La órbita abre el siguiente cohete. La misión te da la estrella.");
    const best = MissionSystem.getBest(rocket.id);
    set("[data-record]", best ? formatSeconds(best.time) : "Tu marca empieza aquí");
    if (!predictions.has(rocket.id)) predictions.set(rocket.id, FlightPredictor.predict(rocket.stats, getFlightOptions(rocket)));
    const prediction = predictions.get(rocket.id);
    set("[data-reference]", prediction?.success ? formatSeconds(prediction.time) : "Alcanza la órbita");
    const launch = this.root.querySelector("[data-action=launch]");
    launch.disabled = !unlocked;
    launch.innerHTML = unlocked ? `${this.progress.launches ? "Lanzar misión" : "Mi primer despegue"} ${icon("arrow")}` : `Cohete bloqueado ${icon("lock")}`;
    const touch = window.matchMedia("(pointer: coarse)").matches;
    set(".lp-launch-note", unlocked ? (touch ? "En vuelo: mantén IMPULSO y sigue la flecha verde." : "ENTER para empezar · Mantén ESPACIO para impulsar") : `Llega a la órbita con ${ROCKETS[this.index - 1]?.name} para desbloquearlo.`);
    set("[data-mobile-rocket]", rocket.shortName || rocket.name);
    set("[data-mobile-hint]", unlocked ? "Tu próxima misión" : `Requiere ${ROCKETS[this.index - 1]?.shortName || ROCKETS[this.index - 1]?.name}`);
    const mobileLaunch = this.root.querySelector("[data-mobile-button]");
    mobileLaunch.disabled = !unlocked;
    mobileLaunch.innerHTML = `${unlocked ? "Despegar" : "Bloqueado"} ${icon(unlocked ? "arrow" : "lock")}`;
    this.root.querySelectorAll("[data-rocket]").forEach((card, index) => {
      card.setAttribute("aria-pressed", String(index === this.index));
      card.classList.toggle("is-locked", !MissionSystem.isUnlocked(ROCKETS[index].id));
    });
    const invitation = this.scene.registry.get("invitation");
    const banner = this.root.querySelector(".lp-invitation");
    banner.hidden = !invitation || invitation.rocketId !== rocket.id;
    banner.textContent = invitation?.time ? `↗ Reto de un amigo: completa «${rocket.challenge.title}» en menos de ${formatSeconds(invitation.time)}.` : "↗ Un piloto te ha invitado a volar este cohete. ¿Llegarás a la órbita?";
  }

  updateSound() {
    const muted = Boolean(this.scene.audio?.muted);
    this.root.querySelector("[data-sound]").textContent = muted ? "Sin sonido" : "Sonido";
    this.root.querySelector("[data-action=sound]").setAttribute("aria-pressed", String(!muted));
  }

  async askEngineer(kind) {
    const requestId = ++this.requestId;
    const rocket = ROCKETS[this.index];
    const question = kind === "orbit" ? "¿Cómo consigo llegar a la órbita con este cohete?" : "¿Qué tiene de especial este cohete?";
    const response = this.root.querySelector(".lp-coach-response");
    const buttons = [...this.root.querySelectorAll("[data-question]")];
    buttons.forEach((button) => { button.disabled = true; });
    response.textContent = "Control de Misión está preparando tu respuesta…";
    const reply = await AiClient.ask("engineer", { history: [{ role: "user", content: question }], rocket: { name: rocket.name, challenge: rocket.challenge } });
    if (!this.root.isConnected || requestId !== this.requestId) return;
    const fallback = kind === "rocket" ? rocket.fact : "Mantén el impulso, gira poco a poco hacia la derecha y sigue la flecha verde. Separa cada etapa vacía. Cuando el HUD indique soltar el motor, deja de impulsar para entrar en órbita.";
    response.textContent = `${reply.text ? "Control · OpenAI" : "Consejo local"}: ${reply.text || fallback}`;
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
    const result = await shareFlight({ text: `🚀 Te reto a llegar a la órbita con ${rocket.name}. Juega a Last Loop, gratis y sin registro.\n${url}`, native: Boolean(navigator.share) });
    this.sharing = false;
    if (!this.root.isConnected) return;
    if (["shared", "copied"].includes(result)) trackScreen(`/compartir/${rocket.id}`);
    if (result === "copied") this.scene.game.events.emit("toast", "Invitación copiada. ¡Reta a un amigo!");
    if (result === "failed") this.scene.game.events.emit("toast", "No se pudo copiar. Prueba desde un navegador con HTTPS.");
  }

  destroy() {
    this.controller.abort();
    this.requestId += 1;
    this.scene.game.events.off("mute-changed", this.onMute);
    this.root.querySelector("dialog").close();
    this.root.remove();
  }
}
