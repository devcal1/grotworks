import { TUNING } from '../tuning.ts';
import { ASHORE } from './hull.ts';
import type { Box, LooseKind } from './level.ts';
import { type Body, bodyHeight, eyeHeight, pushOut, STEP, type Surroundings } from './movement.ts';

/** Something lying about that can be picked up and thrown, or that water can carry off. Goblins shove it aside but never trip on it. */
export interface Loose {
  kind: LooseKind;
  x: number; y: number; z: number;
  yaw: number;
  /** Is it afloat? Browsers bob and tilt it. */
  afloat: boolean;
  /** The goblin carrying it, 0 for nobody, or BURNT once it is gone for good. */
  by: number;
  vx: number; vy: number; vz: number;
  /** Who threw it, until it lands. Browsers are not told. */
  thrown: number;
  /** A bucket with water in it, or powder that has got wet. */
  full: boolean;
  /** Lying still, so there is little to work out. Browsers are not told. */
  still: boolean;
}
export const BURNT = -1;

interface Shape {
  radius: number; height: number;
  /** How much of it sits under water. More than its height, and it sinks. */
  draught: number;
  /** How fast it leaves the hand, in metres a second. */
  throw: number;
  /** Slows whoever carries it. */
  heavy?: boolean;
  /** How much of the firebox it fills when burned. */
  burns?: number;
}
export const SHAPE: Record<LooseKind, Shape> = {
  cask: { radius: 0.26, height: 0.68, draught: 0.34, throw: 5, heavy: true, burns: 0.22 },
  crate: { radius: 0.31, height: 0.58, draught: 0.24, throw: 4.6, heavy: true, burns: 0.22 },
  keg: { radius: 0.21, height: 0.5, draught: 0.24, throw: 6.2, burns: 0.15 },
  box: { radius: 0.24, height: 0.36, draught: 0.16, throw: 6.8, burns: 0.12 },
  bucket: { radius: 0.17, height: 0.28, draught: 0.12, throw: 8.5, burns: 0.06 },
  bottle: { radius: 0.08, height: 0.22, draught: 0.07, throw: 11 },
  plank: { radius: 0.2, height: 0.09, draught: 0.05, throw: 7.5, burns: 0.08 },
  pan: { radius: 0.17, height: 0.1, draught: 0.04, throw: 10 },
  boot: { radius: 0.13, height: 0.24, draught: 0.1, throw: 10, burns: 0.03 },
  duck: { radius: 0.13, height: 0.22, draught: 0.05, throw: 10.5 },
  buoy: { radius: 0.3, height: 0.13, draught: 0.05, throw: 8 },
  fish: { radius: 0.16, height: 0.09, draught: 0.05, throw: 10.5 },
  skull: { radius: 0.14, height: 0.2, draught: 0.15, throw: 9.5 },
  ball: { radius: 0.13, height: 0.26, draught: 9, throw: 5, heavy: true },
  charge: { radius: 0.14, height: 0.3, draught: 0.16, throw: 8 },
  harpoon: { radius: 0.16, height: 0.1, draught: 9, throw: 7 },
  plate: { radius: 0.2, height: 0.07, draught: 9, throw: 6 },
  coil: { radius: 0.13, height: 0.16, draught: 9, throw: 8 },
  drummer: { radius: 0.15, height: 0.42, draught: 0.24, throw: 6.5 },
  flare: { radius: 0.09, height: 0.34, draught: 0.2, throw: 8.5 },
  gnome: { radius: 0.17, height: 0.56, draught: 9, throw: 7.5 },
  brick: { radius: 0.15, height: 0.16, draught: 9, throw: 7.5, burns: 0.35 },
};

export const laid = (item: { kind: LooseKind; x: number; y: number; z: number; stored?: boolean }, i: number): Loose =>
  ({ kind: item.kind, x: item.x, y: item.y, z: item.z, yaw: i * 2.1, afloat: false, by: item.stored ? BURNT : 0, vx: 0, vy: 0, vz: 0, thrown: 0, full: false, still: false });

