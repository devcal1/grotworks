import assert from 'node:assert/strict';
import test from 'node:test';
import { bestClimb, burnOn, type Engine, fly, groundAt, RUNWAY, STANDS, START, type Touch, type Way } from '../src/sim/flight.ts';
import { BURNT } from '../src/sim/loose.ts';
import { BUTTON, STEP } from '../src/sim/movement.ts';
import { ENGINES, FLOORS, PLANE, SPAN } from '../src/sim/plane.ts';
import { spotOn } from '../src/sim/damage.ts';
import { surroundings, windAt } from '../src/sim/water.ts';
import { World } from '../src/sim/world.ts';
import { TUNING } from '../src/tuning.ts';

const R = TUNING.raid;
const engine = (fire: number): Engine => ({ fire, heat: 0, fit: false, blaze: 0, ice: 0, gone: false });
const way = (good: number, more: Partial<Way> = {}): Way => ({ ...START, heading: 0, speed: 0, climb: 0, bank: 0, turning: 0, phase: 'runs', engines: [0, 1, 2, 3].map((i) => engine(i < good ? 0.6 : 0)), ...more });
const aloft = (good: number, more: Partial<Way> = {}) => way(good, { phase: 'flies', x: 0, y: R.height, speed: 42, ...more });
const level = { side: 0, ahead: 0 };
function during(w: Way, seconds: number, wheel = level): Touch | null {
  for (let i = 0; i < seconds / STEP; i++) {
    const touch = fly(w, wheel, 0, 0, STEP);
    if (touch) return touch;
  }
  return null;
}

test('off the end of the runway she drops before she flies, and further on fewer engines', () => {
  const drop = [4, 3].map((good) => {
    const w = way(good);
    let least = w.y;
    for (let i = 0; i < 90 / STEP; i++) {
      assert.equal(fly(w, w.phase === 'flies' ? { side: 0, ahead: -1 } : level, 0, 0, STEP), null);
      least = Math.min(least, w.y);
    }
    assert.ok(w.climb > 0.3, `${good} engines get her up`);
    return START.y - least;
  });
  assert.ok(drop[0]! > 3 && drop[0]! < drop[1]! && drop[1]! < 110, `${drop} metres`);
});

test('four engines climb easily, three hold, two sink slowly and one only chooses where', () => {
  const [none, one, two, three, four] = [0, 1, 2, 3, 4].map((n) => bestClimb(aloft(n), 0, 0)) as [number, number, number, number, number];
  assert.ok(four > 5 && three >= 0 && three < 1 && two < 0 && two > -2.5 && one < -4 && none < one);
  assert.ok(bestClimb(aloft(3), 0.25, 0) > three, 'and throwing things out helps');
  assert.ok(bestClimb(aloft(3), 0, 1) < -1, 'and holes do not');
});

test('letting go of the wheel leaves her level, and a dead engine drags her round to its side', () => {
  const w = aloft(4);
  during(w, 5, { side: 1, ahead: 0 });
  assert.ok(w.bank > 0.3 && w.heading > 0.2, 'to starboard');
  during(w, 12);
  const { heading } = w;
  assert.ok(Math.abs(w.bank) < 0.01);
  during(w, 20);
  assert.ok(Math.abs(w.heading - heading) < 0.01 && Math.abs(w.y - R.height) < 5);
  // Out to port, where z is below nothing.
  assert.ok(ENGINES[0]!.z < 0);
  const lame = aloft(4);
  lame.engines[0]!.gone = true;
  during(lame, 20);
  assert.ok(lame.heading < -0.1, `${lame.heading}`);
});

test('she lands well, badly, in a field or in the cliff', () => {
  const over = { x: RUNWAY.edge - 60, y: RUNWAY.high + STANDS + 1, z: 0, heading: Math.PI };
  assert.equal(during(aloft(4, { ...over, y: over.y + 14, climb: -7 }), 9, { side: 0, ahead: 1 }), 'rough');
  assert.equal(fly(aloft(4, { ...over, y: RUNWAY.high + STANDS, climb: -1.5 }), level, 0, 0, STEP), 'smooth');
  assert.equal(fly(aloft(4, { ...over, y: RUNWAY.high + STANDS, climb: -9 }), level, 0, 0, STEP), 'crash');
  assert.equal(fly(aloft(4, { ...over, y: RUNWAY.high + STANDS, z: 90, climb: -1.5 }), level, 0, 0, STEP), 'astray');
  assert.equal(during(aloft(4, { x: RUNWAY.edge + 20, y: 90, heading: Math.PI }), 3), 'crash');
  assert.deepEqual([groundAt(0), groundAt(RUNWAY.edge - 1)], [0, RUNWAY.high]);
});

