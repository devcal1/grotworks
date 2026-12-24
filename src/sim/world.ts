import { TUNING } from '../tuning.ts';
import { burn, type Craft, type Hands, handle, launch, listen, MIDDLE, powerOf, sendPing, stepCraft, type Strike } from './craft.ts';
import { findSpot, inflow, inJet, type Leak, type Patch, spotOn } from './damage.ts';
import { Director } from './director.ts';
import { outOf } from './hull.ts';
import { fromSub, type Hunter, Prowler, type Quarry } from './hunter.ts';
import { type Creature, Wildlife } from './wildlife.ts';
import { type Octopus, octopusAt, Octopuses } from './octopus.ts';
import { type Shark, Sharks } from './sharks.ts';
import { type Level, LOW, POT, SUB } from './level.ts';
import { BURNT, canCarry, hurl, laid, type Loose, SHAPE, stepLoose } from './loose.ts';
import { aboard, canLeave, LOCK_STEPS, splash, WAIST } from './diving.ts';
import { breathe, type Cause, headUnder, used } from './lungs.ts';
import { type Body, BUTTON, CLIMB_STEPS, type Input, STEP, stepBody, type Surroundings } from './movement.ts';
import { holdToRepair, type Repair } from './repair.ts';
import { findTarget } from './use.ts';
import { ASHORE } from './hull.ts';
import { SALVAGE } from './salvage.ts';
import { blankTally, type Tally, type Trip, Voyage } from './voyage.ts';
import { crammed, flow, roomAt, type Flooding, levelOf, shutBox, surroundings, type Slope } from './water.ts';

export interface Player extends Body {
  id: number;
  /** Which of the crew's looks this goblin wears; unique within the crew. */
  look: number;
  /** What its player goes by, or empty. */
  name: string;
  /** False while the player's connection is down and the goblin is asleep. */
  awake: boolean;
  /** Last input applied, so the player's browser knows which predictions are settled. */
  seq: number;
  /** What its hands are doing. */
  task: 'hammer' | 'station' | 'carry' | null;
  /** How far through heaving a hatch it is, 0 to 1. */
  work: number;
  /** 1 with full lungs, 0 is death. */
  breath: number;
  dead: Cause | null;
  /** Seconds until a dead goblin's player gets another. */
  back: number;
  /** Is its diving lantern lit? */
  lamp: boolean;
  /** Has it one of the harpoons? */
  armed: boolean;
  /** Steps left of a stab with it. */
  jab: number;
}

/** What opened a leak: old age, the weight of the sea, a rock, the hunter, or an octopus. */
export type Harm = 'wear' | 'depth' | 'rock' | 'beast' | 'arms';

/** How one of the pumps is doing. */
export interface Pumping {
  /** Is anyone turning its crank? */
  on: boolean;
  /** How much it is lifting, as a share of the most it can. 0 is sucking air. */
  flow: number;
  /** The room it draws from, and the tonnes of water left there. */
  room: number;
  left: number;
}

/** Live adjustments to how hard the game is, each a multiple of what tuning.ts says. For playtests. */
export interface Dials {
  /** How often leaks open. */
  leaks: number;
  /** How fast they pour. */
  water: number;
  /** How long the oxygen lasts. */
  air: number;
  /** How often the hunter comes and how quickly noise rouses it. 0 sends it away. */
  hunter: number;
}
export const DIALS: Dials = { leaks: 1, water: 1, air: 1, hunter: 1 };
/** The least and most each may be. */
export const DIAL_RANGE: Record<keyof Dials, [number, number]> = { leaks: [0, 3], water: [0.25, 3], air: [0.25, 4], hunter: [0, 3] };

/** How a dive ended, for the crew to argue over. */
export interface Loss {
  seconds: number;
  /** Every death in order. `room` is an index, -1 in a doorway, or -2 outside. */
  deaths: { look: number; cause: Cause; room: number; at: number }[];
  mended: number;
  /** Spare goblins used. */
  woken: number;
  /** The leak that let in the most water: tonnes, and seconds open. */
  worst: { room: number; tonnes: number; seconds: number; mended: boolean; by: Harm } | null;
  /** Brass that was in the hold. */
  sunk: number;
  /** Who has asked for another dive, and whether anyone would sooner go back to the dock. */
  ready: number[];
  ashore: boolean;
}

/** Everything about the sub that changes. Plain data, sent to browsers as it is. */
export interface Sub extends Flooding {
  leaks: Leak[];
  loose: Loose[];
  /** Turns of each pump's crank so far. */
  cranks: number[];
  pumps: Pumping[];
  /** What is left in the oxygen tank, 0 to 1. */
  air: number;
  /** Counts up each time the crew starts again. */
  dive: number;
  /** Set once the whole crew is dead. */
  loss: Loss | null;
  craft: Craft;
  /** Where the hull is about to give, while it creaks. */
  omen: { x: number; y: number; z: number } | null;
  hunter: Hunter;
  /** Whatever else is near. */
  wild: Creature[];
  octopuses: Octopus[];
  sharks: Shark[];
  /** Air in each diving suit, 0 to 1. */
  suits: number[];
  trip: Trip;
  dials: Dials;
}

export interface WorldOptions {
  level?: Level;
  random?: () => number;
  repair?: Repair;
  /** Begin at the dock, and go back to it. Otherwise every dive starts already under way. */
  docked?: boolean;
}

const laidOut = (level: Level): Loose[] => level.loose.map(laid);
const round = (n: number, places = 1000) => Math.round(n * places) / places;
const N = TUNING.net;
const ENGINE = SUB.rooms.findIndex((r) => r.name === 'engine');
const JAB_STEPS = Math.round(TUNING.harpoon.rest / STEP);
/** While this many steps or more are left, the point is out in front. */
const JAB_OUT = JAB_STEPS - Math.round(TUNING.harpoon.out / STEP);
const LOCK = SUB.rooms.findIndex((r) => r.name === 'lock');

interface InputQueue {
  waiting: Input[];
  /** Holding back until a small cushion has built up. */
  filling: boolean;
  starved: number;
  cushion: number;
  /** Steps since the queue last ran dry. */
  steady: number;
}

const freshQueue = (starved = 0): InputQueue => ({
  waiting: [], filling: true, starved, cushion: N.inputCushion, steady: 0,
});

/** The whole game state and its rules. Knows nothing of networks, clocks or rendering. */
export class World {
  readonly level: Level;
  readonly players = new Map<number, Player>();
  tick = 0;
  private readonly queues = new Map<number, InputQueue>();
  /** What each player was last pressing, for the recorder. */
  readonly pressed = new Map<number, number>();
  private nextId = 1;

