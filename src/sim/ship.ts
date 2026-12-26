/**
 * The sailing ship: the race's vessel, laid out as Todd approved in reference/ship-layout. Y is up
 * from the gun deck, the bow is +X, and yaw 0 faces -Z, as in the sub.
 *
 *                    crow's nest
 *   wheel deck          | mast
 *   cabin    |      main deck, open to the sky        harpoon gun
 *   powder   |      gun deck                 spare crew |
 *            |  bottom room: pump, shot      |
 *
 * She rides the waves in ocean.ts, takes them over her sides, leaks, and sinks. sails.ts drives her round course.ts.
 * She sits low and her rail is open, so that the sea is in view from everywhere on deck.
 */
import { TUNING } from '../tuning.ts';
import { box, standing } from './boxes.ts';
import { BERTHS, GATHER, shoreFor } from './dock.ts';
import { type Hull, within } from './hull.ts';
import { bulkhead, deck, hatch, opening, type Panel, type ShipLevel, THICK, WIDE } from './level.ts';
import { type Pose, type Rogue, seaAt } from './ocean.ts';

/** The four floors she has, her keel, the top of her rail, and the floor of the crow's nest. */
export const DECKS = { low: -2.3, gun: 0, top: 2.05, wheel: 4.1 };
export const KEEL = -2.95;
export const RAIL = DECKS.top + 0.74;
export const NEST = 9.5;
/** How high her solid sides stand above a deck. Above that there are only posts and a rail to see through. */
export const BULWARK = 0.2;
/** Where the sea stands against her side when it is calm. */
export const FLOAT = 0.6;
/** From her stern to the tip of her bow. */
export const ENDS = { aft: -11, fore: 11.6 };
export const WIDEST = 3.9;

/** Half her width at the main deck. */
export function beamAt(x: number): number {
  if (x <= ENDS.aft || x >= ENDS.fore) return 0;
  return x < 0 ? WIDEST - 1.5 * (x / ENDS.aft) ** 2.6 : WIDEST * (1 - (x / ENDS.fore) ** 2.4) ** (1 / 1.7);
}
/** How fast that grows towards the bow. */
function taper(x: number): number {
  if (x < 0) return x <= ENDS.aft ? 0 : ((1.5 * 2.6) / -ENDS.aft) * (x / ENDS.aft) ** 1.6;
  const part = Math.min(x / ENDS.fore, 1);
  return -(WIDEST / 1.7) * Math.max(1 - part ** 2.4, 1e-3) ** (1 / 1.7 - 1) * (2.4 / ENDS.fore) * part ** 1.4;
}
/** How much of that is left lower down. From here up, a metre above the gun deck, her sides are upright. */
export const narrowTo = 1;
const narrow = (y: number) => (y <= KEEL ? 0 : Math.min(1, ((y - KEEL) / (narrowTo - KEEL)) ** 0.38));
const halfAt = (x: number, y: number) => beamAt(x) * narrow(y);

/** Open above. Her sides hold goblins in at any height; only a wave takes them over (race.ts). */
export const SHEER: Hull = {
  halfAt,
  mountAt(x, y, side) {
    const slope = (halfAt(x, y + 0.01) - halfAt(x, y - 0.01)) / 0.02;
    const n = { x: taper(x) * narrow(y), y: slope, z: -side };
    return { x, y, z: side * halfAt(x, y), yaw: Math.atan2(n.x, n.z), tilt: Math.atan2(n.y, Math.hypot(n.x, n.z)) };
  },
  ...within({ size: halfAt, across: (_, z) => Math.abs(z), lean: (x, y, z) => [taper(x) * narrow(y), -Math.sign(z)] }),
  roofAt: () => Infinity,
};

const { low: LOW, gun: GUN, top: TOP, wheel: WHEEL } = DECKS;
const WEST = Math.PI / 2;
/** The ladders' holes. No two decks' line up. */
const DOWN = { x: -0.6, z: 0 };
const AFT = { x: -3.6, z: 1.5 };
const FORE = { x: 6, z: -1.2 };
const MAST = { x: 2.2, z: 0, top: NEST };
/** Up to the wheel, and up the front of the mast. */
const STEPS = { x: -4.55, z: -2.2 };
const SHROUD = { x: 2.85, z: 0 };
const HOLES = [opening([0, 1], DOWN, GUN), opening([1, 4], AFT, TOP), opening([1, 4], FORE, TOP)];
/** Which of her rooms is which. */
export const BOTTOM = 0;
export const GUNS = 1;
export const MAIN = 4;
/** Where the ropes hang. */
const LINE = -2.6;
const both = (p: Omit<Panel, 'side'>): Panel[] => [{ ...p, side: -1 }, { ...p, side: 1 }];

