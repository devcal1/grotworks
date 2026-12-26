/** Bots keeping the ship afloat through the same buttons as people. */
import { ROCKS } from '../sim/course.ts';
import { headFor, makeFor } from '../sim/pilot.ts';
import { bestBrace, gusting, windAt, windFrom } from '../sim/sails.ts';
import { BOTTOM, BULWARK, DECKS, graspable, GUNS, NEST, seaOn, SHEER, SHIP } from '../sim/ship.ts';
import { BUTTON, STEP } from '../sim/movement.ts';
import { type Player, World } from '../sim/world.ts';
import { TUNING } from '../tuning.ts';
import { seeded } from './crew.ts';
import { Company } from './company.ts';
import { CELL, facing, type Keys, Paths, type Spot } from './paths.ts';

const [clear, shut] = [-1, 2].map((ladder) => new Paths(SHIP, [DECKS.low, DECKS.gun, DECKS.top, DECKS.wheel, NEST], -11.5, 24, ladder)) as [Paths, Paths];
export interface Job { key: string; at: Spot; look: Spot; near?: number; /** One of her posts, to take hold of. */ post?: number }
const PUMP: Job = { key: 'pump', at: { x: -4.35, y: DECKS.low, z: 0 }, look: SHIP.pumps[0]! };
const [WHEEL, ROPES] = [0, 1, 2].map((post): Job => ({ key: `post ${post}`, at: SHIP.posts[post]!, look: SHIP.posts[post]!.at, post })) as [Job, Job, Job];
const SEW: Job = { key: 'sew', at: { x: 1.25, y: NEST, z: 0.3 }, look: { x: 1.9, y: NEST, z: 0 }, near: 0.6 };
const AFT = SHIP.covers[0]!;
const middle = (b: { x0: number; x1: number; y0: number; y1: number; z0: number; z1: number }) => ({ x: (b.x0 + b.x1) / 2, y: (b.y0 + b.y1) / 2, z: (b.z0 + b.z1) / 2 });

/**
 * `hands` mend, pump, bail and throw ropes. `menders` do all but bail. `pumpers` only ever pump.
 * On the course, `hands` also steer, tend the sail and meet great waves bow on; `reckless` ones do the same work,
 * but with everything set whatever it blows, and great waves met however they come.
 */
export class Sailors extends Company {
  readonly habit: 'hands' | 'menders' | 'pumpers' | 'idle' | 'reckless';
  /** Sailing the race, or lying at anchor? */
  readonly course: boolean;
  /** The way about, with the forward cover as it is now. */
  protected get paths(): Paths {
    return this.world.open[SHIP.hatches.length + 1] ? clear : shut;
  }
  protected readonly jobs = new Map<number, Job | null>();
  private readonly bailers = new Set<number>();
  private seq = 0;
  /** Times anyone was hauled back aboard, and the most water she held. */
  saved = 0;
  deepest = 0;
  overboard = 0;

  /** `size` goblins in a world of their own, or the bots in one that has people in it. */
  constructor(size: number | World, habit: Sailors['habit'], seed: number, storm: number | null = null, course = false) {
    super(typeof size === 'number' ? new World({ random: seeded(seed), luck: seeded(seed + 500), docked: true }) : size, typeof size !== 'number');
    this.habit = habit;
    this.course = course;
    this.storm = storm;
    if (typeof size !== 'number') return;
    this.world.choose('race');
    for (let i = 0; i < size; i++) Object.assign(this.world.addPlayer(), SHIP.spawns[i]);
    this.world.voyage.is.phase = 'dive';
    if (course) Object.assign(this.world.voyage.is, { job: 0 });
    else this.world.racing.hold();
  }

  private readonly storm: number | null;

  /** What each of them presses next. */
  think(): Map<number, { buttons: number; yaw: number; pitch: number }> {
    const { world } = this;
    this.watch();
    // At anchor the storm is on them in a few minutes. On the course it keeps its own time.
    const built = Math.max(0, Math.min(1, (world.tick * STEP - 60) / 240));
    if (!this.mixed) world.racing.weather = this.storm ?? (this.course ? null : built * built * (3 - 2 * built));
    if (this.habit !== 'idle' && world.tick % 20 === 0) this.share();
    return new Map(this.mine.map((p) => [p.id, this.act(p)]));
  }

  play(seconds: number): void {
    const { world } = this;
    for (let i = 0; i < seconds / STEP && !world.loss && !world.voyage.is.result; i++) {
      this.seq++;
      const adrift = [...world.players.values()].filter((p) => p.adrift);
      for (const [id, act] of this.think()) world.queueInput(id, { seq: this.seq, ...act });
      world.step();
      this.saved += adrift.filter((p) => !p.adrift && !p.dead).length;
      this.overboard += [...world.players.values()].filter((p) => p.adrift && !adrift.includes(p)).length;
      this.deepest = Math.max(this.deepest, world.volumes.reduce((a, b) => a + b, 0));
    }
  }

