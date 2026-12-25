/** Choosing what a goblin looks like: only what is on the lists, never two of a skin, and everyone sees it. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { Session } from '../src/client/session.ts';
import { readClientMessage } from '../src/net/protocol.ts';
import { startServer } from '../src/server/server.ts';
import { apart, changed, CLASSIC, cleanGuise, PARTS, SKIN_PART, SKINS } from '../src/sim/guise.ts';
import { TUNING } from '../src/tuning.ts';

test('only a whole guise from the lists is let in', () => {
  for (const g of CLASSIC) assert.deepEqual(cleanGuise(g), g);
  const most = PARTS.map(({ list }) => list.length - 1);
  assert.deepEqual(cleanGuise(most), most);
  for (const bad of [null, 'x', {}, [], [0, 0, 0], [...most, 0], most.map((n) => n + 1), most.map(() => -1), most.map(() => 0.5), most.map(() => '0'), most.map(() => NaN)]) assert.equal(cleanGuise(bad), undefined);
  assert.equal(readClientMessage(JSON.stringify({ t: 'guise', guise: [99] })), null);
  assert.deepEqual(readClientMessage(JSON.stringify({ t: 'guise', guise: most })), { t: 'guise', guise: most });
});

test('the choices go round, and pass over skins that are taken', () => {
  const others = [CLASSIC[1]!, CLASSIC[2]!];
  assert.equal(changed(CLASSIC[0]!, SKIN_PART, 1, others)[SKIN_PART], 3);
  assert.equal(changed(CLASSIC[0]!, SKIN_PART, -1, others)[SKIN_PART], SKINS.length - 1);
  assert.equal(changed(CLASSIC[0]!, 0, -1, others)[0], PARTS[0].list.length - 1, 'anything else may match');
  assert.ok(SKINS.length > TUNING.crew.max, 'there is always a skin to spare');
  assert.equal(apart(CLASSIC[1]!, others)[SKIN_PART], 3);
  assert.deepEqual(CLASSIC[1], [1, 1, 0, 1, 1, 1, 1], 'and nothing it was given is changed');
});

test('a crew sees what each has chosen, on joining and after', async () => {
  const server = await startServer({ port: 0 });
  const sessions = [0, 1].map(() => new Session({ url: `ws://127.0.0.1:${server.port}` }));
  const [a, b] = sessions as [Session, Session];
  const timers = sessions.map((s) => setInterval(() => s.step(0, 0, 0), 1000 / TUNING.net.stepsPerSecond));
  const until = async (ready: () => unknown) => {
    const end = performance.now() + 5000;
    while (!ready()) {
      assert.ok(performance.now() < end, `timed out waiting for ${ready}`);
      await sleep(10);
    }
  };
  const seen = (by: Session, id: number) => by.others(performance.now()).find((p) => p.id === id)?.guise;
  const same = (x: unknown, y: unknown) => JSON.stringify(x) === JSON.stringify(y);
  try {
    a.guise = [3, 5, 1, 7, 2, 4, 6];
    a.join();
    await until(() => a.status === 'playing' && a.self(1));
    assert.deepEqual(a.self(1)!.guise, a.guise);
    // The second wants the same skin, and is found the next.
    b.guise = [0, 5, 0, 0, 0, 0, 0];
    b.join(a.crew);
    await until(() => b.status === 'playing' && seen(a, b.id));
    assert.deepEqual(seen(a, b.id), [0, 6, 0, 0, 0, 0, 0]);
    assert.deepEqual(seen(b, a.id), a.guise);
    b.dress([2, 1, 4, 6, 3, 3, 3]);
    await until(() => same(seen(a, b.id), [2, 1, 4, 6, 3, 3, 3]) && same(b.self(1)!.guise, [2, 1, 4, 6, 3, 3, 3]));
  } finally {
    for (const t of timers) clearInterval(t);
    for (const s of sessions) s.leave();
    await server.close();
  }
});
