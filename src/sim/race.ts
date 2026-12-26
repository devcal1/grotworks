/**
 * The race: out through the gates of course.ts, round the light, and home, under a rising storm. The sea comes
 * over her sides, sweeps goblins about and off her, and runs below; she founders once her gun deck fills.
 */
import { type Place, type Pose, toWorld, type Waters } from './diving.ts';
import { HULL } from './hull.ts';
import { groundAt, shallows } from './shallows.ts';
import { BERTH, MARKS, passes } from './course.ts';
import { type Gnomes, Rival } from './gnomes.ts';
import { Armoury } from './armoury.ts';
import { type Arms, armed } from './gunnery.ts';
import { type Cause, breathe } from './lungs.ts';
import type { Loose } from './loose.ts';
import type { Mission } from './mission.ts';
import { holdToRepair } from './repair.ts';
import { BUTTON, STEP } from './movement.ts';
import { ride, type Sway } from './ocean.ts';
import { type Haul, heelOf, type Rig, rigged, stepRig, windAt } from './sails.ts';
import { fend, lieTo, shoulder } from './seamanship.ts';
import { BULWARK, DECKS, FLOAT, GUNS, HAWSE, LADDER, MAIN, type Sailing, SHEER, SHIP, seaOn } from './ship.ts';
import type { Target } from './use.ts';
import { capacity, crammed, heightAt, type Slope } from './water.ts';
import type { Harm, Player, World } from './world.ts';
import { TUNING } from '../tuning.ts';

/** What the ship has that the sub does not. Plain data, sent to browsers as it is. */
export interface Ship extends Sailing, Rig, Arms {
  /** How many of MARKS she has passed. */
  passed: number;
  /** The last jolt she took: where on her, how hard, and from what. */
  jolt: { id: number; x: number; y: number; z: number; hard: number; by: 'rock' | 'cable' | 'gnomes' | 'shot' };
  /** The other ship in the race, or null when she sails alone. */
  gnomes: Gnomes | null;
  /** Goblins left in the barrel. There is no tank to run out, so they are counted instead. */
  spares: number;
  /** Seconds the sea has been going, which with `storm` says where every wave is. */
  clock: number;
  /** How wild the weather is, 0 to 1. */
  storm: number;
  /** What each rope at the rail is doing: the goblin it is thrown to, or 0, and how much of the way it has flown. */
  lines: { to: number; part: number }[];
  /** Her anchor: at her bow, down with so many metres of cable out, or lost. */
  anchor: { is: 'home' | 'down' | 'gone'; x: number; z: number; cable: number };
  /** Seconds since she began to go down, or 0. */
  sinking: number;
}
const afloat = (): Ship => ({ spares: TUNING.race.spares, clock: 0, storm: 0, rogue: null, lines: SHIP.lines.map(() => ({ to: 0, part: 0 })), anchor: { is: 'home', x: 0, z: 0, cable: 0 }, sinking: 0, ...BERTH, y: 0, pitch: 0, roll: 0, ...rigged(), ...armed(), passed: 0, jolt: { id: 0, x: 0, y: 0, z: 0, hard: 0, by: 'rock' }, gnomes: null });

export interface Race { title: string; ask: string; from: string; /** For coming home at all, and for being the first home with something from the wreck. */ pay: number; purse: number }
/** What is on the race board. */
export const RACES: Race[] = [
  { title: 'The Lantern Run', ask: 'Round the light and home. First back with wreck loot beats the gnomes to the purse.', from: 'The Harbour Committee', pay: 120, purse: 150 },
];

const R = TUNING.race;
const A = TUNING.anchor;
/** Is the water under a ship's bow shallow enough to anchor in? */
export const canAnchor = (s: Pick<Ship, 'x' | 'z' | 'heading'>) => groundAt(s.x + Math.cos(s.heading) * HAWSE, s.z + Math.sin(s.heading) * HAWSE) > -A.deepest;
/** Places along her sides where the sea may come over, and how much of a side each stands for. */
const RAILS = Array.from({ length: 9 }, (_, i) => -4.1 + i * 1.75);
const SPAN = 1.75;
const SILL = DECKS.top + BULWARK;

/** The sea against her side, as high as it counts for. */
const felt = (sea: number): number => FLOAT + (sea - FLOAT) * R.felt;

