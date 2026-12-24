/** What players call themselves, and who may see it. */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { called, inSight } from '../src/client/names.ts';
import { Session } from '../src/client/session.ts';
import { cleanName, NAME_LENGTH, readClientMessage } from '../src/net/protocol.ts';
import { startServer } from '../src/server/server.ts';
import { launch } from '../src/sim/craft.ts';
import { SUB } from '../src/sim/level.ts';

test('names are made fit to show', () => {
  assert.equal(cleanName('  Captain   Grot \n'), 'Captain Grot');
  assert.equal(cleanName('Zoë 🐟'), 'Zoë 🐟');
  assert.equal(cleanName('a\u202Eb\u200Bc\u0007'), 'abc', 'nothing invisible, and nothing that turns text round');
  assert.equal([...cleanName('🐟'.repeat(40))].length, NAME_LENGTH);
  assert.ok(cleanName(`o${'\u0335'.repeat(60)}`).length <= 3, 'no towers of accents');
  assert.equal(cleanName(' \u200B '), '');
  assert.equal(readClientMessage(JSON.stringify({ t: 'name', name: 7 })), null);
  assert.equal(called({ look: 1, name: '' }), 'The teal one');
});

test('the crew sees a name at once, sees it change, and still has it after a lost connection', async () => {
  const server = await startServer({ port: 0, docked: false });
  const make = (name: string) => {
    const session = new Session({ url: `ws://127.0.0.1:${server.port}` });
    session.rename(name);
    return session;
  };
  const [a, b] = [make('Grizelda'), make('')];
  const until = async (ready: () => unknown) => {
    for (const end = performance.now() + 5000; !ready();) {
      assert.ok(performance.now() < end, 'took too long');
      await sleep(5);
    }
  };
  try {
    a.join();
    await until(() => a.status === 'playing');
    b.join(a.crew);
    await until(() => b.status === 'playing');
    const seen = () => b.scene(performance.now())?.others.find((p) => p.id === a.id)?.name;
    await until(() => seen() === 'Grizelda');
    a.rename('Bilge');
    await until(() => seen() === 'Bilge' && a.self(1)?.name === 'Bilge');
    a.breakConnection();
    await until(() => a.status === 'reconnecting');
    a.rename('Bosun');
    await until(() => a.status === 'playing' && seen() === 'Bosun');
  } finally {
    a.leave();
    b.leave();
    await server.close();
  }
});

test('a name shows only where its goblin can be seen', () => {
  const craft = launch();
  const open = SUB.hatches.map(() => true);
  const [helm, hold, loft] = [{ x: 5.6, y: 1.1, z: 0.1 }, { x: 1.8, y: 1.1, z: 0.1 }, { x: 1.8, y: 3.6, z: 0.9 }];
  assert.ok(inSight(SUB, { open, craft }, helm, hold, false), 'through an open doorway');
  assert.ok(!inSight(SUB, { open: open.map((_, i) => i > 0), craft }, helm, hold, false), 'not through a shut hatch');
  assert.ok(!inSight(SUB, { open, craft }, helm, { ...hold, z: 2.4 }, false), 'nor a wall');
  assert.ok(!inSight(SUB, { open, craft }, { ...hold, z: 0.9 }, loft, false), 'nor a deck');
  assert.ok(inSight(SUB, { open, craft }, { x: 0, y: -5, z: 2 }, { x: 4, y: -5, z: 2 }, true), 'under the sub');
  assert.ok(!inSight(SUB, { open, craft }, { x: 0, y: 1, z: 7 }, { x: 0, y: 1, z: -7 }, true), 'not through it');
});
