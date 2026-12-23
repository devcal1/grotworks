/**
 * Runs the built game with a temporary public link, through Cloudflare's `cloudflared`, which must be
 * installed. `npm run playtest`. Ctrl+C ends both. The link is different every time.
 */
import { spawn } from 'node:child_process';
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { startServer } from '../src/server/server.ts';

const at = (path: string) => fileURLToPath(new URL(`../${path}`, import.meta.url));
if (!existsSync(at('dist/index.html'))) {
  console.error('Run "npm run build" first.');
  process.exit(1);
}
const { port, hostKey, close } = await startServer({ port: Number(process.env.PORT ?? 5173), record: at('recordings') });
const tunnel = spawn(process.env.CLOUDFLARED ?? 'cloudflared', ['tunnel', '--no-autoupdate', '--url', `http://127.0.0.1:${port}`], { stdio: ['ignore', 'pipe', 'pipe'] });

let ending = false;
async function end(code: number): Promise<void> {
  if (ending) return;
  ending = true;
  tunnel.kill();
  await close();
  process.exit(code);
}
process.on('SIGINT', () => void end(0));
process.on('SIGTERM', () => void end(0));

let heard = '';
let shown = false;
function listen(data: Buffer): void {
  if (shown) return;
  heard += data;
  const link = heard.match(/https:\/\/(?!api\.)[a-z0-9-]+\.trycloudflare\.com/)?.[0];
  if (!link) return;
  shown = true;
  console.log(`\nOpen this yourself (keep it to yourself: it has the tuning panel):\n  ${link}/?host=${hostKey}`);
  console.log('\nThen press "Start a crew" and "Copy invite link", and send that to everyone else.');
  console.log('It can take half a minute before the link answers. Ctrl+C here ends the session.\n');
}
tunnel.stdout.on('data', listen);
tunnel.stderr.on('data', listen);
tunnel.on('error', (e) => {
  console.error(`The link could not be made: ${(e as NodeJS.ErrnoException).code === 'ENOENT' ? 'cloudflared is not installed.' : e.message}`);
  void end(1);
});
tunnel.on('exit', () => {
  if (ending) return;
  console.error(`The link has closed.${shown ? '' : `\n${heard}`}`);
  void end(1);
});
