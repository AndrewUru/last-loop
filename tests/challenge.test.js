import test from "node:test";
import assert from "node:assert/strict";
import { buildChallengeUrl, readFlightChallenge, describeChallengeResult } from "../src/game/systems/FlightChallenge.js";

test("shared mission times round-trip with the selected rocket", () => {
  const url = new URL(buildChallengeUrl("https://game.example/?old=1#test", "soyuz", { challenge: { achieved: true }, time: 116.44 }));
  assert.deepEqual(readFlightChallenge(url.search), { rocketId: "soyuz", time: 116.4 });
  assert.equal(url.hash, "");
  assert.equal(url.searchParams.has("old"), false);
});

test("invalid invitations cannot inject rocket ids or invalid scores", () => {
  for (const id of ["constructor", "__proto__", "<script>", "unknown", ""]) {
    assert.equal(readFlightChallenge(`?rocket=${encodeURIComponent(id)}&time=10`), null);
  }
  for (const time of ["", "-1", "Infinity", "NaN", "0", "3601"]) {
    assert.deepEqual(readFlightChallenge(`?rocket=soyuz&time=${time}`), { rocketId: "soyuz", time: null });
  }
});

test("a failed or partial mission invites a flight without setting a competitive time", () => {
  for (const result of [null, { challenge: { achieved: false, orbited: true }, time: 12 }, { challenge: { achieved: true }, time: Infinity }]) {
    const url = new URL(buildChallengeUrl("https://game.example/", "soyuz", result));
    assert.equal(url.searchParams.get("rocket"), "soyuz");
    assert.equal(url.searchParams.has("time"), false);
  }
});

test("only completed missions on the same rocket can beat a friend's time", () => {
  const invitation = { rocketId: "soyuz", time: 100 };
  const result = (time, achieved = true) => ({ time, challenge: { achieved } });
  assert.equal(describeChallengeResult(invitation, "starship", result(80)), null);
  assert.match(describeChallengeResult(invitation, "soyuz", result(80, false)), /completa la misión/);
  assert.match(describeChallengeResult(invitation, "soyuz", result(99.9)), /Reto superado.*0,1 s/);
  assert.match(describeChallengeResult(invitation, "soyuz", result(100)), /Misma marca/);
  assert.match(describeChallengeResult(invitation, "soyuz", result(101.3)), /1,3 s/);
});
