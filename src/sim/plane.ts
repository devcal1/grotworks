/**
 * The *Flying Fortnight*, laid out as Todd approved in reference/bomber-layout. Y is up from the middle
 * of her body, the bow is +X, and yaw 0 faces -Z, as in the sub and the ship.
 *
 *              top turret       the crossing, and a crawlway out along each wing
 *   tail walk |  the works  |====== crawl tunnel ======| flight deck \
 *             |             | bomb bay and catwalk     |             | glass nose
 *
 * One body and two wings, which are crawled along, joined into one hull. There is no water anywhere aboard. How she flies is in flight.ts.
 */
import { type Box, box, standing } from './boxes.ts';
import { BERTHS, GATHER, shoreFor } from './dock.ts';
import { type Hull, type Mount, within } from './hull.ts';
import { DOOR, type Drain, type PlaneLevel, type Room, WIDE } from './level.ts';

/** Her tail and the tip of her nose, and half her thickness amidships. */
export const SPAN = { aft: -14, fore: 12, thick: 2 };
/** Her inside is this much of her outside. */
export const SKIN = 0.93;
/** Half her thickness at a place along her, outside, and how high her middle is there: she rises towards the tail. */
export function thickAt(x: number): number {
  if (x <= SPAN.aft || x >= SPAN.fore) return 0;
  return x > 6 ? SPAN.thick * Math.sqrt(1 - ((x - 6) / 6) ** 2.4) : x > -5 ? SPAN.thick : 0.75 + (SPAN.thick - 0.75) * (1 - ((-5 - x) / 9) ** 1.5);
}
export const middleAt = (x: number): number => (x > -5 ? 0 : 0.95 * (Math.min(9, -5 - x) / 9) ** 1.3);
/** Both of them, inside her, and how fast each grows towards the bow. Looked up, since every step of every goblin asks many times over. */
const EACH = 0.02;
const tabled = (of: (x: number) => number) => {
  const table = Float64Array.from({ length: Math.round((SPAN.fore - SPAN.aft) / EACH) + 1 }, (_, i) => of(SPAN.aft + i * EACH));
  return (x: number) => {
    const at = Math.max(0, Math.min(table.length - 1.001, (x - SPAN.aft) / EACH));
    const i = Math.floor(at);
    return table[i]! + (table[i + 1]! - table[i]!) * (at - i);
  };
};
const slopeOf = (of: (x: number) => number) => (x: number) => (of(x + 0.01) - of(x - 0.01)) / 0.02;
const inner = tabled((x) => thickAt(x) * SKIN);
const middle = tabled(middleAt);
const taper = tabled(slopeOf((x) => thickAt(x) * SKIN));
const rise = tabled(slopeOf(middleAt));
/** How far out to each side her body goes at a height. */
export const sideAt = (x: number, y: number) => Math.sqrt(Math.max(0, inner(x) ** 2 - (y - middle(x)) ** 2));

/** The floors, from the nose aft. The tunnel's is over the bombs, and the crossing's a step below it. */
export const FLOORS = { nose: -1.35, flight: -0.45, bay: -1.4, tunnel: 0.95, wing: 0.72, works: -1.35, tail: -0.55 };
/** The crawlway through each wing, how far out it goes, and its roof. */
export const CRAWL = { x0: 1, x1: 2.2, out: 9.4, top: 1.58 };
/** The engines, a pair in each wing. Each is reached at its firebox, in the crawlway's forward wall. */
export const ENGINES = [-8.9, -4.8, 4.8, 8.9].map((z) => ({ x: 2.7 - Math.abs(z) * 0.06, y: 1.15, z }));
/** The glass bubble over the works, for whoever climbs up into it. */
export const DOME = { x: -4.6, z: 0, radius: 0.62, top: 2.62 };

const BODY = within({
  size: inner,
  across: (y, z, x) => Math.hypot(y - middle(x), z),
  lean: (x, y, z) => {
    const across = Math.max(Math.hypot(y - middle(x), z), 1e-6);
    return [taper(x) + ((y - middle(x)) * rise(x)) / across, -z / across];
  },
});
/** Is something between these heights somewhere only the wing is, and not the body? */
const inWing = (x: number, z: number, low: number) => low > FLOORS.wing - 0.1 && Math.abs(z) > 1.1 && x > CRAWL.x0 - 0.3 && x < CRAWL.x1 + 0.3;
const clampTo = (n: number, low: number, high: number) => Math.max(low, Math.min(high, n));

