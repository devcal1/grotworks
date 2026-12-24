/** Whole simulated races: a crew that minds the weather gets home, and one that does not is lost. One test file for each crew size runs these, so they run side by side. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { MARKS } from '../src/sim/course.ts';
import { RACES } from '../src/sim/race.ts';
import { Sailors } from './sailors.ts';

const sail = (size: number, habit: 'hands' | 'reckless', seed: number) => {
  const crew = new Sailors(size, habit, seed, null, true);
  crew.play(20 * 60);
  return crew.world;
};

export function raceTests(size: number): void {
  test(`${size} goblins who mind the weather sail out and home in about twelve minutes`, () => {
    const { voyage: { is }, racing } = sail(size, 'hands', 4);
    assert.ok(is.result, `got as far as mark ${racing.is.passed} of ${MARKS.length}`);
    assert.ok(is.result.seconds > 9.5 * 60 && is.result.seconds < 14.5 * 60, `${is.result.seconds} seconds`);
    assert.deepEqual([is.phase, is.result.pay, is.bank], ['home', RACES[0]!.pay, RACES[0]!.pay]);
    assert.ok(is.result.tally.some((t) => t.steered > 300) && is.result.tally.some((t) => t.hoisted > 5));
  });

  test(`${size} goblins who carry all sail through everything do not get home`, () => {
    const { loss, voyage: { is }, racing } = sail(size, 'reckless', 1);
    assert.equal(is.result, null);
    assert.ok(loss, 'still out there');
    assert.ok(racing.splits > 3, `${racing.splits} sails lost`);
  });
}
