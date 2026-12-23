import Phaser from "phaser";
import { UI_FONT, formatDecimal } from "./theme.js";
import { getFlightInstruction } from "./FlightInstructions.js";
import { DYNAMICS } from "../systems/FlightDynamics.js";
import { FLIGHT_WORLD } from "../systems/FlightSimulator.js";
import { addPlate, uiKey } from "./consoleArt.js";
import { tr } from "../i18n.js";

// The hangar's look in flight: ink, paper and safety orange. One line at the
// top says what to do; everything else sits on a ring around the rocket, so
// the pilot never looks away from it.
//   left arc    fuel in the burning stage
//   right arc   air load, and once in space the speed towards orbit
//   triangle    the heading to hold
//   closing circle   a timed separation: press when it meets the ring
export const HUD_COLORS = {
  ink: 0x102324,
  paper: 0xf3f2ed,
  orange: 0xe85b33,
  green: 0x73f7c0,
  amber: 0xffc857,
};
const TONES = { info: HUD_COLORS.paper, success: HUD_COLORS.green, warning: HUD_COLORS.amber, danger: HUD_COLORS.orange };
const DEPTH = 40;
const ARC = Phaser.Math.DegToRad(50);
// The gauge artwork is an arc of this radius, with its left edge at x = 0.
const GAUGE = { radius: 130, half: 13, height: 241 };
const capital = (text) => text[0].toUpperCase() + text.slice(1);
const hex = (color) => `#${color.toString(16).padStart(6, "0")}`;

export function getDynamicsInstruction(state, keys, beaconsAhead) {
  if (!state.launched || state.result) return null;
  const cue = state.timingCue;
  const incident = state.incident;
  if (incident && !(cue && cue.seconds < 1)) {
    const progress = `${Math.round(incident.progress * 100)}%`;
    const titles = {
      leak: tr(`¡Fuga! ${capital(keys.ease)} · ${progress}`, `Leak! ${capital(keys.ease)} · ${progress}`),
      panel: tr(`¡Pieza suelta! Sigue la marca · ${progress}`, `Loose panel! Hold the marker · ${progress}`),
      engine: incident.progress >= 1
        ? tr(`¡Ahora! Enciende: ${keys.thrust}`, `Now! Light it: ${keys.thrust}`)
        : tr("¡Fallo de motor! Apaga y reenciende", "Engine trouble! Cut it and relight"),
    };
    return { title: titles[incident.type], tone: "danger" };
  }
  if (cue?.type === "stage" && cue.seconds < DYNAMICS.cueLead) {
    return { title: tr(`Separa en verde (${keys.separate})`, `Stage on green (${keys.separate})`), tone: "warning" };
  }
  if (cue?.type === "fairing" && cue.seconds < DYNAMICS.cueLead + 1) {
    return { title: tr(`${keys.nose} fuera en verde (${keys.separate})`, `${keys.nose} off on green (${keys.separate})`), tone: "warning" };
  }
  if (state.airLoad > 1) {
    return { title: tr(`¡Se rompe! ${capital(keys.ease)}`, `Breaking up! ${capital(keys.ease)}`), tone: "danger" };
  }
  if (state.airLoad > 0.8 && state.throttle > 0.7) {
    return { title: tr(`Max-Q: ${keys.ease}`, `Max-Q: ${keys.ease}`), tone: "warning" };
  }
  if (state.airLoad > 0.7 && state.throttle > 0 && state.throttle <= 0.7) {
    return { title: tr("Max-Q: aguanta con poca potencia", "Max-Q: hold at low power"), tone: "info" };
  }
  if (state.missionPhase === 0 && state.engineOn && !state.cutEngineCue && !state.separationCue) {
    const degrees = Phaser.Math.RadToDeg(state.guidanceError);
    if (Math.abs(degrees) > 7) {
      return { title: degrees > 0 ? tr("Gira ▶ hasta la marca", "Turn ▶ to the marker") : tr("Gira ◀ hasta la marca", "Turn ◀ to the marker"), tone: "warning" };
    }
    return { title: state.atmosphereDensity > 0.02 ? tr("Buen rumbo. Vigila la carga", "On course. Watch the load") : tr("Gana velocidad lateral", "Build sideways speed"), tone: "info" };
  }
  if (state.rcsActive && beaconsAhead > 0) {
    return { title: tr(`Cruza las balizas: ${keys.slide}`, `Fly through the beacons: ${keys.slide}`), tone: "info" };
  }
  return null;
}

