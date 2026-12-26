/**
 * The water the sub moves through: an open sea over a floor of hills, stacks, rifts and craters, with a
 * low road winding across it to each of the three places in sites.ts. World coordinates, in metres: y is up and the sea's surface
 * is y = 0. The ground is one height for each place, kept on a grid that the simulation, the sonar and
 * the portholes all read, so what the pilot sees is exactly what the sub hits.
 */

import { ruinBeads, ruinGap } from './ruins.ts';
import { GEYSERS, KETTLES, PLACES, SITES, type Site, SUMP } from './sites.ts';
import { beads, wreckGap } from './wreck.ts';

/** Points down the middle of each low road: half its width there, and the height of its floor. The two newer ones branch off near the start. */
const COURSES: Record<Site, { x: number; z: number; half: number; floor: number }[]> = {
  wreck: [
    { x: -45, z: 0, half: 46, floor: -62 },
    { x: 50, z: 0, half: 48, floor: -74 },
    { x: 140, z: -45, half: 42, floor: -90 },
    // A ridge right across the sea, to climb over.
    { x: 225, z: -55, half: 40, floor: -58 },
    { x: 305, z: 0, half: 40, floor: -118 },
    { x: 345, z: 95, half: 42, floor: -154 },
    { x: 430, z: 160, half: 38, floor: -192 },
    { x: 530, z: 150, half: 46, floor: -188 },
    { x: 600, z: 125, half: 70, floor: -180 },
  ],
  sump: [
    { x: 62, z: -30, half: 32, floor: -76 }, { x: 135, z: -118, half: 34, floor: -106 }, { x: 210, z: -190, half: 34, floor: -112 },
    { x: 262, z: -232, half: 42, floor: -84 }, { x: SUMP.x, z: SUMP.z, half: 60, floor: SUMP.floor },
  ],
  kettles: [
    { x: 62, z: 38, half: 34, floor: -72 }, { x: 135, z: 96, half: 36, floor: -100 },
    // Up and over, before it goes down for good.
    { x: 212, z: 152, half: 38, floor: -88 }, { x: 292, z: 206, half: 38, floor: -150 }, { x: 345, z: 244, half: 42, floor: -164 }, { x: KETTLES.x, z: KETTLES.z, half: 60, floor: KETTLES.floor },
  ],
};
/** A pillar of rock: where, how high, how broad its top is, and how steep its sides are. */
interface Stack { x: number; z: number; top: number; wide: number; steep: number }
/** Those that stand in the road, with room to pass. */
const IN_THE_WAY: Stack[] = [
  { x: 95, z: -34, top: -30, wide: 3, steep: 5 }, { x: 268, z: -19, top: -34, wide: 3, steep: 5 },
  { x: 352, z: 58, top: -96, wide: 4, steep: 5 }, { x: 478, z: 146, top: -146, wide: 3, steep: 5 },
];
/** Cracks in the sea floor, too narrow for the sub: the middle, which way they run, and their size. */
export const RIFTS = [
  { x: 28, z: 26, way: 0.5, long: 130, wide: 6, deep: 26 },
  { x: 168, z: -78, way: -0.35, long: 120, wide: 7, deep: 30 },
  { x: 372, z: 128, way: 1.15, long: 150, wide: 7, deep: 30 },
  { x: 495, z: 182, way: 0.2, long: 110, wide: 6, deep: 24 },
];
/** Round pits with a raised lip. */
export const CRATERS = [
  { x: 72, z: -72, wide: 24, deep: 15 }, { x: 232, z: 34, wide: 30, deep: 20 },
  { x: 420, z: 96, wide: 26, deep: 18 }, { x: 318, z: -62, wide: 20, deep: 13 },
];
const RIM = 14;

