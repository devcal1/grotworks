/**
 * The bombing raid: an aeroplane to keep up, with engines that want feeding and cooling and holes that pull goblins out
 * of her, and a city to drop bombs on, which shoots back. How she flies is in flight.ts, her bomb bay in bay.ts, bombs once
 * they have gone in bombs.ts, the city's guns in flak.ts, her own in turrets.ts, and the gnomes in hunters.ts, decorum.ts and stowaways.ts. What the crew is asked to do is in raids.ts.
 */
import { TUNING } from '../tuning.ts';
import { type Bay, choose, hangs, laden, letGo, stocked, turnPile, wind } from './bay.ts';
import { type Bang, bangsOf, type Down, SPECIAL, struck } from './bombs.ts';
import { LANDMARKS } from './city.ts';
import { Decorum, type Haunted, unmet } from './decorum.ts';
import { type Place, type Pose, toLocal, type Waters } from './diving.ts';
import { Fires, inSmoke } from './fire.ts';
import { burnOn, type Engine, fly, freeze, powerOf, running, START, type Touch, type Way } from './flight.ts';
import { asleep, type Defence, Flak } from './flak.ts';
import { type Hunted, Hunters, unseen } from './hunters.ts';
import { beat, douse, scorch } from './hearth.ts';
import { BURNT, type Loose, SHAPE } from './loose.ts';
import { breathe, type Cause } from './lungs.ts';
import type { Mission } from './mission.ts';
import { BUTTON, STEP, TOWED } from './movement.ts';
import { CRAWL, FLOORS, PLANE, SPAN, WALLS } from './plane.ts';
import { RAIDS } from './raids.ts';
import { boardToRepair } from './repair.ts';
import { type Stowaway, Stowaways } from './stowaways.ts';
import { laidTo, mounted, stepGun, type Turret, under } from './turrets.ts';
import type { Target } from './use.ts';
import type { Slope } from './water.ts';
import type { Harm, Player, World } from './world.ts';

const R = TUNING.raid;
const E = R.engine;
const B = R.bombs;

/** Somebody out behind her on the end of a line. */
export interface Tow { id: number; /** Metres of it that are out. */ long: number; /** How near it is to parting, 0 to 1. */ part: number }

/** What the aeroplane has that the others do not. Plain data, sent to browsers as it is. `y` is metres above the ground. */
export interface Plane extends Way, Bay, Defence, Hunted, Haunted {
  /** Her guns, in step with TURRETS, and the gnomes who are aboard. */
  turrets: Turret[];
  stowaways: Stowaway[];
  /** Which landmarks have been brought down. */
  downs: Down[];
  /** Goblins left in the barrel, and fuel bricks and boards where they are kept. */
  spares: number; bricks: number; boards: number;
  /** Seconds since she set out. */
  clock: number;
  /** Where the wheel is, from hard to port at -1 to hard to starboard at 1. */
  wheel: number;
  lines: Tow[];
  /** Has she been to the city? */
  been: boolean;
  /** The last thing that shook her, and how hard, 0 to 1. */
  jolt: { id: number; hard: number };
}
/** The ground crew have lit the inner two for them. */
const cold = (fire: number): Engine => ({ fire, heat: fire / 2, fit: false, blaze: 0, ice: 0, gone: false });
const parked = (): Plane => ({
  ...START, heading: 0, speed: 0, climb: 0, bank: 0, turning: 0, phase: 'stands', engines: [0, 0.6, 0.6, 0].map(cold),
  spares: R.spares, bricks: R.bricks, boards: R.boards, clock: 0, wheel: 0, lines: [], been: false, jolt: { id: 0, hard: 0 }, downs: [],
  ...stocked(), ...asleep(), ...unseen(), ...unmet(), turrets: mounted(), stowaways: [],
});

