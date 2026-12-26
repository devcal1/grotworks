/**
 * Going outside. A goblin aboard is kept in the sub's coordinates; one in the sea is kept in the
 * world's, and `Body.out` says which. The diving pot is where one becomes the other: a chamber over
 * the hatch in the lock that holds one suited goblin while it floods or drains.
 */
import { TUNING } from '../tuning.ts';
import { jetAt } from './geysers.ts';
import { clearance, driftAt } from './seafloor.ts';
import type { Craft } from './craft.ts';
import { HULL, radiusAt } from './hull.ts';
import { LOW, POT } from './level.ts';
import { type Body, BUTTON, type Input, STEP, type Surroundings } from './movement.ts';

const D = TUNING.diver;
const C = TUNING.craft;
const S = TUNING.salvage;
export type Place = { x: number; y: number; z: number };
/** How far a place is from something solid (negative inside it), and which way is out. */
export interface Gap { gap: number; nx: number; ny: number; nz: number }

/** The sea a vessel is in, for whoever goes out into it. Places are in the vessel's coordinates, but for the sea's own. */
export interface Waters {
  /** Rock, sand and wreck, in the world. */
  clearance(x: number, y: number, z: number): Gap;
  /** How the water moves, in the world. */
  driftAt(x: number, z: number, y?: number): { x: number; y?: number; z: number };
  /** How hard the water goes up at a place, if anything makes it. */
  lift?(x: number, y: number, z: number): number;
  /** The outside of the vessel's hull. */
  hullGap(p: Place, thick?: number): Gap;
  /** How high a diver's middle can come over a place in the world. */
  ceilingAt(x: number, z: number): number;
  /** Where divers go in and out, and where the winch's rope comes down from. */
  mouth: Place;
  block: Place;
  /** Metres of the rope that hang out when it is wound right in. */
  hangs: number;
}

/** The parts of the sub's state that say where it is and how it is moving. */
export type Pose = Pick<Craft, 'x' | 'y' | 'z' | 'vx' | 'vy' | 'vz' | 'heading' | 'turning'>;

/** Thickness of the hull's timbers. */
const SKIN = 0.3;
/** A diver bumps into things as a ball round its middle, which is this far above its feet. */
export const WAIST = 0.62;
const GIRTH = 0.42;

export const LOCK_STEPS = Math.round(D.lockSeconds * TUNING.net.stepsPerSecond);
/** Where the hatch opens, under the keel, in the sub's coordinates. */
export const MOUTH = { x: POT.x, y: HULL.axis - radiusAt(POT.x) - SKIN, z: POT.z };

/** Where the winch's rope comes out of the hull, further forward. It runs through a block that hangs there. */
export const BLOCK = { x: 2.45, y: HULL.axis - radiusAt(2.45) - SKIN - 0.42, z: 0 };

/** Where a place in the world is in the coordinates goblins aboard use, and the other way about. */
export function toLocal(c: Pick<Pose, 'x' | 'y' | 'z' | 'heading'>, p: Place): Place {
  const [cos, sin] = [Math.cos(c.heading), Math.sin(c.heading)];
  const [dx, dz] = [p.x - c.x, p.z - c.z];
  return { x: dx * cos + dz * sin, y: p.y - c.y + HULL.axis, z: -dx * sin + dz * cos };
}
export function toWorld(c: Pick<Pose, 'x' | 'y' | 'z' | 'heading'>, p: Place): Place {
  const [cos, sin] = [Math.cos(c.heading), Math.sin(c.heading)];
  return { x: c.x + p.x * cos - p.z * sin, y: c.y + p.y - HULL.axis, z: c.z + p.x * sin + p.z * cos };
}

/** A body in the sub's coordinates, wherever it is. Those aboard are returned as they are. */
export function aboard<T extends Body>(c: Pick<Pose, 'x' | 'y' | 'z' | 'heading'>, body: T): T {
  if (!body.out) return body;
  const [cos, sin] = [Math.cos(c.heading), Math.sin(c.heading)];
  return { ...body, ...toLocal(c, body), vx: body.vx * cos + body.vz * sin, vz: -body.vx * sin + body.vz * cos, yaw: body.yaw + c.heading };
}

