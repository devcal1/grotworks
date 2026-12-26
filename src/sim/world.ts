import { TUNING } from '../tuning.ts';
import type { Craft } from './craft.ts';
import { findSpot, inflow, inJet, type Leak, type Patch, spotOn } from './damage.ts';
import type { Director } from './director.ts';
import { Diving } from './dive.ts';
import { Divers } from './divers.ts';
import { type MissionKind, onQuay } from './dock.ts';
import { ASHORE, outOf } from './hull.ts';
import { apart, CLASSIC, type Guise } from './guise.ts';
import type { Colossus } from './giant.ts';
import type { Hunter } from './hunter.ts';
import type { Creature, Wildlife } from './wildlife.ts';
import type { Octopus, Octopuses } from './octopus.ts';
import type { Shark, Sharks } from './sharks.ts';
import type { Lure } from './lures.ts';
import type { Pack } from './pack.ts';
import type { Tick, Ticks } from './ticks.ts';
import { type Level, SUB } from './level.ts';
import { LEVELS } from './levels.ts';
import { BURNT, canCarry, hurl, laid, type Loose, SHAPE, stepLoose } from './loose.ts';
import { aboard, type Pose, type Waters } from './diving.ts';
import { type Cause, headUnder } from './lungs.ts';
import type { Mission } from './mission.ts';
import { type Body, BUTTON, CLIMB_STEPS, type Input, signOf, STEP, stepBody, type Surroundings } from './movement.ts';
import type { Fire } from './fire.ts';
import { type Plane, Raiding } from './raid.ts';
import { gnomesSent } from './gnomes.ts';
import { armsSent } from './gunnery.ts';
import type { Grid } from './power.ts';
import { Racing, type Ship } from './race.ts';
import { type Repair, takesRags } from './repair.ts';
import { MAIN as OPEN_DECK, DECKS, GUNS, SHEER } from './ship.ts';
import { findTarget, type Outlook, type Target } from './use.ts';
import { knows, type Practice, practise, type Trade, unpractised } from './trades.ts';
import { blankTally, type Result, type Tally, type Trip, Voyage } from './voyage.ts';
import { billFor, type Ledger, priceOf, WARES } from './yard.ts';
import { covered, crammed, flow, lidBox, roomAt, type Flooding, levelOf, shutBox, surroundings, type Slope } from './water.ts';

export interface Player extends Body {
  id: number;
  /** Its seat in the crew, from 0. Nobody else aboard has the same one. */
  look: number;
  /** What it looks like. No two of a crew have the same skin. */
  guise: Guise;
  /** What its player goes by, or empty. */
  name: string;
  /** False while the player's connection is down and the goblin is asleep. */
  awake: boolean;
  /** Last input applied, so the player's browser knows which predictions are settled. */
  seq: number;
  /** What its hands are doing. */
  task: 'hammer' | 'station' | 'carry' | 'hold' | null;
  /** What it has its hands on while it has a task, and which one, so that browsers can put them there. A leak's `index` is its id. */
  at: { kind: Target['kind']; index: number } | null;
  /** How far through heaving a hatch it is, 0 to 1. */
  work: number;
  /** 1 with full lungs, 0 is death. */
  breath: number;
  dead: Cause | null;
  /** Seconds until a dead goblin's player gets another. */
  back: number;
  /** Is it played by the server? See src/bots. */
  bot: boolean;
  /** Is its diving lantern lit? */
  lamp: boolean;
  /** Has it one of the harpoons? */
  armed: boolean;
  /** Steps left of a stab with it. */
  jab: number;
  /** The gesture it is making, counted from 1 in SIGNS, or 0, and the steps left of it. */
  sign: number;
  signing: number;
  /** How far it has got in each of the trades. It keeps them for good. See trades.ts. */
  practice: Practice;
}

/** What a goblin can say with its hands. Each has a key, 1 to 5, and a movement called `sign-` and its name. */
export const SIGNS = ['wave', 'point', 'cheer', 'hush', 'taunt'] as const;

/** What opened a leak: old age, the weight of the sea, a rock, the hunter, an octopus, a storm, the gnomes, lampjaws, a tick, the giant or the city's guns. */
export type Harm = 'wear' | 'depth' | 'rock' | 'beast' | 'arms' | 'waves' | 'gnomes' | 'pack' | 'tick' | 'giant' | 'flak';

/** A harpoon on its way through the water, in the world. */
export interface Dart { id: number; x: number; y: number; z: number; vx: number; vy: number; vz: number; /** Seconds it has been going. */ age: number }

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
  /** How readily shorts catch fire, and how fast it grows and spreads. */
  fire: number;
}
export const DIALS: Dials = { leaks: 1, water: 1, air: 1, hunter: 1, fire: 1 };
/** The least and most each may be. */
export const DIAL_RANGE: Record<keyof Dials, [number, number]> = { leaks: [0, 3], water: [0.25, 3], air: [0.25, 4], hunter: [0, 3], fire: [0, 3] };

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
  /** Brass that was in the hold, and what raising and mending her took out of the tin. */
  sunk: number;
  bill: number;
  /** Tonnes of sea that came over the ship's sides. */
  shipped: number;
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
  /** What stands in the gulf, and its hand. */
  giant: Colossus;
  octopuses: Octopus[];
  sharks: Shark[];
  pack: Pack;
  ticks: Tick[];
  /** Harpoons thrown and still going. */
  darts: Dart[];
  /** Air in each diving suit, 0 to 1. */
  suits: number[];
  trip: Trip;
  /** Her current, what burns, and how much of each room is smoke. */
  grid: Grid;
  fires: Fire[];
  smoke: number[];
  /** What is left in the rack of each kind of part. */
  rack: number[];
  /** Drummers and flares left on their hooks, seconds until the tube can be used again, and what has gone out by it. */
  hooks: number[];
  tube: number;
  lures: Lure[];
  dials: Dials;
  /** The ship's own state, on a race, and the aeroplane's, on a raid. The sub's is then at rest. */
  ship: Ship | null;
  plane: Plane | null;
}

