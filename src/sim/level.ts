/**
 * The space goblins walk in. All coordinates are relative to the sub, never the world, so
 * walking is identical whether or not the sub is moving. Y is up; yaw 0 faces -Z. The bow is +X.
 *
 *   engine room | sonar nook          | hold | helm
 *               | gangway             |
 *               | lock (diving hatch) |
 *
 * The helm is finished: the Blender scripts in art/ build it from HELM, so run `npm run art -- room`
 * after changing that. The rest is drawn in plain timber by the browser, straight from this file.
 */
export type BoxKind = 'shell' | 'deck' | 'step' | 'post' | 'crate' | 'barrel' | 'tabletop' | 'leg' | 'wheel' | 'bollard'
  | 'engine' | 'boiler' | 'console' | 'pump' | 'rack' | 'hatch' | 'spares' | 'lever';

export interface Box {
  kind: BoxKind;
  x0: number; y0: number; z0: number;
  x1: number; y1: number; z1: number;
}

/** Somewhere to take hold of controls: where to stand, which way to face, and what to look at. */
export interface Post { kind: 'helm' | 'sonar'; x: number; z: number; yaw: number; at: { x: number; y: number; z: number } }

/** The way something on a wall faces: out of the wall, into the room. */
export type Facing = '+x' | '-x' | '+z' | '-z';
export const NORMAL: Record<Facing, { x: number; z: number }> = {
  '+x': { x: 1, z: 0 }, '-x': { x: -1, z: 0 }, '+z': { x: 0, z: 1 }, '-z': { x: 0, z: -1 },
};

export interface Fittings {
  /** Round windows. `faces` is the direction from the sea into the room. */
  portholes: { x: number; y: number; z: number; radius: number; faces: '-x' | '+z' }[];
  /** Hook on the ceiling, and how far below it the flame hangs. Live ones cast moving shadows. */
  lanterns: { x: number; y: number; z: number; rope: number; live: boolean; tint?: string }[];
}

/** A space that fills with water as one. */
export interface Room {
  name: string;
  x0: number; z0: number; x1: number; z1: number;
  /** The highest water can stand. */
  ceiling: number;
  /** Floors at their different heights, lowest first. */
  floors: { y: number; area: number }[];
  /** Water stands this high when all is well. */
  rest: number;
}

/** An opening between two rooms, with a hatch that shuts it. */
export interface Hatch extends Omit<Box, 'kind'> {
  /** The rooms on its low and high side, along `axis`. */
  rooms: [number, number];
  axis: 'x' | 'z';
  /** Which side it swings to when open. */
  swings: -1 | 1;
}

/** A stretch of outer hull that can spring a leak. `at` is where the wall stands; u runs along it. */
export interface Panel { faces: Facing; at: number; u0: number; u1: number; y0: number; y1: number; room: number }

export type LooseKind = 'keg' | 'bucket' | 'box' | 'bottle';

export interface Level {
  boxes: Box[];
  spawns: { x: number; y: number; z: number; yaw: number }[];
  rooms: Room[];
  hatches: Hatch[];
  panels: Panel[];
  pump: { x: number; y: number; z: number };
  posts: Post[];
  /** The engine's flywheel, where it is stopped and started. */
  flywheel: { x: number; y: number; z: number };
  /** The helm's levers: the foot of each stand. */
  levers: Record<'throttle' | 'ballast', { x: number; y: number; z: number }>;
  /** The barrel that new goblins climb out of: the middle of its lid, and the way it faces. */
  spares: { x: number; y: number; z: number; yaw: number };
  /** The dial that shows how much air is left. */
  gauge: { x: number; y: number; z: number; radius: number; faces: Facing };
  loose: { kind: LooseKind; x: number; z: number }[];
  fittings: Fittings;
}

export const ROOM = { halfX: 5, halfZ: 3.5, height: 2.6, low: -0.44 };

