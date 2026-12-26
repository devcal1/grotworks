import { type Box, box, standing } from './boxes.ts';
import { type Berth, BERTHS, GATHER, shoreFor } from './dock.ts';
import { TUNING } from '../tuning.ts';
import { type Hull, type Mount, mountAt, ROUND } from './hull.ts';

export type { Box, BoxKind } from './boxes.ts';

/**
 * What a vessel is made of, and the sub. The ship is in ship.ts, and the aeroplane in plane.ts.
 * The space goblins walk in. All coordinates are relative to the sub, never the world, so
 * walking is identical whether or not the sub is moving. Y is up from the middle deck; yaw 0
 * faces -Z. The bow is +X. Three decks inside a round hull (hull.ts):
 *
 *            sonar nest | crew loft
 *   engine | gallery    | hold          | helm )
 *   engine              | lock | stores
 *
 * The Blender scripts in art/ build every room from this file, so run `npm run art -- room` after changing
 * HELM, and `npm run art --` with a room's name after changing anything in it.
 */
/** Somewhere to take hold of controls: where to stand, which way to face, and what to look at. */
export interface Post { kind: 'helm' | 'sonar' | 'ballast' | 'wheel' | 'sails' | 'cannon' | 'harpoon' | 'thrower' | 'yoke' | 'sight' | 'turret'; /** Which of the ship's guns it points, or -1 for the one in her bow. These are taken by way of the gun. */ gun?: number; /** Or which of her bolt throwers. */ thrower?: number; /** Or which of the aeroplane's turrets, by its place in TURRETS. */ turret?: number; x: number; y: number; z: number; yaw: number; at: { x: number; y: number; z: number } }

export interface Fittings {
  /** Round windows, and the way each faces into the room. The great one in the bow is HELM.bow. */
  portholes: (Mount & { radius: number })[];
  /** Hook on the ceiling, and how far below it the flame hangs. Live ones cast moving shadows. */
  lanterns: { x: number; y: number; z: number; rope: number; live: boolean; tint?: string; /** Candela, if not the usual. */ power?: number }[];
}

/** A space that fills with water as one. The hull rounds off its corners. */
export interface Room {
  name: string;
  x0: number; x1: number;
  floor: number;
  /** The highest water can stand. */
  ceiling: number;
  /** What rounds off its sides. */
  hull: Hull;
  /** So far from any sea that no water ever stands in it. */
  dry?: true;
  /** How far out it goes to each side, if that is further than any body does. */
  wide?: number;
}

/** A doorway between two rooms on one deck, with a hatch that shuts it. */
export interface Hatch extends Omit<Box, 'kind'> {
  /** The rooms aft and forward of it. */
  rooms: [number, number];
  /** Which side it swings to when open. */
  swings: -1 | 1;
}

/** A hole in a deck that a ladder goes through and water falls down. `y1` is the upper floor. */
export interface Opening extends Omit<Box, 'kind'> {
  /** The rooms below and above. The same room twice where a gallery hangs in a tall one. */
  rooms: [number, number];
}

/** What shuts an opening: neither goblins nor water get past it. `opening` is which. */
export interface Cover extends Omit<Box, 'kind'> { opening: number }

/** A grating low in a wall with no door, or a doorway without one, which nobody can shut. `rooms` are aft and forward of it. */
export interface Drain extends Omit<Box, 'kind'> { rooms: [number, number] }

/** A ladder along the aft edge of its openings. Climbers hang at (x, z) and face aft, or towards the bow if `fore`. */
export interface Ladder {
  x: number; z: number;
  y0: number; y1: number;
  /** Decks it passes or ends at, above its foot. */
  stops: number[];
  fore?: true;
  /** Does it stand in the way of people going past? Then nobody climbs it but by looking up or jumping. */
  passed?: true;
  /** Does it come out where there is only room to crawl? */
  low?: true;
}

/** A stretch of outer hull that can spring a leak. `side` is -1 for port, 1 for starboard. */
export interface Panel { room: number; side: -1 | 1; x0: number; x1: number; y0: number; y1: number }

