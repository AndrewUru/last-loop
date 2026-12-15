import { FLIGHT_WORLD } from "../systems/FlightModel.js";
import { UI_FONT, formatDecimal } from "./theme.js";
import { tr } from "../i18n.js";
import { addSliced, hasConsoleArt, setSlicedSize } from "./consoleArt.js";

// The control strip along the bottom, for whatever the pilot is holding.
const KEY_HINTS = {
  keyboard: tr(
    "ESPACIO / W  impulso      A / D  girar      S  separar      P  pausa      RUEDA / + −  zoom      ESC  hangar",
    "SPACE / W  thrust      A / D  steer      S  stage      P  pause      WHEEL / + −  zoom      ESC  hangar",
  ),
  gamepad: tr(
    "A / RT  impulso      STICK  girar      X  separar      START  pausa      Y  reintentar      BACK  hangar",
    "A / RT  thrust      STICK  steer      X  stage      START  pause      Y  retry      BACK  hangar",
  ),
};

function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max);
}

const TONE_COLORS = {
  info: "#f3f7fb",
  success: "#8ff5c4",
  warning: "#ffd166",
  danger: "#ff9b8a",
};

const BAR_COLORS = {
  altitude: 0x68d9ff,
  speed: 0xb79bff,
  fuel: 0x73f7c0,
  done: 0x73f7c0,
  low: 0xff8d7a,
};