export const JOINED: Hull = {
  halfAt: (x, y) => (y >= FLOORS.wing && y <= CRAWL.top && x > CRAWL.x0 && x < CRAWL.x1 ? CRAWL.out : sideAt(x, y)),
  mountAt(x, y, side): Mount {
    const z = side * sideAt(x, y);
    const across = Math.hypot(y - middle(x), z) || 1;
    const n = { x: taper(x), y: -(y - middle(x)) / across, z: -z / across };
    return { x, y, z, yaw: Math.atan2(n.x, n.z), tilt: Math.atan2(n.y, Math.hypot(n.x, n.z)) };
  },
  holds(x, z, radius, low, high) {
    if (BODY.holds(x, z, radius, low, high)) return true;
    if (low > FLOORS.wing - 0.03 && high < CRAWL.top && x - radius > CRAWL.x0 && x + radius < CRAWL.x1 && Math.abs(z) + radius < CRAWL.out) return true;
    return high < DOME.top && Math.hypot(x - DOME.x, z - DOME.z) + radius < DOME.radius && BODY.holds(x, z, radius, low, Math.min(high, 1.5));
  },
  confine(x, z, radius, low, high) {
    const still = { x, z, moved: false };
    // A hair more than it needs, so that whatever has been pushed in is held.
    const room = radius + 1e-4;
    if (JOINED.holds(x, z, radius, low, high)) return still;
    const wing = { x: clampTo(x, CRAWL.x0 + room, CRAWL.x1 - room), z: clampTo(z, room - CRAWL.out, CRAWL.out - room), moved: true };
    if (inWing(x, z, low)) return wing;
    const body = BODY.confine(x, z, radius, low, high);
    const ways = [body];
    if (low > FLOORS.wing - 0.03 && high < CRAWL.top) ways.push(wing);
    // Up in the bubble, there is only the bubble.
    const [dx, dz] = [x - DOME.x, z - DOME.z];
    const off = Math.hypot(dx, dz);
    if (high > 1.8 && high < DOME.top && off < DOME.radius) return { x: DOME.x + (dx / off) * (DOME.radius - room), z: DOME.z + (dz / off) * (DOME.radius - room), moved: true };
    const far = (p: { x: number; z: number }) => Math.hypot(p.x - x, p.z - z);
    return ways.reduce((a, b) => (far(b) < far(a) ? b : a));
  },
  roofAt: (x, radius) => middle(x) + Math.sqrt(Math.max(0, inner(x) ** 2 - (radius + 0.5) ** 2)),
};

/** The walls across her, from the bow aft: between the flight deck and the bay, the bay and the works, and the works and the tail walk. */
export const WALLS = { fore: [5, 5.2], works: [-2.3, -2.1], tail: [-7.9, -7.7] } as const;
/** Half the width of the tunnel. */
export const TUNNEL = 0.5;
/** A solid wall across her with ways through it, each from its floor to its lintel, lowest first. */
const wall = ([x0, x1]: readonly [number, number], ways: { y0: number; y1: number; half: number }[]): Box[] => {
  const parts: Box[] = [];
  let from = -2.2;
  for (const { y0, y1, half } of ways) {
    parts.push(box('shell', x0, from, -WIDE, x1, y0, WIDE), box('shell', x0, y0, -WIDE, x1, y1, -half), box('shell', x0, y0, half, x1, y1, WIDE));
    from = y1;
  }
  return [...parts, box('shell', x0, from, -WIDE, x1, 2.8, WIDE)];
};
/** Steps in a ladderless climb, each short enough to walk up. */
const stairs = (from: number, to: number, y0: number, y1: number, many: number, half: number): Box[] =>
  Array.from({ length: many }, (_, i) => {
    const [a, b] = [from + ((to - from) * i) / many, to];
    return box('shell', Math.min(a, b), y0 - 0.1, -half, Math.max(a, b), y0 + ((y1 - y0) * (i + 1)) / (many + 1), half);
  });
