/** What a crew owns between trips: its brass, what that has bought for the sub, and what losing her costs. */
import { TUNING } from '../tuning.ts';
import type { MissionKind } from './dock.ts';

const Y = TUNING.yard;

/** What Mungo sells, in the order it hangs on his wall. */
export const WARES = [
  { key: 'crate', title: 'Crate of fittings', does: 'More planks, iron and wire, every dive' },
  { key: 'rope', title: 'Longer rope', does: `The winch reaches ${Y.cable} metres, not ${TUNING.salvage.cable}` },
  { key: 'slam', title: 'Slamming lever', does: 'One pull in the helm shuts every hatch' },
  { key: 'tanks', title: 'Second tanks', does: 'Half as much air again in each suit' },
  { key: 'screw', title: 'Quiet screw', does: 'Go fast, and not be heard half so well' },
  { key: 'ribs', title: 'Iron ribs', does: `${Y.braced} metres deeper before she strains` },
] as const;
export type Ware = (typeof WARES)[number]['key'];
export const isWare = (key: unknown): key is Ware => WARES.some((w) => w.key === key);
export const priceOf = (index: number): number => Y.price[WARES[index]!.key];

/** What is kept for a crew under its code. */
export interface Ledger {
  bank: number;
  /** How many trips have come home. */
  trips: number;
  /** What has been bought, in the order it was. */
  owned: Ware[];
}

/** Is this fitted to the vessel the crew is using? Everything Mungo sells is for the sub. */
export const fitted = (trip: { mission: MissionKind; owned: Ware[] }, ware: Ware): boolean => trip.mission === 'dive' && trip.owned.includes(ware);

/** What it costs to raise a vessel that was lost with this many holes in her. */
export function billFor({ bank, owned, mission }: Pick<Ledger, 'bank' | 'owned'> & { mission: MissionKind }, holes: number): number {
  const { raise, hole, ware, most } = Y.bill;
  return Math.min(Math.floor(bank * most), raise + holes * hole + (mission === 'dive' ? owned.length * ware : 0));
}

/** Read back what was written down, or null if it makes no sense. */
export function cleanLedger(data: unknown): Ledger | null {
  if (typeof data !== 'object' || data === null) return null;
  const { bank, trips, owned } = data as Record<string, unknown>;
  const whole = (n: unknown): n is number => Number.isSafeInteger(n) && (n as number) >= 0;
  if (!whole(bank) || !whole(trips) || !Array.isArray(owned)) return null;
  // Something no longer sold is let go of, and not a reason to lose the rest.
  return { bank, trips, owned: [...new Set(owned.filter(isWare))] };
}