/** There is nothing out there but air, and nobody swims in it. */
export const AIR: Waters = {
  clearance: () => ({ gap: Infinity, nx: 0, ny: 1, nz: 0 }),
  driftAt: () => ({ x: 0, z: 0 }),
  hullGap: () => ({ gap: Infinity, nx: 0, ny: 1, nz: 0 }),
  ceilingAt: () => Infinity,
  mouth: { x: 0, y: -Infinity, z: 0 },
  block: { x: 0, y: 0, z: 0 },
  hangs: 0,
};
/** She banks as she turns, so nobody aboard feels a slope. */
const STEADY: Slope = { x: 0, z: 0 };
/** Things aboard from the start, and not out of a pile: what she is lighter without. */
const CLUTTER = PLANE.loose.flatMap((l, i) => (l.stored ? [] : [i]));

export class Raiding implements Mission {
  readonly repair = boardToRepair;
  readonly is: Plane = parked();
  readonly sea = AIR;
  readonly slope = STEADY;
  readonly fires: Fires;
  private readonly world: World;
  private readonly random: () => number;
  private rung = false;
  /** What the hands at the wheel ask for this step, and how many pairs are at the line. */
  private readonly helm = { side: 0, ahead: 0 };
  private hauling = 0;
  /** Seconds until an engine has another fit. */
  private nextFit = E.fits[0]!;
  /** Seconds each goblin has been in the pull of a hole big enough to take it. Whoever has just been hauled in has a few in hand. */
  private readonly slipping = new Map<number, number>();
  /** Engines whose fire has already come in through the wall. */
  private readonly inside = new Set<number>();
  private readonly flak: Flak;
  /** Those in the air after her, and those who have got in. Tests send some. */
  readonly hunters: Hunters;
  readonly airship: Decorum;
  readonly intruders: Stowaways;
  /** Whose finger is on which gun this step, and seconds since each last fired. */
  private readonly fingers = new Map<number, Player>();
  private readonly rested = [9, 9, 9];
  /** Bangs still to come, and whose bomb each is. */
  private readonly coming: { bang: Bang; by: number; way: number }[] = [];
  /** Bangs whose noise has not got up here yet. */
  private readonly rolling: Bang[] = [];
  /** Who had hands on what in the bay this step, and what the sight's keys were last step. */
  private readonly setting = new Map<number, Set<number>>();
  private keys = 0;
  private rests = 0;
  private dropped = 0;

  constructor(world: World, random: () => number) {
    this.world = world;
    this.random = random;
    this.fires = new Fires(PLANE, random);
    this.flak = new Flak(this.is, random);
    this.hunters = new Hunters(this.is, random);
    this.airship = new Decorum(this.is, random);
    this.intruders = new Stowaways(random);
  }

  get pose(): Pose {
    const { x, y, z, heading, turning, climb, speed } = this.is;
    return { x, y, z, heading, turning, vx: Math.cos(heading) * speed, vy: climb, vz: Math.sin(heading) * speed };
  }

  /** The holes the wind pulls at, as the browsers know them too. */
  get holes(): { x: number; y: number; z: number; pull: number }[] {
    if (this.is.phase !== 'flies') return [];
    const to = (n: number) => Math.round(n * 1000) / 1000;
    return this.world.leaks.map((l) => ({ x: to(l.x), y: to(l.y), z: to(l.z), pull: to(l.size * (1 - l.fixed) * (1 - 0.8 * l.rags)) })).filter((h) => h.pull > 0.1);
  }
  /** What she has got rid of, less the bombs she carries, and how torn she is, in engines. */
  get lighter(): number {
    const { loose } = this.world;
    return CLUTTER.reduce((sum, i) => sum + (loose[i]?.by === BURNT ? (SHAPE[loose[i].kind].heavy ? R.lighter.heavy : R.lighter.light) : 0), 0) + this.is.engines.filter((e) => e.gone).length * R.lighter.engine - laden(this.is);
  }
  get torn(): number {
    return this.holes.reduce((sum, h) => sum + h.pull, 0) * R.hole.sinks + this.is.doors * B.drags;
  }
  private get eager(): number {
    return R.crewed[this.world.crew() - 1]!;
  }

