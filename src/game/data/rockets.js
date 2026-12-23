import { tr, formatDecimal } from "../i18n.js";

const SELECTED_KEY = "last-loop-rocket";

// The rockets the hangar offers, in unlock order. Reaching orbit with a rocket
// unlocks the next one; its full mission earns the star.
//
// Art: public/assets/rockets/<id>.png and the mission patch
// public/assets/patches/<id>.webp, made from the source illustrations in art/
// with tools/prepare_art.py (it crops and shrinks them).
// `height` is how tall the rocket is drawn, in flight cells; the width follows
// the image. `engines` are the plumes: `x` from -0.5 (left edge of the image)
// to 0.5 (right edge) and the propellant they burn, which sets the colour of
// the flame and the smoke (kerosene, hydrogen, solid or methane).
//
// `stages` go from the bottom of the stack to the top (see Staging.js for the
// numbers). `art` are the parts of the image each stage covers, as
// [left, top, right, bottom] shares; `payloadArt` is what is never dropped.
// A stage's `engines` replace the rocket's while it burns; the engines sit at
// the bottom of the stage's art (or of the payload for a stage without art).
//
// Stats feed FlightModel directly: twr is the liftoff thrust-to-weight,
// fuel / fuelUse set how long the engines burn, controlAuthority speeds up
// turning and width / dragReduction set the air drag.
//
// `dynamics` feeds systems/FlightDynamics.js and systems/Incidents.js:
//   loadLimit  air load the hull takes; close to the peak of a full-throttle
//              climb it forgives, well below it the pilot has to ease off
//   risk       how many things may go wrong on a flight
//   jettison   what is dropped from the nose in space: { kind, name, to },
//              `to` being where it ends, as a share of the image
//
// Each rocket has one mission. Every mission ends in orbit; on top of that it
// can ask for any mix of:
//   targets: { kind: "rings" | "parts", count }  fly through rings or pick up
//            parts placed along a good climb
//   hazards: count       debris on the climb path; each hit costs fuel and
//            fails the mission
//   maxQ: { from, to, speed }  top speed (km/s) between two altitudes (km)
//   maxTime (s), minFuel (% left)
//   wind (gust strength), night, singleBurn (each stage lights only once)
//   goal: a phase after reaching orbit, { type: "raise", altitude } (climb to
//         a higher orbit and settle there) or { type: "escape", speed }
//         (speed up out of orbit, bound for the Moon)
// Limits sit a few points short of what a perfect pilot gets (the hangar
// shows that flight).
export const ROCKETS = [
  {
    id: "soyuz",
    dynamics: { loadLimit: 7.4, risk: 1, jettison: { kind: "tower", name: tr("Torre", "Escape tower"), to: 0.11 } },
    name: "Soyuz",
    year: 1966,
    country: tr("URSS", "USSR"),
    realHeight: 50,
    fact: tr("Desde 1966 ha volado más veces que ningún otro cohete de la historia.", "Flying since 1966, it has launched more times than any other rocket in history."),
    height: 7.5,
    engines: [{ x: -0.3, fuel: "kerosene" }, { x: 0, fuel: "kerosene" }, { x: 0.3, fuel: "kerosene" }],
    stats: { mass: 50, fuel: 120, fuelUse: 1.65, twr: 1.6, controlAuthority: 0.1, dragReduction: 0, width: 2 },
    stages: [
      { name: tr("Propulsores laterales", "Side boosters"), kind: "boosters", fuel: 0.38, dry: 0.3, time: 30, art: [[0, 0.53, 0.38, 1], [0.62, 0.53, 1, 1]], engines: [{ x: -0.3, fuel: "kerosene" }, { x: 0, fuel: "kerosene" }, { x: 0.3, fuel: "kerosene" }] },
      { name: tr("Etapa central", "Core stage"), kind: "core", fuel: 0.42, dry: 0.3, time: 30, twr: 1.1, art: [[0.38, 0.45, 0.62, 1], [0, 0.45, 0.38, 0.53], [0.62, 0.45, 1, 0.53]], engines: [{ x: 0, fuel: "kerosene" }] },
      { name: tr("Etapa superior", "Upper stage"), kind: "upper", fuel: 0.2, dry: 0.15, time: 35, twr: 0.9, art: [[0, 0.3, 1, 0.45]], engines: [{ x: 0, fuel: "kerosene" }] },
    ],
    payloadArt: [[0, 0, 1, 0.3]],
    challenge: { title: tr("Primera órbita", "First Orbit") },
  },
  {
    id: "saturn-v",
    dynamics: { loadLimit: 6.1, risk: 1, jettison: { kind: "tower", name: tr("Torre", "Escape tower"), to: 0.105 } },
    name: tr("Saturno V", "Saturn V"),
    year: 1967,
    country: tr("EE. UU.", "USA"),
    realHeight: 111,
    fact: tr("El cohete del programa Apolo: llevó a 24 astronautas hasta la Luna.", "The Apollo program's rocket: it carried 24 astronauts to the Moon."),
    height: 10.5,
    engines: [{ x: 0, fuel: "kerosene" }],
    stats: { mass: 100, fuel: 300, fuelUse: 2.2, twr: 1.3, controlAuthority: 0, dragReduction: 0.2, width: 2 },
    stages: [
      { name: "S-IC", kind: "core", fuel: 0.5, dry: 0.3, time: 30, art: [[0, 0.62, 1, 1]], engines: [{ x: 0, fuel: "kerosene" }] },
      { name: "S-II", kind: "core", fuel: 0.32, dry: 0.15, time: 35, twr: 1.0, art: [[0, 0.4, 1, 0.62]], engines: [{ x: 0, fuel: "hydrogen" }] },
      { name: "S-IVB", kind: "upper", fuel: 0.18, dry: 0.1, time: 50, twr: 0.8, art: [[0, 0.27, 1, 0.4]], engines: [{ x: 0, fuel: "hydrogen" }] },
    ],
    payloadArt: [[0, 0, 1, 0.27]],
    challenge: { title: tr("Rumbo a la Luna", "Bound for the Moon"), goal: { type: "escape", speed: 10 } },
  },
  {
    id: "shuttle",
    dynamics: { loadLimit: 8.2, risk: 1 },
    name: tr("Transbordador espacial", "Space Shuttle"),
    shortName: "Shuttle",
    year: 1981,
    country: tr("EE. UU.", "USA"),
    realHeight: 56,
    fact: tr("Despegaba como un cohete y aterrizaba como un avión.", "It launched like a rocket and landed like a plane."),
    height: 8,
    engines: [{ x: -0.29, fuel: "solid" }, { x: 0, fuel: "hydrogen" }, { x: 0.29, fuel: "solid" }],
    stats: { mass: 80, fuel: 170, fuelUse: 2.6, twr: 1.95, controlAuthority: 0.15, dragReduction: 0, width: 3 },
    stages: [
      { name: tr("Propulsores sólidos", "Solid boosters"), kind: "boosters", fuel: 0.45, dry: 0.35, time: 30, art: [[0, 0.18, 0.23, 1], [0.77, 0.18, 1, 1]], engines: [{ x: -0.29, fuel: "solid" }, { x: 0, fuel: "hydrogen" }, { x: 0.29, fuel: "solid" }] },
      { name: tr("Orbitador y tanque", "Orbiter and tank"), kind: "core", fuel: 0.55, dry: 0.2, time: 75, twr: 1.0, art: [], engines: [{ x: 0, fuel: "hydrogen" }] },
    ],
    payloadArt: [[0.23, 0, 0.77, 1], [0, 0, 0.23, 0.18], [0.77, 0, 1, 0.18]],
    challenge: { title: tr("Misión Hubble", "Hubble Mission"), targets: { kind: "parts", count: 4 }, goal: { type: "raise", altitude: 300 } },
  },
  {
    id: "energia",
    dynamics: { loadLimit: 7.8, risk: 2, jettison: { kind: "fairing", name: tr("Cofia", "Fairing"), to: 0.29 } },
    name: tr("Energía", "Energia"),
    year: 1987,
    country: tr("URSS", "USSR"),
    realHeight: 59,
    fact: tr("Lanzó el Buran, el transbordador soviético que voló una sola vez y sin tripulación.", "It launched Buran, the Soviet shuttle that flew only once, with no crew aboard."),
    height: 8.5,
    engines: [{ x: -0.33, fuel: "kerosene" }, { x: 0, fuel: "hydrogen" }, { x: 0.33, fuel: "kerosene" }],
    stats: { mass: 110, fuel: 260, fuelUse: 2.4, twr: 1.8, controlAuthority: 0.05, dragReduction: 0.1, width: 2.5 },
    stages: [
      { name: tr("Propulsores laterales", "Side boosters"), kind: "boosters", fuel: 0.45, dry: 0.35, time: 32, art: [[0, 0.33, 0.3, 1], [0.7, 0.33, 1, 1]], engines: [{ x: -0.33, fuel: "kerosene" }, { x: 0, fuel: "hydrogen" }, { x: 0.33, fuel: "kerosene" }] },
      { name: tr("Etapa central", "Core stage"), kind: "core", fuel: 0.55, dry: 0.25, time: 70, twr: 1.0, art: [], engines: [{ x: 0, fuel: "hydrogen" }] },
    ],
    payloadArt: [[0.3, 0, 0.7, 1], [0, 0, 0.3, 0.33], [0.7, 0, 1, 0.33]],
    challenge: { title: tr("Tormenta en Baikonur", "Storm over Baikonur"), wind: 0.6, goal: { type: "raise", altitude: 280 } },
  },
  {
    id: "ariane-5",
    dynamics: { loadLimit: 8.2, risk: 2, jettison: { kind: "fairing", name: tr("Cofia", "Fairing"), to: 0.32 } },
    name: "Ariane 5",
    year: 1996,
    country: tr("Europa", "Europe"),
    realHeight: 52,
    fact: tr("Lanzó el telescopio James Webb con tanta precisión que le alargó la vida.", "It launched the James Webb telescope so precisely that it extended its lifetime."),
    height: 8,
    engines: [{ x: -0.34, fuel: "solid" }, { x: 0, fuel: "hydrogen" }, { x: 0.34, fuel: "solid" }],
    stats: { mass: 70, fuel: 190, fuelUse: 2, twr: 1.7, controlAuthority: 0.15, dragReduction: 0.2, width: 2 },
    stages: [
      { name: tr("Propulsores sólidos", "Solid boosters"), kind: "boosters", fuel: 0.45, dry: 0.35, time: 30, art: [[0, 0.4, 0.3, 1], [0.7, 0.4, 1, 1]], engines: [{ x: -0.34, fuel: "solid" }, { x: 0, fuel: "hydrogen" }, { x: 0.34, fuel: "solid" }] },
      { name: tr("Etapa principal", "Main stage"), kind: "core", fuel: 0.4, dry: 0.25, time: 35, twr: 1.0, art: [[0.3, 0.32, 0.7, 1], [0, 0.32, 0.3, 0.4], [0.7, 0.32, 1, 0.4]], engines: [{ x: 0, fuel: "hydrogen" }] },
      { name: tr("Etapa superior", "Upper stage"), kind: "upper", fuel: 0.15, dry: 0.1, time: 45, twr: 0.8, art: [[0, 0.27, 1, 0.32]], engines: [{ x: 0, fuel: "hydrogen" }] },
    ],
    payloadArt: [[0, 0, 1, 0.27]],
    challenge: { title: tr("Carga delicada", "Fragile Cargo"), maxQ: { from: 10, to: 35, speed: 2 }, goal: { type: "raise", altitude: 340 } },
  },
  {
    id: "falcon-9",
    dynamics: { loadLimit: 11, risk: 2, jettison: { kind: "fairing", name: tr("Cofia", "Fairing"), to: 0.24 } },
    name: "Falcon 9",
    year: 2010,
    country: tr("EE. UU.", "USA"),
    realHeight: 70,
    fact: tr("Su primera etapa vuelve a la Tierra y aterriza de pie para volar otra vez.", "Its first stage flies back to Earth and lands upright to fly again."),
    height: 9,
    engines: [{ x: 0, fuel: "kerosene" }],
    stats: { mass: 55, fuel: 190, fuelUse: 1.7, twr: 2, controlAuthority: 0.3, dragReduction: 0.3, width: 1 },
    stages: [
      { name: tr("Primera etapa", "First stage"), kind: "core", fuel: 0.72, dry: 0.5, time: 35, art: [[0, 0.31, 1, 1]], engines: [{ x: 0, fuel: "kerosene" }] },
      { name: tr("Segunda etapa", "Second stage"), kind: "upper", fuel: 0.28, dry: 0.15, time: 50, twr: 0.9, art: [[0, 0.24, 1, 0.31]], engines: [{ x: 0, fuel: "kerosene" }] },
    ],
    payloadArt: [[0, 0, 1, 0.24]],
    challenge: { title: tr("Noche en Cabo Cañaveral", "Night at Cape Canaveral"), night: true, minFuel: 12, goal: { type: "raise", altitude: 260 } },
  },
  {
    id: "electron",
    dynamics: { loadLimit: 13, risk: 1, jettison: { kind: "fairing", name: tr("Cofia", "Fairing"), to: 0.19 } },
    name: "Electron",
    year: 2017,
    country: tr("Nueva Zelanda", "New Zealand"),
    realHeight: 18,
    fact: tr("Sus motores están impresos en 3D y sus bombas funcionan con baterías.", "Its engines are 3D-printed and its pumps run on batteries."),
    height: 5,
    engines: [{ x: 0, fuel: "kerosene" }],
    stats: { mass: 20, fuel: 70, fuelUse: 1.2, twr: 2.2, controlAuthority: 0.4, dragReduction: 0.3, width: 1 },
    stages: [
      { name: tr("Primera etapa", "First stage"), kind: "core", fuel: 0.72, dry: 0.5, time: 30, art: [[0, 0.33, 1, 1]], engines: [{ x: 0, fuel: "kerosene" }] },
      { name: tr("Segunda etapa", "Second stage"), kind: "upper", fuel: 0.28, dry: 0.15, time: 35, twr: 0.9, art: [[0, 0.21, 1, 0.33]], engines: [{ x: 0, fuel: "kerosene" }] },
    ],
    payloadArt: [[0, 0, 1, 0.21]],
    challenge: { title: "Slalom", targets: { kind: "rings", count: 5 } },
  },
  {
    id: "falcon-heavy",
    dynamics: { loadLimit: 10.2, risk: 2, jettison: { kind: "fairing", name: tr("Cofia", "Fairing"), to: 0.225 } },
    name: "Falcon Heavy",
    shortName: "F. Heavy",
    year: 2018,
    country: tr("EE. UU.", "USA"),
    realHeight: 70,
    fact: tr("En su primer vuelo envió un coche descapotable rojo rumbo a Marte.", "On its first flight it sent a red convertible on its way to Mars."),
    height: 9,
    engines: [{ x: -0.32, fuel: "kerosene" }, { x: 0, fuel: "kerosene" }, { x: 0.32, fuel: "kerosene" }],
    stats: { mass: 110, fuel: 330, fuelUse: 2.7, twr: 2.3, controlAuthority: 0.2, dragReduction: 0.2, width: 2.5 },
    stages: [
      { name: tr("Propulsores laterales", "Side boosters"), kind: "boosters", fuel: 0.45, dry: 0.4, time: 28, art: [[0, 0.36, 0.33, 1], [0.67, 0.36, 1, 1]], engines: [{ x: -0.32, fuel: "kerosene" }, { x: 0, fuel: "kerosene" }, { x: 0.32, fuel: "kerosene" }] },
      { name: tr("Núcleo central", "Center core"), kind: "core", fuel: 0.35, dry: 0.2, time: 28, twr: 1.1, art: [[0.33, 0.36, 0.67, 1]], engines: [{ x: 0, fuel: "kerosene" }] },
      { name: tr("Segunda etapa", "Second stage"), kind: "upper", fuel: 0.2, dry: 0.1, time: 50, twr: 0.9, art: [[0, 0.27, 1, 0.36]], engines: [{ x: 0, fuel: "kerosene" }] },
    ],
    payloadArt: [[0, 0, 1, 0.27]],
    challenge: { title: tr("Encendido único", "Single Burn"), singleBurn: true },
  },
  {
    id: "sls",
    dynamics: { loadLimit: 7, risk: 2, jettison: { kind: "tower", name: tr("Torre", "Escape tower"), to: 0.135 } },
    name: "SLS",
    year: 2022,
    country: tr("EE. UU.", "USA"),
    realHeight: 98,
    fact: tr("Lanzó la nave Orion de Artemis I, que viajó alrededor de la Luna sin tripulación.", "It launched Artemis I's Orion capsule, which flew around the Moon uncrewed."),
    height: 10,
    engines: [{ x: -0.35, fuel: "solid" }, { x: 0, fuel: "hydrogen" }, { x: 0.35, fuel: "solid" }],
    stats: { mass: 130, fuel: 360, fuelUse: 2.6, twr: 1.6, controlAuthority: 0.1, dragReduction: 0.3, width: 2 },
    stages: [
      { name: tr("Propulsores sólidos", "Solid boosters"), kind: "boosters", fuel: 0.4, dry: 0.35, time: 28, art: [[0, 0.47, 0.3, 1], [0.7, 0.47, 1, 1]], engines: [{ x: -0.35, fuel: "solid" }, { x: 0, fuel: "hydrogen" }, { x: 0.35, fuel: "solid" }] },
      { name: tr("Etapa central", "Core stage"), kind: "core", fuel: 0.45, dry: 0.3, time: 35, twr: 1.0, art: [[0.3, 0.25, 0.7, 1], [0, 0.25, 0.3, 0.47], [0.7, 0.25, 1, 0.47]], engines: [{ x: 0, fuel: "hydrogen" }] },
      { name: tr("Etapa superior", "Upper stage"), kind: "upper", fuel: 0.15, dry: 0.1, time: 45, twr: 0.7, art: [[0, 0.17, 1, 0.25]], engines: [{ x: 0, fuel: "hydrogen" }] },
    ],
    payloadArt: [[0, 0, 1, 0.17]],
    challenge: { title: tr("Campo de escombros", "Debris Field"), hazards: 7, goal: { type: "escape", speed: 10.5 } },
  },
  {
    id: "starship",
    dynamics: { loadLimit: 14, risk: 2 },
    name: "Starship",
    year: 2023,
    country: tr("EE. UU.", "USA"),
    realHeight: 121,
    fact: tr("El cohete más grande y potente jamás construido.", "The largest and most powerful rocket ever built."),
    height: 11,
    engines: [{ x: 0, fuel: "methane" }],
    stats: { mass: 120, fuel: 330, fuelUse: 2.6, twr: 2.6, controlAuthority: 0.25, dragReduction: 0.3, width: 1.5 },
    stages: [
      { name: "Super Heavy", kind: "core", fuel: 0.7, dry: 0.55, time: 28, art: [[0, 0.42, 1, 1]], engines: [{ x: 0, fuel: "methane" }] },
      { name: tr("Nave Starship", "Starship ship"), kind: "upper", fuel: 0.3, dry: 0.3, time: 60, twr: 1.0, art: [], engines: [{ x: 0, fuel: "methane" }] },
    ],
    payloadArt: [[0, 0, 1, 0.42]],
    challenge: { title: tr("Leyenda", "Legend"), targets: { kind: "rings", count: 6 }, maxTime: 170, goal: { type: "raise", altitude: 300 } },
  },
];

