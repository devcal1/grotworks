import * as THREE from 'three/webgpu';
import type { Box } from '../../sim/boxes.ts';
import type { Level } from '../../sim/level.ts';
import { roomAt } from '../../sim/water.ts';

/** Each room's things are in a layer of their own, so that rooms out of sight are not drawn, nor shadows of what is in another room. */
export const roomLayer = (room: number) => room + 1;
/** Drawn whatever can be seen. */
const ALWAYS = 1;
/** How far into the timbers round it a room still reaches. */
const WALLS = 0.16;

type Extent = Pick<Box, 'x0' | 'x1' | 'y0' | 'y1' | 'z0' | 'z1'>;
/** Part of the picture, from -1 to 1 each way. */
interface Part { left: number; right: number; low: number; high: number }
const ALL: Part = { left: -1, right: 1, low: -1, high: 1 };

/** The layers of every room that something reaches into. */
export function layersOf(level: Pick<Level, 'rooms'>, x0: number, x1: number, y0: number, y1: number): number {
  let mask = 0;
  for (const [i, r] of level.rooms.entries()) if (x1 > r.x0 - WALLS && x0 < r.x1 + WALLS && y1 > r.floor - WALLS && y0 < r.ceiling + WALLS) mask |= 1 << roomLayer(i);
  return mask || ALWAYS;
}

/** Put everything fixed in the layers of the rooms it stands in. Only what never moves far. */
export function settle(level: Pick<Level, 'rooms'>, ...things: THREE.Object3D[]): void {
  const box = new THREE.Box3();
  for (const thing of things) {
    thing.updateWorldMatrix(true, true);
    thing.traverse((o) => {
      if (!(o instanceof THREE.Mesh || o instanceof THREE.Sprite)) return;
      // Turning and swinging things need some room about them.
      box.setFromObject(o).expandByScalar(0.1);
      o.layers.mask = layersOf(level, box.min.x, box.max.x, box.min.y, box.max.y);
    });
  }
}

/** The same for one that goes about, wherever it is now. `reach` is how far it sticks out, and `high` how far up. */
export function carry(level: Pick<Level, 'rooms'>, thing: THREE.Object3D, at: { x: number; y: number; z: number } | null, reach = 0.5, high = 1.3): void {
  const mask = at ? layersOf(level, at.x - reach, at.x + reach, at.y - 0.2, at.y + high) : ALWAYS;
  if (thing.userData.housed === mask) return;
  thing.userData.housed = mask;
  thing.traverse((o) => { if (o instanceof THREE.Mesh || o instanceof THREE.Sprite) o.layers.mask = mask; });
}

/** Which rooms can be seen from where, through whatever stands open. */
export class Sight {
  private readonly level: Pick<Level, 'rooms' | 'hatches' | 'openings' | 'drains'>;
  private readonly turned = new THREE.Matrix4();
  /** The layers in sight. */
  mask = -1;

  constructor(level: Level) {
    this.level = level;
  }

  sees(room: number): boolean {
    return (this.mask & (1 << roomLayer(room))) !== 0;
  }

  /** `ajar` says which hatches are at all open. */
  look(camera: THREE.PerspectiveCamera, ajar: boolean[]): number {
    const { level } = this;
    const { x, y, z } = camera.position;
    const here = roomAt(level as Level, x, y, z);
    if (here < 0) return (this.mask = -1);
    this.turned.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    const doors: { rooms: [number, number]; box: Extent }[] = [
      ...level.hatches.filter((_, i) => ajar[i]).map((h) => ({ rooms: h.rooms, box: h })),
      ...level.openings.filter((o) => o.rooms[0] !== o.rooms[1]).map((o) => ({ rooms: o.rooms, box: o })),
      ...level.drains.map((d) => ({ rooms: d.rooms as [number, number], box: d })),
    ];
    let mask = ALWAYS;
    // On from room to room, through as much of each opening as the last one left in sight.
    const enter = (room: number, part: Part, by: number[]) => {
      mask |= 1 << roomLayer(room);
      for (const [i, { rooms, box }] of doors.entries()) {
        if (by.includes(i) || !rooms.includes(room)) continue;
        const left = this.through(box, part, camera.position);
        if (left) enter(rooms[0] === room ? rooms[1] : rooms[0], left, [...by, i]);
      }
    };
    enter(here, ALL, []);
    return (this.mask = mask);
  }

  /** What is left of a part of the picture past an opening. */
  private through(b: Extent, part: Part, eye: THREE.Vector3): Part | null {
    const wide = 0.2;
    if (eye.x > b.x0 - 0.4 && eye.x < b.x1 + 0.4 && eye.y > b.y0 - 0.4 && eye.y < b.y1 + 0.4 && eye.z > b.z0 - 0.4 && eye.z < b.z1 + 0.4) return part;
    const seen: Part = { left: Infinity, right: -Infinity, low: Infinity, high: -Infinity };
    const near = 0.01;
    const corners = Array.from({ length: 8 }, (_, i) =>
      new THREE.Vector4(i & 1 ? b.x1 + wide : b.x0 - wide, i & 2 ? b.y1 + wide : b.y0 - wide, i & 4 ? b.z1 + wide : b.z0 - wide, 1).applyMatrix4(this.turned));
    const spot = (x: number, y: number) => {
      seen.left = Math.min(seen.left, x);
      seen.right = Math.max(seen.right, x);
      seen.low = Math.min(seen.low, y);
      seen.high = Math.max(seen.high, y);
    };
    for (const [i, v] of corners.entries()) {
      if (v.w >= near) spot(v.x / v.w, v.y / v.w);
      // Where an edge passes behind the eye, as far along it as is still in front.
      for (const bit of [1, 2, 4]) {
        const u = corners[i ^ bit]!;
        if (i & bit || (v.w >= near) === (u.w >= near)) continue;
        const t = (near - v.w) / (u.w - v.w);
        spot((v.x + (u.x - v.x) * t) / near, (v.y + (u.y - v.y) * t) / near);
      }
    }
    const left = { left: Math.max(part.left, seen.left), right: Math.min(part.right, seen.right), low: Math.max(part.low, seen.low), high: Math.min(part.high, seen.high) };
    return left.left < left.right && left.low < left.high ? left : null;
  }
}