  reset(): void {
    Object.assign(this.is, parked());
    this.flak.reset();
    this.hunters.reset();
    this.airship.reset();
    this.intruders.reset();
    this.fingers.clear();
    this.rested.fill(9);
    this.coming.length = this.rolling.length = 0;
    this.setting.clear();
    this.keys = this.rests = this.dropped = 0;
    this.fires.all.length = 0;
    this.fires.smoke.fill(0);
    this.slipping.clear();
    this.inside.clear();
    this.how = null;
    this.rung = false;
    this.hauling = this.helm.side = this.helm.ahead = 0;
    this.nextFit = E.fits[0]!;
  }

  step(): void {
    const { is, world } = this;
    if (this.rung) return world.restart(true);
    if (world.loss || world.trip.result) return;
    is.clock += STEP;
    this.tend();
    is.wheel += (this.helm.side - is.wheel) * (1 - Math.exp(-5 * STEP));
    const was = is.phase;
    // The first push on the wheel lets the brakes go, if there is anything to go with.
    if (was === 'stands' && this.helm.ahead > 0 && is.engines.some((e) => powerOf(e) > 0)) is.phase = 'runs';
    const touch = fly(is, { side: is.wheel, ahead: this.helm.ahead }, this.lighter, this.torn, STEP);
    this.helm.side = this.helm.ahead = 0;
    if (was === 'runs' && is.phase === 'flies') this.shake(0.45);
    if (Math.hypot(is.x, is.z) < R.there) is.been = true;
    if (touch) this.touch(touch);
    this.bay();
    this.bombard();
    this.defend();
    this.shoot();
    this.repel();
    this.blow();
    this.tow();
    this.fires.step({ air: 1, eager: TUNING.crewed.fire[world.crew() - 1]! * world.dials.fire, loose: world.loose, open: world.open, clearing: true, waterAt: () => -Infinity });
    // She is full of draughts, and more so with her doors open.
    if (is.phase === 'flies') for (const [i, s] of this.fires.smoke.entries()) this.fires.smoke[i] = s * Math.exp(-STEP * (R.draught + R.airing * is.doors));
    scorch(world, this.fires);
    // Rolled to a stop, with everybody still wondering whether to breathe.
    if (is.phase === 'down' && is.speed <= 0 && this.how) this.finish(this.how);
  }
  private how: Exclude<Touch, 'crash'> | null = null;

  private shake(hard: number): void {
    this.is.jolt = { id: this.is.jolt.id + 1, hard };
  }

  /** She has touched the ground, one way or another. */
  private touch(how: Touch): void {
    const { world } = this;
    this.shake(how === 'smooth' ? 0.3 : how === 'crash' ? 1 : 0.8);
    this.how = how === 'crash' ? null : how;
    if (how === 'crash') {
      for (const p of world.players.values()) if (!p.dead) world.kill(p, 'crashed');
      this.is.speed = 0;
    } else if (how !== 'smooth') for (const p of world.players.values()) if (!p.adrift && p.post < 0 && p.task !== 'hold') world.floor(p, 1.2, 1.5, 0);
  }

  /** On the ground and still in one piece. Nobody is paid for a field. */
  private finish(how: Exclude<Touch, 'crash'>): void {
    const { been, passes, sunk } = this.is;
    const downs = this.is.downs.map((d) => d.mark);
    const job = RAIDS[Math.max(0, this.world.trip.job)]!;
    const done = how !== 'astray' && job.done(this.is);
    const earned = how === 'astray' ? 0 : downs.reduce((sum, m) => sum + LANDMARKS[m]!.pays, 0) + (sunk ? R.decorum.pays : 0) + (done ? job.pay : 0);
    const cost = how === 'rough' ? Math.round(earned * R.dents) : 0;
    this.world.finish((p) => p.adrift, { pay: earned - cost, purse: 0, gnomes: null, down: { how, cost, been, downs, passes, done, sunk } });
  }

