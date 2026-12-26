import { TUNING } from '../tuning.ts';
import { type Pose, stepDiver, stepLock, type Waters } from './diving.ts';
import { ASHORE, type Hull, ROUND } from './hull.ts';
import type { Box, Ladder } from './level.ts';

export const BUTTON = { forward: 1, back: 2, left: 4, right: 8, jump: 16, crouch: 32, use: 64, lamp: 128, throw: 256 } as const;
/** Above the buttons, in the same number: which gesture was asked for, from 1, or 0. */
export const SIGN_SHIFT = 9;
export const signOf = (buttons: number) => (buttons >> SIGN_SHIFT) & 7;

/** One step's worth of intent. The browser and server run the same inputs through `stepBody`. */
export interface Input {
  seq: number;
  buttons: number;
  yaw: number;
  pitch: number;
}

export interface Body {
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  yaw: number;
  pitch: number;
  crouched: boolean;
  grounded: boolean;
  /** Steps left lying on the floor. */
  down: number;
  /** Steps left climbing out of the spare-crew barrel. Its velocity waits for the hop at the end. */
  climbing: number;
  /** Which of the level's posts it has its hands on, or -1. It stands still and works the controls. */
  post: number;
  /** Which of the level's ladders it is hanging on, or -1. */
  ladder: number;
  /** In the open sea? Then its place, speed and yaw are the world's, not the sub's. See diving.ts. */
  out: boolean;
  /** Steps left in the diving pot: above 0 on the way out, below 0 on the way in. */
  lock: number;
  /** Which of the sub's diving suits it wears, or -1. */
  suit: number;
  /** Fallen overboard? It stays in the ship's coordinates, and floats wherever the sea is. */
  adrift: boolean;
  /** What it has hold of outside: 0 nothing, 1 a light piece, 2 one end of a heavy one, 3 a heavy one it cannot lift. Inside, 4 is something heavy in its arms. */
  load: number;
}

/** What a goblin moves through. See water.ts for how it follows from the state of the sub. */
export interface Surroundings {
  hull: Hull;
  boxes: Box[];
  /** Where to stand at each post. */
  posts: { x: number; z: number }[];
  ladders: Ladder[];
  /** Where the vessel itself is, for those outside it, and what they swim in. */
  craft: Pose;
  sea: Waters;
  /** Height of the water's surface over a place; -Infinity where there is none. */
  waterAt(x: number, y: number, z: number): number;
  /** How the open sea carries whoever has fallen in it. */
  drift: { x: number; z: number };
  /** Is whoever is out of the vessel towed behind her on a line, with no sea to float in? */
  towed: boolean;
  /** How the wind pulls towards any holes. */
  windAt(x: number, y: number, z: number): { x: number; z: number };
  /** Which way is downhill: metres down for each metre towards the bow, and to starboard. */
  slope: { x: number; z: number };
  /** How fast the water there is moving. */
  currentAt(x: number, y: number, z: number): { x: number; z: number };
}

export const STEP = 1 / TUNING.net.stepsPerSecond;
const G = TUNING.goblin;
export const CLIMB_STEPS = Math.round(TUNING.spares.climbSeconds / STEP);
const EPS = 1e-4;
/** Feet are slightly narrower than the body, so brushing a ledge is neither standing on it nor stuck in it. */
const FOOT = G.radius - 0.02;

export const bodyHeight = (crouched: boolean) => (crouched ? G.crouchHeight : G.height);
export const eyeHeight = (crouched: boolean) => (crouched ? G.crouchEye : G.eye);

/** Does an upright cylinder's circle at (x, z) touch the box's footprint? */
function touches(b: Box, x: number, z: number, radius: number): boolean {
  const dx = x - Math.min(Math.max(x, b.x0), b.x1);
  const dz = z - Math.min(Math.max(z, b.z0), b.z1);
  return dx * dx + dz * dz < radius * radius;
}

export function hasRoom(boxes: Box[], x: number, y: number, z: number, height: number, hull: Hull = ROUND): boolean {
  return hull.holds(x, z, FOOT, y, y + height) && !boxes.some((b) => b.y1 > y + EPS && b.y0 < y + height - EPS && touches(b, x, z, FOOT));
}

