import Phaser from "phaser";
import { getFuelPercent } from "../../systems/FlightPredictor.js";
import { shockwave, sparkles } from "../../fx/Fx.js";
import { getFlightOutcomePath, trackScreen } from "../../systems/Analytics.js";
import MissionSystem from "../../systems/MissionSystem.js";
import FlightJournal from "../../systems/FlightJournal.js";
import { FLIGHT_PHASES, FLIGHT_WORLD } from "../../systems/FlightSimulator.js";
import {
  CAMERA_FLIGHT_FILL,
  CAMERA_RING_FILL,
  CAMERA_LEAD,
  CAMERA_RUMBLE_MAX_PIXELS,
  CAMERA_ORBIT_SHOT_TIME,
  CAMERA_PAD_FILL,
  CAMERA_SPEED_PULLBACK,
  DAY_SKY_FADE_END_ALTITUDE,
  DAY_SKY_FADE_START_ALTITUDE,
  PAD_FADE_END,
  PAD_FADE_START,
  ROCKET_CELL_SIZE,
  TRAIL_LIMIT,
  TRAJECTORY_REVEAL_ALTITUDE,
} from "./FlightSceneConstants.js";
import { fillDot, getGroundReveal, getRenderPosition, toRenderSpace } from "./FlightSceneUtils.js";
import { tr } from "../../i18n.js";
import { bottomAbovePanel } from "./FlightSceneComms.js";

function smoothstep(value) {
  const t = Phaser.Math.Clamp(value, 0, 1);
  return t * t * (3 - 2 * t);
}

