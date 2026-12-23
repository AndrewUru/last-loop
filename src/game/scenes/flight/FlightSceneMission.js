import Phaser from "phaser";
import { MAX_Q_TOLERANCE, formatSpeed, getFlightOptions } from "../../data/rockets.js";
import FlightPredictor, { getFuelPercent } from "../../systems/FlightPredictor.js";
import { applySingleBurn, createSingleBurnRule } from "../../systems/SingleBurn.js";
import { getMissionStarChip } from "../../systems/MissionProgress.js";
import { FX_TEXTURES } from "./FlightSceneExhaust.js";
import { getRingRadius, getRingVisibility, placeAlongClimb } from "./FlightMissionLayout.js";
import { tr, formatDecimal } from "../../i18n.js";

const RING_COLOR = 0x73f7c0;
const GOLD = 0xffd166;
const HAZARD_GLOW = 0xff5a4a;
// Fuel lost on each debris hit, as a share of a full tank.
const HAZARD_FUEL_COST = 0.1;

function distanceToSegment(point, from, to) {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const lengthSquared = dx * dx + dy * dy || 1;
  const t = Phaser.Math.Clamp(((point.x - from.x) * dx + (point.y - from.y) * dy) / lengthSquared, 0, 1);
  return Math.hypot(point.x - (from.x + dx * t), point.y - (from.y + dy * t));
}

function halfEllipse(along, across, from, to) {
  return Array.from({ length: 17 }, (_, index) => {
    const angle = from + ((to - from) * index) / 16;
    return { x: Math.cos(angle) * along, y: Math.sin(angle) * across };
  });
}