export class Racing implements Mission {
  readonly repair = holdToRepair;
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
  /** How many are heaving at the windlass this step, and is the cable still running out? */
  private heaving = 0;
  private running = false;
  /** Who has hold of its bars. */
  private readonly barred = new Set<number>();
  /** When the last jerk came on her cable. */
  private jerked = -Infinity;
  /** Metres a second she truly moved, wind, wave and cable together. */
  private going = { x: 0, z: 0 };
  /** Who has hold of each rope this step, and for how long nobody has. */
  private readonly haulers: number[] = SHIP.lines.map(() => 0);
  private readonly slack: number[] = SHIP.lines.map(() => 0);
  /** Goblins being swept: which way across her, and until when. */
  private readonly swept = new Map<number, { side: number; until: number }>();
  private readonly random: () => number;

  readonly rival: Rival;
  readonly armoury: Armoury;

  constructor(world: World, random: () => number, luck: () => number) {
    this.world = world;
    this.random = random;
    this.rival = new Rival(luck);
    this.is.gnomes = this.rival.is;
    this.armoury = new Armoury(world, this.is, this.rival, random, () => this.going, (what, on) => this.holed(what, on));
    this.rival.fires = (at, way, going, kind) => this.armoury.answer(at, way, going, kind);
    this.rival.sees = () => [...world.players.values()].filter((p) => !p.out && !p.adrift && !p.dead && p.y > DECKS.top - 0.2);
  }

  /** Send the gnomes home, for tests and pictures. */
  alone(): void {
    this.rivalled = false;
    this.is.gnomes = null;
  }
  private rivalled = true;

  get pose(): Pose {
    const { x, z, y, heading, turning } = this.is;
    return { x, z, y: y + HULL.axis - FLOAT, vx: this.going.x, vy: 0, vz: this.going.z, heading, turning };
  }
  get sea(): Waters {
    return shallows(this.is);
  }

  /** Lie still in open water, for tests and pictures. */
  hold(at = { x: 0, z: 0, heading: 0 }): void {
    this.held = true;
    this.alone();
    Object.assign(this.is, at);
  }

  reset(): void {
    Object.assign(this.is, afloat(), this.held && { heading: 0 });
    this.rival.reset();
    if (this.rivalled) this.is.gnomes = this.rival.is;
    this.nextGust = TUNING.sailing.gust.first;
    this.struck = this.jerked = -Infinity;
    this.heaving = 0;
    this.running = false;
    this.going = { x: 0, z: 0 };
    this.sway = { y: 0, pitch: 0, roll: 0 };
    this.out = 0;
    this.rung = false;
    this.shipped = 0;
    this.nextRogue = TUNING.ocean.rogue.first;
    this.swept.clear();
    this.armoury.reset();
    this.haulers.fill(0);
    this.slack.fill(0);
  }

  idle(): void {
    const { is } = this;
    is.clock += STEP;
    const T = TUNING.race;
    const part = Math.max(0, Math.min(1, (this.out - T.fairSeconds) / T.buildSeconds));
    is.storm = this.weather ?? part * part * (3 - 2 * part);
    if (is.gnomes) this.rival.ride(is);
    ride(is, this.sway, is.clock, is.storm, STEP, (this.world.volumes.reduce((sum, v) => sum + v, 0) + this.world.voyage.cargo) * R.settles + is.sinking * R.sinks, is.rogue, heelOf(is, is.heading, is.clock, is.storm));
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
    if (is.gnomes) this.rival.step(is, this.world.crew());
    this.armoury.step();
    this.squall();
    if (is.passed >= MARKS.length) return this.finish();
    if (this.rung) return this.world.restart(true);
    if (this.breaking) {
      this.brew();
      this.ship();
      this.sweep();
    }
    this.barred.clear();
    this.float();
    this.haul();
    this.jerk();
    this.world.divers.step();
    this.stray();
    this.founder();
  }

  /** Over the line. The purse is for whoever is first with something from the wreck, and the gnomes always have something. */
  private finish(): void {
    const { is, world } = this;
    const { pay, purse } = RACES[Math.max(0, world.trip.job)]!;
    const { gnomes } = is;
    const won = !gnomes?.home && world.trip.stowed.length > 0;
    world.finish((p) => p.adrift || p.out, { pay, purse: won ? purse : 0, gnomes: gnomes && { home: gnomes.home && Math.round(gnomes.home), loot: gnomes.loot } });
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
    this.moor(from);
    this.ground();
    this.going = { x: (is.x - from.x) / STEP, z: (is.z - from.z) / STEP };
    if (is.passed < MARKS.length && passes(MARKS[is.passed]!, from, is)) is.passed++;
  }
  /** Sails lost so far. */
  splits = 0;

