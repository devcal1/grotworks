import assert from 'node:assert/strict';
import test from 'node:test';
import { heightOf, lightning, PEAKED, type Pose, ride, seaAt, WAVES } from '../src/sim/ocean.ts';
import { STEP } from '../src/sim/movement.ts';
import { BULWARK, DECKS, FLOAT, RAIL, SHEER, SHIP } from '../src/sim/ship.ts';
import { World } from '../src/sim/world.ts';
import { TUNING } from '../src/tuning.ts';

/** Ride out some minutes, and say how she took it. */
function outing(storm: number, heading: number, seconds = 240) {
  const p: Pose = { x: 0, z: 0, heading, y: 0, pitch: 0, roll: 0 };
  const sway = { y: 0, pitch: 0, roll: 0 };
  const [cos, sin] = [Math.cos(heading), Math.sin(heading)];
  let [awash, steps, lean, heave] = [0, 0, 0, 0];
  for (let t = 0; t < seconds; t += STEP) {
    ride(p, sway, t, storm, STEP);
    if (t < 15) continue;
    steps++;
    lean = Math.max(lean, Math.abs(p.pitch), Math.abs(p.roll));
    heave = Math.max(heave, Math.abs(p.y));
    const over = [-10, -5, 0, 5, 9, 11].some((x) => [-1, 1].some((side) => {
      const z = side * SHEER.halfAt(x, DECKS.top);
      const deck = p.y + DECKS.top - FLOAT + x * Math.sin(p.pitch) - z * Math.sin(p.roll);
      return seaAt(x * cos - z * sin, x * sin + z * cos, t, storm) > deck + BULWARK;
    }));
    if (over) awash++;
  }
  return { awash: awash / steps, lean, heave };
}

test('the height found for a place is that of the surface as it is drawn there', () => {
  for (const storm of [0, 0.5, 1]) for (let i = 0; i < 400; i++) {
    const [u, v, t] = [(i * 37) % 200 - 100, (i * 53) % 170 - 85, i * 1.7];
    const at = { x: u, y: 0, z: v };
    for (const w of WAVES) {
      const angle = w.k * (w.x * u + w.z * v) - w.w * t + w.phase;
      const a = heightOf(w, storm);
      at.x -= PEAKED * a * Math.sin(angle) * w.x;
      at.z -= PEAKED * a * Math.sin(angle) * w.z;
      at.y += a * Math.cos(angle);
    }
    const found = seaAt(at.x, at.z, t, storm);
    assert.ok(Math.abs(found - at.y) < 0.2, `off by ${(found - at.y).toFixed(3)} in weather ${storm}`);
  }
  // Any steeper and the crests would fold through themselves.
  assert.ok(WAVES.reduce((sum, w) => sum + w.storm * w.k, 0) * PEAKED < 1);
});

test('she keeps the calm sea off her deck, takes some over the rail in a storm, and never turns over', () => {
  for (const heading of [0, 0.8, Math.PI / 2, 3]) {
    const [fair, foul] = [outing(0, heading), outing(1, heading)];
    assert.equal(fair.awash, 0);
    assert.ok(fair.lean < 0.16 && fair.heave > 0.4, `a swell to be felt: ${JSON.stringify(fair)}`);
    assert.ok(foul.awash < 0.13, `mostly above it: ${JSON.stringify(foul)}`);
    assert.ok(foul.lean > 0.2 && foul.lean < 0.68 && foul.heave > 3.4, JSON.stringify(foul));
  }
});

test('the sea is in view from the deck: she lies low, and there is nothing to look over but a rail', () => {
  assert.ok(DECKS.top - FLOAT < 1.6 && BULWARK <= 0.25);
  const { eye } = TUNING.goblin;
  assert.ok(RAIL - DECKS.top < eye - 0.2);
  // From the middle of the deck, the nearest water seen between the rail and the low side under it.
  const nearest = (SHEER.halfAt(0, DECKS.top) * (eye + DECKS.top - FLOAT)) / (eye - BULWARK);
  assert.ok(nearest < 12, `${nearest.toFixed(1)} metres off`);
});

test('the weather worsens once she is out, tips her deck, and everyone sees the same lightning', () => {
  const world = new World({ random: () => 0.5, docked: true });
  world.addPlayer();
  world.choose('race');
  const steps = (seconds: number) => { for (let i = 0; i < seconds / STEP; i++) world.step(); };
  world.racing.hold();
  // Nobody is keeping her afloat, and this is only about the weather.
  Object.assign(world, { leaking: false });
  world.racing.breaking = false;
  steps(5);
  assert.ok(world.racing.is.clock > 4, 'the sea moves at the dock too');
  assert.equal(world.racing.is.storm, 0);
  world.voyage.is.phase = 'dive';
  steps(TUNING.race.fairSeconds);
  assert.ok(world.racing.is.storm < 0.01);
  steps(TUNING.race.buildSeconds + 1);
  assert.equal(world.racing.is.storm, 1);
  const { pitch, roll } = world.racing.is;
  assert.ok(Math.abs(world.slope.x + Math.tan(pitch) * TUNING.race.tips) < 1e-9 && Math.abs(world.slope.z - Math.tan(roll) * TUNING.race.tips) < 1e-9, 'downhill is where she leans');
  world.restart(true);
  assert.deepEqual([world.racing.is.storm, world.slope.x], [0, 0]);

  let strikes = 0;
  for (let t = 0; t < 600; t += 0.1) {
    assert.equal(lightning(t, 0.3), null);
    const flash = lightning(t, 1);
    assert.deepEqual(flash, lightning(t, 1));
    if (flash && flash.since < 0.1) strikes++;
  }
  assert.ok(strikes > 25 && strikes < 100, `${strikes} strikes in ten minutes`);
  assert.equal(SHIP.kind, 'ship');
});

test('a goblin with hold of something keeps its feet in the storm, and one without slides', () => {
  const slid = (buttons: number) => {
    const world = new World({ random: () => 0.5 });
    const p = world.addPlayer();
    world.choose('race');
    // Only the lean of her, with no waves to sweep the deck.
    Object.assign(world.racing, { weather: 1, breaking: false });
    Object.assign(p, SHIP.spawns[0]);
    let [seq, far] = [0, 0];
    for (let i = 0; i < 30 / STEP; i++) {
      const was = { ...p };
      world.queueInput(p.id, { seq: ++seq, buttons, yaw: 1, pitch: 0.9 });
      world.step();
      far += Math.hypot(p.x - was.x, p.z - was.z);
    }
    return far;
  };
  const [loose, held] = [slid(0), slid(64)];
  assert.ok(held < 0.3, `held on, it moved ${held.toFixed(2)}`);
  assert.ok(loose > 2, `loose, it moved ${loose.toFixed(2)}`);
});
