/** Bots who stop at the wreck on the way home: anchor, dive, haul, and leave when they said they would, or do not. */
import { GATES } from '../sim/course.ts';
import { toLocal, toWorld, WAIST } from '../sim/diving.ts';
import { BUTTON, STEP } from '../sim/movement.ts';
import { LOOT } from '../sim/salvage.ts';
import { canAnchor } from '../sim/race.ts';
import { WRECK } from '../sim/shallows.ts';
import { DECKS, HAWSE, LADDER, SHIP } from '../sim/ship.ts';
import type { Player, World } from '../sim/world.ts';
import { facing, type Keys, type Spot } from './paths.ts';
import { type Job, Sailors } from './sailors.ts';

const KINDS = LOOT.race;
const WINDLASS: Job = { key: 'windlass', at: { x: 7.35, y: DECKS.top, z: 0 }, look: SHIP.windlass };
const WINCH: Job = { key: 'winch', at: { x: 5.2, y: DECKS.top, z: 1.35 }, look: SHIP.winch };
const SIDE: Spot = { x: LADDER.x, y: DECKS.top, z: LADDER.z + 0.6 };
/** Upwind of the wreck, so that she comes to lie over it. */
const DROP = { x: WRECK.x + Math.cos(-0.14) * 24, z: WRECK.z + Math.sin(-0.14) * 24 };
/** Between the ship's keel and the tops of the ribs. */
const CRUISE = -6.4;

export class Wreckers extends Sailors {
  /** Seconds they mean to spend at anchor. */
  private readonly stay: number;
  private dropped = 0;
  private near = Infinity;
  private done = false;
  private recalled = false;
  /** Seconds she truly lay there. */
  lay = 0;

  constructor(size: number | World, seed: number, stay: number) {
    super(size, 'hands', seed, null, true);
    this.stay = stay;
    // For a bot that comes late, it has been done.
    if (this.mixed && this.world.voyage.is.stowed.length && this.world.racing.is.anchor.is !== 'down') this.dropped = 1;
  }

  private get stage(): 'sail' | 'stop' | 'dive' | 'leave' {
    const { is } = this.world.racing;
    if (is.anchor.is === 'down') {
      this.dropped ||= this.world.tick;
      // People at the windlass have had enough of it.
      if (this.attended('anchor') && (this.world.tick - this.dropped) * STEP > 10) this.recalled = true;
      const late = this.recalled || (this.world.tick - this.dropped) * STEP > this.stay || !this.world.voyage.is.pieces.some((p) => p.at === 'sea');
      return late ? 'leave' : 'dive';
    }
    if (this.dropped && !this.done) {
      this.done = true;
      this.lay = (this.world.tick - this.dropped) * STEP;
    }
    // Whoever has the wheel may sail past it, and one bot cannot steer and drop the anchor too.
    if (this.mixed && (is.anchor.is === 'gone' || is.passed > GATES.length + 1 || (this.mine.length < 2 && !this.manned(0)))) return 'sail';
    return this.dropped || is.passed <= GATES.length ? 'sail' : 'stop';
  }

  private crewed(): Player[] {
    return this.mine;
  }

  /** Who dives: one of two or three, two of four. They stay divers until the anchor is up. */
  private diver(p: Player): boolean {
    const { stage } = this;
    if (p.dead || p.adrift || p.climbing) return false;
    if (p.out) return true;
    // Somebody has to stay, and there are only two suits.
    const dressed = this.people.filter((q) => q.suit >= 0).length;
    if (dressed > 1 || (dressed && this.mine.length < 2)) return false;
    // With any sail set she goes round and round her anchor, and nobody could get back aboard.
    if (stage !== 'dive' || this.world.racing.is.sail > 0.05) return false;
    // She is worth more than anything down there, and a dive takes a minute to be worth it.
    if (this.world.volumes.reduce((a, b) => a + b, 0) > 25 || this.world.leaks.length > 2 || (this.world.tick - this.dropped) * STEP > this.stay - 60) return false;
    const able = this.crewed().filter((q) => !q.dead && !q.adrift && !q.climbing);
    return able.slice(-(able.length > 3 ? 2 : 1)).includes(p) && able.length + this.people.length > 1;
  }

  protected override away(p: Player): boolean {
    return this.diver(p);
  }

  protected override sailing(free: Set<Player>, give: (job: Job, who?: Player) => void): void {
    const { stage } = this;
    const { is } = this.world.racing;
    if (stage === 'stop' && Math.hypot(DROP.x - is.x, DROP.z - is.z) < 60) give(WINDLASS);
    if (stage === 'dive' || stage === 'leave') {
      if (this.world.voyage.is.rope.piece >= 0 && this.world.leaks.length < 2) give(WINCH);
      if (stage === 'leave' && ![...this.world.players.values()].some((p) => p.out && !p.dead)) for (let i = this.world.leaks.length; i < 3; i += 2) give(WINDLASS);
      // With nobody else to spare, the leaks come before the wheel.
      if (free.size > 1) super.sailing(free, give);
      return;
    }
    super.sailing(free, give);
  }

  protected override next(): Spot {
    if (this.stage === 'stop') return { ...DROP, y: 0 };
    return super.next();
  }

  protected override off(): number {
    const { is } = this.world.racing;
    if (is.anchor.is !== 'down') return super.off();
    // Hold her nose to the cable.
    const to = Math.atan2(is.anchor.z - is.z, is.anchor.x - is.x) - is.heading;
    return Math.atan2(Math.sin(to), Math.cos(to));
  }

