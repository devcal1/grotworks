/**
 * Hull ticks. One creeps up unseen, bites through to the wiring, and drinks the sub's current. It says nothing when it
 * comes: the jars run down, the lamps dip with each swallow, and the planks thump where it sits. It grows as it feeds, and
 * a fat one bites holes, until it can hold no more and drops off. Its shell turns harpoons, so somebody has to go out and pull it off with their hands.
 */
import { TUNING } from '../tuning.ts';
import type { Place } from './diving.ts';
import { inwardAt, mountAt } from './hull.ts';
import { SUB } from './level.ts';
import { STEP } from './movement.ts';

const T = TUNING.tick;

/** Plain data, sent to browsers as it is. */
export interface Tick {
  id: number;
  /** Which of SPOTS it has chosen. */
  spot: number;
  /** Metres it still has to come, or has gone, straight out from there. */
  far: number;
  mood: 'coming' | 'feeding' | 'leaving';
  /** How much it has drunk, 0 to 1. */
  fat: number;
  /** How far it has been pulled off, 0 to 1. */
  loose: number;
}

/** Where they bite: stretches of plain planking down both sides, clear of the windows. `out` is straight out from the hull. */
export const SPOTS = [-1, 1].flatMap((side) => [-6.6, -1.6, 0.9, 4.4].flatMap((x) => [-1.5, 0.2, 2.6].map((y) => mountAt(x, y, side))))
  .filter((m) => SUB.fittings.portholes.every((p) => Math.hypot(p.x - m.x, p.y - m.y, p.z - m.z) > p.radius + 1.3))
  .map((m) => {
    const n = inwardAt(m.x, m.y, m.z);
    return { ...m, out: { x: -n.x, y: -n.y, z: -n.z } };
  });

/** The middle of one, in the sub's coordinates. */
export function tickAt({ spot, far, fat, loose }: Pick<Tick, 'spot' | 'far' | 'fat' | 'loose'>): Place {
  const { x, y, z, out } = SPOTS[spot]!;
  const r = 0.42 + fat * 0.22 + loose * 0.25 + far;
  return { x: x + out.x * r, y: y + out.y * r, z: z + out.z * r };
}

export class Ticks {
  readonly all: Tick[] = [];
  private readonly random: () => number;
  private next: number = T.first;
  private nextId = 1;
  private bite = 0;
  /** How many the present one has made. */
  private holes = 0;
  /** How many have their hands on each, this step. */
  private readonly pulling = new Map<number, number>();

  constructor(random: () => number) {
    this.random = random;
  }

  private between([least, most]: readonly number[]): number {
    return least! + this.random() * (most! - least!);
  }

  get feeding(): number {
    return this.all.filter((t) => t.mood === 'feeding').length;
  }

  /** The current they are taking. */
  get drinks(): number {
    return this.all.reduce((sum, t) => sum + (t.mood === 'feeding' ? T.drinks[0]! + (T.drinks[1]! - T.drinks[0]!) * t.fat : 0), 0);
  }

  /** `fed` is whether there is any current to be had. Returns the places bitten through this step. */
  step(depth: number, crew: number, may: boolean, fed: boolean): Place[] {
    if (may && depth > T.depth && !this.all.length && (this.next -= STEP * T.pace[crew - 1]!) <= 0) {
      this.next = this.between(T.every);
      this.come();
    }
    const bitten: Place[] = [];
    for (let i = this.all.length - 1; i >= 0; i--) {
      const t = this.all[i]!;
      if (t.mood === 'coming') {
        t.far = Math.max(0, t.far - Math.min(T.speed, 0.4 + t.far) * STEP);
        if (t.far > 0) continue;
        t.mood = 'feeding';
        this.bite = this.between(T.bites);
        this.holes = 0;
      } else if (t.mood === 'feeding') {
        if (fed) t.fat = Math.min(1, t.fat + STEP / T.fattens);
        const hands = this.pulling.get(t.id) ?? 0;
        // It digs back in as soon as nobody is pulling.
        t.loose = Math.max(0, Math.min(1, t.loose + (hands ? (hands * STEP) / (T.pry[0]! + (T.pry[1]! - T.pry[0]!) * t.fat) : -STEP / T.regrips)));
        if (t.loose >= 1) t.mood = 'leaving';
        else if (t.fat >= 1 && (this.bite -= STEP) <= 0) {
          this.bite = this.between(T.bites);
          bitten.push(SPOTS[t.spot]!);
          if (++this.holes >= T.holes) t.mood = 'leaving';
        }
      } else if ((t.far += T.flee * STEP) > T.from) this.all.splice(i, 1);
    }
    this.pulling.clear();
    return bitten;
  }

  /** Another one, somewhere. */
  come(spot = Math.floor(this.random() * SPOTS.length)): Tick {
    const t: Tick = { id: this.nextId++, spot, far: T.from, mood: 'coming', fat: 0, loose: 0 };
    this.all.push(t);
    return t;
  }

  /** The jars go through the hull, and straight down their throats. */
  gorge(): void {
    for (const t of this.all) if (t.mood === 'feeding') t.fat = Math.min(1, t.fat + TUNING.pulse.fattens);
  }

  /** Two hands on it for a step. */
  pry(id: number): Tick | undefined {
    const t = this.all.find((k) => k.id === id && k.mood === 'feeding');
    if (t) this.pulling.set(id, (this.pulling.get(id) ?? 0) + 1);
    return t;
  }
}
