import { tr } from "../i18n.js";
export const FLIGHT_PHASES = {
  PAD: "pad",
  ASCENT: "ascent",
  ORBIT_PUSH: "orbit_push",
  ORBIT: "orbit",
  RAISE: "raise",
  ESCAPE_BURN: "escape_burn",
  REENTRY: "reentry",
  CRASHED: "crashed",
  BREAKUP: "breakup",
  ESCAPED: "escaped",
  NO_FUEL: "no_fuel",
};

const PHASE_LABELS = {
  [FLIGHT_PHASES.PAD]: tr("En la plataforma", "On the pad"),
  [FLIGHT_PHASES.ASCENT]: tr("Ascenso", "Ascent"),
  [FLIGHT_PHASES.ORBIT_PUSH]: tr("Inserción orbital", "Orbit insertion"),
  [FLIGHT_PHASES.ORBIT]: tr("En órbita", "In orbit"),
  [FLIGHT_PHASES.RAISE]: tr("Hacia la órbita alta", "To high orbit"),
  [FLIGHT_PHASES.ESCAPE_BURN]: tr("Inyección lunar", "Lunar injection"),
  [FLIGHT_PHASES.REENTRY]: tr("Reentrada", "Re-entry"),
  [FLIGHT_PHASES.CRASHED]: tr("Estrellado", "Crashed"),
  [FLIGHT_PHASES.BREAKUP]: tr("Rotura en vuelo", "Break-up"),
  [FLIGHT_PHASES.ESCAPED]: tr("Perdido en el espacio", "Lost in space"),
  [FLIGHT_PHASES.NO_FUEL]: tr("Sin combustible", "Out of fuel"),
};

export function getPhaseLabel(phaseId) {
  return PHASE_LABELS[phaseId] || PHASE_LABELS[FLIGHT_PHASES.PAD];
}

export default class FlightPhaseController {
  update(state, dt, world) {
    if (state.result) {
      return state;
    }

    // Rockets that fly with air load (FlightDynamics.js) can come apart.
    if (state.hull <= 0) {
      return this.fail(
        state,
        FLIGHT_PHASES.BREAKUP,
        tr("El aire partió el cohete: ibas demasiado rápido en Max-Q. Afloja la potencia cuando suba la carga y acelera otra vez al salir.", "The air tore the rocket apart: too fast through Max-Q. Ease the throttle as the load climbs and power up again once you're through."),
      );
    }

    const altitude = state.altitude;
    const horizontalSpeed = Math.abs(state.horizontalVelocity);
    const verticalSpeed = state.verticalVelocity;

    if (state.launched && altitude <= 0 && state.time > 1) {
      const impactSpeed = Math.max(state.speed, Math.abs(verticalSpeed));
      const landingTilt = Math.abs((state.localOrientation * 180) / Math.PI + 90);

      if (
        impactSpeed > world.safeLandingSpeed ||
        horizontalSpeed > world.safeLandingHorizontalSpeed ||
        landingTilt > world.safeLandingAngle
      ) {
        return this.fail(
          state,
          FLIGHT_PHASES.CRASHED,
          state.peakAltitude >= world.reentryMinPeak
            ? tr("La reentrada fue demasiado rápida. Enciende el motor apuntando hacia arriba para frenar antes del suelo.", "Re-entry was too fast. Fire the engine pointing up to brake before the ground.")
            : tr("El cohete cayó antes de entrar en órbita. Sigue la marca: sube recto y luego gira hacia la derecha.", "The rocket fell before reaching orbit. Follow the marker: climb straight, then turn right."),
        );
      }

      Object.assign(state, {
        altitude: 0,
        downrange: 0,
        horizontalVelocity: 0,
        verticalVelocity: 0,
        localOrientation: -Math.PI / 2,
        angularVelocity: 0,
        launched: false,
        insertionStarted: false,
        orbitHoldTime: 0,
        peakAltitude: 0,
        reentryHeat: 0,
      });
      return this.setPhase(state, FLIGHT_PHASES.PAD);
    }

    state.pathAngle =
      (Math.atan2(Math.abs(verticalSpeed), Math.max(horizontalSpeed, 0.001)) * 180) / Math.PI;
    const phases = state.missionPhases || [{ type: "orbit" }];
    const goal = phases[state.missionPhase] || phases[0];
    const lastPhase = state.missionPhase >= phases.length - 1;

    // orbitWindow: the current phase's goal is met right now; holding it for
    // a moment locks the phase. cutEngineCue: the engine can rest.
    if (goal.type === "orbit") {
      state.orbitWindow =
        altitude >= world.orbitMinAltitude &&
        altitude < world.earthEscapeAltitude - 40 &&
        horizontalSpeed >= world.orbitTargetHorizontalSpeed * world.orbitSpeedRatio &&
        state.pathAngle <= world.orbitMaxPathAngle;
      // Enough orbital speed and a shallow path that coasts into the orbit
      // band: the pilot can let go of the engine and glide the rest of the way.
      // With FlightDynamics.js the last stage has to do it, so that every flight
      // gets its staging and its fairing.
      state.cutEngineCue =
        (!state.dynamics || state.stage >= state.stageCount - 1) &&
        horizontalSpeed >= world.orbitTargetHorizontalSpeed &&
        state.pathAngle <= world.orbitMaxPathAngle &&
        (altitude >= world.orbitMinAltitude || verticalSpeed > 0);
    } else if (goal.type === "raise") {
      state.orbitWindow =
        Math.abs(altitude - goal.altitude) <= world.raiseTolerance &&
        Math.abs(verticalSpeed) <= world.raiseMaxClimb &&
        horizontalSpeed >= world.orbitTargetHorizontalSpeed * world.orbitSpeedRatio;
      state.cutEngineCue = state.phaseCoast;
    } else {
      state.orbitWindow = horizontalSpeed >= goal.speed;
      state.cutEngineCue = state.phaseCoast;
    }

    state.orbitHoldTime = state.orbitWindow
      ? state.orbitHoldTime + dt
      : Math.max(0, state.orbitHoldTime - dt * 2);

    if (state.orbitHoldTime >= world.orbitLockDuration) {
      if (!lastPhase) {
        // On to the next phase of the mission.
        state.missionPhase += 1;
        state.orbitHoldTime = 0;
        state.outOfFuelTime = 0;
        state.phaseAdvancedAt = state.time;
        return this.setPhase(state, this.getFlightPhaseFor(phases[state.missionPhase]));
      }
      return this.succeed(state, goal);
    }

    if (altitude >= world.earthEscapeAltitude) {
      if (goal.type === "escape") {
        return this.succeed(state, goal);
      }
      return this.fail(
        state,
        FLIGHT_PHASES.ESCAPED,
        tr("Subiste demasiado y el cohete se perdió en el espacio. Gira antes para ganar velocidad lateral en vez de altura.", "You climbed too high and drifted off into space. Turn earlier to gain sideways speed instead of height."),
      );
    }

    // Out of fuel means every attached stage is dry; an empty stage with a
    // full one above it only needs separating.
    const fuelLeft = state.totalFuel ?? state.fuelRemaining;
    if (state.launched && fuelLeft <= 0.01 && !state.orbitWindow && !this.isCoastingIn(state, goal, world)) {
      state.outOfFuelTime += dt;
      const inOrbit = state.missionPhase > 0;
      if (state.outOfFuelTime > world.outOfFuelGraceTime && (inOrbit || verticalSpeed < 0)) {
        return this.fail(
          state,
          FLIGHT_PHASES.NO_FUEL,
          inOrbit
            ? tr("Te quedaste sin combustible antes de terminar la misión. Separa las etapas a tiempo y no gastes de más.", "You ran out of fuel before finishing the mission. Drop stages on time and don't overspend.")
            : tr("Se acabó el combustible antes de alcanzar la velocidad orbital. Separa cada etapa en cuanto se vacíe.", "Fuel ran out before orbital speed. Drop each stage as soon as it's empty."),
        );
      }
    } else {
      state.outOfFuelTime = 0;
    }

    if (state.time >= world.missionTimeout) {
      return this.fail(state, FLIGHT_PHASES.NO_FUEL, tr("Se acabó el tiempo de la misión.", "Mission time ran out."));
    }

    if (!state.launched) {
      return this.setPhase(state, FLIGHT_PHASES.PAD);
    }

    if (
      altitude < world.atmosphereHeight &&
      verticalSpeed < 0 &&
      state.peakAltitude >= world.reentryMinPeak
    ) {
      return this.setPhase(state, FLIGHT_PHASES.REENTRY);
    }

    if (state.missionPhase > 0) {
      return this.setPhase(state, this.getFlightPhaseFor(goal));
    }

    return this.setPhase(
      state,
      altitude < world.atmosphereHeight && !state.insertionStarted
        ? FLIGHT_PHASES.ASCENT
        : FLIGHT_PHASES.ORBIT_PUSH,
    );
  }

