import { randomBytes, timingSafeEqual } from 'node:crypto';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer, type WebSocket } from 'ws';
import { isCode, makeCode, PROTOCOL, readClientMessage, type Refusal, SOCKET_PATH } from '../net/protocol.ts';
import { TUNING } from '../tuning.ts';
import { Crew, send } from './crew.ts';
import { Ledgers } from './ledgers.ts';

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
  /** A folder to keep every crew's brass and fittings in. Without one they are forgotten with the crew. */
  saves?: string;
  /** A lasting key for the host's own link. Without one, each start makes its own. */
  hostKey?: string;
  /** Crews at once, so that strangers cannot wear out a public server. */
  mostCrews?: number;
}

export async function startServer(options: ServerOptions): Promise<RunningServer> {
  const hostKey = options.hostKey || randomBytes(9).toString('base64url');
  const crews = new Map<string, Crew>();
  const ledgers = options.saves ? new Ledgers(options.saves) : undefined;
  const wrong = new Guesses();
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
      if (sockets.clients.size >= TUNING.net.mostConnections) return void socket.destroy();
      sockets.handleUpgrade(req, socket, head, (ws) => welcome(ws, { crews, ledgers, wrong }, options, hostKey, visitor(req)));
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

/**
 * Whose connection this is, as Cloudflare tells it; undefined for anyone who did not come through the tunnel.
 * One home has a whole /64 of IPv6 addresses, so only that half counts. Kept in memory only, never written down.
 */
export function visitor(req: Pick<IncomingMessage, 'headers'>): string | undefined {
  const address = req.headers['cf-connecting-ip'];
  if (typeof address !== 'string') return undefined;
  if (!address.includes(':')) return address;
  const [front = '', back] = address.toLowerCase().split('::');
  const groups = front ? front.split(':') : [];
  if (back !== undefined) {
    const tail = back ? back.split(':') : [];
    while (groups.length + tail.length < 8) groups.push('0');
    groups.push(...tail);
  }
  return groups.slice(0, 4).map((g) => g.replace(/^0+(?=.)/, '')).join(':');
}

/** How many wrong codes each visitor has tried of late, so that nobody finds other people's crews by trying them all. */
class Guesses {
  private readonly by = new Map<string, { many: number; at: number }>();

  private count(from: string): number {
    const g = this.by.get(from);
    return g ? Math.max(0, g.many - (performance.now() - g.at) / 1000 / TUNING.net.codeSeconds) : 0;
  }

  tooMany(from: string | undefined): boolean {
    return from !== undefined && this.count(from) > TUNING.net.wrongCodes - 1;
  }

  add(from: string | undefined): void {
    if (from === undefined) return;
    this.by.set(from, { many: this.count(from) + 1, at: performance.now() });
    // Forget whoever has been forgiven.
    if (this.by.size > 1000) for (const who of this.by.keys()) if (!this.count(who)) this.by.delete(who);
  }
}

interface House { crews: Map<string, Crew>; ledgers: Ledgers | undefined; wrong: Guesses }

function welcome(ws: WebSocket, { crews, ledgers, wrong }: House, { docked, record, mostCrews = Infinity }: ServerOptions, hostKey: string, from?: string): void {
  const { messagesPerSecond, messageBurst, helloSeconds } = TUNING.net;
  let crew: Crew | undefined;
  let seat: Exclude<ReturnType<Crew['join']>, string> | undefined;
  /** Messages this connection may still send at once. A browser catching up after a stall sends a lot together. */
  let allowance = messageBurst;
  let lastHeard = performance.now();
  const impatience = setTimeout(() => ws.terminate(), helloSeconds * 1000);

  /** Nobody may hold more than a third of the crews, so that one stranger cannot lock everyone else out. */
  const noRoom = () => crews.size >= mostCrews
    || (from !== undefined && [...crews.values()].filter((c) => c.opener === from).length >= Math.ceil(mostCrews / 3));

  ws.on('pong', () => silent.delete(ws));
  ws.on('error', () => ws.terminate());
  ws.on('close', () => {
    clearTimeout(impatience);
    if (crew && seat) crew.drop(seat, ws, performance.now());
  });
  ws.on('message', (data) => {
    silent.delete(ws);
    const now = performance.now();
    allowance = Math.min(messageBurst, allowance + (now - lastHeard) / 1000 * messagesPerSecond) - 1;
    lastHeard = now;
    if (allowance < 0) return ws.terminate();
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
    if (message.t === 'bot') {
      if (crew && seat) crew.bot(message.dismiss);
      return;
    }
    if (seat) return;
    if (message.v !== PROTOCOL) return refuse('version');

    if (message.crew === undefined) {
      if (noRoom()) return refuse('busy');
      let code = makeCode();
      while (crews.has(code) || ledgers?.has(code)) code = makeCode();
      crew = new Crew(code, performance.now(), { docked, record, opener: from, ledgers });
      crews.set(code, crew);
    } else {
      if (wrong.tooMany(from)) return refuse('guesses');
      crew = crews.get(message.crew);
      // A returning crew outlives a server restart, and one that has earned anything outlives everything: the first one back reopens the room.
      if (!crew && isCode(message.crew) && (message.token || ledgers?.has(message.crew))) {
        if (noRoom()) return refuse('busy');
        crew = new Crew(message.crew, performance.now(), { docked, record, opener: from, ledgers });
        crews.set(message.crew, crew);
      }
      if (!crew) {
        wrong.add(from);
        return refuse('no-crew');
      }
    }
    const result = crew.join(ws, message);
    if (typeof result === 'string') return refuse(result);
    seat = result;
    clearTimeout(impatience);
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
