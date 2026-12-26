/**
 * What a goblin gets good at by doing it. Each trade is learned by practice at one job aboard the sub, over as
 * many dives as it takes, and brings one new thing it can do there. Nobody gets faster or stronger.
 */
import { TUNING } from '../tuning.ts';
import type { Craft } from './craft.ts';
import type { LooseKind } from './level.ts';
import { middleOf } from './pack.ts';
import { type Part, isPart } from './parts.ts';
import { JOBS } from './salvage.ts';
import { GIANT, VOICES } from './seafloor.ts';
import { voiceOf } from './sites.ts';
import type { Sub } from './world.ts';

const T = TUNING.trades;

/** In the order of a goblin's `practice`. `by` is what counts, `does` what it brings, and `how` the way to do it. */
export const TRADES = [
  { key: 'ears', title: 'Ears', by: 'sitting at the sonar', does: 'Knows what is making each sound, how far off it is and where it is going', how: 'At the sonar you now know what each sound is, how far off, and where it is going.' },
  { key: 'pilot', title: 'Pilot', by: 'steering', does: 'Can make her leap, over a rock or a ram', how: 'At the wheel, Space blows a gulp of the crew\'s air into the tanks and she leaps. A charging beast goes underneath.' },
  { key: 'stoker', title: 'Stoker', by: 'shovelling coal', does: 'Can open the valve for a burst of speed', how: 'Hold F at the flywheel and she runs flat out for a while. It burns a third of the fire, and is loud.' },
  { key: 'carpenter', title: 'Carpenter', by: 'fitting parts to leaks', does: 'Can mend with whatever is lying about', how: 'A barrel, crate, keg or box will now do for a plank, and a pan or bucket for an iron plate.' },
  { key: 'sparks', title: 'Sparks', by: 'mending or saving wiring boxes', does: 'Can take the wire out of one box to mend another', how: 'Switch a circuit off, hold E at its box, and you have its coil of wire to put in another.' },
  { key: 'frogman', title: 'Frogman', by: 'being out in the sea', does: 'Can throw a harpoon', how: 'Outside, look at an octopus, a shark or a lampjaw that is out of reach and press E to throw your harpoon. One is enough.' },
] as const;
export type Trade = (typeof TRADES)[number]['key'];
const INDEX = Object.fromEntries(TRADES.map((t, i) => [t.key, i])) as Record<Trade, number>;

/** How far along it is in each, 0 to 1. At 1 it is learned, for good. */
export type Practice = number[];
export const unpractised = (): Practice => TRADES.map(() => 0);
export const knows = (practice: readonly number[] | undefined, trade: Trade): boolean => (practice?.[INDEX[trade]] ?? 0) >= 1;

/** Put in some work, in whatever `needs` counts it by. True if that was the last of it. */
export function practise(practice: Practice, trade: Trade, much: number): boolean {
  const i = INDEX[trade];
  if (practice[i]! >= 1) return false;
  practice[i] = Math.min(1, practice[i]! + much / T.needs[trade]);
  return practice[i]! >= 1;
}

/** As it is sent and kept: never rounded up, or a browser would think something learned that is not. */
export const practiceSent = (practice: Practice): Practice => practice.map((n) => Math.floor(n * 1000) / 1000);

/** Read back what a browser says it had, or undefined if it makes no sense. A trade it does not mention is not begun. */
export function cleanPractice(data: unknown): Practice | undefined {
  if (!Array.isArray(data) || data.length > TRADES.length * 4 || !data.every((n) => Number.isFinite(n))) return undefined;
  return TRADES.map((_, i) => Math.max(0, Math.min(1, data[i] ?? 0)));
}

/** What a carpenter can make of things. */
const MAKESHIFT: Partial<Record<LooseKind, Part>> = { cask: 'plank', crate: 'plank', keg: 'plank', box: 'plank', pan: 'plate', bucket: 'plate' };
/** Will this do where that part is wanted, in these hands? */
export const willDo = (item: { kind: LooseKind; full: boolean }, wants: Part, carpenter: boolean): boolean =>
  item.kind === wants || (carpenter && !isPart(item.kind) && !item.full && MAKESHIFT[item.kind] === wants);

const turn = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const near = (metres: number) => (metres < 15 ? 'very close' : `about ${Math.round(metres / 10) * 10} metres off`);

