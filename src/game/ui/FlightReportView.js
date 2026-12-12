import { formatSeconds } from "./theme.js";
import "./flight-report.css";

const asset = (path) => `${import.meta.env.BASE_URL}assets/${path}`;
const arrow = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" aria-hidden="true"><path d="M4 12h15m-6-6 6 6-6 6"/></svg>';

// HTML owns the report layout and focus. It never advances the simulation.
export default class FlightReportView {
  constructor(scene, result, report) {
    this.scene = scene;
    this.controller = new AbortController();
    this.root = document.createElement("dialog");
    this.root.className = `flight-report fr-${report.tone}`;
    this.root.setAttribute("aria-labelledby", "fr-title");
    this.root.innerHTML = `
      <header class="fr-header"><span class="fr-wordmark">LAST<span>LOOP</span> <small>INFORME DE VUELO</small></span><button data-report-action="hangar" class="fr-close" aria-label="Volver al hangar">Hangar <span aria-hidden="true">↗</span></button></header>
      <div class="fr-scroll">
        <section class="fr-intro"><div><p class="fr-eyebrow" data-badge></p><h1 id="fr-title" tabindex="-1"></h1><p class="fr-reason"></p><p class="fr-record" hidden></p></div><img class="fr-patch" alt="Insignia de la misión"></section>
        <div class="fr-stats" aria-label="Telemetría final"><div><span>TIEMPO DE VUELO</span><strong data-time></strong></div><div><span>ALTURA MÁXIMA</span><strong data-altitude></strong></div><div><span>COMBUSTIBLE FINAL</span><strong data-fuel></strong></div></div>
        <div class="fr-grid"><section class="fr-mission"><p class="fr-eyebrow">TU MISIÓN</p><h2 data-mission></h2><p data-mission-status></p><ul class="fr-missed"></ul><div class="fr-unlock" hidden><img alt=""><div><small>NUEVO COHETE DESBLOQUEADO</small><strong data-unlock></strong><span>Tu próxima aventura está lista.</span></div></div><p class="fr-challenge" hidden></p><details class="fr-timeline"><summary>Así fue tu vuelo <span>+</span></summary><ol></ol></details></section><section class="fr-coach" aria-label="Análisis del vuelo"><div class="fr-coach-heading"><span aria-hidden="true">✳</span><div><p class="fr-eyebrow">CONTROL DE MISIÓN</p><h2>Un intento. Un aprendizaje.</h2></div></div><p class="fr-debrief" aria-live="polite">Preparando el informe de tu vuelo.</p><p class="fr-ai-status" role="status">Consejo de vuelo</p><div class="fr-coach-footer">La próxima vez, prueba un cambio a la vez.</div></section></div>
        <div class="fr-share"><div><strong>Un vuelo que merece contarse.</strong><p>Comparte tu resultado y reta a otro piloto.</p></div><div class="fr-share-actions"><button data-report-action="download" disabled>Preparando tarjeta…</button><button data-report-action="share">Retar a un amigo ↗</button></div></div>
        <p class="fr-share-status" role="status"></p>
      </div>
      <footer class="fr-actions"><button data-report-action="secondary" class="fr-secondary"></button><button data-report-action="primary" class="fr-primary"><span></span>${arrow}</button></footer>`;
    const text = (selector, value) => { this.root.querySelector(selector).textContent = value; };
    const rocket = scene.rocketDef;
    text("[data-badge]", `${report.badge} / ${rocket.shortName || rocket.name}`);
    text("#fr-title", report.title);
    text(".fr-reason", result.reason);
    text("[data-time]", formatSeconds(result.time));
    text("[data-altitude]", `${Math.round(result.maxAltitude)} km`);
    text("[data-fuel]", `${result.fuelPercent}%`);
    text("[data-mission]", rocket.challenge.title);
    text("[data-mission-status]", result.challenge.achieved ? "★ Insignia conseguida. La misión lleva tu firma." : result.challenge.orbited ? "Órbita alcanzada. Todavía puedes conseguir la insignia." : "La misión sigue abierta. Cada vuelo cuenta para aprender.");
    text("[data-report-action=primary] span", report.primary);
    text("[data-report-action=secondary]", report.primaryIsNext ? "Repetir vuelo" : report.unlocked ? `Ver ${report.unlocked.shortName || report.unlocked.name}` : "Volver al hangar");
    this.root.querySelector(".fr-patch").src = asset(`patches/${rocket.id}.webp`);
    if (!result.challenge.achieved) this.root.querySelector(".fr-patch").classList.add("fr-unearned");
    if (report.record) { text(".fr-record", `↗ ${report.record}`); this.root.querySelector(".fr-record").hidden = false; }
    for (const missed of report.missed) {
      const item = document.createElement("li");
      item.textContent = missed;
      this.root.querySelector(".fr-missed").append(item);
    }
    if (report.unlocked) {
      const unlock = this.root.querySelector(".fr-unlock");
      unlock.hidden = false;
      unlock.querySelector("img").src = asset(`rockets/${report.unlocked.id}.png`);
      text("[data-unlock]", report.unlocked.name);
    }
    if (report.invitation) {
      this.root.querySelector(".fr-challenge").hidden = false;
      text(".fr-challenge", report.invitation);
    }
    for (const event of report.timeline) {
      const item = document.createElement("li");
      const time = document.createElement("time");
      time.textContent = formatSeconds(event.time);
      const label = document.createElement("span");
      label.textContent = event.label;
      item.append(time, label);
      this.root.querySelector(".fr-timeline ol").append(item);
    }
    this.root.addEventListener("click", (event) => {
      const action = event.target.closest("[data-report-action]")?.dataset.reportAction;
      if (action) this.act(action);
    }, { signal: this.controller.signal });
    this.root.addEventListener("cancel", (event) => { event.preventDefault(); this.act("hangar"); }, { signal: this.controller.signal });
    this.root.addEventListener("keydown", (event) => {
      if (event.repeat || event.ctrlKey || event.metaKey || event.altKey || event.target.closest("button, summary, a")) return;
      if (event.key === "Enter") { event.preventDefault(); this.act("primary"); }
      if (event.key.toLowerCase() === "r") { event.preventDefault(); this.act("retry"); }
    }, { signal: this.controller.signal });
    scene.input.keyboard.resetKeys();
    scene.input.keyboard.enabled = false;
    scene.input.keyboard.disableGlobalCapture();
    document.getElementById("game-container").append(this.root);
    this.root.showModal();
    this.root.querySelector("h1").focus({ preventScroll: true });
  }

