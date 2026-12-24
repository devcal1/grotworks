import assert from 'node:assert/strict';
import { test } from 'node:test';
import { halfAt } from '../src/sim/hull.ts';
import { LOW, MID, SUB, TOP } from '../src/sim/level.ts';
import { surroundings } from '../src/sim/water.ts';
import { type Body, BUTTON, hasRoom, bodyHeight, stepBody } from '../src/sim/movement.ts';
import { TUNING } from '../src/tuning.ts';

const { boxes } = SUB;
const open = SUB.hatches.map(() => true);
const dry = surroundings(SUB, { open, slope: { x: 0, z: 0 }, levels: SUB.rooms.map((r) => r.floor) });
const at = (x: number, y: number, z: number, yaw = 0): Body => ({
  x, y, z, vx: 0, vy: 0, vz: 0, yaw, pitch: 0, crouched: false, grounded: true, down: 0, climbing: 0, post: -1, ladder: -1, out: false, adrift: false, lock: 0, suit: -1, load: 0,
});
function hold(body: Body, buttons: number, steps: number, yaw = body.yaw, around = dry, pitch = 0) {
  for (let i = 0; i < steps; i++) stepBody(body, { seq: i, buttons, yaw, pitch }, around);
  return body;
}
const EAST = -Math.PI / 2;
const WEST = Math.PI / 2;
const SOUTH = Math.PI;

test('walks at walking speed and stops', () => {
  const b = hold(at(-1.8, MID, 0.9, EAST), BUTTON.forward, 30);
  assert.ok(Math.abs(b.vx - TUNING.goblin.walkSpeed) < 0.05);
  assert.ok(Math.abs(b.z - 0.9) < 1e-6);
  hold(b, 0, 30);
  assert.ok(Math.abs(b.vx) < 0.01);
});

test('needs a jump to get on a crate', () => {
  // The crew's own crates can be picked up, and nobody can stand on those.
  const crated = { ...dry, boxes: [...dry.boxes, { kind: 'crate' as const, x0: 4.34, x1: 4.96, y0: MID, y1: MID + 0.55, z0: -3.41, z1: -2.79 }] };
  const hold = (b: Body, buttons: number, steps: number) => {
    for (let i = 0; i < steps; i++) stepBody(b, { seq: 0, buttons, yaw: b.yaw, pitch: 0 }, crated);
    return b;
  };
  const walked = hold(at(4.7, MID, -1.9, 0), BUTTON.forward, 40);
  assert.equal(walked.y, 0);
  hold(walked, BUTTON.forward | BUTTON.jump, 1);
  hold(walked, BUTTON.forward, 40);
  assert.equal(walked.y, 0.55);
});

test('fits under the table only when crouching, and cannot stand up there', () => {
  const upright = hold(at(6.6, MID, 1.2, SOUTH), BUTTON.forward, 60);
  assert.ok(upright.z < 1.8);
  const low = hold(at(6.6, MID, 1.2, SOUTH), BUTTON.forward | BUTTON.crouch, 40);
  assert.ok(low.z > 2.1);
  hold(low, 0, 10);
  assert.ok(low.crouched);
});

test('walks from the helm to the engine gallery through every hatch', () => {
  const b = at(7, MID, 0.75, WEST);
  hold(b, BUTTON.forward, 20);
  // Round the ladder's hole in the hold.
  for (const [x, z] of [[4.5, 0], [3.4, 0], [1, 1], [-1.3, 0], [-3.6, 0]] as const) {
    for (let i = 0; i < 90 && Math.hypot(x - b.x, z - b.z) > 0.15; i++) hold(b, BUTTON.forward, 1, Math.atan2(b.x - x, b.z - z));
  }
  assert.ok(Math.abs(b.x + 3.6) < 0.2 && b.y === MID, `stopped at ${b.x},${b.y},${b.z}`);
});

test('climbs every ladder to every deck and back down without a jerk', () => {
  for (const l of SUB.ladders) {
    const b = at(l.x + 0.4, l.y0, l.z, WEST);
    const seen = [b.y];
    const until = (buttons: number, y: number, pitch: number) => {
      for (let i = 0; i < 150 && Math.abs(b.y - y) > 0.01; i++) {
        hold(b, buttons, 1, WEST, dry, pitch);
        seen.push(b.y);
      }
      assert.ok(Math.abs(b.y - y) <= 0.01, `stuck at ${b.y} on the way to ${y}`);
    };
    until(BUTTON.forward, l.y1, 0.6);
    until(BUTTON.forward, l.y0, -0.8);
    for (const [i, y] of seen.slice(1).entries()) {
      assert.ok(Math.abs(y - seen[i]!) <= TUNING.goblin.climbSpeed / 30 + 1e-6, `leapt from ${seen[i]} to ${y}`);
    }
    // Looking straight at it, forward stops at each deck and steps off.
    for (const stop of l.stops) {
      const from = stop === TOP ? MID + 0.5 : LOW;
      const c = hold(at(l.x, from, l.z, WEST), BUTTON.forward | BUTTON.jump, 3);
      for (let i = 0; i < 150 && !(c.grounded && c.y === stop && c.x < l.x - 0.4); i++) hold(c, BUTTON.forward, 1);
      assert.ok(c.grounded && c.y === stop && c.x < l.x - 0.4, `${c.x},${c.y} instead of standing at ${stop}`);
    }
  }
});

test('hangs still on a ladder', () => {
  const l = SUB.ladders[0]!;
  const b = hold(at(l.x, LOW, l.z, WEST), BUTTON.jump, 25);
  const { y } = b;
  hold(b, 0, 60);
  assert.equal(b.y, y);
  assert.equal(b.ladder, 0);
});

test('slides along the curved hull instead of catching on it', () => {
  const b = hold(at(-1, TOP, 0, EAST - 0.7), BUTTON.forward, 20);
  const from = b.x;
  hold(b, BUTTON.forward, 40);
  assert.ok(b.x > from + 1.5, `${from} to ${b.x}`);
  const c = hold(at(-1, TOP, 1, SOUTH), BUTTON.forward, 60);
  const still = hold({ ...c }, BUTTON.forward, 1);
  assert.ok(Math.abs(still.z - c.z) < 1e-4 && Math.abs(still.x - c.x) < 1e-3, 'does not shake against it');
});

test('random play never leaves the sub or ends up inside anything, dry or flooded', () => {
  let seed = 7;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (const depth of [-3, -1.9, -0.5, 0.9, 2.1, 3.4, 5]) {
    const around = surroundings(SUB, { open, slope: { x: 0, z: 0 }, levels: SUB.rooms.map((r, i) => Math.min(r.ceiling, Math.max(r.floor, depth - i * 0.05))) });
    for (const [x, y, z] of [[7, MID, 0], [-1, MID, 1], [-4.2, LOW, 0.5], [0, LOW, 0.8], [4.5, LOW, 0], [-4, TOP, 0], [2, TOP, 0]] as const) {
      const b = at(x, y, z);
      for (let i = 0; i < 500; i++) {
        hold(b, Math.floor(random() * 64), 1 + Math.floor(random() * 12), random() * 6.28, around, random() * 2.4 - 1.2);
        const where = `${b.x},${b.y},${b.z} at depth ${depth}`;
        assert.ok(b.x > -9.3 && b.x < 11 && Math.abs(b.z) < halfAt(b.x, b.y) && b.y >= LOW && b.y < 4.5, `escaped at ${where}`);
        assert.ok(hasRoom(boxes, b.x, b.y, b.z, bodyHeight(b.crouched) - 0.01), `stuck at ${where}`);
      }
    }
  }
});