// One instruction, one hint and three bars: everything the pilot needs to
// decide what to do next, nothing else.
// extra.stageNames: names of the rocket's stages; extra.separateLabel: the
// key or button that drops a stage.
export function getFlightInstruction(state, thrustLabel, extra = {}) {
  if (state.orbitAchieved) {
    if (state.escaping) {
      return { title: tr("¡Rumbo a la Luna!", "Bound for the Moon!"), body: tr("La última etapa te ha sacado de la órbita.", "Your last stage has pushed you out of orbit."), tone: "success" };
    }
    return {
      title: state.finalOrbitAltitude ? tr("¡Órbita alta!", "High orbit!") : tr("¡En órbita!", "In orbit!"),
      body: tr("El cohete ya no cae: ahora gira alrededor del planeta.", "The rocket no longer falls: it's circling the planet now."),
      tone: "success",
    };
  }
  if (state.result) {
    return { title: state.phase, body: "", tone: "danger" };
  }
  if (!state.launched) {
    return {
      title: tr(`Mantén ${thrustLabel} para despegar`, `Hold ${thrustLabel} to lift off`),
      body: tr("Al soltar, el motor se apaga.", "Let go and the engine cuts out."),
      tone: "info",
    };
  }
  if (state.phaseId === "reentry") {
    const hasFuel = state.fuelRemaining > 0.01 && !state.engineLocked;
    if (state.altitude < 25 && hasFuel) {
      const tooFast = state.speed > FLIGHT_WORLD.safeLandingSpeed;
      return {
        title: tooFast ? tr("¡Frena para aterrizar!", "Brake to land!") : tr("Aterrizaje suave…", "Soft landing…"),
        body: tooFast
          ? tr(`Morro arriba y ${thrustLabel}: baja de ${formatDecimal(FLIGHT_WORLD.safeLandingSpeed, 2)} km/s.`, `Nose up and ${thrustLabel}: get below ${formatDecimal(FLIGHT_WORLD.safeLandingSpeed, 2)} km/s.`)
          : tr("Mantén el cohete vertical hasta tocar el suelo.", "Keep the rocket upright until touchdown."),
        tone: tooFast ? "danger" : "success",
      };
    }
    if (state.reentryHeat > 0.35) {
      return {
        title: tr(`¡Reentrada! Calor ${Math.round(state.reentryHeat * 100)}%`, `Re-entry! Heat ${Math.round(state.reentryHeat * 100)}%`),
        body: tr("El aire frena el cohete y lo calienta. Aguanta.", "The air is braking and heating the rocket. Hold on."),
        tone: "danger",
      };
    }
    return {
      title: tr("Reentrada", "Re-entry"),
      body: hasFuel
        ? tr(`Vuelves a la atmósfera. Prepárate para frenar con ${thrustLabel}.`, `You are back in the atmosphere. Get ready to brake with ${thrustLabel}.`)
        : tr("Vuelves a la atmósfera sin combustible.", "You are back in the atmosphere with no fuel."),
      tone: "warning",
    };
  }
  // An empty stage with another one above it: drop it, before anything else.
  if (state.separationCue) {
    const name = extra.stageNames?.[state.stage] || tr("Etapa", "Stage");
    const next = extra.stageNames?.[state.stage + 1];
    return {
      title: tr(`¡Separa la etapa!  (${extra.separateLabel || "S"})`, `Drop the stage!  (${extra.separateLabel || "S"})`),
      body: next
          ? tr(`${name} sin combustible: separa para encender ${next}.`, `${name} is out of fuel: drop it to light the ${next}.`)
          : tr(`${name} sin combustible: separa la etapa.`, `${name} is out of fuel: drop the stage.`),
      tone: "warning",
    };
  }
  // After orbit: the goal of the current phase.
  if (state.missionPhase > 0 && state.missionPhases) {
    const goal = state.missionPhases[state.missionPhase];
    const lock = Math.round(clamp(state.orbitHoldTime / FLIGHT_WORLD.orbitLockDuration, 0, 1) * 100);
    if (state.orbitWindow) {
      return goal.type === "escape"
        ? { title: tr(`Saliendo de la órbita… ${lock}%`, `Leaving orbit… ${lock}%`), body: tr("Mantén el empuje un momento más.", "Keep thrusting a moment longer."), tone: "success" }
        : { title: tr(`Fijando la órbita alta… ${lock}%`, `Locking high orbit… ${lock}%`), body: tr("Ya está: no enciendas el motor.", "That's it: keep the engine off."), tone: "success" };
    }
    const distance = goal.type === "raise" ? Math.round(goal.altitude - state.altitude) : 0;
    const dry = (state.totalFuel ?? state.fuelRemaining) <= 0.01;
    // Dry but on its way to the high orbit (outOfFuelTime only runs otherwise).
    if (goal.type === "raise" && !state.engineOn && (state.cutEngineCue || (dry && state.outOfFuelTime === 0))) {
      return {
        title: tr(`Planeando hacia ${goal.altitude} km`, `Coasting up to ${goal.altitude} km`),
        body: Math.abs(distance) > 2 ? tr(`Faltan ${Math.abs(distance)} km. El cohete frena solo al llegar.`, `${Math.abs(distance)} km to go. The rocket brakes by itself on arrival.`) : tr("Ya casi: espera sin encender.", "Almost there: wait, engine off."),
        tone: "info",
      };
    }
    if (dry) {
      return { title: tr("Sin combustible", "Out of fuel"), body: tr("No queda combustible para terminar la misión.", "There's no fuel left to finish the mission."), tone: "danger" };
    }
    if (goal.type === "raise" && state.cutEngineCue) {
      return { title: tr("¡Suelta el motor!", "Cut the engine!"), body: tr(`Ya vas hacia los ${goal.altitude} km: el cohete frena solo al llegar.`, `You're on your way to ${goal.altitude} km: the rocket brakes by itself on arrival.`), tone: "success" };
    }
    // Burning while pointing the wrong way is what empties the tank up here.
    if (!state.cutEngineCue && Math.abs(state.guidanceError) > Math.PI / 12) {
      return {
        title: state.guidanceError > 0 ? tr("Gira a la derecha  ▶", "Turn right  ▶") : tr("◀  Gira a la izquierda", "◀  Turn left"),
        body: state.engineOn ? tr("Suelta el motor hasta apuntar a la flecha.", "Cut the engine until you point along the arrow.") : tr("Apunta a la flecha antes de encender.", "Point along the arrow before you burn."),
        tone: "warning",
      };
    }
    if (goal.type === "escape") {
      return {
        title: tr("Acelera rumbo a la Luna", "Speed up toward the Moon"),
        body: tr(`Sigue la flecha hasta ${formatDecimal(goal.speed)} km/s.`, `Follow the arrow up to ${formatDecimal(goal.speed)} km/s.`),
        tone: "info",
      };
    }
    return {
      title: state.engineOn
        ? tr(`Hacia la órbita alta: ${goal.altitude} km`, `Toward high orbit: ${goal.altitude} km`)
        : tr(`Mantén ${thrustLabel} siguiendo la flecha`, `Hold ${thrustLabel} along the arrow`),
      body: distance > 0
        ? tr(`Sube ${distance} km: te avisaré para soltar el motor.`, `Climb ${distance} km: I'll tell you when to cut the engine.`)
        : tr(`Baja ${-distance} km: te avisaré para soltar el motor.`, `Drop ${-distance} km: I'll tell you when to cut the engine.`),
      tone: "info",
    };
  }
  if (state.orbitWindow) {
    const lock = Math.round(
      clamp(state.orbitHoldTime / FLIGHT_WORLD.orbitLockDuration, 0, 1) * 100,
    );
    return {
      title: tr(`Fijando órbita… ${lock}%`, `Locking orbit… ${lock}%`),
      body: tr("Mantén el vuelo casi horizontal.", "Keep the flight nearly level."),
      tone: "success",
    };
  }
  if (state.cutEngineCue) {
    return state.engineOn
      ? {
          title: tr("¡Suelta el motor!", "Cut the engine!"),
          body: tr("Ya tienes velocidad orbital: planea hasta el anillo verde.", "You have orbital speed: coast into the green ring."),
          tone: "success",
        }
      : {
          title: tr("Planeando hacia la órbita…", "Coasting into orbit…"),
          body: tr("Sin motor no gastas combustible.", "With the engine off you burn no fuel."),
          tone: "info",
        };
  }
  if (state.engineLocked) {
    const canSeparate = state.stage < (state.stageCount || 1) - 1;
    return {
      title: tr("Motor apagado", "Engine off"),
      body: canSeparate
        ? tr(`Solo un encendido por etapa: separa (${extra.separateLabel || "S"}) para encender la siguiente.`, `One burn per stage: drop it (${extra.separateLabel || "S"}) to light the next one.`)
        : tr("En esta misión solo había un encendido por etapa.", "This mission allowed only one burn per stage."),
      tone: "danger",
    };
  }
  if (state.fuelRemaining <= 0.01) {
    return {
      title: tr("Sin combustible", "Out of fuel"),
      body: tr("Ya no puedes acelerar.", "You can't speed up any more."),
      tone: "danger",
    };
  }
  if (!state.engineOn) {
    return {
      title: tr(`Mantén ${thrustLabel} para acelerar`, `Hold ${thrustLabel} to speed up`),
      body: tr("Con el motor apagado, el cohete cae.", "With the engine off, the rocket falls."),
      tone: "warning",
    };
  }

  const errorDegrees = (state.guidanceError * 180) / Math.PI;
  if (Math.abs(errorDegrees) > 7) {
    return {
      title: errorDegrees > 0 ? tr("Gira a la derecha  ▶", "Turn right  ▶") : tr("◀  Gira a la izquierda", "◀  Turn left"),
      body: tr("Alinea el cohete con la flecha.", "Line the rocket up with the arrow."),
      tone: "warning",
    };
  }
  if (state.altitude < FLIGHT_WORLD.atmosphereHeight) {
    return {
      title: tr("Bien, sigue la flecha", "Good, follow the arrow"),
      body: tr("Sal de la atmósfera mientras ganas velocidad lateral.", "Climb out of the air while you build sideways speed."),
      tone: "info",
    };
  }
  return {
    title: tr("Gana velocidad lateral", "Build sideways speed"),
    body: tr(
      `Al llegar a ${formatDecimal(FLIGHT_WORLD.orbitTargetHorizontalSpeed)} km/s podrás soltar el motor.`,
      `At ${formatDecimal(FLIGHT_WORLD.orbitTargetHorizontalSpeed)} km/s you can cut the engine.`,
    ),
    tone: "info",
  };
}

