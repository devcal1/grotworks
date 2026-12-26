import { TUNING } from '../tuning.ts';
import { DEEP, type Pose } from './diving.ts';
import { type Box, type Cover, DOOR, type Hatch, type Drain, type Level, type Opening, type Room, THICK } from './level.ts';
import type { Surroundings } from './movement.ts';

const W = TUNING.water;
const GRAVITY = 9.8;
/** Heights between entries in a room's table of volumes. */
const SLICE = 0.05;
/**
 * A full room can hold a little more, under pressure, as if a narrow pipe stood on its ceiling.
 * That is what drives water on through doorways and up through openings. In square metres.
 */
const PIPE = 0.8;
/** How high water can stand in that pipe. */
const PRESSED = 6;

/** How much water a room holds up to each height, since the hull leaves no simple rule for it. */
const tables = new WeakMap<Room, number[]>();
function tableOf(room: Room): number[] {
  let table = tables.get(room);
  if (table) return table;
  const areaAt = (y: number) => {
    let area = 0;
    for (let x = room.x0 + 0.05; x < room.x1; x += 0.1) area += 0.2 * room.hull.halfAt(x, y);
    // Never quite nothing, so a level can always be found.
    return Math.max(area, 0.5);
  };
  table = [0];
  const slices = Math.round((room.ceiling - room.floor) / SLICE);
  for (let i = 0; i < slices; i++) table.push(table[i]! + areaAt(room.floor + (i + 0.5) * SLICE) * SLICE);
  tables.set(room, table);
  return table;
}

export const capacity = (room: Room) => tableOf(room).at(-1)!;
/** The most that can be forced into a room. */
export const crammed = (room: Room) => capacity(room) + PIPE * PRESSED;

/** How much water a room holds when it stands at `level`. */
export function volumeAt(room: Room, level: number): number {
  const table = tableOf(room);
  const at = Math.max(0, Math.min(table.length - 1, (level - room.floor) / SLICE));
  const i = Math.min(Math.floor(at), table.length - 2);
  return table[i]! + (table[i + 1]! - table[i]!) * (at - i);
}

/** How high a volume of water would stand in a room: over the ceiling if it is under pressure. */
function headOf(room: Room, volume: number): number {
  const table = tableOf(room);
  if (volume >= table.at(-1)!) return room.ceiling + (volume - table.at(-1)!) / PIPE;
  if (volume <= 0) return room.floor;
  let [low, high] = [0, table.length - 1];
  while (high - low > 1) {
    const middle = (low + high) >> 1;
    if (table[middle]! <= volume) low = middle;
    else high = middle;
  }
  return room.floor + (low + (volume - table[low]!) / (table[high]! - table[low]!)) * SLICE;
}

/** How high a volume of water stands in a room. An empty room gives its floor. */
export const levelOf = (room: Room, volume: number) => Math.min(room.ceiling, headOf(room, volume));

/** How much water one more metre would take. */
function surfaceArea(room: Room, head: number): number {
  if (head >= room.ceiling) return PIPE;
  const table = tableOf(room);
  const i = Math.max(0, Math.min(table.length - 2, Math.floor((head - room.floor) / SLICE)));
  return (table[i + 1]! - table[i]!) / SLICE;
}

/** Which way is down inside the sub: how much deeper level water stands for each metre towards the bow, and to starboard. */
export interface Slope { x: number; z: number }
export const LEVEL: Slope = { x: 0, z: 0 };

/** Half a room's mean width. */
const widths = new WeakMap<Room, number>();
function widthOf(room: Room): number {
  let wide = widths.get(room);
  if (!wide) widths.set(room, wide = capacity(room) / ((room.x1 - room.x0) * (room.ceiling - room.floor)));
  return wide;
}

/**
 * Where the surface crosses the middle of a room, given how high the same water would stand if the
 * sub were level. When the low end is deep and the high end dry, that can be under the floor.
 */
export function surfaceMid(room: Room, level: number, slope: Slope): number {
  const fall = Math.abs(slope.x) * (room.x1 - room.x0) + Math.abs(slope.z) * widthOf(room);
  if (fall < 1e-4) return level;
  const [deep, spare] = [level - room.floor, room.ceiling - level];
  // A wedge of water in the low corner, or a wedge of air in the high one.
  if (deep < fall / 2) return room.floor + Math.sqrt(2 * fall * Math.max(0, deep)) - fall / 2;
  if (spare < fall / 2) return room.ceiling - Math.sqrt(2 * fall * Math.max(0, spare)) + fall / 2;
  return level;
}

