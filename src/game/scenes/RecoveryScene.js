import Phaser from "phaser";
import { ART } from "../data/art.js";
import { ROCKETS_BY_ID, getRocketTextureKey } from "../data/rockets.js";
import { transitionTo, sparkles } from "../fx/Fx.js";
import { trackScreen } from "../systems/Analytics.js";
import {
  RECOVERY, createRecoveryState, getAirDensity, getLandingStart, getRecovery, predictImpact, stepRecovery,
} from "../systems/Recovery.js";
import { addPlate } from "../ui/consoleArt.js";
import FlightLeverControls from "../ui/FlightLeverControls.js";
import RecoveryHud from "../ui/RecoveryHud.js";
import { HUD_COLORS } from "../ui/FlightRingHud.js";
import { addText } from "../ui/theme.js";
import { getBoosterFrame } from "../ui/boosterArt.js";
import { tr } from "../i18n.js";

// The first stage on its way home, from separation to the last 600 metres.
// The rules are in systems/Recovery.js; LandingScene flies the rest.
// The rocket stays near the middle of the screen and the world moves past it.

const STEP = 1 / 60;
const EASED = 0.55;
const MAP_HEIGHT = 92;
const HULL_STEPS = [0.75, 0.5, 0.25];
const lerp = Phaser.Math.Linear;

const mix = (from, to, share) => {
  const a = Phaser.Display.Color.IntegerToColor(from);
  const b = Phaser.Display.Color.IntegerToColor(to);
  const { r, g, b: blue } = Phaser.Display.Color.Interpolate.ColorWithColor(a, b, 100, Phaser.Math.Clamp(share, 0, 1) * 100);
  return Phaser.Display.Color.GetColor(r, g, blue);
};

export default class RecoveryScene extends Phaser.Scene {
  constructor() {
    super({ key: "RecoveryScene" });
  }

  // staging: how the separation went on the way up (FlightDynamics.js).
  init({ rocketId, staging = null } = {}) {
    this.recovery = getRecovery(rocketId) || getRecovery("falcon-9");
    this.staging = staging;
  }

  create() {
    this.audio = this.registry.get("audio");
    this.rocketDef = ROCKETS_BY_ID[this.recovery.rocketId];
    this.state = createRecoveryState(this.recovery, { staging: this.staging });
    this.finished = false;
    this.accumulator = 0;
    this.touch = { left: false, right: false, thrust: false, throttle: 1 };
    this.throttleLevel = 1;
    this.puffs = [];
    this.streaks = Array.from({ length: 26 }, () => ({ x: Math.random(), y: Math.random(), size: 0.4 + Math.random() }));
    this.stars = Array.from({ length: 90 }, () => ({ x: Math.random(), y: Math.random(), r: 0.5 + Math.random() * 1.3 }));
    this.piecesShed = 0;
    this.lastPhase = "return";

    this.sky = this.add.graphics().setDepth(0);
    this.earth = this.add.image(0, 0, ART.earth.key).setDepth(1);
    const cloudKeys = [ART.cloudCumulus.key, ART.cloudCumulus2.key, ART.cloudStratus.key];
    this.clouds = Array.from({ length: 6 }, (_, index) => ({
      image: this.add.image(0, 0, cloudKeys[index % 3]).setDepth(index % 2 ? 3 : 9).setVisible(false),
      x: Math.random(), y: index / 6, near: index % 2 ? 0.7 : 1.4,
    }));
    this.air = this.add.graphics().setDepth(4);
    this.smoke = this.add.graphics().setDepth(5);
    this.createCraft();
    this.map = this.add.graphics().setDepth(42);
    this.mapPlate = addPlate(this);
    this.mapPlate.object.setDepth(41);
    this.mapLabel = addText(this, 0, 0, "", { size: 11, bold: true, color: "#b9c8c0" }).setDepth(43);

    this.hud = new RecoveryHud(this);
    this.hud.create();
    this.controls = new FlightLeverControls(this, {
      onSteerLeft: (active) => { this.touch.left = active; },
      onSteerRight: (active) => { this.touch.right = active; },
      onThrust: (active) => { this.touch.thrust = active; },
      onThrottle: (level) => { this.touch.throttle = level; },
    });
    this.controls.create();
    this.touchControlsUi = this.controls;
    this.keys = this.input.keyboard.addKeys("SPACE,W,UP,A,D,LEFT,RIGHT,DOWN,SHIFT,ESC,ENTER,R");
    this.banner = addText(this, 0, 0, "", { size: 26, bold: true, align: "center" })
      .setOrigin(0.5, 0).setDepth(45).setStroke("#102324", 6);
    this.showBanner(tr("El propulsor vuelve a casa", "The booster is coming home"));

    this.scale.on("resize", this.layout, this);
    this.events.once("shutdown", () => {
      this.scale.off("resize", this.layout, this);
      this.audio?.stopFlightSounds?.();
    });
    this.layout();
    trackScreen(`/vuelta/${this.recovery.rocketId}`);
  }

