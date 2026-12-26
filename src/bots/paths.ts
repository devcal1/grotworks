/** Finding the way about a vessel on foot, for bots: a grid over each deck, joined by the ladders. */
import type { Leak } from '../sim/damage.ts';
import { outOf } from '../sim/hull.ts';
import type { Level } from '../sim/level.ts';
import { type Body, BUTTON, eyeHeight, hasRoom, isSwimming } from '../sim/movement.ts';
import { type Flooding, waterAt } from '../sim/water.ts';
import { TUNING } from '../tuning.ts';

export type Spot = { x: number; y: number; z: number };
export type Keys = { buttons: number; yaw: number; pitch: number };
export const CELL = 0.25;
/** Maps kept of the way to somewhere, about 30 KB each. */
const MOST = 300;
const Z0 = -4;
const DEEP = Math.round(8 / CELL);

export class Paths {
  private readonly level: Level;
  private readonly decks: number[];
  private readonly x0: number;
  private readonly wide: number;
  /** Squares on each deck. */
  private readonly deck: number;
  /** Height of the floor in each square of each deck, or null where nobody can stand. */
  private readonly floor: (number | null)[];
  /** The squares at each deck a ladder serves, lowest first. */
  private readonly ladders: number[][];
  private readonly shut: number;
  private readonly ways: { first: Int32Array; next: Int32Array };
  private readonly maps = new Map<number, Int16Array>();

  /** `shut` is a ladder with a cover over it, which is only more deck to walk on. */
  constructor(level: Level, decks: number[], x0: number, long: number, shut = -1) {
    this.shut = shut;
    this.level = level;
    this.decks = decks;
    this.x0 = x0;
    this.wide = Math.round(long / CELL);
    this.deck = this.wide * DEEP;
    this.floor = Array.from({ length: this.deck * decks.length }, (_, i) => {
      const { x, z } = this.at(i);
      const deck = decks[Math.floor(i / this.deck)]!;
      // The foot of a ladder is in the way of anyone walking aft: they would only climb it.
      if (level.ladders.some((l) => l.y0 === deck && x < l.x - 0.2 && x > l.x - 0.8 && Math.abs(l.z - z) < 0.5)) return null;
      // Walking across a ladder's hole works, since goblins catch hold and step off the other side.
      const over = level.ladders.some((l) => l.y1 >= deck && Math.abs(l.x - x) < 0.45 && Math.abs(l.z - z) < 0.45);
      let y = over ? deck : -Infinity;
      for (const b of level.boxes) if (b.y1 <= deck + 0.3 && b.y1 > y && b.y1 > deck - 0.1 && x > b.x0 - 0.25 && x < b.x1 + 0.25 && z > b.z0 - 0.25 && z < b.z1 + 0.25) y = b.y1;
      return Number.isFinite(y) && hasRoom(level.boxes, x, y, z, TUNING.goblin.height, level.hull) ? y : null;
    });
    this.ladders = level.ladders.map((l, i) => i === shut ? [] : [l.y0, ...l.stops].map((y) => this.cellOf(l.x, y + 0.1, l.z)));
    this.ways = this.links();
  }

  private at(i: number) {
    return { x: this.x0 + ((i % this.wide) + 0.5) * CELL, z: Z0 + (Math.floor((i % this.deck) / this.wide) + 0.5) * CELL };
  }
  deckOf(y: number): number {
    let n = 0;
    while (n < this.decks.length - 1 && y >= this.decks[n + 1]! - 0.7) n++;
    return n;
  }
  private cellOf(x: number, y: number, z: number): number {
    // On a ladder that passes a deck without stopping, one is above the last it did stop at.
    const l = this.level.ladders.find((l) => Math.abs(l.x - x) < 0.5 && Math.abs(l.z - z) < 0.5 && y > l.y0 - 0.1 && y < l.y1 + 0.2);
    const deck = this.deckOf(l ? [l.y0, ...l.stops].filter((s) => s - 0.7 <= y).at(-1)! : y);
    return Math.max(0, Math.min(this.wide - 1, Math.floor((x - this.x0) / CELL))) + this.wide * Math.max(0, Math.min(DEEP - 1, Math.floor((z - Z0) / CELL))) + this.deck * deck;
  }

