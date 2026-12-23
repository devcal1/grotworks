/**
 * The water the sub moves through: a winding canyon with cliffs that reach the surface. World
 * coordinates, in metres: y is up and the sea's surface is y = 0. The ground is one height for each
 * place, kept on a grid that the simulation, the sonar and the portholes all read, so what the
 * pilot sees is exactly what the sub hits.
 */

import { beads, wreckGap } from './wreck.ts';

/** Points down the middle of the canyon: half its width there, and the height of its floor. */
const COURSE = [
  { x: -45, z: 0, half: 24, floor: -44 },
  { x: 50, z: 0, half: 24, floor: -50 },
  { x: 140, z: -45, half: 21, floor: -58 },
  // A sill to climb over.
  { x: 225, z: -55, half: 21, floor: -37 },
  { x: 305, z: 0, half: 20, floor: -78 },
  { x: 345, z: 95, half: 22, floor: -108 },
  { x: 430, z: 160, half: 19, floor: -138 },
  { x: 530, z: 150, half: 24, floor: -128 },
  { x: 600, z: 125, half: 56, floor: -120 },
];
/** Rock standing in the way, with room to pass on one side. */
const SPIRES = [
  { x: 95, z: -34, top: -22 }, { x: 268, z: -19, top: -20 }, { x: 352, z: 58, top: -62 }, { x: 478, z: 146, top: -92 },
];
const RIM = 14;

export const START = { x: 0, y: -26, z: 0 };
/** The wreck's own bell, still swinging, at the far end. */
export const BELL = { x: 600, y: -96, z: 125 };
/** Things that make a noise of their own, for passive listening. */
export const VOICES: { kind: 'bell' | 'vent'; x: number; y: number; z: number; loud: number }[] = [
  { kind: 'bell', ...BELL, loud: 1 },
  { kind: 'vent', x: 172, y: -52, z: -40, loud: 0.45 },
  { kind: 'vent', x: 330, y: -98, z: 78, loud: 0.45 },
  { kind: 'vent', x: 500, y: -128, z: 166, loud: 0.45 },
];

interface Mark { x: number; z: number; half: number; floor: number; /** Which way the canyon runs. */ dx: number; dz: number }

/** The course as a smooth line, a mark every few metres. */
export const MARKS: Mark[] = [];
for (let i = 0; i < COURSE.length - 1; i++) {
  const [a, b, c, d] = [COURSE[Math.max(0, i - 1)]!, COURSE[i]!, COURSE[i + 1]!, COURSE[Math.min(COURSE.length - 1, i + 2)]!];
  const steps = Math.round(Math.hypot(c.x - b.x, c.z - b.z) / 5);
  for (let s = 0; s < steps + Number(i === COURSE.length - 2); s++) {
    const t = s / steps;
    const curve = (k: 'x' | 'z') => 0.5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t ** 3);
    const ease = t * t * (3 - 2 * t);
    MARKS.push({ x: curve('x'), z: curve('z'), half: b.half + (c.half - b.half) * ease, floor: b.floor + (c.floor - b.floor) * ease, dx: 1, dz: 0 });
  }
}
for (const [i, m] of MARKS.entries()) {
  const [a, b] = [MARKS[Math.max(0, i - 1)]!, MARKS[Math.min(MARKS.length - 1, i + 1)]!];
  const long = Math.hypot(b.x - a.x, b.z - a.z);
  [m.dx, m.dz] = [(b.x - a.x) / long, (b.z - a.z) / long];
}

/** The mark nearest a place, and how far away it is. */
export function nearest(x: number, z: number): { index: number; away: number } {
  let index = 0;
  let least = Infinity;
  // Asked a hundred thousand times while loading, so kept plain.
  for (let i = 0; i < MARKS.length; i++) {
    const m = MARKS[i]!;
    const d = (m.x - x) ** 2 + (m.z - z) ** 2;
    if (d < least) {
      index = i;
      least = d;
    }
  }
  return { index, away: Math.sqrt(least) };
}

/** Smooth random lumps, about -1 to 1. */
function lumps(x: number, z: number): number {
  const hash = (i: number, j: number) => {
    let h = Math.imul(i, 374761393) ^ Math.imul(j, 668265263);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 2147483648 - 1;
  };
  const [i, j] = [Math.floor(x), Math.floor(z)];
  const ease = (t: number) => t * t * (3 - 2 * t);
  const [f, g] = [ease(x - i), ease(z - j)];
  return (hash(i, j) * (1 - f) + hash(i + 1, j) * f) * (1 - g) + (hash(i, j + 1) * (1 - f) + hash(i + 1, j + 1) * f) * g;
}

export const GRID = { x0: -100, z0: -120, cell: 2, wide: 395, deep: 175 };
let grid: Float32Array | undefined;
let roofs: Float32Array | undefined;

