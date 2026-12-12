import { ROCKETS_BY_ID } from "../data/rockets.js";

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
  if (!result.challenge.achieved) return "Reto de amigo: completa la misión para comparar tu tiempo.";
  const difference = Math.round((invitation.time - result.time) * 10) / 10;
  if (difference > 0) return `¡Reto superado! ${difference.toFixed(1).replace(".", ",")} s más rápido.`;
  if (difference === 0) return "¡Misma marca! Un intento más para superarla.";
  return `A ${Math.abs(difference).toFixed(1).replace(".", ",")} s de superar la marca. ¡Otra vuelta!`;
}