function box(kind: BoxKind, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): Box {
  return { kind, x0, y0, z0, x1, y1, z1 };
}

/** A box standing on `y`, centred on x and z. */
function standing(kind: BoxKind, x: number, y: number, z: number, w: number, h: number, d: number): Box {
  return box(kind, x - w / 2, y, z - d / 2, x + w / 2, y + h, z + d / 2);
}

const { halfX: X, halfZ: Z, height: H, low: LOW } = ROOM;
const WALL = 0.5;
/** The bilge: a sunken corner of the floor. */
const BILGE = { x: -2.3, z: 0.9 };

/** The first room, as the art scripts see it. */
export const HELM = {
  boxes: [
    // Floor, in three pieces around and under the bilge.
    box('shell', BILGE.x, -WALL, -Z - WALL, X + WALL, 0, Z + WALL),
    box('shell', -X, -WALL, -Z - WALL, BILGE.x, 0, BILGE.z),
    box('shell', -X, LOW - WALL, BILGE.z - WALL, BILGE.x + WALL, LOW, Z + WALL),

    box('step', BILGE.x - 0.34, LOW, BILGE.z, BILGE.x, -0.22, Z),
    box('deck', 2.8, 0, -Z, X, 0.6, 0.4),
    box('step', 2.5, 0, -2.2, 2.8, 0.4, -0.9),
    box('step', 2.2, 0, -2.2, 2.5, 0.2, -0.9),

    standing('post', -1.7, 0, -1.5, 0.24, H, 0.24),
    standing('post', 1.7, 0, 1.4, 0.24, H, 0.24),
    standing('bollard', 2.89, 0.6, 0.31, 0.16, 0.52, 0.16),
    standing('wheel', 4.25, 0.6, -1.4, 0.3, 1.3, 0.7),

    standing('crate', -4.45, 0, -2.95, 0.8, 0.8, 0.8),
    standing('crate', -3.5, 0, -3.05, 0.62, 0.55, 0.62),
    standing('crate', -4.5, 0.8, -3.0, 0.5, 0.5, 0.5),
    standing('crate', 0.95, 0, 3.05, 0.55, 0.5, 0.55),

    standing('barrel', 4.5, 0, 3.0, 0.62, 0.85, 0.62),
    standing('barrel', 3.75, 0, 3.05, 0.62, 0.85, 0.62),
    standing('barrel', 4.5, 0.6, -3.0, 0.62, 0.85, 0.62),
    standing('barrel', -4.45, LOW, 2.95, 0.66, 0.92, 0.66),
    standing('barrel', -4.45, LOW + 0.92, 2.95, 0.6, 0.82, 0.6),
    standing('barrel', -3.65, LOW, 3.05, 0.6, 0.8, 0.6),

    // Low enough underneath that only a crouching goblin fits.
    box('tabletop', -1.6, 0.84, 2.1, 0.5, 0.94, 3.2),
    standing('leg', -1.5, 0, 2.2, 0.14, 0.84, 0.14),
    standing('leg', 0.4, 0, 2.2, 0.14, 0.84, 0.14),
    standing('leg', -1.5, 0, 3.1, 0.14, 0.84, 0.14),
    standing('leg', 0.4, 0, 3.1, 0.14, 0.84, 0.14),
  ],
  /** The opening in the west wall. */
  doorway: { z0: -0.75, z1: 0.45, sill: 0.12, top: 1.9 },
  fittings: {
    portholes: [
      { x: X, y: 1.72, z: -1.4, radius: 0.44, faces: '-x' as const },
      { x: X, y: 1.5, z: 2.0, radius: 0.3, faces: '-x' as const },
      { x: -3.3, y: 1.55, z: -Z, radius: 0.3, faces: '+z' as const },
    ],
    lanterns: [
      { x: -0.3, y: H, z: -0.3, rope: 0.72, live: true },
      { x: 3.4, y: H, z: -2.5, rope: 0.6, live: false },
      { x: -3.6, y: H, z: 1.6, rope: 0.66, live: false },
    ],
    /** Middle of the ship's wheel. Its axle runs along X. */
    wheel: { x: 4.1, y: 1.36, z: -1.4, radius: 0.42 },
    /** Standing water in the bilge. */
    water: { x0: -X, z0: BILGE.z, x1: BILGE.x, z1: Z, y: -0.1 },
  },
};

