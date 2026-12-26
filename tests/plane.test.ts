import assert from 'node:assert/strict';
import test from 'node:test';
import { ARCH, BERTHS, DOCK, FIELD, MISSIONS, WING } from '../src/sim/dock.ts';
import { ASHORE } from '../src/sim/hull.ts';
import { LEVELS } from '../src/sim/levels.ts';
import { BUTTON, bodyHeight, hasRoom, type Input } from '../src/sim/movement.ts';
import { CRAWL, FLOORS, JOINED, PLANE, SPAN, TREADS } from '../src/sim/plane.ts';
import { roomAt } from '../src/sim/water.ts';
import { World } from '../src/sim/world.ts';
import { TUNING } from '../src/tuning.ts';

type Goblin = ReturnType<World['addPlayer']>;
const { crouchHeight: low, height: tall, radius } = TUNING.goblin;

function crewOf(count: number, aboard = false) {
  const world = new World({ random: () => 0.5, docked: true });
  const crew = Array.from({ length: count }, () => world.addPlayer());
  if (aboard) {
    world.choose('raid');
    world.voyage.is.phase = 'dive';
    for (const p of crew) Object.assign(p, PLANE.aboard[p.look]!);
  }
  let seq = 0;
  const keys = new Map<number, Pick<Input, 'buttons' | 'yaw' | 'pitch'>>();
  const step = (n = 1) => {
    for (let i = 0; i < n; i++) {
      seq++;
      for (const p of crew) world.queueInput(p.id, { seq, ...(keys.get(p.id) ?? { buttons: 0, yaw: p.yaw, pitch: 0 }) });
      world.step();
    }
  };
  const press = (p: Goblin, buttons: number, yaw = p.yaw, pitch = 0) => keys.set(p.id, { buttons, yaw, pitch });
  /** Walk or crawl to a place in a straight line, holding other keys too. Returns how many seconds it took, or fails. */
  const go = (p: Goblin, x: number, z: number, also = 0, limit = 900) => {
    for (let i = 0; i < limit; i++) {
      if (Math.hypot(p.x - x, p.z - z) < 0.15) return press(p, 0), i / TUNING.net.stepsPerSecond;
      press(p, BUTTON.forward | also, Math.atan2(-(x - p.x), -(z - p.z)));
      step();
    }
    return assert.fail(`stuck at ${p.x.toFixed(2)}, ${p.y.toFixed(2)}, ${p.z.toFixed(2)} on the way to ${x}, ${z}`);
  };
  /** Up or down whatever ladder one is at. */
  const climb = (p: Goblin, y: number) => {
    let i = 0;
    for (; i < 600 && Math.abs(p.y - y) > 0.04; i++) {
      press(p, y > p.y ? BUTTON.jump : BUTTON.crouch);
      step();
    }
    press(p, 0);
    assert.ok(Math.abs(p.y - y) < 0.05, `climbed to ${y}, not ${p.y}`);
    return i / TUNING.net.stepsPerSecond;
  };
  const use = (p: Goblin, at: { x: number; y: number; z: number }, steps = 3) => {
    const [yaw, pitch] = [Math.atan2(-(at.x - p.x), -(at.z - p.z)), Math.atan2(at.y - p.y - 1.1, Math.hypot(at.x - p.x, at.z - p.z))];
    for (const [buttons, n] of [[0, 3], [BUTTON.use, steps], [0, 3]] as const) {
      press(p, buttons, yaw, pitch);
      step(n);
    }
  };
  const board = (p: Goblin) => {
    go(p, 205, 0.5);
    go(p, FIELD.x, 0.5);
    go(p, FIELD.x, -2.0);
    use(p, BERTHS.raid.notes[0]!);
    go(p, FIELD.plank, 2.2);
    go(p, FIELD.plank, DOCK.z1 + FIELD.steps * FIELD.tread - 0.3);
    use(p, BERTHS.raid.plank);
  };
  return { world, crew, step, press, go, climb, use, board };
}

