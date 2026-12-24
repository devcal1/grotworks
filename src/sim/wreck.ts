/**
 * The wreck at the road's end: a timber ship broken in two on a shelf. Its shape is one function,
 * which the browser boards over and the simulation bumps into, so what looks solid is.
 * Places along a half are `u`, metres from the ship's middle towards its bow, and `v`, metres round
 * its hull from one rail, under the keel, to the other.
 */
import type { Place } from './diving.ts';

interface Half {
  name: 'bow' | 'stern';
  u0: number; u1: number;
  /** Where the keel's middle rests, which way the bow points, and how far it has rolled over and pitched. */
  x: number; y: number; z: number;
  heading: number; roll: number; pitch: number;
  /** Where the planks have gone. */
  holes: { u0: number; u1: number; v0: number; v1: number }[];
}

export const SHIP = { long: 16, half: 4.3, tall: 5.4, girth: 16 };
export const HALVES: Half[] = [
  {
    name: 'stern', u0: -14.5, u1: -1.5, x: 598, y: -158.9, z: 112, heading: 0.12, roll: 0.2, pitch: 0,
    holes: [{ u0: -10.5, u1: -7.6, v0: 1.6, v1: 4.4 }, { u0: -4.4, u1: -1.5, v0: 0, v1: 3.4 }, { u0: -6, u1: -3.6, v0: 11.4, v1: 13.6 }, { u0: -3, u1: -1.5, v0: 13.6, v1: 16 }],
  },
  {
    name: 'bow', u0: 2.2, u1: 14.8, x: 602, y: -159.2, z: 113.5, heading: 0.42, roll: -0.34, pitch: -0.06,
    holes: [{ u0: 2.2, u1: 5, v0: 0, v1: 2.6 }, { u0: 6.4, u1: 9.4, v0: 10.8, v1: 13.8 }, { u0: 2.2, u1: 4, v0: 12.6, v1: 16 }],
  },
];
/** Its middle, and a distance nothing of it lies beyond. */
export const WRECK = { x: 600, y: -156, z: 113, reach: 21 };

/** A place in a half's own axes (along, up from the keel, towards starboard) as a place in the world. */
export function fromHalf(h: Half, along: number, up: number, aside: number): Place {
  const [cr, sr, cp, sp, ch, sh] = [Math.cos(h.roll), Math.sin(h.roll), Math.cos(h.pitch), Math.sin(h.pitch), Math.cos(h.heading), Math.sin(h.heading)];
  const [y1, z1] = [up * cr - aside * sr, up * sr + aside * cr];
  const [x2, y2] = [along * cp - y1 * sp, along * sp + y1 * cp];
  return { x: h.x + x2 * ch - z1 * sh, y: h.y + y2, z: h.z + x2 * sh + z1 * ch };
}

/** Half the ship's width at a place along it: full in the middle, sharp at the bow, blunt at the stern. */
export const beamAt = (u: number) => SHIP.half * Math.max(0.03, 1 - Math.min(1, Math.abs(u) / SHIP.long) ** (u > 0 ? 2.4 : 5)) ** 0.6;
/** The keel rises towards the bow, and so does the rail at both ends. */
const keelAt = (u: number) => (u > 9 ? ((u - 9) / 6) ** 2 * 1.8 : 0);
export const railAt = (u: number) => SHIP.tall + (u / 15) ** 2 * (u > 0 ? 1.5 : 1.1);

/** Where the hull is at `u` and `v`, `sunk` metres out from its inner face. */
export function shipSkin(h: Half, u: number, v: number, sunk = 0): Place {
  const turn = (v / SHIP.girth) * 2 - 1;
  const a = Math.abs(turn) * (Math.PI / 2);
  const [low, high] = [keelAt(u), railAt(u)];
  const side = Math.sign(turn) || 1;
  // Out along the round of the hull, near enough.
  return fromHalf(h, u, high - (high - low) * Math.cos(a) ** 0.85 - Math.cos(a) * sunk, side * (beamAt(u) * Math.sin(a) ** 0.8 + Math.sin(a) * sunk));
}

