/** A race against the gnomes in which nobody aboard our ship does anything, and the gnomes sailing by themselves. */
import assert from 'node:assert/strict';
import test from 'node:test';
import { ROCKS } from '../src/sim/course.ts';
import { STEP } from '../src/sim/movement.ts';
import { SHIP } from '../src/sim/ship.ts';
import { World } from '../src/sim/world.ts';
import { seeded } from '../src/bots/crew.ts';

/** One goblin aboard, doing nothing, and gnomes who do not wait for it. */
export function rivals(seed = 1) {
  const world = new World({ random: seeded(seed), luck: seeded(seed + 60), docked: true });
  world.choose('race');
  const p = Object.assign(world.addPlayer(), SHIP.spawns[0]);
  Object.assign(world.voyage.is, { phase: 'dive', job: 0 });
  Object.assign(world, { leaking: false, mortal: false });
  Object.assign(world.racing, { breaking: false });
  let seq = 0;
  const step = (seconds: number) => {
    for (let i = 0; i < seconds / STEP; i++) {
      world.queueInput(p.id, { seq: ++seq, buttons: 0, yaw: 0, pitch: 0 });
      world.step();
    }
  };
  return { world, is: world.racing.is, them: world.racing.rival.is, p, step };
}

export const alone = (seed: number) => test(`left to it, they sail the whole course with a stop at the wreck, and are never stuck (${seed})`, () => {
  const { world, is, them } = rivals(seed);
  // Only the race itself goes on. We are far off, and no trouble to anyone.
  const step = (seconds: number) => { for (let i = 0; i < seconds / STEP; i++) world.racing.step(); };
  let still = { x: them.x, z: them.z, since: 0 };
  const seen = new Set<string>();
  for (let t = 0; t < 40 * 60 && !them.home; t += 5) {
    Object.assign(is, { x: -300, z: -300, speed: 0 });
    step(5);
    seen.add(them.doing);
    for (const r of ROCKS) assert.ok(Math.hypot(them.x - r.x, them.z - r.z) > r.r, 'through a rock');
    if (them.anchor || them.doing === 'waiting' || Math.hypot(them.x - still.x, them.z - still.z) > 20) still = { x: them.x, z: them.z, since: t };
    else assert.ok(t - still.since < 60, `stuck at ${them.x.toFixed()}, ${them.z.toFixed()} after mark ${them.passed}`);
  }
  assert.ok(them.home, `only got to mark ${them.passed}`);
  assert.ok(them.home > 11 * 60, `${them.home} seconds`);
  for (const doing of ['waiting', 'sailing', 'pumping', 'diving', 'heaving']) assert.ok(seen.has(doing), doing);
  assert.ok(them.loot >= 4 && !them.anchor);
  // And home they stay.
  step(120);
  const { x, z } = them;
  step(5);
  assert.ok(Math.hypot(them.x - x, them.z - z) < 1 && them.doing === 'home');
});