  /** The doors, whoever is standing on them, and the Special's fuse, which wants two. */
  private bay(): void {
    const { is, world } = this;
    if (is.phase !== 'flies') is.opening = false;
    is.doors = Math.max(0, Math.min(1, is.doors + (is.opening ? STEP : -STEP) / B.doors));
    this.rests = Math.max(0, this.rests - STEP);
    if (![...world.players.values()].some((p) => PLANE.posts[p.post]?.kind === 'sight')) is.call = this.keys = 0;
    const hands = Math.min(2, [...world.players.values()].filter((p) => p.awake && !p.bot && !p.dead).length);
    for (const [index, who] of this.setting) {
      const rack = is.racks[index]!;
      if (who.size >= hands) rack.armed = Math.min(1, rack.armed + STEP / B.arms);
      else if (rack.armed < 1) rack.armed = Math.max(0, rack.armed - STEP / B.arms / 4);
    }
    this.setting.clear();
    if (is.doors < 0.4) return;
    const { bay } = FLOORS;
    const over = (x: number, y: number) => x > WALLS.works[1] && x < WALLS.fore[0] && y < bay - 0.06;
    for (const item of world.loose) if (!item.by && over(item.x, item.y)) item.by = BURNT;
    for (const p of world.players.values()) if (!p.adrift && !p.dead && over(p.x, p.y)) this.fallOut(p);
  }

  /** What has been dropped lands, and in the end is heard. */
  private bombard(): void {
    const { is, world } = this;
    for (const c of [...this.coming]) {
      if (c.bang.at > is.clock) continue;
      this.coming.splice(this.coming.indexOf(c), 1);
      this.rolling.push(c.bang);
      const by = world.players.get(c.by);
      for (const mark of struck(c.bang, is.downs)) {
        is.downs = [...is.downs, { mark, at: Math.round(c.bang.at * 100) / 100, way: c.way, seed: c.bang.seed }];
        if (by) world.did(by).flattened++;
      }
    }
    for (const b of [...this.rolling]) {
      const far = Math.hypot(b.x - is.x, is.y, b.z - is.z);
      if ((is.clock - b.at) * 340 < far) continue;
      this.rolling.splice(this.rolling.indexOf(b), 1);
      const hard = Math.min(1.6, Math.cbrt(b.big) * (R.height / Math.max(400, far)));
      if (hard < 0.6 || is.phase !== 'flies') continue;
      is.climb += B.heaves * hard;
      this.shake(0.3 * hard);
      if (hard > 1.2) this.topple(0.8);
    }
  }
  /** Down goes everyone who has hold of nothing. */
  private topple(seconds: number): void {
    for (const p of this.world.players.values()) if (!p.adrift && !p.dead && p.post < 0 && p.ladder < 0 && p.task !== 'hold') this.world.floor(p, seconds, 1, 0);
  }

  /** What the city throws up at her. */
  private defend(): void {
    const { is, world } = this;
    const F = R.flak;
    for (const { shell, far } of this.flak.step(is, is.clock, this.eager)) {
      if (far > F.shakes) continue;
      this.shake(far < F.tears ? 0.7 : 0.45 * (1 - far / F.shakes) + 0.1);
      if (far > F.tears || !world.leaking) continue;
      const engines = is.engines.filter((e) => running(e) && !e.blaze);
      if (engines.length && this.random() < F.engine) engines[Math.floor(this.random() * engines.length)]!.heat = 1;
      else if (world.leaks.length < TUNING.leaks.mostOpen) world.spring(toLocal(this.pose, shell), 1, F.hole, 'flak');
    }
  }

