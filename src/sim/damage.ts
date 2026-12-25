import { TUNING } from '../tuning.ts';
import { type Hull, type Mount, outOf, ROUND } from './hull.ts';
import type { Level, Panel } from './level.ts';
import type { Body } from './movement.ts';
import { bodyHeight } from './movement.ts';
import type { Part } from './parts.ts';

const L = TUNING.leaks;

export interface Leak extends Mount {
  id: number;
  room: number;
  /** 0 is the first drip, 1 a full breach. */
  size: number;
  /** How far along the repair is, 0 to 1. */
  fixed: number;
  /** What has to be fitted before it can be hammered shut, or null once that is done. */
  needs: Part | null;
  /** Is it torn iron, and not split planking? */
  iron: boolean;
  /** How well it is stuffed with rags, 0 to 1. They work loose. */
  rags: number;
}

/** A mended leak. It stays for the rest of the dive. */
export type Patch = Pick<Leak, 'id' | 'iron' | keyof Mount>;

/** Cubic metres a second. */
export const inflow = (leak: Leak) => L.fullRate * (0.02 + 0.98 * leak.size ** 2) * (1 - 0.6 * leak.fixed) * (1 - TUNING.parts.rags.stops * leak.rags);

/** A spot on a panel: `along` it and `up` it, each 0 to 1. */
export const spotOn = (p: Panel, along: number, up: number, hull: Hull = ROUND) =>
  ({ ...hull.mountAt(p.x0 + (p.x1 - p.x0) * along, p.y0 + (p.y1 - p.y0) * up, p.side), room: p.room });

/** Where a leak might be. */
export type Spot = Mount & { room: number };

/** Choose a fresh place on the hull, clear of other leaks and, if it can be, of old patches. */
export function findSpot(level: Level, leaks: Leak[], patches: Patch[], random: () => number): Spot | null {
  const total = level.panels.reduce((sum, p) => sum + (p.x1 - p.x0) + 0.8, 0);
  let spare: Spot | null = null;
  for (let attempt = 0; attempt < 40; attempt++) {
    let pick = random() * total;
    const panel = level.panels.find((p) => (pick -= p.x1 - p.x0 + 0.8) < 0) ?? level.panels[0]!;
    const spot = spotOn(panel, random(), random(), level.hull);
    const gap = (o: { x: number; y: number; z: number }) => Math.hypot(o.x - spot.x, o.y - spot.y, o.z - spot.z);
    if (leaks.some((l) => gap(l) < 0.9)) continue;
    spare = spot;
    if (patches.every((p) => gap(p) > 0.5)) return spare;
  }
  return spare;
}

/** How fast a jet leaves the hull, and how far it has dropped by a given distance out, if it leaves at a `tilt`. */
export const jetSpeed = (size: number) => 3 + 5 * size;
export const jetDrop = (size: number, out: number, tilt: number) => (4.9 * out * out) / (jetSpeed(size) * Math.cos(tilt)) ** 2 - out * Math.tan(tilt);

/** Is this goblin standing in the leak's jet? */
export function inJet(leak: Leak, water: number, body: Body): boolean {
  if (leak.size < L.jetAt || leak.fixed > 0.6 || leak.rags > 0.5 || water > leak.y) return false;
  const n = outOf(leak);
  const dx = body.x - leak.x;
  const dz = body.z - leak.z;
  const out = dx * n.x + dz * n.z;
  const aside = Math.abs(dx * n.z - dz * n.x);
  if (out < 0 || out > L.jetReach * leak.size || aside > L.jetWidth) return false;
  const y = leak.y - jetDrop(leak.size, out, leak.tilt);
  return y > body.y && y < body.y + bodyHeight(body.crouched);
}
