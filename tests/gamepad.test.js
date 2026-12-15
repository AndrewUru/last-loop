import test from "node:test";
import assert from "node:assert/strict";
import { readPadKeys } from "../src/game/systems/Gamepad.js";

function pad({ buttons = {}, axes = [0, 0], trigger = 0 } = {}) {
  const list = Array.from({ length: 16 }, (_, index) => ({ pressed: Boolean(buttons[index]), value: buttons[index] ? 1 : 0 }));
  list[7] = { pressed: trigger > 0.5, value: trigger };
  return { buttons: list, axes };
}

test("A thrusts and confirms; the right trigger only thrusts", () => {
  assert.deepEqual([...readPadKeys(pad({ buttons: { 0: true } }))].sort(), ["confirm", "thrust"]);
  assert.deepEqual([...readPadKeys(pad({ trigger: 0.6 }))], ["thrust"]);
  assert.equal(readPadKeys(pad({ trigger: 0.1 })).size, 0);
});

test("the stick steers only past its dead zone, like the D-pad", () => {
  assert.equal(readPadKeys(pad({ axes: [0.3, 0] })).size, 0);
  assert.deepEqual([...readPadKeys(pad({ axes: [-0.9, 0] }))], ["left"]);
  assert.deepEqual([...readPadKeys(pad({ buttons: { 15: true } }))], ["right"]);
});

test("B goes back from menus but never ends a flight; Back always does", () => {
  assert.ok(readPadKeys(pad({ buttons: { 1: true } })).has("back"));
  assert.equal(readPadKeys(pad({ buttons: { 1: true } }), { flying: true }).has("back"), false);
  assert.ok(readPadKeys(pad({ buttons: { 8: true } }), { flying: true }).has("back"));
});

test("X stages, Y retries and Start pauses", () => {
  assert.deepEqual([...readPadKeys(pad({ buttons: { 2: true, 3: true, 9: true } }))].sort(), ["pause", "retry", "stage"]);
});
