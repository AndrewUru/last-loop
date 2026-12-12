import test from 'node:test';
import assert from 'node:assert/strict';
import { createFlightJournal } from '../src/game/systems/FlightJournal.js';
import { buildFlightReport } from '../src/game/systems/FlightReport.js';
import { ROCKETS } from '../src/game/data/rockets.js';

const storage = () => {
  const data = new Map();
  return { getItem: key => data.get(key) ?? null, setItem: (key, value) => data.set(key, value) };
};
const result = (time, achieved = true, orbited = achieved) => ({
  time, success: achieved, maxAltitude: 180, fuelPercent: 20,
  challenge: { achieved, orbited, unlocked: null, missedAll: [] },
});

test('the journal compares only completed missions and rounds like the result display', () => {
  const journal = createFlightJournal(storage());
  assert.equal(journal.record('soyuz', result(20, false, true)).newBest, false);
  assert.equal(journal.getBestTime('soyuz'), null);
  const first = journal.record('soyuz', result(100.04));
  assert.equal(first.newBest, true);
  assert.equal(first.previousBest, null);
  assert.equal(journal.record('soyuz', result(100.01)).newBest, false);
  const faster = journal.record('soyuz', result(99.9));
  assert.equal(faster.improvement, .1);
  assert.equal(faster.previousBest, 100);
  assert.equal(journal.record('soyuz', result(3, false)).newBest, false);
  assert.equal(journal.getBestTime('soyuz'), 99.9);
});

test('recent flights are bounded but records survive rollover and reload', () => {
  const store = storage();
  const journal = createFlightJournal(store);
  journal.record('soyuz', result(80));
  for (let i = 0; i < 15; i++) journal.record('soyuz', result(100 + i, false));
  const restored = createFlightJournal(store);
  assert.equal(restored.getRecent().length, 12);
  assert.equal(restored.getRecent()[0].time, 114);
  assert.equal(restored.getBestTime('soyuz'), 80);
  assert.equal(restored.record('soyuz', result(79)).entry.number, 17);
});

test('blocked writes preserve this session rather than reverting to an old stored diary', () => {
  const store = storage();
  createFlightJournal(store).record('soyuz', result(100));
  store.setItem = () => { throw new Error('QuotaExceeded'); };
  const journal = createFlightJournal(store);
  journal.record('soyuz', result(90));
  assert.equal(journal.getBestTime('soyuz'), 90);
  assert.equal(journal.record('soyuz', result(80)).improvement, 10);
  assert.equal(journal.getRecent().length, 3);
});

test('malformed storage and invalid flight data do not break or pollute the journal', () => {
  const journal = createFlightJournal({ getItem: () => '{', setItem() {} });
  assert.deepEqual(journal.getRecent(), []);
  assert.equal(journal.record('__proto__', result(80)), null);
  assert.equal(journal.record('soyuz', result(Infinity)), null);
  assert.equal(journal.record('soyuz', result(-1)), null);
  assert.equal(journal.record('soyuz', result(80)).newBest, true);
});

test('partial orbit offers the newly unlocked rocket and a retry for the missing star', () => {
  const partial = { ...result(100, false, true), challenge: {
    achieved: false, orbited: true, unlocked: ROCKETS[3], missed: 'Faltan piezas', missedAll: ['Faltan piezas'],
  } };
  const report = buildFlightReport(ROCKETS[2], partial);
  assert.equal(report.badge, 'ÓRBITA CONSEGUIDA');
  assert.equal(report.primaryIsNext, true);
  assert.match(report.primary, /Energía/);
  assert.equal(report.secondary, 'Reintentar por la estrella');
  assert.deepEqual(report.missed, ['Faltan piezas']);
  assert.equal(report.record, null);
});

test('an unsuccessful flight after orbit can advance, but a failed launch cannot', () => {
  const afterOrbit = result(100, false, true);
  afterOrbit.challenge.unlocked = ROCKETS[2];
  const next = buildFlightReport(ROCKETS[1], afterOrbit);
  assert.equal(next.primaryIsNext, true);
  assert.equal(next.secondary, 'Reintentar por la estrella');
  const failed = buildFlightReport(ROCKETS[0], result(20, false, false));
  assert.equal(failed.primaryIsNext, false);
  assert.equal(failed.primary, 'Volver a intentarlo');
  assert.equal(failed.secondary, 'Volver al hangar');
});

test('a repeated orbit without a new unlock keeps the missing star as its next goal', () => {
  const report = buildFlightReport(ROCKETS[2], result(100, false, true));
  assert.equal(report.primaryIsNext, false);
  assert.equal(report.primary, 'Volver a intentarlo');
  assert.equal(report.secondary, 'Volver al hangar');
});

test('the flight timeline uses observed events in order, and records unlock a direct next flight', () => {
  const completed = result(80);
  completed.challenge.unlocked = ROCKETS[1];
  const report = buildFlightReport(ROCKETS[0], completed, {
    journal: { newBest: true, previousBest: 90, improvement: 10 },
    invitation: { rocketId: 'soyuz', time: 95 },
    log: { events: [{ evento: 'Espacio', tiempo_s: 60 }, { evento: 'Despegue', tiempo_s: 1 }],
      separations: [{ etapa: 'Central', tiempo_s: 40 }] },
  });
  assert.deepEqual(report.timeline.map(event => event.time), [1, 40, 60, 80]);
  assert.match(report.record, /10,0 s más rápido/);
  assert.match(report.invitation, /Reto superado/);
  assert.equal(report.primaryIsNext, true);
  assert.match(report.primary, /Saturno V/);
});