  readonly leaks: Leak[] = [];
  readonly patches: Patch[] = [];
  readonly loose: Loose[];
  readonly open: boolean[];
  /** Cubic metres of water in each room. */
  readonly volumes: number[];
  readonly cranks: number[];
  readonly pumps: Pumping[];
  /** Tonnes each pump has lifted this step, or null if nobody is at it. */
  private readonly lifted: (number | null)[];
  /** How the sub leans under the weight of that water. */
  readonly slope: Slope = { x: 0, z: 0 };
  /** Which side the water came in on: -1 port, 1 starboard, and anywhere between. */
  private lopsided = 0;
  /** Turn off to keep new leaks from starting. For tests and pictures. */
  leaking = true;
  /** Turn off to keep goblins from running out of breath. For tests and pictures. */
  mortal = true;
  /** Turn off to keep the hunter where it is. For tests and pictures. */
  prowling = true;
  /** Turn off to keep other creatures away. For tests and pictures. */
  teeming = true;
  wildlife: Wildlife;
  /** Turn off to keep octopuses from coming, and sharks after them. For tests and pictures. */
  clingy = true;
  octopuses: Octopuses;
  sharks: Sharks;
  air = 1;
  dive = 1;
  loss: Loss | null = null;
  readonly voyage = new Voyage();
  private readonly docked: boolean;
  /** How deep this dive has been. */
  private deepest = 0;
  /** What each player has done this dive. */
  readonly tally = new Map<number, Tally>();
  private diveStart = 0;
  private lostAt = 0;
  private deaths: Loss['deaths'] = [];
  private woken = 0;
  /** Air left in each diving suit. */
  readonly suits: number[];
  /** What each leak of this dive has done so far. */
  readonly harm = new Map<number, { room: number; born: number; ended: number; tonnes: number; by: Harm }>();
  craft = launch();
  private omen: ReturnType<typeof findSpot> = null;
  private prowler: Prowler;
  director = new Director();
  /** Kept from one dive to the next. */
  dials: Dials = { ...DIALS };
  /** Noise that is dying away, and noise made this step. */
  private racket = 0;
  private bustle = 0;
  private knockRest = 0;
  /** What the pilot's and the engineer's hands did this step. */
  private hands: Hands | null = null;
  private around: Surroundings;
  private nextLeak: number;
  private leakId = 1;
  private readonly random: () => number;
  private readonly repair: Repair;
  /** Steps before each goblin can be knocked over again. */
  private readonly mercy = new Map<number, number>();
  /** Goblins that must let go of E before they start another hatch. */
  private readonly spent = new Set<number>();
  /** Who had the lamp key down last step. */
  private readonly lamps = new Set<number>();

  constructor({ level = SUB, random = Math.random, repair = holdToRepair, docked = false }: WorldOptions = {}) {
    this.docked = docked;
    this.nextLeak = docked ? TUNING.voyage.grace : TUNING.leaks.first;
    this.level = level;
    this.random = random;
    this.repair = repair;
    this.prowler = new Prowler(random);
    this.wildlife = new Wildlife(random);
    this.octopuses = new Octopuses(random);
    this.sharks = new Sharks(random);
    this.open = level.hatches.map(() => true);
    this.volumes = level.rooms.map(() => 0);
    this.cranks = level.pumps.map(() => 0);
    this.pumps = level.pumps.map(({ room }) => ({ on: false, flow: 0, room: Math.max(0, room), left: 0 }));
    this.lifted = level.pumps.map(() => null);
    this.suits = level.pegs.map(() => 1);
    this.around = surroundings(level, this.flooding(), this.craft);
    this.loose = laidOut(level);
    if (docked) {
      this.voyage.is.phase = 'dock';
      this.craft = launch(TUNING.voyage.top, 0);
    }
  }

  private get trip(): Trip {
    return this.voyage.is;
  }

  private did(p: Player): Tally {
    let t = this.tally.get(p.id);
    if (!t) this.tally.set(p.id, t = blankTally(p.look));
    return t;
  }

  get hunter(): Hunter {
    return this.prowler.is;
  }

  flooding(): Flooding {
    return { open: this.open, slope: { x: round(this.slope.x, 1e4), z: round(this.slope.z, 1e4) }, levels: this.level.rooms.map((r, i) => round(levelOf(r, this.volumes[i]!), 1e4)) };
  }

  /** What browsers are sent. Rounded, because most of a long number is wasted on the wire. */
  sub(): Sub {
    return {
      ...this.flooding(),
      cranks: this.cranks.map((c) => round(c)),
      pumps: this.pumps.map((p) => ({ ...p, flow: round(p.flow, 100), left: round(p.left, 10) })),
      air: round(this.air, 1e4),
      dive: this.dive,
      loss: this.loss,
      craft: this.craftSent(),
      omen: this.omen && { x: round(this.omen.x), y: round(this.omen.y), z: round(this.omen.z) },
      hunter: this.hunterSent(),
      wild: this.wildlife.all.map((w) => ({ ...w, x: round(w.x, 100), y: round(w.y, 100), z: round(w.z, 100), heading: round(w.heading), pitch: round(w.pitch, 100), size: round(w.size, 100) })),
      octopuses: this.octopuses.all.map((o) => ({ ...o, far: round(o.far, 100) })),
      sharks: this.sharks.all.map((s) => ({ ...s, x: round(s.x, 100), y: round(s.y, 100), z: round(s.z, 100), heading: round(s.heading), pitch: round(s.pitch) })),
      suits: this.suits.map((s) => round(s)),
      trip: this.tripSent(),
      dials: this.dials,
      leaks: this.leaks.map((l) => ({ ...l, x: round(l.x), y: round(l.y), z: round(l.z), yaw: round(l.yaw), tilt: round(l.tilt), size: round(l.size), fixed: round(l.fixed) })),
      loose: this.loose,
    };
  }

  private tripSent(): Trip {
    const { trip } = this;
    return {
      ...trip, going: trip.going && round(trip.going, 10), wound: round(trip.wound), rope: { ...trip.rope, x: round(trip.rope.x, 100), y: round(trip.rope.y, 100), z: round(trip.rope.z, 100), long: round(trip.rope.long, 100) },
      pieces: trip.pieces.map((p) => ({ ...p, x: round(p.x, 100), y: round(p.y, 100), z: round(p.z, 100) })),
    };
  }

  private hunterSent(): Hunter {
    const h = this.hunter;
    return { ...h, x: round(h.x), y: round(h.y), z: round(h.z), vx: round(h.vx, 100), vy: round(h.vy, 100), vz: round(h.vz, 100), heading: round(h.heading), interest: round(h.interest, 100) };
  }

