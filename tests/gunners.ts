/** Simulated goblins who, whenever they have a hand to spare, put it to a gun. One of three or four does; two have enough to do. */
import assert from 'node:assert/strict';
import test from 'node:test';
import { alongBow, alongGun, bowJob, gunJob, liftFor, tipped } from '../src/sim/gunnery.ts';
import { BUTTON, STEP } from '../src/sim/movement.ts';
import { ROCKS } from '../src/sim/course.ts';
import { DECKS, SHIP } from '../src/sim/ship.ts';
import type { Player } from '../src/sim/world.ts';
import { progress } from '../src/sim/pilot.ts';
import { TUNING } from '../src/tuning.ts';
import { facing, type Keys, type Spot } from '../src/bots/paths.ts';
import { Wreckers } from '../src/bots/wreckers.ts';

const store = (of: string) => SHIP.stores.find((s) => s.of === of)!;
const POWDER = { at: { x: -6.95, y: DECKS.gun, z: 0.3 }, look: store('charge') };
const BALL = { at: { x: 4.3, y: DECKS.low, z: 0 }, look: store('ball') };
const MATCH = { at: { x: -1.5, y: DECKS.gun, z: -0.9 }, look: store('match') };
const RACK = { at: { x: 8.5, y: DECKS.gun, z: -0.9 }, look: store('harpoon') };
const BOW = { at: { x: 8.65, y: DECKS.top, z: 0 }, look: SHIP.bowgun };

export class Gunners extends Wreckers {
  private readonly arm: 'cannon' | 'harpoon';
  private waited = 0;
  /** How far the ship has to turn to bring a gun to bear on them, with somebody standing by it. */
  private turn = 0;
  /** Balls and harpoons let off, and those that hit. */
  fired = 0;
  hits = 0;
  hurt = 0;
  private seen = 0;

  constructor(size: number, seed: number, stay: number, arm: 'cannon' | 'harpoon') {
    super(size, seed, stay);
    this.arm = arm;
  }

  /** The second of them, while nothing worse is going on. */
  private gunner(p: Player): boolean {
    const { world } = this;
    const { is } = world.racing;
    const g = is.gnomes;
    if (world.players.size < 3 || p !== [...world.players.values()][1] || p.dead || p.adrift || p.climbing || p.out || p.suit >= 0) return false;
    // Whoever opened a port shuts it, whatever else is going on.
    if (is.guns.some((q) => q.port)) return true;
    if (!g || g.home || is.anchor.is === 'down' || is.torn || world.leaks.length > 1 || world.volumes[0]! + world.volumes[1]! > 7) return false;
    // There is no sense in picking a fight with somebody already beaten.
    return (is.storm < 0.75 || this.arm === 'harpoon') && progress(is) - progress(g) < 60 && Math.hypot(g.x - is.x, g.z - is.z) < 130;
  }

  protected override away(p: Player): boolean {
    return super.away(p) || this.gunner(p);
  }

  protected override act(p: Player): Keys {
    this.score();
    if (!this.gunner(p)) return super.act(p);
    const { post } = p;
    if (post >= 0 && SHIP.posts[post]!.gun === undefined) return { buttons: this.world.tick % 6 < 3 ? BUTTON.use : 0, yaw: p.yaw, pitch: 0 };
    return this.arm === 'cannon' ? this.cannon(p) : this.harpoon(p);
  }

  /** Out of her way for a broadside, if there is water to do it in. */
  protected override off(): number {
    const { is } = this.world.racing;
    if (!this.turn || !this.gunner([...this.world.players.values()][1]!) || is.rogue || ROCKS.some((r) => Math.hypot(r.x - is.x, r.z - is.z) < 45 + r.r)) return super.off();
    return this.turn;
  }

  private score(): void {
    for (const s of this.world.racing.is.shots) {
      if (s.id <= this.seen || !s.end) continue;
      this.seen = s.id;
      const hit = s.end.what === 'hull' || s.end.what === 'sail';
      if (s.by === 'us') [this.fired, this.hits] = [this.fired + 1, this.hits + Number(hit)];
      else this.hurt += Number(hit);
    }
  }