/** Highest surface under the body whose top is no higher than `limit`. */
export function groundBelow(boxes: Box[], x: number, z: number, limit: number): number {
  let top = -Infinity;
  for (const b of boxes) {
    if (b.y1 <= limit + EPS && b.y1 > top && touches(b, x, z, FOOT)) top = b.y1;
  }
  return top;
}

/**
 * Push an upright cylinder at (x, z) out of every box it overlaps between two heights, and back
 * inside the hull. `foot` is its true foot, if that is lower. Returns where it ends up.
 */
export function pushOut(boxes: Box[], x: number, z: number, radius: number, low: number, high: number, foot = low, hull: Hull = ROUND): { x: number; z: number } {
  // A few passes settle corners where one push leads into another box.
  for (let pass = 0; pass < 3; pass++) {
    let pushed = false;
    for (const b of boxes) {
      if (b.y1 <= low + EPS || b.y0 >= high - EPS) continue;
      const nearX = Math.min(Math.max(x, b.x0), b.x1);
      const nearZ = Math.min(Math.max(z, b.z0), b.z1);
      const dx = x - nearX;
      const dz = z - nearZ;
      const gap = Math.hypot(dx, dz);
      if (gap >= radius - 1e-9) continue;
      pushed = true;
      if (gap > 1e-6) {
        x = nearX + (dx / gap) * radius;
        z = nearZ + (dz / gap) * radius;
      } else {
        // Centre is inside the box: leave by the nearest side.
        const exits = [x - b.x0, b.x1 - x, z - b.z0, b.z1 - z];
        const nearest = exits.indexOf(Math.min(...exits));
        if (nearest === 0) x = b.x0 - radius;
        else if (nearest === 1) x = b.x1 + radius;
        else if (nearest === 2) z = b.z0 - radius;
        else z = b.z1 + radius;
      }
    }
    const inside = hull.confine(x, z, radius, foot, high);
    [x, z] = [inside.x, inside.z];
    if (!pushed && !inside.moved) break;
  }
  return { x, z };
}

/** Is this body off its feet in deep water? A little stickiness stops it bobbing in and out. */
export function isSwimming(body: Body, water: number): boolean {
  return water - body.y > (body.grounded ? G.swimDepth : G.swimDepth * 0.75);
}

