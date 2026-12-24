/**
 * The shallow sea at the race's far end, and the wreck in it: a goblin merchantman on her side, mostly ribs.
 * She is made of round bones and flat boards, which divers bump into and the browser draws, so what looks solid is.
 * Places on her are `u` metres towards her bow, `v` up from her keel, and `w` to her starboard.
 */
import { TUNING } from '../tuning.ts';
import { ROCKS, TURN } from './course.ts';
import type { Gap, Place, Waters } from './diving.ts';
import { seaAt } from './ocean.ts';
import { BLOCK, ENDS, KEEL, LADDER, type Sailing, SHEER } from './ship.ts';

const S = TUNING.shallows;

/** Her middle, which way her bow points, and how far she has rolled over. Clear of the far light's rock and the way round it. */
export const WRECK = { x: TURN.x - 12, z: TURN.z + 48, heading: 0.45, roll: 0.42, reach: 19 };

const near = ROCKS.filter((r) => Math.hypot(r.x - WRECK.x, r.z - WRECK.z) < 230);
/** The sea's floor: a sandy shelf about the light, falling away on every side, with rocks standing on it. */
export function groundAt(x: number, z: number): number {
  const out = Math.min(Math.hypot(x - WRECK.x, z - WRECK.z), Math.hypot(x - TURN.x, z - TURN.z));
  const part = Math.min(1, Math.max(0, (out - S.wide) / S.wide));
  let y = -S.deep - S.falls * part * part * (3 - 2 * part) + Math.sin(x * 0.11 + 1) * Math.cos(z * 0.13) * 0.55 + Math.sin(x * 0.31 - z * 0.27) * 0.16;
  for (const r of near) y = Math.max(y, Math.min(r.high, (r.r - Math.hypot(x - r.x, z - r.z)) * 1.5));
  return y;
}

const FOOT = groundAt(WRECK.x, WRECK.z);
/** A place on the wreck as a place in the world. */
export function onWreck(u: number, v: number, w: number): Place {
  const [cr, sr, ch, sh] = [Math.cos(WRECK.roll), Math.sin(WRECK.roll), Math.cos(WRECK.heading), Math.sin(WRECK.heading)];
  const [y, a] = [v * cr - w * sr, v * sr + w * cr];
  return { x: WRECK.x + u * ch - a * sh, y: FOOT + y, z: WRECK.z + u * sh + a * ch };
}

/** Something round between two places. */
export interface Bone { a: Place; b: Place; r: number }
/** Something flat: its middle, half of it one way and half of it the other, and half its thickness. */
export interface Board { at: Place; u: Place; v: Place; thick: number }

/** Half her width at a place along her, and how a rib goes: out along the floor, round the bilge, and up. */
const beam = (u: number) => 3.7 * Math.max(0.12, 1 - Math.abs((u + 1) / 13) ** 2.8) ** 0.7;
const rib = (u: number, side: number, part: number): [number, number, number] => {
  const turn = part * Math.PI * 0.5;
  return [u, 0.25 + (1 - Math.cos(turn)) * 4.4, side * beam(u) * Math.sin(turn) ** 0.75];
};
/** How much of each rib is left, from the stern forward: to port, and to starboard, which she lies on. */
const LEFT: [number, number][] = [[1, 0.9], [1, 1], [0.95, 0.8], [0.62, 0.9], [0.5, 0.7], [0.4, 0.85], [0.72, 1], [0.95, 0.75], [1, 0.95], [0.9, 1]];

export const BONES: Bone[] = [
  { a: onWreck(-12, 0.2, 0), b: onWreck(10.5, 0.2, 0), r: 0.34 },
  // Her stem, and her sternpost.
  { a: onWreck(10.5, 0.2, 0), b: onWreck(13.4, 5.4, 0), r: 0.3 },
  { a: onWreck(-11.6, 0.2, 0), b: onWreck(-12.4, 5.2, 0), r: 0.26 },
  ...LEFT.flatMap((left, i) => [-1, 1].flatMap((side, k) => {
    const u = -10.4 + i * 2.2;
    return Array.from({ length: 4 }, (_, n): Bone => ({ a: onWreck(...rib(u, side, (n / 4) * left[k]!)), b: onWreck(...rib(u, side, ((n + 1) / 4) * left[k]!)), r: 0.17 }));
  })),
  // The mast's stump, the mast, which fell over her side, and its yard.
  { a: onWreck(1.4, 0.3, 0), b: onWreck(1.6, 4.6, 0.1), r: 0.27 },
  { a: onWreck(2.2, 4.7, -2), b: { x: onWreck(6, 0, -15).x, y: FOOT + 0.35, z: onWreck(6, 0, -15).z }, r: 0.24 },
];

