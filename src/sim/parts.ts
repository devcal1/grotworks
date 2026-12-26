/** What the sub is mended with: a few of each in a rack in the stores, and whatever can be made out of the haul. */
import { TUNING } from '../tuning.ts';
import type { Leak } from './damage.ts';
import type { LooseKind } from './level.ts';
import { BURNT, type Loose } from './loose.ts';
import type { Junction } from './power.ts';
import { type Kind, SALVAGE } from './salvage.ts';

/** In the order they hang in the rack. A plank is the same as any that lies about. */
export const PARTS = ['plank', 'plate', 'coil'] as const;
export type Part = (typeof PARTS)[number];
export const isPart = (kind: LooseKind): kind is Part => (PARTS as readonly string[]).includes(kind);

export const fullRack = (): number[] => [...TUNING.parts.racks];

/** What a browser or the server knows of the damage and of what there is to mend it with. */
export interface Stock { rack: number[]; loose: Loose[]; leaks: Leak[]; boxes: Junction[] }

/** What would be of most use now: whatever damage is waiting for that nobody could fetch, or else what is lowest. */
export function scarcest({ rack, loose, leaks, boxes }: Stock): Part {
  const have = PARTS.map((part, i) => rack[i]! + loose.filter((l) => l.kind === part && l.by !== BURNT).length);
  const short = PARTS.map((part, i) => leaks.filter((l) => l.needs === part).length + (part === 'coil' ? boxes.filter((b) => b.broken && !b.wired).length : 0) - have[i]!);
  const worst = Math.max(...short);
  if (worst > 0) return PARTS[short.indexOf(worst)]!;
  const left = have.map((n, i) => n / TUNING.parts.racks[i]!);
  return PARTS[left.indexOf(Math.min(...left))]!;
}

/** The piece aboard that would be missed least, or -1. Nobody takes a hammer to a barrel with somebody in it. */
export const cheapest = (stowed: number[], kinds: Kind[] = SALVAGE): number =>
  stowed.filter((i) => kinds[i]!.shape !== 'nephew').reduce((best, i) => (best < 0 || kinds[i]!.worth < kinds[best]!.worth ? i : best), -1);

/** How many parts a piece makes. */
export const makes = (kind: Kind): number => (kind.heavy ? TUNING.parts.heavy : 1);