  // ---------- craft ----------

  createCraft() {
    const { texture, frame, aspect } = getBoosterFrame(this, this.rocketDef, this.recovery.art);
    this.boosterAspect = aspect;
    const build = (depth) => {
      const glow = this.add.graphics();
      const flame = this.add.graphics();
      const fins = this.add.graphics();
      const image = this.add.image(0, 0, texture, frame).setOrigin(0.5, 1);
      return { container: this.add.container(0, 0, [glow, flame, fins, image]).setDepth(depth), glow, flame, fins, image };
    };
    this.twin = this.recovery.twin ? build(6) : null;
    this.craft = build(8);
    // The names FlightRingHud looks for.
    this.rocket = this.craft.container;
    this.rocketHeight = 100;

    // What it has just let go of, on its way to orbit.
    const key = getRocketTextureKey(this.rocketDef);
    const source = this.textures.getFrame(key);
    const cut = this.recovery.art[1];
    this.upper = this.add.image(0, 0, key).setDepth(7).setOrigin(0.5, cut).setCrop(0, 0, source.width, source.height * cut);
    this.upperFlame = this.add.graphics().setDepth(6.5);
  }

  getVisualOrientation() {
    return this.state.angle - Math.PI / 2;
  }

  layout() {
    const { width, height } = this.scale;
    this.hud.resize(width, height);
    this.controls.resize(width, height);
    const touch = this.controls.visible;
    const short = height < 480;
    this.centerX = width / 2;
    this.rocketHeight = Math.min(height * (short ? 0.3 : 0.24), 190);
    const mapWidth = Math.min(short ? 300 : 420, width - 20);
    this.mapBox = {
      x: (width - mapWidth) / 2,
      y: height - (touch && !short ? 240 + MAP_HEIGHT : MAP_HEIGHT + (touch ? 12 : 44)),
      width: mapWidth, height: MAP_HEIGHT,
    };
    const top = this.hud.panelBounds.y + this.hud.panelBounds.height;
    this.centerY = top + (this.mapBox.y - top) * (short ? 0.52 : 0.55);
    this.banner.setPosition(width / 2, top + 14).setWordWrapWidth(width - 30).setFontSize(width < 640 ? 20 : 26);
    this.panel?.place();
  }

  showBanner(text, color = "#f3f2ed") {
    this.tweens.killTweensOf(this.banner);
    this.banner.setText(text).setColor(color).setAlpha(1);
    this.tweens.add({ targets: this.banner, alpha: 0, delay: 1700, duration: 500 });
  }

  // ---------- loop ----------

  update(time, delta) {
    const { keys, state } = this;
    const pressed = Phaser.Input.Keyboard.JustDown;
    if (pressed(keys.ESC)) this.toHangar();
    if (this.finished && this.panel && (pressed(keys.ENTER) || pressed(keys.R))) this.retry();
    const dt = Math.min(delta / 1000, 0.1);
    if (!this.finished) this.fly(dt);

    this.updatePuffs(dt);
    this.drawWorld(dt);
    this.drawCraft(time);
    this.drawMap();
    this.hud.update(state);
    this.controls.update(state);
    this.updateAudio();
  }

