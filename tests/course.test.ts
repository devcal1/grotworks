/** Sailing: the course and its marks, wind and sail, wheel, gusts, rocks, and crossing the line. */
import assert from 'node:assert/strict';
import test from 'node:test';
import { marked } from '../src/client/calls.ts';
import { BERTH, buoysOf, GATES, MARKS, passes, placeOf, ROCKS, TURN } from '../src/sim/course.ts';
import { BUTTON, STEP } from '../src/sim/movement.ts';
import { RACES } from '../src/sim/race.ts';
import { bestBrace, drawing, driveFrom, gusting, type Rig, rigged, stepRig, windAt, windFrom } from '../src/sim/sails.ts';
import { DECKS, NEST, SHIP } from '../src/sim/ship.ts';
import { findTarget } from '../src/sim/use.ts';
import { World } from '../src/sim/world.ts';
import { TUNING } from '../src/tuning.ts';

const { sailing: S, course: C, race: R } = TUNING;

/** A crew at sea under fair skies, with no leaks and no waves aboard. */
function afloat(count = 1) {
  const world = new World({ random: () => 0.5, docked: true });
  world.choose('race');
  const crew = Array.from({ length: count }, (_, i) => Object.assign(world.addPlayer(), SHIP.spawns[i]));
  Object.assign(world.voyage.is, { phase: 'dive', job: 0 });
  Object.assign(world, { leaking: false });
  Object.assign(world.racing, { weather: 0, breaking: false });
  let seq = 0;
  const step = (seconds: number, keys: { buttons: number; yaw?: number; pitch?: number }[] = []) => {
    for (let i = 0; i < Math.round(seconds / STEP); i++) {
      seq++;
      for (const [k, p] of crew.entries()) world.queueInput(p.id, { seq, buttons: keys[k]?.buttons ?? 0, yaw: keys[k]?.yaw ?? p.yaw, pitch: keys[k]?.pitch ?? 0 });
      world.step();
    }
  };
  return { world, is: world.racing.is, crew, step };
}

test('the course goes out and comes back, with rocks beside its gates and none in them', () => {
  assert.equal(MARKS.length, GATES.length * 2 + 1);
  assert.deepEqual([...MARKS].reverse(), MARKS);
  for (const [i, g] of GATES.entries()) {
    for (const r of ROCKS) assert.ok(Math.hypot(r.x - g.x, r.z - g.z) > C.wide + r.r - 1, `a rock in gate ${i}`);
    for (const b of buoysOf(g)) {
      assert.ok(Math.abs(Math.hypot(b.x - g.x, b.z - g.z) - C.wide) < 1e-9);
      if (i) assert.ok(ROCKS.some((r) => Math.hypot(r.x - b.x, r.z - b.z) < 22), `gate ${i} marks nothing`);
    }
  }
  for (const r of ROCKS) assert.ok(Math.hypot(r.x - BERTH.x, r.z - BERTH.z) > r.r + 40, 'the start is clear');
  assert.ok(ROCKS.some((r) => r.x === TURN.x && r.z === TURN.z), 'the light has a rock to stand on');
});

test('a gate is passed between its buoys, either way, and the light by coming near it', () => {
  const g = GATES[2]!;
  const at = (ahead: number, aside: number) => ({ x: g.x + Math.cos(g.way) * ahead - Math.sin(g.way) * aside, z: g.z + Math.sin(g.way) * ahead + Math.cos(g.way) * aside });
  assert.ok(passes(2, at(-1, 5), at(1, 5)));
  assert.ok(passes(2, at(1, -12), at(-1, -12)));
  assert.ok(!passes(2, at(-1, C.wide + 1), at(1, C.wide + 1)), 'outside a buoy');
  assert.ok(!passes(2, at(-3, 0), at(-1, 0)), 'not there yet');
  assert.ok(passes(-1, TURN, { x: TURN.x + C.rounds - 1, z: TURN.z }));
  assert.ok(!passes(-1, TURN, { x: TURN.x + C.rounds + 1, z: TURN.z }));
});

test('the crew is told what comes after each mark', () => {
  assert.match(marked(1), /Over the line/);
  assert.match(marked(2), /4 more before the light/);
  assert.match(marked(GATES.length), /round the great light/);
  assert.match(marked(GATES.length + 1), /same gates/);
  assert.match(marked(GATES.length + 2), /4 more before the line/);
  assert.match(marked(MARKS.length - 1), /home, over the line/);
  assert.equal(marked(MARKS.length), '');
});