/** The end of the canyon opens out: a shelf on one side, and beside it a trench that goes down in steps. */
const SITE = { x: 604, z: 128, full: 46, edge: 72, shelf: -98 };
/** Metres out from the shelf's lip, and how deep it is by then. */
const STEPS: [number, number][] = [[-3, SITE.shelf], [2, -104], [4.5, -115], [12, -116.5], [14.5, -130], [21, -131.5], [24, -146], [60, -148]];
/** The z of the shelf's lip. */
export const lipAt = (x: number) => 134 + Math.sin(x / 9) * 2.4 + Math.sin(x / 23 + 1) * 3;

function siteFloor(x: number, z: number): number {
  const out = z - lipAt(x);
  const i = STEPS.findIndex(([far]) => far > out);
  if (i === 0) return SITE.shelf;
  if (i < 0) return STEPS.at(-1)![1];
  const [[a, from], [b, to]] = [STEPS[i - 1]!, STEPS[i]!];
  return from + ((to - from) * (out - a)) / (b - a);
}

/** Ground heights, row by row along z. Worked out the first time anyone asks. */
export function heights(): Float32Array {
  if (grid) return grid;
  grid = new Float32Array(GRID.wide * GRID.deep);
  for (let j = 0; j < GRID.deep; j++) for (let i = 0; i < GRID.wide; i++) {
    const [x, z] = [GRID.x0 + i * GRID.cell, GRID.z0 + j * GRID.cell];
    const { index, away } = nearest(x, z);
    const { half, floor } = MARKS[index]!;
    const out = away - half + lumps(x / 17, z / 17) * 3 + lumps(x / 7 + 40, z / 7) * 1.2;
    // A rounded foot, then a cliff.
    const rise = out > 0 ? out * 3.4 : 0;
    const here = Math.min(1, Math.max(0, (SITE.edge - Math.hypot(x - SITE.x, z - SITE.z)) / (SITE.edge - SITE.full)));
    const base = here ? floor + (siteFloor(x, z) - floor) * here * here * (3 - 2 * here) : floor;
    let y = base + rise + 3.5 * Math.exp(-((Math.min(out, 0) / 7) ** 2)) + lumps(x / 11, z / 11 + 9) * 1.6;
    for (const s of SPIRES) y = Math.max(y, s.top - Math.max(0, Math.hypot(x - s.x, z - s.z) + lumps(x / 5, z / 5) - 2) * 5);
    grid[j * GRID.wide + i] = Math.min(RIM, y);
  }
  return grid;
}

/** The same with the wreck lying on it, for anything that only sees outlines: sonar, and dirty windows. */
export function tops(): Float32Array {
  if (roofs) return roofs;
  roofs = Float32Array.from(heights());
  for (const b of beads()) {
    const at = Math.round((b.z - GRID.z0) / GRID.cell) * GRID.wide + Math.round((b.x - GRID.x0) / GRID.cell);
    roofs[at] = Math.max(roofs[at]!, b.y + 0.4);
  }
  return roofs;
}

/** Height of the ground at a place, or of the wreck if that is wanted. */
export function groundAt(x: number, z: number, h = heights()): number {
  const u = Math.min(GRID.wide - 1.001, Math.max(0, (x - GRID.x0) / GRID.cell));
  const v = Math.min(GRID.deep - 1.001, Math.max(0, (z - GRID.z0) / GRID.cell));
  const [i, j] = [Math.floor(u), Math.floor(v)];
  const [f, g] = [u - i, v - j];
  const at = j * GRID.wide + i;
  return (h[at]! * (1 - f) + h[at + 1]! * f) * (1 - g) + (h[at + GRID.wide]! * (1 - f) + h[at + GRID.wide + 1]! * f) * g;
}

/** Roughly how far a place is from the nearest rock or timber (negative inside it), and which way is out. */
export function clearance(x: number, y: number, z: number): { gap: number; nx: number; ny: number; nz: number } {
  const e = GRID.cell / 2;
  const sx = (groundAt(x + e, z) - groundAt(x - e, z)) / (2 * e);
  const sz = (groundAt(x, z + e) - groundAt(x, z - e)) / (2 * e);
  const long = Math.hypot(sx, 1, sz);
  const wreck = wreckGap(x, y, z);
  if (wreck && wreck.gap < (y - groundAt(x, z)) / long) return wreck;
  return { gap: (y - groundAt(x, z)) / long, nx: -sx / long, ny: 1 / long, nz: -sz / long };
}

/** How the water itself moves: gently down the canyon, wandering from side to side. */
export function driftAt(x: number, z: number, speed: number): { x: number; z: number } {
  const { index } = nearest(x, z);
  const { dx, dz } = MARKS[index]!;
  // Still water at both ends.
  const strength = speed * Math.min(1, index / 12, (MARKS.length - 1 - index) / 12);
  const aside = Math.sin(index * 0.21) * 0.35;
  return { x: (dx - dz * aside) * strength, z: (dz + dx * aside) * strength };
}
