/**
 * The sub's round hull: a circle at every point along it, largest in the middle and closing at the
 * ends. Coordinates are those of level.ts. Its inner face is what goblins bump into, water fills,
 * and boards are nailed to.
 */
export const HULL = { long: 11.5, radius: 4.1, axis: 0.9, blunt: 2.6 };

/** East of here is not the sub at all, but the dock, which has no hull round it. */
export const ASHORE = 100;

/** Radius of the hull at a place along it; 0 beyond the ends. */
export function radiusAt(x: number): number {
  const part = Math.abs(x) / HULL.long;
  return part >= 1 ? 0 : HULL.radius * (1 - part ** HULL.blunt) ** (1 / HULL.blunt);
}

/** How fast the radius grows towards the bow. */
function taper(x: number): number {
  const r = Math.max(radiusAt(x), 0.2) / HULL.radius;
  const part = Math.min(Math.abs(x) / HULL.long, 1);
  return -Math.sign(x) * (HULL.radius / HULL.long) * part ** (HULL.blunt - 1) * r ** (1 - HULL.blunt);
}

/** Half the width of the hull at a height; 0 where there is none. */
export const halfAt = (x: number, y: number) => Math.sqrt(Math.max(0, radiusAt(x) ** 2 - (y - HULL.axis) ** 2));

/** The direction straight in from a spot on the hull. */
export function inwardAt(x: number, y: number, z: number): { x: number; y: number; z: number } {
  const across = Math.hypot(y - HULL.axis, z) || 1;
  const n = { x: taper(x), y: -(y - HULL.axis) / across, z: -z / across };
  const long = Math.hypot(n.x, n.y, n.z);
  return { x: n.x / long, y: n.y / long, z: n.z / long };
}

/** A spot on the hull as something fixed there: which way it faces, and how far that leans up. */
export interface Mount { x: number; y: number; z: number; yaw: number; tilt: number }

/** `side` is -1 for port and 1 for starboard. */
export function mountAt(x: number, y: number, side: number): Mount {
  const z = side * halfAt(x, y);
  const n = inwardAt(x, y, z);
  return { x, y, z, yaw: Math.atan2(n.x, n.z), tilt: Math.asin(n.y) };
}
/** The level direction something mounted faces. */
export const outOf = (m: { yaw: number }) => ({ x: Math.sin(m.yaw), z: Math.cos(m.yaw) });

/** Push an upright cylinder inside the hull. The hull is convex, so only its two ends can touch. */
export function confine(x: number, z: number, radius: number, low: number, high: number): { x: number; z: number; moved: boolean } {
  let moved = false;
  if (x > ASHORE) return { x, z, moved };
  for (let pass = 0; pass < 6; pass++) {
    let worst = -1e-5;
    let push = { x: 0, z: 0 };
    for (const y of [low, high]) {
      const across = Math.max(Math.hypot(y - HULL.axis, z), 1e-6);
      const [gx, gz] = [taper(x), -z / across];
      const steep = Math.hypot(gx, gz);
      if (steep < 1e-6) continue;
      const [nx, nz] = [gx / steep, gz / steep];
      const room = radiusAt(x - nx * radius) - Math.hypot(y - HULL.axis, z - nz * radius);
      if (room >= worst) continue;
      worst = room;
      const far = Math.min(-room / steep, 0.3);
      push = { x: nx * far, z: nz * far };
    }
    if (worst === -1e-5) break;
    x += push.x;
    z += push.z;
    moved = true;
  }
  return { x, z, moved };
}

/** Is an upright cylinder inside the hull? */
export function holds(x: number, z: number, radius: number, low: number, high: number): boolean {
  if (x > ASHORE) return true;
  for (const y of [low, high]) {
    const across = Math.max(Math.hypot(y - HULL.axis, z), 1e-6);
    const [gx, gz] = [taper(x), -z / across];
    const steep = Math.hypot(gx, gz) || 1;
    if (radiusAt(x - (gx / steep) * radius) < Math.hypot(y - HULL.axis, z - (gz / steep) * radius)) return false;
  }
  return true;
}
