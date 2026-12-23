/**
 * The space goblins walk in. All coordinates are relative to the sub, never the world, so
 * walking is identical whether or not the sub is moving. Y is up; yaw 0 faces -Z.
 */
export type BoxKind = 'shell' | 'deck' | 'step' | 'post' | 'crate' | 'barrel' | 'tabletop' | 'leg';

export interface Box {
  kind: BoxKind;
  x0: number; y0: number; z0: number;
  x1: number; y1: number; z1: number;
}

export interface Level {
  boxes: Box[];
  spawns: { x: number; y: number; z: number; yaw: number }[];
}

export const ROOM = { halfX: 5, halfZ: 3.5, height: 2.6 };

function box(kind: BoxKind, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number): Box {
  return { kind, x0, y0, z0, x1, y1, z1 };
}

/** A box standing on `y`, centred on x and z. */
function standing(kind: BoxKind, x: number, y: number, z: number, w: number, h: number, d: number): Box {
  return box(kind, x - w / 2, y, z - d / 2, x + w / 2, y + h, z + d / 2);
}

const { halfX: X, halfZ: Z, height: H } = ROOM;
const WALL = 0.5;

export const TEST_ROOM: Level = {
  boxes: [
    box('shell', -X - WALL, -WALL, -Z - WALL, X + WALL, 0, Z + WALL),
    box('shell', -X - WALL, H, -Z - WALL, X + WALL, H + WALL, Z + WALL),
    box('shell', -X - WALL, 0, -Z - WALL, -X, H, Z + WALL),
    box('shell', X, 0, -Z - WALL, X + WALL, H, Z + WALL),
    box('shell', -X, 0, -Z - WALL, X, H, -Z),
    box('shell', -X, 0, Z, X, H, Z + WALL),

    box('deck', 2.8, 0, -Z, X, 0.6, 0.4),
    box('step', 2.5, 0, -2.2, 2.8, 0.4, -0.9),
    box('step', 2.2, 0, -2.2, 2.5, 0.2, -0.9),

    standing('post', -1.7, 0, -1.5, 0.24, H, 0.24),
    standing('post', 1.7, 0, 1.4, 0.24, H, 0.24),

    standing('crate', -4.45, 0, -2.95, 0.8, 0.8, 0.8),
    standing('crate', -3.5, 0, -3.05, 0.62, 0.55, 0.62),
    standing('crate', -4.5, 0.8, -3.0, 0.5, 0.5, 0.5),
    standing('crate', 0.95, 0, 3.05, 0.55, 0.5, 0.55),

    standing('barrel', 4.5, 0, 3.0, 0.62, 0.85, 0.62),
    standing('barrel', 3.75, 0, 3.05, 0.62, 0.85, 0.62),
    standing('barrel', 4.5, 0.6, -3.0, 0.62, 0.85, 0.62),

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
};
