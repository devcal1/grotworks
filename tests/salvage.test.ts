/** Rules of the dock, of carrying, of the winch and of the hold. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { canReach } from '../src/bots/crew.ts';
import { clearance, GIANT, groundAt } from '../src/sim/seafloor.ts';
import { WAIST } from '../src/sim/diving.ts';
import { ASHORE } from '../src/sim/hull.ts';
import { MID, SUB } from '../src/sim/level.ts';
import { BUTTON, eyeHeight, STEP } from '../src/sim/movement.ts';
import { placeOf, SALVAGE } from '../src/sim/salvage.ts';
import { heldAt, mouthOf } from '../src/sim/voyage.ts';
import { type Player, World } from '../src/sim/world.ts';
import { TUNING } from '../src/tuning.ts';
import { seeded } from '../src/bots/crew.ts';

const HOVER = { x: 601, y: -144, z: 124 };
/** Hanging over the wreck with nothing going wrong. */
function overWreck(goblins: number) {
  const w = Object.assign(new World({ random: seeded(5) }), { leaking: false, prowling: false });
  Object.assign(w.craft, HOVER, { moored: false, running: false });
  const crew = Array.from({ length: goblins }, () => w.addPlayer());
  return { w, crew };
}
const run = (w: World, seconds: number, each?: () => void) => {
  for (let i = 0; i < seconds / STEP; i++) { each?.(); w.step(); }
};
let seq = 0;
const send = (w: World, p: Player, buttons: number) => w.queueInput(p.id, { seq: ++seq, buttons, yaw: p.yaw, pitch: p.pitch });
function tap(w: World, p: Player, button: number = BUTTON.use) {
  // A few steps of each, since the server holds back the first inputs to smooth out lag.
  for (const buttons of [0, button, 0]) for (let i = 0; i < 8; i++) { send(w, p, buttons); w.step(); }
}
/** Put a goblin outside, right by a piece. */
function beside(w: World, p: Player, index: number, aside = 0) {
  const at = w.voyage.is.pieces[index]!;
  Object.assign(p, { x: at.x + aside, y: at.y - WAIST + 0.5, z: at.z + 0.62, vx: 0, vy: 0, vz: 0, yaw: 0, pitch: 0, out: true, suit: p.id % SUB.pegs.length });
}
const indexOf = (shape: string) => SALVAGE.findIndex((k) => k.shape === shape);
const [KETTLE, CAPSTAN, FLASK] = [indexOf('kettle'), indexOf('capstan'), indexOf('flask')];

test('every piece lies clear of the ground and the wreck', () => {
  for (const k of SALVAGE) {
    const p = placeOf(k);
    assert.ok(clearance(p.x, p.y, p.z).gap > -0.05, `${k.name} is buried`);
  }
});

test('the trench opens on the gulf, and nothing worth having lies in it', () => {
  assert.ok(groundAt(GIANT.x, GIANT.z) < -300);
  // From the trench's floor there is a clear sight of what stands out there.
  for (let t = 0; t < 1; t += 0.02) {
    const [x, y, z] = [GIANT.x, -203 + (GIANT.y + 203) * t, 172 + (GIANT.z - 172) * t];
    assert.ok(groundAt(x, z) < y, `rock in the way at z ${z.toFixed(0)}`);
  }
  for (const k of SALVAGE) assert.ok(placeOf(k).y > -212, k.name);
});

test('the winch and the red lever can be reached', () => {
  const from = { x: 6, y: MID, z: 0 };
  assert.ok(canReach(from, { x: SUB.winch.x - 0.75, y: MID, z: SUB.winch.z }));
  assert.ok(canReach(from, { x: SUB.dump.x - 0.8, y: MID, z: SUB.dump.z }));
});

