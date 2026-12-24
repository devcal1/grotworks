/**
 * The race: out through the gates of course.ts, round the light, and home, under a rising storm. The sea comes
 * over her sides, sweeps goblins about and off her, and runs below; she founders once her gun deck fills.
 */
import { BERTH, MARKS, passes, ROCKS } from './course.ts';
import { type Cause, breathe } from './lungs.ts';
import type { Mission } from './mission.ts';
import { BUTTON, STEP } from './movement.ts';
import { ride, type Sway } from './ocean.ts';
import { type Haul, heelOf, type Rig, rigged, stepRig, windAt } from './sails.ts';
import { BULWARK, DECKS, GUNS, MAIN, type Sailing, SHEER, SHIP, seaOn } from './ship.ts';
import type { Target } from './use.ts';
import { capacity, crammed, heightAt, type Slope } from './water.ts';
import type { Harm, Player, World } from './world.ts';
import { TUNING } from '../tuning.ts';

/** What the ship has that the sub does not. Plain data, sent to browsers as it is. */
export interface Ship extends Sailing, Rig {
  /** How many of MARKS she has passed. */
  passed: number;
  /** The last rock she struck: where on her, and how hard. */
  jolt: { id: number; x: number; y: number; z: number; hard: number };
  /** Goblins left in the barrel. There is no tank to run out, so they are counted instead. */
  spares: number;
  /** Seconds the sea has been going, which with `storm` says where every wave is. */
  clock: number;
  /** How wild the weather is, 0 to 1. */
  storm: number;
  /** What each rope at the rail is doing: the goblin it is thrown to, or 0, and how much of the way it has flown. */
  lines: { to: number; part: number }[];
  /** Seconds since she began to go down, or 0. */
  sinking: number;
}
const afloat = (): Ship => ({ spares: TUNING.race.spares, clock: 0, storm: 0, rogue: null, lines: SHIP.lines.map(() => ({ to: 0, part: 0 })), sinking: 0, ...BERTH, y: 0, pitch: 0, roll: 0, ...rigged(), passed: 0, jolt: { id: 0, x: 0, y: 0, z: 0, hard: 0 } });

export interface Race { title: string; ask: string; from: string; pay: number }
/** What is on the race board. */
export const RACES: Race[] = [
  { title: 'The Lantern Run', ask: 'Out through the gates, round the far light, and home. Bring a bucket.', from: 'The Harbour Committee', pay: 120 },
];

const R = TUNING.race;
/** Places along her sides where the sea may come over, and how much of a side each stands for. */
const RAILS = Array.from({ length: 9 }, (_, i) => -4.1 + i * 1.75);
const SPAN = 1.75;
const SILL = DECKS.top + BULWARK;
/** Circles along her that touch rocks: how far forward, and how wide. */
const KEELS = [[-8.6, 2.6], [-4.5, 3.5], [0, 3.9], [4.5, 3.6], [8.2, 2.3], [10.6, 0.9]] as const;

export class Racing implements Mission {
  readonly is: Ship = afloat();
  private readonly world: World;
  /** Has the bell been rung? */
  private rung = false;
  private sway: Sway = { y: 0, pitch: 0, roll: 0 };
  /** Seconds since she cast off. */
  private out = 0;
  /** Holds the weather at this. For tests and pictures. */
  weather: number | null = null;
  /** Turn off to keep the sea outside. For tests and pictures. */
  breaking = true;
  /** At anchor, she goes nowhere. */
  held = false;
  /** Tonnes that have come over her sides. */
  shipped = 0;
  private nextRogue: number = TUNING.ocean.rogue.first;
  private rogues = 0;
  private nextGust: number = TUNING.sailing.gust.first;
  private gusts = 0;
  /** What the hands at the wheel and the ropes ask for this step. */
  private steer = 0;
  private readonly hauling: Haul = { set: 0, swing: 0 };
  private struck = -Infinity;
  /** Who has hold of each rope this step, and for how long nobody has. */
  private readonly haulers: number[] = SHIP.lines.map(() => 0);
  private readonly slack: number[] = SHIP.lines.map(() => 0);
  /** Goblins being swept: which way across her, and until when. */
  private readonly swept = new Map<number, { side: number; until: number }>();
  private readonly random: () => number;

