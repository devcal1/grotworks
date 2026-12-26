import assert from 'node:assert/strict';
import test from 'node:test';
import { CLOUDS, inCloud } from '../src/sim/clouds.ts';
import { STANDS } from '../src/sim/flight.ts';
import { type Foe, lotOf, sizeOf } from '../src/sim/hunters.ts';
import { BURNT } from '../src/sim/loose.ts';
import { BUTTON, eyeHeight, STEP } from '../src/sim/movement.ts';
import { FLOORS, PLANE } from '../src/sim/plane.ts';
import { bearsOn, laidTo, mounted, stepGun, TURRETS, under } from '../src/sim/turrets.ts';
import { World } from '../src/sim/world.ts';
import { TUNING } from '../src/tuning.ts';

const R = TUNING.raid;
const [G, F] = [R.guns, R.foes];

/** A crew well away from everything, with nothing going wrong but what the test does. */
function aloft(size = 1, more: object = {}, leaking = false) {
  // Different every time it is asked, and the same every time this is run.
  let luck = 0.5;
  const world = new World({ random: () => (luck = (luck * 16807 + 0.12345) % 1), docked: true });
  world.leaking = leaking;
  // Only holes with somebody behind them.
  Object.assign(world.dials, { leaks: 0 });
  world.choose('raid');
  const crew = Array.from({ length: size }, (_, i) => Object.assign(world.addPlayer(), PLANE.aboard[i]));
  Object.assign(world.voyage.is, { phase: 'dive', job: 0 });
  const { raiding } = world;
  Object.assign(raiding.is, { phase: 'flies', x: 6000, y: R.height + STANDS, z: 6000, heading: 0, speed: 42, been: true, ...more });
  for (const e of raiding.is.engines) e.fire = 0.6;
  let seq = 0;
  const looks = crew.map((p) => ({ yaw: p.yaw, pitch: 0 }));
  /** Runs until it is over, or until something is so. Returns the seconds it took. */
  const play = (seconds: number, buttons = 0, until = () => false) => {
    let n = 0;
    for (; n < Math.round(seconds / STEP) && !until(); n++) {
      seq++;
      for (const [k, p] of crew.entries()) world.queueInput(p.id, { seq, ...looks[k]!, buttons: k ? 0 : buttons });
      world.step();
    }
    return n * STEP;
  };
  const man = (turret: number) => {
    const index = PLANE.posts.findIndex((p) => p.turret === turret);
    const post = PLANE.posts[index]!;
    return Object.assign(crew[0]!, { x: post.x, y: turret === 0 ? 1.2 : turret === 1 ? FLOORS.works : 0.1, z: post.z, post: index });
  };
  /** Looks where the turret would have to be pointed. */
  const aim = (turret: number, foe: Foe) => {
    const { yaw, pitch } = bearsOn(turret, foe);
    looks[0] = { yaw, pitch };
  };
  return { world, raiding, is: raiding.is, crew, looks, play, man, aim };
}
const mark = (x: number, y: number, z: number, size = 1) => ({ x, y, z, size });

test('between them the turrets cover everything but the nose, and none shoots through her', () => {
  for (const [i, t] of TURRETS.entries()) {
    assert.ok(laidTo(i, t.yaw, 0).bears, `${t.name} rests somewhere it can point`);
    assert.ok(!laidTo(i, t.yaw, t.high + 0.1).bears && !laidTo(i, t.yaw, t.low - 0.1).bears);
  }
  assert.ok(bearsOn(0, { x: -30, y: 40, z: 20 }).bears && !bearsOn(1, { x: -30, y: 40, z: 20 }).bears);
  assert.ok(bearsOn(1, { x: 10, y: -40, z: -20 }).bears && !bearsOn(0, { x: 10, y: -40, z: -20 }).bears);
  assert.ok(bearsOn(2, { x: -60, y: 5, z: 9 }).bears && !bearsOn(2, { x: 60, y: 5, z: 9 }).bears);
});