/** The sea a ship is in, and how she lies in it. */
export interface Sailing extends Pose { clock: number; storm: number; rogue: Rogue | null }
/** How high the sea stands at a place along and across her, in her own coordinates. */
export function seaOn(s: Sailing, x: number, z: number): number {
  const [cos, sin] = [Math.cos(s.heading), Math.sin(s.heading)];
  return FLOAT + seaAt(s.x + x * cos - z * sin, s.z + x * sin + z * cos, s.clock, s.storm, s.rogue) - s.y - x * Math.sin(s.pitch) + z * Math.sin(s.roll);
}

/** Is there something here to hang on to: the rail, the mast, or the nest? */
export function graspable(x: number, y: number, z: number): boolean {
  const { grasp } = TUNING.race;
  if (y < TOP - 0.1) return false;
  if (y > NEST - 0.2) return true;
  if (x < -5 && y < WHEEL - 0.1) return false;
  return Math.hypot(x - MAST.x, z - MAST.z) < grasp + 0.3 || halfAt(x, TOP) - Math.abs(z) < grasp;
}

/** Where the sail's ropes are made fast, each side of her. */
export const PINS = { x: 1.1, z: 2.6 };
/** The middle of the yard, clear of whoever is on the mast's ladder. It swings round the mast. A split sail is sewn up from the nest above it. */
export const YARD = { x: MAST.x + 1.25, y: NEST - 1.3, long: 9.4 };

/** Divers go down a rope ladder to port, and salvage comes up to starboard, on a rope from an arm over the side. */
export const LADDER = { x: 2.9, z: -halfAt(2.9, TOP), foot: { x: 2.9, y: FLOAT - 0.9, z: -halfAt(2.9, FLOAT) - 0.95 } };
const WINCH = { x: 5.2, z: 2.05 };
export const BLOCK = { x: WINCH.x, y: TOP + 1.9, z: halfAt(WINCH.x, TOP) + 1.05 };
/** The windlass, and where the cable leaves her bow. */
const WINDLASS = { x: 8.1, z: 0 };
export const HAWSE = 10.8;

/** Two cannons a side, and the gun in her bow. */
const CANNONS = [-1.9, 4.3].flatMap((x) => [-1, 1].map((side) => ({ x, z: side * 2.65 })));
/** A gun port: half as wide as this twice over, from its sill to its top. */
export const PORT = { half: 0.6, sill: 0.66, top: 1.5 };
const BOWGUN = { x: 9.45, y: TOP + 0.85, z: 0 };
/** Bolt throwers on her rail, two a side, and how far inboard of each its goblin stands. */
const THROWERS = [-0.9, 6.9].flatMap((x) => [-1, 1].map((side) => ({ x, y: TOP + 0.86, z: side * (halfAt(x, TOP) - 0.3) })));
const BEHIND = 0.95;
const LAMPS = [
  { x: -7.6, y: WHEEL - THICK, z: 0.9, rope: 0.5, live: false },
  { x: -7.6, y: TOP - THICK, z: -0.8, rope: 0.3, live: false },
  { x: -2.4, y: TOP - THICK, z: -0.9, rope: 0.3, live: false },
  { x: 5.0, y: TOP - THICK, z: 0.7, rope: 0.3, live: false },
  { x: 1.0, y: GUN - THICK, z: 0.6, rope: 0.3, live: false },
];

const SPARES = { x: 8, y: GUN + 0.95, z: 0.5, foot: GUN, yaw: WEST };

