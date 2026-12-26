/** Rules of the race's wreck: the anchor, going over the side, and getting salvage aboard. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ROCKS } from '../src/sim/course.ts';
import { toLocal, toWorld, WAIST } from '../src/sim/diving.ts';
import { BUTTON, STEP } from '../src/sim/movement.ts';
import { LOOT, placeOf } from '../src/sim/salvage.ts';
import { clearance, groundAt, hullGap, WRECK } from '../src/sim/shallows.ts';
import { DECKS, HAWSE, KEEL, LADDER, SHIP } from '../src/sim/ship.ts';
import { findTarget } from '../src/sim/use.ts';
import { heldAt } from '../src/sim/voyage.ts';
import { type Player, World } from '../src/sim/world.ts';
import { TUNING } from '../src/tuning.ts';
import { seeded } from '../src/bots/crew.ts';
import { facing } from '../src/bots/paths.ts';

const KINDS = LOOT.race;
const A = TUNING.anchor;

/** Lying over the wreck in weather that stays as it is, with nothing leaking. */
function overWreck(goblins: number, storm = 0) {
  const w = Object.assign(new World({ random: seeded(5), docked: true }), { leaking: false });
  w.choose('race');
  const crew = Array.from({ length: goblins }, (_, i) => Object.assign(w.addPlayer(), SHIP.spawns[i]));
  Object.assign(w.trip, { phase: 'dive', job: 0 });
  Object.assign(w.racing, { weather: storm, breaking: false });
  Object.assign(w.racing.is, { x: WRECK.x, z: WRECK.z, heading: -0.14 });
  return { w, crew };
}
let seq = 0;
const run = (w: World, seconds: number, each: (p: Player) => { buttons: number; yaw?: number; pitch?: number } = () => ({ buttons: 0 })) => {
  for (let i = 0; i < seconds / STEP; i++) {
    seq++;
    for (const p of w.players.values()) w.queueInput(p.id, { yaw: p.yaw, pitch: p.pitch, ...each(p), seq });
    w.step();
  }
};
const at = (p: Player, x: number, z: number) => Object.assign(p, { x, y: DECKS.top, z, vx: 0, vz: 0 });
const holding = (p: Player, look: { x: number; y: number; z: number }) => (q: Player) => (q === p ? facing(p, look, BUTTON.use) : { buttons: 0 });
/** Press E once, for whoever this is. */
const tap = (w: World, p: Player) => { run(w, 0.3); run(w, 0.3, (q) => ({ buttons: q === p ? BUTTON.use : 0 })); run(w, 0.3); };
const dropped = (w: World, p: Player) => {
  at(p, 7.35, 0);
  run(w, A.drops + 0.6, holding(p, SHIP.windlass));
  assert.equal(w.racing.is.anchor.is, 'down');
  run(w, 5);
};

test('the wreck lies in shallow water clear of rocks, with everything on it within reach', () => {
  for (const r of ROCKS) assert.ok(Math.hypot(r.x - WRECK.x, r.z - WRECK.z) > r.r + WRECK.reach + 12, 'a rock in the way');
  assert.ok(-groundAt(WRECK.x, WRECK.z) > -KEEL + 6 && -groundAt(WRECK.x, WRECK.z) < A.deepest);
  assert.ok(-groundAt(0, 0) > A.deepest, 'deep at the start');
  for (const k of KINDS) {
    const p = placeOf(k);
    assert.ok(clearance(p.x, p.y, p.z).gap > -0.05, `${k.name} is buried`);
    // Straight up from it is open water, for a diver and a rope.
    for (let y = p.y + 1; y < -3; y += 0.3) assert.ok(clearance(p.x, y, p.z).gap > 0.3, `${k.name} is shut in at ${y}`);
  }
  assert.ok(KINDS.some((k) => k.heavy) && KINDS.some((k) => !k.heavy));
});