/** Advance a body by exactly one step. Pure and deterministic: no clock, no randomness. */
export function stepBody(body: Body, input: Input, around: Surroundings): void {
  if (body.lock) {
    body.yaw = input.yaw;
    body.pitch = input.pitch;
    return stepLock(body, around);
  }
  if (body.out) return stepDiver(body, input, around);
  if (body.adrift) return stepAdrift(body, input, around);
  const { boxes, hull } = around;
  const on = (bit: number) => body.down === 0 && (input.buttons & bit) !== 0;
  body.yaw = input.yaw;
  body.pitch = input.pitch;
  if (body.climbing > 0) {
    body.climbing--;
    body.y += TUNING.spares.climb / CLIMB_STEPS;
    if (body.climbing === 0) {
      body.vy = TUNING.spares.pop;
      // The hull is close overhead up there.
      body.crouched = true;
    }
    return;
  }

  const post = around.posts[body.post];
  if (post) {
    // Shuffle up to the controls and stay there.
    body.x += (post.x - body.x) * 0.2;
    body.z += (post.z - body.z) * 0.2;
    body.vx = body.vy = body.vz = 0;
    return;
  }

  const water = around.waterAt(body.x, body.y, body.z);
  if (stepLadder(body, input, around, isSwimming(body, water))) return;

  if (on(BUTTON.crouch)) body.crouched = true;
  else if (body.crouched && hasRoom(boxes, body.x, body.y, body.z, G.height, hull)) body.crouched = false;
  const height = bodyHeight(body.crouched);

  let ahead = Number(on(BUTTON.forward)) - Number(on(BUTTON.back));
  let side = Number(on(BUTTON.right)) - Number(on(BUTTON.left));
  if (ahead && side) {
    ahead *= Math.SQRT1_2;
    side *= Math.SQRT1_2;
  }
  const depth = water - body.y;
  const swimming = isSwimming(body, water);
  if (swimming) body.grounded = false;
  const wading = Math.min(Math.max((depth - G.wadeDepth) / (G.swimDepth - G.wadeDepth), 0), 1);
  // Lead boots and a brass hat.
  const laden = (body.suit >= 0 ? TUNING.diver.laden : 1) * (body.load === 4 ? TUNING.throwing.laden : 1);
  const speed = laden * (swimming ? G.swimSpeed : (body.crouched ? G.crouchSpeed : G.walkSpeed) * (1 - (1 - G.wadeSlow) * wading));
  const sin = Math.sin(body.yaw);
  const cos = Math.cos(body.yaw);
  const hold = body.down > 0 ? G.downGrip : swimming ? G.airGrip * 1.6 : body.grounded ? G.groundGrip : G.airGrip;
  const grip = 1 - Math.exp(-hold * STEP);
  let wantX = (-sin * ahead + cos * side) * speed;
  let wantZ = (-cos * ahead - sin * side) * speed;
  if (depth > G.wadeDepth) {
    // Moving water carries swimmers whole, and tugs at anyone standing in it.
    const current = around.currentAt(body.x, body.y, body.z);
    const carried = swimming || body.down > 0 ? 1 : 0.6 * wading;
    wantX += current.x * carried;
    wantZ += current.z * carried;
  }
  if (body.grounded && body.x < ASHORE) {
    // Downhill is easy and uphill is not. On a steep deck, feet slide unless hands have hold of something.
    const { slope } = around;
    const steep = Math.hypot(slope.x, slope.z);
    const loose = body.down > 0 ? 1.5 : ahead || side ? 1 : on(BUTTON.use) ? 0 : Math.max(0, 1 - TUNING.lean.slip / Math.max(steep, 1e-6));
    wantX += slope.x * TUNING.lean.pull * loose;
    wantZ += slope.z * TUNING.lean.pull * loose;
  }
  if (around.towed && (ahead || side || !on(BUTTON.use))) {
    // Both hands on something, and the wind can do nothing.
    const wind = around.windAt(body.x, body.y, body.z);
    wantX += wind.x;
    wantZ += wind.z;
  }
  body.vx += (wantX - body.vx) * grip;
  body.vz += (wantZ - body.vz) * grip;
  if (body.down > 0) body.down--;

  if (body.grounded && on(BUTTON.jump)) {
    body.vy = G.jumpSpeed * (1 - 0.45 * wading);
    body.grounded = false;
  }

  moveAcross(body, height, boxes, hull, swimming ? G.swimClimb : 0);
  if (swimming) {
    let rise = Math.max(-1.6, Math.min(1.6, (water - G.floatDepth - body.y) * 4));
    if (on(BUTTON.crouch)) rise = -G.diveSpeed;
    else if (on(BUTTON.jump)) rise = Math.min(rise * 2, G.diveSpeed * 1.4);
    body.vy += (rise - body.vy) * (1 - Math.exp(-6 * STEP));
    moveVertically(body, height, boxes, hull, false);
    // Feet on the bottom in deep water still count as swimming.
    if (body.grounded && water - body.y > G.swimDepth * 0.9) body.grounded = false;
  } else moveVertically(body, height, boxes, hull, true);
}

/** How high whoever dangles behind the aeroplane rides. */
export const TOWED = -0.9;