  fly(dt) {
    const { keys, state, touch } = this;
    const left = keys.A.isDown || keys.LEFT.isDown || touch.left;
    const right = keys.D.isDown || keys.RIGHT.isDown || touch.right;
    const thrust = keys.SPACE.isDown || keys.W.isDown || keys.UP.isDown || touch.thrust;
    const pad = this.registry.get("gamepad")?.getThrottle() ?? 1;
    const target = keys.SHIFT.isDown || keys.DOWN.isDown ? EASED : Math.max(EASED, Math.min(touch.throttle, pad));
    this.throttleLevel += (target - this.throttleLevel) * (1 - Math.exp(-dt / 0.11));
    this.steering = Number(right) - Number(left);
    this.accumulator += dt;
    while (this.accumulator >= STEP && !state.result) {
      stepRecovery(state, STEP, { throttle: thrust ? this.throttleLevel : 0, steer: this.steering });
      this.accumulator -= STEP;
    }
    if (state.phase !== this.lastPhase) {
      this.lastPhase = state.phase;
      this.showBanner(tr("Reentrada", "Re-entry"), "#ffe0a8");
    }
    if (state.hull < HULL_STEPS[this.piecesShed]) {
      this.piecesShed += 1;
      this.cameras.main.shake(220, 0.007);
      this.audio?.playStageSeparation?.();
      sparkles(this, this.centerX, this.centerY, { count: 18, colors: [0xffffff, 0xffc857, 0xe85b33], speed: 190, scale: 0.5, depth: 20 });
    }
    if (state.result) this.finish();
  }

  finish() {
    const { state } = this;
    this.finished = true;
    this.touch.thrust = false;
    trackScreen(`/vuelta/${this.recovery.rocketId}/${state.result === "handover" ? "llega" : "perdido"}`);
    if (state.result === "handover") {
      transitionTo(this, "LandingScene", {
        recovery: { rocketId: this.recovery.rocketId, staging: this.staging, level: getLandingStart(this.recovery, state) },
      });
      return;
    }
    if (state.hull <= 0) {
      this.craft.container.setVisible(false);
      this.twin?.container.setVisible(false);
      this.cameras.main.shake(500, 0.014);
      this.audio?.playExplosion?.();
      sparkles(this, this.centerX, this.centerY, { count: 70, colors: [0xffffff, 0xffc857, 0xe85b33, 0x5b6468], speed: 330, scale: 0.9, depth: 20 });
    }
    this.time.delayedCall(900, () => this.showPanel());
  }

  retry() {
    if (this.leaving) return;
    this.leaving = true;
    this.scene.restart({ rocketId: this.recovery.rocketId, staging: this.staging });
  }

  toHangar() {
    transitionTo(this, "HangarScene", { rocketId: this.recovery.rocketId });
  }

  // Only when the booster is lost: what happened, and another go.
  showPanel() {
    this.leaving = false;
    const plate = addPlate(this);
    plate.object.setDepth(60);
    const title = addText(this, 0, 0, tr("Propulsor perdido", "Booster lost"), { size: 22, bold: true, color: "#ff9a7d" }).setOrigin(0.5, 0).setDepth(62);
    const reason = addText(this, 0, 0, this.state.reason, { size: 15, align: "center", lineSpacing: 5 }).setOrigin(0.5, 0).setDepth(62);
    const button = (label, color, textColor, action) => {
      const box = this.add.rectangle(0, 0, 150, 44, color).setDepth(61).setStrokeStyle(1, HUD_COLORS.paper, 0.6).setInteractive({ useHandCursor: true });
      const text = addText(this, 0, 0, label, { size: 14, bold: true, color: textColor }).setOrigin(0.5).setDepth(62);
      box.on("pointerdown", () => { this.audio?.playClick?.(); action(); });
      return (x, y) => { box.setPosition(x, y); text.setPosition(x, y); };
    };
    const again = button(tr("Reintentar", "Try again"), HUD_COLORS.orange, "#ffffff", () => this.retry());
    const hangar = button(tr("Hangar", "Hangar"), HUD_COLORS.ink, "#f3f2ed", () => this.toHangar());
    this.panel = {
      place: () => {
        const { width, height } = this.scale;
        const w = Math.min(width - 24, 420);
        reason.setWordWrapWidth(w - 44);
        const h = 150 + reason.height;
        const x = (width - w) / 2;
        const y = Math.max(70, (height - h) / 2 - 30);
        plate.set(x, y, w, h);
        title.setPosition(width / 2, y + 20);
        reason.setPosition(width / 2, y + 58);
        again(width / 2 - 82, y + h - 38);
        hangar(width / 2 + 82, y + h - 38);
      },
    };
    this.panel.place();
  }

  updateAudio() {
    const { audio, state } = this;
    if (!audio) return;
    if (!this.finished && state.throttle > 0) {
      audio.startEngine?.();
      audio.updateEngine?.(state.throttle, 0);
    } else {
      audio.stopEngine?.();
    }
    audio.updateAtmosphere?.({
      speed: this.finished ? 0 : Math.hypot(state.vx, state.vy), density: getAirDensity(state.altitude), heat: Math.min(1, state.heat),
    });
  }