  private craftSent(): Craft {
    const c = this.craft;
    const fine = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, heading: 0, turning: 0, wheel: 0, throttle: 0, ballast: 0, turns: 0, fire: 0, strain: 0, noise: 0 };
    for (const k of Object.keys(fine) as (keyof typeof fine)[]) fine[k] = round(c[k], 1e4);
    return { ...c, ...fine, ping: c.ping && { ...c.ping, age: round(c.ping.age) }, heard: c.heard.map((h) => ({ ...h, bearing: round(h.bearing, 100), loud: round(h.loud, 100) })) };
  }

  addPlayer(): Player {
    const taken = new Set([...this.players.values()].map((p) => p.look));
    let look = 0;
    while (taken.has(look)) look++;
    const spawns = this.trip.phase === 'dock' ? this.level.dock.spawns : this.level.spawns;
    const spawn = spawns[look % spawns.length]!;
    const player: Player = {
      id: this.nextId++, look, name: '', awake: true, seq: 0,
      x: spawn.x, y: spawn.y, z: spawn.z, vx: 0, vy: 0, vz: 0,
      yaw: spawn.yaw, pitch: 0, crouched: false, grounded: true, down: 0, climbing: 0, post: -1, ladder: -1, out: false, lock: 0, suit: -1, load: 0,
      task: null, work: 0, breath: 1, dead: null, back: 0, lamp: false, armed: false, jab: 0,
    };
    this.players.set(player.id, player);
    this.queues.set(player.id, freshQueue());
    return player;
  }

  rename(id: number, name: string): void {
    const player = this.players.get(id);
    if (player) player.name = name;
  }

  removePlayer(id: number): void {
    this.players.delete(id);
    this.queues.delete(id);
    this.pressed.delete(id);
    this.mercy.delete(id);
    this.spent.delete(id);
    this.voyage.letGo(id);
  }

  /** Mark a player's connection as up or down. Either way its input numbering starts afresh. */
  setAwake(id: number, awake: boolean): void {
    const player = this.players.get(id);
    if (!player) return;
    player.awake = awake;
    player.seq = 0;
    player.post = -1;
    this.rest(player);
    this.queues.set(id, freshQueue(awake ? 0 : N.starvedSteps));
  }

  queueInput(id: number, input: Input): void {
    const queue = this.queues.get(id);
    const player = this.players.get(id);
    if (!queue || !player?.awake) return;
    const last = queue.waiting.at(-1)?.seq ?? player.seq;
    if (input.seq <= last) return;
    queue.waiting.push(input);
    if (queue.waiting.length > N.maxQueuedInputs) queue.waiting.shift();
  }

  step(): void {
    this.tick++;
    this.around = surroundings(this.level, this.flooding(), this.craft);
    this.hands = null;
    this.bustle = 0;
    for (const player of this.players.values()) this.stepPlayer(player);
    // With everyone's connection down, the sea waits for them.
    if (![...this.players.values()].some((p) => p.awake)) return;
    if (this.trip.phase === 'dock') return this.stepDock();
    if (this.trip.phase === 'home') return this.stepHome();
    this.stepSub();
    this.stepSalvage();
    this.stepHunter();
    this.stepArms();
    this.stepLeaks();
    this.stepWater();
    this.stepJets();
    if (this.mortal) this.stepLungs();
    if (this.loss) this.stepLoss();
    this.stepThings();
  }

  /** Everything lying about, being carried or in the air, and whoever is in the way. */
  private stepThings(): void {
    const T = TUNING.throwing;
    for (const { item, id, speed, vx, vz } of stepLoose(this.loose, [...this.players.values()].filter((p) => !p.out), this.around, this.tick * STEP)) {
      this.racket += speed * T.noise * (SHAPE[item.kind].heavy ? 1.6 : 1);
      const hit = id !== null && this.players.get(id);
      if (!hit || (this.mercy.get(hit.id) ?? 0) > 0) continue;
      const thrower = this.players.get(item.thrown);
      if (thrower) this.did(thrower).pelted++;
      this.did(hit).floored++;
      Object.assign(hit, { post: -1, down: Math.round(T.downSeconds / STEP), vx: hit.vx + vx * T.push, vz: hit.vz + vz * T.push });
      this.mercy.set(hit.id, hit.down + Math.round(TUNING.leaks.mercySeconds / STEP));
      this.rest(hit);
    }
    for (const p of this.players.values()) if (p.load === 4 && !this.loose.some((l) => l.by === p.id)) p.load = 0;
  }

  /** With something in its arms: E puts it down or feeds it to the fire, and a click throws it. */
  private carry(player: Player, item: Loose, buttons: number): void {
    this.rest(player);
    player.task = 'carry';
    player.load = SHAPE[item.kind].heavy ? 4 : 0;
    if (buttons & BUTTON.throw) {
      hurl(item, player);
      player.load = 0;
      return this.rest(player);
    }
    if (!(buttons & BUTTON.use) || this.spent.has(player.id)) return;
    this.spent.add(player.id);
    const target = findTarget(this.level, this.leaks, player, { trip: this.trip, craft: this.craft, id: player.id, loose: this.loose, octopuses: this.octopuses.all });
    player.load = 0;
    this.rest(player);
    if (target?.kind === 'burn') {
      item.by = BURNT;
      this.craft.fire = Math.min(1, this.craft.fire + SHAPE[item.kind].burns!);
      this.did(player).stoked++;
    } else Object.assign(item, { by: 0, still: false, vx: player.vx, vy: 0, vz: player.vz });
  }

  /** Waiting to cast off: a job taken, and goblins aboard. */
  private stepDock(): void {
    const { trip } = this;
    const V = TUNING.voyage;
    const awake = [...this.players.values()].filter((p) => p.awake);
    const ashore = awake.filter((p) => p.x > ASHORE).length;
    if (trip.job < 0 || ashore === awake.length) return void (trip.going = null);
    trip.going = Math.min(trip.going ?? V.patience, ashore ? Infinity : V.castOff) - STEP;
    if (trip.going > 0) return;
    trip.going = null;
    trip.phase = 'dive';
    this.diveStart = this.tick;
    for (const p of this.players.values()) if (p.x > ASHORE) this.board(p);
  }

  /** In through the top hatch. */
  private board(p: Player): void {
    const { aboard } = this.level;
    Object.assign(p, aboard[p.look % aboard.length]!, { vx: 0, vy: 0, vz: 0, grounded: true, crouched: false, pitch: 0 });
    this.rest(p);
  }

  private stepHome(): void {
    const { ready } = this.trip.result!;
    const awake = [...this.players.values()].filter((p) => p.awake);
    if (awake.every((p) => ready.includes(p.id)) || (this.tick - this.lostAt) * STEP > TUNING.wipe.longest * 2) this.restart(true);
  }

  /** Pieces held, hauled and sinking; and whether the sub has brought them home. */
  private stepSalvage(): void {
    const { craft, voyage } = this;
    const V = TUNING.voyage;
    const divers = [...this.players.values()];
    const landed = voyage.step(craft, divers, this.winding);
    this.winding = false;
    if (landed !== null) this.land(landed);
    for (const p of divers) if (p.out && !p.dead) this.did(p).outside += STEP;
    this.deepest = Math.min(this.deepest, craft.y);
    if (this.loss || craft.y < V.surface || this.deepest > V.deep) return;
    this.lostAt = this.tick;
    voyage.finish({
      seconds: Math.round(this.seconds), mended: this.patches.length, woken: this.woken,
      left: divers.filter((p) => p.out && !p.dead).map((p) => p.look),
      tally: divers.map((p) => this.did(p)).map((t) => Object.fromEntries(Object.entries(t).map(([k, v]) => [k, Math.round(v)])) as unknown as Tally),
    });
    for (const p of divers) this.spent.add(p.id);
  }
  /** Is anyone at the winch this step? */
  private winding = false;

  /** Something has come down the chute into the hold. */
  private land(index: number): void {
    const { heavy, shape } = SALVAGE[index]!;
    this.racket += TUNING.noise.thump * (heavy ? 2 : 1);
    if (shape === 'flask') this.air = Math.min(1, this.air + TUNING.salvage.flask);
  }

  /** How many are aboard, for scaling trouble. Someone whose connection is down does not count. */
  private crew(): number {
    return Math.min(4, Math.max(1, [...this.players.values()].filter((p) => p.awake).length));
  }

  private get seconds(): number {
    return (this.tick - this.diveStart) * STEP;
  }

  private stepLungs(): void {
    const everyone = [...this.players.values()];
    // Divers bring their own.
    const living = everyone.filter((p) => !p.dead && !p.out);
    this.fillSuits(everyone);
    if (!this.loss) this.air = Math.max(0, this.air - used(living.length, living.filter((p) => p.task && p.post < 0).length, everyone.length, STEP / this.dials.air));

    for (const p of everyone) {
      if (p.dead) {
        // Limp for good. Topped up each step, so a browser guessing ahead agrees.
        p.down = 60;
        p.back = Math.max(0, p.back - STEP);
        continue;
      }
      if (p.climbing > 0) continue;
      const under = p.out || p.lock !== 0 || headUnder(p, this.around.waterAt(p.x, p.y, p.z));
      const suited = this.suits[p.suit] ?? 0;
      if (suited > 0 && (under || this.air <= 0)) {
        // The helmet takes over wherever the sub's air will not do.
        const work = p.out ? splash(p, this.craft) / TUNING.diver.noise : 0;
        this.suits[p.suit] = Math.max(0, suited - (STEP / TUNING.diver.airSeconds) * (1 + work * TUNING.diver.effort));
        p.breath = breathe(p.breath, false, 1, STEP);
        continue;
      }
      p.breath = breathe(p.breath, under, p.out ? 1 : this.air, STEP);
      if (p.breath <= 0) this.kill(p, under ? 'drowned' : 'choked');
    }
    if (this.loss) return;
    if (everyone.every((p) => p.dead || !p.awake)) return this.lose();
    // One at a time out of the barrel, and nobody at all without air to wake them.
    if (this.air <= 0 || everyone.some((p) => p.climbing > 0)) return;
    const next = everyone.find((p) => p.dead && p.back <= 0);
    if (next) this.wake(next);
  }

  /** Suits on their pegs fill from the sub's tank. */
  private fillSuits(everyone: Player[]): void {
    const D = TUNING.diver;
    for (const [i, air] of this.suits.entries()) {
      if (air >= 1 || this.air <= 0 || everyone.some((p) => p.suit === i)) continue;
      const more = Math.min(1 - air, STEP / D.fillSeconds);
      this.suits[i] = air + more;
      this.air = Math.max(0, this.air - more * D.fillAir);
    }
  }

  private kill(p: Player, cause: Cause): void {
    this.did(p).deaths++;
    this.voyage.letGo(p.id);
    p.load = 0;
    // The harpoon finds its own way back to the rack. Nobody asks.
    p.armed = false;
    p.jab = 0;
    p.dead = cause;
    p.breath = 0;
    p.back = TUNING.spares.seconds;
    p.down = 60;
    p.crouched = false;
    p.post = p.ladder = -1;
    p.lock = 0;
    if (p.suit >= 0) this.suits[p.suit] = 0;
    this.rest(p);
    this.deaths.push({ look: p.look, cause, room: p.out ? -2 : roomAt(this.level, p.x, p.y, p.z), at: Math.round(this.seconds) });
  }

  /** A new goblin for a dead one's player, on its way out of the barrel. */
  private wake(p: Player): void {
    const { spares } = this.level;
    const S = TUNING.spares;
    this.air = Math.max(0, this.air - S.air);
    this.woken++;
    Object.assign(p, {
      x: spares.x, y: spares.y - S.climb, z: spares.z, yaw: spares.yaw, pitch: 0,
      vx: -Math.sin(spares.yaw) * S.hop, vy: 0, vz: -Math.cos(spares.yaw) * S.hop,
      crouched: false, grounded: false, down: 0, climbing: CLIMB_STEPS, breath: 1, dead: null, back: 0,
      // The suit is back on its peg, empty.
      out: false, lock: 0, suit: -1, lamp: false, load: 0,
    });
  }

  private lose(): void {
    const harms = [...this.harm].sort(([, a], [, b]) => b.tonnes - a.tonnes);
    const [id, worst] = harms[0] ?? [];
    this.lostAt = this.tick;
    this.loss = {
      seconds: Math.round(this.seconds), deaths: this.deaths, mended: this.patches.length, woken: this.woken, ready: [], sunk: this.voyage.worth, ashore: false,
      worst: worst ? {
        room: worst.room, tonnes: Math.round(worst.tonnes), seconds: Math.round(((worst.ended || this.tick) - worst.born) * STEP),
        mended: !this.leaks.some((l) => l.id === id), by: worst.by,
      } : null,
    };
    // Whoever died holding E must let go before it means "again".
    for (const p of this.players.values()) this.spent.add(p.id);
  }

  private stepLoss(): void {
    const awake = [...this.players.values()].filter((p) => p.awake);
    const waited = (this.tick - this.lostAt) * STEP;
    if (awake.every((p) => this.loss!.ready.includes(p.id)) || waited > TUNING.wipe.longest) this.restart(this.docked && this.loss!.ashore);
  }

  /** The same sub, dry and whole, with everyone back in the helm for another go, or ashore. */
  restart(ashore = false): void {
    const { level } = this;
    this.leaks.length = this.patches.length = 0;
    this.harm.clear();
    this.workedOn.clear();
    this.mercy.clear();
    this.spent.clear();
    this.deaths = [];
    this.woken = 0;
    this.loss = null;
    this.air = 1;
    this.cranks.fill(0);
    this.suits.fill(1);
    this.dive++;
    this.diveStart = this.tick;
    this.nextLeak = this.docked ? TUNING.voyage.grace : TUNING.leaks.first;
    this.craft = this.docked ? launch(TUNING.voyage.top, 0) : launch();
    this.voyage.reset();
    this.trip.phase = ashore && this.docked ? 'dock' : 'dive';
    if (this.trip.phase === 'dock') this.trip.job = -1;
    this.tally.clear();
    this.deepest = 0;
    this.omen = null;
    this.prowler = new Prowler(this.random);
    this.wildlife = new Wildlife(this.random);
    this.octopuses = new Octopuses(this.random);
    this.sharks = new Sharks(this.random);
    for (const p of this.pumps) Object.assign(p, { on: false, flow: 0, left: 0 });
    this.director = new Director();
    this.racket = this.knockRest = 0;
    this.open.fill(true);
    this.volumes.fill(0);
    Object.assign(this.slope, { x: 0, z: 0 });
    this.lopsided = 0;
    this.loose.splice(0, Infinity, ...laidOut(level));
    for (const p of this.players.values()) {
      const spawns = this.trip.phase === 'dock' ? level.dock.spawns : level.spawns;
      Object.assign(p, spawns[p.look % spawns.length]!, {
        pitch: 0, vx: 0, vy: 0, vz: 0, crouched: false, grounded: true, down: 0, climbing: 0, post: -1, ladder: -1, breath: 1, dead: null, back: 0,
        out: false, lock: 0, suit: -1, lamp: false, load: 0, armed: false, jab: 0,
      });
      this.rest(p);
      // E is still down from asking for this dive.
      this.spent.add(p.id);
    }
    this.around = surroundings(level, this.flooding(), this.craft);
  }

  /** Spring a leak somewhere, or at a chosen panel spot. */
  addLeak(spot = findSpot(this.level, this.leaks, this.patches, this.random), by: Harm = 'wear'): Leak | null {
    if (!spot) return null;
    const leak: Leak = { ...spot, id: this.leakId++, size: 0, fixed: 0 };
    this.leaks.push(leak);
    this.harm.set(leak.id, { room: leak.room, born: this.tick, ended: 0, tonnes: 0, by });
    return leak;
  }

  private stepLeaks(): void {
    const L = TUNING.leaks;
    const { strain } = this.craft;
    if (this.leaking && !this.loss) this.nextLeak -= STEP * TUNING.crewed.pace[this.crew() - 1]! * (1 + strain * L.strained) * this.director.pace * this.dials.leaks;
    // The hull is heard giving way before it does.
    if (this.leaking && !this.loss && !this.omen && this.nextLeak < L.omen && this.leaks.length < L.mostOpen) {
      this.omen = findSpot(this.level, this.leaks, this.patches, this.random);
    }
    if (this.leaking && !this.loss && this.nextLeak <= 0) {
      if (this.omen) this.addLeak(this.omen, strain > 0.25 ? 'depth' : 'wear');
      this.omen = null;
      const [least, most] = L.every as [number, number];
      // Trouble arrives in pairs.
      this.nextLeak = this.random() < L.pairChance ? 2 + this.random() * 3 : least + this.random() * (most - least);
    }
    for (const leak of this.leaks) {
      // Hammering at a leak also keeps it from getting worse.
      if (leak.fixed === 0 || !this.workedOn.has(leak.id)) leak.size = Math.min(1, leak.size + STEP / L.growSeconds);
    }
    this.workedOn.clear();
    for (let i = this.leaks.length - 1; i >= 0; i--) {
      const leak = this.leaks[i]!;
      if (leak.fixed < 1) continue;
      this.leaks.splice(i, 1);
      this.harm.get(leak.id)!.ended = this.tick;
      this.patches.push({ id: leak.id, x: round(leak.x), y: round(leak.y), z: round(leak.z), yaw: round(leak.yaw), tilt: round(leak.tilt) });
    }
  }
  private readonly workedOn = new Set<number>();

  /** The sub's own movement, what it runs into, and what the sea hears of it. */
  private stepSub(): void {
    const c = this.craft;
    const N = TUNING.noise;
    handle(c, this.hands, [...this.players.values()].some((p) => p.post >= 0 && this.level.posts[p.post]!.kind === 'ballast'));
    burn(c, this.flooding().levels[ENGINE]! > this.level.rooms[ENGINE]!.floor + TUNING.craft.douse);
    const flooded = this.volumes.reduce((sum, v) => sum + v, 0);
    const held = this.octopuses.clinging;
    const strike = stepCraft(c, flooded + held * TUNING.octopus.weighs, this.voyage.cargo, this.slope.x, Math.min(0.6, held * TUNING.octopus.drags));
    this.knockRest = Math.max(0, this.knockRest - STEP);
    if (strike && this.knockRest === 0 && strike.hard > 0.25) this.knock(strike);
    if (c.ping) c.ping = { ...c.ping, age: c.ping.age + STEP };

    this.racket *= Math.exp(-STEP / N.fade);
    const power = powerOf(c);
    const engine = power * (N.idle + N.engine * Math.abs(c.throttle)) + (c.running ? N.roar * Math.max(0, (c.fire - TUNING.craft.roarAt) / (1 - TUNING.craft.roarAt)) : 0);
    const now = engine + this.bustle + this.racket;
    c.noise += (now - c.noise) * (1 - Math.exp(-4 * STEP));
    if (this.tick % 10 === 0) c.heard = listen(c, this.hunter, this.wildlife.all);
  }

  /** The hunter, and the pacing of trouble as a whole. */
  private stepHunter(): void {
    this.director.step(this.leaks, this.volumes.reduce((sum, v) => sum + v, 0), this.hunter.mood, this.random, this.dials.hunter);
    if (this.teeming) this.wildlife.step(this.craft, this.hunter, [...this.players.values()].filter((p) => p.out && !p.dead).map((p) => ({ id: p.id, x: p.x, y: p.y + WAIST, z: p.z })));
    if (!this.prowling) return;
    const { craft, hunter } = this;
    const { id } = hunter.call;
    const divers = [...this.players.values()].filter((p) => p.out && !p.dead)
      .map((p): Quarry => ({ id: p.id, x: p.x, y: p.y + WAIST, z: p.z, vx: p.vx, vy: p.vy, vz: p.vz, noise: splash(p, craft) }));
    const blow = this.prowler.step(craft, this.loss || !this.dials.hunter ? 0 : craft.noise, this.director.welcome && !this.loss && this.dials.hunter > 0, this.dials.hunter ? divers : [], this.dials.hunter);
    if (blow) this.knock(blow, 'beast');
    const caught = this.prowler.caught !== null && this.players.get(this.prowler.caught);
    if (caught && this.mortal) this.kill(caught, 'taken');
    // It keeps what it takes.
    for (const p of this.players.values()) {
      if (p.dead === 'taken' && p.out && hunter.mood !== 'away') Object.assign(p, { x: hunter.x, y: hunter.y - WAIST, z: hunter.z, vx: hunter.vx, vy: hunter.vy, vz: hunter.vz });
    }
    if (hunter.call.id === id || hunter.call.kind !== 'scrape') return;
    // It leans on the hull in passing. Nothing breaks.
    const { ahead, aside } = fromSub(craft, hunter);
    craft.jolt = { id: craft.jolt.id + 1, x: round(ahead), y: MIDDLE.y, z: round(Math.sign(aside) * 4), hard: 0.35 };
  }

  /** Octopuses on the hull, the sharks that come for whoever goes out to them, and the harpoons. */
  private stepArms(): void {
    const { craft, octopuses, sharks } = this;
    const H = TUNING.harpoon;
    const sprung = octopuses.step(-craft.y, this.crew(), this.clingy && !this.loss && !craft.blown);
    for (const at of sprung) {
      this.racket += TUNING.octopus.noise;
      craft.jolt = { id: craft.jolt.id + 1, x: round(at.x), y: round(at.y), z: round(at.z), hard: 0.3 };
      if (this.leaking && !this.loss && this.leaks.length < TUNING.leaks.mostOpen) this.spring(at, 1, TUNING.octopus.leak, 'arms');
    }
    const out = [...this.players.values()].filter((p) => p.out && !p.dead);
    const bitten = sharks.step(craft, out.map((p) => ({ id: p.id, x: p.x, y: p.y + WAIST, z: p.z })), this.clingy && octopuses.clinging > 0 && this.hunter.mood !== 'hunting' && this.hunter.mood !== 'stalking', TUNING.sharks.most[this.crew() - 1]!);
    const victim = bitten === null ? undefined : this.players.get(bitten);
    if (victim && this.mortal) this.bite(victim);
    for (const p of this.players.values()) {
      if (!p.jab) continue;
      if (p.jab >= JAB_OUT && p.out) {
        const way = { x: -Math.sin(p.yaw) * Math.cos(p.pitch), y: Math.sin(p.pitch), z: -Math.cos(p.yaw) * Math.cos(p.pitch) };
        for (const s of sharks.all) {
          const [dx, dy, dz] = [s.x - p.x, s.y - p.y - WAIST, s.z - p.z];
          const far = Math.hypot(dx, dy, dz);
          if (s.mood === 'leaving' || far > H.shark || dx * way.x + dy * way.y + dz * way.z < far * 0.4) continue;
          sharks.stab(s.id);
          this.did(p).stabbed++;
        }
      }
      p.jab--;
    }
  }

  /** A shark's mouthful: half the suit's air, or, if there is less than that, the goblin. */
  private bite(p: Player): void {
    const air = this.suits[p.suit] ?? 0;
    this.voyage.letGo(p.id);
    p.load = 0;
    if (air <= TUNING.sharks.rips) return this.kill(p, 'eaten');
    this.suits[p.suit] = air - TUNING.sharks.rips;
    this.did(p).floored++;
    p.down = Math.round(0.8 / STEP);
    p.jab = 0;
    this.rest(p);
  }

  /** One stab. The point stays out for a moment, for whatever swims onto it. */
  private stab(p: Player): void {
    if (p.jab || !p.armed || !p.out || p.load || p.down || p.dead) return;
    p.jab = JAB_STEPS;
    const at = aboard(this.craft, p);
    let best: Octopus | null = null;
    let least = TUNING.harpoon.reach;
    for (const o of this.octopuses.all) {
      const on = octopusAt(o);
      const far = Math.hypot(on.x - at.x, on.y - at.y - WAIST, on.z - at.z);
      if (o.mood === 'clinging' && far < least) [best, least] = [o, far];
    }
    if (best && this.octopuses.stab(best.id)) this.did(p).stabbed++;
  }

  private knock(strike: Strike, by: Harm = 'rock'): void {
    const C = TUNING.craft;
    const { hard, x, y, z } = strike;
    this.racket += hard * TUNING.noise.knock;
    // Everything not in somebody's arms jumps.
    if (hard > 0.6) for (const l of this.loose) {
      if (l.by || l.afloat || l.x > ASHORE) continue;
      const [way, high] = [this.random() * Math.PI * 2, Math.min(hard, 2.5)];
      Object.assign(l, { still: false, vx: Math.cos(way) * high * 0.7, vz: Math.sin(way) * high * 0.7, vy: high * (0.7 + this.random() * 0.8) });
    }
    this.craft.jolt = { id: this.craft.jolt.id + 1, x: round(x), y: round(y), z: round(z), hard: round(hard) };
    this.knockRest = hard > C.leakAt ? C.knockRest : 0.8;
    if (hard > C.leakAt && this.leaking && !this.loss && this.leaks.length < TUNING.leaks.mostOpen) {
      this.spring({ x, y, z }, hard > C.floorAt ? (by === 'beast' ? TUNING.crewed.rammed[this.crew() - 1]! : 2) : 1, Math.min(0.6, 0.12 + hard * 0.16), by);
    }
    if (hard < C.floorAt) return;
    for (const p of this.players.values()) {
      if (p.dead || p.climbing > 0 || p.out || p.lock) continue;
      this.did(p).floored++;
      p.down = Math.round(1.1 / STEP);
      p.post = -1;
      const away = x > MIDDLE.x ? -1 : 1;
      p.vx = away * hard * 1.2;
      p.vz = -Math.sign(z) * hard * 0.5;
      this.rest(p);
    }
  }

  /** Some of the stretches of hull nearest a place give way. */
  private spring(at: { x: number; y: number; z: number }, many: number, size: number, by: Harm): void {
    const panels = this.level.panels.map((p) => {
      const middle = spotOn(p, 0.5, 0.5);
      return { p, away: Math.hypot(middle.x - at.x, middle.y - at.y, middle.z - at.z) };
    }).sort((a, b) => a.away - b.away).slice(0, many);
    for (const { p } of panels) {
      const spot = findSpot({ ...this.level, panels: [p] }, this.leaks, this.patches, this.random);
      const leak = spot && this.addLeak(spot, by);
      if (leak) leak.size = size;
    }
  }

  private stepWater(): void {
    const { rooms } = this.level;
    const { volumes } = this;
    for (const leak of this.leaks) {
      const before = volumes[leak.room]!;
      volumes[leak.room] = Math.min(crammed(rooms[leak.room]!), before + inflow(leak) * TUNING.crewed.pour[this.crew() - 1]! * this.dials.water * STEP);
      const fresh = volumes[leak.room]! - before;
      this.harm.get(leak.id)!.tonnes += fresh;
      this.lopsided += (Math.sign(leak.z) - this.lopsided) * (fresh / (fresh + volumes.reduce((sum, v) => sum + v, 1)));
    }
    flow(this.level, volumes, this.open, STEP, this.slope);
    for (const { rooms: [low, high] } of this.level.openings) {
      const room = rooms[low]!;
      if (low === high || levelOf(room, volumes[low]!) > room.ceiling - 0.05) continue;
      const moved = Math.min(volumes[high]!, TUNING.water.scupper * STEP);
      volumes[high]! -= moved;
      volumes[low]! += moved;
    }
    this.lean();
    for (const i of rooms.keys()) this.drain(i, TUNING.water.seep);
    for (const [i, p] of this.pumps.entries()) {
      const moved = this.lifted[i] ?? null;
      this.lifted[i] = null;
      p.on = moved !== null;
      // Smoothed, so that a pump keeping pace with a trickle reads as steady.
      p.flow = moved === null ? 0 : p.flow + (Math.min(1, moved / (TUNING.water.pump * STEP)) - p.flow) * (1 - Math.exp(-4 * STEP));
      p.room = this.pumped(i);
      p.left = volumes[p.room]!;
    }
  }

  /** Settle towards however the water inside is pulling. */
  private lean(): void {
    const L = TUNING.lean;
    const { rooms } = this.level;
    const forward = this.volumes.reduce((sum, v, i) => sum + v * ((rooms[i]!.x0 + rooms[i]!.x1) / 2), 0);
    const all = this.volumes.reduce((sum, v) => sum + v, 0);
    const ease = 1 - Math.exp(-L.settle * STEP);
    this.slope.x += (L.trim * Math.tanh(forward / L.trimAt) - this.slope.x) * ease;
    this.slope.z += (L.list * Math.tanh((all * this.lopsided) / L.listAt) - this.slope.z) * ease;
  }

  private drain(room: number, rate: number): void {
    this.volumes[room] = Math.max(0, this.volumes[room]! - rate * STEP);
  }

  /** The hold pump's pipes run down to every room on the lowest deck, and draw from the fullest. The engine room's has only its own. */
  private pumped(pump: number): number {
    const { room } = this.level.pumps[pump]!;
    if (room >= 0) return room;
    const { rooms } = this.level;
    const lowest = Math.min(...rooms.map((r) => r.floor));
    const levels = rooms.map((r, i) => (r.floor === lowest ? levelOf(r, this.volumes[i]!) : -Infinity));
    return levels.indexOf(Math.max(...levels));
  }

  private stepJets(): void {
    const L = TUNING.leaks;
    for (const player of this.players.values()) {
      if (player.dead || player.climbing > 0 || player.out || player.lock) continue;
      const mercy = this.mercy.get(player.id) ?? 0;
      if (mercy > 0) {
        this.mercy.set(player.id, mercy - 1);
        continue;
      }
      const water = this.around.waterAt(player.x, player.y, player.z);
      const leak = this.leaks.find((l) => inJet(l, water, player));
      if (!leak) continue;
      const n = outOf(leak);
      this.did(player).floored++;
      player.post = -1;
      player.vx = n.x * L.jetPush * leak.size;
      player.vz = n.z * L.jetPush * leak.size;
      player.down = Math.round(L.downSeconds / STEP);
      this.mercy.set(player.id, player.down + Math.round(L.mercySeconds / STEP));
      this.rest(player);
    }
  }

  private rest(player: Player): void {
    player.task = null;
    player.work = 0;
  }

  /** What a goblin's hands do this step. */
  private useHands(player: Player, buttons: number): void {
    const using = (buttons & BUTTON.use) !== 0;
    if (!using) this.spent.delete(player.id);
    const over = this.loss ?? this.trip.result;
    if (over) {
      const home = !!this.loss && this.docked && (buttons & BUTTON.lamp) !== 0;
      const asked = (using || home) && !this.spent.has(player.id) && (this.tick - this.lostAt) * STEP > TUNING.wipe.pause;
      if (!asked || over.ready.includes(player.id)) return;
      const ready = [...over.ready, player.id];
      if (this.loss) this.loss = { ...this.loss, ready, ashore: this.loss.ashore || home };
      else this.trip.result = { ...this.trip.result!, ready };
      return;
    }
    const lamp = (buttons & BUTTON.lamp) !== 0;
    if (lamp && !this.lamps.has(player.id) && player.suit >= 0 && !player.dead) player.lamp = !player.lamp;
    this.lamps[lamp ? 'add' : 'delete'](player.id);
    if (player.lock) {
      this.bustle += TUNING.diver.pot;
      return this.rest(player);
    }
    if (player.post >= 0) return this.manPost(player, buttons, using);
    const held = this.loose.find((l) => l.by === player.id);
    if (held && canCarry(player)) return this.carry(player, held, buttons);
    // Coal comes out with the lantern key, which means nothing else without a suit.
    const raking = lamp && !using && player.suit < 0;
    const target = (using || raking) && player.down === 0 && player.climbing === 0 && !this.spent.has(player.id) ? findTarget(this.level, this.leaks, aboard(this.craft, player), { trip: this.trip, craft: this.craft, id: player.id, loose: this.loose, octopuses: this.octopuses.all }) : null;
    if (player.out) {
      if (buttons & BUTTON.throw) this.stab(player);
      this.handle(player, target);
    }
    if (raking && target?.kind !== 'fire') return this.rest(player);
    if (!target || (player.out && target.kind !== 'pot')) {
      this.rest(player);
      if (player.load) player.task = 'carry';
      return;
    }
    if (target.kind === 'note' || target.kind === 'plank') {
      this.rest(player);
      this.spent.add(player.id);
      if (target.kind === 'note') this.trip.job = target.index;
      else if (this.trip.job >= 0) this.board(player);
      return;
    }

    if (target.kind === 'loose') {
      this.rest(player);
      this.spent.add(player.id);
      this.loose[target.index]!.by = player.id;
      player.task = 'carry';
      return;
    }
    if (target.kind === 'post') {
      if ([...this.players.values()].some((p) => p.post === target.index)) return this.rest(player);
      this.rest(player);
      player.post = target.index;
      player.crouched = false;
      player.task = 'station';
      this.spent.add(player.id);
      return;
    }
    if (target.kind === 'pot') {
      this.rest(player);
      if (player.suit < 0 || this.potTaken || (!player.out && !canLeave(this.craft))) return;
      this.spent.add(player.id);
      if (player.out) {
        // Drawn up through the hatch, and part of the sub again.
        Object.assign(player, { out: false, lock: -LOCK_STEPS, x: POT.x, y: LOW - 0.7, z: POT.z, yaw: player.yaw + this.craft.heading });
      } else player.lock = LOCK_STEPS;
      return;
    }
    if (target.kind === 'suit') {
      if ([...this.players.values()].some((p) => p !== player && p.suit === target.index)) return this.rest(player);
      player.task = 'station';
      player.work += STEP / TUNING.diver.dressSeconds;
      if (player.work < 1) return;
      player.suit = player.suit < 0 ? target.index : -1;
      player.lamp = player.suit >= 0;
      this.spent.add(player.id);
      return this.rest(player);
    }
    if (target.kind === 'harpoon') {
      this.spent.add(player.id);
      if (player.armed) player.armed = false;
      else player.armed = [...this.players.values()].filter((p) => p.armed).length < TUNING.harpoon.count;
      return this.rest(player);
    }
    if (target.kind === 'leak') {
      this.bustle += TUNING.noise.hammer;
      this.did(player).hammered += STEP;
      this.repair.work(this.leaks.find((l) => l.id === target.id)!, STEP);
      this.workedOn.add(target.id);
      player.task = 'hammer';
      player.work = 0;
      return;
    }
    player.task = 'station';
    if (target.kind === 'fire') {
      const C = TUNING.craft;
      const { craft } = this;
      if (raking ? craft.fire <= 0 : craft.fire >= 1) return this.rest(player);
      this.bustle += TUNING.noise.stoke;
      player.work += STEP / C.stokeSeconds;
      if (player.work < 1) return;
      player.work = 0;
      craft.fire = Math.max(0, Math.min(1, craft.fire + (raking ? -C.shovelful : C.shovelful)));
      if (!raking) this.did(player).stoked++;
      return;
    }
    if (target.kind === 'engine') {
      player.work += STEP / TUNING.hatch.seconds;
      if (player.work < 1) return;
      this.craft.running = !this.craft.running;
      this.spent.add(player.id);
      return this.rest(player);
    }
    if (target.kind === 'pump') {
      this.bustle += TUNING.noise.pump;
      this.did(player).pumped += STEP;
      player.work = 0;
      this.cranks[target.index]! += STEP * 0.8;
      const from = this.pumped(target.index);
      const before = this.volumes[from]!;
      this.drain(from, TUNING.water.pump);
      this.lifted[target.index] = (this.lifted[target.index] ?? 0) + before - this.volumes[from]!;
      return;
    }
    if (target.kind === 'winch') {
      player.work = 0;
      const { rope } = this.trip;
      // There is nothing to wind while the end is home, or in somebody's hands.
      if (rope.by || (rope.piece < 0 && rope.long <= TUNING.salvage.hangs)) return this.rest(player);
      this.bustle += TUNING.noise.winch;
      if (rope.piece >= 0) this.did(player).hauled += STEP * 0.1;
      this.winding = true;
      return;
    }
    if (target.kind === 'dump') {
      if (this.craft.blown) return this.rest(player);
      player.work += STEP / TUNING.salvage.dumpSeconds;
      if (player.work < 1) return;
      this.voyage.dump();
      Object.assign(this.craft, { blown: true, moored: false });
      this.racket += TUNING.noise.dump;
      this.spent.add(player.id);
      return this.rest(player);
    }
    if (target.kind !== 'hatch') return;
    const hatch = this.level.hatches[target.index]!;
    const [a, b] = hatch.rooms.map((r) => Math.max(this.flooding().levels[r]!, hatch.y0)) as [number, number];
    player.work += STEP / (TUNING.hatch.seconds + TUNING.hatch.perMetre * Math.abs(a - b));
    if (player.work < 1) return;
    player.work = 1;
    // Nobody gets shut in a doorway: it waits for them to move.
    if (this.open[target.index] && this.blocked(target.index)) return;
    this.open[target.index] = !this.open[target.index];
    this.around = surroundings(this.level, this.flooding());
    this.spent.add(player.id);
    this.rest(player);
  }

  /** What a diver does with a piece. Each is a single press. */
  private handle(p: Player, target: ReturnType<typeof findTarget>): void {
    if (!target || target.kind === 'pot') return;
    this.spent.add(p.id);
    if (target.kind === 'octopus') this.stab(p);
    else if (target.kind === 'rope') this.voyage.take(p.id);
    else if (target.kind === 'slack') this.voyage.letGo(p.id);
    else if (target.kind === 'piece') this.voyage.grab(p.id, target.index);
    else if (target.kind === 'tie') this.voyage.tie(p.id, target.index);
    else if (target.kind === 'drop') this.voyage.letGo(p.id);
    else if (target.kind === 'stow') {
      this.did(p).hauled++;
      this.land(this.voyage.stow(target.index));
    }
  }

  /** One at a time. */
  get potTaken(): boolean {
    return [...this.players.values()].some((p) => p.lock !== 0);
  }

  /** At the helm, the sonar or the ballast. E again lets go, and so does deep water. */
  private manPost(player: Player, buttons: number, using: boolean): void {
    const afloat = this.around.waterAt(player.x, player.y, player.z) - player.y > TUNING.goblin.swimDepth;
    if (player.down > 0 || afloat || (using && !this.spent.has(player.id))) {
      player.post = -1;
      this.spent.add(player.id);
      return this.rest(player);
    }
    player.task = 'station';
    const on = (bit: number) => Number((buttons & bit) !== 0);
    const { kind } = this.level.posts[player.post]!;
    if (kind === 'helm') {
      this.did(player).steered += STEP;
      this.hands = { ballast: 0, ...this.hands, wheel: on(BUTTON.right) - on(BUTTON.left), throttle: on(BUTTON.forward) - on(BUTTON.back) };
    } else if (kind === 'ballast') {
      const up = on(BUTTON.jump) || on(BUTTON.forward);
      const down = on(BUTTON.crouch) || on(BUTTON.back);
      this.hands = { wheel: 0, throttle: 0, ...this.hands, ballast: up - down };
    } else if (on(BUTTON.jump) && this.ping()) this.did(player).pings++;
  }

  /** Send a ping, if the last has had time to come home. */
  ping(): boolean {
    const { craft } = this;
    if (craft.ping && craft.ping.age < TUNING.sonar.restSeconds) return false;
    craft.ping = sendPing(craft, this.hunter, this.wildlife.all);
    this.racket += TUNING.noise.ping;
    return true;
  }

  private blocked(index: number): boolean {
    const box = shutBox(this.level.hatches[index]!);
    const near = (x: number, z: number, radius: number) =>
      x > box.x0 - radius && x < box.x1 + radius && z > box.z0 - radius && z < box.z1 + radius;
    return [...this.players.values()].some((p) => !p.dead && !p.out && near(p.x, p.z, TUNING.goblin.radius) && p.y > box.y0 - 1 && p.y < box.y1);
  }

  private stepPlayer(player: Player): void {
    const queue = this.queues.get(player.id)!;
    if (queue.filling && queue.waiting.length >= queue.cushion) queue.filling = false;

    if (queue.filling || queue.waiting.length === 0) {
      if (!queue.filling) {
        queue.filling = true;
        queue.steady = 0;
        queue.cushion = Math.min(queue.cushion + 1, N.maxInputCushion);
      }
      // Wait briefly for late inputs; after that gravity and the like must not stand still.
      if (++queue.starved > N.starvedSteps) {
        stepBody(player, { seq: player.seq, buttons: 0, yaw: player.yaw, pitch: player.pitch }, this.around);
        this.rest(player);
        player.post = -1;
        this.pressed.set(player.id, 0);
      }
      return;
    }

    queue.starved = 0;
    if (++queue.steady % N.steadySteps === 0) queue.cushion = Math.max(queue.cushion - 1, N.inputCushion);
    const count = queue.waiting.length > queue.cushion + N.inputBacklog ? 2 : 1;
    for (const input of queue.waiting.splice(0, count)) {
      const { lock } = player;
      this.pressed.set(player.id, input.buttons);
      stepBody(player, input, this.around);
      if (lock < 0 && !player.lock) this.volumes[LOCK]! += TUNING.diver.bilge;
      this.useHands(player, input.buttons);
      player.seq = input.seq;
    }
  }
}
