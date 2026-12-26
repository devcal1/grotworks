/**
 * The ship's weapons: four cannons, the harpoon gun at her bow, bolt throwers on her rail, and whatever is in the air. Everything here is
 * state and sums; armoury.ts is the hands that do the work, and gnomes.ts the ones who shoot back.
 */
import { ROCKS } from './course.ts';
import type { Gnomes } from './gnomes.ts';
import type { LooseKind, Post } from './level.ts';
import { eyeHeight, STEP } from './movement.ts';
import { type Rogue, seaAt } from './ocean.ts';
import type { Rig } from './sails.ts';
import { BULWARK, DECKS, FLOAT, KEEL, PORT, type Sailing, SHEER, SHIP, YARD } from './ship.ts';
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
  /** Times it has gone off, for good or ill. */
  bangs: number;
}

/** The harpoon gun: 0 empty, 1 a harpoon laid in it, 2 its rope tied, 3 wound back and ready. `aim` is to starboard of ahead. */
export interface BowGun { step: number; aim: number; lift: number; work: number; bangs: number }

/** A bolt thrower on the rail. `wound` is how far back its string is, 0 to 1, and it lets fly only from 1. `aim` is towards the bow of straight out. */
export interface Thrower { wound: number; aim: number; lift: number; bangs: number }

/** Something in the air, or that has just come down. Where it is follows from when and how it left. */
export interface Shot {
  id: number;
  by: 'us' | 'gnomes';
  kind: LooseKind | 'bolt';
  at: number;
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  end: { at: number; what: 'sea' | 'rock' | 'hull' | 'sail' | 'goblin'; x: number; y: number; z: number } | null;
}

/** The rope between the ships: metres of it, how far through it the gnomes are, and the clock when it caught. */
export interface Tow { long: number; chop: number; since: number }

export interface Arms { guns: Cannon[]; bow: BowGun; throwers: Thrower[]; shots: Shot[]; tow: Tow | null }
export const armed = (): Arms => ({
  guns: SHIP.cannons.map(() => ({ step: 0, foul: false, shot: null, port: false, out: false, aim: 0, lift: G.rests, work: 0, bangs: 0 })),
  bow: { step: 0, aim: 0, lift: G.rests, work: 0, bangs: 0 },
  throwers: SHIP.throwers.map(() => ({ wound: 0, aim: 0, lift: G.rests, bangs: 0 })), shots: [], tow: null,
});

/** What will go down a barrel on top of the powder. Only one of them was made for it. */
export const FITS: ReadonlySet<LooseKind> = new Set<LooseKind>(['ball', 'duck', 'boot', 'fish', 'skull', 'bottle']);