  // ---------- drawing ----------

  drawWorld(dt) {
    const { width, height } = this.scale;
    const { state } = this;
    const day = Phaser.Math.Clamp(1 - (state.altitude - 6) / 34, 0, 1);
    const night = this.recovery.level.sky === "night";
    const dusk = this.recovery.level.sky === "dusk";
    const low = night ? [0x0b1a34, 0x24476e] : dusk ? [0x26376b, 0xe39a72] : [0x2f86e4, 0x9fd6f8];
    this.sky.clear();
    const top = mix(0x04070f, low[0], day);
    const bottom = mix(0x0a1c36, low[1], day);
    this.sky.fillGradientStyle(top, top, bottom, bottom, 1).fillRect(0, 0, width, height);
    const starlight = night ? 1 - day * 0.4 : 1 - day * 1.6;
    if (starlight > 0) {
      this.stars.forEach((star) => this.sky.fillStyle(0xffffff, starlight * 0.75).fillCircle(star.x * width, star.y * height, star.r));
    }

    // The planet swells and flattens as the booster falls towards it.
    const fall = Phaser.Math.Clamp(1 - state.altitude / 58, 0, 1);
    const size = Math.max(width, height) * lerp(2.6, 7, fall ** 1.5);
    const alpha = Phaser.Math.Clamp((state.altitude - 9) / 16, 0, 1);
    this.earth.setVisible(alpha > 0).setAlpha(alpha).setTint(night ? 0x8fa3c4 : 0xffffff)
      .setDisplaySize(size, size).setPosition(width / 2 - state.x * 3, height * lerp(0.74, 0.6, fall) + size / 2);

    const speed = Math.hypot(state.vx, state.vy);
    const cloudiness = Phaser.Math.Clamp((16 - state.altitude) / 5, 0, 1);
    this.clouds.forEach((cloud) => {
      cloud.y -= dt * speed * 0.32 * cloud.near;
      if (cloud.y < -0.35) {
        cloud.y += 1.7;
        cloud.x = Math.random();
      }
      cloud.image.setVisible(cloudiness > 0).setAlpha(cloudiness * (cloud.near > 1 ? 0.55 : 0.9))
        .setTint(night ? 0x5a6f92 : dusk ? 0xe9c3b4 : 0xffffff)
        .setPosition(cloud.x * width, cloud.y * height)
        .setScale((width < 640 ? 0.5 : 0.8) * cloud.near);
    });

    // Air rushing past, against the direction of flight.
    this.air.clear();
    const density = getAirDensity(state.altitude);
    const rush = Math.min(1, density * speed * 0.9);
    const away = { x: -state.vx / (speed || 1), y: state.vy / (speed || 1) };
    this.streaks.forEach((streak) => {
      streak.x = (streak.x + away.x * dt * speed * 0.35 * streak.size + 1) % 1;
      streak.y = (streak.y + away.y * dt * speed * 0.35 * streak.size + 1) % 1;
      if (rush < 0.03) return;
      const length = 26 + 90 * rush * streak.size;
      this.air.lineStyle(1.5, 0xffffff, 0.1 + 0.3 * rush);
      this.air.lineBetween(streak.x * width, streak.y * height, streak.x * width + away.x * length, streak.y * height + away.y * length);
    });
  }

  drawCraft(time) {
    const { state, craft, twin, rocketHeight: size } = this;
    const { width } = this.scale;
    // The container turns around the booster's middle.
    const place = (parts, x, y, angle, scale) => {
      const half = (size * scale) / 2;
      parts.container.setPosition(x - Math.sin(angle) * half, y + Math.cos(angle) * half).setRotation(angle).setScale(scale);
      parts.image.setDisplaySize(size * this.boosterAspect, size).setTint(mix(0xffffff, 0xb0705a, 1 - state.hull));
      this.drawFlame(parts, time);
      this.drawFins(parts);
      this.drawHeat(parts, time, angle);
    };
    place(craft, this.centerX, this.centerY, state.angle, 1);
    if (twin) place(twin, this.centerX + Math.min(width * 0.33, 260), this.centerY - size * 0.28, -state.angle, 0.55);

    // The rest of the rocket, off to orbit.
    const age = state.time;
    this.upper.setVisible(age < 5);
    this.upperFlame.clear();
    if (age >= 5) return;
    const angle = 0.5 + age * 0.05;
    const span = 1 - this.recovery.art[1];
    const full = size / span;
    const away = size * 0.62 + age * age * size * 0.28 + age * size * 0.2;
    const x = this.centerX + Math.sin(angle) * away;
    const y = this.centerY - Math.cos(angle) * away;
    this.upper.setPosition(x, y).setRotation(angle).setScale(full / this.upper.height).setAlpha(Math.min(1, 5 - age));
    if (age > 0.7) {
      const length = size * (0.5 + Math.random() * 0.12);
      const point = (along, across) => ({ x: x - Math.sin(angle) * along + Math.cos(angle) * across, y: y + Math.cos(angle) * along + Math.sin(angle) * across });
      const wide = size * 0.035;
      this.upperFlame.fillStyle(0x9cc8ff, 0.6 * Math.min(1, 5 - age)).fillPoints([point(0, -wide), point(0, wide), point(length, 0)], true);
    }
  }