export type LooseKind = 'cask' | 'crate' | 'keg' | 'box' | 'bucket' | 'bottle' | 'plank' | 'pan' | 'boot' | 'duck' | 'buoy' | 'fish' | 'skull' | 'ball' | 'charge' | 'harpoon' | 'plate' | 'coil' | 'drummer' | 'flare' | 'brick' | 'gnome';

/** What every vessel has, whichever mission it is for. */
interface Vessel {
  hull: Hull;
  /** Everything solid, the dock included. */
  boxes: Box[];
  spawns: { x: number; y: number; z: number; yaw: number }[];
  rooms: Room[];
  hatches: Hatch[];
  openings: Opening[];
  /** Covers come after hatches wherever there is a list of which are open. */
  covers: Cover[];
  drains: Drain[];
  ladders: Ladder[];
  panels: Panel[];
  /** The middle of each pump's crank, the way it faces, and the one room it draws from; -1 for whichever low room is fullest. */
  pumps: { x: number; y: number; z: number; yaw: number; room: number }[];
  posts: Post[];
  /** The barrel that new goblins climb out of: the middle of its lid, its foot, and the way it faces. */
  spares: { x: number; y: number; z: number; foot: number; yaw: number };
  /** Where each diving suit hangs, if she carries any. */
  pegs: { x: number; y: number; z: number }[];
  /** Where goblins land when they come aboard. */
  aboard: { x: number; y: number; z: number; yaw: number }[];
  /** Where it lies ashore, and where the crew gathers there. */
  dock: Berth & { spawns: { x: number; y: number; z: number; yaw: number }[] };
  /** `stored` ones are nowhere until somebody takes one from where they are kept. */
  loose: { kind: LooseKind; x: number; y: number; z: number; stored?: boolean }[];
  fittings: Fittings;
}

export interface SubLevel extends Vessel {
  kind: 'sub';
  /** What hauls heavy salvage in. */
  winch: { x: number; y: number; z: number };
  /** The engine's flywheel, where it is stopped and started. */
  flywheel: { x: number; y: number; z: number };
  /** The foot of the sonar operator's chart stand. */
  chart: { x: number; z: number };
  /** The middle of the firebox's door, which faces the bow. */
  firebox: { x: number; y: number; z: number };
  /** The throttle in the helm and the ballast in the engine room: the foot of each stand. */
  levers: Record<'throttle' | 'ballast', { x: number; y: number; z: number }>;
  /** The dial that shows how much air is left, on a wall that faces the bow. */
  gauge: { x: number; y: number; z: number; radius: number };
  /** The harpoons on the wall of the lock. */
  harpoons: { x: number; y: number; z: number };
  /** The pen that salvage ends up in, and the red lever that lets it go. */
  pen: Omit<Box, 'kind'>;
  dump: { x: number; y: number; z: number };
  /** The lever that shuts every hatch, once it has been bought. On the helm's aft wall, which faces the bow. */
  slam: { x: number; y: number; z: number };
  /** The power board on the engine room's forward wall: its main lever, and a switch for each circuit. */
  board: { main: { x: number; y: number; z: number }; switches: { x: number; y: number; z: number }[] };
  /** The box each circuit runs through, in the order of its switches. Each hangs on a wall and faces `yaw`. */
  junctions: { x: number; y: number; z: number; yaw: number; room: number }[];
  /** Where each kind of part hangs in the stores, in the order of PARTS, on a wall that faces the bow. */
  racks: { x: number; y: number; z: number }[];
  /** Where drummers and flares hang in the loft, in the order of LURES, and the mouth of the tube they go out by. Both on its forward wall. */
  hooks: { x: number; y: number; z: number }[];
  tube: { x: number; y: number; z: number };
  /** Lamps hung outside, on the mast and over the screw. */
  riding: { x: number; y: number; z: number }[];
}

/** See ship.ts. */
export interface ShipLevel extends Vessel {
  kind: 'ship';
  /** What hauls heavy salvage in. */
  winch: { x: number; y: number; z: number };
  /** The middle of each cannon, two a side; the harpoon gun; and where what goes in them is kept. */
  cannons: { x: number; z: number }[];
  bowgun: { x: number; y: number; z: number };
  /** What each bolt thrower on her rail turns on. */
  throwers: { x: number; y: number; z: number }[];
  stores: { of: 'charge' | 'ball' | 'harpoon'; x: number; y: number; z: number }[];
  /** Coils of rope at the rail, for whoever falls overboard. */
  lines: { x: number; y: number; z: number }[];
  /** What the anchor's cable is wound on, and the gap in the rail where divers go over the side. */
  windlass: { x: number; y: number; z: number };
  side: { x: number; y: number; z: number };
  /** Rung to give up and go home. */
  bell: { x: number; y: number; z: number };
  mast: { x: number; z: number; top: number };
}

