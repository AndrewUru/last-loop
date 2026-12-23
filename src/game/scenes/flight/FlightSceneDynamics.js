import Phaser from "phaser";
import { DYNAMICS, TIMING_LABELS, planBeacons, scorePrecision } from "../../systems/FlightDynamics.js";
import { addPlate, uiKey } from "../../ui/consoleArt.js";
import { toRenderSpace } from "./FlightSceneUtils.js";
import { tr } from "../../i18n.js";

// What the rules in systems/FlightDynamics.js look and feel like: the
// throttle, the fairing opening, and the beacons that give the coasts
// something to do. Does nothing for rockets without `dynamics`.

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
    this.rocket.add(this.createSatellite(share));
    this.cameras.main.shake(160, 0.002);
    this.audio?.playStageSeparation?.();
    this.showTimingBanner(tr("Cofia", "Fairing"), state.timings.fairing);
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
    if (quality !== "perfect") return;
    this.audio?.playSuccess?.();
    const { middle, top } = this.getCraftSpan(this.simulator.state);
    this.flashBurst(() => ({
      x: this.rocket.x + Math.sin(this.rocket.rotation) * middle,
      y: this.rocket.y - Math.cos(this.rocket.rotation) * middle,
    }), top * 0.7);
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
