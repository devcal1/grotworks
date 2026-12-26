import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { Session, type SessionOptions } from '../src/client/session.ts';
import { type RunningServer, startServer } from '../src/server/server.ts';
import { aboard, MOUTH, toWorld } from '../src/sim/diving.ts';
import { LOW, MID, POT, TOP } from '../src/sim/level.ts';
import { BUTTON } from '../src/sim/movement.ts';
import { mountAt } from '../src/sim/hull.ts';
import { WRECK } from '../src/sim/shallows.ts';
import { DECKS, LADDER } from '../src/sim/ship.ts';
import { TUNING } from '../src/tuning.ts';
import { besides } from '../src/bots/crew.ts';

let server: RunningServer;
before(async () => { server = await startServer({ port: 0, docked: false }); });
after(async () => {
  for (const bot of bots) bot.quit(); // Including those of a failed test, or the process never ends.
  await server.close();
});

const bots = new Set<Bot>();

/** A player with a real connection and the real browser netcode, but no screen. */
class Bot {
  readonly session: Session;
  buttons = 0;
  yaw = 0;
  refused = '';
  private timer: ReturnType<typeof setInterval>;

  constructor(options: Partial<SessionOptions> = {}) {
    bots.add(this);
    this.session = new Session({
      url: `ws://127.0.0.1:${server.port}`,
      onStatus: (_, why) => { if (why) this.refused = why; },
      ...options,
    });
    let next = performance.now();
    this.timer = setInterval(() => {
      for (const now = performance.now(); next <= now; next += 1000 / TUNING.net.stepsPerSecond) {
        this.session.step(this.buttons, this.yaw, 0);
      }
    }, 4);
  }
  async join(crew?: string) {
    this.session.join(crew);
    await until(() => this.session.status === 'playing' && this.session.self(1) !== null);
    return this.session.crew;
  }
  sees(id: number) {
    return this.session.others(performance.now()).find((p) => p.id === id);
  }
  quit() {
    clearInterval(this.timer);
    this.session.leave();
  }
}

async function until(ready: () => unknown, ms = 5000) {
  const end = performance.now() + ms;
  while (!ready()) {
    assert.ok(performance.now() < end, `timed out waiting for ${ready}`);
    await sleep(10);
  }
}

