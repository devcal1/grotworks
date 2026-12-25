import { randomBytes, timingSafeEqual } from 'node:crypto';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer, type WebSocket } from 'ws';
import { isCode, makeCode, PROTOCOL, readClientMessage, type Refusal, SOCKET_PATH } from '../net/protocol.ts';
import { TUNING } from '../tuning.ts';
import { Crew, send } from './crew.ts';

const ROOT = fileURLToPath(new URL('../../', import.meta.url));
const DIST = join(ROOT, 'dist');
const HEARTBEAT_MS = 5000;

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.glb': 'model/gltf-binary',
  '.ogg': 'audio/ogg', '.mp3': 'audio/mpeg', '.wasm': 'application/wasm', '.woff2': 'font/woff2',
};

export interface RunningServer {
  port: number;
  /** Lets whoever has it change the tuning mid-dive. */
  hostKey: string;
  crews: Map<string, Crew>;
  close(): Promise<void>;
}

export interface ServerOptions {
  port: number;
  host?: string;
  dev?: boolean;
  /** False starts every crew already under way, for tests and pictures. */
  docked?: boolean;
  /** A folder to record every crew's dives in. */
  record?: string;
  /** A lasting key for the host's own link. Without one, each start makes its own. */
  hostKey?: string;
  /** Crews at once, so that strangers cannot wear out a public server. */
  mostCrews?: number;
}

export async function startServer(options: ServerOptions): Promise<RunningServer> {
  const hostKey = options.hostKey || randomBytes(9).toString('base64url');
  const crews = new Map<string, Crew>();
  let handle: (req: IncomingMessage, res: ServerResponse) => void = serveBuilt;
  const http = createServer((req, res) => handle(req, res));

  let closeVite = async () => {};
  if (options.dev) {
    const { createServer: createVite } = await import('vite');
    const vite = await createVite({
      root: ROOT, appType: 'spa', server: { middlewareMode: true, hmr: { server: http } },
    });
    handle = vite.middlewares;
    closeVite = () => vite.close();
  }

  const sockets = new WebSocketServer({ noServer: true, maxPayload: 8192 });
  http.on('upgrade', (req, socket, head) => {
    if (req.url?.split('?')[0] === SOCKET_PATH) {
      sockets.handleUpgrade(req, socket, head, (ws) => welcome(ws, crews, options, hostKey));
    } else if (!options.dev) {
      socket.destroy();
    }
  });

  const heartbeat = setInterval(() => {
    for (const ws of sockets.clients) {
      if (silent.has(ws)) ws.terminate();
      silent.add(ws);
      ws.ping();
    }
  }, HEARTBEAT_MS);

  // Fixed steps driven by real time, catching up after a hiccup but not after a long stall.
  const stepMs = 1000 / TUNING.net.stepsPerSecond;
  let next = performance.now();
  const loop = setInterval(() => {
    const now = performance.now();
    if (now - next > 500) next = now;
    for (; next <= now; next += stepMs) for (const crew of crews.values()) crew.step(now);
    for (const crew of crews.values()) if (crew.expired(now)) {
      crew.close();
      crews.delete(crew.code);
    }
  }, 5);

  await new Promise<void>((resolve, reject) => {
    http.once('error', reject);
    http.listen(options.port, options.host ?? '127.0.0.1', resolve);
  });

  return {
    port: (http.address() as { port: number }).port,
    hostKey,
    crews,
    async close() {
      clearInterval(loop);
      clearInterval(heartbeat);
      for (const crew of crews.values()) crew.close();
      for (const ws of sockets.clients) ws.terminate();
      await closeVite();
      http.closeAllConnections();
      await new Promise((resolve) => http.close(resolve));
    },
  };
}

/** Connections that have not answered since the last heartbeat. */
const silent = new WeakSet<WebSocket>();

const same = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

