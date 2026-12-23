import { TUNING } from '../tuning.ts';
import type { Box } from './level.ts';

export const BUTTON = { forward: 1, back: 2, left: 4, right: 8, jump: 16, crouch: 32, use: 64 } as const;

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
}

/** What a goblin moves through. See water.ts for how it follows from the state of the sub. */
export interface Surroundings {
  boxes: Box[];
  /** Where to stand at each post. */
  posts: { x: number; z: number }[];
  /** Height of the water's surface at a place; -Infinity where there is none. */
  waterAt(x: number, z: number): number;
  /** How fast the water there is moving. */
  currentAt(x: number, z: number): { x: number; z: number };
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

export function hasRoom(boxes: Box[], x: number, y: number, z: number, height: number): boolean {
  return !boxes.some((b) => b.y1 > y + EPS && b.y0 < y + height - EPS && touches(b, x, z, FOOT));
}

/** Highest surface under the body whose top is no higher than `limit`. */
function groundBelow(boxes: Box[], x: number, z: number, limit: number): number {
  let top = -Infinity;
  for (const b of boxes) {
    if (b.y1 <= limit + EPS && b.y1 > top && touches(b, x, z, FOOT)) top = b.y1;
  }
  return top;
}

/**
 * Push an upright cylinder at (x, z) out of every box it overlaps between two heights.
 * Returns where it ends up.
 */
export function pushOut(boxes: Box[], x: number, z: number, radius: number, low: number, high: number): { x: number; z: number } {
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
    if (!pushed) break;
  }
  return { x, z };
}

/** Is this body off its feet in deep water? A little stickiness stops it bobbing in and out. */
export function isSwimming(body: Body, water: number): boolean {
  return water - body.y > (body.grounded ? G.swimDepth : G.swimDepth * 0.75);
}

/** Advance a body by exactly one step. Pure and deterministic: no clock, no randomness. */
export function stepBody(body: Body, input: Input, around: Surroundings): void {
  const { boxes } = around;
  const on = (bit: number) => body.down === 0 && (input.buttons & bit) !== 0;
  body.yaw = input.yaw;
  body.pitch = input.pitch;
  if (body.climbing > 0) {
    body.climbing--;
    body.y += TUNING.spares.climb / CLIMB_STEPS;
    if (body.climbing === 0) body.vy = TUNING.spares.pop;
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

  if (on(BUTTON.crouch)) body.crouched = true;
  else if (body.crouched && hasRoom(boxes, body.x, body.y, body.z, G.height)) body.crouched = false;
  const height = bodyHeight(body.crouched);

  let ahead = Number(on(BUTTON.forward)) - Number(on(BUTTON.back));
  let side = Number(on(BUTTON.right)) - Number(on(BUTTON.left));
  if (ahead && side) {
    ahead *= Math.SQRT1_2;
    side *= Math.SQRT1_2;
  }
  const water = around.waterAt(body.x, body.z);
  const depth = water - body.y;
  const swimming = isSwimming(body, water);
  if (swimming) body.grounded = false;
  const wading = Math.min(Math.max((depth - G.wadeDepth) / (G.swimDepth - G.wadeDepth), 0), 1);
  const speed = swimming ? G.swimSpeed : (body.crouched ? G.crouchSpeed : G.walkSpeed) * (1 - (1 - G.wadeSlow) * wading);
  const sin = Math.sin(body.yaw);
  const cos = Math.cos(body.yaw);
  const hold = body.down > 0 ? G.downGrip : swimming ? G.airGrip * 1.6 : body.grounded ? G.groundGrip : G.airGrip;
  const grip = 1 - Math.exp(-hold * STEP);
  let wantX = (-sin * ahead + cos * side) * speed;
  let wantZ = (-cos * ahead - sin * side) * speed;
  if (depth > G.wadeDepth) {
    // Moving water carries swimmers whole, and tugs at anyone standing in it.
    const current = around.currentAt(body.x, body.z);
    const carried = swimming || body.down > 0 ? 1 : 0.6 * wading;
    wantX += current.x * carried;
    wantZ += current.z * carried;
  }
  body.vx += (wantX - body.vx) * grip;
  body.vz += (wantZ - body.vz) * grip;
  if (body.down > 0) body.down--;

  if (body.grounded && on(BUTTON.jump)) {
    body.vy = G.jumpSpeed * (1 - 0.45 * wading);
    body.grounded = false;
  }

  moveAcross(body, height, boxes, swimming);
  if (swimming) {
    let rise = Math.max(-1.6, Math.min(1.6, (water - G.floatDepth - body.y) * 4));
    if (on(BUTTON.crouch)) rise = -G.diveSpeed;
    else if (on(BUTTON.jump)) rise = Math.min(rise * 2, G.diveSpeed * 1.4);
    body.vy += (rise - body.vy) * (1 - Math.exp(-6 * STEP));
    moveVertically(body, height, boxes, false);
    // Feet on the bottom in deep water still count as swimming.
    if (body.grounded && water - body.y > G.swimDepth * 0.9) body.grounded = false;
  } else moveVertically(body, height, boxes, true);
}

function moveAcross(body: Body, height: number, boxes: Box[], swimming: boolean): void {
  const fromX = body.x;
  const fromZ = body.z;
  const climb = swimming ? G.swimClimb : body.grounded ? G.stepHeight : 0;
  let { x, z } = pushOut(boxes, fromX + body.vx * STEP, fromZ + body.vz * STEP, G.radius, body.y + climb, body.y + height);

  if (swimming) {
    // Clamber over sills and steps.
    const ledge = groundBelow(boxes, x, z, body.y + climb);
    if (ledge > body.y + EPS) {
      if (hasRoom(boxes, x, ledge, z, height)) body.y = ledge;
      else [x, z] = [fromX, fromZ];
    }
  }

  // Follow small ledges up and down while walking.
  if (body.grounded) {
    const ground = groundBelow(boxes, x, z, body.y + G.stepHeight);
    if (ground > body.y + EPS && !hasRoom(boxes, x, ground, z, height)) {
      x = fromX;
      z = fromZ;
    } else if (ground >= body.y - G.stepHeight) {
      body.y = ground;
    } else {
      body.grounded = false;
    }
  }

  body.vx = (x - fromX) / STEP;
  body.vz = (z - fromZ) / STEP;
  body.x = x;
  body.z = z;
}

function moveVertically(body: Body, height: number, boxes: Box[], falls: boolean): void {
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
  } else {
    for (const b of boxes) {
      if (b.y0 >= fromY + height - EPS && b.y0 < y + height && touches(b, body.x, body.z, FOOT)) {
        y = b.y0 - height;
        body.vy = 0;
      }
    }
  }
  body.y = y;
}
