/** What the playtest leans on: only the host can change the tuning, the dials do what they say, and dives are written down. */
import assert from 'node:assert/strict';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { read, review } from '../scripts/review.ts';
import { Session } from '../src/client/session.ts';
import { readClientMessage } from '../src/net/protocol.ts';
import { startServer } from '../src/server/server.ts';
import { Recorder } from '../src/server/recorder.ts';
import { STEP } from '../src/sim/movement.ts';
import { DIALS, World } from '../src/sim/world.ts';
import { seeded } from './crew.ts';

test('only the host changes the tuning, and everyone is told', async () => {
  const server = await startServer({ port: 0 });
  const [host, guest] = [0, 1].map(() => new Session({ url: `ws://127.0.0.1:${server.port}` })) as [Session, Session];
  const until = async (ready: () => unknown) => {
    for (let i = 0; !ready(); i++) {
      assert.ok(i < 500, `timed out waiting for ${ready}`);
      await sleep(10);
    }
  };
  try {
    host.join();
    await until(() => host.latest);
    guest.join(host.crew);
    await until(() => guest.latest);
    guest.tune('not the key', { ...DIALS, leaks: 3 });
    host.tune(server.hostKey, { ...DIALS, air: 2, hunter: 99 });
    await until(() => guest.latest!.dials.air === 2);
    assert.deepEqual(guest.latest!.dials, { leaks: 1, water: 1, air: 2, hunter: 3 }, 'the guest was ignored, and too much was cut back');
  } finally {
    host.leave();
    guest.leave();
    await server.close();
  }
});

test('nonsense tuning is refused', () => {
  const say = (dials: unknown) => readClientMessage(JSON.stringify({ t: 'tune', key: 'k', dials }));
  assert.equal(say({ leaks: 1, water: 1, air: 'lots', hunter: 1 }), null);
  assert.equal(say({ leaks: 1 }), null);
  assert.equal(say(null), null);
});

test('the dials do what they say', () => {
  const after = (dials: Partial<typeof DIALS>, seconds: number, setUp = (_: World) => {}) => {
    const w = new World({ random: seeded(5) });
    w.addPlayer();
    w.mortal = 'air' in dials || !Object.keys(dials).length;
    w.dials = { ...DIALS, ...dials };
    setUp(w);
    let leaks = 0;
    let visits = 0;
    let id = 0;
    for (let i = 0; i < seconds / STEP; i++) {
      const { mood } = w.hunter;
      w.step();
      const newest = w.leaks.at(-1)?.id ?? 0;
      if (newest > id) [id, leaks] = [newest, leaks + 1];
      if (mood === 'away' && w.hunter.mood !== 'away') visits++;
    }
    return { w, leaks, visits, wet: w.volumes.reduce((a, b) => a + b, 0) };
  };
  assert.equal(after({ leaks: 0 }, 300).leaks, 0);
  assert.ok(after({ leaks: 3 }, 120).leaks > after({ leaks: 1 }, 120).leaks);
  const one = (w: World) => { w.leaking = false; w.addLeak()!.size = 1; };
  assert.ok(after({ water: 3 }, 30, one).wet > after({ water: 1 }, 30, one).wet * 2);
  const dry = (w: World) => { w.leaking = w.prowling = false; };
  assert.ok(1 - after({ air: 2 }, 60, dry).w.air < (1 - after({}, 60, dry).w.air) * 0.6);
  // An engine going hard brings it, unless it has been sent away.
  const loud = (w: World) => { w.leaking = false; w.craft.throttle = 1; };
  assert.equal(after({ hunter: 0 }, 200, loud).visits, 0);
});

test('a dive is written down and can be read back', async () => {
  const folder = mkdtempSync(join(tmpdir(), 'grotworks-recording-'));
  try {
    const world = new World({ random: seeded(5) });
    const recorder = new Recorder(folder, 'BCDFG');
    world.addPlayer();
    world.addLeak();
    for (let i = 0; i < 600 / STEP && !world.loss; i++) {
      world.step();
      recorder.step(world);
    }
    assert.ok(world.loss, 'nobody mended anything');
    recorder.close();
    await sleep(200);
    const [file] = readdirSync(folder);
    const entries = read(readFileSync(join(folder, file!), 'utf8'));
    const what = new Set(entries.flatMap((e) => (e.t === 'event' ? [e.what] : [])));
    for (const w of ['joined', 'dive', 'leak', 'died', 'lost']) assert.ok(what.has(w), `no ${w}`);
    assert.ok(entries.filter((e) => e.t === 'moment').length > 100);
    const words = review(entries);
    assert.match(words, /DIVE 1: \d+:\d\d, lost/);
    assert.match(words, /green drowned/);
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
});
