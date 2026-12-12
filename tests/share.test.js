import test from 'node:test';
import assert from 'node:assert/strict';
import { ROCKETS_BY_ID } from '../src/game/data/rockets.js';
import { buildShareText, getShareUrl, shareFlight } from '../src/game/systems/ShareFlight.js';

const url = 'https://game.example/';
const text = (challenge, extra = {}) =>
  buildShareText(ROCKETS_BY_ID.shuttle, { success: challenge.orbited, time: 116.4, maxAltitude: 83.6, challenge, ...extra }, url);

test('the message says how far the flight got and always carries the link', () => {
  assert.match(text({ achieved: true, orbited: true }), /Misión cumplida.*Misión Hubble.*116 s/);
  assert.match(text({ achieved: false, orbited: true }, { success: false }), /llegado a la órbita/);
  assert.match(text({ achieved: false, orbited: false }), /84 km/);
  for (const orbited of [true, false]) assert.ok(text({ achieved: false, orbited }).endsWith(`\n${url}`));
});

test('a local address is never shared', () => {
  assert.equal(getShareUrl({ hostname: 'game.example', origin: 'https://game.example' }), url);
  assert.equal(getShareUrl({ hostname: 'localhost', origin: 'http://localhost:5173' }), 'https://last-loop.vercel.app/');
});

test('the share sheet gets the picture when it takes one', async () => {
  const file = { name: 'flight.jpg' };
  const sent = [];
  const nav = { canShare: () => true, share: async data => { sent.push(data); } };
  assert.equal(await shareFlight({ text: 'hola', file, native: true, nav }), 'shared');
  assert.deepEqual(sent.pop(), { text: 'hola', files: [file] });
  assert.equal(await shareFlight({ text: 'hola', file, native: true, nav: { ...nav, canShare: () => false } }), 'shared');
  assert.deepEqual(sent.pop(), { text: 'hola' });
});

test('closing the share sheet copies nothing; anything else falls back to the clipboard', async () => {
  const copied = [];
  const clipboard = { writeText: async value => { copied.push(value); } };
  const rejecting = name => ({ share: async () => { throw Object.assign(new Error(), { name }); }, clipboard });
  assert.equal(await shareFlight({ text: 'hola', native: true, nav: rejecting('AbortError') }), 'cancelled');
  assert.deepEqual(copied, []);
  assert.equal(await shareFlight({ text: 'hola', native: true, nav: rejecting('NotAllowedError') }), 'copied');
  assert.equal(await shareFlight({ text: 'hola', native: false, nav: { clipboard } }), 'copied');
  assert.deepEqual(copied, ['hola', 'hola']);
  assert.equal(await shareFlight({ text: 'hola', native: false, nav: {} }), 'failed');
});