test('a crew takes the raid through both archways, boards, and comes home by the bell', () => {
  const { world, crew, step, go, use, board } = crewOf(2);
  for (const p of crew) {
    board(p);
    assert.deepEqual([world.trip.mission, world.trip.job], ['raid', 0]);
    assert.ok(p.x < ASHORE, 'aboard');
  }
  step(400);
  assert.equal(world.trip.phase, 'dive', 'under way');
  const { plane, ship } = world.sub();
  assert.equal(ship, null);
  assert.ok(plane!.spares === TUNING.raid.spares && plane!.phase === 'stands', 'at the end of the runway, with a full barrel');
  assert.ok(world.volumes.every((v) => v === 0) && world.leaks.length === 0 && crew.every((p) => !p.dead));
  const { bell } = PLANE;
  go(crew[0]!, bell.x + 0.7, 0.6);
  use(crew[0]!, bell, Math.ceil(TUNING.raid.bellSeconds * TUNING.net.stepsPerSecond) + 4);
  assert.deepEqual([world.trip.phase, world.trip.mission, world.trip.job, world.sub().plane], ['dock', 'dive', -1, null]);
});

test('each mission opens its own gangplank, ropes off both the others, and leaves the rest of the dock alone', () => {
  const ashore = MISSIONS.map((m) => LEVELS[m].boxes.filter((b) => b.x0 > ASHORE).map((b) => JSON.stringify(b)));
  for (const a of ashore) for (const b of ashore) assert.equal(a.filter((c) => !b.includes(c)).length, a === b ? 0 : 1);
  for (const [i, m] of MISSIONS.entries()) for (const other of MISSIONS) {
    const at = BERTHS[other].plank.x;
    assert.equal(hasRoom(LEVELS[m].boxes, at, 0.3, DOCK.z1 - 0.05, tall), m === other, `${MISSIONS[i]} chosen, ${other}'s plank`);
  }
  assert.ok(FIELD.x0 > WING.x1 && ARCH.top > tall);
});

test('a goblin gets from the glass nose to the tail by the catwalk, on its feet', () => {
  const { crew: [p], go, climb } = crewOf(1, true);
  // Round the wheel.
  go(p!, 7.6, 0.7);
  go(p!, 9.0, 0.5);
  go(p!, 9.8, 0);
  assert.ok(Math.abs(p!.y - FLOORS.nose) < 0.01 && !p!.crouched, 'down in the nose');
  go(p!, 8.9, 0.5);
  go(p!, 7.4, 0.7);
  assert.ok(Math.abs(p!.y - FLOORS.flight) < 0.01, 'and up the steps again');
  go(p!, 4.7, 0);
  climb(p!, FLOORS.bay);
  go(p!, -2.0, 0);
  go(p!, -6.8, 0);
  assert.ok(!p!.crouched && Math.abs(p!.y - FLOORS.works) < 0.01, 'in the works');
  go(p!, -13, 0);
  assert.ok(Math.abs(p!.y - TREADS.at(-1)!.y) < 0.01 && !p!.crouched, 'right aft');
  go(p!, 4.4, 0);
  assert.ok(p!.y < -1, 'and all the way back');
});

test('a goblin crawls from the wheel to each wing\'s end in about ten seconds, and through the tunnel to the works', () => {
  const { crew: [p], go, climb } = crewOf(1, true);
  for (const side of [-1, 1]) {
    go(p!, 7.4, 0);
    let took = go(p!, 4.7, 0);
    took += climb(p!, FLOORS.tunnel);
    assert.ok(p!.crouched, 'on hands and knees');
    took += go(p!, 1.6, 0);
    took += go(p!, 1.6, side * 8.9);
    assert.ok(p!.crouched && Math.abs(p!.y - FLOORS.wing) < 0.01);
    assert.ok(took > 7 && took < 13, `${took.toFixed(1)} seconds to the outer engine`);
    go(p!, 1.6, 0);
    go(p!, 4.6, 0);
    climb(p!, FLOORS.flight);
  }
  climb(p!, FLOORS.tunnel);
  go(p!, -2.7, 0);
  climb(p!, FLOORS.works);
  assert.equal(PLANE.rooms[roomAt(PLANE, p!.x, p!.y, p!.z)]!.name, 'works');
  climb(p!, FLOORS.tunnel);
  go(p!, 1.6, 0);
});

