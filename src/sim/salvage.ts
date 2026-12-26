/**
 * What there is to bring up, and what the crew was asked for. Every piece is placed by hand. At the wreck
 * the poorest lies on the shelf, and it gets better all the way down the trench.
 */
import { groundAt } from './seafloor.ts';
import type { Place } from './diving.ts';
import type { MissionKind } from './dock.ts';
import { groundAt as shelfAt, onWreck } from './shallows.ts';
import { type Chore, choresOf, doneOf, from, KETTLES, type Site, SUMP } from './sites.ts';
import { fromHalf, HALVES } from './wreck.ts';

export type Shape = 'kettle' | 'lamp' | 'clock' | 'plates' | 'boot' | 'flask' | 'cup' | 'skull' | 'crown' | 'capstan' | 'figurehead' | 'cannon' | 'strongbox' | 'idol' | 'fittings' | 'nephew' | 'bell' | 'heart' | 'pearl' | 'tooth';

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

/** Somewhere in one of the two newer places. */
const sump = (u: number, w: number) => { const { x, z } = from(SUMP, u, w); return { x, z }; };
const works = (u: number, w: number) => { const { x, z } = from(KETTLES, u, w); return { x, z }; };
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
  // Nether Sump: the chapel and its yard, the street, and what people left at home.
  { shape: 'nephew', name: "Mungo's nephew", worth: 0, ...sump(29.4, -0.6) },
  { shape: 'bell', name: 'chapel bell', worth: 70, heavy: true, ...sump(18.4, 5.8) },
  { shape: 'skull', name: "mayor's skull", worth: 34, ...sump(25.2, 1.1) },
  { shape: 'strongbox', name: 'parish chest', worth: 85, heavy: true, ...sump(24.5, 6.6) },
  { shape: 'clock', name: "station clock", worth: 26, ...sump(-24.5, -2.5) },
  { shape: 'plates', name: 'wedding plates', worth: 16, ...sump(-16.3, -10.2) },
  { shape: 'kettle', name: 'whistling kettle', worth: 13, ...sump(-5.6, -11) },
  { shape: 'cup', name: 'darts cup', worth: 24, ...sump(5.4, -10.4) },
  { shape: 'boot', name: 'other left boot', worth: 3, ...sump(1.5, 2.6) },
  { shape: 'lamp', name: 'reading lamp', worth: 17, ...sump(-13.8, 11.2) },
  { shape: 'flask', name: 'air flask', worth: 6, ...sump(-2.4, 12) },
  { shape: 'fittings', name: 'crate of fittings', worth: 4, ...sump(9, 7.4) },
  // The Kettles. The best of it lies beside what blows.
  { shape: 'heart', name: 'steam heart', worth: 110, heavy: true, ...works(23.9, 1.8) },
  { shape: 'idol', name: 'scowling idol', worth: 160, heavy: true, ...works(-10.5, -21) },
  { shape: 'crown', name: "foreman's crown", worth: 80, ...works(16.8, 14.8) },
  { shape: 'pearl', name: 'black pearl', worth: 64, ...works(-17.2, 8.6) },
  { shape: 'capstan', name: 'iron capstan', worth: 42, heavy: true, ...works(-3.6, 9.5) },
  { shape: 'skull', name: "miner's skull", worth: 30, ...works(12.6, -16.2) },
  { shape: 'lamp', name: "miner's lamp", worth: 22, ...works(6.2, 7.8) },
  { shape: 'cup', name: 'tin mug', worth: 8, ...works(-9.6, -5.6) },
  { shape: 'boot', name: 'iron boot', worth: 5, ...works(7.6, -0.6) },
  { shape: 'flask', name: 'air flask', worth: 6, ...works(-6.5, 3.6) },
  { shape: 'fittings', name: 'crate of fittings', worth: 4, ...works(0.5, -11.6) },
  // On the very edge of the gulf, where something has lost it.
  { shape: 'tooth', name: 'milk tooth', worth: 290, heavy: true, x: 604, z: 172 },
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
export const LOOT: Record<MissionKind, Kind[]> = { dive: SALVAGE, race: SUNKEN, raid: [] };

