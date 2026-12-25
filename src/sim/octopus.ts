/**
 * Octopuses that take hold of the outside of the hull, always over a window, and squeeze. Each one slows
 * the sub, weighs it down, and springs leaks where it sits, until a diver with a harpoon has stabbed it enough.
 */
import { TUNING } from '../tuning.ts';
import type { Place } from './diving.ts';
import { inwardAt } from './hull.ts';
import { SUB } from './level.ts';
import { STEP } from './movement.ts';

const O = TUNING.octopus;

/** Plain data, sent to browsers as it is. */
export interface Octopus {
  id: number;
  /** Which of SEATS it has chosen. */
  seat: number;
  /** Metres it still has to come, or has gone, straight out from there. */
  far: number;
  mood: 'coming' | 'clinging' | 'leaving';
  /** Times it has been stabbed. */
  hurt: number;
}

/** Where they take hold: every window but the great one in the bow. `out` is straight out from the hull. */
export const SEATS = SUB.fittings.portholes.filter((p) => p.radius < 0.6).map((p) => {
  const n = inwardAt(p.x, p.y, p.z);
  return { ...p, out: { x: -n.x, y: -n.y, z: -n.z } };
});
/** From the inside of the hull to the middle of one that sits on the outside. */
const SITS = 0.62;

/** The middle of one, in the sub's coordinates. */
export function octopusAt({ seat, far }: Pick<Octopus, 'seat' | 'far'>): Place {
  const { x, y, z, out } = SEATS[seat]!;
  const r = SITS + far;
  return { x: x + out.x * r, y: y + out.y * r, z: z + out.z * r };
}

export class Octopuses {
  readonly all: Octopus[] = [];
  private readonly random: () => number;
  private next: number = O.first;
  private nextId = 1;
  /** Seconds until each one's next squeeze. */
  private readonly squeezes = new Map<number, number>();

  constructor(random: () => number) {
    this.random = random;
  }

  /** How many have hold of the hull. */
  get clinging(): number {
    return this.all.filter((o) => o.mood === 'clinging').length;
  }

  private between([least, most]: number[]): number {
    return least! + this.random() * (most! - least!);
  }

  /** `depth` is how deep the sub is. Returns the places squeezed hard enough this step to spring a leak. */
  step(depth: number, crew: number, may: boolean): Place[] {
    if (may && depth > O.depth && this.all.length < O.most[crew - 1]!) {
      this.next -= STEP * O.pace[crew - 1]!;
      if (this.next <= 0) {
        this.next = this.between(O.every);
        this.come();
      }
    }
    const sprung: Place[] = [];
    for (let i = this.all.length - 1; i >= 0; i--) {
      const o = this.all[i]!;
      if (o.mood === 'coming') {
        // Quick at first, then feeling its way.
        o.far = Math.max(0, o.far - Math.min(O.speed, 0.8 + o.far) * STEP);
        if (o.far > 0) continue;
        o.mood = 'clinging';
        this.squeezes.set(o.id, this.between(O.squeeze));
      } else if (o.mood === 'clinging') {
        const left = this.squeezes.get(o.id)! - STEP;
        this.squeezes.set(o.id, left > 0 ? left : this.between(O.squeeze));
        if (left <= 0) sprung.push(SEATS[o.seat]!);
      } else {
        o.far += O.flee * STEP;
        if (o.far > O.from) this.all.splice(i, 1);
      }
    }
    return sprung;
  }

  /** Another one, making for a window nobody has. */
  come(seat?: number): Octopus | null {
    const free = SEATS.map((_, i) => i).filter((i) => !this.all.some((o) => o.seat === i));
    const chosen = seat ?? free[Math.floor(this.random() * free.length)];
    if (chosen === undefined) return null;
    const o: Octopus = { id: this.nextId++, seat: chosen, far: O.from, mood: 'coming', hurt: 0 };
    this.all.push(o);
    return o;
  }

  /** A harpoon goes in, as good as some number of stabs. True if that was enough for it. */
  stab(id: number, worth = 1): boolean {
    const o = this.all.find((k) => k.id === id);
    if (!o || o.mood !== 'clinging') return false;
    o.hurt = Math.min(O.stabs, o.hurt + worth);
    if (o.hurt < O.stabs) return false;
    o.mood = 'leaving';
    this.squeezes.delete(id);
    return true;
  }
}
