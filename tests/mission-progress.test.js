import test from 'node:test';
import assert from 'node:assert/strict';
import { ROCKETS, ROCKETS_BY_ID, evaluateChallenge, getMissionPhases } from '../src/game/data/rockets.js';
import { getMissionPhaseChip, getMissionStarChip } from '../src/game/systems/MissionProgress.js';

const counters = { targetsHit: 0, hazardsHit: 0, maxQSpeed: 0 };
const state = { missionPhase: 0, time: 0, result: null };
const star = (id, changes = {}, stats = {}, fuel = 100) =>
  getMissionStarChip(ROCKETS_BY_ID[id].challenge, { ...state, ...changes }, { ...counters, ...stats }, fuel);

test('phase tracker follows orbital, high orbit and lunar objectives', () => {
  for (const id of ['soyuz', 'shuttle', 'saturn-v']) {
    const missionPhases = getMissionPhases(ROCKETS_BY_ID[id]);
    assert.match(getMissionPhaseChip({ ...state, missionPhases })[0], /Fase 1\/\d · Alcanza la órbita/);
    if (missionPhases.length > 1) {
      const current = getMissionPhaseChip({ ...state, missionPhases, missionPhase: 1 });
      assert.match(current[0], id === 'shuttle' ? /Fase 2\/2 · Sube a 300 km/ : /Fase 2\/2 · Luna · 10,0 km\/s/);
    }
    const final = { ...state, missionPhases, missionPhase: missionPhases.length - 1, result: 'success' };
    assert.equal(getMissionPhaseChip(final)[1], 'good');
    assert.equal(getMissionPhaseChip({ ...final, result: 'failure' })[1], 'bad');
  }
});

test('uncollected targets do not prematurely forfeit the star', () => {
  for (const id of ['electron', 'shuttle', 'starship']) {
    assert.equal(star(id, { time: 20 })[1], 'info');
    assert.equal(star(id, { missionPhase: 1, time: 100 })[1], 'info');
    assert.equal(star(id, { result: 'success', time: 100 })[1], 'bad');
    const targetsHit = ROCKETS_BY_ID[id].challenge.targets.count;
    assert.equal(star(id, { result: 'success', time: 100 }, { targetsHit })[1], 'good');
  }
});

test('irreversible star violations are visible immediately, with exact judging boundaries', () => {
  assert.equal(star('sls', {}, { hazardsHit: 0 })[1], 'info');
  assert.match(star('sls', {}, { hazardsHit: 1 })[0], /Sin estrella · choque/);
  assert.equal(star('ariane-5', {}, { maxQSpeed: 2.05 })[1], 'info');
  assert.match(star('ariane-5', {}, { maxQSpeed: 2.051 })[0], /Sin estrella · límite Max-Q/);
  assert.equal(star('starship', { time: 169.99 })[1], 'info');
  assert.match(star('starship', { time: 170 })[0], /Sin estrella · tiempo agotado/);
  assert.equal(star('falcon-9', {}, {}, 12)[1], 'info');
  assert.match(star('falcon-9', {}, {}, 11)[0], /Sin estrella · reserva insuficiente/);
});

test('finishing all phases does not claim a star when a challenge requirement was missed', () => {
  for (const rocket of ROCKETS) {
    for (const success of [true, false]) {
      for (const time of [100, 180]) {
        const flight = { success, time, fuelPercent: 11, targetsHit: 3, hazardsHit: 1, maxQSpeed: 2.1 };
        const expected = evaluateChallenge(rocket.challenge, flight).completed;
        const chip = getMissionStarChip(rocket.challenge, { ...state, result: success ? 'success' : 'failure', time }, flight, 11);
        assert.equal(chip[1] === 'good', expected, `${rocket.id} at ${time}: ${success}`);
      }
    }
  }
});
