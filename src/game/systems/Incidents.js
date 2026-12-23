import { tr } from "../i18n.js";

// Things that go wrong on the way up. Each one is fixed with the controls the
// pilot already has, and has a price if it is ignored:
//   leak    fuel sprays out of the tank. Easing the throttle lowers the
//           pressure until the valve seals
//   panel   a loose panel shakes the rocket off course. Holding the heading
//           lets it settle; otherwise it tears off and damages the hull
//   engine  the engine loses power. Cutting it and lighting it again fixes it
export const INCIDENTS = {
  leak: { name: tr("Fuga de combustible", "Fuel leak"), drain: 0.03, push: 0.05, sealTime: 2.2, throttle: 0.65 },
  panel: { name: tr("Pieza suelta", "Loose panel"), pull: 0.34, settleTime: 2.6, timeout: 7, heading: 0.14, damage: 0.25, scar: 0.05 },
  engine: { name: tr("Fallo de motor", "Engine trouble"), power: 0.45, offTime: 0.35 },
};

// What can happen on this flight. Decided before launch, and tied to the fuel
// left in a stage so it never lands on the pad or on top of a separation.
// risk: how many incidents the rocket may have (rockets.js).
export function planIncidents(rocket, { firstFlight = false, random = Math.random } = {}) {
  const risk = firstFlight ? 0 : rocket.dynamics?.risk || 0;
  const between = (from, to) => from + (to - from) * random();
  const relight = !rocket.challenge.singleBurn;
  const stages = rocket.stages.length;
  const slots = [
    { stage: 0, fuel: between(0.62, 0.76), types: ["leak", "panel", ...(relight ? ["engine"] : [])] },
    stages > 2
      ? { stage: 1, fuel: between(0.45, 0.7), types: ["leak", ...(relight ? ["engine"] : [])] }
      : { stage: 0, fuel: between(0.27, 0.32), types: ["leak", ...(relight ? ["engine"] : [])] },
  ];
  // With a single incident, either moment will do.
  const chosen = risk >= 2 ? slots : risk === 1 ? [slots[random() < 0.6 ? 0 : 1]] : [];
  const used = new Set();
  return chosen.map(({ stage, fuel, types }) => {
    const fresh = types.filter((type) => !used.has(type));
    const options = fresh.length ? fresh : types;
    const type = options[Math.min(options.length - 1, Math.floor(random() * options.length))];
    used.add(type);
    return { type, stage, fuel, side: random() < 0.5 ? -1 : 1 };
  });
}

function close(state, result) {
  const { type, side } = state.incident;
  state.incidentLog.push({ type, result, time: state.time });
  if (result === "torn") {
    state.hull = Math.max(0.05, state.hull - INCIDENTS.panel.damage);
    state.scar = side;
  }
  state.incident = null;
}

function start(state) {
  const share = state.fuelRemaining / Math.max(state.stageCapacity, 0.001);
  const index = state.pendingIncidents.findIndex((next) => next.stage === state.stage && share <= next.fuel);
  if (index < 0 || state.throttle <= 0) return;
  const [next] = state.pendingIncidents.splice(index, 1);
  // Reached too late to be dealt with: let it go.
  if (share < 0.12) return;
  state.incident = { type: next.type, side: next.side, elapsed: 0, progress: 0, offTime: 0 };
}

// Called on every step of the flight model, once the rocket has lifted off.
export function updateIncidents(state, dt) {
  // A torn panel leaves the rocket pulling to one side while there is air.
  if (state.scar) state.localOrientation += state.scar * INCIDENTS.panel.scar * state.atmosphereDensity * dt;
  if (!state.incident) {
    if (state.pendingIncidents.length) start(state);
    return;
  }
  const incident = state.incident;
  incident.elapsed += dt;
  // The trouble goes away with the stage it was in.
  if (incident.stage === undefined) incident.stage = state.stage;
  if (incident.stage !== state.stage || state.fuelRemaining <= 0.01) {
    close(state, incident.type === "panel" ? "fixed" : "dropped");
    return;
  }

  if (incident.type === "leak") {
    const { drain, push, sealTime, throttle } = INCIDENTS.leak;
    state.fuelRemaining = Math.max(0, state.fuelRemaining - state.stageCapacity * drain * (1 - incident.progress * 0.6) * dt);
    state.localOrientation += incident.side * push * dt;
    const easing = state.throttle <= throttle;
    incident.progress = Math.min(1, Math.max(0, incident.progress + (easing ? dt / sealTime : -dt / (sealTime * 2))));
    if (incident.progress >= 1) close(state, "fixed");
  } else if (incident.type === "panel") {
    const { pull, settleTime, timeout, heading } = INCIDENTS.panel;
    state.localOrientation += incident.side * pull * (0.65 + 0.35 * Math.sin(incident.elapsed * 5)) * (1 - incident.progress * 0.5) * dt;
    if (Math.abs(state.guidanceError) < heading) incident.progress = Math.min(1, incident.progress + dt / settleTime);
    if (incident.progress >= 1) close(state, "fixed");
    else if (incident.elapsed >= timeout) close(state, "torn");
  } else {
    // Off for a moment, then lit again.
    if (state.throttle > 0) {
      if (incident.progress >= 1) close(state, "fixed");
      else incident.offTime = 0;
    } else {
      incident.offTime += dt;
      incident.progress = Math.min(1, incident.offTime / INCIDENTS.engine.offTime);
    }
  }
}

// Share of its thrust the engine really gives.
export function getEngineHealth(state) {
  return state.incident?.type === "engine" ? INCIDENTS.engine.power : 1;
}