  /** Her anchor, if it is down: it holds her, swings her bow to it, and drags when the wind is too much for it. */
  private moor(from: { x: number; z: number }): void {
    const { is } = this;
    const { anchor } = is;
    const hands = this.heaving;
    this.heaving = 0;
    if (anchor.is !== 'down') return;
    const bow = { x: is.x + Math.cos(is.heading) * HAWSE, z: is.z + Math.sin(is.heading) * HAWSE };
    const far = Math.hypot(bow.x - anchor.x, bow.z - anchor.z);
    if (this.running) {
      anchor.cable = Math.min(A.scope, anchor.cable + A.runs * STEP);
      this.running = anchor.cable < A.scope;
    }
    // Nobody puts a hand to it while it is still running out.
    else if (hands) {
      anchor.cable -= hands * (far < anchor.cable - 0.5 ? A.slack : A.heaves) * STEP;
      if (anchor.cable < 1.5) {
        Object.assign(anchor, { is: 'home', cable: 0 });
        // Whoever is still heaving would only let it go again.
        for (const id of this.barred) this.world.spent.add(id);
        return;
      }
    }
    lieTo(is, anchor, from);
  }

  /** A squall or a great wave comes up hard on the cable, and tears the salvage rope out of a diver's hands. */
  private jerk(): void {
    const { is, world } = this;
    if (is.anchor.is !== 'down') return;
    const hit = [is.gust?.at, is.rogue?.at].find((at) => at !== undefined && at > this.jerked && is.clock >= at);
    if (hit === undefined) return;
    this.jerked = hit;
    is.jolt = { id: is.jolt.id + 1, x: HAWSE - 1, y: DECKS.gun + 0.6, z: 0, hard: 0.7, by: 'cable' };
    const diver = world.players.get(world.voyage.snatch());
    if (diver) diver.vy += 2.5;
  }

  /** Nobody waits for ever. */
  private stray(): void {
    for (const p of this.world.players.values()) if (p.out && !p.dead && Math.hypot(p.x - this.is.x, p.z - this.is.z) > R.strays) this.world.kill(p, 'left');
  }

  /** Rock is harder than she is, and the gnomes' ship about as hard. */
  private ground(): void {
    const { is } = this;
    fend(is, (hard, along, across) => this.knock(hard, along, across, 'rock'));
    if (!is.gnomes || this.held) return;
    const met = shoulder(is, this.rival.is, TUNING.gnomes.size);
    if (!met || met.hard < TUNING.course.hard) return;
    this.rival.knock();
    this.knock(met.hard, met.along, met.across, 'gnomes');
  }

  /** One of the gnomes' balls has come aboard. */
  private holed(what: 'hull' | 'sail', on: { x: number; y: number; z: number }): void {
    const { is, world } = this;
    if (what === 'sail') return void (is.torn = 1);
    is.jolt = { id: is.jolt.id + 1, x: on.x, y: on.y, z: on.z, hard: 1.5, by: 'shot' };
    if (world.leaking) world.spring(on, 1, 0.1, 'gnomes');
    for (const p of world.players.values()) if (!p.adrift && !p.out && p.task !== 'hold' && Math.hypot(p.x - on.x, p.y - on.y, p.z - on.z) < 3) world.floor(p, 1.3, 0, -Math.sign(on.z) * 3);
  }

