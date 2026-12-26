import assert from 'node:assert/strict';
import test from 'node:test';
import { aimAt, hangs, laden, stocked } from '../src/sim/bay.ts';
import { bangsOf, type Drop, fallenTo, landing, reachOf, SPECIAL, struck } from '../src/sim/bombs.ts';
import { BUILDINGS, LANDMARKS } from '../src/sim/city.ts';
import { asleep, Flak } from '../src/sim/flak.ts';
import { START, STANDS, type Way } from '../src/sim/flight.ts';
import { BURNT } from '../src/sim/loose.ts';
import { BUTTON, STEP } from '../src/sim/movement.ts';
import { FLOORS, PLANE } from '../src/sim/plane.ts';
import { World } from '../src/sim/world.ts';
import { TUNING } from '../src/tuning.ts';

const R = TUNING.raid;
const B = R.bombs;
/** What is pressed takes a step to arrive. */
const PRESS = STEP * 3;
const drop = (kind: number, more: Partial<Drop> = {}): Drop => ({ id: 1, kind, at: 100, x: 0, y: 1500, z: 0, vx: 42, vy: 0, vz: 0, seed: 0.4, dud: false, ...more });

/** A crew over the city, with nothing going wrong but what the test does. */
function over(size = 1, more: object = {}) {
  let luck = 0.99;
  const world = new World({ random: () => luck, docked: true });
  world.leaking = false;
  world.choose('raid');
  const crew = Array.from({ length: size }, (_, i) => Object.assign(world.addPlayer(), PLANE.aboard[i]));
  Object.assign(world.voyage.is, { phase: 'dive', job: 0 });
  const { raiding } = world;
  Object.assign(raiding.is, { phase: 'flies', x: 3000, y: R.height + STANDS, z: 3000, heading: 0, speed: 42, been: true, ...more });
  for (const e of raiding.is.engines) e.fire = 0.6;
  let seq = 0;
  /** Which way each is told to face. */
  const faces = crew.map((p) => p.yaw);
  const play = (seconds: number, buttons: number | number[] = 0) => {
    for (let i = 0; i < Math.round(seconds / STEP); i++) {
      seq++;
      for (const [k, p] of crew.entries()) world.queueInput(p.id, { seq, yaw: faces[k]!, pitch: 0.1, buttons: Array.isArray(buttons) ? buttons[k] ?? 0 : buttons });
      world.step();
    }
  };
  const at = (k: number, index: number) => {
    const { x, z } = PLANE.hooks[index]!;
    faces[k] = z > 0 ? Math.PI : 0;
    return Object.assign(crew[k]!, { x: x + (k ? 0.25 : -0.05), y: FLOORS.bay, z: Math.sign(z) * 0.05, vx: 0, vy: 0, vz: 0, yaw: faces[k], ladder: -1 });
  };
  const sight = (k = 0) => Object.assign(crew[k]!, { x: PLANE.posts[1]!.x, y: FLOORS.nose, z: 0, post: 1 });
  return { world, raiding, is: raiding.is, crew, play, at, sight, lucky: (n: number) => { luck = n; } };
}

test('a bomb stays under her all the way down, and lands where the sight says', () => {
  const d = drop(0);
  const { x, after } = landing(d);
  assert.ok(after > 16 && after < 19, `${after} seconds`);
  assert.ok(Math.abs(x - 42 * after) < 1e-6);
  assert.ok(Math.abs(fallenTo(d, d.at + after).y) < 0.5);
  const aim = aimAt({ x: 0, y: 1500, z: 0, heading: 0, speed: 42, climb: 0 });
  assert.ok(Math.abs(aim.x - x) < 1e-6 && Math.abs(aim.after - after) < 1e-6);
});

test('each kind goes off in its own way, and the same way everywhere', () => {
  const [plain, chickens, bouncer, special] = [0, 1, 2, 3].map((k) => bangsOf(drop(k))) as [ReturnType<typeof bangsOf>, ReturnType<typeof bangsOf>, ReturnType<typeof bangsOf>, ReturnType<typeof bangsOf>];
  assert.deepEqual([plain.length, chickens.length, bouncer.length, special.length], [1, B.chickens, 4, 1]);
  assert.deepEqual(bangsOf(drop(1)), chickens);
  assert.ok(bouncer.every((b, i) => i === 0 || (b.x > bouncer[i - 1]!.x + 50 && b.at > bouncer[i - 1]!.at)), 'on along the way she was going');
  assert.ok(special[0]!.big > plain[0]!.big * 2 && chickens.every((b) => b.big < plain[0]!.big / 2));
  assert.deepEqual(bangsOf(drop(SPECIAL, { dud: true })), []);
});

test('there are six landmarks on ground of their own, and only the Special brings down the Guildhall', () => {
  assert.equal(LANDMARKS.length, 6);
  for (const [i, m] of LANDMARKS.entries()) {
    assert.ok(!BUILDINGS.some((b) => ['house', 'terrace', 'hall', 'spire'].includes(b.kind) && Math.hypot(b.x - m.x, b.z - m.z) < m.size), m.name);
    const hit = (big: number, off = 0) => struck({ x: m.x + off, z: m.z, at: 0, seed: 0, big }, []).includes(i);
    assert.equal(hit(B.big[0]!), !m.tough, m.name);
    assert.ok(hit(B.big[SPECIAL]!));
    assert.ok(!hit(B.big[SPECIAL]!, reachOf(m, B.big[SPECIAL]!) + 1));
  }
  assert.deepEqual(struck({ ...LANDMARKS[0]!, at: 0, seed: 0, big: 1 }, [{ mark: 0, at: 0, way: 0, seed: 0 }]), [], 'and each only once');
});

