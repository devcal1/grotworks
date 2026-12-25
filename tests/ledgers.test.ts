/** A crew's code is its save: what it earns is there again after the server has been stopped. */
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { once } from 'node:events';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { WebSocket } from 'ws';
import { makeCode, PROTOCOL, SOCKET_PATH, type ServerMessage } from '../src/net/protocol.ts';
import { type RunningServer, startServer } from '../src/server/server.ts';
import { TUNING } from '../src/tuning.ts';

const saves = mkdtempSync(join(tmpdir(), 'grotworks-crews-'));
after(() => rmSync(saves, { recursive: true, force: true }));

/** Say hello, and give the first answer. */
async function hello(server: RunningServer, crew?: string, from?: string) {
  const ws = new WebSocket(`ws://127.0.0.1:${server.port}${SOCKET_PATH}`, { headers: from ? { 'cf-connecting-ip': from } : {} });
  await once(ws, 'open');
  ws.send(JSON.stringify({ t: 'hello', v: PROTOCOL, ...(crew ? { crew } : {}) }));
  const [data] = await once(ws, 'message');
  const answer = JSON.parse(String(data)) as ServerMessage;
  return answer.t === 'refused' ? answer.why : answer.t === 'welcome' ? answer.crew : answer.t;
}
async function during<T>(play: (server: RunningServer) => Promise<T>): Promise<T> {
  const server = await startServer({ port: 0, saves });
  try {
    return await play(server);
  } finally {
    await server.close();
  }
}

test('brass and fittings outlast the server, for anyone with the code', async () => {
  const code = await during(async (server) => {
    const code = await hello(server);
    assert.deepEqual(readdirSync(saves), [], 'a crew that has earned nothing is not kept');
    const { trip } = server.crews.get(code)!.world;
    Object.assign(trip, { bank: 77, trips: 3, owned: ['rope'] });
    for (let i = 0; i < 40 && !existsSync(join(saves, `${code}.json`)); i++) await sleep(50);
    return code;
  });
  await during(async (server) => {
    assert.equal(await hello(server, code), code);
    const { bank, trips, owned } = server.crews.get(code)!.world.trip;
    assert.deepEqual({ bank, trips, owned }, { bank: 77, trips: 3, owned: ['rope'] });
  });
});

test('a code nobody has is refused, and trying many of them is stopped', () => during(async (server) => {
  const from = '203.0.113.9';
  for (let i = 0; i < TUNING.net.wrongCodes; i++) assert.equal(await hello(server, makeCode(), from), 'no-crew');
  assert.equal(await hello(server, makeCode(), from), 'guesses');
  // It is that visitor who is stopped, and nobody else.
  assert.equal(await hello(server, makeCode(), '203.0.113.10'), 'no-crew');
}));

test('a ledger that cannot be read is put aside, and the crew starts again', () => during(async (server) => {
  const code = makeCode();
  writeFileSync(join(saves, `${code}.json`), '{"bank": 5');
  assert.equal(await hello(server, code), code);
  assert.equal(server.crews.get(code)!.world.trip.bank, 0);
  assert.ok(existsSync(join(saves, `${code}.json.bad`)));
}));