test('her outside is where her inside says', () => {
  assert.ok(hullGap({ x: 0, y: 0, z: 0 }).gap < -2);
  assert.ok(hullGap({ x: 0, y: KEEL - 1, z: 0 }).gap > 0.7 && hullGap({ x: 0, y: KEEL - 1, z: 0 }).ny < -0.9);
  assert.ok(Math.abs(hullGap({ x: 0, y: 1, z: 6 }).gap - 1.94) < 0.3);
  assert.ok(hullGap({ x: 14, y: 1, z: 0 }).nx > 0.9);
});

test('the anchor brings her up, holds her bow to the wind, and is hove in again by whoever has the patience', () => {
  const { w, crew: [a, b] } = overWreck(2);
  const { is } = w.racing;
  dropped(w, a!);
  run(w, 90);
  const bow = Math.hypot(is.x + Math.cos(is.heading) * HAWSE - is.anchor.x, is.z + Math.sin(is.heading) * HAWSE - is.anchor.z);
  assert.ok(bow > A.scope - 3 && bow < A.scope + 1, `${bow} metres of cable`);
  assert.ok(Math.abs(is.heading - Math.atan2(is.anchor.z - is.z, is.anchor.x - is.x)) < 0.3, 'swung to it');
  at(a!, 7.35, -0.4);
  at(b!, 7.35, 0.4);
  let seconds = 0;
  while (is.anchor.is === 'down' && seconds < 60) { run(w, 0.5, (p) => facing(p, SHIP.windlass, BUTTON.use)); seconds += 0.5; }
  assert.ok(seconds > 8 && seconds < 20, `${seconds} seconds`);
  run(w, 3, (p) => facing(p, SHIP.windlass, BUTTON.use));
  assert.equal(is.anchor.is, 'home', 'still heaving, they do not let it go again');
});

test('a cut cable is quick, and there is no other anchor', () => {
  const { w, crew: [a] } = overWreck(1);
  dropped(w, a!);
  run(w, A.cuts + 0.5, (p) => facing(p, SHIP.windlass, BUTTON.lamp));
  assert.equal(w.racing.is.anchor.is, 'gone');
  run(w, 3, (p) => facing(p, SHIP.windlass, BUTTON.use));
  assert.equal(w.racing.is.anchor.is, 'gone');
});

test('out of her depth she cannot anchor', () => {
  const { w, crew: [a] } = overWreck(1);
  Object.assign(w.racing.is, { x: 30, z: 0 });
  at(a!, 7.35, 0);
  run(w, 3, holding(a!, SHIP.windlass));
  assert.equal(w.racing.is.anchor.is, 'home');
});

test('squalls at the height of the storm drag the anchor, and fair weather does not', () => {
  const far = [0, 1].map((storm) => {
    const { w, crew: [a] } = overWreck(1, storm);
    dropped(w, a!);
    const { x, z } = w.racing.is.anchor;
    run(w, 120);
    return Math.hypot(w.racing.is.anchor.x - x, w.racing.is.anchor.z - z);
  }) as [number, number];
  assert.ok(far[0] < 0.1 && far[1] > 4 && far[1] < 60, `${far}`);
});

test('a goblin goes over the side only in a suit, swims, and climbs back up the ladder', () => {
  const { w, crew: [p] } = overWreck(1);
  w.racing.held = true;
  at(p!, LADDER.x, LADDER.z + 0.6);
  run(w, 0.5, holding(p!, SHIP.side));
  assert.equal(p!.out, false);
  p!.suit = 0;
  run(w, 0.2);
  run(w, 0.3, holding(p!, SHIP.side));
  assert.equal(p!.out, true);
  run(w, 4);
  assert.ok(p!.y < -2 && w.suits[0]! < 1 && p!.breath === 1, 'sinking, and breathing from the suit');
  Object.assign(p!, toWorld(w.pose, { ...LADDER.foot, y: LADDER.foot.y - 1 }), { vx: 0, vy: 0, vz: 0 });
  run(w, TUNING.race.climbs + 0.6, (q) => ({ buttons: q.out ? BUTTON.use | BUTTON.jump : 0 }));
  assert.equal(p!.out, false);
  assert.ok(p!.y > DECKS.top - 0.1 && Math.abs(p!.z) < 3.5);
});