export default class FlightRingHud {
  constructor(scene) {
    this.scene = scene;
    this.objects = [];
    this.shown = 0;
    this.loadLabel = tr("CARGA", "AIR LOAD");
  }

  create() {
    const add = (object, depth = DEPTH) => {
      object.setScrollFactor(0).setDepth(depth);
      this.objects.push(object);
      return object;
    };
    const text = (size, color = "#f3f2ed", bold = true) =>
      add(this.scene.add.text(0, 0, "", { fontFamily: UI_FONT, fontSize: `${size}px`, color, fontStyle: bold ? "bold" : "normal" }), DEPTH + 2);
    this.barPlate = addPlate(this.scene);
    add(this.barPlate.object);
    this.bar = add(this.scene.add.graphics(), DEPTH + 1);
    this.gauges = [-1, 1].map((side) => add(this.scene.add.image(0, 0, uiKey("hud-gauge"))).setFlipX(side > 0));
    this.marker = add(this.scene.add.image(0, 0, uiKey("hud-heading")), DEPTH + 2).setDisplaySize(26, 23);
    this.ring = add(this.scene.add.graphics(), DEPTH + 1);
    this.title = text(18).setOrigin(0, 0.5);
    this.status = text(13).setOrigin(1, 0.5);
    this.readouts = [-1, 1].map((side) => ({
      side,
      plate: this.addReadoutPlate(add),
      value: text(19).setOrigin(0.5, 1),
      label: text(10, "#b9c8c0").setOrigin(0.5, 0),
    }));
    this.keyHint = text(13, "#e6ece6", false).setOrigin(0.5, 1).setShadow(0, 1, "#000000", 3, true, true);
    this.resize(this.scene.scale.width, this.scene.scale.height);
  }

  addReadoutPlate(add) {
    const plate = addPlate(this.scene);
    add(plate.object);
    return plate;
  }

  getObjects() {
    return this.objects;
  }

  resize(width, height) {
    this.isCompact = width < 640;
    const margin = this.isCompact ? 10 : 16;
    const barWidth = Math.min(620, width - margin * 2);
    this.panelBounds = { x: (width - barWidth) / 2, y: margin, width: barWidth, height: this.isCompact ? 46 : 50 };
    this.keyHint.setPosition(width / 2, height - 14);
    this.readouts.forEach(({ value }) => value.setFontSize(this.isCompact ? 16 : 19));
    this.tone = null;
    this.titleText = null;
  }

  drawBar(tone) {
    if (tone === this.tone) return;
    this.tone = tone;
    const { x, y, width, height } = this.panelBounds;
    this.barPlate.set(x, y, width, height);
    this.bar.clear();
    this.bar.fillStyle(TONES[tone], 1).fillRoundedRect(x + 11, y + 12, 4, height - 24, 2);
    this.title.setColor(hex(TONES[tone]));
  }

  // The title shrinks rather than run into the counters on its right.
  setTitle(title) {
    const { x, y, width, height } = this.panelBounds;
    const room = width - this.status.width - 55;
    const key = `${title}|${Math.round(room / 8)}`;
    if (key === this.titleText) return;
    this.titleText = key;
    const size = this.isCompact ? 17 : 20;
    this.title.setPosition(x + 25, y + height / 2).setText(title).setFontSize(size);
    if (this.title.width > room) this.title.setFontSize(Math.max(12, Math.floor((size * room) / this.title.width)));
  }

  arc(cx, cy, radius, from, to, width, color, alpha = 1) {
    if (Math.abs(to - from) < 0.005) return;
    this.ring.lineStyle(width, color, alpha);
    this.ring.beginPath();
    this.ring.arc(cx, cy, radius, from, to, to < from, 0.01);
    this.ring.strokePath();
  }

