import { AiClient } from "../../ai/AiClient.js";
import MissionControl from "../../ai/MissionControl.js";
import { getMissionPhases } from "../../data/rockets.js";
import { getIssPosition, getUpcomingLaunches, summarizeLaunch } from "../../data/realSpace.js";
import { UI_FONT, formatSeconds } from "../../ui/theme.js";
import { INCIDENTS } from "../../systems/Incidents.js";
import { tr } from "../../i18n.js";

// Mission Control on the radio during a flight: a pre-launch briefing with
// real news, short calls at the key moments, and a debrief of the telemetry
// at the end. The flight log gathered here is what the debrief is built on.

const PANEL_DEPTH = 60;
// How far the panel fades when the rocket passes behind it anyway.
const BEHIND_ALPHA = 0.28;

// Lowest screen y the rocket may sit at so a panel that spans the middle of
// the screen does not cover it. Unchanged when the panel is off to a side.
export function bottomAbovePanel(safeTop, safeBottom, panel, reach, width) {
  if (!panel) return safeBottom;
  const middle = width / 2;
  if (panel.x > middle + 40 || panel.x + panel.width < middle - 40) return safeBottom;
  return Math.min(safeBottom, Math.max(safeTop + 48, panel.y - reach));
}

// Whether a circle around the rocket on screen touches the panel.
export function rocketBehindPanel(panel, x, y, radius) {
  if (!panel) return false;
  const cx = Math.max(panel.x, Math.min(x, panel.x + panel.width));
  const cy = Math.max(panel.y, Math.min(y, panel.y + panel.height));
  return Math.hypot(x - cx, y - cy) < radius;
}

