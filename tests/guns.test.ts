/** The weapons: every step of loading, what goes wrong, what a hit does, the rope, and gnomes who only shoot back. */
import assert from 'node:assert/strict';
import test from 'node:test';
import { alongGun, alongBow, flying, fromSea, layGun, liftFor, lookOf, muzzleOf, rangeOf, type Shot, sightOf, stepShot, tipped, toSea, untipped } from '../src/sim/gunnery.ts';
import { BURNT } from '../src/sim/loose.ts';
import { BUTTON, STEP } from '../src/sim/movement.ts';
import { DECKS, GUNS, SHIP } from '../src/sim/ship.ts';
import { TUNING } from '../src/tuning.ts';
import { rivals } from './rivals.ts';

const { guns: G, towing: H, gnomes: N, throwers: B } = TUNING;
const { use: E, lamp: F, throw: CLICK } = BUTTON;

/** One goblin with its hands on things, on a flat sea unless told otherwise. */
function gunner(seed = 1) {
  const all = rivals(seed);
  const { world, is, p } = all;
  world.racing.weather = 0;
  let seq = 10_000;
  /** Press these for so long, standing here and looking there. */
  const press = (buttons: number, seconds: number, look?: { x: number; y: number; z: number }) => {
    const eye = p.y + 1.1;
    const [yaw, pitch] = look ? [Math.atan2(p.x - look.x, p.z - look.z), Math.atan2(look.y - eye, Math.hypot(look.x - p.x, look.z - p.z))] : [p.yaw, p.pitch];
    for (let i = 0; i < Math.max(1, Math.round(seconds / STEP)); i++) {
      world.queueInput(p.id, { seq: ++seq, buttons, yaw, pitch });
      world.step();
    }
  };
  const go = (x: number, y: number, z: number) => Object.assign(p, { x, y, z, vx: 0, vy: 0, vz: 0, down: 0, post: -1 });
  const store = (of: string, x: number, y: number, z: number) => {
    const s = SHIP.stores.find((k) => k.of === of)!;
    go(x, y, z);
    press(0, 0.3, s);
    press(E, 0.1, s);
    press(0, 0.1, s);
    return world.loose.find((l) => l.by === p.id);
  };
  const breech = (i: number) => ({ x: SHIP.cannons[i]!.x, y: 0.92, z: Math.sign(SHIP.cannons[i]!.z) * 1.95 });
  const at = (i: number) => go(SHIP.cannons[i]!.x, DECKS.gun, Math.sign(SHIP.cannons[i]!.z) * 1.35);
  const powder = () => store('charge', -6.6, DECKS.gun, 0.3);
  const ball = () => store('ball', 4.2, DECKS.low, 0);
  const hands = (i: number, seconds: number, buttons: number = E) => { at(i); press(0, 0.1, breech(i)); press(buttons, seconds, breech(i)); press(0, 0.1, breech(i)); };
  /** Everything up to a gun run out and ready to fire. */
  const load = (i: number) => {
    powder(); hands(i, 0.1); hands(i, G.rams + 0.1);
    ball(); hands(i, 0.1); hands(i, G.rams + 0.1);
    hands(i, G.hauls + 0.1);
  };
  /** At a post, looking at a place in the world, and clicking there. */
  const take = (post: number) => { go(SHIP.posts[post]!.x, SHIP.posts[post]!.y, SHIP.posts[post]!.z); p.post = post; };
  const look = (at: { x: number; y: number; z: number }) => {
    const [to, eye] = [fromSea(is, at), sightOf(SHIP.posts[p.post]!)];
    const [x, y, z] = [to.x - eye.x, to.y - eye.y, to.z - eye.z];
    return { yaw: Math.atan2(-x, -z), pitch: Math.atan2(y, Math.hypot(x, z)) };
  };
  const click = (at: { x: number; y: number; z: number }, buttons: number = CLICK, seconds = 0.03) => {
    for (let i = 0; i < Math.max(1, Math.round(seconds / STEP)); i++) {
      world.queueInput(p.id, { seq: ++seq, buttons, ...look(at) });
      world.step();
    }
    // It may wait a step or two in the queue.
    for (let i = 0; buttons && i < 3; i++) {
      world.queueInput(p.id, { seq: ++seq, buttons: 0, ...look(at) });
      world.step();
    }
  };
  return { ...all, gun: (i: number) => is.guns[i]!, press, go, powder, ball, hands, load, breech, take, look, click };
}

