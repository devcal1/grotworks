import { TUNING } from '../tuning.ts';
import type { Box, Hatch, Level, Room } from './level.ts';
import type { Surroundings } from './movement.ts';

const W = TUNING.water;
const GRAVITY = 9.8;

/** How much water a room holds when it stands at `level`. */
export function volumeAt(room: Room, level: number): number {
  const top = Math.min(level, room.ceiling);
  return room.floors.reduce((sum, f) => sum + f.area * Math.max(0, top - f.y), 0);
}

export const capacity = (room: Room) => volumeAt(room, room.ceiling);

/** How high a volume of water stands in a room. An empty room gives its lowest floor. */
export function levelOf(room: Room, volume: number): number {
  let area = 0;
  let level = room.floors[0]!.y;
  for (const [i, floor] of room.floors.entries()) {
    area += floor.area;
    const next = room.floors[i + 1]?.y ?? room.ceiling;
    const fits = area * (next - floor.y);
    if (volume <= fits) return level + Math.max(volume, 0) / area;
    volume -= fits;
    level = next;
  }
  return level;
}

/** Floor area under the surface: how much water one more metre would take. */
const surfaceArea = (room: Room, level: number) =>
  room.floors.reduce((sum, f, i) => sum + (i === 0 || level > f.y ? f.area : 0), 0);

/** Let water find its way through open hatches for one step. Changes `volumes`. */
export function flow(level: Level, volumes: number[], open: boolean[], seconds: number): void {
  for (const [i, hatch] of level.hatches.entries()) {
    if (!open[i]) continue;
    const [a, b] = hatch.rooms;
    const heights = [levelOf(level.rooms[a]!, volumes[a]!), levelOf(level.rooms[b]!, volumes[b]!)] as const;
    const [from, to] = heights[0] > heights[1] ? [a, b] : [b, a];
    const high = Math.max(...heights);
    const low = Math.min(...heights);
    const drop = high - Math.max(low, hatch.y0);
    if (drop <= 1e-5) continue;

    // Falling freely over the sill, plus pushed through below the lower surface.
    const free = Math.max(0, Math.min(high, hatch.y1) - Math.max(low, hatch.y0));
    const under = Math.max(0, Math.min(low, hatch.y1) - hatch.y0);
    const wide = hatch.axis === 'x' ? hatch.z1 - hatch.z0 : hatch.x1 - hatch.x0;
    const rate = W.flow * wide * Math.sqrt(2 * GRAVITY * drop) * (free * 0.6 + under);

    // Never past level, or the two rooms would slosh for ever.
    const [fromRoom, toRoom] = [level.rooms[from]!, level.rooms[to]!];
    const [fromArea, toArea] = [surfaceArea(fromRoom, high), surfaceArea(toRoom, low)];
    const settle = drop * (fromArea * toArea) / (fromArea + toArea) * 0.5;
    const spare = fromArea * (high - hatch.y0);
    const moved = Math.min(rate * seconds, settle, spare, capacity(toRoom) - volumes[to]!);
    volumes[from]! -= moved;
    volumes[to]! += moved;
  }
}

/** The part of the sub's state that changes how anyone moves. */
export interface Flooding {
  /** Surface height in each room. */
  levels: number[];
  /** Is each hatch open? */
  open: boolean[];
}

const THICKNESS = 0.16;
/** Where along its axis a hatch shuts: flush with the wall on the side it swings to. */
export const shutAt = (h: Hatch) => (h.swings > 0 ? h[`${h.axis}1`] - THICKNESS / 2 : h[`${h.axis}0`] + THICKNESS / 2);
/** A shut hatch as something to bump into. */
export function shutBox(hatch: Hatch): Box {
  const { x0, x1, y0, y1, z0, z1 } = hatch;
  const middle = shutAt(hatch);
  const across = hatch.axis === 'x' ? { x0: middle - THICKNESS / 2, x1: middle + THICKNESS / 2, z0, z1 } : { x0, x1, z0: middle - THICKNESS / 2, z1: middle + THICKNESS / 2 };
  return { kind: 'hatch', y0, y1, ...across };
}

const inside = (r: { x0: number; x1: number; z0: number; z1: number }, x: number, z: number) =>
  x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1;

export const roomAt = (level: Level, x: number, z: number): number => level.rooms.findIndex((r) => inside(r, x, z));

/** Height of the water's surface at a place, or -Infinity. */
export function waterAt(level: Level, levels: number[], x: number, z: number): number {
  const room = roomAt(level, x, z);
  if (room >= 0) return levels[room]!;
  const h = level.hatches.find((d) => inside(d, x, z));
  if (!h) return -Infinity;
  const part = h.axis === 'x' ? (x - h.x0) / (h.x1 - h.x0) : (z - h.z0) / (h.z1 - h.z0);
  // Below the sill there is no water in the doorway, whatever stands either side.
  const [a, b] = h.rooms.map((r) => Math.max(levels[r]!, h.y0)) as [number, number];
  const surface = a + (b - a) * part;
  return surface > h.y0 + 1e-3 ? surface : -Infinity;
}

/** The server and every browser build this from the same state, so predictions agree. */
export function surroundings(level: Level, state: Flooding): Surroundings {
  const { levels, open } = state;
  const boxes = level.boxes.concat(level.hatches.filter((_, i) => !open[i]).map(shutBox));

  /** Currents near each open doorway: strongest in it, fading with distance. */
  const currents = level.hatches.flatMap((h, i) => {
    if (!open[i]) return [];
    const [low, high] = [levels[h.rooms[0]]!, levels[h.rooms[1]]!];
    const above = Math.max(low, high) - h.y0;
    const drop = Math.max(low, high) - Math.max(Math.min(low, high), h.y0);
    if (above < 0.08 || drop < 0.01) return [];
    const speed = Math.min(W.pull, W.flow * 1.6 * Math.sqrt(2 * GRAVITY * drop)) * Math.min(above / 0.4, 1);
    return [{ h, speed: low > high ? speed : -speed, x: (h.x0 + h.x1) / 2, z: (h.z0 + h.z1) / 2 }];
  });

  return {
    boxes,
    posts: level.posts,
    waterAt: (x, z) => waterAt(level, levels, x, z),
    currentAt(x, z) {
      const total = { x: 0, z: 0 };
      for (const c of currents) {
        const away = Math.hypot(x - c.x, z - c.z);
        const fade = Math.max(0, 1 - Math.max(0, away - 0.4) / W.pullReach);
        total[c.h.axis] += c.speed * fade;
      }
      return total;
    },
  };
}
