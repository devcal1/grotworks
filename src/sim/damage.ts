import { TUNING } from '../tuning.ts';
import { type Facing, type Level, NORMAL } from './level.ts';
import type { Body } from './movement.ts';
import { bodyHeight } from './movement.ts';

const L = TUNING.leaks;

export interface Leak {
  id: number;
  x: number; y: number; z: number;
  faces: Facing;
  room: number;
  /** 0 is the first drip, 1 a full breach. */
  size: number;
  /** How far along the repair is, 0 to 1. */
  fixed: number;
}

/** A mended leak. It stays for the rest of the dive. */
export type Patch = Pick<Leak, 'id' | 'x' | 'y' | 'z' | 'faces'>;

/** Cubic metres a second. */
export const inflow = (leak: Leak) => L.fullRate * (0.02 + 0.98 * leak.size ** 2) * (1 - 0.6 * leak.fixed);

/** Choose a fresh place on the hull, clear of other leaks and, if it can be, of old patches. */
export function findSpot(level: Level, leaks: Leak[], patches: Patch[], random: () => number): Omit<Leak, 'id' | 'size' | 'fixed'> | null {
  const total = level.panels.reduce((sum, p) => sum + (p.u1 - p.u0) + 0.8, 0);
  let spare: Omit<Leak, 'id' | 'size' | 'fixed'> | null = null;
  for (let attempt = 0; attempt < 40; attempt++) {
    let pick = random() * total;
    const panel = level.panels.find((p) => (pick -= p.u1 - p.u0 + 0.8) < 0) ?? level.panels[0]!;
    const u = panel.u0 + random() * (panel.u1 - panel.u0);
    const y = panel.y0 + random() * (panel.y1 - panel.y0);
    const [x, z] = panel.faces[1] === 'z' ? [u, panel.at] : [panel.at, u];
    const gap = (o: { x: number; y: number; z: number }) => Math.hypot(o.x - x, o.y - y, o.z - z);
    if (leaks.some((l) => gap(l) < 0.9)) continue;
    spare = { x, y, z, faces: panel.faces, room: panel.room };
    if (patches.every((p) => gap(p) > 0.5)) return spare;
  }
  return spare;
}

/** How fast a jet leaves the hull, and how far it has dropped by a given distance out. */
export const jetSpeed = (size: number) => 3 + 5 * size;
export const jetDrop = (size: number, out: number) => (4.9 * out * out) / jetSpeed(size) ** 2;

/** Is this goblin standing in the leak's jet? */
export function inJet(leak: Leak, water: number, body: Body): boolean {
  if (leak.size < L.jetAt || leak.fixed > 0.6 || water > leak.y) return false;
  const n = NORMAL[leak.faces];
  const dx = body.x - leak.x;
  const dz = body.z - leak.z;
  const out = dx * n.x + dz * n.z;
  const aside = Math.abs(dx * n.z - dz * n.x);
  if (out < 0 || out > L.jetReach * leak.size || aside > L.jetWidth) return false;
  const y = leak.y - jetDrop(leak.size, out);
  return y > body.y && y < body.y + bodyHeight(body.crouched);
}