/** Let water find its way through open hatches and down openings for one step. Changes `volumes`. */
export function flow(level: Level, volumes: number[], open: boolean[], seconds: number, slope = LEVEL): void {
  const pass = ([a, b]: [number, number], at: { x: number; z: number }, sill: number, rateAt: (high: number, low: number, drop: number) => number) => {
    const heads = [a, b].map((i) => {
      const room = level.rooms[i]!;
      const head = headOf(room, volumes[i]!);
      const over = slope.x * (at.x - (room.x0 + room.x1) / 2) + slope.z * at.z;
      if (head >= room.ceiling) return head + over;
      return Math.max(room.floor, Math.min(room.ceiling, surfaceMid(room, head, slope) + over));
    }) as [number, number];
    const [from, to] = heads[0] > heads[1] ? [a, b] : [b, a];
    const [high, low] = [Math.max(...heads), Math.min(...heads)];
    const drop = high - Math.max(low, sill);
    if (drop <= 1e-5) return;
    // Never past level, or the two rooms would slosh for ever.
    const [fromRoom, toRoom] = [level.rooms[from]!, level.rooms[to]!];
    const fromArea = surfaceArea(fromRoom, high);
    // Falling on a room that is not yet up to the sill cannot overshoot.
    const settle = low < sill - 0.1 ? Infinity : drop * (fromArea * surfaceArea(toRoom, low)) / (fromArea + surfaceArea(toRoom, low)) * 0.5;
    // On a slope, a room can pour from its low end while its water would lie below the sill if level.
    const spare = Math.max(volumes[from]! - volumeAt(fromRoom, sill), slope === LEVEL ? 0 : volumes[from]! * Math.min(1, (high - sill) / Math.max(0.05, high - fromRoom.floor)) * 0.5);
    const moved = Math.max(0, Math.min(rateAt(high, low, drop) * seconds, settle, spare, crammed(toRoom) - volumes[to]!));
    volumes[from]! -= moved;
    volumes[to]! += moved;
  };
  // From the top down, so water does not wait a step on each deck.
  for (const o of [...level.openings].sort((p, q) => q.y1 - p.y1)) {
    if (o.rooms[0] === o.rooms[1] || covered(level, open, o)) continue;
    const [wide, long] = [o.x1 - o.x0, o.z1 - o.z0];
    // Over the rim on all four sides, until the whole hole runs full.
    pass(o.rooms, { x: (o.x0 + o.x1) / 2, z: (o.z0 + o.z1) / 2 }, o.y1, (_, __, drop) => W.fall * Math.min(2 * (wide + long) * drop, wide * long) * Math.sqrt(2 * GRAVITY * drop));
  }
  for (const { rooms, x, z, foot, top, wide } of passages(level, open)) {
    pass(rooms, { x, z }, foot, (high, low, drop) => {
      // Falling freely over the foot, plus pushed through below the lower surface.
      const free = Math.max(0, Math.min(high, top) - Math.max(low, foot));
      const under = Math.max(0, Math.min(low, top) - foot);
      return W.flow * wide * Math.sqrt(2 * GRAVITY * drop) * (free * 0.6 + under);
    });
  }
}

/** Is there a cover shut over this opening? */
export const covered = (level: Level, open: boolean[], o: Opening): boolean =>
  level.covers.some((c, i) => level.openings[c.opening] === o && open[level.hatches.length + i] === false);

/** A way for water through a wall: a doorway from the deck up, for its lip is a grating, or a drain. `x0` and `x1` are the wall's faces. */
export interface Passage { rooms: [number, number]; x: number; z: number; x0: number; x1: number; foot: number; top: number; wide: number }
export function passages(level: Level, open: boolean[]): Passage[] {
  const through = (b: Hatch | Drain, foot: number): Passage => ({ rooms: b.rooms, x: (b.x0 + b.x1) / 2, z: (b.z0 + b.z1) / 2, x0: b.x0, x1: b.x1, foot, top: b.y1, wide: b.z1 - b.z0 });
  return [...level.hatches.filter((_, i) => open[i]).map((h) => through(h, h.y0 - DOOR.sill)), ...level.drains.map((d) => through(d, d.y0))];
}

/** How hard water is running through a passage, 0 to 1, and which way: above 0 towards the bow. */
export function running(level: Level, state: Pick<Flooding, 'levels' | 'slope'>, p: Passage): number {
  const [aft, fore] = [heightAt(level, state, p.rooms[0], p.x0, p.z), heightAt(level, state, p.rooms[1], p.x1, p.z)];
  const deep = Math.max(aft, fore) - p.foot;
  const drop = Math.max(aft, fore) - Math.max(Math.min(aft, fore), p.foot);
  if (deep < 0.015 || drop < 0.008) return 0;
  return Math.sign(aft - fore) * Math.min(1, Math.sqrt(drop) * 1.3) * Math.min(1, 0.35 + deep * 2);
}

