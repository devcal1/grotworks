/** Leaving the sub, swimming, coming back, and what waits out there. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { groundAt, MARKS } from '../src/sim/seafloor.ts';
import { launch } from '../src/sim/craft.ts';
import { aboard, hullGap, LOCK_STEPS, MOUTH, toLocal, toWorld, WAIST } from '../src/sim/diving.ts';
import { type Hunter, Prowler, type Quarry } from '../src/sim/hunter.ts';
import { LOW, POT, SUB } from '../src/sim/level.ts';
import { BUTTON, STEP } from '../src/sim/movement.ts';
import { type Player, World } from '../src/sim/world.ts';
import { TUNING } from '../src/tuning.ts';
import { seeded } from '../src/bots/crew.ts';

const D = TUNING.diver;
const LOCK = SUB.rooms.findIndex((r) => r.name === 'lock');

/** A quiet sub with one goblin at the pegs, and a way to press its buttons. */
function lockRoom() {
  const world = new World({ random: seeded(5) });
  world.leaking = world.prowling = false;
  const p = world.addPlayer();
  // Someone has to stay aboard, or one death is a wipe.
  world.addPlayer();
  const peg = SUB.pegs[0]!;
  Object.assign(p, { x: peg.x + 0.55, y: LOW, z: peg.z - 0.1, yaw: Math.PI / 2 });
  let seq = 0;
  let [yaw, pitch] = [p.yaw, 0];
  const press = (buttons: number, steps: number, look?: { yaw: number; pitch?: number }) => {
    if (look) [yaw, pitch] = [look.yaw, look.pitch ?? 0];
    for (let i = 0; i < steps; i++) {
      world.queueInput(p.id, { seq: ++seq, buttons, yaw, pitch });
      world.step();
    }
  };
  /** Turn to a place in the sub's coordinates and swim or reach for it. */
  const toward = (to: { x: number; y: number; z: number }) => {
    const at = aboard(world.craft, p);
    const [dx, dy, dz] = [to.x - at.x, to.y - at.y - WAIST, to.z - at.z];
    return { yaw: Math.atan2(-dx, -dz) - (p.out ? world.craft.heading : 0), pitch: Math.atan2(dy, Math.hypot(dx, dz)) };
  };
  const dress = () => {
    press(BUTTON.use, (D.dressSeconds / STEP) + 8);
    press(0, 4);
  };
  const leave = () => {
    Object.assign(p, { x: POT.x, y: LOW, z: -1.05 });
    press(BUTTON.use, 6, { yaw: Math.PI });
    press(0, LOCK_STEPS + 6);
  };
  return { world, p, press, toward, dress, leave };
}

