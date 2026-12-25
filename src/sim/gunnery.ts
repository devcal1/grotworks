/**
 * The ship's weapons: four cannons, the harpoon gun at her bow, and whatever is in the air. Everything here is
 * state and sums; armoury.ts is the hands that do the work, and gnomes.ts the ones who shoot back.
 */
import { ROCKS } from './course.ts';
import type { LooseKind } from './level.ts';
import { STEP } from './movement.ts';
import { type Rogue, seaAt } from './ocean.ts';
import type { Rig } from './sails.ts';
import { BULWARK, DECKS, FLOAT, KEEL, type Sailing, SHEER, SHIP, YARD } from './ship.ts';
import { TUNING } from '../tuning.ts';

const G = TUNING.guns;

export interface Cannon {
  /** How far loaded it is: 0 empty, 1 powder in, 2 rammed home, 3 something on top of it, 4 that rammed too. */
  step: number;
  /** Fired and not swabbed since. */
  foul: boolean;
  shot: LooseKind | null;
  /** Is its port open, and is it run out through it? */
  port: boolean;
  out: boolean;
  /** Radians towards the bow of straight out, and up. */
  aim: number;
  lift: number;
  /** How much of the job in hand is done, 0 to 1. */
  work: number;
  /** Seconds until it goes off, or 0. */
  fuse: number;
  /** Times it has gone off, for good or ill. */
  bangs: number;
}

/** The harpoon gun: 0 empty, 1 a harpoon laid in it, 2 its rope tied, 3 wound back and ready. `aim` is to starboard of ahead. */
export interface BowGun { step: number; aim: number; lift: number; work: number; bangs: number }

/** Something in the air, or that has just come down. Where it is follows from when and how it left. */
export interface Shot {
  id: number;
  by: 'us' | 'gnomes';
  kind: LooseKind;
  at: number;
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  end: { at: number; what: 'sea' | 'rock' | 'hull' | 'sail'; x: number; y: number; z: number } | null;
}

/** The rope between the ships: metres of it, how far through it the gnomes are, and the clock when it caught. */
export interface Tow { long: number; chop: number; since: number }

export interface Arms { guns: Cannon[]; bow: BowGun; shots: Shot[]; tow: Tow | null }
export const armed = (): Arms => ({
  guns: SHIP.cannons.map(() => ({ step: 0, foul: false, shot: null, port: false, out: false, aim: 0, lift: G.rests, work: 0, fuse: 0, bangs: 0 })),
  bow: { step: 0, aim: 0, lift: G.rests, work: 0, bangs: 0 }, shots: [], tow: null,
});

/** What will go down a barrel on top of the powder. Only one of them was made for it. */
export const FITS: ReadonlySet<LooseKind> = new Set<LooseKind>(['ball', 'duck', 'boot', 'fish', 'skull', 'bottle']);

/** The next thing empty hands can do to a cannon, if anything. */
export function gunJob(g: Cannon): 'swab' | 'ram' | 'haul' | 'aim' | null {
  if (g.fuse) return null;
  if (g.step === 1 || g.step === 3) return 'ram';
  if (g.step === 4) return g.out ? 'aim' : 'haul';
  return g.foul && g.step === 0 ? 'swab' : null;
}
/** And to the harpoon gun. */
export function bowJob({ bow, tow }: Pick<Arms, 'bow' | 'tow'>): 'tie' | 'wind' | 'aim' | 'heave' | null {
  if (tow) return 'heave';
  return ([null, 'tie', 'wind', 'aim'] as const)[bow.step] ?? null;
}
/** Would this go into this gun now? */
export function takes(g: Cannon, item: { kind: LooseKind; full: boolean }): boolean {
  if (g.fuse) return false;
  if (item.kind === 'charge') return g.step === 0;
  if (item.kind === 'match') return g.step === 4 && g.out;
  return g.step === 2 && FITS.has(item.kind);
}

interface Spot { x: number; y: number; z: number }
type Lying = Pick<Sailing, 'x' | 'y' | 'z' | 'heading' | 'pitch' | 'roll'>;

/** A direction along, up from and across a ship, as one in the world. */
export function tipped(s: Lying, v: Spot): Spot {
  const y = v.y * Math.cos(s.roll) - v.z * Math.sin(s.roll);
  const z = v.y * Math.sin(s.roll) + v.z * Math.cos(s.roll);
  const x = v.x * Math.cos(s.pitch) - y * Math.sin(s.pitch);
  return { x: x * Math.cos(s.heading) - z * Math.sin(s.heading), y: v.x * Math.sin(s.pitch) + y * Math.cos(s.pitch), z: x * Math.sin(s.heading) + z * Math.cos(s.heading) };
}
/** A place in a ship's coordinates, as one in the world, whose height is above the calm sea. */
export function toSea(s: Lying, v: Spot, size = 1): Spot {
  const at = tipped(s, { x: v.x * size, y: (v.y - FLOAT) * size, z: v.z * size });
  return { x: s.x + at.x, y: s.y + at.y, z: s.z + at.z };
}
/** And back. */
export function fromSea(s: Lying, at: Spot, size = 1): Spot {
  const [dx, dy, dz] = [at.x - s.x, at.y - s.y, at.z - s.z];
  const flat = dx * Math.cos(s.heading) + dz * Math.sin(s.heading);
  const across = dz * Math.cos(s.heading) - dx * Math.sin(s.heading);
  const x = flat * Math.cos(s.pitch) + dy * Math.sin(s.pitch);
  const up = dy * Math.cos(s.pitch) - flat * Math.sin(s.pitch);
  return { x: x / size, y: (up * Math.cos(s.roll) + across * Math.sin(s.roll)) / size + FLOAT, z: (across * Math.cos(s.roll) - up * Math.sin(s.roll)) / size };
}

