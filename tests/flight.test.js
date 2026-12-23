import test from 'node:test';
import assert from 'node:assert/strict';
import { ROCKETS, getFlightOptions, getMissionPhases } from '../src/game/data/rockets.js';
import FlightPredictor from '../src/game/systems/FlightPredictor.js';
import FlightSimulator from '../src/game/systems/FlightSimulator.js';
import FlightModel from '../src/game/systems/FlightModel.js';
import { buildStages } from '../src/game/systems/Staging.js';
import { planIncidents } from '../src/game/systems/Incidents.js';
import { DYNAMICS, planBeacons, scorePrecision } from '../src/game/systems/FlightDynamics.js';

const STEP = 1000 / 30;

// Flies with full throttle along the guidance arrow; `separate` decides when to drop stages.
function fly(rocket, { separate = true, maxSeconds = 600 } = {}) {
  const sim = new FlightSimulator(rocket.stats, getFlightOptions(rocket));
  let s = sim.state;
  for (let i = 0; i < maxSeconds * 30 && !s.result; i += 1) {
    const aligned = s.missionPhase === 0 || Math.abs(s.guidanceError) < 0.2;
    const coast = s.cutEngineCue || !aligned;
    s = sim.update(STEP, {
      engineOn: !coast, throttle: coast ? 0 : 1,
      steer: Math.max(-1, Math.min(1, s.guidanceError * 4)),
      separate: separate && s.separationCue,
    });
  }
  return s;
}

test('every rocket completes its orbital phases with a guidance pilot', () => {
  for (const rocket of ROCKETS) {
    const p = FlightPredictor.predict(rocket.stats, getFlightOptions(rocket));
    assert.equal(p.success, true, `${rocket.id}: ${p.reason}`);
    assert.ok(p.separations >= 1, `${rocket.id} should need at least one separation`);
    assert.equal(p.phaseTimes.length, getMissionPhases(rocket).length - 1, `${rocket.id} phases`);
  }
});

test('a slow, imprecise pilot still reaches the high orbits', () => {
  for (const rocket of ROCKETS.filter(r => r.challenge.goal?.type === 'raise')) {
    const sim = new FlightSimulator(rocket.stats, getFlightOptions(rocket));
    let s = sim.state;
    const seen = [];
    for (let i = 0; i < 600 * 30 && !s.result; i += 1) {
      // Reacts 0.6 s late, steers fully or not at all and burns even when turned away.
      seen.push({ error: s.guidanceError, coast: s.cutEngineCue, separate: s.separationCue });
      const { error, coast, separate } = seen[Math.max(0, seen.length - 19)];
      // Rockets with air load need the throttle eased around Max-Q.
      const throttle = s.airLoad > 0.85 ? 0.55 : 1;
      s = sim.update(STEP, { engineOn: !coast, throttle: coast ? 0 : throttle, steer: s.rcsActive || Math.abs(error) < 0.25 ? 0 : Math.sign(error), separate });
    }
    assert.equal(s.result, 'success', `${rocket.id}: ${s.reason}`);
  }
});

test('out of fuel on the way to the high orbit still arrives; going nowhere fails', () => {
  const rocket = ROCKETS.find(r => r.id === 'shuttle');
  const coast = verticalVelocity => {
    const sim = new FlightSimulator(rocket.stats, getFlightOptions(rocket));
    Object.assign(sim.state, {
      launched: true, missionPhase: 1, time: 100, altitude: 200, horizontalVelocity: 6.1, verticalVelocity,
      stage: 1, fuelRemaining: 0, stageFuel: [0, 0],
    });
    for (let i = 0; i < 30 * 200 && !sim.state.result; i += 1) sim.update(STEP, {});
    return sim.state;
  };
  assert.equal(coast(1).result, 'success');
  assert.equal(coast(0).failure, 'no_fuel');
});

test('no rocket gets through its mission without dropping a stage', () => {
  for (const rocket of ROCKETS) {
    const s = fly(rocket, { separate: false });
    assert.notEqual(s.result, 'success', `${rocket.id} finished on its first stage`);
  }
});