test('nobody gets out of her, however hard they try, and nobody gets stuck', () => {
  let seed = 7;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const { crew, step, press } = crewOf(4, true);
  const seen = new Set<string>();
  const still = crew.map((p) => ({ x: p.x, z: p.z, for: 0 }));
  // From every part of her in turn, so that a short while covers everything.
  const from = [[9.6, FLOORS.nose, 0], [0.5, FLOORS.bay, 0], [1.6, FLOORS.wing, 6], [-9.5, FLOORS.tail, 0], [7.4, FLOORS.flight, 0], [-1, FLOORS.tunnel, 0], [-4, FLOORS.works, 0], [1.6, FLOORS.wing, -6]] as const;
  for (let n = 0; n < 160; n++) {
    if (n % 80 === 0) for (const [i, p] of crew.entries()) {
      const [x, y, z] = from[i + n / 20]!;
      Object.assign(p, { x, y, z, vx: 0, vy: 0, vz: 0, ladder: -1, crouched: y > 0.5 });
    }
    for (const p of crew) {
      const go = random() < 0.85 ? BUTTON.forward : BUTTON.back;
      const up = random();
      press(p, go | (up < 0.4 ? BUTTON.jump : up < 0.55 ? BUTTON.crouch : 0) | (random() < 0.3 ? BUTTON.left : 0), Math.round(random() * 8) * Math.PI / 4 + random() * 0.3, random() * 2 - 1);
    }
    for (let i = 0; i < 40; i++) {
      step();
      for (const p of crew) {
        assert.ok(JOINED.holds(p.x, p.z, radius - 0.02, p.y, p.y + bodyHeight(p.crouched)) && p.y > -1.6, `out at ${p.x}, ${p.y}, ${p.z}`);
        seen.add(PLANE.rooms[roomAt(PLANE, p.x, p.y, p.z)]?.name ?? 'a doorway');
      }
    }
    for (const [i, p] of crew.entries()) {
      const was = still[i]!;
      if (Math.hypot(p.x - was.x, p.z - was.z) > 0.05) Object.assign(was, { x: p.x, z: p.z, for: 0 });
      else assert.ok(++was.for < 14, `stuck at ${p.x}, ${p.y}, ${p.z}`);
    }
  }
  assert.deepEqual(PLANE.rooms.map((r) => r.name).filter((r) => !seen.has(r)), [], 'and they got everywhere');
});

test('everything aboard her is somewhere a goblin or a thing can be, and no water stands anywhere', () => {
  const { world, step } = crewOf(1, true);
  for (const s of [...PLANE.spawns, ...PLANE.aboard]) assert.ok(hasRoom(PLANE.boxes, s.x, s.y, s.z, tall, JOINED), JSON.stringify(s));
  for (const l of PLANE.loose) assert.ok(roomAt(PLANE, l.x, l.y + 0.05, l.z) >= 0 && JOINED.holds(l.x, l.z, 0.15, l.y + 0.03, l.y + 0.3), `${l.kind} at ${l.x}`);
  for (const r of PLANE.rooms) assert.equal(world.waterAt((r.x0 + r.x1) / 2, r.floor + 0.1, 0), -Infinity, r.name);
  step(120);
  for (const [i, l] of world.loose.entries()) assert.ok(Math.hypot(l.x - PLANE.loose[i]!.x, l.z - PLANE.loose[i]!.z) < 0.35 && Math.abs(l.y - PLANE.loose[i]!.y) < 0.05, `${l.kind} stayed where it was put, not ${l.x}, ${l.y}, ${l.z}`);
  assert.ok(CRAWL.top - FLOORS.wing > low && SPAN.fore - SPAN.aft === 26);
});

test('the dead come back out of the barrel until it is empty, and then she is lost, with nothing in the air to choke on', () => {
  const { world, crew: [p], step } = crewOf(1, true);
  // Somebody has to be left for the others to wake beside.
  const other = world.addPlayer();
  world.kill(p!, 'choked');
  step(Math.ceil((TUNING.spares.seconds + 3) * TUNING.net.stepsPerSecond));
  assert.ok(!p!.dead && world.raiding.is.spares === TUNING.raid.spares - 1);
  assert.ok(Math.abs(p!.y - FLOORS.works) < 1.2 && p!.x < -2.3, 'in the works');
  world.raiding.is.spares = 0;
  world.kill(p!, 'choked');
  world.kill(other, 'choked');
  step(5);
  assert.ok(world.loss && world.loss.bill === 0, 'nothing in the tin to pay with');
});