test('an engine burns cooler half full than crammed, and one that catches falls off if it is left', () => {
  const [half, full] = [engine(0.6), engine(1)];
  full.heat = 0.62;
  for (let i = 0; i < 60 / STEP; i++) for (const e of [half, full]) burnOn(e, false, 1, STEP);
  assert.ok(half.heat < 0.9 && !half.blaze && (full.blaze > 0 || full.gone));
  let i = 0;
  while (!burnOn(full, false, 1, STEP)) assert.ok(i++ < 120 / STEP);
  assert.ok(full.gone && full.fire === 0);
});

function crewOf(count: number) {
  const world = new World({ random: () => 0.5, docked: true });
  const crew = Array.from({ length: count }, () => world.addPlayer());
  world.choose('raid');
  Object.assign(world.voyage.is, { phase: 'dive', job: 0 });
  for (const p of crew) Object.assign(p, PLANE.aboard[p.look]!);
  world.leaking = false;
  let seq = 0;
  const keys = new Map<number, { buttons: number; yaw: number; pitch: number }>();
  const step = (seconds: number) => {
    for (let i = 0; i < seconds / STEP; i++) {
      seq++;
      for (const p of crew) world.queueInput(p.id, { seq, ...(keys.get(p.id) ?? { buttons: 0, yaw: p.yaw, pitch: 0 }) });
      world.step();
    }
  };
  const use = (p: (typeof crew)[number], at: { x: number; y: number; z: number }, seconds = 0.1) => {
    const eye = p.y + (p.crouched ? TUNING.goblin.crouchEye : TUNING.goblin.eye);
    const face = { yaw: Math.atan2(-(at.x - p.x), -(at.z - p.z)), pitch: Math.atan2(at.y - eye, Math.hypot(at.x - p.x, at.z - p.z)) };
    keys.set(p.id, { ...face, buttons: 0 });
    step(0.1);
    keys.set(p.id, { ...face, buttons: BUTTON.use });
    step(seconds);
    keys.set(p.id, { ...face, buttons: 0 });
    step(0.1);
  };
  const up = () => Object.assign(world.raiding.is, { phase: 'flies', x: 0, z: 0, y: R.height, speed: 42, engines: [0, 1, 2, 3].map(() => engine(0.6)) });
  return { world, crew, step, keys, use, up, is: world.raiding.is };
}
const put = (p: object, x: number, y: number, z: number) => Object.assign(p, { x, y, z, vx: 0, vy: 0, vz: 0, ladder: -1, down: 0, crouched: y > 0.5 });

test('fuel is carried from the works to an engine, and a hot one is cooled and a burning one put out by hand', () => {
  const { world, crew: [p], use, up, is } = crewOf(1);
  const [pile, box] = [PLANE.stores[0]!, PLANE.motors[0]!];
  put(p!, pile.x, FLOORS.works, pile.z + 0.8);
  use(p!, pile);
  assert.ok(world.loose.some((l) => l.kind === 'brick' && l.by === p!.id) && is.bricks === R.bricks - 1);
  put(p!, 1.55, FLOORS.wing, box.z);
  use(p!, box);
  assert.ok(Math.abs(is.engines[0]!.fire - 0.35) < 0.01 && !world.loose.some((l) => l.by === p!.id), `${is.engines[0]!.fire}`);
  assert.equal(is.phase, 'stands', 'and she waits for somebody to let the brakes go');
  up();
  Object.assign(is.engines[0]!, { heat: 0.9, fit: true });
  use(p!, box, 6);
  assert.ok(!is.engines[0]!.fit && is.engines[0]!.heat < 0.5);
  Object.assign(is.engines[0]!, { heat: 1, blaze: 0.5 });
  use(p!, box, 5);
  assert.equal(is.engines[0]!.blaze, 0);
});