/** Carried off by the sea, and paddling against it, which only buys time. How high it floats is for whoever knows the waves. */
function stepAdrift(body: Body, input: Input, { hull, drift, towed }: Surroundings): void {
  const on = (bit: number) => Number(body.down === 0 && (input.buttons & bit) !== 0);
  body.yaw = input.yaw;
  body.pitch = input.pitch;
  body.ladder = -1;
  body.grounded = body.crouched = false;
  if (body.down > 0) body.down--;
  const [ahead, side] = [on(BUTTON.forward) - on(BUTTON.back), on(BUTTON.right) - on(BUTTON.left)];
  if (towed) {
    // On the end of a line behind her tail, to swing about on. How much line there is, whoever hauls it knows.
    const [lift, aside] = [ahead * Math.sin(body.pitch), -Math.cos(body.yaw) * ahead - Math.sin(body.yaw) * side];
    const sway = 1 - Math.exp(-2 * STEP);
    body.vx = 0;
    body.vy += ((TOWED - body.y) * 1.8 + lift * 2.5 - body.vy) * sway;
    body.vz += (-body.z * 1.8 + aside * 3 - body.vz) * sway;
    body.y += body.vy * STEP;
    body.z += body.vz * STEP;
    return;
  }
  const paddle = (ahead && side ? Math.SQRT1_2 : 1) * TUNING.race.paddle;
  const [sin, cos] = [Math.sin(body.yaw), Math.cos(body.yaw)];
  const grip = 1 - Math.exp(-1.6 * STEP);
  body.vx += (drift.x + (-sin * ahead + cos * side) * paddle - body.vx) * grip;
  body.vz += (drift.z + (-cos * ahead - sin * side) * paddle - body.vz) * grip;
  body.vy = 0;
  body.x += body.vx * STEP;
  body.z += body.vz * STEP;
  // Along her side, never into it.
  const clear = hull.halfAt(body.x, 2) + G.radius + 0.35;
  if (clear > 1 && Math.abs(body.z) < clear) body.z = (Math.sign(body.z) || 1) * clear;
}

/** Close enough to a deck to step off a ladder onto it. */
const STEP_OFF = 0.22;

/**
 * Climb, or hang on a ladder, for one step. Forward climbs to the next deck and then steps off;
 * looking up or down, or the jump and crouch keys, go on past it. Anyone who walks into a ladder's
 * hole catches hold. Returns false if there is nothing to hold.
 */
function stepLadder(body: Body, input: Input, around: Surroundings, swimming: boolean): boolean {
  body.ladder = -1;
  if (body.down > 0) return false;
  const index = around.ladders.findIndex((l) =>
    Math.abs(body.x - l.x) < G.ladderReach && Math.abs(body.z - l.z) < G.ladderReach && body.y > l.y0 - 0.05 && body.y < l.y1 + 0.05);
  const l = around.ladders[index];
  if (!l) return false;

  const on = (bit: number) => Number((input.buttons & bit) !== 0);
  const ahead = on(BUTTON.forward) - on(BUTTON.back);
  const side = on(BUTTON.right) - on(BUTTON.left);
  const [sin, cos] = [Math.sin(body.yaw), Math.cos(body.yaw)];
  let way = on(BUTTON.jump) - on(BUTTON.crouch);
  if (!way && ahead) {
    if (body.pitch > 0.45) way = ahead;
    else if (body.pitch < -0.6) way = -ahead;
    else if (!l.passed && (l.fore ? -sin : sin) > 0.75 && !l.stops.some((y) => Math.abs(body.y - y) < STEP_OFF)) way = ahead;
  }
  if (way < 0 && body.y <= l.y0 + 0.01) return false;
  // Standing somewhere, only a wish to go up takes hold. Afloat, only a wish to go somewhere.
  if (body.grounded && (way <= 0 || body.y > l.y1 - 0.3 || Math.abs(body.z - l.z) > 0.38)) return false;
  if (swimming && !way) return false;
  if (way > 0 && body.y >= l.y1 - 1e-3) way = 0;

  const { boxes, hull } = around;
  body.ladder = index;
  body.grounded = false;
  if (body.crouched && hasRoom(boxes, body.x, body.y, body.z, G.height, hull)) body.crouched = false;
  // Up into somewhere too low to stand, on hands and knees.
  if (l.low && way > 0 && !body.crouched && !hasRoom(boxes, l.x, body.y + G.climbSpeed * STEP * 2, l.z, G.height, hull)) body.crouched = true;
  const height = bodyHeight(body.crouched);
  const grip = 1 - Math.exp(-G.groundGrip * STEP);
  if (way) {
    // Shuffle to the middle of the hole on the way.
    const toward = (from: number, to: number) => Math.max(-2, Math.min(2, (to - from) * 9));
    body.vx = toward(body.x, l.x);
    body.vz = toward(body.z, l.z);
    moveAcross(body, height, boxes, hull, 0);
    body.vy = Math.min(way * G.climbSpeed, (l.y1 - body.y) / STEP);
    moveVertically(body, height, boxes, hull, false);
  } else {
    body.vx += ((-sin * ahead + cos * side) * G.climbSpeed - body.vx) * grip;
    body.vz += ((-cos * ahead - sin * side) * G.climbSpeed - body.vz) * grip;
    body.vy = 0;
    moveAcross(body, height, boxes, hull, STEP_OFF + 0.05);
    if (body.y - groundBelow(boxes, body.x, body.z, body.y) < 1e-3) body.grounded = true;
  }
  if (body.grounded) body.ladder = -1;
  return true;
}

