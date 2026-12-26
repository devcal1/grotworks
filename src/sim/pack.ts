/**
 * Lampjaws: a pack of pale, big-eyed fish that lives in the shallower water and comes to light. They circle whatever is
 * lit, and once they have made up their minds they throw themselves at it: the lamplit windows, or a diver's lantern.
 * In the dark they lose the way, and then interest. A harpoon sees off one at a time.
 */
import { TUNING } from '../tuning.ts';
import type { Craft } from './craft.ts';
import { type Place, toWorld } from './diving.ts';
import { STEP } from './movement.ts';
import { SEATS } from './octopus.ts';
import { openTo, type Swimmer, swimTo } from './sharks.ts';

const P = TUNING.pack;
const F = TUNING.lures.flare;

/** Plain data, sent to browsers as it is. */
export interface Lampjaw extends Place {
  id: number;
  heading: number;
  pitch: number;
  /** `turning` is the moment its eyes catch the light before it comes. */
  mood: 'circling' | 'turning' | 'darting' | 'leaving';
}
export interface Pack {
  mood: 'away' | 'curious' | 'hunting' | 'losing';
  /** How sure they are, 0 to 1. Light feeds it. */
  interest: number;
  fish: Lampjaw[];
  /** Counts up each time one hits a window, and which of SEATS that was. */
  blows: number;
  struck: number;
}
/** Something alight: a diver's lantern, or, with `id` 0, the sub's windows. */
export type Diver = Place & { id: number };
interface Mind extends Swimmer { timer: number; round: 1 | -1; phase: number; wide: number; /** The diver it is after, or -1 - the window. */ after: number }

/** Where one has to get to, to hit a window. */
const PANES = SEATS.map(({ x, y, z, out }) => ({ x: x + out.x * 0.95, y: y + out.y * 0.95, z: z + out.z * 0.95 }));

export class Lampjaws {
  readonly is: Pack = { mood: 'away', interest: 0, fish: [], blows: 0, struck: 0 };
  private readonly minds = new Map<number, Mind>();
  private readonly random: () => number;
  private rest: number = P.first;
  private nextDart = 0;
  private nextId = 1;
  /** Seconds they have been at it, and have been going away. */
  private spent = 0;

  constructor(random: () => number) {
    this.random = random;
  }

  private between([least, most]: readonly number[]): number {
    return least! + this.random() * (most! - least!);
  }

  /** Bring them now. For tests and pictures too. */
  come(at: Place, many: number): void {
    const { is } = this;
    Object.assign(is, { mood: 'curious', interest: 0.25 });
    this.spent = 0;
    this.nextDart = 0;
    const way = this.random() * Math.PI * 2;
    for (let i = 0; i < many; i++) {
      const a = way + (i - many / 2) * 0.12;
      const id = this.nextId++;
      is.fish.push({ id, x: at.x + Math.cos(a) * P.from, y: Math.min(-4, at.y + (i % 3) - 1), z: at.z + Math.sin(a) * P.from, heading: a + Math.PI, pitch: 0, mood: 'circling' });
      this.minds.set(id, { speed: P.speed.circle, timer: 0, round: i % 3 ? 1 : -1, phase: i * 1.7, wide: 0.8 + this.random() * 0.4, after: 0 });
    }
  }