test('the pilot lets the brakes go, and gets her into the air', () => {
  const { crew: [p], step, keys, use, is } = crewOf(1);
  for (const e of is.engines) e.fire = 0.7;
  const [post] = PLANE.posts;
  put(p!, 7.4, FLOORS.flight, 0);
  use(p!, post!.at);
  assert.equal(p!.post, 0);
  step(2);
  assert.equal(is.speed, 0);
  keys.set(p!.id, { buttons: BUTTON.forward, yaw: p!.yaw, pitch: 0 });
  step(1);
  keys.set(p!.id, { buttons: BUTTON.back, yaw: p!.yaw, pitch: 0 });
  step(70);
  assert.ok(is.phase === 'flies' && is.y > START.y + 50, `${is.phase} at ${is.y}`);
});

test('a hole pulls, holding on holds, and a big one takes a goblin out, to be hauled in or lost', () => {
  const { world, crew: [p, q], step, keys, up, is } = crewOf(2);
  up();
  const panel = PLANE.panels.findIndex((s) => s.room === 6 && s.x1 > -8.5);
  const leak = world.addLeak(spotOn(PLANE.panels[panel]!, 0.5, 0.5, PLANE.hull))!;
  leak.size = 1;
  put(p!, leak.x, FLOORS.tail, 0);
  put(q!, 6, FLOORS.flight, 0);
  const { holes } = world.sub();
  const wind = windAt(PLANE, holes, p!.x, p!.y, p!.z);
  assert.ok(Math.sign(wind.z) === Math.sign(leak.z) && Math.hypot(wind.x, wind.z) < TUNING.goblin.walkSpeed * 0.8);
  // The browser reckons it from what it is sent, and must come to the same.
  assert.deepEqual(surroundings(PLANE, world.sub()).windAt(p!.x, p!.y, p!.z), wind);
  keys.set(p!.id, { buttons: BUTTON.use, yaw: 0, pitch: 0 });
  step(2);
  assert.ok(!p!.adrift && Math.abs(p!.z) < 0.1, 'hanging on');
  keys.set(p!.id, { buttons: 0, yaw: 0, pitch: 0 });
  step(4);
  assert.ok(p!.adrift && p!.x < SPAN.aft && is.lines.length === 1, 'gone');
  leak.fixed = 1;
  put(q!, -12.4, PLANE.stern.y - 0.9, 0);
  keys.set(q!.id, { buttons: BUTTON.use, yaw: Math.PI / 2, pitch: 0 });
  step(R.line.long / R.line.haul + 1);
  assert.ok(!p!.adrift && !p!.dead && p!.x > SPAN.aft && !is.lines.length, `hauled in, not at ${p!.x}`);
  keys.clear();
  // And again, with nobody to pull.
  const again = world.addLeak(spotOn(PLANE.panels[panel]!, 0.5, 0.5, PLANE.hull))!;
  again.size = 1;
  put(p!, again.x, FLOORS.tail, 0);
  put(q!, 6, FLOORS.flight, 0);
  step(R.line.lasts + 32);
  assert.ok(world.loss === null && world.woken === 1, 'and had again out of the barrel');
  assert.ok(world.sub().trip.phase === 'dive');
});

test('a board mends a hole, and what is thrown out of the stern makes her lighter', () => {
  const { world, crew: [p], use, up, is } = crewOf(1);
  up();
  const leak = world.addLeak(spotOn(PLANE.panels.find((s) => s.room === 1)!, 0.5, 0.6, PLANE.hull))!;
  leak.size = 0.4;
  assert.equal(leak.needs, 'plank');
  const rack = PLANE.stores.find((s) => s.of === 'plank' && s.x > 0)!;
  put(p!, 5.9, FLOORS.flight, -0.6);
  use(p!, rack);
  assert.ok(world.loose.some((l) => l.kind === 'plank' && l.by === p!.id) && is.boards === R.boards - 1);
  put(p!, leak.x, FLOORS.flight, leak.z * 0.55);
  use(p!, leak);
  assert.equal(leak.needs, null);
  use(p!, leak, 9);
  assert.equal(world.patches.length, 1);
  const before = world.raiding.lighter;
  world.loose[0]!.by = p!.id;
  put(p!, -12.4, 0.1, 0);
  use(p!, PLANE.stern);
  assert.equal(world.loose[0]!.by, BURNT);
  assert.ok(world.raiding.lighter > before);
  assert.ok(world.volumes.every((v) => v === 0), 'and no water anywhere');
});