export const flightSceneRuntimeMethods = {
  // offset: across the rocket, from -0.5 (left edge) to 0.5 (right edge).
  // lift: height of the nozzles above the bottom of the full rocket (upper
  // stages burn higher up once the lower ones are gone).
  getExhaustAnchor(offset = 0, lift = 0) {
    const localX = offset * this.rocketWidth;
    const localY = -lift - this.rocketHeight * 0.015;
    const cos = Math.cos(this.rocket.rotation);
    const sin = Math.sin(this.rocket.rotation);

    return {
      x: this.rocket.x + localX * cos - localY * sin,
      y: this.rocket.y + localX * sin + localY * cos,
    };
  },

  getVisualOrientation() {
    return this.rocket.rotation - Math.PI / 2;
  },

  registerInput() {
    this.input.keyboard.on("keydown-ENTER", this.onResultPrimary);
    this.input.keyboard.on("keydown-ESC", this.onEscapeToHangar);
    this.createZoomControls();
  },

  handleShutdown() {
    this.scale.off("resize", this.handleResize, this);
    this.input.keyboard.off("keydown-ENTER", this.onResultPrimary);
    this.input.keyboard.off("keydown-ESC", this.onEscapeToHangar);
    this.audio?.stopFlightSounds?.();
  },

  updateControls() {
    if (this.finished) {
      this.controls.engineOn = false;
      this.controls.throttle = 0;
      this.controls.steer = 0;
      this.controls.separate = false;
      return;
    }

    // While coasting, up and down slide the rocket with its small thrusters.
    const coasting = this.isCoasting();
    const climb = this.keys.up.isDown || this.keys.w.isDown;
    const thrust = this.applyMissionControls(
      this.keys.space.isDown || (!coasting && climb) || this.touchControls.thrust,
    );
    const left = this.keys.left.isDown || this.keys.a.isDown || this.touchControls.steerLeft || (coasting && climb);
    const right = this.keys.right.isDown || this.keys.d.isDown || this.touchControls.steerRight || (coasting && this.keys.down.isDown);

    this.controls.engineOn = thrust;
    this.controls.throttle = thrust ? this.updateThrottleLevel() : 0;
    this.controls.steer = (right ? 1 : 0) - (left ? 1 : 0);
    this.controls.separate = Phaser.Input.Keyboard.JustDown(this.keys.s) || this.touchControls.separate;
    this.touchControls.separate = false;
  },

  renderFlight(state, prediction, time, delta) {
    this.updateRocketPose(state);
    this.updateStaging(state, delta);
    this.updateComms(state);
    this.updateIss(delta);
    this.updateCamera(state, delta);
    this.updateTrail(state);
    this.updateTrajectory(state, prediction);
    this.updateWorldVisuals(state);
    this.updateGuidanceArrow(state);
    this.updateExhaust(state, time, delta);
    this.updateSpeedEffects(state, delta);
    this.updateMission(state, delta);
    this.updateDynamics(state, delta);
  },

  updateHud(state) {
    this.hud.update(state, {
      stats: this.stats,
      stageNames: (this.rocketDef.stages || []).map((stage) => stage.name),
      instruction: this.getMissionInstruction(state),
    });
    this.touchControlsUi.update(state);
  },

  // Each phase of the mission that is done gets the orbit celebration and a
  // banner naming the next goal.
  celebrateMissionPhase(state) {
    const register = (obj) => this.addWorldObject(obj);
    const zoom = this.cameras.main.zoom;
    shockwave(this, this.rocket.x, this.rocket.y, {
      color: 0x73f7c0, radius: this.rocketHeight * 2.5, width: 3 / zoom, depth: 26, register, scrollFactor: 1,
    });
    sparkles(this, this.rocket.x, this.rocket.y, {
      count: 30, colors: [0x73f7c0, 0xffffff, 0x68d9ff], speed: 140 / zoom, scale: 0.6 / zoom, depth: 26, register, scrollFactor: 1,
    });
    this.audio?.playSuccess?.();
    const goal = state.missionPhases[state.missionPhase];
    const total = state.missionPhases.length;
    const next = goal.type === "raise" ? tr(`sube a ${goal.altitude} km`, `climb to ${goal.altitude} km`) : tr("acelera rumbo a la Luna", "speed up toward the Moon");
    this.flashBanner(tr("¡En órbita!", "In orbit!"), `${tr("Fase", "Phase")} ${state.missionPhase + 1}/${total}: ${next}`, "#9ef6ca");
  },

  handlePhaseTransition(state) {
    if (state.phaseId === FLIGHT_PHASES.REENTRY) {
      this.audio?.playAtmosphereWhoosh?.(2);
    } else if (state.phaseId === FLIGHT_PHASES.ORBIT) {
      // Orbit locked: a ring of light expands from the rocket.
      const register = (obj) => this.addWorldObject(obj);
      const zoom = this.cameras.main.zoom;
      shockwave(this, this.rocket.x, this.rocket.y, {
        color: 0x73f7c0, radius: this.rocketHeight * 2.5, width: 3 / zoom, depth: 26, register, scrollFactor: 1,
      });
      sparkles(this, this.rocket.x, this.rocket.y, {
        count: 30, colors: [0x73f7c0, 0xffffff, 0x68d9ff], speed: 140 / zoom,
        scale: 0.6 / zoom, depth: 26, register, scrollFactor: 1,
      });
      this.cameras.main.shake(112, 0.0015);
      this.audio?.playSuccess?.();
    }
  },

  handleMissionEnd(state) {
    if (this.finished || !state.result) {
      return;
    }

    this.finished = true;
    const success = state.result === "success";
    const fuelPercent = getFuelPercent(state, this.stats);
    // The state keeps ticking while the orbit settles, so freeze the time the
    // mission is judged on and show that same number.
    const time = state.time;
    const challenge = MissionSystem.recordFlight({
      rocketId: this.rocketDef.id,
      success,
      orbited: state.missionPhase > 0,
      fuelPercent,
      time,
      ...this.getMissionCounters(),
    });
    trackScreen(getFlightOutcomePath(this.rocketDef.id, challenge));

    if (state.failure === FLIGHT_PHASES.CRASHED || state.failure === FLIGHT_PHASES.BREAKUP) {
      this.createExplosion();
      this.audio?.playExplosion();
    }

    const result = {
      success, reason: state.reason, time, fuelPercent,
      maxAltitude: this.maxAltitude || state.altitude, challenge,
      precision: success ? this.getPrecision(state) : null,
    };
    result.journal = FlightJournal.record(this.rocketDef.id, result);
    this.lastResultData = result;
    this.time.delayedCall(success ? 1600 : 1200, () => {
      this.showMissionOverlay(result);
      this.finishComms(state, result);
    });
  },

  // Objects created after the cameras exist must be hidden from the HUD and
  // backdrop cameras or they get drawn twice in screen space.
  addWorldObject(object) {
    this.uiCamera?.ignore(object);
    this.backdropCamera?.ignore(object);
    return object;
  },

  createExplosion() {
    this.cameras.main.shake(400, 0.012);
    const x = this.rocket.x;
    const y = this.rocket.y;
    const colors = [0xff4500, 0xff8c00, 0xffd700, 0xff6347, 0xffffff];
    this.rocket.setVisible(false);
    this.extinguishExhaust();
    this.emitExplosion(x, y);

    for (let i = 0; i < 35; i += 1) {
      const angle = Math.random() * Math.PI * 2;
      const distance = 8 + Math.random() * 26;
      const debris = this.addWorldObject(
        this.add
          .circle(x, y, 0.6 + Math.random() * 1.4, colors[i % colors.length], 1)
          .setDepth(30),
      );
      this.tweens.add({
        targets: debris,
        x: x + Math.cos(angle) * distance,
        y: y + Math.sin(angle) * distance - 6,
        alpha: 0,
        scale: 0.2,
        duration: 600 + Math.random() * 800,
        ease: "Cubic.easeOut",
        onComplete: () => debris.destroy(),
      });
    }
  },

  // Arcade chase camera: close on the rocket for the whole climb, widening a
  // little with speed and leaning towards where it is heading. Only once the
  // orbit locks does it pull out to frame the planet and the orbit.
  updateCamera(state, delta) {
    const { width, height } = this.scale;
    const minViewport = Math.min(width, height);
    const renderAltitude = Math.max(
      0,
      Math.hypot(this.rocket.x, this.rocket.y) - FLIGHT_WORLD.planetRadius,
    );
    const padZoom = (minViewport * CAMERA_PAD_FILL) / Math.max(this.rocketHeight, ROCKET_CELL_SIZE * 3);
    // Small rockets are framed like an average one so the view does not shrink with them.
    const flightZoom = (minViewport * (this.rocketDef.dynamics ? CAMERA_RING_FILL : CAMERA_FLIGHT_FILL)) / Math.max(this.rocketHeight, 40);
    const climb = smoothstep(renderAltitude / 40);
    const speedShare = Phaser.Math.Clamp(state.speed / FLIGHT_WORLD.orbitTargetHorizontalSpeed, 0, 1.3);
    // After the first orbit the chase camera pulls back so the target ring
    // and the curve of the planet stay in view.
    if (state.missionPhase > 0) {
      this.phaseShot = Math.min(1, (this.phaseShot || 0) + delta / 2500);
    }
    const phasePullback = Phaser.Math.Linear(1, this.rocketDef.dynamics ? 0.72 : 0.28, smoothstep(this.phaseShot || 0));
    const focus = this.updateCraftFocus(state, delta);
    const chaseZoom =
      focus.zoom * (Phaser.Math.Linear(padZoom, flightZoom, climb) / (1 + CAMERA_SPEED_PULLBACK * speedShare)) * phasePullback;
    const orbitZoom =
      (minViewport * 0.44) /
      (FLIGHT_WORLD.planetRadius + (state.finalOrbitAltitude ?? FLIGHT_WORLD.targetOrbitAltitude) + 30);

    if (state.orbitAchieved) {
      this.orbitShot = Math.min(1, this.orbitShot + delta / 1000 / CAMERA_ORBIT_SHOT_TIME);
    }
    const shot = smoothstep(this.orbitShot);
    // The player's zoom (wheel, +/-, pinch) multiplies the automatic one.
    this.updateZoomPinch();
    const zoom =
      Math.exp(Phaser.Math.Linear(Math.log(chaseZoom), Math.log(orbitZoom), shot)) * (this.userZoom || 1);

    const heading = Math.hypot(state.velocity.x, state.velocity.y);
    const lead =
      heading > 0.01
        ? ((minViewport * CAMERA_LEAD) / zoom) * Math.min(1, state.speed / 1.5) * (1 - shot)
        : 0;
    const leadX = heading > 0.01 ? (state.velocity.x / heading) * lead : 0;
    const leadY = heading > 0.01 ? (state.velocity.y / heading) * lead : 0;

    // On the pad the rocket sits a little below centre so the HUD never covers it.
    const hudLift = ((1 - climb) * height * 0.08) / zoom;
    // Frame the free area below the HUD, not the whole screen, and never let
    // the rocket slide under the HUD panel or the touch buttons.
    const hud = this.hud.panelBounds;
    const safeTop = Math.max(hud ? hud.y + hud.height : 32, this.missionTrackerBottom || 0) + 28;
    let safeBottom = height - (this.touchControlsUi.visible ? 150 : 50);
    // While Mission Control is talking, the rocket rises above its panel
    // (on a phone held upright the panel sits across the middle of the view).
    const comms = this.getCommsObstacle?.();
    this.commsAvoid = Phaser.Math.Linear(this.commsAvoid || 0, comms ? 1 : 0, 1 - Math.exp(-delta / 260));
    if (this.commsBounds && this.commsAvoid > 0.001) {
      const reach = this.rocketHeight * zoom * 0.35 + 16;
      const clear = bottomAbovePanel(safeTop, safeBottom, this.commsBounds, reach, width);
      safeBottom = Phaser.Math.Linear(safeBottom, clear, this.commsAvoid * (1 - shot));
    }
    const anchorShift = ((safeTop + safeBottom) / 2 - height / 2) / zoom;
    let targetX = Phaser.Math.Linear(this.rocket.x + focus.x + leadX, 0, shot);
    let targetY = Phaser.Math.Linear(this.rocket.y + focus.y + leadY - hudLift, 0, shot) - anchorShift;
    const safeSide = Math.min(60, width * 0.1);
    const screenX = (this.rocket.x + focus.x - targetX) * zoom + width / 2;
    const screenY = (this.rocket.y + focus.y - targetY) * zoom + height / 2;
    if (screenY < safeTop) {
      targetY -= (safeTop - screenY) / zoom;
    } else if (screenY > safeBottom) {
      targetY += (screenY - safeBottom) / zoom;
    }
    if (screenX < safeSide) {
      targetX -= (safeSide - screenX) / zoom;
    } else if (screenX > width - safeSide) {
      targetX += (screenX - (width - safeSide)) / zoom;
    }

    const camera = this.cameraState;

    if (!camera.initialized) {
      Object.assign(camera, { initialized: true, x: targetX, y: targetY, zoom });
    } else {
      camera.x = Phaser.Math.Linear(camera.x, targetX, 1 - Math.exp(-delta / 84));
      camera.y = Phaser.Math.Linear(camera.y, targetY, 1 - Math.exp(-delta / 84));
      camera.zoom = Phaser.Math.Linear(camera.zoom, zoom, 1 - Math.exp(-delta / 130));
    }

    this.cameras.main.setZoom(camera.zoom);
    this.cameras.main.centerOn(camera.x, camera.y);
    this.updateCommsVisibility?.(
      delta,
      (this.rocket.x - camera.x) * camera.zoom + width / 2,
      (this.rocket.y - camera.y) * camera.zoom + height / 2,
      this.rocketHeight * camera.zoom * 0.6 + 8,
    );
  },

  // Apply once, after cinematic framing, in screen pixels at the final zoom.
  // Continuous waves avoid a new random camera jump on every frame.
  applyCameraRumble(state, time, delta) {
    const target = this.getCameraShake(state, Math.min(this.scale.width, this.scale.height));
    this.cameraRumbleLevel += (target - this.cameraRumbleLevel) * (1 - Math.exp(-delta / 120));
    const amplitude = this.cameraRumbleLevel / this.cameras.main.zoom;
    const seconds = time / 1000;
    this.cameras.main.scrollX += amplitude * (
      Math.sin(seconds * 23) * 0.65 + Math.sin(seconds * 37) * 0.35
    );
    this.cameras.main.scrollY += amplitude * (
      Math.sin(seconds * 29) * 0.65 + Math.sin(seconds * 41) * 0.35
    );
  },

  getCameraShake(state, minViewport) {
    if (this.finished || state.orbitAchieved) return 0;
    const sequence = this.launchSequence;
    const ignition = sequence?.active && sequence.ignitionStarted
      ? Math.sin(Phaser.Math.Clamp((1000 - sequence.remainingMs) / 1000, 0, 1) * Math.PI) * 0.55
      : 0;
    const nearGround = Phaser.Math.Clamp(1 - state.altitude / 30, 0, 1);
    const rumble = this.flameLevel * nearGround * 0.35;
    const buffeting = state.atmosphereDensity * Phaser.Math.Clamp(state.speed / 2, 0, 1) * 0.2;
    const gusts = Math.abs(state.windGust) * 0.15;
    const reentry = (state.reentryHeat || 0) * 0.45;
    return Math.min(
      CAMERA_RUMBLE_MAX_PIXELS,
      (ignition + rumble + buffeting + gusts + reentry) * Phaser.Math.Clamp(minViewport / 800, 0.5, 1),
    );
  },

  updateWorldVisuals(state) {
    // Night missions start under a dark sky and storms under an overcast one;
    // either only gets darker on the way up.
    const night = this.rocketDef.challenge.night ? 1 : 0;
    const overcast = this.rocketDef.challenge.wind ? 0.3 : 0;
    const spaceProgress = Math.max(
      Phaser.Math.Clamp(
        (state.altitude - DAY_SKY_FADE_START_ALTITUDE) /
          (DAY_SKY_FADE_END_ALTITUDE - DAY_SKY_FADE_START_ALTITUDE),
        0,
        1,
      ),
      night * 0.85,
      overcast,
    );
    const guideProgress = Phaser.Math.Clamp((state.altitude - 30) / 90, 0, 1);
    const padFade = 1 - smoothstep((state.altitude - PAD_FADE_START) / (PAD_FADE_END - PAD_FADE_START));
    // Flat horizon on the pad, round planet once the camera has pulled back.
    // It stays round from then on, even if the rocket falls back down.
    const curve = getGroundReveal(state.altitude);
    this.setGroundCurve(Math.max(this.groundCurve, curve));
    const earth = smoothstep((this.groundCurve - 0.8) / 0.2);
    this.earthImage.setAlpha(earth);
    // The painted Earth has its own halo; the drawn haze would only tint it.
    this.planetAtmosphere.setAlpha(1 - earth * 0.7);

    this.spaceShade.setAlpha(spaceProgress * 0.96);
    const starAlpha = spaceProgress * spaceProgress;
    this.stars.forEach((star) => star.setAlpha(starAlpha));
    // The guide rings are drawn around the real planet, so they wait for it.
    this.orbitGuides.setAlpha((0.2 + guideProgress * 0.8) * this.groundCurve);
    this.pad.setAlpha(padFade);
    this.launchTower.setAlpha(padFade);
    this.updateLaunchSite(state, padFade);
    this.updateClouds(state);
  },

  updateTrail(state) {
    if (!state.launched) {
      return;
    }

    const last = this.flightTrail[this.flightTrail.length - 1];
    if (!last || state.time - last.time >= 0.25) {
      this.flightTrail.push({ x: this.rocket.x, y: this.rocket.y, time: state.time });
      if (this.flightTrail.length > TRAIL_LIMIT) {
        this.flightTrail.shift();
      }
    }

    this.trailGraphics.clear();
    if (this.flightTrail.length < 2) {
      return;
    }

    this.trailGraphics.lineStyle(2 / this.cameras.main.zoom, 0xffd773, 0.55);
    this.trailGraphics.beginPath();
    this.trailGraphics.moveTo(this.flightTrail[0].x, this.flightTrail[0].y);
    for (let index = 1; index < this.flightTrail.length; index += 1) {
      this.trailGraphics.lineTo(this.flightTrail[index].x, this.flightTrail[index].y);
    }
    this.trailGraphics.lineTo(this.rocket.x, this.rocket.y);
    this.trailGraphics.strokePath();
  },

  // Dotted line showing where the rocket would coast with the engine off:
  // green if it stays up, red if it falls back to the ground.
  updateTrajectory(state, prediction) {
    this.trajectoryGraphics.clear();
    this.maxAltitude = Math.max(this.maxAltitude || 0, state.altitude);

    if (
      this.finished ||
      state.altitude < TRAJECTORY_REVEAL_ALTITUDE ||
      prediction.points.length < 2
    ) {
      return;
    }

    const color = prediction.impact ? 0xff9b8a : 0x73f7c0;
    const radius = 2.4 / this.cameras.main.zoom;
    prediction.points.forEach((point, index) => {
      if (index % 2 !== 0) {
        return;
      }
      const fade = 1 - index / prediction.points.length;
      const renderPoint = toRenderSpace(point);
      this.trajectoryGraphics.fillStyle(color, 0.2 + fade * 0.6);
      fillDot(this.trajectoryGraphics, renderPoint.x, renderPoint.y, radius);
    });
  },

  // Arrow from the rocket towards the heading the pilot should hold.
  updateGuidanceArrow(state) {
    const arrow = this.guidanceArrow;
    arrow.clear();

    if (this.finished || this.rocketDef.dynamics || !state.launched || state.cutEngineCue || state.fuelRemaining <= 0.01) {
      return;
    }

    const zoom = Math.max(this.cameras.main.zoom, 0.01);
    const angle = state.guidanceAngle + (state.arcAngle || 0);
    const aligned = Math.abs(state.guidanceError) < Phaser.Math.DegToRad(7);
    const color = aligned ? 0x73f7c0 : 0xffd166;
    const centerX = this.rocket.x + Math.cos(this.getVisualOrientation()) * (this.rocketHeight / 2);
    const centerY = this.rocket.y + Math.sin(this.getVisualOrientation()) * (this.rocketHeight / 2);
    const start = this.rocketHeight * 0.65 + 6 / zoom;
    const length = start + 70 / zoom;
    const head = 14 / zoom;
    const tipX = centerX + Math.cos(angle) * length;
    const tipY = centerY + Math.sin(angle) * length;

    arrow.lineStyle(4 / zoom, color, 0.95);
    arrow.lineBetween(
      centerX + Math.cos(angle) * start,
      centerY + Math.sin(angle) * start,
      tipX,
      tipY,
    );
    arrow.fillStyle(color, 0.95);
    arrow.fillTriangle(
      tipX + Math.cos(angle) * head,
      tipY + Math.sin(angle) * head,
      tipX + Math.cos(angle + 2.5) * head,
      tipY + Math.sin(angle + 2.5) * head,
      tipX + Math.cos(angle - 2.5) * head,
      tipY + Math.sin(angle - 2.5) * head,
    );
  },

  updateRocketPose(state) {
    const renderPosition = getRenderPosition(state);

    this.rocket.x = renderPosition.x;
    this.rocket.y = renderPosition.y;
    this.rocket.rotation = state.orientation + Math.PI / 2;
  },
};