/** Where the tail walk's floor goes up a step, as she narrows, and to what height. */
export const TREADS = [{ x: -7.7, y: FLOORS.tail }, { x: -10.4, y: -0.35 }, { x: -11.4, y: -0.12 }, { x: -12.1, y: 0.1 }, { x: -12.8, y: 0.32 }];

/** The bombs in their racks, three high on each side of the catwalk. */
export const RACKS = [-0.9, 1.45, 3.8].flatMap((x) => [-1, 1].map((side) => ({ x, side })));
/** What the pilot stands at. */
export const WHEEL = { x: 8.06, y: 0.6, z: 0 };
export const SIGHT = { x: 10.5, z: 0 };
const WEST = Math.PI / 2;
const BELL = { x: 5.32, y: 0.55, z: 0.95 };
/** From the catwalk past the flight deck to the tunnel, from the works to the tunnel, and up into the bubble. */
const LADDERS = { bay: { x: 4.68, z: 0 }, works: { x: -2.72, z: 0 }, dome: { x: DOME.x, z: DOME.z } };
const SPARES = { x: -3.6, y: FLOORS.works + 0.95, z: 0.86, foot: FLOORS.works, yaw: WEST };
/** Boards hang on two walls, one at each end of her, and fuel is piled in the works. */
const STORES = [{ of: 'brick', x: -5.4, y: FLOORS.works + 0.6, z: -0.98 }, { of: 'plank', x: -2.42, y: -0.25, z: -1.1 }, { of: 'plank', x: 5.32, y: 0.55, z: -1.05 }] as const;
/** How many of each there can be lying about at once. */
const LYING = { brick: 8, plank: 6, gnome: 3 };
/** Where her skin tears. */
const tears = [-1, 1].flatMap((side) => ([[1, 5.7, 7.7, 0.15, 0.95], [0, 9.2, 10.0, -0.7, 0.1], [5, -7.3, -6.0, -0.5, 0.5], [5, -4.4, -2.8, -0.4, 0.6], [6, -9.9, -8.3, 0.1, 0.9], [6, -11.2, -10.3, 0.4, 1.0]] as const)
  .map(([room, x0, x1, y0, y1]) => ({ room, side: side as -1 | 1, x0, x1, y0, y1 })));
const places = [[5.8, -0.55], [6.6, 0.55], [6.6, -0.55], [5.9, 0.4]] as const;
const spots = places.map(([x, z]) => ({ x, y: FLOORS.flight, z, yaw: -WEST }));
const room = (name: string, x0: number, x1: number, floor: number, ceiling: number, wide?: number): Room => ({ name, x0, x1, floor, ceiling, hull: JOINED, dry: true, ...(wide && { wide }) });
const way = (rooms: [number, number], x0: number, x1: number, y0: number, y1: number, half: number): Drain => ({ rooms, x0, x1, y0, y1, z0: -half, z1: half });
const [FORE, WORKS, TAIL] = [WALLS.fore, WALLS.works, WALLS.tail];
/** The beam she hangs her wings on, under the crossing's floor. */
const SPAR = 0.5;