  constructor(world: World, random: () => number) {
    this.world = world;
    this.random = random;
  }

  /** Drop anchor in open water, for tests and pictures. */
  hold(): void {
    this.held = true;
    Object.assign(this.is, { x: 0, z: 0, heading: 0 });
  }

  reset(): void {
    Object.assign(this.is, afloat(), this.held && { heading: 0 });
    this.nextGust = TUNING.sailing.gust.first;
    this.struck = -Infinity;
    this.sway = { y: 0, pitch: 0, roll: 0 };
    this.out = 0;
    this.rung = false;
    this.shipped = 0;
    this.nextRogue = TUNING.ocean.rogue.first;
    this.swept.clear();
    this.haulers.fill(0);
    this.slack.fill(0);
  }

  idle(): void {
    const { is } = this;
    is.clock += STEP;
    const T = TUNING.race;
    const part = Math.max(0, Math.min(1, (this.out - T.fairSeconds) / T.buildSeconds));
    is.storm = this.weather ?? part * part * (3 - 2 * part);
    ride(is, this.sway, is.clock, is.storm, STEP, this.world.volumes.reduce((sum, v) => sum + v, 0) * R.settles + is.sinking * R.sinks, is.rogue, heelOf(is, is.heading, is.clock, is.storm));
  }

  get slope(): Slope {
    const { tips } = TUNING.race;
    return { x: -Math.tan(this.is.pitch) * tips, z: Math.tan(this.is.roll) * tips };
  }

  step(): void {
    const { is } = this;
    this.out += STEP;
    this.idle();
    if (!this.held) this.sail();
    this.squall();
    if (is.passed >= MARKS.length) return this.world.finish((p) => p.adrift, RACES[Math.max(0, this.world.trip.job)]!.pay);
    if (this.rung) return this.world.restart(true);
    if (this.breaking) {
      this.brew();
      this.ship();
      this.sweep();
    }
    this.float();
    this.haul();
    this.founder();
  }

  /** Wheel, ropes, wind and way; then the rocks, and whatever mark she has passed. */
  private sail(): void {
    const { is, world } = this;
    const from = { x: is.x, z: is.z };
    const split = stepRig(is, is.heading, is.clock, is.storm, this.steer, this.hauling, world.volumes.reduce((sum, v) => sum + v, 0));
    this.steer = this.hauling.set = this.hauling.swing = 0;
    if (split) this.splits++;
    is.heading += is.turning * STEP;
    const { way, strong } = windAt(is.clock, is.storm, is.gust);
    const lee = TUNING.sailing.leeway * strong;
    is.x += (Math.cos(is.heading) * is.speed + Math.cos(way) * lee) * STEP;
    is.z += (Math.sin(is.heading) * is.speed + Math.sin(way) * lee) * STEP;
    this.ground();
    if (is.passed < MARKS.length && passes(MARKS[is.passed]!, from, is)) is.passed++;
  }
  /** Sails lost so far. */
  splits = 0;