/** Decks that are left, in a half's own axes. */
export const DECKS: { half: number; u0: number; u1: number; up: number }[] = [
  { half: 0, u0: -14, u1: -8.8, up: 3.5 }, { half: 1, u0: 9.6, u1: 13.6, up: 4.2 },
];
/** Fallen spars: from, to, and how thick. The first reaches out over the trench. */
export const SPARS: [Place, Place, number][] = [
  [{ x: 603, y: -157, z: 116 }, { x: 611, y: -156.4, z: 139 }, 0.32],
  [fromHalf(HALVES[0]!, -8.2, 0.5, 0), fromHalf(HALVES[0]!, -9.4, 9.2, 0.4), 0.3],
  [fromHalf(HALVES[1]!, 14, 5.6, 0), fromHalf(HALVES[1]!, 20, 7.6, 0), 0.22],
];

const BEAD = 0.45;
const CELL = 2;
const key = (i: number, j: number, k: number) => (i * 73856093) ^ (j * 19349663) ^ (k * 83492791);
let cells: Map<number, Place[]> | undefined;
let all: Place[] = [];

/** Its solid parts as many small balls. */
export function beads(): Place[] {
  if (cells) return all;
  all = [];
  for (const h of HALVES) {
    for (let u = h.u0; u <= h.u1; u += 0.7) for (let v = 0; v <= SHIP.girth; v += 0.7) {
      if (!h.holes.some((q) => u > q.u0 && u < q.u1 && v > q.v0 && v < q.v1)) all.push(shipSkin(h, u, v));
    }
  }
  for (const d of DECKS) for (let u = d.u0; u <= d.u1; u += 0.7) for (let w = -1; w <= 1; w += 0.16) {
    all.push(fromHalf(HALVES[d.half]!, u, d.up, w * beamAt(u) * 0.92));
  }
  for (const [a, b] of SPARS) {
    const steps = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) / 0.6);
    for (let i = 0; i <= steps; i++) all.push({ x: a.x + ((b.x - a.x) * i) / steps, y: a.y + ((b.y - a.y) * i) / steps, z: a.z + ((b.z - a.z) * i) / steps });
  }
  cells = new Map();
  for (const b of all) {
    const k = key(Math.floor(b.x / CELL), Math.floor(b.y / CELL), Math.floor(b.z / CELL));
    const cell = cells.get(k);
    if (cell) cell.push(b);
    else cells.set(k, [b]);
  }
  return all;
}

/** How far a place is from the wreck and which way is out, or null if it is not close. */
export function wreckGap(x: number, y: number, z: number): { gap: number; nx: number; ny: number; nz: number } | null {
  if ((x - WRECK.x) ** 2 + (z - WRECK.z) ** 2 > (WRECK.reach + 8) ** 2 || Math.abs(y - WRECK.y) > 12) return null;
  beads();
  let least = CELL * CELL;
  let best: Place | null = null;
  const [ci, cj, ck] = [Math.floor(x / CELL), Math.floor(y / CELL), Math.floor(z / CELL)];
  for (let i = ci - 1; i <= ci + 1; i++) for (let j = cj - 1; j <= cj + 1; j++) for (let k = ck - 1; k <= ck + 1; k++) {
    for (const b of cells!.get(key(i, j, k)) ?? []) {
      const d = (b.x - x) ** 2 + (b.y - y) ** 2 + (b.z - z) ** 2;
      if (d < least) [least, best] = [d, b];
    }
  }
  if (!best) return null;
  const far = Math.sqrt(least) || 1e-6;
  return { gap: far - BEAD, nx: (x - best.x) / far, ny: (y - best.y) / far, nz: (z - best.z) / far };
}
