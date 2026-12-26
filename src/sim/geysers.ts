/** The ground at the Kettles, which blows by the clock. Only sums, so that the server and every browser agree without being told. */
import { TUNING } from '../tuning.ts';
import { choresOf, type Geyser, GEYSERS, KETTLES } from './sites.ts';

const G = TUNING.geyser;
const VALVES = choresOf('valve');

/** Has its valve been shut? */
export const calmed = (index: number, chores: number[]): boolean => index < VALVES.length && chores[VALVES[index]!]! >= 1;

/** What one is doing: rumbling, from 0 to 1 as the blast nears, or blowing, from 0 to 1 by how hard. */
export function doing(g: Geyser, clock: number): { rumble: number; blast: number } {
  const t = (((clock - g.start) % g.every) + g.every) % g.every;
  const left = g.every - t;
  const blast = t < G.blows ? Math.min(1, t / 0.35, (G.blows - t) / 1.1) : 0;
  return { rumble: left < G.warns ? 1 - left / G.warns : 0, blast };
}

/** Counts how many times one has blown, for whoever wants to know when it does so again. */
export const countOf = (g: Geyser, clock: number): number => Math.floor((clock - g.start) / g.every);

/** How the water moves over them, in metres a second, on top of whatever else it does. `ground` is where it comes out. */
export function jetAt(x: number, y: number, z: number, clock: number, chores: number[], ground: number = KETTLES.floor): { x: number; y: number; z: number } | null {
  if (Math.abs(x - KETTLES.x) > KETTLES.full || Math.abs(z - KETTLES.z) > KETTLES.full || y > ground + G.high) return null;
  for (const [i, g] of GEYSERS.entries()) {
    const [dx, dz] = [x - g.x, z - g.z];
    const up = Math.max(0, y - ground);
    // It widens as it goes up, and slows.
    const wide = G.wide + up * G.spreads;
    const far = Math.hypot(dx, dz);
    if (far > wide || calmed(i, chores)) continue;
    const { blast } = doing(g, clock);
    if (!blast) return null;
    const strong = blast * G.speed * (1 - (far / wide) ** 2) * (1 - up / G.high);
    return { x: (dx / Math.max(far, 0.3)) * strong * 0.22, y: strong, z: (dz / Math.max(far, 0.3)) * strong * 0.22 };
  }
  return null;
}

/** The steam hammer there: a slow haul up, a wait, and down all at once. It lands every `every` seconds. `up` is from 0 to 1. */
export const HAMMER = {
  every: 2.6,
  up(clock: number): number {
    const part = (((clock / 2.6) % 1) + 1) % 1;
    if (part < 0.12) return 0;
    if (part > 0.93) return 1 - ((part - 0.93) / 0.07) ** 2;
    const t = Math.min(1, (part - 0.12) / 0.68);
    return t * t * (3 - 2 * t);
  },
};