export const START = { x: 0, y: -26, z: 0 };
export const BELL = PLACES.wreck.beacon;
/** Things that make a noise of their own, for passive listening. */
export const VOICES: { kind: 'bell' | 'organ' | 'hammer' | 'vent'; x: number; y: number; z: number; loud: number }[] = [
  ...SITES.map((s) => ({ kind: PLACES[s].voice, ...PLACES[s].beacon, loud: 1 })),
  { kind: 'vent', x: 172, y: -84, z: -40, loud: 0.45 },
  { kind: 'vent', x: 330, y: -146, z: 78, loud: 0.45 },
  { kind: 'vent', x: 500, y: -186, z: 166, loud: 0.45 },
];

interface Mark { x: number; z: number; half: number; floor: number; /** Which way the road runs. */ dx: number; dz: number; /** How much of the current runs here: none at either end. */ runs: number }

/** A road as a smooth line, a mark every few metres. */
function pave(course: (typeof COURSES)[Site]): Mark[] {
  const marks: Mark[] = [];
  for (let i = 0; i < course.length - 1; i++) {
    const [a, b, c, d] = [course[Math.max(0, i - 1)]!, course[i]!, course[i + 1]!, course[Math.min(course.length - 1, i + 2)]!];
    const steps = Math.round(Math.hypot(c.x - b.x, c.z - b.z) / 5);
    for (let s = 0; s < steps + Number(i === course.length - 2); s++) {
      const t = s / steps;
      const curve = (k: 'x' | 'z') => 0.5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t ** 3);
      const ease = t * t * (3 - 2 * t);
      marks.push({ x: curve('x'), z: curve('z'), half: b.half + (c.half - b.half) * ease, floor: b.floor + (c.floor - b.floor) * ease, dx: 1, dz: 0, runs: 1 });
    }
  }
  for (const [i, m] of marks.entries()) {
    const [a, b] = [marks[Math.max(0, i - 1)]!, marks[Math.min(marks.length - 1, i + 1)]!];
    const long = Math.hypot(b.x - a.x, b.z - a.z);
    [m.dx, m.dz] = [(b.x - a.x) / long, (b.z - a.z) / long];
    m.runs = Math.min(1, i / 12, (marks.length - 1 - i) / 12);
  }
  return marks;
}
export const ROADS: Record<Site, Mark[]> = { wreck: pave(COURSES.wreck), sump: pave(COURSES.sump), kettles: pave(COURSES.kettles) };
/** The way to the wreck. */
export const MARKS = ROADS.wreck;
/** Every mark of every road, the wreck's first. */
export const EVERY = SITES.flatMap((s) => ROADS[s]);