export interface WorldOptions {
  level?: Level;
  random?: () => number;
  /** The gnomes' own luck, apart from everyone else's. */
  luck?: () => number;
  repair?: Repair;
  /** Begin at the dock, and go back to it. Otherwise every dive starts already under way. */
  docked?: boolean;
  /** What the crew has from before. */
  ledger?: Ledger;
}

const laidOut = (level: Level): Loose[] => level.loose.map(laid);
export const round = (n: number, places = 1000) => Math.round(n * places) / places;
const N = TUNING.net;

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
  /** The vessel, which goes with the mission. */
  level: Level;
  readonly players = new Map<number, Player>();
  tick = 0;
  private readonly queues = new Map<number, InputQueue>();
  /** What each player was last pressing, for the recorder. */
  readonly pressed = new Map<number, number>();
  private nextId = 1;

  readonly leaks: Leak[] = [];
  readonly patches: Patch[] = [];
  loose: Loose[] = [];
  open: boolean[] = [];
  /** Cubic metres of water in each room. */
  volumes: number[] = [];
  cranks: number[] = [];
  pumps: Pumping[] = [];
  /** Tonnes each pump has lifted this step, or null if nobody is at it. */
  private lifted: (number | null)[] = [];
  /** How the sub leans under the weight of that water. */
  readonly slope: Slope = { x: 0, z: 0 };
  /** Which side the water came in on: -1 port, 1 starboard, and anywhere between. */
  private lopsided = 0;
  /** Turn off to keep new leaks from starting. For tests and pictures. */
  leaking = true;
  /** Turn off to keep goblins from running out of breath. For tests and pictures. */
  mortal = true;
  dive = 1;
  loss: Loss | null = null;
  readonly voyage: Voyage;
  readonly docked: boolean;
  /** Every mission, though only one is under way. */
  readonly divers = new Divers(this);
  readonly undersea: Diving;
  readonly racing: Racing;
  readonly raiding: Raiding;
  /** What each player has done this dive. */
  readonly tally = new Map<number, Tally>();
  private diveStart = 0;
  lostAt = 0;
  private deaths: Loss['deaths'] = [];
  woken = 0;
  /** What each leak of this dive has done so far. */
  readonly harm = new Map<number, { room: number; born: number; ended: number; tonnes: number; by: Harm }>();
  private omen: ReturnType<typeof findSpot> = null;
  /** Kept from one dive to the next. */
  dials: Dials = { ...DIALS };
  /** Noise that is dying away, and noise made this step. */
  racket = 0;
  bustle = 0;
  private around: Surroundings;
  private nextLeak: number;
  private leakId = 1;
  private readonly random: () => number;
  /** How damage is mended, if not the mission's own way. For tests. */
  private readonly mending: Repair | undefined;
  /** Steps before each goblin can be knocked over again. */
  private readonly mercy = new Map<number, number>();
  /** Goblins that must let go of E before they start another hatch. */
  readonly spent = new Set<number>();
  /** Who had the lamp key down last step. */
  private readonly lamps = new Set<number>();

  constructor({ level = SUB, random = Math.random, luck = Math.random, repair, docked = false, ledger }: WorldOptions = {}) {
    this.voyage = new Voyage(ledger);
    this.docked = docked;
    this.nextLeak = docked ? TUNING.voyage.grace : TUNING.leaks.first;
    this.level = level;
    this.random = random;
    this.mending = repair;
    this.undersea = new Diving(this, random);
    this.racing = new Racing(this, random, luck);
    this.raiding = new Raiding(this, random);
    this.around = this.fit();
    if (docked) this.voyage.is.phase = 'dock';
  }

  /** A vessel dry and whole, with everything in its place. */
  private fit(): Surroundings {
    const { level } = this;
    this.open = [...level.hatches, ...level.covers].map(() => true);
    this.volumes = level.rooms.map(() => 0);
    this.cranks = level.pumps.map(() => 0);
    this.pumps = level.pumps.map(({ room }) => ({ on: false, flow: 0, room: Math.max(0, room), left: 0 }));
    this.lifted = level.pumps.map(() => null);
    this.loose = laidOut(level);
    return surroundings(level, this.flooding(), this.pose, this.sea);
  }

  get mission(): Mission {
    return { dive: this.undersea, race: this.racing, raid: this.raiding }[this.trip.mission];
  }

  private get repair(): Repair {
    return this.mending ?? this.mission.repair;
  }

  /** Where the vessel is, and what is round her. */
  get pose(): Pose { return this.mission.pose; }
  get sea(): Waters { return this.mission.sea; }

  /** Make another vessel ready. Whoever was aboard this one, or on its gangplank, is back on the quay. */
  choose(mission: MissionKind): void {
    if (mission === this.trip.mission) return;
    this.trip.mission = mission;
    this.level = LEVELS[mission];
    this.voyage.reset();
    this.around = this.fit();
    const { spawns } = this.level.dock;
    for (const p of this.players.values()) {
      if (this.trip.phase !== 'dock' || (p.x > ASHORE && onQuay(p))) continue;
      Object.assign(p, spawns[p.look % spawns.length]!, { vx: 0, vy: 0, vz: 0, grounded: true, crouched: false, pitch: 0, post: -1, ladder: -1, load: 0, adrift: false });
      this.rest(p);
    }
  }

  // The sub's own things, for the many who look at them from outside.
  get craft(): Craft { return this.undersea.craft; }
  set craft(craft: Craft) { this.undersea.craft = craft; }
  get air(): number { return this.undersea.tank; }
  set air(air: number) { this.undersea.tank = air; }
  get prowling(): boolean { return this.undersea.prowling; }
  set prowling(on: boolean) { this.undersea.prowling = on; }
  get teeming(): boolean { return this.undersea.teeming; }
  set teeming(on: boolean) { this.undersea.teeming = on; }
  get clingy(): boolean { return this.undersea.clingy; }
  set clingy(on: boolean) { this.undersea.clingy = on; }
  get suits(): number[] { return this.divers.suits; }
  get hunter(): Hunter { return this.undersea.hunter; }
  get wildlife(): Wildlife { return this.undersea.wildlife; }
  get octopuses(): Octopuses { return this.undersea.octopuses; }
  get sharks(): Sharks { return this.undersea.sharks; }
  get ticks(): Ticks { return this.undersea.ticks; }
  get director(): Director { return this.undersea.director; }
  ping(): boolean { return this.undersea.ping(); }

  get trip(): Trip {
    return this.voyage.is;
  }

  did(p: Player): Tally {
    let t = this.tally.get(p.id);
    if (!t) this.tally.set(p.id, t = blankTally(p.look));
    return t;
  }

  flooding(): Flooding {
    return { open: this.open, slope: { x: round(this.slope.x, 1e4), z: round(this.slope.z, 1e4) }, levels: this.level.rooms.map((r, i) => round(levelOf(r, this.volumes[i]!), 1e4)), ...(this.trip.mission === 'race' && { drift: this.racing.drift }), ...(this.trip.mission === 'raid' && { holes: this.raiding.holes }) };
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
      hunter: this.undersea.hunterSent(),
      giant: this.undersea.giantSent(),
      wild: this.wildlife.all.map((w) => ({ ...w, x: round(w.x, 100), y: round(w.y, 100), z: round(w.z, 100), heading: round(w.heading), pitch: round(w.pitch, 100), size: round(w.size, 100) })),
      octopuses: this.octopuses.all.map((o) => ({ ...o, far: round(o.far, 100) })),
      sharks: this.sharks.all.map((s) => ({ ...s, x: round(s.x, 100), y: round(s.y, 100), z: round(s.z, 100), heading: round(s.heading), pitch: round(s.pitch) })),
      pack: this.undersea.packSent(),
      ticks: this.ticks.all.map((t) => ({ ...t, far: round(t.far, 100), fat: round(t.fat, 100), loose: round(t.loose) })),
      darts: this.undersea.darts.map(({ by: _, ...d }) => ({ ...d, x: round(d.x, 100), y: round(d.y, 100), z: round(d.z, 100), vx: round(d.vx, 100), vy: round(d.vy, 100), vz: round(d.vz, 100), age: round(d.age, 100) })),
      suits: this.suits.map((s) => round(s)),
      trip: this.tripSent(),
      ...this.undersea.powerSent(),
      ...(this.trip.mission === 'raid' && { fires: this.raiding.fires.all.map((f) => ({ ...f, x: round(f.x, 100), y: round(f.y, 100), z: round(f.z, 100), size: round(f.size) })), smoke: this.raiding.fires.smoke.map((s) => round(s)) }),
      dials: this.dials,
      ship: this.trip.mission === 'race' ? this.shipSent() : null,
      plane: this.trip.mission === 'raid' ? this.planeSent() : null,
      leaks: this.leaks.map((l) => ({ ...l, x: round(l.x), y: round(l.y), z: round(l.z), yaw: round(l.yaw), tilt: round(l.tilt), size: round(l.size), fixed: round(l.fixed), rags: round(l.rags, 100) })),
      loose: this.loose,
    };
  }

  /** Away from the sub, its craft says where the other vessel is: whoever is beside a vessel need not ask which. */
  private craftSent(): Craft {
    const craft = this.undersea.craftSent();
    if (this.trip.mission !== 'dive') for (const [k, v] of Object.entries(this.pose)) craft[k as keyof Pose] = round(v, 1e4);
    return craft;
  }

  private planeSent(): Plane {
    const { is } = this.raiding;
    const { guess } = is;
    return {
      ...is, hidden: round(is.hidden, 100), turrets: is.turrets.map((t) => ({ ...t, aim: round(t.aim), lift: round(t.lift), heat: round(t.heat, 100) })), foes: is.foes.map((f) => ({ ...f, x: round(f.x, 100), y: round(f.y, 100), z: round(f.z, 100), heading: round(f.heading, 100), hurt: round(f.hurt, 100) })),
      decorum: is.decorum && { ...is.decorum, x: round(is.decorum.x, 100), y: round(is.decorum.y, 100), z: round(is.decorum.z, 100), heading: round(is.decorum.heading), ports: round(is.decorum.ports, 100), bags: is.decorum.bags.map((h) => round(h, 100)) },
      doors: round(is.doors), lit: round(is.lit, 100), guess: guess && { x: round(guess.x, 10), y: round(guess.y, 10), z: round(guess.z, 10) }, racks: is.racks.map((r) => ({ ...r, wound: round(r.wound), armed: round(r.armed) })), x: round(is.x), y: round(is.y), z: round(is.z), heading: round(is.heading, 1e4), speed: round(is.speed), climb: round(is.climb), bank: round(is.bank, 1e4), turning: round(is.turning, 1e4), wheel: round(is.wheel), clock: round(is.clock), engines: is.engines.map((e) => ({ ...e, fire: round(e.fire), heat: round(e.heat), ice: round(e.ice, 100), blaze: round(e.blaze) })), lines: is.lines.map((l) => ({ ...l, long: round(l.long), part: round(l.part) })),
    };
  }

  private shipSent(): Ship {
    const { is } = this.racing;
    const { jolt, anchor } = is;
    return { ...is, ...armsSent(is), anchor: { ...anchor, x: round(anchor.x, 100), z: round(anchor.z, 100), cable: round(anchor.cable, 100) }, speed: round(is.speed), turning: round(is.turning, 1e4), wheel: round(is.wheel), sail: round(is.sail), brace: round(is.brace), fray: round(is.fray, 100), torn: round(is.torn), jolt: { ...jolt, x: round(jolt.x), z: round(jolt.z), hard: round(jolt.hard) }, clock: round(is.clock), storm: round(is.storm, 1e4), x: round(is.x), z: round(is.z), heading: round(is.heading, 1e4), y: round(is.y), pitch: round(is.pitch, 1e4), roll: round(is.roll, 1e4), sinking: round(is.sinking), lines: is.lines.map((l) => ({ to: l.to, part: round(l.part, 100) })), gnomes: is.gnomes && gnomesSent(is.gnomes), rogue: is.rogue && { ...is.rogue, way: round(is.rogue.way, 1e4), at: round(is.rogue.at), high: round(is.rogue.high) } };
  }

  private tripSent(): Trip {
    const { trip } = this;
    return {
      ...trip, going: trip.going && round(trip.going, 10), wound: round(trip.wound), rope: { ...trip.rope, x: round(trip.rope.x, 100), y: round(trip.rope.y, 100), z: round(trip.rope.z, 100), long: round(trip.rope.long, 100) },
      pieces: trip.pieces.map((p) => ({ ...p, x: round(p.x, 100), y: round(p.y, 100), z: round(p.z, 100) })),
    };
  }

  addPlayer(bot = false): Player {
    const taken = new Set([...this.players.values()].map((p) => p.look));
    let look = 0;
    while (taken.has(look)) look++;
    const spawns = this.trip.phase === 'dock' ? this.level.dock.spawns : this.level.spawns;
    const spawn = spawns[look % spawns.length]!;
    const player: Player = {
      id: this.nextId++, look, guise: apart(CLASSIC[look % CLASSIC.length]!, this.guises()), name: '', bot, awake: true, seq: 0,
      x: spawn.x, y: spawn.y, z: spawn.z, vx: 0, vy: 0, vz: 0,
      yaw: spawn.yaw, pitch: 0, crouched: false, grounded: true, down: 0, climbing: 0, post: -1, ladder: -1, out: false, adrift: false, lock: 0, suit: -1, load: 0,
      task: null, at: null, work: 0, breath: 1, dead: null, back: 0, lamp: false, armed: false, jab: 0, sign: 0, signing: 0, practice: unpractised(),
    };
    this.players.set(player.id, player);
    this.queues.set(player.id, freshQueue());
    return player;
  }

  /** What its player's browser remembers it could do. Nothing learned since is lost. */
  recall(id: number, practice: Practice): void {
    const player = this.players.get(id);
    if (player) player.practice = player.practice.map((n, i) => Math.max(n, practice[i] ?? 0));
  }

  /** Practice at a trade, which only counts under way in the sub. */
  practise(p: Player, trade: Trade, much: number): void {
    if (this.trip.mission === 'dive' && this.trip.phase === 'dive' && !this.loss) practise(p.practice, trade, much);
  }

  /** Is this something this goblin has learned, and is it aboard the vessel where it learned it? */
  can(p: Player, trade: Trade): boolean {
    return this.trip.mission === 'dive' && knows(p.practice, trade);
  }

  rename(id: number, name: string): void {
    const player = this.players.get(id);
    if (player) player.name = name;
  }

  /** Look like this from now on, but for the skin if somebody else has it. */
  dress(id: number, guise: Guise): void {
    const player = this.players.get(id);
    if (player) player.guise = apart(guise, this.guises(id));
  }

  /** What everyone but one looks like. */
  private guises(but = -1): Guise[] {
    return [...this.players.values()].filter((p) => p.id !== but).map((p) => p.guise);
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
    this.around = surroundings(this.level, this.flooding(), this.pose, this.sea);
    this.bustle = 0;
    for (const player of this.players.values()) this.stepPlayer(player);
    // With everyone's connection down, the sea waits for them. Bots do not count.
    if (!this.attended) return;
    if (this.trip.phase === 'dock') return this.stepDock();
    if (this.trip.phase === 'home') return this.stepHome();
    this.mission.step();
    // It may have taken everyone home.
    if (!this.underWay) return;
    this.stepLeaks();
    this.stepWater();
    this.stepJets();
    if (this.mortal) this.stepLungs();
    if (this.loss) this.stepLoss();
    this.stepThings();
  }

  /** Is there a person here to see it? */
  get attended(): boolean {
    return [...this.players.values()].some((p) => p.awake && !p.bot);
  }

  private get underWay(): boolean {
    return this.trip.phase !== 'dock';
  }

  /** Everything lying about, being carried or in the air, and whoever is in the way. */
  private stepThings(): void {
    const T = TUNING.throwing;
    for (const { item, id, speed, vx, vz } of stepLoose(this.loose, [...this.players.values()].filter((p) => !p.out && !p.adrift), this.around, this.tick * STEP)) {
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
    for (const l of this.loose) if (l.full && !l.by && l.kind === 'bucket') this.spill(l, l);
    for (const p of this.players.values()) if (p.load === 4 && !this.loose.some((l) => l.by === p.id)) p.load = 0;
  }

  /** With something in its arms: E puts it down or feeds it to the fire, and a click throws it. */
  private carry(player: Player, item: Loose, buttons: number): void {
    this.rest(player);
    player.task = 'carry';
    player.load = SHAPE[item.kind].heavy || (item.kind === 'bucket' && item.full) ? 4 : 0;
    if (buttons & BUTTON.throw) {
      if (item.kind === 'bucket' && this.bail(player, item)) return;
      hurl(item, player);
      player.load = 0;
      return this.rest(player);
    }
    if (!(buttons & BUTTON.use) || this.spent.has(player.id)) return;
    this.spent.add(player.id);
    const target = findTarget(this.level, this.leaks, player, this.outlook(player));
    player.load = 0;
    this.rest(player);
    if (target?.kind === 'burn') {
      this.mission.burn?.(player, item);
    } else if (target?.kind === 'feed') this.mission.feed?.(player, item, target.index);
    else if (target?.kind === 'store') {
      item.by = BURNT;
      this.mission.use(player, target, false);
    } else if (target?.kind === 'pass') {
      item.by = target.id;
      // Whatever E was doing for its new owner, it is not putting this down.
      this.spent.add(target.id);
    } else if (target?.kind === 'dump' || target?.kind === 'fit' || target?.kind === 'rack' || target?.kind === 'hook' || target?.kind === 'tube') {
      this.mission.fit?.(player, item, target);
      // Keep holding, and the hammering begins.
      if (target.kind === 'fit') this.spent.delete(player.id);
    } else if (target?.kind === 'wrong') player.task = 'carry';
    else Object.assign(item, { by: 0, still: false, vx: player.vx, vy: 0, vz: player.vz });
  }

  /** What one goblin knows of everything it might lay hands on. */
  private outlook(player: Player): Outlook {
    return { trip: this.trip, craft: this.craft, pose: this.pose, sea: this.sea, id: player.id, loose: this.loose, octopuses: this.octopuses.all, sharks: this.sharks.all, ticks: this.ticks.all, lampjaws: this.undersea.lampjaws.is.fish, practice: this.trip.mission === 'dive' ? player.practice : undefined, crew: [...this.players.values()], torn: this.trip.mission === 'race' && this.racing.is.torn > 0, gone: this.racing.is.anchor.is === 'gone', arms: this.trip.mission === 'race' ? this.racing.is : null, engines: this.trip.mission === 'raid' ? this.raiding.is.engines : undefined, bay: this.trip.mission === 'raid' ? this.raiding.is : null, fires: this.mission.fires?.all ?? [], boxes: this.trip.mission === 'dive' ? this.undersea.grid.boxes : [] };
  }

  /** When each goblin last filled or emptied a bucket. */
  private readonly dipped = new Map<number, number>();
  /** A click with a bucket: fill it from the water one stands in, or throw what is in it. False if there is neither, and the bucket itself goes. */
  private bail(p: Player, item: Loose): boolean {
    const B = TUNING.bucket;
    if ((this.tick - (this.dipped.get(p.id) ?? -Infinity)) * STEP < B.seconds) return true;
    const room = roomAt(this.level, p.x, p.y, p.z);
    if (!item.full) {
      const holds = this.bucketful;
      if (room < 0 || this.volumes[room]! < holds || this.around.waterAt(p.x, p.y, p.z) - p.y < B.dips) return false;
      this.volumes[room]! -= holds;
    }
    this.dipped.set(p.id, this.tick);
    item.full = !item.full;
    p.load = item.full ? 4 : 0;
    if (item.full) return true;
    // Whoever is in the way gets it first.
    const [sin, cos] = [-Math.sin(p.yaw), -Math.cos(p.yaw)];
    for (const q of this.players.values()) {
      const [dx, dz] = [q.x - p.x, q.z - p.z];
      const far = Math.hypot(dx, dz);
      if (q === p || q.dead || q.adrift || q.out || far > B.flies + 0.3 || Math.abs(q.y - p.y) > 1.2 || dx * sin + dz * cos < far * 0.85) continue;
      if (this.floor(q, B.downSeconds, sin * B.push, cos * B.push)) this.did(p).pelted++;
    }
    this.mission.splash?.(p, sin, cos);
    const lands = { x: p.x + sin * B.flies, y: p.y, z: p.z + cos * B.flies };
    const aloft = this.level.kind === 'ship' && p.y > DECKS.top - 0.1 && (room < 0 || room === OPEN_DECK);
    if (aloft && Math.abs(lands.z) > SHEER.halfAt(lands.x, DECKS.top)) this.did(p).bailed++;
    else this.spill({ full: false }, aloft ? lands : p);
    return true;
  }

  /** Tonnes in a bucket. */
  private get bucketful(): number {
    return this.level.kind === 'ship' ? TUNING.bucket.holds : TUNING.fire.bucketful;
  }

  /** A bucketful let go aboard. On deck it runs straight back below. */
  private spill(bucket: { full: boolean }, at: { x: number; y: number; z: number }): void {
    bucket.full = false;
    const { level } = this;
    let room = roomAt(level, at.x, at.y, at.z);
    // Off a dry vessel it simply drips away.
    if (level.kind === 'plane') return;
    if (level.kind === 'sub') {
      // In a doorway it runs whichever way it likes.
      if (room >= 0) this.volumes[room]! += this.bucketful;
      return;
    }
    if (room < 0) room = OPEN_DECK;
    if (room === OPEN_DECK && level.covers.some((c) => !covered(level, this.open, level.openings[c.opening]!))) room = GUNS;
    this.volumes[room]! += TUNING.bucket.holds;
  }

  /** Knock a goblin off its feet, unless it has only just got up. */
  floor(p: Player, seconds: number, vx: number, vz: number): boolean {
    if ((this.mercy.get(p.id) ?? 0) > 0) return false;
    if (!p.dead) this.did(p).floored++;
    Object.assign(p, { post: -1, down: Math.round(seconds / STEP), vx: p.vx + vx, vz: p.vz + vz });
    this.mercy.set(p.id, p.down + Math.round(TUNING.leaks.mercySeconds / STEP));
    this.rest(p);
    return true;
  }

  /** Waiting to cast off: a job taken, and goblins aboard. */
  private stepDock(): void {
    const { trip } = this;
    const V = TUNING.voyage;
    this.mission.idle?.();
    const awake = [...this.players.values()].filter((p) => p.awake);
    const ashore = awake.filter((p) => p.x > ASHORE).length;
    if (trip.job < 0 || ashore === awake.length) return void (trip.going = null);
    trip.going = Math.min(trip.going ?? V.patience, ashore ? Infinity : V.castOff) - STEP;
    if (trip.going > 0) return;
    trip.going = null;
    trip.phase = 'dive';
    this.diveStart = this.tick;
    for (const p of this.players.values()) if (p.x > ASHORE) this.board(p);
    this.mission.castOff?.();
  }

  /** In through the sub's top hatch, or over the ship's rail. */
  private board(p: Player): void {
    const { aboard } = this.level;
    Object.assign(p, aboard[p.look % aboard.length]!, { vx: 0, vy: 0, vz: 0, grounded: true, crouched: false, pitch: 0 });
    this.rest(p);
  }

  /** Home. Whoever is `astray` is left out there. */
  finish(astray: (p: Player) => boolean, race?: Pick<Result, 'pay' | 'purse' | 'gnomes' | 'down'>): void {
    const everyone = [...this.players.values()];
    this.lostAt = this.tick;
    this.voyage.finish({
      seconds: Math.round(this.seconds), mended: this.patches.length, woken: this.woken,
      left: everyone.filter((p) => astray(p) && !p.dead).map((p) => p.look),
      tally: everyone.map((p) => this.did(p)).map((t) => Object.fromEntries(Object.entries(t).map(([k, v]) => [k, Math.round(v)])) as unknown as Tally),
    }, race);
    for (const p of everyone) this.spent.add(p.id);
  }

  private stepHome(): void {
    this.mission.idle?.();

    const { ready } = this.trip.result!;
    const awake = [...this.players.values()].filter((p) => p.awake);
    if (awake.every((p) => ready.includes(p.id)) || (this.tick - this.lostAt) * STEP > TUNING.wipe.longest * 2) this.restart(true);
  }

  /** How many are aboard, for scaling trouble. Someone whose connection is down does not count. */
  crew(): number {
    return Math.min(4, Math.max(1, [...this.players.values()].filter((p) => p.awake).length));
  }

  get seconds(): number {
    return (this.tick - this.diveStart) * STEP;
  }

  private stepLungs(): void {
    const everyone = [...this.players.values()];
    this.mission.air(everyone);

    for (const p of everyone) {
      if (p.dead) {
        // Limp for good. Topped up each step, so a browser guessing ahead agrees.
        p.down = 60;
        p.back = Math.max(0, p.back - STEP);
        continue;
      }
      if (p.climbing > 0) continue;
      const cause = this.mission.breathe(p, !p.adrift && headUnder(p, this.around.waterAt(p.x, p.y, p.z)));
      if (cause) this.kill(p, cause);
    }
    if (this.loss) return;
    if (everyone.every((p) => p.dead || !p.awake)) return this.lose();
    // One at a time out of the barrel.
    if (!this.mission.spare || everyone.some((p) => p.climbing > 0)) return;
    const next = everyone.find((p) => p.dead && p.back <= 0);
    if (next) this.wake(next);
  }

  kill(p: Player, cause: Cause): void {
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
    this.deaths.push({ look: p.look, cause, room: p.out || p.adrift ? -2 : roomAt(this.level, p.x, p.y, p.z), at: Math.round(this.seconds) });
  }

  /** A new goblin for a dead one's player, on its way out of the barrel. */
  private wake(p: Player): void {
    const { spares } = this.level;
    const S = TUNING.spares;
    this.mission.woke();
    this.woken++;
    Object.assign(p, {
      x: spares.x, y: spares.y - S.climb, z: spares.z, yaw: spares.yaw, pitch: 0,
      vx: -Math.sin(spares.yaw) * S.hop, vy: 0, vz: -Math.cos(spares.yaw) * S.hop,
      crouched: false, grounded: false, down: 0, climbing: CLIMB_STEPS, breath: 1, dead: null, back: 0,
      // The suit is back on its peg, empty.
      out: false, adrift: false, lock: 0, suit: -1, lamp: false, load: 0,
    });
  }

  private lose(): void {
    const harms = [...this.harm].sort(([, a], [, b]) => b.tonnes - a.tonnes);
    const [id, worst] = harms[0] ?? [];
    this.lostAt = this.tick;
    const bill = billFor(this.trip, this.leaks.length);
    this.trip.bank -= bill;
    this.loss = {
      seconds: Math.round(this.seconds), deaths: this.deaths, mended: this.patches.length, woken: this.woken, ready: [], sunk: this.voyage.worth, bill, shipped: this.trip.mission === 'race' ? Math.round(this.racing.shipped) : 0, ashore: false,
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

  /** The same vessel, dry and whole, with everyone back in the helm for another go, or ashore. */
  restart(ashore = false): void {
    const home = ashore && this.docked;
    // Nothing is chosen yet, back at the dock.
    if (home) this.choose('dive');
    const { level } = this;
    this.leaks.length = this.patches.length = 0;
    this.harm.clear();
    this.workedOn.clear();
    this.mercy.clear();
    this.spent.clear();
    this.deaths = [];
    this.woken = 0;
    this.loss = null;
    this.dive++;
    this.diveStart = this.tick;
    this.nextLeak = this.docked ? TUNING.voyage.grace : TUNING.leaks.first;
    this.voyage.reset();
    this.trip.phase = home ? 'dock' : 'dive';
    if (this.trip.phase === 'dock') this.trip.job = -1;
    this.tally.clear();
    this.omen = null;
    this.undersea.reset();
    this.divers.reset();
    this.racing.reset();
    this.raiding.reset();
    this.racket = 0;
    Object.assign(this.slope, { x: 0, z: 0 });
    this.lopsided = 0;
    this.around = this.fit();
    for (const p of this.players.values()) {
      const spawns = this.trip.phase === 'dock' ? level.dock.spawns : level.spawns;
      Object.assign(p, spawns[p.look % spawns.length]!, {
        pitch: 0, vx: 0, vy: 0, vz: 0, crouched: false, grounded: true, down: 0, climbing: 0, post: -1, ladder: -1, breath: 1, dead: null, back: 0,
        out: false, adrift: false, lock: 0, suit: -1, lamp: false, load: 0, armed: false, jab: 0,
      });
      this.rest(p);
      // E is still down from asking for this dive.
      this.spent.add(p.id);
    }
    if (this.trip.phase === 'dive') this.mission.castOff?.();
  }

  /** Spring a leak somewhere, or at a chosen panel spot. */
  addLeak(spot = findSpot(this.level, this.leaks, this.patches, this.random), by: Harm = 'wear'): Leak | null {
    if (!spot) return null;
    const leak: Leak = { ...spot, id: this.leakId++, size: 0, fixed: 0, needs: null, iron: false, rags: 0 };
    leak.needs = this.repair.needs(this.random);
    leak.iron = leak.needs === 'plate';
    this.leaks.push(leak);
    this.harm.set(leak.id, { room: leak.room, born: this.tick, ended: 0, tonnes: 0, by });
    return leak;
  }

  private stepLeaks(): void {
    const L = TUNING.leaks;
    const R = TUNING.parts.rags;
    const wear = this.mission.wear();
    const leaking = this.leaking && !this.loss && wear;
    if (leaking) this.nextLeak -= STEP * TUNING.crewed.pace[this.crew() - 1]! * (1 + wear.strain * L.strained) * wear.pace * this.dials.leaks;
    // The hull is heard giving way before it does.
    if (leaking && !this.omen && this.nextLeak < L.omen && this.leaks.length < L.mostOpen) {
      this.omen = findSpot(this.level, this.leaks, this.patches, this.random);
    }
    if (leaking && this.nextLeak <= 0) {
      if (this.omen) this.addLeak(this.omen, wear.by);
      this.omen = null;
      const [least, most] = L.every as [number, number];
      // Trouble arrives in pairs.
      this.nextLeak = this.random() < L.pairChance ? 2 + this.random() * 3 : least + this.random() * (most - least);
    }
    for (const leak of this.leaks) {
      // Hammering at a leak also keeps it from getting worse.
      if (leak.fixed === 0 || !this.workedOn.has(leak.id)) leak.size = Math.min(1, leak.size + (STEP / L.growSeconds) * (this.level.kind === 'ship' ? 1 : (leak.rags > 0.3 ? R.grows : 1) / TUNING.parts.slower));
      if (leak.rags) leak.rags = takesRags(leak) ? Math.max(0, leak.rags - STEP / R.lasts) : 0;
    }
    this.workedOn.clear();
    for (let i = this.leaks.length - 1; i >= 0; i--) {
      const leak = this.leaks[i]!;
      if (leak.fixed < 1) continue;
      this.leaks.splice(i, 1);
      this.harm.get(leak.id)!.ended = this.tick;
      this.patches.push({ id: leak.id, x: round(leak.x), y: round(leak.y), z: round(leak.z), yaw: round(leak.yaw), tilt: round(leak.tilt), iron: leak.iron });
    }
  }
  private readonly workedOn = new Set<number>();

  /** Some of the stretches of hull nearest a place give way. */
  spring(at: { x: number; y: number; z: number }, many: number, size: number, by: Harm): void {
    const panels = this.level.panels.map((p) => {
      const middle = spotOn(p, 0.5, 0.5, this.level.hull);
      return { p, away: Math.hypot(middle.x - at.x, middle.y - at.y, middle.z - at.z) };
    }).sort((a, b) => a.away - b.away).slice(0, many);
    for (const { p } of panels) {
      const spot = findSpot({ ...this.level, panels: [p] }, this.leaks, this.patches, this.random);
      const leak = spot && this.addLeak(spot, by);
      if (leak) leak.size = size;
    }
  }

  private stepWater(): void {
    // Only the wind comes in through her.
    if (this.level.kind === 'plane') return this.lean();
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
      if (low === high || high === OPEN_DECK && this.level.kind === 'ship' || levelOf(room, volumes[low]!) > room.ceiling - 0.05) continue;
      const moved = Math.min(volumes[high]!, TUNING.water.scupper * STEP);
      volumes[high]! -= moved;
      volumes[low]! += moved;
    }
    // Covers are only boards.
    for (const c of this.level.covers) {
      const [low, high] = this.level.openings[c.opening]!.rooms;
      const moved = Math.min(volumes[high]!, crammed(rooms[low]!) - volumes[low]!, (levelOf(rooms[high]!, volumes[high]!) - rooms[high]!.floor) * TUNING.race.seams * STEP);
      if (this.open[this.level.hatches.length + this.level.covers.indexOf(c)]) continue;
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
    const { slope } = this.mission;
    if (slope) return void Object.assign(this.slope, slope);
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

  /** Turn a pump for one step, as hard as this many goblins. */
  crank(pump: number, hands: number): void {
    this.cranks[pump]! += STEP * 0.8 * hands;
    const from = this.pumped(pump);
    const before = this.volumes[from]!;
    this.drain(from, TUNING.water.pump * hands);
    this.lifted[pump] = (this.lifted[pump] ?? 0) + before - this.volumes[from]!;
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
      if (player.dead || player.climbing > 0 || player.out || player.adrift || player.lock) continue;
      const mercy = this.mercy.get(player.id) ?? 0;
      if (mercy > 0) {
        this.mercy.set(player.id, mercy - 1);
        continue;
      }
      const water = this.around.waterAt(player.x, player.y, player.z);
      const leak = this.level.kind === 'plane' ? undefined : this.leaks.find((l) => inJet(l, water, player));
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

  waterAt(x: number, y: number, z: number): number {
    return this.around.waterAt(x, y, z);
  }

  rest(player: Player): void {
    player.task = null;
    player.work = 0;
  }

  /** Hands with nothing better to do can talk. Any work, or a knock, cuts it short. */
  private gesture(player: Player, buttons: number): void {
    const busy = player.task || player.dead || player.down > 0 || player.climbing > 0 || player.lock || player.ladder >= 0;
    const asked = signOf(buttons);
    if (busy) player.signing = 0;
    else if (asked && asked <= SIGNS.length) Object.assign(player, { sign: asked, signing: Math.round(TUNING.goblin.signSeconds / STEP) });
    else if (player.signing > 0) player.signing--;
    if (!player.signing) player.sign = 0;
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
    if (player.adrift) return this.rest(player);
    if (player.post >= 0) return this.manPost(player, buttons, using);
    const held = this.loose.find((l) => l.by === player.id);
    if (held && canCarry(player)) return this.carry(player, held, buttons);
    // Coal comes out with the lantern key, which means nothing else without a suit.
    const raking = lamp && !using && player.suit < 0;
    const target = (using || raking) && player.down === 0 && player.climbing === 0 && !this.spent.has(player.id) ? findTarget(this.level, this.leaks, aboard(this.pose, player), this.outlook(player)) : null;
    if (target) {
      const at = { kind: target.kind, index: 'index' in target ? target.index : 'id' in target ? target.id : 0 };
      // What was done to one thing does not count towards the next.
      if (player.at && (player.at.kind !== at.kind || player.at.index !== at.index)) player.work = 0;
      player.at = at;
    }
    if (player.out) {
      this.mission.reach(player, target, (buttons & BUTTON.throw) !== 0);
    }
    if (raking && target?.kind !== 'fire' && target?.kind !== 'main' && !(target?.kind === 'engine' && this.can(player, 'stoker')) && target?.kind !== 'anchor' && target?.kind !== 'gun' && target?.kind !== 'bowgun') return this.rest(player);
    if (!target || (player.out && target.kind !== 'pot' && target.kind !== 'tick' && target.kind !== 'chore')) {
      this.rest(player);
      if (player.load) player.task = 'carry';
      return;
    }
    // The mirror is its player's own affair. See mirror.ts.
    if (target.kind === 'mirror') return this.rest(player);
    if (target.kind === 'ware') {
      player.task = 'station';
      if (this.trip.owned.includes(WARES[target.index]!.key) || this.trip.bank < priceOf(target.index)) return this.rest(player);
      player.work += STEP / TUNING.yard.buySeconds;
      if (player.work < 1) return;
      this.voyage.buy(target.index);
      this.spent.add(player.id);
      return this.rest(player);
    }
    if (target.kind === 'note' || target.kind === 'plank') {
      this.rest(player);
      this.spent.add(player.id);
      if (target.kind === 'note') {
        this.choose(target.mission);
        // Two of the boards have whichever three jobs are going. The race is always the same.
        this.trip.job = { dive: this.trip.offers, race: [0], raid: this.trip.raids }[target.mission][target.index]!;
      } else if (this.trip.job >= 0 && this.trip.mission === target.mission) this.board(player);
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
      const sitter = [...this.players.values()].find((p) => p.post === target.index);
      // A bot gets up for a person.
      if (sitter && (!sitter.bot || player.bot)) return this.rest(player);
      if (sitter) {
        sitter.post = -1;
        this.rest(sitter);
      }
      this.rest(player);
      player.post = target.index;
      player.crouched = false;
      player.task = 'station';
      this.spent.add(player.id);
      return;
    }
    if (target.kind === 'leak') {
      const leak = this.leaks.find((l) => l.id === target.id)!;
      const { needs } = leak;
      if (!this.repair.work(leak, STEP)) return this.rest(player);
      if (!needs) {
        // Rags make no noise.
        this.bustle += TUNING.noise.hammer;
        this.did(player).hammered += STEP;
        this.workedOn.add(target.id);
      }
      player.task = needs ? 'station' : 'hammer';
      player.work = 0;
      return;
    }
    // Nobody walks about while hanging on.
    if (target.kind === 'hold' && buttons & (BUTTON.forward | BUTTON.back | BUTTON.left | BUTTON.right | BUTTON.jump)) return this.rest(player);
    if (target.kind !== 'pump' && target.kind !== 'hatch' && target.kind !== 'cover') return this.mission.use(player, target, raking);
    player.task = 'station';
    if (target.kind === 'pump') {
      this.bustle += TUNING.noise.pump;
      this.did(player).pumped += STEP;
      player.work = 0;
      return this.crank(target.index, 1);
    }
    const { hatches } = this.level;
    const index = target.kind === 'cover' ? hatches.length + target.index : target.index;
    if (target.kind === 'hatch') {
      const hatch = hatches[index]!;
      const [a, b] = hatch.rooms.map((r) => Math.max(this.flooding().levels[r]!, hatch.y0)) as [number, number];
      player.work += STEP / (TUNING.hatch.seconds + TUNING.hatch.perMetre * Math.abs(a - b));
    } else player.work += STEP / TUNING.hatch.seconds;
    if (player.work < 1) return;
    player.work = 1;
    // Nobody gets shut in a doorway: it waits for them to move.
    if (this.open[index] && this.blocked(index)) return;
    this.open[index] = !this.open[index];
    this.around = surroundings(this.level, this.flooding(), this.pose, this.sea);
    this.spent.add(player.id);
    this.rest(player);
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
    this.mission.man(player, on);
  }

  /** Every hatch bangs shut at once, but for those with somebody in the way. */
  slam(): void {
    for (const i of this.level.hatches.keys()) if (this.open[i] && !this.blocked(i)) this.open[i] = false;
    this.around = surroundings(this.level, this.flooding(), this.pose, this.sea);
  }

  private blocked(index: number): boolean {
    const { hatches, covers } = this.level;
    const box = index < hatches.length ? shutBox(hatches[index]!) : lidBox(covers[index - hatches.length]!);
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
      if (lock < 0 && !player.lock) this.undersea.cameIn();
      this.useHands(player, input.buttons);
      if (!player.task || player.post >= 0) player.at = null;
      this.gesture(player, input.buttons);
      player.seq = input.seq;
    }
  }
}
