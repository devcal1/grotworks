/**
 * The *Decorum*, the gnomes' airship, which waits for her on the way home and keeps abeam of her, a great way off. It opens its
 * ports, and some seconds later fires all of them at where she will be if she flies straight on. Three gas bags hold it up.
 * Like whatever is in hunters.ts it is kept in her own coordinates, so when she turns it is swung round her.
 */
import { TUNING } from '../tuning.ts';
import type { Place } from './diving.ts';
import { RUNWAY, type Way } from './flight.ts';
import { STEP } from './movement.ts';

const D = TUNING.raid.decorum;
export interface Airship extends Place {
  /** As a heading in her coordinates: 0 along her bow. */
  heading: number;
  /** Coming up, abeam of her, looking for her after losing her in cloud, going, or on its way down. */
  mood: 'comes' | 'busy' | 'seeks' | 'goes' | 'sinks';
  /** How much of each gas bag has been shot away, 0 to 1, from the bow aft. */
  bags: number[];
  /** How far open its gun ports are. It fires at 1. */
  ports: number;
  /** Broadsides fired. */
  bangs: number;
}
export interface Haunted { decorum: Airship | null; /** Has it been brought down? */ sunk: boolean }
export const unmet = (): Haunted => ({ decorum: null, sunk: false });

/** The bags still up, for whoever is shooting: how big each is, and which of the three. */
export const bagsOf = (a: Airship): (Place & { size: number; bag: number })[] =>
  (a.mood === 'sinks' ? [] : a.bags.flatMap((hurt, bag) => (hurt >= 1 ? [] : [{ x: a.x + Math.cos(a.heading) * (1 - bag) * D.apart, y: a.y, z: a.z + Math.sin(a.heading) * (1 - bag) * D.apart, size: D.size, bag }])));

export class Decorum {
  readonly is: Haunted;
  private readonly random: () => number;
  private readonly v = { x: 0, y: 0, z: 0 };
  private hits = [0, 0, 0];
  private trail: Airship[] = [];
  private met = false;
  private side = 1;
  private crew = 1;
  private waited = 0;
  private rest = 0;
  private since = 0;
  private about = 0;
  private clear = 0;
  private escapes = 0;
  /** A broadside in the air: when it lands, and where she would then be if she flew straight on. */
  private volley: (Place & { at: number }) | null = null;

  constructor(is: Haunted, random: () => number) {
    this.is = is;
    this.random = random;
  }
  reset(): void {
    Object.assign(this.is, unmet());
    this.met = false;
    this.volley = null;
    this.waited = 0;
  }

  /** Is she on her way home, with this still to come? Nothing else sets out after her then. */
  due(way: Way & { been: boolean }): boolean {
    const home = Math.atan2(-way.z, RUNWAY.edge - way.x);
    return !this.met && way.been && way.phase === 'flies' && Math.hypot(way.x, way.z) > D.from && Math.hypot(way.x - RUNWAY.edge, way.z) > D.home + 1500 && Math.cos(way.heading - home) > 0.6;
  }
  /** It heaves into sight. */
  launch(crew: number): void {
    this.met = true;
    this.crew = crew;
    this.side = this.random() < 0.5 ? -1 : 1;
    this.hits = [0, 0, 0];
    this.trail = [];
    this.volley = null;
    this.rest = 4;
    this.since = this.about = this.clear = this.escapes = 0;
    Object.assign(this.v, { x: 10, y: 0, z: 0 });
    this.is.decorum = { x: -330, y: 45, z: this.side * D.keeps * 1.4, heading: 0, mood: 'comes', bags: [0, 0, 0], ports: 0, bangs: 0 };
  }

  /** The bags as they were so many tenths of a second ago. */
  marks(back = 0): ReturnType<typeof bagsOf> {
    const { decorum } = this.is;
    if (!decorum) return [];
    const was = this.trail[Math.max(0, this.trail.length - 1 - back * 3)] ?? decorum;
    return bagsOf({ ...was, mood: decorum.mood, bags: decorum.bags });
  }
  /** One shot has gone into a bag. True if that burst it. */
  hit(bag: number): boolean {
    const { is } = this;
    const a = is.decorum;
    if (!a || a.mood === 'sinks' || a.bags[bag]! >= 1) return false;
    const hurt = Math.min(1, ++this.hits[bag]! / D.tough[this.crew - 1]!);
    a.bags = a.bags.map((h, i) => (i === bag ? hurt : h));
    if (hurt < 1) return false;
    if (a.bags.every((h) => h >= 1)) {
      Object.assign(a, { mood: 'sinks', ports: 0 });
      is.sunk = true;
      this.since = 0;
      // Nobody stays to see where the last of it lands.
      this.volley = null;
    }
    return true;
  }

