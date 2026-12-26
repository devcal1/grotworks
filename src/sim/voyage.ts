/**
 * One trip from the dock and back: the job, the pieces on the bottom and who has hold of them, the
 * winch's rope, and what it all came to. It knows nothing of water, leaks or breath.
 */
import { TUNING } from '../tuning.ts';
import type { MissionKind } from './dock.ts';
import { DEEP, type Place, type Pose, toWorld, WAIST, type Waters } from './diving.ts';
import { type Body, STEP } from './movement.ts';
import type { Touch } from './flight.ts';
import { fitted, type Ledger, priceOf, type Ware, WARES } from './yard.ts';
import { raidsAfter } from './raids.ts';
import { JOBS, type Kind, LOOT, offersAfter, placeOf, RESTS, worthOf } from './salvage.ts';
import { CHORES } from './sites.ts';

const S = TUNING.salvage;

/** At the dock, under way, or back at the surface with everything being counted. */
export type Phase = 'dock' | 'dive' | 'home';

/** One of SALVAGE, by its place in that list. */
export interface Piece extends Place {
  at: 'sea' | 'hold' | 'lost';
  /** The players with a hand on it. */
  by: number[];
}

/** The winch's rope. It hangs out under the sub, and its place is that of its end. */
export interface Rope extends Place {
  /** The diver who has the end, or 0, and the piece it is tied to, or -1. Never both. */
  by: number;
  piece: number;
  /** Metres of it that are out. */
  long: number;
}

/** What each goblin did all dive, for the crew to argue over. */
export interface Tally { look: number; hammered: number; pumped: number; steered: number; hauled: number; pings: number; floored: number; deaths: number; outside: number; stoked: number; pelted: number; stabbed: number; /** Ticks pulled off. */ pried: number; /** Buckets thrown over the side. */ bailed: number; /** Seconds at the sail's ropes. */ hoisted: number; /** Guns let off. */ fired: number; /** Fires put out. */ doused: number; /** Boxes mended. */ rewired: number; /** Parts fitted, and salvage broken up for more. */ fitted: number; wrecked: number; /** Bombs let go, and landmarks brought down with them. */ dropped: number; flattened: number; /** Gnomes shot down on the way, and thrown out once they were aboard. */ downed: number; evicted: number; /** Gas bags of the *Decorum* burst. */ burst: number; /** Drummers and flares sent off, and times the jars went through the hull. */ launched: number; pulsed: number }
export const blankTally = (look: number): Tally => ({ look, hammered: 0, pumped: 0, steered: 0, hauled: 0, pings: 0, floored: 0, deaths: 0, outside: 0, stoked: 0, pelted: 0, stabbed: 0, pried: 0, bailed: 0, hoisted: 0, fired: 0, dropped: 0, flattened: 0, downed: 0, evicted: 0, burst: 0, doused: 0, rewired: 0, fitted: 0, wrecked: 0, launched: 0, pulsed: 0 });

/** How a dive that got home went. */
export interface Result {
  seconds: number;
  /** What was in the hold, what it fetched, and what the job paid on top. */
  stowed: number[];
  worth: number;
  pay: number;
  /** For beating the gnomes home with something to show, or 0; and how they did, if they were racing: when they got home, or 0, and how much they had. */
  purse: number;
  gnomes: { home: number; loot: number } | null;
  /** How the aeroplane came down, and what that took off the pay. */
  down?: { how: Exclude<Touch, 'crash'>; cost: number; /** Had she been to the city? */ been: boolean; /** Which of LANDMARKS were brought down, and how many times she went over. */ downs: number[]; passes: number; /** Was the job done, and the *Decorum* brought down? */ done: boolean; sunk: boolean };
  /** Pieces thrown away to get home. */
  dumped: number;
  mended: number;
  woken: number;
  /** Looks of those still outside when the sub came up. */
  left: number[];
  tally: Tally[];
  /** Who is ready to go back to the dock. */
  ready: number[];
}

