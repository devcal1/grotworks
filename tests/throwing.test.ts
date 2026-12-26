/** Picking up, carrying, throwing and burning what lies about. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { LOW, MID, SUB } from '../src/sim/level.ts';
import { BURNT, packLoose, unpackLoose } from '../src/sim/loose.ts';
import { BUTTON, STEP } from '../src/sim/movement.ts';
import { type Player, World } from '../src/sim/world.ts';
import { seeded } from '../src/bots/crew.ts';

const quiet = () => Object.assign(new World({ random: seeded(5) }), { leaking: false, mortal: false, prowling: false });
let seq = 0;
const run = (w: World, seconds: number, buttons: (p: Player) => number = () => 0) => {
  // Where each looks is settled at the start: inputs land a step late, and would otherwise bring back an old aim.
  const aims = new Map([...w.players.values()].map((p) => [p, { yaw: p.yaw, pitch: p.pitch }]));
  for (let i = 0; i < seconds / STEP; i++) {
    seq++;
    for (const p of w.players.values()) w.queueInput(p.id, { seq, buttons: buttons(p), ...aims.get(p)! });
    w.step();
  }
};
/** A goblin in the hold with one thing at its feet, looking at it. */
const beside = (kind: string) => {
  const w = quiet();
  const p = Object.assign(w.addPlayer(), { x: 0, y: MID, z: -1.6, yaw: -Math.PI / 2, pitch: -0.9 });
  const item = w.loose.find((l) => l.kind === kind)!;
  for (const l of w.loose) if (l !== item) l.by = BURNT;
  Object.assign(item, { x: 0.75, y: MID, z: -1.6 });
  run(w, 0.3);
  return { w, p, item };
};

test('E picks a thing up, it goes where its goblin goes, and E puts it down', () => {
  const { w, p, item } = beside('duck');
  run(w, 0.5, () => BUTTON.use);
  assert.equal(item.by, p.id, 'and still held, although E was held too');
  assert.equal(p.task, 'carry');
  p.yaw = 0;
  p.pitch = 0;
  run(w, 0.6, () => BUTTON.forward);
  assert.ok(Math.hypot(item.x - p.x, item.z - p.z) < 0.6 && item.y > MID + 0.3);
  run(w, 0.2, () => BUTTON.use);
  assert.equal(item.by, 0);
  run(w, 1);
  assert.ok(Math.abs(item.y - MID) < 0.02, `${item.y}`);
});

test('a click throws it across the room, and it stays inside the hull', () => {
  const { w, p, item } = beside('bottle');
  run(w, 0.1, () => BUTTON.use);
  run(w, 0.1);
  Object.assign(p, { yaw: Math.PI, pitch: 0.1 });
  let clicked = false;
  run(w, 3, () => (clicked ? 0 : ((clicked = true), BUTTON.throw)));
  assert.equal(item.by, 0);
  assert.ok(item.z > 1.5 && item.z < 3.8, `landed at ${item.z}`);
  // From everywhere, in every direction, for every kind.
  for (const [i, l] of w.loose.entries()) {
    l.by = p.id;
    Object.assign(p, { x: i % 2 ? 6 : 1.8, y: MID, z: 0.4, yaw: i * 1.7, pitch: Math.sin(i) * 0.9, down: 0, vx: 0, vz: 0 });
    run(w, 0.1);
    clicked = false;
    run(w, 1.6, () => (clicked ? 0 : ((clicked = true), BUTTON.throw)));
    assert.ok(Math.abs(l.x) < 11.2 && Math.abs(l.z) < 4.1 && l.y > LOW - 0.05 && l.y < 5, `${l.kind} at ${l.x}, ${l.y}, ${l.z}`);
  }
});

test('a thing thrown at a goblin knocks it flat, and that is remembered', () => {
  const { w, p, item } = beside('keg');
  run(w, 0.1, () => BUTTON.use);
  const q = Object.assign(w.addPlayer(), { x: 2.2, y: MID, z: -1.6, yaw: 0 });
  Object.assign(p, { pitch: -0.1 });
  run(w, 0.1);
  let clicked = false;
  let floored = false;
  run(w, 1, (o) => {
    floored ||= q.down > 0;
    if (o !== p || clicked) return 0;
    clicked = true;
    return BUTTON.throw;
  });
  assert.ok(floored);
  assert.equal(w.tally.get(p.id)!.pelted, 1);
  assert.equal(p.down, 0);
  assert.equal(item.by, 0);
});

test('heavy things slow their carrier, and wood burns', () => {
  const { w, p, item } = beside('crate');
  run(w, 0.1, () => BUTTON.use);
  assert.equal(item.by, p.id);
  Object.assign(p, { yaw: Math.PI, pitch: 0 });
  run(w, 0.8, () => BUTTON.forward);
  assert.ok(Math.hypot(p.vx, p.vz) < 2.6, `${Math.hypot(p.vx, p.vz)}`);
  w.craft.fire = 0.2;
  Object.assign(p, { x: SUB.firebox.x + 0.75, y: LOW, z: SUB.firebox.z, yaw: Math.PI / 2, pitch: -0.3, vx: 0, vz: 0 });
  run(w, 0.2);
  run(w, 0.2, () => BUTTON.use);
  assert.equal(item.by, BURNT);
  assert.ok(w.craft.fire > 0.35);
  run(w, 1);
  assert.equal(p.load, 0);
});

test('going down, or out, drops it; the far end sees the same things', () => {
  const { w, p, item } = beside('box');
  run(w, 0.1, () => BUTTON.use);
  p.down = 20;
  run(w, 0.2);
  assert.equal(item.by, 0);
  const seen = unpackLoose(SUB.loose, packLoose(w.loose));
  for (const [i, l] of w.loose.entries()) {
    assert.equal(seen[i]!.by, l.by);
    assert.equal(seen[i]!.kind, l.kind);
    if (l.by !== BURNT) assert.ok(Math.hypot(seen[i]!.x - l.x, seen[i]!.y - l.y, seen[i]!.z - l.z) < 0.01);
  }
});

test('a thing squeezed between walls and a crowd of others never flies off or stalls the game', () => {
  const w = quiet();
  // With nobody aboard, time stands still.
  w.addPlayer();
  for (const i of w.volumes.keys()) w.volumes[i] = 12;
  // Everything piled into one corner, half in the wall.
  for (const l of w.loose) Object.assign(l, { x: 9.4, y: 1.2, z: 2.9, vx: 500, vz: 500 });
  const began = performance.now();
  run(w, 4);
  assert.equal(w.loss, null);
  assert.ok(w.loose.some((l) => l.x !== 9.4));
  assert.ok(performance.now() - began < 5000);
  for (const l of w.loose) if (l.by !== BURNT) assert.ok(Math.abs(l.x) < 11.2 && Math.abs(l.z) < 4.1 && Math.hypot(l.vx, l.vz) <= 14.01, `${l.kind} at ${l.x}, ${l.z}`);
});