/** `clamber` is the tallest ledge it can haul itself over while off its feet. */
function moveAcross(body: Body, height: number, boxes: Box[], hull: Hull, clamber: number): void {
  const fromX = body.x;
  const fromZ = body.z;
  const climb = body.grounded ? G.stepHeight : clamber;
  let { x, z } = pushOut(boxes, fromX + body.vx * STEP, fromZ + body.vz * STEP, G.radius, body.y + climb, body.y + height, body.y, hull);

  if (!body.grounded && clamber) {
    // Sills, steps, and the edge of a deck.
    const ledge = groundBelow(boxes, x, z, body.y + climb);
    if (ledge > body.y + EPS) {
      if (hasRoom(boxes, x, ledge, z, height, hull)) body.y = ledge;
      else [x, z] = [fromX, fromZ];
    }
  }

  // Follow small ledges up and down while walking.
  if (body.grounded) {
    const ground = groundBelow(boxes, x, z, body.y + G.stepHeight);
    if (ground > body.y + EPS && !hasRoom(boxes, x, ground, z, height, hull)) {
      x = fromX;
      z = fromZ;
    } else if (ground < body.y - EPS && ground >= body.y - G.stepHeight && !hasRoom(boxes, x, ground, z, height, hull)) {
      // The hull curves in below: slide in along it, or stay perched.
      const slid = pushOut(boxes, x, z, G.radius, ground + G.stepHeight, ground + height, ground, hull);
      if (hasRoom(boxes, slid.x, ground, slid.z, height, hull)) [x, z, body.y] = [slid.x, slid.z, ground];
    } else if (ground >= body.y - G.stepHeight) {
      body.y = ground;
    } else {
      body.grounded = false;
    }
  }
  // Pushed two ways at once, as between a crate and the hull: stay out of the gap.
  if (!hasRoom(boxes, x, body.y, z, height, hull) && hasRoom(boxes, fromX, body.y, fromZ, height, hull)) [x, z] = [fromX, fromZ];

  body.vx = (x - fromX) / STEP;
  body.vz = (z - fromZ) / STEP;
  body.x = x;
  body.z = z;
}

function moveVertically(body: Body, height: number, boxes: Box[], hull: Hull, falls: boolean): void {
  if (body.grounded) {
    body.vy = 0;
    return;
  }
  if (falls) body.vy = Math.max(body.vy - G.gravity * STEP, -G.maxFall);
  const fromY = body.y;
  let y = fromY + body.vy * STEP;
  if (body.vy <= 0) {
    const ground = groundBelow(boxes, body.x, body.z, fromY);
    if (y <= ground) {
      y = ground;
      body.vy = 0;
      body.grounded = true;
    }
    if (!hull.holds(body.x, body.z, FOOT, y, y + height)) {
      // Low down the hull curves in underfoot, so slide down it. Wedged there, stand.
      const slid = pushOut(boxes, body.x, body.z, G.radius, y, y + height, y, hull);
      if (hasRoom(boxes, slid.x, y, slid.z, height, hull)) [body.x, body.z] = [slid.x, slid.z];
      else {
        y = fromY;
        body.vy = 0;
        body.grounded = true;
      }
    }
  } else {
    for (const b of boxes) {
      if (b.y0 >= fromY + height - EPS && b.y0 < y + height && touches(b, body.x, body.z, FOOT)) {
        y = b.y0 - height;
        body.vy = 0;
      }
    }
    // High up it curves in overhead.
    if (!hull.holds(body.x, body.z, FOOT, y, y + height)) {
      y = fromY;
      body.vy = 0;
    }
  }
  body.y = y;
}