  /** Rock is harder than she is. */
  private ground(): void {
    const { is, world } = this;
    const C = TUNING.course;
    for (const rock of ROCKS) {
      if (Math.hypot(rock.x - is.x, rock.z - is.z) > rock.r + 16) continue;
      const [cos, sin] = [Math.cos(is.heading), Math.sin(is.heading)];
      for (const [along, wide] of KEELS) {
        const [dx, dz] = [is.x + cos * along - rock.x, is.z + sin * along - rock.z];
        const far = Math.hypot(dx, dz);
        const deep = rock.r + wide - far;
        if (deep <= 0) continue;
        const n = { x: dx / Math.max(far, 1e-6), z: dz / Math.max(far, 1e-6) };
        is.x += n.x * deep;
        is.z += n.z * deep;
        // Her bow swings off it, so that nobody is ever stuck for good.
        is.turning += Math.sign(along * (cos * n.z - sin * n.x)) * 0.5 * STEP;
        const into = -(cos * n.x + sin * n.z) * is.speed;
        if (into <= 0) continue;
        is.speed *= into > C.hard ? C.keeps : 1 - STEP;
        if (into < C.hard || is.clock - this.struck < C.mercy) continue;
        this.struck = is.clock;
        const at = { x: along - (n.x * cos + n.z * sin) * wide, y: DECKS.gun + 0.6, z: (n.x * sin - n.z * cos) * wide };
        is.jolt = { id: is.jolt.id + 1, ...at, hard: into };
        const [least, most] = C.leaks as [number, number];
        if (world.leaking) world.spring(at, Math.min(most, least + Math.floor(into / 2.5)), 0.12 + into * 0.04, 'rock');
        for (const p of world.players.values()) if (!p.adrift && p.task !== 'hold') world.floor(p, 1.1, 0, 0);
      }
    }
  }

  /** Now and then the wind gets up for a few seconds. It can be seen coming, as dark water. */
  private squall(): void {
    const { is } = this;
    const G = TUNING.sailing.gust;
    if (is.gust && is.clock > is.gust.at + G.seconds) is.gust = null;
    if (is.storm < G.from || is.gust || (this.nextGust -= STEP) > 0) return;
    this.nextGust = G.every[0]! + this.random() * (G.every[1]! - G.every[0]!);
    is.gust = { id: ++this.gusts, at: is.clock + G.warning };
  }

  /** Now and then one wave much greater than the rest, seen coming for some time before it strikes. */
  private brew(): void {
    const { is } = this;
    const W = TUNING.ocean.rogue;
    if (is.rogue && is.clock > is.rogue.at + 12) is.rogue = null;
    if (is.storm < W.from || is.rogue || (this.nextRogue -= STEP) > 0) return;
    this.nextRogue = W.every[0]! + this.random() * (W.every[1]! - W.every[0]!);
    // Out of the weather, more or less.
    const way = TUNING.ocean.waves[0]!.way + (this.random() * 2 - 1) * W.aside;
    // It meets her where she will be by then, if she holds her course.
    const on = this.held ? 0 : is.speed * W.warning;
    is.rogue = { id: ++this.rogues, x: is.x + Math.cos(is.heading) * on, z: is.z + Math.sin(is.heading) * on, way, at: is.clock + W.warning, high: W.high * (0.55 + 0.45 * is.storm) };
  }

  /** Water over her sides, on to her deck and off it. What finds the ladders' holes or the cabin door is for `flow`. */
  private ship(): void {
    const { is, world } = this;
    const { volumes } = world;
    const state = world.flooding();
    const share = SHIP.rooms[MAIN]!;
    let gain = 0;
    let loss = 0;
    // Her bow throws a wave aside, but only with way on her, and only one that it meets.
    const met = Math.abs(Math.cos(TUNING.ocean.waves[0]!.way - is.heading));
    const waves = R.ships * (1 - R.flare * met ** 2 * Math.min(1, is.speed / TUNING.sailing.answers)) * R.crewed[world.crew() - 1]! * world.dials.water;
    for (const x of RAILS) for (const side of [-1, 1]) {
      const z = side * SHEER.halfAt(x, DECKS.top);
      const sea = seaOn(is, x, z);
      const inside = heightAt(SHIP, state, MAIN, x, z);
      // As it is over any weir: the depth above the sill to the power of one and a half.
      const over = Math.min(1.5, sea + R.splash * is.storm ** 2 - Math.max(SILL, inside));
      // A great one lifts the covers right off.
      if (over > R.bursts) for (const [i, c] of SHIP.covers.entries()) if (Math.abs((c.x0 + c.x1) / 2 - x) < 2.5) world.open[SHIP.hatches.length + i] = true;
      if (over > 0) gain += waves * SPAN * over ** 1.5;
      const off = inside - Math.max(SILL, sea);
      if (off > 0) loss += R.sheds * SPAN * off ** 1.5;
      if (sea < DECKS.top) loss += R.scuppers * SPAN * (inside - DECKS.top);
    }
    this.shipped += gain * STEP;
    volumes[MAIN] = Math.max(0, Math.min(crammed(share), volumes[MAIN]! + (gain - loss) * STEP));
  }