test('at the sight: doors, then a click, and the landmark under it comes down and is paid for', () => {
  const m = LANDMARKS[1]!;
  const { is, sight, play, world, crew } = over(1, { x: m.x - 735, z: m.z });
  sight();
  play(PRESS, BUTTON.throw);
  assert.equal(is.drops.length, 0, 'not through shut doors');
  play(PRESS, BUTTON.lamp);
  play(B.doors + 0.2);
  assert.equal(is.doors, 1);
  is.x = m.x - aimAt(is).after * is.speed;
  play(PRESS, BUTTON.throw);
  assert.equal(is.drops.length, 1);
  assert.equal(is.downs.length, 0);
  play(19);
  assert.deepEqual(is.downs.map((d) => d.mark), [1]);
  assert.equal(world.did(crew[0]!).dropped, 1);
  assert.equal(world.did(crew[0]!).flattened, 1);
});

test('one that catches on its hook has to be kicked loose, and falls if the doors are open', () => {
  const { is, sight, at, play, lucky, crew } = over(1, { doors: 1, opening: true });
  sight();
  lucky(0);
  play(PRESS, BUTTON.throw);
  assert.equal(is.drops.length, 0);
  const index = is.racks.findIndex((r) => r.jam);
  assert.ok(index >= 0 && !hangs(is.racks[index]!));
  lucky(0.99);
  crew[0]!.post = -1;
  at(0, index);
  play(B.kicks + 0.4, BUTTON.use);
  assert.equal(is.drops.length, 1);
  assert.equal(is.racks[index]!.holds, -1);
});

test('bombs are winched along to empty racks, and the lighter she is the better she climbs', () => {
  const { is, at, play } = over();
  const before = laden(is);
  const index = is.racks.findIndex((r) => r.holds < 0);
  const left = is.stock.reduce((a, b) => a + b);
  at(0, index);
  play(B.winds[0]! + 0.6, BUTTON.use);
  assert.ok(hangs(is.racks[index]!));
  assert.equal(is.stock.reduce((a, b) => a + b), left - 1);
  assert.ok(Math.abs(laden(is) - before) < 1e-9, 'winching it along does not change what it weighs');
  assert.ok(laden({ ...stocked(), stock: [0, 0, 0, 0] }) < before);
});

test('it takes two to set the Special\'s fuse, unless there are not two', () => {
  const fused = (size: number, hands: number) => {
    const { is, at, play } = over(size);
    is.racks[2] = { holds: SPECIAL, wound: 1, jam: false, armed: 0 };
    for (let k = 0; k < hands; k++) at(k, 2);
    play(B.arms + 0.5, Array.from({ length: size }, (_, k) => (k < hands ? BUTTON.use : 0)));
    return is.racks[2]!.armed;
  };
  assert.equal(fused(1, 1), 1);
  assert.equal(fused(2, 2), 1);
  assert.ok(fused(2, 1) < 0.1);
});

test('whoever is off the catwalk when the doors open goes out, and so does whatever lies there', () => {
  const { is, crew, play, world } = over(2);
  Object.assign(crew[0]!, { x: 0.28, y: -1.52, z: 0.7, vx: 0, vz: 0 });
  Object.assign(crew[1]!, { x: 0.3, y: FLOORS.bay, z: 0, vx: 0, vz: 0 });
  Object.assign(world.loose[0]!, { by: 0, x: 2.6, y: -1.5, z: 0.6 });
  play(0.5);
  assert.ok(!crew[0]!.adrift);
  Object.assign(is, { doors: 1, opening: true });
  play(0.4);
  assert.ok(crew[0]!.adrift, 'on the end of its line');
  assert.ok(!crew[1]!.adrift, 'the catwalk is safe');
  assert.equal(world.loose[0]!.by, BURNT);
});

test('the city shoots better each time she comes back, and a turn shakes it off', () => {
  const way = (more: Partial<Way> = {}): Way => ({ ...START, heading: 0, speed: 42, climb: 0, bank: 0, turning: 0, phase: 'flies', engines: [], y: R.height, ...more });
  let n = 7;
  const random = () => { n = (n * 16807) % 2147483647; return n / 2147483647; };
  const flak = new Flak(asleep(), random);
  const w = way({ x: -2200 });
  let clock = 0;
  const cross = () => {
    let fired = 0;
    w.x = -2200;
    const last = () => flak.is.shells.at(-1)?.id ?? 0;
    const from = last();
    for (; w.x < 2200; clock += STEP) { w.x += 42 * STEP; flak.step(w, clock, 1); fired = Math.max(fired, last() - from); }
    return fired;
  };
  const [first, second, third] = [cross(), cross(), cross()];
  assert.equal(flak.is.passes, 3);
  assert.ok(first > 5 && second > first * 1.4 && third > second * 1.3, `${first} ${second} ${third}`);
  // Straight on, they have her. Turning, they lose her.
  w.x = -1400;
  for (let i = 0; i < 25 / STEP; i++, clock += STEP) { w.x += 42 * STEP; flak.step(w, clock, 1); }
  assert.ok(flak.is.lit > 0.9, `${flak.is.lit}`);
  let least = 1;
  for (let i = 0; i < 12 / STEP; i++, clock += STEP) {
    w.heading += 0.24 * STEP;
    w.x += Math.cos(w.heading) * 42 * STEP;
    w.z += Math.sin(w.heading) * 42 * STEP;
    flak.step(w, clock, 1);
    least = Math.min(least, flak.is.lit);
  }
  assert.ok(least < 0.4, `${least}`);
});
