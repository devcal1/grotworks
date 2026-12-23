/**
 * The space goblins walk in. All coordinates are relative to the sub, never the world, so
 * walking is identical whether or not the sub is moving. Y is up; yaw 0 faces -Z.
 *
 * The Blender scripts in art/ read this file too, so models always match what goblins bump into.
 * After changing it, run `npm run art`.
 */
export type BoxKind = 'shell' | 'deck' | 'step' | 'post' | 'crate' | 'barrel' | 'tabletop' | 'leg' | 'wheel' | 'bollard';

export interface Box {
  kind: BoxKind;
  x0: number; y0: number; z0: number;
  x1: number; y1: number; z1: number;
}

export interface Level {
  boxes: Box[];
  spawns: { x: number; y: number; z: number; yaw: number }[];
  /** Things with a place but no effect on walking. */
  fittings: {
    /** Round windows. `faces` is the direction from the sea into the room. */
    portholes: { x: number; y: number; z: number; radius: number; faces: '-x' | '+z' }[];
    /** Hook on the ceiling, and how far below it the flame hangs. */
    lanterns: { x: number; y: number; z: number; rope: number; live: boolean }[];
    /** Middle of the ship's wheel. Its axle runs along X. */
    wheel: { x: number; y: number; z: number; radius: number };
    /** Standing water in the bilge. */
    water: { x0: number; z0: number; x1: number; z1: number; y: number };
  };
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

export const TEST_ROOM: Level = {
  boxes: [
    // Floor, in three pieces around and under the bilge.
    box('shell', BILGE.x, -WALL, -Z - WALL, X + WALL, 0, Z + WALL),
    box('shell', -X - WALL, -WALL, -Z - WALL, BILGE.x, 0, BILGE.z),
    box('shell', -X - WALL, LOW - WALL, BILGE.z - WALL, BILGE.x + WALL, LOW, Z + WALL),
    box('shell', -X - WALL, H, -Z - WALL, X + WALL, H + WALL, Z + WALL),
    box('shell', -X - WALL, LOW, -Z - WALL, -X, H, Z + WALL),
    box('shell', X, LOW, -Z - WALL, X + WALL, H, Z + WALL),
    box('shell', -X, LOW, -Z - WALL, X, H, -Z),
    box('shell', -X, LOW, Z, X, H, Z + WALL),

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
  spawns: [
    { x: -0.8, y: 0, z: 0.7, yaw: -Math.PI / 2 },
    { x: 0.9, y: 0, z: 0.5, yaw: Math.PI / 2 },
    { x: 0.6, y: 0, z: -1.6, yaw: Math.PI },
    { x: -2.8, y: 0, z: 0.2, yaw: -Math.PI / 2 },
  ],
  fittings: {
    portholes: [
      { x: X, y: 1.72, z: -1.4, radius: 0.44, faces: '-x' },
      { x: X, y: 1.5, z: 2.0, radius: 0.3, faces: '-x' },
      { x: -3.3, y: 1.55, z: -Z, radius: 0.3, faces: '+z' },
    ],
    lanterns: [
      { x: -0.3, y: H, z: -0.3, rope: 0.72, live: true },
      { x: 3.4, y: H, z: -2.5, rope: 0.6, live: false },
      { x: -3.6, y: H, z: 1.6, rope: 0.66, live: false },
    ],
    wheel: { x: 4.1, y: 1.36, z: -1.4, radius: 0.42 },
    water: { x0: -X, z0: BILGE.z, x1: BILGE.x, z1: Z, y: -0.1 },
  },
};