test('a cannon wants powder, the rammer, a ball, the rammer again, running out and a click, in that order', () => {
  const { gun, powder, ball, hands, p, world, is, press, breech } = gunner();
  assert.equal(ball()?.kind, 'ball');
  hands(1, 0.1);
  assert.equal(gun(1).step, 0, 'no ball before the powder');
  for (const l of world.loose) if (l.by === p.id) l.by = BURNT;
  assert.equal(powder()?.kind, 'charge');
  hands(1, 0.1);
  assert.deepEqual([gun(1).step, world.loose.some((l) => l.by === p.id)], [1, false]);
  hands(1, G.rams / 2);
  assert.equal(gun(1).step, 1, 'half rammed');
  hands(1, G.rams / 2 + 0.1);
  assert.equal(gun(1).step, 2);
  ball();
  hands(1, 0.1);
  assert.deepEqual([gun(1).step, gun(1).shot], [3, 'ball']);
  hands(1, G.rams + 0.1);
  assert.deepEqual([gun(1).step, gun(1).out, gun(1).port], [4, false, false]);
  hands(1, G.hauls + 0.1);
  assert.ok(gun(1).out && gun(1).port);
  hands(1, 0.1);
  assert.equal(SHIP.posts[p.post]?.gun, 1);
  const mate = Object.assign(world.addPlayer(), { x: breech(1).x, y: DECKS.gun, z: Math.sign(breech(1).z) * 1.2 });
  assert.equal(gun(1).bangs, 0, 'not before the click');
  press(CLICK, 0.1);
  assert.deepEqual([gun(1).step, gun(1).foul, gun(1).out, gun(1).port, gun(1).bangs], [0, true, false, true, 1]);
  assert.equal(is.shots[0]?.kind, 'ball');
  assert.ok(mate.down > 0, 'whoever stood behind it is on the floor');
  assert.ok(!p.down && SHIP.posts[p.post]?.gun === 1, 'and whoever fired it is still there to see it land');
  press(CLICK, 0.2);
  assert.equal(gun(1).bangs, 1, 'once');
  assert.equal(world.tally.get(p.id)?.fired, 1);
  press(0, 5);
  assert.equal(is.shots.length, 0, 'and it is forgotten');
  hands(1, G.shuts + 0.1, F);
  assert.equal(gun(1).port, false);
});

test('other things go down the barrel too, but not everything', () => {
  const { gun, world, p, hands } = gunner();
  gun(0).step = 2;
  const give = (kind: string) => { for (const l of world.loose) if (l.by === p.id) l.by = 0; world.loose.find((l) => l.kind === kind)!.by = p.id; };
  give('crate');
  hands(0, 0.1);
  assert.equal(gun(0).step, 2);
  give('duck');
  hands(0, 0.1);
  assert.deepEqual([gun(0).step, gun(0).shot], [3, 'duck']);
});

test('powder that gets wet is no use until it is changed, and none is dry in a flooded powder room', () => {
  const { gun, powder, hands, world, p, press } = gunner();
  const charge = powder()!;
  charge.full = true;
  hands(0, 0.1);
  assert.equal(gun(0).step, 0);
  charge.by = p.id;
  powder();
  assert.equal(world.loose.find((l) => l.by === p.id)?.full, false, 'changed for dry');
  world.volumes[2] = 14;
  press(0, 0.1);
  for (const l of world.loose) if (l.by === p.id) l.by = BURNT;
  world.volumes[2] = 14;
  assert.equal(powder()?.full, true);
});

test('unswabbed, a gun now and then goes off in the face of whoever rams it', () => {
  let early = 0;
  for (let seed = 1; seed <= 24; seed++) {
    const { gun, hands, p, is } = gunner(seed * 99_991);
    Object.assign(gun(1), { step: 1, foul: true });
    hands(1, G.rams + 0.1);
    if (gun(1).bangs) {
      early++;
      assert.ok(p.down > 0 && gun(1).step === 0 && !is.shots.length);
    } else assert.equal(gun(1).step, 2);
  }
  assert.ok(early > 3 && early < 18, `${early} of 24`);
  const { gun, hands } = gunner();
  gun(1).foul = true;
  hands(1, G.swabs + 0.1);
  assert.equal(gun(1).foul, false);
});

