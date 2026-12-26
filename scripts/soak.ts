/**
 * A simulated dive by a crew of four, seen through one of their eyes in a real Chrome window, to find what stutters,
 * what goes wrong and what piles up. It skips through the dive, stopping to look for some seconds at a time, and takes
 * about a minute. `--whole` plays every second of it, which takes as long as a dive does.
 * `npm run soak`, or `npm run soak -- --race`, `--raid`, `--shots=folder` for a picture of each look, `--size=3`, `--temper=greedy`, `--seed=2`, `--minutes=5` to stop after that much play, `--again=2` dives running, `--looks=10`,
 * `--from=4` to begin that many minutes in, `--slow=17` to list every picture that took longer than that, `--profile` for where the time goes, `--memory` for what has been kept by the end, `--webgl` for the fallback, and `--load` to time only the loading.
 */
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { startServer } from '../src/server/server.ts';
import type { Protocol } from 'puppeteer-core';
import type { World } from '../src/sim/world.ts';
import { crewOf, type Temper } from '../tests/tempers.ts';
import { Wreckers } from '../src/bots/wreckers.ts';
import { Fliers } from '../src/bots/fliers.ts';
import { openChrome } from './chrome.ts';

const option = (name: string) => process.argv.find((a) => a.startsWith(`--${name}=`))?.split('=')[1];
const flag = (name: string) => process.argv.includes(`--${name}`);
const [size, seed, minutes, again] = [Number(option('size') ?? 4), Number(option('seed') ?? 2), Number(option('minutes') ?? 40), Number(option('again') ?? 1)];
const whole = flag('whole');
/** Seconds of play in each line of the table, and seconds skipped before the next. */
const [LOOK, SKIP] = whole ? [60, 0] : [4, Number(option('skip') ?? 75)];
/** Longer than this between two pictures is seen as a stutter. */
const SLOW_MS = Number(option('slow') ?? 1000 / 30);

const root = fileURLToPath(new URL('..', import.meta.url));
const built = spawnSync(process.execPath, [join(root, 'node_modules/vite/bin/vite.js'), 'build', '--logLevel', 'warn', ...(flag('profile') || flag('memory') ? ['--minify', 'false'] : [])], { cwd: root, stdio: 'inherit' });
if (built.status !== 0) process.exit(1);

type Bots = { world: World; think(): Map<number, { buttons: number; yaw: number; pitch: number }> };
const muster = (n: number): Bots => (flag('raid') ? new Fliers(size, 'careful', seed + n) : flag('race') ? new Wreckers(size, seed + n, 150) : crewOf((option('temper') ?? 'careful') as Temper, size, seed + n));

/** Which functions the time went to, in milliseconds a frame: with whatever they call, and by themselves. */
function costs({ nodes, samples = [], timeDeltas = [] }: Protocol.Profiler.Profile, frames: number): void {
  const own = new Map<number, number>();
  samples.forEach((id, i) => own.set(id, (own.get(id) ?? 0) + timeDeltas[i]! / 1000 / frames));
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const [all, alone] = [new Map<string, number>(), new Map<string, number>()];
  const walk = (n: Protocol.Profiler.ProfileNode, above: Set<string>): number => {
    const { functionName, lineNumber } = n.callFrame;
    const key = `${functionName || '?'}:${lineNumber}`;
    const first = !above.has(key);
    if (first) above.add(key);
    const mine = own.get(n.id) ?? 0;
    const sum = (n.children ?? []).reduce((t, id) => t + walk(byId.get(id)!, above), mine);
    alone.set(key, (alone.get(key) ?? 0) + mine);
    if (first) {
      above.delete(key);
      all.set(key, (all.get(key) ?? 0) + sum);
    }
    return sum;
  };
  walk(nodes[0]!, new Set());
  for (const [what, list] of [['in all', all], ['alone', alone]] as const) console.log(`  ${what}: ${[...list].sort((a, b) => b[1] - a[1]).slice(0, 45).map(([k, ms]) => `${ms.toFixed(2)} ${k}`).join(' | ')}`);
}

