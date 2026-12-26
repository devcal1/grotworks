import { TUNING } from '../tuning.ts';
import { clearance, driftAt, groundAt, START, tops, VOICES } from './seafloor.ts';
import { PLACES, SITES, type Site } from './sites.ts';
import { HULL, radiusAt } from './hull.ts';
import { awayFrom, type Hunter, openWater, type Temper } from './hunter.ts';
import { STEP } from './movement.ts';
import { type Creature, echoing } from './wildlife.ts';

const C = TUNING.craft;
const S = TUNING.sonar;
const V = TUNING.salvage;
const L = TUNING.trades.leap;
const H = TUNING.trades.steam;

/** The last active ping: where it was sent from, and what came back. */
export interface Ping {
  id: number;
  /** Seconds since it was sent. */
  age: number;
  x: number; z: number;
  heading: number;
  /**
   * Metres to the first rock at the sub's own depth, for bearings evenly spaced clockwise from the
   * bow. 0 where nothing answered; negative where the rock is low enough to rise over.
   */
  echoes: number[];
  /** Metres of water under the keel. */
  under: number;
  /** Where something swimming was, if the ping found it. */
  shape: { x: number; z: number } | null;
  /** Living things it found besides, and roughly how long each is. */
  life: { x: number; z: number; size: number }[];
}

/** A sudden knock to the whole sub. Browsers shake when `id` changes. */
export interface Jolt { id: number; /** Where on the hull, relative to the sub. */ x: number; y: number; z: number; /** Metres a second. */ hard: number }

/** Where the sub is and what drives it. Plain data, sent to browsers as it is. */
export interface Craft {
  /** The middle of the hull, in the world. See seafloor.ts. */
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  /** Radians clockwise from +X, seen from above. Never wrapped, so it blends smoothly. */
  heading: number;
  turning: number;
  /** The three controls at the helm. Wheel: -1 port to 1 starboard. Ballast: -1 sinks, 1 rises. */
  wheel: number;
  throttle: number;
  ballast: number;
  /** Coal alight in the firebox, 0 to 1. The engine is only as strong as its fire. */
  fire: number;
  /** Is the flywheel let go? And how many times it has turned, for drawing it. */
  running: boolean;
  turns: number;
  /** At anchor until the engine first pulls or somebody touches the ballast. */
  moored: boolean;
  /** 0 in shallow water, 1 where the hull was never meant to go. */
  strain: number;
  /** Everything the sea can hear of the sub, 0 to about 1. */
  noise: number;
  ping: Ping | null;
  jolt: Jolt;
  /** What passive listening makes of the sea: bearings from the bow, clockwise, and loudness. */
  heard: { kind: (typeof VOICES)[number]['kind'] | 'song' | 'pack' | 'giant' | Exclude<Temper, 'away'>; bearing: number; loud: number }[];
  /** Has the sub reached one of the places it can be sent to? */
  through: boolean;
  /** Seconds since she cast off, which is what the Kettles go by. */
  clock: number;
  /** Its ballast blown for good: it is going up, whatever anyone does. */
  blown: boolean;
  /** Seconds since she last leapt, up to as many as it takes before she can again. */
  leapt: number;
  /** Seconds left of a head of steam. */
  steam: number;
}

/** The middle of the hull in the coordinates goblins use, and its half sizes. */
export const MIDDLE = { x: 0, y: HULL.axis, z: 0 };
/** Thickness of the hull's timbers. */
const SKIN = 0.3;
/** From its middle to its keel. */
const TALL = HULL.radius + SKIN;
/** Places on the hull that can touch rock, relative to its middle. */
const PROBES: [number, number, number][] = [];
for (const x of [-10.6, -8, -4, 0, 4, 8, 10.6]) {
  const r = radiusAt(x) + SKIN;
  // The ground never overhangs, so nothing touches above the hull's widest line.
  for (const a of [0, 0.25, 0.5, 0.75, 1]) PROBES.push([x, -Math.sin(a * Math.PI) * r, Math.cos(a * Math.PI) * r]);
}
PROBES.push([HULL.long + SKIN, 0, 0], [-HULL.long - SKIN, 0, 0]);

/** With no `fire` it lies dead in the water until somebody shovels coal. */
export const launch = (y = START.y, fire = 0.7): Craft => ({
  ...START, y, vx: 0, vy: 0, vz: 0, heading: 0, turning: 0, wheel: 0, throttle: 0, ballast: 0, fire, running: true, turns: 0, moored: true,
  strain: 0, noise: 0, ping: null, jolt: { id: 0, x: 0, y: 0, z: 0, hard: 0 }, heard: [], through: false, clock: 0, blown: false, leapt: L.rest, steam: 0,
});

/** What share of its strength the engine has: all of it over a good fire, and none over a dead one. */
export const powerOf = (c: Pick<Craft, 'fire' | 'running'>) => (c.running ? Math.min(1, c.fire / C.fullSteam) ** 0.7 : 0);