function welcome(ws: WebSocket, crews: Map<string, Crew>, { docked, record, mostCrews = Infinity }: ServerOptions, hostKey: string): void {
  let crew: Crew | undefined;
  let seat: Exclude<ReturnType<Crew['join']>, string> | undefined;

  ws.on('pong', () => silent.delete(ws));
  ws.on('error', () => ws.terminate());
  ws.on('close', () => {
    if (crew && seat) crew.drop(seat, ws, performance.now());
  });
  ws.on('message', (data) => {
    silent.delete(ws);
    const message = readClientMessage(String(data));
    if (!message) return;

    if (message.t === 'input') {
      if (crew && seat) for (const input of message.inputs) crew.world.queueInput(seat.playerId, input);
      return;
    }
    if (message.t === 'tune') {
      if (crew && seat && same(message.key, hostKey)) crew.world.dials = message.dials;
      return;
    }
    if (message.t === 'name') {
      if (crew && seat) crew.world.rename(seat.playerId, message.name);
      return;
    }
    if (message.t === 'guise') {
      if (crew && seat) crew.world.dress(seat.playerId, message.guise);
      return;
    }
    if (seat) return;
    if (message.v !== PROTOCOL) return refuse('version');

    if (message.crew === undefined) {
      if (crews.size >= mostCrews) return refuse('busy');
      let code = makeCode();
      while (crews.has(code)) code = makeCode();
      crew = new Crew(code, performance.now(), docked, record);
      crews.set(code, crew);
    } else {
      crew = crews.get(message.crew);
      // A returning crew outlives a server restart: the first one back reopens the room.
      if (!crew && message.token && isCode(message.crew)) {
        if (crews.size >= mostCrews) return refuse('busy');
        crew = new Crew(message.crew, performance.now(), docked, record);
        crews.set(message.crew, crew);
      }
      if (!crew) return refuse('no-crew');
    }
    const result = crew.join(ws, message);
    if (typeof result === 'string') return refuse(result);
    seat = result;
  });

  function refuse(why: Refusal) {
    send(ws, { t: 'refused', why });
    ws.close();
  }
}

/** The most squeezed copy of a file that a browser says it can read. See scripts/compress.ts. */
async function smallest(file: string, accepts: string): Promise<{ body: Buffer; encoding?: string }> {
  for (const [encoding, end] of [['br', '.br'], ['gzip', '.gz']] as const) {
    if (!new RegExp(`\\b${encoding}\\b(?!\\s*;\\s*q=0(\\.0*)?\\s*(,|$))`).test(accepts)) continue;
    try {
      return { body: await readFile(file + end), encoding };
    } catch { /* Not worth squeezing, or not squeezed yet. */ }
  }
  return { body: await readFile(file) };
}

async function serveBuilt(req: IncomingMessage, res: ServerResponse): Promise<void> {
  try {
    const path = decodeURIComponent((req.url ?? '/').split('?')[0]!);
    const file = normalize(join(DIST, path === '/' ? 'index.html' : path));
    if (!file.startsWith(DIST + sep)) throw new Error('outside dist');
    const { size, mtimeMs } = await stat(file);
    // Built code has a new name whenever it changes. Browsers keep the rest too, but ask first if it is still current.
    const forever = path.startsWith('/assets/');
    const etag = `W/"${size.toString(36)}-${Math.round(mtimeMs).toString(36)}"`;
    const headers = { etag, vary: 'accept-encoding', 'cache-control': forever ? 'public, max-age=31536000, immutable' : 'no-cache' };
    if (req.headers['if-none-match']?.includes(etag)) {
      res.writeHead(304, headers);
      res.end();
      return;
    }
    const { body, encoding } = await smallest(file, String(req.headers['accept-encoding'] ?? ''));
    res.writeHead(200, {
      ...headers, 'content-type': TYPES[extname(file)] ?? 'application/octet-stream', 'content-length': body.length,
      ...(encoding && { 'content-encoding': encoding }),
    });
    res.end(body);
  } catch {
    res.writeHead(404, { 'content-type': 'text/plain' });
    res.end('Not found. If this is the front page, run "npm run build" first.');
  }
}
