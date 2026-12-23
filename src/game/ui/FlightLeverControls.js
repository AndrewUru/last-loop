import Phaser from "phaser";
import { UI_FONT } from "./theme.js";
import { HUD_COLORS } from "./FlightRingHud.js";
import { DYNAMICS } from "../systems/FlightDynamics.js";
import { addSliced, hasConsoleArt, setSlicedSize, uiKey } from "./consoleArt.js";
import { tr } from "../i18n.js";

// Touch controls that go with the flight-ring HUD: a throttle lever under the
// right thumb (touch to thrust, slide down to ease off), steering under the
// left one and a button for whatever there is to drop.
export default class FlightLeverControls {
  constructor(scene, options = {}) {
    this.scene = scene;
    this.options = options;
    this.objects = [];
    this.buttons = [];
    this.visible = false;
    this.level = 1;
  }

  create() {
    this.leftButton = this.createButton("◀", (active) => this.options.onSteerLeft?.(active));
    this.rightButton = this.createButton("▶", (active) => this.options.onSteerRight?.(active));
    this.separateButton = this.createButton(tr("SOLTAR", "DROP"), (active) => { if (active) this.options.onSeparate?.(); });
    this.createLever();

    // Releases are matched by pointer id anywhere on screen: a finger can
    // slide off a control before lifting.
    const release = (pointer) => this.buttons.forEach((button) => {
      if (button.pointerId === pointer.id) button.setActive(false);
    });
    const move = (pointer) => {
      if (this.lever.active && this.lever.pointerId === pointer.id) this.setLevel(pointer.y);
    };
    const { input, events } = this.scene;
    input.on("pointerup", release);
    input.on("pointerupoutside", release);
    input.on("pointermove", move);
    events.once("shutdown", () => {
      input.off("pointerup", release);
      input.off("pointerupoutside", release);
      input.off("pointermove", move);
    });
    this.resize(this.scene.scale.width, this.scene.scale.height);
  }

  addText(label) {
    const text = this.scene.add
      .text(0, 0, label, { fontFamily: UI_FONT, fontSize: "20px", color: "#f3f2ed", fontStyle: "bold" })
      .setOrigin(0.5).setScrollFactor(0).setDepth(56);
    this.objects.push(text);
    return text;
  }

  bind(button, callback) {
    button.active = false;
    button.pointerId = null;
    button.setActive = (active, pointerId = null) => {
      button.pointerId = active ? pointerId : null;
      if (button.active === active) return;
      button.active = active;
      callback(active);
      button.paint?.();
    };
    button.zone.on("pointerdown", (pointer) => {
      button.setActive(true, pointer.id);
      button.onDown?.(pointer);
    });
    this.buttons.push(button);
  }

  createButton(label, callback) {
    const zone = this.scene.add.circle(0, 0, 32, 0x000000, 0.001)
      .setScrollFactor(0).setDepth(54).setInteractive(new Phaser.Geom.Circle(32, 32, 32), Phaser.Geom.Circle.Contains);
    const image = this.scene.add.image(0, 0, uiKey("hud-btn-idle")).setScrollFactor(0).setDepth(54);
    this.objects.push(zone, image);
    const button = { zone, image, text: this.addText(label), ready: false };
    button.paint = () => {
      image.setTexture(uiKey(`hud-btn-${button.active ? "pressed" : button.ready ? "ready" : "idle"}`));
      button.text.setColor(button.active ? "#102324" : "#f3f2ed");
    };
    this.bind(button, callback);
    return button;
  }

  createLever() {
    const zone = this.scene.add.zone(0, 0, 10, 10).setScrollFactor(0).setDepth(55).setInteractive();
    this.leverArt = this.scene.add.graphics().setScrollFactor(0).setDepth(54);
    this.leverTrack = hasConsoleArt(this.scene, "hud-lever") ? addSliced(this.scene, "hud-lever").setScrollFactor(0).setDepth(53) : null;
    this.knob = this.scene.add.image(0, 0, uiKey("hud-knob-idle")).setScrollFactor(0).setDepth(55);
    this.objects.push(zone, this.leverArt, this.knob);
    if (this.leverTrack) this.objects.push(this.leverTrack);
    // Beside the lever's top, where the thumb never covers it.
    this.lever = { zone, text: this.addText("").setShadow(0, 1, "#000000", 4, true, true) };
    this.lever.paint = () => this.drawLever();
    this.lever.onDown = (pointer) => this.setLevel(pointer.y);
    this.bind(this.lever, (active) => this.options.onThrust?.(active));
  }

  // The middle of the track covers the whole range, so a thumb that lands
  // near either end gets exactly full or eased power.
  setLevel(y) {
    const { bottom, height } = this.track;
    const share = Phaser.Math.Clamp(((bottom - y) / height - 0.25) / 0.45, 0, 1);
    this.level = DYNAMICS.easedThrottle + (1 - DYNAMICS.easedThrottle) * share;
    this.options.onThrottle?.(this.level);
    this.drawLever();
  }