export const PLANE: PlaneLevel = {
  kind: 'plane',
  hull: JOINED,
  bell: BELL,
  motors: ENGINES.map(({ z }) => ({ x: CRAWL.x1, y: FLOORS.wing + 0.36, z })),
  stores: [...STORES],
  stern: { x: -13.3, y: 1.0, z: 0 },
  boxes: [
    // Floors: nose, steps up, flight deck, the bay's doors and the catwalk over them, the works, and the tail walk.
    box('shell', 8.6, -2.2, -WIDE, 12, FLOORS.nose, WIDE),
    ...stairs(9.26, 8.6, FLOORS.nose, FLOORS.flight, 3, WIDE),
    box('shell', FORE[1], -2.2, -WIDE, 8.6, FLOORS.flight, WIDE),
    box('shell', WORKS[1], -2.2, -WIDE, FORE[0], FLOORS.bay - 0.12, WIDE),
    box('plank', WORKS[1], FLOORS.bay - 0.12, -0.34, FORE[0], FLOORS.bay, 0.34),
    box('shell', TAIL[1], -2.2, -WIDE, WORKS[0], FLOORS.works, WIDE),
    ...TREADS.map(({ x, y }, i) => box('shell', TREADS[i + 1]?.x ?? -14, -2.2, -WIDE, x, y, WIDE)),
    ...stairs(-7.0, -7.7, FLOORS.works, FLOORS.tail, 3, 0.6),

    ...wall(FORE, [{ y0: FLOORS.flight, y1: 0.9, half: DOOR.half }]),
    ...wall(WORKS, [{ y0: FLOORS.bay, y1: 0, half: DOOR.half }, { y0: FLOORS.tunnel, y1: 2, half: TUNNEL }]),
    ...wall(TAIL, [{ y0: FLOORS.tail, y1: 0.8, half: DOOR.half }]),

    // The tunnel, either side of the crossing, stopping short of the ladder.
    ...([[WORKS[1], CRAWL.x0], [CRAWL.x1, LADDERS.bay.x - 0.45]] as const).flatMap(([a, b]) => [
      box('shell', a, FLOORS.tunnel - 0.1, -WIDE, b, FLOORS.tunnel, WIDE),
      box('shell', a, FLOORS.tunnel, -WIDE, b, 2, -TUNNEL),
      box('shell', a, FLOORS.tunnel, TUNNEL, b, 2, WIDE),
    ]),
    // The crossing and both crawlways are one floor, with a roof outside the body. What is left of the walls between them and the tunnel's floor.
    box('shell', CRAWL.x0 - 0.1, SPAR, -CRAWL.out - 0.2, CRAWL.x1 + 0.1, FLOORS.wing, CRAWL.out + 0.2),
    ...[CRAWL.x0 - 0.1, CRAWL.x1].map((x) => box('shell', x, FLOORS.wing, -WIDE, x + 0.1, FLOORS.tunnel, WIDE)),
    ...[-1, 1].map((s) => box('shell', CRAWL.x0 - 0.1, CRAWL.top, Math.min(s * 1.25, s * (CRAWL.out + 0.2)), CRAWL.x1 + 0.1, CRAWL.top + 0.17, Math.max(s * 1.25, s * (CRAWL.out + 0.2)))),

    ...RACKS.map(({ x, side }) => box('bombs', x - 0.66, -1.0, side > 0 ? 0.72 : -1.6, x + 0.66, 0.48, side > 0 ? 1.6 : -0.72)),
    standing('wheel', WHEEL.x, FLOORS.flight, 0, 0.14, 1, 0.5),
    standing('console', SIGHT.x, FLOORS.nose, 0, 0.45, 0.85, 0.6),
    standing('spares', SPARES.x, FLOORS.works, SPARES.z, 0.72, 0.95, 0.72),
    standing('fuel', -5.4, FLOORS.works, -0.98, 0.9, 0.65, 0.5),
    standing('bombs', -6.1, FLOORS.works, 0.98, 1.9, 0.75, 0.5),
    ...shoreFor('raid'),
  ],
  spawns: spots,
  aboard: spots,
  rooms: [
    room('nose', 8.6, SPAN.fore, FLOORS.nose, 2),
    room('flight', FORE[1], 8.6, FLOORS.flight, 2),
    // The wings cross the tunnel, so they come first.
    room('wings', CRAWL.x0, CRAWL.x1, FLOORS.wing, 2, 10),
    room('tunnel', WORKS[1], FORE[0], FLOORS.tunnel, 2),
    room('bay', WORKS[1], FORE[0], FLOORS.bay - 0.12, FLOORS.wing),
    room('works', TAIL[1], WORKS[0], FLOORS.works, 2.7),
    room('tail', SPAN.aft, TAIL[0], FLOORS.tail, 2.6),
  ],
  hatches: [],
  openings: [],
  covers: [],
  drains: [
    way([1, 0], 8.6, 8.6, FLOORS.flight, 1.7, 1.5), way([4, 1], ...FORE, FLOORS.flight, 0.9, DOOR.half), way([5, 4], ...WORKS, FLOORS.bay, 0, DOOR.half),
    way([5, 3], ...WORKS, FLOORS.tunnel, 1.86, TUNNEL), way([3, 2], CRAWL.x0, CRAWL.x0, FLOORS.tunnel, 1.86, TUNNEL), way([3, 1], ...FORE, FLOORS.flight, 0.9, DOOR.half), way([6, 5], ...TAIL, FLOORS.tail, 0.8, DOOR.half),
  ],
  ladders: [
    { ...LADDERS.bay, y0: FLOORS.bay, y1: FLOORS.tunnel, stops: [FLOORS.flight, FLOORS.tunnel], fore: true, low: true },
    { ...LADDERS.works, y0: FLOORS.works, y1: FLOORS.tunnel, stops: [FLOORS.tunnel], fore: true, low: true, passed: true },
    { ...LADDERS.dome, y0: FLOORS.works, y1: 1.2, stops: [1.2], passed: true },
  ],
  panels: tears,
  pumps: [],
  posts: [
    { kind: 'yoke', x: 7.58, y: FLOORS.flight, z: 0, yaw: -WEST, at: { ...WHEEL, x: 8.0 } },
    { kind: 'sight', x: 9.98, y: FLOORS.nose, z: 0, yaw: -WEST, at: { x: SIGHT.x - 0.12, y: FLOORS.nose + 0.95, z: 0 } },
    // The turrets: hanging on the ladder up into the bubble, kneeling at a hole in the floor, and right aft.
    { kind: 'turret', turret: 0, x: DOME.x, y: 1.2, z: DOME.z, yaw: WEST, at: { x: DOME.x - 0.35, y: 2.2, z: 0 } },
    { kind: 'turret', turret: 1, x: -5.75, y: FLOORS.works, z: 0, yaw: WEST, at: { x: -6.25, y: FLOORS.works + 0.12, z: 0 } },
    { kind: 'turret', turret: 2, x: -12.5, y: TREADS[3]!.y, z: 0, yaw: WEST, at: { x: -13.2, y: 0.95, z: 0 } },
  ],
  hooks: RACKS.map(({ x, side }) => ({ x, y: -0.35, z: side * 0.8 })),
  pile: { x: -6.1, y: FLOORS.works + 0.6, z: 0.8 },
  spares: SPARES,
  pegs: [],
  dock: { ...BERTHS.raid, spawns: GATHER },
  loose: [
    { kind: 'crate', x: 7.6, y: FLOORS.flight, z: 1.05 }, { kind: 'boot', x: 5.6, y: FLOORS.flight, z: -1.0 }, { kind: 'bottle', x: 7.2, y: FLOORS.flight, z: -1.1 }, { kind: 'duck', x: 9.7, y: FLOORS.nose, z: 0.45 },
    { kind: 'pan', x: -3.4, y: FLOORS.works, z: -0.85 }, { kind: 'plank', x: -4.4, y: FLOORS.works, z: -0.7 }, { kind: 'keg', x: -6.6, y: FLOORS.works, z: -0.75 }, { kind: 'bucket', x: -4.7, y: FLOORS.works, z: 0.9 },
    { kind: 'box', x: -9.2, y: FLOORS.tail, z: 0.6 }, { kind: 'fish', x: -9.9, y: FLOORS.tail, z: -0.5 },
    ...(['brick', 'plank', 'gnome'] as const).flatMap((kind) => Array.from({ length: LYING[kind] }, () => ({ kind, x: 0, y: 0, z: 0, stored: true }))),
  ],
  fittings: {
    portholes: [],
    lanterns: [
      { x: 6.4, y: 1.7, z: 0, rope: 0.25, live: false }, { x: 0, y: SPAR, z: 0, rope: 0.2, live: false }, { x: 3.2, y: SPAR, z: 0, rope: 0.2, live: false },
      { x: -6.4, y: 1.65, z: 0, rope: 0.3, live: false }, { x: -9.6, y: 1.8, z: 0, rope: 0.25, live: false },
    ],
  },
};