  /** Is this one busy with something of its own? */
  protected away(_: Player): boolean {
    return false;
  }

  private share(): void {
    const { world } = this;
    const free = new Set(this.mine.filter((p) => !p.dead && !p.adrift && !p.climbing && !this.away(p)));
    const taken = this.engaged();
    const give = (job: Job, who?: Player) => {
      // Whatever people have taken on is left to them.
      if (taken.has(job.key) || (job.post !== undefined && this.manned(job.post)) || (job === ROPES && this.manned(ROPES.post! + 1))) return;
      const far = (p: Player) => {
        const steps = this.paths.steps(p, job.at);
        return steps < 0 ? Infinity : steps * CELL - (this.jobs.get(p.id)?.key === job.key ? 5 : 0);
      };
      const p = who ?? [...free].sort((a, b) => far(a) - far(b))[0];
      if (!p || far(p) === Infinity) return;
      free.delete(p);
      this.bailers.delete(p.id);
      this.jobs.set(p.id, job);
    };
    this.jobs.forEach((_, id) => !free.has(world.players.get(id)!) && this.jobs.set(id, null));
    if (this.habit === 'pumpers') {
      for (const p of [...free]) give(PUMP, p);
      return;
    }
    // A rope for whoever is in the sea.
    for (const lost of [...world.players.values()].filter((p) => p.adrift && !p.dead)) {
      const l = SHIP.lines[lost.z < 0 ? 0 : 1]!;
      give({ key: 'line', at: { x: l.x, y: DECKS.top, z: l.z - Math.sign(l.z) * 0.6 }, look: l });
    }
    if (this.course) this.sailing(free, give);
    for (const leak of [...world.leaks].sort((a, b) => b.size - a.size)) {
      const at = this.paths.besides(leak)[0];
      if (at) give({ key: `leak ${leak.id}`, at, look: leak });
    }
    const [low, gun] = [world.volumes[BOTTOM]!, world.volumes[GUNS]!];
    if (low > 1.5) give(PUMP);
    const bails = this.habit === 'hands' || this.habit === 'reckless';
    // The forward ladder's hole can be done without. The other is the way to the rail.
    if (bails && world.racing.is.storm > 0.4 && world.open[SHIP.hatches.length + 1] && !this.danger()) give({ key: 'cover', at: { x: 5.1, y: DECKS.top, z: -1.2 }, look: middle(SHIP.covers[1]!) });
    for (const p of free) {
      this.jobs.set(p.id, null);
      if (bails && gun + low > (this.bailers.has(p.id) ? 3 : 9)) this.bailers.add(p.id);
      else this.bailers.delete(p.id);
    }
  }

  /** Somebody at the wheel, and somebody to the sail when it wants seeing to. */
  protected sailing(free: Set<Player>, give: (job: Job, who?: Player) => void): void {
    const { is } = this.world.racing;
    // Two cannot do everything. With clear water ahead and too much aboard, the wheel can wait.
    const wet = this.world.volumes[BOTTOM]! + this.world.volumes[GUNS]!;
    const next = this.next();
    const near = Math.hypot(next.x - is.x, next.z - is.z) < 70 || ROCKS.some((r) => Math.hypot(r.x - is.x, r.z - is.z) < 60 + r.r);
    const { set, swing } = this.wants();
    // One bot by itself runs between the wheel and the ropes.
    if (this.mixed && free.size === 1 && !this.manned(WHEEL.post!) && !is.torn && Math.abs(this.off()) < 0.4 && Math.abs(set) > ([...free][0]!.post === ROPES.post ? 0.04 : 0.25)) give(ROPES);
    if (free.size > 1 || wet < 25 || near || Math.abs(this.off()) > 0.25) give(WHEEL);
    if (is.torn) return give(SEW);
    const at = [...free].some((p) => p.post === ROPES.post);
    if (Math.abs(set) > (at ? 0.04 : 0.13) || Math.abs(swing) > (at ? 0.08 : 0.35)) give(ROPES);
  }

  protected next(): Spot {
    const { is } = this.world.racing;
    return { ...makeFor(is, is.passed), y: 0 };
  }

  /** How far her head is off where it should be, to starboard. */
  protected off(): number {
    const { is } = this.world.racing;
    return headFor(is, this.next(), this.habit === 'hands' ? is.rogue : null);
  }

  /** What the sail needs: more or less of it, and the yard swung. */
  protected wants(): { set: number; swing: number } {
    const { is } = this.world.racing;
    const { way, strong } = windAt(is.clock, is.storm, is.gust);
    // Two have nobody to spare for the ropes at every gust, so they carry what will stand one.
    const wary = this.world.players.size < 3 && is.storm > 0.15;
    const soon = wary || (is.gust && is.clock > is.gust.at - 6) ? TUNING.sailing.gust.adds * (1 - gusting(is.gust, is.clock)) : 0;
    const most = this.habit === 'reckless' ? 1 : Math.min(1, (0.88 * TUNING.sailing.holds) / (strong + soon) ** 2);
    return { set: most - is.sail, swing: bestBrace(windFrom(is.heading, way)) - is.brace };
  }

