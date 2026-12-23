/** The rules of water and leaks, run far faster than real time. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Leak } from '../src/sim/damage.ts';
import { NORMAL, SUB } from '../src/sim/level.ts';
import { BUTTON, hasRoom, STEP } from '../src/sim/movement.ts';
import { eyeHeight } from '../src/sim/movement.ts';
import { TUNING } from '../src/tuning.ts';
import { capacity, levelOf, volumeAt } from '../src/sim/water.ts';
import { type Player, World } from '../src/sim/world.ts';

function seeded(seed: number) {
  return () => (seed = (seed * 16807) % 2147483647) / 2147483647;
}
const [HELM, HOLD, , , , ENGINE] = [0, 1, 2, 3, 4, 5] as const;
const quiet = () => Object.assign(new World({ random: seeded(5) }), { leaking: false, mortal: false });
const total = (w: World) => w.volumes.reduce((a, b) => a + b, 0);
const run = (w: World, seconds: number, each?: () => void) => {
  for (let i = 0; i < seconds / STEP; i++) {
    each?.();
    w.step();
  }
};

/** Stand a goblin beside a leak, facing it. */
function attend(p: Player, leak: Leak, aside = 0.5) {
  const n = NORMAL[leak.faces];
  Object.assign(p, { x: leak.x + n.x * 0.6 + n.z * aside, z: leak.z + n.z * 0.6 + n.x * aside, vx: 0, vz: 0 });
  aim(p, leak);
}
function aim(p: Player, at: { x: number; y: number; z: number }) {
  p.yaw = Math.atan2(-(at.x - p.x), -(at.z - p.z));
  p.pitch = Math.atan2(at.y - p.y - eyeHeight(p.crouched), Math.hypot(at.x - p.x, at.z - p.z));
}
const press = (w: World, p: Player, buttons: number) => w.queueInput(p.id, { seq: p.seq + ++count, buttons, yaw: p.yaw, pitch: p.pitch });
let count = 0;

test('levels and volumes agree, bilge included', () => {
  for (const room of SUB.rooms) {
    for (const part of [0, 0.02, 0.3, 0.8, 1]) {
      const volume = capacity(room) * part;
      assert.ok(Math.abs(volumeAt(room, levelOf(room, volume)) - volume) < 1e-6, `${room.name} at ${part}`);
    }
  }
});

test('water is never made or lost in doorways, and rooms settle level', () => {
  const w = quiet();
  w.addPlayer();
  w.volumes[HOLD] = 150;
  const before = total(w);
  run(w, 240);
  const seeped = TUNING.water.seep * SUB.rooms.length * 240;
  assert.ok(total(w) <= before && total(w) > before - seeped - 0.01);
  // A little always stands higher on one side of a sill than the other can reach.
  const wet = w.flooding().levels.filter((_, i) => i !== ENGINE);
  assert.ok(Math.max(...wet) - Math.min(...wet) < 0.05, wet.join());
});

test('a shut hatch holds the water back', () => {
  const w = quiet();
  w.addPlayer();
  w.open[0] = false;
  w.volumes[HELM] = 100;
  run(w, 60);
  assert.ok(w.volumes[HELM]! > 99);
  assert.ok(w.volumes[HOLD]! < 0.01);
});

test('one ignored leak floods the whole sub', () => {
  const w = quiet();
  w.addPlayer();
  w.addLeak();
  run(w, 25 * 60);
  for (const [i, level] of w.flooding().levels.entries()) assert.ok(level > SUB.rooms[i]!.ceiling - 0.1, `${SUB.rooms[i]!.name} at ${level}`);
});

test('every place that can leak can be reached and mended, by whoever comes', () => {
  for (const panel of SUB.panels) {
    for (const part of [0, 0.5, 1]) {
      const w = quiet();
      const p = w.addPlayer();
      const u = panel.u0 + (panel.u1 - panel.u0) * part;
      const [x, z] = panel.faces[1] === 'z' ? [u, panel.at] : [panel.at, u];
      const leak = w.addLeak({ x, z, y: panel.y1, faces: panel.faces, room: panel.room })!;
      const sides = [0.5, -0.5].filter((aside) => {
        p.y = SUB.rooms[panel.room]!.floors.at(-1)!.y;
        attend(p, leak, aside);
        return hasRoom(SUB.boxes, p.x, p.y, p.z, TUNING.goblin.height);
      });
      assert.ok(sides.length, `no room to stand at ${SUB.rooms[panel.room]!.name} ${x},${z}`);
      attend(p, leak, sides[0]!);
      run(w, 6, () => press(w, p, BUTTON.use));
      assert.equal(w.leaks.length, 0, `not mended at ${SUB.rooms[panel.room]!.name} ${x},${z}`);
      assert.equal(w.patches.length, 1);
    }
  }
});

