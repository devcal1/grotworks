/** Whole simulated races: a crew that minds the weather gets home, and one that does not is lost. One test file for each crew size runs these, so they run side by side. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MARKS } from '../src/sim/course.ts';
import { RACES } from '../src/sim/race.ts';
import { Sailors } from '../src/bots/sailors.ts';
import { Wreckers } from '../src/bots/wreckers.ts';

const sail = (size: number, habit: 'hands' | 'reckless', seed: number) => {
  const crew = new Sailors(size, habit, seed, null, true);
  crew.play(20 * 60);
  return crew.world;
};

/** Even a careful crew is lost now and then, two most of all, so each size has a `seed` that is not. And a reckless one is now and then lucky, so there is a seed that is not that either. */
export function raceTests(size: number, seed = 4, unlucky = 1): void {
  test(`${size} goblins who mind the weather sail out and home in about twelve minutes`, () => {
    const { voyage: { is }, racing } = sail(size, 'hands', seed);
    assert.ok(is.result, `got as far as mark ${racing.is.passed} of ${MARKS.length}`);
    assert.ok(is.result.seconds > 9.5 * 60 && is.result.seconds < 14.5 * 60, `${is.result.seconds} seconds`);
    assert.deepEqual([is.phase, is.result.pay, is.bank], ['home', RACES[0]!.pay, RACES[0]!.pay + is.result.purse]);
    assert.ok(is.result.tally.some((t) => t.steered > 300) && is.result.tally.some((t) => t.hoisted > 5));
  });

  test(`${size} goblins who carry all sail through everything do not get home`, () => {
    const { loss, voyage: { is }, racing } = sail(size, 'reckless', unlucky);
    assert.equal(is.result, null);
    assert.ok(loss, 'still out there');
    assert.ok(racing.splits > 3, `${racing.splits} sails lost`);
  });
}

/** The same, stopping at the wreck. These have files of their own, being long. */
export function wreckTests(size: number, seed: number): void {
  test(`${size} goblins stop at the wreck, and bring salvage home`, () => {
    const crew = new Wreckers(size, seed, 150);
    crew.play(24 * 60);
    const { voyage, racing } = crew.world;
    const { is } = voyage;
    assert.ok(is.result, `got as far as mark ${racing.is.passed} of ${MARKS.length}`);
    assert.ok(is.result.seconds > 12.5 * 60 && is.result.seconds < 19 * 60, `${is.result.seconds} seconds`);
    assert.ok(is.result.stowed.length > 2 && is.result.worth > 100, `${is.result.worth} brass`);
    assert.equal(is.bank, is.result.worth + RACES[0]!.pay + is.result.purse);
    assert.deepEqual(is.result.left, []);
  });
}

/** Too long at the wreck, under the worst of it. */
export function greedTests(size: number, seed: number): void {
  test(`${size} goblins who cannot leave well alone lose the ship and everything in her`, () => {
    const crew = new Wreckers(size, seed, 330);
    crew.play(24 * 60);
    assert.ok(crew.world.loss, 'she is still afloat');
    assert.ok(crew.world.loss.sunk > 200, `${crew.world.loss.sunk} brass went down with her`);
    assert.equal(crew.world.voyage.is.bank, 0);
  });
}
