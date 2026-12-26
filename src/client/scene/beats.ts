import { BEATS } from './levers.ts';
import type { Level } from '../../sim/level.ts';
import { BURNT, type Loose } from '../../sim/loose.ts';
import { isLure } from '../../sim/lures.ts';
import { isPart } from '../../sim/parts.ts';
import { waterAt } from '../../sim/water.ts';
import type { Player, Sub } from '../../sim/world.ts';
import type { Act } from './acts.ts';

/** Where in its swing a hammer comes down on the nail. */
export const LANDS = 0.8;
/** Between the rungs of a ladder. */
const RUNG = 0.29;

interface Spot { x: number; y: number; z: number }
/** Something that happened between the last frame and this one. */
export interface Beat {
  what:
    /** A hammer coming down. */
    | 'blow'
    /** A goblin landing on its feet, being knocked off them, and going into water. */
    | 'land' | 'fell' | 'splash'
    /** A loose thing picked up, let go of (fast, if thrown), hitting something, and burnt. */
    | 'take' | 'let' | 'thud' | 'burn'
    /** A hatch or cover opened or shut, coal thrown in, a stab, half a turn of a crank, a rung climbed. */
    | 'slam' | 'coal' | 'jab' | 'crank' | 'rung'
    /** The hull giving way, and the whole vessel being struck. */
    | 'crack' | 'jolt'
    /** A circuit's box burning out, the main lever falling or being shut, a switch thrown. */
    | 'zap' | 'main' | 'flip'
    /** Something sent out through the tube, and the jars let go through the hull. */
    | 'launch' | 'pulse'
    /** A fire taking hold, one going out, a sack brought down on one, a bucket filled, and one thrown. */
    | 'flare' | 'out' | 'beat' | 'fill' | 'douse'
    /** A part put where it was wanted (open if it is iron), a fistful of rags shoved in, something hung in the rack or taken from it, and salvage broken up. */
    | 'fit' | 'rag' | 'hang' | 'smash'
    /** What comes off wiring and flames all the time, for the eye alone. */
    | 'spark' | 'ember';
  at: Spot;
  /** Out from the wall, for what happens to one. */
  yaw?: number;
  /** Metres a second, or a share of the most there could be. */
  hard: number;
  /** Which goblin did it, or 0. */
  who: number;
  /** Which loose thing, or whether what was shut is now open. */
  index?: number;
  open?: boolean;
}

interface Goer { grounded: boolean; fall: number; wet: boolean; down: boolean; jab: number; rung: number; part: number | null; sack: number | null; stuff: number | null }
interface Thing { x: number; y: number; z: number; vx: number; vy: number; vz: number; by: number; rest: number; full: boolean }

/** Whoever is at something, or 0. */
const nearest = (crew: Player[], at: Spot) => {
  const away = (p: Player) => Math.hypot(p.x - at.x, p.z - at.z) + (p.dead || p.out ? 99 : Math.abs(p.y + 0.8 - at.y));
  const p = [...crew].sort((a, b) => away(a) - away(b))[0];
  return p && away(p) < 2.6 ? p.id : 0;
};

/**
 * Notices what has just happened, from nothing but how things stand each frame. The camera, the hands, the dust and
 * the sounds all go by the same list, so that what is seen, felt and heard comes at the same moment.
 */
export class Beats {
  private readonly goers = new Map<number, Goer>();
  private things: Thing[] = [];
  private was: { of: string; open: boolean[]; fire: number; leaks: Map<number, boolean>; rack: number[]; hooks: number[]; sent: number; pulses: number; wired: boolean[]; stowed: number; jolt: number; cranks: number[]; wound: number; main: boolean; on: boolean[]; broken: boolean[]; fires: Map<number, Spot & { size: number }> } | null = null;