  resize(width, height) {
    this.visible = Boolean(this.scene.sys.game.device.input.touch) || width < 760;
    const minSide = Math.min(width, height);
    const radius = Math.round(Phaser.Math.Clamp(minSide * 0.09, 32, 46));
    const margin = Math.max(16, Math.round(minSide * 0.045));
    const bottom = height - margin;
    const trackWidth = Math.round(radius * 1.7);
    const trackHeight = Math.min(height * 0.42, radius * 5);
    this.radius = radius;
    this.track = { x: width - margin - trackWidth, bottom, width: trackWidth, height: trackHeight };
    this.place(this.leftButton, margin + radius, bottom - radius);
    this.place(this.rightButton, margin + radius * 3.3, bottom - radius);
    this.place(this.separateButton, this.track.x - 14 - radius, bottom - radius);
    this.separateButton.text.setFontSize(Math.round(radius * 0.38));
    this.lever.zone.setPosition(this.track.x + trackWidth / 2, bottom - trackHeight / 2).setSize(trackWidth + 20, trackHeight + 20);
    this.lever.zone.input.hitArea.setTo(0, 0, trackWidth + 20, trackHeight + 20);
    this.objects.forEach((object) => object.setVisible(this.visible));
    this.canDrop = null;
    this.drawLever();
  }

  place(button, x, y) {
    button.zone.setPosition(x, y).setRadius(this.radius);
    button.image.setPosition(x, y).setDisplaySize(this.radius * 2.1, this.radius * 2.15);
    button.zone.input.hitArea.setTo(this.radius, this.radius, this.radius * 1.15);
    button.text.setPosition(x, y).setFontSize(Math.round(this.radius * 0.65));
  }

  drawLever() {
    if (!this.track) return;
    const { x, bottom, width, height } = this.track;
    const top = bottom - height;
    const g = this.leverArt;
    const live = this.canThrust !== false;
    const share = (this.level - DYNAMICS.easedThrottle) / (1 - DYNAMICS.easedThrottle);
    const knob = width * 1.12;
    const knobY = Phaser.Math.Linear(bottom - knob * 0.52, top + knob * 0.52, share);
    g.clear().setAlpha(live ? 1 : 0.4);
    if (this.leverTrack) {
      this.leverTrack.setScale(width / 58).setPosition(x, top).setAlpha(live ? 1 : 0.4);
      setSlicedSize(this.leverTrack, width, height);
    } else {
      g.fillStyle(HUD_COLORS.ink, 0.9).fillRoundedRect(x, top, width, height, width / 2);
    }
    if (this.lever.active) {
      const inset = width * 0.2;
      const fill = bottom - inset - knobY;
      if (fill > width - inset * 2) g.fillStyle(HUD_COLORS.orange, 0.8).fillRoundedRect(x + inset, knobY, width - inset * 2, fill, width / 2 - inset);
    }
    this.knob
      .setTexture(uiKey(this.lever.active ? "hud-knob-active" : "hud-knob-idle"))
      .setPosition(x + width / 2, knobY)
      .setDisplaySize(knob, knob * 1.03)
      .setAlpha(live ? 1 : 0.5);
    this.lever.text
      .setPosition(x + width / 2, top - 15)
      .setFontSize(this.lever.active ? 15 : 12)
      .setText(this.lever.active ? `${Math.round(this.level * 100)}%` : tr("POTENCIA", "POWER"));
  }

  update(state) {
    const canDrop = state.launched && !state.result && (state.stage < state.stageCount - 1 || (state.fairingOn && state.altitude >= DYNAMICS.fairingMinAltitude));
    if (canDrop !== this.canDrop) {
      this.canDrop = canDrop;
      this.separateButton.zone.setVisible(this.visible && canDrop);
      this.separateButton.text.setVisible(this.visible && canDrop);
      this.separateButton.image.setVisible(this.visible && canDrop);
      this.separateButton.zone.input.enabled = canDrop;
    }
    // The drop button lights up in the perfect moment, like the ring.
    const cue = state.timingCue;
    const now = Boolean(cue && cue.seconds <= DYNAMICS.perfectWindow);
    if (now !== this.separateButton.ready) {
      this.separateButton.ready = now;
      this.separateButton.paint();
    }
    if (state.rcsActive !== this.rcs) {
      this.rcs = state.rcsActive;
      this.leftButton.text.setText(this.rcs ? "▲" : "◀");
      this.rightButton.text.setText(this.rcs ? "▼" : "▶");
    }
    const canThrust = state.fuelRemaining > 0.01 && !state.result;
    if (canThrust !== this.canThrust) {
      this.canThrust = canThrust;
      this.drawLever();
    }
  }

  getObjects() {
    return this.objects;
  }
}
