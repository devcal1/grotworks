import type { MissionKind } from './dock.ts';
import { SUB } from './level.ts';
import { SHIP } from './ship.ts';

/** The vessel each mission is made in. */
export const LEVELS = { dive: SUB, race: SHIP } as const satisfies Record<MissionKind, unknown>;
/** The one a crew is using, from what its trip says. */
export const vesselOf = (sub: { trip: { mission: MissionKind } }) => LEVELS[sub.trip.mission];

/** Can the barrel still give the crew another goblin? */
export const canWake = (sub: { air: number; ship: { spares: number } | null }) => (sub.ship ? sub.ship.spares > 0 : sub.air > 0);

/** What a goblin would call each room of either. */
export const ROOM_NAMES: Record<string, string> = {
  helm: 'helm', hold: 'hold', engine: 'engine room', lock: 'diving lock', stores: 'stores', sonar: 'sonar nest', loft: 'crew loft',
  bottom: 'bottom room', guns: 'gun deck', powder: 'powder room', cabin: 'cabin', deck: 'main deck',
};
