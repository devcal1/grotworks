/** A crew of some size looking after her, and one of the same size who only steers. Shared by a test for each size, so that they run side by side. */
import assert from 'node:assert/strict';
import test from 'node:test';
import { Fliers } from '../src/bots/fliers.ts';

export function raidsOf(size: number, seed: number): void {
  test(`${size} goblins who look after her bomb the city and land again`, () => {
    const crew = new Fliers(size, 'careful', seed, 660);
    crew.play(25 * 60);
    const { result } = crew.world.voyage.is;
    assert.ok(result?.down, `came down, not lost to ${crew.world.loss?.deaths.map((d) => d.cause)}`);
    assert.ok(['smooth', 'rough'].includes(result.down.how) && result.down.been, 'on the runway, having been to the city');
    assert.ok(crew.world.raiding.is.drops.length > 0, 'and dropped something on it');
    assert.ok(result.seconds > 9 * 60 && result.seconds < 18 * 60, `${result.seconds} seconds`);
    assert.ok(result.tally.some((t) => t.stoked > 5) && result.mended > 0, 'and worked for it');
  });
  test(`${size} goblins who only steer come down`, () => {
    const crew = new Fliers(size, 'steerers', seed);
    crew.play(15 * 60);
    assert.ok(crew.world.loss, 'lost');
    assert.equal(crew.world.voyage.is.result, null);
  });
}
