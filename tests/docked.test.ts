/** Two real connections, from the dock to the wreck: both must see the same job, the same boarding, and the same thing in someone's hands. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { Session } from '../src/client/session.ts';
import { startServer } from '../src/server/server.ts';
import { WAIST } from '../src/sim/diving.ts';
import { ASHORE } from '../src/sim/hull.ts';
import { SUB } from '../src/sim/level.ts';
import { BUTTON, eyeHeight } from '../src/sim/movement.ts';
import { TUNING } from '../src/tuning.ts';

async function until(ready: () => unknown, ms = 8000): Promise<void> {
  const end = performance.now() + ms;
  while (!ready()) {
    assert.ok(performance.now() < end, `timed out waiting for ${ready}`);
    await sleep(10);
  }
}

test('two players leave the dock together and see each other carry', async () => {
  const server = await startServer({ port: 0 });
  const players = [0, 1].map(() => ({ buttons: 0, yaw: 0, pitch: 0, session: new Session({ url: `ws://127.0.0.1:${server.port}`, lag: 40, jitter: 10 }) }));
  const [a, b] = players as [(typeof players)[0], (typeof players)[0]];
  const timers = players.map((p) => setInterval(() => p.session.step(p.buttons, p.yaw, p.pitch), 1000 / TUNING.net.stepsPerSecond));
  try {
    a.session.join();
    await until(() => a.session.status === 'playing' && a.session.self(1));
    b.session.join(a.session.crew);
    await until(() => b.session.status === 'playing' && b.session.self(1));
    const { world } = server.crews.get(a.session.crew)!;
    Object.assign(world, { leaking: false, prowling: false });
    const press = async (p: typeof a) => {
      p.buttons = BUTTON.use;
      await sleep(250);
      p.buttons = 0;
      await sleep(250);
    };
    const { notes, plank } = SUB.dock;
    assert.ok(a.session.self(1)!.x > ASHORE, 'everyone starts ashore');
    Object.assign(world.players.get(a.session.id)!, { x: notes[2]!.x, y: 0, z: notes[2]!.z + 1 });
    a.pitch = Math.atan2(notes[2]!.y - eyeHeight(false), 1);
    await press(a);
    await until(() => b.session.latest?.trip.job === 6);
    for (const p of [a, b]) {
      Object.assign(world.players.get(p.session.id)!, { x: plank.x, y: 1.2, z: plank.z - 1.3 });
      await press(p);
      await until(() => p.session.self(1)!.x < ASHORE);
    }
    await until(() => a.session.latest?.trip.phase === 'dive' && b.session.latest?.trip.phase === 'dive');

    // Straight to the wreck, with one of them out beside a kettle.
    Object.assign(world.craft, { x: 601, y: -144, z: 124, moored: false, running: false });
    const kettle = world.voyage.is.pieces[0]!;
    Object.assign(world.players.get(a.session.id)!, { x: kettle.x, y: kettle.y - WAIST + 0.5, z: kettle.z + 0.62, vx: 0, vy: 0, vz: 0, out: true, suit: 0 });
    await until(() => a.session.outside);
    await press(a);
    await until(() => b.session.latest!.trip.pieces[0]!.by.includes(a.session.id));
    await until(() => a.session.self(1)!.load === 1);
    a.buttons = BUTTON.jump;
    await sleep(1500);
    const seen = b.session.latest!.trip.pieces[0]!;
    const holder = b.session.others(performance.now()).find((p) => p.id === a.session.id)!;
    assert.ok(Math.hypot(seen.x - holder.x, seen.y - holder.y - WAIST, seen.z - holder.z) < 1.6, 'it goes where its goblin goes');
  } finally {
    timers.forEach(clearInterval);
    players.forEach((p) => p.session.leave());
    await server.close();
  }
});
