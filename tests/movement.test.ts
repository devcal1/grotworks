import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ROOM, TEST_ROOM } from '../src/sim/level.ts';
import { type Body, BUTTON, hasRoom, bodyHeight, stepBody } from '../src/sim/movement.ts';
import { TUNING } from '../src/tuning.ts';

const { boxes } = TEST_ROOM;
const at = (x: number, y: number, z: number, yaw = 0): Body => ({
  x, y, z, vx: 0, vy: 0, vz: 0, yaw, pitch: 0, crouched: false, grounded: true,
});
function hold(body: Body, buttons: number, steps: number, yaw = body.yaw) {
  for (let i = 0; i < steps; i++) stepBody(body, { seq: i, buttons, yaw, pitch: 0 }, boxes);
  return body;
}
const EAST = -Math.PI / 2;
const SOUTH = Math.PI;

test('walks at walking speed and stops', () => {
  const b = hold(at(-2, 0, 0, EAST), BUTTON.forward, 30);
  assert.ok(Math.abs(b.vx - TUNING.goblin.walkSpeed) < 0.05);
  assert.ok(Math.abs(b.z) < 1e-6);
  hold(b, 0, 30);
  assert.ok(Math.abs(b.vx) < 0.01);
});

test('climbs the steps to the deck, and walks off it', () => {
  const b = hold(at(1.5, 0, -1.5, EAST), BUTTON.forward, 40);
  assert.equal(b.y, 0.6);
  hold(b, 0, 10);
  hold(b, BUTTON.forward, 60, Math.PI / 2);
  assert.equal(b.y, 0);
  assert.ok(b.grounded);
});

test('needs a jump to get on a crate', () => {
  const walked = hold(at(-3.5, 0, -1.9, 0), BUTTON.forward, 40);
  assert.equal(walked.y, 0);
  hold(walked, BUTTON.forward | BUTTON.jump, 1);
  hold(walked, BUTTON.forward, 40);
  assert.equal(walked.y, 0.55);
});

test('fits under the table only when crouching, and cannot stand up there', () => {
  const upright = hold(at(-0.5, 0, 1.2, SOUTH), BUTTON.forward, 60);
  assert.ok(upright.z < 2.1);
  const low = hold(at(-0.5, 0, 1.2, SOUTH), BUTTON.forward | BUTTON.crouch, 45);
  assert.ok(low.z > 2.3);
  hold(low, 0, 10);
  assert.ok(low.crouched);
});

test('random play never leaves the room or ends up inside anything', () => {
  let seed = 7;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const b = at(0, 0, 0);
  for (let i = 0; i < 4000; i++) {
    hold(b, Math.floor(random() * 64), 1 + Math.floor(random() * 12), random() * 6.28);
    assert.ok(Math.abs(b.x) < ROOM.halfX && Math.abs(b.z) < ROOM.halfZ && b.y >= ROOM.low, `escaped at ${b.x},${b.y},${b.z}`);
    assert.ok(hasRoom(boxes, b.x, b.y, b.z, bodyHeight(b.crouched) - 0.01), `stuck at ${b.x},${b.y},${b.z}`);
  }
});