  /** `lit` is whether the sub's lamps are burning, and `lanterns` the divers with a light. `street` is light that nobody carries: it keeps them about, but there is nothing in it to bite. `flares` are better than any of it. Returns the diver bitten and the window hit, if any. */
  step(c: Craft, lit: boolean, lanterns: Diver[], crew: number, may: boolean, street = 0, flares: Diver[] = []): { bitten: number | null; window: number | null } {
    const { is } = this;
    const none = { bitten: null, window: null };
    const flare = flares.filter((o) => Math.hypot(o.x - c.x, o.z - c.z) < F.seen).at(-1);
    const light = (lit ? 1 : 0) + lanterns.length * P.lantern + street + (flare ? 1 : 0);
    const depth = -c.y;
    if (is.mood === 'away') {
      // They do not come at all to those who go dark, nor into the deep.
      if (may && light > 0 && depth > P.depth[0]! && depth < P.depth[1]! && (this.rest -= STEP * (flare ? F.calls : 1)) <= 0) this.come(c, P.many[crew - 1]!);
      return none;
    }
    is.interest = Math.max(0, Math.min(1, is.interest + (flare ? -STEP / F.forget : light > 0 ? (Math.min(light, 1.5) * STEP) / P.rouse : -STEP / P.forget)));
    this.spent += STEP;
    const staying = is.fish.some((f) => f.mood !== 'leaving');
    if (is.mood !== 'losing') {
      if (is.interest >= 1 && is.mood === 'curious') {
        is.mood = 'hunting';
        this.nextDart = P.eager;
      }
      if (!may || !staying || is.interest <= 0 || this.spent > P.bored || depth > P.depth[1]! + P.follows) {
        is.mood = 'losing';
        this.spent = 0;
        for (const f of is.fish) this.flee(f);
      }
    }
    if (is.mood === 'losing' && this.spent > P.gone) {
      Object.assign(is, { mood: 'away', interest: 0 });
      is.fish.length = 0;
      this.minds.clear();
      this.rest = this.between(P.every);
      return none;
    }

    if (is.mood === 'hunting' && !flare && (this.nextDart -= STEP) <= 0) {
      this.nextDart = this.between(P.darts);
      const free = is.fish.filter((f) => f.mood === 'circling');
      const f = free[Math.floor(this.random() * free.length)];
      if (f) {
        // A lantern swinging about on its own is better than a window.
        const diver = lanterns.length && (!lit || this.random() < P.fancies) ? lanterns[Math.floor(this.random() * lanterns.length)] : undefined;
        const mind = this.minds.get(f.id)!;
        const window = diver ? 0 : this.facing(c, f);
        const at = diver ?? toWorld(c, PANES[window]!);
        if ((diver || lit) && (!diver || openTo(c, f, at))) {
          mind.after = diver ? diver.id : -1 - window;
          mind.timer = P.warnSeconds;
          f.mood = 'turning';
        }
      }
    }

    let [bitten, window]: [number | null, number | null] = [null, null];
    for (let i = is.fish.length - 1; i >= 0; i--) {
      const f = is.fish[i]!;
      const mind = this.minds.get(f.id)!;
      mind.phase += STEP;
      mind.timer -= STEP;
      // Whatever goes along with the sub has to swim as fast as she does.
      if (f.mood !== 'leaving') [f.x, f.y, f.z] = [f.x + c.vx * STEP, f.y + c.vy * STEP, f.z + c.vz * STEP];
      if (f.mood === 'leaving') {
        swimTo(c, f, mind, { x: f.x + Math.cos(f.heading) * 20, y: f.y - 2, z: f.z + Math.sin(f.heading) * 20 }, P.speed.flee, 1.2, P.girth);
        if (is.mood !== 'losing' && mind.timer < -P.gone) {
          is.fish.splice(i, 1);
          this.minds.delete(f.id);
        }
        continue;
      }
      const diver = mind.after > 0 ? lanterns.find((d) => d.id === mind.after) : undefined;
      const goal = f.mood === 'circling' || flare ? null : mind.after > 0 ? diver : lit ? toWorld(c, PANES[-1 - mind.after]!) : null;
      if (!goal) {
        // The light it was after has gone out, if it was after one at all.
        f.mood = 'circling';
        const about = flare ?? (!lit && lanterns.length ? lanterns[f.id % lanterns.length]! : c);
        const a = Math.atan2(f.z - about.z, f.x - about.x) + mind.round * 0.4;
        const near = flare ? F.circle : about === c ? P.circle : P.close;
        // Closer the surer they are; and wandering, with nothing to see by.
        const wide = (near[0]! + (near[1]! - near[0]!) * is.interest) * mind.wide;
        swimTo(c, f, mind, { x: about.x + Math.cos(a) * wide, y: about.y + Math.sin(mind.phase * 0.6) * 2.4, z: about.z + Math.sin(a) * wide }, P.speed.circle * (flare ? 1.4 : 1), 2.2, P.girth);
        continue;
      }
      if (f.mood === 'turning') {
        swimTo(c, f, mind, goal, 0.8, 4, P.girth);
        if (mind.timer > 0) continue;
        f.mood = 'darting';
        mind.timer = P.dartSeconds;
        continue;
      }
      swimTo(c, f, mind, goal, P.speed.dart, P.steer, P.girth);
      const mouth = { x: f.x + Math.cos(f.heading) * 0.6, y: f.y, z: f.z + Math.sin(f.heading) * 0.6 };
      const hit = Math.hypot(mouth.x - goal.x, mouth.y - goal.y, mouth.z - goal.z) < P.bite;
      if (hit && diver) bitten = diver.id;
      else if (hit) {
        window = -1 - mind.after;
        is.blows++;
        is.struck = window;
      }
      if (hit || mind.timer <= 0) {
        f.mood = 'circling';
        mind.after = 0;
        // Bounced off, or gone by.
        if (hit) f.heading += Math.PI * 0.7 * mind.round;
      }
    }
    return { bitten, window };
  }

  /** The window nearest one of them. */
  private facing(c: Craft, f: Place): number {
    let [best, least] = [0, Infinity];
    for (const [i, pane] of PANES.entries()) {
      const at = toWorld(c, pane);
      const far = Math.hypot(at.x - f.x, at.y - f.y, at.z - f.z);
      if (far < least) [best, least] = [i, far];
    }
    return best;
  }

  private flee(f: Lampjaw): void {
    if (f.mood === 'leaving') return;
    f.mood = 'leaving';
    this.minds.get(f.id)!.timer = 0;
  }

  /** A harpoon reaches one. It has had enough, even if the rest have not. */
  stab(id: number): void {
    const f = this.is.fish.find((k) => k.id === id);
    if (!f || f.mood === 'leaving') return;
    f.heading += Math.PI * 0.8;
    this.flee(f);
  }
}

/** The middle of those that are still about. */
export function middleOf({ mood, fish }: Pack): { x: number; z: number } | null {
  const here = mood === 'away' ? [] : fish;
  return here.length ? { x: here.reduce((s, f) => s + f.x, 0) / here.length, z: here.reduce((s, f) => s + f.z, 0) / here.length } : null;
}