export const ROCKETS_BY_ID = ROCKETS.reduce((rocketsById, rocket) => {
  rocketsById[rocket.id] = rocket;
  return rocketsById;
}, {});

export function getRocket(id) {
  return ROCKETS_BY_ID[id] || ROCKETS[0];
}

// The mission as phases: reaching orbit, then the rocket's goal if it has one.
export function getMissionPhases(rocket) {
  return [{ type: "orbit" }, ...(rocket.challenge.goal ? [rocket.challenge.goal] : [])];
}

// What the flight model needs from a rocket besides its stats.
export function getFlightOptions(rocket) {
  return { stages: rocket.stages, phases: getMissionPhases(rocket), dynamics: rocket.dynamics };
}

export function getRocketTextureKey(rocket) {
  return `rocket-${rocket.id}`;
}

export function getRocketImagePath(rocket) {
  return `assets/rockets/${rocket.id}.png`;
}

export function getPatchTextureKey(rocket) {
  return `patch-${rocket.id}`;
}

export function getPatchImagePath(rocket) {
  return `assets/patches/${rocket.id}.webp`;
}

const TARGET_NAMES = tr(
  { rings: ["anillo", "anillos"], parts: ["pieza", "piezas"] },
  { rings: ["ring", "rings"], parts: ["part", "parts"] },
);