  drawFlame({ flame }, time) {
    flame.clear();
    const { throttle, altitude } = this.state;
    if (this.finished || throttle <= 0) return;
    const size = this.rocketHeight;
    // Thin air lets the plume spread.
    const spread = 1 + Phaser.Math.Clamp((altitude - 10) / 40, 0, 1) * 1.4;
    const length = size * (0.55 + 0.35 * throttle) * (0.92 + Math.random() * 0.16);
    const half = size * this.boosterAspect * 0.3;
    const plume = (reach, wide, color, alpha) => flame.fillStyle(color, alpha).fillPoints([
      { x: -half, y: 0 }, { x: half, y: 0 }, { x: half * wide, y: length * reach * 0.55 }, { x: 0, y: length * reach }, { x: -half * wide, y: length * reach * 0.55 },
    ], true);
    plume(1.15, 1.9 * spread, 0xff7a2a, 0.28);
    plume(0.95, 1.1 * spread, 0xffa443, 0.6);
    plume(0.6, 0.7, 0xfff4dc, 1);
    if (Math.sin(time * 0.05) > 0.4) this.puff(0xd9cfc2, 0.5);
  }

  // Grid fins fold out once it starts to fall.
  drawFins({ fins }) {
    fins.clear();
    const open = Phaser.Math.Clamp((this.state.time - 4) / 1.5, 0, 1);
    if (!open) return;
    const size = this.rocketHeight;
    const edge = size * this.boosterAspect * 0.42;
    const reach = size * 0.085 * open;
    [-1, 1].forEach((side) => {
      const x = side > 0 ? edge : -edge - reach;
      fins.fillStyle(0x39444a, 1).fillRect(x, -size * 0.93, reach, size * 0.04);
      fins.lineStyle(1, 0xaab6bb, 0.9).strokeRect(x, -size * 0.93, reach, size * 0.04);
    });
  }

  // Glowing air piles up in front of whatever falls first.
  drawHeat({ glow }, time, angle) {
    glow.clear();
    const heat = Phaser.Math.Clamp((this.state.heat - 0.35) / 0.8, 0, 1);
    if (this.finished || heat <= 0) return;
    const size = this.rocketHeight;
    const pulse = 1 + 0.06 * Math.sin(time * 0.04);
    const lean = Math.sin(-angle) * size * 0.08;
    const wide = size * this.boosterAspect;
    [[1.9, 0.12, 0xe85b33], [1.35, 0.2, 0xff8a3d], [0.85, 0.4, 0xffd9a0]].forEach(([scale, alpha, color], index) => {
      glow.fillStyle(color, alpha * heat).fillEllipse(lean, -size * (0.1 - index * 0.04), wide * 2.4 * scale * pulse, size * 0.42 * scale * pulse);
    });
    // Trails torn back along the body.
    for (let index = 0; index < 6; index += 1) {
      const side = index % 2 ? 1 : -1;
      const reach = size * (0.4 + Math.random() * 0.75) * heat;
      const x = side * wide * (0.55 + Math.random() * 0.5);
      glow.lineStyle(2, index % 3 ? 0xff8a3d : 0xffe2b0, 0.75 * heat).lineBetween(x, 0, x * 1.15, -reach);
    }
  }

