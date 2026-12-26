import type { MissionKind } from './dock.ts';
import { SUB } from './level.ts';
import { PLANE } from './plane.ts';
import { SHIP } from './ship.ts';

/** The vessel each mission is made in. */
export const LEVELS = { dive: SUB, race: SHIP, raid: PLANE } as const satisfies Record<MissionKind, unknown>;
/** The one a crew is using, from what its trip says. */
export const vesselOf = (sub: { trip: { mission: MissionKind } }) => LEVELS[sub.trip.mission];

/** Can the barrel still give the crew another goblin? The sub runs out of air; the others run out of goblins. */
export const canWake = (sub: { air: number; ship: { spares: number } | null; plane?: { spares: number } | null }) => {
  const counted = sub.ship ?? sub.plane;
  return counted ? counted.spares > 0 : sub.air > 0;
};

/** What a goblin would call each room of any of them. */
export const ROOM_NAMES: Record<string, string> = {
  helm: 'helm', hold: 'hold', engine: 'engine room', lock: 'diving lock', stores: 'stores', sonar: 'sonar nest', loft: 'crew loft',
  bottom: 'bottom room', guns: 'gun deck', powder: 'powder room', cabin: 'cabin', deck: 'main deck',
  nose: 'glass nose', flight: 'flight deck', wings: 'wings', tunnel: 'crawl tunnel', bay: 'bomb bay', works: 'works', tail: 'tail walk',
};
