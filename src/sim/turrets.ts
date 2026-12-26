/**
 * The aeroplane's three turrets. Everything a gunner can hit is kept in her own coordinates, as goblins are, so what is
 * under the crosshair in a browser is what is hit on the server. What there is to hit is in hunters.ts.
 */
import { TUNING } from '../tuning.ts';
import type { Place } from './diving.ts';
import { lookOf } from './gunnery.ts';
import { STEP } from './movement.ts';

const G = TUNING.raid.guns;

export interface Turret {
  /** Which way it points, as a goblin's yaw and pitch. */
  aim: number; lift: number;
  /** At 1 it stops, and is `jammed` until it has cooled. */
  heat: number;
  jammed: boolean;
  /** Shots fired. */
  bangs: number;
}

interface Mounting {
  name: string;
  /** Where the gunner's eyes are, out in the glass, and the muzzles, so far along from there. */
  eye: Place; long: number;
  /** Which way it faces at rest, how far round it goes from there, and how far down and up. */
  yaw: number; wide: number; low: number; high: number;
}
/** The one on top, the one underneath, and the one in the tail. In step with the posts in plane.ts. */
export const TURRETS: Mounting[] = [
  { name: 'top', eye: { x: -4.6, y: 2.4, z: 0 }, long: 1.5, yaw: Math.PI / 2, wide: Math.PI, low: -0.12, high: 1.45 },
  { name: 'belly', eye: { x: -6.2, y: -2.2, z: 0 }, long: 1.5, yaw: Math.PI / 2, wide: Math.PI, low: -1.45, high: 0.12 },
  { name: 'tail', eye: { x: -14.1, y: 1.0, z: 0 }, long: 1.5, yaw: Math.PI / 2, wide: 1.25, low: -0.95, high: 0.95 },
];
export const mounted = (): Turret[] => TURRETS.map((t) => ({ aim: t.yaw, lift: 0, heat: 0, jammed: false, bangs: 0 }));

const turn = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
/** Where a turret ends up pointing for somebody who looks that way, and whether that is where they are looking. */
export function laidTo(index: number, yaw: number, pitch: number): { aim: number; lift: number; bears: boolean } {
  const m = TURRETS[index]!;
  const off = turn(yaw - m.yaw);
  const [side, lift] = [Math.max(-m.wide, Math.min(m.wide, off)), Math.max(m.low, Math.min(m.high, pitch))];
  return { aim: m.yaw + side, lift, bears: side === off && lift === pitch };
}
/** Which of these a turret would hit, the nearest first, or -1. `size` is how big each is, and `slack` is for the server, which hears of an aim a little late. */
export function under(index: number, aim: number, lift: number, marks: (Place & { size: number })[], slack = 0): number {
  const { eye } = TURRETS[index]!;
  const look = lookOf(aim, lift);
  let [best, least] = [-1, G.range];
  for (const [i, m] of marks.entries()) {
    const [dx, dy, dz] = [m.x - eye.x, m.y - eye.y, m.z - eye.z];
    const along = dx * look.x + dy * look.y + dz * look.z;
    if (along < 1 || along > least) continue;
    if (Math.hypot(dx - look.x * along, dy - look.y * along, dz - look.z * along) < m.size + G.wide + G.spreads * along + slack) [best, least] = [i, along];
  }
  return best;
}
/** Can this one be pointed at a place? */
export function bearsOn(index: number, at: Place): { yaw: number; pitch: number; bears: boolean } {
  const { eye } = TURRETS[index]!;
  const [dx, dy, dz] = [at.x - eye.x, at.y - eye.y, at.z - eye.z];
  const [yaw, pitch] = [Math.atan2(-dx, -dz), Math.atan2(dy, Math.hypot(dx, dz))];
  return { yaw, pitch, bears: laidTo(index, yaw, pitch).bears };
}

/** One step for a gun, with somebody's finger on it or not. Returns true if it has just fired. `rest` is seconds since it last did. */
export function stepGun(t: Turret, firing: boolean, rest: number): boolean {
  t.heat = Math.max(0, t.heat - G.cools * STEP);
  if (t.jammed && t.heat <= G.cooled) t.jammed = false;
  if (!firing || t.jammed || rest < G.every) return false;
  t.bangs++;
  t.heat += G.heats + G.cools * G.every;
  if (t.heat >= 1) [t.heat, t.jammed] = [1, true];
  return true;
}