describe('two players', { concurrency: true }, () => {
  for (const [name, lag, jitter] of [['no delay', 0, 0], ['80-120 ms each way', 80, 40]] as const) {
    test(`see each other move smoothly: ${name}`, async () => {
      const a = new Bot({ lag, jitter });
      const b = new Bot({ lag, jitter });
      await b.join(await a.join());
      await until(() => a.sees(b.session.id) && b.sees(a.session.id));
      // Somewhere with room to pace.
      Object.assign(server.crews.get(a.session.crew)!.world.players.get(a.session.id)!, { x: -1.6, y: MID, z: 0.9 });
      await sleep(2500); // let the delay estimate settle

      // Player A paces east and west; watch it on B's screen at 60 frames a second.
      a.session.worstCorrection = 0;
      a.yaw = -Math.PI / 2;
      const seen: { t: number; x: number }[] = [];
      const start = performance.now();
      let turned = false;
      a.buttons = BUTTON.forward;
      while (performance.now() - start < 2600) {
        if (!turned && performance.now() - start > 800) {
          a.buttons = BUTTON.back;
          turned = true;
        }
        const t = performance.now();
        seen.push({ t, x: b.sees(a.session.id)!.x });
        await sleep(16);
      }
      a.buttons = 0;

      const xs = seen.map((s) => s.x);
      assert.ok(Math.max(...xs) - Math.min(...xs) > 2, 'B saw A walk');

      // No frame may move faster than a goblin can walk, allowing for playback easing.
      const speeds = seen.slice(1).map((s, i) => (s.x - seen[i]!.x) / (s.t - seen[i]!.t) * 1000);
      const fastest = Math.max(...speeds.map(Math.abs));
      assert.ok(fastest < TUNING.goblin.walkSpeed * 1.25, `jumped at ${fastest.toFixed(2)} m/s`);

      // Once walking, no frame may stand still: that is what stutter looks like.
      const going = speeds.map((s) => Math.abs(s) > 2);
      const first = going.indexOf(true);
      const stalls = speeds.slice(first, first + 35).filter((s) => s < 0.5).length;
      assert.equal(stalls, 0, `stalled for ${stalls} frames`);

      // Prediction agreed with the server, and both ended up agreeing on where A is.
      assert.ok(a.session.worstCorrection < 0.01, `corrected by ${a.session.worstCorrection}`);
      await sleep(700);
      assert.ok(Math.abs(b.sees(a.session.id)!.x - a.session.self(1)!.x) < 0.01);
      a.quit();
      b.quit();
    });
  }

  test('one steers while the other walks about inside without jitter', async () => {
    const a = new Bot({ lag: 40, jitter: 20 });
    const b = new Bot({ lag: 40, jitter: 20 });
    await b.join(await a.join());
    const { world } = server.crews.get(a.session.crew)!;
    world.leaking = false;
    Object.assign(world.players.get(a.session.id)!, { x: 7.8, y: MID, z: -0.3 });
    Object.assign(world.players.get(b.session.id)!, { x: 6.9, y: TOP, z: 0.8 });
    a.yaw = -Math.PI / 2;
    await sleep(500);
    a.buttons = BUTTON.use;
    await until(() => a.session.self(1)!.post === 0);
    a.buttons = BUTTON.forward | BUTTON.right | BUTTON.crouch;
    await until(() => b.session.latest!.craft.throttle > 0.9);
    await sleep(2500);
    b.session.worstCorrection = a.session.worstCorrection = 0;
    const seen: { t: number; x: number; heading: number; gone: number }[] = [];
    b.yaw = Math.PI / 2;
    b.buttons = BUTTON.forward;
    const start = performance.now();
    while (performance.now() - start < 1800) {
      const t = performance.now();
      const { craft } = b.session.scene(t)!.sub;
      seen.push({ t, x: b.session.self(1)!.x, heading: craft.heading, gone: Math.hypot(craft.x, craft.z) });
      await sleep(16);
    }
    assert.ok(seen.at(-1)!.x < seen[0]!.x - 3, 'walked');
    assert.ok(seen.at(-1)!.gone > seen[0]!.gone + 1.5, 'while the sub moved');
    // The sea must slide past as smoothly as the floor: no frame backwards, none leaping.
    for (const [i, s] of seen.slice(1).entries()) {
      const [turn, moved, dt] = [s.heading - seen[i]!.heading, s.gone - seen[i]!.gone, (s.t - seen[i]!.t) / 1000];
      assert.ok(turn >= -1e-3 && moved >= -1e-3, `went back ${turn}, ${moved}`);
      assert.ok(moved < (TUNING.craft.speed * 1.3 + 0.3) * dt + 0.02, `leapt ${moved} m in ${dt} s`);
    }
    for (const bot of [a, b]) assert.ok(bot.session.worstCorrection < 0.01, `corrected by ${bot.session.worstCorrection}`);
    a.quit();
    b.quit();
  });

  test('one dives from a moving sub and climbs back in, smoothly for both', async () => {
    const a = new Bot({ lag: 40, jitter: 20 });
    const b = new Bot({ lag: 40, jitter: 20 });
    await b.join(await a.join());
    const { world } = server.crews.get(a.session.crew)!;
    world.leaking = world.prowling = false;
    const me = world.players.get(a.session.id)!;
    Object.assign(world.craft, { moored: false, throttle: 0.45, vx: 1.4 });
    Object.assign(me, { x: POT.x, y: LOW, z: -1.05, suit: 0, lamp: true });
    a.yaw = Math.PI;
    await sleep(1500);
    a.buttons = BUTTON.use;
    await until(() => a.session.self(1)!.lock > 0);
    a.buttons = 0;
    // The rest of the wait is timed in diving.test.ts. This leaves enough for word of it to arrive.
    me.lock = 40;
    // Everything from here to the open sea is foreseen, so nothing jumps.
    await sleep(300);
    a.session.worstCorrection = 0;
    await until(() => a.session.outside, 7000);
    await until(() => b.sees(a.session.id)?.out);

    /** Where the diver sees itself, from the sub it sees. */
    const own = () => aboard(a.session.reckon(1)!, a.session.self(1)!);
    a.buttons = BUTTON.forward;
    let last = { t: performance.now(), ...own() };
    const start = last.t;
    while (performance.now() - start < 2200) {
      await sleep(16);
      const now = { t: performance.now(), ...own() };
      const moved = Math.hypot(now.x - last.x, now.y - last.y, now.z - last.z);
      assert.ok(moved < 5 * ((now.t - last.t) / 1000 + 0.034), `leapt ${moved} m past the hull`);
      last = now;
    }
    assert.ok(Math.abs(own().z) > 2, `swam out to ${own().z}`);
    assert.ok(a.session.worstCorrection < 0.06, `corrected by ${a.session.worstCorrection}`);
    const seen = b.sees(a.session.id)!;
    assert.ok(Math.hypot(seen.x - me.x, seen.z - me.z) < 1.5, 'the other sees it there');

    a.buttons = 0;
    // Back under the hatch by hand; swimming home is tested in full in diving.test.ts.
    Object.assign(me, toWorld(world.craft, { x: MOUTH.x, y: MOUTH.y - 1.6, z: MOUTH.z }), { vx: world.craft.vx, vz: world.craft.vz });
    await sleep(150);
    a.buttons = BUTTON.use;
    await until(() => a.session.self(1)!.lock < 0);
    a.buttons = 0;
    me.lock = -30;
    await until(() => [a.session.self(1)!, b.sees(a.session.id)!].every((p) => !p.out && !p.lock && Math.abs(p.y - LOW) < 0.01), 7000);
    a.quit();
    b.quit();
  });

  test('one dives from a ship at anchor in a rising sea, swims smoothly beside her, and climbs aboard again', async () => {
    const a = new Bot({ lag: 40, jitter: 20 });
    const b = new Bot({ lag: 40, jitter: 20 });
    await b.join(await a.join());
    const { world } = server.crews.get(a.session.crew)!;
    world.choose('race');
    Object.assign(world, { leaking: false });
    Object.assign(world.trip, { phase: 'dive', job: 0 });
    Object.assign(world.racing, { weather: 0.6, breaking: false });
    Object.assign(world.racing.is, { x: WRECK.x, z: WRECK.z, heading: -0.14, anchor: { is: 'down', x: WRECK.x + 23, z: WRECK.z - 3, cable: TUNING.anchor.scope } });
    const me = world.players.get(a.session.id)!;
    Object.assign(me, { x: LADDER.x, y: DECKS.top, z: LADDER.z + 0.6, suit: 0, lamp: true });
    await sleep(400);
    a.buttons = BUTTON.use;
    await until(() => a.session.outside && b.sees(a.session.id)?.out);
    a.buttons = BUTTON.forward;
    await sleep(500);
    a.session.worstCorrection = 0;
    const own = () => aboard(a.session.reckon(1)!, a.session.self(1)!);
    let last = { t: performance.now(), ...own() };
    const start = last.t;
    while (performance.now() - start < 2500) {
      await sleep(16);
      const now = { t: performance.now(), ...own() };
      const moved = Math.hypot(now.x - last.x, now.y - last.y, now.z - last.z);
      assert.ok(moved < 6 * ((now.t - last.t) / 1000 + 0.034), `leapt ${moved} m past the hull`);
      last = now;
    }
    assert.ok(own().z < LADDER.foot.z - 2, `swam out to ${own().z}`);
    assert.ok(a.session.worstCorrection < 0.12, `corrected by ${a.session.worstCorrection}`);
    const seen = b.sees(a.session.id)!;
    assert.ok(Math.hypot(seen.x - me.x, seen.z - me.z) < 1.5, 'the other sees it there');
    a.buttons = 0;
    Object.assign(me, toWorld(world.pose, { ...LADDER.foot, y: LADDER.foot.y - 0.8 }), { vx: 0, vy: 0, vz: 0 });
    await sleep(150);
    a.buttons = BUTTON.use;
    await until(() => [a.session.self(1)!, b.sees(a.session.id)!].every((p) => !p.out && Math.abs(p.y - DECKS.top) < 0.2), 7000);
    a.quit();
    b.quit();
  });

  test('one can drop and rejoin as the same goblin', async () => {
    const a = new Bot({ lag: 30 });
    const b = new Bot();
    const crew = await b.join();
    await a.join(crew);
    const { id } = a.session;
    a.yaw = Math.PI / 2;
    a.buttons = BUTTON.forward;
    await sleep(500);
    a.buttons = 0;
    await sleep(300);
    const spot = a.session.self(1)!.x;

    a.session.breakConnection();
    await until(() => a.session.status === 'reconnecting');
    await until(() => b.sees(id)?.awake === false);
    await until(() => a.session.status === 'playing' && a.session.self(1));
    assert.equal(a.session.id, id);
    assert.ok(Math.abs(a.session.self(1)!.x - spot) < 0.01, 'kept its place');
    await until(() => b.sees(id)?.awake === true);

    a.yaw = -Math.PI / 2;
    a.buttons = BUTTON.forward;
    await until(() => b.sees(id)!.x > spot + 0.5);
    a.quit();
    b.quit();
  });

  test('both see the same leak and water, and either can mend it', async () => {
    const a = new Bot({ lag: 40, jitter: 20 });
    const b = new Bot();
    await b.join(await a.join());
    const { world } = server.crews.get(a.session.crew)!;
    world.leaking = false;
    for (const mender of [a, b]) {
      const leak = Object.assign(world.addLeak({ ...mountAt(9.7, 1, 1), room: 0 })!, { needs: null });
      const other = mender === a ? b : a;
      await until(() => [a, b].every((s) => s.session.latest?.leaks[0]?.id === leak.id));
      Object.assign(world.players.get(mender.session.id)!, { ...besides(leak)[0], vx: 0, vz: 0 });
      const spot = besides(leak)[0]!;
      mender.yaw = Math.atan2(spot.x - leak.x, spot.z - leak.z);
      mender.buttons = BUTTON.use;
      await until(() => other.sees(mender.session.id)?.task === 'hammer');
      await until(() => [a, b].every((s) => s.session.patches.some((p) => p.id === leak.id) && !s.session.latest!.leaks.length));
      mender.buttons = 0;
    }

    // Afloat in a flooded helm, prediction still agrees with the server.
    world.open.fill(false);
    world.volumes[4] = 90;
    world.volumes[0] = 60;
    await sleep(1500);
    a.session.worstCorrection = 0;
    a.yaw = Math.PI / 2;
    a.buttons = BUTTON.forward;
    await sleep(1000);
    assert.ok(a.session.self(1)!.y > 0.2, 'swimming');
    assert.ok(a.session.worstCorrection < 0.02, `corrected by ${a.session.worstCorrection}`);
    const levels = [a, b].map((s) => s.session.latest!.levels[0]!);
    assert.ok(Math.abs(levels[0]! - levels[1]!) < 0.01, levels.join());
    a.quit();
    b.quit();
  });

  test('one dies and climbs out of the barrel, both die and dive again, and everyone agrees throughout', async () => {
    const a = new Bot({ lag: 40, jitter: 20 });
    const b = new Bot();
    await b.join(await a.join());
    const { world } = server.crews.get(a.session.crew)!;
    world.leaking = false;
    const me = world.players.get(a.session.id)!;
    me.breath = 0;
    world.air = 0.5;
    world.volumes[4] = world.volumes[0] = 200;
    await until(() => a.session.self(1)?.dead && b.sees(a.session.id)?.dead);
    world.volumes.fill(0);
    me.back = 0.2;
    await until(() => b.sees(a.session.id)!.climbing > 0);
    await until(() => a.session.self(1)!.climbing > 0);
    // The jump to the barrel is one great correction; the climb and hop after it are predicted.
    await sleep(300);
    a.session.worstCorrection = 0;
    await until(() => a.session.self(1)!.climbing === 0 && a.session.self(1)!.grounded);
    assert.ok(a.session.worstCorrection < 0.02, `corrected by ${a.session.worstCorrection}`);
    assert.ok(a.session.latest!.air < 0.45, 'it cost air');

    world.addLeak()!.fixed = 1;
    await until(() => [a, b].every((s) => s.session.patches.length === 1));
    world.air = 0;
    for (const p of world.players.values()) p.breath = 0.001;
    await until(() => [a, b].every((s) => s.session.latest?.loss?.deaths.length === 3));
    await sleep(TUNING.wipe.pause * 1000 + 200);
    a.buttons = b.buttons = BUTTON.use;
    await until(() => [a, b].every((s) => s.session.latest?.dive === 2 && !s.session.self(1)!.dead && !s.session.patches.length));
    a.quit();
    b.quit();
  });

  test('full crews and wrong codes are turned away; leaving does not disturb the rest', async () => {
    const five = Array.from({ length: 5 }, () => new Bot());
    const crew = await five[0]!.join();
    for (const bot of five.slice(1, 4)) await bot.join(crew);
    five[4]!.session.join(crew);
    await until(() => five[4]!.refused === 'full');
    five[4]!.session.join('ZZZZZ');
    await until(() => five[4]!.refused === 'no-crew');
    const looks = [...server.crews.get(crew)!.world.players.values()].map((p) => p.look);
    assert.deepEqual(looks.sort(), [0, 1, 2, 3]);
    five[1]!.quit();
    await until(() => five[0]!.sees(five[1]!.session.id)?.awake === false);
    assert.equal(five[0]!.session.status, 'playing');
    for (const bot of five) bot.quit();
  });
});