  step(sub: Sub, level: Level, crew: Player[], doing: (p: Player) => Act | null, dt: number): Beat[] {
    const beats: Beat[] = [];
    if (dt <= 0) return beats;
    const of = `${sub.dive} ${level.kind} ${sub.trip.phase === 'dock'}`;
    // Whatever shakes the aeroplane shakes all of her.
    const jolt = sub.ship?.jolt ?? (sub.plane ? { x: 0, y: 0, z: 0, ...sub.plane.jolt } : sub.craft.jolt);
    const now = { of, open: [...sub.open], fire: sub.craft.fire, leaks: new Map(sub.leaks.map((l) => [l.id, !!l.needs])), rack: [...sub.rack], hooks: [...sub.hooks], sent: Math.max(0, ...sub.lures.map((l) => l.id)), pulses: sub.grid.pulses, wired: sub.grid.boxes.map((b) => b.wired), stowed: sub.trip.stowed.length, jolt: jolt.id, cranks: sub.cranks.map((c) => Math.floor(c * 2)), wound: Math.floor(sub.trip.wound * 4), main: sub.grid.main, on: [...sub.grid.on], broken: sub.grid.boxes.map((b) => b.broken), fires: new Map(sub.fires.map((f) => [f.id, f])) };
    const { was } = this;
    this.was = now;
    // Another dive, or the other vessel: everything has moved, and nothing has happened.
    if (was?.of !== of) {
      this.goers.clear();
      this.things = [];
    } else {
      const { hatches, openings, covers, firebox } = level as Level & { firebox?: Spot };
      const at = (b: { x0: number; x1: number; y0: number; y1: number; z0: number; z1: number }) => ({ x: (b.x0 + b.x1) / 2, y: (b.y0 + b.y1) / 2, z: (b.z0 + b.z1) / 2 });
      const worker = (kind: string, index: number) => crew.find((p) => p.at?.kind === kind && p.at.index === index)?.id ?? 0;
      for (const [i, open] of sub.open.entries()) {
        if (open === was.open[i]) continue;
        const door = hatches[i];
        const cover = covers[i - hatches.length];
        const where = door ? at(door) : cover ? at(openings[cover.opening]!) : null;
        if (where) beats.push({ what: 'slam', at: where, hard: open ? 0.5 : 1, who: door ? worker('hatch', i) : worker('cover', i - hatches.length), open });
      }
      if (firebox && Math.abs(sub.craft.fire - was.fire) > 0.05) beats.push({ what: 'coal', at: firebox, hard: 1, who: worker('fire', 0), open: sub.craft.fire > was.fire });
      for (const l of sub.leaks) if (!was.leaks.has(l.id)) beats.push({ what: 'crack', at: l, yaw: l.yaw, hard: 1, who: 0 });
      for (const l of sub.leaks) if (!l.needs && was.leaks.get(l.id)) beats.push({ what: 'fit', at: l, yaw: l.yaw, hard: 1, who: nearest(crew, l), open: l.iron });
      if (jolt.id && jolt.id !== was.jolt) beats.push({ what: 'jolt', at: jolt, hard: jolt.hard, who: 0 });
      for (const [i, half] of now.cranks.entries()) if (half !== was.cranks[i] && level.pumps[i]) beats.push({ what: 'crank', at: level.pumps[i], hard: half % 2 ? 1 : -1, who: worker('pump', i) });
      if (level.kind === 'sub') {
        const { board, junctions } = level;
        for (const [i, broken] of now.broken.entries()) if (broken && !was.broken[i]) beats.push({ what: 'zap', at: junctions[i]!, yaw: junctions[i]!.yaw, hard: 1, who: 0, index: i });
        for (const [i, wired] of now.wired.entries()) if (wired && !was.wired[i]) beats.push({ what: 'fit', at: junctions[i]!, yaw: junctions[i]!.yaw, hard: 1, who: nearest(crew, junctions[i]!), open: true });
        for (const [i, many] of now.rack.entries()) if (many !== was.rack[i]) beats.push({ what: 'hang', at: level.racks[i]!, hard: 1, who: nearest(crew, level.racks[i]!), index: i, open: many < was.rack[i]! });
        for (const [i, many] of now.hooks.entries()) if (many !== was.hooks[i]) beats.push({ what: 'hang', at: level.hooks[i]!, hard: 1, who: nearest(crew, level.hooks[i]!), index: was.rack.length + i, open: many < was.hooks[i]! });
        if (now.sent > was.sent) beats.push({ what: 'launch', at: level.tube, hard: 1, who: nearest(crew, level.tube) });
        if (now.pulses > was.pulses) beats.push({ what: 'pulse', at: board.main, yaw: Math.PI / 2, hard: 1, who: worker('main', 0) });
        // Going up in a hurry empties the hold too, but not like this.
        if (now.stowed < was.stowed && !sub.craft.blown) beats.push({ what: 'smash', at: { x: level.pen.x0 + 0.1, y: level.pen.y1 + 0.1, z: (level.pen.z0 + level.pen.z1) / 2 }, hard: 1, who: worker('wreck', 0) });
        if (now.main !== was.main) beats.push({ what: 'main', at: board.main, hard: 1, who: worker('main', 0), open: !now.main });
        for (const [i, on] of now.on.entries()) if (on !== was.on[i]) beats.push({ what: 'flip', at: board.switches[i]!, hard: 1, who: worker('switch', i), index: i, open: !on });
      }
      if (level.kind !== 'ship') {
        for (const [id, f] of now.fires) if (!was.fires.has(id)) beats.push({ what: 'flare', at: f, hard: 1, who: 0 });
        for (const [id, f] of was.fires) if (!now.fires.has(id)) beats.push({ what: 'out', at: f, hard: Math.max(0.3, f.size), who: worker('blaze', id) });
      }
      if (level.kind !== 'plane' && now.wound !== was.wound) beats.push({ what: 'crank', at: level.winch, hard: now.wound % 2 ? 1 : -1, who: worker('winch', 0) });
    }
    for (const p of crew) this.goer(p, sub, level, doing, dt, beats);
    for (const id of this.goers.keys()) if (!crew.some((p) => p.id === id)) this.goers.delete(id);
    const stoked = !!was && was.of === of && sub.craft.fire > was.fire + 0.01;
    for (const [i, l] of sub.loose.entries()) this.thing(i, l, crew, dt, beats, stoked);
    return beats;
  }