test('places and directions go from ship to sea and back, and shots land where the sums say', () => {
  const ship = { x: 40, z: -12, y: 0.7, heading: 1.1, pitch: 0.12, roll: -0.2 };
  for (const v of [{ x: 3, y: 1, z: -2 }, { x: -8, y: 4, z: 1 }]) {
    const back = fromSea(ship, toSea(ship, v, 0.88), 0.88);
    assert.ok(Math.hypot(back.x - v.x, back.y - v.y, back.z - v.z) < 1e-9);
  }
  const far = 50;
  const lift = liftFor(far, 0, G.speed)!;
  assert.ok(Math.abs(rangeOf(lift, G.speed, 0) - far) < 0.01);
  const way = tipped({ ...ship, pitch: 0, roll: 0 }, alongGun(1, 0, lift));
  const s = { at: 0, x: 0, y: 0, z: 0, vx: way.x * G.speed, vy: way.y * G.speed, vz: way.z * G.speed };
  const down = flying({ ...s, id: 1, by: 'us', kind: 'ball', end: null }, far / (G.speed * Math.cos(lift)));
  assert.ok(Math.abs(down.y) < 0.01 && Math.abs(Math.hypot(down.x, down.z) - far) < 0.01);
});

/** The gnomes lying abeam of us so far off, going nowhere, with one of our guns laid on them. */
function abeam(far: number, high = 0) {
  const all = gunner();
  const { is, them, gun, world } = all;
  all.step(0.2);
  const lie = () => Object.assign(them, { x: is.x - Math.sin(is.heading) * far, z: is.z + Math.cos(is.heading) * far, heading: is.heading, speed: 0, turning: 0, doing: 'sailing', sail: high ? 1 : 0 });
  lie();
  Object.assign(gun(3), { step: 4, shot: 'ball', out: true, port: true });
  all.take(SHIP.posts.findIndex((q) => q.gun === 3));
  const shoot = () => all.click(toSea(them, { x: 0, y: high || 0.9, z: 0 }, N.size));
  const until = (done: () => boolean, most: number) => { for (let t = 0; t < most && !done(); t += STEP) { world.step(); all.press(0, 0); } return done(); };
  return { ...all, lie, until, shoot };
}

test('a ball holes the gnomes, a high one tears their sail, and a duck only offends them', () => {
  const low = abeam(34);
  assert.equal(low.them.provoked, false);
  low.shoot();
  assert.ok(low.until(() => !!low.is.shots[0]?.end, 4));
  assert.equal(low.is.shots[0]!.end!.what, 'hull');
  assert.ok(low.them.holes >= N.holed && low.them.provoked);
  const high = abeam(34, 5);
  high.them.brace = 0.9;
  high.shoot();
  high.until(() => !!high.is.shots[0]?.end, 4);
  if (high.is.shots[0]!.end!.what === 'sail') assert.ok(high.them.torn > 0.9);
  const duck = abeam(34);
  duck.gun(3).shot = 'duck';
  duck.shoot();
  duck.until(() => !!duck.is.shots[0]?.end, 4);
  assert.deepEqual([duck.is.shots[0]!.kind, duck.is.shots[0]!.end!.what, duck.them.holes, duck.them.provoked], ['duck', 'hull', 0, true]);
});