/** The part of the sub's state that changes how anyone moves. */
export interface Flooding {
  /** Surface height in each room. */
  levels: number[];
  /** Is each hatch open, and after them each cover? */
  open: boolean[];
  /** How the sub leans, and so how the water in it lies. */
  slope: Slope;
  /** Which way the sea carries off whoever is in it, in the ship's coordinates. */
  drift?: { x: number; z: number };
  /** Holes in the aeroplane with the wind at them, and how hard each pulls, 0 to 1. */
  holes?: { x: number; y: number; z: number; pull: number }[];
}

const LEAF = 0.16;
/** Where a hatch shuts: flush with the wall on the side it swings to. */
export const shutAt = (h: Hatch) => (h.swings > 0 ? h.x1 - LEAF / 2 : h.x0 + LEAF / 2);
/** A shut hatch as something to bump into. */
export function shutBox(hatch: Hatch): Box {
  const { y0, y1, z0, z1 } = hatch;
  const middle = shutAt(hatch);
  return { kind: 'hatch', x0: middle - LEAF / 2, x1: middle + LEAF / 2, y0, y1, z0, z1 };
}

/** The same for a cover: it fills its hole, flush with the deck. */
export const lidBox = ({ x0, x1, y0, y1, z0, z1 }: Cover): Box => ({ kind: 'cover', x0, x1, y0, y1, z0, z1 });

/** The room a place is in, or -1 in a doorway. The deck under a room counts as part of it. */
export const roomAt = (level: Level, x: number, y: number, z: number): number =>
  level.rooms.findIndex((r) => x >= r.x0 && x <= r.x1 && y >= r.floor - THICK && y < r.ceiling + 1e-6 && Math.abs(z) < (r.wide ?? 5));

/** Is water standing over an opening, rather than falling through it? */
export const brimming = (level: Level, levels: number[], o: Opening) => levels[o.rooms[0]]! >= level.rooms[o.rooms[0]]!.ceiling - 0.03;

/** Height of a room's own water over a place in it; its floor where that is dry. */
export function heightAt(level: Level, { levels, slope }: Pick<Flooding, 'levels' | 'slope'>, room: number, x: number, z: number): number {
  const r = level.rooms[room]!;
  const mid = surfaceMid(r, levels[room]!, slope);
  return Math.max(r.floor, Math.min(r.ceiling, mid + slope.x * (x - (r.x0 + r.x1) / 2) + slope.z * z));
}

/** Height of the surface over a place, or -Infinity where there is no water. */
export function waterAt(level: Level, state: Pick<Flooding, 'levels' | 'slope' | 'open'>, x: number, y: number, z: number): number {
  const room = roomAt(level, x, y, z);
  if (level.rooms[room]?.dry) return -Infinity;
  if (room >= 0) {
    // A full room under a wet one is all one depth of water, as far as anyone in it can tell.
    const { levels } = state;
    let surface = heightAt(level, state, room, x, z);
    for (let below = room, i = 0; i < level.openings.length; i++) {
      const o = level.openings[i]!;
      if (o.rooms[0] !== below || o.rooms[1] === below || !brimming(level, levels, o) || levels[o.rooms[1]]! < o.y1 + 0.01 || covered(level, state.open, o)) continue;
      below = o.rooms[1];
      surface = heightAt(level, state, below, x, z);
      i = -1;
    }
    return surface;
  }
  const h = level.hatches.find((d) => x >= d.x0 && x <= d.x1 && z >= d.z0 - 0.01 && z <= d.z1 + 0.01 && y > d.y0 - 0.3 && y < d.y1 + 0.1);
  if (!h) return -Infinity;
  const part = (x - h.x0) / (h.x1 - h.x0);
  // Below the sill there is no water in the doorway, whatever stands either side.
  const [a, b] = h.rooms.map((r) => Math.max(heightAt(level, state, r, x, z), h.y0)) as [number, number];
  const surface = a + (b - a) * part;
  return surface > h.y0 + 1e-3 ? surface : -Infinity;
}

