import assert from 'node:assert/strict';
import test from 'node:test';
import { ARCH, BERTHS, DOCK, WING } from '../src/sim/dock.ts';
import { ASHORE } from '../src/sim/hull.ts';
import { SUB } from '../src/sim/level.ts';
import { LEVELS } from '../src/sim/levels.ts';
import { BUTTON, hasRoom, type Input } from '../src/sim/movement.ts';
import { DECKS, ENDS, NEST, SHEER, SHIP } from '../src/sim/ship.ts';
import { roomAt } from '../src/sim/water.ts';
import { World } from '../src/sim/world.ts';
import { TUNING } from '../src/tuning.ts';

type Goblin = ReturnType<World['addPlayer']>;
const WEST = Math.PI / 2;
const tall = TUNING.goblin.height;

/** A crew at the dock, and hands to work it with. */
function crewOf(count: number) {
  const world = new World({ random: () => 0.5, docked: true });
  const crew = Array.from({ length: count }, () => world.addPlayer());
  const seqs = new Map<number, number>();
  const keys = new Map<number, Pick<Input, 'buttons' | 'yaw' | 'pitch'>>();
  const step = (n = 1) => {
    for (let i = 0; i < n; i++) {
      for (const p of crew) {
        const seq = (seqs.get(p.id) ?? 0) + 1;
        seqs.set(p.id, seq);
        world.queueInput(p.id, { seq, ...(keys.get(p.id) ?? { buttons: 0, yaw: p.yaw, pitch: 0 }) });
      }
      world.step();
    }
  };
  const press = (p: Goblin, buttons: number, yaw = p.yaw, pitch = 0) => keys.set(p.id, { buttons, yaw, pitch });
  const free = () => keys.clear();
  /** Walk to a place on the level, as far as walls allow. */
  const walk = (p: Goblin, x: number, z: number, limit = 400) => {
    for (let i = 0; i < limit && Math.hypot(p.x - x, p.z - z) > 0.12; i++) {
      press(p, BUTTON.forward, Math.atan2(-(x - p.x), -(z - p.z)));
      step();
    }
    press(p, 0);
    step(8);
    return Math.hypot(p.x - x, p.z - z) < 0.35;
  };
  /** Look at something and use it once. */
  const use = (p: Goblin, at: { x: number; y: number; z: number }, steps = 3) => {
    const eye = p.y + 1;
    const flat = Math.hypot(at.x - p.x, at.z - p.z);
    press(p, 0, Math.atan2(-(at.x - p.x), -(at.z - p.z)), Math.atan2(at.y - eye, flat));
    step(3);
    press(p, BUTTON.use, Math.atan2(-(at.x - p.x), -(at.z - p.z)), Math.atan2(at.y - eye, flat));
    step(steps);
    press(p, 0);
    step(3);
  };
  /** From the boathouse to the race board, and take its job. */
  const takeRace = (p: Goblin) => {
    assert.ok(walk(p, 205, 0.5) && walk(p, 208, 0.5) && walk(p, WING.x, -2.1), 'reached the race board');
    use(p, BERTHS.race.notes[0]!);
  };
  const boardShip = (p: Goblin) => {
    assert.ok(walk(p, WING.plank, 2.4), 'reached the gangplank');
    walk(p, WING.plank, DOCK.z1 + WING.steps * WING.tread - 0.3);
    use(p, BERTHS.race.plank);
  };
  return { world, crew, step, press, free, walk, use, takeRace, boardShip };
}