  /** Her own guns. */
  private shoot(): void {
    const { is, world } = this;
    for (const [i, t] of is.turrets.entries()) {
      const by = this.fingers.get(i);
      this.rested[i]! += STEP;
      if (!stepGun(t, !!by, this.rested[i]!)) continue;
      this.rested[i] = 0;
      // Its gunner saw them where they were a moment ago.
      for (const back of [1, 2, 0]) {
        const [bags, foes] = [this.airship.marks(back), this.hunters.marks(back)];
        const marks = [...foes, ...bags];
        const at = under(i, t.aim, t.lift, marks, 0.5);
        if (at < 0) continue;
        const foe = foes[at];
        if (foe) world.did(by!).downed += Number(this.hunters.hit(foe.id));
        else if (this.airship.hit(bags[at - foes.length]!.bag)) world.did(by!).burst++;
        break;
      }
    }
    this.fingers.clear();
  }

  /** The gnomes after her, and those aboard. */
  private repel(): void {
    const { is, world } = this;
    const { copter } = R.foes;
    const torn = (at: Place, size: number) => {
      if (world.leaking && world.leaks.length < TUNING.leaks.mostOpen) world.spring(at, 1, size, 'gnomes');
    };
    for (const { what, foe, engine } of this.hunters.step(is, is.clock, this.eager, world.crew(), world.leaking && !is.decorum && !this.airship.due(is))) {
      const e = is.engines[engine];
      if (what === 'arrives' && e) {
        this.shake(0.6);
        if (!e.gone) Object.assign(e, { heat: 1, blaze: Math.max(e.blaze, R.foes.goose.lights) });
      } else if (what === 'boards') {
        for (let i = 0; i < R.foes.balloon.lands[world.crew() - 1]!; i++) this.intruders.enter(world.loose);
        this.shake(0.15);
      } else if (what === 'burst' && this.random() < copter.hits) {
        this.shake(0.2);
        const near = is.engines.flatMap((m, i) => (running(m) && !m.blaze && Math.sign(PLANE.motors[i]!.z) === Math.sign(foe.z) ? [m] : []));
        if (near.length && world.leaking && this.random() < copter.engine) near[Math.floor(this.random() * near.length)]!.heat = 1;
        else {
          const off = Math.hypot(foe.x, foe.z);
          torn({ x: -2 + (foe.x / off) * 7 + (this.random() - 0.5) * 6, y: 0.3, z: Math.sign(foe.z) * 1.8 }, copter.hole);
        }
      }
    }
    const { decorum } = R;
    const missed = this.airship.step(is, is.clock, this.eager, world.crew(), world.leaking, !is.foes.length);
    if (missed !== null && missed < decorum.shakes) {
      const square = missed < decorum.tears;
      this.shake(square ? 0.9 : 0.4);
      if (square) this.topple(0.8);
      const from = Math.sign(is.decorum?.z ?? 1);
      for (let i = 0; i < (square ? decorum.holes[world.crew() - 1]! : Number(this.random() < decorum.grazes)); i++) torn({ x: this.random() * 17 - 9, y: 0.3, z: from * 1.8 }, decorum.hole);
      const lit = is.engines.filter((e) => running(e) && !e.blaze);
      if (square && lit.length && world.leaking && this.random() < decorum.engine) lit[Math.floor(this.random() * lit.length)]!.heat = 1;
    }
    this.intruders.step(world.loose, world.leaks, (at) => torn(at, R.foes.gnome.hole), (by) => {
      const p = world.players.get(by);
      if (p) world.did(p).evicted++;
    });
    is.stowaways = this.intruders.aboard;
  }

  /** Engines burn, warm up, take fits, catch fire and fall off. */
  private tend(): void {
    const { is, world } = this;
    const idle = is.phase === 'stands';
    for (const [i, e] of is.engines.entries()) {
      freeze(e, is.y, this.eager, STEP);
      if (burnOn(e, idle, this.eager, STEP)) {
        this.shake(0.6);
        this.inside.delete(i);
        continue;
      }
      // Left long enough, it comes in through the wall.
      if (e.blaze > 0.6 && !this.inside.has(i)) {
        this.inside.add(i);
        this.fires.light(CRAWL.x1 - 0.35, FLOORS.wing + 0.01, PLANE.motors[i]!.z);
      }
      if (!e.blaze) this.inside.delete(i);
    }
    if (is.phase !== 'flies') return;
    this.nextFit -= STEP * this.eager;
    if (this.nextFit > 0) return;
    const [least, most] = E.fits as [number, number];
    this.nextFit = least + this.random() * (most - least);
    const well = is.engines.filter((e) => running(e) && !e.fit && !e.blaze);
    if (well.length && world.leaking) well[Math.floor(this.random() * well.length)]!.fit = true;
  }

