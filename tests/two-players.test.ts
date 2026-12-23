import assert from 'node:assert/strict';
import { after, before, describe, test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { Session, type SessionOptions } from '../src/client/session.ts';
import { type RunningServer, startServer } from '../src/server/server.ts';
import { BUTTON } from '../src/sim/movement.ts';
import { TUNING } from '../src/tuning.ts';

let server: RunningServer;
before(async () => { server = await startServer({ port: 0 }); });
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
      await sleep(2500); // let the delay estimate settle

      // Player A paces east and west; watch it on B's screen at 60 frames a second.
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
