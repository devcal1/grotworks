/**
 * What stands in the gulf past the trench. It goes by neither noise nor light but by movement: whatever stirs below the
 * shelf while its eyes are open. Roused, it reaches out of the dark with one long arm, which comes on only while
 * something moves. Nothing hurts it. Whoever keeps still is let be, and a sub that is held and keeps still is put down.
 */
import { TUNING } from '../tuning.ts';
import type { Craft } from './craft.ts';
import { hullGap, type Place, toLocal, toWorld } from './diving.ts';
import { type Hunter, menace, openWater } from './hunter.ts';
import { HULL } from './hull.ts';
import { STEP } from './movement.ts';
import { GIANT, groundAt, GULF } from './seafloor.ts';

const G = TUNING.giant;

export type Notice = 'stir' | 'reach' | 'grab' | 'squeeze' | 'sigh';
/** Plain data, sent to browsers as it is. */
export interface Colossus {
  mood: 'away' | 'curious' | 'hunting' | 'holding' | 'losing';
  /** How sure it is that something is there, 0 to 1. */
  interest: number;
  /** The palm of its hand, in the world. */
  hand: Place;
  /** How far its fingers have closed, 0 to 1. */
  grip: number;
  /** Does it see something stir, at this moment? */
  sees: boolean;
  /** What the hand is after: a diver, 0 for the sub, or -1. */
  prey: number;
  /** While it holds her: how near she is to being put down, 0 to 1. */
  calm: number;
  /** Seconds until it can see again, after a flare. */
  dazzled: number;
  /** The last sound it made. `id` counts up. */
  call: { id: number; kind: Notice };
}

/** A diver, as it sees one: the middle of its body and how it moves. */
export type Swimmer = Place & { id: number; vx: number; vy: number; vz: number };

/** Its eyes, and its shoulder, in the world. */
export const EYES = { x: GIANT.x + 2, y: GIANT.y - 2, z: GIANT.z - 32 };
export const SHOULDER = { x: GIANT.x + 6, y: GIANT.y - 22, z: GIANT.z - 22 };
/** Seconds a flare takes to come to its full brightness. */
const DAWNS = 0.8;
const REST = { y: GIANT.y - 100, z: GULF.z0 + 44 };

/** Seconds into one round of its eyes opening and shutting. They go by the dive's own clock. */
export const roundOf = (clock: number) => ((clock % G.every) + G.every) % G.every;
/** Are they open, with nothing to keep them so? */
export const watching = (clock: number) => roundOf(clock) < G.open;

const away = (a: Place, b: Place) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);
/** Can it see this far, with nothing in the way? What is not down below the shelf's lip is out of its world. */
export const inView = (p: Place) => p.y < G.below && away(p, EYES) < G.sight && openWater(EYES, p);

/** How strongly it is felt aboard, 0 to 1, as the hunter is. */
export function awe(g: Colossus, c: Place): number {
  if (g.mood === 'holding') return 1;
  if (g.mood === 'hunting') return 0.45 + 0.5 * Math.max(0, Math.min(1, (70 - away(g.hand, c)) / 55));
  return g.mood === 'away' ? 0 : 0.35;
}

/** Whatever is worst of what is out there. */
export const dreadOf = ({ hunter, giant, craft }: { hunter: Hunter; giant: Colossus; craft: Craft }) => Math.max(menace(hunter, craft), awe(giant, craft));

/** What can be heard of it: its breath, but only while its eyes are open. */
export function breathOf(g: Colossus, c: Craft): { x: number; z: number; loud: number } | null {
  const roused = g.mood === 'hunting' || g.mood === 'holding';
  return c.y < G.heard.depth && away(c, GIANT) < G.heard.from && (roused || watching(c.clock)) ? { x: GIANT.x, z: GIANT.z, loud: roused ? 0.95 : 0.6 } : null;
}

export class Watcher {
  readonly is: Colossus = { mood: 'away', interest: 0, hand: { x: GIANT.x, ...REST }, grip: 0, sees: false, prey: -1, calm: 0, dazzled: 0, call: { id: 0, kind: 'sigh' } };
  /** Seconds before anything can rouse it again. */
  private sated = 0;
  /** Seconds in this mood. */
  private spent = 0;
  /** Seconds since each thing it can see last moved. 0 is the sub. */
  private readonly still = new Map<number, number>();
  /** Has the hand come up over the edge? */
  private risen = false;
  private side = 1;
  private anger = 0;
  private squeezes = 0;
  private rest = 0;
  /** Where she was when it took hold. */
  private from = { x: 0, z: 0 };

