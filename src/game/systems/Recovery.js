import { tr } from "../i18n.js";

// The way back: after a mission reaches orbit, the pilot can fly the first
// stage home. This file owns the fall from space down to the last 600 metres
// (kilometres and seconds, compressed like the rest of the game); from there
// LandingModel.js takes over with whatever fuel and drift are left.
//   return   turn the booster over and burn until it would fall on the pad
//   entry    upright, braking before the air tears it apart
export const RECOVERY = Object.freeze({
  gravity: 0.25,
  thrust: 0.62,
  turnRate: 1.9,
  turnResponse: 6,
  startAltitude: 49,
  startClimb: 0.9,
  airTop: 45,
  airScale: 13,
  drag: 0.05,
  // Grid fins: sideways push for leaning in thick air.
  fins: 0.42,
  finTilt: 0.45,
  heatLimit: 5.2,
  heatDamage: 0.55,
  fuel: 10,
  // Kilometres from the pad that still count as "on course" / as recoverable.
  onCourse: 1.2,
  reach: 4.5,
  handover: 0.6,
  timeout: 90,
});

// One per rocket with a stage that comes home. `level` is what the landing
// needs (see LANDING_LEVELS in LandingModel.js).
export const RECOVERIES = Object.freeze({
  "falcon-9": {
    rocketId: "falcon-9",
    booster: tr("Primera etapa", "First stage"),
    art: [0, 0.31, 1, 1],
    // The ship waits downrange, ahead of the booster.
    start: { x: -44, vx: 0.3 },
    title: tr("Barcaza en alta mar", "Droneship at sea"),
    level: { id: "recovery-falcon-9", surface: "sea", sky: "night", backdrop: "landing-droneship-backdrop", wind: 0.25, ship: { amplitude: 5, period: 20, roll: (2 * Math.PI) / 180 } },
  },
  "falcon-heavy": {
    rocketId: "falcon-heavy",
    booster: tr("Propulsores laterales", "Side boosters"),
    art: [0, 0.36, 0.33, 1],
    // The second booster flies the same path in the mirror, onto its own pad.
    twin: 150,
    start: { x: 25, vx: 0.45 },
    title: tr("Aterrizaje doble", "Double landing"),
    level: { id: "recovery-falcon-heavy", surface: "land", sky: "day", backdrop: "landing-pad-backdrop", wind: 0.15, ship: null },
  },
  starship: {
    rocketId: "starship",
    booster: "Super Heavy",
    art: [0, 0.42, 1, 1],
    // No legs: the launch tower catches it with its arms, so it has to be
    // much better centred.
    tower: true,
    start: { x: 25, vx: 0.45 },
    title: tr("Captura en la torre", "Tower catch"),
    level: { id: "recovery-starship", surface: "land", sky: "dusk", backdrop: "landing-crosswind-backdrop", backdropFocus: 0.3, wind: 0.2, ship: null, reachHalfWidth: 14 },
  },
});

export function getRecovery(rocketId) {
  return RECOVERIES[rocketId] || null;
}

const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const STAGING_FUEL = { perfect: 2, good: 1 };

export function getAirDensity(altitude) {
  return altitude >= RECOVERY.airTop + 20 ? 0 : Math.exp(-Math.max(0, altitude) / RECOVERY.airScale);
}

// staging: how the first separation went; a clean one saves fuel for this.
export function createRecoveryState(recovery, { staging = null } = {}) {
  const fuel = RECOVERY.fuel + (STAGING_FUEL[staging] || 0);
  return {
    phase: "return",
    time: 0,
    x: recovery.start.x,
    vx: recovery.start.vx,
    altitude: RECOVERY.startAltitude,
    vy: RECOVERY.startClimb,
    // Straight up is 0; positive leans right.
    angle: 0.5,
    turn: 0,
    throttle: 0,
    fuel,
    fuelRemaining: fuel,
    heat: 0,
    hull: 1,
    impactX: predictImpact(recovery.start.x, RECOVERY.startAltitude, recovery.start.vx, RECOVERY.startClimb),
    result: null,
    reason: "",
  };
}

function applyAir(body, dt) {
  const density = getAirDensity(body.altitude);
  const speed = Math.hypot(body.vx, body.vy);
  const drag = Math.min(1, RECOVERY.drag * density * speed * dt);
  body.vx -= body.vx * drag;
  body.vy -= body.vy * drag;
  return { density, speed };
}