test('a crew takes the race through the archway, boards the ship, casts off, and comes home by its bell', () => {
  const { world, crew, step, walk, use, takeRace, boardShip } = crewOf(2);
  assert.equal(world.voyage.is.mission, 'dive');
  takeRace(crew[0]!);
  assert.deepEqual([world.voyage.is.mission, world.voyage.is.job], ['race', 0]);
  assert.equal(world.level, SHIP);
  takeRace(crew[1]!);
  boardShip(crew[0]!);
  assert.ok(crew[0]!.x < ASHORE, 'aboard');
  assert.equal(world.voyage.is.phase, 'dock', 'she waits for the other');
  boardShip(crew[1]!);
  step(400);
  assert.equal(world.voyage.is.phase, 'dive', 'under way');
  assert.equal(world.leaks.length, 0);
  assert.equal(world.sub().ship?.spares, TUNING.race.spares);

  const ringer = crew[0]!;
  Object.assign(ringer, { x: SHIP.bell.x + 0.9, y: DECKS.top, z: SHIP.bell.z });
  use(ringer, SHIP.bell, Math.ceil(TUNING.race.bellSeconds * TUNING.net.stepsPerSecond) + 4);
  assert.deepEqual([world.voyage.is.phase, world.voyage.is.mission, world.voyage.is.job], ['dock', 'dive', -1]);
  assert.equal(world.level, SUB);
  for (const p of crew) assert.ok(p.x > ASHORE && Math.abs(p.x - DOCK.x) < 6, 'back in the boathouse');
  assert.ok(walk(ringer, DOCK.x - 0.95, -2.1));
  use(ringer, BERTHS.dive.notes[0]!);
  assert.deepEqual([world.voyage.is.mission, world.voyage.is.job], ['dive', 0], 'and the sub can still be had');
});

test('taking a job on the other board changes vessels, and clears whoever was aboard back to the quay', () => {
  const { world, crew, walk, use, takeRace, boardShip } = crewOf(2);
  takeRace(crew[0]!);
  boardShip(crew[0]!);
  assert.ok(crew[0]!.x < ASHORE);
  assert.ok(walk(crew[1]!, DOCK.x, -2.1));
  use(crew[1]!, BERTHS.dive.notes[1]!);
  assert.deepEqual([world.voyage.is.mission, world.voyage.is.job], ['dive', world.voyage.is.offers[1]]);
  assert.equal(world.level, SUB);
  assert.ok(crew[0]!.x > ASHORE && crew[0]!.z < DOCK.z1, 'nobody is left in a ship that is not going');
  assert.equal(world.loose.length, SUB.loose.length);
  assert.equal(world.volumes.length, SUB.rooms.length);
  assert.equal(world.sub().ship, null);
});

test('only the chosen vessel\'s gangplank is open', () => {
  for (const mission of ['dive', 'race'] as const) for (const plank of ['dive', 'race'] as const) {
    const { world, crew, walk } = crewOf(1);
    world.choose(mission);
    world.voyage.is.job = 0;
    const p = crew[0]!;
    const { x } = BERTHS[plank].plank;
    Object.assign(p, { x, y: 0, z: 0 });
    walk(p, x, DOCK.z1 + 2, 120);
    assert.equal(p.z > DOCK.z1 + 1, mission === plank, `${plank} gangplank with the ${mission} chosen`);
  }
});

test('the dock is the same place from either vessel, apart from the ropes', () => {
  const ashore = (level: typeof SUB | typeof SHIP) => level.boxes.filter((b) => b.x0 > ASHORE).map((b) => JSON.stringify(b));
  const [dive, race] = [ashore(LEVELS.dive), ashore(LEVELS.race)];
  assert.equal(dive.filter((b) => !race.includes(b)).length, 1);
  assert.equal(race.filter((b) => !dive.includes(b)).length, 1);
  assert.ok(ARCH.z1 - ARCH.z0 > 2 && ARCH.top > tall + 1);
});

test('everything on the ship is somewhere a goblin or thing can be', () => {
  for (const s of [...SHIP.spawns, ...SHIP.aboard]) assert.ok(hasRoom(SHIP.boxes, s.x, s.y, s.z, tall, SHIP.hull), JSON.stringify(s));
  for (const l of SHIP.loose) {
    assert.ok(Math.abs(l.z) < SHEER.halfAt(l.x, l.y + 0.1) - 0.1, `${l.kind} at ${l.x} is inside her sides`);
    if (l.y < DECKS.top) assert.ok(roomAt(SHIP, l.x, l.y + 0.1, l.z) >= 0, `${l.kind} at ${l.x} is in a room`);
  }
  for (const p of SHIP.pumps) assert.equal(roomAt(SHIP, p.x, p.y, p.z), 0);
});

