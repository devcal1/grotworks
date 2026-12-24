/**
 * How the wind drives a ship. She has one square sail on a yard across the mast: it can be set more or less,
 * and the yard swung to suit the wind. The wind is worked out from the sea's clock, so that nothing about it
 * is sent but the gusts.
 */
import { STEP } from './movement.ts';
import { TUNING } from '../tuning.ts';

const S = TUNING.sailing;

/** A squall on its way: the moment it reaches her. */
export interface Gust { id: number; at: number }

/** How she is sailing. Plain data, sent to browsers. */
export interface Rig {
  /** Metres a second forwards. */
  speed: number;
  /** Radians a second, clockwise. */
  turning: number;
  /** -1 hard to port, 1 hard to starboard. */
  wheel: number;
  /** How much of the sail is set, 0 to 1. */
  sail: number;
  /** How far the yard is swung, in radians: above 0, the sail pushes to starboard of straight ahead. */
  brace: number;
  /** How near the sail is to splitting, 0 to 1; and once it has, how much of it is still to be sewn up. */
  fray: number;
  torn: number;
  gust: Gust | null;
}
export const rigged = (): Rig => ({ speed: 0, turning: 0, wheel: 0, sail: 0, brace: 0, fray: 0, torn: 0, gust: null });

const turned = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** How much of a squall is blowing, 0 to 1. */
export function gusting(g: Gust | null, clock: number): number {
  if (!g) return 0;
  const since = clock - g.at;
  return Math.max(0, Math.min(1, since / 1.2, (S.gust.seconds - since) / 2));
}

/** The wind: the way it blows, as a wave's, and how hard. It wanders a little to either side of the waves. */
export function windAt(clock: number, storm: number, gust: Gust | null = null): { way: number; strong: number } {
  const wander = Math.sin(clock * 0.021 + 1.3) * 0.6 + Math.sin(clock * 0.057) * 0.4;
  return { way: TUNING.ocean.waves[0]!.way + wander * S.wanders, strong: S.wind.calm + (S.wind.storm - S.wind.calm) * storm + S.gust.adds * gusting(gust, clock) };
}

/** Where the wind comes from, from her bow: 0 is dead ahead, above 0 is to starboard. */
export const windFrom = (heading: number, way: number) => turned(way + Math.PI - heading);

/** How well a ship goes with the wind from there and everything set right. Straight into it is slow, and never quite nothing. */
export function driveFrom(from: number): number {
  const a = Math.abs(from);
  for (let i = 1; i < S.drive.length; i++) {
    const [[a0, d0], [a1, d1]] = [S.drive[i - 1]!, S.drive[i]!] as [number[], number[]];
    if (a <= a1!) return d0! + ((d1! - d0!) * (a - a0!)) / (a1! - a0!);
  }
  return S.drive.at(-1)![1]!;
}

/** How the yard ought to lie. */
export const bestBrace = (from: number) => Math.max(-S.braces, Math.min(S.braces, turned(from + Math.PI) / 2));

/** How well the sail is drawing, 0 to 1, for how it is swung. */
export const drawing = (brace: number, from: number) => Math.max(S.flaps, Math.cos(Math.min(Math.abs(brace - bestBrace(from)) * S.fussy, Math.PI / 2)));

/** What the wind puts on the sail. Over 1 and it begins to go. */
export const loadOn = (r: Rig, strong: number) => (r.torn ? 0 : (strong * strong * r.sail) / S.holds);

export interface Haul { /** Let out more sail, or take it in. */ set: number; /** Swing the yard. */ swing: number }

/** One step of wheel, ropes, wind and way. `weight` is tonnes of water in her. True if the sail has just split. */
export function stepRig(r: Rig, heading: number, clock: number, storm: number, steer: number, haul: Haul, weight: number): boolean {
  const toward = (from: number, to: number, most: number) => from + Math.max(-most, Math.min(most, to - from));
  // Let go of, the wheel swings back to the middle.
  r.wheel = toward(r.wheel, steer, (steer ? S.wheel : S.returns) * STEP);
  r.sail = Math.max(0, Math.min(1, r.sail + (haul.set * STEP) / (haul.set > 0 ? S.sets : S.shortens)));
  r.brace = Math.max(-S.braces, Math.min(S.braces, r.brace + haul.swing * S.swings * STEP));

  const { way, strong } = windAt(clock, storm, r.gust);
  const from = windFrom(heading, way);
  const push = strong * strong * r.sail * (r.torn ? S.tatters : 1) * driveFrom(from) * drawing(r.brace, from);
  const heavy = 1 / (1 + weight / S.weighs);
  const top = S.top * (1 - Math.exp(-S.eager * push)) * heavy;
  r.speed += (top - r.speed) * (1 - Math.exp(-STEP / (top > r.speed ? S.gathers : S.carries)));

  // With no way on her the wheel does little. Seas knock her about, and nobody at the wheel means she wanders.
  const bite = Math.min(1, S.crawls + r.speed / S.answers);
  const knocked = Math.sin(clock * 0.37) * Math.sin(clock * 0.113 + 2) * S.knocks * storm;
  r.turning += (r.wheel * S.turns * bite * (0.5 + 0.5 * heavy) + knocked - r.turning) * (1 - Math.exp(-S.nimble * STEP));

  const load = loadOn(r, strong);
  r.fray = Math.max(0, r.fray + (load > 1 ? (load - 1) * S.frays : -S.rests) * STEP);
  if (r.fray < 1) return false;
  r.fray = 0;
  r.torn = 1;
  return true;
}

/** How far the wind lays her over, in radians, starboard down. */
export const heelOf = (r: Rig, heading: number, clock: number, storm: number) => {
  const { way, strong } = windAt(clock, storm, r.gust);
  const push = strong * strong * r.sail * (r.torn ? S.tatters : 1);
  return -Math.sin(windFrom(heading, way)) * Math.min(S.lies, S.heels * push + S.presses * Math.max(0, push - S.holds));
};
