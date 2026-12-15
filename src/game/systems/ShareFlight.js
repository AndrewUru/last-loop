import { isCountedHost } from "./Analytics.js";
import { tr } from "../i18n.js";

// Sharing a flight: the message, and handing it to the phone's share sheet
// (with a picture of the flight) or to the clipboard on a computer.

const PUBLIC_URL = "https://last-loop.vercel.app/";

// The address players are on, unless it only works on this network.
export function getShareUrl(location = window.location) {
  return isCountedHost(location.hostname) ? `${location.origin}/` : PUBLIC_URL;
}

// result: what the flight's end screen shows (see handleMissionEnd).
export function buildShareText(rocket, result, url) {
  const { achieved, orbited } = result.challenge;
  const message = achieved
    ? tr(`🚀 ¡Misión cumplida en Last Loop! «${rocket.challenge.title}» con el ${rocket.name} en ${Math.round(result.time)} s. ¿Puedes superarme?`, `🚀 Mission complete in Last Loop! “${rocket.challenge.title}” with the ${rocket.name} in ${Math.round(result.time)} s. Can you beat me?`)
    : orbited
      ? tr(`🛰️ ¡He llegado a la órbita con el ${rocket.name} en Last Loop! ¿Puedes superarme?`, `🛰️ I made it to orbit with the ${rocket.name} in Last Loop! Can you beat me?`)
      : tr(`💥 Me he quedado a ${Math.round(result.maxAltitude)} km de altura con el ${rocket.name} en Last Loop. ¿Llegas tú a la órbita?`, `💥 I topped out at ${Math.round(result.maxAltitude)} km with the ${rocket.name} in Last Loop. Can you make orbit?`);
  return `${message}\n${url}`;
}

// Resolves to "shared", "copied", "cancelled" or "failed"; never throws.
// Call it straight from the tap: browsers refuse to share later than that,
// so the picture (file) has to be ready beforehand.
export async function shareFlight({ text, file = null, native, nav = navigator }) {
  if (native && nav.share) {
    try {
      const withFile = file && nav.canShare?.({ files: [file] });
      await nav.share(withFile ? { text, files: [file] } : { text });
      return "shared";
    } catch (error) {
      if (error?.name === "AbortError") return "cancelled";
    }
  }
  try {
    await nav.clipboard.writeText(text);
    return "copied";
  } catch {
    return "failed";
  }
}
