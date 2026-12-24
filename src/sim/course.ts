/**
 * The way the race goes: out through gates of lantern buoys, round a light at the far end, and home through
 * the same gates backwards. Rocks stand beside every gate, and in the way between some of them.
 * World coordinates, as the sea's. A ship sets out from near the middle of the world.
 */
import { TUNING } from '../tuning.ts';

const C = TUNING.course;

export interface Gate { x: number; z: number; /** The way through it, going out. */ way: number }
export interface Rock { x: number; z: number; /** How wide it is at the water, and how high it stands. */ r: number; high: number; seed: number }

/** Where she lies at the start. */
export const BERTH = { x: 0, z: 0, heading: C.legs[0]!.way };

const corners = C.legs.reduce<{ x: number; z: number }[]>((all, { way, long }) => {
  const { x, z } = all.at(-1)!;
  return [...all, { x: x + Math.cos(way) * long, z: z + Math.sin(way) * long }];
}, [{ x: Math.cos(BERTH.heading) * C.before, z: Math.sin(BERTH.heading) * C.before }]);

/** The light at the far end, to be rounded. */
export const TURN = corners.at(-1)!;
/** The start line, which is also the finish, and the gates after it. */
export const GATES: Gate[] = corners.slice(0, -1).map((c, i) => ({ ...c, way: (C.legs[Math.max(0, i - 1)]!.way + C.legs[i]!.way) / 2 }));
/** What has to be passed, in order: gates by number, and -1 for the light. */
export const MARKS: number[] = [...GATES.keys(), -1, ...[...GATES.keys()].reverse()];

/** Both buoys of a gate: to port and starboard of a ship going out. */
export const buoysOf = (g: Gate) => [-1, 1].map((side) => ({ side, x: g.x - Math.sin(g.way) * side * C.wide, z: g.z + Math.cos(g.way) * side * C.wide }));

export const ROCKS: Rock[] = (() => {
  let seed = 4177;
  const random = (low: number, high: number) => low + ((seed = (seed * 16807) % 2147483647) / 2147483647) * (high - low);
  const rocks: Rock[] = [];
  const add = (x: number, z: number, r: number) => rocks.push({ x, z, r, high: r * random(0.9, 1.7) + 1.5, seed: rocks.length + 1 });
  // One beside each buoy, which is why the gate is where it is. The start is clear water.
  for (const g of GATES.slice(1)) for (const { side, x, z } of buoysOf(g)) {
    const [out, along, r] = [random(9, 13), random(-7, 7), random(3.5, 6)];
    add(x - Math.sin(g.way) * side * out + Math.cos(g.way) * along, z + Math.cos(g.way) * side * out + Math.sin(g.way) * along, r);
  }
  for (const [i, leg] of C.legs.entries()) {
    const from = corners[i]!;
    const at = (along: number, aside: number) => [from.x + Math.cos(leg.way) * along - Math.sin(leg.way) * aside, from.z + Math.sin(leg.way) * along + Math.cos(leg.way) * aside] as const;
    // One in the way, and others scattered wide of it.
    if (leg.rock !== undefined) add(...at(leg.long * 0.52, leg.rock), random(4, 6));
    if (i) for (const side of [-1, 1]) for (const part of [0.25, 0.75]) add(...at(leg.long * (part + random(-0.08, 0.08)), side * random(38, 75)), random(2.5, 7.5));
  }
  // The far light stands on one of its own.
  rocks.push({ ...TURN, r: 8, high: 5, seed: 99 });
  return rocks;
})();

/** Has something moving from one place to another gone past a mark? Through a gate either way will do, for whoever has had to turn back. */
export function passes(mark: number, from: { x: number; z: number }, to: { x: number; z: number }): boolean {
  const g = GATES[mark];
  if (!g) return Math.hypot(to.x - TURN.x, to.z - TURN.z) < C.rounds;
  const [cos, sin] = [Math.cos(g.way), Math.sin(g.way)];
  const ahead = (p: typeof from) => (p.x - g.x) * cos + (p.z - g.z) * sin;
  const aside = (to.z - g.z) * cos - (to.x - g.x) * sin;
  return Math.abs(aside) < C.wide && ahead(from) * ahead(to) <= 0 && ahead(from) !== ahead(to);
}

/** Where a mark is. */
export const placeOf = (mark: number): { x: number; z: number } => GATES[mark] ?? TURN;

