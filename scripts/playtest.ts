/**
 * Everything a playtest needs: builds the game if it has changed, runs it, makes a temporary public link
 * through Cloudflare's `cloudflared`, and opens the host's page. `npm run playtest`, or the icon that
 * `npm run playtest -- --icon` adds to the app menu. Ctrl+C or closing the window ends it all. The link
 * is different every time. `--no-open` leaves the browser alone.
 */
import { type ChildProcess, spawn, spawnSync } from 'node:child_process';
import { resolve4, resolveNs, Resolver } from 'node:dns/promises';
import { existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { startServer } from '../src/server/server.ts';

const at = (path: string) => fileURLToPath(new URL(`../${path}`, import.meta.url));

if (process.argv.includes('--icon')) {
  const folder = join(homedir(), '.local/share/applications');
  mkdirSync(folder, { recursive: true });
  // The window stays if something went wrong, so that it can be read.
  const run = `cd '${at('')}' && npm run --silent playtest || { echo; echo 'Press Enter to close.'; read _; }`;
  writeFileSync(join(folder, 'grotworks-playtest.desktop'), `[Desktop Entry]
Type=Application
Name=Grotworks Playtest
Comment=Start the game and its public link. Close the window to stop.
Exec=sh -c "${run}"
Icon=applications-games
Terminal=true
Categories=Game;
`);
  console.log('"Grotworks Playtest" is in the app menu.');
  process.exit(0);
}

/** When anything in a file or folder last changed. */
function changed(path: string): number {
  const { mtimeMs } = statSync(path);
  return statSync(path).isDirectory() ? Math.max(mtimeMs, ...readdirSync(path).map((f) => changed(join(path, f)))) : mtimeMs;
}
const built = existsSync(at('dist/.built')) ? statSync(at('dist/.built')).mtimeMs : 0;
if (['src', 'public', 'index.html', 'package-lock.json', 'vite.config.ts', 'scripts/compress.ts'].some((p) => changed(at(p)) > built)) {
  console.log('Building the game. This can take a minute...');
  const { status } = spawnSync('npm', ['run', '--silent', 'build'], { cwd: at(''), stdio: ['ignore', 'ignore', 'inherit'] });
  if (status !== 0) {
    console.error('The game could not be built.');
    process.exit(1);
  }
}

/** Unpacked in the home folder, or else wherever the system has it. */
function cloudflared(): string {
  const opt = join(homedir(), '.local/opt');
  const own = existsSync(opt) ? readdirSync(opt).filter((d) => d.startsWith('cloudflared-')).sort().at(-1) : undefined;
  return process.env.CLOUDFLARED ?? (own ? join(opt, own, 'cloudflared') : 'cloudflared');
}
const serve = (port: number) => startServer({ port, record: at('recordings'), saves: at('saves') });
// Any free port will do if the usual one is taken, since everyone comes through the link.
const { port, hostKey, close } = await serve(Number(process.env.PORT ?? 5173)).catch((e: NodeJS.ErrnoException) => {
  if (e.code !== 'EADDRINUSE') throw e;
  return serve(0);
});
let tunnel: ChildProcess | undefined;

let ending = false;
async function end(code: number): Promise<void> {
  if (ending) return;
  ending = true;
  // The link must be gone before this says it is.
  const gone = new Promise((resolve) => (tunnel?.pid && tunnel.exitCode === null ? tunnel.once('exit', resolve) : resolve(null)));
  tunnel?.kill();
  const stubborn = setTimeout(() => tunnel?.kill('SIGKILL'), 4000);
  await Promise.all([gone, close()]);
  clearTimeout(stubborn);
  process.exit(code);
}
process.on('SIGINT', () => void end(0));
process.on('SIGTERM', () => void end(0));
// The window was closed.
process.on('SIGHUP', () => void end(0));

let heard = '';
let shown = false;
console.log('Asking Cloudflare for a link...');
setTimeout(() => {
  if (!shown && !refusals) console.log('Still waiting. If there is nothing in another minute, press Ctrl+C and try again.');
}, 20_000).unref();
function listen(data: Buffer): void {
  if (shown) return;
  heard += data;
  const link = heard.match(/https:\/\/(?!api\.)[a-z0-9-]+\.trycloudflare\.com/)?.[0];
  if (!link) return;
  shown = true;
  void welcome(link);
}

const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Wait until the link's name exists. That takes a few seconds, and anyone who looks it up sooner is told
 * there is no such place, which their computer then remembers for minutes. So ask only Cloudflare's own
 * name servers, whose answers nothing here keeps.
 */
async function named(host: string): Promise<void> {
  try {
    const servers = await resolveNs(host.split('.').slice(-2).join('.'));
    const asker = new Resolver({ timeout: 2000, tries: 1 });
    asker.setServers((await Promise.all(servers.slice(0, 2).map((s) => resolve4(s)))).flat());
    for (let i = 0; i < 40 && !ending; i++) {
      if (await asker.resolve4(host).then(() => true, () => false)) return;
      await pause(500);
    }
  } catch {
    // Some networks allow no questions but their own. A wait is nearly as good.
    await pause(12_000);
  }
}

async function welcome(link: string): Promise<void> {
  await named(new URL(link).host);
  if (ending) return;
  const mine = `${link}/?host=${hostKey}`;
  console.log(`\nYour own page is opening. If it does not, this is it (keep it to yourself: it has the tuning panel):\n  ${mine}`);
  console.log('\nThen press "Start a crew" and "Copy invite link", and send that to everyone else.');
  console.log('To stop, press Ctrl+C or close this window.\n');
  if (process.argv.includes('--no-open')) return;
  const browser = spawn(process.env.BROWSER_COMMAND ?? 'xdg-open', [mine], { stdio: 'ignore', detached: true });
  browser.on('error', () => console.log('Open that link in Chrome.'));
  browser.unref();
}
/** Seconds between tries when Cloudflare says there have been too many. Asking more often only makes it longer. */
const WAITS = (process.env.LINK_WAITS ?? '60,120,300,600').split(',').map(Number);
let refusals = 0;

function connect(): void {
  heard = '';
  const child = spawn(cloudflared(), ['tunnel', '--no-autoupdate', '--grace-period', '1s', '--url', `http://127.0.0.1:${port}`], { stdio: ['ignore', 'pipe', 'pipe'] });
  tunnel = child;
  child.stdout.on('data', listen);
  child.stderr.on('data', listen);
  child.on('error', (e: NodeJS.ErrnoException) => {
    console.error(`The link could not be made: ${e.code === 'ENOENT' ? 'cloudflared is not installed.' : e.message}`);
    void end(1);
  });
  // Not until everything it said has been read.
  child.on('close', () => {
    if (ending) return;
    if (!shown && /\b429\b/.test(heard)) return refused();
    console.error(`The link has closed.${shown ? '' : `\n${heard}`}`);
    void end(1);
  });
}

function refused(): void {
  const wait = WAITS[Math.min(refusals, WAITS.length - 1)]!;
  if (!refusals++) {
    console.log('\nCloudflare is refusing new links for now, because too many were asked for from this connection. It passes.');
    console.log(`Leave this window open and it will keep trying. Meanwhile you can play alone on this computer:\n  http://localhost:${port}/?host=${hostKey}\n`);
  }
  const at = new Date(Date.now() + wait * 1000).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  console.log(`Trying again at ${at}.`);
  setTimeout(() => !ending && connect(), wait * 1000);
}

connect();