test('two goblins mend twice as fast', () => {
  const time = (crew: number) => {
    const w = quiet();
    const leak = w.addLeak({ x: -10, y: 1, z: 3.5, faces: '-z', room: HOLD })!;
    leak.size = 0.4;
    const all = Array.from({ length: crew }, () => w.addPlayer());
    all.forEach((p, i) => attend(p, leak, i ? 0.5 : -0.5));
    let steps = 0;
    while (w.leaks.length && steps++ < 1000) {
      for (const p of all) press(w, p, BUTTON.use);
      w.step();
    }
    return steps;
  };
  assert.ok(Math.abs(time(1) / time(2) - 2) < 0.15);
});

test('a big jet floors whoever walks through it, but not from the side or below', () => {
  const hit = (place: Partial<Player>) => {
    const w = quiet();
    const leak = w.addLeak({ x: -10, y: 1, z: 3.5, faces: '-z', room: HOLD })!;
    leak.size = 0.9;
    const p = Object.assign(w.addPlayer(), { x: -10, y: 0, z: 2.6 }, place);
    run(w, 0.2, () => press(w, p, place.crouched ? BUTTON.crouch : 0));
    return p.down > 0;
  };
  assert.ok(hit({}));
  assert.ok(!hit({ x: -9.4 }));
  assert.ok(!hit({ crouched: true }));
});

test('deep water lifts a goblin, carries props, and full rooms submerge both', () => {
  const w = quiet();
  const p = Object.assign(w.addPlayer(), { x: -10, y: 0, z: 0 });
  w.open.fill(false);
  w.volumes[HOLD] = volumeAt(SUB.rooms[HOLD]!, 1.6);
  run(w, 4, () => press(w, p, 0));
  assert.ok(Math.abs(p.y - (1.6 - TUNING.goblin.floatDepth)) < 0.05, `floats at ${p.y}`);
  assert.ok(w.loose.filter((l) => l.x > -14.5 && l.x < -5.5).every((l) => l.afloat && l.y > 1.2));
  w.volumes[HOLD] = capacity(SUB.rooms[HOLD]!);
  run(w, 4, () => press(w, p, BUTTON.jump));
  assert.ok(p.y + eyeHeight(false) < SUB.rooms[HOLD]!.ceiling, 'eyes under water');
  assert.ok(p.y + TUNING.goblin.height <= SUB.rooms[HOLD]!.ceiling + 1e-6);
});

test('hatches open and shut by hand, but not on anyone', () => {
  const w = quiet();
  const p = Object.assign(w.addPlayer(), { x: -6.3, y: 0, z: -0.15 });
  aim(p, { x: -5.25, y: 1.05, z: -0.15 });
  run(w, 1.5, () => press(w, p, BUTTON.use));
  assert.equal(w.open[0], false, 'shut once, although E is still held');
  run(w, 0.2, () => press(w, p, 0));
  run(w, 1, () => press(w, p, BUTTON.use));
  assert.equal(w.open[0], true);
  const other = Object.assign(w.addPlayer(), { x: -5.25, y: 0.12, z: -0.15 });
  run(w, 0.2, () => press(w, p, 0));
  run(w, 2, () => press(w, p, BUTTON.use));
  assert.equal(w.open[0], true, 'waits for whoever stands there');
  assert.ok(other.x > -5.6);
});

test('the pump empties the engine room', () => {
  const w = quiet();
  const p = Object.assign(w.addPlayer(), { x: -20.5, y: -0.34, z: 2.1 });
  w.open.fill(false);
  w.volumes[ENGINE] = 15;
  aim(p, SUB.pump);
  run(w, 25, () => press(w, p, BUTTON.use));
  assert.ok(w.volumes[ENGINE]! < 0.1, `${w.volumes[ENGINE]} left`);
});