/** What one stutter was spent on: the busiest functions between two moments, in milliseconds, with what they call. */
function during({ nodes, startTime, samples = [], timeDeltas = [] }: Protocol.Profiler.Profile, from: number, to: number): string {
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const above = new Map(nodes.flatMap((n) => (n.children ?? []).map((id) => [id, n.id] as const)));
  const sums = new Map<string, number>();
  let at = startTime / 1000;
  samples.forEach((id, i) => {
    const ms = timeDeltas[i]! / 1000;
    at += ms;
    if (at < from || at > to) return;
    const names = new Set<string>();
    for (let n: number | undefined = id; n !== undefined; n = above.get(n)) names.add(`${byId.get(n)!.callFrame.functionName || '?'}:${byId.get(n)!.callFrame.lineNumber}`);
    for (const name of names) sums.set(name, (sums.get(name) ?? 0) + ms);
  });
  return [...sums].sort((a, b) => b[1] - a[1]).slice(0, 30).map(([k, ms]) => `${ms.toFixed(0)} ${k}`).join(' | ');
}

const server = await startServer({ port: 0 });
/** What was made while sampling and is still there, by where it was made. */
function keeps(head: Protocol.HeapProfiler.SamplingHeapProfileNode): void {
  const kept: [size: number, where: string][] = [];
  const walk = (n: Protocol.HeapProfiler.SamplingHeapProfileNode, path: string[]): void => {
    const here = [...path, `${n.callFrame.functionName || '?'}:${n.callFrame.lineNumber}`];
    if (n.selfSize) kept.push([n.selfSize, here.slice(-7).join(' > ')]);
    for (const c of n.children) walk(c, here);
  };
  walk(head, []);
  kept.sort((a, b) => b[0] - a[0]);
  console.log(`\nKept: ${(kept.reduce((sum, [size]) => sum + size, 0) / 1e6).toFixed(1)} MB`);
  for (const [size, where] of kept.slice(0, 25)) console.log(`${(size / 1000).toFixed(0).padStart(8)} KB  ${where}`);
}