/** Which way something is from the bow, in words. */
function off(bearing: number): string {
  const [side, a] = [bearing < 0 ? 'port' : 'starboard', Math.abs(bearing)];
  return a < 0.26 ? 'dead ahead' : a < 1.18 ? `off the ${side} bow` : a < 1.96 ? `to ${side}` : a < 2.88 ? `off the ${side} quarter` : 'right astern';
}
/** Which way something is going, as seen from the sub: `way` is its heading. */
function going(c: Craft, at: { x: number; z: number }, way: number): string {
  const closing = Math.cos(way - Math.atan2(c.z - at.z, c.x - at.x));
  return closing > 0.6 ? 'coming this way' : closing < -0.6 ? 'going away' : `crossing to ${Math.sin(way - c.heading) > 0 ? 'starboard' : 'port'}`;
}

/** What trained ears make of what the sonar hears, most pressing first. Nothing that it does not hear at all. */
export function readings({ craft: c, hunter: h, wild, pack, giant, trip }: Pick<Sub, 'craft' | 'hunter' | 'wild' | 'pack' | 'giant' | 'trip'>): string[] {
  const bound = voiceOf(JOBS[trip.job]?.site);
  const said: { first: number; words: string }[] = [];
  const from = (at: { x: number; z: number }) => ({ far: Math.hypot(at.x - c.x, at.z - c.z), bearing: turn(Math.atan2(at.z - c.z, at.x - c.x) - c.heading) });
  const singers = wild.filter((w) => w.species === 'whale');
  for (const v of c.heard) {
    const closest = <P extends { x: number; z: number }>(all: P[]) => [...all].sort((a, b) => Math.abs(turn(from(a).bearing - v.bearing)) - Math.abs(turn(from(b).bearing - v.bearing)))[0];
    if (v.kind === 'bell' || v.kind === 'organ' || v.kind === 'hammer' || v.kind === 'vent') {
      const at = closest(VOICES.filter((o) => o.kind === v.kind));
      // A vent is only worth a word when there is some danger of hitting its chimney.
      // Nor are the places nobody asked them to go.
      if (at && (v.kind === bound || (v.kind === 'vent' && from(at).far < 60))) said.push({ first: v.kind === 'vent' ? 4 : 3, words: `${v.kind === 'vent' ? 'A hot vent' : `The ${v.kind}`}, ${off(from(at).bearing)}, ${near(from(at).far)}` });
    } else if (v.kind === 'song') {
      const w = closest(singers);
      if (w) said.push({ first: 2, words: `A whale, ${off(from(w).bearing)}, ${near(from(w).far)}, ${going(c, w, w.heading)}` });
    } else if (v.kind === 'pack') {
      const at = middleOf(pack);
      if (at) said.push({ first: 1, words: `${pack.fish.length} lampjaws, ${off(from(at).bearing)}, ${near(from(at).far)}, ${pack.mood === 'losing' ? 'going away' : pack.mood === 'hunting' ? 'throwing themselves at our lights' : 'looking at our lights'}` });
    } else if (v.kind === 'giant') {
      const doing = giant.mood === 'holding' ? 'IT HAS HOLD OF US' : giant.mood === 'hunting' ? 'reaching for whatever moves' : 'watching for whatever moves';
      said.push({ first: giant.mood === 'away' ? 2 : 0, words: `Something vast, ${off(from(GIANT).bearing)}, ${near(from(GIANT).far)}, ${doing}` });
    } else if (h.mood !== 'away') {
      const { far, bearing } = from(h);
      const doing = h.act === 'charge' ? 'IT IS CHARGING' : h.act === 'windup' ? 'drawing back to charge' : h.mood === 'fooled' ? 'after our drummer' : h.mood === 'stalking' ? 'after a diver' : h.mood === 'losing' ? `losing interest, ${going(c, h, h.heading)}` : `${h.mood === 'hunting' ? 'hunting us' : 'listening for us'}, ${going(c, h, h.heading)}`;
      said.push({ first: 0, words: `The beast, ${off(bearing)}, ${near(far)}, ${doing}` });
    }
  }
  return said.sort((a, b) => a.first - b.first).slice(0, 3).map((s) => s.words);
}