// Where it comes down if nobody touches the controls again. onPoint gets the
// way there, to draw it.
export function predictImpact(x, altitude, vx, vy, onPoint) {
  const body = { x, altitude, vx, vy };
  const dt = 0.1;
  for (let time = 0; time < 120 && body.altitude > 0; time += dt) {
    body.vy -= RECOVERY.gravity * dt;
    applyAir(body, dt);
    body.x += body.vx * dt;
    body.altitude += body.vy * dt;
    onPoint?.(body);
  }
  return body.x;
}

// The heading to hold: towards the pad to bring the fall back over it, then
// upright, leaning a little on the fins while still off course.
export function getRecoveryGuidance(state) {
  if (state.phase === "return") {
    return Math.abs(state.impactX) > RECOVERY.onCourse ? -Math.sign(state.impactX) * (Math.PI / 2) : 0;
  }
  return Math.abs(state.impactX) > 0.15 ? clamp(-state.impactX * 0.3, -0.3, 0.3) : 0;
}

// controls: { throttle 0..1, steer -1..1 }
export function stepRecovery(state, dt, controls = {}) {
  if (state.result) return state;
  state.time += dt;
  if (state.phase === "return" && state.vy < 0 && state.altitude < RECOVERY.airTop) state.phase = "entry";

  state.turn += (clamp(controls.steer || 0, -1, 1) - state.turn) * Math.min(1, dt * RECOVERY.turnResponse);
  state.angle += state.turn * RECOVERY.turnRate * dt;
  if (state.angle > Math.PI) state.angle -= Math.PI * 2;
  if (state.angle < -Math.PI) state.angle += Math.PI * 2;
  const density = getAirDensity(state.altitude);
  // The fins keep it falling engines first once the air is thick enough.
  if (state.phase === "entry") {
    const free = clamp(1 - density * 1.6, 0, 1) * (Math.PI - RECOVERY.finTilt) + RECOVERY.finTilt;
    const target = clamp(state.angle, -free, free);
    state.angle += (target - state.angle) * Math.min(1, dt * 5);
  }

  const throttle = clamp(controls.throttle || 0, 0, 1);
  const burn = Math.min(throttle * dt, state.fuelRemaining);
  state.throttle = burn > 0 ? throttle : 0;
  state.fuelRemaining -= burn;
  state.vx += Math.sin(state.angle) * RECOVERY.thrust * burn;
  state.vy += Math.cos(state.angle) * RECOVERY.thrust * burn - RECOVERY.gravity * dt;
  if (state.phase === "entry") state.vx += Math.sin(state.angle) * RECOVERY.fins * density * dt;
  const { speed } = applyAir(state, dt);
  state.x += state.vx * dt;
  state.altitude += state.vy * dt;

  // Falling side-on is much worse than falling on the engines.
  state.heat = state.vy < 0 ? (density * speed * speed * (1 + Math.min(Math.abs(state.angle), 1.5))) / RECOVERY.heatLimit : 0;
  state.hull = Math.max(0, state.hull - Math.max(0, state.heat - 1) * RECOVERY.heatDamage * dt);
  state.impactX = predictImpact(state.x, state.altitude, state.vx, state.vy);

  if (state.hull <= 0) {
    state.result = "lost";
    state.reason = tr("La reentrada ha partido el propulsor. Enciende antes de que el calor llegue al límite.", "Re-entry tore the booster apart. Light the engine before the heat reaches the limit.");
  } else if (state.altitude <= RECOVERY.handover) {
    const off = Math.abs(state.x);
    state.result = off <= RECOVERY.reach ? "handover" : "lost";
    if (state.result === "lost") {
      state.reason = tr(`Ha caído a ${Math.round(off)} km del objetivo. Enciende hacia la plataforma hasta que la marca quede encima.`, `It came down ${Math.round(off)} km off target. Burn toward the pad until the marker sits on it.`);
    }
  } else if (state.time > RECOVERY.timeout) {
    state.result = "lost";
    state.reason = tr("El propulsor se ha quedado sin tiempo para volver.", "The booster ran out of time to get home.");
  }
  return state;
}

// The landing's starting point: how well the fall went decides the drift to
// correct and the fuel to do it with. `random` only shakes the gusts' phase.
export function getLandingStart(recovery, state) {
  const x = clamp((state.x / RECOVERY.reach) * 100, -100, 100);
  const vx = clamp(state.vx * 7, -3.5, 3.5);
  const fuel = Math.round((15 + 8 * (state.fuelRemaining / state.fuel)) * 10) / 10;
  return {
    ...recovery.level,
    title: recovery.title,
    place: recovery.booster,
    fuel,
    start: { x: [x, x], vx: [vx, vx], vy: -20 },
  };
}
