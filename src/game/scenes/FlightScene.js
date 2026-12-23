import Phaser from "phaser";
import { getFlightOptions, getRocket, loadSelectedRocketId } from "../data/rockets.js";
import { trackScreen } from "../systems/Analytics.js";
import FlightHud from "../ui/FlightHud.js";
import FlightTouchControls from "../ui/FlightTouchControls.js";
import FlightRingHud from "../ui/FlightRingHud.js";
import FlightLeverControls from "../ui/FlightLeverControls.js";
import { CAMERA_PAD_FILL, CAMERA_LAUNCH_RELEASE_MS, ROCKET_CELL_SIZE } from "./flight/FlightSceneConstants.js";
import { flightSceneCloudMethods } from "./flight/FlightSceneClouds.js";
import { flightSceneEnvironmentMethods } from "./flight/FlightSceneEnvironment.js";
import { flightSceneExhaustMethods } from "./flight/FlightSceneExhaust.js";
import { flightSceneLaunchSiteMethods } from "./flight/FlightSceneLaunchSite.js";
import { flightSceneMissionMethods } from "./flight/FlightSceneMission.js";
import { flightSceneOverlayMethods } from "./flight/FlightSceneOverlay.js";
import { flightSceneRuntimeMethods } from "./flight/FlightSceneRuntime.js";
import { flightSceneSpeedMethods } from "./flight/FlightSceneSpeed.js";
import { flightSceneStagingMethods } from "./flight/FlightSceneStaging.js";
import { flightSceneZoomMethods } from "./flight/FlightSceneZoom.js";
import { flightSceneCommsMethods } from "./flight/FlightSceneComms.js";
import { flightSceneIssMethods } from "./flight/FlightSceneIss.js";
import { flightSceneDynamicsMethods } from "./flight/FlightSceneDynamics.js";
import { flightScenePauseMethods } from "./flight/FlightScenePause.js";
import { RETRY_COUNTDOWN_MS, createFlightRuntimeState } from "./flight/FlightSceneState.js";
import { tr } from "../i18n.js";

class FlightScene extends Phaser.Scene {
  constructor() {
    super({ key: "FlightScene" });
  }

  init(data) {
    this.rocketDef = getRocket(data.rocketId || loadSelectedRocketId());
    this.stats = this.rocketDef.stats;
    // Set when the pilot restarts the same flight (see restartFlight).
    this.isRetry = Boolean(data.retry);
    this.audio = this.registry.get("audio");
    this.audio?.resume();
  }

