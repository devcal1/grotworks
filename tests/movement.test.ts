import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SUB } from '../src/sim/level.ts';
import { surroundings } from '../src/sim/water.ts';
import { type Body, BUTTON, hasRoom, bodyHeight, stepBody } from '../src/sim/movement.ts';
import { TUNING } from '../src/tuning.ts';

const { boxes } = SUB;
const open = SUB.hatches.map(() => true);
const dry = surroundings(SUB, { open, levels: SUB.rooms.map((r) => r.rest) });
const at = (x: number, y: number, z: number, yaw = 0): Body => ({
  x, y, z, vx: 0, vy: 0, vz: 0, yaw, pitch: 0, crouched: false, grounded: true, down: 0, climbing: 0, post: -1,
});
function hold(body: Body, buttons: number, steps: number, yaw = body.yaw, around = dry) {
  for (let i = 0; i < steps; i++) stepBody(body, { seq: i, buttons, yaw, pitch: 0 }, around);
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

test('walks the length of the sub through every hatch', () => {
  const b = hold(at(-3, 0, 0, Math.PI / 2), BUTTON.forward, 160);
  assert.ok(b.x < -20 && b.y === SUB.rooms.at(-1)!.floors[0]!.y, `stopped at ${b.x},${b.y}`);
});

test('random play never leaves the sub or ends up inside anything, dry or flooded', () => {
  let seed = 7;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (const depth of [-1, 0.6, 1.3, 2.05, 2.6]) {
    const around = surroundings(SUB, { open, levels: SUB.rooms.map((r, i) => Math.min(r.ceiling, Math.max(r.rest, depth - i * 0.1))) });
    for (const x of [0, -10, -17, -20.7]) {
      const b = at(x, 0, x === -20.7 ? 1.5 : 0);
      for (let i = 0; i < 700; i++) {
        hold(b, Math.floor(random() * 64), 1 + Math.floor(random() * 12), random() * 6.28, around);
        const where = `${b.x},${b.y},${b.z} at depth ${depth}`;
        assert.ok(b.x > -26.5 && b.x < 5 && Math.abs(b.z) < 3.5 && b.y >= -0.44 && b.y < 2.6, `escaped at ${where}`);
        assert.ok(hasRoom(boxes, b.x, b.y, b.z, bodyHeight(b.crouched) - 0.01), `stuck at ${where}`);
      }
    }
  }
});
