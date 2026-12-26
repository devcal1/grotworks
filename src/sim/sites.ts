/**
 * The three places the sub is sent to, all in one sea: the wreck, a drowned village called Nether Sump, and the Kettles,
 * where a company once made steam out of the sea floor. This is where they are and what there is to do in the last
 * two. What is solid there is in ruins.ts, and when the ground blows is in geysers.ts.
 */
export type Site = 'wreck' | 'sump' | 'kettles';
export const SITES: Site[] = ['wreck', 'sump', 'kettles'];
type Spot = { x: number; y: number; z: number };

/** The middle of each, the height of its floor, which way it is turned, and how far it is quite flat and then not at all. */
export const SUMP = { x: 300, z: -262, floor: -74, turn: -0.35, full: 40, edge: 68 };
export const KETTLES = { x: 398, z: 282, floor: -172, turn: 0.3, full: 36, edge: 64 };

/** A place given along (u) and across (w) one of them, and up from its floor. */
export function from(site: typeof SUMP, u: number, w: number, up = 0): Spot {
  const [c, s] = [Math.cos(site.turn), Math.sin(site.turn)];
  return { x: site.x + u * c - w * s, y: site.floor + up, z: site.z + u * s + w * c };
}

/** What each is called, and what calls from it: which sound, and from where. */
export const PLACES: Record<Site, { title: string; voice: 'bell' | 'organ' | 'hammer'; beacon: Spot }> = {
  // The wreck's own bell, still swinging.
  wreck: { title: 'The wreck', voice: 'bell', beacon: { x: 600, y: -156, z: 125 } },
  // A street organ that something keeps turning.
  sump: { title: 'Nether Sump', voice: 'organ', beacon: from(SUMP, 0, 0, 1.2) },
  // A steam hammer that nobody stopped.
  kettles: { title: 'The Kettles', voice: 'hammer', beacon: from(KETTLES, 2, 3, 2) },
};

/** What the crew is steering by, by the place its job is at. */
export const voiceOf = (site: Site = 'wreck') => PLACES[site].voice;

/** Which of them somebody is nearest to. */
export const nearestSite = (at: { x: number; z: number }): Site =>
  SITES.reduce((a, b) => (Math.hypot(PLACES[b].beacon.x - at.x, PLACES[b].beacon.z - at.z) < Math.hypot(PLACES[a].beacon.x - at.x, PLACES[a].beacon.z - at.z) ? b : a));

/** Where hot water comes up: how often, in seconds, and how far into that it begins. */
export interface Geyser { x: number; z: number; every: number; start: number }
const geyser = (u: number, w: number, every: number, start: number): Geyser => ({ ...from(KETTLES, u, w), every, start });
/** The first three have a valve each. The last is the largest, and nobody ever got a lid on it. */
export const GEYSERS: Geyser[] = [geyser(-15, 7, 26, 0), geyser(11, -14, 31, 9), geyser(15, 13, 23, 16), geyser(-9, -19, 37, 5), geyser(28, 1, 44, 20)];

/** Something to be done out there that is not fetching. A diver does it by hand, except that a sounding is done with a ping. */
export interface Chore extends Spot { kind: 'lantern' | 'valve' | 'sounding' }
const valve = (u: number, w: number): Chore => ({ kind: 'valve', ...from(KETTLES, u, w, 1.25) });
export const CHORES: Chore[] = [
  // Along both sides of the street.
  ...([[-20, 5], [-8, -5.4], [4, 5.4], [12.5, -5.4]] as const).map(([u, w]): Chore => ({ kind: 'lantern', ...from(SUMP, u, w, 2.9) })),
  // Each on its pipe beside its geyser, in the same order.
  valve(-12.9, 5.9), valve(9.4, -12.2), valve(13.1, 11.4),
  // Round the rim.
  ...([[-52, -20], [4, 48], [50, -30]] as const).map(([x, z]): Chore => ({ kind: 'sounding', x: KETTLES.x + x, y: 0, z: KETTLES.z + z })),
];
export const choresOf = (kind: Chore['kind']): number[] => CHORES.flatMap((c, i) => (c.kind === kind ? [i] : []));
/** How many of a kind are done. `chores` is how far on each is, from 0 to 1. */
export const doneOf = (kind: Chore['kind'], chores: number[]): number => choresOf(kind).filter((i) => chores[i]! >= 1).length;