  // Heading for the high orbit at a good pace needs no more fuel: the thrusters
  // take care of the arrival.
  isCoastingIn(state, goal, world) {
    if (goal.type !== "raise") return false;
    if (Math.abs(state.horizontalVelocity) < world.orbitTargetHorizontalSpeed * world.orbitSpeedRatio) return false;
    const distance = goal.altitude - state.altitude;
    return Math.abs(distance) <= world.raiseCapture || state.verticalVelocity * Math.sign(distance) > 0.15;
  }

  getFlightPhaseFor(goal) {
    return goal.type === "raise" ? FLIGHT_PHASES.RAISE : goal.type === "escape" ? FLIGHT_PHASES.ESCAPE_BURN : FLIGHT_PHASES.ORBIT_PUSH;
  }

  succeed(state, goal) {
    state.orbitAchieved = true;
    state.result = "success";
    if (goal.type === "raise") {
      state.finalOrbitAltitude = goal.altitude;
      state.reason = tr(`¡Órbita alta alcanzada a ${goal.altitude} km! Misión completada.`, `High orbit reached at ${goal.altitude} km! Mission complete.`);
    } else if (goal.type === "escape") {
      state.escaping = true;
      state.reason = tr("¡Rumbo a la Luna! La última etapa te ha lanzado fuera de la órbita.", "Bound for the Moon! Your last stage has flung you out of orbit.");
    } else {
      state.reason = tr("¡Órbita estable! El cohete ya no cae: gira alrededor del planeta.", "Stable orbit! The rocket no longer falls: it's circling the planet.");
    }
    return this.setPhase(state, FLIGHT_PHASES.ORBIT);
  }

  setPhase(state, phaseId) {
    state.phaseId = phaseId;
    state.phase = getPhaseLabel(phaseId);
    return state;
  }

  fail(state, phaseId, reason) {
    state.result = "failure";
    state.failure = phaseId;
    state.reason = reason;
    return this.setPhase(state, phaseId);
  }
}