export default class FlightHud {
  constructor(scene) {
    this.scene = scene;
    this.objects = [];
    this.isCompact = false;
    this.lastText = new Map();
  }

  create() {
    const depth = 40;

    this.panel = this.scene.add.graphics().setScrollFactor(0).setDepth(depth);
    // Console artwork when it is available; otherwise the drawn panel.
    this.art = hasConsoleArt(this.scene, "panel-hud") && hasConsoleArt(this.scene, "bar-frame");
    if (this.art) {
      this.plate = addSliced(this.scene, "panel-hud").setScrollFactor(0).setDepth(depth).setAlpha(0.94);
      this.objects.push(this.plate);
    }
    this.title = this.createText(22, "#f3f7fb", true).setOrigin(0.5, 0);
    this.body = this.createText(14, "#aebdcb").setOrigin(0.5, 0);
    this.bars = {
      altitude: this.createBar(tr("ALTITUD", "ALTITUDE"), BAR_COLORS.altitude),
      speed: this.createBar(tr("LATERAL", "SIDEWAYS"), BAR_COLORS.speed),
      fuel: this.createBar(tr("COMBUSTIBLE", "FUEL"), BAR_COLORS.fuel),
    };
    this.keyHint = this.createText(14, "#cfe0f0")
      .setOrigin(0.5, 1)
      .setText(KEY_HINTS.keyboard)
      .setShadow(0, 1, "#000000", 3, true, true);

    this.objects.push(this.panel, this.title, this.body, this.keyHint);
    Object.values(this.bars).forEach((bar) => {
      this.objects.push(bar.label, bar.value, bar.graphics);
      if (bar.frame) this.objects.push(bar.frame, bar.fill);
    });

    this.resize(this.scene.scale.width, this.scene.scale.height);
  }

