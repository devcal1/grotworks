import { TUNING } from '../tuning.ts';
import type { Leak } from './damage.ts';
import { type Place, type Pose, toLocal, WAIST, type Waters } from './diving.ts';
import { BERTHS, MIRROR, type MissionKind, MISSIONS, STALL } from './dock.ts';
import { type Level, LOW, POT } from './level.ts';
import { canCarry, type Loose, SHAPE } from './loose.ts';
import type { Fire } from './fire.ts';
import { type Bay, hangs as ready } from './bay.ts';
import { SPECIAL } from './bombs.ts';
import type { Engine } from './flight.ts';
import { type Arms, takes } from './gunnery.ts';
import { graspable, NEST } from './ship.ts';
import type { Box } from './boxes.ts';
import { type Body, eyeHeight } from './movement.ts';
import { isLure, LURES } from './lures.ts';
import { isPart, PARTS } from './parts.ts';
import type { Lampjaw } from './pack.ts';
import type { Shark } from './sharks.ts';
import { knows, type Practice, willDo } from './trades.ts';
import { LOOT } from './salvage.ts';
import { CHORES } from './sites.ts';
import type { Craft } from './craft.ts';
import { type Octopus, octopusAt } from './octopus.ts';
import { type Tick, tickAt } from './ticks.ts';
import type { Trip } from './voyage.ts';
import { fitted } from './yard.ts';

/** Something a goblin can do with its hands from where it stands. */
export type Target =
  | { kind: 'leak'; id: number }
  | { kind: 'hatch' | 'cover'; index: number }
  | { kind: 'pump'; index: number }
  | { kind: 'engine' }
  /** The firebox: coal goes in with E and comes out with F. */
  | { kind: 'fire' }
  /** The power board's main lever, one of its switches, and the box a circuit runs through, if that needs mending. */
  | { kind: 'main' }
  | { kind: 'switch' | 'box'; index: number }
  /** A sound box, for whoever knows how to take the wire out of it. */
  | { kind: 'strip'; index: number }
  /** Something in one's arms that damage has been waiting for, and something that is no use to it. `index` is the leak's id, or which box. */
  | { kind: 'fit' | 'wrong'; to: 'leak' | 'box'; index: number }
  /** One of the bins in the parts rack, to take from or put back in; and the haul, to be broken up. */
  | { kind: 'rack'; index: number }
  | { kind: 'wreck' }
  /** A hook in the loft, to take a drummer or a flare from or hang one back on; and the tube, with one of them in one's arms. */
  | { kind: 'hook'; index: number }
  | { kind: 'tube' }
  /** Flames where they should not be. */
  | { kind: 'blaze'; id: number }
  /** Something lying about; and with something in one's arms, putting it down or in the fire. */
  | { kind: 'loose' | 'put' | 'burn'; index: number }
  | { kind: 'post'; index: number }
  | { kind: 'suit'; index: number }
  | { kind: 'pot' }
  | { kind: 'winch' }
  | { kind: 'harpoon' }
  | { kind: 'dump' }
  /** The lever that shuts every hatch, if the crew has one. */
  | { kind: 'slam' }
  /** Out in the sea: take hold of a piece, put it aboard, tie the rope to it, or let go. */
  | { kind: 'piece' | 'stow' | 'tie' | 'drop'; index: number }
  /** Take the end of the rope, or let go of it. */
  | { kind: 'rope' | 'slack' }
  | { kind: 'octopus'; id: number }
  /** Something to be done out there, by its place in CHORES. */
  | { kind: 'chore'; index: number }
  /** What drinks the current, to be pulled off by hand. */
  | { kind: 'tick'; id: number }
  /** Something out of reach of a stab, for whoever can throw. */
  | { kind: 'throw'; at: 'octopus' | 'shark' | 'lampjaw'; id: number }
  /** Ashore. */
  | { kind: 'note'; index: number; mission: MissionKind }
  | { kind: 'plank'; mission: MissionKind }
  | { kind: 'mirror' }
  /** Something for sale on Mungo's wall. */
  | { kind: 'ware'; index: number }
  /** The ship's: hand what one carries to a friend, haul on a rope, or simply hang on. */
  | { kind: 'pass'; id: number }
  | { kind: 'line'; index: number }
  | { kind: 'bell' }
  /** The windlass: let go or heave in with E, and cut the cable with F. */
  | { kind: 'anchor' }
  /** A split sail, from the nest. */
  | { kind: 'sew' }
  | { kind: 'hold' }
  /** One of the cannons or the gun in the bow: the next job with E, and shutting up or cutting loose with F. */
  | { kind: 'gun'; index: number }
  | { kind: 'bowgun' }
  /** Where powder, balls and the like are kept; and something in one's arms going into a gun, or -1 for the bow's. */
  | { kind: 'store'; of: 'charge' | 'ball' | 'harpoon' | 'brick' | 'plank' }
  | { kind: 'feed'; index: number }
  /** One of the aeroplane's engines, at its firebox, with nothing in one's arms: to cool, or to put out. */
  | { kind: 'motor'; index: number }
  /** One of her bomb racks: to winch a bomb to, to kick one loose from, or to set a Special's fuse at. And the bombs in the works, to say which comes next. */
  | { kind: 'bomb'; index: number }
  | { kind: 'pile' };