  private call(kind: Notice): void {
    this.is.call = { id: this.is.call.id + 1, kind };
  }

  private feel(mood: Colossus['mood']): void {
    this.is.mood = mood;
    this.spent = 0;
  }

  private lose(rest: number): void {
    const { is } = this;
    Object.assign(is, { interest: 0, prey: -1, calm: 0, sees: false });
    this.sated = rest;
    this.feel('losing');
    this.call('sigh');
  }

  /** Something has pulled her out of its hand. */
  shake(): boolean {
    if (this.is.mood !== 'holding') return false;
    this.lose(G.sated);
    return true;
  }

  /**
   * One step. `stirring` is whether it sees anybody move aboard while it holds her, and `may` whether it can be roused
   * at all. A flare going off before its eyes blinds it for a while. Returns the diver it has caught, and whether it has just squeezed.
   */
  step(c: Craft, divers: Swimmer[], stirring: boolean, may: boolean, flares: (Place & { age: number })[] = []): { caught: number | null; squeeze: boolean } {
    const { is } = this;
    const none = { caught: null, squeeze: false };
    this.spent += STEP;
    is.dazzled = Math.max(0, ...flares.filter((f) => f.age > DAWNS && away(f, EYES) < G.sight && openWater(EYES, f)).map((f) => DAWNS + TUNING.lures.flare.dazzles - f.age));
    if (!may && (is.mood === 'curious' || is.mood === 'hunting' || is.mood === 'holding')) this.lose(G.sated);
    if (is.mood === 'losing' || is.mood === 'away') {
      this.sated = Math.max(0, this.sated - STEP);
      this.sink();
      if (is.mood === 'losing') {
        if (this.spent > G.gone) this.feel('away');
        return none;
      }
    }
    if (is.mood === 'holding') return { caught: null, squeeze: this.hold(c, stirring) };

    const open = is.mood === 'hunting' || watching(c.clock);
    let much = 0;
    for (const id of this.still.keys()) if (id && !divers.some((d) => d.id === id)) this.still.delete(id);
    const see = (id: number, p: Place & { vx: number; vy: number; vz: number }, least: number, most: number, weight: number) => {
      const moves = open && may && !is.dazzled ? Math.min(1, (Math.hypot(p.vx, p.vy, p.vz) - least) / (most - least)) : 0;
      const seen = moves > 0 && inView(p);
      this.still.set(id, seen ? 0 : (this.still.get(id) ?? 99) + STEP);
      if (seen) much += moves / weight;
    };
    see(0, c, G.still.sub, G.flat.sub, G.rouse.sub);
    for (const d of divers) see(d.id, d, G.still.diver, G.flat.diver, G.rouse.diver);
    is.sees = much > 0;
    if (this.sated > 0) return none;

    is.interest = Math.max(0, Math.min(1, is.interest + STEP * (much || -1 / (is.mood === 'hunting' ? G.gropes : G.forget))));
    if (is.mood === 'away' && is.interest >= G.stirsAt) {
      this.feel('curious');
      this.call('stir');
    } else if (is.mood === 'curious' && is.interest >= 1) {
      this.feel('hunting');
      this.call('reach');
      this.risen = false;
      is.hand = { x: Math.max(GULF.x0 + 12, Math.min(GULF.x1 - 12, c.x)), ...REST };
    } else if (is.mood === 'curious' && is.interest < G.boredAt) this.lose(0);
    else if (is.mood === 'hunting' && is.interest <= 0) this.lose(G.rest);
    if (is.mood !== 'hunting') return none;

    // Whatever moved last is what it is after, and it keeps to that while there is nothing to choose between them.
    let [prey, least] = [is.prey, (this.still.get(is.prey) ?? 99) - 0.3];
    for (const [id, since] of this.still) if (since < least) [prey, least] = [id, since];
    is.prey = prey;
    const goal = prey === 0 ? c : divers.find((d) => d.id === prey);
    is.grip += (0.12 - is.grip) * STEP;
    // It has to come up out of the gulf before there is anything to see, and does that whatever they do.
    const below = is.hand.y < G.below - 55;
    if (!goal || ((this.still.get(prey) ?? 99) > G.lingers && !below)) return none;
    const side = Math.sign(toLocal(c, is.hand).z) || 1;
    const at = prey === 0 ? toWorld(c, { x: 0, y: HULL.axis, z: side * (HULL.radius + 0.6) }) : goal;
    const over = { x: at.x, y: at.y + 7, z: Math.max(at.z + 17, GULF.z0 + 14) };
    if (!this.risen && (away(is.hand, over) < 3 || away(is.hand, at) < 14)) this.risen = true;
    const to = this.risen ? at : over;
    const far = away(is.hand, to) || 1;
    const go = Math.min(far, G.speed * (this.risen ? 1 : 1.3) * STEP);
    for (const k of ['x', 'y', 'z'] as const) is.hand[k] += ((to[k] - is.hand[k]) / far) * go;
    is.hand.y = Math.max(is.hand.y, Math.min(at.y, groundAt(is.hand.x, is.hand.z) + 2));
    // Only what is moving. A hand can brush right past somebody who is not.
    if (prey > 0 && (this.still.get(prey) ?? 99) < 0.4 && away(is.hand, at) < G.grabs) {
      this.lose(G.sated);
      return { caught: prey, squeeze: false };
    }
    if (prey === 0 && hullGap(toLocal(c, is.hand)).gap < 1.6) {
      this.feel('holding');
      this.call('grab');
      this.side = side;
      this.anger = this.squeezes = 0;
      this.rest = G.firstSqueeze;
      this.from = { x: c.x, z: c.z };
      is.interest = 1;
    }
    return none;
  }