// Everything a rocket's mission adds to a flight: rings and parts to pick up,
// debris to avoid and the Max-Q and single-burn rules.
export const flightSceneMissionMethods = {
  createMission() {
    const challenge = this.rocketDef.challenge;
    this.mission = { targets: [], hazards: [], targetsHit: 0, hazardsHit: 0, maxQSpeed: 0, engineLocked: false, burn: createSingleBurnRule() };
    this.missionObjects = [];

    if (challenge.targets || challenge.hazards) {
      this.climbPath = FlightPredictor.tracePath(this.stats, getFlightOptions(this.rocketDef));
    }
    if (challenge.targets) {
      const { kind, count } = challenge.targets;
      this.mission.targets = kind === "rings" ? this.createRings(count) : this.createParts(count);
    }
    if (challenge.hazards) {
      this.mission.hazards = this.createHazards(challenge.hazards);
    }
  },

  getMissionWorldObjects() {
    return this.missionObjects;
  },

  // Spots along the perfect climb between two shares of its path length, nudged
  // to alternate sides so the pilot has to steer a little for each one.
  // They sit on the line the middle of the rocket takes, which drifts off its
  // base's line while it is tilted.
  placeAlongClimb(count, from, to, spread) {
    return placeAlongClimb(this.climbPath, count, from, to, spread, (sample) => this.getCraftSpan(sample).middle);
  },

  addMissionObject(object) {
    this.missionObjects.push(object);
    return object;
  },

  // Hoops seen at an angle: the back half is drawn behind the rocket and the
  // front half in front of it, so the rocket flies through.
  createRings(count) {
    const radius = getRingRadius(this.rocketHeight);
    const thickness = Math.max(0.65, radius * 0.075);
    return this.placeAlongClimb(count, 0.12, 0.88, radius * 0.55).map((spot) => {
      const halves = [
        [Math.PI / 2, Math.PI * 1.5, 19.5],
        [-Math.PI / 2, Math.PI / 2, 21.5],
      ].map(([from, to, depth]) => {
        const graphics = this.add.graphics().setPosition(spot.x, spot.y).setRotation(spot.angle).setDepth(depth).setAlpha(0);
        const points = halfEllipse(radius * 0.32, radius, from, to);
        graphics.lineStyle(thickness * 2.4, RING_COLOR, 0.22);
        graphics.strokePoints(points, false);
        graphics.lineStyle(thickness, RING_COLOR, 1);
        graphics.strokePoints(points, false);
        return this.addMissionObject(graphics);
      });
      return { kind: "rings", x: spot.x, y: spot.y, altitude: spot.altitude, radius, parts: halves, collected: false };
    });
  },

  // Telescope parts: a small satellite with two panels and a gold glow.
  createParts(count) {
    const size = Math.max(this.rocketWidth * 0.5, 5);
    const reach = size + this.rocketWidth * 0.35;
    return this.placeAlongClimb(count, 0.15, 0.85, reach * 0.6).map((spot) => {
      const glow = this.addMissionObject(
        this.add
          .image(spot.x, spot.y, FX_TEXTURES.glow)
          .setBlendMode(Phaser.BlendModes.ADD)
          .setTint(GOLD)
          .setDisplaySize(size * 5, size * 5)
          .setDepth(21),
      );
      const body = this.addMissionObject(this.add.graphics().setPosition(spot.x, spot.y).setDepth(21.5));
      body.fillStyle(0x2f6fd0, 1);
      body.fillRect(-size * 1.4, -size * 0.3, size * 0.9, size * 0.6);
      body.fillRect(size * 0.5, -size * 0.3, size * 0.9, size * 0.6);
      body.fillStyle(0xf2e6c4, 1);
      body.fillRect(-size * 0.45, -size * 0.45, size * 0.9, size * 0.9);
      body.lineStyle(Math.max(0.4, size * 0.08), 0x1b2430, 1);
      body.strokeRect(-size * 0.45, -size * 0.45, size * 0.9, size * 0.9);
      return { kind: "parts", x: spot.x, y: spot.y, radius: reach, parts: [glow, body], spin: body, collected: false };
    });
  },

  // Tumbling scrap with a red warning glow, sitting right on the climb path.
  createHazards(count) {
    const radius = Math.max(this.rocketWidth * 0.55, 6);
    return this.placeAlongClimb(count, 0.25, 0.92, radius * 0.3).map((spot) => {
      const glow = this.addMissionObject(
        this.add
          .image(spot.x, spot.y, FX_TEXTURES.glow)
          .setTint(HAZARD_GLOW)
          .setAlpha(0.35)
          .setDisplaySize(radius * 4, radius * 4)
          .setDepth(21),
      );
      const rock = this.addMissionObject(this.add.graphics().setPosition(spot.x, spot.y).setDepth(21.5));
      const outline = Array.from({ length: 8 }, (_, index) => {
        const angle = (index / 8) * Math.PI * 2;
        const reach = radius * Phaser.Math.FloatBetween(0.7, 1);
        return { x: Math.cos(angle) * reach, y: Math.sin(angle) * reach };
      });
      rock.fillStyle(0x5a6068, 1);
      rock.fillPoints(outline, true);
      rock.fillStyle(0x7d848d, 1);
      rock.fillTriangle(outline[0].x, outline[0].y, outline[1].x, outline[1].y, 0, 0);
      rock.fillTriangle(outline[5].x, outline[5].y, outline[6].x, outline[6].y, 0, 0);
      rock.lineStyle(Math.max(0.5, radius * 0.08), 0x262a2f, 1);
      rock.strokePoints(outline, true);
      return {
        x: spot.x,
        y: spot.y,
        radius,
        parts: [glow, rock],
        spin: rock,
        spinRate: Phaser.Math.FloatBetween(-0.8, 0.8),
        hit: false,
      };
    });
  },

  // Counters the mission check needs once the flight ends.
  getMissionCounters() {
    const { targetsHit, hazardsHit, maxQSpeed } = this.mission;
    return { targetsHit, hazardsHit, maxQSpeed };
  },

  updateMission(state, delta) {
    // Keep the judged counters and timer visible during the victory animation.
    if (this.finished) return;
    const dt = delta / 1000;
    const challenge = this.rocketDef.challenge;
    const mission = this.mission;
    const rotation = this.rocket.rotation;
    const tail = { x: this.rocket.x, y: this.rocket.y };
    const along = (lift) => ({ x: tail.x + Math.sin(rotation) * lift, y: tail.y - Math.cos(rotation) * lift });
    const span = this.getCraftSpan(state);
    const nose = along(span.top);
    const end = along(span.bottom);
    const middle = along(span.middle);

    if (!this.finished) {
      mission.targets.forEach((target) => {
        if (target.collected) {
          return;
        }
        if (target.kind === "rings") {
          const alpha = getRingVisibility(state.altitude, target.altitude);
          target.parts.forEach(part => part.setAlpha(alpha));
          if (alpha === 0) return;
        }
        // Rings count when the middle of the rocket goes through; parts when
        // any of the body touches them.
        const distance =
          target.kind === "rings"
            ? Math.hypot(middle.x - target.x, middle.y - target.y)
            : distanceToSegment(target, end, nose);
        if (distance < target.radius) {
          this.collectTarget(target);
        }
      });
      mission.hazards.forEach((hazard) => {
        if (!hazard.hit && distanceToSegment(hazard, end, nose) < hazard.radius * 0.8 + this.rocketWidth * 0.3) {
          this.hitHazard(hazard, state);
        }
      });
      const band = challenge.maxQ;
      if (band && state.launched && state.altitude >= band.from && state.altitude <= band.to) {
        mission.maxQSpeed = Math.max(mission.maxQSpeed, state.speed);
      }
    }

    mission.targets.forEach((target) => target.spin?.setRotation(target.spin.rotation + dt * 0.8));
    mission.hazards.forEach((hazard) => hazard.spin.setRotation(hazard.spin.rotation + dt * hazard.spinRate));
  },

  // Single-burn missions: each stage lights once on the way to orbit (the
  // rule itself is in SingleBurn.js). The HUD reads the lock from the state.
  applyMissionControls(thrust) {
    if (!this.rocketDef.challenge.singleBurn) {
      return thrust;
    }
    const state = this.simulator.state;
    const allowed = applySingleBurn(this.mission.burn, state, thrust);
    this.mission.engineLocked = this.mission.burn.engineLocked;
    state.engineLocked = this.mission.burn.engineLocked;
    return allowed;
  },

  collectTarget(target) {
    target.collected = true;
    this.mission.targetsHit += 1;
    this.audio?.playPlace?.();
    target.parts.forEach((part) =>
      this.tweens.add({
        targets: part,
        alpha: 0,
        scaleX: part.scaleX * 1.6,
        scaleY: part.scaleY * 1.6,
        duration: 450,
        ease: "Quad.easeOut",
      }),
    );
    const flashSize = target.radius * 3;
    const flash = this.addWorldObject(
      this.add
        .image(target.x, target.y, FX_TEXTURES.glow)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setTint(GOLD)
        .setDepth(22)
        .setDisplaySize(flashSize, flashSize),
    );
    this.tweens.add({ targets: flash, alpha: 0, duration: 500, onComplete: () => flash.destroy() });
  },

  // A hit throws sparks, shakes the camera and spills fuel.
  hitHazard(hazard, state) {
    hazard.hit = true;
    this.mission.hazardsHit += 1;
    state.fuelRemaining = Math.max(0, state.fuelRemaining - this.stats.fuel * HAZARD_FUEL_COST);
    this.cameras.main.shake(280, 0.01);
    this.audio?.playError?.();
    for (let index = 0; index < 14; index += 1) {
      const angle = Math.random() * Math.PI * 2;
      const speed = Phaser.Math.FloatBetween(20, 70) * this.exhaustScale;
      this.spawnParticle(
        this.fireParticles,
        this.firePool,
        {
          x: hazard.x,
          y: hazard.y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          size: 1.5 * this.exhaustScale,
          endSize: 5 * this.exhaustScale,
          life: Phaser.Math.FloatBetween(0.25, 0.5),
          drag: 3,
          colorStart: 0xfff1c8,
          colorEnd: 0xff5a1a,
          alpha: 1,
        },
        true,
      );
    }
    this.tweens.add({ targets: hazard.parts, alpha: 0, duration: 350 });
  },

  // Replaces the HUD's usual instruction when the mission needs something
  // else from the pilot, or returns null.
  getMissionInstruction(state) {
    const band = this.rocketDef.challenge.maxQ;
    const inBand = band && state.launched && state.altitude >= band.from - 1 && state.altitude <= band.to;
    if (inBand && !state.result && state.speed > band.speed * 0.92) {
      return {
        title: tr("Max-Q: suelta el motor", "Max-Q: ease off the engine"),
        body: tr(`No pases de ${formatSpeed(band.speed)} hasta los ${band.to} km.`, `Stay under ${formatSpeed(band.speed)} until ${band.to} km.`),
        tone: "warning",
      };
    }
    return null;
  },

  // The mission's own number for the HUD bar: { text, tone } or null.
  getMissionCounter(state) {
    const challenge = this.rocketDef.challenge;
    const mission = this.mission;
    if (challenge.maxTime && (!challenge.targets || Math.floor(state.time / 3) % 2)) {
      return `⏱ ${Math.max(0, Math.ceil(challenge.maxTime - state.time))} s`;
    }
    if (challenge.targets) return `${challenge.targets.kind === "rings" ? "◎" : "✦"} ${mission.targetsHit}/${challenge.targets.count}`;
    if (challenge.hazards) return `${tr("Choques", "Hits")} ${mission.hazardsHit}`;
    if (challenge.maxQ && state.altitude >= challenge.maxQ.from - 5 && state.altitude <= challenge.maxQ.to) {
      return `${formatDecimal(state.speed)}/${formatSpeed(challenge.maxQ.speed)}`;
    }
    if (challenge.wind && Math.abs(state.windGust) > 0.3) return `${tr("Ráfaga", "Gust")} ${state.windGust > 0 ? "▶" : "◀"}`;
    return "";
  },

  // "won", "lost" or "open", for the star next to it.
  getStarState(state) {
    const [, tone] = getMissionStarChip(this.rocketDef.challenge, state, this.mission, getFuelPercent(state, this.stats));
    return tone === "good" ? "won" : tone === "bad" ? "lost" : "open";
  },
};
