import Phaser from "phaser";
import { DYNAMICS, TIMING_LABELS, planBeacons, scorePrecision } from "../../systems/FlightDynamics.js";
import { FX_TEXTURES } from "./FlightSceneExhaust.js";
import { toRenderSpace } from "./FlightSceneUtils.js";
import { tr } from "../../i18n.js";

// What the rules in systems/FlightDynamics.js look and feel like: the
// throttle, the fairing opening, and the beacons that give the coasts
// something to do. Does nothing for rockets without `dynamics`.

const BEACON = 0x73f7c0;
const BEACON_MISSED = 0xe85b33;
const FAIRING_LIFE = 4.5;

function distanceToSegment(point, from, to) {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const t = Phaser.Math.Clamp(((point.x - from.x) * dx + (point.y - from.y) * dy) / (dx * dx + dy * dy || 1), 0, 1);
  return Math.hypot(point.x - from.x - dx * t, point.y - from.y - dy * t);
}

export const flightSceneDynamicsMethods = {
  createDynamics() {
    this.beacons = [];
    this.craftFocus = null;
    this.beaconPhases = new Set();
    this.fairingDropped = false;
    this.fairingHalves = [];
  },

  // What is left of the rocket, as heights above its original base.
  getCraftSpan(state) {
    const bottom = this.stageEngineLift[state.stage] || 0;
    return { bottom, top: this.rocketHeight, middle: (bottom + this.rocketHeight) / 2 };
  },

  // The camera follows what is left of the rocket and closes in on it.
  updateCraftFocus(state, delta) {
    if (!this.rocketDef.dynamics) return { x: 0, y: 0, zoom: 1 };
    const { middle } = this.getCraftSpan(state);
    const upper = state.stage > 0 ? 1 : 0;
    const step = 1 - Math.exp(-delta / 700);
    this.craftFocus ??= { lift: 0, zoom: 1, middle };
    this.craftFocus.lift += (middle * upper - this.craftFocus.lift) * step;
    this.craftFocus.zoom += (1 + 0.8 * upper - this.craftFocus.zoom) * step;
    this.craftFocus.middle += (middle - this.craftFocus.middle) * (1 - Math.exp(-delta / 250));
    const { lift, zoom } = this.craftFocus;
    return { x: Math.sin(this.rocket.rotation) * lift, y: -Math.cos(this.rocket.rotation) * lift, zoom };
  },

  isCoasting() {
    const state = this.simulator.state;
    return Boolean(this.rocketDef.dynamics && state.cutEngineCue && state.atmosphereDensity < 0.02);
  },

  // Eases between full and reduced power instead of jumping.
  updateThrottleLevel() {
    if (!this.rocketDef.dynamics) return 1;
    const eased = this.keys.shift.isDown || this.keys.down.isDown;
    const asked = eased ? DYNAMICS.easedThrottle : Math.min(this.touchControls.throttle, this.registry.get("gamepad")?.getThrottle() ?? 1);
    const target = Phaser.Math.Clamp(asked, DYNAMICS.easedThrottle, 1);
    const step = 1 - Math.exp(-this.game.loop.delta / 110);
    this.throttleLevel += (target - this.throttleLevel) * step;
    return this.throttleLevel;
  },

  updateDynamics(state, delta) {
    if (!this.rocketDef.dynamics) return;
    if (!state.fairingOn && !this.fairingDropped) this.openFairing(state);
    this.updateFairing(delta / 1000);
    if (this.finished) return;
    if (state.rcsActive && !this.beaconPhases.has(state.missionPhase)) {
      this.beaconPhases.add(state.missionPhase);
      planBeacons(this.simulator.model, state).forEach((spot) => this.beacons.push(this.createBeacon(spot)));
    }
    this.updateBeacons(state, delta);
  },

  createBeacon(spot) {
    // The rocket is placed by its base; hang the beacon where the middle of
    // what is left of it will pass.
    const base = toRenderSpace(spot.position);
    const lift = this.getCraftSpan(this.simulator.state).middle;
    const x = base.x + Math.cos(spot.orientation) * lift;
    const y = base.y + Math.sin(spot.orientation) * lift;
    const radius = DYNAMICS.beaconRadius;
    const glow = this.addWorldObject(
      this.add.image(x, y, FX_TEXTURES.glow).setTint(BEACON).setAlpha(0.4).setDisplaySize(radius * 4, radius * 4).setDepth(18),
    );
    const mark = this.addWorldObject(this.add.graphics().setPosition(x, y).setDepth(21.5));
    mark.lineStyle(1.1, 0xffffff, 1);
    mark.strokeCircle(0, 0, radius * 0.75);
    mark.fillStyle(0xffffff, 1);
    mark.fillPoints([{ x: 0, y: -4 }, { x: 4, y: 0 }, { x: 0, y: 4 }, { x: -4, y: 0 }], true);
    // Tinted through the glow; the mark itself stays white on the dark sky.
    [glow, mark].forEach((part) => { part.alpha = 0; });
    this.tweens.add({ targets: glow, alpha: 0.45, duration: 500 });
    this.tweens.add({ targets: mark, alpha: 1, duration: 500 });
    return { ...spot, x, y, glow, mark, state: "ahead" };
  },

  updateBeacons(state, delta) {
    const rotation = this.rocket.rotation;
    const along = (lift) => ({ x: this.rocket.x + Math.sin(rotation) * lift, y: this.rocket.y - Math.cos(rotation) * lift });
    const { bottom, top } = this.getCraftSpan(state);
    const tail = along(bottom);
    const nose = along(top);
    this.beacons.forEach((beacon) => {
      if (beacon.state !== "ahead") return;
      beacon.mark.rotation += (delta / 1000) * 0.9;
      if (distanceToSegment(beacon, tail, nose) < DYNAMICS.beaconRadius) {
        beacon.state = "hit";
        this.audio?.playPlace?.();
        this.tweens.add({ targets: [beacon.mark, beacon.glow], alpha: 0, scaleX: "*=2", scaleY: "*=2", duration: 420, ease: "Quad.easeOut" });
      } else if (state.downrange > beacon.downrange + 6) {
        beacon.state = "missed";
        beacon.glow.setTint(BEACON_MISSED);
        this.tweens.add({ targets: [beacon.mark, beacon.glow], alpha: 0, duration: 600 });
      }
    });
  },

  // The two halves of the nose swing open and the satellite underneath shows.
  openFairing(state) {
    this.fairingDropped = true;
    const share = this.rocketDef.payloadArt[0][3];
    const rotation = this.rocket.rotation;
    const frame = this.textures.getFrame(this.payloadPieces[0].texture.key);
    const scale = this.payloadPieces[0].scaleX;
    this.payloadPieces.forEach((piece) => piece.setVisible(false));
    [-1, 1].forEach((side) => {
      const half = this.addWorldObject(
        this.add.image(this.rocket.x, this.rocket.y, frame.texture.key).setOrigin(0.5, 1).setScale(scale).setRotation(rotation).setDepth(20.5),
      );
      half.setCrop(side < 0 ? 0 : frame.width / 2, 0, frame.width / 2, frame.height * share);
      this.fairingHalves.push({ image: half, side, away: 0, back: 0, life: FAIRING_LIFE });
    });
    this.rocket.add(this.drawSatellite(share));
    this.cameras.main.shake(160, 0.002);
    this.audio?.playStageSeparation?.();
    this.showTimingBanner(tr("Cofia", "Fairing"), state.timings.fairing);
  },

  drawSatellite(share) {
    const height = this.rocketHeight * share;
    const width = this.rocketWidth;
    const base = -this.rocketHeight * (1 - share);
    const g = this.add.graphics();
    g.fillStyle(0x2a3437, 1).fillRect(-width * 0.3, base - height * 0.12, width * 0.6, height * 0.12);
    g.fillStyle(0x2f5f9e, 1).fillRect(-width * 0.62, base - height * 0.62, width * 0.3, height * 0.42);
    g.fillRect(width * 0.32, base - height * 0.62, width * 0.3, height * 0.42);
    g.fillStyle(0xd9a441, 1).fillRect(-width * 0.28, base - height * 0.66, width * 0.56, height * 0.54);
    g.fillStyle(0xf3f2ed, 1).fillTriangle(-width * 0.24, base - height * 0.84, width * 0.24, base - height * 0.84, 0, base - height * 0.64);
    return g;
  },

  updateFairing(dt) {
    if (!this.fairingHalves.length) return;
    const cos = Math.cos(this.rocket.rotation);
    const sin = Math.sin(this.rocket.rotation);
    this.fairingHalves = this.fairingHalves.filter((half) => {
      half.life -= dt;
      if (half.life <= 0) {
        half.image.destroy();
        return false;
      }
      half.away += dt * this.rocketHeight * 0.22 * half.side;
      half.back += dt * (6 + half.back * 1.1);
      half.image
        .setPosition(this.rocket.x + cos * half.away - sin * half.back, this.rocket.y + sin * half.away + cos * half.back)
        .setRotation(half.image.rotation + half.side * dt * 0.22)
        .setAlpha(Math.min(1, half.life));
      return true;
    });
  },

  showTimingBanner(what, quality) {
    const colors = { perfect: "#9ef6ca", good: "#ffe0a8", early: "#ffb09a", late: "#ffb09a" };
    this.flashBanner(
      `${what} · ${TIMING_LABELS[quality]}`,
      quality === "perfect" ? tr("+25 de precisión", "+25 precision") : "",
      colors[quality],
    );
    if (quality === "perfect") this.audio?.playSuccess?.();
  },

  getPrecision(state) {
    if (!this.rocketDef.dynamics) return null;
    return scorePrecision({
      staging: state.timings.staging,
      fairing: state.timings.fairing,
      hull: state.hull,
      beacons: this.beacons.length,
      beaconsHit: this.beacons.filter((beacon) => beacon.state === "hit").length,
    });
  },
};
