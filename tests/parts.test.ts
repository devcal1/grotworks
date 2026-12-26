/** Fetching the right part, fitting it, stuffing rags in until it comes, and making more out of the haul. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mountAt } from '../src/sim/hull.ts';
import { LOW, MID, SUB } from '../src/sim/level.ts';
import { BURNT } from '../src/sim/loose.ts';
import { BUTTON, eyeHeight, STEP } from '../src/sim/movement.ts';
import { type Part, PARTS, scarcest } from '../src/sim/parts.ts';
import { SCRUBBER, short } from '../src/sim/power.ts';
import { SALVAGE } from '../src/sim/salvage.ts';
import { findTarget } from '../src/sim/use.ts';
import { type Player, World } from '../src/sim/world.ts';
import { TUNING } from '../src/tuning.ts';
import { besides, seeded } from '../src/bots/crew.ts';

const P = TUNING.parts;
const quiet = () => Object.assign(new World({ random: seeded(5) }), { leaking: false, prowling: false, teeming: false, clingy: false, mortal: false });
let seq = 0;
const run = (w: World, seconds: number, buttons = 0) => {
  for (let i = 0; i < seconds / STEP; i++) {
    seq++;
    for (const p of w.players.values()) w.queueInput(p.id, { seq, buttons, yaw: p.yaw, pitch: p.pitch });
    w.step();
  }
};
const touch = (w: World) => (run(w, STEP * 2, BUTTON.use), run(w, STEP * 2));
const facing = (p: Player, { x, y, z }: { x: number; y: number; z: number }, at: { x: number; y: number; z: number }) =>
  Object.assign(p, { x, y, z, vx: 0, vy: 0, vz: 0, yaw: Math.atan2(x - at.x, z - at.z), pitch: Math.atan2(at.y - y - eyeHeight(false), Math.hypot(at.x - x, at.z - z)) });
const toRack = (p: Player, part: Part) => {
  const r = SUB.racks[PARTS.indexOf(part)]!;
  facing(p, { x: r.x + 0.75, y: LOW, z: Math.min(r.z, 1.6) }, r);
};
const split = (w: World, needs: Part) => Object.assign(w.addLeak({ ...mountAt(9.7, 1, 1), room: 0 })!, { needs, iron: needs === 'plate', size: 0.3 });
const held = (w: World, p: Player) => w.loose.find((l) => l.by === p.id);
const about = (w: World, part: Part) => w.loose.filter((l) => l.kind === part && l.by !== BURNT).length;

test('a leak waits for its own part, and then hammering shuts it', () => {
  const w = quiet();
  const p = w.addPlayer();
  const leak = split(w, 'plate');
  toRack(p, 'plank');
  touch(w);
  assert.equal(held(w, p)?.kind, 'plank');
  assert.equal(w.undersea.rack[0], P.racks[0]! - 1);
  // The wrong one is not taken, nor dropped.
  facing(p, besides(leak)[0]!, leak);
  touch(w);
  assert.equal(held(w, p)?.kind, 'plank');
  assert.equal(leak.needs, 'plate');
  // Back it goes, and out comes the right one.
  toRack(p, 'plank');
  touch(w);
  assert.equal(held(w, p), undefined);
  assert.equal(w.undersea.rack[0], P.racks[0]);
  toRack(p, 'plate');
  touch(w);
  facing(p, besides(leak)[0]!, leak);
  // One long press fits it and hammers it home.
  run(w, TUNING.repair.seconds[1]! + 1, BUTTON.use);
  assert.equal(w.leaks.length, 0);
  assert.equal(w.patches[0]!.iron, true);
  assert.equal(held(w, p), undefined);
  assert.equal(w.tally.get(p.id)!.fitted, 1);
});

test('bare hands only stuff it with rags, which hold most of the water back for a while', () => {
  const w = quiet();
  const p = w.addPlayer();
  const leak = split(w, 'plank');
  facing(p, besides(leak)[0]!, leak);
  run(w, P.rags.seconds + 0.2, BUTTON.use);
  assert.ok(leak.rags > 0.95);
  assert.equal(leak.fixed, 0);
  run(w, P.rags.lasts + 1);
  assert.equal(leak.rags, 0);
  // Too far gone for rags.
  leak.size = P.rags.tooBig + 0.05;
  run(w, 2, BUTTON.use);
  assert.equal(leak.rags, 0);
  assert.equal(p.task, null);
});

test('rags keep most of the water out', () => {
  const taken = [0, 1].map((rags) => {
    const w = quiet();
    w.addPlayer();
    const leak = split(w, 'plank');
    for (let i = 0; i < 20; i++) {
      Object.assign(leak, { rags, size: 0.4 });
      run(w, 1);
    }
    return w.volumes.reduce((a, b) => a + b, 0);
  });
  assert.ok(taken[1]! < taken[0]! * (1 - P.rags.stops + 0.1), taken.join());
});

test('the rack runs out, and cannot be reached through the wall', () => {
  const w = quiet();
  const p = w.addPlayer();
  w.undersea.rack[2] = 1;
  toRack(p, 'coil');
  touch(w);
  assert.equal(held(w, p)?.kind, 'coil');
  Object.assign(held(w, p)!, { by: BURNT });
  touch(w);
  assert.equal(held(w, p), undefined);
  assert.equal(w.undersea.rack[2], 0);
  const { harpoons } = SUB;
  facing(p, { x: harpoons.x - 0.7, y: LOW, z: harpoons.z }, harpoons);
  assert.equal(findTarget(w.level, w.leaks, p, { ...w.voyage.is, trip: w.voyage.is, craft: w.craft, pose: w.pose, sea: w.sea, id: p.id, loose: w.loose, octopuses: [], fires: [], boxes: [] })?.kind, 'harpoon');
});

test('a burnt-out box wants a coil before it can be wired', () => {
  const w = quiet();
  const p = w.addPlayer();
  const { grid } = w.undersea;
  short(grid, SCRUBBER);
  run(w, TUNING.power.sparks);
  w.undersea.fires.all.length = 0;
  const box = SUB.junctions[SCRUBBER]!;
  const spot = { x: box.x + 0.8, y: LOW, z: box.z };
  facing(p, spot, box);
  run(w, TUNING.power.mendSeconds + 0.5, BUTTON.use);
  assert.ok(grid.boxes[SCRUBBER]!.broken);
  run(w, 0.1);
  toRack(p, 'coil');
  touch(w);
  facing(p, spot, box);
  run(w, TUNING.power.mendSeconds + 0.7, BUTTON.use);
  assert.ok(!grid.boxes[SCRUBBER]!.broken);
});

test('the haul can be broken up, cheapest first, for whatever is short', () => {
  const w = quiet();
  const p = w.addPlayer();
  const [cheap, dear] = [SALVAGE.findIndex((k) => k.shape === 'cannon'), SALVAGE.findIndex((k) => k.shape === 'idol')];
  for (const i of [dear!, cheap!]) {
    w.voyage.is.pieces[i]!.at = 'hold';
    w.voyage.is.stowed.push(i);
  }
  split(w, 'plate');
  w.undersea.rack[1] = 0;
  assert.equal(scarcest({ rack: w.undersea.rack, loose: w.loose, leaks: w.leaks, boxes: w.undersea.grid.boxes }), 'plate');
  const { x0, y1, z0, z1 } = SUB.pen;
  const z = (z0 + z1) / 2;
  facing(p, { x: x0 - 0.5, y: MID, z }, { x: x0 + 0.15, y: y1, z });
  const parts = () => PARTS.reduce((sum, part) => sum + about(w, part), 0);
  const before = parts();
  run(w, P.breakSeconds + 0.3, BUTTON.use);
  assert.deepEqual(w.voyage.is.stowed, [dear]);
  assert.equal(held(w, p)?.kind, 'plate');
  assert.equal(parts(), before + P.heavy);
  assert.equal(w.tally.get(p.id)!.wrecked, 1);
});

test('a crate of fittings spills its parts as it lands', () => {
  const w = quiet();
  w.addPlayer();
  const had = PARTS.map((part) => about(w, part));
  w.undersea.landed(SALVAGE.findIndex((k) => k.shape === 'fittings'));
  assert.deepEqual(PARTS.map((part, i) => about(w, part) - had[i]!), P.crate);
});