  createText(size, color, bold = false) {
    return this.scene.add
      .text(0, 0, "", {
        fontFamily: UI_FONT,
        fontSize: `${size}px`,
        color,
        fontStyle: bold ? "bold" : "normal",
      })
      .setScrollFactor(0)
      .setDepth(41);
  }

  createBar(label, color) {
    let frame = null;
    let fill = null;
    if (this.art) {
      frame = addSliced(this.scene, "bar-frame", { scale: 0.45 }).setScrollFactor(0).setDepth(41);
      fill = addSliced(this.scene, "bar-fill", { scale: 0.4 }).setScrollFactor(0).setDepth(41).setTint(color);
    }
    return {
      frame,
      fill,
      color,
      progress: 0,
      label: this.createText(11, "#8fa8c0", true).setText(label).setOrigin(0, 1),
      value: this.createText(12, "#f3f7fb", true).setOrigin(1, 1),
      graphics: this.scene.add.graphics().setScrollFactor(0).setDepth(41),
      x: 0,
      y: 0,
      width: 0,
    };
  }

  getObjects() {
    return this.objects;
  }

  resize(width, height) {
    this.isCompact = width < 640;
    const margin = this.isCompact ? 10 : 16;
    const panelWidth = Math.min(600, width - margin * 2);
    const panelHeight = this.isCompact ? 128 : 124;
    const panelX = (width - panelWidth) / 2;
    const panelY = margin;
    const inner = this.isCompact ? 12 : 18;
    const gap = this.isCompact ? 10 : 16;
    const barWidth = (panelWidth - inner * 2 - gap * 2) / 3;
    const barY = panelY + panelHeight - (this.isCompact ? 16 : 18);

    this.panelBounds = { x: panelX, y: panelY, width: panelWidth, height: panelHeight };
    this.panel.clear();
    if (this.plate) {
      this.plate.setPosition(panelX, panelY).setScale(this.isCompact ? 0.8 : 1);
      setSlicedSize(this.plate, panelWidth, panelHeight);
    } else {
      this.panel.fillStyle(0x0b121a, 0.78);
      this.panel.fillRoundedRect(panelX, panelY, panelWidth, panelHeight, 14);
      this.panel.lineStyle(1, 0xa8c4de, 0.22);
      this.panel.strokeRoundedRect(panelX, panelY, panelWidth, panelHeight, 14);
    }

    this.title
      .setFontSize(this.isCompact ? 17 : 22)
      .setPosition(width / 2, panelY + (this.isCompact ? 10 : 12));
    this.body
      .setFontSize(this.isCompact ? 12 : 14)
      .setPosition(width / 2, panelY + (this.isCompact ? 33 : 42))
      .setWordWrapWidth(panelWidth - inner * 2);
    this.fitTitle();

    ["altitude", "speed", "fuel"].forEach((key, index) => {
      const bar = this.bars[key];
      bar.x = panelX + inner + index * (barWidth + gap);
      bar.y = barY;
      bar.width = barWidth;
      bar.label.setPosition(bar.x, barY - 9).setFontSize(this.isCompact ? 9 : 11);
      bar.value.setPosition(bar.x + barWidth, barY - 9).setFontSize(this.isCompact ? 10 : 12);
      this.drawBar(bar);
    });

    // Shrink the hint rather than let a narrow window cut it off.
    this.keyHint.setScale(1);
    this.keyHint.setScale(Math.min(1, (width - 24) / this.keyHint.width)).setPosition(width / 2, height - 14);
    this.keyHint.setVisible(!this.scene.touchControlsUi?.visible);
  }

  drawBar(bar) {
    const height = this.isCompact ? 7 : 8;
    bar.graphics.clear();
    if (bar.frame) {
      // Recessed slot, then the lit strip inside it, tinted per bar.
      const frameHeight = height + 6;
      const top = bar.y - 2 - 3;
      bar.frame.setPosition(bar.x, top);
      setSlicedSize(bar.frame, bar.width, frameHeight);
      const inset = 3;
      const fillWidth = (bar.width - inset * 2) * bar.progress;
      const minWidth = bar.fill.minSourceSize * bar.fill.scaleX;
      bar.fill.setVisible(fillWidth >= minWidth);
      bar.fill.setTint(bar.fillColor ?? bar.color).setPosition(bar.x + inset, top + 2);
      setSlicedSize(bar.fill, fillWidth, frameHeight - 4);
      return;
    }
    bar.graphics.fillStyle(0x1d2a38, 1);
    bar.graphics.fillRoundedRect(bar.x, bar.y - 2, bar.width, height, height / 2);
    if (bar.progress > 0.005) {
      bar.graphics.fillStyle(bar.fillColor ?? bar.color, 1);
      bar.graphics.fillRoundedRect(
        bar.x,
        bar.y - 2,
        Math.max(height, bar.width * bar.progress),
        height,
        height / 2,
      );
    }
  }

