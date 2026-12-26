/** Rules of the pumps' dials, the harpoons, the octopuses, and the sharks. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { toWorld, WAIST } from '../src/sim/diving.ts';
import { LOW, MID, SUB } from '../src/sim/level.ts';
import { BUTTON, eyeHeight, STEP } from '../src/sim/movement.ts';
import { octopusAt, SEATS } from '../src/sim/octopus.ts';
import { type Player, World } from '../src/sim/world.ts';
import { TUNING } from '../src/tuning.ts';
import { canReach, seeded } from '../src/bots/crew.ts';

const O = TUNING.octopus;
/** Deep in open water with nothing going wrong but what the test brings. */
function deep(goblins: number) {
  const w = Object.assign(new World({ random: seeded(5) }), { leaking: false, prowling: false, teeming: false, clingy: false });
  Object.assign(w.craft, { x: 601, y: -130, z: 124, moored: false, running: false });
  return { w, crew: Array.from({ length: goblins }, () => w.addPlayer()) };
}
const run = (w: World, seconds: number, each?: () => void) => {
  for (let i = 0; i < seconds / STEP; i++) { each?.(); w.step(); }
};
let seq = 0;
const send = (w: World, p: Player, buttons: number) => w.queueInput(p.id, { seq: ++seq, buttons, yaw: p.yaw, pitch: p.pitch });
function tap(w: World, p: Player, button: number) {
  for (const buttons of [0, button, 0]) for (let i = 0; i < 8; i++) { send(w, p, buttons); w.step(); }
}
/** Stand somewhere aboard and look at something. */
function face(p: Player, x: number, y: number, z: number, at: { x: number; y: number; z: number }) {
  Object.assign(p, { x, y, z, yaw: Math.atan2(-(at.x - x), -(at.z - z)), pitch: Math.atan2(at.y - y - eyeHeight(false), Math.hypot(at.x - x, at.z - z)) });
}
/** Hold a diver in the water beside an octopus. */
function beside(w: World, p: Player, seat: number) {
  const { out } = SEATS[seat]!;
  const o = octopusAt({ seat, far: 1.4 });
  const at = toWorld(w.craft, { x: o.x, y: o.y - WAIST, z: o.z });
  Object.assign(p, { ...at, vx: 0, vy: 0, vz: 0, out: true, suit: p.id % 2, yaw: Math.atan2(out.x, out.z), pitch: 0 });
}

test('a pump says whether it is lifting water or sucking air', () => {
  const { w, crew: [p] } = deep(1);
  const pump = SUB.pumps[1]!;
  face(p!, pump.x - 0.7, LOW, pump.z, pump);
  w.volumes[pump.room] = 12;
  run(w, 3, () => send(w, p!, BUTTON.use));
  assert.ok(w.pumps[1]!.on && w.pumps[1]!.flow > 0.9, `${w.pumps[1]!.flow}`);
  assert.equal(w.pumps[1]!.room, pump.room);
  w.volumes[pump.room] = 0;
  run(w, 2, () => send(w, p!, BUTTON.use));
  assert.ok(w.pumps[1]!.on && w.pumps[1]!.flow < 0.05, 'dry');
  run(w, 1, () => send(w, p!, 0));
  assert.equal(w.pumps[1]!.on, false);
});

test('there are two harpoons, within reach, and they can be put back', () => {
  const rack = SUB.harpoons;
  assert.ok(canReach({ x: 6, y: MID, z: 0 }, { x: rack.x - 0.7, y: LOW, z: rack.z }));
  const { w, crew } = deep(3);
  for (const p of crew) {
    face(p, rack.x - 0.7, LOW, rack.z, rack);
    tap(w, p, BUTTON.use);
  }
  assert.deepEqual(crew.map((p) => p.armed), [true, true, false]);
  tap(w, crew[0]!, BUTTON.use);
  assert.equal(crew[0]!.armed, false);
});

test('an octopus slows the sub and springs leaks until it is stabbed off', () => {
  const { w, crew: [p] } = deep(1);
  w.leaking = true;
  Object.assign(w, { nextLeak: 9999 });
  w.octopuses.come(3);
  run(w, 20);
  assert.equal(w.octopuses.clinging, 1);
  run(w, O.squeeze[1]! + 1);
  assert.ok(w.leaks.length > 0 && w.harm.get(w.leaks[0]!.id)!.by === 'arms');
  beside(w, p!, 3);
  tap(w, p!, BUTTON.throw);
  assert.equal(w.octopuses.all[0]!.hurt, 0, 'bare hands do nothing');
  p!.armed = true;
  for (let i = 0; i < O.stabs; i++) {
    beside(w, p!, 3);
    tap(w, p!, i % 2 ? BUTTON.use : BUTTON.throw);
    run(w, 0.4);
  }
  assert.equal(w.octopuses.clinging, 0);
  run(w, 5);
  assert.equal(w.octopuses.all.length, 0);
});

test('a shark bites through half the air, then kills, and a harpoon in time drives it off', () => {
  const hunted = (armed: boolean) => {
    const { w, crew: [p] } = deep(1);
    w.octopuses.come(3);
    run(w, 20);
    assert.equal(w.sharks.all.length, 0, 'nothing comes while everyone is in');
    p!.armed = armed;
    let bites = 0;
    let air = 1;
    let fled = false;
    let end: Player['dead'] = null;
    w.suits.fill(1);
    w.clingy = true;
    run(w, 110, () => {
      end ??= p!.dead;
      if (end) return;
      const o = octopusAt({ seat: 3, far: 2.5 });
      Object.assign(p!, { ...toWorld(w.craft, { x: o.x, y: o.y - WAIST, z: o.z }), vx: 0, vy: 0, vz: 0, out: true, suit: 0 });
      const s = w.sharks.all.find((k) => k.mood === 'lunging');
      if (s) Object.assign(p!, { yaw: Math.atan2(-(s.x - p!.x), -(s.z - p!.z)), pitch: 0 });
      send(w, p!, s && w.tick % 6 < 3 && Math.hypot(s.x - p!.x, s.z - p!.z) < 5 ? BUTTON.throw : 0);
      if (w.suits[0]! < air - 0.3) bites++;
      air = w.suits[0]!;
      fled ||= w.sharks.all.some((k) => k.mood === 'leaving');
    });
    return { bites, fled, dead: end };
  };
  const bare = hunted(false);
  assert.ok(bare.bites >= 1);
  assert.equal(bare.dead, 'eaten');
  const armed = hunted(true);
  assert.ok(armed.fled);
  assert.equal(armed.dead, null);
});