/** See plane.ts. */
export interface PlaneLevel extends Vessel {
  kind: 'plane';
  /** Rung to give up and go home. */
  bell: { x: number; y: number; z: number };
  /** The firebox of each engine, in the crawlways. */
  motors: { x: number; y: number; z: number }[];
  /** Where fuel bricks and boards are kept. */
  stores: { of: 'brick' | 'plank'; x: number; y: number; z: number }[];
  /** Where one stands at each bomb rack to work on it, and at the bombs waiting in the works. */
  hooks: { x: number; y: number; z: number }[];
  pile: { x: number; y: number; z: number };
  /** The hole at the very end of her tail, where lines are hauled in and things thrown out. */
  stern: { x: number; y: number; z: number };
}

export type Level = SubLevel | ShipLevel | PlaneLevel;

/** Floors of the three decks, and how thick a deck is. */
export const LOW = -2.6;
export const MID = 0;
export const TOP = 2.5;
export const THICK = 0.2;
/** Every doorway has the same lip to step over and the same low lintel. The lip is a grating that water runs through while the hatch is open. */
export const DOOR = { half: 0.6, sill: 0.12, top: 1.8 };
/** Half the width of the hole a ladder goes through. */
export const GAP = 0.45;
const WEST = Math.PI / 2;

/** Walls and decks run out past the hull, which hides their ends. */
export const WIDE = 4.6;

/** A wall across the sub from one height to another, with a doorway on each of some decks. */
export function bulkhead(x0: number, x1: number, y0: number, y1: number, decks: number[]): Box[] {
  const parts: Box[] = [];
  let from = y0;
  for (const deck of decks) {
    const [sill, top] = [deck + DOOR.sill, deck + DOOR.top];
    parts.push(box('shell', x0, from, -WIDE, x1, sill, WIDE), box('shell', x0, sill, -WIDE, x1, top, -DOOR.half), box('shell', x0, sill, DOOR.half, x1, top, WIDE));
    from = top;
  }
  return [...parts, box('shell', x0, from, -WIDE, x1, y1, WIDE)];
}

/** A deck whose top is at `y`, with square holes for ladders. */
export function deck(y: number, x0: number, x1: number, holes: { x: number; z: number }[]): Box[] {
  const parts: Box[] = [];
  let from = x0;
  for (const h of [...holes].sort((a, b) => a.x - b.x)) {
    const slab = (a: number, b: number, z0: number, z1: number) => parts.push(box('shell', a, y - THICK, z0, b, y, z1));
    slab(from, h.x - GAP, -WIDE, WIDE);
    slab(h.x - GAP, h.x + GAP, -WIDE, h.z - GAP);
    slab(h.x - GAP, h.x + GAP, h.z + GAP, WIDE);
    from = h.x + GAP;
  }
  return [...parts, box('shell', from, y - THICK, -WIDE, x1, y, WIDE)];
}

export const hatch = (rooms: [number, number], swings: -1 | 1, x0: number, x1: number, floor: number): Hatch =>
  ({ rooms, swings, x0, x1, y0: floor + DOOR.sill, y1: floor + DOOR.top, z0: -DOOR.half, z1: DOOR.half });
export const opening = (rooms: [number, number], at: { x: number; z: number }, y: number): Opening =>
  ({ rooms, x0: at.x - GAP, x1: at.x + GAP, z0: at.z - GAP, z1: at.z + GAP, y0: y - THICK, y1: y });

/** The diving pot, standing over the hatch in the lock's floor. */
export const POT = { x: -0.75, z: 0, radius: 0.55, height: 1.75 };

const MAIN = { x: 0.9, z: 0 };
const FORE = { x: 5.6, z: -1.1 };
const AFT = { x: -3.1, z: 1.4 };
/** The gallery's open edge, over the engine. */
const LEDGE = -4.2;

