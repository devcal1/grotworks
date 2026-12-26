import { ASHORE } from '../sim/hull.ts';
import type { Level } from '../sim/level.ts';
import { covered, roomAt } from '../sim/water.ts';

type Spot = { x: number; y: number; z: number };

/** Kinds of place, by how they answer a noise. */
export type Place = 'snug' | 'hold' | 'iron' | 'wet' | 'hall' | 'open' | 'deep';

/** How long a place goes on answering, in seconds; how dull and how thick the answer is; how soon the first of it comes back; and how much of it there is. */
export const PLACES: Record<Place, { long: number; dull: number; first: number; much: number }> = {
  // Boards, canvas and clutter all round, close enough to touch.
  snug: { long: 0.32, dull: 0.72, first: 0.004, much: 0.2 },
  hold: { long: 0.6, dull: 0.62, first: 0.009, much: 0.26 },
  // Two decks tall, with a boiler in it.
  iron: { long: 1.15, dull: 0.34, first: 0.012, much: 0.34 },
  // Low, dripping and hard.
  wet: { long: 0.9, dull: 0.3, first: 0.007, much: 0.38 },
  hall: { long: 1.6, dull: 0.52, first: 0.018, much: 0.3 },
  open: { long: 0.5, dull: 0.8, first: 0.03, much: 0.05 },
  // The sea, which never quite stops.
  deep: { long: 4.2, dull: 0.9, first: 0.05, much: 0.42 },
};

const ROOMS: Record<string, Place> = { helm: 'snug', sonar: 'snug', loft: 'snug', stores: 'hold', hold: 'hold', engine: 'iron', lock: 'wet', bottom: 'wet', guns: 'hold', powder: 'snug', cabin: 'snug', deck: 'open', nose: 'snug', flight: 'snug', bay: 'iron', tunnel: 'snug', wings: 'snug', works: 'hold', tail: 'hold' };

/** What kind of place somebody's ears are in. */
export function placeOf(level: Level, ears: Spot, abroad: boolean): Place {
  if (abroad) return 'deep';
  if (ears.x > ASHORE) return 'hall';
  const room = roomAt(level, ears.x, ears.y, ears.z);
  return room < 0 ? (level.kind === 'ship' ? 'open' : 'snug') : ROOMS[level.rooms[room]!.name] ?? 'hold';
}

/** What a place answers a click with, on both sides, for a convolver. */
export function answer(place: Place, rate: number, random: () => number = Math.random): Float32Array[] {
  const { long, dull, first } = PLACES[place];
  const n = Math.ceil(long * rate);
  return [0, 1].map(() => {
    const side = new Float32Array(n);
    // The nearest walls, one at a time.
    for (let i = 0, t = first; i < 7 && t < long; i++, t *= 1.35 + random() * 0.4) side[Math.min(n - 1, Math.floor(t * rate))]! += (random() < 0.5 ? -1 : 1) * 0.55 * 0.78 ** i;
    // Then all of them together, duller as they go on.
    let [a, b] = [0, 0];
    const from = Math.floor(first * rate);
    for (let i = from; i < n; i++) {
      const t = (i - from) / (n - from);
      const k = Math.min(1, 0.03 + (1 - dull) * (1 - t) ** 1.5 * 0.9);
      a += (random() * 2 - 1 - a) * k;
      b += (a - b) * Math.min(1, k * 1.6);
      side[i]! += b * Math.exp(-6 * t) * 0.5 * Math.min(1, (i - from) / (0.006 * rate)) / Math.sqrt(k);
    }
    // As loud whichever place it is, so that `much` alone says how much of it is heard.
    let power = 0;
    for (const v of side) power += v * v;
    const scale = 1 / Math.sqrt(power);
    for (let i = 0; i < n; i++) side[i]! *= scale;
    return side;
  });
}

/** What is left of a sound after each thing in its way. */
const THROUGH = { doorway: 0.74, door: 0.3, hole: 0.7, cover: 0.32, planks: 0.16 };

/**
 * How clearly each room is heard from the one the ears are in, 1 for the same room. Sound goes by way of
 * open hatches and ladder holes, badly through shut ones, and hardly at all through a deck.
 */
export function clearness(level: Level, open: boolean[], from: number): number[] {
  const clear = level.rooms.map(() => (from < 0 ? 1 : THROUGH.planks));
  if (from < 0) return clear;
  clear[from] = 1;
  const ways = [
    ...level.hatches.map(({ rooms }, i) => ({ rooms, keeps: open[i] === false ? THROUGH.door : THROUGH.doorway })),
    ...level.openings.map((o) => ({ rooms: o.rooms, keeps: covered(level, open, o) ? THROUGH.cover : THROUGH.hole })),
  ];
  // Every room has been reached by its best way after as many rounds as there are rooms.
  for (let round = 0; round < level.rooms.length; round++) {
    for (const { rooms: [a, b], keeps } of ways) {
      clear[a] = Math.max(clear[a]!, clear[b]! * keeps);
      clear[b] = Math.max(clear[b]!, clear[a]! * keeps);
    }
  }
  return clear;
}

/** What walls do to a sound that comes through as clear as this: how loud it still is, and the highest pitch left in it. */
export const loudThrough = (clear: number) => 0.24 + 0.76 * clear;
export const pitchThrough = (clear: number) => 420 * (19_000 / 420) ** clear ** 0.85;

/** Two echoes that take turns: the place one is in, and the one just left dying away. */
export class Echo {
  readonly into: GainNode;
  private readonly sides: { node: ConvolverNode; send: GainNode; back: GainNode }[];
  private readonly answers = new Map<Place, AudioBuffer>();
  private readonly context: BaseAudioContext;
  private now = 0;
  private place: Place | null = null;

  constructor(context: BaseAudioContext, out: AudioNode) {
    this.context = context;
    this.into = context.createGain();
    this.sides = [0, 1].map(() => {
      const node = context.createConvolver();
      // The answers are levelled already.
      node.normalize = false;
      const [send, back] = [context.createGain(), context.createGain()];
      send.gain.value = 0;
      this.into.connect(send).connect(node).connect(back).connect(out);
      return { node, send, back };
    });
  }

  static buffer(context: BaseAudioContext, place: Place): AudioBuffer {
    const sides = answer(place, context.sampleRate);
    const buffer = context.createBuffer(2, sides[0]!.length, context.sampleRate);
    for (const [i, side] of sides.entries()) buffer.getChannelData(i).set(side);
    return buffer;
  }

  enter(place: Place): void {
    if (place === this.place) return;
    this.place = place;
    let answer = this.answers.get(place);
    if (!answer) this.answers.set(place, answer = Echo.buffer(this.context, place));
    const t = this.context.currentTime;
    this.sides[this.now]!.send.gain.setTargetAtTime(0, t, 0.06);
    this.now = 1 - this.now;
    const next = this.sides[this.now]!;
    next.node.buffer = answer;
    next.send.gain.setTargetAtTime(PLACES[place].much, t, 0.06);
  }
}
