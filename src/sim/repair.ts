import { TUNING } from '../tuning.ts';
import type { Leak } from './damage.ts';
import type { Part } from './parts.ts';

/**
 * How damage gets mended. The damage system only knows that a leak is mended when `fixed` reaches
 * 1; how a goblin gets it there is decided here.
 */
export interface Repair {
  /** What a fresh leak has to have fitted before it can be hammered shut, or null. */
  needs(random: () => number): Part | null;
  /** One goblin with nothing in its arms works on one leak for some seconds. False if there is nothing it can do. */
  work(leak: Leak, seconds: number): boolean;
}

/** Aboard the ship: boards are always to hand. */
export const holdToRepair: Repair = {
  needs: () => null,
  work(leak, seconds) {
    const [least, most] = TUNING.repair.seconds as [number, number];
    leak.fixed = Math.min(1, leak.fixed + seconds / (least + (most - least) * leak.size));
    return true;
  },
};

/** Aboard the sub: the right part first, and only rags until it comes. */
export const fetchToRepair: Repair = {
  needs: (random) => (random() < TUNING.parts.iron ? 'plate' : 'plank'),
  work(leak, seconds) {
    if (!leak.needs) return holdToRepair.work(leak, seconds);
    if (!takesRags(leak)) return false;
    leak.rags = Math.min(1, leak.rags + seconds / TUNING.parts.rags.seconds);
    return true;
  },
};

/** Aboard the aeroplane: a board over every hole, and rags until it comes. */
export const boardToRepair: Repair = { needs: () => 'plank', work: fetchToRepair.work };

/** Past a certain size, rags are only spat back. */
export const takesRags = (leak: Leak): boolean => leak.size < TUNING.parts.rags.tooBig;