function round(value, digits = 1) {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

export const flightSceneCommsMethods = {
  createComms() {
    this.commsPanel = this.add.graphics().setScrollFactor(0).setDepth(PANEL_DEPTH);
    this.commsLabel = this.add
      .text(0, 0, tr("CONTROL DE MISIÓN", "MISSION CONTROL"), { fontFamily: UI_FONT, fontSize: "11px", fontStyle: "bold", color: "#73f7c0" })
      .setScrollFactor(0)
      .setDepth(PANEL_DEPTH + 1);
    this.commsText = this.add
      .text(0, 0, "", { fontFamily: UI_FONT, fontSize: "15px", color: "#f3f7fb", lineSpacing: 3 })
      .setScrollFactor(0)
      .setDepth(PANEL_DEPTH + 1);
    this.commsObjects = [this.commsPanel, this.commsLabel, this.commsText];
    this.commsPlate = null;
    if (this.rocketDef.dynamics) this.createCommsPlate(PANEL_DEPTH);
    this.commsObjects.forEach((obj) => obj.setAlpha(0));
    // The message fades in and out through commsFade; commsDim lowers it
    // while the rocket is behind it, and commsAvoid makes room for it.
    this.commsFade = { v: 0 };
    this.commsDim = 1;
    this.commsAvoid = 0;
    this.commsBounds = null;

    this.missionControl = new MissionControl({
      audio: this.audio,
      onTransmit: (text, { ai }) => this.showTransmission(text, ai),
    });
    this.flightLog = {
      separations: [],
      events: [],
      stageEmptyAt: null,
      maxQSpeed: 0,
      lastStageFuel: null,
    };
    this.commsSeen = { launched: false, maxq: false, space: false, cue: false, separations: 0, phase: 0, lowFuel: false };
    const control = this.missionControl;
    this.events.once("shutdown", () => control.close());
    this.startBriefing();
  },

  // Screen-space objects drawn by the HUD camera only.
  getCommsUiObjects() {
    return this.commsObjects || [];
  },

  layoutComms() {
    const { width, height } = this.scale;
    const compact = width < 640;
    const touch = this.touchControlsUi?.visible;
    // Between the steering and thrust buttons when there is room there (a
    // phone on its side); above the buttons on a narrow one.
    const between = touch && !compact;
    const gutter = between ? Math.min(width * 0.26, 230) : 0;
    const panelWidth = between ? Math.min(440, width - gutter * 2) : Math.min(compact ? width - 20 : 440, width - 20);
    const x = between ? (width - panelWidth) / 2 : compact ? 10 : 16;
    const indent = this.commsPlate ? 52 : 14;
    const textWidth = panelWidth - indent - 14;
    this.commsText.setWordWrapWidth(textWidth).setFontSize(compact || between ? 13 : 15);
    const panelHeight = Math.max(52, this.commsText.height + 34);
    const bottom = height - (between ? 12 : touch ? 240 : 44);
    const y = bottom - panelHeight;
    this.commsPanel.clear();
    if (this.commsPlate) {
      this.commsPlate.set(x, y, panelWidth, panelHeight);
      this.commsGrille.setPosition(x + 28, y + panelHeight / 2);
    } else {
      this.commsPanel.fillStyle(0x0b121a, 0.82);
      this.commsPanel.fillRoundedRect(x, y, panelWidth, panelHeight, 10);
      this.commsPanel.fillStyle(0x73f7c0, 0.9);
      this.commsPanel.fillRect(x, y + 8, 3, panelHeight - 16);
    }
    this.commsLabel.setPosition(x + indent, y + 8);
    this.commsText.setPosition(x + indent, y + 24);
    this.commsBounds = { x, y, width: panelWidth, height: panelHeight };
  },

  // The panel while a message is on screen, for the camera to keep clear of.
  getCommsObstacle() {
    return this.commsFade?.v > 0.02 ? this.commsBounds : null;
  },

  // After the camera has moved: fade the panel if the rocket is still behind it.
  updateCommsVisibility(delta, rocketX, rocketY, radius) {
    if (!this.commsFade) return;
    const behind = rocketBehindPanel(this.getCommsObstacle(), rocketX, rocketY, radius);
    const k = 1 - Math.exp(-delta / 140);
    this.commsDim += ((behind ? BEHIND_ALPHA : 1) - this.commsDim) * k;
    const alpha = this.commsFade.v * this.commsDim;
    this.commsObjects.forEach((obj) => obj.setAlpha(alpha));
  },

  showTransmission(text, ai) {
    if (!this.commsText?.active) return;
    this.commsLabel.setText(ai ? tr("CONTROL DE MISIÓN · IA", "MISSION CONTROL · AI") : tr("CONTROL DE MISIÓN", "MISSION CONTROL"));
    // Typewriter: the line appears as it is spoken.
    this.commsTyping?.remove();
    let shown = 0;
    this.commsText.setText("");
    this.layoutComms();
    let height = this.commsText.height;
    this.tweens.killTweensOf(this.commsFade);
    this.commsFade.v = 1;
    this.commsObjects.forEach((obj) => obj.setAlpha(this.commsDim));
    this.commsTyping = this.time.addEvent({
      delay: 28,
      repeat: text.length - 1,
      callback: () => {
        shown += 1;
        this.commsText.setText(text.slice(0, shown));
        // The panel grows as soon as the text wraps onto a new line.
        if (this.commsText.height !== height) {
          height = this.commsText.height;
          this.layoutComms();
        }
      },
    });
    const hold = Math.max(4500, text.split(/\s+/).length * 420 + 1500);
    this.tweens.add({ targets: this.commsFade, v: 0, delay: hold, duration: 600 });
  },

  // How this pilot flies, so Control never names a key that is not there.
  getControlNames() {
    return this.touchControlsUi?.visible
      ? { impulso: tr("palanca de potencia", "power lever"), aflojar: tr("bajar la palanca", "lower the lever"), girar: tr("flechas en pantalla", "on-screen arrows"), separar: tr("botón SOLTAR", "DROP button") }
      : this.registry.get("gamepad")?.isActive()
        ? { impulso: tr("botón A o gatillo RT del mando", "gamepad A button or RT trigger"), girar: tr("stick izquierdo", "left stick"), separar: tr("botón X del mando", "gamepad X button") }
        : { impulso: tr("ESPACIO", "SPACE"), aflojar: "SHIFT", girar: tr("teclas A y D", "A and D keys"), separar: tr("tecla S", "S key") };
  },

  // What Control knows about the flight right now.
  getTelemetry(state) {
    const stages = this.rocketDef.stages || [];
    const goal = state.missionPhases?.[state.missionPhase];
    return {
      cohete: this.rocketDef.name,
      tiempo_s: round(state.time, 0),
      altitud_km: round(state.altitude, 0),
      velocidad_kms: round(state.speed),
      velocidad_lateral_kms: round(Math.abs(state.horizontalVelocity)),
      etapa: stages.length ? `${state.stage + 1}/${stages.length} (${stages[state.stage]?.name})` : "única",
      combustible_etapa_pct: state.stageCapacity > 0 ? Math.round((state.fuelRemaining / state.stageCapacity) * 100) : 0,
      fase: goal ? (goal.type === "orbit" ? "llegar a la órbita" : goal.type === "raise" ? `subir a ${goal.altitude} km` : "rumbo a la Luna") : "",
      mision: this.rocketDef.challenge.title,
      controles: this.getControlNames(),
    };
  },

  async startBriefing() {
    const control = this.missionControl;
    const rocket = this.rocketDef;
    const phases = getMissionPhases(rocket);
    const [launches, iss] = await Promise.all([getUpcomingLaunches(), getIssPosition()]);
    if (control.closed || this.missionControl !== control) return;
    const ownLaunch = launches?.find((launch) => launch.gameRocketId === rocket.id);
    const news = {
      proximos_lanzamientos: (launches || []).slice(0, 3).map(summarizeLaunch),
      lanzamiento_real_de_este_cohete: ownLaunch ? summarizeLaunch(ownLaunch) : null,
      iss: iss ? `sobre lat ${round(iss.latitude, 0)}, lon ${round(iss.longitude, 0)}, a ${round(iss.altitude, 0)} km` : null,
    };
    this.realNews = news;
    const reply = await AiClient.ask("briefing", {
      rocket: { nombre: rocket.name, pais: rocket.country, año: rocket.year, etapas: (rocket.stages || []).map((s) => s.name) },
      mission: { titulo: rocket.challenge.title, fases: phases.map((p) => p.type), controles: this.getControlNames() },
      news,
    });
    // Too late once the climb is under way: Control has other things to say.
    if (control.closed || this.missionControl !== control || this.simulator.state.altitude > 20 || this.finished) return;
    if (reply.text) {
      this.missionControl.transmit(reply.text, { ai: true, priority: true });
    } else {
      const extra = ownLaunch
        ? tr(
            ` Por cierto: un ${ownLaunch.rocket} real despega ${summarizeLaunch(ownLaunch).split(") ")[1] || "pronto"}.`,
            ` By the way: a real ${ownLaunch.rocket} launches ${summarizeLaunch(ownLaunch).split(") ")[1] || "soon"}.`,
          )
        : "";
      this.missionControl.report("briefing", {}, { cooldown: 0 });
      if (extra) this.missionControl.transmit(extra.trim());
    }
  },

  // Called every frame: turns what just happened into radio calls and keeps
  // the log the debrief is built on.
  updateComms(state) {
    if (!this.missionControl || this.finished) return;
    const seen = this.commsSeen;
    const log = this.flightLog;
    const telemetry = () => this.getTelemetry(state);

    if (state.launched && !seen.launched) {
      seen.launched = true;
      log.events.push({ evento: tr("Despegue", "Liftoff"), tiempo_s: round(state.time, 1) });
      this.missionControl.report("liftoff", telemetry(), { priority: true });
    }
    if (state.altitude > 12 && state.altitude < 40) {
      log.maxQSpeed = Math.max(log.maxQSpeed, state.speed);
    }
    if (!seen.maxq && state.altitude > 12 && state.verticalVelocity > 0) {
      seen.maxq = true;
      log.events.push({ evento: tr("Máxima presión aerodinámica", "Max aerodynamic pressure"), tiempo_s: round(state.time, 1) });
      this.missionControl.report("maxq", telemetry());
    }
    if (!seen.space && state.altitude > 100) {
      seen.space = true;
      log.events.push({ evento: tr("Entrada en el espacio · 100 km", "Entering space · 100 km"), tiempo_s: round(state.time, 1) });
      this.missionControl.report("space", telemetry());
    }
    if (state.incident && state.incident !== seen.incident) {
      seen.incident = state.incident;
      const { type } = state.incident;
      log.events.push({ evento: INCIDENTS[type].name, tiempo_s: round(state.time, 1) });
      this.missionControl.report(type, { ...telemetry(), averia: INCIDENTS[type].name }, { priority: true });
    }
    if (state.incidentLog.length > (seen.incidentsClosed || 0)) {
      seen.incidentsClosed = state.incidentLog.length;
      if (state.incidentLog.at(-1).result === "fixed") this.missionControl.report("repaired", telemetry(), { priority: true });
    }
    if (state.separationCue && !seen.cue) {
      seen.cue = true;
      log.stageEmptyAt = state.time;
      this.missionControl.report("stageEmpty", telemetry(), { cooldown: 2 });
    }
    if (state.separations > seen.separations) {
      const stages = this.rocketDef.stages || [];
      const dropped = stages[seen.separations];
      const capacity = (dropped?.fuel || 0) * this.stats.fuel;
      log.separations.push({
        etapa: dropped?.name || `etapa ${seen.separations + 1}`,
        tiempo_s: round(state.time, 1),
        altitud_km: round(state.altitude, 0),
        velocidad_kms: round(state.speed),
        combustible_tirado_pct: capacity > 0 ? Math.round(((log.lastStageFuel ?? 0) / capacity) * 100) : 0,
        espera_tras_vaciarse_s: log.stageEmptyAt != null ? round(state.time - log.stageEmptyAt, 1) : null,
      });
      seen.separations = state.separations;
      seen.cue = false;
      log.stageEmptyAt = null;
      this.missionControl.report("separation", { ...telemetry(), separacion: log.separations.at(-1) }, { cooldown: 3 });
    }
    if (state.missionPhase > seen.phase) {
      seen.phase = state.missionPhase;
      log.events.push({ evento: tr("Fase completada", "Phase complete"), tiempo_s: round(state.time, 0), fase: state.missionPhase });
      this.missionControl.report("orbit", telemetry(), { cooldown: 0, priority: true });
    }
    const lastStage = state.stage >= (state.stageCount || 1) - 1;
    if (!seen.lowFuel && lastStage && state.launched && state.stageCapacity > 0 && state.fuelRemaining / state.stageCapacity < 0.12) {
      seen.lowFuel = true;
      this.missionControl.report("lowFuel", telemetry());
    }
    log.lastStageFuel = state.fuelRemaining;
  },

  // The flight is over: a closing call, then the debrief in the result panel.
  async finishComms(state, result) {
    if (!this.missionControl) return;
    const control = this.missionControl;
    this.missionControl.report(result.success ? "success" : "failure", { ...this.getTelemetry(state), motivo: state.reason }, { cooldown: 0, priority: true });
    const telemetry = {
      ...this.getTelemetry(state),
      resultado: result.success ? "éxito" : "fallo",
      motivo: state.reason,
      tiempo_total_s: round(result.time, 1),
      altura_max_km: round(result.maxAltitude, 0),
      combustible_final_pct: result.fuelPercent,
      separaciones: this.flightLog.separations,
      averias: (state.incidentLog || []).map(({ type, result: outcome }) => `${INCIDENTS[type].name}: ${outcome === "fixed" ? "resuelta" : "sin resolver"}`),
      velocidad_max_q_kms: round(this.flightLog.maxQSpeed),
      fases: getMissionPhases(this.rocketDef).map((p) => p.type),
      fase_alcanzada: state.missionPhase + 1,
      reto: { titulo: this.rocketDef.challenge.title, cumplido: result.challenge?.achieved, falta: result.challenge?.missed },
    };
    const fallback = this.buildLocalDebrief(telemetry);
    this.setDebrief(fallback, false, { pending: true });
    const reply = await AiClient.ask("debrief", { telemetry });
    if (control.closed || this.missionControl !== control || !this.resultOverlayVisible) return;
    const text = reply.text || fallback;
    this.setDebrief(text, Boolean(reply.text));
  },

  // The debrief without AI: the most telling numbers from the log.
  buildLocalDebrief(t) {
    const late = t.separaciones.filter((s) => (s.espera_tras_vaciarse_s ?? 0) > 3);
    const wasted = t.separaciones.filter((s) => s.combustible_tirado_pct > 10);
    const parts = [];
    // The panel already gives the reason for a failure; add what the log shows.
    parts.push(
      t.resultado === "éxito"
        ? tr(
          `Vuelo de ${formatSeconds(t.tiempo_total_s)} hasta ${t.altura_max_km} km con ${t.combustible_final_pct}% de combustible.`,
          `A ${formatSeconds(t.tiempo_total_s)} flight up to ${t.altura_max_km} km with ${t.combustible_final_pct}% fuel left.`,
        )
        : tr(`Llegaste a ${t.altura_max_km} km de altura en ${formatSeconds(t.tiempo_total_s)}.`, `You reached ${t.altura_max_km} km in ${formatSeconds(t.tiempo_total_s)}.`),
    );
    if (wasted.length) parts.push(tr(
      `Soltaste ${wasted[0].etapa} con un ${wasted[0].combustible_tirado_pct}% de combustible dentro: espera a que se vacíe.`,
      `You dropped the ${wasted[0].etapa} with ${wasted[0].combustible_tirado_pct}% fuel still inside: wait until it runs dry.`,
    ));
    else if (late.length) parts.push(tr(
      `Tardaste ${formatSeconds(late[0].espera_tras_vaciarse_s)} en separar ${late[0].etapa}: cada segundo sin motor te hace caer.`,
      `You took ${formatSeconds(late[0].espera_tras_vaciarse_s)} to drop the ${late[0].etapa}: every second without thrust pulls you down.`,
    ));
    else if (t.separaciones.length) parts.push(tr("Separaciones limpias y a tiempo.", "Clean, on-time separations."));
    const open = (t.averias || []).filter((line) => line.endsWith("sin resolver")).length;
    if (open) parts.push(tr("Quedó alguna avería sin resolver: míralas en cuanto suene la alarma.", "Some trouble was left unsolved: act as soon as the alarm sounds."));
    if (t.reto?.falta) parts.push(`${tr("Para conseguir la insignia", "To earn the patch")}: ${t.reto.falta}`);
    else if (this.simulator?.state.failure === "breakup") parts.push(tr("Consejo: cuando la carga pase del 80%, baja la potencia y espera a que ceda.", "Tip: when the load passes 80%, lower the power and wait for it to drop."));
    else if (t.resultado !== "éxito") parts.push(tr("Consejo: sigue la marca verde y separa en cuanto el HUD lo pida.", "Tip: follow the green marker and drop stages as soon as the HUD says so."));
    return parts.join(" ");
  },

  setDebrief(text, ai, options) {
    this.resultReport?.setDebrief(text, ai, options);
  },
};