test('missions last longer than the old orbit-only flights', () => {
  const long = ROCKETS.filter(r => r.challenge.goal);
  assert.ok(long.length >= 6);
  for (const rocket of long) {
    const p = FlightPredictor.predict(rocket.stats, getFlightOptions(rocket));
    assert.ok(p.time > 90, `${rocket.id}: ${p.time.toFixed(0)} s`);
  }
});

test('separating drops the empty stage, its mass and switches the burning stage', () => {
  const rocket = ROCKETS.find(r => r.id === 'saturn-v');
  const sim = new FlightSimulator(rocket.stats, getFlightOptions(rocket));
  const s = sim.state;
  s.launched = true;
  const before = sim.model.getCurrentMass(s);
  assert.equal(sim.model.separateStage(s), 0);
  assert.equal(s.stage, 1);
  assert.ok(sim.model.getCurrentMass(s) < before);
  assert.equal(s.fuelRemaining, s.stageFuel[1]);
  assert.equal(s.stageCapacity, sim.model.stages[1].fuel);
  // The last stage cannot be dropped.
  sim.model.separateStage(s);
  assert.equal(sim.model.separateStage(s), -1);
  assert.equal(s.stage, 2);
});

test('an empty stage cues separation and does not count as running out of fuel', () => {
  const rocket = ROCKETS.find(r => r.id === 'falcon-9');
  const sim = new FlightSimulator(rocket.stats, getFlightOptions(rocket));
  let s = sim.state;
  for (let i = 0; i < 30 * 60 && !s.separationCue; i += 1) {
    s = sim.update(STEP, { engineOn: true, throttle: s.airLoad > 0.85 ? 0.55 : 1, steer: Math.max(-1, Math.min(1, s.guidanceError * 4)) });
  }
  assert.equal(s.separationCue, true);
  assert.ok(s.totalFuel > 1);
  for (let i = 0; i < 30 * 3; i += 1) s = sim.update(STEP, { engineOn: true, throttle: 1 });
  assert.notEqual(s.failure, 'no_fuel');
});

test('single-stage rockets keep their old numbers', () => {
  const stats = { mass: 50, fuel: 120, fuelUse: 1.65, twr: 1.6 };
  const { stages, payloadDry } = buildStages(stats);
  assert.equal(stages.length, 1);
  assert.equal(stages[0].fuel, 120);
  assert.ok(Math.abs(stages[0].thrust - 1.6 * 0.196 * 50) < 1e-9);
  assert.ok(payloadDry > 0);
});

test('flight advances the same time and trajectory at 15, 20, 30, 60 and 144 FPS', () => {
  const rocket = ROCKETS[0];
  const states = [15, 20, 30, 60, 144].map(fps => {
    const sim = new FlightSimulator(rocket.stats, getFlightOptions(rocket));
    for (let frame = 0; frame < fps * 10; frame += 1) {
      sim.update(1000 / fps, { engineOn: true, throttle: 1, steer: 0 });
    }
    assert.ok(Math.abs(sim.state.time - 10) < 1e-8, `${fps} FPS: ${sim.state.time} s`);
    return sim.state;
  });
  for (const state of states.slice(1)) {
    for (const field of ['altitude', 'verticalVelocity', 'fuelRemaining']) {
      assert.ok(Math.abs(state[field] - states[0][field]) < 1e-8, field);
    }
  }
});

test('a separation press drops exactly one stage during a slow frame', () => {
  const rocket = ROCKETS.find(r => r.id === 'saturn-v');
  const sim = new FlightSimulator(rocket.stats, getFlightOptions(rocket));
  Object.assign(sim.state, { launched: true, altitude: 20 });
  sim.update(100, { separate: true });
  assert.equal(sim.state.stage, 1);
  assert.ok(Math.abs(sim.state.time - 0.1) < 1e-8);
});

