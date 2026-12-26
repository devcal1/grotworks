/**
 * Many whole dives at once by careful, careless, noisy and greedy crews, to see how hard the game is.
 * `npm run dives` or `npm run dives -- --each=10 --temper=greedy --size=2 --set=air.minutes=50,leaks.every=40/70 --list`
 * `--job=4` sends every crew on one of the jobs away from the wreck, numbered as in JOBS. `--owned` gives them everything that Mungo sells, and `--trained` every trade. `--meek` keeps them from ever using the tube or the jars against anything.
 */
import { availableParallelism } from 'node:os';
import { isMainThread, parentPort, Worker } from 'node:worker_threads';
import { TRADES } from '../src/sim/trades.ts';
import { TUNING } from '../src/tuning.ts';
import { type Outcome, play, type Temper, TEMPERS } from '../tests/tempers.ts';

/** `--set=leaks.fullRate=0.8,air.minutes=50` tries other numbers without touching tuning.ts. */
for (const [path, value] of (process.argv.find((a) => a.startsWith('--set='))?.slice(6).split(',') ?? []).map((s) => s.split('='))) {
  const keys = path!.split('.');
  const last = keys.pop()!;
  const place = keys.reduce((o: any, k) => o?.[k], TUNING);
  if (place?.[last] === undefined) throw new Error(`No ${path} in tuning.ts`);
  place[last] = Array.isArray(place[last]) ? value!.split('/').map(Number) : Number(value);
}

interface Task { temper: Temper; size: number; seed: number }

if (!isMainThread) {
  parentPort!.on('message', (t: Task) => parentPort!.postMessage(play(t.temper, t.size, t.seed, { deters: !process.argv.includes('--meek'), owned: process.argv.includes('--owned'), trained: process.argv.includes('--trained'), job: Number(process.argv.find((a) => a.startsWith('--job='))?.split('=')[1] ?? 0) })));
} else {
  const option = (name: string) => process.argv.find((a) => a.startsWith(`--${name}=`))?.split('=')[1];
  const each = Number(option('each') ?? 6);
  const tempers = option('temper')?.split(',') as Temper[] | undefined ?? [...TEMPERS];
  const sizes = option('size')?.split(',').map(Number) ?? [2, 3, 4];
  // Mixed sizes and tempers finish evenly across workers.
  const tasks: Task[] = Array.from({ length: each }, (_, i) => tempers.flatMap((temper) => sizes.map((size) => ({ temper, size, seed: i + 1 })))).flat();
  const total = tasks.length;
  const done: Outcome[] = [];
  const started = performance.now();
  // One core is left for the person at the computer.
  await Promise.all(Array.from({ length: Math.min(total, Math.max(1, availableParallelism() - 1)) }, () => new Promise<void>((resolve, reject) => {
    const worker = new Worker(new URL(import.meta.url), { argv: process.argv.slice(2) });
    const next = () => {
      const task = tasks.shift();
      if (task) worker.postMessage(task);
      else void worker.terminate().then(() => resolve());
    };
    worker.on('message', (o: Outcome) => { done.push(o); next(); });
    worker.on('error', reject);
    next();
  })));

  const mean = (list: number[]) => (list.length ? list.reduce((a, b) => a + b, 0) / list.length : 0);
  console.log(`${total} dives in ${((performance.now() - started) / 1000).toFixed(0)}s\n`);
  console.log('crew        home lost stuck paid | minutes   air  water | deaths rams visits mended | fires shorts dark | fitted broken left | packs cracked ticks pried | pieces brass | sent off | giant: reached held squeezed | most practice: ears pilot stoker carpenter sparks frogman');
  for (const temper of tempers) for (const size of sizes) {
    const set = done.filter((o) => o.temper === temper && o.size === size);
    const n = (k: 'minutes' | 'air' | 'wettest' | 'deaths' | 'rams' | 'visits' | 'mended' | 'pieces' | 'brass' | 'fires' | 'shorts' | 'dark' | 'fitted' | 'wrecked' | 'left' | 'packs' | 'cracked' | 'ticks' | 'pried' | 'deterred', wide: number, places = 1) => mean(set.map((o) => o[k])).toFixed(places).padStart(wide);
    const ends = (end: Outcome['end']) => String(set.filter((o) => o.end === end).length);
    console.log(`${temper.padEnd(9)}${size} ${ends('home').padStart(5)}${ends('lost').padStart(5)}${ends('stuck').padStart(6)}${String(set.filter((o) => o.paid).length).padStart(5)} |${n('minutes', 8)}${n('air', 6, 2)}${n('wettest', 7, 0)} |${n('deaths', 7)}${n('rams', 5)}${n('visits', 7)}${n('mended', 7)} |${n('fires', 6)}${n('shorts', 7)}${n('dark', 5, 0)} |${n('fitted', 7)}${n('wrecked', 7)}${n('left', 5)} |${n('packs', 6)}${n('cracked', 8)}${n('ticks', 6)}${n('pried', 6)} |${n('pieces', 7)}${n('brass', 6, 0)} |${n('deterred', 9)} |${(['reached', 'held', 'squeezed'] as const).map((k) => mean(set.map((o) => o.giant[k])).toFixed(1).padStart(8)).join('')} | ${TRADES.map((_, i) => mean(set.map((o) => o.practice[i]!)).toFixed(2)).join('  ')}`);
  }
  if (process.argv.includes('--list')) for (const o of done.sort((a, b) => a.temper.localeCompare(b.temper) || a.size - b.size || a.seed - b.seed)) console.log(JSON.stringify(o));
}