/** The first room, as the art scripts see it. */
export const HELM = {
  x0: 4.2, x1: 11, height: TOP - THICK,
  /** Her whole nose is glass: from `x0` on, between these heights, down one side, across the front and back up the other. */
  bow: { x0: 9.87, y0: 0.2, y1: 2.14 },
  boxes: [
    standing('wheel', 8.65, 0, 0, 0.3, 1.3, 0.7),
    // Low enough underneath that only a crouching goblin fits.
    box('tabletop', 5.7, 0.84, 2.0, 7.6, 0.94, 2.95),
    standing('leg', 5.8, 0, 2.1, 0.14, 0.84, 0.14),
    standing('leg', 7.5, 0, 2.1, 0.14, 0.84, 0.14),
    standing('leg', 5.8, 0, 2.85, 0.14, 0.84, 0.14),
    standing('leg', 7.5, 0, 2.85, 0.14, 0.84, 0.14),
  ],
  /** The opening in its aft wall. */
  doorway: { z0: -DOOR.half, z1: DOOR.half, sill: DOOR.sill, top: DOOR.top },
  /** The ladder's hole in its floor. */
  opening: { x0: FORE.x - GAP, x1: FORE.x + GAP, z0: FORE.z - GAP, z1: FORE.z + GAP },
  fittings: {
    portholes: [
      { ...mountAt(6.7, 1.35, -1), radius: 0.32 },
      { ...mountAt(8.3, 1.4, 1), radius: 0.28 },
    ],
    lanterns: [
      { x: 7.0, y: TOP - THICK, z: 0.35, rope: 0.72, live: true },
      { x: 8.6, y: TOP - THICK, z: -1.95, rope: 0.6, live: false },
      { x: 4.9, y: TOP - THICK, z: 1.8, rope: 0.66, live: false },
    ],
    /** Middle of the ship's wheel. Its axle runs along X. */
    wheel: { x: 8.5, y: 0.76, z: 0, radius: 0.42 },
  },
};

const SPARES = { x: 3.6, y: TOP + 0.95, z: -1.5, foot: TOP, yaw: Math.PI };
/** One beside the wheel, and one down in the engine room beside the flywheel. */
const LEVERS = { throttle: { x: 8.45, y: 0, z: 0.8 }, ballast: { x: -4.5, y: LOW, z: 0.98 } };
const FIREBOX = { x0: -4.75, x1: -4.15, z0: -1.5, z1: -0.84, top: LOW + 1.05 };
/** The pilot's compass, where the ballast lever once stood. */
export const BINNACLE = { x: 8.45, y: 0.86, z: -0.8 };
const CHART = { x: -6.0, z: -1.3 };
/** Against the forward wall of the hold, to starboard. Everyone who passes sees what is in it. */
const PEN = { x0: 2.2, x1: 3.86, y0: MID, y1: MID + 0.72, z0: 1.3, z1: 3.1 };
const WINCH = { x: 3.4, y: MID, z: -1.45 };
const ENGINE = { x0: -7.1, x1: -4.7 };

