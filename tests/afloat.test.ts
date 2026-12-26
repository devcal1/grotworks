/** Keeping the ship afloat: what comes over her sides, what keeps it out, what gets rid of it, and what becomes of those it takes. */
import assert from 'node:assert/strict';
import test from 'node:test';
import { spotOn } from '../src/sim/damage.ts';
import { BUTTON, STEP } from '../src/sim/movement.ts';
import { seaAt } from '../src/sim/ocean.ts';
import { BOTTOM, DECKS, FLOAT, GUNS, MAIN, SHEER, SHIP } from '../src/sim/ship.ts';
import { capacity, volumeAt } from '../src/sim/water.ts';
import { type Player, World } from '../src/sim/world.ts';
import { TUNING } from '../src/tuning.ts';
import { Paths } from '../src/bots/paths.ts';

const { race: R, bucket: B, ocean: O } = TUNING;
const [AFT, FORE] = [SHIP.hatches.length, SHIP.hatches.length + 1];

/** A crew out on the race, and keys for it. The sea is flat and stays outside unless asked for. */
function aboard(count: number, storm = 0, breaking = false) {
  const world = new World({ random: () => 0.5, docked: true });
  world.choose('race');
  const crew = Array.from({ length: count }, (_, i) => Object.assign(world.addPlayer(), SHIP.spawns[i]));
  world.voyage.is.phase = 'dive';
  world.leaking = false;
  world.racing.hold();
  Object.assign(world.racing, { weather: storm, breaking });
  const keys = new Map<Player, { buttons: number; yaw: number; pitch: number }>();
  let seq = 0;
  const step = (seconds: number) => {
    for (let i = 0; i < Math.round(seconds / STEP); i++) {
      seq++;
      for (const p of crew) world.queueInput(p.id, { seq, ...(keys.get(p) ?? { buttons: 0, yaw: p.yaw, pitch: 0 }) });
      world.step();
    }
  };
  const put = (p: Player, x: number, y: number, z: number) => Object.assign(p, { x, y, z, vx: 0, vy: 0, vz: 0, ladder: -1 });
  const face = (p: Player, at: { x: number; y: number; z: number }, buttons = 0) =>
    keys.set(p, { buttons, yaw: Math.atan2(-(at.x - p.x), -(at.z - p.z)), pitch: Math.max(-1.5, Math.atan2(at.y - p.y - TUNING.goblin.eye, Math.hypot(at.x - p.x, at.z - p.z))) });
  /** Press something once. */
  const tap = (p: Player, at: { x: number; y: number; z: number }, button: number) => {
    face(p, at);
    step(0.1);
    face(p, at, button);
    step(0.1);
    face(p, at);
    step(B.seconds + 0.1);
  };
  const give = (p: Player, full = false) => {
    const bucket = world.loose.find((l) => l.kind === 'bucket' && !l.by)!;
    Object.assign(bucket, { by: p.id, full });
    return bucket;
  };
  const water = () => world.volumes.reduce((a, b) => a + b, 0);
  return { world, crew, step, put, face, tap, give, water };
}

test('the deck sheds what lands on it, and what the holes take in is kept out by covers', () => {
  const wash = (shut: boolean) => {
    const { world, step } = aboard(1);
    world.racing.breaking = true;
    if (shut) world.open[AFT] = world.open[FORE] = false;
    world.volumes[MAIN] = 25;
    step(30);
    assert.ok(world.volumes[MAIN]! < 1.5, `${world.volumes[MAIN]} tonnes still on deck`);
    return world.volumes[GUNS]! + world.volumes[BOTTOM]!;
  };
  const [open, shut] = [wash(false), wash(true)];
  assert.ok(open > 2 && open < 24, `${open} tonnes went below`);
  assert.ok(shut < open / 4, `${shut} tonnes went below through the covers`);
});

test('covers are worked by hand from above and below, hold a goblin up, and are thrown open by a great wave', () => {
  const { world, crew: [p], step, put, face } = aboard(1);
  const c = SHIP.covers[1]!;
  const middle = { x: (c.x0 + c.x1) / 2, y: c.y1, z: (c.z0 + c.z1) / 2 };
  put(p!, c.x0 - 0.6, DECKS.top, middle.z);
  face(p!, middle, BUTTON.use);
  step(TUNING.hatch.seconds + 0.3);
  assert.equal(world.open[FORE], false);
  put(p!, middle.x, DECKS.top + 0.02, middle.z);
  face(p!, { x: 20, y: 3, z: 0 });
  step(0.5);
  assert.ok(Math.abs(p!.y - DECKS.top) < 0.02 && p!.ladder < 0, 'it can be stood on');
  put(p!, middle.x - 0.7, DECKS.gun, middle.z + 0.5);
  face(p!, { ...middle, y: c.y0 }, BUTTON.use);
  step(TUNING.hatch.seconds + 0.3);
  assert.equal(world.open[FORE], true, 'and pushed up from below');

  world.open[AFT] = world.open[FORE] = false;
  Object.assign(world.racing, { weather: 1, breaking: true });
  for (let i = 0; i < 200 && !(world.open[AFT] || world.open[FORE]); i++) step(1);
  assert.ok(world.open[AFT] || world.open[FORE]);
});