/** Every doorway has the same lip to step over and the same low lintel. */
const { sill: SILL, top: LINTEL } = HELM.doorway;
const DEEP = -1;
const HIGH = 3.1;
const STERN = -26.5;
const ENGINE_FLOOR = -0.34;
const GANGWAY_CEILING = 2.1;

/** A wall across the sub with one doorway in it. `a` is its thickness, `b` its width, `d` the doorway. */
function bulkhead(axis: 'x' | 'z', a0: number, a1: number, b0: number, b1: number, d0: number, d1: number): Box[] {
  const part = (y0: number, y1: number, from: number, to: number) =>
    axis === 'x' ? box('shell', a0, y0, from, a1, y1, to) : box('shell', from, y0, a0, to, y1, a1);
  return [part(DEEP, HIGH, b0, d0), part(DEEP, HIGH, d1, b1), part(DEEP, SILL, d0, d1), part(LINTEL, HIGH, d0, d1)];
}

function hatch(rooms: [number, number], axis: 'x' | 'z', swings: -1 | 1, a0: number, a1: number, d0: number, d1: number): Hatch {
  const span = axis === 'x' ? { x0: a0, x1: a1, z0: d0, z1: d1 } : { x0: d0, x1: d1, z0: a0, z1: a1 };
  return { rooms, axis, swings, y0: SILL, y1: LINTEL, ...span };
}

function room(name: string, x0: number, x1: number, z0: number, z1: number, floor = 0): Room {
  return { name, x0, x1, z0, z1, ceiling: H, floors: [{ y: floor, area: (x1 - x0) * (z1 - z0) }], rest: floor };
}

const { doorway: D } = HELM;
const bilgeArea = (BILGE.x + X) * (Z - BILGE.z);

/** Under the hold's porthole, looking across at the gauge. */
const SPARES = { x: -11.15, y: 0.95, z: -2.98, yaw: Math.PI };

/** Either side of whoever is at the wheel. */
const LEVERS = { throttle: { x: 4.05, y: 0.6, z: -0.62 }, ballast: { x: 4.05, y: 0.6, z: -2.18 } };