test('a light piece is handed up at the ladder, and a heavy one is hauled up by the winch', () => {
  const { w, crew: [diver, mate] } = overWreck(2);
  w.racing.held = true;
  const { pieces, rope, stowed } = w.trip;
  assert.equal(stowed.length, 0);
  const [cup, box] = [KINDS.findIndex((k) => k.shape === 'cup'), KINDS.findIndex((k) => k.shape === 'strongbox')];
  const by = (q: { x: number; y: number; z: number }) => Object.assign(diver!, { x: q.x, y: q.y - WAIST + 0.6, z: q.z, vx: 0, vy: 0, vz: 0, out: true, suit: 0 });
  by(pieces[cup]!);
  tap(w, diver!);
  assert.equal(w.voyage.heldBy(diver!.id), cup);
  by(toWorld(w.pose, LADDER.foot));
  Object.assign(pieces[cup]!, heldAt(diver!));
  tap(w, diver!);
  assert.deepEqual(w.trip.stowed, [cup]);
  by(rope);
  tap(w, diver!);
  assert.equal(rope.by, diver!.id);
  by(pieces[box]!);
  tap(w, diver!);
  assert.equal(rope.piece, box);
  at(mate!, 5.2, 1.35);
  run(w, 45, holding(mate!, SHIP.winch));
  assert.deepEqual(w.trip.stowed, [cup, box]);
  assert.equal(w.voyage.worth, KINDS[cup]!.worth + KINDS[box]!.worth);
});

test('a squall on the cable tears the rope out of a diver\'s hands', () => {
  const { w, crew: [diver, mate] } = overWreck(2);
  dropped(w, mate!);
  Object.assign(diver!, w.trip.rope, { y: w.trip.rope.y - WAIST, out: true, suit: 0 });
  tap(w, diver!);
  assert.equal(w.trip.rope.by, diver!.id);
  w.racing.is.gust = { id: 1, at: w.racing.is.clock + 0.2 };
  run(w, 0.5);
  assert.equal(w.trip.rope.by, 0);
});

test('a diver the ship sails away from is lost', () => {
  const { w, crew: [p] } = overWreck(2);
  Object.assign(p!, { x: WRECK.x, y: -8, z: WRECK.z, out: true, suit: 0 });
  run(w, 1);
  assert.equal(p!.dead, null);
  w.racing.is.x += TUNING.race.strays + 1;
  run(w, 0.2);
  assert.equal(p!.dead, 'left');
});

test('nothing on deck is out of reach, and nobody dives from the rail without a suit', () => {
  const { w, crew: [p] } = overWreck(1);
  const outlook = { trip: w.trip, craft: w.craft, pose: w.pose, sea: w.sea, id: p!.id, loose: w.loose, octopuses: [], fires: [], boxes: [] };
  const see = (x: number, z: number, look: { x: number; y: number; z: number }, suit = -1) => {
    at(p!, x, z);
    return findTarget(SHIP, [], { ...p!, suit, ...facing(p!, look, 0) }, outlook)?.kind;
  };
  assert.equal(see(7.35, 0, SHIP.windlass), 'anchor');
  assert.equal(see(5.2, 1.35, SHIP.winch), 'winch');
  assert.equal(see(LADDER.x, LADDER.z + 0.6, SHIP.side, 0), 'pot');
  assert.equal(see(LADDER.x, LADDER.z + 0.6, SHIP.side), 'hold');
  for (const peg of SHIP.pegs) assert.equal(see(peg.x + 0.75, peg.z, peg), 'suit');
  assert.ok(toLocal(w.pose, toWorld(w.pose, LADDER.foot)).z < -3);
});