test('a bucket is filled, thrown over the side, and lost to nobody; thrown inboard, it all runs back', () => {
  const { world, crew: [p], put, tap, give, water } = aboard(1);
  world.volumes[GUNS] = 30;
  put(p!, -2.6, DECKS.gun, 1.6);
  const bucket = give(p!);
  tap(p!, { x: 0, y: 0.5, z: 1.6 }, BUTTON.throw);
  assert.equal(bucket.full, true);
  assert.equal(p!.load, 4, 'and it is heavy');
  const before = water();
  put(p!, -2.8, DECKS.top, SHEER.halfAt(-2.8, DECKS.top) - 0.6);
  tap(p!, { x: -2.8, y: 3, z: 8 }, BUTTON.throw);
  assert.equal(bucket.full, false);
  assert.equal(bucket.by, p!.id, 'the bucket stays in hand');
  assert.ok(Math.abs(water() - before) < 0.4, 'overboard, none of it comes back');
  assert.equal(world.tally.get(p!.id)!.bailed, 1);

  bucket.full = true;
  put(p!, 0, DECKS.top, 0);
  tap(p!, { x: 3, y: 3, z: 0 }, BUTTON.throw);
  assert.ok(water() > before + B.holds - 0.6, 'but across the deck it goes down the holes');

  bucket.full = false;
  put(p!, 0, DECKS.top, 0);
  tap(p!, { x: 3, y: 3, z: 0 }, BUTTON.throw);
  assert.equal(bucket.by, 0, 'with no water about, a click throws the bucket itself');
});

test('buckets go from hand to hand up a ladder, and one in the face floors a friend', () => {
  const { world, crew: [low, high], put, tap, give, step, face } = aboard(2);
  const { x0, x1, z0, z1 } = SHIP.covers[0]!;
  const hole = { x: (x0 + x1) / 2, z: (z0 + z1) / 2 };
  put(low!, hole.x + 0.62, DECKS.gun, hole.z + 0.2);
  put(high!, hole.x + 0.1, DECKS.top, z1 + 0.25);
  const bucket = give(low!, true);
  step(0.2);
  face(low!, { x: high!.x, y: high!.y + 0.75, z: high!.z });
  tap(low!, { x: high!.x, y: high!.y + 0.75, z: high!.z }, BUTTON.use);
  assert.equal(bucket.by, high!.id, 'passed up through the hole');
  assert.equal(bucket.full, true, 'without spilling');

  put(low!, 0, DECKS.top, 0);
  put(high!, 1.3, DECKS.top, 0);
  world.loose.filter((l) => l.by === high!.id).forEach((l) => { l.by = low!.id; });
  tap(low!, { x: 1.3, y: DECKS.top + 0.8, z: 0 }, BUTTON.throw);
  assert.ok(high!.down > 0, 'soaked');
});

test('a wave over her side takes whoever is not holding on, and a rope brings them back', () => {
  const { world, crew: [loose, held, mate], step, put, face } = aboard(3, 1);
  step(4);
  world.racing.breaking = true;
  const at = { x: 3.1, z: SHEER.halfAt(3.1, DECKS.top) - 0.5 };
  for (let i = 0; i < 700 && !loose!.adrift; i++) {
    if (!loose!.down && i % 4 === 0) put(loose!, -3, DECKS.top, 2.4);
    put(mate!, -8, DECKS.gun, 1.5);
    Object.assign(mate!, { dead: null, breath: 1 });
    face(held!, { x: at.x, y: 9, z: 20 }, BUTTON.use);
    if (i === 0) put(held!, at.x, DECKS.top, at.z);
    world.volumes.fill(0);
    step(0.5);
    assert.equal(held!.adrift, false);
    assert.equal(held!.down, 0, 'the one holding the rail keeps its feet');
  }
  assert.ok(loose!.adrift, 'overboard');
  assert.ok(Math.abs(loose!.z) > SHEER.halfAt(loose!.x, DECKS.top) || Math.abs(loose!.x) > 10);
  // The sea goes quiet, to see the rope by itself.
  Object.assign(world.racing, { breaking: false, weather: 0 });
  const line = SHIP.lines[loose!.z < 0 ? 0 : 1]!;
  put(mate!, line.x, DECKS.top, line.z - Math.sign(line.z) * 0.6);
  face(mate!, line, BUTTON.use);
  step(1.5);
  assert.ok(world.racing.is.lines.some((l) => l.to === loose!.id && l.part === 1), 'the rope has reached them');
  for (let i = 0; i < 40 && loose!.adrift; i++) step(0.5);
  assert.equal(loose!.adrift, false, 'and brings them home');
  step(0.5);
  assert.ok(loose!.y > DECKS.top - 0.2 && Math.abs(loose!.z) < SHEER.halfAt(loose!.x, DECKS.top));
});