test('she sails best with the wind on her side, badly into it, and only with the sail swung to suit', () => {
  assert.ok(driveFrom(1.6) > driveFrom(Math.PI) && driveFrom(Math.PI) > driveFrom(0.5) && driveFrom(0) > 0);
  const speed = (heading: number, set: Partial<Rig> = {}, weight = 0) => {
    const r = { ...rigged(), sail: 1, ...set };
    for (let i = 0; i < 60 / STEP; i++) {
      if (set.brace === undefined) r.brace = bestBrace(windFrom(heading, windAt(i * STEP, 0).way));
      stepRig(r, heading, i * STEP, 0, 0, { set: 0, swing: 0 }, weight);
    }
    return r.speed;
  };
  const upwind = windAt(0, 0).way + Math.PI;
  const across = speed(upwind + 1.6);
  assert.ok(across > 4 && across < S.top);
  assert.ok(speed(upwind) < across * 0.5 && speed(upwind) > 0.4, 'slow into the wind, but never stuck');
  assert.ok(speed(upwind + 1.6, { sail: 0.3 }) < across * 0.75);
  assert.ok(speed(upwind + 1.6, { brace: -S.braces }) < across * 0.6, 'swung the wrong way');
  assert.ok(speed(upwind + 1.6, { torn: 1 }) < across * 0.3, 'in rags');
  assert.ok(speed(upwind + 1.6, {}, 120) < across * 0.7, 'full of water');
  for (const from of [-2.5, -1, 1, 2.5]) assert.equal(drawing(bestBrace(from), from), 1);
});

test('all sail stands in fair weather, but a gust in a storm splits it unless it is taken in', () => {
  const splits = (sail: number, storm: number, gust: boolean) => {
    const r = { ...rigged(), sail, gust: gust ? { id: 1, at: 5 } : null };
    for (let i = 0; i < 20 / STEP; i++) if (stepRig(r, 1, i * STEP, storm, 0, { set: 0, swing: 0 }, 0)) return true;
    return false;
  };
  assert.equal(splits(1, 0, false), false);
  assert.equal(splits(1, 1, false), true);
  assert.equal(splits(0.8, 0.3, false), false);
  assert.equal(splits(0.8, 0.3, true), true);
  assert.equal(splits(0.25, 1, true), false);
  assert.equal(gusting(null, 3), 0);
  assert.equal(gusting({ id: 1, at: 5 }, 4.9), 0);
});

test('one goblin steers and another sets and swings the sail, each from a post', () => {
  const { world, is, crew: [a, b], step } = afloat(2);
  const [wheel, ropes] = [SHIP.posts[0]!, SHIP.posts[1]!];
  Object.assign(a!, { x: wheel.x, y: wheel.y, z: wheel.z });
  Object.assign(b!, { x: ropes.x, y: ropes.y, z: ropes.z });
  const toward = (p: typeof wheel) => ({ yaw: Math.atan2(-(p.at.x - p.x), -(p.at.z - p.z)), pitch: -0.3 });
  step(0.2, [{ buttons: 0, ...toward(wheel) }, { buttons: 0, ...toward(ropes) }]);
  step(0.1, [{ buttons: BUTTON.use, ...toward(wheel) }, { buttons: BUTTON.use, ...toward(ropes) }]);
  step(0.2);
  assert.deepEqual([a!.post, b!.post], [0, 1]);
  assert.equal(is.sail, 0);
  step(S.sets + 0.2, [{ buttons: 0 }, { buttons: BUTTON.forward }]);
  assert.equal(is.sail, 1);
  step(1, [{ buttons: 0 }, { buttons: BUTTON.right }]);
  assert.ok(is.brace > 0.3);
  step(12);
  const { heading, speed } = is;
  assert.ok(speed > 1);
  step(6, [{ buttons: BUTTON.right }]);
  assert.ok(is.wheel === 1 && is.heading > heading + 0.2, 'to starboard');
  step(3);
  assert.equal(is.wheel, 0, 'it swings back by itself');
  step(S.shortens + 0.2, [{ buttons: 0 }, { buttons: BUTTON.back }]);
  assert.equal(is.sail, 0);
  assert.ok(world.did(a!).steered > 5 && world.did(b!).hoisted > 5);
});

