import * as THREE from 'three/webgpu';
import { toLocal } from '../../sim/diving.ts';
import { CHORES } from '../../sim/sites.ts';
import { alongBow, alongGun, bowJob, gunJob } from '../../sim/gunnery.ts';
import { outOf } from '../../sim/hull.ts';
import type { Level } from '../../sim/level.ts';
import { carriedAt, SHAPE } from '../../sim/loose.ts';
import { SPOTS, tickAt } from '../../sim/ticks.ts';
import { CLIMB_STEPS } from '../../sim/movement.ts';
import { RAIL } from '../../sim/ship.ts';
import type { LooseKind } from '../../sim/level.ts';
import type { Player, Sub } from '../../sim/world.ts';
import { TUNING } from '../../tuning.ts';
import type { Grip, Grips } from './reach.ts';
import { YOKE } from './aircraft.ts';
import { slamGrip } from './fitted.ts';
import { HANDLE, TURNS } from './throwers.ts';
import { BEATS, beating, mainGrip } from './levers.ts';

/**
 * What each of the crew is really doing with its hands: which movement, and where on the wheel, crank, rope or
 * crate they are, worked out from the same numbers that turn those things. Places are in the vessel's coordinates.
 */

const v3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
type V3 = THREE.Vector3;
const [UP, DOWN] = [v3(0, 1, 0), v3(0, -1, 0)];
const TURN = Math.PI * 2;

/** Movements for the whole body, for goblins that stand still to work. */
export const STANCES = ['brace', 'crank', 'haul', 'shovel', 'stoop'] as const;
/** And ones for the arms and back alone. */
export const LABOURS = ['carry', 'hammer', 'station', 'listen', 'sew', 'cling'] as const;
export type Movement = (typeof STANCES)[number] | (typeof LABOURS)[number];

export interface Act {
  move: Movement;
  /** How far through that movement, if the thing it works says so. */
  part?: number;
  /** What it turns to and steps up to, and how near. */
  at?: V3;
  stand?: number;
  hands: Grips;
  /** Where a hand that is at its owner's ear goes instead when seen from between those ears. */
  spare?: Grip;
}

/** Where the handle of a pump's crank is, `turns` round from the top, and the way that crank faces. */
export const CRANK = { round: 0.19, out: 0.3 };
export function crankAt(pump: { x: number; y: number; z: number; yaw: number }, back: number): V3 {
  return v3(pump.x - Math.sin(pump.yaw) * back, pump.y - 0.1, pump.z - Math.cos(pump.yaw) * back);
}
/** How far each vessel's cranks are set back from where the simulation has them. */
export const setBack = (level: Level) => (level.kind === 'sub' ? 0.12 : 0.02);

/** Back and forth over `span` as something turns, so that a hand moves with it and then takes a fresh hold. `offset` is a share of one hold. */
const regrip = (turned: number, span: number, offset = 0) => {
  const u = turned / span + offset;
  return (u - Math.floor(u) - 0.5) * span;
};

/** A hold on the rim of a wheel that turns about an axis lying along X, `angle` from its top towards starboard. */
function rim(hub: V3, round: number, angle: number, inward: number): Grip {
  const [up, side] = [Math.cos(angle), Math.sin(angle)];
  return { at: v3(hub.x, hub.y + up * round, hub.z + side * round), bar: v3(0, -side, up), palm: v3(inward * 0.7, -up * 0.75, -side * 0.75) };
}

/** Half the width between two hands on each thing carried, how far up it they are, and whether they go beneath. */
const HOLDS: Partial<Record<LooseKind, [wide: number, up: number, under?: boolean]>> = {
  cask: [0.24, 0.24], crate: [0.29, 0.22], keg: [0.2, 0.2], box: [0.22, 0.14], bucket: [0.155, 0.13], plank: [0.1, 0.0, true], plate: [0.2, 0.0], coil: [0.115, 0.07], buoy: [0.2, 0.06], fish: [0.09, 0.0, true], pan: [0.13, 0.02], harpoon: [0.05, 0.04, true], gnome: [0.12, 0.26],
};

interface Remembered { throttle: number; ballast: number; pushed: number; ping: number; pinged: number }

export class Doings {
  private readonly was: Remembered = { throttle: 0, ballast: 0, pushed: -9, ping: -1, pinged: -9 };
  private time = 0;
  private sub!: Sub;
  private level!: Level;
  private door: (index: number, from: V3) => { at: V3; out: V3 } = () => ({ at: v3(0, 0, 0), out: v3(1, 0, 0) });
  /** Who has what in their arms, and who has just let go of something, where and when. */
  private readonly arms = new Map<number, { item: number; let: number; from: V3; thrown: boolean }>();