/** Which of them can be heard knocking. */
export const NEPHEW = SALVAGE.findIndex((k) => k.shape === 'nephew');

/** What a crew has done towards a job: what is in the hold, and how far on each of the chores is. */
export interface Doings { stowed: number[]; chores: number[] }
export interface Job {
  title: string; ask: string; from: string; pay: number;
  /** Where it is to be done. */
  site: Site;
  done(d: Doings): boolean;
  /** What sort of chore it is, if it is one. */
  chore?: Chore['kind'];
  /** How much of it is, in a few words, where there is a number to it. */
  sofar?(d: Doings): string;
}
const NUMBERS = ['none', 'one', 'two', 'three', 'four', 'five', 'six'];
/** A job that is one shape to be fetched. */
const fetch = (shape: Shape, name?: string) => ({ done: ({ stowed }: Doings) => stowed.some((i) => SALVAGE[i]!.shape === shape && (!name || SALVAGE[i]!.name === name)) });
/** Or all of one kind of chore. */
const all = (kind: Chore['kind']) => ({
  chore: kind,
  done: ({ chores }: Doings) => doneOf(kind, chores) === choresOf(kind).length,
  sofar: ({ chores }: Doings) => `${NUMBERS[doneOf(kind, chores)]} of ${NUMBERS[choresOf(kind).length]}`,
});
export const JOBS: Job[] = [
  { title: 'Scrap wanted', ask: 'Six pieces of anything at all. Not fussy.', from: 'Mungo, Scrap & Sundries', pay: 50, site: 'wreck', done: ({ stowed }) => stowed.length >= 6, sofar: ({ stowed }) => `${NUMBERS[Math.min(6, stowed.length)]} of six` },
  { title: 'My figurehead', ask: 'The lady off the front of my ship. Do not drop her.', from: 'Capt. Brack (ret.)', pay: 90, site: 'wreck', ...fetch('figurehead') },
  { title: 'A strongbox', ask: 'It went down the trench. Do not ask what is in it.', from: 'A friend', pay: 160, site: 'wreck', ...fetch('strongbox', 'strongbox') },
  { title: 'My nephew', ask: 'Went back for his hat. He is in the chapel, in a barrel. Knock first.', from: 'Mungo, uncle', pay: 100, site: 'sump', ...fetch('nephew') },
  { title: 'Light the street', ask: 'All four street lanterns. We mean to move back in.', from: 'Nether Sump Parish Council', pay: 120, site: 'sump', ...all('lantern') },
  { title: 'The chapel bell', ask: 'It fell out of the tower. The new chapel is very quiet.', from: 'Sister Grub', pay: 110, site: 'sump', ...fetch('bell') },
  { title: 'Take soundings', ask: 'Ping once at each cross on the chart. Do not wake anything.', from: 'The Geological Goblins', pay: 100, site: 'kettles', ...all('sounding') },
  { title: 'Shut the valves', ask: 'Three of them. We left in a hurry. Mind the blasts.', from: 'Kettle & Sons, in debt', pay: 170, site: 'kettles', ...all('valve') },
  { title: 'The steam heart', ask: 'Out of the works, still warm. It lies by the biggest kettle.', from: 'An engineer', pay: 180, site: 'kettles', ...fetch('heart') },
];
/** What is pinned to the board after so many trips: one job for each place, and seldom the same three twice. */
export function offersAfter(trips: number): number[] {
  const round = Math.floor(trips / 3);
  return [trips % 3, 3 + ((trips + round) % 3), 6 + ((trips + round * 2) % 3)];
}
export const worthOf = (stowed: number[], kinds = SALVAGE) => stowed.reduce((sum, i) => sum + kinds[i]!.worth, 0);