const chrome = await openChrome();
let failed = false;
try {
  const page = (await chrome.pages())[0]!;
  const problems = new Map<string, number>();
  const trouble = (what: string) => problems.set(what, (problems.get(what) ?? 0) + 1);
  page.on('console', (m) => {
    if (m.type() === 'error' || m.type() === 'warn') trouble(m.text());
    else if (m.text().startsWith('Drawing')) console.log(m.text());
  });
  page.on('pageerror', (e) => trouble(String(e)));

  const address = `http://127.0.0.1:${server.port}/?debug${flag('webgl') ? '&webgl' : ''}`;
  for (const visit of flag('load') ? ['first visit', 'second visit'] : ['first visit']) {
    const started = performance.now();
    await page.goto(address);
    await page.waitForFunction('window.grotworks?.frames() > 2', { timeout: 60_000, polling: 20 });
    const seen = performance.now() - started;
    await page.waitForFunction('performance.getEntriesByName("all ready").length', { timeout: 60_000, polling: 20 });
    const marks = await page.evaluate('performance.getEntriesByType("measure").map((m) => `${m.name} ${Math.round(m.duration)}`).join(", ")') as string;
    console.log(`${visit}: drawing after ${(seen / 1000).toFixed(1)} s, everywhere ready after ${((performance.now() - started) / 1000).toFixed(1)} s${marks ? ` (ms: ${marks})` : ''}`);
  }

  if (!flag('load')) {
    await page.evaluate('document.getElementById("start").click()');
    await page.waitForFunction('window.grotworks.session.status === "playing"');
    const code = await page.evaluate('window.grotworks.session.crew') as string;
    const room = server.crews.get(code)! as unknown as { world: World };
    /** While skipping, nothing comes from the browser. */
    let skipping = false;
    const skip = async (world: World, seconds: number, over: () => unknown) => {
      skipping = true;
      for (let i = 0; i < seconds * 30 && !over(); i++) world.step();
      skipping = false;
      // The browser counts its own steps, and is behind.
      world.players.get(1)!.seq = 0;
      await afresh();
    };
    /** Put a new crew of bots in the room, with the browser looking out of the first of them. */
    const board = (n: number): Bots => {
      const bots = muster(n);
      const { world } = bots;
      const [step, sub, queue] = [world.step.bind(world), world.sub.bind(world), world.queueInput.bind(world)];
      let acts = bots.think();
      let seq = 0;
      world.queueInput = (id, input) => queue(id, { ...input, ...acts.get(id) });
      world.step = () => {
        acts = bots.think();
        seq++;
        for (const [id, act] of acts) if (id !== 1 || skipping) queue(id, { seq: id === 1 ? world.players.get(1)!.seq + 1 : seq, ...act });
        step();
      };
      // The browser needs to know what is pressed for it, to foresee where that takes it.
      world.sub = () => ({ ...sub(), bot: acts.get(1) });
      room.world = world;
      return bots;
    };
    await page.evaluate(`{
      const { controls, session, sound, view } = window.grotworks;
      document.getElementById('menu').style.display = 'none';
      sound.start();
      Object.defineProperty(controls, 'captured', { value: true });
      controls.take = () => {
        const bot = session.latest?.bot;
        if (!bot) return 0;
        Object.assign(controls, { yaw: bot.yaw, pitch: bot.pitch });
        return bot.buttons;
      };
      window.met = new WeakSet();
      window.took = [];
      window.slow = [];
      window.work = 0;
      window.last = 0;
      const draw = view.draw.bind(view);
      view.draw = (self, ...rest) => {
        const now = performance.now();
        const { last } = window;
        if (last) window.took.push(now - last);
        if (last && now - last > ${SLOW_MS}) window.slow.push({ began: last, took: Math.round(now - last), worked: Math.round(window.worked ?? 0), at: self && [self.x, self.y, self.z].map(Math.round).join(' '), out: !!self?.out, phase: session.latest?.trip.phase, just: view.beats.map((b) => b.what).join(' ') || undefined, new: window.fresh || undefined, dead: self?.dead ?? undefined });
        window.last = now;
        draw(self, ...rest);
        window.fresh = 0;
        for (const g of view.goblins.values()) if (!window.met.has(g)) { window.met.add(g); window.fresh++; }
        window.work += window.worked = performance.now() - now;
      };
    }`);
    /** The crew is some way off from where the browser last saw it. */
    const afresh = async () => {
      await page.evaluate('Object.assign(window.grotworks.session, { timing: [], snapshots: [], playback: null, body: null, before: null, pending: [] })');
      await sleep(900);
      await page.evaluate('window.took = []; window.slow = []; window.work = 0;');
    };
    const cdp = await page.createCDPSession();
    if (flag('profile')) {
      await cdp.send('Profiler.enable');
      await cdp.send('Profiler.setSamplingInterval', { interval: 500 });
    }
    const clock = async () => {
      await cdp.send('Performance.enable');
      const now = await page.evaluate('performance.now()') as number;
      return (await cdp.send('Performance.getMetrics')).metrics.find((m) => m.name === 'Timestamp')!.value * 1000 - now;
    };
    const all: number[] = [];
    const sizes: { heap: number; geometries: number; textures: number }[] = [];
    console.log('minute | frames/s  code ms   99%  worst ms  over 17 ms  over 33 | heap MB geometries textures | where');
    for (let n = 0; n < again; n++) {
      const { world } = board(n);
      const over = () => world.loss || world.trip.phase === 'home';
      await sleep(1500);
      await skip(world, Number(option('from') ?? 0) * 60, over);
      // `--eye=1,1.1,0,1.5` looks from one spot, and that way round, whatever the crew does.
      const eye = option('eye')?.split(',').map(Number);
      if (eye) await page.evaluate(`window.grotworks.view.still = { at: [${eye.slice(0, 3)}], yaw: ${eye[3] ?? 0}, pitch: 0 }`);
      for (let line = 1; !over() && line <= Number(option('looks') ?? Infinity) && world.tick < minutes * 1800; line++) {
        if (SKIP && line > 1) {
          await skip(world, SKIP, over);
        }
        // From the second look on, as the first fetches and makes things that are meant to stay.
        if (flag('memory') && line === 2) {
          await cdp.send('HeapProfiler.enable');
          await cdp.send('HeapProfiler.collectGarbage');
          await cdp.send('HeapProfiler.startSampling', { samplingInterval: 8192 });
        }
        if (flag('profile')) await cdp.send('Profiler.start');
        for (let s = 0; s < LOOK && !over(); s++) await sleep(1000);
        if (option('shots')) await page.screenshot({ path: join(option('shots')!, `${String(line).padStart(2, '0')}.png`) as `${string}.png` });
        const profile = flag('profile') ? (await cdp.send('Profiler.stop')).profile : null;
        const { took, slow, work, ...now } = await page.evaluate(`(() => {
          const { view, session } = window.grotworks;
          const { took, slow, work } = window;
          window.took = [];
          window.work = 0;
          window.slow = [];
          return { took, slow, work: work / took.length, heap: 0, geometries: view.renderer.info.memory.geometries, textures: view.renderer.info.memory.textures, status: session.status };
        })()`) as { took: number[]; slow: { began: number; worked: number }[]; work: number; heap: number; geometries: number; textures: number; status: string };
        for (const t of took) all.push(t);
        await cdp.send('HeapProfiler.collectGarbage');
        // Its types leave out the blocks of numbers, which are most of it.
        const { usedSize, backingStorageSize } = await cdp.send('Runtime.getHeapUsage') as { usedSize: number; backingStorageSize?: number };
        now.heap = (usedSize + (backingStorageSize ?? 0)) / 1e6;
        sizes.push(now);
        // Counting it all stops the game for a moment, which is not the game's doing.
        await page.evaluate('window.took = []; window.slow = []; window.work = 0; window.last = 0;');
        const sorted = [...took].sort((a, b) => a - b);
        const share = (ms: number) => took.filter((t) => t > ms).length;
        const me = world.players.get(1)!;
        console.log(`${(world.tick / 1800).toFixed(1).padStart(6)} | ${(took.length / (took.reduce((a, b) => a + b, 0) / 1000)).toFixed(0).padStart(8)}${work.toFixed(1).padStart(9)}${(sorted[Math.floor(sorted.length * 0.99)] ?? 0).toFixed(1).padStart(6)}${(sorted.at(-1) ?? 0).toFixed(0).padStart(10)}${String(share(17)).padStart(12)}${String(share(33.4)).padStart(9)} | ${now.heap.toFixed(0).padStart(7)}${String(now.geometries).padStart(11)}${String(now.textures).padStart(9)} | ${world.trip.phase}, ${me.dead ? 'dead' : me.out ? 'outside' : 'aboard'}, ${Math.round(-world.craft.y)} m, ${world.leaks.length} leaks, ${world.undersea.fires.all.length} fires, ${world.undersea.fires.smoke.filter((s) => s > 0.01).length} smoky, ${now.status}`);
        if (profile) {
          costs(profile, took.length);
          console.log(`  drawn: ${await page.evaluate('(() => { const { drawCalls, triangles } = window.grotworks.view.renderer.info.render; return `${drawCalls} calls, ${triangles} triangles`; })()')}`);
        }
        // The profile's clock is not the page's.
        const ahead = profile ? await clock() : 0;
        for (const { began, ...s } of slow.slice(0, profile ? 20 : 6)) {
          console.log(`         ${JSON.stringify(s)}`);
          if (profile) console.log(`           ${during(profile, began + ahead, began + ahead + s.worked)}`);
        }
      }
      const { result } = world.trip;
      console.log(world.loss ? `Lost: ${JSON.stringify(world.loss.deaths ?? '').slice(0, 200)}` : result ? `Home after ${(result.seconds / 60).toFixed(1)} minutes with ${result.stowed.length} pieces` : 'Stopped early');
      await sleep(4000);
    }
    if (flag('memory')) {
      await cdp.send('HeapProfiler.collectGarbage');
      keeps((await cdp.send('HeapProfiler.stopSampling')).profile.head);
    }
    const sorted = all.sort((a, b) => a - b);
    const mean = sorted.reduce((a, b) => a + b, 0) / sorted.length;
    const late = sorted.filter((t) => t > 17).length;
    console.log(`\n${(1000 / mean).toFixed(0)} frames a second over ${sorted.length} frames. ${((1 - late / sorted.length) * 100).toFixed(2)}% came within 17 ms, and the worst took ${sorted.at(-1)!.toFixed(0)}.`);
  }
  console.log(problems.size ? `Browser problems:\n${[...problems].map(([what, n]) => `${n} × ${what}`).join('\n')}` : 'No browser errors or warnings');
  failed = problems.size > 0;
} finally {
  await chrome.close();
  await server.close();
}
process.exit(failed ? 1 : 0);
