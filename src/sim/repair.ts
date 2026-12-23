import { TUNING } from '../tuning.ts';
import type { Leak } from './damage.ts';

/**
 * How damage gets mended. The damage system only knows that a leak is mended when `fixed` reaches
 * 1; how a goblin gets it there is decided here. Fetching parts can replace holding E later by
 * swapping this for another Repair.
 */
export interface Repair {
  /** One goblin works on one leak for some seconds. */
  work(leak: Leak, seconds: number): void;
}

export const holdToRepair: Repair = {
  work(leak, seconds) {
    const [least, most] = TUNING.repair.seconds as [number, number];
    leak.fixed = Math.min(1, leak.fixed + seconds / (least + (most - least) * leak.size));
  },
};
