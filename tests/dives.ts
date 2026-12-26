/** Whole dives from dock to dock by simulated crews: they can be finished, and they can be failed. One test file for each part, so they run side by side. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SALVAGE } from '../src/sim/salvage.ts';
import { Salvors, SHELF, TRENCH } from '../src/bots/salvors.ts';

/** Out of the dock, across the sea, a hold full of salvage, and home. */
export function finishes(size: number): void {
  test(`${size} goblins finish a dive`, () => {
    const crew = new Salvors(size, 33, { stops: [SHELF, TRENCH], job: 2 });
    crew.play(40 * 60);
    const { loss, voyage: { is } } = crew.world;
    assert.equal(loss, null);
    assert.equal(is.phase, 'home', `after ${JSON.stringify(crew.log)}`);
    const result = is.result!;
    assert.ok(result.stowed.some((i) => SALVAGE[i]!.shape === 'strongbox'), 'the heavy piece they were sent for');
    assert.equal(result.pay, 160);
    assert.ok(result.worth > 200, `${result.worth} brass`);
    assert.equal(is.bank, result.worth + result.pay);
    assert.equal(result.tally.length, size);
    assert.deepEqual(result.left, [], 'nobody left behind');
  });
}

export function fails(size: number): void {
  test(`${size} goblins who stop mending lose the sub and the haul, and go again`, () => {
    const crew = new Salvors(size, 33, { mends: false, stops: [SHELF, TRENCH] });
    crew.play(40 * 60);
    const { world } = crew;
    assert.ok(world.loss, 'lost');
    assert.equal(world.voyage.is.bank, 0);
    world.restart();
    assert.equal(world.voyage.is.phase, 'dive', 'straight back in');
    assert.equal(world.voyage.is.job, crew.job, 'on the same job');
    assert.equal(world.voyage.is.stowed.length, 0);
    world.restart(true);
    assert.equal(world.voyage.is.phase, 'dock');
  });
}

export function escapes(size: number): void {
  test(`${size} goblins dump the hold to get home`, () => {
    const crew = new Salvors(size, 33, { panicAt: 5 });
    crew.play(40 * 60);
    const { loss, voyage: { is } } = crew.world;
    assert.equal(loss, null);
    assert.equal(is.phase, 'home');
    assert.ok(is.result!.dumped >= 3, `${is.result!.dumped} dumped`);
    assert.ok(is.result!.stowed.length > 0, 'a little is kept');
  });
}
