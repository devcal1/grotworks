/** The kinds of crew that come to a playtest, for playing many dives at once. */
import { unpractised } from '../src/sim/trades.ts';
import { WARES } from '../src/sim/yard.ts';
import { JOBS } from '../src/sim/salvage.ts';
import { BOTTOM, ERRANDS, Salvors, SHELF, type Stop, TRENCH } from '../src/bots/salvors.ts';

export const TEMPERS = ['careful', 'careless', 'noisy', 'greedy'] as const;
export type Temper = (typeof TEMPERS)[number];

/** Pieces left for later at each stop, so that nobody has to clear the whole shelf first. */
const some = (stop: Stop, pieces: number[]): Stop => ({ ...stop, pieces });

/** `job` sends a crew on one of JOBS away from the wreck instead. */
export function crewOf(temper: Temper, size: number, seed: number, job = 0): Salvors {
  // Neighbouring seeds would otherwise begin with nearly the same numbers.
  const s = ((seed * 7919 + size * 104729) % 2147483646) + 1;
  let crew: Salvors;
  if (JOBS[job]!.site !== 'wreck') crew = new Salvors(size, s, { job, stops: ERRANDS[job]!, habit: temper === 'noisy' ? 'loud' : 'sailing' });
  else if (temper === 'careful') crew = new Salvors(size, s, { job: 0, stops: [SHELF] });
  else if (temper === 'careless') crew = new Salvors(size, s, { job: 0, stops: [SHELF] });
  else if (temper === 'noisy') crew = new Salvors(size, s, { job: 0, stops: [SHELF], habit: 'loud' });
  else crew = new Salvors(size, s, { job: 2, stops: [some(SHELF, [4, 5, 1, 7]), TRENCH, BOTTOM] });
  // Nobody knows the sub on a first dive.
  crew.dither = temper === 'careless' ? 6 : 3;
  crew.heeds = temper !== 'careless';
  crew.shrugs = temper === 'careless' ? 0.25 : 0;
  return crew;
}

export interface Outcome {
  temper: Temper; size: number; seed: number;
  end: 'home' | 'lost' | 'stuck';
  minutes: number; air: number; brass: number; pieces: number;
  deaths: number; causes: string[]; rams: number; visits: number; mended: number; dumped: number;
  /** The most water aboard at once, in tonnes. */
  wettest: number;
  /** Fires that started, seconds the main was down, and boxes that shorted. */
  fires: number; dark: number; shorts: number;
  /** Parts fitted, salvage broken up, and the fewest left in the rack of any kind. */
  fitted: number; wrecked: number; left: number;
  /** Visits by lampjaws, leaks they made, ticks that came and that were pulled off. */
  packs: number; cracked: number; ticks: number; pried: number;
  /** Drummers and flares sent off, and pulses. */
  deterred: number;
  /** What the giant did. */
  giant: Salvors['giant'];
  /** How far one dive took whoever did most at each trade. */
  practice: number[];
  log: Record<string, number>;
  /** Was the job done? */
  paid: boolean;
}

export function play(temper: Temper, size: number, seed: number, { minutes = 60, owned = false, trained = false, deters = true, job = 0 } = {}): Outcome {
  const crew = crewOf(temper, size, seed, job);
  const { world } = crew;
  crew.deters = deters;
  // Everything Mungo sells, for seeing what it does to a dive.
  if (owned) world.trip.owned = WARES.map((w) => w.key);
  // And what goblins do with it when they know everything.
  if (trained) for (const p of world.players.values()) p.practice = p.practice.map(() => 1);
  let wettest = 0;
  for (let i = 0; i < minutes * 6; i++) {
    crew.play(10);
    wettest = Math.max(wettest, world.volumes.reduce((a, b) => a + b, 0));
    if (world.loss || world.voyage.is.phase === 'home') break;
  }
  const { loss, voyage: { is } } = world;
  const tally = [...world.tally.values()];
  return {
    temper, size, seed, end: loss ? 'lost' : is.phase === 'home' ? 'home' : 'stuck',
    minutes: (loss?.seconds ?? is.result?.seconds ?? minutes * 60) / 60, air: world.air,
    brass: is.result ? is.result.worth + is.result.pay : 0, pieces: is.stowed.length,
    deaths: tally.reduce((sum, t) => sum + t.deaths, 0), causes: loss?.deaths.map((d) => d.cause) ?? [],
    rams: crew.rams.length, visits: crew.visits, mended: world.patches.length, dumped: is.result?.dumped ?? 0,
    wettest, fires: crew.fires.size, dark: Math.round(crew.dark), shorts: crew.shorts, fitted: tally.reduce((sum, t) => sum + t.fitted, 0), wrecked: tally.reduce((sum, t) => sum + t.wrecked, 0), left: Math.min(...world.undersea.rack), packs: crew.packs, cracked: [...world.harm.values()].filter((h) => h.by === 'pack').length, ticks: crew.ticks.size, pried: tally.reduce((sum, t) => sum + t.pried, 0), deterred: crew.deterred, giant: crew.giant, practice: [...world.players.values()].reduce((most, p) => most.map((n, i) => Math.max(n, p.practice[i]!)), unpractised()), log: crew.log, paid: !!is.result?.pay,
  };
}
