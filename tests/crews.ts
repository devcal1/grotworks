/** Whole simulated dives: ignoring leaks is fatal and mending them works. One test file for each crew size runs these, so they run side by side. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Crew } from '../src/bots/crew.ts';

export function crewTests(size: number): void {
  test(`${size} goblins who ignore leaks die`, () => {
    const crew = new Crew(size, 'idle', 11);
    crew.play(10 * 60);
    assert.ok(crew.world.loss, 'still alive after ten minutes');
    assert.ok(crew.world.loss.seconds > 150, 'but not before they could have done something');
    assert.equal(crew.world.loss.deaths[0]!.cause, 'drowned');
  });

  test(`${size} goblins who mend leaks outlive them`, () => {
    const crew = new Crew(size, 'careful', 22);
    // Going nowhere and fetching nothing, they run out of parts in the end; but not yet.
    crew.play(11 * 60);
    assert.equal(crew.world.loss, null);
    assert.ok(crew.world.air > 0.4, `${crew.world.air} air left`);
  });

  test(`${size} goblins cross the sea by sonar alone`, () => {
    const crew = new Crew(size, 'sailing', 33);
    // These crews never go out to fight an octopus, which would only make them late.
    crew.world.clingy = false;
    crew.play(12 * 60);
    assert.equal(crew.world.loss, null);
    assert.ok(crew.world.craft.through, `stopped at ${crew.world.craft.x},${crew.world.craft.z}`);
    assert.ok(crew.visits > 0, 'the hunter came');
    assert.equal(crew.rams.length, 0, 'and silence sent it away');
  });

  test(`${size} goblins who stay loud get rammed`, () => {
    const crew = new Crew(size, 'loud', 34);
    crew.play(12 * 60);
    assert.ok(crew.rams.length > 0);
  });
}
