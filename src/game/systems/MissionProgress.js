import { evaluateChallenge, formatSpeed, MAX_Q_TOLERANCE } from "../data/rockets.js";
import { tr } from "../i18n.js";

// These summaries describe the current attempt, independently of saved stars.
export function getMissionPhaseChip(state) {
  const phases = state.missionPhases || [{ type: "orbit" }];
  const index = Math.min(state.missionPhase || 0, phases.length - 1);
  const goal = phases[index];
  const prefix = `${tr("Fase", "Phase")} ${index + 1}/${phases.length}`;
  if (state.result === "success") return [`${prefix} · ${tr("completada", "complete")} ✓`, "good"];
  const objective = goal.type === "raise" ? tr(`Sube a ${goal.altitude} km`, `Climb to ${goal.altitude} km`)
    : goal.type === "escape" ? `${tr("Luna", "Moon")} · ${formatSpeed(goal.speed)}` : tr("Alcanza la órbita", "Reach orbit");
  return [`${prefix} · ${objective}`, state.result ? "bad" : "info"];
}

export function getMissionStarChip(challenge, state, counters, fuelPercent) {
  if (state.result) {
    const outcome = evaluateChallenge(challenge, {
      ...counters, success: state.result === "success", time: state.time, fuelPercent,
    });
    return outcome.completed ? [tr("★ Estrella conseguida", "★ Star earned"), "good"] : [tr("★ Pendiente · reintenta", "★ Not yet · try again"), "bad"];
  }

  // Only irreversible violations close the star during flight. Uncollected
  // targets stay pending: the player may still reach them later.
  let reason = null;
  if (challenge.hazards && counters.hazardsHit > 0) reason = "choque";
  else if (challenge.maxQ && counters.maxQSpeed > challenge.maxQ.speed + MAX_Q_TOLERANCE) reason = tr("límite Max-Q", "Max-Q limit");
  else if (challenge.maxTime && state.time >= challenge.maxTime) reason = tr("tiempo agotado", "out of time");
  else if (challenge.minFuel && fuelPercent < challenge.minFuel) reason = tr("reserva insuficiente", "fuel reserve too low");
  if (reason) return [`${tr("★ Sin estrella", "★ No star")} · ${reason}`, "bad"];

  return [state.missionPhase > 0 ? tr("★ En juego · completa las fases", "★ In play · finish the phases") : tr("★ En juego · cumple los retos", "★ In play · meet the goals"), "info"];
}