/** Plain data, sent to browsers as it is. */
export interface Trip {
  phase: Phase;
  /** Which mission the crew has chosen, and so which vessel it has. Before it takes a job, the dive. */
  mission: MissionKind;
  /** Which of that mission's jobs the crew has taken, or -1: JOBS, RACES or RAIDS. */
  job: number;
  /** The jobs pinned to the sub's board, by their places in JOBS. */
  offers: number[];
  /** And to the aeroplane's, by their places in RAIDS. */
  raids: number[];
  /** How far on each of CHORES is, from 0 to 1. */
  chores: number[];
  /** Seconds until casting off, once somebody is aboard. */
  going: number | null;
  /** All the brass this crew has ever banked, and how many dives have come home. */
  bank: number;
  trips: number;
  /** What it has bought for the sub. See yard.ts. */
  owned: Ware[];
  pieces: Piece[];
  /** Pieces in the hold, in the order they came aboard. */
  stowed: number[];
  rope: Rope;
  /** Turns of the winch so far. */
  wound: number;
  result: Result | null;
}

/** Where a diver holds what it carries. */
export const heldAt = (b: Pick<Body, 'x' | 'y' | 'z' | 'yaw'>): Place => ({ x: b.x - Math.sin(b.yaw) * 0.62, y: b.y + WAIST - 0.1, z: b.z - Math.cos(b.yaw) * 0.62 });
export const mouthOf = (c: Pose, { mouth } = DEEP): Place => toWorld(c, { ...mouth, y: mouth.y - 0.5 });
export const blockOf = (c: Pose, { block } = DEEP): Place => toWorld(c, block);
const coiled = (): Rope => ({ x: 0, y: 0, z: 0, by: 0, piece: -1, long: S.hangs });
const apart = (a: Place, b: Place) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
type Diver = Body & { id: number };

export class Voyage {
  readonly is: Trip = { phase: 'dive', mission: 'dive', job: -1, offers: offersAfter(0), raids: raidsAfter(0), chores: [], going: null, bank: 0, trips: 0, owned: [], pieces: [], stowed: [], rope: coiled(), wound: 0, result: null };
  /** Pieces lying where they came to rest. */
  private readonly resting = new Set<number>();
  dumped = 0;

  constructor(ledger?: Ledger) {
    if (ledger) Object.assign(this.is, structuredClone(ledger));
    this.reset();
  }

  /** Metres of rope on the winch. */
  private get cable(): number {
    return fitted(this.is, 'rope') ? TUNING.yard.cable : S.cable;
  }

  /** Buy something for the sub. False if there is not the brass, or she has it already. */
  buy(index: number): boolean {
    const { key } = WARES[index]!;
    if (this.is.owned.includes(key) || this.is.bank < priceOf(index)) return false;
    this.is.bank -= priceOf(index);
    this.is.owned = [...this.is.owned, key];
    return true;
  }

  /** What there is to bring up on this mission. */
  get kinds(): Kind[] {
    return LOOT[this.is.mission];
  }

  /** Put everything back on the bottom. */
  reset(): void {
    Object.assign(this.is, { going: null, offers: offersAfter(this.is.trips), raids: raidsAfter(this.is.trips), chores: CHORES.map(() => 0), stowed: [], rope: coiled(), wound: 0, result: null, pieces: this.kinds.map((k): Piece => ({ ...placeOf(k), at: 'sea', by: [] })) } satisfies Partial<Trip>);
    this.resting.clear();
    for (const i of this.kinds.keys()) this.resting.add(i);
    this.dumped = 0;
  }

  /** Tonnes in the hold. */
  get cargo(): number {
    return this.is.stowed.reduce((sum, i) => sum + (this.kinds[i]!.heavy ? S.tonnes.heavy : S.tonnes.light), 0);
  }

  get worth(): number {
    return worthOf(this.is.stowed, this.kinds);
  }

  heldBy(id: number): number {
    return this.is.pieces.findIndex((p) => p.by.includes(id));
  }

