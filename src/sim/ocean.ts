/**
 * The surface of the open sea, as one formula of place and time. The server floats ships on it and every
 * browser draws it, so nothing about the waves is ever sent but the clock and how wild the weather is.
 *
 * Each wave moves water in circles, which heaps it into sharp crests with long troughs between. A spot
 * of water that would lie at (u, v) on a calm sea is somewhere else on a rough one, so finding the
 * height at a place takes a few guesses.
 */
import { TUNING } from '../tuning.ts';

const O = TUNING.ocean;
const GRAVITY = 9.8;

export interface Wave {
  /** The way it travels. */
  x: number; z: number;
  long: number;
  /** Radians for each metre, and for each second. */
  k: number; w: number;
  /** Half its height in the calmest weather and in the worst. */
  calm: number; storm: number;
  phase: number;
}

export const WAVES: Wave[] = O.waves.map(({ way, long, calm, storm }, i) => {
  const k = (Math.PI * 2) / long;
  // Long waves outrun short ones, as they do at sea.
  return { x: Math.cos(way), z: Math.sin(way), long, k, w: Math.sqrt(GRAVITY * k), calm, storm, phase: i * 2.4 };
});
/** How far crests are drawn together: 0 is smooth hills, 1 is about to curl over. */
export const PEAKED = O.peaked;

export const heightOf = (w: Wave, storm: number) => w.calm + (w.storm - w.calm) * storm;

/** Height of the sea over a place, above its level when calm. */
export function seaAt(x: number, z: number, time: number, storm: number): number {
  let [u, v, y] = [x, z, 0];
  for (let guess = 0; guess < 5; guess++) {
    let [dx, dz] = [0, 0];
    y = 0;
    for (const w of WAVES) {
      const angle = w.k * (w.x * u + w.z * v) - w.w * time + w.phase;
      const a = heightOf(w, storm);
      const pull = -PEAKED * a * Math.sin(angle);
      dx += pull * w.x;
      dz += pull * w.z;
      y += a * Math.cos(angle);
    }
    [u, v] = [x - dx, z - dz];
  }
  return y;
}

/** Where a ship floats, and how she leans. */
export interface Pose {
  /** Her middle, in the world. */
  x: number; z: number;
  /** Clockwise from +X, as the sub's. */
  heading: number;
  /** How far her waterline is above the sea's level when calm. */
  y: number;
  /** Bow up, and starboard down, in radians. */
  pitch: number; roll: number;
}

/** How fast she is rising and tipping. */
export interface Sway { y: number; pitch: number; roll: number }

/** Places along and across her that feel the water. */
const ALONG = [-9.5, -5, 0, 5, 9.5];
const ACROSS = [-3, 0, 3];

/** Float a ship for some seconds. She is heavy: she follows long waves, and cuts through short ones. */
export function ride(p: Pose, sway: Sway, time: number, storm: number, seconds: number): void {
  const [cos, sin] = [Math.cos(p.heading), Math.sin(p.heading)];
  let [mean, fore, side, alongs, acrosses] = [0, 0, 0, 0, 0];
  for (const a of ALONG) for (const b of ACROSS) {
    const h = seaAt(p.x + a * cos - b * sin, p.z + a * sin + b * cos, time, storm);
    mean += h;
    fore += h * a;
    side += h * b;
    alongs += a * a;
    acrosses += b * b;
  }
  const wanted = { y: mean / (ALONG.length * ACROSS.length), pitch: Math.atan(fore / alongs), roll: -Math.atan(side / acrosses) };
  for (const k of ['y', 'pitch', 'roll'] as const) {
    const { quick, damp } = O.ride[k];
    sway[k] += ((wanted[k] - p[k]) * quick * quick - sway[k] * 2 * damp * quick) * seconds;
    p[k] += sway[k] * seconds;
  }
}

/** A flash of lightning: how bright, which way it is, how far off, and seconds since it struck. */
export interface Flash { id: number; bright: number; way: number; far: number; since: number }

/** The same scramble of a whole number for everyone, 0 to 1. */
export function chance(n: number, salt: number): number {
  let h = Math.imul(n + 1, 374761393) ^ Math.imul(salt + 1, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** The lightning there is at a moment. Worked out from the clock alone, so everyone sees the same. */
export function lightning(time: number, storm: number): Flash | null {
  const L = O.lightning;
  if (storm < L.from) return null;
  const id = Math.floor(time / L.every);
  if (id < 0 || chance(id, 1) > L.often * ((storm - L.from) / (1 - L.from) * 0.6 + 0.4)) return null;
  const since = time - id * L.every - chance(id, 2) * (L.every - 1.5);
  if (since < 0 || since > 1.4) return null;
  // It stutters: once, again at once, and often a third time.
  let bright = 0;
  for (const [i, at] of [0, 0.09 + chance(id, 3) * 0.08, 0.3 + chance(id, 4) * 0.25].entries()) {
    if (since >= at) bright = Math.max(bright, [1, 0.75, chance(id, 5)][i]! * Math.exp((at - since) * 9));
  }
  return { id, bright, way: chance(id, 6) * Math.PI * 2, far: 160 + chance(id, 7) * 340, since };
}
