/**
 * Pictures of the running game in a real Chrome window, with walking goblins in shot, plus the
 * frame rate and any browser errors.
 * Usage: npm run shots -- [output folder] [--webgl] [--room] [--sub[=name,name]] [--goblins[=name,name]]
 * --room takes only the empty room from fixed spots, for judging the art. --goblins poses the crew
 * for portraits, every movement, and the player's own hands; name some to take only those.
 * --sub tours every room dry, then leaking, flooded and under water, with goblins at work.
 * Headless Chrome does not reach the graphics card here, so a window appears briefly.
 */
import { laid } from '../src/sim/loose.ts';
import { mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { jellies } from '../src/client/scene/drifters.ts';
import { Session } from '../src/client/session.ts';
import { startServer } from '../src/server/server.ts';
import { type Craft, launch } from '../src/sim/craft.ts';
import { spotOn } from '../src/sim/damage.ts';
import { type Hunter, Prowler } from '../src/sim/hunter.ts';
import { groundAt, MARKS, VOICES } from '../src/sim/seafloor.ts';
import type { Shark } from '../src/sim/sharks.ts';
import { CHORES, from, GEYSERS, KETTLES, SUMP } from '../src/sim/sites.ts';
import { type Colossus, Watcher } from '../src/sim/giant.ts';
import type { Lampjaw } from '../src/sim/pack.ts';
import type { Creature, Species } from '../src/sim/wildlife.ts';
import { LOCK_STEPS, toWorld } from '../src/sim/diving.ts';
import { type LooseKind, LOW, POT, SUB, TOP } from '../src/sim/level.ts';
import { GATES, TURN } from '../src/sim/course.ts';
import { mounted } from '../src/sim/turrets.ts';
import type { Foe } from '../src/sim/hunters.ts';
import type { Gnomes } from '../src/sim/gnomes.ts';
import type { Ship } from '../src/sim/race.ts';
import { stocked } from '../src/sim/bay.ts';
import { LANDMARKS } from '../src/sim/city.ts';
import { RUNWAY, START } from '../src/sim/flight.ts';
import type { Airship } from '../src/sim/decorum.ts';
import type { Plane } from '../src/sim/raid.ts';
import { armed, type Cannon, type Thrower } from '../src/sim/gunnery.ts';
import { bestBrace, windAt, windFrom } from '../src/sim/sails.ts';
import { DECKS, LADDER, NEST, SHIP } from '../src/sim/ship.ts';
import { TUNING } from '../src/tuning.ts';
import { BUTTON, STEP } from '../src/sim/movement.ts';
import { openChrome } from './chrome.ts';
import { volumeAt } from '../src/sim/water.ts';
import { heldAt, type Trip } from '../src/sim/voyage.ts';
import { CLASSIC, type Guise } from '../src/sim/guise.ts';
import type { Expression } from '../src/client/scene/face.ts';
import { freshGrid, type Grid, type Junction } from '../src/sim/power.ts';
import type { Part } from '../src/sim/parts.ts';
import { LOOT } from '../src/sim/salvage.ts';
import { TRADES, unpractised } from '../src/sim/trades.ts';
import { WARES } from '../src/sim/yard.ts';
import { WRECK } from '../src/sim/shallows.ts';

/** Where to stand and look to judge the room. Yaw 0 faces -Z, positive turns left. */
const SPOTS: Record<string, { at: [number, number, number]; yaw: number; pitch: number }> = {
  helm: { at: [6.1, 1.3, 1.15], yaw: -1.35, pitch: -0.02 },
  pilot: { at: [7.9, 1.15, 0], yaw: -Math.PI / 2, pitch: 0.12 },
  aft: { at: [10.1, 1.5, 0.5], yaw: 1.5, pitch: -0.12 },
  crates: { at: [6.6, 1.2, -0.9], yaw: 0.95, pitch: -0.1 },
  table: { at: [5.0, 1.2, 0.5], yaw: 3.9, pitch: -0.2 },
  floor: { at: [7.2, 1.2, 0.3], yaw: 0.95, pitch: -0.65 },
  ceiling: { at: [8.8, 1.0, -1.2], yaw: 1.2, pitch: 0.4 },
};

interface Pose { practice?: number[]; look: number; sign?: number;  guise?: Guise; suit?: number; x: number; z: number; yaw: number; speed?: number; pitch?: number; crouched?: boolean; air?: boolean; asleep?: boolean; mood?: object }
interface Scene { at: [number, number, number]; yaw: number; pitch: number; cast: Pose[]; wait?: number; getUp?: boolean; sound?: [number, number, number] }
const row = (each: Partial<Pose>[], looks = [0, 1, 2, 3]): Pose[] =>
  each.map((pose, i) => ({ look: looks[i % looks.length]!, x: 7.1, z: -1.15 + i * 0.72, yaw: Math.PI / 2 + 0.25, ...pose }));
const facing = { at: [4.7, 1.1, 0.0] as [number, number, number], yaw: -Math.PI / 2, pitch: -0.2 };
const face = (look: number): Scene => ({ at: [6.18, 1.08, 0.42], yaw: -Math.PI / 2 - 0.12, pitch: -0.08, cast: [{ look, x: 7.12, z: 0.5, yaw: Math.PI / 2 - 0.45 }] });
const near = { at: [5.75, 1.02, 0.0] as [number, number, number], yaw: -Math.PI / 2, pitch: -0.1 };
/** Four of them close to, pulling faces. */
const faces = (...four: Expression[]): Scene => ({ ...near, wait: 1200, cast: four.map((face, i) => ({ look: i, x: 7.0, z: -0.95 + i * 0.63, yaw: Math.PI / 2, mood: { face } })) });
/** Four close to, dressed like this. */
const dressed = (...four: Guise[]): Scene => ({ ...near, cast: four.map((guise, i) => ({ look: i, guise, x: 7.0, z: -0.95 + i * 0.63, yaw: Math.PI / 2 - 0.2 })) });
const GOBLINS: Record<string, Scene> = {
  'faces-1': faces('calm', 'afraid', 'straining', 'shouting'),
  'faces-2': faces('grinning', 'sour', 'dead', 'grinning'),
  'faces-3': faces('shouting', 'grinning', 'afraid', 'straining'),
  'tops-1': dressed([0, 4, 1, 4, 5, 4, 4], [1, 5, 3, 5, 0, 2, 5], [2, 6, 2, 6, 0, 5, 6], [3, 7, 0, 7, 0, 0, 0]),
  'tops-2': dressed([0, 6, 4, 8, 0, 6, 6], [1, 0, 1, 3, 6, 7, 1], [2, 3, 3, 0, 1, 1, 4], [3, 2, 2, 4, 7, 2, 2]),
  suits: { ...facing, cast: row([{ suit: 0 }, { suit: 1 }, { suit: 0, yaw: -1.2 }, { suit: 1, speed: 1.2, yaw: 0.2 }]) },
  'suits-near': { ...near, cast: [{ look: 0, suit: 0, x: 7.0, z: -0.45, yaw: Math.PI / 2 - 0.3 }, { look: 3, suit: 1, x: 7.0, z: 0.5, yaw: Math.PI / 2 + 0.3 }] },
  crew: { ...facing, cast: row([{}, {}, {}, {}]) },
  medals: { ...near, cast: [0, 1, 2, 3].map((look) => ({ look, practice: TRADES.map((_, i) => (look === 3 || (i + look) % 3 === 0 ? 1 : 0)), x: 7.0, z: -0.95 + look * 0.63, yaw: Math.PI / 2 })) },
  'medals-dressed': { ...near, cast: ([[0, 4, 1, 4, 5, 4, 4], [1, 5, 3, 5, 0, 2, 5], [2, 6, 2, 6, 0, 5, 6], [3, 7, 0, 7, 0, 0, 0]] as Guise[]).map((guise, i) => ({ look: i, guise, practice: TRADES.map(() => 1), x: 7.0, z: -0.95 + i * 0.63, yaw: Math.PI / 2 - 0.2 })) },
  backs: { ...facing, cast: row([{ yaw: -1.2 }, { yaw: -1.9 }, { yaw: -1.4 }, { yaw: 0.2 }]) },
  'face-0': face(0), 'face-1': face(1), 'face-2': face(2), 'face-3': face(3),
  'full-0': { at: [5.45, 0.85, 0.35], yaw: -Math.PI / 2, pitch: -0.14, cast: [{ look: 0, x: 7.1, z: 0.35, yaw: Math.PI / 2 - 0.35 }] },
  run: { ...facing, cast: row([{ speed: 3.3, yaw: 0.5 }, { speed: 3.3, yaw: 0.2 }, { speed: 3.3, yaw: 2.6 }, { speed: 3.3, yaw: 1.5 }]) },
  walk: { ...facing, cast: row([{ speed: 1.2, yaw: 0.3 }, { speed: 1.2, yaw: 0.1 }, { speed: 1.2, yaw: 2.8 }, { speed: 1.2, yaw: 1.5 }]) },
  low: { ...facing, cast: row([{ crouched: true }, { crouched: true, speed: 1.5, yaw: 0.2 }, { air: true }, { air: true, yaw: 0.4 }]) },
  work: { ...facing, cast: row([{ mood: { task: 'hammer' }, yaw: 0.9 }, { mood: { task: 'carry' } }, { mood: { task: 'station' }, yaw: 0.5 }, { mood: { task: 'carry' }, speed: 2.6, yaw: 0.4 }]) },
  hit: { ...facing, wait: 170, cast: row([{ mood: { down: true } }, { mood: { down: true }, yaw: 0.1 }, { mood: { down: true }, yaw: 2.4 }, { mood: { down: true }, yaw: 0.6 }]) },
  rise: { ...facing, wait: 420, getUp: true, cast: row([{ mood: { down: true } }, { mood: { down: true }, yaw: 0.1 }, { mood: { down: true }, yaw: 2.4 }, { mood: { down: true }, yaw: 0.6 }]) },
  falling: { ...facing, wait: 300, cast: row([{ mood: { down: true } }, { mood: { down: true }, yaw: 0.1 }, { mood: { down: true }, yaw: 2.4 }, { mood: { down: true }, yaw: 0.6 }]) },
  floored: { ...facing, wait: 1700, cast: row([{ mood: { down: true } }, { mood: { down: true }, yaw: 0.1 }, { asleep: true }, { asleep: true, yaw: 0.6 }]) },
  signs: { ...facing, wait: 1000, cast: row([{ sign: 1 }, { sign: 2, yaw: 0.9 }, { sign: 3 }, { sign: 4 }]) },
  'signs-more': { ...facing, wait: 1250, cast: row([{ sign: 5 }, { sign: 3 }, { sign: 2, pitch: 0.3, yaw: 2.2 }, { sign: 1, suit: 0 }]) },
  panic: { ...facing, wait: 900, cast: row([{ mood: { fear: 1 }, speed: 3.3, yaw: 1.2 }, { mood: { fear: 1 }, speed: 3.3, yaw: 0.2 }, { mood: { fear: 1 } }, { mood: { fear: 1 }, yaw: 0.6 }]) },
  dying: { ...facing, wait: 650, cast: row([{ mood: { down: true, dead: 'choked' } }, { mood: { down: true, dead: 'choked' }, yaw: 0.1 }, { mood: { down: true, dead: 'choked' }, yaw: 2.4 }, { mood: { down: true, dead: 'choked' }, yaw: 0.6 }]) },
  died: { ...facing, wait: 2200, cast: row([{ mood: { down: true, dead: 'choked' } }, { mood: { down: true, dead: 'choked' }, yaw: 0.1 }, { mood: { down: true, dead: 'choked' }, yaw: 2.4 }, { mood: { down: true, dead: 'choked' }, yaw: 0.6 }]) },
  fear: { ...facing, wait: 1200, cast: row([{ mood: { fear: 1 } }, { mood: { fear: 1 } }, { mood: { fear: 1 } }, { mood: { fear: 1 } }]) },
  sound: { ...facing, wait: 350, sound: [7, 1, 5], cast: row([{}, {}, {}, {}]) },
};
/** The player's own view: which way to look, and what the hands are doing. */
const HANDS: Record<string, { yaw: number; pitch: number; mood?: object; buttons?: number }> = {
  'hands-idle': { yaw: -1.45, pitch: -0.1 },
  'hands-run': { yaw: -1.45, pitch: -0.1, buttons: BUTTON.forward },
  'hands-hammer': { yaw: -1.0, pitch: -0.05, mood: { task: 'hammer' } },
  'hands-carry': { yaw: -1.45, pitch: -0.15, mood: { task: 'carry' } },
  'hands-station': { yaw: -1.45, pitch: -0.1, mood: { task: 'station' } },
};

type Spot = { at: [number, number, number]; yaw: number; pitch: number };
/** Tours of the whole sub: how full each room is, which leaks are open, and what the goblins do. */
interface Tour extends Spot {
  /** What the giant in the gulf is about. */
  giant?: Partial<Colossus>;
  /** Water standing in rooms, by name: depth over the floor in metres. */
  wet?: Record<string, number>;
  /** The board, held so; the boxes that are not as they should be; what burns, where and how much; and how full of smoke rooms are. */
  grid?: Partial<Grid>;
  boxes?: Record<number, Partial<Junction>>;
  fires?: [x: number, y: number, z: number, size: number][];
  smoke?: Record<string, number>;
  /** How the sub leans, held there. */
  slope?: { x: number; z: number };
  shut?: number[];
  /** Lets waves come aboard. */
  boards?: boolean;
  /** How she is sailing and where, held so. */
  ship?: Partial<Ship>;
  /** The same for the aeroplane, and who is out behind her, and how far: -1 for the player. */
  plane?: Partial<Plane>;
  /** All her guns going, this way and this far up. */
  shoots?: [aim: number, lift: number];
  /** Gnomes aboard, where they stand and which way they face. */
  stowaways?: [x: number, y: number, z: number, yaw: number][];
  tows?: [who: number, long: number][];
  /** The gnomes' ship, held where it is. Without this there is none. */
  gnomes?: Partial<Gnomes>;
  /** Seconds until a gust strikes. */
  gust?: number;
  /** Seconds until a great wave strikes. */
  rogue?: number;
  /** Which loose thing somebody carries, and who: -1 for the player. */
  holds?: [number, number];
  leaks?: { panel: number; along: number; up: number; size: number; fixed?: number; iron?: boolean; rags?: number; fitted?: boolean }[];
  /** What is left in the parts rack. */
  rack?: number[];
  /** What is left on the hooks, seconds until the tube is ready, and what is out in the sea: ahead, up, aside, how old, and whether bitten. */
  hooks?: number[];
  tube?: number;
  lures?: [kind: 'drummer' | 'flare', ahead: number, up: number, aside: number, age: number, bitten?: boolean][];
  /** How strongly the hull sparks. */
  sparks?: number;
  /** Leaks already mended: which panel and what with. */
  mended?: { panel: number; along: number; up: number; iron: boolean }[];
  /** Goblins standing somewhere, looking somewhere, holding buttons. */
  crew?: { x: number; y?: number; z: number; yaw: number; pitch?: number; buttons?: number; down?: boolean; out?: boolean; hold?: object }[];
  /** Stand the player here, and see through its eyes instead of a fixed camera. */
  own?: [number, number, number];
  /** Fields of the player, and of the world, held as they are for the picture. */
  me?: object;
  /** Is the player holding E? */
  use?: boolean;
  world?: object;
  /** Is what they carry a bucket with water in it? */
  full?: boolean;
  /** Parts in the arms of the crew, and of the player. */
  carries?: (Part | 'gnome')[];
  mine?: LooseKind;
  /** The weather on a race, 0 to 1, how long the sea has been going, and the ship's heading. `stopped` holds the sea at that moment. */
  sea?: { storm: number; clock?: number; heading?: number; stopped?: boolean };
  /** Where the sub is and what it is doing, and whether it has just pinged. */
  craft?: Partial<Craft>;
  ping?: boolean;
  /** Where the hunter is and what it is about. */
  hunter?: Partial<Hunter>;
  /** Creatures: which, where from the sub's middle (ahead, up, aside), and their heading. */
  wild?: [Species, number, number, number, number][];
  /** Octopuses: at which window, how far off, and how often stabbed. */
  /** A harpoon in flight: ahead, up, aside, and which way. */
  dart?: [number, number, number, number];
  clinging?: [seat: number, far: number, hurt?: number][];
  sharks?: [ahead: number, up: number, aside: number, heading: number, mood: Shark['mood']][];
  /** Lampjaws, in the same way, and ticks: which spot, how fat, and how loose. */
  jaws?: [ahead: number, up: number, aside: number, heading: number, mood: Lampjaw['mood']][];
  ticks?: [spot: number, fat: number, loose?: number][];
  /** Seen from out in the sea. Crew marked `out` are in it. All places are still the sub's. */
  out?: boolean;
  wait?: number;
  /** The job, the hold, the rope and the result; and who has hold of what: -1 is the player. */
  trip?: Partial<Trip>;
  /** At the mirror, choosing. */
  mirror?: boolean;
  carry?: [piece: number, by: number[]][];
}
const WEST = Math.PI / 2;
/** The sub part of the way along the road, this many metres down. Slack water, dead slow. */
const course = (part: number, depth: number, more: Partial<Craft> = {}): Partial<Craft> => {
  const m = MARKS[Math.floor(MARKS.length * part)]!;
  return { x: m.x, y: -depth, z: m.z, heading: Math.atan2(m.dz, m.dx), ...more };
};
/** A camera a few metres from one of the larger jellies this deep, with the sub well out of the way. */
const beside = (depth: number) => {
  const j = jellies().filter((q) => q.size > 0.9).sort((p, q) => Math.abs(p.y + depth) - Math.abs(q.y + depth))[0]!;
  return { at: [-20, 0.9, 0] as [number, number, number], yaw: Math.PI / 2, pitch: -0.05, out: true, craft: { x: j.x + 25.5, y: j.y - 0.3, z: j.z }, wait: 1300 };
};
/** Hanging over the wreck; and a place and a direction out there, given in the world. */
const OVER = { x: 601, y: -144, z: 124, heading: 0, running: false, moored: false };
const there = (x: number, y: number, z: number, to: [number, number, number]) => ({
  at: [0, 0, 0] as [number, number, number], own: [x - OVER.x, y - OVER.y + 0.9, z - OVER.z] as [number, number, number], out: true, me: swimmer, craft: OVER, wait: 1500,
  yaw: Math.atan2(x - to[0], z - to[2]), pitch: Math.atan2(to[1] - y - 1, Math.hypot(to[0] - x, to[2] - z)),
});
/** A swimmer this far above the sea floor somewhere, with the sub out of sight behind. */
const afield = (x: number, z: number, up: number, yaw: number, pitch: number, wild?: Tour['wild']) => ({
  at: [0, 0, 0] as [number, number, number], own: [40, 0, 0] as [number, number, number], out: true, me: { suit: 0, lamp: true, vx: 0, vy: 0, vz: 0 }, wait: 1500, yaw, pitch, wild,
  craft: { x: x - 40, y: groundAt(x, z) + up, z, heading: 0, running: false },
});
/** A swimmer at the village or at the Kettles, given along and across it and up from its floor, looking at another such place. The sub hangs over the middle unless it is put elsewhere. */
const inside = (site: typeof SUMP, eye: [number, number, number], to: [number, number, number], { sub = [0, 0, 19], clock = 12, chores = [], ...more }: { sub?: [number, number, number]; clock?: number; chores?: number[] } & Partial<Tour> = {}): Tour => {
  const [e, t, c] = [eye, to, sub].map((p) => from(site, ...p)) as [ReturnType<typeof from>, ReturnType<typeof from>, ReturnType<typeof from>];
  return {
    at: [0, 0, 0], own: [e.x - c.x, e.y - c.y + 0.9, e.z - c.z], out: true, me: swimmer, wait: 1500,
    yaw: Math.atan2(e.x - t.x, e.z - t.z), pitch: Math.atan2(t.y - e.y - 1, Math.hypot(t.x - e.x, t.z - e.z)),
    craft: { ...c, heading: 0, running: false, moored: false, clock }, ...more,
    trip: { job: site === SUMP ? 4 : 7, chores: CHORES.map((_, i) => (chores.includes(i) ? 1 : 0)), ...more.trip },
  };
};
/** A place there as the sub hanging over the middle has it, for whoever is out in the water. */
const hung = (site: typeof SUMP, eye: [number, number, number]) => { const [e, c] = [from(site, ...eye), from(site, 0, 0, 19)]; return { x: e.x - c.x, y: e.y - c.y + 0.9, z: e.z - c.z }; };
/** A moment when a geyser has been blowing for this long. */
const blowing = (i: number, into: number) => GEYSERS[i]!.start + GEYSERS[i]!.every * 3 + into;
const HAUL = [0, 1, 6, 4, 7, 5, 2, 3, 11, 14, 9];
const tally = (look: number, more: object) => ({ look, hammered: 0, pumped: 0, steered: 0, hauled: 0, pings: 0, floored: 0, deaths: 0, outside: 0, stoked: 0, pelted: 0, stabbed: 0, pried: 0, bailed: 0, hoisted: 0, fired: 0, doused: 0, rewired: 0, fitted: 0, wrecked: 0, launched: 0, pulsed: 0, dropped: 0, flattened: 0, downed: 0, evicted: 0, burst: 0, ...more });
const swimmer = { suit: 0, lamp: true, vx: 0, vy: 0, vz: 0 };
/** Making for a mark, this many metres short of it, with the sail set as it should be. */
const sailing = (mark: number, short: number, storm: number, more: Partial<Ship> = {}): Pick<Tour, 'trip' | 'sea' | 'ship'> => {
  const g = GATES[mark] ?? { ...TURN, way: TUNING.course.legs.at(-1)!.way };
  const heading = more.heading ?? g.way;
  const brace = bestBrace(windFrom(heading, windAt(30, storm).way));
  return { trip: { mission: 'race', job: 0 }, sea: { storm, heading, clock: 30 }, ship: { x: g.x - Math.cos(g.way) * short, z: g.z - Math.sin(g.way) * short, speed: 5, sail: 1, brace, passed: mark < 0 ? GATES.length : mark, ...more, heading } };
};
/** Lying to her anchor over the wreck, heading north, so that her coordinates are the world's but for their middle. */
const moored = (storm: number, more: Partial<Ship> = {}, trip: Partial<Trip> = {}): Pick<Tour, 'trip' | 'sea' | 'ship' | 'wait'> => ({
  trip: { mission: 'race', job: 0, ...trip }, sea: { storm, heading: 0, clock: 30 }, wait: 1500,
  ship: { x: WRECK.x, z: WRECK.z - 9, heading: 0, sail: 0, speed: 0, passed: 5, anchor: { is: 'down', x: WRECK.x + 25, z: WRECK.z - 9, cable: 16 }, ...more },
});
/** Her guns, with these as they are said to be. */
const battery = (said: Record<number, Partial<Cannon>>): Cannon[] => armed().guns.map((g, i) => ({ ...g, ...said[i] }));
const thing = (kind: string) => SHIP.loose.findIndex((l) => l.kind === kind);
const slings = (said: Record<number, Partial<Thrower>>): Thrower[] => armed().throwers.map((t, i) => ({ ...t, ...said[i] }));
/** The post at the starboard bolt thrower aft. */
const AT_BOLTS = SHIP.posts.findIndex((p) => p.thrower === 1);
/** The post at the starboard cannon forward. The harpoon gun's is the next. */
const AT_GUN = SHIP.posts.findIndex((p) => p.gun === 3);
const HELM: Pick<Tour, 'at' | 'yaw' | 'pitch' | 'own' | 'me'> = { at: [0, 0, 0], yaw: -WEST, pitch: 0, own: [-8, DECKS.wheel, 0], me: { post: 0 } };
type Place = [number, number, number];
/** Which way to look from somewhere at something. */
const toward = ([x, y, z]: Place, [tx, ty, tz]: Place, eyes = 0) => ({ yaw: Math.atan2(x - tx, z - tz), pitch: Math.atan2(ty - y - eyes, Math.hypot(tx - x, tz - z)) });
/** Somebody standing here with E held on that; or, given `hold`, doing as that says. */
const doing = (x: number, y: number, z: number, at: Place, hold?: object) => ({ x, y, z, ...toward([x, y, z], at, 0.98), ...(hold ? { hold } : { buttons: BUTTON.use }) });
/** A picture of them at it, and the same through the first one's own eyes. */
const both = (name: string, at: Place, look: Place, crew: ReturnType<typeof doing>[], more: Partial<Tour> = {}): Record<string, Tour> => {
  const [{ x, y, z, yaw, pitch, hold, buttons }] = crew as [{ x: number; y: number; z: number; yaw: number; pitch: number; hold?: object; buttons?: number }];
  return { [`do-${name}`]: { at, ...toward(at, look), crew, ...more }, [`own-do-${name}`]: { at: [0, 0, 0], own: [x, y, z], yaw, pitch, ...(hold ? { me: hold } : {}), use: !!buttons, ...more } };
};
const AFLOAT = { trip: { mission: 'race' as const, job: 0 }, sea: { storm: 0.1, clock: 30 } };
/** Everything Mungo sells. */
const ALL = WARES.map((w) => w.key);
const RAID = { trip: { mission: 'raid', job: 0 } } as const;
const burning = (...fires: number[]): Plane['engines'] => fires.map((fire) => ({ fire, heat: 0.4, fit: false, blaze: 0, ice: 0, gone: false }));
/** In the air on the way to the city, unless it is told otherwise. */
const ALOFT: Partial<Plane> = { phase: 'flies', x: -2600, y: 1500, z: 240, heading: -0.08, speed: 42, climb: 0, bank: 0, turning: 0, clock: 40, engines: burning(0.6, 0.6, 0.6, 0.6) };
/** A bomb already on its way: which kind, where it comes down, and how many seconds ago it did, by a clock that says 200. */
const dropping = (kind: number, x: number, z: number, ago: number) => ({ id: 1, kind, at: 200 - ago - 17.5, x, y: 1498, z, vx: 0, vy: 0, vz: 0, seed: 0.37, dud: false });
/** She is over the city, and one of LANDMARKS was hit so many seconds ago by such a bomb. */
const struck = (mark: number, ago: number, more: Partial<Plane> = {}, kind = mark === 5 ? 3 : 0): Partial<Plane> => {
  const { x, z } = LANDMARKS[mark]!;
  return { ...ALOFT, clock: 200, x: x - 900, z: z + 40, y: 420, heading: 0, drops: [dropping(kind, x - 24, z + 9, ago)], downs: [{ mark, at: 200 - ago, way: 0.4, seed: 0.4 }], ...more };
};
const RACKED = { ...stocked(), racks: [{ holds: 0, wound: 1, jam: false, armed: 0 }, { holds: 1, wound: 1, jam: false, armed: 0 }, { holds: 3, wound: 1, jam: false, armed: 1 }, { holds: 0, wound: 0.5, jam: false, armed: 0 }, { holds: 0, wound: 1, jam: true, armed: 0 }, { holds: 2, wound: 1, jam: false, armed: 0 }] };
const under = { at: [0, 0, 0] as [number, number, number], yaw: -Math.PI / 2, pitch: -0.36 };
const STOOD: Partial<Plane> = { ...START, phase: 'stands', heading: 0, speed: 0, climb: 0, engines: burning(0, 0.6, 0.6, 0) };
/** One engine alight, one racing, and one that has gone. */
const WOES: Partial<Plane> = { ...ALOFT, bank: 0.2, engines: [{ fire: 0.5, heat: 1, fit: false, blaze: 0.8, ice: 0, gone: false }, { fire: 0.6, heat: 0.4, fit: false, blaze: 0, ice: 0, gone: false }, { fire: 0.6, heat: 0.95, fit: true, blaze: 0, ice: 0, gone: false }, { fire: 0, heat: 0, fit: false, blaze: 0, ice: 0, gone: true }] };
const TORN = [{ panel: 0, along: 0.5, up: 0.5, size: 0.9 }, { panel: 1, along: 0.4, up: 0.5, size: 0.3 }, { panel: 6, along: 0.5, up: 0.5, size: 0.55 }, { panel: 10, along: 0.5, up: 0.5, size: 1 }, { panel: 3, along: 0.5, up: 0.5, size: 0.8 }];
const FLIERS = [{ x: 7.3, y: -0.45, z: 0.1, yaw: -Math.PI / 2 }, { x: 6.0, y: -0.45, z: 0.75, yaw: -2.2 }];
const foe = (kind: Foe['kind'], x: number, y: number, z: number, more: Partial<Foe> = {}): Foe => ({ id: 40 + kind.length * 1000 + Math.round(Math.abs(x * 7 + z)), kind, x, y, z, heading: Math.atan2(-z, -x), mood: 'busy', hurt: 0, bangs: 0, ...more });
const COPTERS = [foe('copter', -34, 9, 14), foe('copter', -40, 3, -6), foe('copter', -27, 14, -13)];
const airship = (is: Partial<Airship>): Airship => ({ x: -75, y: 9, z: 165, heading: 0, mood: 'busy', bags: [0, 0, 0], ports: 0, bangs: 0, ...is });
const FIGHT = (foes: Foe[], aim = Math.PI / 2, lift = 0.2): Pick<Tour, 'plane' | 'shoots'> => ({ plane: { ...ALOFT, foes }, shoots: [aim, lift] });
const TOURS: Record<string, Tour> = {
  // The gnomes, and what is done about them.
  'foe-top': { at: [0, 0, 0], yaw: Math.PI / 2 + 0.05, pitch: 0.2, own: [-4.6, 1.2, 0], me: { post: 2, y: 1.2 }, ...RAID, crew: FLIERS, ...FIGHT(COPTERS) },
  'foe-tail': { at: [0, 0, 0], yaw: Math.PI / 2, pitch: 0.12, own: [-12.5, 0.1, 0], me: { post: 4 }, ...RAID, crew: FLIERS, ...FIGHT([foe('goose', -42, 7, 5), foe('goose', -60, 9, -9), foe('copter', -30, 3, -10)], Math.PI / 2, 0.12) },
  'foe-belly': { at: [0, 0, 0], yaw: Math.PI / 2, pitch: -0.95, own: [-5.75, -1.35, 0], me: { post: 3 }, ...RAID, crew: FLIERS, ...FIGHT([foe('balloon', -22, -32, 6)], Math.PI / 2, -0.95) },
  'foe-copter': { at: [-30, 4, 9], yaw: 0.45, pitch: -0.1, ...RAID, crew: FLIERS, ...FIGHT([foe('copter', -32, 3, 4.6, { heading: 0.7 })]) },
  'foe-goose': { at: [-30, 4, 9], yaw: 0.45, pitch: -0.1, ...RAID, crew: FLIERS, ...FIGHT([foe('goose', -32, 3, 4.6, { heading: 0.7 })]) },
  'foe-balloon': { at: [-24, 4, 17], yaw: -0.65, pitch: -0.1, ...RAID, crew: FLIERS, ...FIGHT([foe('balloon', -14, -1, 4)]) },
  'foe-falls': { at: [-30, 6, 12], yaw: 0.45, pitch: 0, ...RAID, crew: FLIERS, wait: 1200, ...FIGHT([foe('copter', -34, 3, 1, { mood: 'falls', hurt: 1 })]) },
  'foe-all': { at: [-26, 11, 24], yaw: -0.75, pitch: -0.28, ...RAID, crew: [], ...FIGHT([foe('copter', -22, 5, 8), foe('copter', -27, 2, -6), foe('goose', -8, 7, 13), foe('balloon', -14, -6, 5)], 1.9, 0.15) },
  'foe-aboard': { at: [0, 0, 0], yaw: Math.PI / 2, pitch: -0.25, own: [-8.9, -0.55, 0.1], ...RAID, crew: [{ x: -12.4, y: 0.1, z: 0.1, yaw: -1.5, hold: { post: 4 } }], plane: ALOFT, stowaways: [[-10.3, -0.55, -0.25, -1.3], [-11.0, -0.35, 0.4, Math.PI]] },
  'foe-held': { at: [0, 0, 0], yaw: Math.PI / 2, pitch: 0, own: [-10.6, -0.35, 0], mine: 'gnome', ...RAID, crew: [FLIERS[0]!], plane: ALOFT },
  'foe-carried': { at: [-10.9, 0.7, -0.4], yaw: -1.9, pitch: -0.25, ...RAID, crew: [{ x: -9.2, y: -0.55, z: 0, yaw: Math.PI / 2 }], carries: ['gnome'], plane: ALOFT },
  'decor-abeam': { at: [-14, 9, -30], yaw: Math.PI + 0.25, pitch: -0.03, ...RAID, crew: [], plane: { ...ALOFT, been: true, x: -6000, heading: Math.PI, decorum: airship({ ports: 0.7, bags: [0.4, 0, 0] }) } },
  'decor-near': { at: [-75, 6, 92], yaw: Math.PI - 0.5, pitch: 0.02, ...RAID, crew: [], plane: { ...ALOFT, been: true, x: -6000, heading: Math.PI, decorum: airship({ ports: 1, bags: [0, 0, 0] }) } },
  'decor-burst': { at: [-75, 6, 92], yaw: Math.PI - 0.1, pitch: 0.02, wait: 3500, ...RAID, crew: [], plane: { ...ALOFT, been: true, x: -6000, heading: Math.PI, decorum: airship({ bags: [1, 0.3, 0] }) } },
  'decor-sinks': { at: [-75, 6, 92], yaw: Math.PI - 0.1, pitch: -0.22, wait: 1500, ...RAID, crew: [], plane: { ...ALOFT, been: true, x: -6000, heading: Math.PI, decorum: airship({ mood: 'sinks', bags: [1, 1, 1] }) } },
  'decor-dome': { at: [0, 0, 0], yaw: Math.PI - 0.42, pitch: 0.04, own: [-4.6, 1.2, 0], me: { post: 2, y: 1.2 }, ...RAID, crew: FLIERS, plane: { ...ALOFT, been: true, x: -6000, heading: Math.PI, decorum: airship({ ports: 0.5 }) }, shoots: [Math.PI - 0.42, 0.04] },
  'decor-wheel': { at: [0, 0, 0], yaw: -Math.PI / 2, pitch: -0.18, own: [7.58, -0.45, 0], me: { post: 0 }, ...RAID, crew: [], plane: { ...ALOFT, been: true, x: -6000, heading: Math.PI + 0.3, climb: -2, decorum: airship({ ports: 0.5 }) } },
  'way-runway': { at: [0, 0, 0], yaw: -Math.PI / 2, pitch: -0.05, own: [7.58, -0.45, 0], me: { post: 0 }, ...RAID, crew: [], plane: { ...ALOFT, been: true, x: -11000, y: 270, z: 20, heading: Math.PI, climb: -2, engines: burning(0.4, 0.1, 0.3, 0.2) } },
  'way-out': { at: [0, 0, 0], yaw: -Math.PI / 2, pitch: -0.05, own: [7.58, -0.45, 0], me: { post: 0 }, ...RAID, crew: [], plane: { ...ALOFT, been: false, x: -8500, y: 600, z: 0, heading: 0, climb: 5 } },
  'way-side': { at: [0, 0, 0], yaw: 0, pitch: -0.25, own: [9.5, -1.35, -0.4], ...RAID, crew: [], plane: { ...ALOFT, been: false, x: -7500, y: 750, z: 0, heading: 0, climb: 5 } },
  'foe-gunner': { at: [-3.0, 0.4, 0.9], yaw: 0.95, pitch: 0.2, ...RAID, crew: [{ x: -4.6, y: 1.2, z: 0, yaw: Math.PI / 2, hold: { post: 2, y: 1.2 } }], ...FIGHT(COPTERS) },
  'foe-gunners': { at: [-3.2, 0.1, 0.55], yaw: Math.PI / 2 - 0.2, pitch: -0.35, ...RAID, crew: [{ x: -5.75, y: -1.35, z: 0, yaw: Math.PI / 2, hold: { post: 3 } }], ...FIGHT(COPTERS) },
  'foe-ice': { at: [0, 0, 0], yaw: -Math.PI / 2, pitch: -0.1, own: [1.35, 0.72, -8.8], me: { crouched: true }, ...RAID, crew: FLIERS, plane: { ...ALOFT, y: 1950, engines: burning(0.6, 0.6, 0.6, 0.6).map((e) => ({ ...e, ice: 0.8 })) } },
  'foe-ice-out': { at: [8, 2.6, -9.5], yaw: 1.95, pitch: -0.18, ...RAID, crew: [], plane: { ...ALOFT, y: 1950, engines: burning(0.6, 0.6, 0.6, 0.6).map((e) => ({ ...e, ice: 0.9 })) } },
  // The aeroplane, from the quay and then from end to end.
  'field-way': { at: [0, 0, 0], yaw: -Math.PI / 2, pitch: 0.05, own: [225, 0, 0.6], trip: { phase: 'dock', job: 0 } },
  'field-dock': { at: [0, 0, 0], yaw: -Math.PI / 2 - 0.45, pitch: 0.08, own: [234.5, 0, -1.4], trip: { mission: 'raid', phase: 'dock', job: 0 }, crew: [{ x: 243, y: 0, z: -1.6, yaw: 0 }, { x: 247, y: 0, z: 1.2, yaw: 2 }] },
  'field-board': { at: [0, 0, 0], yaw: 0, pitch: 0, own: [243, 0, -1.8], trip: { mission: 'raid', phase: 'dock', job: 0 } },
  'field-plank': { at: [0, 0, 0], yaw: Math.PI + 0.9, pitch: 0.12, own: [250, 0, 1.6], trip: { mission: 'raid', phase: 'dock', job: 0 }, crew: [{ x: 251, y: 1.68, z: 6.3, yaw: Math.PI }] },
  'field-plane': { at: [266, 5, -2], yaw: Math.PI, pitch: -0.12, trip: { mission: 'raid', phase: 'dock', job: 0 } },
  'field-side': { at: [247, 6.5, 3.8], yaw: -2.2, pitch: -0.08, trip: { mission: 'raid', phase: 'dock', job: 0 } },
  'plane-whole': { at: [21, 6, -17], yaw: 2.27, pitch: -0.2, ...RAID, crew: FLIERS },
  'plane-tail': { at: [-25, 5, 15], yaw: -1.05, pitch: -0.14, ...RAID, crew: FLIERS },
  'plane-under': { at: [12, -9, -14], yaw: 2.4, pitch: 0.42, ...RAID, crew: FLIERS },
  'plane-flight': { at: [0, 0, 0], yaw: -Math.PI / 2, pitch: 0, own: [5.7, -0.45, 0.3], ...RAID, crew: [FLIERS[0]!, { x: 9.8, y: -1.35, z: 0.3, yaw: -1.2 }] },
  'plane-back': { at: [0, 0, 0], yaw: Math.PI / 2, pitch: 0, own: [8.0, -0.45, 0.7], ...RAID, crew: [{ x: 6.0, y: -0.45, z: 0.75, yaw: Math.PI / 2 }, { x: 3.2, y: -1.4, z: 0, yaw: -1.5 }] },
  'plane-nose': { at: [0, 0, 0], yaw: -Math.PI / 2, pitch: -0.1, own: [9.4, -1.35, 0], ...RAID, crew: FLIERS },
  'plane-bay': { at: [0, 0, 0], yaw: Math.PI / 2, pitch: 0, own: [4.0, -1.4, 0], ...RAID, crew: [{ x: 0.4, y: -1.4, z: 0, yaw: -1.5 }, { x: -3, y: -1.35, z: -0.3, yaw: -1.5 }] },
  'plane-tunnel': { at: [0, 0, 0], yaw: Math.PI / 2, pitch: 0, own: [3.9, 0.95, 0], me: { crouched: true }, ...RAID, crew: [{ x: 1.6, y: 0.72, z: 0, yaw: -1.5, hold: { crouched: true } }, { x: -1.4, y: 0.95, z: 0, yaw: -1.5, hold: { crouched: true } }] },
  'plane-wing': { at: [0, 0, 0], yaw: Math.PI, pitch: 0, own: [1.6, 0.72, 0.6], me: { crouched: true }, ...RAID, crew: [{ x: 1.6, y: 0.72, z: 4.4, yaw: 0, hold: { crouched: true } }, FLIERS[1]!] },
  'plane-works': { at: [0, 0, 0], yaw: Math.PI / 2, pitch: 0, own: [-2.7, -1.35, 0.1], ...RAID, crew: [{ x: -4.4, y: -1.35, z: -0.5, yaw: -1.5 }, { x: -9.2, y: -0.55, z: 0, yaw: -1.5 }] },
  'plane-forward': { at: [0, 0, 0], yaw: -Math.PI / 2, pitch: 0.05, own: [-7.2, -0.75, 0], ...RAID, crew: [{ x: -4.2, y: -1.35, z: 0.2, yaw: 0.6 }, FLIERS[0]!] },
  'plane-aft': { at: [0, 0, 0], yaw: Math.PI / 2, pitch: 0, own: [-8.6, -0.55, 0], ...RAID, crew: [{ x: -11.8, y: -0.12, z: 0, yaw: -1.5 }, FLIERS[0]!] },
  // What there is to see from her, and what goes wrong with her.
  'fly-stands': { at: [-19, 5, 13], yaw: -0.95, pitch: -0.1, ...RAID, crew: FLIERS, plane: STOOD, wait: 2500 },
  'fly-ready': { at: [0, 0, 0], yaw: -Math.PI / 2, pitch: 0, own: [7.4, -0.45, 0.1], me: { post: 0 }, ...RAID, crew: [FLIERS[1]!], plane: STOOD },
  'fly-off': { at: [-14, 9, 17], yaw: -0.75, pitch: -0.25, ...RAID, crew: FLIERS, plane: { ...ALOFT, x: RUNWAY.edge + 70, y: 134, z: 0, heading: 0, speed: 25, climb: -4 } },
  'fly-home': { at: [0, 0, 0], yaw: -Math.PI / 2, pitch: -0.08, own: [7.4, -0.45, 0.1], me: { post: 0 }, ...RAID, crew: [FLIERS[1]!], plane: { ...ALOFT, x: RUNWAY.edge + 900, y: 262, z: 20, heading: Math.PI, climb: -4, been: true } },
  'fly-city': { at: [0, 0, 0], yaw: -Math.PI / 2, pitch: -0.12, own: [10, -1.35, 0.6], ...RAID, crew: FLIERS, plane: { ...ALOFT, x: -1500, z: 100 } },
  'fly-bank': { at: [-20, 7, 12], yaw: -1.0, pitch: -0.2, ...RAID, crew: FLIERS, plane: { ...ALOFT, x: -900, bank: 0.42 } },
  'fly-woes': { at: [-15, 6, -17], yaw: -2.35, pitch: -0.2, ...RAID, crew: FLIERS, plane: WOES, leaks: TORN },
  'fly-engine': { at: [0, 0, 0], yaw: -Math.PI / 2, pitch: -0.1, own: [1.35, 0.72, -8.8], me: { crouched: true }, ...RAID, crew: [FLIERS[0]!, FLIERS[1]!], plane: WOES },
  'fly-hole': { at: [0, 0, 0], yaw: Math.PI + 0.4, pitch: -0.1, own: [5.2, -0.45, 0.5], me: { x: 5.2, y: -0.45, z: 0.5 }, ...RAID, crew: [FLIERS[0]!], plane: ALOFT, leaks: [{ panel: 6, along: 0.5, up: 0.5, size: 0.9 }] },
  'fly-holes': { at: [0, 0, 0], yaw: Math.PI / 2, pitch: 0, own: [-3.2, -1.35, 0.1], ...RAID, crew: [{ x: -9, y: -0.55, z: 0, yaw: -1.5 }, FLIERS[0]!], plane: ALOFT, leaks: TORN, mended: [{ panel: 8, along: 0.6, up: 0.6, iron: false }] },
  'fly-smoke': { at: [0, 0, 0], yaw: Math.PI - 0.3, pitch: 0, own: [1.6, 0.72, 2], me: { crouched: true }, ...RAID, crew: FLIERS, plane: WOES, fires: [[1.8, 0.73, 4.8, 0.7]], smoke: { wings: 0.35 } },
  'fire-flight': { at: [0, 0, 0], yaw: -Math.PI / 2, pitch: -0.05, own: [5.7, -0.45, 0.3], ...RAID, crew: [FLIERS[0]!, FLIERS[1]!], plane: ALOFT, fires: [[7.4, -0.44, 0.9, 0.8]], smoke: { flight: 0.3 } },
  'fire-bay': { at: [0, 0, 0], yaw: Math.PI / 2, pitch: -0.05, own: [4.0, -1.4, 0], ...RAID, crew: [{ x: 0.4, y: -1.4, z: 0, yaw: -1.5 }], plane: { ...ALOFT, ...RACKED }, fires: [[1.6, -1.39, 0.7, 0.8]], smoke: { bay: 0.3 } },
  'fire-tunnel': { at: [0, 0, 0], yaw: Math.PI / 2, pitch: 0, own: [3.9, 0.95, 0], me: { crouched: true }, ...RAID, crew: [], plane: ALOFT, fires: [[-0.6, 0.96, 0, 0.6]], smoke: { tunnel: 0.3 } },
  'fire-works': { at: [0, 0, 0], yaw: Math.PI / 2, pitch: -0.05, own: [-2.7, -1.35, 0.1], ...RAID, crew: [{ x: -4.4, y: -1.35, z: -0.5, yaw: -1.5 }], plane: { ...ALOFT, ...stocked() }, fires: [[-5.4, -1.34, -0.6, 0.8]], smoke: { works: 0.3 } },
  'fire-tail': { at: [0, 0, 0], yaw: Math.PI / 2, pitch: 0, own: [-8.6, -0.55, 0], ...RAID, crew: [], plane: ALOFT, fires: [[-10.4, -0.3, 0.3, 0.7]], smoke: { tail: 0.3 } },
  'plane-cross': { at: [0, 0, 0], yaw: Math.PI, pitch: -0.7, own: [1.6, 0.72, 0.3], me: { crouched: true }, ...RAID, crew: [] },
  'fly-line': { at: [-18, 1.5, 6], yaw: -0.2, pitch: 0, ...RAID, crew: [{ x: -20, y: -0.9, z: 0.4, yaw: -1.5, hold: { adrift: true, x: -20, y: -0.9, z: 0.4 } }, { x: -12.4, y: 0.1, z: 0, yaw: Math.PI / 2 }], plane: ALOFT, tows: [[0, 7]] },
  'mark-fireworks': { ...under, at: [0, -8, 0], ...RAID, crew: [], plane: { ...struck(0, 1), drops: [], downs: [], x: LANDMARKS[0]!.x - 230, y: 100 }, wait: 1500 },
  'mark-gas': { ...under, at: [0, -8, 0], ...RAID, crew: [], plane: { ...struck(1, 1), drops: [], downs: [], x: LANDMARKS[1]!.x - 230, y: 100 }, wait: 1500 },
  'mark-cheese': { ...under, at: [0, -8, 0], ...RAID, crew: [], plane: { ...struck(2, 1), drops: [], downs: [], x: LANDMARKS[2]!.x - 230, y: 100 }, wait: 1500 },
  'mark-statue': { ...under, at: [0, -8, 0], ...RAID, crew: [], plane: { ...struck(3, 1), drops: [], downs: [], x: LANDMARKS[3]!.x - 230, y: 100 }, wait: 1500 },
  'mark-clock': { ...under, at: [0, -8, 0], ...RAID, crew: [], plane: { ...struck(4, 1), drops: [], downs: [], x: LANDMARKS[4]!.x - 230, y: 100 }, wait: 1500 },
  'mark-guild': { ...under, at: [0, -8, 0], ...RAID, crew: [], plane: { ...struck(5, 1), drops: [], downs: [], x: LANDMARKS[5]!.x - 230, y: 100 }, wait: 1500 },
  'gone-fireworks': { ...under, at: [0, -8, 0], ...RAID, crew: [], plane: struck(0, 11), wait: 1500 },
  'gone-gas': { ...under, at: [0, -8, 0], ...RAID, crew: [], plane: struck(1, 2.6), wait: 1500 },
  'gone-cheese': { ...under, at: [0, -8, 0], ...RAID, crew: [], plane: struck(2, 6), wait: 1500 },
  'gone-statue': { ...under, at: [0, -8, 0], ...RAID, crew: [], plane: struck(3, 5), wait: 1500 },
  'gone-clock': { ...under, at: [0, -8, 0], ...RAID, crew: [], plane: struck(4, 7.5), wait: 1500 },
  'gone-guild': { ...under, at: [0, -8, 0], ...RAID, crew: [], plane: struck(5, 4), wait: 1500 },
  'bomb-sight': { at: [0, 0, 0], yaw: -Math.PI / 2, pitch: 0, own: [9.98, -1.35, 0], me: { post: 1 }, ...RAID, crew: [FLIERS[0]!], plane: { ...ALOFT, ...RACKED, x: LANDMARKS[1]!.x - 860, z: LANDMARKS[1]!.z, heading: 0, doors: 1, opening: true }, wait: 1500 },
  'bomb-after': { at: [0, 0, 0], yaw: -Math.PI / 2, pitch: 0, own: [9.98, -1.35, 0], me: { post: 1 }, ...RAID, crew: [FLIERS[0]!], plane: { ...struck(4, 6), y: 1500, x: LANDMARKS[4]!.x - 500, doors: 1, opening: true }, wait: 1500 },
  'bay-open': { at: [0, 0, 0], yaw: Math.PI / 2, pitch: -0.35, own: [4.6, -1.4, 0], ...RAID, crew: [{ x: 1.6, y: -1.4, z: 0, yaw: -1.5 }], plane: { ...ALOFT, ...RACKED, x: 100, z: 200, doors: 1, opening: true } },
  'bay-shut': { at: [0, 0, 0], yaw: Math.PI / 2, pitch: -0.15, own: [4.6, -1.4, 0], ...RAID, crew: [{ x: 1.6, y: -1.4, z: 0, yaw: -1.5 }], plane: { ...ALOFT, ...RACKED } },
  'bay-pile': { at: [0, 0, 0], yaw: 2.2, pitch: -0.2, own: [-4.3, -1.35, -0.4], ...RAID, crew: [], plane: { ...ALOFT, ...stocked() } },
  'bay-under': { at: [12, -9, -14], yaw: 2.4, pitch: 0.42, ...RAID, crew: [], plane: { ...ALOFT, ...RACKED, doors: 1, opening: true } },
  'flak-lit': { at: [-24, 6, 14], yaw: -1.0, pitch: -0.25, ...RAID, crew: [], plane: { ...ALOFT, clock: 200, x: -500, z: 60, lit: 1, guess: { x: -490, y: 1500, z: 70 }, shells: [[200.6, 40, 20, -40], [199.5, 90, -30, 60], [198, 160, 40, 10], [196, 60, 10, 120]].map(([at, x, y, z], id) => ({ id, at: at!, x: -500 + x!, y: 1500 + y!, z: 60 + z! })) } },
  'fly-out': { at: [0, 0, 0], yaw: -Math.PI / 2, pitch: 0.05, own: [-24, -0.9, 0.5], me: { adrift: true, x: -24, y: -0.9, z: 0.5 }, ...RAID, crew: FLIERS, plane: ALOFT, tows: [[-1, 10]] },
  // Everybody's hands on what they are working.
  ...both('helm', [7.6, 1.25, -1.5], [8.1, 0.75, 0], [doing(7.9, 0, 0, [8.5, 1, 0], { post: 0 })], { craft: { ...course(0.05, 20), wheel: 0.5, throttle: 0.6 } }),
  ...both('sonar', [-5.0, 3.6, 1.5], [-5.9, 3.3, 0], [doing(-5.62, 2.5, 0, [-6.35, 3.4, 0], { post: 1 })]),
  ...both('ballast', [-4.0, -1.35, 2.3], [-4.1, -1.8, 0.95], [doing(-3.88, LOW, 0.86, [-4.5, -1.6, 0.98], { post: 2 })]),
  ...both('pump', [-0.1, 1.2, 1.0], [-1.3, 0.75, 1.6], [doing(-1.3, 0, 1.4, [-1.3, 0.84, 2.1])]),
  ...both('hatch', [2.6, 1.2, 1.3], [3.7, 0.8, 0], [doing(3.1, 0, 0, [4.05, 0.95, 0])], { shut: [0], wait: 500 }),
  ...both('engine', [-2.75, -1.3, -0.95], [-4.2, -1.75, 0], [doing(-3.95, LOW, 0, [-4.68, -1.86, 0])], { wait: 200 }),
  ...both('fire', [-2.75, -1.3, -0.1], [-3.8, -1.9, -1.1], [doing(-3.2, LOW, -1.17, [-4.13, -1.98, -1.17])], { wait: 1000 }),
  ...both('suit', [0.3, -1.5, -1.9], [-1.4, -1.8, -1.05], [doing(-1.05, LOW, -1.05, [-1.7, -1.65, -1.05])], { wait: 500 }),
  ...both('dump', [2.6, 1.3, 2.3], [3.6, 0.9, 1.0], [doing(3.2, 0, 1.0, [3.82, 1.25, 0.98])], { trip: { stowed: HAUL }, wait: 500 }),
  ...both('winch', [2.4, 1.3, -0.2], [3.3, 0.6, -1.4], [doing(2.8, 0, -1.45, [3.4, 0.75, -1.45])], { trip: { rope: { x: 0, y: 0, z: 0, by: 0, piece: 8, long: 14 } } }),
  ...both('hammer', [2.4, 1.2, 1.7], [1.3, 0.8, 3.0], [doing(1.3, 0, 2.95, [1.3, 0.8, 4])], { leaks: [{ panel: 4, along: 0.8, up: 0.6, size: 0.4, fitted: true }] }),
  ...both('wheel', [-8.1, 5.4, -1.6], [-7.6, 4.8, 0], [doing(-8, DECKS.wheel, 0, [-7.05, 5.1, 0], { post: 0 })], { ...AFLOAT, ship: { wheel: 0.4 } }),
  ...both('sails', [-0.2, 3.3, 1.0], [1.1, 2.7, 2.2], [doing(1.1, DECKS.top, 2.05, [1.1, 2.9, 2.6], { post: 2 })], AFLOAT),
  ...both('gun', [3.4, 1.2, 0.5], [4.4, 0.8, 2.2], [doing(5.02, 0, 2.3, [4.3, 0.92, 3.4], { post: AT_GUN })], { ...AFLOAT, ship: { guns: battery({ 3: { step: 4, port: true, out: true } }) } }),
  ...both('ram', [3.2, 1.2, 0.3], [4.4, 0.8, 1.6], [doing(4.3, 0, 1.0, [4.3, 0.92, 2.2])], { ...AFLOAT, ship: { guns: battery({ 3: { step: 1, work: 0.1 } }) }, wait: 500 }),
  ...both('haul', [2.9, 1.2, 0.7], [4.4, 0.7, 2.0], [doing(4.3, 0, 1.2, [4.3, 0.92, 2.2])], { ...AFLOAT, ship: { guns: battery({ 3: { step: 4, port: true, out: false } }) }, wait: 450 }),
  ...both('bow', [8.0, 3.2, -1.5], [9.0, 2.8, 0], [doing(8.65, DECKS.top, 0, [9.6, 2.95, 0], { post: AT_GUN + 1 })], { ...AFLOAT, ship: { bow: { step: 3, aim: 0.15, lift: 0.08, work: 0, bangs: 0 } } }),
  ...both('drum', [4.2, 3.2, 0.5], [5.3, 2.7, 1.8], [doing(5.2, DECKS.top, 1.35, [5.2, 2.8, 2.05])], moored(0.2, {}, { rope: { x: WRECK.x + 5.2, y: -9, z: WRECK.z - 4, long: 13, by: 0, piece: -1 } })),
  ...both('windlass', [7.2, 3.2, -1.3], [7.9, 2.6, 0.1], [doing(7.4, DECKS.top, 0.2, [8.1, 2.6, 0])], moored(0.2)),
  ...both('cover', [4.6, 3.2, 0.4], [5.6, 2.3, -1.0], [doing(5.2, DECKS.top, -1.2, [6.0, 2.0, -1.2])], { ...AFLOAT, wait: 500 }),
  ...both('bell', [-3.6, 3.3, 0.2], [-4.6, 2.9, -1.1], [doing(-4.4, DECKS.top, -1.2, [-4.9, 3.2, -1.2])], AFLOAT),
  ...both('rail', [-1.8, 3.3, 1.2], [-0.6, 2.7, 3], [doing(-0.6, DECKS.top, 3.2, [-0.6, 3.3, 5])], { ...AFLOAT, sea: { storm: 0.6, clock: 40 } }),
  'do-carry': { at: [6.6, 1.2, 0.6], ...toward([6.6, 1.2, 0.6], [5.8, 0.6, -1.4]), holds: [3, 0], crew: [{ x: 5.4, z: -0.9, yaw: -2.0 }, { x: 6.3, z: -2.0, yaw: 2.9 }] },
  ...Object.fromEntries([1, 2, 3, 4, 5].map((sign) => [`own-sign-${sign}`, { at: [0, 0, 0], own: [5.2, 0, 0.3], yaw: -WEST, pitch: -0.05, me: { sign, signing: 60 }, wait: 900 } satisfies Tour])),
  'do-swim': { at: [2.6, 1.75, 0.9], yaw: WEST - 0.15, pitch: -0.12, wet: { helm: 1.35, hold: 1.35, lock: 9, stores: 9, engine: 3.95 }, wait: 1600, crew: [{ x: 0.6, y: 0.4, z: -0.9, yaw: -1.2 }, { x: 0.9, y: 0.4, z: 2.2, yaw: 0.4, buttons: BUTTON.forward }] },
  'own-do-swim': { at: [0, 0, 0], own: [2.6, 0.4, 0.9], yaw: WEST, pitch: -0.12, wet: { helm: 1.35, hold: 1.35, lock: 9, stores: 9, engine: 3.95 }, wait: 1600 },
  'dry-hold': { at: [3.3, 1.3, 1.1], yaw: WEST - 0.25, pitch: -0.08, crew: [{ x: -0.9, z: -1.4, yaw: -1.2 }, { x: 0.2, z: 1.7, yaw: -1 }] },
  'dry-hold-bow': { at: [-1.7, 1.35, 1.1], yaw: -WEST + 0.2, pitch: -0.12 },
  'dry-engine': { at: [-2.9, 1.15, -1.5], yaw: WEST + 0.35, pitch: -0.32 },
  'dry-engine-low': { at: [-3.6, -1.4, -1.9], yaw: WEST + 0.35, pitch: 0.05, crew: [{ x: -4.5, y: -2.6, z: 1.5, yaw: -0.8 }] },
  'dry-gallery': { at: [-8.0, -1.3, 1.5], yaw: -WEST - 0.25, pitch: 0.22, crew: [{ x: -3.5, y: 0, z: -0.6, yaw: 1.4 }] },
  'dry-lock': { at: [2.2, -1.3, -1.2], yaw: WEST - 0.3, pitch: -0.18 },
  'dry-stores': { at: [3.3, -1.3, -0.3], yaw: -WEST - 0.1, pitch: -0.08 },
  'dry-sonar': { at: [-3.0, 3.7, 0.9], yaw: WEST - 0.2, pitch: -0.12 },
  'dry-loft': { at: [-1.6, 3.8, -0.6], yaw: -WEST - 0.1, pitch: -0.12, crew: [{ x: 2.6, y: 2.5, z: 0.7, yaw: 1.2 }] },
  'loft-hooks': { at: [5.35, 3.65, -0.9], ...toward([5.35, 3.65, -0.9], [7.4, 3.45, -1.62]) },
  'loft-tube': { at: [5.5, 3.75, 0.6], ...toward([5.5, 3.75, 0.6], [7.1, 3.5, 1.4]) },
  'loft-front': { at: [3.4, 3.8, -0.2], ...toward([3.4, 3.8, -0.2], [7.4, 3.5, 0]), hooks: [1, 2], tube: 2 },
  'own-drummer': { at: [0, 0, 0], own: [6, 2.5, 0.7], ...toward([6, 3.45, 0.7], [7.1, 3.45, 1.4]), mine: 'drummer' },
  'own-flare': { at: [0, 0, 0], own: [6, 2.5, -1.2], ...toward([6, 3.45, -1.2], [7.4, 3.4, -1.8]), mine: 'flare' },
  'own-pulse': { at: [0, 0, 0], own: [-3.4, 0, SUB.board.main.z + 0.1], ...toward([-3.4, 0.95, SUB.board.main.z + 0.1], [SUB.board.main.x, SUB.board.main.y, SUB.board.main.z]) },
  'lure-drummer': { at: [9, 4.6, 8.4], ...toward([9, 4.6, 8.4], [7.4, 4.3, 5.9]), out: true, craft: course(0.22, 45), lures: [['drummer', 7.4, 4, 5.9, 4]], wait: 1500 },
  'lure-bitten': { at: [2, 3, 21], yaw: 0.1, pitch: 0, out: true, craft: course(0.22, 62), lures: [['drummer', 0, 3, 12, 14, true]], wait: 1500 },
  'lure-flare': { at: [-2, 3, 24], yaw: -0.1, pitch: -0.05, out: true, craft: course(0.22, 80), lures: [['flare', 5, 2, 9, 5]], jaws: [[3, 3, 12, 2.8, 'circling'], [8, 1, 10.5, -0.4, 'circling'], [5, 0, 13, 0.4, 'circling']], wait: 2500 },
  'lure-flare-window': { at: [2.3, 1.35, -2.3], yaw: 0, pitch: 0, craft: course(0.22, 80), lures: [['flare', 2.6, 1.0, -13, 5]], jaws: [[3, 2.6, -9, 2.5, 'circling'], [-0.6, 1.4, -10, 0.4, 'circling']], wait: 2500 },
  'pulse-outside': { at: [-4, 4, 15], ...toward([-4, 4, 15], [2, 1.5, 0]), out: true, craft: course(0.22, 80), sparks: 1, grid: { main: false }, wait: 1500 },
  'pulse-window': { at: [2.3, 1.35, -1.6], yaw: 0, pitch: 0, craft: course(0.22, 80), sparks: 1, wait: 1500 },
  'dry-loft-aft': { at: [6.9, 3.7, 0.3], yaw: WEST + 0.05, pitch: -0.12 },
  'dry-pump-engine': { at: [-3.95, -1.05, -1.3], yaw: -WEST - 0.6, pitch: -0.3, crew: [{ x: -3.75, y: LOW, z: 0, yaw: -WEST, buttons: BUTTON.use }], wet: { engine: 0.3 } },
  'dry-pump': { at: [0.4, 1.2, 0.5], yaw: WEST + 1.0, pitch: -0.12, crew: [{ x: -1.3, y: 0, z: 1.4, yaw: Math.PI, buttons: BUTTON.use }] },
  'down-ladder': { at: [1.9, 1.5, 0.35], yaw: WEST + 0.3, pitch: -0.75 },
  'on-ladder': { at: [2.6, 1.1, 1.3], yaw: WEST - 0.6, pitch: 0.05, crew: [{ x: 0.9, y: 1.0, z: 0, yaw: WEST, hold: { y: 1.0, x: 0.9, z: 0 } }, { x: 0.2, y: 0, z: 1.8, yaw: -1 }] },
  'own-ladder': { at: [0, 0, 0], yaw: WEST, pitch: 0.2, own: [0.9, 0.9, 0], me: { x: 0.9, y: 0.9, z: 0, ladder: 0 } },
  shut: { at: [1.9, 1.2, -0.6], yaw: -WEST - 0.2, pitch: -0.05, shut: [0] },
  drip: { at: [0.9, 1.1, 1.5], yaw: Math.PI - 0.3, pitch: -0.08, leaks: [{ panel: 4, along: 0.6, up: 0.6, size: 0.15 }] },
  rack: { at: [4.5, -1.25, 1.35], ...toward([4.5, -1.25, 1.35], [2.98, -1.6, 1.6]) },
  'rack-low': { at: [4.2, -1.3, 0.9], ...toward([4.2, -1.3, 0.9], [2.98, -1.65, 1.6]), rack: [3, 1, 1] },
  'own-rack': { at: [0, 0, 0], own: [3.8, LOW, 1.5], ...toward([3.8, LOW + 0.95, 1.5], [2.98, LOW + 1.0, 1.6]) },
  'rack-empty': { at: [0, 0, 0], own: [3.75, LOW, 1.5], ...toward([3.75, LOW + 0.95, 1.5], [2.98, LOW + 1.0, 1.7]), rack: [3, 0, 1] },
  'leak-iron': { at: [0.9, 1.1, 1.8], ...toward([0.9, 1.1, 1.8], [0.9, 1.1, 3.1]), leaks: [{ panel: 4, along: 0.35, up: 0.6, size: 0.5, iron: true }, { panel: 4, along: 0.85, up: 0.6, size: 0.5 }], wait: 1300 },
  'leak-fitted': { at: [0.9, 1.1, 1.8], ...toward([0.9, 1.1, 1.8], [0.9, 1.1, 3.1]), leaks: [{ panel: 4, along: 0.35, up: 0.6, size: 0.5, iron: true, fitted: true, fixed: 0.45 }, { panel: 4, along: 0.85, up: 0.6, size: 0.5, fitted: true }], wait: 1300 },
  'leak-rags': { at: [0.9, 1.1, 1.8], ...toward([0.9, 1.1, 1.8], [0.9, 1.1, 3.1]), leaks: [{ panel: 4, along: 0.35, up: 0.6, size: 0.5, iron: true, rags: 1 }, { panel: 4, along: 0.85, up: 0.6, size: 0.5, rags: 0.45 }], wait: 1000 },
  'leak-mended': { at: [0.9, 1.1, 1.8], ...toward([0.9, 1.1, 1.8], [0.9, 1.1, 3.1]), mended: [{ panel: 4, along: 0.35, up: 0.6, iron: true }, { panel: 4, along: 0.85, up: 0.6, iron: false }] },
  'own-leak-iron': { at: [0, 0, 0], own: [1.0, 0, 2.6], yaw: Math.PI, pitch: 0, leaks: [{ panel: 4, along: 0.6, up: 0.6, size: 0.45, iron: true }], wait: 900 },
  ...both('stuff', [2.4, 1.2, 1.7], [1.3, 0.8, 3.0], [doing(1.3, 0, 2.95, [1.3, 0.8, 4])], { leaks: [{ panel: 4, along: 0.8, up: 0.6, size: 0.4 }], wait: 1300 }),
  'do-plate': { at: [6.6, 1.2, 0.6], ...toward([6.6, 1.2, 0.6], [5.8, 0.6, -1.4]), carries: ['plate', 'coil'], crew: [{ x: 5.4, z: -0.9, yaw: -2.0 }, { x: 6.3, z: -1.7, yaw: 3.4 }] },
  'own-plate': { at: [0, 0, 0], own: [1.0, 0, 2.6], yaw: Math.PI, pitch: -0.1, mine: 'plate', leaks: [{ panel: 4, along: 0.6, up: 0.6, size: 0.45, iron: true }] },
  'own-plank': { at: [0, 0, 0], own: [1.0, 0, 2.6], yaw: Math.PI, pitch: -0.1, mine: 'plank', leaks: [{ panel: 4, along: 0.6, up: 0.6, size: 0.45, iron: true }] },
  'own-coil': { at: [0, 0, 0], own: [-3.1, TOP, -1.45], ...toward([-3.1, TOP + 0.95, -1.45], [-2.4, TOP + 1.05, -1.5]), mine: 'coil', boxes: { 1: { broken: true, sparks: 0, wired: false } }, wait: 1500 },
  'own-box': { at: [0, 0, 0], own: [-3.1, TOP, -1.45], ...toward([-3.1, TOP + 0.95, -1.45], [-2.4, TOP + 1.05, -1.5]), boxes: { 1: { broken: true, sparks: 0, wired: false } }, wait: 1500 },
  'box-burnt': { at: [-3.1, TOP + 1.15, -1.35], ...toward([-3.1, TOP + 1.15, -1.35], [-2.4, TOP + 1.05, -1.5]), boxes: { 1: { broken: true, sparks: 0, wired: false } }, wait: 1500 },
  'box-wired': { at: [-3.1, TOP + 1.15, -1.35], ...toward([-3.1, TOP + 1.15, -1.35], [-2.4, TOP + 1.05, -1.5]), boxes: { 1: { broken: true, sparks: 0, wired: true } }, wait: 1500 },
  ...both('wreck', [1.0, 1.35, 0.6], [2.2, 0.6, 2.2], [doing(1.75, 0, 2.2, [2.35, 0.72, 2.2])], { trip: { stowed: [0, 1, 6, 4, 18] }, wait: 1300 }),
  'pen-notice': { at: [0.9, 1.1, 2.0], ...toward([0.9, 1.1, 2.0], [2.2, 0.55, 2.2]), trip: { stowed: [0, 1, 18, 11] } },
  fittings: { at: [1.9, 1.5, 1.1], ...toward([1.9, 1.5, 1.1], [3.0, 0.3, 2.2]), trip: { stowed: [18, 19, 0] } },
  jets: {
    at: [2.6, 1.3, 0.3], yaw: 2.35, pitch: -0.12, wet: { hold: 0.1, lock: 0.5 }, wait: 1400,
    leaks: [{ panel: 4, along: 0.75, up: 0.6, size: 0.95 }, { panel: 4, along: 0.1, up: 0.4, size: 0.6, fixed: 0.45 }],
    crew: [{ x: 0.1, z: 2.95, yaw: 2.65, pitch: -0.1, buttons: BUTTON.use }, { x: -0.4, z: 0.9, yaw: -2.2 }],
  },
  'low-jets': {
    at: [1.9, -1.2, 0.4], yaw: WEST + 0.1, pitch: -0.12, wet: { lock: 0.35 }, wait: 1400,
    leaks: [{ panel: 9, along: 0.5, up: 0.5, size: 0.95 }, { panel: 8, along: 0.3, up: 0.8, size: 0.7 }], crew: [{ x: 0, y: -2.6, z: 1.55, yaw: 2.6, buttons: BUTTON.use }],
  },
  'high-jets': {
    at: [3.6, 3.6, 0.6], yaw: WEST - 0.1, pitch: -0.12, wet: { loft: 0.12, hold: 0.06 }, wait: 1400,
    leaks: [{ panel: 14, along: 0.5, up: 0.5, size: 0.95 }], crew: [{ x: 1.7, y: 2.5, z: -2.2, yaw: 0.6, buttons: BUTTON.use }],
  },
  'helm-jet': {
    at: [6.0, 1.3, 0.3], yaw: -WEST - 0.35, pitch: -0.12, wet: { helm: 0.12, stores: 0.4 },
    leaks: [{ panel: 1, along: 0.4, up: 0.5, size: 0.9 }], crew: [{ x: 8.6, z: 1.6, yaw: -2.2, buttons: BUTTON.use }],
  },
  // Water on its way from room to room: over a lip, through a grating, and through the drains by the suits.
  'flow-lip': { at: [6.6, 1.35, 1.3], yaw: WEST - 0.35, pitch: -0.3, wet: { hold: 0.45, helm: 0.1, lock: 9, stores: 9 }, wait: 700 },
  'flow-grating': { at: [5.6, 1.1, 0.9], yaw: WEST - 0.45, pitch: -0.45, wet: { hold: 0.1, lock: 9, stores: 9 }, wait: 700 },
  'flow-away': { at: [1.6, 1.35, 1.1], yaw: -WEST - 0.35, pitch: -0.3, wet: { hold: 0.5, helm: 0.05, lock: 9, stores: 9 }, wait: 700 },
  'flow-drain': { at: [0.2, -1.4, 0.9], yaw: WEST + 0.35, pitch: -0.3, wet: { engine: 1.2, lock: 0.06 }, wait: 900 },
  'flow-drain-engine': { at: [-3.9, -1.3, 0.8], yaw: -WEST + 0.4, pitch: -0.4, wet: { lock: 1.0, engine: 0.05 }, wait: 900 },
  // Names over heads: near and far, behind a shut hatch, through the decks, a diver from inside, and the crew from outside.
  'names-hold': { at: [3.4, 1.35, 1.0], yaw: WEST - 0.2, pitch: -0.05, crew: [{ x: 1.6, z: 0.4, yaw: -1.2 }, { x: -1.2, z: -0.9, yaw: -1.6 }] },
  'names-shut': { at: [5.6, 1.35, 0.2], yaw: WEST, pitch: -0.05, shut: [0], crew: [{ x: 1.6, z: 0.1, yaw: -1.2 }, { x: 4.9, z: -0.9, yaw: -1.6 }] },
  'names-decks': { at: [3.4, 1.35, 1.0], yaw: WEST - 0.2, pitch: -0.05, crew: [{ x: -5.5, y: LOW, z: 0.6, yaw: -1.2 }, { x: -0.5, y: 2.5, z: 0.6, yaw: -1.6 }] },
  'names-diver': { at: [5.6, 1.35, 0.2], yaw: WEST - 0.5, pitch: -0.05, craft: course(0.22, 45), crew: [{ x: -4, y: 0, z: -9, yaw: 0, out: true, hold: { suit: 0, lamp: true } }, { x: -30, y: -4, z: -22, yaw: 0, out: true, hold: { suit: 1, lamp: true } }], wait: 1500 },
  'names-outside': { at: [-2, 2, 16], yaw: -0.1, pitch: -0.05, out: true, craft: course(0.22, 45), crew: [{ x: 5.6, z: 0.1, yaw: 0 }, { x: -4, y: 0, z: 6, yaw: 0, out: true, hold: { suit: 0, lamp: true } }], wait: 1500 },
  // Divers through the windows: close, a little way off, far, deep, two by the glass nose, one carrying something, from a sub that leans, behind the ground, and behind a whale.
  'diver-near': { at: [2.3, 1.35, -2.55], yaw: 0, pitch: -0.05, craft: course(0.22, 45), crew: [{ x: 2.5, y: 0.7, z: -5.6, yaw: Math.PI - 0.5, out: true, hold: { suit: 0, lamp: true } }], wait: 1500 },
  'diver-middle': { at: [2.3, 1.35, -2.7], yaw: 0, pitch: -0.05, craft: course(0.22, 45), crew: [{ x: 1.4, y: 0.6, z: -10, yaw: WEST, out: true, hold: { suit: 0, lamp: true } }, { x: 4.4, y: 1.8, z: -12, yaw: -1, out: true, hold: { suit: 1, lamp: true, armed: true } }], wait: 1500 },
  'diver-far': { at: [2.3, 1.35, -2.7], yaw: 0, pitch: -0.05, craft: course(0.22, 45), crew: [{ x: 1, y: 1, z: -24, yaw: WEST, out: true, hold: { suit: 0, lamp: true } }, { x: 6, y: 3, z: -40, yaw: -1, out: true, hold: { suit: 1, lamp: true } }], wait: 1500 },
  'diver-shallow': { at: [2.3, 1.35, -2.6], yaw: 0, pitch: 0.05, craft: course(0.05, 14), crew: [{ x: 2.6, y: 1.0, z: -7, yaw: 2.4, out: true, hold: { suit: 0 } }], wait: 1500 },
  'diver-deep': { at: [8.2, 1.3, 0.3], yaw: -WEST, pitch: 0, craft: course(0.78, 178), crew: [{ x: 15.5, y: 0.8, z: -0.8, yaw: WEST - 0.4, out: true, hold: { suit: 0, lamp: true } }, { x: 19, y: 1.6, z: 2.2, yaw: 0.6, out: true, hold: { suit: 1, lamp: true } }], wait: 1500 },
  'diver-carry': { at: [2.3, 1.35, -2.6], yaw: 0, pitch: -0.05, craft: OVER, carry: [[0, [0]]], crew: [{ x: 1.9, y: 1.05, z: -6.6, yaw: Math.PI + 0.9, out: true, hold: { suit: 0 } }], wait: 1500 },
  'diver-lean': { at: [2.3, 1.35, -2.3], yaw: 0, pitch: -0.05, craft: course(0.22, 45), slope: { x: 0.1, z: 0.12 }, crew: [{ x: 2.5, y: 0.9, z: -7, yaw: Math.PI, out: true, hold: { suit: 0, lamp: true } }], wait: 2500 },
  // Its name shows and it does not, being behind the ground.
  'diver-rock': { at: [2.3, 1.55, -2.7], yaw: 0, pitch: -0.3, craft: { x: 200, y: groundAt(200, -50) + 6, z: -50, heading: 0 }, crew: [{ x: 2.3, y: groundAt(202.3, -80) - groundAt(200, -50) - 7.5, z: -30, yaw: WEST, out: true, hold: { suit: 0, lamp: true } }], wait: 1500 },
  'diver-whale': { at: [2.3, 1.35, -2.7], yaw: 0, pitch: -0.05, craft: course(0.22, 45), wild: [['whale', 1, 1, -9, 0.1]], crew: [{ x: 0.5, y: 1.0, z: -14, yaw: WEST, out: true, hold: { suit: 0, lamp: true } }, { x: 3.4, y: 0.9, z: -5.4, yaw: 2.6, out: true, hold: { suit: 1, lamp: true } }], wait: 1500 },
  'names-dock': { at: [0, 0, 0], yaw: 0, pitch: 0.02, own: [200, 0, 2.6], trip: { phase: 'dock', job: 0 }, crew: [{ x: 199, y: 0, z: 0, yaw: Math.PI }, { x: 201, y: 0, z: -1, yaw: Math.PI }] },
  falls: { at: [2.9, 1.35, 1.2], yaw: WEST - 0.5, pitch: -0.05, wet: { loft: 0.35, hold: 0.25, lock: 0.7 }, wait: 1500 },
  'falls-below': { at: [2.2, -1.2, -1.7], yaw: WEST + 0.75, pitch: 0.05, wet: { hold: 0.3, lock: 0.5 }, wait: 1500, crew: [{ x: -0.4, y: -2.6, z: 0.9, yaw: -0.9 }] },
  'falls-trickle': { at: [2.2, -1.2, -1.7], yaw: WEST + 0.75, pitch: 0.05, wet: { hold: 0.05, lock: 0.1 }, wait: 1500 },
  pouring: { at: [0.9, 1.35, 1.6], yaw: -WEST + 0.3, pitch: -0.22, wet: { helm: 1.0, hold: 0.1, stores: 9, lock: 1.2 } },
  flooded: { at: [3.4, 1.75, 0.9], yaw: WEST - 0.15, pitch: -0.16, wet: { helm: 1.15, hold: 1.15, lock: 9, stores: 9, engine: 3.7 }, wait: 3500, crew: [{ x: -0.5, y: 0.2, z: -1.2, yaw: -1.4 }, { x: 0.2, y: 0.2, z: 1.7, yaw: -1 }] },
  'flooded-low': { at: [1.9, -0.75, -1.0], yaw: WEST - 0.3, pitch: -0.2, wet: { lock: 1.3, stores: 1.2, engine: 1 }, wait: 3000 },
  'flooded-engine': { at: [-2.9, 1.15, -1.5], yaw: WEST + 0.35, pitch: -0.36, wet: { engine: 1.5 }, wait: 3000, crew: [{ x: -7.4, y: -1.8, z: 1.4, yaw: -1.2 }] },
  'flooded-helm': { at: [4.9, 1.75, 1.0], yaw: -1.35, pitch: -0.14, wet: { helm: 0.9, hold: 0.9, stores: 9, lock: 9 }, wait: 2500 },
  floored: {
    at: [2.4, 1.1, 0.4], yaw: 2.1, pitch: -0.25, wait: 1100, leaks: [{ panel: 4, along: 0.6, up: 0.5, size: 0.95 }],
    // Held down, because taking the picture is slower than getting up.
    crew: [{ x: 0.7, z: 1.9, yaw: 0.4, down: true }],
  },
  // Through the player's own eyes.
  'own-hammer': { at: [0, 0, 0], yaw: Math.PI, pitch: -0.12, own: [1.3, 0, 3.2], wait: 1500, leaks: [{ panel: 4, along: 0.8, up: 0.6, size: 0.4, fitted: true }] },
  'own-hatch': { at: [0, 0, 0], yaw: -WEST, pitch: -0.05, own: [2.7, 0, 0], shut: [0] },
  // Air, death and coming back.
  barrel: { at: [2.6, 3.7, 0.6], yaw: -0.45, pitch: -0.2 },
  gauge: { at: [-0.4, 1.35, 0.8], yaw: WEST + 0.4, pitch: 0.08, world: { air: 0.62 } },
  climbing: { at: [2.7, 3.6, 0.5], yaw: -0.4, pitch: -0.05, crew: [{ x: 3.6, y: 2.75, z: -1.5, yaw: 3.0, hold: { climbing: 26, y: 2.9 } }] },
  drowning: { at: [3.4, 1.7, 0.6], yaw: WEST - 0.05, pitch: 0.05, wet: { helm: 9, hold: 9, lock: 9, stores: 9, engine: 9 }, wait: 2500, crew: [{ x: 1.7, y: 0.6, z: 1.1, yaw: -1.4, hold: { breath: 0.2 } }, { x: 1.4, y: 0.9, z: -0.5, yaw: -0.6, hold: { dead: 'drowned', back: 12, down: 60 } }] },
  choking: { at: [2.9, 1.15, 0.7], yaw: WEST, pitch: -0.12, world: { air: 0 }, wait: 1800, crew: [{ x: 1.6, z: 0.95, yaw: -1.4, hold: { breath: 0.3 } }, { x: 1.2, z: -1.1, yaw: -0.6, hold: { dead: 'choked', back: 12, down: 60 } }] },
  'thin-air': { at: [6.1, 1.3, 1.15], yaw: -1.35, pitch: -0.02, world: { air: 0.08 }, wait: 1500 },
  peep: { at: [0, 0, 0], yaw: Math.PI, pitch: 0, own: [1, 0, 1], world: { air: 0.35 }, me: { dead: 'drowned', back: 9, down: 60 }, wait: 1500, leaks: [{ panel: 15, along: 0.7, up: 0.5, size: 0.9 }], crew: [{ x: 3.3, y: 2.5, z: 2.0, yaw: 2.9, pitch: -0.1, buttons: BUTTON.use }] },
  lost: {
    at: [0, 0, 0], yaw: 0, pitch: 0, own: [5, 0.5, 0], wet: { helm: 1.2, hold: 1.2, stores: 9, lock: 9 }, me: { dead: 'drowned', back: 9, down: 60 }, wait: 1500,
    // Never so long ago that the sub dives again by itself.
    world: { lostAt: Infinity, loss: { seconds: 734, mended: 9, woken: 2, ready: [], sunk: 213, ashore: false, worst: { room: 2, tonnes: 148, seconds: 192, mended: false, by: 'wear' }, deaths: [{ look: 1, cause: 'drowned', room: 2, at: 610 }, { look: 2, cause: 'drowned', room: 3, at: 702 }, { look: 0, cause: 'drowned', room: 1, at: 734 }] } },
  },
  // Under way.
  pilot: { at: [0, 0, 0], yaw: -WEST, pitch: 0.12, own: [7.9, 0, 0], me: { post: 0, task: 'station' }, craft: { x: 64, y: -36, z: 0, heading: -0.45, throttle: 0.6, wheel: -0.3, ballast: -0.3 } },
  'pilot-deep': { at: [7.9, 1.15, 0], yaw: -WEST, pitch: 0.1, craft: { x: 418, y: -178, z: 160, heading: 0.9, throttle: 0.5, ballast: 0.4, strain: 0.7 } },
  // The glass nose: looking down and out of one cheek from the wheel, standing right up in it, and from the water ahead and abeam.
  'pilot-cheek': { at: [0, 0, 0], yaw: -WEST - 0.7, pitch: -0.12, own: [7.9, 0, 0], me: { post: 0, task: 'station' }, craft: { x: 64, y: -36, z: 0, heading: -0.45, throttle: 0.6 }, wait: 2500 },
  'pilot-glance': { at: [0, 0, 0], yaw: -WEST + 0.4, pitch: -0.05, own: [7.9, 0, 0], me: { post: 0, task: 'station' }, craft: { x: 64, y: -36, z: 0, heading: -0.45, throttle: 0.6 }, wait: 2500 },
  'nose-in': { at: [10.1, 1.0, 0], yaw: -WEST - 0.5, pitch: -0.1, craft: { x: 64, y: -36, z: 0, heading: -0.45 }, wait: 1500 },
  'nose-ahead': { at: [19, 1.6, 3.5], ...toward([19, 1.6, 3.5], [10.5, 1.1, 0]), out: true, craft: course(0.22, 45), wait: 1500 },
  'nose-beside': { at: [14, 1.8, 6.5], ...toward([14, 1.8, 6.5], [9.8, 1.1, 0]), out: true, craft: course(0.05, 20), wait: 1500 },
  levers: { at: [7.4, 1.5, 1.1], yaw: -WEST + 0.62, pitch: -0.3, craft: { throttle: 0.8, ballast: -0.7, wheel: 0.5 } },
  sonar: { at: [-5.6, 3.65, 0], yaw: WEST, pitch: 0.05, ping: true, wait: 3400, craft: { x: 70, y: -36, z: 0, heading: -0.4 } },
  'own-sonar': { at: [0, 0, 0], yaw: WEST, pitch: 0.05, own: [-5.62, 2.5, 0], me: { post: 1, task: 'station' }, ping: true, wait: 3000, craft: { x: 95, y: -38, z: -14, heading: -0.4 } },
  engineer: { at: [0, 0, 0], yaw: WEST, pitch: -0.02, own: [-3.95, LOW, 0.86], me: { post: 2, task: 'station' }, ping: true, wait: 2500, craft: { x: 70, y: -36, z: 0, throttle: 0.7, ballast: -0.6, fire: 0.7 } },
  firebox: { at: [0, 0, 0], yaw: WEST, pitch: -0.3, own: [-3.3, LOW, -1.15], me: { post: -1 }, craft: { fire: 0.6 } },
  'fire-roaring': { at: [-2.8, -1.5, 0.3], yaw: WEST - 0.45, pitch: -0.2, craft: { fire: 1, throttle: 1 } },
  'fire-out': { at: [-2.8, -1.5, 0.3], yaw: WEST - 0.45, pitch: -0.2, craft: { fire: 0 } },
  binnacle: { at: [0, 0, 0], yaw: -WEST + 0.75, pitch: -0.25, own: [7.9, 0, 0], me: { post: 0, task: 'station' }, craft: { x: 64, y: -36, z: 0, heading: -0.45, throttle: 0.6 } },
  chart: { at: [0, 0, 0], yaw: WEST - 1.0, pitch: 0.03, own: [-5.62, 2.5, 0], me: { post: 1, task: 'station' }, ping: true, wait: 3400, craft: { x: 95, y: -38, z: -14, heading: -0.4 } },
  'sonar-compass': { at: [0, 0, 0], yaw: WEST + 0.8, pitch: 0.0, own: [-5.62, 2.5, 0], me: { post: 1, task: 'station' }, craft: { x: 95, y: -38, z: -14, heading: 0.9 } },
  'own-breath': { at: [0, 0, 0], yaw: WEST, pitch: 0.05, own: [1.5, 0, 0.6], wet: { helm: 1.9, hold: 1.9, lock: 9, stores: 9, engine: 4.4 }, me: { post: -1, breath: 0.55 }, wait: 1500 },
  flywheel: { at: [-3.4, -1.5, -1.0], yaw: WEST + 0.35, pitch: -0.2, craft: { turns: 0.1 } },
  'own-keg': { at: [0, 0, 0], yaw: -WEST, pitch: -0.05, own: [5.2, 0, 0.6], me: { post: -1 }, holds: [9, -1], wait: 1500 },
  'own-crate': { at: [0, 0, 0], yaw: WEST, pitch: -0.05, own: [3.0, 0, 0.6], me: { post: -1 }, holds: [16, -1], wait: 1500 },
  carrying: { at: [6.6, 1.2, 0.6], yaw: 0.6, pitch: -0.2, holds: [3, 0], crew: [{ x: 5.4, z: -0.9, yaw: 2.4 }, { x: 6.3, z: -2.0, yaw: 2.9 }] },
  junk: { at: [5.0, 1.5, 0.2], yaw: 2.6, pitch: -0.4 },
  'junk-store': { at: [3.3, -1.3, 0.4], yaw: -WEST - 0.1, pitch: -0.35 },
  'junk-loft': { at: [2.0, 3.7, 0.2], yaw: -WEST - 0.2, pitch: -0.35 },
  adrift: { at: [4.6, 1.7, 0.9], yaw: -WEST + 0.1, pitch: -0.25, wait: 5000, wet: { helm: 0.7, hold: 0.7, stores: 9, lock: 9 }, slope: { x: 0.05, z: 0.03 } },
  'wild-ray': { at: [10.1, 1.75, 0], yaw: -WEST, pitch: -0.12, craft: { x: 20, y: -40, z: 0 }, wild: [['ray', 18, 1.5, -2.5, 1.0]], wait: 1500 },
  'wild-squid': { at: [10.1, 1.75, 0], yaw: -WEST, pitch: -0.12, craft: { x: 316, y: -112, z: 60 }, wild: [['squid', 19, 0.5, -1, 2.5]], wait: 1500 },
  'wild-angler': { at: [10.1, 1.75, 0], yaw: -WEST, pitch: -0.12, craft: { x: 430, y: -178, z: 160 }, wild: [['angler', 19, 0.5, 1.5, 3.6]], wait: 1500 },
  'wild-whale': { at: [10.1, 1.75, 0], yaw: -WEST, pitch: -0.12, craft: { x: 20, y: -40, z: 0 }, wild: [['whale', 23, 1.5, 0, 1.5]], wait: 1500 },
  'wild-window': { at: [2.3, 1.35, -2.9], yaw: 0, pitch: -0.05, craft: { x: 200, y: -45, z: -50 }, wild: [['eel', 2, 0.5, -9, 0.1]], wait: 1500 },
  'wild-sonar': { at: [-5.7, 3.65, 0], yaw: WEST, pitch: 0.05, ping: true, wait: 2600, craft: { x: 70, y: -40, z: 0, heading: -0.2, running: false }, wild: [['whale', 38, 0, -22, 1], ['ray', 12, 0, 20, 2]] },
  helm: { at: [4.6, 1.5, 0.9], yaw: -WEST + 0.1, pitch: -0.15 },
  // The power board, its boxes, and what comes of neglecting them.
  board: { at: [-3.75, 1.25, -1.72], yaw: -WEST, pitch: -0.12, craft: { fire: 0.7, throttle: 0.5 } },
  'board-tripped': { at: [-3.85, 1.35, -1.0], yaw: -WEST + 0.35, pitch: -0.15, grid: { main: false, charge: 0.03, on: [true, true, false, true] }, boxes: { 1: { broken: true } }, wait: 1500 },
  'own-main': { at: [0, 0, 0], yaw: -WEST, pitch: -0.5, own: [-3.2, 0, -2.3], use: true, grid: { main: false, charge: 0.6 }, wait: 800 },
  'gallery-board': { at: [-8.0, -0.6, 1.5], yaw: -WEST - 0.3, pitch: 0.12, crew: [{ x: -3.2, y: 0, z: -1.5, yaw: -WEST }] },
  'box-lamps': { at: [6.0, 1.2, -0.9], yaw: WEST - 0.45, pitch: -0.02 },
  'box-sonar': { at: [-4.0, 3.6, -0.6], yaw: -WEST + 0.35, pitch: -0.02, boxes: { 1: { damp: 0.7 } } },
  'box-scrubber': { at: [4.6, -1.4, -0.7], yaw: WEST - 0.35, pitch: 0.0 },
  'box-pump': { at: [0.9, -1.4, -1.0], yaw: -WEST + 0.4, pitch: 0.0 },
  'board-notice': { at: [-3.9, 1.35, 0.9], yaw: -WEST - 0.35, pitch: 0 },
  'own-board': { at: [0, 0, 0], yaw: -WEST, pitch: -0.05, own: [-3.45, 0, -1.7] },
  motor: { at: [-0.4, 1.2, 0.8], yaw: Math.PI - 0.55, pitch: -0.3, grid: { on: [true, false, true, true] } },
  zap: { at: [5.8, 1.2, -0.4], yaw: WEST - 0.6, pitch: -0.05, boxes: { 0: { broken: true, sparks: 2 } }, grid: { main: false }, wait: 1200 },
  'dark-hold': { at: [3.3, 1.3, 1.1], yaw: WEST - 0.25, pitch: -0.08, grid: { main: false, charge: 0 }, crew: [{ x: -0.9, z: -1.4, yaw: -1.2 }, { x: 0.2, z: 1.7, yaw: -1 }], wait: 1500 },
  'dark-engine': { at: [-2.9, 1.15, -1.5], yaw: WEST + 0.35, pitch: -0.32, grid: { main: false, charge: 0 }, wait: 1500 },
  'dark-sonar': { at: [-5.6, 3.65, 0], yaw: WEST, pitch: 0.05, grid: { on: [true, false, true, false] }, wait: 1500 },
  'fire-none': { at: [3.4, 1.0, 1.0], yaw: WEST - 0.2, pitch: -0.05, crew: [{ x: 1.5, z: 1.4, yaw: 1.2 }], wait: 2200 },
  'fire-small': { at: [2.6, 1.2, 0.8], yaw: WEST - 0.2, pitch: -0.25, fires: [[0.0, 0.01, -0.6, 0.25]], smoke: { hold: 0.05 }, wait: 1800 },
  'fire-hold': { at: [3.4, 1.0, 1.0], yaw: WEST - 0.2, pitch: -0.05, fires: [[0.0, 0.01, -1.0, 1], [-1.0, 0.01, 0.2, 0.7], [0.9, 0.01, -2.0, 0.5]], smoke: { hold: 0.35 }, crew: [{ x: 1.5, z: 1.4, yaw: 1.2 }], wait: 2200 },
  'fire-beaten': { at: [6.2, 1.1, 1.0], yaw: WEST - 0.75, pitch: -0.12, fires: [[4.9, 0.01, -1.2, 0.7]], smoke: { helm: 0.12 }, crew: [{ x: 5.9, z: -0.9, yaw: 1.25, pitch: -0.5, buttons: BUTTON.use }, { x: 4.9, z: 0.0, yaw: 0, pitch: -0.5, buttons: BUTTON.use }], wait: 1600 },
  'own-blaze': { at: [0, 0, 0], yaw: 0, pitch: -0.45, own: [5.2, 0, 0.3], use: true, fires: [[5.2, 0.01, -1.0, 0.6]], smoke: { helm: 0.1 }, wait: 1500 },
  // Just after one is put out.
  steam: { at: [6.2, 1.1, 1.0], yaw: WEST - 0.75, pitch: -0.12, wait: 350 },
  smoky: { at: [3.4, 0.75, 1.0], yaw: WEST - 0.2, pitch: 0.05, smoke: { hold: 0.45 }, fires: [[-0.6, 0.01, -1.4, 0.6]], crew: [{ x: 0.6, z: 0.6, yaw: -1.2 }], wait: 2500 },
  'smoky-in': { at: [3.4, 1.5, 1.0], yaw: WEST - 0.2, pitch: -0.1, smoke: { hold: 0.55 }, fires: [[-0.6, 0.01, -1.4, 0.6]], crew: [{ x: 1.4, z: 0.6, yaw: -1.2 }], wait: 2500 },
  'smoky-door': { at: [7.4, 1.2, 0.5], yaw: WEST - 0.05, pitch: 0.0, smoke: { hold: 0.55, helm: 0.12 }, fires: [[1.4, 0.01, 0.2, 0.9]], wait: 2500 },
  'smoky-dark': { at: [3.4, 0.85, 1.0], yaw: WEST - 0.2, pitch: 0.0, smoke: { hold: 0.4 }, fires: [[-0.3, 0.01, -1.2, 0.8]], grid: { main: false, charge: 0 }, crew: [{ x: 1.2, z: 0.9, yaw: -1.2 }], wait: 2500 },
  'lean-bow': { at: [4.6, 1.3, 0.9], yaw: -WEST + 0.1, pitch: -0.1, wait: 2500, wet: { helm: 0.45, hold: 0.1 }, slope: { x: 0.15, z: 0.06 }, craft: { x: 64, y: -36, z: 0, heading: -0.45 } },
  'lean-hold': { at: [3.3, 1.3, 1.1], yaw: WEST - 0.25, pitch: -0.08, wait: 2500, wet: { hold: 0.3, lock: 1.2, engine: 1.8 }, slope: { x: -0.14, z: -0.1 }, crew: [{ x: 0.6, z: -0.6, yaw: -1.2 }, { x: 0.9, z: 1.5, yaw: -1.4 }] },
  'lean-engine': { at: [-2.9, 1.15, -1.5], yaw: WEST + 0.35, pitch: -0.36, wet: { engine: 1.2 }, slope: { x: -0.15, z: 0.1 }, wait: 3000 },
  'lean-under': { at: [3.0, 0.5, 0.9], yaw: WEST - 0.1, pitch: 0.12, wet: { helm: 1.9, hold: 1.5, lock: 9, stores: 9, engine: 4.4 }, slope: { x: 0.12, z: 0.08 }, wait: 3000 },
  leaning: { at: [3.3, 1.3, 1.1], yaw: WEST - 0.25, pitch: -0.08, wait: 2500, wet: { hold: 0.6, helm: 0.5, lock: 9, stores: 9 }, craft: { turning: 0.13, vy: 1.4 } },
  // The thing that listens. The sub points along +X here, so its places are easy to work out.
  'hunter-window': { at: [2.3, 1.3, -2.7], yaw: 0, pitch: -0.05, craft: { x: 20, y: -26, z: 0 }, hunter: { x: 27, y: -26, z: -9.6, heading: 0, mood: 'hunting', act: 'pass' }, wait: 3000 },
  'hunter-bow': { at: [7.9, 1.15, 0], yaw: -WEST, pitch: 0.1, craft: { x: 20, y: -26, z: 0 }, hunter: { x: 40, y: -25, z: -7, heading: -1.5, mood: 'curious', act: 'circle' }, wait: 3000 },
  'hunter-deep': { at: [7.9, 1.15, 0], yaw: -WEST, pitch: 0.1, craft: { x: 460, y: -172, z: 156, heading: -0.1 }, hunter: { x: 477, y: -171, z: 149, heading: -1.6, mood: 'hunting', act: 'circle' }, wait: 3000 },
  'hunter-fear': { at: [3.3, 1.3, 1.1], yaw: WEST - 0.25, pitch: -0.08, craft: { x: 20, y: -26, z: 0 }, hunter: { x: 27, y: -26, z: 10, heading: 0, mood: 'hunting', act: 'pass' }, wait: 3500, crew: [{ x: 0.6, z: -0.6, yaw: -1.2 }, { x: 0.9, z: 1.5, yaw: -1.4 }] },
  'hunter-sonar': { at: [-5.7, 3.65, 0], yaw: WEST, pitch: 0.05, ping: true, wait: 2600, craft: { x: 70, y: -30, z: 0, heading: -0.2, running: false }, hunter: { x: 105, y: -30, z: -12, heading: 2, mood: 'hunting', act: 'circle' } },
  // Out of the sub: three depths, through the helmet and from beside.
  'sump-street': inside(SUMP, [-25, 0.8, 3.2], [4, 0, 3]),
  'sump-lit': inside(SUMP, [-25, 0.8, 3.2], [4, 0, 3], { chores: [0, 1, 2, 3] }),
  'sump-lit-dark': inside(SUMP, [-13, 1.5, 4], [10, 0, 3], { chores: [0, 1, 2], me: { ...swimmer, lamp: false }, jaws: [[9, -15, 4, 2, 'circling'], [12, -14, -3, 1, 'darting'], [6, -13.5, -5, 3, 'circling']] }),
  'sump-organ': inside(SUMP, [-3.6, 2.4, 1.2], [0, 0, 1.2]),
  'sump-lantern': inside(SUMP, [-19.4, 3.2, 1.9], [-20, 5, 2.9], { chores: [0] }),
  'sump-chapel': inside(SUMP, [13, 13, 8], [23, 0, 3.5]),
  'sump-nephew': inside(SUMP, [29.8, 1.6, 0.5], [29.4, -0.6, 0.35]),
  'sump-bell': inside(SUMP, [16.8, 8.2, 0.9], [18.6, 5.6, 0.6]),
  'sump-house': inside(SUMP, [-15.2, -5.4, 1.2], [-16.4, -10.6, 0.7]),
  'sump-above': inside(SUMP, [-14, 22, 21], [4, 0, 0], { sub: [2, 0, 21] }),
  'kettles-works': inside(KETTLES, [-12, 5, 3.4], [0, -4, 3.2]),
  'kettles-blast': inside(KETTLES, [-7, 14, 2.5], [-15, 7, 5], { clock: blowing(0, 2.2) }),
  'kettles-great': inside(KETTLES, [14, 7, 3], [28, 1, 7], { clock: blowing(4, 2.4) }),
  'kettles-valve': inside(KETTLES, [-10.6, 4.4, 0.9], [-12.9, 5.9, 1.1], { chores: [4] }),
  'kettles-turning': inside(KETTLES, [-10.1, 6.9, 1.1], [-12.7, 5.7, 0.9], { crew: [{ x: 0, z: 0, yaw: 0 }] }),
  'kettles-mate': inside(KETTLES, [-10.2, 7.8, 2.2], [-12.6, 5.9, 0.7], { crew: [{ ...hung(KETTLES, [-11.9, 5.4, 0.55]), yaw: Math.atan2(...((a, b) => [a.x - b.x, a.z - b.z] as const)(from(KETTLES, -11.9, 5.4), from(KETTLES, -12.9, 5.9))), pitch: -0.2, out: true, buttons: BUTTON.use, hold: { suit: 1, lamp: true } }] }),
  'kettles-heart': inside(KETTLES, [23, 3.4, 1.1], [25.6, 1.2, 0.5]),
  'kettles-hammer': inside(KETTLES, [8, 8, 2.4], [2, 3, 3]),
  'kettles-pearl': inside(KETTLES, [-18.4, 9.6, 0.9], [-17.2, 8.6, 0.2]),
  'kettles-above': inside(KETTLES, [6, 26, 24], [2, -2, 0], { sub: [2, 0, 24] }),
  'window-sump': { at: [9.2, 1.45, 0], yaw: -WEST, pitch: -0.05, wait: 1500, trip: { job: 4, chores: CHORES.map(() => 1) }, craft: { ...from(SUMP, -44, 1, 6), heading: SUMP.turn, running: false } },
  'window-kettles': { at: [9.2, 1.45, 0], yaw: -WEST, pitch: -0.05, wait: 1500, trip: { job: 7 }, craft: { ...from(KETTLES, -33, 4, 7), heading: KETTLES.turn, running: false, clock: blowing(0, 2) } },
  'window-kettles-side': { at: [2.3, 1.35, -2.4], yaw: 0, pitch: -0.05, wait: 1500, trip: { job: 7 }, craft: { x: KETTLES.x + 8, y: KETTLES.floor + 9, z: KETTLES.z + 32, heading: 0, running: false, clock: 12 } },
  'chart-sump': { at: [0, 0, 0], yaw: WEST - 1.0, pitch: 0.03, own: [-5.62, 2.5, 0], me: { post: 1, task: 'station' }, ping: true, wait: 3000, trip: { job: 3 }, craft: { x: 180, y: -80, z: -160, heading: -0.7, running: false } },
  'chart-kettles': { at: [0, 0, 0], yaw: WEST - 1.0, pitch: 0.03, own: [-5.62, 2.5, 0], me: { post: 1, task: 'station' }, ping: true, wait: 3000, trip: { job: 6 }, craft: { x: 250, y: -80, z: 178, heading: 0.6, running: false } },
  'chart-wreck': { at: [0, 0, 0], yaw: WEST - 1.0, pitch: 0.03, own: [-5.62, 2.5, 0], me: { post: 1, task: 'station' }, ping: true, wait: 3000, trip: { job: 1 }, craft: { x: 250, y: -110, z: 10, heading: 0.1, running: false } },
  'sea-shallow': { at: [0, 0, 0], yaw: -0.9, pitch: 0.05, out: true, own: [-7, -4.5, 9], me: swimmer, craft: course(0.02, 13), wait: 1300, crew: [{ x: -4.2, y: -3.6, z: 5.6, yaw: -1.9, out: true, hold: { suit: 1, lamp: true } }] },
  'sea-middle': { at: [0, 0, 0], yaw: -0.8, pitch: -0.05, out: true, own: [-9, -3.4, 9], me: swimmer, craft: course(0.22, 62), wait: 1300, crew: [{ x: -5.6, y: -3.0, z: 5.4, yaw: -1.4, out: true, hold: { suit: 1, lamp: true } }] },
  'sea-deep': { at: [0, 0, 0], yaw: -0.8, pitch: 0.0, out: true, own: [-9, -3.4, 9], me: swimmer, craft: course(0.78, 178), wait: 1300, crew: [{ x: -5.6, y: -3.0, z: 5.4, yaw: -1.4, out: true, hold: { suit: 1, lamp: true } }] },
  'sea-away': { at: [0, 0, 0], yaw: 2.3, pitch: -0.15, out: true, own: [-4, -5, 7], me: swimmer, craft: course(0.22, 62), wait: 1300 },
  'sea-up': { at: [0, 0, 0], yaw: 2.3, pitch: 0.7, out: true, own: [-4, -5, 7], me: swimmer, craft: course(0.02, 13), wait: 1300 },
  'sea-away-deep': { at: [0, 0, 0], yaw: 2.6, pitch: -0.2, out: true, own: [-4, -5, 7], me: swimmer, craft: course(0.78, 178), wait: 1300 },
  'sea-side': { at: [2, 0.5, 15], yaw: 0, pitch: 0, out: true, craft: course(0.02, 13), wait: 1300 },
  'sea-side-deep': { at: [2, 0.5, 15], yaw: 0.1, pitch: 0, out: true, craft: course(0.6, 132), wait: 1300 },
  'sea-bow': { at: [17, 2.5, 7], yaw: 0.95, pitch: -0.12, out: true, craft: course(0.22, 62), wait: 1300 },
  'sea-face-on': { at: [17.5, 1.2, 5], yaw: 1.15, pitch: 0.02, out: true, craft: course(0.02, 13), wait: 1300 },
  'sea-deck': { at: [7.5, 8.5, 7], yaw: 0.85, pitch: -0.3, out: true, craft: course(0.02, 13), wait: 1300 },
  'sea-flank': { at: [-3, 0.6, 9.5], yaw: 0.1, pitch: 0.0, out: true, craft: course(0.02, 13), wait: 1300 },
  'sea-stern': { at: [-19, 2.5, 7], yaw: -0.95, pitch: -0.08, out: true, craft: course(0.22, 62), wait: 1300 },
  'sea-hatch': { at: [-3.4, -5.6, 2.2], yaw: -0.85, pitch: 0.42, out: true, craft: course(0.22, 62), wait: 1300, crew: [{ x: -0.2, y: -6.0, z: -0.9, yaw: 1.2, pitch: 0.3, out: true, hold: { suit: 1, lamp: true } }] },
  'sea-goblin': { at: [-3.7, -4.6, 7.6], yaw: 0.35, pitch: -0.05, out: true, craft: course(0.22, 62), wait: 1300, crew: [{ x: -4.4, y: -5.6, z: 5.6, yaw: 2.7, out: true, hold: { suit: 1, lamp: true } }] },
  'sea-far': { at: [0, 0, 0], yaw: -0.5, pitch: 0.02, out: true, own: [-13, -5, 25], me: swimmer, craft: course(0.6, 132), wait: 1300 },
  'sea-hunter': { at: [0, 0, 0], yaw: 2.6, pitch: 0.05, out: true, own: [-6, -3, 8], me: swimmer, craft: { x: 20, y: -36, z: 0, heading: 0 }, hunter: { x: 6, y: -38, z: 22, heading: -0.6, mood: 'stalking', act: 'stalk' }, wait: 1300 },
  'sea-lunge': { at: [0, 0, 0], yaw: 2.6, pitch: 0.0, out: true, own: [-6, -3, 8], me: swimmer, craft: { x: 20, y: -36, z: 0, heading: 0 }, hunter: { x: 9.6, y: -39.6, z: 17.5, heading: -1.0, mood: 'stalking', act: 'lunge' }, wait: 1300 },
  'sea-beside': { at: [-6, -2, 8], yaw: 2.6, pitch: 0.0, out: true, craft: { x: 20, y: -30, z: 0, heading: 0 }, hunter: { x: 12, y: -32, z: 20, heading: 0.2, mood: 'stalking', act: 'stalk' }, wait: 1300 },
  'sea-jelly': beside(45),
  'sea-jelly-deep': beside(170),
  // The open sea floor, and what lives there. North is -z, which is yaw 0.
  'sea-forest': afield(20, -20, 7, 0.6, 0.2),
  'sea-forest-floor': afield(-14, 14, 2.5, 2.2, 0.05),
  'sea-plain': afield(120, -70, 9, -1.2, -0.15),
  'sea-rift': afield(28, 24, 5, -2.0, -0.6),
  'sea-stacks': afield(478, 128, 8, Math.PI, 0.1),
  'sea-bones': afield(62, 33, 3.4, 0.15, -0.15),
  'sea-bones-deep': afield(452, 117, 3.6, Math.PI + 0.1, -0.12),
  'sea-vent': afield(VOICES[1]!.x, VOICES[1]!.z + 14, 3, 0, 0.12),
  'sea-vent-deep': afield(VOICES[3]!.x - 10, VOICES[3]!.z - 6, 3.4, -2.1, 0.0),
  'sea-eels': afield(589, 105, 1.3, 0, -0.08),
  'sea-eels-shy': afield(589, 96, 0.9, 0, -0.1),
  'sea-reef': afield(140, 0, 2.2, 2.4, -0.05),
  'trench-floor': afield(600, 168, 2, 0.4, 0.1),
  'trench-wall': afield(600, 152, 5, 0, -0.05),
  'sea-floor-deep': afield(420, 150, 2.4, 0.8, -0.25),
  'sea-whale': afield(30, 0, 24, 0, 0.05, [['whale', 44, 2, -15, 0.35]]),
  'sea-ray': afield(30, 0, 22, 0, 0.1, [['ray', 42, 2.5, -8, 0.5]]),
  'sea-eel': afield(200, -50, 16, 0, 0, [['eel', 41, 0.5, -7, 0.3]]),
  'sea-squid': afield(330, 60, 18, 0, 0, [['squid', 42.5, 0.8, -8, 2.6]]),
  'sea-angler': afield(430, 160, 9, 0, 0, [['angler', 41, 0.6, -5, 2.2]]),
  'sea-face': { at: [-3.6, -4.75, 6.7], yaw: 0.75, pitch: 0.0, out: true, craft: course(0.22, 62), wait: 1300, crew: [{ x: -4.4, y: -5.6, z: 5.7, yaw: 2.5 + Math.PI / 2 - 1.2, out: true, hold: { suit: 1, lamp: true } }] },
  // What takes hold of the hull, what comes with it, and what to do about it.
  'octopus-inside': { at: [2.3, 1.35, -2.3], yaw: 0, pitch: 0, clinging: [[2, 0]], wait: 2500 },
  'octopus-hull': { at: [-1.2, 1.9, 7.6], yaw: 0.75, pitch: -0.12, out: true, craft: course(0.22, 62), clinging: [[3, 0]], wait: 2500 },
  'octopus-close': { at: [-3.4, 1.9, 6.9], yaw: 0.45, pitch: -0.15, out: true, craft: course(0.6, 132), clinging: [[3, 0]], wait: 2500, crew: [{ x: -6.3, y: 0.6, z: 6.6, yaw: -0.8, pitch: 0, out: true, hold: { suit: 1, lamp: true, armed: true } }] },
  'octopus-coming': { at: [1.5, 1.6, 11], yaw: WEST, pitch: 0, out: true, craft: course(0.22, 62), clinging: [[3, 16]], wait: 100 },
  'own-harpoon': { at: [0, 0, 0], yaw: 0.0, pitch: 0.1, out: true, own: [-4.6, 0.2, 6.6], me: { ...swimmer, armed: true }, craft: course(0.22, 62), clinging: [[3, 0, 1]], wait: 2500 },
  'own-stab': { at: [0, 0, 0], yaw: 0.0, pitch: 0.1, out: true, own: [-4.6, 0.2, 6.6], me: { ...swimmer, armed: true, jab: 20 }, craft: course(0.6, 132), clinging: [[3, 0, 1]], wait: 2500 },
  'shark-side': { at: [0, -1, 14], yaw: Math.PI, pitch: 0, out: true, craft: course(0.22, 62), sharks: [[0, -1, 18.5, 0.25, 'circling']], wait: 1500 },
  'shark-charge': { at: [0, 0, 0], yaw: Math.PI, pitch: 0, out: true, own: [-4.6, -1, 7], me: { ...swimmer, armed: true }, craft: course(0.22, 62), sharks: [[-4.0, 0.2, 10.6, -Math.PI / 2 - 0.25, 'lunging'], [2, 1, 17, 2.4, 'circling']], wait: 1500 },
  'shark-deep': { at: [0, 0, 0], yaw: Math.PI, pitch: 0, out: true, own: [-4.6, -1, 7], me: { ...swimmer, armed: true }, craft: course(0.78, 178), sharks: [[-4.4, 0.3, 13, -Math.PI / 2 - 0.3, 'turning']], wait: 1500 },
  'own-harpoon-dry': { at: [0, 0, 0], yaw: -WEST + 0.5, pitch: -0.05, own: [0.6, LOW, 0.7], me: { suit: 0, armed: true }, wait: 1500 },
  harpoons: { at: [1.1, -1.25, 0.9], yaw: -WEST - 0.25, pitch: -0.1 },
  // How each thing works, written beside it.
  'notice-wheel': { at: [7.3, 1.5, 0.3], yaw: -WEST - 0.1, pitch: -0.1 },
  'notice-loose': { at: [6.2, 1.5, 0.6], yaw: WEST + 0.1, pitch: -0.05 },
  'notice-hold-bow': { at: [1.4, 1.5, -0.3], yaw: -WEST, pitch: -0.08 },
  'notice-hold-aft': { at: [0.6, 1.5, -0.4], yaw: WEST, pitch: -0.08 },
  'notice-pump': { at: [-1.0, 1.45, 0.9], yaw: Math.PI, pitch: -0.15, crew: [{ x: 1.9, y: 0, z: 1.4, yaw: Math.PI }] },
  'pump-wet': { at: [-0.6, 1.45, 1.0], yaw: Math.PI - 0.4, pitch: -0.15, wet: { lock: 1.2 }, wait: 2200, crew: [{ x: -1.75, y: 0, z: 1.55, yaw: Math.PI + 0.5, buttons: BUTTON.use }] },
  'pump-waiting': { at: [-1.0, 1.45, 0.9], yaw: Math.PI, pitch: -0.15, wet: { lock: 1.2 }, wait: 1500 },
  'own-pump': { at: [0, 0, 0], yaw: -WEST, pitch: -0.1, own: [-3.75, LOW, 0], me: { post: -1 }, wet: { engine: 0.5 }, wait: 1500 },
  'notice-engine': { at: [-2.9, -1.1, 0.0], yaw: WEST, pitch: -0.05 },
  'notice-pot': { at: [2.0, -1.3, 0.2], yaw: WEST, pitch: 0 },
  'notice-suits': { at: [0.2, -1.25, 1.1], yaw: WEST, pitch: 0 },
  'notice-sonar': { at: [-4.6, 3.9, 0.3], yaw: WEST, pitch: 0 },
  'notice-spares': { at: [3.3, 3.7, 0.4], yaw: 0, pitch: -0.05 },
  'notice-hatch': { at: [-0.4, 1.5, 0.2], yaw: -WEST, pitch: 0.0 },
  // Ashore.
  mirror: { at: [0, 0, 0], yaw: 0.1, pitch: -0.05, own: [196.2, 0, -1.5], mirror: true, trip: { phase: 'dock', job: 0 }, crew: [{ x: 198.4, y: 0, z: 0.4, yaw: 0.9 }] },
  'dock-mirror': { at: [0, 0, 0], yaw: 0.05, pitch: -0.05, own: [196.6, 0, -1.3], trip: { phase: 'dock', job: 0 } },
  dock: { at: [0, 0, 0], yaw: 0, pitch: 0.02, own: [200, 0, 2.2], trip: { phase: 'dock', job: 1, bank: 145, trips: 2 }, crew: [{ x: 198.7, y: 0, z: -1.2, yaw: 0.2 }, { x: 201.9, y: 0, z: 0.2, yaw: 2.2 }] },
  // What Mungo sells, and what it looks like once it is fitted.
  'dock-trades': { at: [0, 0, 0], yaw: 0, pitch: 0.1, own: [204.75, 0, -1.6], me: { practice: [0.42, 1, 0.07, 0.75, 0, 1] }, trip: { phase: 'dock', job: 1, bank: 145, trips: 2 }, wait: 1500 },
  'dock-trades-room': { at: [0, 0, 0], yaw: -0.6, pitch: 0, own: [201.4, 0, 1.6], me: { practice: [0.42, 1, 0.07, 0.75, 0, 1] }, trip: { phase: 'dock', job: 1, bank: 145, trips: 2 }, crew: [{ x: 203.6, y: 0, z: -1.9, yaw: 0 }] },
  'own-ears': { at: [0, 0, 0], yaw: WEST, pitch: 0.05, own: [-5.62, 2.5, 0], me: { post: 1, task: 'station', practice: [1, 0, 0, 0, 0, 0] }, wait: 15500, craft: { x: 95, y: -38, z: -14, heading: -0.4, moored: false }, hunter: { x: 128, y: -40, z: 12, heading: 3.6, mood: 'hunting', act: 'circle' } },
  'own-pilot': { at: [0, 0, 0], yaw: -WEST, pitch: 0.05, own: [7.9, 0, 0], me: { post: 0, task: 'station', practice: [0, 1, 0, 0, 0, 0] }, wait: 1500, craft: { x: 64, y: -36, z: 0, heading: -0.45, throttle: 0.6 } },
  'own-stoker': { at: [0, 0, 0], yaw: WEST, pitch: -0.1, own: [SUB.flywheel.x + 0.75, LOW, SUB.flywheel.z], me: { practice: [0, 0, 1, 0, 0, 0] }, wait: 1500, craft: { x: 64, y: -36, z: 0, fire: 0.7, running: true } },
  'jaws-close': { at: [-3, 0.6, 10.4], yaw: Math.PI, pitch: 0, out: true, craft: course(0.22, 45), jaws: [[-3.3, 0.5, 13.0, -Math.PI / 2 + 0.9, 'circling'], [-1.2, 1.2, 15, -Math.PI / 2 - 0.5, 'turning'], [-5.6, 0, 16, 0.4, 'circling']], wait: 1500 },
  'jaws-dart': { at: [0, 0, 0], yaw: Math.PI, pitch: 0, out: true, own: [-4.6, 0, 8], me: { ...swimmer }, craft: course(0.22, 62), jaws: [[-4.2, 0.9, 10.9, -Math.PI / 2 - 0.12, 'darting'], [-1.5, 2, 15, 2.8, 'circling'], [-8, 1, 16, 0.3, 'turning']], wait: 1500 },
  'jaws-lit': { at: [-2, 3, 21], yaw: 0.1, pitch: -0.08, out: true, craft: course(0.22, 80), jaws: [[-5, 1.6, 8.5, -Math.PI / 2, 'darting'], [2, 3, 11, 2.8, 'circling'], [6, 0, 9.5, -0.4, 'circling'], [-1, -1, 13, 0.4, 'turning']], wait: 1500 },
  'jaws-dark': { at: [-2, 3, 21], yaw: 0.1, pitch: -0.08, out: true, craft: course(0.22, 80), grid: { on: [false, true, true, true] }, jaws: [[2, 3, 11, 2.8, 'circling'], [6, 0, 9.5, -0.4, 'circling'], [-1, -1, 13, 0.4, 'circling']], wait: 2500 },
  'jaws-window': { at: [2.3, 1.35, -2.3], yaw: 0, pitch: 0, craft: course(0.22, 60), jaws: [[2.0, 1.3, -7.5, Math.PI / 2, 'darting'], [4.5, 2, -10, 2.5, 'circling'], [-0.6, 0.8, -11, 0.4, 'circling']], wait: 2500 },
  'tick-lean': { at: [-1.2, 1.2, 7.4], yaw: 0.15, pitch: -0.12, out: true, craft: course(0.22, 62), ticks: [[14, 0.05]], wait: 2500 },
  'tick-fat': { at: [-3.2, 1.2, 6.6], yaw: -0.65, pitch: -0.2, out: true, craft: course(0.6, 132), ticks: [[14, 1]], wait: 2500 },
  'tick-pried': { at: [-3.9, 0.6, 6.9], yaw: -0.85, pitch: -0.12, out: true, craft: course(0.22, 62), ticks: [[14, 0.7, 0.5]], wait: 2500, crew: [{ x: -1.6, y: -0.8, z: 5.9, yaw: 0, pitch: 0, out: true, buttons: BUTTON.use, hold: { suit: 1, lamp: true } }] },
  'own-tick': { at: [0, 0, 0], yaw: 0, pitch: 0, out: true, own: [-1.5, -0.9, 5.9], me: { ...swimmer }, use: true, craft: course(0.22, 62), ticks: [[14, 0.7, 0.4]], wait: 2500 },
  'own-dart': { at: [0, 0, 0], yaw: 0.0, pitch: 0.05, out: true, own: [-4.6, 0.2, 10.5], me: { ...swimmer, armed: true, practice: [0, 0, 0, 0, 0, 1] }, craft: course(0.22, 62), clinging: [[3, 0]], dart: [-5.6, 1.6, 6.6, -WEST + 0.3], wait: 2500 },
  'dock-stall': { at: [0, 0, 0], yaw: WEST, pitch: -0.05, own: [195.7, 0, -1.13], trip: { phase: 'dock', job: 1, bank: 145, trips: 2 } },
  'dock-stall-room': { at: [0, 0, 0], yaw: WEST - 0.35, pitch: 0, own: [200.4, 0, 0.9], trip: { phase: 'dock', job: 1, bank: 145, trips: 2 }, crew: [{ x: 197.0, y: 0, z: -1.9, yaw: WEST }] },
  'dock-stall-owned': { at: [0, 0, 0], yaw: WEST, pitch: -0.05, own: [195.7, 0, -1.13], trip: { phase: 'dock', job: 1, bank: 45, trips: 6, owned: ['rope', 'slam', 'tanks'] } },
  'dock-sub-owned': { at: [0, 0, 0], yaw: Math.PI + 0.15, pitch: 0.05, own: [199.2, 0, -2.2], trip: { phase: 'dock', job: 0, owned: ALL } },
  'ware-slam': { at: [0, 0, 0], yaw: WEST, pitch: -0.1, own: [5.3, 0, -0.9], trip: { owned: ALL } },
  'ware-slam-used': { at: [6.4, 1.6, 0.3], yaw: WEST - 0.35, pitch: -0.1, trip: { owned: ALL }, crew: [{ x: 5.0, y: 0, z: -1.15, yaw: WEST, buttons: BUTTON.use }] },
  'ware-slam-pull': { at: [5.6, 1.4, 0.4], yaw: WEST - 0.75, pitch: -0.1, trip: { owned: ALL }, crew: [{ x: 5.0, y: 0, z: -1.15, yaw: WEST, buttons: BUTTON.use, hold: { work: 0.5, at: { kind: 'slam', index: 0 } } }] },
  'ware-helm': { at: [4.6, 1.5, 0.3], yaw: -WEST, pitch: -0.05, trip: { owned: ALL } },
  'ware-hold': { at: [0.6, 1.5, -0.2], yaw: -WEST, pitch: -0.05, trip: { owned: ALL } },
  'ware-lock': { at: [-0.2, -1.2, 0.2], yaw: -WEST, pitch: -0.05, trip: { owned: ALL } },
  'ware-stores': { at: [4.0, -1.2, 0.0], yaw: -WEST, pitch: -0.05, trip: { owned: ALL } },
  'ware-loft': { at: [3.3, 3.8, 0.0], yaw: -WEST, pitch: -0.05, trip: { owned: ALL } },
  'ware-engine': { at: [-3.4, -1.0, 0.0], yaw: WEST, pitch: 0, trip: { owned: ALL } },
  'ware-sonar': { at: [-4.4, 3.9, 0.3], yaw: WEST, pitch: 0, trip: { owned: ALL } },
  'ware-suits': { at: [0.2, -1.25, 1.1], yaw: WEST, pitch: 0, trip: { owned: ALL } },
  'ware-hull': { at: [-3, 3, 17], yaw: 0.05, pitch: -0.1, out: true, craft: course(0.22, 62), trip: { owned: ALL }, wait: 1500 },
  'ware-stern': { at: [-15.5, 2.6, 6.5], yaw: -1.0, pitch: -0.12, out: true, craft: course(0.22, 62), trip: { owned: ALL }, wait: 1500, crew: [{ x: -10.5, y: 0.6, z: 5.4, yaw: 2.2, pitch: 0, out: true, hold: { suit: 1, lamp: true } }] },
  'dock-board': { at: [200, 1.3, -1.7], yaw: 0, pitch: -0.02, trip: { phase: 'dock', job: 1 } },
  'dock-sub': { at: [0, 0, 0], yaw: Math.PI + 0.15, pitch: 0.05, own: [199.2, 0, -2.2], trip: { phase: 'dock', job: 0 }, crew: [{ x: 201.2, y: 0, z: 1.6, yaw: -2.6 }, { x: 202, y: 0.8, z: 5.6, yaw: Math.PI, hold: { x: 202, y: 0.8, z: 5.6 } }] },
  'dock-wide': { at: [0, 0, 0], yaw: -2.2, pitch: 0.02, own: [194.6, 0, -2.0], trip: { phase: 'dock', job: 0 }, crew: [{ x: 198.6, y: 0, z: 0.6, yaw: 0.6 }, { x: 201, y: 0, z: 1.6, yaw: 1.4 }] },
  'wing-arch': { at: [0, 0, 0], yaw: -Math.PI / 2 + 0.1, pitch: 0.06, own: [201.4, 0, 0.8], trip: { phase: 'dock', job: 0 }, crew: [{ x: 204.6, y: 0, z: 0.4, yaw: -1.6 }] },
  wing: { at: [0, 0, 0], yaw: -2.0, pitch: 0.04, own: [208, 0, -1.8], trip: { phase: 'dock', job: 0, mission: 'race' }, crew: [{ x: 214, y: 0, z: 1.2, yaw: 1.2 }, { x: 226, y: 0.32, z: 5.7, yaw: Math.PI, hold: { x: 226, y: 0.32, z: 5.7 } }] },
  'wing-board': { at: [218, 1.4, -1.2], yaw: 0, pitch: -0.02, trip: { phase: 'dock', job: 0, mission: 'race' } },
  'wing-ship': { at: [0, 0, 0], yaw: Math.PI + 0.1, pitch: 0.2, own: [222.5, 0, -2.4], trip: { phase: 'dock', job: 0, mission: 'race' } },
  'wing-gnomes': { at: [0, 0, 0], yaw: Math.PI - 0.25, pitch: 0.1, own: [212.4, 0, 2.7], trip: { phase: 'dock', job: 0, mission: 'race' } },
  'wing-roped': { at: [0, 0, 0], yaw: Math.PI - 0.4, pitch: 0.02, own: [224.6, 0, 0], trip: { phase: 'dock', job: 0 } },
  'wing-boat': { at: [0, 0, 0], yaw: 0.25, pitch: -0.12, own: [212.6, 0, 1.6], trip: { phase: 'dock', job: 0, mission: 'race' } },
  'wing-loft': { at: [0, 0, 0], yaw: 0.05, pitch: 0.0, own: [222.6, 0, 1.4], trip: { phase: 'dock', job: 0, mission: 'race' } },
  'wing-guard': { at: [0, 0, 0], yaw: -0.1, pitch: -0.25, own: [228.2, 0, -0.5], trip: { phase: 'dock', job: 0, mission: 'race' } },
  'ship-deck': { at: [0, 0, 0], yaw: -Math.PI / 2, pitch: 0.02, own: [-4.2, DECKS.top, -0.9], trip: { mission: 'race', job: 0 }, crew: [{ x: 4.4, y: DECKS.top, z: 1.2, yaw: 1.4 }, { x: -0.4, y: DECKS.top, z: 1.6, yaw: 0.6 }] },
  'ship-aft': { at: [0, 0, 0], yaw: Math.PI / 2 - 0.1, pitch: 0.06, own: [5.4, DECKS.top, 1.4], trip: { mission: 'race', job: 0 }, crew: [{ x: -7.8, y: DECKS.wheel, z: 0, yaw: -1.6 }, { x: -3.2, y: DECKS.top, z: -1.2, yaw: 1.4 }] },
  'ship-wheel': { at: [0, 0, 0], yaw: -Math.PI / 2, pitch: -0.12, own: [-8.8, DECKS.wheel, 0.9], trip: { mission: 'race', job: 0 }, crew: [{ x: 0, y: DECKS.top, z: -1.4, yaw: 1.4 }] },
  'ship-nest': { at: [0, 0, 0], yaw: Math.PI / 2 - 0.2, pitch: -0.75, own: [1.3, NEST, 0.3], trip: { mission: 'race', job: 0 }, crew: [{ x: -7.8, y: DECKS.wheel, z: 0, yaw: -1.6 }] },
  'ship-guns': { at: [0, 0, 0], yaw: Math.PI / 2 + 0.1, pitch: -0.05, own: [8.4, 0, -0.6], trip: { mission: 'race', job: 0 }, crew: [{ x: 1.2, y: 0, z: 0.9, yaw: -1.4 }] },
  'ship-powder': { at: [0, 0, 0], yaw: Math.PI / 2 - 0.2, pitch: -0.1, own: [-5.9, 0, -1.2], trip: { mission: 'race', job: 0 } },
  'ship-cabin': { at: [0, 0, 0], yaw: Math.PI / 2, pitch: -0.08, own: [-5.8, DECKS.top, 0.6], trip: { mission: 'race', job: 0 } },
  'ship-bottom': { at: [0, 0, 0], yaw: Math.PI / 2 + 0.05, pitch: -0.05, own: [4.2, -2.3, 0.9], trip: { mission: 'race', job: 0 }, crew: [{ x: -2.6, y: -2.3, z: 0, yaw: Math.PI / 2, buttons: BUTTON.use }] },
  // The sea from her deck: in fair weather, rising, and at its worst.
  'sea-calm': { at: [0, 0, 0], yaw: -0.7, pitch: -0.02, own: [2.6, DECKS.top, -1.5], trip: { mission: 'race', job: 0 }, sea: { storm: 0 } },
  'sea-swell': { at: [0, 0, 0], yaw: -Math.PI / 2 + 0.25, pitch: 0, own: [0.6, DECKS.top, -1.6], trip: { mission: 'race', job: 0 }, sea: { storm: 0.45 }, crew: [{ x: 5.4, y: DECKS.top, z: 1.2, yaw: -1.4 }, { x: 7.6, y: DECKS.top, z: -0.6, yaw: -0.6 }] },
  'sea-storm': { at: [0, 0, 0], yaw: -Math.PI / 2 + 0.2, pitch: 0.03, own: [0.6, DECKS.top, -1.6], trip: { mission: 'race', job: 0 }, sea: { storm: 1 }, crew: [{ x: 5.4, y: DECKS.top, z: 1.2, yaw: -1.4, buttons: BUTTON.use }, { x: 7.6, y: DECKS.top, z: -0.6, yaw: -0.6, buttons: BUTTON.use }] },
  'sea-lightning': { at: [0, 0, 0], yaw: -Math.PI / 2 + 0.3, pitch: 0.06, own: [2.9, DECKS.top, -1.5], trip: { mission: 'race', job: 0 }, sea: { storm: 1, clock: 40.5, stopped: true }, crew: [{ x: 6.6, y: DECKS.top, z: 0.6, yaw: -1.4, buttons: BUTTON.use }] },
  'sea-storm-side': { at: [0, 0, 0], yaw: 0.1, pitch: 0, own: [2.4, DECKS.top, -1.4], trip: { mission: 'race', job: 0 }, sea: { storm: 1 } },
  'sea-storm-wheel': { at: [0, 0, 0], yaw: -Math.PI / 2, pitch: 0, own: [-8.4, DECKS.wheel, 0.9], trip: { mission: 'race', job: 0 }, sea: { storm: 1 }, crew: [{ x: 0, y: DECKS.top, z: -1.4, yaw: 1.4, buttons: BUTTON.use }] },
  'sea-storm-nest': { at: [0, 0, 0], yaw: -Math.PI / 2, pitch: -0.35, own: [1.3, NEST, 0.3], trip: { mission: 'race', job: 0 }, sea: { storm: 1 } },
  'sea-storm-beam': { at: [0, 0, 0], yaw: -0.2, pitch: 0, own: [2.4, DECKS.top, 1.4], trip: { mission: 'race', job: 0 }, sea: { storm: 1, heading: 1.57 } },
  'sea-storm-guns': { at: [0, 0, 0], yaw: Math.PI / 2 + 0.1, pitch: -0.05, own: [8.4, 0, -0.6], trip: { mission: 'race', job: 0 }, sea: { storm: 1 } },
  'sea-storm-out': { at: [16, 5, -15], yaw: Math.PI - 0.75, pitch: -0.14, trip: { mission: 'race', job: 0 }, sea: { storm: 1 } },
  'sea-calm-out': { at: [16, 5, -15], yaw: Math.PI - 0.75, pitch: -0.14, trip: { mission: 'race', job: 0 }, sea: { storm: 0 } },
  // Keeping her afloat.
  'wet-guns': { at: [0, 0, 0], yaw: WEST + 0.1, pitch: -0.12, own: [4.4, 0, -0.6], trip: { mission: 'race', job: 0 }, wet: { guns: 0.35, bottom: 1.2, deck: 0.1 }, sea: { storm: 0.8 }, leaks: [{ panel: 7, along: 0.4, up: 0.8, size: 0.9 }, { panel: 6, along: 0.3, up: 0.6, size: 0.5, fixed: 0.5 }], crew: [{ x: -2.4, y: 0, z: 1.4, yaw: 0.9 }], holds: [0, 0] },
  'wet-bottom': { at: [0, 0, 0], yaw: WEST + 0.05, pitch: -0.08, own: [3.6, -2.3, 0.7], trip: { mission: 'race', job: 0 }, wet: { bottom: 0.7, guns: 0.15 }, sea: { storm: 0.8 }, crew: [{ x: -2.6, y: -2.3, z: 0, yaw: WEST, buttons: BUTTON.use }] },
  'wet-under': { at: [0, 0, 0], yaw: WEST, pitch: 0.1, own: [3.6, -2.3, 0.7], trip: { mission: 'race', job: 0 }, wet: { bottom: 1.9 }, sea: { storm: 0.8 } },
  'wet-deck': { at: [0, 0, 0], yaw: -WEST + 0.1, pitch: -0.22, own: [-4.2, DECKS.top, 0.2], trip: { mission: 'race', job: 0 }, wet: { deck: 0.3 }, sea: { storm: 1 }, crew: [{ x: 1.4, y: DECKS.top, z: 3.2, yaw: Math.PI, buttons: BUTTON.use, pitch: 0.6 }, { x: 4, y: DECKS.top, z: 0.6, yaw: 1.4, down: true }] },
  // Out on the course.
  'sail-wheel': { ...HELM, ...sailing(0, 90, 0.05) },
  'sail-deck': { at: [0, 0, 0], yaw: -WEST + 0.25, pitch: 0.28, own: [-3.4, DECKS.top, -1.3], ...sailing(0, 60, 0.1), crew: [{ x: 1.1, y: DECKS.top, z: 2.0, yaw: Math.PI, hold: { post: 2 } }] },
  'sail-out': { at: [-15, 8, -20], yaw: Math.PI + 0.72, pitch: -0.12, ...sailing(1, 50, 0.1) },
  'sail-front': { at: [22, 5, -9], yaw: WEST + 0.35 + 0.8, pitch: -0.02, ...sailing(1, 90, 0.3) },
  'sail-half': { at: [-15, 8, -20], yaw: Math.PI + 0.72, pitch: -0.12, ...sailing(3, 60, 0.6, { sail: 0.45 }) },
  'sail-torn': { at: [0, 0, 0], yaw: -WEST + 0.2, pitch: 0.42, own: [-4, DECKS.top, -1.3], ...sailing(3, 60, 0.6, { torn: 1 }) },
  'sail-flap': { at: [0, 0, 0], yaw: -WEST + 0.2, pitch: 0.3, own: [-4, DECKS.top, -1.3], ...sailing(3, 60, 0.3, { brace: -0.8 }) },
  'sail-nest': { at: [0, 0, 0], yaw: -WEST, pitch: -0.14, own: [1.9, NEST, 0.3], ...sailing(2, 120, 0.35) },
  'sail-ropes': { at: [0, 0, 0], yaw: -WEST - 0.35, pitch: 0.3, own: [1.1, DECKS.top, -2.05], me: { post: 1 }, ...sailing(0, 60, 0.2) },
  gate: { at: [0, 0, 0], yaw: -WEST, pitch: 0, own: [7.4, DECKS.top, 1.0], ...sailing(1, 45, 0.15) },
  'gate-storm': { at: [0, 0, 0], yaw: -WEST, pitch: 0, own: [7.4, DECKS.top, 1.0], ...sailing(4, 70, 1, { sail: 0.4 }) },
  'gate-far': { at: [0, 0, 0], yaw: -WEST, pitch: -0.05, own: [1.9, NEST, 0.3], ...sailing(4, 200, 1, { sail: 0.4 }) },
  rocks: { at: [0, 0, 0], yaw: -WEST - 0.5, pitch: 0, own: [7.4, DECKS.top, 1.4], ...sailing(2, 14, 0.3) },
  light: { at: [0, 0, 0], yaw: -WEST, pitch: 0.05, own: [7.4, DECKS.top, 1.0], ...sailing(-1, 75, 0.5, { sail: 0.6 }) },
  'light-far': { at: [0, 0, 0], yaw: -WEST, pitch: 0, own: [1.9, NEST, 0.3], ...sailing(-1, 230, 0.6, { sail: 0.6 }) },
  gust: { at: [0, 0, 0], yaw: -WEST, pitch: -0.12, own: [1.9, NEST, 0.3], ...sailing(1, 150, 0.35, { heading: 0.2 }), gust: 5.5 },
  'sea-chart': { at: [0, 0, 0], yaw: WEST, pitch: 0, own: [-8.4, DECKS.top, 0], ...sailing(3, 130, 0.4), gnomes: { x: GATES[2]!.x, z: GATES[2]!.z, heading: 0.9, sail: 0.8, speed: 5, passed: 3 } },
  'home-raid': { at: [0, 0, 0], yaw: -Math.PI / 2, pitch: 0, own: [5.7, -0.45, 0.3], wait: 4000, crew: FLIERS, plane: { ...STOOD, phase: 'down', been: true }, world: { lostAt: Infinity }, trip: { mission: 'raid', phase: 'home', job: 0, bank: 505, trips: 1, stowed: [], result: { seconds: 918, stowed: [], worth: 0, pay: 274, purse: 0, gnomes: null, down: { how: 'rough', cost: 36, been: true, downs: [1, 4, 5], passes: 2, done: true, sunk: true }, dumped: 0, mended: 11, woken: 0, left: [], ready: [], tally: [tally(0, { steered: 840 }), tally(1, { dropped: 9, flattened: 3, downed: 0, evicted: 0, burst: 2 }), tally(2, { hammered: 90, floored: 2 })] } } },
  'home-race': { at: [0, 0, 0], yaw: -WEST, pitch: 0, own: [-2, DECKS.top, 1], ...sailing(0, -6, 0.9), wait: 5000, world: { lostAt: Infinity }, trip: { mission: 'race', phase: 'home', job: 0, bank: 505, trips: 1, stowed: [], result: { seconds: 702, stowed: [], worth: 0, pay: 120, purse: 0, gnomes: { home: 655, loot: 6 }, dumped: 0, mended: 12, woken: 1, left: [], ready: [], tally: [tally(0, { steered: 640 }), tally(1, { hoisted: 210, fired: 0, floored: 2 }), tally(2, { bailed: 38, hammered: 90 })] } } },
  covers: { at: [0, 0, 0], yaw: -WEST - 0.2, pitch: -0.5, own: [-4.6, DECKS.top, 1.2], trip: { mission: 'race', job: 0 }, sea: { storm: 0.3 }, shut: [3] },
  'covers-shut': { at: [0, 0, 0], yaw: -WEST - 0.2, pitch: -0.5, own: [-4.6, DECKS.top, 1.2], trip: { mission: 'race', job: 0 }, sea: { storm: 0.3 }, shut: [2, 3, 1] },
  'cabin-door': { at: [0, 0, 0], yaw: WEST, pitch: 0, own: [-1.6, DECKS.top, -0.4], trip: { mission: 'race', job: 0 }, sea: { storm: 0.3 }, shut: [1] },
  'great-wave': { at: [0, 0, 0], yaw: -WEST, pitch: 0.08, own: [-2.2, DECKS.top, -1.2], trip: { mission: 'race', job: 0 }, sea: { storm: 1 }, rogue: 6, crew: [{ x: 5.4, y: DECKS.top, z: 1.2, yaw: -1.4 }] },
  'great-wave-near': { at: [0, 0, 0], yaw: -WEST, pitch: 0.12, own: [-2.2, DECKS.top, -1.2], trip: { mission: 'race', job: 0 }, sea: { storm: 1 }, rogue: 2.7, crew: [{ x: 5.4, y: DECKS.top, z: 1.2, yaw: -1.4 }] },
  'great-wave-over': { at: [0, 0, 0], yaw: -WEST, pitch: 0, own: [-2.2, DECKS.top, -1.2], trip: { mission: 'race', job: 0 }, sea: { storm: 1 }, rogue: 1.3, boards: true },
  'great-wave-out': { at: [16, 7, -17], yaw: Math.PI - 0.75, pitch: -0.14, trip: { mission: 'race', job: 0 }, sea: { storm: 1 }, rogue: 1.6, boards: true },
  overboard: { at: [0, 0, 0], yaw: 0.35, pitch: 0.05, own: [-1, 0, 9], me: { adrift: true, x: -1, z: 9 }, trip: { mission: 'race', job: 0 }, sea: { storm: 0.6 }, crew: [{ x: -2.6, y: DECKS.top, z: 3.0, yaw: Math.PI, buttons: BUTTON.use, pitch: -0.55 }], wait: 1800 },
  'overboard-rope': { at: [0, 0, 0], yaw: Math.PI + 0.35, pitch: -0.25, own: [-1.6, DECKS.top, 2.9], trip: { mission: 'race', job: 0 }, sea: { storm: 0.6 }, crew: [{ x: -2.6, y: DECKS.top, z: 3.0, yaw: Math.PI, buttons: BUTTON.use, pitch: -0.55 }, { x: -4, y: 0, z: 11, yaw: 0, hold: { adrift: true, x: -4, z: 9 } }], wait: 1700 },
  foundering: { at: [16, 11, -15], yaw: Math.PI - 0.75, pitch: -0.4, trip: { mission: 'race', job: 0 }, sea: { storm: 1 }, wet: { bottom: 2, guns: 1.75, deck: 0.5, powder: 1.6 }, wait: 3400 },
  bucket: { at: [0, 0, 0], yaw: WEST + 0.6, pitch: -0.35, own: [-1.4, 0, 1.4], trip: { mission: 'race', job: 0 }, wet: { guns: 0.25 }, holds: [0, -1], full: true, sea: { storm: 0.5 } },
  // The guns: at rest, run out, being pointed, going off, and the gnomes' answer.
  guns: { at: [0, 0, 0], yaw: -WEST - 0.35, pitch: -0.05, own: [0.6, DECKS.gun, -0.3], trip: { mission: 'race', job: 0 }, sea: { storm: 0.1, clock: 30 }, ship: { guns: battery({ 3: { step: 4, port: true, out: true } }) } },
  'guns-load': { at: [0, 0, 0], yaw: Math.PI, pitch: -0.2, own: [4.3, DECKS.gun, 1.0], trip: { mission: 'race', job: 0 }, sea: { storm: 0.1, clock: 30 }, holds: [thing('charge'), -1] },
  'guns-ram': { at: [0, 0, 0], yaw: Math.PI, pitch: -0.2, own: [4.3, DECKS.gun, 1.2], trip: { mission: 'race', job: 0 }, sea: { storm: 0.1, clock: 30 }, ship: { guns: battery({ 3: { step: 1, work: 0.4 } }) } },
  'guns-aim': { at: [0, 0, 0], yaw: Math.PI + 0.35, pitch: -0.02, own: [5.02, DECKS.gun, 2.3], me: { post: AT_GUN }, trip: { mission: 'race', job: 0 }, sea: { storm: 0.1, clock: 30 }, ship: { guns: battery({ 3: { step: 4, port: true, out: true } }) }, gnomes: { x: 4, z: 34, heading: 0, sail: 1, brace: 0.5, speed: 0, doing: 'sailing' } },
  'guns-fire': { at: [-2, 2.6, 9], yaw: -1.05, pitch: -0.1, wait: 1250, trip: { mission: 'race', job: 0 }, sea: { storm: 0.1, clock: 30 }, ship: { guns: battery({ 1: { step: 4, port: true, out: true, shot: 'ball' }, 3: { step: 4, port: true, out: true, shot: 'ball' } }) } },
  'guns-hit': { at: [0, 0, 0], yaw: Math.PI + 0.05, pitch: 0.02, own: [1.6, DECKS.top, 2.9], wait: 1500, trip: { mission: 'race', job: 0 }, sea: { storm: 0.1, clock: 30 }, ship: { guns: battery({ 1: { step: 4, port: true, out: true, shot: 'ball', lift: 0.07 }, 3: { step: 4, port: true, out: true, shot: 'duck', lift: 0.07 } }) }, gnomes: { x: 1, z: 30, heading: 0, sail: 1, brace: 0.5, speed: 0, doing: 'sailing' } },
  'guns-answer': { at: [0, 0, 0], yaw: Math.PI + 0.12, pitch: 0.04, own: [1.6, DECKS.top, 2.9], trip: { mission: 'race', job: 0 }, sea: { storm: 0.1, clock: 30 }, gnomes: { x: 4, z: 22, heading: 0, sail: 1, brace: 0.5, speed: 0, doing: 'sailing', provoked: true, gun: { side: -1, at: 36 } } },
  // The bolt throwers: at rest, being wound, on the gnomes, from beside, and theirs.
  thrower: { at: [0, 0, 0], yaw: -WEST - 0.9, pitch: -0.25, own: [4.6, DECKS.top, 0.9], trip: { mission: 'race', job: 0 }, sea: { storm: 0.1, clock: 30 } },
  'thrower-wind': { at: [0, 0, 0], yaw: Math.PI, pitch: -0.1, own: [SHIP.posts[AT_BOLTS]!.x, DECKS.top, SHIP.posts[AT_BOLTS]!.z], me: { post: AT_BOLTS }, trip: { mission: 'race', job: 0 }, sea: { storm: 0.1, clock: 30 }, ship: { throwers: slings({ 1: { wound: 0.55 } }) }, gnomes: { x: 4, z: 34, heading: 0, sail: 1, brace: 0.5, speed: 0, doing: 'sailing' } },
  'thrower-aim': { at: [0, 0, 0], yaw: Math.PI - 0.1, pitch: -0.02, own: [SHIP.posts[AT_BOLTS]!.x, DECKS.top, SHIP.posts[AT_BOLTS]!.z], me: { post: AT_BOLTS }, trip: { mission: 'race', job: 0 }, sea: { storm: 0.1, clock: 30 }, ship: { throwers: slings({ 1: { wound: 1 } }) }, gnomes: { x: 4, z: 34, heading: 0, sail: 1, brace: 0.5, speed: 0, doing: 'sailing' } },
  'thrower-side': { at: [1.2, DECKS.top + 1.5, 1.2], yaw: WEST + 0.95, pitch: -0.3, trip: { mission: 'race', job: 0 }, sea: { storm: 0.1, clock: 30 }, ship: { throwers: slings({ 1: { wound: 1, aim: 0.2 } }) }, crew: [{ x: SHIP.posts[AT_BOLTS]!.x, y: DECKS.top, z: SHIP.posts[AT_BOLTS]!.z, yaw: Math.PI, hold: { post: AT_BOLTS } }] },
  'thrower-theirs': { at: [-2, 4.6, 4.5], yaw: Math.PI, pitch: -0.2, trip: { mission: 'race', job: 0 }, sea: { storm: 0.3, clock: 30 }, gnomes: { x: 0, z: 13, heading: 0, sail: 1, brace: 0.5, speed: 5, doing: 'sailing', cross: true } },
  harpooner: { at: [0, 0, 0], yaw: -WEST, pitch: -0.08, own: [8.4, DECKS.top, 0], me: { post: AT_GUN + 1 }, trip: { mission: 'race', job: 0 }, sea: { storm: 0.2, clock: 30 }, ship: { bow: { step: 3, aim: 0.15, lift: 0.08, work: 0, bangs: 0 } }, gnomes: { x: 48, z: 6, heading: 0.1, sail: 1, brace: 0.5, speed: 0, doing: 'sailing' } },
  'harpoon-rope': { at: [0, 0, 0], yaw: -WEST, pitch: -0.05, own: [7.2, DECKS.top, 0.9], trip: { mission: 'race', job: 0 }, sea: { storm: 0.4, clock: 30 }, ship: { tow: { long: 26, chop: 0.1, since: 29 } }, gnomes: { x: 45, z: 4, heading: 0.1, sail: 1, brace: 0.5, speed: 0, doing: 'sailing' } },
  'harpoon-out': { at: [16, 5, -13], yaw: Math.PI - 0.2, pitch: -0.12, trip: { mission: 'race', job: 0 }, sea: { storm: 0.4, clock: 30 }, ship: { tow: { long: 26, chop: 0.1, since: 29 } }, gnomes: { x: 45, z: 4, heading: 0.1, sail: 1, brace: 0.5, speed: 0, doing: 'sailing' } },
  'harpoon-rack': { at: [0, 0, 0], yaw: -WEST, pitch: -0.05, own: [7.9, DECKS.gun, -0.9], trip: { mission: 'race', job: 0 }, sea: { storm: 0.1, clock: 30 } },
  // The gnomes, near and far, fair and foul, and beyond the wreck.
  gnomes: { at: [0, 0, 0], yaw: Math.PI + 0.12, pitch: 0.04, own: [1.6, DECKS.top, 2.9], trip: { mission: 'race', job: 0 }, sea: { storm: 0.1, clock: 30 }, gnomes: { x: 4, z: 22, heading: 0, sail: 1, brace: 0.5, speed: 5, doing: 'sailing' } },
  'gnomes-near': { at: [0, 4.4, 5.5], yaw: Math.PI, pitch: -0.12, trip: { mission: 'race', job: 0 }, sea: { storm: 0.3, clock: 30 }, gnomes: { x: 1, z: 13, heading: 0, sail: 1, brace: 0.5, speed: 5, doing: 'sailing' } },
  'gnomes-aft': { at: [-10, 5.4, 5.8], yaw: Math.PI + 0.05, pitch: -0.12, trip: { mission: 'race', job: 0 }, sea: { storm: 0.3, clock: 30 }, ship: { tow: { long: 26, chop: 0.5, since: 29 } }, gnomes: { x: 0, z: 13, heading: 0, sail: 1, brace: 0.5, speed: 5, doing: 'sailing' } },
  'gnomes-oars': { at: [2, 6, 2], yaw: Math.PI + 0.1, pitch: -0.18, trip: { mission: 'race', job: 0 }, sea: { storm: 0.3, clock: 30 }, gnomes: { x: 0, z: 17, heading: 2.7, sail: 0, brace: 0.5, speed: 2, doing: 'sailing', rowing: true } },
  'gnomes-gun': { at: [-2, 4.6, 4.5], yaw: Math.PI, pitch: -0.2, trip: { mission: 'race', job: 0 }, sea: { storm: 0.3, clock: 30 }, gnomes: { x: 0, z: 13, heading: 0, sail: 1, brace: 0.5, speed: 5, doing: 'sailing', provoked: true, gun: { side: -1, at: 32 } } },
  'light-near': { at: [0, 0, 0], yaw: -WEST, pitch: 0.2, own: [7.4, DECKS.top, 1.0], trip: { mission: 'race', job: 0 }, sea: { storm: 0.1, heading: 0, clock: 30 }, ship: { x: TURN.x - 34, z: TURN.z - 4, sail: 0.5, speed: 4, passed: 2 } },
  'gate-near': { at: [0, 0, 0], yaw: -WEST, pitch: 0, own: [7.4, DECKS.top, 1.0], ...sailing(1, 26, 0.1) },
  'gnomes-ahead': { at: [0, 0, 0], yaw: -WEST, pitch: 0.02, own: [7.4, DECKS.top, 1.0], ...sailing(1, 90, 0.35), gnomes: { x: GATES[1]!.x, z: GATES[1]!.z, heading: 0.9, sail: 0.8, brace: 0.6, speed: 5, doing: 'pumping', passed: 2 } },
  'gnomes-storm': { at: [0, 0, 0], yaw: Math.PI + 0.35, pitch: 0.03, own: [1.6, DECKS.top, 2.9], trip: { mission: 'race', job: 0 }, sea: { storm: 1, clock: 40 }, gnomes: { x: -8, z: 34, heading: 0.1, sail: 0.35, brace: 0.5, speed: 4, doing: 'sailing' } },
  'gnomes-torn': { at: [0, 0, 0], yaw: Math.PI + 0.1, pitch: 0.06, own: [1.6, DECKS.top, 2.9], trip: { mission: 'race', job: 0 }, sea: { storm: 0.6, clock: 40 }, gnomes: { x: 2, z: 28, heading: 0.2, sail: 0.8, brace: 0.5, torn: 1, doing: 'sewing' } },
  'gnomes-out': { at: [-14, 8, 6], yaw: Math.PI + 0.9, pitch: -0.1, trip: { mission: 'race', job: 0 }, sea: { storm: 0.3, clock: 30 }, gnomes: { x: 6, z: 24, heading: 0, sail: 1, brace: 0.5, speed: 5, doing: 'sailing' } },
  'gnomes-wreck': { at: [0, 0, 0], yaw: Math.PI + 0.2, pitch: 0.02, own: [1.6, DECKS.top, 2.9], ...moored(0.5), gnomes: { x: WRECK.x + 4, z: WRECK.z + 38, heading: 0, sail: 0, doing: 'diving' } },
  // The race's wreck: under the ship, and aboard her while she lies over it.
  'wreck-below': { at: [0, 0, 0], yaw: -WEST + 0.1, pitch: -0.12, out: true, own: [-20, -7.2, 6], me: swimmer, ...moored(0.3), crew: [{ x: -13, y: -8.4, z: 6.4, yaw: -1.3, out: true, hold: { suit: 1, lamp: true } }] },
  'wreck-stern': { at: [0, 0, 0], yaw: -0.7, pitch: -0.18, out: true, own: [-19, -8.5, 18], me: swimmer, ...moored(0.5) },
  'wreck-ribs': { at: [0, 0, 0], yaw: 2.4, pitch: -0.1, out: true, own: [9, -10, 1], me: swimmer, ...moored(0.5) },
  'wreck-storm': { at: [0, 0, 0], yaw: -WEST + 0.1, pitch: -0.05, out: true, own: [-20, -7.2, 6], me: swimmer, ...moored(1), crew: [{ x: -13, y: -8.4, z: 6.4, yaw: -1.3, out: true, hold: { suit: 1, lamp: true } }] },
  'wreck-lightning': { at: [0, 0, 0], yaw: -WEST + 0.1, pitch: 0.08, out: true, own: [-20, -7.2, 6], me: swimmer, ...moored(1), sea: { storm: 1, heading: 0, clock: 40.5, stopped: true } },
  'wreck-ladder': { at: [0, 0, 0], yaw: WEST + 0.75, pitch: 0.3, out: true, own: [12, -4.6, -12], me: swimmer, ...moored(0.5), crew: [{ x: 5.4, y: -2.6, z: -6.2, yaw: 2.6, pitch: 0.5, out: true, hold: { suit: 1, lamp: true } }] },
  'wreck-up': { at: [0, 0, 0], yaw: -0.6, pitch: 0.75, out: true, own: [-6, -11, 9], me: swimmer, ...moored(0.4) },
  'wreck-haul': { at: [0, 0, 0], yaw: 0.35, pitch: -0.02, out: true, own: [8, -5.5, 13], me: swimmer, ...moored(0.4, {}, { rope: { x: 0, y: 0, z: 0, long: 9, by: 0, piece: 5 } }) },
  'wreck-cable': { at: [0, 0, 0], yaw: -WEST - 0.1, pitch: -0.1, out: true, own: [8, -5, -4], me: swimmer, ...moored(0.4) },
  'moored-bow': { at: [0, 0, 0], yaw: -WEST, pitch: -0.22, own: [3.6, DECKS.top, -0.9], ...moored(0.5), crew: [{ x: 7.35, y: DECKS.top, z: 0.3, yaw: -WEST, pitch: -0.3 }] },
  'moored-winch': { at: [0, 0, 0], yaw: -WEST - 0.75, pitch: -0.12, own: [2.6, DECKS.top, 0.2], ...moored(0.5, {}, { stowed: [0, 3, 5, 9, 11, 1], rope: { x: WRECK.x + 5.2, y: -9, z: WRECK.z - 4, long: 13, by: 0, piece: -1 } }), crew: [{ x: 5.2, y: DECKS.top, z: 1.35, yaw: Math.PI, pitch: -0.3, buttons: BUTTON.use }] },
  'moored-heap': { at: [0, 0, 0], yaw: Math.PI, pitch: -0.55, own: [6.6, DECKS.top, 0.7], ...moored(0.4, {}, { stowed: [0, 3, 5, 9, 11, 1, 10] }) },
  'moored-rail': { at: [0, 0, 0], yaw: 0, pitch: -0.35, own: [LADDER.x, DECKS.top, -2.4], me: { suit: 0 }, ...moored(0.4) },
  'moored-cabin': { at: [0, 0, 0], yaw: WEST - 0.25, pitch: -0.05, own: [-7.4, DECKS.top, -0.2], ...moored(0.4) },
  'moored-out': { at: [20, 5, -13], yaw: Math.PI - 1.0, pitch: -0.12, ...moored(0.4), crew: [{ x: 7.35, y: DECKS.top, z: 0, yaw: -WEST }, { x: 5.2, y: DECKS.top, z: 1.35, yaw: Math.PI }] },
  'moored-over': { at: [14, 4, 13], yaw: 0.8, pitch: -0.1, ...moored(0.4, {}, { stowed: [0, 3, 5, 9] }), crew: [{ x: 5.2, y: DECKS.top, z: 1.35, yaw: Math.PI }] },
  'wreck-buoy': { at: [0, 0, 0], yaw: -WEST, pitch: 0.02, own: [4, DECKS.top, -1.6], ...moored(0.2), ship: { x: WRECK.x - 32, z: WRECK.z - 16, heading: -0.35, sail: 0.6, speed: 4, passed: 5 } },
  'moored-chart': { at: [0, 0, 0], yaw: WEST, pitch: 0, own: [-8.6, DECKS.top, 0], ...moored(0.4) },
  'ship-side': { at: [9, 6, -13], yaw: Math.PI - 0.6, pitch: -0.25, trip: { mission: 'race', job: 0 } },
  'dock-water': { at: [0, 0, 0], yaw: Math.PI - 0.55, pitch: 0.02, own: [204.6, 0, 2.6], trip: { phase: 'dock', job: 0 } },
  // The wreck, and what is round it.
  'wreck-above': there(606, -148.5, 133, [600, -156, 113]),
  'wreck-side': there(584, -156, 125, [600, -156, 113]),
  'wreck-bell': there(595, -158.2, 131, [600.4, -156.4, 125]),
  'wreck-inside': there(587.5, -156.2, 110.6, [600, -156.4, 113.5]),
  'wreck-bow': there(622, -157, 128, [607, -156, 115]),
  trench: there(607, -159, 134.5, [606, -178, 147]),
  'trench-ledge': { ...there(612, -191, 158, [606.5, -191.4, 152]), craft: { ...OVER, y: -170, z: 157 }, own: [11, -20.1, 1] },
  // What is past the trench, and the hunter by a lantern's light.
  'giant-floor': there(603, -205, 171, [603, -190, 287]),
  'giant-ledge': there(597, -190, 158, [603, -196, 287]),
  'giant-shelf': there(603, -157, 131, [603, -186, 287]),
  'giant-near': there(603, -190, 226, [603, -196, 287]),
  'giant-pilot': { at: [9.6, 1.35, 0.1], yaw: -WEST, pitch: 0.05, craft: { x: 603, y: -186, z: 160, heading: WEST }, wait: 2500 },
  'giant-window': { at: [8.3, 1.4, 1.7], yaw: Math.PI, pitch: 0, craft: { x: 603, y: -180, z: 160, heading: 0 }, wait: 2500 },
  // Its eyes, open and shut; its arm coming; and what it is to be held.
  'giant-shut': { ...there(603, -190, 200, [603, -194, 287]), craft: { ...OVER, clock: 34 } },
  'giant-roused': { ...there(603, -190, 200, [603, -194, 287]), giant: { mood: 'curious', interest: 0.6 }, wait: 6000 },
  'giant-reach': { ...there(585, -190, 158, [604, -186, 200]), giant: { mood: 'hunting', sees: true, prey: 1, grip: 0.12, hand: { x: 604, y: -184, z: 192 } }, wait: 5000 },
  'giant-hand': { ...there(600, -188, 160, [603, -187, 178]), giant: { mood: 'hunting', sees: true, prey: 1, grip: 0.12, hand: { x: 603, y: -185, z: 178 } }, wait: 3000 },
  'giant-pluck': { ...there(603, -190, 159, [603, -187.5, 172]), giant: { mood: 'hunting', sees: true, prey: 1, grip: 0.12, hand: { x: 603, y: -187, z: 170 } }, wait: 3000 },
  'giant-holds': { at: [0, 0, 0], own: [11, 3, 13], out: true, me: swimmer, yaw: Math.PI / 2 - 0.55, pitch: -0.12, craft: { x: 603, y: -186, z: 190, heading: 0, clock: 12 }, giant: { mood: 'holding', grip: 1, prey: 0, hand: { x: 603, y: -185.1, z: 194.7 } }, wait: 4000 },
  'giant-holds-loft': { at: [-3.0, 3.75, 1.5], yaw: Math.PI, pitch: 0, craft: { x: 603, y: -186, z: 190, heading: 0, clock: 12 }, giant: { mood: 'holding', grip: 1, prey: 0, hand: { x: 603, y: -185.1, z: 194.7 } }, wait: 4000 },
  'giant-holds-hold': { at: [2.3, 1.4, -2.2], yaw: 0, pitch: 0, craft: { x: 603, y: -186, z: 190, heading: Math.PI, clock: 12 }, giant: { mood: 'holding', grip: 1, prey: 0, hand: { x: 603, y: -185.1, z: 194.7 } }, wait: 4000 },
  'giant-reach-hold': { at: [2.3, 1.4, -2.2], yaw: 0, pitch: 0, craft: { x: 603, y: -186, z: 165, heading: Math.PI, clock: 12 }, giant: { mood: 'hunting', sees: true, prey: 0, grip: 0.12, hand: { x: 603, y: -184, z: 183 } }, wait: 4000 },
  'giant-holds-pilot': { at: [9.6, 1.35, 0.1], yaw: -WEST, pitch: 0.05, craft: { x: 603, y: -186, z: 190, heading: WEST, clock: 12 }, giant: { mood: 'holding', grip: 1, prey: 0, hand: { x: 598.3, y: -185.1, z: 190 } }, wait: 4000 },
  'giant-tooth': { ...there(601.8, -204.4, 169.8, [604, -205.6, 172]) },
  'hunter-bow-near': { at: [9.6, 1.35, 0.1], yaw: -WEST, pitch: 0.0, craft: { x: 20, y: -26, z: 0 }, hunter: { x: 37, y: -25, z: -8.5, heading: -WEST, mood: 'hunting', act: 'brush' }, wait: 1500 },
  'hunter-head': { ...afield(430, 150, 9, 0, 0), hunter: { x: 431.5, y: groundAt(430, 150) + 9.4, z: 146, heading: 0.1, mood: 'stalking', act: 'poise' } },
  'hunter-ribs': { ...afield(430, 150, 9, 0, 0), hunter: { x: 436.5, y: groundAt(430, 150) + 9.4, z: 145.5, heading: 0, mood: 'stalking', act: 'stalk' } },
  'hunter-mouth': { ...afield(430, 150, 9, 0, 0), hunter: { x: 430.3, y: groundAt(430, 150) + 9.0, z: 144.5, heading: WEST, mood: 'stalking', act: 'lunge' } },
  'own-carry': { ...there(596, -152, 128, [601, -148.6, 124]), carry: [[13, [-1]]] },
  'own-heavy': { ...there(596, -157.6, 129, [595, -158.6, 126.5]), carry: [[7, [-1]]] },
  shared: { ...there(596, -152, 131, [600.4, -152.4, 126.6]), carry: [[8, [0, 1]]], crew: [{ x: -1.6, y: -8, z: 3.4, yaw: 0.2, out: true, hold: { suit: 1, lamp: true } }, { x: -0.6, y: -8, z: 2.4, yaw: 1.1, out: true, hold: { suit: 2, lamp: true } }] },
  cable: { ...there(595.5, -151.5, 129, [600.4, -151, 124]), trip: { rope: { x: 0, y: 0, z: 0, by: 0, piece: 8, long: 13 } } },
  rope: { at: [-1.6, -5.4, 4.4], yaw: -0.75, pitch: -0.02, out: true, craft: course(0.22, 62), wait: 1300 },
  // What comes of it.
  'hold-pen': { at: [1.5, 1.4, 0.9], yaw: -WEST - 0.42, pitch: -0.22, trip: { job: 2, stowed: HAUL } },
  'hold-all': { at: [2.0, 1.75, 2.0], yaw: -WEST, pitch: -0.62, trip: { job: 2, stowed: [16, 17, 15, 14, 13, 12, 10, 9, 8, 7] } },
  'hold-few': { at: [0.2, 1.35, 0.2], yaw: -WEST - 0.1, pitch: -0.12, trip: { job: 0, stowed: [0, 1, 2] }, crew: [{ x: 2.65, y: 0, z: -1.45, yaw: -WEST, buttons: BUTTON.use, pitch: -0.6 }] },
  'own-winch': { at: [0, 0, 0], yaw: -WEST, pitch: -0.42, own: [2.6, 0, -1.45], trip: { rope: { x: 0, y: 0, z: 0, by: 0, piece: 8, long: 14 } } },
  'own-dump': { at: [0, 0, 0], yaw: -WEST, pitch: 0.1, own: [3.0, 0, 0.95], trip: { stowed: HAUL } },
  home: { at: [0, 0, 0], yaw: -WEST, pitch: 0, own: [5, 0.5, 0], wait: 5000, world: { lostAt: Infinity }, trip: { phase: 'home', job: 2, bank: 545, trips: 1, stowed: HAUL, result: { seconds: 1934, stowed: HAUL, worth: 279, pay: 160, purse: 0, gnomes: null, dumped: 0, mended: 31, woken: 3, left: [2], ready: [], tally: [tally(0, { steered: 1100, hammered: 40 }), tally(1, { hammered: 260, floored: 4 }), tally(2, { outside: 300, hauled: 9, deaths: 2 })] } } },
  'home-poor': { at: [0, 0, 0], yaw: -WEST, pitch: 0, own: [5, 0.5, 0], wait: 5000, world: { lostAt: Infinity }, trip: { phase: 'home', job: 2, bank: 23, trips: 2, stowed: [0, 1], result: { seconds: 700, stowed: [0, 1], worth: 23, pay: 0, purse: 0, gnomes: null, dumped: 6, mended: 4, woken: 0, left: [], ready: [], tally: [tally(0, { pumped: 100 }), tally(1, {})] } } },
  // Getting ready to go.
  suits: { at: [-0.4, -1.4, -1.95], yaw: WEST + 0.6, pitch: -0.15 },
  'suits-port': { at: [-0.4, -1.4, 1.95], yaw: WEST - 0.6, pitch: -0.15 },
  pot: { at: [0.75, -1.35, -2.0], yaw: WEST + 1.1, pitch: -0.12, crew: [{ x: -0.75, y: -2.6, z: 0, yaw: 0, hold: { suit: 0, lock: Math.round(LOCK_STEPS * 0.5) } }, { x: -1.0, y: -2.6, z: -1.5, yaw: -0.9, hold: { suit: 1 } }] },
  'own-suit': { at: [0, 0, 0], yaw: WEST + 1.2, pitch: -0.1, own: [0.8, -2.6, -1.4], me: { suit: 0, lamp: true } },
  'own-pot': { at: [0, 0, 0], yaw: 0.3, pitch: -0.1, own: [POT.x, LOW, POT.z], me: { suit: 0, lamp: true, lock: Math.round(LOCK_STEPS * 0.5) }, wait: 1300 },
  'own-pot-full': { at: [0, 0, 0], yaw: 0.3, pitch: 0.1, own: [POT.x, LOW, POT.z], me: { suit: 0, lamp: true, lock: Math.round(LOCK_STEPS * 0.12) }, wait: 1300 },
  under: { at: [3.0, 0.7, 0.9], yaw: WEST - 0.1, pitch: 0.12, wet: { helm: 1.9, hold: 1.9, lock: 9, stores: 9, engine: 4.4 }, wait: 3500, crew: [{ x: 0.8, y: 0.6, z: 1.3, yaw: -1.4 }] },
};

const tours = process.argv.find((a) => a.startsWith('--sub'));
const portraits = process.argv.find((a) => a.startsWith('--goblins'));
const webgl = process.argv.includes('--webgl');
const out = resolve(process.argv.slice(2).find((a) => !a.startsWith('--')) ?? 'shots');
mkdirSync(out, { recursive: true });

const server = await startServer({ port: 0, dev: true, docked: false });
const chrome = await openChrome();
const timers: NodeJS.Timeout[] = [];
const bots: Session[] = [];
try {
  const page = (await chrome.pages())[0]!;
  const problems: string[] = [];
  page.on('console', (m) => {
    if (m.type() === 'error' || m.type() === 'warn') problems.push(m.text());
    else if (m.text().startsWith('Drawing')) console.log(m.text());
  });
  page.on('pageerror', (e) => problems.push(String(e)));
  const shot = async (name: string) => {
    await page.screenshot({ path: join(out, `${name}.png`) as `${string}.png` });
    console.log(join(out, `${name}.png`));
  };

  const speed = async (seconds: number) => {
    const before = await page.evaluate('window.grotworks.frames()') as number;
    await sleep(seconds * 1000);
    return ((await page.evaluate('window.grotworks.frames()') as number) - before) / seconds;
  };

  await page.goto(`http://127.0.0.1:${server.port}/?debug${webgl ? '&webgl' : ''}`);
  await page.waitForFunction('window.grotworks?.frames() > 30', { timeout: 100_000 }).catch((error) => {
    throw new Error(`The game never started drawing. ${problems.join('\n')}`, { cause: error });
  });
  if (process.argv.includes('--room')) {
    await page.evaluate('document.getElementById("menu").style.display = "none"');
    for (const [name, spot] of Object.entries(SPOTS)) {
      await page.evaluate(`window.grotworks.view.still = ${JSON.stringify(spot)}`);
      await sleep(400);
      await shot(name);
      console.log(`  ${(await speed(0.8)).toFixed(0)} frames a second`);
    }
  } else if (tours) {
    const chosen = tours.split('=')[1]?.split(',');
    await page.evaluate('document.getElementById("start").click()');
    await page.waitForFunction('window.grotworks.session.status === "playing"');
    const crew = await page.evaluate('window.grotworks.session.crew') as string;
    await page.evaluate('document.getElementById("menu").style.display = "none"');
    // The mark at a gun is part of the picture, though the mouse is not caught.
    await page.evaluate('new MutationObserver(() => { const d = document.getElementById("dot"); const gun = d.classList.contains("gun"); if (d.hidden === gun) d.hidden = !gun; }).observe(document.getElementById("dot"), { attributes: true })');
    const { world } = server.crews.get(crew)!;
    world.leaking = world.mortal = world.prowling = world.teeming = false;
    world.clingy = world.undersea.sparking = false;
    let sharks: Shark[] = [];
    Object.defineProperty(world.sharks, 'all', { get: () => sharks });
    world.sharks.step = () => null;
    const { lampjaws } = world.undersea;
    lampjaws.step = () => ({ bitten: null, window: null });
    const giant = world.undersea.watcher;
    giant.step = () => ({ caught: null, squeeze: false });
    world.ticks.step = () => [];
    let wild: Creature[] = [];
    Object.defineProperty(world.wildlife, 'all', { get: () => wild });
    let held: [object, object][] = [];
    timers.push(setInterval(() => { for (const [to, fields] of held) Object.assign(to, fields); }, 10));
    // Play the sound, muted by Chrome, to be sure it runs and is neither silent nor clipping.
    await page.evaluate(`{
      const { sound } = window.grotworks;
      sound.start();
      const meter = sound.context.createAnalyser();
      sound.out.connect(meter);
      const wave = new Float32Array(meter.fftSize);
      window.loudest = 0;
      setInterval(() => { meter.getFloatTimeDomainData(wave); for (const v of wave) window.loudest = Math.max(window.loudest, Math.abs(v)); }, 40);
    }`);
    const acts = [{ buttons: 0, yaw: 0, pitch: 0 }, { buttons: 0, yaw: 0, pitch: 0 }];
    for (const act of acts) {
      const bot = new Session({ url: `ws://127.0.0.1:${server.port}` });
      bots.push(bot);
      bot.join(crew);
      while (bot.status !== 'playing') await sleep(10);
      timers.push(setInterval(() => bot.step(act.buttons, act.yaw, act.pitch), 1000 / 30));
    }
    // The player's own goblin waits out of shot.
    for (const [i, bot] of bots.entries()) bot.rename(['Grizelda', 'Sir Bilgewater'][i]!);
    const me = await page.evaluate('window.grotworks.session.id') as number;
    for (const [name, asked] of Object.entries(TOURS).filter(([name]) => !chosen || chosen.includes(name))) {
      // The world alters what it is given, and two pictures may be given the same.
      const tour = structuredClone(asked);
      world.leaks.length = 0;
      held = [];
      Object.assign(world, { air: 1, loss: null, lostAt: 0 });
      world.choose(tour.trip?.mission ?? 'dive');
      const { level } = world;
      world.voyage.reset();
      Object.assign(world.voyage.is, { phase: 'dive', job: -1, bank: 0, trips: 0, owned: [] }, tour.trip);
      if (tour.trip) held.push([world.voyage.is, tour.trip]);
      for (const i of tour.trip?.stowed ?? []) world.voyage.is.pieces[i]!.at = 'hold';
      Object.assign(world.craft, launch(), tour.craft);
      if (tour.craft) held.push([world.craft, tour.craft]);
      if (level.kind === 'plane' && world.voyage.is.phase !== 'dock') {
        const from = performance.now();
        const plane = tour.plane ?? ALOFT;
        // The clock has to go on, or the clouds would not drift nor anything be fed.
        held.push([world.raiding.is, { ...plane, get clock() { return (plane.clock ?? 0) + (performance.now() - from) / 1000; }, get engines() { return structuredClone(plane.engines); }, get turrets() { return tour.shoots ? [0, 1, 2].map(() => ({ aim: tour.shoots![0], lift: tour.shoots![1], heat: 0.6, jammed: false, bangs: Math.floor(performance.now() / 140) })) : mounted(); }, get lines() { return (tour.tows ?? []).map(([who, long]) => ({ id: who < 0 ? me : bots[who]!.id, long, part: 0.3 })); } }]);
      }
      Object.assign(world.hunter, new Prowler(Math.random).is, tour.hunter);
      if (tour.hunter) held.push([world.hunter, tour.hunter]);
      const [cos, sin] = [Math.cos(world.craft.heading), Math.sin(world.craft.heading)];
      wild = (tour.wild ?? []).map(([species, ahead, up, aside, heading], i) => ({
        id: performance.now() * 10 + i, species, x: world.craft.x + ahead * cos - aside * sin, y: world.craft.y + up, z: world.craft.z + ahead * sin + aside * cos, heading: heading + world.craft.heading, pitch: 0, size: 1, cries: 0, afraid: false,
      }));
      Object.assign(giant.is, new Watcher().is, tour.giant);
      if (tour.giant) held.push([giant.is, tour.giant]);
      const { grid } = world.undersea;
      const { fires } = level.kind === 'plane' ? world.raiding : world.undersea;
      Object.assign(grid, freshGrid(), tour.grid);
      if (tour.grid) held.push([grid, tour.grid]);
      for (const [i, box] of Object.entries(tour.boxes ?? {})) held.push([grid.boxes[Number(i)]!, box]);
      fires.all.length = 0;
      fires.smoke.fill(0);
      for (const [x, y, z, size] of tour.fires ?? []) held.push([fires.light(x, y, z, size)!, { size }]);
      for (const [name, much] of Object.entries(tour.smoke ?? {})) held.push([fires.smoke, { [level.rooms.findIndex((r) => r.name === name)]: much }]);
      if (tour.ping) world.ping();
      world.racing.hold();
      world.racing.reset();
      Object.assign(world.racing, { weather: tour.sea?.storm ?? 0 });
      Object.assign(world.racing.is, { heading: tour.sea?.heading ?? 0, ...(tour.sea?.clock === undefined ? {} : { clock: tour.sea.clock }) });
      // The sea stays outside unless it is what the picture is of.
      Object.assign(world.racing, { breaking: !!tour.boards });
      world.racing.is.rogue = tour.rogue === undefined ? null : { id: performance.now(), x: 0, z: 0, way: 3, at: world.racing.is.clock + tour.rogue, high: TUNING.ocean.rogue.high };
      world.racing.is.gust = tour.gust === undefined ? null : { id: 1, at: world.racing.is.clock + tour.gust };
      if (tour.ship) {
        Object.assign(world.racing.is, tour.ship);
        held.push([world.racing.is, tour.ship]);
      }
      if (tour.gnomes) {
        world.racing.is.gnomes = Object.assign(world.racing.rival.is, tour.gnomes);
        held.push([world.racing.rival.is, tour.gnomes]);
      }
      if (tour.sea?.stopped) held.push([world.racing.is, { clock: tour.sea.clock }]);
      for (const p of world.players.values()) Object.assign(p, { breath: 1, dead: null, back: 0, climbing: 0, out: false, lock: 0, suit: -1, load: 0, lamp: false, armed: false, jab: 0, adrift: false, post: -1, ladder: -1, practice: unpractised() });
      if (tour.dart) {
        const [ahead, up, aside, way] = tour.dart;
        // Made afresh every step, or it would fly off before the picture.
        held.push([world.undersea, { get darts() { return [{ id: 1, by: 0, age: 0.1, ...toWorld(world.craft, { x: ahead, y: up, z: aside }), vx: Math.cos(way + world.craft.heading) * 17, vy: 0, vz: Math.sin(way + world.craft.heading) * 17 }]; } }]);
      }
      world.octopuses.all.splice(0, Infinity, ...(tour.clinging ?? []).map(([seat, far, hurt], i) => ({ id: performance.now() * 10 + i, seat, far, hurt: hurt ?? 0, mood: far ? 'coming' as const : 'clinging' as const })));
      sharks = (tour.sharks ?? []).map(([ahead, up, aside, heading, mood], i) => ({ id: performance.now() * 10 + i, ...toWorld(world.craft, { x: ahead, y: up, z: aside }), heading: heading + world.craft.heading, pitch: 0, mood, prey: 0 }));
      Object.assign(lampjaws.is, { mood: tour.jaws ? 'hunting' : 'away', interest: 1, fish: (tour.jaws ?? []).map(([ahead, up, aside, heading, mood], i) => ({ id: performance.now() * 10 + i, ...toWorld(world.craft, { x: ahead, y: up, z: aside }), heading: heading + world.craft.heading, pitch: 0, mood })) });
      world.ticks.all.splice(0, Infinity, ...(tour.ticks ?? []).map(([spot, fat, loose], i) => ({ id: 9000 + i, spot, fat, loose: loose ?? 0, far: 0, mood: 'feeding' as const })));
      world.open.fill(true);
      for (const i of tour.shut ?? []) world.open[i] = false;
      for (const [i, room] of level.rooms.entries()) world.volumes[i] = volumeAt(room, room.floor + (tour.wet?.[room.name] ?? 0));
      for (const l of tour.leaks ?? []) {
        const p = level.panels[l.panel]!;
        Object.assign(world.addLeak(spotOn(p, l.along, l.up, level.hull))!, { size: l.size, fixed: l.fixed ?? 0, rags: l.rags ?? 0, iron: !!l.iron, needs: level.kind === 'ship' || l.fitted || l.fixed ? null : l.iron ? 'plate' : 'plank' });
      }
      world.patches.length = 0;
      for (const [i, m] of (tour.mended ?? []).entries()) world.patches.push({ id: Math.round(performance.now()) + i, ...spotOn(level.panels[m.panel]!, m.along, m.up, level.hull), iron: m.iron });
      for (const [i, bot] of bots.entries()) {
        const place: NonNullable<Tour['crew']>[number] = tour.crew?.[i] ?? (level.kind === 'ship' ? { x: -8 - i, y: 0, z: 1.6, yaw: 0 } : level.kind === 'plane' ? level.aboard[i]! : { x: 5 + i, y: SUB.rooms[0]!.floor, z: -2, yaw: 0 });
        const spot = { x: place.x, y: place.y ?? 0, z: place.z };
        const out = 'out' in place && !!place.out;
        const fixed = out ? { ...toWorld(world.pose, spot), out } : spot;
        Object.assign(world.players.get(bot.id)!, { ...fixed, vx: 0, vy: 0, vz: 0, down: place.down ? 150 : 0 });
        if (out) held.push([world.players.get(bot.id)!, { ...fixed, vx: 0, vy: 0, vz: 0 }]);
        Object.assign(acts[i]!, { yaw: place.yaw - (out ? world.pose.heading : 0), pitch: place.pitch ?? 0, buttons: place.buttons ?? 0 });
      }
      const player = await page.evaluate('window.grotworks.session.id') as number;
      Object.assign(world.slope, { x: 0, z: 0 }, tour.slope);
      if (tour.slope) held.push([world.slope, tour.slope]);
      for (const [i, l] of world.loose.entries()) Object.assign(l, laid(level.loose[i]!, i), i === tour.holds?.[0] ? { by: tour.holds[1] < 0 ? player : bots[tour.holds[1]]!.id, full: !!tour.full } : {});
      for (const [who, kind] of [[player, tour.mine], ...bots.map((b, i) => [b.id, tour.carries?.[i]] as const)] as const) {
        const item = kind && world.loose.find((l) => l.kind === kind && l.by <= 0);
        if (item) item.by = who;
      }
      for (const [i, [x, y, z, yaw]] of (tour.stowaways ?? []).entries()) Object.assign(world.loose.filter((l) => l.kind === 'gnome')[i]!, { x, y, z, yaw, by: 0, still: false });
      const { lures } = world.undersea;
      lures.left.splice(0, Infinity, ...tour.hooks ?? TUNING.lures.many);
      lures.all.length = 0;
      held.push([lures, { rest: tour.tube ?? 0 }]);
      for (const [kind, ahead, up, aside, age, bitten] of tour.lures ?? []) {
        lures.rest = 0;
        lures.launch(world.craft, kind);
        const spot = toWorld(world.craft, { x: ahead, y: up, z: aside });
        const from = Date.now();
        held.push([lures.all.at(-1)!, { ...spot, heading: world.craft.heading + 0.6, get age() { return age + (Date.now() - from) / 1000; }, get left() { return bitten ? 5 : 20; } }]);
      }
      world.undersea.rack = [...tour.rack ?? TUNING.parts.racks];
      if (tour.world) held.push([world, tour.world]);
      if (tour.me) held.push([world.players.get(player)!, tour.me]);
      for (const [i, bot] of bots.entries()) if (tour.crew?.[i]?.hold) held.push([world.players.get(bot.id)!, tour.crew[i].hold]);
      const still = tour.own ? null : { at: tour.at, yaw: tour.yaw, pitch: tour.pitch, out: tour.out };
      const [x, y, z] = tour.own ?? (level.kind === 'ship' ? [-9, 0, -2] : level.kind === 'plane' ? [6.6, -0.45, 0.55] : [10, 0, -0.8]);
      const spot = tour.own && tour.out ? { ...toWorld(world.pose, { x, y, z }), out: true } : { x, y, z };
      Object.assign(world.players.get(player)!, { ...spot, vx: 0, vy: 0, vz: 0, down: 0 });
      if (tour.own && tour.out) held.push([world.players.get(player)!, spot]);
      for (const [piece, by] of tour.carry ?? []) {
        const who = by.map((i) => (i < 0 ? player : bots[i]!.id));
        const hands = who.map((id) => heldAt(world.players.get(id)!));
        const middle = LOOT[world.trip.mission][piece]!.heavy && who.length < 2 ? {} : { x: hands.reduce((s, h) => s + h.x, 0) / who.length, y: hands.reduce((s, h) => s + h.y, 0) / who.length, z: hands.reduce((s, h) => s + h.z, 0) / who.length };
        for (const id of who) world.voyage.grab(id, piece);
        Object.assign(world.voyage.is.pieces[piece]!, middle);
      }
      if ((tour.trip?.rope?.piece ?? -1) >= 0) Object.assign(world.voyage.is.pieces[tour.trip!.rope!.piece]!, toWorld(world.pose, level.kind === 'ship' ? { x: 5.4, y: -6.5, z: 5 } : { x: 0.6, y: -11, z: 0.8 }));
      // Going out swings the controls round to the world's directions, so let that happen first.
      // So does letting go of E, or the next thing would not feel it.
      await page.evaluate('window.grotworks.controls.take = () => 0');
      await sleep(250);
      const swing = tour.own && tour.out ? world.pose.heading : 0;
      await page.evaluate(`{
        const { view, controls, mirror } = window.grotworks;
        mirror.open = ${!!tour.mirror};
        view.still = ${JSON.stringify(still)};
        view.sparks = ${tour.sparks ?? 0};
        Object.defineProperty(controls, 'captured', { value: ${!!tour.own}, configurable: true });
        Object.assign(controls, { yaw: ${tour.yaw - swing}, pitch: ${tour.pitch}, take: () => ${tour.use || name === 'own-hammer' ? BUTTON.use : 0} });
      }`);
      await sleep(tour.wait ?? 900);
      await shot(name);
      console.log(`  ${[player, ...bots.map((b) => b.id)].map((id) => world.players.get(id)!).map((p) => `${p.task ?? 'nothing'} ${p.at?.kind ?? ''} ${p.post}`).join(', ')}`);
      console.log(`  loudest sound ${(await page.evaluate('(() => { const l = window.loudest; window.loudest = 0; return l; })()') as number).toFixed(2)}`);
      console.log(`  ${(await speed(0.5)).toFixed(0)} frames a second`);
    }
  } else if (portraits) {
    const chosen = portraits.split('=')[1]?.split(',');
    const wanted = (name: string) => !chosen || chosen.includes(name);
    await page.evaluate('document.getElementById("menu").style.display = "none"');
    // Taking a picture is slow, so movement is stopped at the exact moment wanted.
    await page.evaluate(`{
      const { view } = window.grotworks;
      const draw = view.draw.bind(view);
      window.stopIn = Infinity;
      let clock = 0;
      view.draw = (self, look, others, time, dt) => {
        const step = Math.min(dt, window.stopIn);
        window.stopIn -= step;
        clock += step;
        draw(self, look, others, clock, step);
      };
    }`);
    const stopAfter = async (ms: number) => {
      await page.evaluate(`window.stopIn = ${ms / 1000}`);
      await page.waitForFunction('window.stopIn <= 0');
    };
    let id = 100;
    for (const [name, scene] of Object.entries(GOBLINS).filter(([name]) => wanted(name))) {
      const cast = scene.cast.map((c) => ({
        id: id++, practice: c.practice ?? unpractised(), look: c.look, guise: c.guise ?? CLASSIC[c.look], armed: false, lamp: false, post: -1, at: null, task: null, sign: c.sign ?? 0, signing: c.sign ? Math.round(TUNING.goblin.signSeconds / STEP) : 0, out: false, adrift: false, lock: 0, down: 0, dead: null, suit: c.suit ?? -1, ladder: -1, climbing: 0, load: 0, work: 0, x: c.x, y: c.air ? 0.4 : 0, z: c.z, yaw: c.yaw, pitch: c.pitch ?? 0, seq: 0, awake: !c.asleep, crouched: !!c.crouched,
        grounded: !c.air, vx: -Math.sin(c.yaw) * (c.speed ?? 0), vy: c.air ? -2 : 0, vz: -Math.cos(c.yaw) * (c.speed ?? 0),
      }));
      const moods = cast.map((c, i) => [c.id, scene.cast[i]!.mood ?? {}]);
      await page.evaluate(`{
        const { view } = window.grotworks;
        view.still = ${JSON.stringify({ at: scene.at, yaw: scene.yaw, pitch: scene.pitch })};
        view.cast = ${JSON.stringify(cast)};
        view.moods.clear();
        for (const [id, mood] of ${JSON.stringify(moods)}) view.moods.set(id, mood);
      }`);
      if (scene.sound) {
        await stopAfter(500);
        await page.evaluate(`window.grotworks.view.hear(${JSON.stringify({ x: scene.sound[0], y: scene.sound[1], z: scene.sound[2] })}, 1.5)`);
      }
      if (scene.getUp) {
        await stopAfter(1400);
        await page.evaluate('window.grotworks.view.moods.clear()');
      }
      await stopAfter(scene.wait ?? 700);
      await shot(name);
    }
    await page.evaluate('window.stopIn = Infinity; Object.assign(window.grotworks.view, { still: null, cast: [] })');
    const own = Object.entries(HANDS).filter(([name]) => wanted(name));
    if (own.length) {
      await page.evaluate('document.getElementById("start").click()');
      await page.waitForFunction('window.grotworks.session.status === "playing"');
    }
    for (const [name, { yaw, pitch, mood, buttons }] of own) {
      await page.evaluate(`{
        const { view, controls, session } = window.grotworks;
        Object.assign(controls, { yaw: ${yaw}, pitch: ${pitch}, tapped: ${buttons ?? 0}, take: () => ${buttons ?? 0} });
        view.moods.set(session.id, ${JSON.stringify(mood ?? {})});
      }`);
      await sleep(buttons ? 380 : 700);
      await shot(name);
    }
  } else {
    await shot('1-menu');
    await page.click('#start');
    await page.waitForFunction('window.grotworks.session.status === "playing"');
    const crew = await page.evaluate('window.grotworks.session.crew') as string;
    await shot('2-aboard');

    // Standing, pacing and crouching crewmates.
    const acts = [
      () => ({ buttons: 0, yaw: 1.3 }),
      (t: number) => ({ buttons: BUTTON.forward, yaw: t % 2.4 < 1.2 ? 1.57 : -1.57 }),
      () => ({ buttons: BUTTON.crouch, yaw: -0.8 }),
    ];
    for (const act of acts) {
      const bot = new Session({ url: `ws://127.0.0.1:${server.port}` });
      bots.push(bot);
      bot.join(crew);
      while (bot.status !== 'playing') await sleep(10);
      timers.push(setInterval(() => {
        const { buttons, yaw } = act(performance.now() / 1000);
        bot.step(buttons, yaw, 0);
      }, 1000 / 30));
    }
    // The menu is hidden by hand: capturing the mouse would take it from whoever is at the desk.
    await page.evaluate('document.getElementById("menu").style.display = "none"');
    const look = (yaw: number, pitch: number) =>
      page.evaluate(`Object.assign(window.grotworks.controls, { yaw: ${yaw}, pitch: ${pitch} })`);
    await look(-1.45, -0.05);
    await sleep(1200);
    await shot('3-crew');
    await look(-2.6, -0.1);
    await sleep(500);
    await shot('4-corner');
    await look(0.9, 0);
    await sleep(500);
    await shot('5-crates');

    bots[0]!.leave();
    await look(-1.45, -0.05);
    await sleep(1500);
    await shot('6-asleep');

    console.log(`${(await speed(3)).toFixed(0)} frames a second`);
  }
  console.log(problems.length ? `Browser problems:\n${[...new Set(problems)].join('\n')}` : 'No browser errors or warnings');
} finally {
  timers.forEach(clearInterval);
  bots.forEach((b) => b.leave());
  await chrome.close();
  await server.close();
}
