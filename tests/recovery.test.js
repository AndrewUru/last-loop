import test from 'node:test';
import assert from 'node:assert/strict';
import {
  RECOVERIES, RECOVERY, createRecoveryState, getLandingStart, getRecovery, getRecoveryGuidance, stepRecovery,
} from '../src/game/systems/Recovery.js';
import { createLandingState, evaluateLanding, stepLanding } from '../src/game/systems/LandingModel.js';
import { ROCKETS_BY_ID } from '../src/game/data/rockets.js';
import { describeRecovery } from '../src/game/systems/FlightReport.js';

const DT = 1 / 60;
const recoveries = Object.values(RECOVERIES);

// A pilot who follows the marker, `lag` steps late.
function fall(recovery, { lag = 12, boost = true, brake = true, staging = 'good' } = {}) {
  const s = createRecoveryState(recovery, { staging });
  const queue = [];
  let braking = false;
  for (let i = 0; i < 60 * 95 && !s.result; i++) {
    const error = getRecoveryGuidance(s) - s.angle;
    let throttle = 0;
    if (s.phase === 'return') {
      throttle = boost && Math.abs(s.impactX) > RECOVERY.onCourse && Math.abs(error) < 0.3 ? 1 : 0;
    } else {
      braking = brake && s.heat > (braking ? 0.5 : 0.75);
      throttle = braking ? 1 : 0;
    }
    queue.push({ throttle, steer: Math.abs(error) > 0.08 ? Math.sign(error) : 0 });
    stepRecovery(s, DT, queue[Math.max(0, queue.length - 1 - lag)]);
  }
  return s;
}

function land(level, seed) {
  let n = seed * 9301 + 49297;
  const rng = () => ((n = (n * 9301 + 49297) % 233280) / 233280);
  const s = createLandingState(level, rng);
  for (let i = 0; i < 12000 && !s.result; i++) {
    const target = -Math.min(26, Math.sqrt(2 * 2.4 * Math.max(0, s.altitude - 2)) + 1);
    const lean = s.altitude < 20 ? -(s.vx - s.padVx) * 0.3 : (s.padX - s.x) * 0.05 - (s.vx - s.padVx) * 0.45;
    stepLanding(s, 1 / 120, { thrust: s.vy < target, steer: Math.max(-1, Math.min(1, lean * 4 - s.angle * 6)) }, level);
  }
  return s;
}

test('every booster that comes home belongs to a rocket and has its invitation', () => {
  for (const recovery of recoveries) {
    assert.ok(ROCKETS_BY_ID[recovery.rocketId]);
    assert.ok(describeRecovery(recovery.rocketId).text);
  }
  assert.equal(getRecovery('soyuz'), null);
  assert.equal(describeRecovery('soyuz'), null);
});

test('following the marker brings every booster down over its target', () => {
  for (const recovery of recoveries) {
    for (const lag of [0, 12, 20]) {
      const s = fall(recovery, { lag });
      assert.equal(s.result, 'handover', `${recovery.rocketId}/${lag}: ${s.reason}`);
      assert.ok(s.hull > 0.5, recovery.rocketId);
      assert.ok(s.time < 45);
    }
  }
});

test('skipping the return burn or the entry burn loses the booster', () => {
  for (const recovery of recoveries) {
    assert.equal(fall(recovery, { boost: false }).result, 'lost', recovery.rocketId);
    const burned = fall(recovery, { brake: false });
    assert.equal(burned.result, 'lost', recovery.rocketId);
    assert.equal(burned.hull, 0);
  }
});

test('a clean separation on the way up leaves more fuel for the way down', () => {
  const [recovery] = recoveries;
  const fuel = staging => createRecoveryState(recovery, { staging }).fuel;
  assert.ok(fuel('perfect') > fuel('good') && fuel('good') > fuel('late'));
});

test('the whole way home can be flown, whatever the fall left for the landing', () => {
  for (const recovery of recoveries) {
    let wins = 0;
    for (let seed = 0; seed < 10; seed++) {
      const level = getLandingStart(recovery, fall(recovery, { lag: seed * 2 }));
      assert.ok(level.fuel >= 15 && level.fuel <= 23);
      if (land(level, seed).result.success) wins++;
    }
    assert.ok(wins >= 7, `${recovery.rocketId}: ${wins}/10`);
  }
});

test('the tower only catches what is well centred', () => {
  const s = { ...createLandingState(), x: 18, vx: 0, vy: -2 };
  assert.equal(evaluateLanding(s).success, true);
  assert.equal(evaluateLanding(s, RECOVERIES.starship.level).success, false);
  assert.equal(evaluateLanding({ ...s, x: 8 }, RECOVERIES.starship.level).success, true);
});

test('landing throttle is proportional, in push and in fuel', () => {
  const full = createLandingState();
  const half = createLandingState();
  stepLanding(full, 0.1, { thrust: 1 });
  stepLanding(half, 0.1, { thrust: 0.5 });
  assert.ok(half.fuelRemaining > full.fuelRemaining && half.vy < full.vy);
});