  /** Whoever a wave catches on the open deck with nothing in their grasp goes with it, and maybe over the side. */
  private sweep(): void {
    const { is, world } = this;
    const S = R.sweep;
    for (const p of world.players.values()) {
      if (p.adrift || p.climbing > 0 || p.x < SHIP.rooms[MAIN]!.x0 || p.x > SHIP.rooms[MAIN]!.x1 || p.y < DECKS.top - 0.1 || p.y > DECKS.top + 1.3) continue;
      const half = SHEER.halfAt(p.x, DECKS.top);
      const [port, starboard] = [-1, 1].map((side) => seaOn(is, p.x, side * half) - SILL) as [number, number];
      const over = Math.max(port, starboard);
      const caught = this.swept.get(p.id);
      if (over > S.at && p.task !== 'hold' && p.ladder < 0 && p.post < 0) {
        const speed = Math.min(S.most, S.speed + S.perMetre * over);
        // Across her from the higher side, and along with the weather.
        const side = caught && caught.until > is.clock ? caught.side : port > starboard ? 1 : -1;
        const push = { x: this.drift.x / R.drift * speed * 0.45, z: side * speed * 0.9 };
        if (!p.down && !world.floor(p, S.seconds, 0, 0)) continue;
        this.swept.set(p.id, { side, until: is.clock + 0.9 });
        Object.assign(p, { vx: p.vx + (push.x - p.vx) * 0.3, vz: p.vz + (push.z - p.vz) * 0.3 });
      }
      if (!caught || caught.until < is.clock || !p.down || half - p.z * caught.side > TUNING.goblin.radius + 0.12) continue;
      this.swept.delete(p.id);
      world.rest(p);
      Object.assign(p, { adrift: true, z: caught.side * (half + 0.8), vz: caught.side * 1.5, down: p.dead ? p.down : 0, crouched: false, post: -1, ladder: -1, load: 0, grounded: false });
    }
  }

  /** The way the sea carries things past her, in her coordinates. */
  get drift(): { x: number; z: number } {
    const way = TUNING.ocean.waves[0]!.way - this.is.heading;
    return { x: Math.cos(way) * R.drift - this.is.speed * R.outrun, z: Math.sin(way) * R.drift };
  }

  /** Those in the sea bob where it is, until they are out of anyone's reach. */
  private float(): void {
    for (const p of this.world.players.values()) {
      if (!p.adrift) continue;
      p.y = seaOn(this.is, p.x, p.z) - R.bobs;
      if (!p.dead && Math.hypot(p.x, p.z) > R.lost) this.world.kill(p, 'swept');
    }
  }

