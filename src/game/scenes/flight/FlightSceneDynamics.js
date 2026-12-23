import Phaser from "phaser";
import { DYNAMICS, TIMING_LABELS, planBeacons, scorePrecision } from "../../systems/FlightDynamics.js";
import { addPlate, uiKey } from "../../ui/consoleArt.js";
import { toRenderSpace } from "./FlightSceneUtils.js";
import { tr } from "../../i18n.js";

// What the rules in systems/FlightDynamics.js look and feel like: the
// throttle, the nose opening, and the beacons that give the coasts something
// to do.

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

  // The radio panel in the flight-ring HUD's style.
  createCommsPlate(depth) {
    this.commsPlate = addPlate(this);
    this.commsPlate.object.setScrollFactor(0).setDepth(depth);
    this.commsGrille = this.add.image(0, 0, uiKey("hud-grille")).setScrollFactor(0).setDepth(depth + 1).setDisplaySize(26, 26);
    this.commsObjects.push(this.commsPlate.object, this.commsGrille);
  },

  // What is left of the rocket, as heights above its original base.
  getCraftSpan(state) {
    const bottom = this.stageEngineLift[state.stage] || 0;
    return { bottom, top: this.rocketHeight, middle: (bottom + this.rocketHeight) / 2 };
  },

  // The camera follows what is left of the rocket and closes in on it.
  updateCraftFocus(state, delta) {
    const { middle, bottom, top } = this.getCraftSpan(state);
    const close = Phaser.Math.Clamp((0.56 * top) / Math.max(top - bottom, 1), 1, 1.8);
    const upper = state.stage > 0 ? 1 : 0;
    const step = 1 - Math.exp(-delta / 700);
    this.craftFocus ??= { lift: 0, zoom: 1, middle };
    this.craftFocus.lift += (middle * upper - this.craftFocus.lift) * step;
    this.craftFocus.zoom += (1 + (close - 1) * upper - this.craftFocus.zoom) * step;
    this.craftFocus.middle += (middle - this.craftFocus.middle) * (1 - Math.exp(-delta / 250));
    const { lift, zoom } = this.craftFocus;
    return { x: Math.sin(this.rocket.rotation) * lift, y: -Math.cos(this.rocket.rotation) * lift, zoom };
  },

  isCoasting() {
    const state = this.simulator.state;
    return Boolean(state.cutEngineCue && state.atmosphereDensity < 0.02);
  },

  // Eases between full and reduced power instead of jumping.
  updateThrottleLevel() {
    const eased = this.keys.shift.isDown || this.keys.down.isDown;
    const asked = eased ? DYNAMICS.easedThrottle : Math.min(this.touchControls.throttle, this.registry.get("gamepad")?.getThrottle() ?? 1);
    const target = Phaser.Math.Clamp(asked, DYNAMICS.easedThrottle, 1);
    const step = 1 - Math.exp(-this.game.loop.delta / 110);
    this.throttleLevel += (target - this.throttleLevel) * step;
    return this.throttleLevel;
  },

  updateDynamics(state, delta) {
    if (this.rocketDef.dynamics.jettison && !state.fairingOn && !this.fairingDropped) this.openFairing(state);
    this.updateFairing(delta / 1000);
    if (this.finished) return;
    // Rings or parts already fill the climb of some missions.
    const busy = this.mission.targets.length > 0 && state.missionPhase === 0;
    if (state.rcsActive && !busy && !this.beaconPhases.has(state.missionPhase)) {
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
    const mark = this.addWorldObject(this.add.image(x, y, uiKey("hud-beacon")).setDepth(21.5).setAlpha(0).setDisplaySize(radius * 2.1, radius * 2.1));
    this.tweens.add({ targets: mark, alpha: 1, duration: 500 });
    return { ...spot, x, y, mark, state: "ahead" };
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
        this.tweens.add({ targets: beacon.mark, alpha: 0, scale: beacon.mark.scale * 0.4, duration: 260 });
        this.flashBurst(() => beacon, DYNAMICS.beaconRadius * 2.4);
      } else if (state.downrange > beacon.downrange + 6) {
        beacon.state = "missed";
        beacon.mark.setTexture(uiKey("hud-beacon-missed"));
        this.tweens.add({ targets: beacon.mark, alpha: 0, duration: 900 });
      }
    });
  },

  // The two halves of the nose swing open and the satellite underneath shows.
  openFairing(state) {
    this.fairingDropped = true;
    const { kind, name, to: share } = this.rocketDef.dynamics.jettison;
    const tower = kind === "tower";
    const rotation = this.rocket.rotation;
    const frame = this.textures.getFrame(this.payloadPieces[0].texture.key);
    const scale = this.payloadPieces[0].scaleX;
    // The nose goes; whatever else is in the payload stays.
    this.payloadPieces.forEach((piece) => {
      const [left, top, width, height] = piece.cropRect;
      const cut = Math.max(top, share * frame.height);
      if (top === 0) piece.setCrop(left, cut, width, Math.max(0, height - cut));
    });
    // A fairing splits in two; an escape tower flies off in one piece.
    (tower ? [0.6] : [-1, 1]).forEach((side) => {
      const half = this.addWorldObject(
        this.add.image(this.rocket.x, this.rocket.y, frame.texture.key).setOrigin(0.5, 1).setScale(scale).setRotation(rotation).setDepth(20.5),
      );
      half.setCrop(side < 0 || tower ? 0 : frame.width / 2, 0, tower ? frame.width : frame.width / 2, frame.height * share);
      this.fairingHalves.push({ image: half, side, away: 0, back: tower ? -4 : 0, life: FAIRING_LIFE });
    });
    if (!tower) this.rocket.add(this.createSatellite(share));
    this.cameras.main.shake(160, 0.002);
    this.audio?.playStageSeparation?.();
    this.showTimingBanner(name, state.timings.fairing);
  },

  // Standing on the upper stage, a little smaller than the fairing that hid it.
  createSatellite(share) {
    const height = this.rocketHeight * share * 0.92;
    const satellite = this.add.image(0, -this.rocketHeight * (1 - share), uiKey("hud-satellite")).setOrigin(0.5, 1);
    return satellite.setScale(height / satellite.height);
  },

  // Rays of light around the rocket when something is done just right.
  // locate: where the burst is, asked on every frame so it can fly along.
  flashBurst(locate, size) {
    const place = () => { const { x, y } = locate(); burst.setPosition(x, y); };
    const burst = this.addWorldObject(this.add.image(0, 0, uiKey("hud-burst")).setDepth(26).setDisplaySize(size, size));
    place();
    this.tweens.add({ targets: burst, scale: burst.scale * 1.5, alpha: 0, duration: 650, ease: "Quad.easeOut", onUpdate: place, onComplete: () => burst.destroy() });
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
      half.back += dt * (half.back < 0 ? half.back * 3 : 6 + half.back * 1.1);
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
    if (quality !== "perfect") return;
    this.audio?.playSuccess?.();
    const { middle, top } = this.getCraftSpan(this.simulator.state);
    this.flashBurst(() => ({
      x: this.rocket.x + Math.sin(this.rocket.rotation) * middle,
      y: this.rocket.y - Math.cos(this.rocket.rotation) * middle,
    }), top * 0.7);
  },

  getPrecision(state) {
    const { jettison } = this.rocketDef.dynamics;
    // Only what the pilot had the chance to do: a fast rocket may be in orbit
    // before its fairing or its last beacons come up.
    const quality = state.timings.fairing;
    const missedIt = state.fairingDue !== null && state.time > state.fairingDue + DYNAMICS.goodWindow;
    const passed = this.beacons.filter((beacon) => beacon.state !== "ahead");
    return scorePrecision({
      stagings: state.stagings,
      jettison: jettison && (quality || missedIt) && { name: jettison.name, quality },
      targets: this.mission.targets.length,
      targetsHit: this.mission.targetsHit,
      incidents: state.incidentLog,
      hull: state.hull,
      beacons: passed.length,
      beaconsHit: passed.filter((beacon) => beacon.state === "hit").length,
    });
  },
};
