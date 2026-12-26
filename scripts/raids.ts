/**
 * Many simulated flights, side by side, as a table: crews who look after her, and crews who only get her up and steer.
 * `--each=8` flights for each crew size, `--stay=700` seconds before they turn for home, `--size=3` for one size,
 * `--list` for every flight, and `--set=raid.hole.pace=0.3` to try other numbers.
 */
import { availableParallelism } from 'node:os';
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';
import { TUNING } from '../src/tuning.ts';

interface Job { size: number; seed: number; habit: 'careful' | 'steerers'; stay: number }
interface Outcome extends Job { seconds: number; how: string; dead: string; fell: number; saved: number; gone: number; mended: number; bricks: number; boards: number; walking: number }

if (!isMainThread) {
  const { Fliers } = await import('../src/bots/fliers.ts');
  const { STEP } = await import('../src/sim/movement.ts');
  parentPort!.on('message', (job: Job) => {
    const crew = new Fliers(job.size, job.habit, job.seed, job.stay);
    const { world } = crew;
    while (world.tick * STEP < 40 * 60 && !world.loss && !world.voyage.is.result) crew.play(1);
    const { is } = world.raiding;
    parentPort!.postMessage({
      ...job, seconds: Math.round(is.clock), how: world.voyage.is.result?.down?.how ?? (world.loss ? 'lost' : 'STUCK'), dead: (world.loss?.deaths ?? []).map((d) => d.cause).join(' '),
      fell: crew.fell, saved: crew.saved, gone: is.engines.filter((e) => e.gone).length, mended: world.patches.length, bricks: is.bricks, boards: is.boards, walking: crew.walking / crew.all,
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
  const [each, stay] = [Number(get('each') ?? 8), Number(get('stay') ?? 700)];
  const sizes = get('size') ? [Number(get('size'))] : [2, 3, 4];
  const habits = ['careful', 'steerers'] as const;
  const jobs: Job[] = habits.flatMap((habit) => sizes.flatMap((size) => Array.from({ length: each }, (_, i) => ({ size, seed: i + 1, habit, stay }))));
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
  if (args.includes('--list')) console.table([...done].sort((a, b) => order(a) - order(b)).map((o) => ({ crew: o.habit, goblins: o.size, seed: o.seed, flew: clock(o.seconds), came: o.how, died: o.dead, 'fell out': o.fell, 'hauled in': o.saved, 'engines lost': o.gone, mended: o.mended, bricks: o.bricks, boards: o.boards })));
  const sum = (list: Outcome[], of: (o: Outcome) => number) => list.reduce((n, o) => n + of(o), 0);
  const mean = (list: Outcome[], of: (o: Outcome) => number) => (list.length ? Math.round(sum(list, of) / list.length) : 0);
  console.table(habits.flatMap((habit) => sizes.map((size) => {
    const all = done.filter((o) => o.size === size && o.habit === habit);
    const home = all.filter((o) => o.how === 'smooth' || o.how === 'rough');
    return { crew: habit, goblins: size, flights: all.length, 'landed on the runway': home.length, 'of them roughly': all.filter((o) => o.how === 'rough').length, 'in a field': all.filter((o) => o.how === 'astray').length, 'usual time': clock(mean(all, (o) => o.seconds)), 'fell out': sum(all, (o) => o.fell), 'hauled in': sum(all, (o) => o.saved), 'engines lost': sum(all, (o) => o.gone), mended: mean(all, (o) => o.mended), 'bricks left': mean(all, (o) => o.bricks), 'getting about': `${mean(all, (o) => o.walking * 100)}%`, stuck: all.filter((o) => o.how === 'STUCK').length };
  })));
}
