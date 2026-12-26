/** Where the clouds are over Grand Pompington. The browsers draw them from the same sums, so she is hidden when she looks it. */
import type { Place } from './diving.ts';

export const CLOUDS = { floor: 960, top: 2250, fly: 1500 };
/** Where everything up there drifts to, in metres a second. */
export const DRIFT = { x: 5.5, z: 3 };

export const hash = (x: number, y: number, k: number) => {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(k, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
/** Soft noise from 0 to 1 that repeats every 1 in both directions, in so many cells across and down. */
export function billow(x: number, y: number, cellsX: number, cellsY: number, k: number): number {
  let total = 0;
  let size = 0.55;
  for (let o = 0; o < 3; o++) {
    const u = x * cellsX, v = y * cellsY;
    const i = Math.floor(u), j = Math.floor(v);
    const ease = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
    const f = ease(u - i), g = ease(v - j);
    const at = (a: number, b: number) => hash((i + a) % cellsX, (j + b) % cellsY, k + o);
    total += size * ((at(0, 0) * (1 - f) + at(1, 0) * f) * (1 - g) + (at(0, 1) * (1 - f) + at(1, 1) * f) * g);
    cellsX *= 2; cellsY *= 2; size *= 0.5;
  }
  return Math.min(1, Math.max(0, (total / 0.9625 - 0.5) * 1.5 + 0.5));
}

const smooth = (a: number, b: number, n: number) => {
  const t = Math.max(0, Math.min(1, (n - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const part = (n: number) => n - Math.floor(n);
/** How much cloud there is over a place, 0 to 1. In step with `cover` in heights.ts. */
function cover(x: number, z: number, clock: number): number {
  const [u, v] = [x - DRIFT.x * clock, z - DRIFT.z * clock];
  const wide = billow(part(u / 11000 + 0.13), part(v / 11000 + 0.4), 6, 6, 1);
  const patch = billow(part(u / 5200), part(v / 5200), 19, 19, 9);
  return smooth(0.43, 0.84, wide * 0.6 + patch * 0.4);
}
/** Is a place well inside a cloud? In step with `cloudy` there, but for the small lumps round the edges, which hide nobody. */
export function inCloud({ x, y, z }: Place, clock: number): boolean {
  if (y < CLOUDS.floor || y > CLOUDS.top) return false;
  const much = cover(x, z, clock);
  const up = (y - CLOUDS.floor) / (much * much * (CLOUDS.top - CLOUDS.floor - 220) + 220);
  const heap = smooth(0, 0.1, up) * Math.max(-0.6, 1 - up ** 2.4);
  return heap * (much * 0.5 + 0.5) * smooth(0, 0.12, much) > 0.5;
}