  /** What the wind does at each hole: draws out whatever lies near it, and in the end whoever stands there with nothing in their grasp. */
  private blow(): void {
    const { world } = this;
    const { holes } = this;
    const H = R.hole;
    for (const h of holes) for (const [n, item] of world.loose.entries()) {
      // A gnome on its own feet holds on.
      if (item.by || h.pull < 0.35 || this.intruders.steady(n)) continue;
      const [dx, dz] = [h.x - item.x, h.z - item.z];
      const away = Math.hypot(dx, dz);
      if (away > 1.7 || Math.abs(h.y - item.y) > 1.8 || away < 0.01) continue;
      if (away < 0.75) item.by = BURNT;
      else Object.assign(item, { still: false, vx: item.vx + (dx / away) * 14 * h.pull * STEP, vz: item.vz + (dz / away) * 14 * h.pull * STEP });
    }
    for (const p of world.players.values()) {
      const held = p.adrift || p.dead || p.climbing > 0 || p.post >= 0 || p.ladder >= 0 || (p.task && p.task !== 'carry');
      const hole = held ? undefined : holes.find((h) => h.pull > H.takes && Math.hypot(h.x - p.x, h.z - p.z) < H.near && Math.abs(h.y - p.y - 0.5) < 1.2);
      if (!hole) {
        this.slipping.delete(p.id);
        continue;
      }
      const long = (this.slipping.get(p.id) ?? 0) + STEP;
      this.slipping.set(p.id, long);
      if (long > H.seconds) this.fallOut(p);
    }
  }

  private fallOut(p: Player): void {
    const { world, is } = this;
    this.slipping.delete(p.id);
    // Whatever it was carrying is somebody's in Grand Pompington now.
    for (const l of world.loose) if (l.by === p.id) l.by = BURNT;
    world.did(p).floored++;
    world.rest(p);
    Object.assign(p, { adrift: true, x: SPAN.aft - R.line.long, y: TOWED + 0.8, z: Math.sign(p.z) * 2, vx: 0, vy: 0, vz: 0, down: 0, crouched: false, post: -1, ladder: -1, load: 0, grounded: false });
    is.lines.push({ id: p.id, long: R.line.long, part: 0 });
  }

  /** Those out behind her: hauled in by whoever is at the stern, the one nearest to parting first, or lost. */
  private tow(): void {
    const { is, world } = this;
    const hands = this.hauling;
    this.hauling = 0;
    for (const line of [...is.lines]) {
      const p = world.players.get(line.id);
      if (p?.adrift && !p.dead) continue;
      is.lines.splice(is.lines.indexOf(line), 1);
    }
    const worst = [...is.lines].sort((a, b) => b.part - a.part)[0];
    for (const line of [...is.lines]) {
      const p = world.players.get(line.id)!;
      if (hands && line === worst) line.long -= R.line.haul * hands * STEP;
      else line.part = Math.min(1, line.part + STEP / R.line.lasts);
      p.x = SPAN.aft - Math.max(0, line.long);
      if (line.long <= 0) Object.assign(p, { adrift: false, x: -12.4, y: 0.15, z: 0, vx: 0, vy: 0, vz: 0, down: Math.round(0.8 / STEP), breath: 1 }), this.slipping.set(p.id, -4);
      else if (line.part >= 1) world.kill(p, 'fell');
      else continue;
      is.lines.splice(is.lines.indexOf(line), 1);
    }
    // What is left of the others goes its own way.
    for (const p of world.players.values()) if (p.dead && p.adrift && p.x > -200) Object.assign(p, { x: p.x - 38 * STEP, y: p.y - 9 * STEP });
  }