test('what is under the crosshair is what gets hit, however she lies, and it says when a gun will not bear', () => {
  const posts = ['cannon', 'harpoon', 'thrower'].map((kind) => SHIP.posts.findLast((q) => q.kind === kind)!);
  for (const post of posts) for (const [pitch, roll] of [[0, 0], [0.06, -0.08], [-0.05, 0.09]] as const) for (const far of [25, 45, 70]) {
    const ship = { x: 12, z: -30, y: 0.3, heading: 0.9, pitch, roll, clock: 40, storm: 0, rogue: null, gnomes: null };
    const out = post.gun === -1 ? 0 : Math.PI / 2;
    const way = ship.heading + out + 0.2;
    // Where the sea is, that way and so far off.
    const at = { x: ship.x + Math.cos(way) * far, y: 0, z: ship.z + Math.sin(way) * far };
    const [to, eye] = [fromSea(ship, at), sightOf(post)];
    const [x, y, z] = [to.x - eye.x, to.y - eye.y, to.z - eye.z];
    const laid = layGun(ship, post, Math.atan2(-x, -z), Math.atan2(y, Math.hypot(x, z)));
    assert.ok(laid.bears && laid.on === 'sea', `${post.kind} ${far}: ${JSON.stringify(laid)}`);
    // Let fly, and see where it comes down.
    const own = post.gun === -1 ? alongBow(laid.aim, laid.lift) : alongGun(Math.sign(post.at.z), laid.aim, laid.lift);
    const [from, going] = [toSea(ship, post.gun! >= 0 ? muzzleOf(post.gun!) : post.at), tipped(ship, own)];
    const speed = post.gun! >= 0 ? G.speed : post.thrower === undefined ? H.speed : B.speed;
    const shot: Shot = { id: 1, by: 'us', kind: 'ball', at: 40, ...from, vx: going.x * speed, vy: going.y * speed, vz: going.z * speed, end: null };
    for (let clock = 40 + STEP; !shot.end && clock < 50; clock += STEP) stepShot(shot, { ...ship, clock: Math.max(clock, 40) }, () => null);
    const [e, w] = [toSea(ship, eye), tipped(ship, lookOf(Math.atan2(-x, -z), Math.atan2(y, Math.hypot(x, z))))];
    const off = Math.hypot(shot.end!.x - e.x - w.x * laid.far, shot.end!.z - e.z - w.z * laid.far);
    assert.ok(off < 9, `${post.kind} at ${laid.far} came down ${off} off`);
    const back = layGun(ship, post, Math.atan2(x, z), 0);
    assert.equal(back.bears, false);
  }
  const v = untipped({ x: 5, z: 6, y: 1, heading: 2, pitch: 0.2, roll: 0.3 }, tipped({ x: 5, z: 6, y: 1, heading: 2, pitch: 0.2, roll: 0.3 }, { x: 0.3, y: 0.4, z: 0.5 }));
  assert.ok(Math.hypot(v.x - 0.3, v.y - 0.4, v.z - 0.5) < 1e-9);
});

test('a bolt thrower is wound, pointed and clicked, stings the gnomes, and is answered in kind for a while', () => {
  const all = abeam(30);
  const { is, them, world, p, lie, click, take, press } = all;
  const post = SHIP.posts.findIndex((q) => q.thrower === 1);
  take(post);
  const own = is.throwers[1]!;
  const mark = () => toSea(them, { x: 2, y: 1, z: 0 }, N.size);
  click(mark());
  assert.equal(is.shots.length, 0, 'not until it is wound');
  click(mark(), BUTTON.jump, B.winds / 2);
  assert.ok(own.wound > 0.4 && own.wound < 0.6);
  click(mark(), BUTTON.jump, B.winds / 2 + 0.1);
  assert.equal(own.wound, 1);
  for (let hit = 1; hit <= B.springs; hit++) {
    own.wound = 1;
    lie();
    click(mark());
    assert.deepEqual([own.wound, own.bangs, is.shots.at(-1)!.kind], [0, hit, 'bolt']);
    for (let t = 0; t < 2; t += STEP) {
      lie();
      // Theirs may have floored us by now.
      p.down = 0;
      if (p.post < 0) take(post);
      click(mark(), 0);
    }
    assert.equal(is.shots.find((s) => s.by === 'us')?.end?.what, 'hull');
  }
  assert.equal(them.holes, 1, 'enough of them spring a plank');
  assert.ok(them.cross && !them.provoked, 'but nobody goes for the cannon over a few bolts');
  let floored = 0;
  const kinds = new Set<string>();
  // Cross for long enough to see one land.
  for (let t = 0; t < 90; t += STEP) {
    lie();
    if (t < 65) world.racing.rival.sulk();
    const was = p.down;
    if (p.post < 0 && !p.down) take(post);
    if (p.post < 0) world.step();
    else click(mark(), 0);
    if (p.down > was) floored++;
    for (const s of is.shots) if (s.by === 'gnomes') kinds.add(s.kind);
  }
  assert.deepEqual([...kinds], ['bolt']);
  assert.ok(them.bolts >= 8 && floored > 0 && floored < them.bolts, `${floored} of ${them.bolts}`);
  assert.equal(them.cross, false, 'and then they get over it');
  take(post);
  press(0, 0.3);
  assert.equal(p.post, post);
  press(E, 0.1);
  press(0, 0.3);
  assert.equal(p.post, -1);
});