/** How the wind pulls at whoever is near a hole, in metres a second. Walls stop it. */
export function windAt(level: Level, holes: Flooding['holes'], x: number, y: number, z: number): { x: number; z: number } {
  const total = { x: 0, z: 0 };
  if (!holes?.length) return total;
  const H = TUNING.raid.hole;
  const here = roomAt(level, x, y + 0.3, z);
  for (const h of holes) {
    const [dx, dz] = [h.x - x, h.z - z];
    const away = Math.hypot(dx, dz);
    // Its middle is in the skin, so it is looked for a little way in.
    if (away > H.reach || away < 0.05 || Math.abs(h.y - y - 0.5) > 1.6 || roomAt(level, h.x, h.y, h.z * 0.8) !== here) continue;
    const pull = (H.pull * h.pull * (1 - away / H.reach) ** 0.7) / away;
    total.x += dx * pull;
    total.z += dz * pull;
  }
  // However many there are, a goblin on its feet can walk away from them.
  const all = Math.hypot(total.x, total.z);
  if (all > H.most) for (const k of ['x', 'z'] as const) total[k] *= H.most / all;
  return total;
}

const NOWHERE: Pose = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, heading: 0, turning: 0 };

const solids = new WeakMap<Level, Map<string, Box[]>>();
/** Everything solid, with these hatches shut. The same list every time, so that others can keep notes on it. */
function solid(level: Level, open: boolean[]): Box[] {
  let made = solids.get(level);
  if (!made) solids.set(level, made = new Map());
  const key = open.map(Number).join('');
  let boxes = made.get(key);
  if (!boxes) made.set(key, boxes = level.boxes.concat(level.hatches.filter((_, i) => !open[i]).map(shutBox), level.covers.filter((_, i) => open[level.hatches.length + i] === false).map(lidBox)));
  return boxes;
}

/** The server and every browser build this from the same state, so predictions agree. */
export function surroundings(level: Level, state: Flooding, craft = NOWHERE, sea = DEEP): Surroundings {
  const { levels, open, slope } = state;
  const boxes = solid(level, open);

  /** Currents near each open doorway: strongest in it, fading with distance. */
  const doors = level.hatches.flatMap((h, i) => {
    if (!open[i]) return [];
    const [aft, fore] = [heightAt(level, state, h.rooms[0], h.x0, 0), heightAt(level, state, h.rooms[1], h.x1, 0)];
    const above = Math.max(aft, fore) - h.y0;
    const drop = Math.max(aft, fore) - Math.max(Math.min(aft, fore), h.y0);
    if (above < 0.08 || drop < 0.01) return [];
    const speed = Math.min(W.pull, 0.72 * Math.sqrt(2 * GRAVITY * drop)) * Math.min(above / 0.4, 1);
    return [{ speed: aft > fore ? speed : -speed, x: (h.x0 + h.x1) / 2, y: h.y0, z: (h.z0 + h.z1) / 2 }];
  });
  /** And towards openings that water is falling down. */
  const drains = level.openings.flatMap((o) => {
    const deep = heightAt(level, state, o.rooms[1], (o.x0 + o.x1) / 2, (o.z0 + o.z1) / 2) - o.y1;
    if (o.rooms[0] === o.rooms[1] || deep < 0.08 || brimming(level, levels, o) || covered(level, open, o)) return [];
    return [{ speed: Math.min(W.pull, 1.2 * Math.sqrt(2 * GRAVITY * deep)) * Math.min(deep / 0.4, 1), x: (o.x0 + o.x1) / 2, y: o.y1, z: (o.z0 + o.z1) / 2 }];
  });
  const fade = (away: number) => Math.max(0, 1 - Math.max(0, away - 0.4) / W.pullReach);

  return {
    hull: level.hull,
    boxes,
    posts: level.posts,
    ladders: level.ladders,
    craft,
    sea,
    waterAt: (x, y, z) => waterAt(level, state, x, y, z),
    slope,
    drift: state.drift ?? LEVEL,
    towed: level.kind === 'plane',
    windAt: (x, y, z) => windAt(level, state.holes, x, y, z),
    currentAt(x, y, z) {
      const total = { x: 0, z: 0 };
      const near = (c: { y: number }) => y > c.y - 0.5 && y < c.y + 2;
      for (const c of doors) if (near(c)) total.x += c.speed * fade(Math.hypot(x - c.x, z - c.z));
      for (const c of drains) {
        const [dx, dz] = [c.x - x, c.z - z];
        const away = Math.hypot(dx, dz);
        if (!near(c) || away < 0.05) continue;
        const pull = (c.speed * fade(away) * Math.min(1, away / 0.3)) / away;
        total.x += dx * pull;
        total.z += dz * pull;
      }
      return total;
    },
  };
}