/** Planking still on her: from one rib to another, from one part of the way up to another. */
const plank = (u0: number, u1: number, side: number, p0: number, p1: number): Board => {
  const [a, b, c] = [rib(u0, side, p0), rib(u1, side, p0), rib(u0, side, p1)].map((p) => onWreck(...p)) as [Place, Place, Place];
  const d = onWreck(...rib(u1, side, p1));
  const mid = (...all: Place[]) => ({ x: all.reduce((s, p) => s + p.x, 0) / all.length, y: all.reduce((s, p) => s + p.y, 0) / all.length, z: all.reduce((s, p) => s + p.z, 0) / all.length });
  const half = (p: Place, q: Place) => ({ x: (q.x - p.x) / 2, y: (q.y - p.y) / 2, z: (q.z - p.z) / 2 });
  return { at: mid(a, b, c, d), u: half(mid(a, c), mid(b, d)), v: half(mid(a, b), mid(c, d)), thick: 0.09 };
};
const flat = (u0: number, u1: number, up: number, w: number): Board => {
  const [o, a, b] = [onWreck((u0 + u1) / 2, up, 0), onWreck(u1, up, 0), onWreck((u0 + u1) / 2, up, w)];
  return { at: o, u: { x: a.x - o.x, y: a.y - o.y, z: a.z - o.z }, v: { x: b.x - o.x, y: b.y - o.y, z: b.z - o.z }, thick: 0.1 };
};
export const BOARDS: Board[] = [
  // Her stern keeps a good deal of its planking, and a cabin's worth of deck to swim in under.
  ...[-1, 1].flatMap((side) => [0, 1, 2].flatMap((i) => [0.3, 0.55, 0.78].filter((_, k) => !(side < 0 && i === 2 && k > 0)).map((p) => plank(-10.4 + i * 2.2, -8.2 + i * 2.2, side, p, p + 0.21)))),
  flat(-10.6, -6.2, 3.5, 2.5),
  // Some low down amidships, and the round of her bow.
  plank(-1.6, 0.6, 1, 0.3, 0.55), plank(0.6, 2.8, 1, 0.3, 0.6), plank(2.8, 5, 1, 0.35, 0.65),
  ...[-1, 1].flatMap((side) => [0.35, 0.62].map((p) => plank(5, 7.2, side, p, p + 0.25))), plank(7.2, 9.4, 1, 0.35, 0.65), plank(7.2, 9.4, -1, 0.35, 0.65),
];

const dot = (a: Place, b: Place) => a.x * b.x + a.y * b.y + a.z * b.z;
const sizes = BOARDS.map((b) => [dot(b.u, b.u), dot(b.v, b.v)] as const);
const clamp = (n: number, low: number, high: number) => Math.min(high, Math.max(low, n));

/** Roughly how far a place is from rock, sand or timber, and which way is out. */
export function clearance(x: number, y: number, z: number): Gap {
  const e = 0.4;
  const [sx, sz] = [(groundAt(x + e, z) - groundAt(x - e, z)) / (2 * e), (groundAt(x, z + e) - groundAt(x, z - e)) / (2 * e)];
  const long = Math.hypot(sx, 1, sz);
  let best: Gap = { gap: (y - groundAt(x, z)) / long, nx: -sx / long, ny: 1 / long, nz: -sz / long };
  if (Math.hypot(x - WRECK.x, z - WRECK.z) > WRECK.reach + 3) return best;
  /** The nearest place on something, and how thick it is there. */
  const consider = (px: number, py: number, pz: number, thick: number) => {
    const [dx, dy, dz] = [x - px, y - py, z - pz];
    const far = Math.max(Math.hypot(dx, dy, dz), 1e-6);
    if (far - thick < best.gap) best = { gap: far - thick, nx: dx / far, ny: dy / far, nz: dz / far };
  };
  for (const { a, b, r } of BONES) {
    const [ux, uy, uz] = [b.x - a.x, b.y - a.y, b.z - a.z];
    const t = clamp(((x - a.x) * ux + (y - a.y) * uy + (z - a.z) * uz) / (ux * ux + uy * uy + uz * uz), 0, 1);
    consider(a.x + ux * t, a.y + uy * t, a.z + uz * t, r);
  }
  for (const [i, { at, u, v, thick }] of BOARDS.entries()) {
    const d = { x: x - at.x, y: y - at.y, z: z - at.z };
    const [s, t] = [clamp(dot(d, u) / sizes[i]![0], -1, 1), clamp(dot(d, v) / sizes[i]![1], -1, 1)];
    consider(at.x + u.x * s + v.x * t, at.y + u.y * s + v.y * t, at.z + u.z * s + v.z * t, thick);
  }
  return best;
}

/** Thickness of the ship's timbers. */
const SKIN = 0.16;
/** How far a place in the ship's coordinates is from her outside, and which way is out. */
export function hullGap(p: Place, thick = 0): Gap {
  const past = p.x < ENDS.aft ? p.x - ENDS.aft : p.x > ENDS.fore ? p.x - ENDS.fore : 0;
  const side = Math.sign(p.z) || 1;
  const half = SHEER.halfAt(p.x, p.y);
  if (past || p.y <= KEEL || half <= 0.02) {
    const [dy, dz] = [Math.min(0, p.y - KEEL), side * Math.max(0, Math.abs(p.z) - SHEER.halfAt(p.x - past * 1.02, p.y))];
    const far = Math.max(Math.hypot(past, dy, dz), 1e-6);
    return { gap: far - SKIN - thick, nx: past / far, ny: dy / far, nz: dz / far };
  }
  const e = 0.02;
  const [gx, gy] = [(SHEER.halfAt(p.x - e, p.y) - SHEER.halfAt(p.x + e, p.y)) / (2 * e), (SHEER.halfAt(p.x, p.y - e) - SHEER.halfAt(p.x, p.y + e)) / (2 * e)];
  const steep = Math.hypot(gx, gy, 1);
  return { gap: (Math.abs(p.z) - half) / steep - SKIN - thick, nx: gx / steep, ny: gy / steep, nz: side / steep };
}

/** The sea round a ship as it is at this moment. The swell above rocks everything below to and fro. */
export function shallows(ship: Sailing): Waters {
  const surge = Math.sin(ship.clock * 0.7) * S.surge * (0.3 + ship.storm);
  const { way } = TUNING.ocean.waves[0]!;
  return {
    clearance, hullGap,
    driftAt: () => ({ x: Math.cos(way) * surge, z: Math.sin(way) * surge }),
    ceilingAt: (x, z) => seaAt(x, z, ship.clock, ship.storm, ship.rogue) - TUNING.diver.ceiling,
    mouth: LADDER.foot, block: BLOCK, hangs: S.hangs,
  };
}
