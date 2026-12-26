import type { Gap, Place } from './diving.ts';

const CELL = 2;
const key = (i: number, j: number, k: number) => (i * 73856093) ^ (j * 19349663) ^ (k * 83492791);

/** Something solid made of many small balls, which can be asked quickly how near it is. */
export class Beads {
  readonly all: Place[];
  private readonly cells = new Map<number, Place[]>();
  private readonly radius: number;

  constructor(all: Place[], radius: number) {
    this.all = all;
    this.radius = radius;
    for (const b of all) {
      const k = key(Math.floor(b.x / CELL), Math.floor(b.y / CELL), Math.floor(b.z / CELL));
      const cell = this.cells.get(k);
      if (cell) cell.push(b);
      else this.cells.set(k, [b]);
    }
  }

  /** How far a place is from it and which way is out, or null if it is not close. */
  gap(x: number, y: number, z: number): Gap | null {
    let least = CELL * CELL;
    let best: Place | null = null;
    const [ci, cj, ck] = [Math.floor(x / CELL), Math.floor(y / CELL), Math.floor(z / CELL)];
    for (let i = ci - 1; i <= ci + 1; i++) for (let j = cj - 1; j <= cj + 1; j++) for (let k = ck - 1; k <= ck + 1; k++) {
      for (const b of this.cells.get(key(i, j, k)) ?? []) {
        const d = (b.x - x) ** 2 + (b.y - y) ** 2 + (b.z - z) ** 2;
        if (d < least) [least, best] = [d, b];
      }
    }
    if (!best) return null;
    const far = Math.sqrt(least) || 1e-6;
    return { gap: far - this.radius, nx: (x - best.x) / far, ny: (y - best.y) / far, nz: (z - best.z) / far };
  }
}