/** Which way a gun points, in the ship's coordinates. */
export const alongGun = (side: number, aim: number, lift: number): Spot => ({ x: Math.sin(aim) * Math.cos(lift), y: Math.sin(lift), z: side * Math.cos(aim) * Math.cos(lift) });
export const alongBow = (aim: number, lift: number): Spot => ({ x: Math.cos(aim) * Math.cos(lift), y: Math.sin(lift), z: Math.sin(aim) * Math.cos(lift) });
/** Where a cannon's muzzle is once it is run out. */
export const muzzleOf = (i: number): Spot => {
  const { x, z } = SHIP.cannons[i]!;
  return { x, y: G.barrel, z: Math.sign(z) * (SHEER.halfAt(x, G.barrel) + 0.45) };
};

/** Where something in the air is at a moment. */
export function flying(s: Shot, clock: number): Spot {
  const t = Math.max(0, clock - s.at);
  return { x: s.x + s.vx * t, y: s.y + s.vy * t - (G.falls * t * t) / 2, z: s.z + s.vz * t };
}

/** How far up to point to come down so far off and so much higher, or null if it is too far. */
export function liftFor(far: number, up: number, speed: number): number | null {
  const v = speed * speed;
  const under = v * v - G.falls * (G.falls * far * far + 2 * up * v);
  return under < 0 ? null : Math.atan2(v - Math.sqrt(under), G.falls * far);
}
/** Metres a shot goes over a calm sea before it is in it. */
export function rangeOf(lift: number, speed: number, high = 0.4): number {
  const up = Math.sin(lift) * speed;
  return Math.cos(lift) * speed * ((up + Math.sqrt(up * up + 2 * G.falls * high)) / G.falls);
}

/** What of a ship is between one place and the next, and where on her. */
export function strikes(ship: Lying & Pick<Rig, 'sail' | 'brace' | 'torn'>, from: Spot, to: Spot, size: number): { what: 'hull' | 'sail'; on: Spot } | null {
  if (Math.hypot(to.x - ship.x, to.z - ship.z) > 16) return null;
  const [a, b] = [fromSea(ship, from, size), fromSea(ship, to, size)];
  const steps = 6;
  // The side of the sail each is on, the yard being swung.
  const through = (p: Spot) => (p.x - YARD.x) * Math.cos(ship.brace) + p.z * Math.sin(ship.brace);
  for (let i = 1; i <= steps; i++) {
    const at = (part: number) => ({ x: a.x + (b.x - a.x) * part, y: a.y + (b.y - a.y) * part, z: a.z + (b.z - a.z) * part });
    const [was, on] = [at((i - 1) / steps), at(i / steps)];
    const top = (on.x < -5 ? DECKS.wheel : DECKS.top) + BULWARK;
    if (on.y > KEEL && on.y < top && Math.abs(on.z) < SHEER.halfAt(on.x, Math.min(on.y, DECKS.top))) return { what: 'hull', on };
    const foot = YARD.y - (YARD.y - DECKS.top - 1.5) * ship.sail;
    if (ship.sail > 0.1 && !ship.torn && on.y < YARD.y && on.y > foot && Math.abs(on.z) < (YARD.long / 2) * Math.cos(ship.brace) && through(was) * through(on) <= 0) return { what: 'sail', on };
  }
  return null;
}

interface Weather { clock: number; storm: number; rogue: Rogue | null }
/** Carry one shot on by a step. `hull` says what of the other ship is in the way, if anything. */
export function stepShot(s: Shot, { clock, storm, rogue }: Weather, hits: (from: Spot, to: Spot) => 'hull' | 'sail' | null): void {
  const [from, to] = [flying(s, clock - STEP), flying(s, clock)];
  const done = (what: NonNullable<Shot['end']>['what']) => { s.end = { at: clock, what, ...to }; };
  const hit = hits(from, to);
  if (hit) return done(hit);
  for (const r of ROCKS) if (Math.hypot(r.x - to.x, r.z - to.z) < r.r * 0.8 && to.y < r.high * 0.8) return done('rock');
  if (to.y < seaAt(to.x, to.z, clock, storm, rogue)) done('sea');
}

const round = (n: number, places = 1000) => Math.round(n * places) / places;
/** What browsers are sent. */
export const armsSent = ({ guns, bow, shots, tow }: Arms): Arms => ({
  guns: guns.map((g) => ({ ...g, aim: round(g.aim), lift: round(g.lift), work: round(g.work, 100), fuse: round(g.fuse, 100) })),
  bow: { ...bow, aim: round(bow.aim), lift: round(bow.lift), work: round(bow.work, 100) },
  shots: shots.map((s) => {
    const all = { ...s, at: round(s.at) };
    for (const k of ['x', 'y', 'z', 'vx', 'vy', 'vz'] as const) all[k] = round(s[k], 100);
    if (s.end) all.end = { ...s.end, at: round(s.end.at), x: round(s.end.x, 100), y: round(s.end.y, 100), z: round(s.end.z, 100) };
    return all;
  }),
  tow: tow && { long: round(tow.long, 100), chop: round(tow.chop, 100), since: round(tow.since, 10) },
});