/** Where a carried thing is: hugged to the chest. */
export function carriedAt(p: { x: number; y: number; z: number; yaw: number; crouched: boolean }, kind: LooseKind): { x: number; y: number; z: number } {
  const { radius, height } = SHAPE[kind];
  const out = 0.2 + radius * 0.8;
  return { x: p.x - Math.sin(p.yaw) * out, y: p.y + bodyHeight(p.crouched) * 0.52 - height / 2, z: p.z - Math.cos(p.yaw) * out };
}

/** Can a goblin go on carrying something? */
export const canCarry = (p: Body & { dead?: unknown }) => !p.out && !p.adrift && !p.lock && !p.dead && p.down === 0 && p.climbing === 0 && p.post < 0;

/** Send it off the way its carrier is looking, a little upwards. */
export function hurl(item: Loose, p: Body & { id: number }): void {
  const { throw: speed } = SHAPE[item.kind];
  const pitch = Math.min(1.3, p.pitch + 0.14);
  // From beside the eye, so that it goes where the eye points.
  const out = 0.2;
  Object.assign(item, {
    by: 0, thrown: p.id, still: false, x: p.x - Math.sin(p.yaw) * out, y: p.y + eyeHeight(p.crouched) - 0.12 - SHAPE[item.kind].height / 2, z: p.z - Math.cos(p.yaw) * out,
    vx: p.vx - Math.sin(p.yaw) * Math.cos(pitch) * speed, vy: Math.max(-3, p.vy * 0.5) + Math.sin(pitch) * speed, vz: p.vz - Math.cos(p.yaw) * Math.cos(pitch) * speed,
  });
}

/** Someone or something was struck by a thing in flight. */
export interface Clout { item: Loose; id: number | null; speed: number; vx: number; vz: number }

const T = TUNING.throwing;
/** Metres a second. */
const FASTEST = 14;

/** How far a thing may stray before its list of nearby boxes is made again. */
const STRAY = 0.6;
const lists = new WeakMap<Loose, { from: Box[]; x: number; z: number; near: Box[] }>();
/** The few boxes a thing could touch. There are dozens of things and well over a hundred boxes. */
function boxesNear(item: Loose, boxes: Box[], radius: number): Box[] {
  const kept = lists.get(item);
  if (kept && kept.from === boxes && Math.abs(kept.x - item.x) < STRAY && Math.abs(kept.z - item.z) < STRAY) return kept.near;
  // Room for the straying, and for the longest step after it.
  const reach = radius + STRAY + 0.6;
  const near = boxes.filter((b) => item.x > b.x0 - reach && item.x < b.x1 + reach && item.z > b.z0 - reach && item.z < b.z1 + reach);
  lists.set(item, { from: boxes, x: item.x, z: item.z, near });
  return near;
}

