/** The gnomes: a rival who sails the same course, stops at the wreck, and wins or loses by the same marks. */
import assert from 'node:assert/strict';
import test from 'node:test';
import { Calls } from '../src/client/calls.ts';
import { headline } from '../src/client/awards.ts';
import { GATES, MARKS, placeOf, ROCKS } from '../src/sim/course.ts';
import { THEIR_DROP } from '../src/sim/gnomes.ts';
import { makeFor, progress } from '../src/sim/pilot.ts';
import { RACES } from '../src/sim/race.ts';
import { groundAt, WRECK } from '../src/sim/shallows.ts';
import { TUNING } from '../src/tuning.ts';
import { rivals } from './rivals.ts';

const { gnomes: G, course: C, anchor: A } = TUNING;
const race = RACES[0]!;

test('they anchor in shallow water on the far side of the wreck, clear of rocks and of us', () => {
  assert.ok(-groundAt(THEIR_DROP.x, THEIR_DROP.z) < A.deepest);
  assert.ok(Math.hypot(THEIR_DROP.x - WRECK.x, THEIR_DROP.z - WRECK.z) > WRECK.reach + 15);
  for (const r of ROCKS) assert.ok(Math.hypot(THEIR_DROP.x - r.x, THEIR_DROP.z - r.z) > r.r + A.scope + 14);
});

test('progress only ever grows on the way round, and ends the same for everyone', () => {
  let last = -1;
  for (const passed of MARKS.keys()) {
    const [a, b] = [passed ? placeOf(MARKS[passed - 1]!) : { x: 0, z: 0 }, placeOf(MARKS[passed]!)];
    for (const part of [0.1, 0.5, 0.9]) {
      const now = progress({ x: a.x + (b.x - a.x) * part, z: a.z + (b.z - a.z) * part, passed });
      assert.ok(now > last);
      last = now;
    }
  }
  assert.ok(progress({ x: 500, z: 0, passed: MARKS.length }) > last);
  const g = GATES[2]!;
  const to = makeFor({ x: g.x - Math.cos(g.way) * 100, z: g.z - Math.sin(g.way) * 100 }, 2);
  assert.ok(Math.hypot(to.x - g.x, to.z - g.z) < 40, 'lined up in front of it');
});

test('they wait for us to get going, but not for ever', () => {
  const { is, them, step } = rivals();
  const { x } = them;
  step(5);
  assert.deepEqual([them.x, them.doing], [x, 'waiting']);
  is.speed = 2;
  step(1);
  assert.notEqual(them.doing, 'waiting');
  const late = rivals();
  late.step(G.patience + 2);
  assert.notEqual(late.them.doing, 'waiting');
});

test('two ships that meet are pushed apart, and both have something to mend', () => {
  const { world, is, them, step } = rivals();
  world.leaking = true;
  Object.assign(them, { x: 0, z: 0, heading: 0, doing: 'sailing' });
  Object.assign(is, { x: -4, z: -14, heading: Math.PI / 2, speed: 5 });
  step(2);
  assert.equal(is.jolt.by, 'gnomes');
  assert.ok(world.leaks.length === 1 && world.harm.get(world.leaks[0]!.id)?.by === 'gnomes');
  assert.ok(them.holes >= 1 && is.speed < 4);
  step(40);
  assert.ok(Math.hypot(is.x - them.x, is.z - them.z) > 8);
});

/** Take our ship over the line. */
function home({ is, step }: ReturnType<typeof rivals>) {
  const g = GATES[0]!;
  Object.assign(is, { passed: MARKS.length - 1, x: g.x + Math.cos(g.way), z: g.z + Math.sin(g.way), heading: g.way + Math.PI, speed: 6 });
  step(0.6);
}

test('the purse goes to the first ship home with something from the wreck', () => {
  const paid = (stowed: number[], theirs: number) => {
    const all = rivals();
    all.step(1);
    Object.assign(all.them, theirs ? { home: theirs, doing: 'home', passed: MARKS.length } : {});
    all.world.voyage.is.stowed = stowed;
    home(all);
    const { result, bank } = all.world.voyage.is;
    assert.equal(bank, result!.worth + result!.pay + result!.purse);
    assert.equal(result!.pay, race.pay);
    return result!;
  };
  const won = paid([0], 0);
  assert.equal(won.purse, race.purse);
  assert.match(headline(won, 'race'), /First home/);
  assert.equal(paid([], 0).purse, 0, 'nothing to show for it');
  const beaten = paid([0], 1);
  assert.equal(beaten.purse, 0);
  assert.equal(beaten.gnomes?.home, 1);
  assert.match(headline(beaten, 'race'), /behind the gnomes/);
});

test('the crew hears of the gnomes, but not twice of the same thing', () => {
  const { world, is, them, step } = rivals();
  step(0.1);
  const calls = new Calls();
  const say = (now: number) => calls.say(world.sub(), now);
  say(0);
  them.doing = 'sailing';
  assert.match(say(1), /gnomes are off/);
  Object.assign(them, { passed: 2, x: placeOf(1).x, z: placeOf(1).z });
  assert.match(say(9000), /got ahead of us/);
  assert.equal(say(20000), '');
  them.doing = 'heaving';
  assert.match(say(30000), /leaving/);
  is.jolt = { ...is.jolt, id: 9, by: 'cable' };
  assert.doesNotMatch(say(40000), /Rock/, 'a jerk on the cable is not a rock');
});

test('with everything as it was, they start again when we do, and stay away from a ship held for a picture', () => {
  const { world, them, step } = rivals();
  step(G.patience + 20);
  assert.notEqual(them.doing, 'waiting');
  world.restart();
  assert.deepEqual([them.doing, them.passed, them.loot, world.racing.is.gnomes], ['waiting', 0, 0, them]);
  world.racing.hold();
  assert.equal(world.racing.is.gnomes, null);
  world.restart();
  assert.equal(world.racing.is.gnomes, null);
  assert.ok(C.wide > G.line + 5);
});
