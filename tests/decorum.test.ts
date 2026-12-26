import assert from 'node:assert/strict';
import test from 'node:test';
import { Bots } from '../src/bots/bots.ts';
import { seeded } from '../src/bots/crew.ts';
import { Fliers } from '../src/bots/fliers.ts';
import { type Airship, bagsOf } from '../src/sim/decorum.ts';
import { LANDMARKS } from '../src/sim/city.ts';
import { RUNWAY, STANDS } from '../src/sim/flight.ts';
import { STEP } from '../src/sim/movement.ts';
import { PLANE } from '../src/sim/plane.ts';
import { RAIDS, raidsAfter } from '../src/sim/raids.ts';
import { World } from '../src/sim/world.ts';
import { TUNING } from '../src/tuning.ts';

const R = TUNING.raid;
const D = R.decorum;

/** On the way home, with nothing going wrong but what the test does, and somebody to fly her. */
function homeward(more: object = {}, leaking = false, size = 2) {
  let luck = 0.5;
  const world = new World({ random: () => (luck = (luck * 16807 + 0.12345) % 1), docked: true });
  world.leaking = leaking;
  Object.assign(world.dials, { leaks: 0 });
  world.choose('raid');
  const crew = Array.from({ length: size }, (_, i) => Object.assign(world.addPlayer(), PLANE.aboard[i]));
  Object.assign(world.voyage.is, { phase: 'dive', job: 0 });
  const { raiding } = world;
  Object.assign(raiding.is, { phase: 'flies', x: -4000, y: R.height + STANDS, z: 0, heading: Math.PI, speed: 42, been: true, ...more });
  let seq = 0;
  const play = (seconds: number, until = () => false, each = () => {}) => {
    let n = 0;
    for (; n < Math.round(seconds / STEP) && !until(); n++) {
      seq++;
      // Kept full and cool, and out of the way of the weather.
      for (const e of raiding.is.engines) Object.assign(e, { fire: 0.6, heat: 0.3, ice: 0 });
      each();
      for (const p of crew) world.queueInput(p.id, { seq, yaw: 0, pitch: 0, buttons: 0 });
      world.step();
    }
    return n * STEP;
  };
  return { world, raiding, is: raiding.is, play };
}
/** With it in its place beside her. */
function met(more: object = {}, size = 2) {
  const at = homeward(more, true, size);
  at.play(20, () => !!at.is.decorum);
  assert.ok(at.is.decorum, 'it waits for her');
  Object.assign(at.is.decorum, { x: -75, y: 9, z: Math.sign(at.is.decorum.z) * D.keeps });
  return at;
}

test('it only waits for those who are on their way home from the city', () => {
  for (const more of [{ been: false }, { heading: 0 }, { x: RUNWAY.edge + 2000 }]) {
    const { is, play } = homeward(more);
    play(10);
    assert.equal(is.decorum, null, JSON.stringify(more));
  }
});

test('its ports take some seconds to open, and then it fires at where she will be if she flies straight on', () => {
  for (const turns of [false, true]) {
    const { is, play } = met();
    const jolts = is.jolt.id;
    play(60, () => is.decorum!.ports > 0);
    assert.ok(play(30, () => is.decorum!.bangs > 0) > D.opens - 0.2, 'there is time to do something about it');
    // As hard as she turns, from when it fired.
    play(D.flies + 0.5, undefined, () => { if (turns) is.turning = 0.2, is.heading += 0.2 * STEP; });
    assert.equal(is.jolt.id > jolts, !turns, turns ? 'she turned' : 'she flew straight on');
  }
});

test('three burst bags bring it down, for brass, and it is not met again', () => {
  const { raiding, is, play } = met();
  const { airship } = raiding;
  for (let bag = 0; bag < 3; bag++) {
    assert.equal(bagsOf(is.decorum as Airship).length, 3 - bag);
    for (let n = 1; n < D.tough[1]!; n++) assert.equal(airship.hit(bag), false);
    assert.equal(airship.hit(bag), true);
    assert.equal(airship.hit(bag), false, 'it cannot burst twice');
  }
  assert.equal(is.decorum!.mood, 'sinks');
  assert.ok(is.sunk);
  play(D.leaves + 5);
  assert.equal(is.decorum, null);
  play(20);
  assert.equal(is.decorum, null);
});

test('a cloud hides her from it, for a while', () => {
  const { raiding, is, play } = met();
  const { airship } = raiding;
  play(1);
  const way = { ...is, hidden: 1 };
  airship.step(way, is.clock, 1, 2, true, true);
  assert.equal(is.decorum!.mood, 'seeks');
  for (let n = 0; n < (D.finds + 1) / STEP; n++) airship.step({ ...is, hidden: 0 }, is.clock, 1, 2, true, true);
  assert.notEqual(is.decorum!.mood, 'seeks');
});

test('there is always one job of each sort on the board, and each comes round', () => {
  const seen = new Set<number>();
  for (let trips = 0; trips < 12; trips++) {
    const jobs = raidsAfter(trips);
    assert.deepEqual(jobs.map((j) => Math.floor(j / 3)), [0, 1, 2]);
    for (const j of jobs) seen.add(j);
  }
  assert.equal(seen.size, RAIDS.length);
  assert.equal(raidsAfter(0)[0], 0, 'the first of all is the easiest');
});

test('a job is done by what was asked for, and nothing else', () => {
  const downs = (...marks: number[]) => ({ sunk: false, downs: marks.map((mark) => ({ mark, at: 0, way: 0, seed: 0 })) });
  for (const job of RAIDS) assert.ok(job.ask.length < 112, `${job.title} has to fit on its note`);
  for (const job of RAIDS) if (job.mark !== undefined) {
    assert.ok(job.done(downs(job.mark)));
    assert.ok(!job.done(downs(...LANDMARKS.keys().filter((m) => m !== job.mark))));
  }
  assert.ok(!RAIDS[7]!.done(downs(1, 2)) && RAIDS[7]!.done(downs(1, 2, 3)));
  assert.ok(!RAIDS[8]!.done(downs(1, 2, 3)) && RAIDS[8]!.done({ ...downs(), sunk: true }));
});

test('bots see to her while a person flies, and are paid for it', () => {
  const world = new World({ random: seeded(5 * 7919 + 1), luck: seeded(82), docked: true });
  const person = world.addPlayer();
  const bots = new Bots(world);
  for (let i = 0; i < 3; i++) bots.add();
  world.choose('raid');
  world.trip.job = 0;
  Object.assign(person, world.level.aboard[0]!);
  // Somebody who flies as people do, and does nothing else.
  class Pilot extends Fliers {
    protected override get mine() { return [person]; }
  }
  const pilot = Object.assign(new Pilot(world, 'careful', 5), { mixed: false });
  let wheel = 0;
  for (let seq = 1; seq < 1500 / STEP && !world.loss && world.trip.phase !== 'home'; seq++) {
    const keys = pilot.think().get(person.id) ?? { buttons: 0, yaw: 0, pitch: 0 };
    world.queueInput(person.id, { seq, ...keys });
    bots.step();
    world.step();
    if ([...world.players.values()].some((p) => p.bot && p.post === 0)) wheel++;
  }
  assert.equal(world.loss, null);
  const { down, pay } = world.trip.result!;
  assert.equal(down!.how, 'smooth');
  assert.ok(down!.downs.length > 0 && down!.done, 'they bombed something');
  assert.ok(pay >= RAIDS[0]!.pay);
  assert.ok(wheel * STEP < 60, 'the wheel was theirs only until the person took it');
});