/** The mark nearest a place, by its place in EVERY, and how far away it is. */
export function nearest(x: number, z: number): { index: number; away: number } {
  let index = 0;
  let least = Infinity;
  // Asked a hundred thousand times while loading, so kept plain.
  for (let i = 0; i < EVERY.length; i++) {
    const m = EVERY[i]!;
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

export const GRID = { x0: -180, z0: -400, cell: 2, wide: 460, deep: 440 };
let grid: Float32Array | undefined;
let roofs: Float32Array | undefined;

/** Where the road ends: a shelf on one side, and beside it a trench that goes down in steps. */
const SITE = { x: 604, z: 128, full: 46, edge: 72, shelf: -158 };
/** Metres out from the shelf's lip, and how deep it is by then. */
const STEPS: [number, number][] = [[-3, SITE.shelf], [2, -164], [4.5, -175], [12, -176.5], [14.5, -190], [21, -191.5], [24, -206], [60, -208]];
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

/** Past the trench the bottom goes out of the sea altogether. What stands in it is `GIANT`, which is only ever looked at. */
export const GULF = { x0: 548, x1: 664, z0: 179, z1: 344, deep: 175 };
/** The middle of its body. */
export const GIANT = { x: 603, y: -196, z: 287 };

const smooth = (t: number) => { const u = Math.min(1, Math.max(0, t)); return u * u * (3 - 2 * u); };

/** The road as felt from every tenth metre: how far off it is, half its width, and its depth. */
const COARSE = 10;
const ACROSS = Math.ceil((GRID.wide * GRID.cell) / COARSE) + 2;
let felt: Float32Array | undefined;
function road(x: number, z: number): [away: number, half: number, floor: number] {
  if (!felt) {
    const deep = Math.ceil((GRID.deep * GRID.cell) / COARSE) + 2;
    felt = new Float32Array(ACROSS * deep * 3);
    for (let j = 0; j < deep; j++) for (let i = 0; i < ACROSS; i++) {
      // Shared out among all its marks by nearness, so that the land far from it has no seams.
      let [sum, half, floor, least] = [0, 0, 0, Infinity];
      for (const m of EVERY) {
        const d = (m.x - GRID.x0 - i * COARSE) ** 2 + (m.z - GRID.z0 - j * COARSE) ** 2;
        const near = 1 / (d + 90);
        const w = near * near * near;
        sum += w;
        half += m.half * w;
        floor += m.floor * w;
        if (d < least) least = d;
      }
      felt.set([Math.sqrt(least), half / sum, floor / sum], (j * ACROSS + i) * 3);
    }
  }
  const [u, v] = [Math.max(0, (x - GRID.x0) / COARSE), Math.max(0, (z - GRID.z0) / COARSE)];
  const [i, j] = [Math.floor(u), Math.floor(v)];
  const [f, g] = [u - i, v - j];
  const at = (j * ACROSS + i) * 3;
  const [a, b, c, d] = [(1 - f) * (1 - g), f * (1 - g), (1 - f) * g, f * g];
  const mix = (k: number) => felt![at + k]! * a + felt![at + 3 + k]! * b + felt![at + ACROSS * 3 + k]! * c + felt![at + ACROSS * 3 + 3 + k]! * d;
  return [mix(0), mix(1), mix(2)];
}

/** The lie of the land at a place: everything but the stacks, which no survey ever got right. */
export function landAt(x: number, z: number): number {
  const [away, half, floor] = road(x, z);
  const out = away - half + lumps(x / 31, z / 31) * 9;
  const here = smooth((SITE.edge - Math.hypot(x - SITE.x, z - SITE.z)) / (SITE.edge - SITE.full));
  const flat = [SUMP, KETTLES].map((s) => smooth((s.edge - Math.hypot(x - s.x, z - s.z) + lumps(x / 17, z / 17) * 4) / (s.edge - s.full)));
  const wild = 1 - Math.max(here, ...flat);
  let y = floor;
  // Up from the road by gentle banks, never near the surface, to rolling country.
  y += 24 * (1 - Math.exp(-Math.max(0, out) / 34));
  y += wild * (lumps(x / 58 + 7, z / 58) * 9 * smooth((away - 12) / 50) + lumps(x / 21, z / 21 + 9) * 3.2);
  // Ledges, where harder rock stands out of the slopes.
  const step = 7;
  const [low, part] = [Math.floor(y / step), y / step - Math.floor(y / step)];
  y += wild * ((low + smooth((part - 0.5) * 2.4 + 0.5)) * step - y) * 0.75 * smooth(lumps(x / 43 + 20, z / 43) * 1.6 + 0.5);
  for (const c of CRATERS) {
    if (Math.abs(x - c.x) > c.wide * 2.2 || Math.abs(z - c.z) > c.wide * 2.2) continue;
    const r = Math.hypot(x - c.x, z - c.z) / c.wide + lumps(x / 9, z / 9 + 30) * 0.08;
    if (r < 2) y += wild * (5 * Math.exp(-(((r - 1) / 0.2) ** 2)) - c.deep * smooth((1 - r) / 0.45));
  }
  for (const r of RIFTS) {
    const [dx, dz] = [x - r.x, z - r.z];
    if (dx * dx + dz * dz > (r.long / 2 + 12) ** 2) continue;
    const u = dx * Math.cos(r.way) + dz * Math.sin(r.way);
    const v = -dx * Math.sin(r.way) + dz * Math.cos(r.way) + Math.sin(u / 11) * 4 + lumps(u / 7, r.x) * 1.5;
    y -= wild * r.deep * smooth((r.wide - Math.abs(v)) / (r.wide * 0.55)) * smooth((r.long / 2 - Math.abs(u)) / 18);
  }
  // A low mound under each vent.
  for (const v of VOICES) if (v.kind === 'vent') y += 4 * smooth(1 - Math.hypot(x - v.x, z - v.z) / 11);
  y += lumps(x / 11, z / 11 + 9) * 1.1;
  if (here) y += (siteFloor(x, z) + lumps(x / 11, z / 11 + 9) * 1.1 - y) * here;
  for (const [i, s] of [SUMP, KETTLES].entries()) if (flat[i]) y += (s.floor + lumps(x / 9, z / 9 + 9) * 0.35 - y) * flat[i]!;
  const rim = Math.hypot(x - KETTLES.x, z - KETTLES.z);
  if (rim < 100) {
    // The Kettles lie in a bowl, with a broken rim, and each has built itself a mound.
    y += 15 * Math.exp(-(((rim - 66) / 9) ** 2)) * smooth(lumps(x / 24, z / 24 + 3) * 1.4 + 0.7);
    for (const g of GEYSERS) y += 1.3 * Math.exp(-(((x - g.x) ** 2 + (z - g.z) ** 2) / 9));
  }
  if (z < GULF.z0 - 12 || z > GULF.z1 + 12 || x < GULF.x0 - 12 || x > GULF.x1 + 12) return y;
  const ragged = lumps(x / 13, z / 13 + 50) * 5 + lumps(x / 6, z / 6 + 70) * 2;
  const inside = Math.min((z - GULF.z0 + ragged) / 15, (GULF.z1 - z + ragged) / 22, (x - GULF.x0 + ragged) / 20, (GULF.x1 - x + ragged) / 20);
  return y - GULF.deep * smooth(inside);
}

let pillars: Stack[] | undefined;
/** Every pillar in the sea: some alone, some in crowds a sub can hide among. */
export function stacks(): Stack[] {
  if (pillars) return pillars;
  pillars = [...IN_THE_WAY];
  let seed = 905;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let tries = 0; tries < 600 && pillars.length < 120; tries++) {
    const m = MARKS[Math.floor(random() * MARKS.length)]!;
    const aside = (random() < 0.5 ? -1 : 1) * (24 + random() ** 1.4 * 95);
    const [cx, cz] = [m.x - m.dz * aside, m.z + m.dx * aside];
    const crowd = random() < 0.4 ? 3 + Math.floor(random() * 4) : 1;
    for (let k = 0; k < crowd; k++) {
      const [x, z] = [cx + (k ? (random() - 0.5) * 40 : 0), cz + (k ? (random() - 0.5) * 40 : 0)];
      // The road, the start, the wreck and the vents are left clear, and so is the straight way to the bell, which is how most people go.
      const along = Math.min(1, Math.max(0, (x * BELL.x + z * BELL.z) / (BELL.x ** 2 + BELL.z ** 2)));
      if (Math.hypot(x - BELL.x * along, z - BELL.z * along) < 27) continue;
      if (nearest(x, z).away < 22 || Math.hypot(x - START.x, z - START.z) < 45 || Math.hypot(x - SITE.x, z - SITE.z) < 90) continue;
      if (VOICES.some((v) => Math.hypot(x - v.x, z - v.z) < 24)) continue;
      const tall = 10 + random() ** 1.6 * 48;
      pillars.push({ x, z, top: Math.min(-9, landAt(x, z) + tall), wide: 1.5 + random() ** 2 * 6, steep: 3 + random() * 4 });
    }
  }
  // The rest of the sea, about the two newer roads. The first of them keep to where they always were, unless they would stand in the way.
  const others = [ROADS.sump, ROADS.kettles] as const;
  const clear = ({ x, z }: { x: number; z: number }) => others.every((road, i) => {
    const s = [SUMP, KETTLES][i]!;
    const along = Math.min(1, Math.max(0, (x * s.x + z * s.z) / (s.x ** 2 + s.z ** 2)));
    return Math.hypot(x - s.x * along, z - s.z * along) > 27 && Math.hypot(x - s.x, z - s.z) > 84 && !road.some((m) => Math.hypot(x - m.x, z - m.z) < 22);
  });
  pillars = pillars.filter(clear);
  for (let tries = 0; tries < 110; tries++) {
    const road = others[tries % 2]!;
    const m = road[Math.floor(random() * road.length)]!;
    const aside = (random() < 0.5 ? -1 : 1) * (26 + random() ** 1.4 * 70);
    const at = { x: m.x - m.dz * aside + (random() - 0.5) * 20, z: m.z + m.dx * aside + (random() - 0.5) * 20 };
    const [tall, wide, steep] = [10 + random() ** 1.6 * 44, 1.5 + random() ** 2 * 5, 3 + random() * 4];
    const along = Math.min(1, Math.max(0, (at.x * BELL.x + at.z * BELL.z) / (BELL.x ** 2 + BELL.z ** 2)));
    if (!clear(at) || nearest(at.x, at.z).away < 22 || Math.hypot(at.x - START.x, at.z - START.z) < 45 || Math.hypot(at.x - BELL.x * along, at.z - BELL.z * along) < 27) continue;
    pillars.push({ ...at, top: Math.min(-9, landAt(at.x, at.z) + tall), wide, steep });
  }
  return pillars;
}

/** Ground heights, row by row along z. Worked out the first time anyone asks. */
export function heights(): Float32Array {
  if (grid) return grid;
  grid = new Float32Array(GRID.wide * GRID.deep);
  for (let j = 0; j < GRID.deep; j++) for (let i = 0; i < GRID.wide; i++) {
    const [x, z] = [GRID.x0 + i * GRID.cell, GRID.z0 + j * GRID.cell];
    // Cliffs shut the sea in, far beyond where anyone has reason to go.
    const edge = Math.min(i, j, GRID.wide - 1 - i, GRID.deep - 1 - j) * GRID.cell + lumps(x / 17, z / 17) * 9;
    grid[j * GRID.wide + i] = Math.min(RIM, landAt(x, z) + Math.max(0, 62 - edge) * 5);
  }
  for (const s of stacks()) {
    const reach = s.wide + 90 / s.steep + 4;
    const [i0, i1] = [s.x - reach, s.x + reach].map((x) => Math.min(GRID.wide - 1, Math.max(0, Math.round((x - GRID.x0) / GRID.cell)))) as [number, number];
    const [j0, j1] = [s.z - reach, s.z + reach].map((z) => Math.min(GRID.deep - 1, Math.max(0, Math.round((z - GRID.z0) / GRID.cell)))) as [number, number];
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const [x, z] = [GRID.x0 + i * GRID.cell, GRID.z0 + j * GRID.cell];
      // Buttresses and hollows, and ledges on the way down.
      const out = Math.hypot(x - s.x, z - s.z) + lumps(x / 5, z / 5) * 1.6 + lumps(x / 8 + s.x, z / 8) * 2.6;
      const down = Math.max(0, out - s.wide) * s.steep;
      const at = j * GRID.wide + i;
      grid[at] = Math.max(grid[at]!, s.top + lumps(x / 4, z / 4) * 1.5 - down - Math.sin(down / 3.4 + s.x) * 2.6);
    }
  }
  return grid;
}

/** The same with the wreck and the ruins on it, for anything that only sees outlines: sonar, and dirty windows. */
export function tops(): Float32Array {
  if (roofs) return roofs;
  roofs = Float32Array.from(heights());
  for (const b of [...beads(), ...ruinBeads()]) {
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
  const wreck = wreckGap(x, y, z) ?? ruinGap(x, y, z);
  if (wreck && wreck.gap < (y - groundAt(x, z)) / long) return wreck;
  return { gap: (y - groundAt(x, z)) / long, nx: -sx / long, ny: 1 / long, nz: -sz / long };
}

/** How the water itself moves: gently along the road, wandering from side to side. */
export function driftAt(x: number, z: number, speed: number): { x: number; z: number } {
  const { index } = nearest(x, z);
  const { dx, dz, runs } = EVERY[index]!;
  const strength = speed * runs;
  const aside = Math.sin(index * 0.21) * 0.35;
  return { x: (dx - dz * aside) * strength, z: (dz + dx * aside) * strength };
}
