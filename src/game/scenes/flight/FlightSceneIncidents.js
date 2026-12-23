import Phaser from "phaser";
import { INCIDENTS, planIncidents } from "../../systems/Incidents.js";
import MissionSystem from "../../systems/MissionSystem.js";
import { sparkles } from "../../fx/Fx.js";
import { tr } from "../../i18n.js";

// What trouble looks like: fuel spraying out of the tank, a panel flapping
// and tearing off, an engine that coughs. The rules are in systems/Incidents.js.

const VAPOUR = { kerosene: 0xffd9a0, hydrogen: 0xcfeaff, solid: 0xffd9a0, methane: 0xbfe4ff };
// Every time the hull drops below one of these, the rocket sheds a piece.
const HULL_STEPS = [0.8, 0.6, 0.4, 0.2];

export const flightSceneIncidentMethods = {
  planFlightIncidents() {
    const { launches, orbited } = MissionSystem.getProgress();
    return planIncidents(this.rocketDef, { firstFlight: launches === 0 && orbited.length === 0 });
  },

  createIncidents() {
    this.incidentSeen = null;
    this.incidentsClosed = 0;
    this.incidentMarks = [];
    this.piecesShed = 0;
    this.loosePiece = null;
    this.fuelJet = null;
    this.hissTimer = 0;
    this.sprayDebt = 0;
  },

  // A spot on the side of what is left of the rocket, in the rocket's own
  // space (x across from its middle, y up from its base is negative).
  getHullSpot(state, side, height = 0.5) {
    const rects = this.rocketDef.stages[state.stage]?.art || [];
    const outer = rects.length
      ? rects.reduce((best, rect) => (side > 0 ? (rect[2] > best[2] ? rect : best) : rect[0] < best[0] ? rect : best))
      : [0.3, this.rocketDef.payloadArt[0][1], 0.7, 0.9];
    const [left, top, right, bottom] = outer;
    const inset = (right - left) * 0.2;
    const across = (side > 0 ? right - inset : left + inset) - 0.5;
    const down = bottom - (bottom - top) * height;
    return { x: across * this.rocketWidth, y: -(1 - down) * this.rocketHeight, across, down };
  },

  toWorld({ x, y }) {
    const cos = Math.cos(this.rocket.rotation);
    const sin = Math.sin(this.rocket.rotation);
    return { x: this.rocket.x + x * cos - y * sin, y: this.rocket.y + x * sin + y * cos };
  },

  updateIncidentVisuals(state, delta) {
    if (this.finished) return;
    const { incident, incidentLog } = state;
    if (incident && incident !== this.incidentSeen) this.startIncidentVisual(state, incident);
    if (incidentLog.length > this.incidentsClosed) {
      this.incidentsClosed = incidentLog.length;
      this.endIncidentVisual(state, incidentLog.at(-1));
    }
    if (incident?.type === "leak") this.sprayFuel(state, incident, delta / 1000);
    if (incident?.type === "panel" && this.loosePiece) {
      // It flaps wider and faster the longer it is left alone.
      const swing = 0.25 + 0.5 * (1 - incident.progress);
      this.loosePiece.setRotation(incident.side * (0.3 + swing * Math.abs(Math.sin(incident.elapsed * 21))));
    }
    if (incident?.type === "engine") this.coughEngine(state, delta / 1000);
    while (this.piecesShed < HULL_STEPS.length && state.hull < HULL_STEPS[this.piecesShed]) {
      this.piecesShed += 1;
      this.shedPiece(state, Math.random() < 0.5 ? -1 : 1, Phaser.Math.FloatBetween(0.25, 0.8));
    }
  },

  startIncidentVisual(state, incident) {
    this.incidentSeen = incident;
    this.incidentSpot = this.getHullSpot(state, incident.side, incident.type === "panel" ? 0.72 : 0.55);
    this.cameras.main.shake(180, 0.004);
    this.audio?.playError?.();
    if (incident.type === "panel") {
      this.addScorch(this.incidentSpot, state.stage);
      this.loosePiece = this.createHullPiece(this.incidentSpot, incident.side);
      this.rocket.add(this.loosePiece.setPosition(this.incidentSpot.x, this.incidentSpot.y));
    }
    if (incident.type === "leak") {
      this.addScorch(this.incidentSpot, state.stage, 0.5);
      this.fuelJet = this.add.graphics().setPosition(this.incidentSpot.x, this.incidentSpot.y);
      this.rocket.add(this.fuelJet);
    }
  },

  endIncidentVisual(state, { type, result }) {
    const names = INCIDENTS[type].name;
    this.fuelJet?.destroy();
    this.fuelJet = null;
    if (type === "panel") {
      this.loosePiece?.destroy();
      this.loosePiece = null;
      // The hull step it crosses sheds the piece itself (see above).
      if (result === "torn" && state.hull >= HULL_STEPS[this.piecesShed]) this.shedPiece(state, state.scar, 0.72);
    }
    if (result === "fixed") {
      this.audio?.playPlace?.();
      this.flashBanner(tr("¡Avería resuelta!", "Problem solved!"), names, "#9ef6ca");
      const spot = this.incidentSpot;
      this.flashBurst(() => this.toWorld(spot), this.rocketHeight * 0.35);
    } else if (result === "torn") {
      this.flashBanner(tr("Has perdido una pieza", "You lost a piece"), tr("El cohete tira hacia un lado", "The rocket pulls to one side"), "#ffb09a");
    }
  },

  // A small rectangle cut out of the rocket's own artwork, hinged at its top.
  createHullPiece(spot, side) {
    const { texture, scaleX } = this.payloadPieces[0];
    const frame = this.textures.getFrame(texture.key);
    const width = Math.min(0.24, (this.rocketDef.stages[0].art[0]?.[2] ?? 1) - (this.rocketDef.stages[0].art[0]?.[0] ?? 0)) * 0.55;
    const height = 0.07;
    const left = Phaser.Math.Clamp(spot.across + 0.5 - width / 2, 0, 1 - width);
    const top = Phaser.Math.Clamp(spot.down, 0, 1 - height);
    return this.add
      .image(0, 0, texture.key)
      .setOrigin(left + (side > 0 ? 0 : width), top)
      .setScale(scaleX)
      .setCrop(left * frame.width, top * frame.height, width * frame.width, height * frame.height);
  },

  // The dark patch a missing or damaged piece leaves behind. It goes with the
  // stage it is on.
  addScorch(spot, stage, scale = 1) {
    const width = this.rocketWidth * 0.12 * scale + 1.2;
    const height = this.rocketHeight * 0.045 * scale;
    const mark = this.add.graphics().setPosition(spot.x - Math.sign(spot.x) * width * 0.45, spot.y);
    mark.fillStyle(0x14181a, 0.9).fillRoundedRect(-width / 2, 0, width, height, width * 0.2);
    mark.fillStyle(0xe85b33, 0.75).fillRect(-width * 0.3, height * 0.25, width * 0.6, height * 0.12);
    this.rocket.add(mark);
    this.incidentMarks.push({ mark, stage });
  },

  shedPiece(state, side, height) {
    const spot = this.getHullSpot(state, side, height);
    this.addScorch(spot, state.stage);
    const start = this.toWorld(spot);
    const rotation = this.rocket.rotation;
    const heading = { x: Math.sin(rotation), y: -Math.cos(rotation) };
    const across = { x: Math.cos(rotation) * side, y: Math.sin(rotation) * side };
    const u = this.rocketHeight;
    const zoom = this.cameras.main.zoom;
    for (let index = 0; index < 3; index += 1) {
      const image = this.addWorldObject(this.createHullPiece(spot, side).setPosition(start.x, start.y).setRotation(rotation).setDepth(20.5));
      if (index) image.setScale(image.scaleX * Phaser.Math.FloatBetween(0.4, 0.7));
      const speed = Phaser.Math.FloatBetween(0.2, 0.45) * u;
      this.debris.push({
        image,
        offset: { x: start.x - this.rocket.x, y: start.y - this.rocket.y },
        velocity: { x: across.x * speed - heading.x * u * 0.1, y: across.y * speed - heading.y * u * 0.1 },
        pull: { x: -heading.x * u * 0.8, y: -heading.y * u * 0.8 },
        spin: side * Phaser.Math.FloatBetween(3, 8),
        life: 2.6,
      });
    }
    sparkles(this, start.x, start.y, {
      count: 16, colors: [0xffffff, 0xffc857, 0xe85b33], speed: 110 / zoom, scale: 0.5 / zoom,
      depth: 22, register: (object) => this.addWorldObject(object), scrollFactor: 1,
    });
    this.cameras.main.shake(260, 0.008);
    this.audio?.playStageSeparation?.();
  },

  // Fuel under pressure out of the side of the tank: a flickering jet that
  // stays on the rocket, bent back by the wind, and drops torn off it. Both
  // shrink as the valve closes.
  sprayFuel(state, incident, dt) {
    const strength = 1 - incident.progress * 0.8;
    const { side } = incident;
    const jet = this.fuelJet;
    const u = this.rocketHeight;
    const time = incident.elapsed;
    jet.clear();
    const color = VAPOUR[this.rocketDef.stages[state.stage].engines?.[0]?.fuel] || 0xffffff;
    // The wind bends it more the faster the rocket goes through thick air.
    const bend = 0.35 + Math.min(0.9, state.speed * state.atmosphereDensity * 0.3);
    [[0.5, 0.12, 0.3, color], [0.4, 0.07, 0.55, color], [0.3, 0.03, 0.95, 0xffffff]].forEach(([reach, spread, alpha, tint], layer) => {
      const upper = [];
      const lower = [];
      for (let step = 0; step <= 8; step += 1) {
        const share = step / 8;
        const pulse = 1 + 0.14 * Math.sin(time * 47 + step * 1.7 + layer);
        const x = side * share * reach * u * strength * (1 - share * bend * 0.3) * (0.94 + 0.06 * pulse);
        const y = share * share * bend * reach * u * strength;
        const half = (0.004 + share * spread) * u * pulse * (0.6 + strength * 0.4);
        upper.push({ x, y: y - half });
        lower.unshift({ x: x * 0.98, y: y + half });
      }
      jet.fillStyle(tint, alpha).fillPoints([...upper, ...lower], true);
    });

    this.sprayDebt += dt * 60 * strength * this.particleDensity;
    const rotation = this.rocket.rotation;
    while (this.sprayDebt >= 1) {
      this.sprayDebt -= 1;
      const share = Phaser.Math.FloatBetween(0.3, 1);
      const drop = this.add.circle(
        this.incidentSpot.x + side * share * 0.42 * u * strength,
        this.incidentSpot.y + share * share * bend * 0.42 * u * strength,
        Phaser.Math.FloatBetween(0.004, 0.011) * u, Math.random() < 0.35 ? 0xffc857 : 0xffffff, 0.95,
      );
      this.rocket.add(drop);
      this.tweens.add({
        targets: drop,
        x: drop.x + side * Phaser.Math.FloatBetween(0.03, 0.2) * u,
        y: drop.y + Phaser.Math.FloatBetween(0.25, 0.7) * u * bend,
        alpha: 0, duration: Phaser.Math.Between(260, 520), onComplete: () => drop.destroy(),
      });
    }
    // A haze left behind in the sky.
    const from = this.toWorld({ x: this.incidentSpot.x + side * 0.25 * u, y: this.incidentSpot.y + 0.12 * u });
    if (Math.random() < dt * 14 * this.particleDensity) {
      this.spawnParticle(this.smokeParticles, this.smokePoolBack, {
        x: from.x, y: from.y, vx: Math.cos(rotation) * side * 6, vy: Math.sin(rotation) * side * 6,
        size: 0.05 * u, endSize: 0.2 * u, life: 1.1, drag: 1, buoyancy: 0, drift: 0, spin: 0, color: 0xffffff, alpha: 0.5,
      });
    }
    this.hissTimer -= dt;
    if (this.hissTimer <= 0) {
      this.hissTimer = 0.28;
      this.audio?.playHiss?.(strength);
    }
  },

  // Black smoke and sparks from an engine that is not getting its fuel.
  coughEngine(state, dt) {
    this.sprayDebt += dt * (state.throttle > 0 ? 16 : 5);
    while (this.sprayDebt >= 1) {
      this.sprayDebt -= 1;
      const anchor = this.getExhaustAnchor(this.engines[0]?.offset || 0, this.engines[0]?.lift || 0);
      const { along, across } = this.getExhaustAxes();
      const scale = this.exhaustScale;
      const side = Phaser.Math.FloatBetween(-22, 22) * scale;
      const speed = Phaser.Math.FloatBetween(30, 70) * scale;
      this.spawnParticle(this.smokeParticles, this.smokePoolFront, {
        x: anchor.x, y: anchor.y, vx: along.x * speed + across.x * side, vy: along.y * speed + across.y * side,
        size: 2 * scale, endSize: Phaser.Math.FloatBetween(7, 12) * scale, life: Phaser.Math.FloatBetween(0.7, 1.3),
        drag: 1.2, buoyancy: 0, drift: 0, spin: 0.3, color: 0x2c2a29, alpha: 0.8,
      });
    }
  },

  // The stage has gone, and its damage with it.
  dropIncidentMarks(stage) {
    this.incidentMarks = this.incidentMarks.filter((entry) => {
      if (entry.stage > stage) return true;
      entry.mark.destroy();
      return false;
    });
  },
};