  grab(id: number, index: number): void {
    const p = this.is.pieces[index]!;
    if (p.at !== 'sea' || this.heldBy(id) >= 0 || this.is.rope.by === id || p.by.length >= (this.kinds[index]!.heavy ? 2 : 1)) return;
    p.by.push(id);
    this.resting.delete(index);
  }

  letGo(id: number): void {
    for (const p of this.is.pieces) if (p.by.includes(id)) p.by = p.by.filter((b) => b !== id);
    if (this.is.rope.by === id) this.is.rope.by = 0;
  }

  /** Take the end of the rope. */
  take(id: number): void {
    const { rope } = this.is;
    if (rope.by || rope.piece >= 0 || this.heldBy(id) >= 0) return;
    rope.by = id;
  }

  /** Out of whoever's hands it was in. Returns whose. */
  snatch(): number {
    const { by } = this.is.rope;
    this.is.rope.by = 0;
    return by;
  }

  /** Tie the rope to a piece. */
  tie(id: number, piece: number): void {
    const { rope, pieces } = this.is;
    if ((rope.by && rope.by !== id) || rope.piece >= 0 || pieces[piece]!.at !== 'sea') return;
    this.letGo(id);
    rope.piece = piece;
    this.resting.delete(piece);
  }

  /** Into the hold. Returns the piece, for whoever cares what it was. */
  stow(index: number): number {
    const p = this.is.pieces[index]!;
    p.at = 'hold';
    p.by = [];
    if (this.is.rope.piece === index) Object.assign(this.is.rope, { piece: -1, long: S.hangs });
    this.is.stowed = [...this.is.stowed, index];
    return index;
  }

  /** Break a piece up where it lies in the hold. */
  wreck(index: number): void {
    this.is.pieces[index]!.at = 'lost';
    this.is.stowed = this.is.stowed.filter((i) => i !== index);
  }

  /** Let the bottom of the hold fall out. What went in first is wedged in the corners, and stays. */
  dump(): void {
    const many = Math.ceil(this.is.stowed.length * S.keep);
    // Whoever is in a barrel hangs on.
    const kept = this.is.stowed.filter((i, n) => n < many || this.kinds[i]!.shape === 'nephew');
    for (const i of this.is.stowed) if (!kept.includes(i)) this.is.pieces[i]!.at = 'lost';
    this.dumped += this.is.stowed.length - kept.length;
    this.is.stowed = kept;
    this.is.rope.piece = -1;
  }

  /** Move what is held, hauled or sinking. `winding` is whether anyone is at the winch. Returns what the winch brought in. */
  step(c: Pose, divers: Diver[], winding: boolean, sea = DEEP): number | null {
    const { pieces, rope } = this.is;
    const { kinds } = this;
    const by = new Map(divers.map((d) => [d.id, d]));
    for (const d of divers) if (d.load !== 4) d.load = 0;
    this.pay(c, by.get(rope.by), winding, sea);
    for (const [i, p] of pieces.entries()) {
      if (p.at !== 'sea') continue;
      // Whatever nobody has hold of goes up with a geyser.
      const jet = p.by.length || rope.piece === i ? 0 : sea.lift?.(p.x, p.y, p.z) ?? 0;
      if (jet > 1) this.resting.delete(i);
      if (this.resting.has(i)) continue;
      const near = p.by.filter((id) => {
        const d = by.get(id);
        return d && d.out && d.down === 0 && apart(heldAt(d), p) < S.part;
      });
      if (near.length !== p.by.length) p.by = near;
      const { heavy } = kinds[i]!;
      const lifted = p.by.length >= (heavy ? 2 : 1);
      for (const id of p.by) by.get(id)!.load = !heavy ? 1 : lifted ? 2 : 3;
      if (lifted) {
        const hands = p.by.map((id) => heldAt(by.get(id)!));
        for (const k of ['x', 'y', 'z'] as const) p[k] += (hands.reduce((sum, h) => sum + h[k], 0) / hands.length - p[k]) * 0.3;
      }
      const hauled = rope.piece === i && this.haul(c, p, winding && !p.by.length, sea);
      if (hauled) return this.stow(i);
      if (lifted) continue;
      if (jet > 1) p.y += jet * (heavy ? 0.7 : 0.9) * STEP;
      const under = sea.clearance(p.x, p.y, p.z);
      if (under.gap > RESTS + 0.02) p.y -= Math.min(S.sink * STEP, under.gap - RESTS);
      else if (under.gap < RESTS) for (const [k, n] of [['x', under.nx], ['y', under.ny], ['z', under.nz]] as const) p[k] += n * Math.min(0.5, RESTS - under.gap);
      if (rope.piece !== i && !p.by.length && under.ny > 0.6 && under.gap <= RESTS + 0.02) this.resting.add(i);
    }
    return null;
  }