test('a separation press between physics ticks is kept until the next tick', () => {
  const rocket = ROCKETS.find(r => r.id === 'saturn-v');
  const sim = new FlightSimulator(rocket.stats, getFlightOptions(rocket));
  Object.assign(sim.state, { launched: true, altitude: 20 });
  sim.update(1, { separate: true });
  sim.update(9, { separate: false });
  assert.equal(sim.state.stage, 1);
});

test('a long background stall is bounded and does not leave a catch-up backlog', () => {
  const sim = new FlightSimulator(ROCKETS[0].stats, getFlightOptions(ROCKETS[0]));
  sim.update(60_000);
  assert.ok(Math.abs(sim.state.time - 0.25) < 1e-8);
  sim.update(100);
  assert.ok(Math.abs(sim.state.time - 0.35) < 1e-8);
});

test('short steering taps make small corrections and release holds the heading', () => {
  for (const rocket of ROCKETS) {
    for (const direction of [-1, 1]) {
      const model = new FlightModel(rocket.stats, getFlightOptions(rocket));
      const state = model.createInitialState();
      const initial = state.localOrientation;
      state.steerInput = direction;
      for (let tick = 0; tick < 12; tick += 1) model.updateOrientation(state, 1 / 120);
      const degrees = direction * (state.localOrientation - initial) * 180 / Math.PI;
      assert.ok(degrees > 0.5 && degrees < 3, `${rocket.id}: 100 ms tap turned ${degrees} degrees`);

      const releasedHeading = state.localOrientation;
      state.steerInput = 0;
      for (let tick = 0; tick < 120; tick += 1) model.updateOrientation(state, 1 / 120);
      assert.equal(state.localOrientation, releasedHeading, `${rocket.id}: drift after release`);
      assert.equal(state.angularVelocity, 0);
    }
  }
});

test('reversing a held turn moves in the new direction on the next physics tick', () => {
  for (const rocket of ROCKETS) {
    for (const direction of [-1, 1]) {
      const model = new FlightModel(rocket.stats);
      const state = model.createInitialState();
      state.steerInput = direction;
      for (let tick = 0; tick < 60; tick += 1) model.updateOrientation(state, 1 / 120);
      assert.ok(Math.abs(state.angularVelocity) > model.turnRate * 0.99);
      const before = state.localOrientation;
      state.steerInput = -direction;
      model.updateOrientation(state, 1 / 120);
      assert.ok((state.localOrientation - before) * direction < 0, `${rocket.id}: reversed turn`);
    }
  }
});

test('holding a turn respects pitch limits and can reverse away from them immediately', () => {
  const model = new FlightModel(ROCKETS[0].stats);
  for (const missionPhase of [0, 1]) {
    for (const direction of [-1, 1]) {
      const state = model.createInitialState();
      Object.assign(state, { missionPhase, steerInput: direction });
      for (let tick = 0; tick < 1200; tick += 1) model.updateOrientation(state, 1 / 120);
      const limit = direction < 0 ? model.maxPitchUp : missionPhase > 0 ? model.maxPitchDownInOrbit : model.maxPitchDown;
      assert.equal(state.localOrientation, limit);
      assert.equal(state.angularVelocity, 0);
      state.steerInput = -direction;
      model.updateOrientation(state, 1 / 120);
      assert.ok((state.localOrientation - limit) * direction < 0);
    }
  }
});

test('releasing steering cancels pilot momentum but preserves atmospheric gusts', () => {
  const model = new FlightModel(ROCKETS[0].stats, { wind: 0.3 });
  const state = model.createInitialState();
  state.angularVelocity = model.turnRate;
  const before = state.localOrientation;
  model.updateOrientation(state, 1 / 120);
  assert.equal(state.localOrientation, before);
  model.applyWind(state, 1 / 120);
  assert.notEqual(state.localOrientation, before);
});