  private man(p: Player, job: Job | null): Keys {
    const still = { buttons: 0, yaw: p.yaw, pitch: 0 };
    if (job?.post !== p.post) return { ...still, buttons: this.world.tick % 6 < 3 ? BUTTON.use : 0 };
    if (p.post === WHEEL.post) {
      const lead = this.off() - this.world.racing.is.turning * 1.3;
      return { ...still, buttons: lead > 0.05 ? BUTTON.right : lead < -0.05 ? BUTTON.left : 0 };
    }
    const { set, swing } = this.wants();
    return { ...still, buttons: (set > 0.03 ? BUTTON.forward : set < -0.03 ? BUTTON.back : 0) | (swing > 0.05 ? BUTTON.right : swing < -0.05 ? BUTTON.left : 0) };
  }

  protected act(p: Player): Keys {
    const { world } = this;
    const tap = world.tick % 6 < 3;
    const still = { buttons: 0, yaw: p.yaw, pitch: 0 };
    if (p.dead) return still;
    // Back towards her side, which only buys time.
    if (p.adrift) return facing(p, { x: SHIP.lines[0]!.x, y: p.y, z: 0 }, BUTTON.forward);
    if (p.post >= 0) return this.man(p, this.jobs.get(p.id) ?? null);
    const bucket = world.loose.find((l) => l.by === p.id);
    const job = this.bailers.has(p.id) ? this.bail(p) : this.jobs.get(p.id);
    if (!this.bailers.has(p.id) && bucket) return { ...still, pitch: -0.5, buttons: tap ? BUTTON.use : 0 };
    if (!job) return still;
    // Push up a cover that is in the way.
    const up = world.open[SHIP.hatches.length] === false && p.ladder === 1 && this.paths.deckOf(job.at.y) > 1;
    if (up && p.y > DECKS.top - 1.25) return facing(p, middle(AFT), BUTTON.use);
    // Nobody walks out in front of a wave, and whoever is out there grabs the rail.
    const out = p.y > DECKS.top - 0.6 && p.x > -5;
    if (this.paths.deckOf(job.at.y) === 2 && this.danger()) {
      if (p.ladder >= 0) return p.y > DECKS.top - 0.9 ? { ...still, buttons: BUTTON.crouch } : still;
      if (out && !bucket && graspable(p.x, p.y, p.z) && job.key !== 'line') return { ...still, yaw: p.z > 0 ? Math.PI : 0, pitch: 0.6, buttons: BUTTON.use };
      if (!out) return still;
    }
    if (job.post !== undefined && [...world.players.values()].some((q) => q !== p && q.post === job.post)) return still;
    if (!this.paths.arrived(p, job.at, job.near)) return this.paths.toward(p, job.at, world.flooding());
    if (job.key === 'dip' || job.key === 'tip') return facing(p, job.look, tap ? BUTTON.throw : 0);
    if (job.key === 'fetch') return facing(p, job.look, tap ? BUTTON.use : 0);
    // One thing done, E has to be let go before it does the next.
    return facing(p, job.look, p.task || tap ? BUTTON.use : 0);
  }

  /** Is a wave about to sweep the deck? Judged as anyone would by looking over the side. */
  protected danger(): boolean {
    const { is } = this.world.racing;
    if (this.world.tick - this.looked < 5) return this.wary;
    this.looked = this.world.tick;
    this.wary = [0, 0.6, 1.2, 1.8, 2.4].some((t) => [-3, 2, 7].some((x) => [-1, 1].some((side) => seaOn({ ...is, clock: is.clock + t }, x, side * SHEER.halfAt(x, DECKS.top)) > DECKS.top + BULWARK + 0.3)));
    return this.wary;
  }
  private wary = false;
  private looked = -9;

  /** Round and round: a bucket, the nearest water worth having, and the rail. */
  private bail(p: Player): Job | null {
    const { world } = this;
    const mine = world.loose.find((l) => l.by === p.id);
    if (!mine) {
      const spots = world.loose.filter((l) => l.kind === 'bucket' && !l.by).map((l) => ({ l, steps: this.paths.steps(p, l) })).filter((s) => s.steps >= 0).sort((a, b) => a.steps - b.steps);
      const near = spots[0]?.l;
      return near ? { key: 'fetch', at: near, look: near, near: 0.8 } : null;
    }
    if (mine.full) {
      const z = SHEER.halfAt(-3, DECKS.top) - 0.9;
      return { key: 'tip', at: { x: -2.8, y: DECKS.top, z }, look: { x: -2.8, y: DECKS.top + 0.5, z: z + 3 }, near: 0.45 };
    }
    const from = world.volumes[GUNS]! > 12 ? { x: -2.6, y: DECKS.gun, z: 1.5 } : { x: 0.7, y: DECKS.low, z: 0 };
    return { key: 'dip', at: from, look: { ...from, x: from.x + 1 }, near: 0.6 };
  }
}