  /** She tears by herself, for she is old and mostly bathtubs; and more when she is flown too fast. */
  wear(): { strain: number; pace: number; by: Harm } | null {
    const { is } = this;
    if (is.phase !== 'flies') return null;
    return { strain: Math.max(0, Math.min(1, (is.speed - 48) / 8)), pace: R.hole.pace, by: 'wear' };
  }
  air(): void {}
  breathe(p: Player, under: boolean): Cause | null {
    const smoky = !p.adrift && inSmoke(PLANE, this.fires.smoke, p);
    p.breath = breathe(p.breath, under, 1, STEP, smoky);
    return p.breath > 0 ? null : 'smoked';
  }
  get spare(): boolean {
    return this.is.spares > 0;
  }
  woke(): void {
    this.is.spares--;
  }
  /** Nobody swims out there, and nothing is brought up from it. */
  reach(): void {}
  landed(): void {}

  /** Lets go of one, or finds that it has caught. */
  private release(player: Player | null, index: number): void {
    const { is } = this;
    const id = player?.id ?? 0;
    const drop = letGo(is, index, is, is.clock, ++this.dropped, this.random());
    for (const bang of bangsOf(drop)) this.coming.push({ bang, by: id, way: Math.round(is.heading * 100) / 100 });
    if (player) this.world.did(player).dropped++;
  }

  /** At the bomb sight: F for the doors, a click to drop, W and S for which, and A and D to call to the wheel. */
  private sight(player: Player, on: (bit: number) => number): void {
    const { is } = this;
    const now = [BUTTON.lamp, BUTTON.throw, BUTTON.forward, BUTTON.back].reduce((sum, bit) => sum + on(bit) * bit, 0);
    const fresh = (bit: number) => (now & ~this.keys & bit) !== 0;
    is.call = on(BUTTON.right) - on(BUTTON.left);
    if (fresh(BUTTON.lamp) && is.phase === 'flies') is.opening = !is.opening;
    if (fresh(BUTTON.forward)) choose(is, 1);
    if (fresh(BUTTON.back)) choose(is, -1);
    if (fresh(BUTTON.throw) && is.doors >= 1 && !this.rests) {
      if (is.pick < 0 || !hangs(is.racks[is.pick]!)) choose(is, 1);
      if (is.pick >= 0) {
        this.rests = B.rests;
        if (this.random() < B.jams) {
          is.racks[is.pick]!.jam = true;
          choose(is, 1);
        } else this.release(player, is.pick);
      }
    }
    this.keys = now;
  }

  man(player: Player, on: (bit: number) => number): void {
    const { turret } = PLANE.posts[player.post] ?? {};
    if (turret !== undefined) {
      const { aim, lift, bears } = laidTo(turret, player.yaw, player.pitch);
      Object.assign(this.is.turrets[turret]!, { aim, lift });
      if (bears && on(BUTTON.throw)) this.fingers.set(turret, player);
      return;
    }
    if (PLANE.posts[player.post]?.kind === 'sight') return this.sight(player, on);
    this.helm.side = on(BUTTON.right) - on(BUTTON.left);
    this.helm.ahead = on(BUTTON.forward) - on(BUTTON.back);
    this.world.did(player).steered += STEP;
  }

  splash(p: Player, sin: number, cos: number): void {
    douse(this.world, p, this.fires, sin, cos);
  }

  /** Fuel into an engine, which lights it if it had gone out. */
  feed(player: Player, item: Loose, index: number): boolean {
    const e = this.is.engines[index]!;
    const { burns } = SHAPE[item.kind];
    if (e.gone || !burns || e.fire >= 1) return false;
    item.by = BURNT;
    e.fire = Math.min(1, e.fire + burns);
    this.world.did(player).stoked++;
    return true;
  }