/** The next thing empty hands can do to a cannon, if anything. */
export function gunJob(g: Cannon): 'swab' | 'ram' | 'haul' | 'aim' | null {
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
  if (item.kind === 'charge') return g.step === 0;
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
/** And back. */
export function untipped(s: Lying, v: Spot): Spot {
  const at = fromSea(s, { x: s.x + v.x, y: s.y + v.y, z: s.z + v.z });
  return { ...at, y: at.y - FLOAT };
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

/** What of a ship is between one place and the next, and where on her. `rail` is how much higher than her solid sides still counts. */
export function strikes(ship: Lying & Pick<Rig, 'sail' | 'brace' | 'torn'>, from: Spot, to: Spot, size: number, rail = 0): { what: 'hull' | 'sail'; on: Spot } | null {
  if (Math.hypot(to.x - ship.x, to.z - ship.z) > 16) return null;
  const [a, b] = [fromSea(ship, from, size), fromSea(ship, to, size)];
  const steps = 6;
  // The side of the sail each is on, the yard being swung.
  const through = (p: Spot) => (p.x - YARD.x) * Math.cos(ship.brace) + p.z * Math.sin(ship.brace);
  for (let i = 1; i <= steps; i++) {
    const at = (part: number) => ({ x: a.x + (b.x - a.x) * part, y: a.y + (b.y - a.y) * part, z: a.z + (b.z - a.z) * part });
    const [was, on] = [at((i - 1) / steps), at(i / steps)];
    const top = (on.x < -5 ? DECKS.wheel : DECKS.top) + BULWARK + rail;
    if (on.y > KEEL && on.y < top && Math.abs(on.z) < SHEER.halfAt(on.x, Math.min(on.y, DECKS.top))) return { what: 'hull', on };
    const foot = YARD.y - (YARD.y - DECKS.top - 1.5) * ship.sail;
    if (ship.sail > 0.1 && !ship.torn && on.y < YARD.y && on.y > foot && Math.abs(on.z) < (YARD.long / 2) * Math.cos(ship.brace) && through(was) * through(on) <= 0) return { what: 'sail', on };
  }
  return null;
}

/** The way somebody looks, in the ship's coordinates. */
export const lookOf = (yaw: number, pitch: number): Spot => ({ x: -Math.sin(yaw) * Math.cos(pitch), y: Math.sin(pitch), z: -Math.cos(yaw) * Math.cos(pitch) });
/** Where a gunner's eyes are. At a cannon that is out at the port, sighting along the top of the barrel. */
export function sightOf(post: Post): Spot {
  const gun = post.gun ?? -1;
  if (gun < 0) return { x: post.x, y: post.y + eyeHeight(false), z: post.z };
  const { x, z } = SHIP.cannons[gun]!;
  return { x, y: G.barrel + 0.36, z: Math.sign(z) * (SHEER.halfAt(x, PORT.sill) - 0.5) };
}
/** Extra height that still counts as hitting a ship with a bolt: her rail, and whoever stands at it. */
export const RAILING = 0.8;

/** Somewhere on a ship's side that a shot at her will not miss, though she heaves: so far either way from her middle, and between these heights. A bolt may go as high as her rail. */
const SURE = { x: 8.5, low: 0.7, high: 1.35, rail: DECKS.top + 0.3 };

export interface Laid {
  aim: number; lift: number;
  /** Will it point there, and does a shot carry so far? */
  bears: boolean;
  /** What is under the crosshair, and metres to it. */
  on: 'gnomes' | 'sea' | 'sky'; far: number;
}
type Afield = Lying & Weather & { gnomes: (Lying & Pick<Gnomes, 'sail' | 'brace' | 'torn' | 'home'>) | null };
/**
 * Lay a gun so that its shot comes down on whatever its gunner is looking at, as things stand now: allowing for
 * the drop and for how the ship lies, but not for the other ship's getting away. The shot keeps our own way on it.
 * `slack` is how near them, in radians, is near enough. The server allows more than the crosshair shows, as it hears a little late.
 */
export function layGun(ship: Afield, post: Post, yaw: number, pitch: number, slack = 0.012): Laid {
  const laid = lay(ship, post, yaw, pitch);
  if (laid.on === 'gnomes' || !ship.gnomes) return laid;
  // A whisker over or under them is meant for them.
  for (const off of [slack, -slack]) {
    const near = lay(ship, post, yaw, pitch + off);
    if (near.on === 'gnomes') return near;
  }
  return laid;
}
function lay(ship: Afield, post: Post, yaw: number, pitch: number): Laid {
  const gun = post.gun;
  const thrown = post.thrower !== undefined;
  const [eye, look] = [toSea(ship, sightOf(post)), tipped(ship, lookOf(yaw, pitch))];
  const them = ship.gnomes;
  const spot = (d: number): Spot => ({ x: eye.x + look.x * d, y: eye.y + look.y * d, z: eye.z + look.z * d });
  let [on, far]: [Laid['on'], number] = ['sky', G.sees];
  // Nothing but sky, near the gnomes, still means the gnomes.
  if (them) {
    const [dx, dz] = [them.x - ship.x, them.z - ship.z];
    const away = Math.hypot(dx, dz);
    if (away < G.sees && dx * look.x + dz * look.z > 0.93 * away * Math.hypot(look.x, look.z)) far = away;
  }
  const stride = 1.5;
  let struck: ReturnType<typeof strikes> = null;
  for (let d = 4; d < G.sees; d += stride) {
    const at = spot(d);
    if (them && (struck = strikes(them, spot(d - stride), at, TUNING.gnomes.size, thrown ? RAILING : 0))) [on, far] = ['gnomes', d];
    else if (at.y < 12 && at.y < seaAt(at.x, at.z, ship.clock, ship.storm, ship.rogue)) [on, far] = ['sea', d];
    else continue;
    break;
  }
  let goal = spot(far);
  // Just the edge of her still means her: both ships will have moved by the time it lands.
  if (them && struck?.what === 'hull') goal = toSea(them, { ...struck.on, x: Math.max(-SURE.x, Math.min(SURE.x, struck.on.x)), y: Math.max(SURE.low, Math.min(thrown ? SURE.rail : SURE.high, struck.on.y)) }, TUNING.gnomes.size);
  const cannon = gun !== undefined && gun >= 0;
  const from = toSea(ship, cannon ? muzzleOf(gun) : post.at);
  const speed = cannon ? G.speed : thrown ? TUNING.throwers.speed : TUNING.towing.speed;
  const [dx, dz] = [goal.x - from.x, goal.z - from.z];
  const reaches = liftFor(Math.max(1, Math.hypot(dx, dz)), goal.y - from.y, speed);
  const up = reaches ?? Math.PI / 4;
  const flat = Math.atan2(dz, dx);
  const v = untipped(ship, { x: Math.cos(flat) * Math.cos(up), y: Math.sin(up), z: Math.sin(flat) * Math.cos(up) });
  const [aim, lift] = [cannon || thrown ? Math.atan2(v.x, v.z * Math.sign(post.at.z)) : Math.atan2(v.z, v.x), Math.asin(Math.max(-1, Math.min(1, v.y)))];
  const wide = cannon ? G.wide : thrown ? TUNING.throwers.wide : TUNING.towing.wide;
  const held = { aim: Math.max(-wide, Math.min(wide, aim)), lift: Math.max(G.low, Math.min(G.high, lift)) };
  return { ...held, bears: reaches !== null && held.aim === aim && held.lift === lift, on, far };
}

interface Weather { clock: number; storm: number; rogue: Rogue | null }
/** Carry one shot on by a step. `hull` says what of the other ship is in the way, if anything. */
export function stepShot(s: Shot, { clock, storm, rogue }: Weather, hits: (from: Spot, to: Spot) => 'hull' | 'sail' | 'goblin' | null): void {
  const [from, to] = [flying(s, clock - STEP), flying(s, clock)];
  const done = (what: NonNullable<Shot['end']>['what']) => { s.end = { at: clock, what, ...to }; };
  const hit = hits(from, to);
  if (hit) return done(hit);
  for (const r of ROCKS) if (Math.hypot(r.x - to.x, r.z - to.z) < r.r * 0.8 && to.y < r.high * 0.8) return done('rock');
  if (to.y < seaAt(to.x, to.z, clock, storm, rogue)) done('sea');
}

const round = (n: number, places = 1000) => Math.round(n * places) / places;
/** What browsers are sent. */
export const armsSent = ({ guns, bow, throwers, shots, tow }: Arms): Arms => ({
  guns: guns.map((g) => ({ ...g, aim: round(g.aim), lift: round(g.lift), work: round(g.work, 100) })),
  bow: { ...bow, aim: round(bow.aim), lift: round(bow.lift), work: round(bow.work, 100) },
  throwers: throwers.map((t) => ({ ...t, wound: round(t.wound, 100), aim: round(t.aim), lift: round(t.lift) })),
  shots: shots.map((s) => {
    const all = { ...s, at: round(s.at) };
    for (const k of ['x', 'y', 'z', 'vx', 'vy', 'vz'] as const) all[k] = round(s[k], 100);
    if (s.end) all.end = { ...s.end, at: round(s.end.at), x: round(s.end.x, 100), y: round(s.end.y, 100), z: round(s.end.z, 100) };
    return all;
  }),
  tow: tow && { long: round(tow.long, 100), chop: round(tow.chop, 100), since: round(tow.since, 10) },
});
