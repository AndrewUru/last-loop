import { FLIGHT_WORLD } from "../systems/FlightModel.js";
import { formatDecimal } from "./theme.js";
import { tr } from "../i18n.js";

function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max);
}

// What the pilot has to do next, in one line (and a hint).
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
        body: state.engineOn ? tr("Suelta el motor hasta apuntar a la marca.", "Cut the engine until you point along the marker.") : tr("Apunta a la marca antes de encender.", "Point along the marker before you burn."),
        tone: "warning",
      };
    }
    if (goal.type === "escape") {
      return {
        title: tr("Acelera rumbo a la Luna", "Speed up toward the Moon"),
        body: tr(`Sigue la marca hasta ${formatDecimal(goal.speed)} km/s.`, `Follow the marker up to ${formatDecimal(goal.speed)} km/s.`),
        tone: "info",
      };
    }
    return {
      title: state.engineOn
        ? tr(`Hacia la órbita alta: ${goal.altitude} km`, `Toward high orbit: ${goal.altitude} km`)
        : tr(`Mantén ${thrustLabel} siguiendo la marca`, `Hold ${thrustLabel} along the marker`),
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
      body: tr("Alinea el cohete con la marca.", "Line the rocket up with the marker."),
      tone: "warning",
    };
  }
  if (state.altitude < FLIGHT_WORLD.atmosphereHeight) {
    return {
      title: tr("Bien, sigue la marca", "Good, follow the marker"),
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
