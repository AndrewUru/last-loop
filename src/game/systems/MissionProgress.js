import { evaluateChallenge, formatSpeed, MAX_Q_TOLERANCE } from "../data/rockets.js";

// These summaries describe the current attempt, independently of saved stars.
export function getMissionPhaseChip(state) {
  const phases = state.missionPhases || [{ type: "orbit" }];
  const index = Math.min(state.missionPhase || 0, phases.length - 1);
  const goal = phases[index];
  const prefix = `Fase ${index + 1}/${phases.length}`;
  if (state.result === "success") return [`${prefix} · completada ✓`, "good"];
  const objective = goal.type === "raise" ? `Sube a ${goal.altitude} km`
    : goal.type === "escape" ? `Luna · ${formatSpeed(goal.speed)}` : "Alcanza la órbita";
  return [`${prefix} · ${objective}`, state.result ? "bad" : "info"];
}

export function getMissionStarChip(challenge, state, counters, fuelPercent) {
  if (state.result) {
    const outcome = evaluateChallenge(challenge, {
      ...counters, success: state.result === "success", time: state.time, fuelPercent,
    });
    return outcome.completed ? ["★ Estrella conseguida", "good"] : ["★ Pendiente · reintenta", "bad"];
  }

  // Only irreversible violations close the star during flight. Uncollected
  // targets stay pending: the player may still reach them later.
  let reason = null;
  if (challenge.hazards && counters.hazardsHit > 0) reason = "choque";
  else if (challenge.maxQ && counters.maxQSpeed > challenge.maxQ.speed + MAX_Q_TOLERANCE) reason = "límite Max-Q";
  else if (challenge.maxTime && state.time >= challenge.maxTime) reason = "tiempo agotado";
  else if (challenge.minFuel && fuelPercent < challenge.minFuel) reason = "reserva insuficiente";
  if (reason) return [`★ Sin estrella · ${reason}`, "bad"];

  return [state.missionPhase > 0 ? "★ En juego · completa las fases" : "★ En juego · cumple los retos", "info"];
}