test('steering, reversal and release produce the same flight across frame rates', () => {
  const states = [15, 20, 30, 60, 144].map(fps => {
    const sim = new FlightSimulator(ROCKETS[0].stats);
    Object.assign(sim.state, { launched: true, altitude: 80 });
    for (const steer of [1, 0, -1, 0]) {
      for (let frame = 0; frame < fps; frame += 1) {
        sim.update(1000 / fps, { engineOn: true, throttle: 1, steer });
      }
    }
    assert.equal(sim.state.result, null);
    return sim.state;
  });
  for (const state of states.slice(1)) {
    for (const field of ['localOrientation', 'angularVelocity', 'altitude', 'horizontalVelocity', 'verticalVelocity', 'fuelRemaining']) {
      assert.ok(Math.abs(state[field] - states[0][field]) < 1e-8, field);
    }
  }
});

// --- Flight with decisions (systems/FlightDynamics.js) ---

function flyDecisions({ easeAt = 0.85, separateAt = 0, fairingAt = 0, slide = () => 0 } = {}) {
  const rocket = ROCKETS.find(r => r.id === 'falcon-9');
  const sim = new FlightSimulator(rocket.stats, getFlightOptions(rocket));
  let s = sim.state;
  for (let i = 0; i < 60 * 200 && !s.result; i += 1) {
    const coast = s.cutEngineCue;
    const due = s.timingCue && s.timingCue.seconds <= (s.timingCue.type === 'stage' ? separateAt : fairingAt);
    s = sim.update(1000 / 60, {
      engineOn: !coast, throttle: coast ? 0 : s.airLoad > easeAt ? 0.55 : 1,
      steer: s.rcsActive ? slide(s) : Math.max(-1, Math.min(1, s.guidanceError * 4)), separate: due,
    });
  }
  return s;
}

test('ignoring Max-Q breaks the rocket up; easing off in time keeps the hull whole', () => {
  assert.equal(flyDecisions({ easeAt: Infinity }).failure, 'breakup');
  const careful = flyDecisions();
  assert.equal(careful.result, 'success', careful.reason);
  assert.equal(careful.hull, 1);
  const late = flyDecisions({ easeAt: 1.03 });
  assert.equal(late.result, 'success', late.reason);
  assert.ok(late.hull > 0.2 && late.hull < 1);
});

test('separations are rated by how close they are to the ideal moment', () => {
  assert.deepEqual(flyDecisions().timings, { staging: 'perfect', fairing: 'perfect' });
  assert.deepEqual(flyDecisions({ separateAt: 1.5, fairingAt: 1.5 }).timings, { staging: 'good', fairing: 'good' });
  const late = flyDecisions({ separateAt: -2.5, fairingAt: -3 });
  assert.deepEqual(late.timings, { staging: 'late', fairing: 'late' });
  assert.equal(late.result, 'success', late.reason);
});

test('however much the pilot eases off, the flight still stages and drops its fairing', () => {
  for (const easeAt of [0, 0.6, 0.75, 0.9, 1]) {
    const s = flyDecisions({ easeAt });
    assert.equal(s.result, 'success', `${easeAt}: ${s.reason}`);
    assert.ok(s.timings.staging && s.timings.fairing, String(easeAt));
  }
});

test('sliding with the thrusters while coasting never costs the mission', () => {
  for (const slide of [() => 1, () => -1, s => Math.sign(Math.sin(s.time))]) {
    const s = flyDecisions({ slide });
    assert.equal(s.result, 'success', s.reason);
  }
});

test('beacons sit on both sides of the coast, within reach of the thrusters', () => {
  const rocket = ROCKETS.find(r => r.id === 'falcon-9');
  const sim = new FlightSimulator(rocket.stats, getFlightOptions(rocket));
  let s = sim.state;
  const phases = {};
  for (let i = 0; i < 60 * 200 && !s.result; i += 1) {
    if (s.rcsActive && !phases[s.missionPhase]) phases[s.missionPhase] = planBeacons(sim.model, s);
    const coast = s.cutEngineCue;
    s = sim.update(1000 / 60, { engineOn: !coast, throttle: coast ? 0 : s.airLoad > 0.85 ? 0.55 : 1, steer: s.rcsActive ? 0 : Math.max(-1, Math.min(1, s.guidanceError * 4)), separate: s.separationCue });
  }
  assert.ok(phases[0].length >= 2, 'climb to orbit');
  assert.ok(phases[1].length >= 3, 'climb to high orbit');
  assert.ok(DYNAMICS.rcsSpeed * DYNAMICS.beaconSpacing > DYNAMICS.beaconOffset * 2);
});

