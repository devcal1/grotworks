/** Two real connections taking the race: both must agree on the vessel, the boarding, and where they stand on her deck. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { Session } from '../src/client/session.ts';
import { startServer } from '../src/server/server.ts';
import { BERTHS, GANGWAY } from '../src/sim/dock.ts';
import { ASHORE } from '../src/sim/hull.ts';
import { vesselOf } from '../src/sim/levels.ts';
import { BUTTON, eyeHeight } from '../src/sim/movement.ts';
import { seaAt } from '../src/sim/ocean.ts';
import type { Ship } from '../src/sim/race.ts';
import { DECKS, SHIP } from '../src/sim/ship.ts';
import { TUNING } from '../src/tuning.ts';

async function until(ready: () => unknown, ms = 8000): Promise<void> {
  const end = performance.now() + ms;
  while (!ready()) {
    assert.ok(performance.now() < end, `timed out waiting for ${ready}`);
    await sleep(10);
  }
}

test('two players take the race, board the ship, walk her deck, and are cleared off when the sub is chosen', async () => {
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
    const press = async (p: typeof a) => {
      p.buttons = BUTTON.use;
      await sleep(250);
      p.buttons = 0;
      await sleep(250);
    };
    const take = async (p: typeof a, note: { x: number; y: number; z: number }) => {
      Object.assign(world.players.get(p.session.id)!, { x: note.x, y: 0, z: note.z + 1 });
      Object.assign(p, { yaw: 0, pitch: Math.atan2(note.y - eyeHeight(false), 1) });
      await press(p);
    };
    const { plank } = BERTHS.race;
    const goAboard = async (p: typeof a) => {
      Object.assign(world.players.get(p.session.id)!, { x: plank.x, y: GANGWAY, z: plank.z - 0.9 });
      Object.assign(p, { yaw: Math.PI, pitch: -0.4 });
      await press(p);
      await until(() => p.session.self(1)!.x < ASHORE);
    };

    await take(a, BERTHS.race.notes[0]!);
    for (const p of [a, b]) await until(() => p.session.latest?.trip.mission === 'race' && p.session.latest.ship);
    assert.equal(b.session.latest!.levels.length, SHIP.rooms.length);
    assert.equal(b.session.latest!.loose.length, SHIP.loose.length);
    await goAboard(a);

    // The other changes everybody's mind.
    await take(b, BERTHS.dive.notes[0]!);
    await until(() => a.session.self(1)!.x > ASHORE && a.session.latest?.trip.mission === 'dive');
    assert.equal(vesselOf(a.session.latest!).kind, 'sub');

    await take(b, BERTHS.race.notes[0]!);
    await until(() => a.session.latest?.trip.mission === 'race');
    await goAboard(a);
    await goAboard(b);
    await until(() => a.session.latest?.trip.phase === 'dive' && b.session.latest?.trip.phase === 'dive', 25_000);

    // Along the deck, predicted by one, seen by the other, and the server agreeing with both.
    Object.assign(world.players.get(a.session.id)!, { x: -3, y: DECKS.top, z: -1.4 });
    await sleep(400);
    a.session.worstCorrection = 0;
    Object.assign(a, { yaw: -Math.PI / 2, pitch: 0, buttons: BUTTON.forward });
    await sleep(900);
    a.buttons = 0;
    await sleep(500);
    const [mine, seen, real] = [a.session.self(1)!, b.session.others(performance.now())[0]!, world.players.get(a.session.id)!];
    assert.ok(real.x > -1.5, 'it walked');
    for (const p of [mine, seen]) assert.ok(Math.hypot(p.x - real.x, p.y - real.y, p.z - real.z) < 0.05, 'everyone agrees where');
    assert.ok(a.session.worstCorrection < 0.02, `prediction was off by ${a.session.worstCorrection}`);

    // The same again in the worst of a storm, with the deck tipping under them.
    Object.assign(world.racing, { weather: 1, breaking: false });
    await sleep(1500);
    a.session.worstCorrection = 0;
    a.buttons = BUTTON.forward;
    for (let i = 0; i < 40; i++) {
      a.yaw = Math.floor(i / 10) * 1.6;
      await sleep(75);
      const now = performance.now();
      const [one, two] = [a, b].map((p) => p.session.scene(now)!.sub.ship!) as [Ship, Ship];
      assert.equal(one.storm, 1);
      for (const [x, z] of [[14, 0], [0, -9], [-20, 6]] as const) {
        const [mine, theirs] = [one, two].map((s) => seaAt(s.x + x, s.z + z, s.clock, s.storm) - s.y) as [number, number];
        assert.ok(Math.abs(mine - theirs) < 0.25, `the same wave stands ${(mine - theirs).toFixed(2)} higher for one of them`);
      }
      assert.ok(Math.abs(one.pitch - two.pitch) < 0.04 && Math.abs(one.roll - two.roll) < 0.04, 'and she leans the same');
    }
    a.buttons = 0;
    assert.ok(a.session.worstCorrection < 0.06, `in a storm, prediction was off by ${a.session.worstCorrection}`);

    // Overboard, paddling: both see the same goblin in the same place, and in the water.
    Object.assign(world.players.get(a.session.id)!, { adrift: true, x: 2, z: 7, vx: 0, vz: 0 });
    a.buttons = BUTTON.forward;
    await sleep(900);
    a.buttons = 0;
    await sleep(300);
    const [swimmer, watched, truly] = [a.session.self(1)!, b.session.others(performance.now())[0]!, world.players.get(a.session.id)!];
    assert.ok(swimmer.adrift && watched.adrift && truly.adrift);
    assert.ok(Math.hypot(swimmer.x - truly.x, swimmer.z - truly.z) < 0.3 && Math.hypot(watched.x - truly.x, watched.z - truly.z) < 0.4, 'everyone agrees where it is');
  } finally {
    timers.forEach(clearInterval);
    for (const { session } of players) session.leave();
    await server.close();
  }
});