  private go(p: Player, { at, look }: { at: Spot; look: Spot }, buttons: number): Keys {
    if (!this.paths.arrived(p, at, 0.4)) return this.paths.toward(p, at, this.world.flooding());
    return facing(p, look, buttons);
  }

  /** Where a gun should point to hit them: how far off that it is now, along her and up. */
  private laid(from: { x: number; y: number; z: number }, way: { x: number; y: number; z: number }, speed: number): { side: number; up: number; far: number } {
    const { is } = this.world.racing;
    const g = is.gnomes!;
    const [dx, dz] = [g.x - is.x, g.z - is.z];
    const far = Math.hypot(dx, dz);
    const t = far / speed + 0.8;
    const vx = Math.cos(g.heading) * g.speed - Math.cos(is.heading) * is.speed;
    const vz = Math.sin(g.heading) * g.speed - Math.sin(is.heading) * is.speed;
    const to = { x: dx + vx * t, z: dz + vz * t };
    const points = tipped(is, way);
    const off = Math.atan2(to.z, to.x) - Math.atan2(points.z, points.x);
    return { side: Math.atan2(Math.sin(off), Math.cos(off)), up: (liftFor(Math.hypot(to.x, to.z) - 3, 0.6 - from.y, speed) ?? 0.4) - Math.asin(points.y), far };
  }

  private cannon(p: Player): Keys {
    const { world } = this;
    const { is } = world.racing;
    const tap = world.tick % 6 < 3 ? BUTTON.use : 0;
    const hold = p.task ? BUTTON.use : tap;
    const g = is.gnomes!;
    const across = (g.z - is.z) * Math.cos(is.heading) - (g.x - is.x) * Math.sin(is.heading);
    const i = across < 0 ? 0 : 1;
    const own = is.guns[i]!;
    const { x, z } = SHIP.cannons[i]!;
    const side = Math.sign(z);
    const gun = { at: { x, y: DECKS.gun, z: side * 1.45 }, look: { x, y: 0.92, z: side * 1.95 } };
    const item = world.loose.find((l) => l.by === p.id);
    const down: Keys = { buttons: tap, yaw: p.yaw, pitch: -0.5 };
    const off = this.laid({ x, y: 0.4, z }, alongGun(side, own.aim, own.lift), TUNING.guns.speed);
    // Pointed as nearly at them as it will go. The wheel does the rest.
    const most = TUNING.guns.wide - 0.06;
    const need = Math.max(-most, Math.min(most, own.aim - side * off.side)) - own.aim;
    if (p.post >= 0) {
      if (SHIP.posts[p.post]!.gun !== i || (Math.abs(need) < 0.03 && Math.abs(off.up) < 0.03)) return { ...down, pitch: 0 };
      return { buttons: (need * side < -0.02 ? BUTTON.right : need * side > 0.02 ? BUTTON.left : 0) | (off.up > 0.02 ? BUTTON.forward : off.up < -0.02 ? BUTTON.back : 0), yaw: p.yaw, pitch: 0 };
    }
    if (item?.kind === 'match') {
      this.waited += STEP;
      this.turn = off.far < 75 && off.far > 28 && this.paths.arrived(p, gun.at, 1.2) ? off.side : 0;
      const good = off.far < 90 && Math.abs(off.side) < 6 / off.far && Math.abs(off.up) < 0.035;
      return this.waited > 25 ? down : this.go(p, gun, good ? tap : 0);
    }
    this.waited = this.turn = 0;
    if (item?.kind === 'charge') return own.step ? down : this.go(p, gun, tap);
    if (item?.kind === 'ball') return own.step !== 2 ? down : this.go(p, gun, tap);
    if (item) return down;
    const job = gunJob(own);
    if (own.fuse) return this.go(p, { at: { x: x + 1.6, y: DECKS.gun, z: 0 }, look: gun.look }, 0);
    // An open port is a hole in her side. It is shut again unless there is something to shoot at.
    const askew = off.far > 75 || !!g.home || is.anchor.is === 'down' || world.leaks.length > 1 || progress(is) - progress(g) > 60;
    const wet = is.guns.findIndex((q, k) => q.port && !q.fuse && (k !== i || askew || is.storm > 0.5));
    if (wet >= 0 && wet < 2 && !item) {
      const s = Math.sign(SHIP.cannons[wet]!.z);
      return this.go(p, { at: { x, y: DECKS.gun, z: s * 1.45 }, look: { x, y: 0.92, z: s * 1.95 } }, BUTTON.lamp);
    }
    if (job === 'haul' && (askew || is.storm > 0.5)) return this.go(p, gun, 0);
    if (job === 'aim') {
      return Math.abs(need) < 0.08 && Math.abs(off.up) < 0.06 ? this.go(p, MATCH, tap) : this.go(p, gun, tap);
    }
    if (job) return this.go(p, gun, hold);
    return this.go(p, own.step === 2 ? BALL : POWDER, tap);
  }