/** Burn some coal. `drowned` is whether water has reached the firebox. */
export function burn(c: Craft, drowned: boolean): void {
  const [idle, full] = C.burnSeconds as [number, number];
  const hard = c.running ? Math.abs(c.throttle) : 0;
  c.fire = Math.max(0, c.fire - STEP * (1 / idle + hard * (1 / full - 1 / idle) + (drowned ? C.doused : 0)));
}

export const depthOf = (craft: Pick<Craft, 'y'>) => -craft.y;
/** `braced` is how many metres deeper than usual she can bear. */
export const strainAt = (depth: number, braced = 0) => Math.max(0, (depth - braced - C.safeDepth) / (C.crushDepth - C.safeDepth));

const toward = (from: number, to: number, most: number) => from + Math.max(-most, Math.min(most, to - from));
const approach = (from: number, to: number, rate: number) => to + (from - to) * Math.exp(-rate * STEP);

/** What the pilot and the engineer ask of the controls this step: each -1, 0 or 1. */
export interface Hands { wheel: number; throttle: number; ballast: number }

/** Heave on the controls for one step. With nobody at the wheel it swings back to the middle, and so, slowly, does a ballast lever left alone. */
export function handle(craft: Craft, hands: Hands | null, trimmed = true): void {
  if (!trimmed) craft.ballast = toward(craft.ballast, 0, C.trimReturn * STEP);
  craft.wheel = hands?.wheel ? toward(craft.wheel, hands.wheel, C.wheelRate * STEP) : toward(craft.wheel, 0, C.wheelReturn * STEP);
  for (const lever of ['throttle', 'ballast'] as const) {
    const least = lever === 'throttle' ? -C.reverse : -1;
    const push = hands?.[lever] ?? 0;
    if (push) craft[lever] = Math.max(least, Math.min(1, craft[lever] + push * C.leverRate * STEP));
    // A notch in the middle, so a lever let go nearly upright stands upright.
    else if (Math.abs(craft[lever]) < C.notch) craft[lever] = toward(craft[lever], 0, 0.3 * STEP);
    if (push && (lever === 'ballast' || powerOf(craft) > 0.1)) craft.moored = false;
  }
}

/** Blow the tanks all at once, and up she goes. False if it is too soon. */
export function leap(c: Craft): boolean {
  if (c.leapt < L.rest || c.blown) return false;
  c.leapt = 0;
  c.moored = false;
  c.vy += L.speed;
  return true;
}

/** Can the valve be opened? */
export const hasSteam = (c: Pick<Craft, 'fire' | 'running' | 'steam'>) => c.running && c.steam <= 0 && c.fire >= H.least;
/** Everything in the boiler, now. */
export function openValve(c: Craft): void {
  c.steam = H.seconds;
  c.fire = Math.max(0, c.fire - H.burns);
}

/** Something the hull ran into this step, relative to the sub in goblin coordinates. */
export interface Strike { x: number; y: number; z: number; hard: number }

/** Move the sub for one step, carrying some tonnes of water it should not have, and of salvage. `held` is the share of its speed that something has taken. */
export function stepCraft(craft: Craft, flooded: number, cargo = 0, nose = 0, held = 0, braced = 0): Strike | null {
  const c = craft;
  const power = powerOf(c);
  // A head of steam does the work of a good fire, whatever is left of the real one.
  const drive = c.throttle * (c.steam > 0 && c.running ? H.speed : power);
  c.leapt = Math.min(L.rest, c.leapt + STEP);
  c.steam = Math.max(0, c.steam - STEP);
  c.turns += (C.idleTurns + Math.abs(c.throttle) * C.fullTurns) * power * STEP;
  // A throttle left open pulls away as soon as there is steam.
  if (Math.abs(drive) > 0.1) c.moored = false;
  c.strain = strainAt(depthOf(c), braced);
  if (c.moored) return null;

  const [cos, sin] = [Math.cos(c.heading), Math.sin(c.heading)];
  const drift = driftAt(c.x, c.z, C.drift);
  // Speed through the water, along the hull and across it. A long hull slides sideways badly.
  let ahead = (c.vx - drift.x) * cos + (c.vz - drift.z) * sin;
  let aside = -(c.vx - drift.x) * sin + (c.vz - drift.z) * cos;
  ahead = approach(ahead, drive * C.speed * (1 - held), C.push);
  aside = approach(aside, 0, C.keel);
  c.vx = ahead * cos - aside * sin + drift.x;
  c.vz = ahead * sin + aside * cos + drift.z;
  const heavy = Math.min(C.sinkMost, flooded * C.sinkPerTonne);
  // A full hold does not drag it down, but makes a slow business of going up.
  const lift = c.ballast > 0 ? 1 - V.burden * Math.min(1, cargo / V.fullLoad) : 1;
  c.vy = approach(c.vy, c.blown ? V.blown : c.ballast * C.rise * lift - heavy - ahead * nose, C.lift);
  // The rudder needs water moving over it, though the screw helps a little.
  const bite = Math.max(-0.6, Math.min(1, ahead / (C.speed * 0.6) + drive * 0.25));
  c.turning = approach(c.turning, c.wheel * C.turn * bite, C.swing);

  c.heading += c.turning * STEP;
  c.x += c.vx * STEP;
  c.y += c.vy * STEP;
  c.z += c.vz * STEP;
  if (c.y > C.shallowest) {
    c.y = C.shallowest;
    c.vy = Math.min(0, c.vy);
  }
  if (SITES.some((s) => reached(c, s))) c.through = true;
  return scrape(c);
}

