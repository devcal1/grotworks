/**
 * What is left standing at Nether Sump and at the Kettles, as walls, beams and drums. art/sunk.py builds them over these
 * same shapes, and divers and the sub bump into them, so what looks solid is.
 */
import { Beads } from './beads.ts';
import type { Gap, Place } from './diving.ts';
import { CHORES, choresOf, from, KETTLES, SUMP } from './sites.ts';

/** A flat piece of building: `long` metres along `a` from `o` and `high` up `b`, and by `peak` higher in the middle, as a gable is. */
export interface Wall {
  site: 'sump' | 'kettles';
  o: Place; a: Place; b: Place;
  long: number; high: number; peak: number;
  /** What has gone: from and to along it, and from and to up it. */
  holes: [number, number, number, number][];
  of: 'wall' | 'roof' | 'floor' | 'stone';
  /** Which house it belongs to, for its colour. */
  house: number;
}
export interface Beam { site: 'sump' | 'kettles'; a: Place; b: Place; /** Half its thickness. */ r: number; /** `none` is for something art/sunk.py makes in its own way. */ of: 'post' | 'pipe' | 'iron' | 'none' }
/** A boiler or a chimney: a round thing from one place to another. */
export interface Drum { a: Place; b: Place; r: number; open: boolean }

export const WALLS: Wall[] = [];
export const BEAMS: Beam[] = [];
export const DRUMS: Drum[] = [];

const less = (p: Place, q: Place): Place => ({ x: p.x - q.x, y: p.y - q.y, z: p.z - q.z });
const size = (p: Place) => Math.hypot(p.x, p.y, p.z);
type At = (x: number, y: number, z: number) => Place;

/** A wall between two corners of a house, with a third corner to say which way is up. */
function wall(house: number, at: At, [p, q, r]: [number, number, number][], of: Wall['of'], peak = 0, holes: Wall['holes'] = []): void {
  const [o, along, up] = [at(...p!), at(...q!), at(...r!)];
  const [a, b] = [less(along, o), less(up, o)];
  const [long, high] = [size(a), size(b)];
  const unit = (v: Place, n: number): Place => ({ x: v.x / n, y: v.y / n, z: v.z / n });
  WALLS.push({ site: 'sump', o, a: unit(a, long), b: unit(b, high), long, high, peak, holes, of, house });
}

/** Somewhere in a house: along its front, up, and in from its middle, after it has sunk, leaned and tipped. */
function standing(u: number, w: number, turn: number, lean: number, tip: number, sunk: number): At {
  return (x, y, z) => {
    const [y1, z1] = [y * Math.cos(lean) - z * Math.sin(lean), y * Math.sin(lean) + z * Math.cos(lean)];
    const [x2, y2] = [x * Math.cos(tip) - y1 * Math.sin(tip), x * Math.sin(tip) + y1 * Math.cos(tip)];
    return from(SUMP, u + x2 * Math.cos(turn) - z1 * Math.sin(turn), w + x2 * Math.sin(turn) + z1 * Math.cos(turn), y2 - sunk);
  };
}

