/** Whole simulated dives: ignoring leaks is fatal and mending them works, at every crew size. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Crew } from './crew.ts';

for (const size of [2, 3, 4]) {
  test(`${size} goblins who ignore leaks die`, () => {
    const crew = new Crew(size, 'idle', 11);
    crew.play(10 * 60);
    assert.ok(crew.world.loss, 'still alive after ten minutes');
    assert.ok(crew.world.loss.seconds > 150, 'but not before they could have done something');
    assert.equal(crew.world.loss.deaths[0]!.cause, 'drowned');
  });

  test(`${size} goblins who mend leaks survive a dive`, () => {
    const crew = new Crew(size, 'careful', 22);
    crew.play(25 * 60);
    assert.equal(crew.world.loss, null);
    assert.ok(crew.world.air > 0.1, `${crew.world.air} air left`);
  });

  test(`${size} goblins get through the canyon by sonar alone`, () => {
    const crew = new Crew(size, 'sailing', 33);
    crew.play(12 * 60);
    assert.equal(crew.world.loss, null);
    assert.ok(crew.world.craft.through, `stopped at ${crew.world.craft.x},${crew.world.craft.z}`);
    assert.ok(crew.visits > 0, 'the hunter came');
    assert.equal(crew.rams.length, 0, 'and silence sent it away');
  });

  test(`${size} goblins who stay loud get rammed`, () => {
    const crew = new Crew(size, 'loud', 33);
    crew.play(12 * 60);
    assert.ok(crew.rams.length > 0);
  });
}