  fit(player: Player, item: Loose, target: Target): void {
    if (target.kind === 'fit') {
      this.world.leaks.find((l) => l.id === target.index)!.needs = null;
      this.world.did(player).fitted++;
    } else if (target.kind !== 'dump') return;
    item.by = BURNT;
  }

  use(player: Player, target: Target): void {
    const { world, is } = this;
    if (target.kind === 'blaze') return beat(world, player, this.fires, target.id);
    if (target.kind === 'store') return this.store(player, target.of);
    if (target.kind === 'hold') {
      player.task = 'hold';
      player.work = 0;
      return;
    }
    if (target.kind === 'line') {
      this.hauling++;
      player.task = 'station';
      player.work = 0;
      world.did(player).hoisted += STEP;
      return;
    }
    if (target.kind === 'pile') {
      world.spent.add(player.id);
      turnPile(is);
      return world.rest(player);
    }
    if (target.kind === 'bomb') return this.handle(player, target.index);
    if (target.kind === 'motor') {
      const e = is.engines[target.index]!;
      // Cool enough already.
      if (e.gone || (!e.blaze && e.heat < E.cooled && !e.fit && e.ice < 0.05)) return world.rest(player);
      player.task = 'station';
      player.work = 0;
      if (e.blaze) {
        e.blaze -= TUNING.fire.beaten * STEP;
        if (e.blaze > 0.12) return;
        Object.assign(e, { blaze: 0, heat: 0.7 });
        world.did(player).doused++;
        return;
      }
      if (e.ice > 0) {
        e.ice = Math.max(0, e.ice - R.ice.chips * STEP);
        if (e.ice > 0 && !e.fit) return;
      }
      e.heat = Math.max(0, e.heat - E.cools * STEP);
      if (e.heat < E.cooled) e.fit = false;
      return;
    }
    if (target.kind !== 'bell') return world.rest(player);
    player.task = 'station';
    player.work += STEP / R.bellSeconds;
    if (player.work < 1) return;
    world.spent.add(player.id);
    world.rest(player);
    this.rung = true;
  }

  /** At a rack: kick loose what has caught, set a fuse, or winch along another. */
  private handle(player: Player, index: number): void {
    const { world, is } = this;
    const rack = is.racks[index]!;
    player.task = 'station';
    if (rack.jam) {
      player.work += STEP / B.kicks;
      if (player.work < 1) return;
      rack.jam = false;
      world.spent.add(player.id);
      world.rest(player);
      // With nothing under it, off it goes, whether or not there is anything down there.
      if (is.doors >= 1) this.release(player, index);
      else if (is.pick < 0) is.pick = index;
      return;
    }
    player.work = 0;
    if (rack.holds === SPECIAL && rack.wound >= 1) {
      if (rack.armed >= 1) return world.rest(player);
      return void this.setting.set(index, (this.setting.get(index) ?? new Set()).add(player.id));
    }
    if (!wind(is, index)) {
      world.spent.add(player.id);
      world.rest(player);
    }
  }

  /** Something off a pile, or back onto it. */
  private store(player: Player, of: Extract<Target, { kind: 'store' }>['of']): void {
    const { world, is } = this;
    const left = of === 'brick' ? 'bricks' : 'boards';
    // E is spent already if it was to put one back, and World has it out of their arms.
    if (world.spent.has(player.id)) return void is[left]++;
    world.spent.add(player.id);
    const free = is[left] > 0 ? PLANE.loose.flatMap((l, n) => (l.stored && l.kind === of && world.loose[n]!.by <= 0 ? [n] : [])) : [];
    // With too many lying about, one that somebody dropped long ago turns out to have been here all along.
    const i = free.find((n) => world.loose[n]!.by === BURNT) ?? free[0] ?? -1;
    if (i < 0) return world.rest(player);
    is[left]--;
    world.rest(player);
    Object.assign(world.loose[i]!, { by: player.id, full: false, still: false });
    player.task = 'carry';
  }
}
