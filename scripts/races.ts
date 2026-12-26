/**
 * Many simulated races against the gnomes, side by side, as a table.
 * `--each=8` races for each crew size, `--stay=150` seconds at the wreck (0 to pass it by), `--size=3` for one size,
 * `--arm=cannon` or `--arm=harpoon` for crews of three and four who shoot, `--list` for every race, and `--set=gnomes.eases=0.3` to try other numbers.
 */
import { availableParallelism } from 'node:os';
import { isMainThread, parentPort, Worker, workerData } from 'node:worker_threads';
import { TUNING } from '../src/tuning.ts';

interface Job { size: number; seed: number; stay: number; arm: string; set: string[] }
interface Outcome extends Job { home: number; theirs: number; pieces: number; worth: number; won: boolean; lost: boolean; loot: number; stuck: boolean; gap: number; met: number; fired: number; hits: number; hurt: number }

if (!isMainThread) {
  const { Sailors } = await import('../src/bots/sailors.ts');
  const { Wreckers } = await import('../src/bots/wreckers.ts');
  const { Gunners } = await import('../tests/gunners.ts');
  const { STEP } = await import('../src/sim/movement.ts');
  const { progress } = await import('../src/sim/pilot.ts');
  parentPort!.on('message', (job: Job) => {
    const crew = job.arm ? new Gunners(job.size, job.seed, job.stay || 150, job.arm as 'cannon') : job.stay ? new Wreckers(job.size, job.seed, job.stay) : new Sailors(job.size, 'hands', job.seed, null, true);
    const { world } = crew;
    let [met, id] = [0, 0];
    let still = { at: 0, x: 0, z: 0 };
    let stuck = false;
    while (world.tick * STEP < 30 * 60 && !world.loss && !world.voyage.is.result) {
      crew.play(1);
      const { jolt, gnomes } = world.racing.is;
      if (jolt.id !== id && jolt.by === 'gnomes') met++;
      id = jolt.id;
      if (!gnomes || gnomes.home || gnomes.anchor || gnomes.doing === 'waiting' || Math.hypot(gnomes.x - still.x, gnomes.z - still.z) > 25) still = { at: world.tick, x: gnomes?.x ?? 0, z: gnomes?.z ?? 0 };
      else if ((world.tick - still.at) * STEP > 60) stuck = true;
    }
    const { result } = world.voyage.is;
    const { is } = world.racing;
    const gnomes = is.gnomes!;
    parentPort!.postMessage({ ...job, home: result?.seconds ?? 0, theirs: Math.round(gnomes.home), pieces: result?.stowed.length ?? 0, worth: result?.worth ?? 0, won: !!result?.purse, lost: !!world.loss, loot: gnomes.loot, stuck, gap: Math.round(progress(is) - progress(gnomes)), met, ...(crew instanceof Gunners ? { fired: crew.fired, hits: crew.hits, hurt: crew.hurt } : { fired: 0, hits: 0, hurt: 0 }) } satisfies Outcome);
  });
  const { set } = workerData as { set: string[] };
  for (const s of set) {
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
  const [each, stay] = [Number(get('each') ?? 8), Number(get('stay') ?? 150)];
  const sizes = get('size') ? [Number(get('size'))] : [2, 3, 4];
  const jobs: Job[] = sizes.flatMap((size) => Array.from({ length: each }, (_, i) => ({ size, seed: i + 1, stay, arm: get('arm') ?? '', set })));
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
  const clock = (s: number) => (s ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : '-');
  if (args.includes('--list')) console.table([...done].sort((a, b) => a.size - b.size || a.seed - b.seed).map((o) => ({ goblins: o.size, seed: o.seed, home: o.lost ? 'sunk' : clock(o.home), gnomes: clock(o.theirs), 'metres ahead': o.gap, pieces: o.pieces, worth: o.worth, won: o.won ? 'yes' : '', loot: o.loot, bumps: o.met, ...(o.arm && { fired: o.fired, hits: o.hits, 'hit by them': o.hurt }), stuck: o.stuck ? 'STUCK' : '' })));
  const mean = (list: number[]) => (list.length ? Math.round(list.reduce((a, b) => a + b, 0) / list.length) : 0);
  console.table(sizes.map((size) => {
    const all = done.filter((o) => o.size === size);
    const back = all.filter((o) => o.home);
    return { goblins: size, races: all.length, 'got home': back.length, 'took the purse': all.filter((o) => o.won).length, 'home first': back.filter((o) => !o.theirs).length, 'usual time': clock(mean(back.map((o) => o.home))), 'lost by, seconds': mean(back.filter((o) => o.theirs).map((o) => o.home - o.theirs)), 'won by, metres': mean(back.filter((o) => !o.theirs).map((o) => o.gap)), bumps: all.reduce((n, o) => n + o.met, 0), ...(get('arm') && { fired: all.reduce((n, o) => n + o.fired, 0), hits: all.reduce((n, o) => n + o.hits, 0), 'hit by them': all.reduce((n, o) => n + o.hurt, 0) }), stuck: all.filter((o) => o.stuck).length };
  }));
}