  /** Once a frame. `door` is the nearer of a hatch's two wheels, and which way it faces. */
  update(sub: Sub, level: Level, door: Doings['door'], time: number): void {
    const { craft } = sub;
    [this.sub, this.level, this.door, this.time] = [sub, level, door, time];
    const { was } = this;
    if (Math.abs(craft.throttle - was.throttle) > 1e-4) was.pushed = time;
    [was.throttle, was.ballast] = [craft.throttle, craft.ballast];
    const ping = craft.ping?.id ?? -1;
    if (ping !== was.ping) [was.ping, was.pinged] = [ping, time];
    for (const [id, own] of this.arms) {
      const item = sub.loose[own.item];
      if (!item) this.arms.delete(id);
      else if (own.let < 0) {
        if (item.by === id) own.from.set(item.x, item.y, item.z);
        else own.let = time;
      } else if (!own.thrown && time - own.let < 0.3 && item.by === 0 && own.from.distanceTo(v3(item.x, item.y, item.z)) > 0.55) own.thrown = true;
      else if (time - own.let > 1) this.arms.delete(id);
    }
    for (const [i, l] of sub.loose.entries()) {
      if (l.by > 0 && !(this.arms.get(l.by)?.item === i && this.arms.get(l.by)!.let < 0)) this.arms.set(l.by, { item: i, let: -1, from: v3(l.x, l.y, l.z), thrown: false });
    }
  }

  /** Has this goblin just thrown something? */
  threw(p: Player): boolean {
    return !!this.arms.get(p.id)?.thrown;
  }

  of(p: Player): Act | null {
    if (p.out && !p.dead && p.down <= 0 && p.at?.kind === 'tick' && p.task) return this.pry(p.at.index);
    if (p.out && !p.dead && p.down <= 0 && p.at?.kind === 'chore' && p.task) return this.labour(p, p.at.index);
    if (p.dead || p.down > 0 || p.out || p.adrift || p.lock) return null;
    if (p.climbing > 0) return this.barrel(p);
    if (p.ladder >= 0) return this.rungs(p);
    if (p.post >= 0) return this.post(p);
    if (p.task === 'carry') return this.carry(p);
    return p.task && p.at ? this.work(p, p.at) : null;
  }

  /** Which way is ahead and to the right of somebody. */
  private ways(yaw: number): { ahead: V3; right: V3 } {
    return { ahead: v3(-Math.sin(yaw), 0, -Math.cos(yaw)), right: v3(Math.cos(yaw), 0, -Math.sin(yaw)) };
  }
  private toward(p: Player, at: V3): { ahead: V3; right: V3 } {
    return this.ways(Math.atan2(p.x - at.x, p.z - at.z));
  }
  /** Two hands flat on something, or over its edge. */
  private press(at: V3, { ahead, right }: { ahead: V3; right: V3 }, wide: number, palm = ahead): Grips {
    const hand = (s: number): Grip => ({ at: at.clone().addScaledVector(right, s * wide), palm, along: palm === ahead ? UP : ahead });
    return [hand(1), hand(-1)];
  }
  /** One above the other on an upright bar. */
  private stacked(at: V3, bar: V3, right: V3, gap: number): Grips {
    return [{ at, bar, palm: right.clone().negate() }, { at: at.clone().addScaledVector(bar, -gap), bar, palm: right }];
  }
  /** Hand over hand along a rope that comes this way. */
  private pull(from: V3, way: V3, long: number, part: number, right: V3): Grips {
    const hand = (s: number): Grip => {
      const u = part + (s > 0 ? 0 : 0.5);
      return { at: from.clone().addScaledVector(way, (u - Math.floor(u)) * long), bar: way, palm: right.clone().multiplyScalar(-s) };
    };
    return [hand(1), hand(-1)];
  }

  /** Over the rim of the spare-crew barrel, until it lets go to shake its fists. */
  private barrel(p: Player): Act {
    const { spares } = this.level;
    const { ahead, right } = this.ways(p.yaw);
    const over = p.climbing / CLIMB_STEPS > 0.34;
    const hand = (s: number): Grip => ({ at: v3(spares.x, spares.y + 0.02, spares.z).addScaledVector(right, s * 0.22).addScaledVector(ahead, 0.2), palm: DOWN, along: ahead });
    return { move: 'station', hands: over ? [hand(1), hand(-1)] : [undefined, undefined] };
  }

  /** Every other rung for each hand, and the rails once there are no more. */
  private rungs(p: Player): Act {
    const l = this.level.ladders[p.ladder]!;
    const many = Math.round((l.y1 - l.y0) / 0.29);
    const each = (l.y1 - l.y0) / many;
    const hand = (s: number): Grip => {
      const high = p.y + 0.96 - l.y0;
      const rung = 2 * Math.round((high / each - (s > 0 ? 0 : 1)) / 2) + (s > 0 ? 0 : 1);
      // Climbers face aft, so their right is to port... which is -Z. Unless they face the bow, when it is all the other way.
      const way = l.fore ? -1 : 1;
      if (rung >= many) return { at: v3(l.x - way * 0.4, Math.min(l.y1 + (l.low ? 0.1 : 0.7), p.y + 0.94), l.z - way * s * 0.27), bar: UP, palm: v3(-0.5 * way, 0, way * s) };
      return { at: v3(l.x - way * 0.385, l.y0 + rung * each, l.z - way * s * 0.13), bar: v3(0, 0, 1), palm: v3(-way, -0.6, 0) };
    };
    return { move: 'station', hands: [hand(1), hand(-1)] };
  }

  private carry(p: Player): Act {
    const item = this.sub.loose[this.arms.get(p.id)?.item ?? -1];
    if (!item || item.by !== p.id) return { move: 'carry', hands: [undefined, undefined] };
    return { move: 'carry', hands: this.around(carriedAt(p, item.kind), item.kind, this.ways(p.yaw)) };
  }

