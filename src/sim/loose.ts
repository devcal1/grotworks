import { TUNING } from '../tuning.ts';
import type { LooseKind } from './level.ts';
import { type Body, pushOut, STEP, type Surroundings } from './movement.ts';

/** Something lying about that water can carry off. Goblins shove it aside but never trip on it. */
export interface Loose {
  kind: LooseKind;
  x: number; y: number; z: number;
  yaw: number;
  /** Is it afloat? Browsers bob and tilt it. */
  afloat: boolean;
  vx: number; vz: number;
}

/** Width, height, and how much of it sits under water. */
const SHAPE: Record<LooseKind, { radius: number; height: number; draught: number }> = {
  keg: { radius: 0.21, height: 0.5, draught: 0.24 },
  bucket: { radius: 0.17, height: 0.28, draught: 0.12 },
  box: { radius: 0.24, height: 0.36, draught: 0.16 },
  bottle: { radius: 0.08, height: 0.22, draught: 0.07 },
};

export function stepLoose(items: Loose[], bodies: Iterable<Body>, around: Surroundings, time: number): void {
  for (const [i, item] of items.entries()) {
    const { radius, height, draught } = SHAPE[item.kind];
    const water = around.waterAt(item.x, item.y, item.z);
    let floor = -Infinity;
    let roof = Infinity;
    for (const b of around.boxes) {
      if (item.x <= b.x0 || item.x >= b.x1 || item.z <= b.z0 || item.z >= b.z1) continue;
      if (b.y1 <= item.y + 0.3) floor = Math.max(floor, b.y1);
      else if (b.y0 > item.y) roof = Math.min(roof, b.y0);
    }
    const rides = Math.min(water - draught, roof - height);
    item.afloat = rides > floor + 0.005;
    const rest = item.afloat ? rides : floor;
    // Bobs up briskly but falls no faster than a fall.
    item.y += Math.max(-4 * STEP, Math.min(1.5 * STEP, rest - item.y));

    let wantX = 0;
    let wantZ = 0;
    if (item.afloat) {
      const current = around.currentAt(item.x, item.y, item.z);
      // A slow wander of its own, so a flooded room is never still.
      wantX = current.x + Math.sin(time * 0.23 + i * 2.4) * 0.12;
      wantZ = current.z + Math.cos(time * 0.19 + i * 1.7) * 0.12;
      item.yaw += (0.12 * Math.sin(time * 0.3 + i) + (item.vx - item.vz) * 0.3) * STEP;
    }
    const steep = Math.hypot(around.slope.x, around.slope.z);
    if (!item.afloat && steep > TUNING.lean.slideAt) {
      wantX = around.slope.x * TUNING.lean.slide;
      wantZ = around.slope.z * TUNING.lean.slide;
    }
    const grip = 1 - Math.exp(-(item.afloat ? 1.6 : 7) * STEP);
    item.vx += (wantX - item.vx) * grip;
    item.vz += (wantZ - item.vz) * grip;

    const shove = (x: number, z: number, reach: number, strength: number) => {
      const dx = item.x - x;
      const dz = item.z - z;
      const gap = Math.hypot(dx, dz);
      if (gap >= reach || gap < 1e-4) return;
      item.vx += (dx / gap) * strength * (1 - gap / reach);
      item.vz += (dz / gap) * strength * (1 - gap / reach);
    };
    for (const body of bodies) {
      if (body.y < item.y + height && body.y + 1 > item.y) shove(body.x, body.z, radius + TUNING.goblin.radius, 1.6);
    }
    for (const other of items) {
      if (other !== item && Math.abs(other.y - item.y) < 0.4) shove(other.x, other.z, radius + SHAPE[other.kind].radius, 0.5);
    }

    if (Math.abs(item.vx) + Math.abs(item.vz) < 0.004 && Math.abs(rest - item.y) < 0.004) continue;
    // Floats over sills once the water is high enough; otherwise the lip stops it.
    const next = pushOut(around.boxes, item.x + item.vx * STEP, item.z + item.vz * STEP, radius, item.y + 0.03, item.y + Math.min(height, 0.3));
    item.vx = (next.x - item.x) / STEP;
    item.vz = (next.z - item.z) / STEP;
    [item.x, item.z] = [next.x, next.z];
  }
}
