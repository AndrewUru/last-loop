import { tr } from "../i18n.js";

// The "flight with decisions" rules. A rocket opts in with `dynamics: true`
// in rockets.js; every other rocket keeps flying exactly as before.
//   - air load: fast flight through thick air strains the hull. Ease the
//     throttle around Max-Q or the rocket breaks up
//   - timed separations: stages and the fairing have a perfect moment
//   - cold-gas thrusters: while coasting in space the steering keys slide the
//     rocket up and down, to line it up with the navigation beacons
export const DYNAMICS = {
  // Density x speed² (km/s) the hull takes before it starts to give.
  loadLimit: 11,
  // How much flying sideways to the wind adds, per radian.
  loadPerRadian: 0.7,
  // Hull lost per second for each unit of load over the limit.
  hullDamage: 0.75,
  easedThrottle: 0.55,
  // Seconds around the ideal moment.
  perfectWindow: 0.55,
  goodWindow: 2,
  // The closing circle appears this long before the ideal moment.
  cueLead: 3,
  perfectKick: 0.35,
  fairingMinAltitude: 111,
  // The ideal moment comes this many seconds after it can first be dropped, so
  // a slow climb gets the same chance as a fast one.
  fairingDelay: 5,
  // Share of the payload's dry mass that the fairing takes with it.
  fairingMass: 0.25,
  rcsSpeed: 9,
  rcsResponse: 5,
  // How far (km) the thrusters may take the rocket from its coasting line.
  slideLimit: 20,
  beaconRadius: 11,
  beaconOffset: 12,
  beaconSpacing: 5,
  // The first coast ends just under the 170 km where orbit locks.
  coastEnd: 167,
};

export function getAirLoad(state) {
  if (!state.launched || state.speed < 0.05) return 0;
  const flightPath = -Math.atan2(state.verticalVelocity, state.horizontalVelocity);
  let attack = Math.abs(state.localOrientation - flightPath) % (Math.PI * 2);
  if (attack > Math.PI) attack = Math.PI * 2 - attack;
  // Nothing to worry about while the rocket has barely left the pad.
  const strain = 1 + Math.min(attack, Math.PI / 2) * DYNAMICS.loadPerRadian;
  return (state.atmosphereDensity * state.speed * state.speed * strain) / DYNAMICS.loadLimit;
}

// offset: seconds from the ideal moment, negative when early.
export function rateTiming(offset) {
  const distance = Math.abs(offset);
  if (distance <= DYNAMICS.perfectWindow) return "perfect";
  if (distance <= DYNAMICS.goodWindow) return "good";
  return offset < 0 ? "early" : "late";
}

export const TIMING_LABELS = {
  perfect: tr("¡Perfecta!", "Perfect!"),
  good: tr("Buena", "Good"),
  early: tr("Demasiado pronto", "Too early"),
  late: tr("Tarde", "Late"),
};

const TIMING_POINTS = { perfect: 25, good: 15, early: 5, late: 5 };

export const PRECISION_MEDALS = [
  { id: "gold", min: 85, label: tr("ORO", "GOLD") },
  { id: "silver", min: 65, label: tr("PLATA", "SILVER") },
  { id: "bronze", min: 45, label: tr("BRONCE", "BRONZE") },
];

// Four skills, 25 points each.
export function scorePrecision({ staging, fairing, hull = 1, beaconsHit = 0, beacons = 0 }) {
  const parts = [
    { id: "staging", label: tr("Separación", "Staging"), points: TIMING_POINTS[staging] || 0 },
    { id: "fairing", label: tr("Cofia", "Fairing"), points: TIMING_POINTS[fairing] || 0 },
    { id: "hull", label: tr("Estructura", "Hull"), points: Math.round(25 * Math.min(1, Math.max(0, hull))) },
    { id: "beacons", label: tr("Balizas", "Beacons"), points: beacons > 0 ? Math.round((25 * beaconsHit) / beacons) : 0 },
  ];
  const total = parts.reduce((sum, part) => sum + part.points, 0);
  return { total, parts, medal: PRECISION_MEDALS.find((medal) => total >= medal.min) || null };
}

export function planBeacons(model, state) {
  // Fly a copy of the rocket with nobody at the controls, and hang the
  // beacons alternately above and below the line it takes.
  const ghost = structuredClone(state);
  const goal = state.missionPhases[state.missionPhase];
  const spots = [];
  const step = 1 / 30;
  let next = 3.5;
  for (let time = 0; time < 45; time += step) {
    model.step(ghost, step, {});
    const arriving = goal.type === "raise"
      ? Math.abs(goal.altitude - ghost.altitude) < 4
      : ghost.altitude > DYNAMICS.coastEnd;
    if (arriving) break;
    // Leave the fairing its moment.
    if (goal.type === "orbit" && ghost.fairingOn && ghost.time < (ghost.fairingDue ?? Infinity) + 1) next = Math.max(next, time + step);
    if (time < next) continue;
    next = time + DYNAMICS.beaconSpacing;
    const side = spots.length % 2 === 0 ? 1 : -1;
    const altitude = ghost.altitude + side * DYNAMICS.beaconOffset;
    const { position } = model.buildWorldPose(altitude, ghost.downrange, 0, 0, 0);
    spots.push({ altitude, downrange: ghost.downrange, position, orientation: ghost.orientation });
  }
  return spots;
}