  /** Both arms round something, or both hands under it. `foot` is the middle of its bottom. */
  around(foot: { x: number; y: number; z: number }, kind: LooseKind, { ahead, right }: { ahead: V3; right: V3 }): Grips {
    const middle = v3(foot.x, foot.y, foot.z);
    const [wide, up, under] = HOLDS[kind] ?? [SHAPE[kind].radius * 0.8, SHAPE[kind].height * 0.25];
    const hand = (s: number): Grip => {
      const side = right.clone().multiplyScalar(-s);
      // A little to the near side, so that the arms come round it.
      const at = middle.clone().addScaledVector(right, s * wide).addScaledVector(UP, up).addScaledVector(ahead, under ? -0.02 : -0.03);
      return { at, palm: under ? side.multiplyScalar(0.5).add(UP) : side.addScaledVector(UP, 0.35), along: ahead.clone().addScaledVector(DOWN, under ? 0 : 0.35) };
    };
    return [hand(1), hand(-1)];
  }

  /** What this player's own arms hold, wherever the picture has put it. */
  kindOf(p: Player): LooseKind | null {
    const item = this.sub.loose[this.arms.get(p.id)?.item ?? -1];
    return item && item.by === p.id ? item.kind : null;
  }

  // --- at the controls ---------------------------------------------------------------------------