/** Is the sub at one of the places? */
export const reached = (c: Pick<Craft, 'x' | 'z'>, site: Site): boolean => Math.hypot(c.x - PLACES[site].beacon.x, c.z - PLACES[site].beacon.z) < C.arrive;

/** Keep the hull out of the rock. Returns the hardest knock. */
function scrape(c: Craft): Strike | null {
  let strike: Strike | null = null;
  for (let pass = 0; pass < 2; pass++) {
    const [cos, sin] = [Math.cos(c.heading), Math.sin(c.heading)];
    let worst: { gap: number; nx: number; ny: number; nz: number; x: number; y: number; z: number; rx: number; rz: number } | null = null;
    for (const [x, y, z] of PROBES) {
      const [rx, rz] = [x * cos - z * sin, x * sin + z * cos];
      const near = clearance(c.x + rx, c.y + y, c.z + rz);
      if (near.gap < (worst?.gap ?? 0)) worst = { ...near, x, y, z, rx, rz };
    }
    if (!worst) break;
    const { gap, nx, ny, nz, rx, rz } = worst;
    c.x -= nx * gap;
    c.y -= ny * gap;
    c.z -= nz * gap;
    // Speed of that part of the hull into the rock. Turning swings the ends.
    const into = -((c.vx - c.turning * rz) * nx + c.vy * ny + (c.vz + c.turning * rx) * nz);
    if (into <= 0) continue;
    const bounce = into * (1 + C.bounce);
    c.vx += nx * bounce;
    c.vy += ny * bounce;
    c.vz += nz * bounce;
    // A knock on the end turns the sub away from it.
    c.turning = Math.max(-C.turn, Math.min(C.turn, c.turning + ((rx * nz - rz * nx) / HULL.long) * into * C.spin));
    if (into > (strike?.hard ?? 0)) strike = { x: worst.x, y: worst.y + MIDDLE.y, z: worst.z, hard: into };
  }
  return strike;
}

/** Send out a ping and listen to what comes back. */
export function sendPing(craft: Craft, hunter?: Hunter, wild: Creature[] = []): Ping {
  const { x, y, z, heading } = craft;
  const echoes = Array.from({ length: S.bearings }, (_, i) => {
    const way = heading + (i / S.bearings) * Math.PI * 2;
    const [dx, dz] = [Math.cos(way), Math.sin(way)];
    for (let far = 4; far < S.range; far += 1) {
      if (groundAt(x + dx * far, z + dz * far, tops()) < y - TALL) continue;
      // Is there a way over the top within the next few metres?
      let top = -Infinity;
      for (let past = 0; past <= 12; past += 2) top = Math.max(top, groundAt(x + dx * (far + past), z + dz * (far + past), tops()));
      return top < y - TALL + S.lowRock ? -far : far;
    }
    return 0;
  });
  let ground = -Infinity;
  for (const [px, , pz] of PROBES) {
    ground = Math.max(ground, groundAt(x + px * Math.cos(heading) - pz * Math.sin(heading), z + px * Math.sin(heading) + pz * Math.cos(heading), tops()));
  }
  const found = hunter && hunter.mood !== 'away' && awayFrom(hunter, craft) < S.range && openWater(craft, hunter);
  return { shape: found ? { x: hunter.x, z: hunter.z } : null, life: echoing(wild, craft), id: (craft.ping?.id ?? 0) + 1, age: 0, x, z, heading, echoes, under: Math.round(Math.max(0, y - TALL - ground) * 10) / 10 };
}

/** What can be heard without a ping. The sub's own racket drowns out the sea. */
export function listen(craft: Craft, hunter?: Hunter, wild: Creature[] = [], pack: { x: number; z: number } | null = null, giant: { x: number; z: number; loud: number } | null = null): Craft['heard'] {
  const clear = Math.max(0, 1 - craft.noise / S.deafAt);
  const voices: { kind: Craft['heard'][number]['kind']; x: number; z: number; loud: number }[] = [...VOICES];
  if (hunter && hunter.mood !== 'away') voices.push({ kind: hunter.mood, x: hunter.x, z: hunter.z, loud: S.hunter[hunter.mood] });
  for (const w of wild) if (w.species === 'whale') voices.push({ kind: 'song', x: w.x, z: w.z, loud: S.song });
  if (pack) voices.push({ kind: 'pack', ...pack, loud: S.pack });
  if (giant) voices.push({ kind: 'giant', ...giant });
  return voices.flatMap((v) => {
    const away = Math.hypot(v.x - craft.x, v.z - craft.z);
    const loud = v.loud * clear / (1 + (away / S.hearing) ** 2);
    if (loud < S.faintest) return [];
    const bearing = Math.atan2(v.z - craft.z, v.x - craft.x) - craft.heading;
    return [{ kind: v.kind, bearing: Math.atan2(Math.sin(bearing), Math.cos(bearing)), loud }];
  });
}