  private harpoon(p: Player): Keys {
    const { world } = this;
    const { is } = world.racing;
    const tap = world.tick % 6 < 3 ? BUTTON.use : 0;
    const item = world.loose.find((l) => l.by === p.id);
    const { bow } = is;
    const off = this.laid({ x: 0, y: 2.6, z: 0 }, alongBow(bow.aim, bow.lift), TUNING.towing.speed);
    if (this.danger()) return p.post >= 0 ? { buttons: tap, yaw: p.yaw, pitch: 0 } : super.act(p);
    if (p.post >= 0) {
      if (bow.step !== 3 || off.far > 88) return { buttons: tap, yaw: p.yaw, pitch: 0 };
      const good = off.far < 72 && Math.abs(off.side) < 3 / off.far && Math.abs(off.up) < 0.025;
      return { buttons: (good && world.tick % 6 < 3 ? BUTTON.throw : 0) | (off.side > 0.02 ? BUTTON.right : off.side < -0.02 ? BUTTON.left : 0) | (off.up > 0.02 ? BUTTON.forward : off.up < -0.02 ? BUTTON.back : 0), yaw: p.yaw, pitch: 0 };
    }
    if (item) return item.kind === 'harpoon' && !bow.step && !is.tow ? this.go(p, BOW, tap) : { buttons: tap, yaw: p.yaw, pitch: -0.5 };
    const job = bowJob(is);
    if (!job) return this.go(p, RACK, tap);
    return this.go(p, BOW, job === 'aim' && (off.far > 85 || Math.abs(off.side + bow.aim) > 1.1) ? 0 : p.task ? BUTTON.use : tap);
  }
}

/** A whole race under arms. Whoever wins it, the guns get used and both ships get somewhere. */
export function armedTests(arm: 'cannon' | 'harpoon', seed = 4): void {
  test(`four goblins with a ${arm} fight the gnomes all the way round, and neither ship is ever stuck`, () => {
    const crew = new Gunners(4, seed, 150, arm);
    const { world } = crew;
    const { is } = world.racing;
    // The harpoon gun only points ahead, so there they are.
    if (arm === 'harpoon') Object.assign(is.gnomes!, { x: is.x + Math.cos(is.heading) * 45, z: is.z + Math.sin(is.heading) * 45 });
    let still = { x: 0, z: 0, since: 0 };
    let caught = 0;
    for (let t = 0; t < 24 * 60 && !world.loss && !world.voyage.is.result; t += 5) {
      crew.play(5);
      const g = is.gnomes!;
      if (is.tow) caught += 5;
      if (g.anchor || g.home || g.doing === 'waiting' || Math.hypot(g.x - still.x, g.z - still.z) > 20) still = { x: g.x, z: g.z, since: t };
      else assert.ok(t - still.since < 75, `the gnomes are stuck at ${g.x.toFixed()}, ${g.z.toFixed()}`);
    }
    assert.ok(world.loss || world.voyage.is.result, `got as far as mark ${is.passed}`);
    assert.ok(crew.fired > 0 && crew.hits > 0, `${crew.hits} hits of ${crew.fired}`);
    assert.ok(is.gnomes!.provoked);
    if (arm === 'harpoon') assert.ok(caught > 5, `${caught} seconds roped together`);
  });
}