  /** Back down where it came from. */
  private sink(): void {
    const { hand } = this.is;
    this.is.grip *= Math.exp(-STEP * 1.5);
    const far = away(hand, { x: hand.x, ...REST });
    if (far < 0.5) return;
    const go = Math.min(far, G.speed * 1.4 * STEP);
    // Out over the edge first.
    const to = hand.z < GULF.z0 + 12 ? { y: hand.y + 1, z: GULF.z0 + 20 } : REST;
    const way = Math.hypot(to.y - hand.y, to.z - hand.z) || 1;
    hand.y += ((to.y - hand.y) / way) * go;
    hand.z += ((to.z - hand.z) / way) * go;
  }

  /** It has her, and looks in at the windows. Returns whether it has just lost patience. */
  private hold(c: Craft, stirring: boolean): boolean {
    const { is } = this;
    is.prey = 0;
    is.sees = stirring;
    is.grip += (1 - is.grip) * (1 - Math.exp(-2 * STEP));
    const to = toWorld(c, { x: 0, y: HULL.axis, z: this.side * (HULL.radius + 0.5) });
    const near = 1 - Math.exp(-5 * STEP);
    for (const k of ['x', 'y', 'z'] as const) is.hand[k] += (to[k] - is.hand[k]) * near;
    // Out over the gulf, slowly, and never deeper than she was meant to go.
    const drawn = Math.hypot(c.x - this.from.x, c.z - this.from.z) > G.draws.far || c.z > GULF.z1 - 60;
    const pull = 1 - Math.exp(-3 * STEP);
    c.moored = false;
    c.vx += ((drawn ? 0 : Math.sign(GIANT.x - c.x) * Math.min(0.4, Math.abs(GIANT.x - c.x) * 0.02)) - c.vx) * pull;
    c.vz += ((drawn ? 0 : G.draws.speed) - c.vz) * pull;
    c.vy += (Math.max(-0.4, Math.min(0.4, (G.draws.depth - c.y) * 0.1)) - c.vy) * pull;
    c.turning *= 1 - pull;

    this.rest = Math.max(0, this.rest - STEP);
    is.calm = Math.max(0, Math.min(1, is.calm + (stirring ? -2 : 1) * (STEP / G.calms)));
    this.anger = stirring ? this.anger + STEP : Math.max(0, this.anger - STEP);
    if (is.calm >= 1 || this.squeezes >= G.squeezes) {
      this.lose(G.sated);
      return false;
    }
    if (this.anger < G.patience || this.rest > 0) return false;
    this.anger = 0;
    this.rest = G.between;
    this.squeezes++;
    this.call('squeeze');
    return true;
  }
}