test('one goblin carries a light piece to the hatch and sends it up', () => {
  const { w, crew: [p] } = overWreck(1);
  beside(w, p!, KETTLE);
  tap(w, p!);
  assert.equal(w.voyage.heldBy(p!.id), KETTLE);
  run(w, 0.2);
  assert.equal(p!.load, 1);
  const mouth = mouthOf(w.craft);
  Object.assign(p!, { x: mouth.x, y: mouth.y - WAIST - 0.6, z: mouth.z });
  Object.assign(w.voyage.is.pieces[KETTLE]!, heldAt(p!));
  tap(w, p!);
  assert.deepEqual(w.voyage.is.stowed, [KETTLE]);
  assert.equal(p!.load, 0);
});

test('a heavy piece holds one goblin down, and moves for two', () => {
  const { w, crew: [a, b] } = overWreck(2);
  beside(w, a!, CAPSTAN, -0.4);
  tap(w, a!);
  run(w, 0.2);
  assert.equal(a!.load, 3);
  const from = { ...w.voyage.is.pieces[CAPSTAN]! };
  const pull = (p: Player) => send(w, p, BUTTON.forward | BUTTON.jump);
  run(w, 2, () => pull(a!));
  const stuck = w.voyage.is.pieces[CAPSTAN]!;
  assert.ok(Math.hypot(stuck.x - from.x, stuck.z - from.z) < 0.3, 'it will not budge');
  beside(w, b!, CAPSTAN, 0.4);
  tap(w, b!);
  run(w, 0.2);
  assert.deepEqual([a!.load, b!.load], [2, 2]);
  run(w, 3, () => { pull(a!); pull(b!); });
  assert.ok(Math.hypot(stuck.x - from.x, w.voyage.is.pieces[CAPSTAN]!.y - from.y, w.voyage.is.pieces[CAPSTAN]!.z - from.z) > 1.5, 'the two of them shift it');
});

test('or goes up on the rope, with someone at the winch', () => {
  const { w, crew: [diver, hand] } = overWreck(2);
  run(w, 0.1);
  const { rope } = w.voyage.is;
  // It hangs under the sub, ready to be taken.
  Object.assign(diver!, { x: rope.x, y: rope.y - WAIST, z: rope.z + 0.5, out: true, suit: 0 });
  tap(w, diver!);
  assert.equal(rope.by, diver!.id);
  beside(w, diver!, CAPSTAN);
  run(w, 0.2);
  assert.ok(rope.long > 5, 'it runs out behind');
  tap(w, diver!);
  assert.equal(rope.piece, CAPSTAN);
  assert.equal(rope.by, 0);
  run(w, 3);
  assert.equal(w.voyage.is.stowed.length, 0, 'nothing comes up by itself');
  Object.assign(hand!, { x: SUB.winch.x - 0.75, y: MID, z: SUB.winch.z, yaw: -Math.PI / 2, pitch: Math.atan2(SUB.winch.y - MID - eyeHeight(false), 0.75) });
  run(w, 40, () => send(w, hand!, BUTTON.use));
  assert.deepEqual(w.voyage.is.stowed, [CAPSTAN]);
  assert.equal(rope.piece, -1);
  assert.equal(rope.long, TUNING.salvage.hangs, 'and hangs there for the next one');
});

test('a rope let go of is wound back in empty', () => {
  const { w, crew: [diver, hand] } = overWreck(2);
  const { rope } = w.voyage.is;
  w.voyage.take(diver!.id);
  Object.assign(diver!, { x: HOVER.x + 14, y: HOVER.y - 8, z: HOVER.z, out: true, suit: 0 });
  run(w, 0.1);
  assert.ok(rope.long > 10);
  tap(w, diver!);
  assert.equal(rope.by, 0);
  run(w, 1);
  assert.ok(rope.long > 10, 'it lies where it was dropped');
  Object.assign(hand!, { x: SUB.winch.x - 0.75, y: MID, z: SUB.winch.z, yaw: -Math.PI / 2, pitch: Math.atan2(SUB.winch.y - MID - eyeHeight(false), 0.75) });
  run(w, 8, () => send(w, hand!, BUTTON.use));
  assert.equal(rope.long, TUNING.salvage.hangs);
});