  act(action) {
    if (this.navigating) return;
    if (action === "share") { this.scene.shareResult(); return; }
    if (action === "download") { this.scene.downloadResultCard(); return; }
    this.navigating = true;
    this.root.querySelectorAll("button").forEach((button) => { button.disabled = true; });
    if (action === "primary") this.scene.handleResultPrimaryAction();
    if (action === "secondary") this.scene.handleResultSecondaryAction();
    if (action === "retry") this.scene.restartFlight();
    if (action === "hangar") this.scene.returnToHangar();
  }

  setDebrief(text, ai, { pending = false } = {}) {
    this.root.querySelector(".fr-debrief").textContent = text;
    this.root.querySelector(".fr-ai-status").textContent = ai ? "Análisis personalizado con OpenAI" : pending ? "Consejo local · preparando análisis con IA…" : "Consejo local · disponible sin IA";
  }

  setShareReady(ready) {
    if (!this.root.isConnected) return;
    const button = this.root.querySelector("[data-report-action=download]");
    button.disabled = !ready || this.navigating;
    button.textContent = ready ? "Guardar tarjeta ↓" : "Tarjeta no disponible";
  }

  setShareBusy(busy) {
    const button = this.root.querySelector("[data-report-action=share]");
    button.disabled = busy || this.navigating;
    button.textContent = busy ? "Compartiendo…" : "Retar a un amigo ↗";
  }

  announce(text) {
    this.root.querySelector(".fr-share-status").textContent = text;
  }

  destroy() {
    this.controller.abort();
    this.root.close();
    this.root.remove();
    this.scene.input.keyboard.enabled = true;
    this.scene.input.keyboard.enableGlobalCapture();
  }
}