interface House { u: number; w: number; turn: number; lean: number; tip: number; sunk: number; wide: number; deep: number; tall: number; peak: number; /** Which slopes of its roof are left, front and back: all, half or none. */ roof: [number, number] }
/** Their fronts, at +z, are to the street. */
export const HOUSES: House[] = [
  { u: -16.5, w: -10.5, turn: 0.12, lean: 0.05, tip: -0.06, sunk: 0.3, wide: 6.4, deep: 5, tall: 2.9, peak: 2.6, roof: [1, 0.45] },
  { u: -5.5, w: -11.5, turn: -0.1, lean: -0.09, tip: 0.05, sunk: 0.5, wide: 5.4, deep: 5.2, tall: 3.9, peak: 2.4, roof: [0, 1] },
  { u: 5.5, w: -11, turn: 0.2, lean: 0.12, tip: 0.1, sunk: 0.9, wide: 6, deep: 4.8, tall: 2.8, peak: 3, roof: [0.5, 0] },
  { u: -14, w: 11.5, turn: Math.PI + 0.1, lean: 0.08, tip: 0.04, sunk: 0.4, wide: 5.6, deep: 5, tall: 3.4, peak: 2.6, roof: [0.4, 1] },
  { u: -2.5, w: 12.5, turn: Math.PI - 0.16, lean: -0.05, tip: -0.12, sunk: 0.7, wide: 6.6, deep: 5, tall: 2.7, peak: 2.4, roof: [0, 0.5] },
  { u: 9, w: 12, turn: Math.PI + 0.24, lean: 0.14, tip: -0.05, sunk: 0.6, wide: 5.2, deep: 4.8, tall: 4.1, peak: 2.6, roof: [1, 0] },
];
for (const [i, h] of HOUSES.entries()) {
  const at = standing(h.u, h.w, h.turn, h.lean, h.tip, h.sunk);
  const [x, z, t] = [h.wide / 2, h.deep / 2, h.tall];
  // The front has lost its door, and enough round it to swim through in a suit.
  wall(i, at, [[-x, 0, z], [x, 0, z], [-x, t, z]], 'wall', 0, [[x - 1.2, x + 1.2, 0, 2.5]]);
  wall(i, at, [[-x, 0, -z], [x, 0, -z], [-x, t, -z]], 'wall', 0, i % 2 ? [[0.5, 2.1, 1.2, 2.3]] : []);
  for (const s of [-1, 1]) wall(i, at, [[s * x, 0, -z], [s * x, 0, z], [s * x, t, -z]], 'wall', h.peak, s * (i % 2 ? 1 : -1) > 0 ? [[z - 0.6, z + 0.6, 1.3, 2.4]] : []);
  for (const [k, s] of [1, -1].entries()) {
    const left = h.roof[k]!;
    if (!left) continue;
    const over = 0.45;
    const drop = (h.peak / z) * over;
    wall(i, at, [[-x - over, t - drop, s * (z + over)], [x + over, t - drop, s * (z + over)], [-x - over, t + h.peak, 0]], 'roof', 0, left < 1 ? [[(h.wide + 2 * over) * left, h.wide + 2 * over, 0, 99]] : []);
  }
}

