/**
 * How the *Flying Fortnight* flies, which is a few sums: her height, speed, heading and bank from her engines, her
 * weight, her holes and the wheel. And where from: a wooden runway on a cliff, with the city (city.ts) beyond it at (0, 0).
 */
import { TUNING } from '../tuning.ts';

const R = TUNING.raid;
const E = R.engine;

export interface Engine {
  /** How full of fuel its firebox is, 0 to 1. */
  fire: number;
  /** At 1 it catches. */
  heat: number;
  /** Is it running hot for no reason, until somebody sees to it? */
  fit: boolean;
  /** How much of it is on fire, 0 to 1. */
  blaze: number;
  /** How iced up it is, 0 to 1. */
  ice: number;
  /** Has it fallen off? */
  gone: boolean;
}

/** The runway, by the edge of the cliff it ends at, its length, half its width, and how high the cliff is. The city is that way. */
export const RUNWAY = { edge: -12000, long: 620, half: 17, high: 140 };
/** How high the middle of her stands over her wheels. */
export const STANDS = 2.75;
/** Where she waits to go. */
export const START = { x: RUNWAY.edge - 390, y: RUNWAY.high + STANDS, z: 0 };
export const groundAt = (x: number): number => (x < RUNWAY.edge ? RUNWAY.high : 0);
const overRunway = (x: number, z: number) => x < RUNWAY.edge && x > RUNWAY.edge - RUNWAY.long && Math.abs(z) < RUNWAY.half;

export interface Way {
  x: number; y: number; z: number; heading: number;
  /** Metres a second, along and upwards. */
  speed: number; climb: number;
  /** Radians, above 0 with her starboard wing down; and how fast she is turning. */
  bank: number; turning: number;
  /** Standing at the end of the runway, running along it, in the air, or down again. */
  phase: 'stands' | 'runs' | 'flies' | 'down';
  engines: Engine[];
}

/** Ice grows on it high up, and melts lower down. */
export function freeze(e: Engine, y: number, eager: number, seconds: number): void {
  const I = R.ice;
  // One on fire has no such trouble.
  if (e.gone || e.blaze || y < I.below) e.ice = Math.max(0, e.ice - seconds / I.melts);
  else if (y > I.above) e.ice = Math.min(1, e.ice + (seconds * eager) / I.grows);
}

/** What an engine gives, from 0 to 1. */
export const powerOf = (e: Engine): number => (e.gone ? 0 : Math.min(1, e.fire / E.sags) * (1 - 0.6 * e.blaze) * (1 - R.ice.costs * e.ice));
export const running = (e: Engine): boolean => !e.gone && e.fire > 0;

const table = (list: readonly number[], at: number) => {
  const n = Math.max(0, Math.min(list.length - 1.001, at));
  const i = Math.floor(n);
  return list[i]! + (list[i + 1]! - list[i]!) * (n - i);
};
/** The most she can climb, in metres a second, or the least she can sink. `lighter` is what she has got rid of and `holes` how torn she is, both counted in engines. */
export function bestClimb(way: Pick<Way, 'y' | 'engines'>, lighter: number, holes: number): number {
  const lift = way.engines.reduce((sum, e) => sum + powerOf(e), 0) + lighter - holes;
  const best = table(R.climbs, lift);
  // The air gets thin.
  return best > 0 ? best * Math.max(0, Math.min(1, (R.ceiling - way.y) / 400)) : best;
}

/** How she came to the ground: gently on the runway, roughly on it, whole but somewhere else, or not whole. */
export type Touch = 'smooth' | 'rough' | 'astray' | 'crash';