/** Move everything for one step. Returns what hit whom, and what landed hard. */
export function stepLoose(items: Loose[], bodies: (Body & { id: number; dead?: unknown })[], around: Surroundings, time: number): Clout[] {
  const clouts: Clout[] = [];
  const steep = Math.hypot(around.slope.x, around.slope.z);
  for (const [i, item] of items.entries()) {
    if (item.by === BURNT) continue;
    if (item.by) {
      const p = bodies.find((b) => b.id === item.by);
      if (p && canCarry(p)) {
        Object.assign(item, carriedAt(p, item.kind), { yaw: p.yaw, afloat: false, vx: p.vx, vy: 0, vz: p.vz });
        continue;
      }
      // Dropped where it was, but never inside a wall.
      if (p && !p.out) Object.assign(item, { x: p.x, z: p.z });
      Object.assign(item, { by: 0, still: false, vx: 0, vz: 0 });
    }
    const { radius, height, draught } = SHAPE[item.kind];
    const water = around.waterAt(item.x, item.y, item.z);
    const near = bodies.some((b) => Math.abs(b.x - item.x) < 0.8 && Math.abs(b.z - item.z) < 0.8 && Math.abs(b.y - item.y) < 1.4);
    if (item.still && !near && steep < TUNING.lean.slideAt && water < item.y + draught * 0.5) continue;
    const boxes = boxesNear(item, around.boxes, radius);
    let floor = -Infinity;
    let roof = Infinity;
    for (const b of boxes) {
      if (item.x <= b.x0 || item.x >= b.x1 || item.z <= b.z0 || item.z >= b.z1) continue;
      if (b.y1 <= item.y + 0.3) floor = Math.max(floor, b.y1);
      else if (b.y0 > item.y) roof = Math.min(roof, b.y0);
    }
    if (item.x < ASHORE) roof = Math.min(roof, around.hull.roofAt(item.x, radius));
    const rides = Math.min(water - draught, roof - height);
    const buoyed = rides > floor + 0.005;
    const flying = !buoyed && (item.vy > 0 || item.y > floor + 0.02) || (buoyed && item.y > rides + 0.12) || item.vy > 0.5;
    item.afloat = buoyed && !flying;
    const rest = buoyed ? rides : floor;
    const speed = Math.hypot(item.vx, item.vy, item.vz);
    if (flying) {
      item.vy = Math.max(-9, item.vy - TUNING.goblin.gravity * 0.75 * STEP);
      item.y += item.vy * STEP;
      if (item.y + height > roof) {
        item.y = roof - height;
        item.vy *= -0.2;
      }
      if (item.y <= rest) {
        if (!buoyed && item.vy < -1.6) {
          if (speed > T.loud) clouts.push({ item, id: null, speed, vx: 0, vz: 0 });
          item.vy *= -0.36;
          item.vx *= 0.62;
          item.vz *= 0.62;
        } else {
          // Water takes most of the speed out of it.
          if (buoyed) [item.vx, item.vz] = [item.vx * 0.4, item.vz * 0.4];
          item.vy = 0;
          item.thrown = 0;
        }
        item.y = buoyed ? Math.max(item.y, rest - 0.3) : rest;
      }
      item.yaw += (item.vx - item.vz) * 0.9 * STEP;
    } else {
      item.vy = 0;
      item.thrown = 0;
      // Bobs up briskly but falls no faster than a fall.
      item.y += Math.max(-4 * STEP, Math.min(1.5 * STEP, rest - item.y));
    }

    if (!flying) {
      let wantX = 0;
      let wantZ = 0;
      if (item.afloat) {
        const current = around.currentAt(item.x, item.y, item.z);
        // A slow wander of its own, so a flooded room is never still.
        wantX = current.x + Math.sin(time * 0.23 + i * 2.4) * 0.12;
        wantZ = current.z + Math.cos(time * 0.19 + i * 1.7) * 0.12;
        item.yaw += (0.12 * Math.sin(time * 0.3 + i) + (item.vx - item.vz) * 0.3) * STEP;
      } else if (steep > TUNING.lean.slideAt && item.x < ASHORE) {
        wantX = around.slope.x * TUNING.lean.slide;
        wantZ = around.slope.z * TUNING.lean.slide;
      }
      const grip = 1 - Math.exp(-(item.afloat ? 1.6 : 7) * STEP);
      item.vx += (wantX - item.vx) * grip;
      item.vz += (wantZ - item.vz) * grip;
    }

    const shove = (x: number, z: number, reach: number, strength: number) => {
      const dx = item.x - x;
      const dz = item.z - z;
      if (Math.abs(dx) >= reach || Math.abs(dz) >= reach) return;
      const gap = Math.hypot(dx, dz);
      if (gap >= reach || gap < 1e-4) return;
      item.vx += (dx / gap) * strength * (1 - gap / reach);
      item.vz += (dz / gap) * strength * (1 - gap / reach);
    };
    for (const body of bodies) {
      if (body.id === item.thrown || body.y >= item.y + height || body.y + bodyHeight(body.crouched) <= item.y) continue;
      if (flying && item.thrown && speed > T.hurts && body.down === 0 && !body.dead && Math.hypot(item.x - body.x, item.z - body.z) < radius + TUNING.goblin.radius) {
        clouts.push({ item, id: body.id, speed, vx: item.vx, vz: item.vz });
        [item.vx, item.vz, item.vy] = [item.vx * -0.25, item.vz * -0.25, 1];
      } else if (!flying) shove(body.x, body.z, radius + TUNING.goblin.radius, 1.6);
    }
    if (!flying) for (const other of items) {
      if (other !== item && other.by === 0 && Math.abs(other.y - item.y) < 0.4) shove(other.x, other.z, radius + SHAPE[other.kind].radius, 0.5);
    }

    item.still = !flying && !item.afloat && Math.abs(item.vx) + Math.abs(item.vz) < 0.004 && Math.abs(rest - item.y) < 0.004;
    if (item.still || (Math.abs(item.vx) + Math.abs(item.vz) < 0.004 && Math.abs(rest - item.y) < 0.004)) continue;
    // Floats over sills once the water is high enough; otherwise the lip stops it. Fast things go in short hops, so none passes through a wall.
    // Nothing goes faster than this, however it is squeezed.
    const rush = Math.hypot(item.vx, item.vz);
    if (rush > FASTEST) [item.vx, item.vz] = [(item.vx / rush) * FASTEST, (item.vz / rush) * FASTEST];
    const from = { x: item.x, z: item.z };
    const hops = Math.max(1, Math.ceil((Math.hypot(item.vx, item.vz) * STEP) / 0.1));
    for (let hop = 0; hop < hops; hop++) {
      const [dx, dz] = [(item.vx * STEP) / hops, (item.vz * STEP) / hops];
      const next = pushOut(boxes, item.x + dx, item.z + dz, radius, item.y + 0.03, item.y + Math.min(height, 0.3), item.y + 0.03, around.hull);
      if (flying) {
        // Off a wall it comes back, a little.
        const [lostX, lostZ] = [next.x - item.x - dx, next.z - item.z - dz];
        if (Math.hypot(lostX, lostZ) > 0.01 && speed > T.loud) clouts.push({ item, id: null, speed, vx: 0, vz: 0 });
        if (Math.abs(lostX) > 0.01) item.vx *= -0.35;
        if (Math.abs(lostZ) > 0.01) item.vz *= -0.35;
      }
      [item.x, item.z] = [next.x, next.z];
    }
    if (!flying) {
      // Walls take speed away. Being pushed out of one must never add any, or it builds up without end.
      const [vx, vz] = [(item.x - from.x) / STEP, (item.z - from.z) / STEP];
      const gained = Math.max(1, Math.hypot(vx, vz) / Math.max(1e-6, Math.min(rush, FASTEST)));
      [item.vx, item.vz] = [vx / gained, vz / gained];
    }
  }
  return clouts;
}

/** A thing's place and state as a few whole numbers, since there are dozens of them in every snapshot. */
export const packLoose = (items: Loose[]): number[] =>
  items.flatMap((l) => (l.by === BURNT ? [0, 0, 0, 0, -1] : [Math.round(l.x * 100), Math.round(l.y * 100), Math.round(l.z * 100), Math.round(l.yaw * 100), l.by * 4 + Number(l.full) * 2 + Number(l.afloat)]));

export const unpackLoose = (kinds: { kind: LooseKind }[], packed: number[]): Loose[] => kinds.map(({ kind }, i) => {
  const [x, y, z, yaw, state] = packed.slice(i * 5, i * 5 + 5) as [number, number, number, number, number];
  return { kind, x: x / 100, y: y / 100, z: z / 100, yaw: yaw / 100, afloat: state > 0 && state % 2 === 1, by: state < 0 ? BURNT : state >> 2, full: state > 0 && (state & 2) > 0, vx: 0, vy: 0, vz: 0, thrown: 0, still: false };
});