export function getTargetName(kind, count) {
  const [one, many] = TARGET_NAMES[kind];
  return count === 1 ? one : many;
}

export function formatSpeed(speed) {
  return `${formatDecimal(speed)} km/s`;
}

function joinClauses(clauses) {
  return clauses.length > 1 ? `${clauses.slice(0, -1).join(", ")} ${tr("y", "and")} ${clauses[clauses.length - 1]}` : clauses[0];
}

export function describeChallenge(challenge) {
  const clauses = [];
  if (challenge.targets) {
    const { kind, count } = challenge.targets;
    clauses.push(`${kind === "rings" ? tr("pasando por los", "flying through all") : tr("recogiendo las", "collecting all")} ${count} ${getTargetName(kind, count)}`);
  }
  if (challenge.hazards) {
    clauses.push(tr("sin chocar con los escombros", "without hitting any debris"));
  }
  if (challenge.maxQ) {
    const { from, to, speed } = challenge.maxQ;
    clauses.push(tr(`sin pasar de ${formatSpeed(speed)} entre ${from} y ${to} km`, `staying under ${formatSpeed(speed)} between ${from} and ${to} km`));
  }
  if (challenge.wind) {
    clauses.push(tr("contra ráfagas de viento", "through gusting winds"));
  }
  if (challenge.night) {
    clauses.push(tr("de noche", "at night"));
  }
  if (challenge.singleBurn) {
    clauses.push(tr("con un solo encendido por etapa", "with a single burn per stage"));
  }
  if (challenge.maxTime) {
    clauses.push(tr(`en menos de ${challenge.maxTime} s`, `in under ${challenge.maxTime} s`));
  }
  if (challenge.minFuel) {
    clauses.push(tr(`con un ${challenge.minFuel}% de combustible o más`, `with ${challenge.minFuel}% fuel or more left`));
  }
  const reach = tr("Llega a la órbita", "Reach orbit");
  const base = clauses.length > 0 ? `${reach} ${joinClauses(clauses)}.` : `${reach}.`;
  return challenge.goal ? `${base} ${describeGoal(challenge.goal)}` : base;
}

