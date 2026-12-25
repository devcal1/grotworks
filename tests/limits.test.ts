/** What a public server does about visitors who misbehave. */
import assert from 'node:assert/strict';
import { after, before, test } from 'node:test';
import { once } from 'node:events';
import { WebSocket } from 'ws';
import { PROTOCOL, SOCKET_PATH, type ServerMessage } from '../src/net/protocol.ts';
import { type RunningServer, startServer, visitor } from '../src/server/server.ts';
import { TUNING } from '../src/tuning.ts';

let server: RunningServer;
before(async () => { server = await startServer({ port: 0, mostCrews: 6 }); });
after(() => server.close());

async function connect(from?: string): Promise<WebSocket> {
  const ws = new WebSocket(`ws://127.0.0.1:${server.port}${SOCKET_PATH}`, { headers: from ? { 'cf-connecting-ip': from } : {} });
  await once(ws, 'open');
  return ws;
}

/** Opens a crew, and gives the server's answer. */
async function open(from?: string): Promise<string> {
  const ws = await connect(from);
  ws.send(JSON.stringify({ t: 'hello', v: PROTOCOL }));
  const [data] = await once(ws, 'message');
  const answer = JSON.parse(String(data)) as ServerMessage;
  return answer.t === 'refused' ? answer.why : answer.t;
}

test('one visitor cannot take every crew', async () => {
  assert.deepEqual([await open('203.0.113.5'), await open('203.0.113.5'), await open('203.0.113.5')], ['welcome', 'welcome', 'busy']);
  assert.equal(await open('203.0.113.6'), 'welcome');
  // Without Cloudflare's word nobody can be told apart, so only the whole server's limit holds.
  assert.deepEqual([await open(), await open(), await open(), await open()], ['welcome', 'welcome', 'welcome', 'busy']);
});

test('one home is one visitor, whichever of its addresses it uses', () => {
  const from = (address: string) => visitor({ headers: { 'cf-connecting-ip': address } });
  assert.equal(from('2001:db8:0:7::1'), from('2001:0DB8:0:7:aaaa:bbbb:cccc:dddd'));
  assert.equal(from('2001:db8::1'), from('2001:db8:0:0:9::'));
  assert.notEqual(from('2001:db8:0:7::1'), from('2001:db8:0:8::1'));
  assert.equal(visitor({ headers: {} }), undefined);
});

test('a flood is cut off, but a burst after a stall is not', async () => {
  const { messageBurst, messagesPerSecond } = TUNING.net;
  const ws = await connect();
  for (let i = 0; i < messageBurst * 0.9; i++) ws.send('{}');
  ws.ping();
  await once(ws, 'pong');
  assert.equal(ws.readyState, WebSocket.OPEN);
  const closed = once(ws, 'close');
  ws.on('error', () => {});
  for (let i = 0; i < messageBurst + messagesPerSecond * 10; i++) ws.send('{}');
  await closed;
});

test('a connection that never says who it is gets dropped', async () => {
  const was = TUNING.net.helloSeconds;
  TUNING.net.helloSeconds = 0.1;
  try {
    await once(await connect(), 'close');
  } finally {
    TUNING.net.helloSeconds = was;
  }
});
