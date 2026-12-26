/**
 * The bomb bay: six racks, the rail that bombs are winched along to them, the doors, and the sight in the nose that works it all.
 * What happens to a bomb once it has gone is in bombs.ts.
 */
import { TUNING } from '../tuning.ts';
import { type Drop, landing, SPECIAL } from './bombs.ts';
import type { Way } from './flight.ts';
import { STEP } from './movement.ts';
import { RACKS } from './plane.ts';

const B = TUNING.raid.bombs;

export interface Rack {
  /** Which of KINDS is in it or on its way to it, or -1. */
  holds: number;
  /** How far along the rail that has come, 0 to 1. Only at 1 is it in the rack. */
  wound: number;
  /** Has it caught on its hook? */
  jam: boolean;
  /** How far a Special's fuse has been set, 0 to 1. */
  armed: number;
}
export interface Bay {
  racks: Rack[];
  /** How many of each kind are left in the works, and which comes along the rail next. */
  stock: number[];
  next: number;
  /** Which rack the sight will let go of next, or -1. */
  pick: number;
  /** Are the doors meant to be open, and how far open they are, 0 to 1. */
  opening: boolean;
  doors: number;
  /** What the sight is calling to the wheel: -1 to port, 1 to starboard. */
  call: number;
  drops: Drop[];
}
const empty = (): Rack => ({ holds: -1, wound: 0, jam: false, armed: 0 });
export const stocked = (): Bay => ({
  racks: RACKS.map((_, i) => (i < B.ready ? { ...empty(), holds: 0, wound: 1 } : empty())),
  stock: [...B.stock], next: 0, pick: 0, opening: false, doors: 0, call: 0, drops: [],
});
/** Can this one be let go of? */
export const hangs = (r: Rack): boolean => r.holds >= 0 && r.wound >= 1 && !r.jam;
/** What all the bombs aboard weigh, in engines. */
export const laden = (b: Bay): number => b.racks.reduce((sum, r) => sum + (r.holds < 0 ? 0 : B.weighs[r.holds]!), 0) + b.stock.reduce((sum, n, i) => sum + n * B.weighs[i]!, 0);
/** Where one let go now would come down. */
export function aimAt(way: Pick<Way, 'x' | 'y' | 'z' | 'heading' | 'speed' | 'climb'>): { x: number; z: number; after: number } {
  return landing({ x: way.x, y: way.y, z: way.z, vx: Math.cos(way.heading) * way.speed, vy: way.climb, vz: Math.sin(way.heading) * way.speed });
}

/** The next in some direction round a list for which something holds, or -1. */
function round<T>(list: T[], from: number, by: number, is: (t: T) => boolean): number {
  for (let i = 1; i <= list.length; i++) {
    const at = (((from + by * i) % list.length) + list.length) % list.length;
    if (is(list[at]!)) return at;
  }
  return -1;
}

/** Another kind to bring along the rail, if there is any. */
export function turnPile(bay: Bay): void {
  const next = round(bay.stock, bay.next, 1, (n) => n > 0);
  if (next >= 0) bay.next = next;
}
export function choose(bay: Bay, by: number): void {
  bay.pick = round(bay.racks, Math.max(0, bay.pick), by, hangs);
}

/** One pair of hands on the winch for a step. True while there is anything to wind. */
export function wind(bay: Bay, index: number): boolean {
  const r = bay.racks[index]!;
  if (r.holds < 0) {
    if (!bay.stock[bay.next]) turnPile(bay);
    if (!bay.stock[bay.next]) return false;
    bay.stock[bay.next]!--;
    Object.assign(r, empty(), { holds: bay.next });
    if (!bay.stock[bay.next]) turnPile(bay);
  }
  if (r.wound >= 1) return false;
  r.wound = Math.min(1, r.wound + STEP / B.winds[r.holds]!);
  if (r.wound >= 1 && (bay.pick < 0 || !hangs(bay.racks[bay.pick]!))) bay.pick = index;
  return r.wound < 1;
}

/** Off its hook and away. */
export function letGo(bay: Bay, index: number, way: Way, clock: number, id: number, luck: number): Drop {
  const r = bay.racks[index]!;
  const to = (n: number, places = 100) => Math.round(n * places) / places;
  // Rounded here, so that the browsers work out the very same fall.
  const drop: Drop = {
    id, kind: r.holds, at: to(clock), x: to(way.x, 10), y: to(way.y - 2, 10), z: to(way.z, 10), vx: to(Math.cos(way.heading) * way.speed), vy: to(way.climb), vz: to(Math.sin(way.heading) * way.speed),
    seed: to(luck, 1e4), dud: r.holds === SPECIAL && r.armed < 1,
  };
  bay.racks[index] = empty();
  bay.drops.push(drop);
  if (bay.pick === index) choose(bay, 1);
  return drop;
}