  /** The ropes at the rail: thrown to whoever is nearest, then hauled in for as long as somebody pulls. */
  private haul(): void {
    const { is, world } = this;
    const { reach, throwSeconds, haul, slack } = R.rope;
    for (const [i, line] of is.lines.entries()) {
      const at = SHIP.lines[i]!;
      const hands = this.haulers[i]!;
      this.haulers[i] = 0;
      this.slack[i] = hands ? 0 : this.slack[i]! + STEP;
      const far = (p: Player) => Math.hypot(p.x - at.x, p.z - at.z);
      let them = world.players.get(line.to);
      if (them && (!them.adrift || them.dead || this.slack[i]! > slack)) them = undefined;
      if (!them && hands) {
        const taken = is.lines.map((l) => l.to);
        them = [...world.players.values()].filter((p) => p.adrift && !p.dead && !taken.includes(p.id) && far(p) < reach).sort((a, b) => far(a) - far(b))[0];
        line.part = 0;
      }
      line.to = them?.id ?? 0;
      if (!them) {
        line.part = 0;
        continue;
      }
      if (!hands) continue;
      if (line.part < 1) {
        line.part = Math.min(1, line.part + STEP / throwSeconds);
        continue;
      }
      const side = Math.sign(at.z);
      const goal = { x: at.x, z: at.z + side * 1.1 };
      const [dx, dz] = [goal.x - them.x, goal.z - them.z];
      const left = Math.hypot(dx, dz);
      const pull = Math.min(left, haul * hands * STEP);
      if (left > 0.45) {
        // Round her stern rather than through it.
        them.x += (dx / left) * pull;
        them.z += (dz / left) * pull;
        const clear = SHEER.halfAt(them.x, DECKS.top) + 0.62;
        if (clear > 1 && Math.abs(them.z) < clear) them.z = side * clear;
        continue;
      }
      Object.assign(them, { adrift: false, x: at.x + 0.75, y: DECKS.top + 0.05, z: at.z - side * 0.75, vx: 0, vy: 0, vz: 0, down: Math.round(0.8 / STEP), breath: 1 });
      Object.assign(line, { to: 0, part: 0 });
    }
  }

  /** With her gun deck full she goes down, and takes everyone with her. */
  private founder(): void {
    const { is, world } = this;
    if (world.loss) return;
    if (!is.sinking && world.volumes[GUNS]! < capacity(SHIP.rooms[GUNS]!) * R.founders) return;
    is.sinking += STEP;
    if (is.sinking > R.sinkSeconds) for (const p of world.players.values()) if (!p.dead) world.kill(p, 'sunk');
  }

  wear(): { strain: number; pace: number; by: Harm } {
    return { strain: this.is.storm, pace: R.leaks, by: 'waves' };
  }

  air(): void {}

  breathe(p: Player, under: boolean): Cause | null {
    p.breath = breathe(p.breath, under, 1, STEP);
    return p.breath <= 0 ? 'drowned' : null;
  }

  get spare(): boolean {
    return this.is.spares > 0 && !this.is.sinking;
  }

  woke(): void {
    this.is.spares--;
  }

  use(player: Player, target: Target): void {
    if (target.kind === 'hold') {
      player.task = 'hold';
      player.work = 0;
      return;
    }
    if (target.kind === 'line') {
      this.haulers[target.index]!++;
      player.task = 'station';
      player.work = 0;
      return;
    }
    if (target.kind === 'sew') {
      const { is } = this;
      is.torn = Math.max(0, is.torn - STEP / TUNING.sailing.mendSeconds);
      player.task = 'hammer';
      player.work = 1 - is.torn;
      this.world.did(player).hoisted += STEP;
      if (!is.torn) this.world.rest(player);
      return;
    }
    if (target.kind !== 'bell') return this.world.rest(player);
    player.task = 'station';
    player.work += STEP / TUNING.race.bellSeconds;
    if (player.work < 1) return;
    this.rung = true;
    this.world.rest(player);
  }

  man(player: Player, on: (bit: number) => number): void {
    const [side, ahead] = [on(BUTTON.right) - on(BUTTON.left), on(BUTTON.forward) - on(BUTTON.back)];
    if (SHIP.posts[player.post]!.kind === 'wheel') {
      this.steer = side;
      this.world.did(player).steered += STEP;
      return;
    }
    // Two may be at the ropes, one each side of her.
    this.hauling.set = Math.max(-1, Math.min(1, this.hauling.set + ahead));
    this.hauling.swing = Math.max(-1, Math.min(1, this.hauling.swing + side));
    if (ahead || side) this.world.did(player).hoisted += STEP;
  }
}
