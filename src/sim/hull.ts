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

/** What anything aboard needs to know of the shape round it, whichever vessel that is. */
export interface Hull {
  /** Half its width at a height; 0 where there is none. */
  halfAt(x: number, y: number): number;
  /** `side` is -1 for port and 1 for starboard. */
  mountAt(x: number, y: number, side: number): Mount;
  /** Push an upright cylinder inside. */
  confine(x: number, z: number, radius: number, low: number, high: number): { x: number; z: number; moved: boolean };
  /** Is an upright cylinder inside? */
  holds(x: number, z: number, radius: number, low: number, high: number): boolean;
  /** How high something this wide can rise before the hull closes over it. */
  roofAt(x: number, radius: number): number;
}

/** A hull as slices across it. */
interface Slices {
  /** How far out it goes at a place along it, by the same measure as `across`. */
  size(x: number, y: number): number;
  /** How far out a place is. Only a hull whose middle rises or falls along it needs `x`. */
  across(y: number, z: number, x: number): number;
  /** The level part of the way in, not made to any length. */
  lean(x: number, y: number, z: number): [number, number];
}

/** Collision for a convex hull. Only a cylinder's two ends can touch one. */
export function within({ size, across, lean }: Slices): Pick<Hull, 'confine' | 'holds'> {
  return {
    confine(x, z, radius, low, high) {
      let moved = false;
      if (x > ASHORE) return { x, z, moved };
      for (let pass = 0; pass < 6; pass++) {
        let worst = -1e-5;
        let push = { x: 0, z: 0 };
        for (const y of [low, high]) {
          const [gx, gz] = lean(x, y, z);
          const steep = Math.hypot(gx, gz);
          if (steep < 1e-6) continue;
          const [nx, nz] = [gx / steep, gz / steep];
          const room = size(x - nx * radius, y) - across(y, z - nz * radius, x - nx * radius);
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
    },
    holds(x, z, radius, low, high) {
      if (x > ASHORE) return true;
      for (const y of [low, high]) {
        const [gx, gz] = lean(x, y, z);
        const steep = Math.hypot(gx, gz) || 1;
        if (size(x - (gx / steep) * radius, y) < across(y, z - (gz / steep) * radius, x - (gx / steep) * radius)) return false;
      }
      return true;
    },
  };
}

/** The sub's. */
export const ROUND: Hull = {
  halfAt,
  mountAt,
  ...within({
    size: radiusAt,
    across: (y, z) => Math.hypot(y - HULL.axis, z),
    lean: (x, y, z) => [taper(x), -z / Math.max(Math.hypot(y - HULL.axis, z), 1e-6)],
  }),
  // Where there is still width for it, or it would be squeezed out sideways for ever.
  roofAt: (x, radius) => HULL.axis + Math.sqrt(Math.max(0, radiusAt(x) ** 2 - (radius + 0.5) ** 2)),
};