test('a split sail is sewn up from the nest, by anyone with empty hands', () => {
  const { world, is, crew: [p], step } = afloat();
  is.torn = 1;
  Object.assign(p!, { x: 1.25, y: NEST, z: 0.3, vx: 0, vy: 0, vz: 0 });
  const look = { yaw: -Math.PI / 2, pitch: -0.4 };
  step(0.2, [{ buttons: 0, ...look }]);
  const outlook = { trip: world.trip, craft: world.craft, pose: world.pose, sea: world.sea, id: p!.id, loose: world.loose, octopuses: [], fires: [], boxes: [], crew: [p!], torn: true };
  assert.equal(findTarget(SHIP, [], p!, outlook)?.kind, 'sew');
  assert.notEqual(findTarget(SHIP, [], p!, { ...outlook, torn: false })?.kind, 'sew');
  assert.notEqual(findTarget(SHIP, [], { ...p!, y: DECKS.top }, outlook)?.kind, 'sew');
  step(S.mendSeconds / 2, [{ buttons: BUTTON.use, ...look }]);
  assert.ok(is.torn > 0.3 && is.torn < 0.7);
  step(S.mendSeconds / 2 + 0.3, [{ buttons: BUTTON.use, ...look }]);
  assert.equal(is.torn, 0);
});

test('gusts come once the weather turns, and can be seen some seconds ahead', () => {
  const { world, is, step } = afloat();
  const coming = () => world.racing.is.gust;
  step(60);
  assert.ok(!coming(), 'none while it is fair');
  world.racing.weather = 0.4;
  for (let i = 0; i < 60 && !coming(); i++) step(0.5);
  const { at, id } = coming()!;
  assert.ok(at - is.clock > S.gust.warning - 1);
  step(S.gust.warning + S.gust.seconds + 1);
  assert.ok(!coming(), 'and blow over');
  step(S.gust.every[1]! + 1);
  assert.ok(coming()?.id !== id);
});

test('rock stops her, floors everyone, springs a leak, and lets her go again', () => {
  const rock = ROCKS[3]!;
  const { world, is, crew: [p], step } = afloat();
  world.leaking = true;
  Object.assign(is, { x: rock.x - rock.r - 14, z: rock.z, heading: 0, speed: 5, sail: 1, brace: bestBrace(windFrom(0, windAt(0, 0).way)) });
  for (let i = 0; i < 40 && !is.jolt.id; i++) step(0.1);
  assert.equal(is.jolt.id, 1);
  assert.ok(is.jolt.x > 5 && is.jolt.hard > 2, 'at her bow');
  assert.ok(is.speed < 2.5);
  assert.ok(p!.down > 0);
  assert.ok(world.leaks.length >= 1);
  assert.equal(world.harm.get(world.leaks[0]!.id)?.by, 'rock');
  // Left to herself she works loose, and never goes through it.
  let far = 0;
  for (let i = 0; i < 90; i++) {
    step(1);
    assert.ok(Math.hypot(is.x - rock.x, is.z - rock.z) > rock.r);
    far = Math.max(far, Math.hypot(is.x - rock.x, is.z - rock.z));
  }
  assert.ok(far > rock.r + 20, `still there, ${far.toFixed(1)} metres off`);
});

test('marks count only in order, and the last of them is the finish', () => {
  const { world, is, crew, step } = afloat(2);
  /** Take her past a mark. */
  const past = (mark: number) => {
    const { x, z } = placeOf(mark);
    const way = GATES[mark]?.way ?? 0;
    Object.assign(is, { x: x - Math.cos(way) * 1, z: z - Math.sin(way) * 1, heading: way, speed: 6 });
    step(0.5);
  };
  past(1);
  assert.equal(is.passed, 0, 'the line comes first');
  for (const [i, mark] of MARKS.slice(0, -1).entries()) {
    past(mark);
    assert.equal(is.passed, i + 1);
  }
  assert.equal(world.voyage.is.phase, 'dive');
  crew[1]!.adrift = true;
  Object.assign(crew[1]!, { x: 0, z: 12 });
  past(0);
  const { result, phase, bank } = world.voyage.is;
  assert.equal(phase, 'home');
  assert.deepEqual([result?.pay, bank], [RACES[0]!.pay, RACES[0]!.pay]);
  assert.deepEqual(result?.left, [crew[1]!.look], 'whoever was in the sea');
});

test('ringing the bell gives the race up, with nothing to show for it', () => {
  const { world, crew: [p], step } = afloat();
  Object.assign(p!, { x: SHIP.bell.x + 0.9, y: DECKS.top, z: SHIP.bell.z });
  const look = { yaw: Math.PI / 2, pitch: 0.1 };
  step(0.1, [{ buttons: 0, ...look }]);
  step(R.bellSeconds - 0.4, [{ buttons: BUTTON.use, ...look }]);
  assert.equal(world.voyage.is.phase, 'dive', 'it takes a while, in case it was not meant');
  step(0.8, [{ buttons: BUTTON.use, ...look }]);
  assert.deepEqual([world.voyage.is.phase, world.voyage.is.bank, world.voyage.is.result], ['dock', 0, null]);
});