  update(state, { stageNames, instruction: missionInstruction }) {
    const scene = this.scene;
    const touch = Boolean(scene.touchControlsUi?.visible);
    const pad = !touch && Boolean(scene.registry.get("gamepad")?.isActive());
    const keys = touch
      ? { thrust: tr("la palanca", "the lever"), ease: tr("baja la palanca", "lower the lever"), separate: tr("SOLTAR", "DROP"), slide: "▲ ▼" }
      : pad
        ? { thrust: "RT", ease: tr("suelta RT a medias", "ease RT halfway"), separate: "X", slide: "STICK" }
        : { thrust: tr("ESPACIO", "SPACE"), ease: tr("mantén SHIFT", "hold SHIFT"), separate: "S", slide: "↑ ↓" };

    keys.nose = scene.rocketDef.dynamics.jettison?.name;

    const hint = touch ? "" : pad
      ? tr("RT  potencia      STICK  girar / subir y bajar      X  soltar      START  pausa", "RT  power      STICK  steer / slide      X  drop      START  pause")
      : tr("ESPACIO  impulso      SHIFT  aflojar      A / D  girar      S  soltar      ↑ ↓  en el espacio      P  pausa", "SPACE  thrust      SHIFT  ease off      A / D  steer      S  drop      ↑ ↓  in space      P  pause");
    if (this.keyHint.text !== hint) this.keyHint.setText(hint);

    const beacons = scene.beacons || [];
    const hits = beacons.filter((beacon) => beacon.state === "hit").length;
    const ahead = beacons.filter((beacon) => beacon.state === "ahead").length;
    const counter = scene.getMissionCounter(state) || (beacons.length ? `◎ ${hits}/${beacons.length}` : "");
    this.updateStatus(state, counter ? `${counter}   ` : "");
    const instruction =
      (!state.separationCue && ((state.incident && getDynamicsInstruction(state, keys, ahead)) || missionInstruction)) ||
      (!state.separationCue && !state.engineLocked && getDynamicsInstruction(state, keys, ahead)) ||
      getFlightInstruction(state, keys.thrust, { stageNames, separateLabel: keys.separate });
    this.drawBar(instruction.tone);
    this.setTitle(instruction.title);
    this.drawRing(state);
  }

  updateStatus(state, prefix) {
    const { x, y, width, height } = this.panelBounds;
    const phases = state.missionPhases.length;
    const star = this.scene.getStarState(state);
    const lost = star === "lost";
    const earned = star === "won";
    const text = `${prefix}${tr("FASE", "PHASE")} ${Math.min(state.missionPhase + 1, phases)}/${phases}  ${lost ? "☆" : "★"}`;
    if (this.status.text !== text) this.status.setText(text);
    this.status
      .setPosition(x + width - 14, y + height / 2)
      .setColor(hex(earned ? HUD_COLORS.green : lost ? HUD_COLORS.orange : HUD_COLORS.paper));
  }

  drawRing(state) {
    const { scene, ring } = this;
    const { width, height } = scene.scale;
    const camera = scene.cameras.main;
    const visible = state.launched && !scene.finished && !state.orbitAchieved && state.altitude > 0.4;
    this.shown += ((visible ? 1 : 0) - this.shown) * (1 - Math.exp(-scene.game.loop.delta / 180));
    ring.clear();
    const parts = this.readouts.flatMap(({ plate, value, label }) => [plate.object, value, label]);
    [ring, ...this.gauges, ...parts].forEach((part) => part.setAlpha(this.shown));
    this.marker.setVisible(false);
    if (this.shown < 0.02) return;

    const heading = scene.getVisualOrientation();
    const toScreen = (x, y) => ({
      x: (x - camera.scrollX - width / 2) * camera.zoom + width / 2,
      y: (y - camera.scrollY - height / 2) * camera.zoom + height / 2,
    });
    const half = scene.rocketHeight / 2;
    const lift = scene.craftFocus?.middle ?? half;
    const { x: cx, y: cy } = toScreen(scene.rocket.x + Math.cos(heading) * lift, scene.rocket.y + Math.sin(heading) * lift);
    const plateWidth = this.isCompact ? 82 : 104;
    const radius = Phaser.Math.Clamp((half * camera.zoom) / (scene.craftFocus?.zoom ?? 1) + 16, 58, Math.max(60, width / 2 - plateWidth - 22));
    this.radius = radius;

    // Fuel, filling from the bottom up on the left.
    const share = Phaser.Math.Clamp(state.fuelRemaining / Math.max(state.stageCapacity, 0.001), 0, 1);
    const left = [Math.PI - ARC, Math.PI + ARC];
    const scale = radius / GAUGE.radius;
    this.gauges.forEach((gauge, index) => {
      const width = gauge.width * (GAUGE.height / gauge.height) * scale;
      const edge = radius + GAUGE.half * scale - width / 2;
      gauge.setPosition(cx + (index ? edge : -edge), cy).setDisplaySize(width, GAUGE.height * scale);
    });
    this.arc(cx, cy, radius, left[0], left[0] + 2 * ARC * share, 5, share < 0.15 ? HUD_COLORS.orange : HUD_COLORS.paper);

    // Air load on the right; past the limit mark the hull suffers. In space,
    // the sideways speed that orbit needs.
    const inAir = state.atmosphereDensity > 0.02;
    const goal = FLIGHT_WORLD.orbitTargetHorizontalSpeed;
    const progress = Phaser.Math.Clamp(inAir ? state.airLoad / 1.25 : Math.abs(state.horizontalVelocity) / goal, 0, 1);
    const color = !inAir ? HUD_COLORS.green : state.airLoad > 1 ? HUD_COLORS.orange : state.airLoad > 0.8 ? HUD_COLORS.amber : HUD_COLORS.green;
    this.arc(cx, cy, radius, ARC, ARC - 2 * ARC * progress, 5, color);
    if (inAir) {
      const limit = ARC - 2 * ARC * 0.8;
      ring.lineStyle(3, HUD_COLORS.paper, 1);
      ring.lineBetween(cx + Math.cos(limit) * (radius - 8), cy + Math.sin(limit) * (radius - 8), cx + Math.cos(limit) * (radius + 8), cy + Math.sin(limit) * (radius + 8));
    }
    // Damage never heals: what is left of the hull, outside the load.
    if (state.hull < 0.995) {
      this.arc(cx, cy, radius + 13, ARC, ARC - 2 * ARC * state.hull, 3, HUD_COLORS.orange);
    }

    // Trouble: the fuel side pulses red, and fills green as it gets fixed.
    if (state.incident) {
      const beat = 0.55 + 0.45 * Math.sin(scene.time.now / 70);
      this.arc(cx, cy, radius + 13, left[0], left[1], 5, HUD_COLORS.orange, beat);
      this.arc(cx, cy, radius + 13, left[0], left[0] + 2 * ARC * state.incident.progress, 5, HUD_COLORS.green);
    }

    this.drawHeading(state, cx, cy, radius);
    this.drawTimingCue(state, cx, cy, radius);
    this.placeReadouts(state, cx, cy, radius, plateWidth, inAir);
    // The closing circle passes over the numbers: they step back for it.
    const closing = state.timingCue && state.timingCue.seconds < DYNAMICS.cueLead;
    parts.forEach((part) => part.setAlpha(this.shown * (closing ? 0.3 : 1)));
  }