/** One step. `side` and `ahead` are what the wheel asks for: to starboard, and nose down. Returns how she touched, if she has just now. */
export function fly(is: Way, wheel: { side: number; ahead: number }, lighter: number, holes: number, seconds: number): Touch | null {
  const { engines } = is;
  const power = engines.reduce((sum, e) => sum + powerOf(e), 0);
  const eased = (over: number) => 1 - Math.exp(-seconds / over);
  if (is.phase === 'stands') return null;
  const F = R.fly;
  if (is.phase === 'runs' || is.phase === 'down') {
    is.speed = is.phase === 'runs' ? is.speed + (power * F.rolls - is.speed * 0.004) * seconds : Math.max(0, is.speed - F.brakes * seconds);
    is.turning = wheel.side * 0.03 * Math.min(1, is.speed / 10);
    is.bank *= 1 - eased(0.4);
    is.climb = 0;
  } else {
    const bank = wheel.side * F.bank;
    is.bank += (bank - is.bank) * eased(F.leans);
    // Dead engines drag her round to their side.
    const [pull, all] = engines.reduce(([a, b], e, i) => [a + powerOf(e) * SPREAD[i]!, b + Math.abs(SPREAD[i]!)], [0, 0]);
    is.turning = (9.8 * Math.tan(is.bank)) / Math.max(F.lifts, is.speed) - (pull / all) * F.drags;
    const best = bestClimb(is, lighter, holes);
    // Too slow to fly, she drops, and dropping makes her faster. She cannot climb until she has speed to spare.
    const held = Math.min(1, (is.speed / F.lifts) ** 2);
    let want = wheel.ahead < 0 ? (best > 0 ? best * Math.max(0, held - 0.8) * 5 : best) : Math.min(0, best) - (wheel.ahead > 0 ? F.dives : 0);
    // Near the ground the air under her wings holds her up a little.
    if (is.y - STANDS - groundAt(is.x) < F.cushion) want *= want < 0 ? 0.5 : 1;
    is.climb += (want - is.climb) * eased(1.6);
    is.climb -= (1 - held) * F.drops * seconds;
    is.speed += (F.glides + F.each * Math.min(4, power) - is.climb * 1.1 - is.speed) * eased(7);
    is.speed = Math.max(8, is.speed);
  }
  is.heading += is.turning * seconds;
  const under = groundAt(is.x);
  is.x += Math.cos(is.heading) * is.speed * seconds;
  is.z += Math.sin(is.heading) * is.speed * seconds;
  const ground = groundAt(is.x);
  if (is.phase !== 'flies') {
    if (ground >= under) return null;
    // Off the end.
    is.phase = 'flies';
    return null;
  }
  is.y += is.climb * seconds;
  if (is.y - STANDS > ground) return null;
  const sunk = ground - (is.y - STANDS);
  const hard = -is.climb + Math.max(0, Math.abs(is.bank) - 0.2) * 12;
  is.y = Math.max(is.y, ground + STANDS);
  is.phase = 'down';
  // Into the cliff.
  if (sunk > 3) return 'crash';
  if (overRunway(is.x, is.z) && Math.abs(Math.sin(is.heading)) < 0.4) return hard < F.smooth ? 'smooth' : hard < F.rough ? 'rough' : 'crash';
  return hard < F.astray ? 'astray' : 'crash';
}
/** How far out each engine is. In step with ENGINES in plane.ts. */
const SPREAD = [-8.9, -4.8, 4.8, 8.9];

/** One engine for one step. `eager` is how fast everything goes wrong, for the size of the crew. Returns true if it has just fallen off. */
export function burnOn(e: Engine, idle: boolean, eager: number, seconds: number): boolean {
  if (e.gone) return false;
  e.fire = Math.max(0, e.fire - (seconds * (idle ? E.idles : 1) * eager) / E.lasts);
  // Hotter by far with a full firebox than with half of one.
  const to = e.fire > 0 ? 0.1 + 1.25 * e.fire ** 2 * (idle ? 0.5 : 1) + (e.fit ? 0.9 : 0) : 0;
  e.heat = Math.max(e.blaze > 0 ? 0.9 : 0, e.heat + (Math.min(1.5, to) - e.heat) * (1 - Math.exp((-seconds * (to > e.heat ? eager : 1)) / E.warms)));
  if (!e.blaze && e.heat < 1) return false;
  e.heat = Math.min(1, e.heat);
  // Once it is all alight it hangs on a little longer.
  e.blaze = Math.max(0.12, e.blaze) + (seconds * eager) / E.burns;
  if (e.blaze < 1 + E.hangs / E.burns) return false;
  Object.assign(e, { fire: 0, heat: 0, blaze: 0, ice: 0, fit: false, gone: true });
  return true;
}