  /** One step. `eager` is how fast everything goes wrong for a crew of this size. Returns how many metres a broadside has just missed her by, if one has got here. `calm` is whether nothing else is after her. */
  step(way: Way & { been: boolean; hidden: number }, clock: number, eager: number, crew: number, coming: boolean, calm: boolean): number | null {
    const { is, v } = this;
    if (coming && this.due(way)) {
      this.waited += STEP;
      if (calm || this.waited > D.waits) this.launch(crew);
    }
    let missed: number | null = null;
    if (this.volley && clock >= this.volley.at) {
      const { x, y, z } = this.volley;
      this.volley = null;
      if (way.phase === 'flies') missed = Math.hypot(way.x - x, way.y - y, way.z - z) + this.random() * D.strays;
    }
    const a = is.decorum;
    if (!a) return missed;
    this.since += STEP;
    // She turns, and leaves it where it was.
    const [cos, sin] = [Math.cos(way.turning * STEP), Math.sin(way.turning * STEP)];
    [a.x, a.z] = [a.x * cos + a.z * sin, a.z * cos - a.x * sin];
    [v.x, v.z] = [v.x * cos + v.z * sin, v.z * cos - v.x * sin];
    a.heading = Math.atan2(Math.sin(a.heading - way.turning * STEP), Math.cos(a.heading - way.turning * STEP));
    a.heading -= Math.max(-D.turns * STEP, Math.min(D.turns * STEP, a.heading));
    const leave = () => { [a.mood, this.since, a.ports] = ['goes', 0, 0]; };
    const lost = way.hidden >= 1;
    if (a.mood !== 'sinks' && a.mood !== 'goes') {
      this.about += STEP;
      if (way.phase !== 'flies' || this.about > D.stays[this.crew - 1]! || Math.hypot(way.x - RUNWAY.edge, way.z) < D.home || Math.hypot(way.x, way.z) < D.city) leave();
      else if (lost && a.mood !== 'seeks') {
        if (++this.escapes > D.escapes) leave();
        else [a.mood, a.ports, this.clear] = ['seeks', 0, 0];
      } else if (a.mood === 'seeks' && (this.clear = way.hidden < 0.3 ? this.clear + STEP : 0) > D.finds) a.mood = 'comes';
    }
    // Whichever side of her it is on is the side it stays.
    if (Math.abs(a.z) > 30) this.side = Math.sign(a.z);
    const goal = a.mood === 'seeks' ? { x: -240, y: 40, z: this.side * D.keeps * 1.7 } : { x: -75, y: 9 + Math.sin(this.about * 0.4) * 4, z: this.side * D.keeps };
    const [dx, dy, dz] = [goal.x - a.x, goal.y - a.y, goal.z - a.z];
    const off = Math.hypot(dx, dy, dz) || 1;
    const speed = Math.min(D.speed, off * 0.4);
    const want = a.mood === 'sinks' ? { x: -14, y: -13, z: 0 } : a.mood === 'goes' ? { x: -26, y: 5, z: this.side * 12 } : { x: (dx / off) * speed, y: (dy / off) * speed, z: (dz / off) * speed };
    const eased = 1 - Math.exp(-STEP / 1.6);
    for (const k of ['x', 'y', 'z'] as const) a[k] += (v[k] += (want[k] - v[k]) * eased) * STEP;
    this.trail.push({ ...a });
    if (this.trail.length > 10) this.trail.shift();
    if ((a.mood === 'sinks' || a.mood === 'goes') && this.since > D.leaves) {
      is.decorum = null;
      return missed;
    }
    if (a.mood === 'comes' && off < 45) a.mood = 'busy';
    if (a.mood !== 'busy') return missed;
    this.rest -= STEP * eager;
    // Swung out of its place, it cannot bring its guns to bear.
    if (off > 75) a.ports = Math.max(0, a.ports - STEP);
    else if (this.rest <= 0) a.ports = Math.min(1, a.ports + STEP / D.opens);
    if (a.ports < 1) return missed;
    a.ports = 0;
    a.bangs++;
    this.rest = D.every + a.bags.filter((h) => h >= 1).length * D.slower;
    this.volley = { at: clock + D.flies, x: way.x + Math.cos(way.heading) * way.speed * D.flies, y: way.y + way.climb * D.flies, z: way.z + Math.sin(way.heading) * way.speed * D.flies };
    return missed;
  }
  /** Is a broadside on its way to her? */
  get flying(): boolean {
    return !!this.volley;
  }
}