export const SUB: Level = {
  boxes: [
    ...HELM.boxes,
    ...Object.values(LEVERS).map((l) => standing('lever', l.x, l.y, l.z, 0.2, 0.7, 0.16)),
    box('shell', STERN - WALL, H, -Z - WALL, X + WALL, HIGH, Z + WALL),
    box('shell', STERN - WALL, DEEP, -Z - WALL, X + WALL, HIGH, -Z),
    box('shell', STERN - WALL, DEEP, Z, X + WALL, HIGH, Z + WALL),
    box('shell', X, DEEP, -Z, X + WALL, HIGH, Z),
    box('shell', STERN - WALL, DEEP, -Z, STERN, HIGH, Z),
    ...bulkhead('x', -5.5, -5, -Z, Z, D.z0, D.z1),
    ...bulkhead('x', -15, -14.5, -Z, Z, -0.6, 0.6),
    ...bulkhead('x', -19.5, -19, -Z, Z, -0.6, 0.6),
    ...bulkhead('z', -1.1, -0.8, -19, -15, -17.6, -16.4),
    ...bulkhead('z', 0.8, 1.1, -19, -15, -17.6, -16.4),
    box('shell', -19, DEEP, -Z, -5.5, 0, Z),
    box('shell', STERN, DEEP, -Z, -19.5, ENGINE_FLOOR, Z),
    box('shell', -19, GANGWAY_CEILING, -0.8, -15, HIGH, 0.8),

    // Hold. The rack by the helm bulkhead is where spare parts will be kept.
    standing('post', -8.3, 0, -1.5, 0.24, H, 0.24),
    standing('post', -11.7, 0, 1.5, 0.24, H, 0.24),
    standing('crate', -12.95, 0, 2.95, 0.85, 0.8, 0.85),
    standing('crate', -12.95, 0.8, 3.0, 0.55, 0.5, 0.55),
    standing('crate', -12.1, 0, 3.05, 0.62, 0.55, 0.62),
    standing('crate', -6.3, 0, -2.95, 0.9, 0.8, 0.9),
    standing('barrel', -14.1, 0, 3.05, 0.62, 0.85, 0.62),
    standing('barrel', -7.1, 0, -3.1, 0.6, 0.8, 0.6),
    standing('spares', SPARES.x, 0, SPARES.z, 0.72, SPARES.y, 0.72),
    box('rack', -5.95, 0, 1.2, -5.5, 1.6, 3.2),

    // Sonar nook, and the bench in the lock.
    box('console', -19, 0, -3.3, -18.25, 0.85, -1.4),
    box('rack', -19, 0, 1.4, -18.65, 1.6, 3.1),

    // Engine room, a step down from the rest. The bare wall aft of the hatch is for the power board.
    box('step', -19.95, ENGINE_FLOOR, -0.7, -19.5, -0.11, 0.7),
    box('engine', -24.4, ENGINE_FLOOR, -0.85, -22, 0.85, 0.85),
    box('boiler', -26.3, ENGINE_FLOOR, -3.1, -24.95, 1.9, -1.75),
    standing('pump', -20.5, ENGINE_FLOOR, 3.15, 0.5, 0.85, 0.5),
    standing('barrel', -25.9, ENGINE_FLOOR, 3.05, 0.62, 0.85, 0.62),
  ],
  spawns: [
    { x: -0.8, y: 0, z: 0.7, yaw: -Math.PI / 2 },
    { x: 0.9, y: 0, z: 0.5, yaw: Math.PI / 2 },
    { x: 0.6, y: 0, z: -1.6, yaw: Math.PI },
    { x: -2.8, y: 0, z: 0.2, yaw: -Math.PI / 2 },
  ],
  rooms: [
    {
      name: 'helm', x0: -X, x1: X, z0: -Z, z1: Z, ceiling: H,
      floors: [{ y: LOW, area: bilgeArea }, { y: 0, area: 4 * X * Z - bilgeArea }], rest: HELM.fittings.water.y,
    },
    room('hold', -14.5, -5.5, -Z, Z),
    room('sonar', -19, -15, -Z, -1.1),
    // Its low ceiling is left out here: a gangway full to the top still passes water on under pressure.
    room('gangway', -19, -15, -0.8, 0.8),
    room('lock', -19, -15, 1.1, Z),
    room('engine', STERN, -19.5, -Z, Z, ENGINE_FLOOR),
  ],
  hatches: [
    hatch([1, 0], 'x', -1, -5.5, -5, D.z0, D.z1),
    hatch([3, 1], 'x', 1, -15, -14.5, -0.6, 0.6),
    hatch([5, 3], 'x', -1, -19.5, -19, -0.6, 0.6),
    hatch([2, 3], 'z', -1, -1.1, -0.8, -17.6, -16.4),
    hatch([3, 4], 'z', 1, 0.8, 1.1, -17.6, -16.4),
  ],
  // Only where a goblin can stand in front and nothing hangs in the way.
  panels: [
    { room: 0, faces: '+z', at: -Z, u0: -1.45, u1: -0.3, y0: 0.4, y1: 1.05 },
    { room: 0, faces: '+z', at: -Z, u0: 1.95, u1: 2.3, y0: 0.4, y1: 1.5 },
    { room: 0, faces: '-z', at: Z, u0: 2.0, u1: 3.1, y0: 0.4, y1: 1.2 },
    { room: 0, faces: '-x', at: X, u0: 0.85, u1: 1.5, y0: 0.4, y1: 1.6 },
    { room: 1, faces: '+z', at: -Z, u0: -14.1, u1: -12.2, y0: 0.4, y1: 1.6 },
    { room: 1, faces: '+z', at: -Z, u0: -9.4, u1: -8.8, y0: 0.4, y1: 1.6 },
    { room: 1, faces: '-z', at: Z, u0: -11.2, u1: -8.8, y0: 0.4, y1: 1.3 },
    { room: 1, faces: '-z', at: Z, u0: -7.8, u1: -6.4, y0: 0.4, y1: 1.6 },
    { room: 2, faces: '+z', at: -Z, u0: -17.9, u1: -16.9, y0: 0.4, y1: 1.6 },
    { room: 4, faces: '-z', at: Z, u0: -18.2, u1: -15.4, y0: 0.4, y1: 1.6 },
    { room: 5, faces: '+z', at: -Z, u0: -24.1, u1: -21.9, y0: 0.1, y1: 1.3 },
    { room: 5, faces: '-z', at: Z, u0: -24.1, u1: -21.9, y0: 0.1, y1: 1.3 },
    { room: 5, faces: '+x', at: STERN, u0: -1.1, u1: 2.3, y0: 0.1, y1: 1.3 },
  ],
  pump: { x: -20.5, y: 0.5, z: 2.8 },
  posts: [
    { kind: 'helm', x: 3.5, z: -1.4, yaw: -Math.PI / 2, at: { x: 4.1, y: 1.45, z: -1.4 } },
    { kind: 'sonar', x: -17.85, z: -2.35, yaw: Math.PI / 2, at: { x: -18.6, y: 1.2, z: -2.35 } },
  ],
  flywheel: { x: -21.98, y: 0.4, z: 0 },
  levers: LEVERS,
  spares: SPARES,
  gauge: { x: -10, y: 1.98, z: Z, radius: 0.32, faces: '-z' },
  loose: [
    { kind: 'bucket', x: -7.6, z: 2.2 }, { kind: 'keg', x: -9.7, z: -2.6 }, { kind: 'keg', x: -10.2, z: -2.9 },
    { kind: 'box', x: -13.6, z: -1.4 }, { kind: 'bottle', x: -9.2, z: 0.9 }, { kind: 'box', x: 1.2, z: -2.7 },
    { kind: 'bottle', x: 1.6, z: 2.4 }, { kind: 'bucket', x: -21.2, z: -2.4 }, { kind: 'keg', x: -25.2, z: 2.3 },
    { kind: 'bottle', x: -15.6, z: -2.9 }, { kind: 'bucket', x: -15.5, z: 2.9 },
  ],
  fittings: {
    portholes: [
      ...HELM.fittings.portholes,
      { x: -10.3, y: 1.55, z: -Z, radius: 0.36, faces: '+z' },
      { x: -15.9, y: 1.45, z: -Z, radius: 0.26, faces: '+z' },
      { x: -20.7, y: 1.45, z: -Z, radius: 0.3, faces: '+z' },
    ],
    lanterns: [
      ...HELM.fittings.lanterns,
      { x: -10, y: H, z: 0.1, rope: 0.7, live: true },
      { x: -17, y: GANGWAY_CEILING, z: 0, rope: 0.36, live: false },
      { x: -17.2, y: H, z: -2.4, rope: 0.6, live: false, tint: '#7fe0c0' },
      { x: -17.2, y: H, z: 2.3, rope: 0.6, live: false, tint: '#9fb8ff' },
      { x: -21.2, y: H, z: 0.9, rope: 0.7, live: true, tint: '#ff9a55' },
    ],
  },
};