  drawHeading(state, cx, cy, radius) {
    if (state.cutEngineCue || state.fuelRemaining <= 0.01) return;
    const angle = state.guidanceAngle + (state.arcAngle || 0);
    const aligned = Math.abs(state.guidanceError) < Phaser.Math.DegToRad(7);
    const reach = radius + 21;
    this.marker
      .setVisible(true)
      .setAlpha(this.shown)
      .setPosition(cx + Math.cos(angle) * reach, cy + Math.sin(angle) * reach)
      .setRotation(angle + Math.PI / 2)
      .setTint(aligned ? HUD_COLORS.green : HUD_COLORS.amber);
  }

  drawTimingCue(state, cx, cy, radius) {
    const cue = state.timingCue;
    if (!cue || cue.seconds > DYNAMICS.cueLead || cue.seconds < -DYNAMICS.goodWindow) return;
    const now = Math.abs(cue.seconds) <= DYNAMICS.perfectWindow;
    const reach = radius * (1 + 0.75 * Math.max(0, cue.seconds) / DYNAMICS.cueLead);
    this.ring.lineStyle(now ? 7 : 4, now ? HUD_COLORS.green : cue.seconds < 0 ? HUD_COLORS.orange : HUD_COLORS.amber, 1);
    this.ring.strokeCircle(cx, cy, reach);
  }

  placeReadouts(state, cx, cy, radius, plateWidth, inAir) {
    const { width } = this.scene.scale;
    const values = [
      [`${Math.round(state.altitude)} km`, tr("ALTURA", "ALTITUDE")],
      inAir
        ? [`${Math.round(state.airLoad * 100)}%`, this.loadLabel]
        : [`${formatDecimal(Math.abs(state.horizontalVelocity))} km/s`, tr("VELOCIDAD", "SPEED")],
    ];
    this.readouts.forEach((readout, index) => {
      const [value, label] = values[index];
      if (readout.value.text !== value) readout.value.setText(value);
      if (readout.label.text !== label) readout.label.setText(label);
      const x = Phaser.Math.Clamp(cx + readout.side * (radius + 14 + plateWidth / 2), plateWidth / 2 + 6, width - plateWidth / 2 - 6);
      readout.plate.set(x - plateWidth / 2, cy - 25, plateWidth, 46);
      readout.value.setPosition(x, cy + 3);
      readout.label.setPosition(x, cy + 3);
    });
  }
}