test('with no rope, the sea carries them off for good, and paddling only buys time', () => {
  const lasts = (buttons: number) => {
    const { world, crew: [p], step, face } = aboard(2);
    Object.assign(p!, { adrift: true, x: 0, z: 5 });
    let seconds = 0;
    for (; seconds < 200 && !p!.dead; seconds++) {
      face(p!, { x: 0, y: p!.y, z: 0 }, buttons);
      step(1);
      if (!p!.dead) assert.ok(Math.abs(p!.y + R.bobs - seaAtShip(world, p!)) < 0.15, 'afloat');
    }
    assert.equal(p!.dead, 'swept');
    return seconds;
  };
  const [idle, paddling] = [lasts(0), lasts(BUTTON.forward)];
  assert.ok(idle > 15 && idle < 40, `${idle} seconds`);
  assert.ok(paddling > idle * 1.3, `${paddling} seconds, paddling`);
});
const seaAtShip = (world: World, p: Player) => {
  const s = world.racing.is;
  return FLOAT + seaAt(s.x + p.x, s.z + p.z, s.clock, s.storm) - s.y - p.x * Math.sin(s.pitch) + p.z * Math.sin(s.roll);
};

test('water weighs her down, and once her gun deck is full she takes everyone with her', () => {
  const { world, crew, step } = aboard(2);
  const dry = () => { let sum = 0; for (let i = 0; i < 40; i++) { step(0.5); sum += world.racing.is.y; } return sum / 40; };
  const high = dry();
  world.volumes[BOTTOM] = 100;
  assert.ok(high - dry() > 100 * R.settles * 0.7, 'she sits lower');
  world.volumes[GUNS] = capacity(SHIP.rooms[GUNS]!) * R.founders + 3;
  step(3);
  assert.equal(world.loss, null, 'there is time to see it coming');
  step(R.sinkSeconds);
  assert.ok(!!world.loss);
  assert.ok(crew.every(({ dead }) => dead === 'sunk' || dead === 'drowned'));
  assert.equal(world.racing.spare, false, 'and nobody wakes in a barrel under the sea');
});

test('a great wave is seen coming, stands far above the rest, and strikes when it is meant to', () => {
  const { world, step } = aboard(1, 1, true);
  for (let i = 0; i < 60 && !world.racing.is.rogue; i++) step(1);
  const r = world.racing.is.rogue!;
  const { clock } = world.racing.is;
  assert.ok(r.at - clock > O.rogue.warning - 2);
  const extra = (x: number, z: number, t: number) => seaAt(x, z, t, 1, r) - seaAt(x, z, t, 1);
  assert.ok(extra(0, 0, r.at) > O.rogue.high * 0.9, 'over her at the moment it is due');
  const back = O.rogue.speed * 8;
  assert.ok(extra(-Math.cos(r.way) * back, -Math.sin(r.way) * back, r.at - 8) > 3, 'and well off before that');
  assert.ok(Math.abs(extra(0, 0, r.at - 8)) < 0.05);
});

test('every place a leak can open can be reached and stood beside', () => {
  const paths = new Paths(SHIP, [DECKS.low, DECKS.gun, DECKS.top, DECKS.wheel], -11.5, 24);
  for (const p of SHIP.panels) for (const along of [0, 0.3, 0.7, 1]) for (const up of [0, 0.5, 1]) {
    const leak = { ...spotOn(p, along, up, SHIP.hull), id: 1, size: 0.1, fixed: 0, needs: null, iron: false, rags: 0 };
    const spots = paths.besides(leak);
    assert.ok(spots.some((s) => paths.steps(SHIP.spawns[0]!, s) >= 0), `room ${p.room} at ${leak.x.toFixed(1)}`);
  }
  assert.ok(volumeAt(SHIP.rooms[MAIN]!, DECKS.top + 0.1) > 5);
});
