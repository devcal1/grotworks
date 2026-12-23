import { TUNING } from '../tuning.ts';
import type { Box } from './level.ts';

export const BUTTON = { forward: 1, back: 2, left: 4, right: 8, jump: 16, crouch: 32 } as const;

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
}

export const STEP = 1 / TUNING.net.stepsPerSecond;
const G = TUNING.goblin;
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

/** Advance a body by exactly one step. Pure and deterministic: no clock, no randomness. */
export function stepBody(body: Body, input: Input, boxes: Box[]): void {
  const on = (bit: number) => (input.buttons & bit) !== 0;
  body.yaw = input.yaw;
  body.pitch = input.pitch;

  if (on(BUTTON.crouch)) body.crouched = true;
  else if (body.crouched && hasRoom(boxes, body.x, body.y, body.z, G.height)) body.crouched = false;
  const height = bodyHeight(body.crouched);

  let ahead = Number(on(BUTTON.forward)) - Number(on(BUTTON.back));
  let side = Number(on(BUTTON.right)) - Number(on(BUTTON.left));
  if (ahead && side) {
    ahead *= Math.SQRT1_2;
    side *= Math.SQRT1_2;
  }
  const speed = body.crouched ? G.crouchSpeed : G.walkSpeed;
  const sin = Math.sin(body.yaw);
  const cos = Math.cos(body.yaw);
  const grip = 1 - Math.exp(-(body.grounded ? G.groundGrip : G.airGrip) * STEP);
  body.vx += ((-sin * ahead + cos * side) * speed - body.vx) * grip;
  body.vz += ((-cos * ahead - sin * side) * speed - body.vz) * grip;

  if (body.grounded && on(BUTTON.jump)) {
    body.vy = G.jumpSpeed;
    body.grounded = false;
  }

  moveAcross(body, height, boxes);
  moveVertically(body, height, boxes);
}

function moveAcross(body: Body, height: number, boxes: Box[]): void {
  const fromX = body.x;
  const fromZ = body.z;
  const climb = body.grounded ? G.stepHeight : 0;
  let x = fromX + body.vx * STEP;
  let z = fromZ + body.vz * STEP;

  // A few passes settle corners where one push leads into another box.
  for (let pass = 0; pass < 3; pass++) {
    let pushed = false;
    for (const b of boxes) {
      if (b.y1 <= body.y + climb + EPS || b.y0 >= body.y + height - EPS) continue;
      const nearX = Math.min(Math.max(x, b.x0), b.x1);
      const nearZ = Math.min(Math.max(z, b.z0), b.z1);
      const dx = x - nearX;
      const dz = z - nearZ;
      const gap = Math.hypot(dx, dz);
      if (gap >= G.radius - 1e-9) continue;
      pushed = true;
      if (gap > 1e-6) {
        x = nearX + (dx / gap) * G.radius;
        z = nearZ + (dz / gap) * G.radius;
      } else {
        // Centre is inside the box: leave by the nearest side.
        const exits = [x - b.x0, b.x1 - x, z - b.z0, b.z1 - z];
        const nearest = exits.indexOf(Math.min(...exits));
        if (nearest === 0) x = b.x0 - G.radius;
        else if (nearest === 1) x = b.x1 + G.radius;
        else if (nearest === 2) z = b.z0 - G.radius;
        else z = b.z1 + G.radius;
      }
    }
    if (!pushed) break;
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

function moveVertically(body: Body, height: number, boxes: Box[]): void {
  if (body.grounded) {
    body.vy = 0;
    return;
  }
  body.vy = Math.max(body.vy - G.gravity * STEP, -G.maxFall);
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