  protected override wants(): { set: number; swing: number } {
    const { is } = this.world.racing;
    const { stage } = this;
    const wants = super.wants();
    if (stage === 'dive' || (stage === 'leave' && is.anchor.cable > 5)) return { set: is.sail > 0.03 ? -1 : 0, swing: 0 };
    if (stage === 'stop' && Math.hypot(DROP.x - is.x, DROP.z - is.z) < 38) return { ...wants, set: Math.min(wants.set, 0.18 - is.sail) };
    // Holes come before haste.
    return this.world.leaks.length > 2 ? { set: Math.min(0, wants.set), swing: 0 } : wants;
  }

  protected override act(p: Player): Keys {
    const { is } = this.world.racing;
    if (this.diver(p) && p.post < 0) return this.dive(p);
    const keys = super.act(p);
    if (this.jobs.get(p.id)?.key !== 'windlass' || this.stage !== 'stop') return keys;
    // Not until she is where she should be, or has begun to pass it.
    const far = Math.hypot(DROP.x - is.x - Math.cos(is.heading) * HAWSE, DROP.z - is.z - Math.sin(is.heading) * HAWSE);
    const there = far < 7 || (far < 30 && far > this.near + 0.5);
    this.near = Math.min(this.near, far);
    return there && canAnchor(is) ? keys : { ...keys, buttons: keys.buttons & ~BUTTON.use };
  }

  private dive(p: Player): Keys {
    const { world } = this;
    const { voyage: { is: { pieces, rope } } } = world;
    const tap = world.tick % 6 < 3 ? BUTTON.use : 0;
    const suits = world.suits;
    if (!p.out) {
      const bucket = world.loose.some((l) => l.by === p.id);
      if (bucket) return { buttons: tap, yaw: p.yaw, pitch: -0.5 };
      // A suit runs low: hang it up, and wait for it to fill.
      const spent = p.suit >= 0 && suits[p.suit]! < 0.75;
      if (p.suit < 0 || spent) {
        const peg = spent ? p.suit : [0, 1].find((i) => ![...this.world.players.values()].some((q) => q !== p && (q.suit === i || (this.plays(q) && this.diver(q) && q.suit < 0 && q.id < p.id && i === 0))))!;
        const at = SHIP.pegs[peg ?? 0]!;
        const by = { x: at.x + 0.75, y: DECKS.top, z: at.z };
        if (!this.paths.arrived(p, by, 0.4)) return this.paths.toward(p, by, world.flooding());
        return facing(p, at, spent || suits[peg ?? 0]! > 0.95 ? BUTTON.use * Number(p.task === 'station' || tap > 0) : 0);
      }
      if (this.danger() && p.x < -5) return { buttons: 0, yaw: p.yaw, pitch: 0 };
      if (!this.paths.arrived(p, SIDE, 0.4)) return this.paths.toward(p, SIDE, world.flooding());
      return facing(p, SHIP.side, tap);
    }
    const { pose, sea } = world;
    const foot = toWorld(pose, { ...sea.mouth, y: sea.mouth.y - 0.9 });
    const mine = pieces.findIndex((q) => q.by.includes(p.id));
    const roped = rope.by === p.id;
    const middle = { x: p.x, y: p.y + WAIST, z: p.z };
    const flat = (at: Spot) => Math.hypot(at.x - p.x, at.z - p.z);
    const away = (at: Spot) => Math.hypot(flat(at), at.y - middle.y);
    /** Over the top of everything, and down on it from above. */
    const swim = (at: Spot, press = 0): Keys => {
      const goal = flat(at) > 2.2 ? { ...at, y: CRUISE } : at;
      const steep = goal !== at && Math.abs(middle.y - CRUISE) > 2.5 ? { x: p.x, y: CRUISE, z: p.z } : goal;
      return facing({ ...p, y: middle.y - 1 }, steep, press | (away(steep) > 0.5 ? BUTTON.forward : 0));
    };
    const home = (press: boolean) => {
      const local = toLocal(pose, middle);
      const near = Math.hypot(local.x - sea.mouth.x, local.y - sea.mouth.y, local.z - sea.mouth.z) < 1.7;
      return swim(foot, near && press ? BUTTON.use * Number(p.task === 'station' || tap > 0) : 0);
    };
    if (mine >= 0) return home(true);
    if (this.stage === 'leave' || suits[p.suit]! < 0.3) return roped ? { buttons: tap, yaw: p.yaw, pitch: 0 } : home(true);
    const left = pieces.map((q, i) => ({ q, i, heavy: !!KINDS[i]!.heavy, worth: KINDS[i]!.worth })).filter(({ q, i }) => q.at === 'sea' && !q.by.length && rope.piece !== i);
    const dear = (a: { worth: number }, b: { worth: number }) => b.worth - a.worth;
    const heavy = left.filter((l) => l.heavy).sort(dear)[0];
    if (heavy && rope.piece < 0 && (roped || !rope.by)) {
      if (!roped) return swim(rope, away(rope) < 1.7 ? tap : 0);
      return swim(heavy.q, away(heavy.q) < 1.7 ? tap : 0);
    }
    const light = left.filter((l) => !l.heavy).sort(dear)[this.crewed().filter((q) => q.out && q.id < p.id && !pieces.some((k) => k.by.includes(q.id)) && rope.by !== q.id).length];
    if (light) return swim(light.q, away(light.q) < 1.7 ? tap : 0);
    return home(false);
  }
}
