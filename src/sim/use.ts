import { TUNING } from '../tuning.ts';
import type { Leak } from './damage.ts';
import type { Level } from './level.ts';
import { type Body, eyeHeight } from './movement.ts';

/** Something a goblin can do with its hands from where it stands. */
export type Target =
  | { kind: 'leak'; id: number }
  | { kind: 'hatch'; index: number }
  | { kind: 'pump' }
  | { kind: 'engine' }
  | { kind: 'post'; index: number };

/**
 * What is this goblin looking at, close enough to touch? The server uses this to decide what E
 * does, and the browser to say so beforehand.
 */
export function findTarget(level: Level, leaks: Leak[], body: Body): Target | null {
  const eye = body.y + eyeHeight(body.crouched);
  const flat = Math.cos(body.pitch);
  const look = { x: -Math.sin(body.yaw) * flat, y: Math.sin(body.pitch), z: -Math.cos(body.yaw) * flat };
  let best: Target | null = null;
  let bestScore = 0;
  const consider = (target: Target, x: number, y: number, z: number, favour: number, leeway: number) => {
    const [dx, dy, dz] = [x - body.x, y - eye, z - body.z];
    const far = Math.hypot(dx, dy, dz);
    if (far > TUNING.repair.reach) return;
    const straight = far < 0.3 ? 1 : (dx * look.x + dy * look.y + dz * look.z) / far;
    if (straight < leeway) return;
    const score = straight * favour;
    if (score > bestScore) [best, bestScore] = [target, score];
  };
  for (const leak of leaks) consider({ kind: 'leak', id: leak.id }, leak.x, leak.y, leak.z, 1.15, 0.72);
  for (const [index, h] of level.hatches.entries()) {
    consider({ kind: 'hatch', index }, (h.x0 + h.x1) / 2, h.y0 + 0.93, (h.z0 + h.z1) / 2, 1, 0.8);
  }
  consider({ kind: 'pump' }, level.pump.x, level.pump.y, level.pump.z, 1.05, 0.7);
  const { flywheel: f } = level;
  consider({ kind: 'engine' }, f.x, f.y, f.z, 1.02, 0.7);
  for (const [index, { at }] of level.posts.entries()) consider({ kind: 'post', index }, at.x, at.y, at.z, 1, 0.75);
  return best;
}
