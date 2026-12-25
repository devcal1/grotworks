/**
 * What there is to bring up, and what the crew was asked for. Every piece is placed by hand: the
 * poorest lies on the shelf round the wreck, and it gets better all the way down the trench.
 */
import { groundAt } from './seafloor.ts';
import type { Place } from './diving.ts';
import type { MissionKind } from './dock.ts';
import { groundAt as shelfAt, onWreck } from './shallows.ts';
import { fromHalf, HALVES } from './wreck.ts';

export type Shape = 'kettle' | 'lamp' | 'clock' | 'plates' | 'boot' | 'flask' | 'cup' | 'skull' | 'crown' | 'capstan' | 'figurehead' | 'cannon' | 'strongbox' | 'idol' | 'fittings';

export interface Kind {
  shape: Shape;
  /** As it is called after "the". */
  name: string;
  /** Brass, the only money goblins trust. */
  worth: number;
  /** Too much for one goblin. */
  heavy?: boolean;
  /** Where it lies: on the ground at (x, z), unless it is up on something. */
  x: number; z: number; y?: number;
}

const on = (half: 0 | 1, along: number, up: number, aside: number) => fromHalf(HALVES[half]!, along, up, aside);

export const SALVAGE: Kind[] = [
  // Round the wreck.
  { shape: 'kettle', name: 'dented kettle', worth: 9, x: 592, z: 122 },
  { shape: 'lamp', name: "ship's lamp", worth: 14, x: 607, z: 124.5 },
  { shape: 'plates', name: 'captain\'s plates', worth: 12, ...on(0, -5.2, 1.5, -0.2) },
  { shape: 'boot', name: 'left boot', worth: 3, x: 599.6, z: 119.5 },
  { shape: 'flask', name: 'air flask', worth: 6, x: 609, z: 129 },
  { shape: 'clock', name: 'stopped clock', worth: 18, ...on(0, -11.5, 4.25, 0.6) },
  { shape: 'cup', name: 'tin cup', worth: 7, x: 580, z: 120 },
  { shape: 'capstan', name: 'capstan', worth: 40, heavy: true, x: 595, z: 126.5 },
  { shape: 'figurehead', name: 'figurehead', worth: 55, heavy: true, x: 616.5, z: 122.5 },
  // The first step down.
  { shape: 'skull', name: 'jewelled skull', worth: 28, x: 590, z: 144.5 },
  { shape: 'clock', name: 'gilt clock', worth: 32, x: 604, z: 142.5 },
  { shape: 'flask', name: 'air flask', worth: 6, x: 617, z: 142.5 },
  { shape: 'cannon', name: 'bronze cannon', worth: 80, heavy: true, x: 611, z: 143 },
  // The second.
  { shape: 'cup', name: 'silver cup', worth: 44, x: 586, z: 151.5 },
  { shape: 'strongbox', name: 'strongbox', worth: 130, heavy: true, x: 607, z: 152.5 },
  { shape: 'lamp', name: 'golden lamp', worth: 52, x: 622, z: 153.5 },
  // The bottom, where nobody has been.
  { shape: 'crown', name: 'crown', worth: 95, x: 598, z: 166 },
  { shape: 'idol', name: 'smiling idol', worth: 220, heavy: true, x: 612, z: 167 },
  // Parts to mend with, which spill out as it lands in the hold.
  { shape: 'fittings', name: 'crate of fittings', worth: 4, x: 588, z: 127 },
  { shape: 'fittings', name: 'crate of fittings', worth: 4, x: 584, z: 147 },
];

/** Half the height each lies above the ground at, near enough. */
export const RESTS = 0.28;
export const placeOf = (k: Kind): Place => ({ x: k.x, y: k.y ?? groundAt(k.x, k.z) + RESTS, z: k.z });

/** The race's wreck was a merchantman's. What lies to one side of her keel is much like what lies to the other, so that two crews could share her. */
const SIDES: Record<'port' | 'starboard', (Omit<Kind, 'x' | 'z' | 'y'> & { at: [number, number] })[]> = {
  port: [
    { shape: 'plates', name: 'best plates', worth: 14, at: [-3, -5.6] },
    { shape: 'lamp', name: 'cabin lamp', worth: 18, at: [-8.4, -6] },
    { shape: 'skull', name: 'jewelled skull', worth: 30, at: [8.6, -5.4] },
    { shape: 'cup', name: 'silver cup', worth: 42, at: [-1, -0.8] },
    { shape: 'cannon', name: 'bronze cannon', worth: 75, heavy: true, at: [0.6, -5.2] },
    { shape: 'strongbox', name: "purser's strongbox", worth: 120, heavy: true, at: [1.7, -1.9] },
  ],
  starboard: [
    { shape: 'kettle', name: 'copper kettle', worth: 14, at: [-4.2, 8] },
    { shape: 'clock', name: 'gilt clock', worth: 30, at: [-9.6, 7.6] },
    { shape: 'boot', name: 'right boot', worth: 4, at: [2.4, 8.6] },
    { shape: 'crown', name: 'crown', worth: 60, at: [-2.8, 0.9] },
    { shape: 'capstan', name: 'capstan', worth: 45, heavy: true, at: [6.2, 8] },
    { shape: 'idol', name: 'frowning idol', worth: 150, heavy: true, at: [3.9, 1.2] },
  ],
};
const SUNKEN: Kind[] = Object.values(SIDES).flat().map(({ at: [u, w], ...kind }) => {
  const { x, z } = onWreck(u, 0, w);
  return { ...kind, x, z, y: shelfAt(x, z) + RESTS };
});
/** What lies in each mission's sea. */
export const LOOT: Record<MissionKind, Kind[]> = { dive: SALVAGE, race: SUNKEN };

const has = (shape: Shape) => (stowed: number[]) => stowed.some((i) => SALVAGE[i]!.shape === shape);

export interface Job { title: string; ask: string; from: string; pay: number; done(stowed: number[]): boolean }
export const JOBS: Job[] = [
  { title: 'Scrap wanted', ask: 'Six pieces of anything at all. Not fussy.', from: 'Mungo, Scrap & Sundries', pay: 50, done: (s) => s.length >= 6 },
  { title: 'My figurehead', ask: 'The lady off the front of my ship. Do not drop her.', from: 'Capt. Brack (ret.)', pay: 90, done: has('figurehead') },
  { title: 'A strongbox', ask: 'It went down the trench. Do not ask what is in it.', from: 'A friend', pay: 160, done: has('strongbox') },
];
export const worthOf = (stowed: number[], kinds = SALVAGE) => stowed.reduce((sum, i) => sum + kinds[i]!.worth, 0);