  private goer(p: Player, sub: Sub, level: Level, doing: (p: Player) => Act | null, dt: number, beats: Beat[]): void {
    const sacking = p.task === 'station' && p.at?.kind === 'blaze';
    const stuffing = p.task === 'station' && p.at?.kind === 'leak';
    const act = p.task === 'hammer' || sacking || stuffing ? doing(p) : null;
    const depth = p.out ? 3 : waterAt(level, sub, p.x, p.y, p.z) - p.y;
    const now: Goer = {
      grounded: p.grounded || p.ladder >= 0 || p.out || p.adrift || p.climbing > 0, fall: 0, wet: depth > 0.25,
      down: p.down > 0, jab: p.jab, rung: p.ladder >= 0 ? Math.floor(p.y / RUNG) : NaN, part: act?.move === 'hammer' ? act.part ?? null : null, sack: sacking ? act?.part ?? null : null, stuff: stuffing ? act?.part ?? null : null,
    };
    const was = this.goers.get(p.id);
    if (!now.grounded) now.fall = Math.max(was?.fall ?? 0, -p.vy);
    this.goers.set(p.id, now);
    if (!was || p.dead) return;
    const feet = { x: p.x, y: p.y, z: p.z };
    const add = (what: Beat['what'], hard: number, at: Spot = feet) => beats.push({ what, at, hard, who: p.id });
    if (p.grounded && was.fall > 1.5) add('land', was.fall);
    if (now.wet && !was.wet && !p.out && Math.hypot(p.vx, p.vz) + Math.abs(p.vy) > 1) add('splash', Math.abs(p.vy) + 1, { ...feet, y: p.y + depth });
    if (now.down && !was.down) add('fell', 1);
    if (now.jab > was.jab) add('jab', 1);
    if (now.rung !== was.rung && now.rung - was.rung) add('rung', now.rung % 2 ? 1 : -1);
    if (now.sack !== null && was.sack !== null && was.sack < BEATS.lands && now.sack >= BEATS.lands) {
      const fire = sub.fires.find((f) => f.id === p.at?.index);
      if (fire) add('beat', 1, { x: fire.x, y: fire.y + 0.1 + fire.size * 0.3, z: fire.z });
    }
    if (now.stuff !== null && was.stuff !== null && Math.floor(now.stuff) !== Math.floor(was.stuff)) add('rag', 1, act?.at ?? feet);
    // Past the moment it lands, however long the frame took to come.
    if (now.part !== null && was.part !== null && (now.part - LANDS + 1) % 1 < (now.part - was.part + 1) % 1 && dt < 0.4) {
      add('blow', 1, act?.at ?? feet);
      if (act?.at) beats.at(-1)!.yaw = Math.atan2(p.x - act.at.x, p.z - act.at.z);
    }
  }

  private thing(i: number, l: Loose, crew: Player[], dt: number, beats: Beat[], stoked: boolean): void {
    const was = this.things[i];
    const { x, y, z, by } = l;
    if (!was) {
      this.things[i] = { x, y, z, vx: 0, vy: 0, vz: 0, by, rest: 0, full: !!l.full };
      return;
    }
    if (l.kind === 'bucket' && !!l.full !== was.full) {
      const p = crew.find((q) => q.id === by);
      if (p) beats.push({ what: l.full ? 'fill' : 'douse', at: l.full ? { x, y: p.y + 0.2, z } : { x: p.x - Math.sin(p.yaw) * 0.45, y: p.y + 0.75, z: p.z - Math.cos(p.yaw) * 0.45 }, yaw: p.yaw + Math.PI, hard: 1, who: p.id, index: i });
      was.full = !!l.full;
    }
    const [vx, vy, vz] = [(x - was.x) / dt, (y - was.y) / dt, (z - was.z) / dt];
    const before = Math.hypot(was.vx, was.vy, was.vz);
    const struck = Math.hypot(vx - was.vx, vy - was.vy, vz - was.vz);
    was.rest -= dt;
    if (by !== was.by) {
      if (by > 0) beats.push({ what: 'take', at: l, hard: 1, who: by, index: i });
      else if (by === 0) beats.push({ what: 'let', at: l, hard: Math.hypot(vx, vy, vz), who: Math.max(0, was.by), index: i });
      // A part that is gone may only have been fitted, or hung up again, and a flare sent off.
      else if (by === BURNT && (stoked || !(isPart(l.kind) || isLure(l.kind)))) beats.push({ what: 'burn', at: { x: was.x, y: was.y, z: was.z }, hard: 1, who: Math.max(0, was.by), index: i });
      was.rest = 0.12;
    } else if (!by && was.rest <= 0 && before > 2 && before < 20 && struck > 2.2) {
      was.rest = 0.13;
      beats.push({ what: 'thud', at: l, hard: Math.min(1, before / 8), who: 0, index: i });
    }
    // Snapshots are uneven, so speeds are smoothed a little.
    const blend = Math.min(1, dt * 40);
    Object.assign(was, { x, y, z, by, vx: was.vx + (vx - was.vx) * blend, vy: was.vy + (vy - was.vy) * blend, vz: was.vz + (vz - was.vz) * blend });
  }
}
