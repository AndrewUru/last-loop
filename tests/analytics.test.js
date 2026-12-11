import test from 'node:test';
import assert from 'node:assert/strict';
import { getFlightOutcomePath, isCountedHost, trackScreen } from '../src/game/systems/Analytics.js';

test('each flight ends in exactly one counted screen', () => {
  assert.equal(getFlightOutcomePath('soyuz', { achieved: false, orbited: false }), '/vuelo/soyuz/fallo');
  assert.equal(getFlightOutcomePath('shuttle', { achieved: false, orbited: true }), '/vuelo/shuttle/orbita');
  assert.equal(getFlightOutcomePath('sls', { achieved: true, orbited: true }), '/vuelo/sls/estrella');
});

test('local play is never counted', () => {
  for (const host of ['localhost', '127.0.0.1', '192.168.1.20', '10.0.0.4', '172.16.3.1', '[::1]']) {
    assert.equal(isCountedHost(host), false, host);
  }
  for (const host of ['last-loop.vercel.app', 'last-loop.elsaltoweb.es', '172.15.0.1']) {
    assert.equal(isCountedHost(host), true, host);
  }
  // Without startAnalytics nothing is sent (there is no window here to send from).
  assert.doesNotThrow(() => trackScreen('/vuelo/soyuz'));
});
