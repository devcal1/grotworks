/**
 * Bombs once they have left her: how they fall, what each kind does when it lands, and which landmark that brings down.
 * Nothing slows them, so where and when one lands is known as soon as it is let go, on the server and in every browser alike.
 */
import { TUNING } from '../tuning.ts';
import { type Landmark, LANDMARKS } from './city.ts';
import { groundAt } from './flight.ts';

const B = TUNING.raid.bombs;
export const KINDS = ['plain', 'chickens', 'bouncer', 'special'] as const;
export const SPECIAL = 3;
/** By their places in KINDS. */
export const BOMB_NAMES = ['plain bomb', 'crate of angry chickens', 'bouncer', 'Special'];

/** One let go: which of KINDS, when, from where, and how fast she was going. */
export interface Drop { id: number; kind: number; at: number; x: number; y: number; z: number; vx: number; vy: number; vz: number; seed: number; /** Is it a Special that nobody armed? */ dud: boolean }
/** One bang of what a bomb does. `big` is 1 for the plain bomb. */
export interface Bang { x: number; z: number; at: number; seed: number; big: number }
/** A landmark that has been hit: which of LANDMARKS, when, and which way it was pushed. */
export interface Down { mark: number; at: number; way: number; seed: number }

/** Where something let go now would come down, and after how many seconds. */
export function landing({ x, y, z, vx, vy, vz }: Pick<Drop, 'x' | 'y' | 'z' | 'vx' | 'vy' | 'vz'>): { x: number; z: number; after: number } {
  const falls = (ground: number) => (vy + Math.sqrt(Math.max(0, vy * vy + 2 * B.gravity * (y - ground)))) / B.gravity;
  let after = falls(0);
  // The high ground by the runway is in the way sooner.
  if (groundAt(x + vx * after) > 0) after = falls(groundAt(x + vx * after));
  return { x: x + vx * after, z: z + vz * after, after };
}
export function fallenTo(d: Drop, clock: number): { x: number; y: number; z: number } {
  const t = clock - d.at;
  return { x: d.x + d.vx * t, y: d.y + d.vy * t - (B.gravity / 2) * t * t, z: d.z + d.vz * t };
}

const chance = (seed: number, n: number) => { const s = Math.sin(seed * 917.3 + n * 78.233) * 43758.5453; return s - Math.floor(s); };

/** Everything that goes off because of one bomb, in order. */
export function bangsOf(d: Drop): Bang[] {
  const { x, z, after } = landing(d);
  const at = d.at + after;
  if (d.dud) return [];
  const big = B.big[d.kind]!;
  const bang = (dx: number, dz: number, later: number, n: number): Bang => ({ x: x + dx, z: z + dz, at: at + later, seed: chance(d.seed, n + 50), big });
  if (d.kind === 1) return Array.from({ length: B.chickens }, (_, i) => {
    const [way, far] = [chance(d.seed, i) * Math.PI * 2, B.scatter * Math.sqrt((i + 0.3) / B.chickens)];
    return bang(Math.cos(way) * far, Math.sin(way) * far, 0.3 + i * 0.45 + chance(d.seed, i + 20) * 0.3, i);
  });
  if (d.kind === 2) {
    const fast = Math.hypot(d.vx, d.vz) || 1;
    return [0, 1, 2, 3].map((i) => bang((d.vx / fast) * B.skips * i, (d.vz / fast) * B.skips * i, i * 0.95, i));
  }
  return [bang(0, 0, 0, 0)];
}

/** How far off a bang of some size still brings a landmark down. */
export const reachOf = (m: Landmark, big: number): number => (m.tough && big < B.tough ? 0 : m.size + B.reach * Math.cbrt(big));
/** Which of those still standing one brings down. */
export const struck = (b: Bang, downs: readonly Down[]): number[] =>
  LANDMARKS.flatMap((m, i) => (!downs.some((d) => d.mark === i) && Math.hypot(b.x - m.x, b.z - m.z) < reachOf(m, b.big) ? [i] : []));