  /** The rope's end, when it is in somebody's hands or in nobody's. */
  private pay(c: Pose, holder: Diver | undefined, winding: boolean, sea: Waters): void {
    const { rope } = this.is;
    if (rope.piece >= 0) return;
    const block = blockOf(c, sea);
    if (rope.by) {
      const end = holder && heldAt(holder);
      const far = end ? apart(block, end) : 0;
      // It runs out as it is swum away, and at its end it goes no further.
      if (end && holder.out && holder.down === 0 && far <= this.cable) {
        holder.load = 1;
        Object.assign(rope, end, { long: Math.max(far + 0.6, sea.hangs) });
        return;
      }
      rope.by = 0;
    }
    if (winding && rope.long > sea.hangs) {
      this.is.wound += STEP * 1.6;
      rope.long = Math.max(sea.hangs, rope.long - S.empty * STEP);
    }
    if (rope.long <= sea.hangs) {
      Object.assign(rope, toWorld(c, { ...sea.block, y: sea.block.y - sea.hangs }));
      return;
    }
    rope.y -= S.sink * STEP;
    const under = sea.clearance(rope.x, rope.y, rope.z);
    if (under.gap < 0.15) for (const [k, n] of [['x', under.nx], ['y', under.ny], ['z', under.nz]] as const) rope[k] += n * Math.min(0.5, 0.15 - under.gap);
    const far = apart(block, rope);
    if (far > rope.long) for (const k of ['x', 'y', 'z'] as const) rope[k] += (block[k] - rope[k]) * (1 - rope.long / far);
  }

  /** Keep a piece within the rope's length of the sub. True once it is up at the block. */
  private haul(c: Pose, p: Piece, winding: boolean, sea: Waters): boolean {
    const { rope } = this.is;
    const block = blockOf(c, sea);
    const far = apart(block, p);
    Object.assign(rope, { x: p.x, y: p.y, z: p.z });
    if (far > this.cable + S.snap) {
      Object.assign(rope, { piece: -1, long: this.cable });
      return false;
    }
    rope.long = Math.min(rope.long, Math.max(far, 1) + 1.5);
    if (winding) {
      this.is.wound += STEP * 0.7;
      // It strains, but does not wind in what will not come.
      rope.long = Math.max(rope.long - S.reel * STEP, far - 2.5, 0.5);
    }
    if (far > rope.long) {
      const pull = Math.min(far - rope.long, 5 * STEP) / far;
      for (const k of ['x', 'y', 'z'] as const) p[k] += (block[k] - p[k]) * pull;
    }
    return winding && far < 1.6;
  }

  /** Back at the surface, over the line, or on the ground. Count it up. `race` is what a race or a raid pays; otherwise it is the job's pay, if it was done. */
  finish(facts: Pick<Result, 'seconds' | 'mended' | 'woken' | 'left' | 'tally'>, race?: Pick<Result, 'pay' | 'purse' | 'gnomes' | 'down'>): void {
    const { is } = this;
    const paid = race ?? { pay: is.job >= 0 && JOBS[is.job]!.done(is) ? JOBS[is.job]!.pay : 0, purse: 0, gnomes: null };
    is.result = { ...facts, ...paid, stowed: is.stowed, worth: this.worth, dumped: this.dumped, ready: [] };
    is.bank += this.worth + paid.pay + paid.purse;
    is.trips++;
    is.phase = 'home';
  }
}