  create() {
    trackScreen(`/vuelo/${this.rocketDef.id}`);
    this.initializeState();
    this.createBackdrop();
    this.createWorld();
    this.createRocket();
    this.createClouds();
    this.createSpeedEffects();
    this.createHud();
    this.createMission();
    this.createDynamics();
    this.createMissionOverlay();
    this.createComms();
    this.createLaunchCountdown();
    this.createPause();
    this.createBackdropCamera();
    this.createUiCamera();
    this.registerInput();
    this.createIss();
    this.scale.on("resize", this.handleResize, this);
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, this.handleShutdown, this);
    this.handleResize({ width: this.scale.width, height: this.scale.height });
  }

  initializeState() {
    const challenge = this.rocketDef.challenge;
    Object.assign(
      this,
      createFlightRuntimeState(
        this.input,
        this.stats,
        { wind: challenge.wind, windPhase: Math.random() * Math.PI * 2, ...getFlightOptions(this.rocketDef) },
        this.isRetry ? { countdownMs: RETRY_COUNTDOWN_MS } : undefined,
      ),
    );
    this.onResultPrimary = (event) => {
      if (this.resultOverlayVisible && !event?.repeat) {
        this.handleResultPrimaryAction();
      }
    };
    this.onEscapeToHangar = () => this.returnToHangar();
  }


  createHud() {
    const ring = this.rocketDef.dynamics;
    this.hud = ring ? new FlightRingHud(this) : new FlightHud(this);
    this.hud.create();
    this.touchControlsUi = new (ring ? FlightLeverControls : FlightTouchControls)(this, {
      onSteerLeft: (active) => { this.touchControls.steerLeft = active; },
      onSteerRight: (active) => { this.touchControls.steerRight = active; },
      onThrust: (active) => { this.touchControls.thrust = active; },
      onThrottle: (level) => { this.touchControls.throttle = level; },
      onSeparate: () => { this.touchControls.separate = true; },
    });
    this.touchControlsUi.create();
  }

  createLaunchCountdown() {
    const { width, height } = this.scale;
    this.launchCountdownText = this.add
      .text(width / 2, height * 0.24, String(this.launchSequence.lastSecond), {
        fontFamily: "Arial, sans-serif",
        fontSize: `${Math.round(Math.min(width, height) * 0.16)}px`,
        fontStyle: "bold",
        color: "#ffffff",
        stroke: "#08111f",
        strokeThickness: 8,
        align: "center",
      })
      .setOrigin(0.5)
      .setScrollFactor(0)
      .setDepth(1000);
  }

  applyLaunchCinematicCamera(state, remainingMs = 0, delta = 0) {
    const { width, height } = this.scale;
    const minViewport = Math.min(width, height);
    const padZoom =
      (minViewport * CAMERA_PAD_FILL) / Math.max(this.rocketHeight, ROCKET_CELL_SIZE * 3);

    if (this.launchSequence?.active) {
      const duration = this.launchSequence.duration;
      const ignitionProgress = Phaser.Math.Clamp((duration - remainingMs) / duration, 0, 1);
      const eased = Phaser.Math.Easing.Cubic.Out(ignitionProgress);
      const closeZoom = padZoom * 3.15;
      const zoom = Phaser.Math.Linear(padZoom, closeZoom, eased);
      const engineY = this.rocket.y - this.rocketHeight * 0.08;
      const targetY = Phaser.Math.Linear(this.rocket.y - this.rocketHeight * 0.45, engineY, eased);
      this.cameras.main.setZoom(zoom);
      this.cameras.main.centerOn(this.rocket.x, targetY);
      Object.assign(this.cameraState, { initialized: true, x: this.rocket.x, y: targetY, zoom });
      return;
    }

    // Keep the launch-site framing, blending into chase between 1 and 2 km.
    // Ease out of the last countdown frame even if the player delays thrust.
    const sequence = this.launchSequence;
    if (!sequence?.completed) return;
    const release = sequence.cameraRelease;
    if (state.altitude >= 2 && !release) return;

    const catchUp = Phaser.Math.Clamp(state.altitude - 1, 0, 1);
    const blend = catchUp * catchUp * (3 - 2 * catchUp);
    const chase = this.cameraState;
    const planetRadius = Math.hypot(state.position.x, state.position.y) - state.altitude;
    const launchY = -planetRadius - this.rocketHeight * 0.42;
    let targetX = Phaser.Math.Linear(0, chase.x, blend);
    let targetY = Phaser.Math.Linear(launchY, chase.y, blend);
    let zoom = Phaser.Math.Linear(padZoom * 0.92, chase.zoom, blend);

    if (release) {
      const progress = Phaser.Math.Clamp(release.elapsed / CAMERA_LAUNCH_RELEASE_MS, 0, 1);
      const eased = progress * progress * (3 - 2 * progress);
      targetX = Phaser.Math.Linear(release.x, targetX, eased);
      targetY = Phaser.Math.Linear(release.y, targetY, eased);
      zoom = Math.exp(Phaser.Math.Linear(Math.log(release.zoom), Math.log(zoom), eased));
      release.elapsed += Math.max(0, delta);
      if (progress >= 1) sequence.cameraRelease = null;
    }

    this.cameras.main.setZoom(zoom);
    this.cameras.main.centerOn(targetX, targetY);
  }

  updateLaunchCountdown(delta) {
    const sequence = this.launchSequence;
    if (!sequence?.active) return false;
    sequence.elapsed += delta;
    const remainingMs = Math.max(0, sequence.duration - sequence.elapsed);
    sequence.remainingMs = remainingMs;
    const second = Math.max(1, Math.ceil(remainingMs / 1000));
    // Below the HUD and the mission chips, whatever room they take.
    const { width, height } = this.scale;
    this.launchCountdownText?.setPosition(
      width / 2,
      Math.max(height * 0.24, (this.missionTrackerBottom || 0) + Math.min(width, height) * 0.1),
    );

    if (second !== sequence.lastSecond) {
      sequence.lastSecond = second;
      this.launchCountdownText?.setText(String(second)).setScale(1.18).setAlpha(1);
      this.tweens.add({ targets: this.launchCountdownText, scale: 1, duration: 240, ease: "Cubic.easeOut" });
    }

    if (remainingMs <= 1000 && !sequence.ignitionStarted) {
      sequence.ignitionStarted = true;
      this.launchCountdownText?.setText(tr("IGNICIÓN", "IGNITION")).setScale(0.72);
    }

    if (remainingMs <= 0) {
      sequence.active = false;
      sequence.completed = true;
      sequence.cameraRelease = { ...this.cameraState, elapsed: 0 };
      this.launchCountdownText?.setText(tr("¡YA!", "GO!"));
      this.tweens.add({
        targets: this.launchCountdownText,
        alpha: 0,
        scale: 1.35,
        duration: 520,
        ease: "Cubic.easeOut",
        onComplete: () => this.launchCountdownText?.destroy(),
      });
      this.cameraState.initialized = false;
      return false;
    }

    this.controls.engineOn = false;
    this.controls.throttle = 0;
    this.controls.steer = 0;
    return true;
  }

  update(time, delta) {
    if (this.paused || this.resultOverlayVisible) return;
    if (this.updateLaunchCountdown(delta)) {
      const state = this.simulator.update(0, this.controls);
      const prediction = this.simulator.predictPath(state);
      this.renderFlight(state, prediction, time, delta);
      this.applyLaunchCinematicCamera(state, this.launchSequence.remainingMs, delta);
      this.applyCameraRumble(state, time, delta);
      this.updateHud(state);
      return;
    }

    this.updateControls();
    const state = this.simulator.update(delta, this.controls);
    const prediction = this.simulator.predictPath(state);
    if (this.lastPhaseId !== state.phaseId) {
      this.handlePhaseTransition(state);
      this.lastPhaseId = state.phaseId;
    }
    if ((this.lastMissionPhase ?? 0) !== state.missionPhase) {
      this.lastMissionPhase = state.missionPhase;
      this.celebrateMissionPhase(state);
    }
    this.renderFlight(state, prediction, time, delta);
    this.applyLaunchCinematicCamera(state, 0, delta);
    this.applyCameraRumble(state, time, delta);
    this.updateHud(state);
    this.handleMissionEnd(state);
    this.updateAudio(state);
  }

  updateAudio(state) {
    if (!this.audio) return;
    if (state.throttle > 0) {
      this.audio.startEngine();
      this.audio.updateEngine(state.throttle, state.altitude);
    } else {
      this.audio.stopEngine();
    }
    // Continuous wind past the hull, and the roar and crackle of reentry.
    const flying = state.launched && !this.finished && !state.orbitAchieved;
    this.audio.updateAtmosphere({
      speed: flying ? state.speed : 0,
      density: state.atmosphereDensity,
      heat: flying ? state.reentryHeat || 0 : 0,
    });
    // Arcade shock-wave cue: wait until the climb is established, after the
    // speed streaks start fading in. Never trigger it on descent or after a loss.
    if (
      flying && !this.sonicBoomPlayed &&
      state.verticalVelocity > 0 &&
      state.altitude >= 20 && state.altitude < 40 &&
      state.speed >= 2
    ) {
      this.audio.playSonicBoom();
      this.showVaporCone();
      this.sonicBoomPlayed = true;
    }
  }
}

Object.assign(
  FlightScene.prototype,
  flightSceneCloudMethods,
  flightSceneEnvironmentMethods,
  flightSceneExhaustMethods,
  flightSceneLaunchSiteMethods,
  flightSceneMissionMethods,
  flightSceneOverlayMethods,
  flightSceneRuntimeMethods,
  flightSceneSpeedMethods,
  flightSceneStagingMethods,
  flightSceneZoomMethods,
  flightSceneCommsMethods,
  flightSceneIssMethods,
  flightSceneDynamicsMethods,
  flightScenePauseMethods,
);

export default FlightScene;