  private post(p: Player): Act | null {
    const { level, sub, time, was } = this;
    const post = level.posts[p.post];
    if (!post) return null;
    const at = v3(post.at.x, post.at.y, post.at.z);
    const { ahead, right } = this.toward(p, at);
    if (post.kind === 'helm' && level.kind === 'sub') {
      const hub = v3(at.x, 0.76, 0);
      const turned = sub.craft.wheel * 4.7;
      const hands: Grips = [rim(hub, 0.42, 1.02 + regrip(turned, 1.1), 1), rim(hub, 0.42, -1.02 + regrip(turned, 1.1, 0.5), 1)];
      // One hand goes to the throttle while that is being pushed.
      if (time - was.pushed < 0.35) hands[0] = this.lever(level.levers.throttle, sub.craft.throttle, v3(0, 0, -1));
      return { move: 'station', part: turned / 9, at: hub, stand: 0.4, hands };
    }
    if (post.kind === 'sonar') {
      const edge = v3(at.x + 0.28, level.kind === 'sub' ? post.y + 0.87 : at.y, at.z);
      const press = time - was.pinged < 0.3;
      const hand: Grip = { at: edge.addScaledVector(right, 0.22).addScaledVector(ahead, press ? 0.12 : 0).addScaledVector(UP, press ? -0.01 : Math.max(0, Math.sin(time * 9)) * 0.012), palm: DOWN, along: ahead };
      const spare: Grip = { at: v3(at.x + 0.28, post.y + 0.87, at.z).addScaledVector(right, -0.24), palm: DOWN, along: ahead };
      return { move: 'listen', spare, at: v3(at.x + 0.28, at.y, at.z), stand: 0.42, hands: [hand, undefined] };
    }
    if (post.kind === 'ballast' && level.kind === 'sub') {
      const { ballast } = sub.craft;
      const knob = this.lever(level.levers.ballast, ballast, v3(0, 0, 1));
      const rod = v3(Math.sin(ballast * 0.75), Math.cos(ballast * 0.75), 0);
      return { move: 'brace', part: 0.25 + ballast * 0.2 + Math.sin(time * 1.7) * 0.02, at: v3(post.at.x, post.at.y, post.at.z), stand: 0.44, hands: [knob, { at: knob.at.clone().addScaledVector(rod, -0.15), bar: rod, palm: v3(0, 0, -1) }] };
    }
    if (post.kind === 'sight') {
      const box = v3(post.at.x, post.at.y - 0.18, 0);
      return { move: 'stoop', at: box, stand: 0.36, hands: [{ at: box.clone().addScaledVector(right, 0.2), palm: right.clone().negate(), along: UP }, { at: box.clone().addScaledVector(right, -0.2), palm: right.clone(), along: UP }] };
    }
    if (post.kind === 'turret') {
      // By the grips, wherever it is pointed.
      const t = sub.plane?.turrets[post.turret!];
      const bar = v3(post.at.x + (post.turret ? 0.1 : 0), Math.min(post.at.y + (post.turret === 1 ? 0.55 : 0), p.y + 0.95), 0);
      const hand = (s: number): Grip => ({ at: bar.clone().addScaledVector(right, s * 0.17), bar: UP, palm: right.clone().multiplyScalar(-s) });
      return { move: post.turret === 1 ? 'stoop' : 'brace', part: (t?.aim ?? 0) * 0.5, at: bar, stand: 0.34, hands: [hand(1), hand(-1)] };
    }
    if (post.kind === 'yoke') {
      const hub = v3(YOKE.x, YOKE.y, 0);
      const turned = (sub.plane?.wheel ?? 0) * YOKE.turns;
      return { move: 'station', part: turned / 6, at: hub, stand: 0.4, hands: [rim(hub, YOKE.round, 1.35 + regrip(turned, 0.9), 1), rim(hub, YOKE.round, -1.35 + regrip(turned, 0.9, 0.5), 1)] };
    }
    const { ship } = sub;
    if (!ship) return null;
    if (post.kind === 'wheel') {
      const turned = ship.wheel * 2.6;
      return { move: 'station', part: turned / 6, at, stand: 0.42, hands: [rim(at, 0.44, 1.95 + regrip(turned, 0.6), 1), rim(at, 0.44, -1.95 + regrip(turned, 0.6, 0.5), 1)] };
    }
    if (post.kind === 'sails') {
      const part = ship.sail * 11 + ship.brace * 7;
      return { move: 'haul', part, at, stand: 0.4, hands: this.pull(v3(at.x, at.y + 0.12, at.z), DOWN, 0.34, part, right) };
    }
    if (post.kind === 'harpoon') {
      // By the stock that sticks out behind it.
      const way = alongBow(ship.bow.aim, ship.bow.lift);
      const along = v3(way.x, way.y, way.z);
      const stock = (back: number, low: number): V3 => v3(at.x, at.y - low, at.z).addScaledVector(along, -back);
      return { move: 'brace', part: ship.bow.aim, at: stock(0.7, 0), stand: 0.34, hands: [{ at: stock(0.82, 0.17), bar: along, palm: right.clone().negate() }, { at: stock(0.6, 0.1), bar: along, palm: right }] };
    }
    if (post.kind === 'thrower') {
      // By the handles at its tail, with one hand off to the crank while it is being wound.
      const t = ship.throwers[post.thrower!]!;
      const way = alongGun(Math.sign(post.at.z), t.aim, t.lift);
      const own = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(-Math.asin(way.y), Math.atan2(way.x, way.z), 0, 'YXZ')).setPosition(at.x, at.y, at.z);
      const spot = (x: number, y: number, z: number) => v3(x, y, z).applyMatrix4(own);
      const back = v3(0, -0.35, -1).normalize().transformDirection(own);
      // Built along +Z, so its own right is to our left.
      const hand = (s: number): Grip => ({ at: spot(-s * 0.17, -0.06, -0.655), bar: back, palm: v3(s * 0.6, -1, 0.2).normalize().transformDirection(own) });
      const winding = t.wound > this.wound(p.post, t.wound) && t.wound < 1;
      const turned = -t.wound * TURNS;
      const peg: Grip = { at: spot(HANDLE.x - 0.1, HANDLE.y + HANDLE.round * Math.cos(turned), HANDLE.z + HANDLE.round * Math.sin(turned)), bar: v3(1, 0, 0).transformDirection(own), palm: DOWN };
      return { move: 'brace', part: t.aim, at: spot(0, 0, -0.5), stand: 0.45, hands: [winding ? peg : hand(1), hand(-1)] };
    }
    // Shoulder to the breech of a cannon.
    const breech = v3(at.x, at.y + 0.02, at.z);
    const side = v3(p.x - at.x, 0, 0).normalize();
    const flat = side.clone().negate();
    const hand = (s: number): Grip => ({ at: breech.clone().addScaledVector(side, 0.17).add(v3(0, 0, right.z * s * 0.15)), palm: flat, along: UP });
    return { move: 'brace', part: ship.guns[post.gun!]!.aim * 3, at: breech, stand: 0.5, hands: [hand(1), hand(-1)] };
  }

  /** How far back a bolt thrower was a moment ago. */
  private wound(post: number, now: number): number {
    const own = this.winds.get(post) ?? { was: now, now, at: this.time };
    if (this.time - own.at > 0.12) Object.assign(own, { was: own.now, now, at: this.time });
    this.winds.set(post, own);
    return own.was;
  }
  private readonly winds = new Map<number, { was: number; now: number; at: number }>();

  /** The knob on top of one of the sub's levers. */
  private lever(foot: { x: number; y: number; z: number }, set: number, palm: V3): Grip {
    const [sin, cos] = [Math.sin(set * 0.75), Math.cos(set * 0.75)];
    return { at: v3(foot.x + sin * 0.55, foot.y + 0.6 + cos * 0.55, foot.z), bar: v3(sin, cos, 0), palm };
  }

  // --- held down with E --------------------------------------------------------------------------

  private work(p: Player, { kind, index }: NonNullable<Player['at']>): Act | null {
    const { level, sub, time } = this;
    const { ship } = sub;
    const here = v3(p.x, p.y, p.z);
    const none: Grips = [undefined, undefined];
    if (kind === 'leak') {
      const leak = sub.leaks.find((l) => l.id === index);
      if (leak?.needs) return this.stuff(p, v3(leak.x, leak.y, leak.z));
      return leak ? this.nail(p, v3(leak.x, leak.y, leak.z), leak.yaw) : { move: 'hammer', hands: none };
    }
    if (kind === 'sew') return { move: 'sew', hands: none };
    if (kind === 'pump') {
      const pump = level.pumps[index]!;
      const turns = sub.cranks[index]!;
      const out = v3(Math.sin(pump.yaw), 0, Math.cos(pump.yaw));
      const over = v3(Math.cos(pump.yaw), 0, -Math.sin(pump.yaw));
      const hub = crankAt(pump, setBack(level));
      const [sin, cos] = [Math.sin(turns * TURN), Math.cos(turns * TURN)];
      const peg = hub.clone().addScaledVector(out, CRANK.out).addScaledVector(over, -sin * CRANK.round).addScaledVector(UP, cos * CRANK.round);
      return { move: 'crank', part: turns, at: hub.clone().addScaledVector(out, CRANK.out), stand: 0.4, hands: this.both(peg, out, 0.05) };
    }
    if (kind === 'winch') return this.wind(p);
    if (kind === 'hatch') {
      const { at, out } = this.door(index, here);
      const over = UP.clone().cross(out);
      const turned = p.work * 6;
      const hand = (s: number): Grip => {
        const a = regrip(turned, 1.3, s > 0 ? 0 : 0.5);
        const spoke = over.clone().multiplyScalar(-s * Math.cos(a)).addScaledVector(UP, Math.sin(a) * s);
        return { at: at.clone().addScaledVector(spoke, 0.13), bar: spoke.clone().cross(out), palm: spoke.clone().multiplyScalar(-0.6).sub(out) };
      };
      // Whoever faces it has its right on the other side.
      return { move: 'brace', part: p.work * 4, at, stand: 0.42, hands: [hand(1), hand(-1)] };
    }
    if (kind === 'suit') {
      const peg = level.pegs[index]!;
      const at = v3(peg.x, peg.y, peg.z);
      const { ahead, right } = this.toward(p, at);
      const shake = Math.sin(time * 13) * 0.03;
      const hand = (s: number): Grip => ({ at: at.clone().addScaledVector(right, s * 0.2).addScaledVector(UP, s * shake - 0.1), palm: right.clone().multiplyScalar(-s), along: ahead });
      return { move: 'brace', part: time * 1.3, at, stand: 0.44, hands: [hand(1), hand(-1)] };
    }
    if (kind === 'blaze') return this.beatOut(p, sub.fires.find((o) => o.id === index));
    if (level.kind === 'sub') {
      if (kind === 'main') {
        // Both hands on the bar, coming up with it.
        const at = mainGrip(level, p.work * 0.9);
        const { right } = this.toward(p, v3(level.board.main.x, at.y, at.z));
        return { move: 'brace', part: p.work * 2, at: v3(level.board.main.x, at.y, at.z), stand: 0.62, hands: this.both(at, right, 0.085) };
      }
      // Whatever is on top of the heap.
      if (kind === 'wreck') return this.nail(p, v3(level.pen.x0 + 0.12, level.pen.y1 + 0.1, THREE.MathUtils.clamp(p.z, level.pen.z0 + 0.2, level.pen.z1 - 0.2)), -Math.PI / 2);
      if (kind === 'strip') {
        // Both hands in it up to the wrist, and pulling.
        const { x, y, z, yaw } = level.junctions[index]!;
        const out = v3(Math.sin(yaw), 0, Math.cos(yaw));
        const at = v3(x, y - 0.05, z).addScaledVector(out, 0.08 + p.work * 0.16 + Math.sin(time * 14) * 0.012);
        return { move: 'brace', part: p.work * 3, at, stand: 0.44, hands: this.both(at, UP.clone().cross(out), 0.08) };
      }
      if (kind === 'box') {
        const { x, y, z, yaw } = level.junctions[index]!;
        return this.nail(p, v3(x + Math.sin(yaw) * 0.06, y, z + Math.cos(yaw) * 0.06), yaw);
      }
      if (kind === 'engine') {
        const { x, y, z } = level.flywheel;
        const hub = v3(x - 0.04, y - 0.14, z);
        const heave = -p.work * 3.4;
        // Facing aft, its right is to port.
        return { move: 'brace', part: p.work * 3, at: hub, stand: 0.46, hands: [rim(hub, 0.5, -0.7 + regrip(heave, 1.0), -1), rim(hub, 0.5, 0.7 - regrip(heave, 1.0, 0.5), -1)] };
      }
      if (kind === 'fire') {
        const { x, y, z } = level.firebox;
        return { move: 'shovel', part: p.work, at: v3(x, y, z), stand: 0.78, hands: none };
      }
      if (kind === 'slam') {
        const at = slamGrip(level, p.work);
        const { right } = this.toward(p, v3(level.slam.x, at.y, at.z));
        return { move: 'brace', part: p.work * 2, at: v3(level.slam.x, at.y, at.z), stand: 0.62, hands: this.both(at, right, 0.05) };
      }
      if (kind === 'dump') {
        const { x, y, z } = level.dump;
        const knob = v3(x - 0.05 - Math.sin(0.25) * 0.2, y - 0.16 + Math.cos(0.25) * 0.2, z);
        return { move: 'brace', part: time * 2, at: knob, stand: 0.4, hands: this.stacked(knob, UP, this.toward(p, knob).right, 0.12) };
      }
      return { move: 'station', hands: none };
    }
    if (kind === 'cover') {
      const c = level.covers[index]!;
      const open = sub.open[level.hatches.length + index] !== false;
      // Thrown back, it lies on the far side of its hinge.
      const [x0, x1] = open ? [c.x1, 2 * c.x1 - c.x0] : [c.x0, c.x1];
      const inset = 0.08;
      const at = v3(THREE.MathUtils.clamp(p.x, x0 + inset, x1 - inset), c.y1 + 0.04, THREE.MathUtils.clamp(p.z, c.z0 + inset, c.z1 - inset));
      return { move: 'stoop', at, stand: 0.44, hands: this.press(at, this.toward(p, at), 0.16, DOWN) };
    }
    if (kind === 'bell') {
      const at = v3(level.bell.x, level.bell.y - 0.16 + Math.sin(time * 11) * 0.07, level.bell.z);
      const { right } = this.toward(p, at);
      return { move: 'brace', part: (time * 11) / TURN, at, stand: 0.36, hands: this.stacked(at, UP, right, 0.09) };
    }
    if (level.kind === 'plane') {
      const { stern, motors } = level;
      if (kind === 'line') {
        const at = v3(stern.x + 0.3, stern.y - 0.2, 0);
        return { move: 'haul', part: time * 1.1, at, stand: 0.5, hands: this.pull(at, v3(1, 0.1, 0), 0.34, time * 1.1, this.toward(p, at).right) };
      }
      const hook = level.hooks[index];
      if (kind === 'bomb' && hook) {
        const rack = sub.plane?.racks[index];
        const at = v3(hook.x, hook.y, hook.z);
        const { ahead, right } = this.toward(p, at);
        // A boot to one that has caught, turns of a key for a fuse, and hand over hand on the chain for the rest.
        if (rack?.jam) return { move: 'haul', part: time * 1.6, at, stand: 0.42, hands: this.press(at.clone().addScaledVector(UP, Math.sin(time * 10) * 0.08), { ahead, right }, 0.16) };
        if (rack && rack.wound >= 1) return { move: 'station', part: time * 1.2, at, stand: 0.42, hands: this.press(at.clone().addScaledVector(right, Math.sin(time * 5) * 0.05), { ahead, right }, 0.1) };
        const chain = v3(at.x, at.y + 0.3, at.z);
        return { move: 'haul', part: time * 1.1, at: chain, stand: 0.42, hands: this.pull(chain, DOWN, 0.34, time * 1.1, right) };
      }
      if (kind !== 'motor') return kind === 'hold' ? this.hang(p) : { move: 'station', hands: none };
      const m = motors[index]!;
      const at = v3(m.x - 0.06, m.y, m.z);
      if (sub.plane?.engines[index]?.blaze) return this.beatOut(p, at);
      // Both hands on its damper, up and down.
      const { ahead, right } = this.toward(p, at);
      return { move: 'station', part: time * 1.6, at, stand: 0.45, hands: this.press(at.clone().addScaledVector(UP, Math.sin(time * 6) * 0.06), { ahead, right }, 0.13) };
    }
    if (kind === 'line') {
      const l = level.lines[index]!;
      const at = v3(l.x, RAIL + 0.03, l.z);
      const { ahead, right } = this.toward(p, at);
      const part = time * 1.1;
      return { move: 'haul', part, at, stand: 0.52, hands: this.pull(at, ahead.clone().negate().addScaledVector(UP, 0.12), 0.34, part, right) };
    }
    if (kind === 'hold') return this.hang(p);
    if (!ship) return { move: 'station', hands: none };
    if (kind === 'anchor') {
      const { x, y, z } = level.windlass;
      const turned = ship.anchor.is === 'down' ? -ship.anchor.cable / 0.25 : p.work * 0.5;
      const end = Math.sign(p.z - z) || 1;
      // Whichever end of a bar is up and on this side of the barrel.
      const wanted = p.x > x ? 0.55 : Math.PI - 0.55;
      const bar = (end > 0 ? 1.87 : 0.3) + turned;
      const angle = bar + Math.round((wanted - bar) / Math.PI) * Math.PI;
      const out = v3(Math.cos(angle), Math.sin(angle), 0);
      const hub = v3(x, y, z + end * 0.44);
      const at = v3(x + Math.sign(p.x - x) * 0.4, y, hub.z);
      return { move: 'brace', part: -turned, at, stand: 0.42, hands: this.both(hub.clone().addScaledVector(out, 0.58), out, -0.07, DOWN) };
    }
    if (kind === 'gun') return this.serve(p, index);
    if (kind === 'bowgun') return this.bow(p);
    return { move: 'station', hands: none };
  }

  /** A sack up over the head, then down flat on a fire with both arms. */
  private beatOut(p: Player, f: { x: number; y: number; z: number } | undefined): Act {
    if (!f) return { move: 'station', hands: [undefined, undefined] };
    const at = v3(f.x, f.y, f.z);
    const { ahead, right } = this.toward(p, at);
    const u = beating(this.time, p.id);
    const high = u < BEATS.lands ? THREE.MathUtils.smoothstep(u, 0.02, 0.36) * (1 - THREE.MathUtils.smoothstep(u, 0.44, BEATS.lands)) : 0;
    // There is no room to swing it over one's head in a crawlway.
    const grip = v3(p.x, p.y, p.z).addScaledVector(ahead, 0.4 - high * 0.14).addScaledVector(UP, 0.42 + high * (p.crouched ? 0.25 : 0.72));
    const hand = (s: number): Grip => ({ at: grip.clone().addScaledVector(right, s * 0.16), bar: right, palm: ahead.clone().multiplyScalar(1 - high).addScaledVector(DOWN, 0.4) });
    return { move: 'brace', part: u, at, stand: 0.75, hands: [hand(1), hand(-1)] };
  }

  /** Both hands on one short handle, side by side along it. */
  private both(at: V3, bar: V3, gap: number, palm = DOWN): Grips {
    const hand = (s: number): Grip => ({ at: at.clone().addScaledVector(bar, s * gap), bar, palm });
    return [hand(1), hand(-1)];
  }

  /** A plank held flat with one hand, and the hammer brought down on it with the other. */
  private nail(p: Player, at: V3, yaw: number): Act {
    const n = outOf({ yaw });
    const out = v3(n.x, 0, n.z);
    const right = UP.clone().cross(out);
    // As the movement times it: up and back for half of it, then down hard.
    const u = (time01(this.time, p.id) + 1) % 1;
    const struck = u < 0.1 ? 1 : u < 0.52 ? 1 - THREE.MathUtils.smoothstep(u, 0.1, 0.4) : THREE.MathUtils.smoothstep(u, 0.62, 0.8);
    const head: Grip = { at: at.clone().addScaledVector(out, 0.09).addScaledVector(UP, -0.24), bar: UP, palm: right.clone().negate(), hold: struck ** 2, loose: true };
    const flat: Grip = { at: at.clone().addScaledVector(right, -0.24).addScaledVector(out, 0.05).addScaledVector(UP, -0.03), palm: out.clone().negate(), along: v3(0, 0.8, 0).addScaledVector(right, 0.5) };
    return { move: 'hammer', part: u, at, stand: 0.5, hands: [head, flat] };
  }

  /** Both arms round a tick, and heave. */
  /** At a street lantern or a valve: both hands on the wheel, hauling it round, or up at the lamp. */
  private labour(p: Player, index: number): Act {
    const chore = CHORES[index]!;
    const on = toLocal(this.sub.craft, chore);
    const at = v3(on.x, on.y, on.z);
    const { ahead, right } = this.toward(p, at);
    if (chore.kind === 'lantern') return { move: 'station', part: this.time * 1.1, at, stand: 0.8, hands: this.press(at.clone().addScaledVector(ahead, -0.18).setY(at.y + Math.sin(this.time * 5) * 0.03), { ahead, right }, 0.16) };
    const turn = this.sub.trip.chores[index]! * Math.PI * 7;
    const hand = (s: number): Grip => {
      // Each hand rides the rim a little way, and goes back for more.
      const a = s * 1.25 + ((((turn * 1.4 + (s > 0 ? 0 : 0.5)) % 1) + 1) % 1 - 0.5) * 0.7;
      const out = ahead.clone().multiplyScalar(-Math.cos(a)).addScaledVector(right, Math.sin(a));
      return { at: at.clone().addScaledVector(out, 0.42).setY(at.y + 0.15), palm: v3(0, -1, 0), along: out.clone().negate() };
    };
    return { move: 'station', part: this.time * 1.75, at, stand: 0.8, hands: [hand(1), hand(-1)] };
  }

  private pry(id: number): Act {
    const t = this.sub.ticks.find((k) => k.id === id);
    if (!t) return { move: 'station', hands: [undefined, undefined] };
    const { out } = SPOTS[t.spot]!;
    const away = v3(out.x, out.y, out.z);
    const on = tickAt(t);
    const side = away.clone().cross(UP).normalize();
    const at = v3(on.x, on.y, on.z).addScaledVector(away, 0.05 + Math.sin(this.time * 5.5) * 0.06);
    const hand = (s: number): Grip => ({ at: at.clone().addScaledVector(side, s * (0.3 + t.fat * 0.15)), palm: side.clone().multiplyScalar(-s), along: away.clone().negate() });
    return { move: 'station', part: this.time * 1.75, at, stand: 0.75, hands: [hand(-1), hand(1)] };
  }

  /** Shoving rags in with one fist after the other. `part` counts the shoves. */
  private stuff(p: Player, at: V3): Act {
    const { ahead, right } = this.toward(p, at);
    const part = this.time * 3.1 + p.id * 0.37;
    const hand = (s: number): Grip => {
      const u = part / 2 + (s > 0 ? 0 : 0.5);
      const back = Math.sin((u - Math.floor(u)) * Math.PI) ** 2;
      return { at: at.clone().addScaledVector(ahead, -0.07 - back * 0.26).addScaledVector(right, s * (0.12 + back * 0.08)).addScaledVector(UP, -0.05 - back * 0.1), palm: ahead, along: UP };
    };
    return { move: 'station', part, at, stand: 0.52, hands: [hand(1), hand(-1)] };
  }

  private wind(p: Player): Act {
    const { level } = this;
    if (level.kind === 'plane') return { move: 'station', hands: [undefined, undefined] };
    const { x, y, z } = level.winch;
    const turned = this.sub.trip.wound * TURN;
    const here = v3(p.x, p.y, p.z);
    let [peg, bar, high] = [v3(0, 0, 0), v3(0, 0, 1), 0];
    if (this.level.kind === 'sub') {
      const end = Math.sign(p.z - z) || 1;
      const a = turned + (end > 0 ? 0 : Math.PI / 2);
      peg = v3(x + Math.cos(a) * 0.29, 0.52 + Math.sin(a) * 0.29, z + end * 0.46);
      high = Math.PI / 2 - a;
    } else {
      const end = Math.sign(p.x - x) || 1;
      peg = v3(x + end * 0.48, y + end * 0.31 * Math.cos(turned), z + end * 0.31 * Math.sin(turned));
      bar = v3(1, 0, 0);
      high = turned + (end > 0 ? 0 : Math.PI);
    }
    const at = v3(bar.x ? peg.x : x, y, bar.z ? peg.z : z);
    // Near enough to it, but never in the way of its handle.
    return { move: 'crank', part: high / TURN, at, stand: here.distanceTo(at) < 0.3 ? 0.4 : 0.5, hands: this.both(peg, bar, 0.05) };
  }

  /** Round the mast, or over the rail. */
  private hang(p: Player): Act {
    if (this.level.kind !== 'ship') return { move: 'cling', hands: [undefined, undefined] };
    const { mast, hull } = this.level;
    const trunk = v3(mast.x, p.y + 0.72, mast.z);
    if (Math.hypot(p.x - mast.x, p.z - mast.z) < TUNING.race.grasp + 0.3 && p.y < mast.top - 0.2) {
      const { ahead, right } = this.toward(p, trunk);
      const hand = (s: number): Grip => ({ at: trunk.clone().addScaledVector(right, s * 0.15).addScaledVector(ahead, 0.1).addScaledVector(UP, s * 0.06), palm: right.clone().multiplyScalar(-s).sub(ahead), along: ahead.clone().addScaledVector(right, -s * 0.8) });
      return { move: 'cling', at: trunk, stand: 0.32, hands: [hand(1), hand(-1)] };
    }
    if (p.y > mast.top - 0.2) return { move: 'cling', hands: [undefined, undefined] };
    const side = Math.sign(p.z) || 1;
    const deck = this.level.rooms.at(-1)!.floor;
    const high = p.y + RAIL - deck + 0.02;
    const at = v3(p.x, high, side * (hull.halfAt(p.x, RAIL) - 0.02));
    const { right } = this.toward(p, at);
    const hand = (s: number): Grip => ({ at: at.clone().addScaledVector(right, s * 0.24), bar: right, palm: DOWN });
    return { move: 'cling', at, stand: 0.3, hands: [hand(1), hand(-1)] };
  }

  private serve(p: Player, index: number): Act {
    const g = this.sub.ship!.guns[index]!;
    const { x, z } = (this.level as Extract<Level, { kind: 'ship' }>).cannons[index]!;
    const side = Math.sign(z);
    const deck = this.level.posts.find((q) => q.gun === index)!.y;
    const job = gunJob(g);
    if (job === 'haul') {
      // The tackle beside the carriage, hauled inboard.
      const near = Math.sign(p.x - x) || 1;
      const at = v3(x + near * 0.4, deck + 0.5, z - side * 0.2);
      const part = g.work * 4;
      const { ahead, right } = this.toward(p, at);
      return { move: 'haul', part, at, stand: 0.5, hands: this.pull(at, ahead.clone().negate().addScaledVector(UP, 0.35), 0.34, part, right) };
    }
    // On the shaft of whatever is going down the barrel.
    const root = z - side * 0.1 + side * (0.35 - Math.abs(Math.sin(g.work * 9)) * 0.75);
    const middle = z - side * 0.1 - side * 0.02;
    const on = THREE.MathUtils.clamp((p.z - middle) * side, 0.35, 1.3);
    const at = v3(x, deck + TUNING.guns.barrel, root + side * on);
    const bar = v3(0, 0, side);
    const stand = v3(x, deck + TUNING.guns.barrel, middle + side * on);
    const { right } = this.toward(p, stand);
    const lead = Math.sign(right.dot(bar)) || 1;
    return { move: 'brace', part: g.work * 2.86, at: stand, stand: 0.4, hands: this.both(at, bar, 0.13 * lead) };
  }

  private bow(p: Player): Act {
    const { bowgun } = this.level as Extract<Level, { kind: 'ship' }>;
    const ship = this.sub.ship!;
    const { bow, tow } = ship;
    const way = alongBow(bow.aim, bow.lift);
    const gun = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(-Math.asin(way.y), Math.atan2(way.x, way.z), 0, 'YXZ')).setPosition(bowgun.x, bowgun.y, bowgun.z);
    if (bowJob(ship) === 'tie') {
      const at = v3(0, -0.1, 0).applyMatrix4(gun);
      const wring = Math.sin(this.time * 8) * 0.05;
      const { ahead, right } = this.toward(p, at);
      const hand = (s: number): Grip => ({ at: at.clone().addScaledVector(right, s * 0.17).addScaledVector(UP, s * wring), palm: right.clone().multiplyScalar(-s), along: ahead });
      return { move: 'brace', part: this.time, at, stand: 0.44, hands: [hand(1), hand(-1)] };
    }
    const turned = -(tow ? tow.long * 2.2 : bow.work * 26);
    const peg = v3(-0.29, 0.21 * Math.cos(turned), -0.25 + 0.21 * Math.sin(turned)).applyMatrix4(gun);
    const at = v3(-0.29, 0, -0.25).applyMatrix4(gun);
    return { move: 'crank', part: turned / TURN, at, stand: 0.42, hands: this.both(peg, v3(1, 0, 0).transformDirection(gun), 0.045) };
  }
}

/** Every goblin hammers to its own beat. */
const time01 = (time: number, id: number) => {
  const u = (time + id * 7.31) / 0.75;
  return u - Math.floor(u);
};
