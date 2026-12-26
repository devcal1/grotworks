/** Whole simulated storms: bailing and mending keeps her afloat, and pumping alone does not. One test file for each crew size runs these, so they run side by side. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Sailors } from '../src/bots/sailors.ts';

export function stormTests(size: number): void {
  test(`${size} goblins who bail and mend live through a storm`, () => {
    const crew = new Sailors(size, 'hands', 22);
    crew.play(11 * 60);
    const { world } = crew;
    assert.equal(world.loss, null, `lost with ${world.volumes.map(Math.round)} tonnes in her`);
    assert.equal(world.racing.is.storm, 1);
    assert.ok(world.racing.shipped > 300, `only ${world.racing.shipped} tonnes came aboard`);
    assert.ok(world.patches.length > 5);
  });

  test(`${size} goblins who only pump go down with her`, () => {
    const crew = new Sailors(size, 'pumpers', 22);
    crew.play(11 * 60);
    assert.ok(crew.world.loss, 'still afloat after eleven minutes');
    assert.ok(crew.world.loss.seconds > 150, 'but not before they could have done something');
  });
}
