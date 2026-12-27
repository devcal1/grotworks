/**
 * Pictures, films and speeds of the bomber's explosions, from the trial page.
 * Usage: node scripts/bang.ts <folder> [pictures|film|speed] [--webgl] [--only=name,name]
 */
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { createServer } from 'vite';
import type { Trial } from '../src/client/bombing.ts';
import { openChrome } from './chrome.ts';

/** What the page leaves out for this script. */
declare const trial: Trial;

const [folder = 'shots/bang', what = 'pictures'] = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const only = process.argv.find((a) => a.startsWith('--only='))?.slice(7).split(',');
const webgl = process.argv.includes('--webgl');
const out = resolve(folder);
mkdirSync(out, { recursive: true });

type At = [number, number, number];
interface Scene { at: At; to: At; wide?: number; scope?: boolean; clock?: number; /** What the hills say. */ marks?: number[]; bombs?: { x: number; z: number; at: number; seed: number }[] }
const T = 40;
/** The block the plain bomb is shown on. */
const [X, Z] = [260, -390];
const one = (age: number) => ({ clock: T + age, bombs: [{ x: X, z: Z, at: T, seed: 0.37 }] });
const HIGH: { at: At; to: At } = { at: [-1050, 1500, 300], to: [230, 420, -390] };
const SCOPE = { at: [X - 60, 1500, Z + 50] as At, to: [X, 0, Z] as At, wide: 26, scope: true };
const many = [[0, -420], [520, -250], [-420, -520], [-250, 260], [420, 380], [760, 120], [-720, -60], [100, -820]].map(([x, z], i) => ({ x: x!, z: z!, at: T + i * 0.5, seed: (i * 0.377) % 1 }));
const SCENES: Record<string, Scene> = {
  city: { ...HIGH, clock: T }, down: { at: [100, 1500, 100], to: [100, 0, 99], clock: T }, clouds: { at: [-1500, 1500, 1500], to: [2000, 1350, -900], clock: T },
  scope: { ...SCOPE, clock: T },
  country: { at: [-3600, 1500, 900], to: [-700, 100, 100], clock: T }, village: { at: [2900, 420, 700], to: [2300, 0, 100], clock: T },
  cards: { at: [100, 1500, 200], to: [380, 0, 1400], clock: T, marks: [8, 10, 7, 9, 3] }, hill: { at: [250, 330, 900], to: [414, 30, 1590], wide: 40, clock: T, marks: [8, 10, 7, 9, 3] },
  // From much lower than she ever flies, to see that what falls down does it properly.
  ...Object.fromEntries([0.25, 1, 3, 30].map((a) => [`near-${a}`, { at: [X - 330, 190, Z + 260], to: [X, 20, Z], wide: 50, scope: true, ...one(a) }])),
  ...Object.fromEntries([0.06, 0.5, 1.2, 2.5, 5, 10, 20, 40].map((a) => [`bang-${a}`, { ...HIGH, ...one(a) }])),
  ...Object.fromEntries([0.4, 1.5, 4, 12, 30].map((a) => [`scope-${a}`, { ...SCOPE, ...one(a) }])),
  ...Object.fromEntries([3, 9, 18].map((a) => [`eight-${a}`, { ...HIGH, clock: T + 3.5 + a, bombs: many }])),
};