test('a goblin can climb from the bottom of the ship to the crow\'s nest, and to the wheel', () => {
  const { world, crew, step, press } = crewOf(1);
  world.choose('race');
  world.voyage.is.phase = 'dive';
  const p = crew[0]!;
  const climb = (i: number) => {
    const l = SHIP.ladders[i]!;
    Object.assign(p, { x: l.x, y: l.y0, z: l.z, vx: 0, vy: 0, vz: 0, ladder: -1 });
    for (let n = 0; n < 700 && !(p.y >= l.y1 - 0.02 && p.ladder < 0 && p.grounded); n++) {
      press(p, BUTTON.forward, WEST);
      step();
    }
    press(p, 0);
    step(10);
    assert.ok(Math.abs(p.y - l.y1) < 0.1, `ladder ${i} leads to ${l.y1}, got to ${p.y.toFixed(2)}`);
  };
  for (const i of SHIP.ladders.keys()) climb(i);
  assert.ok(Math.abs(p.y - NEST) < 0.1, 'in the nest');
});

test('nobody walks, runs or jumps off the ship, or through her', () => {
  // The same wandering every time.
  let seed = 7;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const { world, crew, step, press } = crewOf(4);
  world.choose('race');
  world.voyage.is.phase = 'dive';
  const starts = [{ x: 0, y: DECKS.low, z: 1 }, { x: 3.5, y: DECKS.gun, z: 0 }, { x: 3.6, y: DECKS.top, z: 1 }, { x: -8.5, y: DECKS.wheel, z: 0 }];
  for (const [i, p] of crew.entries()) Object.assign(p, starts[i]);
  for (let n = 0; n < 1500; n++) {
    if (n % 25 === 0) for (const p of crew) press(p, BUTTON.forward | (random() < 0.4 ? BUTTON.jump : 0) | (random() < 0.15 ? BUTTON.crouch : 0), random() * Math.PI * 2);
    step();
    for (const p of crew) {
      assert.ok(p.x > ENDS.aft && p.x < ENDS.fore && p.y > DECKS.low - 0.05 && Math.abs(p.z) < SHEER.halfAt(p.x, Math.max(p.y, DECKS.low)), `at ${p.x.toFixed(2)}, ${p.y.toFixed(2)}, ${p.z.toFixed(2)}`);
      assert.ok(!p.dead);
    }
  }
});

test('the ship\'s barrel is counted, not aired, and runs out', () => {
  const { world, crew, step } = crewOf(2);
  world.choose('race');
  world.voyage.is.phase = 'dive';
  for (const p of crew) Object.assign(p, SHIP.spawns[0]);
  const p = crew[0]!;
  const lose = () => {
    p.dead = 'drowned';
    p.back = 0.1;
    step(200);
  };
  lose();
  assert.equal(p.dead, null, 'woken');
  assert.equal(world.racing.is.spares, TUNING.race.spares - 1);
  assert.equal(world.air, 1, 'and no tank is touched');
  world.racing.is.spares = 0;
  lose();
  assert.equal(p.dead, 'drowned', 'nobody is left in it');
  world.restart(true);
  assert.equal(world.racing.is.spares, TUNING.race.spares);
});

test('nothing of the sea below troubles a race', () => {
  const { world, crew, step } = crewOf(2);
  world.choose('race');
  world.voyage.is.phase = 'dive';
  for (const p of crew) Object.assign(p, SHIP.spawns[0]);
  const { x, z } = world.craft;
  step(3000);
  assert.deepEqual([world.craft.x, world.craft.z, world.hunter.mood, world.leaks.length, world.air], [x, z, 'away', 0, 1]);
  assert.ok(crew.every((p) => !p.dead));
});