// The phase after orbit, as one sentence.
export function describeGoal(goal) {
  if (goal.type === "raise") {
    return tr(`Después, sube a una órbita alta de ${goal.altitude} km.`, `Then climb to a high orbit of ${goal.altitude} km.`);
  }
  if (goal.type === "escape") {
    return tr(`Después, acelera hasta ${formatSpeed(goal.speed)} rumbo a la Luna.`, `Then speed up to ${formatSpeed(goal.speed)}, bound for the Moon.`);
  }
  return "";
}

// Max-Q is forgiven by half a decimal, so it never fails on a speed that the
// tracker shows as equal to the limit.
export const MAX_Q_TOLERANCE = 0.05;

// flight: { success, fuelPercent, time, targetsHit, hazardsHit, maxQSpeed }
// Returns whether the mission is done and, if the orbit was reached but the
// mission was not, why: `missed` is the first reason, `missedAll` every one.
export function evaluateChallenge(challenge, flight) {
  if (!flight.success) {
    return { completed: false, missed: null, missedAll: [] };
  }
  const missed = [];
  if (challenge.targets && flight.targetsHit < challenge.targets.count) {
    const left = challenge.targets.count - flight.targetsHit;
    missed.push(tr(`Te ${left === 1 ? "faltó" : "faltaron"} ${left} ${getTargetName(challenge.targets.kind, left)}.`, `You missed ${left} ${getTargetName(challenge.targets.kind, left)}.`));
  }
  if (challenge.hazards && flight.hazardsHit > 0) {
    missed.push(tr(`Chocaste con ${flight.hazardsHit === 1 ? "un escombro" : `${flight.hazardsHit} escombros`}.`, `You hit ${flight.hazardsHit === 1 ? "a piece of debris" : `${flight.hazardsHit} pieces of debris`}.`));
  }
  if (challenge.maxQ && flight.maxQSpeed > challenge.maxQ.speed + MAX_Q_TOLERANCE) {
    missed.push(tr(`Pasaste de ${formatSpeed(challenge.maxQ.speed)} en la zona de Max-Q.`, `You went over ${formatSpeed(challenge.maxQ.speed)} in the Max-Q zone.`));
  }
  if (challenge.maxTime && flight.time >= challenge.maxTime) {
    missed.push(tr(`Tardaste más de ${challenge.maxTime} s.`, `You took longer than ${challenge.maxTime} s.`));
  }
  if (challenge.minFuel && flight.fuelPercent < challenge.minFuel) {
    missed.push(tr(`Te quedó un ${flight.fuelPercent}% de combustible (mínimo ${challenge.minFuel}%).`, `You had ${flight.fuelPercent}% fuel left (minimum ${challenge.minFuel}%).`));
  }
  return { completed: missed.length === 0, missed: missed[0] || null, missedAll: missed };
}

export function loadSelectedRocketId() {
  try {
    return localStorage.getItem(SELECTED_KEY) || ROCKETS[0].id;
  } catch (error) {
    return ROCKETS[0].id;
  }
}

export function saveSelectedRocketId(id) {
  try {
    localStorage.setItem(SELECTED_KEY, id);
  } catch (error) {
    // The choice just won't persist between visits.
  }
}
