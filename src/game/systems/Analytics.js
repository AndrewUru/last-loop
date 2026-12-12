import { inject, pageview } from "@vercel/analytics";

// Anonymous, cookieless usage numbers (Vercel Web Analytics). The game is a
// single page, so every screen worth counting is reported as a page view:
//   /vuelo/<rocket>                 a flight starts
//   /vuelo/<rocket>/fallo           it ended before reaching orbit
//   /vuelo/<rocket>/orbita          it reached orbit without the star
//   /vuelo/<rocket>/estrella        it completed the rocket's mission
//   /aterrizaje/<level>/logrado|fallo
//   /compartir/<rocket>             a flight was shared
// A flight with no ending was abandoned. Nothing about the player is sent.

const LOCAL_HOST = /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|\[?::1)/;

export function isCountedHost(hostname) {
  return !LOCAL_HOST.test(hostname);
}

let enabled = false;

// Only the published game counts, not development or a local build.
export function startAnalytics() {
  enabled = Boolean(import.meta.env?.PROD) && isCountedHost(window.location.hostname);
  if (enabled) inject({ mode: "production" });
}

export function trackScreen(path) {
  if (enabled) pageview({ route: path, path });
}

// outcome: what MissionSystem.recordFlight returns.
export function getFlightOutcomePath(rocketId, outcome) {
  const ending = outcome.achieved ? "estrella" : outcome.orbited ? "orbita" : "fallo";
  return `/vuelo/${rocketId}/${ending}`;
}