const server = await createServer({ server: { port: 0, host: '127.0.0.1' }, logLevel: 'error' });
await server.listen();
const { port } = server.httpServer!.address() as { port: number };
const chrome = await openChrome();
// Never left hanging about, whatever goes wrong.
setTimeout(() => { console.log('gave up'); chrome.process()?.kill(); process.exit(1); }, what === 'film' ? 600_000 : 50_000).unref();
try {
  const [page] = await chrome.pages();
  page!.on('console', (m) => { if (['error', 'warn'].includes(m.type())) console.log(m.type(), m.text().slice(0, 1500)); });
  const broken = new Promise<never>((_, no) => page!.on('pageerror', (e) => no(e)));
  broken.catch(() => {});
  await page!.goto(`http://127.0.0.1:${port}/bombing.html?held${webgl ? '&webgl' : ''}`);
  await Promise.race([page!.waitForFunction('window.trial?.ready', { timeout: 25_000, polling: 100 }), broken]);
  const set = (s: Scene) => page!.evaluate((s) => {
    trial.over.mend();
    trial.still = s;
    trial.over.score = s.marks ? { at: (s.clock ?? 0) - 5, marks: s.marks } : null;
    for (const b of s.bombs ?? []) trial.bang(b);
  }, s);
  const shoot = async (clock: number) => {
    // Taken off the canvas in the same turn it is drawn, before the browser lets go of it.
    const url = await page!.evaluate(async (clock) => {
      trial.frame(clock);
      const c = document.createElement('canvas');
      const from = trial.renderer.domElement;
      [c.width, c.height] = [from.width, from.height];
      c.getContext('2d')!.drawImage(from, 0, 0);
      return c.toDataURL('image/jpeg', 0.93);
    }, clock);
    return Buffer.from(url.slice(url.indexOf(',') + 1), 'base64');
  };

  if (what === 'pictures') {
    for (const [name, s] of Object.entries(SCENES)) {
      if (only && !only.includes(name)) continue;
      await set(s);
      await shoot(s.clock!);
      writeFileSync(join(out, `${name}.jpg`), await shoot(s.clock!));
    }
  } else if (what === 'speed') {
    // As on a large screen.
    await page!.evaluate(() => { trial.renderer.setPixelRatio(1); trial.renderer.setSize(2560, 1440, false); trial.over.fit(); });
    for (const [name, s] of Object.entries(SCENES)) {
      if (only ? !only.includes(name) : !/^(city|clouds|bang-2.5|scope-1.5|eight-3|eight-9|eight-18)$/.test(name)) continue;
      await set(s);
      const ms = await page!.evaluate(async (clock) => {
        const times: number[] = [];
        // Reading a dot back waits until the card has really finished.
        const gl = (trial.renderer.backend as unknown as { gl?: WebGL2RenderingContext }).gl;
        const done = async () => {
          if (gl) gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
          else await trial.renderer.readRenderTargetPixelsAsync(trial.over['whole'], 0, 0, 1, 1);
        };
        for (let i = 0; i < 8; i++) trial.frame(clock);
        await done();
        for (let k = 0; k < 12; k++) {
          const from = performance.now();
          for (let i = 0; i < 6; i++) trial.frame(clock + k * 0.05 + i * 0.008);
          await done();
          times.push((performance.now() - from) / 6);
        }
        return times.sort((a, b) => a - b)[6]!;
      }, s.clock!);
      console.log(`${name.padEnd(12)} ${ms.toFixed(1)} ms, ${(1000 / ms).toFixed(0)} a second`);
    }
  } else {
    await page!.evaluate(() => { trial.renderer.setPixelRatio(1); trial.renderer.setSize(1920, 1080, false); trial.over.fit(); });
    const encode = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', '30', '-c:v', 'mjpeg', '-i', '-', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '20', join(out, 'silent.mp4')], { stdio: ['pipe', 'inherit', 'inherit'] });
    /** Each shot: how long, which bombs, and where the camera is at a share of the way through it. */
    const glide = (a: At, b: At, k: number) => a.map((v, i) => v + (b[i]! - v) * k) as At;
    const shots: { long: number; from: number; bombs: Scene['bombs']; see: (k: number) => Scene }[] = [
      { long: 17, from: T - 2.5, bombs: one(0).bombs, see: (k) => ({ at: glide([-1100, 1500, 330], [-820, 1500, 200], k), to: [HIGH.to[0], 420 + 160 * k, HIGH.to[2]] }) },
      { long: 9, from: T - 2, bombs: one(0).bombs, see: (k) => ({ ...SCOPE, at: [X - 90 + 60 * k, 1500, Z + 50] }) },
      { long: 14, from: T - 1, bombs: many, see: (k) => ({ at: glide([-1300, 1500, 300], [-1050, 1500, 60], k), to: [150, 380, -200] }) },
    ];
    for (const s of shots) {
      await set({ ...s.see(0), bombs: s.bombs });
      for (let f = 0; f < s.long * 30; f++) {
        const seen = s.see(f / (s.long * 30));
        await page!.evaluate((seen) => { trial.still = seen; }, seen);
        const picture = await shoot(s.from + f / 30);
        if (!encode.stdin.write(picture)) await new Promise((r) => encode.stdin.once('drain', r));
      }
    }
    encode.stdin.end();
    await new Promise((r) => encode.on('close', r));
    // The sound for it, worked out by the same code the page plays.
    const wav = await page!.evaluate(async (bangs, long) => {
      const { sound } = await import(/* @vite-ignore */ '/src/client/boom.ts' as string) as typeof import('../src/client/boom.ts');
      const c = new OfflineAudioContext(1, 48000 * long, 48000);
      const quiet = c.createGain();
      quiet.gain.value = 0.42;
      quiet.connect(c.destination);
      for (const [at, far] of bangs) sound(c, quiet, at!, far!);
      const d = (await c.startRendering()).getChannelData(0);
      const n = new Int16Array(d.length);
      for (let i = 0; i < d.length; i++) n[i] = Math.max(-1, Math.min(1, d[i]!)) * 32767;
      let s = '';
      const bytes = new Uint8Array(n.buffer);
      for (let i = 0; i < bytes.length; i += 30000) s += String.fromCharCode(...bytes.subarray(i, i + 30000));
      return btoa(s);
    }, [[2.5, 2050], [19, 1500], ...many.map((b) => [26 + 1 + b.at - T, Math.hypot(b.x + 1200, 1500, b.z - 200)])], 40);
    writeFileSync(join(out, 'sound.raw'), Buffer.from(wav, 'base64'));
    await new Promise((r) => spawn('ffmpeg', ['-y', '-loglevel', 'error', '-i', join(out, 'silent.mp4'), '-f', 's16le', '-ar', '48000', '-ac', '1', '-i', join(out, 'sound.raw'), '-c:v', 'copy', '-c:a', 'aac', '-b:a', '160k', '-shortest', join(out, 'bang.mp4')], { stdio: 'inherit' }).on('close', r));
  }
} finally {
  await chrome.close();
  await server.close();
}