test('a gun hits the nearest thing under it, and nothing that is not', () => {
  const at = mark(-60, 12, 8);
  const { yaw, pitch } = bearsOn(0, at);
  const beyond = mark(TURRETS[0]!.eye.x + (at.x - TURRETS[0]!.eye.x) * 2, TURRETS[0]!.eye.y + (at.y - TURRETS[0]!.eye.y) * 2, at.z * 2);
  assert.equal(under(0, yaw, pitch, [beyond, at]), 1);
  assert.equal(under(0, yaw + 0.1, pitch, [at]), -1);
  assert.equal(under(0, yaw, pitch, [mark(-60 * 10, 120, 80)]), -1, 'too far off');
});

test('a gun held down too long stops, and cools', () => {
  const [gun] = mounted();
  let [t, rest] = [0, 9];
  const run = (firing: boolean, until: () => boolean) => {
    const from = t;
    for (; !until() && t < from + 60; t += STEP) rest = stepGun(gun!, firing, rest) ? 0 : rest + STEP;
    return t - from;
  };
  const jams = run(true, () => gun!.jammed);
  assert.ok(jams > 2 && jams < 8, `it jams after ${jams.toFixed(1)} seconds`);
  const bangs = gun!.bangs;
  const cools = run(true, () => !gun!.jammed);
  assert.ok(Math.abs(cools - (1 - G.cooled) / G.cools) < 0.2);
  assert.ok(gun!.bangs <= bangs + 1, 'and does not fire until then');
});

test('a gunner shoots down a pedal-copter, and is told so at the end', () => {
  const { raiding, is, crew, play, man, aim, world } = aloft();
  man(0);
  raiding.hunters.launch('copter', 1, 1);
  const [foe] = is.foes;
  play(60, 0, () => foe!.mood === 'busy' && bearsOn(0, foe!).bears && foe!.y > 4);
  for (let k = 0; k < 200 && foe!.mood !== 'falls'; k++) {
    aim(0, foe!);
    play(0.1, BUTTON.throw);
  }
  assert.equal(foe!.mood, 'falls');
  assert.equal(crew[0]!.post, PLANE.posts.findIndex((p) => p.turret === 0), 'shooting does not take anyone off the gun');
  assert.equal(world.did(crew[0]!).downed, 1);
  play(9);
  assert.equal(is.foes.length, 0);
});

test('a copter left alone shoots holes in her, gives up, and goes home', () => {
  const { raiding, world, is, play } = aloft(1, {}, true);
  raiding.hunters.launch('copter', 1, 1);
  const took = play(150, 0, () => !is.foes.length);
  assert.ok(took < 100, `${took.toFixed(0)} seconds`);
  assert.ok(world.leaks.length > 0);
});

test('a rocket goose left alone sets an engine alight, and a hard turn in good time throws most of them off', () => {
  const missed = (near: number) => {
    const { raiding, is, play } = aloft(1, {}, true);
    let missed = 0;
    for (let n = 0; n < 12; n++) {
      Object.assign(is, { x: 6000, z: 6000, heading: 0, bank: 0 });
      for (const e of is.engines) Object.assign(e, { fire: 0.6, heat: 0.3, fit: false, blaze: 0, gone: false });
      raiding.hunters.launch('goose', 1, 1);
      let turns = false;
      play(60, 0, () => {
        const goose = is.foes[0];
        turns ||= !!goose && Math.hypot(goose.x, goose.y, goose.z) < near;
        Object.assign(is, { hidden: 0, bank: turns ? 0.42 : 0 });
        return !goose;
      });
      assert.equal(is.foes.length, 0, 'none of them follows her for ever');
      if (!is.engines.some((e) => e.blaze > 0.3 || e.gone)) missed++;
    }
    return missed;
  };
  assert.equal(missed(0), 0, 'straight on, they all arrive');
  const early = missed(150);
  assert.ok(early >= 7, `${early} of 12 went past`);
});

test('what is shot down does not arrive', () => {
  const { raiding, is, play } = aloft();
  raiding.hunters.launch('goose', 1, 1);
  const { id } = is.foes[0]!;
  play(2);
  for (let n = 1; n < F.goose.tough; n++) assert.ok(!raiding.hunters.hit(id));
  assert.ok(raiding.hunters.hit(id));
  assert.ok(!raiding.hunters.hit(id), 'nobody is credited twice');
  play(20);
  assert.ok(!is.foes.length && is.engines.every((e) => !e.blaze));
});