/** The voyage as the goblin doing the looking knows it. */
export interface Outlook { trip: Trip; craft: Craft; /** Where the vessel is, and her sea, for those outside. */ pose: Pose; sea: Waters; id: number; loose: Loose[]; octopuses: Octopus[]; sharks?: Shark[]; ticks?: Tick[]; lampjaws?: Lampjaw[]; /** What this goblin has learned, where that counts. */ practice?: Practice; /** Whoever might be handed something. */ crew?: (Body & { id: number; dead: unknown })[]; /** Has the ship's sail split? */ torn?: boolean; /** Is her anchor gone for good? */ gone?: boolean; /** The aeroplane's engines, and her bomb bay. */ engines?: Engine[]; bay?: Bay | null; /** Her guns. */ arms?: Pick<Arms, 'guns' | 'bow' | 'tow'> | null; /** What burns aboard, and which of her circuits' boxes are broken. */ fires: Fire[]; boxes: { broken: boolean; wired: boolean }[] }

/**
 * What is this goblin looking at, close enough to touch? The server uses this to decide what E
 * does, and the browser to say so beforehand. Someone outside must be given in the sub's coordinates.
 */
export function findTarget(level: Level, leaks: Leak[], body: Body & { armed?: boolean; jab?: number }, on?: Outlook): Target | null {
  const eye = body.y + eyeHeight(body.crouched);
  if (body.lock) return null;
  // Nobody should have to aim well with something behind them.
  if (body.out) return outside(body, eye, on);
  const flat = Math.cos(body.pitch);
  const look = { x: -Math.sin(body.yaw) * flat, y: Math.sin(body.pitch), z: -Math.cos(body.yaw) * flat };
  // The yard is just under the nest, all round it.
  if (level.kind === 'ship' && on?.torn && body.y > NEST - 0.3 && !on.loose.some((l) => l.by === on.id)) return { kind: 'sew' };
  let best: Target | null = null;
  let bestScore = 0;
  const consider = (target: Target, x: number, y: number, z: number, favour: number, leeway: number, reach: number = TUNING.repair.reach) => {
    const [dx, dy, dz] = [x - body.x, y - eye, z - body.z];
    const far = Math.hypot(dx, dy, dz);
    if (far > reach) return;
    const straight = far < 0.3 ? 1 : (dx * look.x + dy * look.y + dz * look.z) / far;
    if (straight < leeway) return;
    const score = straight * favour;
    if (score > bestScore) [best, bestScore] = [target, score];
  };
  if (on?.trip.phase === 'dock') {
    consider({ kind: 'mirror' }, MIRROR.x, MIRROR.y, MIRROR.z, 1, 0.8, 2.3);
    for (const [index, w] of STALL.entries()) consider({ kind: 'ware', index }, w.x, w.y, w.z, 1, 0.85, 2.2);
    for (const mission of MISSIONS) {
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
    if (level.kind !== 'ship') for (const { id, needs, x, y, z } of leaks) {
      if (!needs) continue;
      const fits = willDo(on!.loose[mine]!, needs, knows(on!.practice, 'carpenter'));
      consider({ kind: fits ? 'fit' : 'wrong', to: 'leak', index: id }, x, y, z, 1.15, fits ? 0.72 : 0.85);
    }
    if (level.kind === 'plane') {
      const { kind } = on!.loose[mine]!;
      if (SHAPE[kind].burns) for (const [index, m] of level.motors.entries()) if (on!.engines?.[index]?.gone === false) consider({ kind: 'feed', index }, m.x, m.y, m.z, 1, 0.65);
      for (const s of level.stores) if (s.of === kind) consider({ kind: 'store', of: s.of }, s.x, s.y, s.z, 0.95, 0.8);
      consider({ kind: 'dump' }, level.stern.x, level.stern.y, level.stern.z, 1, 0.7);
    }
    if (level.kind === 'sub') {
      const item = on!.loose[mine]!;
      const { kind } = item;
      for (const [index, j] of level.junctions.entries()) {
        const b = on!.boxes[index];
        if (b?.broken && !b.wired) consider({ kind: kind === 'coil' ? 'fit' : 'wrong', to: 'box', index }, j.x, j.y, j.z, 1.08, kind === 'coil' ? 0.75 : 0.85);
      }
      if (isPart(kind)) {
        const index = PARTS.indexOf(kind);
        const r = level.racks[index]!;
        if (body.x > r.x) consider({ kind: 'rack', index }, r.x, r.y, r.z, 1, 0.8);
      }
      if (isLure(kind)) {
        const index = LURES.indexOf(kind);
        const h = level.hooks[index]!;
        consider({ kind: 'hook', index }, h.x, h.y, h.z, 0.95, 0.8);
        consider({ kind: 'tube' }, level.tube.x, level.tube.y, level.tube.z, 1.1, 0.7);
      }
    }
    if (level.kind !== 'sub') for (const p of on!.crew ?? []) {
      if (p.id === on!.id || !canCarry(p) || on!.loose.some((l) => l.by === p.id)) continue;
      const chest = { x: p.x, y: p.y + 0.75, z: p.z };
      // A leg reached for will do, or a head, if the edge of a deck is in the way.
      if ([0.25, 0.75, 1.05].some((up) => clear(level.boxes, { x: body.x, y: eye, z: body.z }, { ...chest, y: p.y + up }))) consider({ kind: 'pass', id: p.id }, chest.x, chest.y, chest.z, 1, 0.8, TUNING.bucket.passes);
    }
    if (level.kind === 'ship' && on!.arms) {
      const item = on!.loose[mine]!;
      for (const [index, g] of on!.arms.guns.entries()) if (takes(g, item)) {
        const { x, z } = level.cannons[index]!;
        consider({ kind: 'feed', index }, x, 0.92, Math.sign(z) * 1.95, 1.1, 0.6);
      }
      if (item.kind === 'harpoon' && !on!.arms.bow.step && !on!.arms.tow) consider({ kind: 'feed', index: -1 }, level.bowgun.x, level.bowgun.y, level.bowgun.z, 1.1, 0.6);
      // Spoilt powder goes back where it came from, for some that is not.
      const powder = level.stores[0]!;
      if (item.kind === 'charge' && item.full) consider({ kind: 'store', of: 'charge' }, powder.x, powder.y, powder.z, 1, 0.7);
    }
    return best ?? { kind: 'put', index: mine };
  }
  for (const leak of leaks) consider({ kind: 'leak', id: leak.id }, leak.x, leak.y, leak.z, 1.15, 0.72);
  for (const f of on?.fires ?? []) consider({ kind: 'blaze', id: f.id }, f.x, f.y + 0.2 + f.size * 0.4, f.z, 1.12, 0.72, TUNING.fire.reach);
  for (const [index, h] of level.hatches.entries()) {
    consider({ kind: 'hatch', index }, (h.x0 + h.x1) / 2, h.y0 + 0.93, (h.z0 + h.z1) / 2, 1, 0.8);
  }
  for (const [index, p] of level.pumps.entries()) consider({ kind: 'pump', index }, p.x, p.y, p.z, 1.05, 0.7);
  for (const [index, { at, gun, turret }] of level.posts.entries()) {
    // Up in the bubble there is nothing else to take hold of.
    if (turret === 0 && body.y > 0.9 && Math.hypot(body.x - at.x, body.z - at.z) < 0.7) return { kind: 'post', index };
    if (gun === undefined) consider({ kind: 'post', index }, at.x, at.y, at.z, 1, 0.75);
  }
  if (level.kind === 'ship') {
    consider({ kind: 'bell' }, level.bell.x, level.bell.y, level.bell.z, 1, 0.75);
    for (const [index, c] of level.covers.entries()) consider({ kind: 'cover', index }, (c.x0 + c.x1) / 2, (c.y0 + c.y1) / 2, (c.z0 + c.z1) / 2, 0.95, 0.8);
    if (!on?.gone) consider({ kind: 'anchor' }, level.windlass.x, level.windlass.y, level.windlass.z, 1, 0.7);
    // Everyone else has a rail to hold on to here.
    if (body.suit >= 0) consider({ kind: 'pot' }, level.side.x, level.side.y, level.side.z, 1.05, 0.6);
    for (const [index, { x, z }] of level.cannons.entries()) consider({ kind: 'gun', index }, x, 0.92, Math.sign(z) * 1.95, 1, 0.75);
    consider({ kind: 'bowgun' }, level.bowgun.x, level.bowgun.y, level.bowgun.z, 0.98, 0.8);
    for (const s of level.stores) consider({ kind: 'store', of: s.of }, s.x, s.y, s.z, 0.96, 0.8);
    for (const [index, l] of level.lines.entries()) consider({ kind: 'line', index }, l.x, l.y, l.z, 1.05, 0.6);
  } else if (level.kind === 'plane') {
    consider({ kind: 'bell' }, level.bell.x, level.bell.y, level.bell.z, 1, 0.75);
    for (const [index, m] of level.motors.entries()) if (on?.engines?.[index]?.gone === false) consider({ kind: 'motor', index }, m.x, m.y, m.z, 1.05, 0.65);
    for (const s of level.stores) consider({ kind: 'store', of: s.of }, s.x, s.y, s.z, 0.96, 0.8);
    const { bay } = on ?? {};
    // The tunnel's floor is between them and whoever crawls over them. One that hangs ready wants nothing.
    if (bay && body.y < 0) for (const [index, h] of level.hooks.entries()) {
      const r = bay.racks[index]!;
      const idle = r.holds < 0 ? !bay.stock.some((n) => n > 0) : ready(r) && (r.holds !== SPECIAL || r.armed >= 1);
      if (!idle) consider({ kind: 'bomb', index }, h.x, h.y, h.z, r.jam ? 1.05 : 1, 0.7);
    }
    if (bay?.stock.some((n) => n > 0)) consider({ kind: 'pile' }, level.pile.x, level.pile.y, level.pile.z, 0.95, 0.75);
    if (on?.crew?.some((p) => p.adrift && !p.dead)) consider({ kind: 'line', index: 0 }, level.stern.x, level.stern.y, level.stern.z, 1.1, 0.5);
  } else {
    const { flywheel: f, board } = level;
    consider({ kind: 'main' }, board.main.x, board.main.y, board.main.z, 1, 0.85);
    for (const [index, s] of board.switches.entries()) consider({ kind: 'switch', index }, s.x, s.y, s.z, 1, 0.85);
    for (const [index, j] of level.junctions.entries()) {
      if (on?.boxes[index]?.broken) consider({ kind: 'box', index }, j.x, j.y, j.z, 1.08, 0.75);
      else if (knows(on?.practice, 'sparks')) consider({ kind: 'strip', index }, j.x, j.y, j.z, 0.97, 0.88);
    }
    consider({ kind: 'engine' }, f.x, f.y, f.z, 1.02, 0.7);
    consider({ kind: 'fire' }, level.firebox.x, level.firebox.y, level.firebox.z, 1.02, 0.75);
    // It hangs on a wall with the harpoons on the other side.
    for (const [index, r] of level.racks.entries()) if (body.x > r.x) consider({ kind: 'rack', index }, r.x, r.y, r.z, 1, 0.8);
    for (const [index, h] of level.hooks.entries()) consider({ kind: 'hook', index }, h.x, h.y, h.z, 1, 0.85);
    if (on?.trip.stowed.length) consider({ kind: 'wreck' }, level.pen.x0 + 0.15, level.pen.y1, (level.pen.z0 + level.pen.z1) / 2, 0.98, 0.75);
    consider({ kind: 'harpoon' }, level.harpoons.x, level.harpoons.y, level.harpoons.z, 1, 0.75);
    consider({ kind: 'dump' }, level.dump.x, level.dump.y, level.dump.z, 1, 0.9);
    if (on && fitted(on.trip, 'slam')) consider({ kind: 'slam' }, level.slam.x, level.slam.y, level.slam.z, 1, 0.8);
    consider({ kind: 'pot' }, POT.x, LOW + 1, POT.z, 0.98, 0.7);
  }
  if (level.kind !== 'plane') consider({ kind: 'winch' }, level.winch.x, level.winch.y, level.winch.z, 1, 0.75);
  // Dressed, only its own peg will do.
  for (const [index, peg] of level.pegs.entries()) if (body.suit < 0 || body.suit === index) consider({ kind: 'suit', index }, peg.x, peg.y, peg.z, 1, 0.75);
  // Anything with a use of its own comes before what merely lies about near it.
  for (const [index, l] of (on?.loose ?? []).entries()) if (l.by === 0) {
    // One that is walking off is wanted more than anything it walks past.
    const quick = l.kind === 'gnome';
    consider({ kind: 'loose', index }, l.x, l.y + SHAPE[l.kind].height / 2, l.z, quick ? 1.2 : 0.86, quick ? 0.72 : 0.86);
  }
  if (best) return best;
  // Her ribs are everywhere, but nobody needs telling so until there is a hole.
  const hangs = level.kind === 'plane' ? leaks.some((l) => Math.hypot(l.x - body.x, l.z - body.z) < TUNING.raid.hole.reach && Math.abs(l.y - eye) < 1.6) : level.kind === 'ship' && graspable(body.x, body.y, body.z);
  return hangs ? { kind: 'hold' } : null;
}

/** Can something be handed straight from one place to another, with no deck or wall between? */
function clear(boxes: Box[], a: Place, b: Place): boolean {
  for (let i = 1; i < 12; i++) {
    const [x, y, z] = [a.x + ((b.x - a.x) * i) / 12, a.y + ((b.y - a.y) * i) / 12, a.z + ((b.z - a.z) * i) / 12];
    if (boxes.some((q) => q.kind === 'shell' && x > q.x0 && x < q.x1 && y > q.y0 && y < q.y1 && z > q.z0 && z < q.z1)) return false;
  }
  return true;
}

/** What a harpoon thrown now would be thrown at, if this goblin has one and knows how. */
function aimed(body: Body & { armed?: boolean; jab?: number }, eye: number, { practice, pose, octopuses, sharks, lampjaws }: Outlook): Target | null {
  if (!body.armed || body.jab || !knows(practice, 'frogman')) return null;
  const D = TUNING.trades.dart;
  const flat = Math.cos(body.pitch);
  const look = { x: -Math.sin(body.yaw) * flat, y: Math.sin(body.pitch), z: -Math.cos(body.yaw) * flat };
  let best: Target | null = null;
  let least = Infinity;
  const consider = (target: Target, at: Place) => {
    const [dx, dy, dz] = [at.x - body.x, at.y - eye, at.z - body.z];
    const far = Math.hypot(dx, dy, dz);
    // Close to, a good aim is a wide one.
    if (far > D.range || far > least || dx * look.x + dy * look.y + dz * look.z < far * Math.min(D.aim, Math.cos(Math.atan2(D.hits, far)))) return;
    [best, least] = [target, far];
  };
  for (const o of octopuses) if (o.mood === 'clinging') consider({ kind: 'throw', at: 'octopus', id: o.id }, octopusAt(o));
  for (const s of sharks ?? []) if (s.mood !== 'leaving') consider({ kind: 'throw', at: 'shark', id: s.id }, toLocal(pose, s));
  for (const f of lampjaws ?? []) if (f.mood !== 'leaving') consider({ kind: 'throw', at: 'lampjaw', id: f.id }, toLocal(pose, f));
  return best;
}

function outside(body: Body & { armed?: boolean; jab?: number }, eye: number, on?: Outlook): Target | null {
  if (!on) return null;
  const { trip: { pieces, rope, mission, chores }, pose, sea: { mouth } } = on;
  const home = Math.hypot(mouth.x - body.x, mouth.y - eye, mouth.z - body.z);
  const near = home < TUNING.diver.reach;
  const away = (at: Place) => Math.hypot(at.x - body.x, at.y - body.y - WAIST, at.z - body.z);
  const reach = TUNING.salvage.reach;
  const mine = pieces.findIndex((p) => p.by.includes(on.id));
  /** Is the end of the rope there for the taking? */
  const loose = !rope.by && rope.piece < 0 && away(toLocal(pose, rope)) < reach;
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
    if (p.at !== 'sea' || (!roped && p.by.length >= (LOOT[mission][index]!.heavy ? 2 : 1))) continue;
    consider({ kind: roped ? 'tie' : 'piece', index }, away(toLocal(pose, p)), reach);
  }
  if (roped) return best ?? { kind: 'slack' };
  if (loose) consider({ kind: 'rope' }, away(toLocal(pose, rope)), reach);
  for (const o of on.octopuses) if (o.mood === 'clinging') consider({ kind: 'octopus', id: o.id }, away(octopusAt(o)), TUNING.harpoon.reach);
  for (const t of on.ticks ?? []) if (t.mood === 'feeding') consider({ kind: 'tick', id: t.id }, away(tickAt(t)), TUNING.tick.reach);
  if (mission === 'dive') for (const [index, c] of CHORES.entries()) if (c.kind !== 'sounding' && chores[index]! < 1) consider({ kind: 'chore', index }, away(toLocal(pose, c)), TUNING.chores.reach);
  if (near) consider({ kind: 'pot' }, home, Infinity);
  return best ?? aimed(body, eye, on);
}
