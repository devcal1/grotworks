/**
 * Many simulated flights, side by side, as a table: crews who look after her, careless ones, and crews who only get her up and steer.
 * `--each=8` flights for each crew size, `--stay=700` seconds before they turn for home, `--size=3` for one size,
 * `--passes=2` over the city, `--job=3` for one of RAIDS or `--job=-1` for each in turn, `--habit=careful` for one sort of crew, `--guns=no` for crews who never man a turret, `--list` for every flight, and `--set=raid.hole.pace=0.3` to try other numbers.
 */
import { availableParallelism } from 'node:os';
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';
import { RAIDS } from '../src/sim/raids.ts';
import { TUNING } from '../src/tuning.ts';

interface Job { size: number; seed: number; habit: 'careful' | 'careless' | 'steerers'; stay: number; passes: number; armed: boolean; job: number }
interface Outcome extends Job { seconds: number; how: string; dead: string; fell: number; saved: number; gone: number; mended: number; bricks: number; boards: number; walking: number; passed: number; runs: number; dropped: number; hit: number; holes: number; torn: number; downed: number; evicted: number; gunning: number; pay: number; done: boolean; met: number; sunk: boolean; broad: number }

if (!isMainThread) {
  const { Fliers } = await import('../src/bots/fliers.ts');
  const tallied = (world: InstanceType<typeof Fliers>['world'], what: 'downed' | 'evicted') => [...world.players.values()].reduce((n, p) => n + world.did(p)[what], 0);
  const { STEP } = await import('../src/sim/movement.ts');
  parentPort!.on('message', (job: Job) => {
    const crew = new Fliers(job.size, job.habit, job.seed, job.stay, job.habit === 'careless' ? job.passes + 1 : job.passes, job.armed, job.job);
    const { world } = crew;
    while (world.tick * STEP < 26 * 60 && !world.loss && !world.voyage.is.result) crew.play(1);
    const { is } = world.raiding;
    parentPort!.postMessage({
      ...job, seconds: Math.round(is.clock), how: world.voyage.is.result?.down?.how ?? (world.loss ? 'lost' : 'STUCK'), dead: (world.loss?.deaths ?? []).map((d) => d.cause).join(' '),
      fell: crew.fell, saved: crew.saved, gone: is.engines.filter((e) => e.gone).length, mended: world.patches.length, bricks: is.bricks, boards: is.boards, walking: crew.walking / crew.all,
      passed: is.passes, runs: crew.runs, dropped: is.drops.length, hit: is.downs.length, torn: [...world.harm.values()].filter((h) => h.by === 'gnomes').length, downed: tallied(crew.world, 'downed'), evicted: tallied(crew.world, 'evicted'), gunning: crew.gunning / crew.all, pay: world.voyage.is.result?.pay ?? 0, done: !!world.voyage.is.result?.down?.done, sunk: is.sunk, met: crew.met, broad: crew.broad, holes: [...world.harm.values()].filter((h) => h.by === 'flak').length,
    } satisfies Outcome);
  });
  for (const s of (workerData as { set: string[] }).set) {
    const [path, value] = s.split('=') as [string, string];
    const keys = path.split('.');
    const last = keys.pop()!;
    const into = keys.reduce((o: any, k) => o[k], TUNING);
    if (!(last in into)) throw new Error(`No such number: ${path}`);
    into[last] = JSON.parse(value);
  }
} else {
  const args = process.argv.slice(2);
  const get = (name: string) => args.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
  const set = args.filter((a) => a.startsWith('--set=')).map((a) => a.slice(6));
  const [each, stay] = [Number(get('each') ?? 8), Number(get('stay') ?? 900)];
  const armed = get('guns') !== 'no';
  const passes = Number(get('passes') ?? 2);
  const onBoard = Number(get('job') ?? 0);
  const sizes = get('size') ? [Number(get('size'))] : [2, 3, 4];
  const habits = (['careful', 'careless', 'steerers'] as const).filter((h) => (get('habit') ?? h) === h);
  const jobs: Job[] = habits.flatMap((habit) => sizes.flatMap((size) => Array.from({ length: each }, (_, i) => ({ size, seed: i + 1, habit, stay, passes, armed, job: onBoard < 0 ? i % RAIDS.length : onBoard }))));
  const total = jobs.length;
  const done: Outcome[] = [];
  // One core is left for the person at the computer.
  await Promise.all(Array.from({ length: Math.min(total, Math.max(1, availableParallelism() - 1)) }, () => new Promise<void>((resolve, reject) => {
    const w = new Worker(new URL(import.meta.url), { workerData: { set } });
    const next = () => { const job = jobs.shift(); if (job) w.postMessage(job); else void w.terminate().then(() => resolve()); };
    w.on('message', (o: Outcome) => { done.push(o); next(); });
    w.on('error', reject);
    next();
  })));
  const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
  const order = (o: Outcome) => habits.indexOf(o.habit) * 1e6 + o.size * 1e3 + o.seed;
  if (args.includes('--list')) console.table([...done].sort((a, b) => order(a) - order(b)).map((o) => ({ crew: o.habit, goblins: o.size, seed: o.seed, flew: clock(o.seconds), came: o.how, died: o.dead, 'fell out': o.fell, 'hauled in': o.saved, 'engines lost': o.gone, mended: o.mended, runs: o.runs, dropped: o.dropped, hit: o.hit, 'flak holes': o.holes, 'gnome holes': o.torn, shot: o.downed, out: o.evicted, job: o.job, done: o.done, broadsides: o.broad, sunk: o.sunk, pay: o.pay, bricks: o.bricks, boards: o.boards })));
  const sum = (list: Outcome[], of: (o: Outcome) => number) => list.reduce((n, o) => n + of(o), 0);
  const mean = (list: Outcome[], of: (o: Outcome) => number) => (list.length ? Math.round(sum(list, of) / list.length) : 0);
  console.table(habits.flatMap((habit) => sizes.map((size) => {
    const all = done.filter((o) => o.size === size && o.habit === habit);
    const home = all.filter((o) => o.how === 'smooth' || o.how === 'rough');
    return { crew: habit, goblins: size, flights: all.length, 'landed on the runway': home.length, 'of them roughly': all.filter((o) => o.how === 'rough').length, 'in a field': all.filter((o) => o.how === 'astray').length, 'usual time': clock(mean(all, (o) => o.seconds)), 'fell out': sum(all, (o) => o.fell), 'hauled in': sum(all, (o) => o.saved), 'engines lost': sum(all, (o) => o.gone), mended: mean(all, (o) => o.mended), 'bricks left': mean(all, (o) => o.bricks), passes: mean(all, (o) => o.passed), 'flown at': sum(all, (o) => o.runs), 'brought down': sum(all, (o) => o.hit), 'flak holes': mean(all, (o) => o.holes), 'gnome holes': mean(all, (o) => o.torn), 'shot down': sum(all, (o) => o.downed), 'thrown out': sum(all, (o) => o.evicted), 'at the guns': `${mean(all, (o) => o.gunning * 100)}%`, pay: mean(all, (o) => o.pay), 'jobs done': all.filter((o) => o.done).length, 'met it': sum(all, (o) => o.met), broadsides: sum(all, (o) => o.broad), 'sank it': all.filter((o) => o.sunk).length, 'getting about': `${mean(all, (o) => o.walking * 100)}%`, stuck: all.filter((o) => o.how === 'STUCK').length };
  })));
}
