import { ROCKETS_BY_ID } from "../data/rockets.js";
import { tr, formatDecimal } from "../i18n.js";

// Friendly invitations are never trusted scores or unlocks.
export function readFlightChallenge(search = "") {
  const params = new URLSearchParams(search);
  const rocketId = params.get("rocket");
  if (!Object.hasOwn(ROCKETS_BY_ID, rocketId)) return null;
  const time = Number(params.get("time"));
  return { rocketId, time: Number.isFinite(time) && time >= 1 && time <= 3600 ? time : null };
}

export function buildChallengeUrl(base, rocketId, result = null) {
  const url = new URL(base);
  url.search = "";
  url.hash = "";
  if (!Object.hasOwn(ROCKETS_BY_ID, rocketId)) return url.href;
  url.searchParams.set("rocket", rocketId);
  if (result?.challenge?.achieved && Number.isFinite(result.time) && result.time >= 1 && result.time <= 3600) {
    url.searchParams.set("time", (Math.round(result.time * 10) / 10).toFixed(1));
  }
  return url.href;
}

export function describeChallengeResult(invitation, rocketId, result) {
  if (!invitation?.time || invitation.rocketId !== rocketId) return null;
  if (!result.challenge.achieved) return tr("Reto de amigo: completa la misión para comparar tu tiempo.", "Friend's challenge: complete the mission to compare times.");
  const difference = Math.round((invitation.time - result.time) * 10) / 10;
  if (difference > 0) return tr(`¡Reto superado! ${formatDecimal(difference)} s más rápido.`, `Challenge beaten! ${formatDecimal(difference)} s faster.`);
  if (difference === 0) return tr("¡Misma marca! Un intento más para superarla.", "Same time! One more try to beat it.");
  return tr(`A ${formatDecimal(Math.abs(difference))} s de superar la marca. ¡Otra vuelta!`, `${formatDecimal(Math.abs(difference))} s off the mark. Go again!`);
}