export const SUB: SubLevel = {
  kind: 'sub',
  hull: ROUND,
  riding: [{ x: -2.05, y: 7.5, z: 0 }, { x: -12.0, y: 4.7, z: 0 }],
  boxes: [
    ...HELM.boxes,
    standing('lever', BINNACLE.x, 0, BINNACLE.z, 0.26, BINNACLE.y, 0.26),
    ...Object.values(LEVERS).map((l) => standing('lever', l.x, l.y, l.z, 0.2, 0.7, 0.16)),
    // Decks, then walls from stern to bow.
    box('shell', -11.5, LOW - 0.6, -WIDE, 11.5, LOW, WIDE),
    ...deck(MID, LEDGE, 11.5, [AFT, MAIN, FORE]),
    ...deck(TOP, -11.5, 11.5, [AFT, MAIN]),
    box('shell', -11.5, LOW, -WIDE, -9.3, TOP - THICK, WIDE),
    box('shell', -11.5, TOP, -WIDE, -7.6, 5.2, WIDE),
    ...bulkhead(-2.4, -2.1, LOW, 5.2, [MID, TOP]),
    ...bulkhead(2.6, 2.9, LOW, MID - THICK, [LOW]),
    ...bulkhead(3.9, 4.2, MID, TOP - THICK, [MID]),
    box('shell', 8.6, LOW, -WIDE, 11.5, MID - THICK, WIDE),
    box('shell', HELM.x1, MID, -WIDE, 11.5, TOP - THICK, WIDE),
    box('shell', 7.4, TOP, -WIDE, 11.5, 5.2, WIDE),

    // Engine room. A rail along the gallery's edge, low enough to vault.
    box('engine', ENGINE.x0, LOW, -0.75, ENGINE.x1, LOW + 1.5, 0.75),
    box('firebox', FIREBOX.x0, LOW, FIREBOX.z0, FIREBOX.x1, FIREBOX.top, FIREBOX.z1),
    box('boiler', -8.65, LOW, -0.55, -7.55, 0.4, 0.55),
    standing('pump', -2.7, LOW, 0, 0.5, 0.85, 0.5),
    box('rail', LEDGE, MID, -WIDE, LEDGE + 0.08, MID + 0.7, WIDE),

    // Hold. Salvage will be stacked by the helm.
    standing('pump', -1.3, MID, 2.45, 0.5, 0.85, 0.5),
    { kind: 'pen', ...PEN },
    standing('winch', WINCH.x, WINCH.y, WINCH.z, 0.7, 0.9, 0.6),

    // Lock and stores.
    standing('pot', POT.x, LOW, POT.z, POT.radius * 2, POT.height, POT.radius * 2),
    box('rack', -2.1, LOW, -1.6, -1.8, LOW + 1.5, 1.6),

    // Sonar nest and crew loft.
    box('console', -6.75, TOP, -0.85, -6.05, TOP + 0.85, 0.85),
    standing('lever', CHART.x - 0.04, TOP, CHART.z - 0.08, 0.16, 1.4, 0.3),
    standing('spares', SPARES.x, TOP, SPARES.z, 0.72, 0.95, 0.72),
    box('bunk', 4.6, TOP, 1.6, 6.6, TOP + 0.4, 2.5),
    box('bunk', -1.6, TOP, 1.9, 0.4, TOP + 0.4, 2.8),

    ...shoreFor('dive'),
  ],
  spawns: [
    { x: 6.9, y: MID, z: 0.9, yaw: -WEST },
    { x: 7.4, y: MID, z: -1.3, yaw: WEST },
    { x: 6.8, y: MID, z: -0.4, yaw: -WEST },
    { x: 5.3, y: MID, z: 0.8, yaw: -WEST },
  ],
  rooms: [
    { name: 'helm', x0: HELM.x0, x1: HELM.x1, floor: MID, ceiling: TOP - THICK },
    { name: 'hold', x0: -2.1, x1: 3.9, floor: MID, ceiling: TOP - THICK },
    { name: 'engine', x0: -9.3, x1: -2.4, floor: LOW, ceiling: TOP - THICK },
    { name: 'lock', x0: -2.1, x1: 2.6, floor: LOW, ceiling: MID - THICK },
    { name: 'stores', x0: 2.9, x1: 8.6, floor: LOW, ceiling: MID - THICK },
    { name: 'sonar', x0: -7.6, x1: -2.4, floor: TOP, ceiling: 5 },
    { name: 'loft', x0: -2.1, x1: 7.4, floor: TOP, ceiling: 5 },
  ].map((r) => ({ ...r, hull: ROUND })),
  hatches: [
    hatch([1, 0], -1, 3.9, 4.2, MID),
    hatch([2, 1], 1, -2.4, -2.1, MID),
    hatch([3, 4], -1, 2.6, 2.9, LOW),
    hatch([5, 6], 1, -2.4, -2.1, TOP),
  ],
  openings: [
    opening([3, 1], MAIN, MID),
    opening([1, 6], MAIN, TOP),
    opening([4, 0], FORE, MID),
    opening([2, 2], AFT, MID),
    opening([2, 5], AFT, TOP),
  ],
  covers: [],
  // Either side of the suits, between the engine room and the lock, which have no door between them.
  drains: [-1, 1].map((side) => ({ rooms: [2, 3], x0: -2.4, x1: -2.1, y0: LOW, y1: LOW + 0.24, z0: side < 0 ? -2.05 : 1.62, z1: side < 0 ? -1.62 : 2.05 })),
  ladders: [
    { ...MAIN, y0: LOW, y1: TOP, stops: [MID, TOP] },
    { ...FORE, y0: LOW, y1: MID, stops: [MID] },
    { ...AFT, y0: LOW, y1: TOP, stops: [MID, TOP] },
  ],
  // Only where a goblin can stand in front and nothing hangs in the way.
  panels: [
    { room: 0, side: -1, x0: 9.0, x1: 9.6, y0: 0.4, y1: 1.5 },
    { room: 0, side: 1, x0: 9.1, x1: 9.6, y0: 0.4, y1: 1.4 },
    { room: 0, side: -1, x0: 5.6, x1: 6.3, y0: 0.4, y1: 1.5 },
    { room: 1, side: -1, x0: -0.9, x1: 1.9, y0: 0.4, y1: 1.6 },
    { room: 1, side: 1, x0: -0.5, x1: 1.8, y0: 0.4, y1: 1.6 },
    { room: 2, side: -1, x0: -3.9, x1: -3.0, y0: -2.25, y1: -1.8 },
    { room: 2, side: 1, x0: -5.5, x1: -4.2, y0: -2.25, y1: -1.8 },
    { room: 2, side: -1, x0: -3.7, x1: -2.8, y0: 0.4, y1: 1.6 },
    { room: 3, side: -1, x0: -1.4, x1: 1.6, y0: -2.25, y1: -1.8 },
    { room: 3, side: 1, x0: -1.4, x1: 1.6, y0: -2.25, y1: -1.8 },
    { room: 4, side: -1, x0: 3.4, x1: 4.7, y0: -2.25, y1: -1.8 },
    { room: 4, side: 1, x0: 4.6, x1: 5.6, y0: -2.25, y1: -1.8 },
    { room: 5, side: -1, x0: -5.4, x1: -3.2, y0: 2.9, y1: 3.6 },
    { room: 5, side: 1, x0: -5.4, x1: -3.2, y0: 2.9, y1: 3.6 },
    { room: 6, side: -1, x0: -0.6, x1: 2.6, y0: 2.9, y1: 3.6 },
    { room: 6, side: 1, x0: 1.2, x1: 3.8, y0: 2.9, y1: 3.6 },
  ],
  pumps: [{ x: -1.3, y: 0.84, z: 2.1, yaw: Math.PI, room: -1 }, { x: -3.05, y: LOW + 0.84, z: 0, yaw: -WEST, room: 2 }],
  posts: [
    { kind: 'helm', x: 7.9, y: MID, z: 0, yaw: -WEST, at: { x: 8.5, y: 0.85, z: 0 } },
    { kind: 'sonar', x: -5.62, y: TOP, z: 0, yaw: WEST, at: { x: -6.35, y: TOP + 1.2, z: 0 } },
    { kind: 'ballast', x: -3.88, y: LOW, z: 0.86, yaw: WEST, at: { x: LEVERS.ballast.x, y: LOW + 1.0, z: LEVERS.ballast.z } },
  ],
  flywheel: { x: ENGINE.x1 + 0.02, y: LOW + 0.74, z: 0 },
  firebox: { x: FIREBOX.x1 + 0.02, y: LOW + 0.62, z: (FIREBOX.z0 + FIREBOX.z1) / 2 },
  levers: LEVERS,
  chart: CHART,
  spares: SPARES,
  gauge: { x: -2.1, y: 1.6, z: 1.6, radius: 0.32 },
  pegs: [{ x: -1.7, y: LOW + 0.95, z: -1.05 }, { x: -1.7, y: LOW + 0.95, z: 1.05 }],
  harpoons: { x: 2.52, y: LOW + 1.0, z: 1.3 },
  winch: { x: WINCH.x, y: 0.75, z: WINCH.z },
  pen: PEN,
  dump: { x: 3.82, y: 1.25, z: 0.98 },
  slam: { x: 4.2, y: 1.3, z: -1.15 },
  board: { main: { x: -2.5, y: 1.0, z: -2.42 }, switches: [-2.02, -1.7, -1.38, -1.06].map((z) => ({ x: -2.5, y: 0.98, z })) },
  junctions: [
    { x: 4.2, y: 1.2, z: -1.9, yaw: WEST, room: 0 },
    { x: -2.4, y: TOP + 1.05, z: -1.5, yaw: -WEST, room: 5 },
    { x: 2.9, y: LOW + 0.85, z: -1.35, yaw: WEST, room: 4 },
    { x: 2.6, y: LOW + 0.85, z: -2.15, yaw: -WEST, room: 3 },
  ],
  racks: [1.06, 1.66, 2.16].map((z) => ({ x: 2.98, y: LOW + 1.0, z })),
  hooks: [-1.3, -1.95].map((z) => ({ x: 7.32, y: TOP + 0.85, z })),
  tube: { x: 7.1, y: TOP + 0.95, z: 1.4 },
  aboard: [0, 1, 2, 3].map((i) => ({ x: 1.9 + (i % 2) * 0.7, y: TOP, z: -0.4 + Math.floor(i / 2) * 0.9, yaw: WEST })),
  dock: { ...BERTHS.dive, spawns: GATHER },
  loose: [
    { kind: 'crate', x: 4.75, y: MID, z: 2.95 }, { kind: 'crate', x: 4.8, y: MID, z: -3.0 }, { kind: 'crate', x: 5.5, y: MID, z: 3.05 }, { kind: 'cask', x: 7.6, y: MID, z: -2.85 }, { kind: 'cask', x: 8.3, y: MID, z: -2.6 }, { kind: 'cask', x: 8.9, y: MID, z: 2.2 }, { kind: 'bucket', x: 6.4, y: MID, z: -2.6 }, { kind: 'bottle', x: 8.2, y: MID, z: 1.6 }, { kind: 'box', x: 4.8, y: MID, z: -1.8 }, { kind: 'duck', x: 6.9, y: MID, z: 1.4 }, { kind: 'pan', x: 5.3, y: MID, z: 1.7 }, { kind: 'buoy', x: 9.6, y: MID, z: 0.9 }, { kind: 'boot', x: 6.2, y: MID, z: -3.1 }, { kind: 'bottle', x: 9.7, y: MID, z: -0.9 },
    { kind: 'keg', x: 0.3, y: MID, z: 3.1 }, { kind: 'keg', x: -0.4, y: MID, z: -2.9 }, { kind: 'box', x: 1.9, y: MID, z: -1.9 }, { kind: 'crate', x: 3.3, y: MID, z: -2.9 }, { kind: 'cask', x: 2.6, y: MID, z: -3.0 }, { kind: 'cask', x: -1.6, y: MID, z: -2.9 }, { kind: 'plank', x: 0.9, y: MID, z: -2.2 }, { kind: 'plank', x: 1.3, y: MID, z: -2.4 }, { kind: 'boot', x: -0.8, y: MID, z: 1.4 }, { kind: 'skull', x: 2.0, y: MID, z: 1.0 }, { kind: 'fish', x: -1.7, y: MID, z: -1.0 },
    { kind: 'bucket', x: -2.9, y: LOW, z: -1.5 }, { kind: 'plank', x: -3.1, y: LOW, z: 0.3 }, { kind: 'boot', x: -5.4, y: LOW, z: -1.3 }, { kind: 'skull', x: -8.0, y: LOW, z: -1.0 }, { kind: 'bottle', x: -6.4, y: LOW, z: 1.1 },
    { kind: 'box', x: -3.6, y: MID, z: -2.2 }, { kind: 'pan', x: -2.9, y: MID, z: -0.9 },
    { kind: 'keg', x: -1.2, y: LOW, z: 1.2 }, { kind: 'bottle', x: 1.9, y: LOW, z: -1.3 }, { kind: 'buoy', x: 0.9, y: LOW, z: 1.5 }, { kind: 'fish', x: 0.3, y: LOW, z: -1.5 }, { kind: 'plank', x: 1.7, y: LOW, z: 0.8 },
    { kind: 'keg', x: 4.6, y: LOW, z: 1.2 }, { kind: 'bucket', x: 3.4, y: LOW, z: -1.2 }, { kind: 'cask', x: 6.9, y: LOW, z: 1.15 }, { kind: 'cask', x: 7.2, y: LOW, z: -1.15 }, { kind: 'crate', x: 7.0, y: LOW, z: 0.3 }, { kind: 'crate', x: 7.0, y: LOW, z: -0.5 }, { kind: 'box', x: 7.6, y: LOW, z: 0.8 }, { kind: 'fish', x: 6.3, y: LOW, z: 0.9 }, { kind: 'fish', x: 6.2, y: LOW, z: -0.9 }, { kind: 'pan', x: 4.3, y: LOW, z: -1.2 }, { kind: 'duck', x: 7.8, y: LOW, z: -0.4 },
    { kind: 'bottle', x: -4.2, y: TOP, z: 1.6 }, { kind: 'boot', x: -3.4, y: TOP, z: -1.9 }, { kind: 'skull', x: -5.1, y: TOP, z: -2.2 }, { kind: 'duck', x: -4.8, y: TOP, z: 2.0 },
    { kind: 'bucket', x: 2.6, y: TOP, z: 1.9 }, { kind: 'crate', x: 7.05, y: TOP, z: 2.4 }, { kind: 'cask', x: -1.7, y: TOP, z: -2.1 }, { kind: 'keg', x: 1.6, y: TOP, z: -2.2 }, { kind: 'boot', x: 4.4, y: TOP, z: 1.2 }, { kind: 'boot', x: 4.7, y: TOP, z: 1.0 }, { kind: 'buoy', x: 0.6, y: TOP, z: 2.0 }, { kind: 'pan', x: 3.0, y: TOP, z: -2.3 }, { kind: 'fish', x: 5.6, y: TOP, z: -1.6 }, { kind: 'plank', x: 2.2, y: TOP, z: -1.9 },
    // Hanging in the rack, or waiting to be made.
    ...(['plank', 'plate', 'coil'] as const).flatMap((kind, i) => Array.from({ length: TUNING.parts.racks[i]! + TUNING.parts.spare[i]! }, () => ({ kind, x: 0, y: 0, z: 0, stored: true }))),
    ...(['drummer', 'flare'] as const).flatMap((kind, i) => Array.from({ length: TUNING.lures.many[i]! }, () => ({ kind, x: 0, y: 0, z: 0, stored: true }))),
  ],
  fittings: {
    portholes: [
      ...HELM.fittings.portholes,
      { ...mountAt(2.3, 1.35, -1), radius: 0.34 },
      { ...mountAt(-4.6, 1.2, 1), radius: 0.34 },
      { ...mountAt(-3.0, 3.75, 1), radius: 0.24 },
      { ...mountAt(4.6, 3.75, -1), radius: 0.28 },
      { ...mountAt(-0.2, -1.1, 1), radius: 0.26 },
    ],
    lanterns: [
      ...HELM.fittings.lanterns,
      { x: -0.3, y: TOP - THICK, z: 0.9, rope: 0.6, live: true },
      { x: -5.4, y: TOP - THICK, z: 1.35, rope: 1.15, live: true, tint: '#ffb473' },
      { x: -3.4, y: MID - THICK, z: -1.0, rope: 0.5, live: false, tint: '#ffb473', power: 7 },
      { x: -0.6, y: MID - THICK, z: -0.9, rope: 0.5, live: false, tint: '#ffd3a2', power: 6.5 },
      { x: 4.6, y: MID - THICK, z: 0.4, rope: 0.5, live: false, power: 9 },
      { x: -4.3, y: 4.8, z: 0, rope: 0.62, live: false, tint: '#ffb877', power: 4.5 },
      { x: 2.4, y: 4.9, z: 0.4, rope: 0.66, live: false, power: 10 },
    ],
  },
};

/** The room's greatest half width, so flat things can be drawn wide enough and lose their ends in the hull. */
export function reachOf(room: Room): number {
  let most = 0;
  for (let i = 0; i <= 20; i++) {
    const x = room.x0 + ((room.x1 - room.x0) * i) / 20;
    for (let j = 0; j <= 8; j++) most = Math.max(most, room.hull.halfAt(x, room.floor + ((room.ceiling - room.floor) * j) / 8));
  }
  return most;
}