export const SHIP: ShipLevel = {
  kind: 'ship',
  hull: SHEER,
  mast: MAST,
  windlass: { x: WINDLASS.x, y: TOP + 0.55, z: WINDLASS.z },
  side: { x: LADDER.x, y: TOP + 0.5, z: LADDER.z },
  winch: { x: WINCH.x, y: TOP + 0.75, z: WINCH.z },
  pegs: [-1, 1].map((side) => ({ x: -10.35, y: TOP + 0.95, z: side * 1.6 })),
  cannons: CANNONS,
  bowgun: BOWGUN,
  throwers: THROWERS,
  stores: [
    { of: 'charge', x: -7.7, y: GUN + 0.7, z: 0.3 }, { of: 'ball', x: 5.4, y: LOW + 0.5, z: 0 }, { of: 'harpoon', x: 9.2, y: GUN + 1.1, z: -0.9 },
  ],
  bell: { x: -4.9, y: TOP + 1.15, z: -1.2 },
  boxes: [
    // Decks, then what closes them off, from the bottom up.
    box('shell', -11.5, LOW - 0.6, -WIDE, 12, LOW, WIDE),
    ...deck(GUN, -11.5, 12, [DOWN]),
    ...deck(TOP, -11.5, 12, [AFT, FORE]),
    box('shell', -11.5, WHEEL - THICK, -WIDE, -5, WHEEL, WIDE),
    box('shell', -11.5, LOW, -WIDE, -6, GUN - THICK, WIDE),
    box('shell', 7.6, LOW, -WIDE, 12, GUN - THICK, WIDE),
    box('shell', -11.5, GUN, -WIDE, -10.6, WHEEL + 0.74, WIDE),
    box('shell', 9.4, GUN, -WIDE, 12, TOP - THICK, WIDE),
    ...bulkhead(-5.3, -5, GUN, TOP - THICK, [GUN]),
    ...bulkhead(-5.3, -5, TOP, WHEEL - THICK, [TOP]),
    box('shell', 11, TOP, -WIDE, 12, RAIL, WIDE),

    // The mast, and the nest it carries, open where its ladder comes up.
    standing('mast', MAST.x, LOW, MAST.z, 0.36, NEST - THICK - LOW, 0.36),
    box('shell', 0.9, NEST - THICK, -0.75, 2.4, NEST, 0.75),
    box('rail', 0.82, NEST, -0.75, 0.9, NEST + 0.6, 0.75),
    box('rail', 0.82, NEST, -0.83, 2.4, NEST + 0.6, -0.75),
    box('rail', 0.82, NEST, 0.75, 2.4, NEST + 0.6, 0.83),

    standing('wheel', -7.2, WHEEL, 0, 0.3, 1.1, 0.7),
    ...[-1, 1].map((side) => standing('pins', PINS.x, TOP, side * PINS.z, 0.9, 0.9, 0.24)),
    standing('winch', WINCH.x, TOP, WINCH.z, 0.7, 0.9, 0.6),
    standing('winch', WINDLASS.x, TOP, WINDLASS.z, 0.6, 0.8, 1.5),
    standing('gun', BOWGUN.x, TOP, 0, 0.3, 1.1, 0.3),
    ...THROWERS.map(({ x, z }) => standing('gun', x, TOP, z, 0.2, 0.9, 0.2)),
    standing('tabletop', -9.6, TOP, 0, 0.9, 0.8, 1.6),
    standing('bunk', -6.9, TOP, 2.95, 1.7, 0.5, 0.7),
    ...CANNONS.map(({ x, z }) => standing('cannon', x, GUN, z, 0.75, 1.1, 1.5)),
    standing('powder', -8.4, GUN, 0.3, 2, 0.9, 1),
    standing('spares', SPARES.x, GUN, SPARES.z, 0.72, 0.95, 0.72),
    standing('pump', -3.25, LOW, 0, 0.5, 0.85, 0.5),
    standing('shot', 5.4, LOW, 0, 1.4, 0.6, 1.1),
    ...shoreFor('race'),
  ],
  spawns: [0, 1, 2, 3].map((i) => ({ x: -1.9 + (i % 2) * 0.9, y: TOP, z: -0.6 + Math.floor(i / 2) * 1.2, yaw: -WEST })),
  aboard: [0, 1, 2, 3].map((i) => ({ x: -1.9 + (i % 2) * 0.9, y: TOP, z: -0.6 + Math.floor(i / 2) * 1.2, yaw: -WEST })),
  rooms: [
    { name: 'bottom', x0: -6, x1: 7.6, floor: LOW, ceiling: GUN - THICK, hull: SHEER },
    { name: 'guns', x0: -5, x1: 9.4, floor: GUN, ceiling: TOP - THICK, hull: SHEER },
    { name: 'powder', x0: -10.6, x1: -5.3, floor: GUN, ceiling: TOP - THICK, hull: SHEER },
    { name: 'cabin', x0: -10.6, x1: -5.3, floor: TOP, ceiling: WHEEL - THICK, hull: SHEER },
    // Open to the sky. Water stands on it only until it finds its way off or below.
    { name: 'deck', x0: -5, x1: 11, floor: TOP, ceiling: TOP + 1.3, hull: SHEER },
  ],
  hatches: [hatch([2, 1], 1, -5.3, -5, GUN), hatch([3, 4], -1, -5.3, -5, TOP)],
  openings: HOLES,
  covers: [1, 2].map((opening) => {
    const { x0, x1, y0, y1, z0, z1 } = HOLES[opening]!;
    return { opening, x0, x1, y0, y1, z0, z1 };
  }),
  drains: [],
  ladders: [
    { ...DOWN, y0: LOW, y1: GUN, stops: [GUN] },
    { ...AFT, y0: GUN, y1: TOP, stops: [TOP] },
    { ...FORE, y0: GUN, y1: TOP, stops: [TOP] },
    { ...STEPS, y0: TOP, y1: WHEEL, stops: [WHEEL] },
    { ...SHROUD, y0: TOP, y1: NEST, stops: [NEST] },
  ],
  // Clear of the cannons, the barrel and the powder.
  panels: [
    ...both({ room: 0, x0: -5.2, x1: -4.2, y0: -1.95, y1: -1.5 }),
    ...both({ room: 0, x0: -1.8, x1: 3.6, y0: -1.95, y1: -1.5 }),
    ...both({ room: 1, x0: -4.4, x1: -3.2, y0: 0.35, y1: 1.4 }),
    ...both({ room: 1, x0: -0.6, x1: 3.0, y0: 0.35, y1: 1.4 }),
    ...both({ room: 1, x0: 5.6, x1: 6.8, y0: 0.35, y1: 1.4 }),
    ...both({ room: 2, x0: -7.0, x1: -5.9, y0: 0.35, y1: 1.4 }),
  ],
  lines: [-1, 1].map((side) => ({ x: LINE, y: TOP + 0.62, z: side * (halfAt(LINE, TOP) - 0.1) })),
  pumps: [{ x: -3.6, y: LOW + 0.84, z: 0, yaw: -WEST, room: 0 }],
  posts: [
    { kind: 'wheel', x: -8, y: WHEEL, z: 0, yaw: -WEST, at: { x: -7.05, y: WHEEL + 0.76, z: 0 } },
    // Beside the pins, looking forward at the sail.
    ...[-1, 1].map((side) => ({ kind: 'sails' as const, x: PINS.x, y: TOP, z: side * (PINS.z - 0.55), yaw: -WEST + side * 0.35, at: { x: PINS.x, y: TOP + 0.85, z: side * PINS.z } })),
    // Beside the breech, out of the way when it jumps back.
    ...CANNONS.map(({ x, z }, gun) => ({ kind: 'cannon' as const, gun, x: x + 0.72, y: GUN, z: Math.sign(z) * 2.3, yaw: z > 0 ? Math.PI : 0, at: { x, y: GUN + 0.92, z: Math.sign(z) * 1.95 } })),
    { kind: 'harpoon', gun: -1, x: BOWGUN.x - 0.8, y: TOP, z: 0, yaw: -WEST, at: BOWGUN },
    ...THROWERS.map((at, thrower) => ({ kind: 'thrower' as const, thrower, x: at.x, y: TOP, z: at.z - Math.sign(at.z) * BEHIND, yaw: at.z > 0 ? Math.PI : 0, at })),
  ],
  spares: SPARES,
  dock: { ...BERTHS.race, spawns: GATHER },
  loose: [
    { kind: 'bucket', x: -4.4, y: GUN, z: -2.1 }, { kind: 'bucket', x: -4.0, y: GUN, z: -2.4 }, { kind: 'bucket', x: -4.4, y: GUN, z: -2.7 }, { kind: 'bucket', x: -3.6, y: GUN, z: -2.2 },
    { kind: 'cask', x: 7.2, y: GUN, z: -1.6 }, { kind: 'keg', x: 7.8, y: GUN, z: -0.9 }, { kind: 'crate', x: 1.2, y: GUN, z: 2.4 }, { kind: 'duck', x: 0.6, y: GUN, z: -1.6 }, { kind: 'boot', x: 3.1, y: GUN, z: 1.1 },
    { kind: 'crate', x: 3.2, y: LOW, z: -1.1 }, { kind: 'plank', x: 1.2, y: LOW, z: 0.8 }, { kind: 'plank', x: 1.5, y: LOW, z: 0.9 }, { kind: 'fish', x: -1.9, y: LOW, z: 0.7 },
    { kind: 'cask', x: -4.3, y: TOP, z: 3.0 }, { kind: 'crate', x: 3.3, y: TOP, z: 2.7 }, { kind: 'buoy', x: -2.4, y: TOP, z: -2.8 }, { kind: 'bucket', x: 8.6, y: TOP, z: 1.6 },
    { kind: 'bottle', x: -6.2, y: TOP, z: 1.9 }, { kind: 'skull', x: -6.4, y: TOP, z: -1.6 }, { kind: 'keg', x: -9.4, y: GUN, z: -1.3 }, { kind: 'keg', x: -8.8, y: GUN, z: -1.5 },
    ...(['charge', 'charge', 'charge', 'charge', 'ball', 'ball', 'ball', 'ball', 'harpoon', 'harpoon'] as const).map((kind) => ({ kind, x: 0, y: GUN, z: 0, stored: true })),
  ],
  fittings: {
    portholes: [],
    lanterns: LAMPS,
  },
};