test('they never fire first, and once provoked they always give warning', () => {
  const { is, them, lie, step, world } = abeam(34);
  world.leaking = true;
  for (let t = 0; t < 60; t++) { lie(); step(1); assert.equal(them.gun, null); }
  const { rival } = world.racing;
  rival.provoke();
  let [opened, fired, hits] = [0, 0, 0];
  let since = 0;
  const seen = new Set<number>();
  for (let t = 0; t < 400; t += STEP) {
    lie();
    const was = them.gun;
    step(STEP / 2);
    if (them.gun && !was) [opened, since] = [opened + 1, is.clock];
    for (const s of is.shots) {
      if (s.by === 'gnomes' && !seen.has(s.id)) {
        seen.add(s.id);
        fired++;
        assert.ok(is.clock - since > N.gun.warns - 0.1);
      }
    }
    if (is.jolt.by === 'shot') hits = is.jolt.id;
  }
  assert.ok(opened >= 5 && fired >= 5 && fired < 14, `${fired} shots`);
  assert.ok(hits > 0 && hits <= fired, `${hits} hits of ${fired}`);
  assert.ok([...world.harm.values()].some((h) => h.by === 'gnomes'));
});

test('an open port lets the sea in, and a shut one does not', () => {
  const run = (port: boolean) => {
    const { world, is, step } = rivals();
    Object.assign(world.racing, { breaking: true, weather: 0.6 });
    world.racing.hold();
    Object.assign(is, { heading: 1.5 });
    for (const g of is.guns) g.port = port;
    step(30);
    return world.volumes[GUNS]! + world.volumes[0]!;
  };
  assert.ok(run(true) > run(false) + 4);
});

test('the harpoon gun is loaded, tied, wound and fired, and ties the ships together until somebody cuts the rope', () => {
  const all = gunner();
  const { is, them, go, press, world, p, step } = all;
  step(0.2);
  const bow = SHIP.bowgun;
  go(8.1, DECKS.gun, -0.9);
  const rack = SHIP.stores.find((s) => s.of === 'harpoon')!;
  press(0, 0.2, rack);
  press(E, 0.1, rack);
  press(0, 0.1, rack);
  assert.equal(world.loose.find((l) => l.by === p.id)?.kind, 'harpoon');
  const work = (buttons: number, seconds: number) => { go(8.8, DECKS.top, 0); press(0, 0.1, bow); press(buttons, seconds, bow); };
  work(E, 0.1);
  assert.equal(is.bow.step, 1);
  work(E, H.ties + 0.1);
  assert.equal(is.bow.step, 2);
  work(E, H.cocks + 0.1);
  assert.equal(is.bow.step, 3);
  work(E, 0.1);
  assert.equal(SHIP.posts[p.post]?.kind, 'harpoon');
  const far = 40;
  Object.assign(them, { x: is.x + Math.cos(is.heading) * far, z: is.z + Math.sin(is.heading) * far, heading: is.heading, speed: 4, doing: 'sailing' });
  Object.assign(is, { speed: 3 });
  // She has just been put there: let her find the waves.
  press(0, 0.2);
  all.click(toSea(them, { x: -8, y: 0.8, z: 0 }, N.size));
  assert.equal(is.shots[0]?.kind, 'harpoon');
  press(0, 1.6);
  assert.ok(is.tow && them.provoked, `came down in the ${is.shots[0]?.end?.what}`);
  const { long } = is.tow!;
  work(E, 3);
  assert.ok(is.tow!.long < long - 1, 'wound in');
  work(F, H.cuts + 0.1);
  assert.equal(is.tow, null);
});

test('the rope drags the gnomes back and us along, and they chop through it', () => {
  const run = (roped: boolean) => {
    const { is, them, step } = gunner();
    step(0.2);
    Object.assign(them, { x: is.x + Math.cos(is.heading) * 40, z: is.z + Math.sin(is.heading) * 40, heading: is.heading, speed: 5, doing: 'sailing' });
    Object.assign(is, { speed: 2 });
    if (roped) is.tow = { long: 16, chop: 0, since: is.clock };
    step(12);
    const gap = Math.hypot(them.x - is.x, them.z - is.z);
    step(H.chops * 2.2);
    return { gap, tow: is.tow };
  };
  const [with_, without] = [run(true), run(false)];
  assert.ok(with_.gap < without.gap - 12, `${with_.gap} against ${without.gap}`);
  assert.equal(with_.tow, null);
});

test('everything is put back for the next race', () => {
  const { is, world, gun } = gunner();
  Object.assign(gun(0), { step: 4, foul: true, port: true, out: true });
  Object.assign(is, { tow: { long: 20, chop: 0, since: 0 } });
  is.bow.step = 2;
  world.restart();
  assert.deepEqual([is.guns[0]!.step, is.guns[0]!.port, is.bow.step, is.tow, is.shots.length], [0, false, 0, null, 0]);
  assert.ok(world.loose.filter((l) => l.kind === 'charge').every((l) => l.by === BURNT));
});
