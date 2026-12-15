import test from 'node:test';
import assert from 'node:assert/strict';
import { AiClient } from '../src/game/ai/AiClient.js';
import { flightSceneCommsMethods } from '../src/game/scenes/flight/FlightSceneComms.js';
import { ROCKETS } from '../src/game/data/rockets.js';

function deferred() {
  let resolve;
  const promise = new Promise(done => { resolve = done; });
  return { promise, resolve };
}

test('a late briefing cannot transmit into a restarted flight', async t => {
  const requestStarted = deferred();
  const reply = deferred();
  t.mock.method(globalThis, 'fetch', async () => ({ ok: true, json: async () => ({ results: [] }) }));
  t.mock.method(AiClient, 'ask', () => {
    requestStarted.resolve();
    return reply.promise;
  });
  let transmissions = 0;
  const makeControl = () => ({ closed: false, transmit: () => { transmissions++; }, report: () => { transmissions++; } });
  const scene = {
    rocketDef: ROCKETS[0], missionControl: makeControl(),
    simulator: { state: { altitude: 0 } }, finished: false, getControlNames: () => ({}),
  };
  const pending = flightSceneCommsMethods.startBriefing.call(scene);
  await requestStarted.promise;
  scene.missionControl.closed = true;
  scene.missionControl = makeControl();
  reply.resolve({ text: 'Briefing del intento anterior' });
  await pending;
  assert.equal(transmissions, 0);
});

test('a late debrief cannot overwrite the next flight result', async t => {
  const reply = deferred();
  t.mock.method(AiClient, 'ask', () => reply.promise);
  const updates = [];
  const scene = {
    missionControl: { closed: false, report() {} }, rocketDef: ROCKETS[0],
    getTelemetry: () => ({}), flightLog: { separations: [], maxQSpeed: 0 },
    resultOverlayVisible: true, setDebrief: text => updates.push(text),
    buildLocalDebrief: () => 'Consejo local inmediato',
  };
  const pending = flightSceneCommsMethods.finishComms.call(scene,
    { missionPhase: 0 }, { success: true, time: 80, maxAltitude: 170 });
  scene.missionControl.closed = true;
  scene.missionControl = { closed: false, report() {} };
  reply.resolve({ text: 'Informe del intento anterior' });
  await pending;
  assert.deepEqual(updates, ['Consejo local inmediato']);
});

test('a useful local report is visible while AI is pending and survives an unavailable provider', async t => {
  const reply = deferred();
  t.mock.method(AiClient, 'ask', () => reply.promise);
  const updates = [];
  const scene = {
    missionControl: { closed: false, report() {} }, rocketDef: ROCKETS[0],
    getTelemetry: () => ({}), flightLog: { separations: [], maxQSpeed: 0 },
    resultOverlayVisible: true,
    buildLocalDebrief: flightSceneCommsMethods.buildLocalDebrief,
    setDebrief: (text, ai, options) => updates.push({ text, ai, options }),
  };
  const pending = flightSceneCommsMethods.finishComms.call(scene,
    { missionPhase: 0 }, { success: false, time: 30, maxAltitude: 82, fuelPercent: 10, challenge: {} });
  assert.match(updates[0].text, /82 km.*Consejo:/);
  assert.equal(updates[0].options.pending, true);
  reply.resolve({ text: '', enabled: false });
  await pending;
  assert.equal(updates[1].text, updates[0].text);
  assert.equal(updates[1].ai, false);
});

test('on an upright phone the rocket is framed above the Mission Control panel', async () => {
  const { bottomAbovePanel } = await import('../src/game/scenes/flight/FlightSceneComms.js');
  const panel = { x: 10, y: 470, width: 340, height: 110 };
  assert.equal(bottomAbovePanel(320, 670, panel, 30, 360), 440);
  // Never squeezes the view to nothing under a tall HUD.
  assert.equal(bottomAbovePanel(450, 670, panel, 30, 360), 498);
  // A panel off to the side (desktop, bottom left) leaves the framing alone.
  assert.equal(bottomAbovePanel(200, 1030, { x: 16, y: 900, width: 440, height: 90 }, 30, 1600), 1030);
  assert.equal(bottomAbovePanel(320, 670, null, 30, 360), 670);
});

test('the panel only counts as covering the rocket when they touch on screen', async () => {
  const { rocketBehindPanel } = await import('../src/game/scenes/flight/FlightSceneComms.js');
  const panel = { x: 10, y: 470, width: 340, height: 110 };
  assert.equal(rocketBehindPanel(panel, 180, 520, 20), true);
  assert.equal(rocketBehindPanel(panel, 180, 440, 20), false);
  assert.equal(rocketBehindPanel(panel, 180, 455, 20), true);
  assert.equal(rocketBehindPanel(null, 180, 520, 20), false);
});