test('a dead or missing goblin lets go', () => {
  const { w, crew: [a, b] } = overWreck(2);
  beside(w, a!, KETTLE);
  tap(w, a!);
  beside(w, b!, FLASK);
  tap(w, b!);
  w.removePlayer(b!.id);
  assert.equal(w.voyage.heldBy(b!.id), -1);
  run(w, 5);
  Object.assign(a!, { out: false, x: 0, y: MID, z: 0 });
  run(w, 0.2);
  assert.equal(w.voyage.heldBy(a!.id), -1);
});

test('a flask of air helps, and a full hold is slow to rise', () => {
  const { w } = overWreck(1);
  w.air = 0.5;
  w.voyage.stow(FLASK);
  const rise = (cargo: number[]) => {
    const { w: s } = overWreck(1);
    for (const i of cargo) s.voyage.stow(i);
    s.craft.ballast = 1;
    run(s, 10);
    return s.craft.y - HOVER.y;
  };
  assert.ok(rise([...SALVAGE.keys()]) < rise([]) * 0.75);
});

test('the red lever drops most of the haul and takes the sub straight up', () => {
  const { w } = overWreck(1);
  for (let i = 0; i < 8; i++) w.voyage.stow(i);
  w.voyage.dump();
  assert.deepEqual(w.voyage.is.stowed, [0, 1]);
  w.craft.blown = true;
  run(w, 40);
  assert.equal(w.voyage.is.phase, 'home');
  assert.equal(w.voyage.is.result!.dumped, 6);
  assert.equal(w.voyage.is.bank, w.voyage.is.result!.worth);
});

test('the crew takes a job, boards, casts off, and comes back to the dock with its brass', () => {
  const w = Object.assign(new World({ random: seeded(5), docked: true }), { leaking: false, prowling: false });
  const [a, b] = [w.addPlayer(), w.addPlayer()];
  assert.ok(a.x > ASHORE);
  const { plank, notes } = SUB.dock;
  Object.assign(a, { x: plank.x, y: 1.2, z: plank.z - 1.3 });
  tap(w, a);
  assert.ok(a.x > ASHORE, 'nobody sails without a job');
  Object.assign(b, { x: notes[1]!.x, y: 0, z: notes[1]!.z + 1, yaw: 0, pitch: Math.atan2(notes[1]!.y - eyeHeight(false), 1) });
  tap(w, b);
  assert.equal(w.voyage.is.job, w.voyage.is.offers[1]);
  // The one this haul is for.
  w.voyage.is.job = 1;
  tap(w, a);
  assert.ok(a.x < ASHORE, 'aboard');
  assert.ok(w.voyage.is.going! > TUNING.voyage.castOff, 'waiting for the other');
  Object.assign(b, { x: plank.x, y: 1.2, z: plank.z - 1.3 });
  tap(w, b);
  run(w, TUNING.voyage.castOff + 0.5);
  assert.equal(w.voyage.is.phase, 'dive');
  // Down, and up again.
  Object.assign(w.craft, HOVER, { moored: false });
  w.step();
  w.voyage.stow(indexOf('figurehead'));
  Object.assign(w.craft, { y: -5.2, ballast: 1 });
  w.step();
  assert.equal(w.voyage.is.phase, 'home');
  assert.equal(w.voyage.is.bank, 55 + 90);
  run(w, TUNING.wipe.pause + 0.2, () => { send(w, a, 0); send(w, b, 0); });
  tap(w, a);
  assert.equal(w.voyage.is.phase, 'home', 'waits for everyone');
  tap(w, b);
  assert.equal(w.voyage.is.phase, 'dock');
  assert.equal(w.voyage.is.bank, 145, 'and keeps the brass');
  assert.equal(w.voyage.is.pieces[indexOf('figurehead')]!.at, 'sea');
});