  /** Every square that each can be reached from in one step: those of square `i` are `next[first[i]]` up to `next[first[i + 1]]`. Worked out once, since a server cannot stop to think. */
  private links(): { first: Int32Array; next: Int32Array } {
    const { floor, wide, ladders } = this;
    const first = new Int32Array(floor.length + 1);
    const next: number[] = [];
    for (let i = 0; i < floor.length; i++) {
      for (const ends of ladders) {
        const n = ends.indexOf(i);
        if (n >= 0) for (const j of [ends[n - 1], ends[n + 1]]) if (j !== undefined) next.push(j);
      }
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        const [cx, cz] = [(i % wide) + dx, Math.floor((i % this.deck) / wide) + dz];
        if (cx < 0 || cz < 0 || cx >= wide || cz >= DEEP) continue;
        const j = i + dx + dz * wide;
        // Walking from j to i: up no more than a step.
        if (floor[j] !== null && (floor[i] ?? floor[j]!) - floor[j]! <= TUNING.goblin.stepHeight) next.push(j);
      }
      first[i + 1] = next.length;
    }
    return { first, next: Int32Array.from(next) };
  }

  /** Steps from every square to one of them. */
  private mapTo(goal: number): Int16Array {
    let map = this.maps.get(goal);
    if (map) return map;
    // Leaks are never twice in one place, and a server runs for months.
    if (this.maps.size >= MOST) this.maps.delete(this.maps.keys().next().value!);
    const { first, next } = this.ways;
    this.maps.set(goal, map = new Int16Array(this.floor.length).fill(-1));
    map[goal] = 0;
    const queue = new Int32Array(map.length);
    queue[0] = goal;
    for (let q = 0, end = 1; q < end; q++) {
      const i = queue[q]!;
      for (let n = first[i]!; n < first[i + 1]!; n++) {
        const j = next[n]!;
        if (map[j] !== -1) continue;
        map[j] = map[i]! + 1;
        queue[end++] = j;
      }
    }
    return map;
  }

  /** Steps left from one place to another; the first may be in a tight spot between squares. -1 if there is no way. */
  steps(from: Spot, to: Spot): number {
    const map = this.mapTo(this.cellOf(to.x, to.y, to.z));
    const here = map[this.cellOf(from.x, from.y, from.z)]!;
    if (here >= 0) return here;
    const near = [-1, 0, 1].flatMap((dx) => [-1, 0, 1].map((dz) => map[this.cellOf(from.x + dx * CELL, from.y, from.z + dz * CELL)]!)).filter((n) => n >= 0);
    return near.length ? Math.min(...near) + 1 : -1;
  }

  /** Places to stand and hammer at a leak, out of its jet: one each side, from the highest deck it can be reached from. */
  besides(leak: Leak): Spot[] {
    const n = outOf(leak);
    for (let deck = this.deckOf(leak.y); deck >= 0; deck--) {
      const floor = this.decks[deck]!;
      const spots = [0.5, -0.5].flatMap((aside) => {
        // Where the hull slopes, there is no standing right against it.
        for (let out = 0.6; out < 1.7; out += 0.1) {
          const [x, z] = [leak.x + n.x * out + n.z * aside, leak.z + n.z * out - n.x * aside];
          const near = Math.hypot(x - leak.x, floor + eyeHeight(false) - leak.y, z - leak.z) < TUNING.repair.reach;
          if (near && hasRoom(this.level.boxes, x, floor, z, TUNING.goblin.height, this.level.hull)) return [{ x, y: floor, z }];
        }
        return [];
      });
      if (spots.length) return spots;
    }
    return [];
  }

  /** Places to stand at arm's length from something burning. */
  round(f: { x: number; y: number; z: number }): Spot[] {
    const floor = this.decks[this.deckOf(f.y)]!;
    return Array.from({ length: 8 }, (_, i) => ({ x: f.x + Math.cos(i * Math.PI / 4) * 1.15, y: floor, z: f.z + Math.sin(i * Math.PI / 4) * 1.15 }))
      .filter((s) => hasRoom(this.level.boxes, s.x, floor, s.z, TUNING.goblin.height, this.level.hull));
  }

  /** Has it got there? */
  arrived(p: Spot, to: Spot, near = 0.3): boolean {
    return Math.hypot(to.x - p.x, to.z - p.z) < near && this.deckOf(to.y) === this.deckOf(p.y);
  }

  /** The keys that take a goblin a little further on its way. */
  toward(p: Body, to: Spot, state: Flooding): Keys {
    const { level } = this;
    const face = (t: { x: number; z: number }) => Math.atan2(-(t.x - p.x), -(t.z - p.z));
    const map = this.mapTo(this.cellOf(to.x, to.y, to.z));
    const here = this.cellOf(p.x, p.y, p.z);
    // Is the way on up or down the ladder here?
    const ladder = level.ladders.findIndex((l, i) => i !== this.shut && Math.abs(l.x - p.x) < 0.5 && Math.abs(l.z - p.z) < 0.5 && p.y > l.y0 - 0.1 && p.y < l.y1 + 0.1);
    if (ladder >= 0) {
      const costs = this.ladders[ladder]!.map((c) => map[c]!);
      const want = costs.indexOf(Math.min(...costs));
      const goal = [level.ladders[ladder]!.y0, ...level.ladders[ladder]!.stops][want]!;
      if (p.grounded && goal < p.y - 0.15) return { yaw: face(level.ladders[ladder]!), pitch: 0, buttons: BUTTON.forward };
      // Nobody afloat gets their feet right down to the deck.
      const floats = isSwimming(p, waterAt(level, state, p.x, p.y, p.z));
      if (Math.abs(goal - p.y) > (want ? 0.15 : floats ? 1.2 : 0.005)) return { pitch: 0, yaw: Math.PI / 2, buttons: goal > p.y ? BUTTON.jump : BUTTON.crouch };
    }
    let next: { x: number; z: number } = to;
    if (map[here]! > 1 || map[here] === -1) {
      // The best of the squares round about, looking two ahead so corners are cut.
      let least = Infinity;
      for (let dx = -2; dx <= 2; dx++) for (let dz = -2; dz <= 2; dz++) {
        const j = this.cellOf(p.x + dx * CELL, p.y, p.z + dz * CELL);
        const cost = map[j]!;
        if (cost < 0 || cost + Math.hypot(dx, dz) * 0.2 >= least) continue;
        const middle = this.cellOf(p.x + dx * CELL / 2, p.y, p.z + dz * CELL / 2);
        if (this.floor[middle] === null) continue;
        least = cost + Math.hypot(dx, dz) * 0.2;
        next = this.at(j);
      }
    }
    let buttons: number = BUTTON.forward;
    const water = waterAt(level, state, p.x, p.y, p.z);
    // Duck under the lintel when the water is up to it.
    const door = level.hatches.find((h) => Math.hypot((h.x0 + h.x1) / 2 - p.x, (h.z0 + h.z1) / 2 - p.z) < 1.3 && p.y > h.y0 - 0.5 && p.y < h.y1);
    if (isSwimming(p, water) && door && p.y + TUNING.goblin.height > door.y1 - 0.05) buttons |= BUTTON.crouch;
    return { buttons, yaw: face(next), pitch: 0 };
  }
}

/** Look at something from where one stands, with some keys down. */
export function facing(p: Body, look: Spot, buttons: number): Keys {
  return { buttons, yaw: Math.atan2(-(look.x - p.x), -(look.z - p.z)), pitch: Math.max(-1.5, Math.min(1.5, Math.atan2(look.y - p.y - eyeHeight(p.crouched), Math.hypot(look.x - p.x, look.z - p.z)))) };
}
