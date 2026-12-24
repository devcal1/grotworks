import { TUNING } from '../tuning.ts';
import type { Leak } from './damage.ts';
import { MOUTH, type Place, toLocal, WAIST } from './diving.ts';
import { BERTHS, type MissionKind } from './dock.ts';
import { type Level, LOW, POT } from './level.ts';
import { type Loose, SHAPE } from './loose.ts';
import { type Body, eyeHeight } from './movement.ts';
import { SALVAGE } from './salvage.ts';
import type { Craft } from './craft.ts';
import { type Octopus, octopusAt } from './octopus.ts';
import type { Trip } from './voyage.ts';

/** Something a goblin can do with its hands from where it stands. */
export type Target =
  | { kind: 'leak'; id: number }
  | { kind: 'hatch'; index: number }
  | { kind: 'pump'; index: number }
  | { kind: 'engine' }
  /** The firebox: coal goes in with E and comes out with F. */
  | { kind: 'fire' }
  /** Something lying about; and with something in one's arms, putting it down or in the fire. */
  | { kind: 'loose' | 'put' | 'burn'; index: number }
  | { kind: 'post'; index: number }
  | { kind: 'suit'; index: number }
  | { kind: 'pot' }
  | { kind: 'winch' }
  | { kind: 'harpoon' }
  | { kind: 'dump' }
  /** Out in the sea: take hold of a piece, put it aboard, tie the rope to it, or let go. */
  | { kind: 'piece' | 'stow' | 'tie' | 'drop'; index: number }
  /** Take the end of the rope, or let go of it. */
  | { kind: 'rope' | 'slack' }
  | { kind: 'octopus'; id: number }
  /** Ashore. */
  | { kind: 'note'; index: number; mission: MissionKind }
  | { kind: 'plank'; mission: MissionKind }
  /** The ship's. */
  | { kind: 'bell' };

/** The voyage as the goblin doing the looking knows it. */
export interface Outlook { trip: Trip; craft: Craft; id: number; loose: Loose[]; octopuses: Octopus[] }

/**
 * What is this goblin looking at, close enough to touch? The server uses this to decide what E
 * does, and the browser to say so beforehand. Someone outside must be given in the sub's coordinates.
 */
export function findTarget(level: Level, leaks: Leak[], body: Body, on?: Outlook): Target | null {
  const eye = body.y + eyeHeight(body.crouched);
  if (body.lock) return null;
  // Nobody should have to aim well with something behind them.
  if (body.out) return outside(body, eye, on);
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
  if (on?.trip.phase === 'dock') {
    for (const mission of ['dive', 'race'] as const) {
      const { notes, plank } = BERTHS[mission];
      for (const [index, n] of notes.entries()) consider({ kind: 'note', index, mission }, n.x, n.y, n.z, 1, 0.85);
      // Anywhere near the end of the gangplank will do.
      if (Math.hypot(plank.x - body.x, plank.z - body.z) < 1.5) return { kind: 'plank', mission };
    }
    return best;
  }
  const mine = on ? on.loose.findIndex((l) => l.by === on.id) : -1;
  if (mine >= 0) {
    // Hands full.
    const f = level.kind === 'sub' && level.firebox;
    if (f && SHAPE[on!.loose[mine]!.kind].burns && on!.craft.fire < 1) consider({ kind: 'burn', index: mine }, f.x, f.y, f.z, 1, 0.75);
    return best ?? { kind: 'put', index: mine };
  }
  for (const leak of leaks) consider({ kind: 'leak', id: leak.id }, leak.x, leak.y, leak.z, 1.15, 0.72);
  for (const [index, h] of level.hatches.entries()) {
    consider({ kind: 'hatch', index }, (h.x0 + h.x1) / 2, h.y0 + 0.93, (h.z0 + h.z1) / 2, 1, 0.8);
  }
  for (const [index, p] of level.pumps.entries()) consider({ kind: 'pump', index }, p.x, p.y, p.z, 1.05, 0.7);
  for (const [index, { at }] of level.posts.entries()) consider({ kind: 'post', index }, at.x, at.y, at.z, 1, 0.75);
  if (level.kind === 'ship') consider({ kind: 'bell' }, level.bell.x, level.bell.y, level.bell.z, 1, 0.75);
  else {
    const { flywheel: f } = level;
    consider({ kind: 'engine' }, f.x, f.y, f.z, 1.02, 0.7);
    consider({ kind: 'fire' }, level.firebox.x, level.firebox.y, level.firebox.z, 1.02, 0.75);
    consider({ kind: 'harpoon' }, level.harpoons.x, level.harpoons.y, level.harpoons.z, 1, 0.75);
    consider({ kind: 'winch' }, level.winch.x, level.winch.y, level.winch.z, 1, 0.75);
    consider({ kind: 'dump' }, level.dump.x, level.dump.y, level.dump.z, 1, 0.9);
    consider({ kind: 'pot' }, POT.x, LOW + 1, POT.z, 0.98, 0.7);
    // Dressed, only its own peg will do.
    for (const [index, peg] of level.pegs.entries()) if (body.suit < 0 || body.suit === index) consider({ kind: 'suit', index }, peg.x, peg.y, peg.z, 1, 0.75);
  }
  // Anything with a use of its own comes before what merely lies about near it.
  for (const [index, l] of (on?.loose ?? []).entries()) if (l.by === 0) consider({ kind: 'loose', index }, l.x, l.y + SHAPE[l.kind].height / 2, l.z, 0.86, 0.86);
  return best;
}

function outside(body: Body, eye: number, on?: Outlook): Target | null {
  const home = Math.hypot(MOUTH.x - body.x, MOUTH.y - eye, MOUTH.z - body.z);
  const near = home < TUNING.diver.reach;
  if (!on) return near ? { kind: 'pot' } : null;
  const { trip: { pieces, rope }, craft } = on;
  const away = (at: Place) => Math.hypot(at.x - body.x, at.y - body.y - WAIST, at.z - body.z);
  const reach = TUNING.salvage.reach;
  const mine = pieces.findIndex((p) => p.by.includes(on.id));
  /** Is the end of the rope there for the taking? */
  const loose = !rope.by && rope.piece < 0 && away(toLocal(craft, rope)) < reach;
  if (mine >= 0) {
    const stuck = body.load === 3;
    if (near && !stuck) return { kind: 'stow', index: mine };
    return { kind: stuck && loose ? 'tie' : 'drop', index: mine };
  }
  let best: Target | null = null;
  let least = Infinity;
  const consider = (target: Target, far: number, most: number) => {
    if (far < most && far < least) [best, least] = [target, far];
  };
  const roped = rope.by === on.id;
  for (const [index, p] of pieces.entries()) {
    if (p.at !== 'sea' || (!roped && p.by.length >= (SALVAGE[index]!.heavy ? 2 : 1))) continue;
    consider({ kind: roped ? 'tie' : 'piece', index }, away(toLocal(craft, p)), reach);
  }
  if (roped) return best ?? { kind: 'slack' };
  if (loose) consider({ kind: 'rope' }, away(toLocal(craft, rope)), reach);
  for (const o of on.octopuses) if (o.mood === 'clinging') consider({ kind: 'octopus', id: o.id }, away(octopusAt(o)), TUNING.harpoon.reach);
  if (near) consider({ kind: 'pot' }, home, Infinity);
  return best;
}
