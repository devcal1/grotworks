import { TUNING } from '../tuning.ts';
import type { Leak } from './damage.ts';
import { MOUTH } from './diving.ts';
import { type Level, LOW, POT } from './level.ts';
import { type Body, eyeHeight } from './movement.ts';

/** Something a goblin can do with its hands from where it stands. */
export type Target =
  | { kind: 'leak'; id: number }
  | { kind: 'hatch'; index: number }
  | { kind: 'pump' }
  | { kind: 'engine' }
  | { kind: 'post'; index: number }
  | { kind: 'suit'; index: number }
  | { kind: 'pot' };

/**
 * What is this goblin looking at, close enough to touch? The server uses this to decide what E
 * does, and the browser to say so beforehand. Someone outside must be given in the sub's coordinates.
 */
export function findTarget(level: Level, leaks: Leak[], body: Body): Target | null {
  const eye = body.y + eyeHeight(body.crouched);
  if (body.lock) return null;
  // Nobody should have to aim well with something behind them.
  if (body.out) return Math.hypot(MOUTH.x - body.x, MOUTH.y - eye, MOUTH.z - body.z) < TUNING.diver.reach ? { kind: 'pot' } : null;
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
  consider({ kind: 'pot' }, POT.x, LOW + 1, POT.z, 0.98, 0.7);
  // Dressed, only its own peg will do.
  for (const [index, peg] of level.pegs.entries()) if (body.suit < 0 || body.suit === index) consider({ kind: 'suit', index }, peg.x, peg.y, peg.z, 1, 0.75);
  return best;
}