  puff(color, alpha, x = null, y = null, vx = 0, vy = 0) {
    if (this.puffs.length > 60) return;
    const { angle } = this.state;
    const size = this.rocketHeight;
    this.puffs.push({
      x: x ?? this.centerX - Math.sin(angle) * size * 1.2, y: y ?? this.centerY + Math.cos(angle) * size * 1.2,
      vx: vx - Math.sin(angle) * (x === null ? 60 : 0), vy: vy + Math.cos(angle) * (x === null ? 60 : 0),
      life: 1, color, alpha, size: size * (x === null ? 0.07 : 0.03),
    });
  }

  updatePuffs(dt) {
    const { state } = this;
    // Cold gas from the top of the booster turns it in space.
    if (!this.finished && this.steering && state.phase === "return") {
      const size = this.rocketHeight;
      const side = -this.steering;
      const top = { x: this.centerX + Math.sin(state.angle) * size * 0.45, y: this.centerY - Math.cos(state.angle) * size * 0.45 };
      this.puff(0xffffff, 0.8, top.x, top.y, Math.cos(state.angle) * side * 130, Math.sin(state.angle) * side * 130);
    }
    const rise = Math.max(0, -state.vy) * getAirDensity(state.altitude) * 160;
    this.smoke.clear();
    this.puffs = this.puffs.filter((puff) => {
      puff.life -= dt * 1.7;
      if (puff.life <= 0) return false;
      puff.x += puff.vx * dt;
      puff.y += (puff.vy - rise) * dt;
      puff.size += dt * this.rocketHeight * 0.2;
      this.smoke.fillStyle(puff.color, puff.alpha * puff.life).fillCircle(puff.x, puff.y, puff.size);
      return true;
    });
  }

  // Side view of the fall: the path ahead, where it ends and where it should.
  drawMap() {
    const { map, state } = this;
    const { x, y, width, height } = this.mapBox;
    this.mapPlate.set(x, y, width, height);
    map.clear();
    const shown = !this.finished;
    this.mapPlate.object.setVisible(shown);
    this.mapLabel.setVisible(shown);
    if (!shown) return;
    const course = Math.abs(state.impactX) <= RECOVERY.onCourse;
    const color = course ? HUD_COLORS.green : HUD_COLORS.orange;
    const range = Math.max(8, Math.abs(state.x), Math.abs(state.impactX)) * 1.15;
    this.mapRange = lerp(this.mapRange || range, range, 0.08);
    const ground = y + height - 18;
    const ceiling = Math.max(12, state.altitude * 1.15);
    this.mapCeiling = lerp(this.mapCeiling || ceiling, ceiling, 0.08);
    const at = (km, altitude) => ({
      x: Phaser.Math.Clamp(x + width / 2 + (km / this.mapRange) * (width / 2 - 20), x + 12, x + width - 12),
      y: Math.max(y + 24, ground - (altitude / this.mapCeiling) * (height - 44)),
    });

    map.lineStyle(2, HUD_COLORS.paper, 0.45).lineBetween(x + 14, ground, x + width - 14, ground);
    const pad = at(0, 0);
    map.fillStyle(HUD_COLORS.paper, 1).fillRect(pad.x - 13, ground - 3, 26, 5);
    map.lineStyle(1, HUD_COLORS.paper, 0.4).lineBetween(pad.x, ground - 4, pad.x, y + 26);

    // The path if nothing changes, as dots.
    let step = 0;
    predictImpact(state.x, state.altitude, state.vx, state.vy, (body) => {
      step += 1;
      if (step % 10 || body.altitude <= 0) return;
      const point = at(body.x, body.altitude);
      map.fillStyle(color, 0.75).fillCircle(point.x, point.y, 1.6);
    });
    const impact = at(state.impactX, 0);
    map.fillStyle(color, 1).fillTriangle(impact.x, ground - 3, impact.x - 7, ground - 15, impact.x + 7, ground - 15);
    const here = at(state.x, state.altitude);
    map.fillStyle(HUD_COLORS.paper, 1).fillCircle(here.x, here.y, 4);
    const label = course
      ? tr("CAÍDA SOBRE EL OBJETIVO", "FALLING ON TARGET")
      : tr(`CAÍDA A ${Math.round(Math.abs(state.impactX))} KM DEL OBJETIVO`, `FALLING ${Math.round(Math.abs(state.impactX))} KM OFF TARGET`);
    if (this.mapLabel.text !== label) this.mapLabel.setText(label);
    this.mapLabel.setPosition(x + 14, y + 8).setColor(course ? "#73f7c0" : "#ffb09a");
  }
}
