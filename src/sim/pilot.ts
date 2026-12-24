/**
 * Finding the way round the course: which spot to make for, which way to point her, and how far along she is.
 * The gnomes steer by it, and so do the simulated crews. Everything here is only sums.
 */
import { GATES, MARKS, placeOf, ROCKS, BERTH, type Rock } from './course.ts';
import type { Rogue } from './ocean.ts';
import { windAt, windFrom } from './sails.ts';

export interface Spot { x: number; z: number }
const turn = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** Where to make for with so many marks passed. A gate is lined up with before going through it, `aside` metres off its middle. */
export function makeFor(at: Spot, passed: number, aside = 0): Spot {
  const mark = MARKS[passed] ?? 0;
  const g = GATES[mark];
  if (!g) return placeOf(mark);
  const home = passed >= GATES.length ? -1 : 1;
  const [cos, sin] = [Math.cos(g.way) * home, Math.sin(g.way) * home];
  const ahead = (at.x - g.x) * cos + (at.z - g.z) * sin;
  const off = Math.abs((at.z - g.z) * cos - (at.x - g.x) * sin);
  const back = ahead > 0 || (off > 13 && ahead > -25) ? 45 : Math.max(-12, Math.min(35, -ahead * 0.5 - 14));
  return { x: g.x - cos * back - sin * aside, z: g.z - sin * back + cos * aside };
}

/** Where to make for with no thought of lining up, for something slow that can turn on the spot: straight at a gate and out of the other side, whichever that is. */
export function through(at: Spot, passed: number): Spot {
  const mark = MARKS[passed] ?? 0;
  const g = GATES[mark];
  if (!g) return placeOf(mark);
  const [cos, sin] = [Math.cos(g.way), Math.sin(g.way)];
  const ahead = (at.x - g.x) * cos + (at.z - g.z) * sin;
  const off = Math.abs((at.z - g.z) * cos - (at.x - g.x) * sin);
  const beyond = off < 6 ? -Math.sign(ahead) * 12 : 0;
  return { x: g.x + cos * beyond, z: g.z + sin * beyond };
}

/** How far her head is off where it should be, to starboard, to come to a spot clear of rocks. `rogue` is a great wave to be met bow on, if she minds them. */
export function headFor(is: Spot & { heading: number; clock: number; storm: number }, to: Spot, rogue: Rogue | null = null, rocks: Pick<Rock, 'x' | 'z' | 'r'>[] = ROCKS): number {
  const straight = Math.atan2(to.z - is.z, to.x - is.x);
  let want = straight;
  // Round the nearest rock in the way, by whichever side is closer.
  let first = Math.min(Math.hypot(to.x - is.x, to.z - is.z) + 5, 95);
  for (const r of rocks) {
    const [dx, dz] = [r.x - is.x, r.z - is.z];
    const away = Math.hypot(dx, dz);
    const berth = r.r + 13;
    const bearing = Math.atan2(dz, dx);
    const aside = turn(straight - bearing);
    const need = Math.asin(Math.min(1, berth / Math.max(away, berth)));
    if (away > first || Math.abs(aside) > need) continue;
    first = away;
    want = bearing + (aside < 0 ? -need : need);
  }
  const until = rogue ? rogue.at - is.clock : 99;
  if (rogue && until < 13 && until > -2.5 && first > 40) {
    const bow = turn(rogue.way + Math.PI - is.heading);
    // Running before it will do as well as facing it.
    if (Math.abs(bow) < 1.45) return bow;
    if (Math.abs(bow) < 2.1) return bow - Math.sign(bow) * 2.2;
  }
  // A long way round is best taken with the wind behind: into it, she hardly moves.
  const by = turn(want - is.heading);
  if (Math.abs(by) < 1.3) return by;
  const from = windFrom(is.heading, windAt(is.clock, is.storm).way);
  const other = by - Math.sign(by) * Math.PI * 2;
  return from * by > 0 && Math.abs(from) < Math.abs(by) && Math.abs(other) < 4.4 ? other : by;
}

/** Metres from the berth to each mark, by way of all those before it. */
const ALONG = MARKS.reduce<number[]>((all, mark, i) => {
  const [a, b] = [i ? placeOf(MARKS[i - 1]!) : BERTH, placeOf(mark)];
  return [...all, (all.at(-1) ?? 0) + Math.hypot(b.x - a.x, b.z - a.z)];
}, []);
/** How far round the course a ship is, in metres. */
export function progress({ x, z, passed }: Spot & { passed: number }): number {
  const mark = MARKS[passed];
  if (mark === undefined) return ALONG.at(-1)!;
  const next = placeOf(mark);
  return Math.max(passed ? ALONG[passed - 1]! : 0, ALONG[passed]! - Math.hypot(next.x - x, next.z - z));
}
