/** Air, death, the spare-crew barrel, and starting again. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MID, SUB, TOP } from '../src/sim/level.ts';
import { BUTTON, STEP } from '../src/sim/movement.ts';
import { capacity } from '../src/sim/water.ts';
import { type Player, World } from '../src/sim/world.ts';
import { TUNING } from '../src/tuning.ts';
import { seeded } from '../src/bots/crew.ts';

const HOLD = 1;
const { air: A, spares: S, wipe: W } = TUNING;
const quiet = () => Object.assign(new World({ random: seeded(5) }), { leaking: false });
let seq = 0;
const run = (w: World, seconds: number, buttons: (p: Player) => number = () => 0) => {
  for (let i = 0; i < seconds / STEP; i++) {
    seq++;
    for (const p of w.players.values()) w.queueInput(p.id, { seq, buttons: buttons(p), yaw: p.yaw, pitch: p.pitch });
    w.step();
  }
};
const full = (w: World, room: number) => {
  w.open.fill(false);
  // The rooms below too, or it would drain away down the ladders.
  for (const [i, r] of SUB.rooms.entries()) if (i === room || r.floor < MID) w.volumes[i] = capacity(r);
};
const drain = (w: World) => w.volumes.fill(0);

test('a full tank lasts a resting crew the same time, whatever its size', () => {
  for (const size of [2, 3, 4]) {
    const w = quiet();
    for (let i = 0; i < size; i++) w.addPlayer();
    run(w, 60);
    assert.ok(Math.abs((1 - w.air) * A.minutes - 1) < 0.01, `${size}: ${w.air}`);
  }
});

test('a goblin under water drowns, but gets its breath back if it comes up in time', () => {
  const w = quiet();
  w.addPlayer();
  const p = Object.assign(w.addPlayer(), { x: -0.6, y: MID, z: 0.9 });
  full(w, HOLD);
  run(w, A.drownSeconds * 0.8);
  assert.ok(!p.dead && p.breath < 0.4);
  drain(w);
  run(w, A.recoverSeconds + 1);
  assert.equal(p.breath, 1);
  full(w, HOLD);
  run(w, A.drownSeconds + 2);
  assert.equal(p.dead, 'drowned');
});

test('a dead goblin lies limp, then its player climbs out of the barrel and can walk off', () => {
  const w = quiet();
  w.addPlayer();
  const p = Object.assign(w.addPlayer(), { x: 1.4, y: MID, z: 1.4, breath: 0.001 });
  full(w, HOLD);
  run(w, 0.5);
  assert.equal(p.dead, 'drowned');
  drain(w);
  run(w, 2);
  // On a level deck, that is. On a sloping one they slide.
  Object.assign(w.slope, { x: 0, z: 0 });
  const lay = { x: p.x, z: p.z };
  run(w, 3, () => BUTTON.forward);
  assert.ok(Math.hypot(p.x - lay.x, p.z - lay.z) < 0.05, 'the dead do not walk');
  const air = w.air;
  run(w, S.seconds - 5);
  assert.equal(p.dead, null);
  assert.ok(p.climbing > 0, 'climbing out');
  assert.ok(air - w.air > S.air && air - w.air < S.air + 0.02, 'which cost air');
  run(w, S.climbSeconds + 2);
  assert.ok(p.grounded && Math.abs(p.y - TOP) < 0.01 && p.z > SUB.spares.z + 0.6, `landed at ${p.y}, ${p.z}`);
  const { z } = p;
  run(w, 0.5, (q) => {
    q.yaw = Math.PI;
    return q === p ? BUTTON.forward : 0;
  });
  assert.ok(p.z > z + 0.8, `${z} to ${p.z}`);
});

test('two dead goblins take turns with the barrel', () => {
  const w = quiet();
  w.addPlayer();
  const dead = [w.addPlayer(), w.addPlayer()].map((p) => Object.assign(p, { breath: 0.0001, x: -0.6, z: p.id - 2 }));
  full(w, HOLD);
  run(w, 0.3);
  drain(w);
  let together = 0;
  run(w, S.seconds + 2 * S.climbSeconds + 1, () => {
    if (dead.every((p) => p.climbing > 0)) together++;
    return 0;
  });
  assert.equal(together, 0);
  assert.ok(dead.every((p) => !p.dead && !p.climbing));
});

test('with the tank empty everyone chokes, nobody comes back, and the dive is lost', () => {
  const w = quiet();
  const crew = [w.addPlayer(), w.addPlayer()];
  w.air = 0;
  crew[0]!.breath = 0.01;
  run(w, 1);
  assert.equal(crew[0]!.dead, 'choked');
  run(w, A.chokeSeconds + 1);
  assert.ok(w.loss);
  assert.deepEqual(w.loss.deaths.map((d) => d.cause), ['choked', 'choked']);
});

test('a lost crew says when it is ready, and starts again dry, whole and breathing', () => {
  const w = quiet();
  const crew = [w.addPlayer(), w.addPlayer()];
  const leak = w.addLeak()!;
  leak.size = 1;
  run(w, 20);
  for (const p of crew) p.breath = 0;
  w.air = 0;
  // E is held down as they die, which must not count as asking for another dive.
  run(w, W.pause + 1, () => BUTTON.use);
  assert.equal(w.loss?.ready.length, 0);
  assert.equal(w.loss.worst?.room, leak.room);
  assert.ok(w.loss.worst.tonnes > 5);
  run(w, 0.3);
  run(w, 0.3, (p) => (p === crew[0] ? BUTTON.use : 0));
  assert.equal(w.loss?.ready.length, 1, 'waits for the other');
  run(w, 0.3, () => BUTTON.use);
  assert.equal(w.loss, null);
  assert.equal(w.dive, 2);
  assert.ok(w.air > 0.99 && !w.leaks.length && !w.patches.length);
  assert.ok(crew.every((p) => !p.dead && p.breath === 1 && p.down === 0 && p.x > 4.2));
});

test('a lost crew dives again by itself if nobody answers', () => {
  const w = quiet();
  w.addPlayer().breath = 0;
  w.air = 0;
  run(w, W.longest + 2);
  assert.equal(w.dive, 2);
});