/** Where the sub will be in some steps if nothing changes. It is heavy, so for a moment nothing does. */
export function ahead<T extends Pose>(c: T, steps: number): T {
  const t = steps * STEP;
  return { ...c, x: c.x + c.vx * t, y: c.y + c.vy * t, z: c.z + c.vz * t, heading: c.heading + c.turning * t };
}

/** How full the pot is, 0 to 1, for someone this far through it. See `Body.lock`. */
export function potWater(lock: number): number {
  const part = 1 - Math.abs(lock) / LOCK_STEPS;
  const ramp = (from: number, to: number) => Math.min(1, Math.max(0, (part - from) / (to - from)));
  return lock > 0 ? ramp(0.16, 0.86) : lock < 0 ? 1 - ramp(0.12, 0.8) : 0;
}

/** How far a place in the sub's coordinates is from the outside of the hull, and which way is out. */
export function hullGap(p: Place, thick = 0): Gap {
  const [long, wide] = [HULL.long + SKIN + thick, HULL.radius + SKIN + thick];
  const across = Math.max(Math.hypot(p.y - HULL.axis, p.z), 1e-6);
  const [u, v] = [Math.abs(p.x) / long, across / wide];
  const size = (u ** HULL.blunt + v ** HULL.blunt) ** (1 / HULL.blunt);
  // The slope of `size`, which is 1 on the hull and grows evenly outwards.
  const gx = (Math.sign(p.x) * (u / Math.max(size, 1e-6)) ** (HULL.blunt - 1)) / long;
  const ga = (v / Math.max(size, 1e-6)) ** (HULL.blunt - 1) / wide;
  const steep = Math.max(Math.hypot(gx, ga), 1e-6);
  return { gap: (size - 1) / steep, nx: gx / steep, ny: ((p.y - HULL.axis) / across) * (ga / steep), nz: (p.z / across) * (ga / steep) };
}

/** The sub's own sea. */
export const DEEP: Waters = { clearance, driftAt: (x, z) => driftAt(x, z, C.drift), hullGap, ceilingAt: () => -D.ceiling, mouth: MOUTH, block: BLOCK, hangs: S.hangs };

/** The same with the Kettles blowing in it, as they do at this moment of a dive. */
export const deepAt = (clock: number, chores: number[]): Waters => ({
  ...DEEP,
  driftAt(x, z, y = 0) {
    const drift = driftAt(x, z, C.drift);
    const jet = jetAt(x, y, z, clock, chores);
    return jet ? { x: drift.x + jet.x, y: jet.y, z: drift.z + jet.z } : drift;
  },
  lift: (x, y, z) => jetAt(x, y, z, clock, chores)?.y ?? 0,
});

/** Is there water enough under the hatch to swim out into? */
export function canLeave(c: Pose): boolean {
  const out = toWorld(c, { ...MOUTH, y: MOUTH.y - 0.7 });
  return clearance(out.x, out.y, out.z).gap > GIRTH + 0.15;
}

/** Everything a diver does can be heard, a little. Hanging still cannot. */
export function splash(body: Body, c: Pose, sea: Waters): number {
  const w = waterRound(body, c, sea);
  return D.noise * Math.min(1, Math.hypot(body.vx - w.x, body.vy - w.y, body.vz - w.z) / D.speed);
}

/** How the water round a diver moves: with the sea's current, or dragged along by the hull. */
function waterRound(body: Place, c: Pose, sea: Waters): Place {
  const { x, y = 0, z } = sea.driftAt(body.x, body.z, body.y + WAIST);
  const drift = { x, y, z };
  const { gap } = sea.hullGap(toLocal(c, { x: body.x, y: body.y + WAIST, z: body.z }));
  const t = Math.min(1, Math.max(0, (D.wakeTo - gap) / (D.wakeTo - D.wakeFrom)));
  const drag = t * t * (3 - 2 * t);
  if (!drag) return drift;
  const [rx, rz] = [body.x - c.x, body.z - c.z];
  return {
    x: drift.x + (c.vx - c.turning * rz - drift.x) * drag, y: drift.y + (c.vy - drift.y) * drag, z: drift.z + (c.vz + c.turning * rx - drift.z) * drag,
  };
}