test('a balloon puts a gnome aboard, who takes a panel off if nobody stops it', () => {
  const { raiding, world, is, play } = aloft(1, {}, true);
  raiding.hunters.launch('balloon', 1, 1);
  play(150, 0, () => is.stowaways.length > 0);
  assert.ok(is.stowaways.length > 0, 'somebody has climbed in');
  const before = world.leaks.length;
  const took = play(90, 0, () => world.leaks.length > before);
  assert.ok(took > 6 && took < 80, `${took.toFixed(0)} seconds`);
});

test('a gnome can be picked up and thrown out of the tail, and gets up again if it is only put down', () => {
  const { raiding, world, is, crew, looks, play } = aloft();
  assert.ok(raiding.intruders.enter(world.loose));
  const gnome = world.loose.find((l) => l.kind === 'gnome' && l.by !== BURNT)!;
  const [p] = crew;
  play(F.gnome.dazed + 1.5);
  assert.ok(raiding.intruders.steady(world.loose.indexOf(gnome)));
  gnome.by = p!.id;
  play(0.2);
  assert.ok(!raiding.intruders.steady(world.loose.indexOf(gnome)));
  gnome.by = 0;
  play(F.gnome.dazed + 1.5);
  assert.ok(raiding.intruders.steady(world.loose.indexOf(gnome)), 'it is up again');
  Object.assign(p!, { x: -12.4, y: 0.1, z: 0, vx: 0, vy: 0, vz: 0, yaw: Math.PI / 2 });
  const { stern } = PLANE;
  looks[0] = { yaw: Math.PI / 2, pitch: Math.atan2(stern.y - 0.1 - eyeHeight(false), -12.4 - stern.x) };
  gnome.by = p!.id;
  play(0.3);
  play(1, BUTTON.use, () => gnome.by === BURNT);
  assert.equal(gnome.by, BURNT);
  play(0.1);
  assert.equal(is.stowaways.length, 0);
  assert.equal(world.did(p!).evicted, 1);
});

test('cloud hides her from all of them', () => {
  const step = 40;
  const spot = Array.from({ length: 40000 }, (_, i) => ({ x: 4000 + (i % 200) * step, y: R.height + STANDS, z: 4000 + Math.floor(i / 200) * step })).find((p) => [0, 2, 4, 6].every((t) => inCloud({ ...p, x: p.x + t * 42 }, t)));
  assert.ok(spot, 'there is a cloud to fly through at the height she flies at');
  assert.ok(!inCloud({ ...spot, y: CLOUDS.top + 1 }, 0));
  const { raiding, is, play } = aloft(1, spot);
  for (const kind of ['copter', 'goose', 'balloon'] as const) raiding.hunters.launch(kind, 4);
  play(F.loses + 0.5);
  assert.ok(is.foes.length > 3 && is.foes.every((f) => f.mood === 'goes'));
  play(15);
  assert.equal(is.foes.length, 0);
});

test('nothing with pedals follows her up high, but ice does', () => {
  const { raiding, is, play } = aloft(1, { y: 2000 });
  raiding.hunters.launch('copter', 1, 1);
  raiding.hunters.launch('goose', 1, 1);
  play(0.1);
  assert.deepEqual(is.foes.map((f) => f.mood), ['goes', 'comes']);
  is.y = 2000;
  play(4);
  const { ice } = is.engines[0]!;
  assert.ok(ice > 0.02, `${ice}`);
  is.y = 1200;
  play(4);
  assert.ok(is.engines[0]!.ice < ice);
});

test('the lots get worse, and bigger crews get more of them', () => {
  assert.deepEqual([0, 1, 2, 3, 4, 5, 6].map((n) => lotOf(n).length), [1, 1, 2, 2, 3, 2, 3]);
  for (const kind of ['copter', 'goose', 'balloon'] as const) {
    assert.ok(F[kind].many.every((n, i, all) => n >= (all[i - 1] ?? 1)));
    assert.ok(sizeOf(kind) > 0.3);
  }
});

test('all of them stay in the shed while nothing is to go wrong', () => {
  const { is, play } = aloft();
  play(110);
  assert.equal(is.foes.length, 0);
});