test('flight precision scores the skills the flight asked for and hands out medals', () => {
  const jettison = { name: 'Cofia', quality: 'perfect' };
  assert.equal(scorePrecision({ stagings: ['perfect', 'perfect'], jettison, beacons: 5, beaconsHit: 5 }).total, 100);
  assert.equal(scorePrecision({ stagings: ['perfect'] }).total, 100);
  const poor = scorePrecision({ stagings: ['late'], jettison: { name: 'Cofia', quality: null }, hull: 0.4, beacons: 5, incidents: [{ result: 'torn' }] });
  assert.equal(poor.total, 12);
  assert.equal(poor.medal, null);
});

// --- Incidents (systems/Incidents.js) ---

const seeded = seed => () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; };

// Reacts `delay` seconds after the alarm, or never.
function flyWithIncidents(rocket, incidents, delay = 0.8) {
  const sim = new FlightSimulator(rocket.stats, { ...getFlightOptions(rocket), incidents });
  let s = sim.state;
  let easing = false;
  let off = 0;
  for (let i = 0; i < 60 * 300 && !s.result; i += 1) {
    easing = s.airLoad > (easing ? 0.8 : 0.92);
    const acting = s.incident && s.incident.elapsed > delay ? s.incident.type : null;
    off = acting === 'engine' ? off + 1 : 0;
    const aligned = s.missionPhase === 0 || Math.abs(s.guidanceError) < 0.2;
    const coast = s.cutEngineCue || !aligned || (off > 0 && off < 30);
    const steering = s.incident?.type !== 'panel' || acting;
    s = sim.update(1000 / 60, {
      engineOn: !coast, throttle: coast ? 0 : easing || acting === 'leak' ? 0.55 : 1,
      steer: s.rcsActive || !steering ? 0 : Math.abs(s.guidanceError) > 0.06 ? Math.sign(s.guidanceError) : 0,
      separate: s.separationCue || (s.timingCue?.type === 'fairing' && s.timingCue.seconds <= 0),
    });
  }
  return s;
}

test('every rocket can be saved from whatever goes wrong', () => {
  for (const rocket of ROCKETS) {
    for (let seed = 1; seed <= 12; seed += 1) {
      const incidents = planIncidents(rocket, { random: seeded(seed * 7919) });
      assert.equal(incidents.length, rocket.dynamics.risk, rocket.id);
      const s = flyWithIncidents(rocket, incidents);
      const label = `${rocket.id}/${seed}: ${incidents.map(i => i.type)}`;
      assert.equal(s.result, 'success', `${label}: ${s.reason}`);
      assert.ok(s.incidentLog.every(({ result }) => result === 'fixed'), label);
    }
  }
});

test('ignoring an incident has a price', () => {
  const rocket = ROCKETS.find(r => r.id === 'ariane-5');
  const alone = (type, delay) => flyWithIncidents(rocket, [{ type, stage: 0, fuel: 0.7, side: 1 }], delay);
  assert.ok(alone('leak', Infinity).totalFuel < alone('leak').totalFuel || alone('leak', Infinity).failure);
  const torn = alone('panel', Infinity);
  assert.equal(torn.incidentLog[0].result, 'torn');
  assert.ok(torn.hull < 0.8);
  assert.equal(alone('engine', Infinity).incidentLog[0].result, 'dropped');
});

test('the first flight has no incidents, and single-burn missions never ask for a relight', () => {
  assert.deepEqual(planIncidents(ROCKETS[0], { firstFlight: true }), []);
  const heavy = ROCKETS.find(r => r.id === 'falcon-heavy');
  for (let seed = 1; seed < 40; seed += 1) {
    assert.ok(planIncidents(heavy, { random: seeded(seed) }).every(({ type }) => type !== 'engine'));
  }
});