/** One step in the pot. Nothing it does can be hurried or stopped. */
export function stepLock(body: Body, around: Surroundings): void {
  const leaving = body.lock > 0;
  body.lock -= Math.sign(body.lock);
  body.vx = body.vy = body.vz = 0;
  body.crouched = false;
  if (body.lock !== 0) {
    body.x += (POT.x - body.x) * 0.16;
    body.z += (POT.z - body.z) * 0.16;
    body.y += (LOW + 0.1 - body.y) * 0.1;
    body.grounded = true;
    return;
  }
  if (!leaving) {
    Object.assign(body, { x: POT.x, y: LOW, z: POT.z - POT.radius - TUNING.goblin.radius - 0.15, grounded: true });
    return;
  }
  const c = around.craft;
  Object.assign(body, toWorld(c, { x: MOUTH.x, y: MOUTH.y - 0.75 - WAIST, z: MOUTH.z }), { vx: c.vx, vy: c.vy - 1.1, vz: c.vz, yaw: body.yaw - c.heading, out: true, grounded: false });
}

/** Swim for one step, in the world. A suit is heavy: slow to start, slow to stop, and it sinks. */
export function stepDiver(body: Body, input: Input, around: Surroundings): void {
  const { craft: c, sea } = around;
  const on = (bit: number) => Number(body.down === 0 && (input.buttons & bit) !== 0);
  body.yaw = input.yaw;
  body.pitch = input.pitch;
  body.grounded = body.crouched = false;
  if (body.down > 0) body.down--;

  const fore = on(BUTTON.forward) - on(BUTTON.back);
  const side = on(BUTTON.right) - on(BUTTON.left);
  const up = on(BUTTON.jump) - on(BUTTON.crouch);
  const [sin, cos, flat] = [Math.sin(body.yaw), Math.cos(body.yaw), Math.cos(body.pitch)];
  const want = { x: -sin * flat * fore + cos * side, y: Math.sin(body.pitch) * fore + up, z: -cos * flat * fore - sin * side };
  const much = Math.max(1, Math.hypot(want.x, want.y, want.z));
  // Holding on to something too heavy to lift is as good as an anchor.
  const held = body.load === 3 && body.down === 0;
  const water = held ? { x: 0, y: 0, z: 0 } : waterRound(body, c, sea);
  const speed = D.speed * (held ? 0 : body.load === 2 ? S.slow.shared : body.load === 1 ? S.slow.light : 1);
  const grip = 1 - Math.exp(-(body.down > 0 ? D.limp : D.grip) * STEP);
  const sink = held || up > 0 ? 0 : D.sink;
  body.vx += (water.x + (want.x / much) * speed - body.vx) * grip;
  body.vy += (water.y + (want.y / much) * speed - sink - body.vy) * grip;
  body.vz += (water.z + (want.z / much) * speed - body.vz) * grip;

  const at = { x: body.x + body.vx * STEP, y: body.y + WAIST + body.vy * STEP, z: body.z + body.vz * STEP };
  /** Move out along a slope, losing any speed into it that whatever it is does not share. */
  const push = (nx: number, ny: number, nz: number, far: number, vx: number, vy: number, vz: number) => {
    at.x += nx * far;
    at.y += ny * far;
    at.z += nz * far;
    const into = Math.min(0, (body.vx - vx) * nx + (body.vy - vy) * ny + (body.vz - vz) * nz);
    body.vx -= nx * into;
    body.vy -= ny * into;
    body.vz -= nz * into;
  };
  for (let pass = 0; pass < 2; pass++) {
    const rock = sea.clearance(at.x, at.y, at.z);
    if (rock.gap < GIRTH) push(rock.nx, rock.ny, rock.nz, Math.min(GIRTH - rock.gap, 1), 0, 0, 0);
    const near = sea.hullGap(toLocal(c, at), GIRTH);
    if (near.gap < 0) {
      const [hc, hs] = [Math.cos(c.heading), Math.sin(c.heading)];
      const [rx, rz] = [at.x - c.x, at.z - c.z];
      push(near.nx * hc - near.nz * hs, near.ny, near.nx * hs + near.nz * hc, Math.min(-near.gap, 1), c.vx - c.turning * rz, c.vy, c.vz + c.turning * rx);
    }
  }
  const ceiling = sea.ceilingAt(at.x, at.z);
  if (at.y > ceiling) {
    at.y = ceiling;
    body.vy = Math.min(0, body.vy);
  }
  Object.assign(body, { x: at.x, y: at.y - WAIST, z: at.z });
}