// The chapel, across the end of the street: a tower with its near side torn open, and a nave behind it with half a roof.
const CHAPEL = HOUSES.length;
{
  const tower = standing(19, 0, 0, 0.05, 0.03, 0.4);
  const [r, t] = [2.2, 10.5];
  wall(CHAPEL, tower, [[-r, 0, -r], [-r, 0, r], [-r, t, -r]], 'stone', 0, [[1, 3.4, 0, 2.9], [1.5, 2.9, 5.4, 7.4]]);
  wall(CHAPEL, tower, [[r, 0, -r], [r, 0, r], [r, t, -r]], 'stone', 0, [[0.9, 3.5, 0, 3.2]]);
  wall(CHAPEL, tower, [[-r, 0, -r], [r, 0, -r], [-r, t, -r]], 'stone', 0, [[1.5, 2.9, 5.4, 7.4]]);
  // This is where the bell came out.
  wall(CHAPEL, tower, [[-r, 0, r], [r, 0, r], [-r, t, r]], 'stone', 0, [[0.7, 4.4, 0, 5.2], [1.9, 4.4, 5, 8.6]]);
  for (const [p, q] of [[[-1, -1], [-1, 1]], [[1, -1], [1, 1]], [[-1, -1], [1, -1]], [[-1, 1], [1, 1]]] as const) {
    BEAMS.push({ site: 'sump', a: tower(p[0] * r, t, p[1] * r), b: tower(p[0] * r, t + 2.2, p[1] * r), r: 0.17, of: 'post' });
    BEAMS.push({ site: 'sump', a: tower(p[0] * r, t + 2.2, p[1] * r), b: tower(q[0] * r, t + 2.2, q[1] * r), r: 0.15, of: 'post' });
    // A slope of the spire: no height at its edges, and all of it in the middle.
    const [mx, mz] = [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
    wall(CHAPEL, tower, [[p[0] * (r + 0.3), t + 2.2, p[1] * (r + 0.3)], [q[0] * (r + 0.3), t + 2.2, q[1] * (r + 0.3)], [p[0] * (r + 0.3) - mx * 0.0125, t + 2.225, p[1] * (r + 0.3) - mz * 0.0125]], 'roof', 5.6);
  }
  const nave = standing(27, 0, 0, -0.04, -0.03, 0.5);
  const [x, z, h, peak] = [5.6, 3.6, 3.8, 3.2];
  for (const s of [-1, 1]) wall(CHAPEL, nave, [[-x, 0, s * z], [x, 0, s * z], [-x, h, s * z]], 'stone', 0, [[1.4, 2.5, 1.2, 3.1], [4.6, 5.7, 1.2, 3.1], s > 0 ? [7.4, 10.4, 0, 3.9] : [7.8, 8.9, 1.2, 3.1]]);
  wall(CHAPEL, nave, [[x, 0, -z], [x, 0, z], [x, h, -z]], 'stone', peak, [[2.8, 4.4, 3.2, 5.2]]);
  wall(CHAPEL, nave, [[-x, h - 0.3, -z - 0.35], [x + 0.3, h - 0.3, -z - 0.35], [-x, h + peak, 0]], 'roof', 0, [[6.2, 8.6, 1.6, 99]]);
}
/** Street lanterns hang from these. */
for (const i of choresOf('lantern')) {
  const c = CHORES[i]!;
  const foot = { x: c.x, y: SUMP.floor - 0.4, z: c.z };
  BEAMS.push({ site: 'sump', a: foot, b: { ...c, y: c.y + 0.75 }, r: 0.1, of: 'post' });
}

// The street organ.
for (const u of [-0.35, 0.35]) BEAMS.push({ site: 'sump', a: from(SUMP, u, 0, 0), b: from(SUMP, u, 0, 1.5), r: 0.25, of: 'none' });

// The works at the Kettles: a boiler on trestles, a chimney that has come down in the middle, and a frame with a steam hammer in it.
{
  const k: At = (x, y, z) => from(KETTLES, x, z, y);
  DRUMS.push({ a: k(-5, 3.1, -7), b: k(3, 3.5, -7), r: 1.7, open: false }, { a: k(4.6, -0.3, -8.4), b: k(5.4, 7.6, -8.9), r: 0.75, open: true }, { a: k(6.4, 0.5, -6.6), b: k(10.8, 0.6, -2.2), r: 0.75, open: true });
  const beam = (of: Beam['of'], r: number, a: [number, number, number], b: [number, number, number]) => BEAMS.push({ site: 'kettles', a: k(...a), b: k(...b), r, of });
  for (const x of [-4, -1, 2]) for (const s of [-1, 1]) beam('post', 0.17, [x, -0.5, -7 + s * 2.3], [x, 2.4, -7 + s * 1.3]);
  // The hammer's frame. The hammer itself goes up and down between its legs.
  for (const s of [-1, 1]) {
    beam('iron', 0.26, [2 + s * 2.2, -0.5, 3], [2 + s * 1.2, 6.4, 3]);
    beam('iron', 0.17, [2 + s * 1.9, -0.5, 4.8], [2 + s * 1.2, 5.6, 3.2]);
  }
  beam('iron', 0.3, [0.4, 6.4, 3], [3.6, 6.4, 3]);
  for (const x of [1.7, 2.3]) beam('none', 0.25, [x, 0, 3], [x, 0.8, 3]);
  // Pipes, from the boiler to each of the valves.
  const [, , , , a, b, c] = CHORES.map(({ x, z }) => ({ x, z }));
  const pipe = (points: Place[]) => { for (let i = 1; i < points.length; i++) BEAMS.push({ site: 'kettles', a: points[i - 1]!, b: points[i]!, r: 0.24, of: 'pipe' }); };
  const [low, end] = [KETTLES.floor + 0.55, KETTLES.floor + 0.95];
  pipe([k(-4.6, 2, -6), k(-7, 0.55, -4), { ...k(-9.5, 0.55, 2), y: low }, { ...a!, y: low }, { ...a!, y: end }]);
  pipe([k(3.2, 2.4, -8), k(6.6, 0.55, -10.4), { ...b!, y: low }, { ...b!, y: end }]);
  pipe([k(1, 1.9, -5.6), k(5.4, 0.55, -1), k(9.6, 0.55, 6), { ...c!, y: low }, { ...c!, y: end }]);
  // A gangway that went round it all, in two pieces.
  beam('post', 0.14, [-9.5, -0.4, -11], [-9.2, 3.4, -11]);
  beam('post', 0.14, [-6, -0.4, -11.4], [-6.2, 3.3, -11.2]);
  beam('post', 0.16, [-9.8, 3.4, -11], [-3, 3.1, -11.2]);
}

const [APART, RADIUS] = [0.4, 0.25];
/** How high a wall goes, this far along it. */
export const topOf = (w: Pick<Wall, 'long' | 'high' | 'peak'>, along: number) => w.high + w.peak * (1 - Math.abs((2 * along) / w.long - 1));

function solid(site: 'sump' | 'kettles'): Beads {
  const all: Place[] = [];
  for (const w of WALLS) {
    if (w.site !== site) continue;
    const across = Math.max(1, Math.round(w.long / APART));
    for (let i = 0; i <= across; i++) {
      const s = (i / across) * w.long;
      for (let t = 0; t <= topOf(w, s); t += APART) {
        if (w.holes.some(([s0, s1, t0, t1]) => s > s0 && s < s1 && t > t0 && t < t1)) continue;
        all.push({ x: w.o.x + w.a.x * s + w.b.x * t, y: w.o.y + w.a.y * s + w.b.y * t, z: w.o.z + w.a.z * s + w.b.z * t });
      }
    }
  }
  const line = (a: Place, b: Place, put: (p: Place, along: Place) => void) => {
    const d = less(b, a);
    const long = size(d);
    const steps = Math.ceil(long / APART);
    for (let i = 0; i <= steps; i++) put({ x: a.x + (d.x * i) / steps, y: a.y + (d.y * i) / steps, z: a.z + (d.z * i) / steps }, { x: d.x / long, y: d.y / long, z: d.z / long });
  };
  for (const b of BEAMS) if (b.site === site) line(b.a, b.b, (p) => all.push(p));
  if (site === 'kettles') for (const d of DRUMS) line(d.a, d.b, (p, n) => {
    // Two ways square to its length.
    const u = Math.abs(n.y) < 0.9 ? { x: -n.z, y: 0, z: n.x } : { x: n.y, y: -n.x, z: 0 };
    const m = size(u);
    const [ux, uy, uz] = [u.x / m, u.y / m, u.z / m];
    const [vx, vy, vz] = [n.y * uz - n.z * uy, n.z * ux - n.x * uz, n.x * uy - n.y * ux];
    const round = Math.ceil((d.r * Math.PI * 2) / APART);
    for (let i = 0; i < round; i++) {
      const [c, s] = [Math.cos((i / round) * Math.PI * 2) * (d.r - RADIUS), Math.sin((i / round) * Math.PI * 2) * (d.r - RADIUS)];
      all.push({ x: p.x + ux * c + vx * s, y: p.y + uy * c + vy * s, z: p.z + uz * c + vz * s });
    }
  });
  return new Beads(all, RADIUS);
}

const made: Partial<Record<'sump' | 'kettles', Beads>> = {};
const beadsOf = (site: 'sump' | 'kettles') => (made[site] ??= solid(site));
export const ruinBeads = (): Place[] => [...beadsOf('sump').all, ...beadsOf('kettles').all];

/** How far a place is from anything standing in either, or null if it is not close. */
export function ruinGap(x: number, y: number, z: number): Gap | null {
  for (const [site, at] of [['sump', SUMP], ['kettles', KETTLES]] as const) {
    if ((x - at.x) ** 2 + (z - at.z) ** 2 < 42 ** 2 && y < at.floor + 24 && y > at.floor - 6) return beadsOf(site).gap(x, y, z);
  }
  return null;
}
