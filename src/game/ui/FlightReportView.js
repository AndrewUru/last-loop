import { formatSeconds } from "./theme.js";
import { tr } from "../i18n.js";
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
      <header class="fr-header"><span class="fr-wordmark">LAST<span>LOOP</span> <small>${tr("INFORME DE VUELO", "FLIGHT REPORT")}</small></span><button data-report-action="hangar" class="fr-close" aria-label="${tr("Volver al hangar", "Back to hangar")}">Hangar <span aria-hidden="true">↗</span></button></header>
      <div class="fr-scroll">
        <section class="fr-intro"><div><p class="fr-eyebrow" data-badge></p><h1 id="fr-title" tabindex="-1"></h1><p class="fr-reason"></p><p class="fr-record" hidden></p></div><img class="fr-patch" alt="${tr("Insignia de la misión", "Mission patch")}"></section>
        <div class="fr-stats" aria-label="${tr("Telemetría final", "Final telemetry")}"><div><span>${tr("TIEMPO DE VUELO", "FLIGHT TIME")}</span><strong data-time></strong></div><div><span>${tr("ALTURA MÁXIMA", "MAX ALTITUDE")}</span><strong data-altitude></strong></div><div><span>${tr("COMBUSTIBLE FINAL", "FUEL LEFT")}</span><strong data-fuel></strong></div></div>
        <div class="fr-recovery" hidden><div><strong></strong><p></p></div><button data-report-action="recovery"><span></span>${arrow}</button></div>
        <div class="fr-grid"><section class="fr-mission"><p class="fr-eyebrow">${tr("TU MISIÓN", "YOUR MISSION")}</p><h2 data-mission></h2><p data-mission-status></p><div class="fr-precision" hidden><strong></strong><span></span><ul></ul></div><ul class="fr-missed"></ul><div class="fr-unlock" hidden><img alt=""><div><small>${tr("NUEVO COHETE DESBLOQUEADO", "NEW ROCKET UNLOCKED")}</small><strong data-unlock></strong><span>${tr("Tu próxima aventura está lista.", "Your next adventure is ready.")}</span></div></div><p class="fr-challenge" hidden></p><details class="fr-timeline"><summary>${tr("Así fue tu vuelo", "How your flight went")} <span>+</span></summary><ol></ol></details></section><section class="fr-coach" aria-label="${tr("Análisis del vuelo", "Flight analysis")}"><div class="fr-coach-heading"><span aria-hidden="true">✳</span><div><p class="fr-eyebrow">${tr("CONTROL DE MISIÓN", "MISSION CONTROL")}</p><h2>${tr("Un intento. Un aprendizaje.", "One attempt. One lesson.")}</h2></div></div><p class="fr-debrief" aria-live="polite">${tr("Preparando el informe de tu vuelo.", "Preparing your flight report.")}</p><p class="fr-ai-status" role="status">${tr("Consejo de vuelo", "Flight tip")}</p><div class="fr-coach-footer">${tr("La próxima vez, prueba un cambio a la vez.", "Next time, try one change at a time.")}</div></section></div>
        <div class="fr-share"><div><strong>${tr("Un vuelo que merece contarse.", "A flight worth sharing.")}</strong><p>${tr("Comparte tu resultado y reta a otro piloto.", "Share your result and challenge another pilot.")}</p></div><div class="fr-share-actions"><button data-report-action="download" disabled>${tr("Preparando tarjeta…", "Preparing card…")}</button><button data-report-action="share">${tr("Retar a un amigo ↗", "Challenge a friend ↗")}</button></div></div>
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
    text("[data-mission-status]", result.challenge.achieved ? tr("★ Insignia conseguida. La misión lleva tu firma.", "★ Patch earned. This mission has your name on it.") : result.challenge.orbited ? tr("Órbita alcanzada. Todavía puedes conseguir la insignia.", "Orbit reached. You can still earn the patch.") : tr("La misión sigue abierta. Cada vuelo cuenta para aprender.", "The mission is still open. Every flight teaches you something."));
    text("[data-report-action=primary] span", report.primary);
    text("[data-report-action=secondary]", report.secondary);
    this.root.querySelector(".fr-patch").src = asset(`patches/${rocket.id}.webp`);
    if (!result.challenge.achieved) this.root.querySelector(".fr-patch").classList.add("fr-unearned");
    if (report.record) { text(".fr-record", `↗ ${report.record}`); this.root.querySelector(".fr-record").hidden = false; }
    for (const missed of report.missed) {
      const item = document.createElement("li");
      item.textContent = missed;
      this.root.querySelector(".fr-missed").append(item);
    }
    if (result.precision) {
      const { total, medal, parts } = result.precision;
      const box = this.root.querySelector(".fr-precision");
      box.hidden = false;
      box.dataset.medal = medal?.id || "none";
      text(".fr-precision strong", `${total}/100`);
      text(".fr-precision span", `${tr("Precisión de vuelo", "Flight precision")}${medal ? ` · ${medal.label}` : ""}`);
      for (const part of parts) {
        const item = document.createElement("li");
        item.textContent = `${part.label} ${part.points}/25`;
        box.querySelector("ul").append(item);
      }
    }
    if (report.recovery) {
      const box = this.root.querySelector(".fr-recovery");
      box.hidden = false;
      text(".fr-recovery strong", tr("Tu propulsor aún está en el aire.", "Your booster is still up there."));
      text(".fr-recovery p", report.recovery.text);
      text(".fr-recovery button span", tr("Pilotar la vuelta", "Fly it home"));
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
    if (action === "recovery") this.scene.startRecovery();
    if (action === "retry") this.scene.restartFlight();
    if (action === "hangar") this.scene.returnToHangar();
  }

  setDebrief(text, ai, { pending = false } = {}) {
    this.root.querySelector(".fr-debrief").textContent = text;
    this.root.querySelector(".fr-ai-status").textContent = ai ? tr("Análisis personalizado con OpenAI", "Personalized analysis by OpenAI") : pending ? tr("Consejo local · preparando análisis con IA…", "Local tip · preparing AI analysis…") : tr("Consejo local · disponible sin IA", "Local tip · works without AI");
  }

  setShareReady(ready) {
    if (!this.root.isConnected) return;
    const button = this.root.querySelector("[data-report-action=download]");
    button.disabled = !ready || this.navigating;
    button.textContent = ready ? tr("Guardar tarjeta ↓", "Save card ↓") : tr("Tarjeta no disponible", "Card unavailable");
  }

  setShareBusy(busy) {
    const button = this.root.querySelector("[data-report-action=share]");
    button.disabled = busy || this.navigating;
    button.textContent = busy ? tr("Compartiendo…", "Sharing…") : tr("Retar a un amigo ↗", "Challenge a friend ↗");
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