  setTextIfChanged(target, key, text) {
    if (this.lastText.get(key) !== text) {
      this.lastText.set(key, text);
      target.setText(text);
      if (target === this.title) this.fitTitle();
    }
  }

  fitTitle() {
    if (!this.panelBounds) return;
    const size = this.isCompact ? 17 : 22;
    this.title.setFontSize(size);
    const available = this.panelBounds.width - (this.isCompact ? 24 : 36);
    if (this.title.width > available) {
      this.title.setFontSize(Math.max(12, Math.floor(size * available / this.title.width)));
    }
  }

  updateBar(bar, progress, text, fillColor) {
    const rounded = Math.round(clamp(progress, 0, 1) * 200) / 200;
    if (rounded !== bar.progress || fillColor !== bar.fillColor) {
      bar.progress = rounded;
      bar.fillColor = fillColor;
      this.drawBar(bar);
    }
    if (bar.value.text !== text) {
      bar.value.setText(text);
    }
  }

  // instruction: a mission's own instruction, shown instead of the usual one.
  update(state, { stats, stageNames, instruction: missionInstruction }) {
    const touch = Boolean(this.scene.touchControlsUi?.visible);
    const pad = !touch && Boolean(this.scene.registry.get("gamepad")?.isActive());
    const thrustLabel = touch ? tr("IMPULSO", "THRUST") : pad ? "A" : tr("ESPACIO", "SPACE");
    const separateLabel = touch ? tr("SEPARAR", "STAGE") : pad ? "X" : "S";
    this.setTextIfChanged(this.keyHint, "keyHint", pad ? KEY_HINTS.gamepad : KEY_HINTS.keyboard);
    // Dropping a stage outranks a mission's own hint.
    const instruction =
      (!state.separationCue && missionInstruction) || getFlightInstruction(state, thrustLabel, { stageNames, separateLabel });
    this.setTextIfChanged(this.title, "title", instruction.title);
    this.setTextIfChanged(this.body, "body", instruction.body);
    this.title.setColor(TONE_COLORS[instruction.tone]);

    // The bars aim at the current phase: the high orbit's altitude, or the
    // escape speed; the fuel bar is the burning stage's tank.
    const goal = state.missionPhases?.[state.missionPhase];
    const orbitAltitude = goal?.type === "raise" ? goal.altitude : FLIGHT_WORLD.orbitMinAltitude;
    const orbitSpeed = goal?.type === "escape" ? goal.speed : FLIGHT_WORLD.orbitTargetHorizontalSpeed;
    const lateralSpeed = Math.abs(state.horizontalVelocity);
    const capacity = state.stageCapacity ?? stats.fuel;
    const fuelShare = capacity > 0 ? clamp(state.fuelRemaining / capacity, 0, 1) : 0;
    const stageCount = state.stageCount || 1;
    const fuelLabel = stageCount > 1 ? `${tr("ETAPA", "STAGE")} ${state.stage + 1}/${stageCount}` : tr("COMBUSTIBLE", "FUEL");
    if (this.bars.fuel.label.text !== fuelLabel) {
      this.bars.fuel.label.setText(fuelLabel);
    }

    this.updateBar(
      this.bars.altitude,
      state.altitude / orbitAltitude,
      this.isCompact
        ? `${Math.round(state.altitude)} km`
        : `${Math.round(state.altitude)}/${orbitAltitude} km`,
      state.altitude >= orbitAltitude ? BAR_COLORS.done : BAR_COLORS.altitude,
    );
    this.updateBar(
      this.bars.speed,
      lateralSpeed / orbitSpeed,
      this.isCompact
        ? `${formatDecimal(lateralSpeed)} km/s`
        : `${formatDecimal(lateralSpeed)}/${formatDecimal(orbitSpeed)} km/s`,
      lateralSpeed >= orbitSpeed * FLIGHT_WORLD.orbitSpeedRatio ? BAR_COLORS.done : BAR_COLORS.speed,
    );
    this.updateBar(
      this.bars.fuel,
      fuelShare,
      `${Math.round(fuelShare * 100)}%`,
      fuelShare < 0.2 || state.separationCue ? BAR_COLORS.low : BAR_COLORS.fuel,
    );
  }
}