const near = (a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

test('places turn into each other and back', () => {
  const c = { x: 40, y: -30, z: 7, heading: 2.2 };
  const p = { x: 3, y: -1, z: 2 };
  assert.ok(near(toLocal(c, toWorld(c, p)), p) < 1e-9);
  assert.ok(Math.abs(hullGap(MOUTH).gap) < 0.01, 'the hatch is in the hull');
});

test('nobody gets out without a suit', () => {
  const { p, leave } = lockRoom();
  leave();
  assert.ok(!p.out && p.lock === 0);
});

test('a diver leaves a moving sub, swims off, comes back in, and the lock is a little wetter', () => {
  const { world, p, press, toward, dress, leave } = lockRoom();
  dress();
  assert.equal(p.suit, 0);
  Object.assign(world.craft, { moored: false, throttle: 0.4, heading: 0.3 });
  press(0, 240);
  leave();
  assert.ok(p.out, 'outside');
  assert.ok(near(toLocal(world.craft, p), MOUTH) < 3, 'just under the hatch');
  const speed = Math.hypot(world.craft.vx, world.craft.vz);
  assert.ok(speed > 0.8, `under way at ${speed}`);

  // Off to one side, then back to the hatch while the sub goes on.
  let furthest = 0;
  for (let i = 0; i < 110; i++) {
    press(BUTTON.forward, 1, toward({ x: 2, y: -5, z: 14 }));
    furthest = Math.max(furthest, near(toLocal(world.craft, p), MOUTH));
    assert.ok(hullGap(toLocal(world.craft, { x: p.x, y: p.y + WAIST, z: p.z })).gap > 0.3, 'never through the hull');
  }
  assert.ok(furthest > 4, `${furthest}`);
  for (let i = 0; i < 900 && p.lock === 0; i++) press(BUTTON.forward | (i % 4 < 2 ? BUTTON.use : 0), 1, toward({ ...MOUTH, y: MOUTH.y - 0.8 }));
  assert.ok(p.lock < 0 && !p.out, 'climbed in');
  press(0, LOCK_STEPS + 2);
  assert.ok(p.lock === 0 && p.y === LOW && p.grounded, 'standing in the lock');
  assert.ok(world.volumes[LOCK]! > D.bilge * 0.8);
  assert.ok(world.suits[0]! < 1 && world.suits[0]! > 0.7);
});

test('a sub at full speed leaves a diver behind', () => {
  const { world, p, press, dress, leave } = lockRoom();
  dress();
  Object.assign(world.craft, { moored: false, throttle: 1 });
  press(0, 300);
  leave();
  press(BUTTON.crouch, 60);
  press(0, 200);
  assert.ok(near(toLocal(world.craft, p), MOUTH) > 12);
});

test('suits run out, then so do their divers; on the peg they fill from the tank', () => {
  const { world, p, press, dress, leave } = lockRoom();
  dress();
  leave();
  world.suits[0] = 0.02;
  press(0, 10 / STEP);
  assert.equal(world.suits[0], 0);
  assert.ok(!p.dead);
  press(0, (D.airSeconds * 0.02 + TUNING.air.drownSeconds) / STEP);
  assert.equal(p.dead, 'drowned');
  const { air } = world;
  press(0, (TUNING.spares.seconds + 5) / STEP);
  assert.ok(!p.dead && !p.out && p.suit < 0, 'back aboard, undressed');
  press(0, D.fillSeconds / STEP);
  assert.equal(world.suits[0], 1);
  assert.ok(world.air < air - TUNING.spares.air - D.fillAir * 0.9);
});

test('divers stay out of the rock and under the surface', () => {
  const { world, p, press, dress, leave } = lockRoom();
  world.mortal = false;
  dress();
  leave();
  const random = seeded(9);
  for (let i = 0; i < 700; i++) {
    press(Math.floor(random() * 64) & ~BUTTON.use | BUTTON.forward, 12, { yaw: random() * 6, pitch: random() * 2.6 - 1.3 });
    assert.ok(p.y + WAIST > groundAt(p.x, p.z) && p.y < 0, `at ${p.x},${p.y},${p.z}`);
  }
});

/** The hunter hanging about near a sub, and one diver some way off making a steady noise. */
function hunted(seed: number, noise: (h: Hunter) => number, seconds: number) {
  const hunter = new Prowler(seeded(seed));
  const m = MARKS[30]!;
  const y = groundAt(m.x, m.z) + 13;
  const sub = { ...launch(), x: m.x, y, z: m.z, moored: false };
  Object.assign(hunter.is, { x: m.x + 30, y, z: m.z, mood: 'curious', act: 'circle', interest: 0.3 });
  const p: Quarry = { id: 7, x: m.x - 4, y: y - 5, z: m.z + 9, vx: 0, vy: 0, vz: 0, noise: 0 };
  const calls: { kind: string; at: number }[] = [];
  let caught = -1;
  let stalked = false;
  for (let i = 0; i < seconds / STEP && caught < 0; i++) {
    const { id } = hunter.is.call;
    p.noise = noise(hunter.is);
    hunter.step(sub, 0.1, true, [p]);
    stalked ||= hunter.is.mood === 'stalking';
    if (hunter.is.call.id !== id) calls.push({ kind: hunter.is.call.kind, at: i * STEP });
    if (hunter.caught !== null) caught = i * STEP;
  }
  return { hunter, calls, caught, stalked };
}

test('a noisy diver is noticed, stalked and taken, with a call well before each', () => {
  for (let seed = 1; seed <= 12; seed++) {
    const { calls, caught } = hunted(seed, () => D.noise, 120);
    assert.ok(caught > 0, `seed ${seed}: never caught`);
    const noticed = calls.find((c) => c.kind === 'stalking')!.at;
    const lunged = calls.findLast((c) => c.kind === 'lunge')!.at;
    assert.ok(caught - noticed > 9, `seed ${seed}: ${caught - noticed} s from notice`);
    assert.ok(caught - lunged >= TUNING.stalker.warnSeconds, `seed ${seed}: ${caught - lunged} s from the last call`);
  }
});

test('a diver who hangs still when it calls is lost again', () => {
  for (let seed = 1; seed <= 12; seed++) {
    const { hunter, caught, stalked } = hunted(seed, (h) => (h.mood === 'stalking' || h.mood === 'losing' ? 0 : D.noise), 40);
    assert.ok(stalked && caught < 0, `seed ${seed}`);
    assert.notEqual(hunter.is.mood, 'stalking');
  }
});

test('what it takes is dead, mourned, and replaced', () => {
  const { world, p, press, dress, leave } = lockRoom();
  dress();
  leave();
  world.prowling = true;
  const prey: Player = p;
  Object.assign(world.hunter, { x: p.x + 9, y: p.y, z: p.z, mood: 'curious', act: 'circle', interest: 0.3 });
  for (let i = 0; i < 60 / STEP && !prey.dead; i++) press(BUTTON.forward, 1, { yaw: i * 0.03 });
  assert.equal(prey.dead, 'taken');
  press(0, 20);
  assert.ok(near(p, { ...world.hunter, y: world.hunter.y - WAIST }) < 0.5, 'carried off');
});