  /** Something hard has hit her side. */
  private knock(hard: number, along: number, across: number, by: 'rock' | 'gnomes'): void {
    const { is, world } = this;
    const C = TUNING.course;
    if (is.clock - this.struck < C.mercy) return;
    this.struck = is.clock;
    const at = { x: along, y: DECKS.gun + 0.6, z: across };
    is.jolt = { id: is.jolt.id + 1, ...at, hard, by };
    const [least, most] = C.leaks as [number, number];
    // Timber gives, and so do gnomes.
    if (world.leaking) world.spring(at, by === 'gnomes' ? 1 : Math.min(most, least + Math.floor(hard / 2.5)), 0.12 + hard * 0.04, by);
    for (const p of world.players.values()) if (!p.adrift && !p.out && p.task !== 'hold') world.floor(p, 1.1, 0, 0);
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
    const waves = R.ships * (1 - R.flare * met ** 2 * (is.anchor.is === 'down' ? 1 : Math.min(1, is.speed / TUNING.sailing.answers))) * R.crewed[world.crew() - 1]! * world.dials.water;
    for (const x of RAILS) for (const side of [-1, 1]) {
      const z = side * SHEER.halfAt(x, DECKS.top);
      const sea = felt(seaOn(is, x, z));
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
    if (is.guns.some((g) => g.port)) volumes[GUNS] = Math.min(crammed(SHIP.rooms[GUNS]!), volumes[GUNS]! + this.armoury.leak());
    this.shipped += gain * STEP;
    volumes[MAIN] = Math.max(0, Math.min(crammed(share), volumes[MAIN]! + (gain - loss) * STEP));
  }

  /** Whoever a wave catches on the open deck with nothing in their grasp goes with it, and maybe over the side. */
  private sweep(): void {
    const { is, world } = this;
    const S = R.sweep;
    for (const p of world.players.values()) {
      if (p.adrift || p.out || p.climbing > 0 || p.x < SHIP.rooms[MAIN]!.x0 || p.x > SHIP.rooms[MAIN]!.x1 || p.y < DECKS.top - 0.1 || p.y > DECKS.top + 1.3) continue;
      const half = SHEER.halfAt(p.x, DECKS.top);
      const [port, starboard] = [-1, 1].map((side) => felt(seaOn(is, p.x, side * half)) - SILL) as [number, number];
      const over = Math.max(port, starboard);
      const caught = this.swept.get(p.id);
      // The windlass's bars are as good a thing to hang on to as any.
      if (over > S.at && p.task !== 'hold' && !this.barred.has(p.id) && p.ladder < 0 && p.post < 0) {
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
    return { strain: this.is.storm, pace: R.leaks[this.world.crew() - 1]! * (this.is.anchor.is === 'down' ? A.eases : 1), by: 'waves' };
  }

  /** There is air enough for everything but diving, and a bellows for that. */
  air(everyone: Player[]): void {
    this.world.divers.fill(everyone);
  }

  breathe(p: Player, drowning: boolean): Cause | null {
    const under = drowning || p.out;
    if (under && this.world.divers.helmet(p)) return null;
    p.breath = breathe(p.breath, under, 1, STEP);
    return p.breath <= 0 ? 'drowned' : null;
  }

  get spare(): boolean {
    return this.is.spares > 0 && !this.is.sinking;
  }

  woke(): void {
    this.is.spares--;
  }

  reach(player: Player, target: Target | null): void {
    this.world.divers.handle(player, target);
  }

  landed(): void {}

  /** Down the rope ladder, or up it. */
  private over(player: Player): void {
    const { world } = this;
    if (player.out) {
      player.task = 'station';
      player.work += STEP / R.climbs;
      if (player.work < 1) return;
      Object.assign(player, { out: false, x: LADDER.x, y: DECKS.top + 0.05, z: LADDER.z + 0.7, vx: 0, vy: 0, vz: 0, yaw: player.yaw + this.is.heading, breath: 1 });
    } else if (player.suit >= 0) {
      const at: Place = toWorld(this.pose, { ...LADDER.foot, y: LADDER.foot.y - 1.6 });
      Object.assign(player, { out: true, ...at, vx: 0, vy: -1, vz: 0, yaw: player.yaw - this.is.heading, grounded: false, crouched: false, ladder: -1 });
    }
    world.spent.add(player.id);
    world.rest(player);
  }

  /** At the windlass: let go, heave in, or cut. */
  private windlass(player: Player, cutting: boolean): void {
    const { is, world } = this;
    const { anchor } = is;
    if (anchor.is === 'gone' || (anchor.is === 'home' && (cutting || !canAnchor(is)))) return world.rest(player);
    player.task = 'station';
    if (anchor.is === 'down' && !cutting) {
      this.heaving++;
      this.barred.add(player.id);
      player.work = Math.max(0, Math.min(1, 1 - anchor.cable / A.scope));
      world.did(player).hoisted += STEP;
      return;
    }
    player.work += STEP / (cutting ? A.cuts : A.drops);
    if (player.work < 1) return;
    if (cutting) anchor.is = 'gone';
    else {
      Object.assign(anchor, { is: 'down', x: is.x + Math.cos(is.heading) * HAWSE, z: is.z + Math.sin(is.heading) * HAWSE, cable: 2 });
      this.running = true;
    }
    world.spent.add(player.id);
    world.rest(player);
  }

  feed(player: Player, item: Loose, index: number): boolean {
    return this.armoury.feed(player, item, index);
  }

  use(player: Player, target: Target, raking: boolean): void {
    if (this.armoury.use(player, target, raking)) return;
    if (target.kind === 'anchor') return this.windlass(player, raking);
    if (target.kind === 'pot') return this.over(player);
    if (target.kind === 'suit') return this.world.divers.dress(player, target.index);
    if (target.kind === 'winch') return void this.world.divers.wind(player);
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
    const { gun, thrower } = SHIP.posts[player.post]!;
    if (gun !== undefined || thrower !== undefined) return this.armoury.man(player, on);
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
