import { TUNING } from '../tuning.ts';
import { type Craft, type Hands, handle, launch, listen, MIDDLE, sendPing, stepCraft, type Strike } from './craft.ts';
import { findSpot, inflow, inJet, type Leak, type Patch, spotOn } from './damage.ts';
import { Director } from './director.ts';
import { outOf } from './hull.ts';
import { fromSub, type Hunter, Prowler, type Quarry } from './hunter.ts';
import { type Level, LOW, POT, SUB } from './level.ts';
import { type Loose, stepLoose } from './loose.ts';
import { aboard, canLeave, LOCK_STEPS, splash, WAIST } from './diving.ts';
import { breathe, type Cause, headUnder, used } from './lungs.ts';
import { type Body, BUTTON, CLIMB_STEPS, type Input, STEP, stepBody, type Surroundings } from './movement.ts';
import { holdToRepair, type Repair } from './repair.ts';
import { findTarget } from './use.ts';
import { crammed, flow, roomAt, type Flooding, levelOf, shutBox, surroundings } from './water.ts';

export interface Player extends Body {
  id: number;
  /** Which of the crew's looks this goblin wears; unique within the crew. */
  look: number;
  /** False while the player's connection is down and the goblin is asleep. */
  awake: boolean;
  /** Last input applied, so the player's browser knows which predictions are settled. */
  seq: number;
  /** What its hands are doing. */
  task: 'hammer' | 'station' | null;
  /** How far through heaving a hatch it is, 0 to 1. */
  work: number;
  /** 1 with full lungs, 0 is death. */
  breath: number;
  dead: Cause | null;
  /** Seconds until a dead goblin's player gets another. */
  back: number;
  /** Is its diving lantern lit? */
  lamp: boolean;
}

/** What opened a leak: old age, the weight of the sea, a rock, or the hunter. */
export type Harm = 'wear' | 'depth' | 'rock' | 'beast';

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
  /** Who has asked for another dive. */
  ready: number[];
}

/** Everything about the sub that changes. Plain data, sent to browsers as it is. */
export interface Sub extends Flooding {
  leaks: Leak[];
  loose: Loose[];
  /** Turns of the pump's crank so far. */
  crank: number;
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
  /** Air in each diving suit, 0 to 1. */
  suits: number[];
}

export interface WorldOptions {
  level?: Level;
  random?: () => number;
  repair?: Repair;
}

const laidOut = (level: Level): Loose[] => level.loose.map((l, i) => ({ ...l, yaw: i * 2.1, afloat: false, vx: 0, vz: 0 }));
const round = (n: number, places = 1000) => Math.round(n * places) / places;
const N = TUNING.net;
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
  private nextId = 1;

  readonly leaks: Leak[] = [];
  readonly patches: Patch[] = [];
  readonly loose: Loose[];
  readonly open: boolean[];
  /** Cubic metres of water in each room. */
  readonly volumes: number[];
  crank = 0;
  /** Turn off to keep new leaks from starting. For tests and pictures. */
  leaking = true;
  /** Turn off to keep goblins from running out of breath. For tests and pictures. */
  mortal = true;
  /** Turn off to keep the hunter where it is. For tests and pictures. */
  prowling = true;
  air = 1;
  dive = 1;
  loss: Loss | null = null;
  private diveStart = 0;
  private lostAt = 0;
  private deaths: Loss['deaths'] = [];
  private woken = 0;
  /** Air left in each diving suit. */
  readonly suits: number[];
  /** What each leak of this dive has done so far. */
  private readonly harm = new Map<number, { room: number; born: number; ended: number; tonnes: number; by: Harm }>();
  craft = launch();
  private omen: ReturnType<typeof findSpot> = null;
  private prowler: Prowler;
  director = new Director();
  /** Noise that is dying away, and noise made this step. */
  private racket = 0;
  private bustle = 0;
  private knockRest = 0;
  /** What the pilot's hands did this step. */
  private hands: Hands | null = null;
  private around: Surroundings;
  private nextLeak: number = TUNING.leaks.first;
  private leakId = 1;
  private readonly random: () => number;
  private readonly repair: Repair;
  /** Steps before each goblin can be knocked over again. */
  private readonly mercy = new Map<number, number>();
  /** Goblins that must let go of E before they start another hatch. */
  private readonly spent = new Set<number>();
  /** Who had the lamp key down last step. */
  private readonly lamps = new Set<number>();

  constructor({ level = SUB, random = Math.random, repair = holdToRepair }: WorldOptions = {}) {
    this.level = level;
    this.random = random;
    this.repair = repair;
    this.prowler = new Prowler(random);
    this.open = level.hatches.map(() => true);
    this.volumes = level.rooms.map(() => 0);
    this.suits = level.pegs.map(() => 1);
    this.around = surroundings(level, this.flooding(), this.craft);
    this.loose = laidOut(level);
  }

  get hunter(): Hunter {
    return this.prowler.is;
  }

  flooding(): Flooding {
    return { open: this.open, levels: this.level.rooms.map((r, i) => round(levelOf(r, this.volumes[i]!), 1e4)) };
  }

  /** What browsers are sent. Rounded, because most of a long number is wasted on the wire. */
  sub(): Sub {
    return {
      ...this.flooding(),
      crank: round(this.crank),
      air: round(this.air, 1e4),
      dive: this.dive,
      loss: this.loss,
      craft: this.craftSent(),
      omen: this.omen && { x: round(this.omen.x), y: round(this.omen.y), z: round(this.omen.z) },
      hunter: this.hunterSent(),
      suits: this.suits.map((s) => round(s)),
      leaks: this.leaks.map((l) => ({ ...l, x: round(l.x), y: round(l.y), z: round(l.z), yaw: round(l.yaw), tilt: round(l.tilt), size: round(l.size), fixed: round(l.fixed) })),
      loose: this.loose.map((l) => ({ ...l, x: round(l.x), y: round(l.y), z: round(l.z), yaw: round(l.yaw), vx: 0, vz: 0 })),
    };
  }

  private hunterSent(): Hunter {
    const h = this.hunter;
    return { ...h, x: round(h.x), y: round(h.y), z: round(h.z), vx: round(h.vx, 100), vy: round(h.vy, 100), vz: round(h.vz, 100), heading: round(h.heading), interest: round(h.interest, 100) };
  }

  private craftSent(): Craft {
    const c = this.craft;
    const fine = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, heading: 0, turning: 0, wheel: 0, throttle: 0, ballast: 0, turns: 0, strain: 0, noise: 0 };
    for (const k of Object.keys(fine) as (keyof typeof fine)[]) fine[k] = round(c[k], 1e4);
    return { ...c, ...fine, ping: c.ping && { ...c.ping, age: round(c.ping.age) }, heard: c.heard.map((h) => ({ ...h, bearing: round(h.bearing, 100), loud: round(h.loud, 100) })) };
  }

  addPlayer(): Player {
    const taken = new Set([...this.players.values()].map((p) => p.look));
    let look = 0;
    while (taken.has(look)) look++;
    const spawn = this.level.spawns[look % this.level.spawns.length]!;
    const player: Player = {
      id: this.nextId++, look, awake: true, seq: 0,
      x: spawn.x, y: spawn.y, z: spawn.z, vx: 0, vy: 0, vz: 0,
      yaw: spawn.yaw, pitch: 0, crouched: false, grounded: true, down: 0, climbing: 0, post: -1, ladder: -1, out: false, lock: 0, suit: -1,
      task: null, work: 0, breath: 1, dead: null, back: 0, lamp: false,
    };
    this.players.set(player.id, player);
    this.queues.set(player.id, freshQueue());
    return player;
  }

  removePlayer(id: number): void {
    this.players.delete(id);
    this.queues.delete(id);
    this.mercy.delete(id);
    this.spent.delete(id);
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
    this.stepSub();
    this.stepHunter();
    this.stepLeaks();
    this.stepWater();
    this.stepJets();
    if (this.mortal) this.stepLungs();
    if (this.loss) this.stepLoss();
    stepLoose(this.loose, [...this.players.values()].filter((p) => !p.out), this.around, this.tick * STEP);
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
    if (!this.loss) this.air = Math.max(0, this.air - used(living.length, living.filter((p) => p.task && p.post < 0).length, everyone.length, STEP));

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
      out: false, lock: 0, suit: -1, lamp: false,
    });
  }

  private lose(): void {
    const harms = [...this.harm].sort(([, a], [, b]) => b.tonnes - a.tonnes);
    const [id, worst] = harms[0] ?? [];
    this.lostAt = this.tick;
    this.loss = {
      seconds: Math.round(this.seconds), deaths: this.deaths, mended: this.patches.length, woken: this.woken, ready: [],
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
    if (awake.every((p) => this.loss!.ready.includes(p.id)) || waited > TUNING.wipe.longest) this.restart();
  }

  /** The same sub, dry and whole, with everyone back in the helm. */
  restart(): void {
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
    this.crank = 0;
    this.suits.fill(1);
    this.dive++;
    this.diveStart = this.tick;
    this.nextLeak = TUNING.leaks.first;
    this.craft = launch();
    this.omen = null;
    this.prowler = new Prowler(this.random);
    this.director = new Director();
    this.racket = this.knockRest = 0;
    this.open.fill(true);
    this.volumes.fill(0);
    this.loose.splice(0, Infinity, ...laidOut(level));
    for (const p of this.players.values()) {
      Object.assign(p, level.spawns[p.look % level.spawns.length]!, {
        pitch: 0, vx: 0, vy: 0, vz: 0, crouched: false, grounded: true, down: 0, climbing: 0, post: -1, ladder: -1, breath: 1, dead: null, back: 0,
        out: false, lock: 0, suit: -1, lamp: false,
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
    if (this.leaking && !this.loss) this.nextLeak -= STEP * TUNING.crewed.pace[this.crew() - 1]! * (1 + strain * L.strained) * this.director.pace;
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
    handle(c, this.hands);
    const flooded = this.volumes.reduce((sum, v) => sum + v, 0);
    const strike = stepCraft(c, flooded);
    this.knockRest = Math.max(0, this.knockRest - STEP);
    if (strike && this.knockRest === 0 && strike.hard > 0.25) this.knock(strike);
    if (c.ping) c.ping = { ...c.ping, age: c.ping.age + STEP };

    this.racket *= Math.exp(-STEP / N.fade);
    const engine = c.running ? N.idle + N.engine * Math.abs(c.throttle) : 0;
    const now = engine + this.bustle + this.racket;
    c.noise += (now - c.noise) * (1 - Math.exp(-4 * STEP));
    if (this.tick % 10 === 0) c.heard = listen(c, this.hunter);
  }

  /** The hunter, and the pacing of trouble as a whole. */
  private stepHunter(): void {
    this.director.step(this.leaks, this.volumes.reduce((sum, v) => sum + v, 0), this.hunter.mood, this.random);
    if (!this.prowling) return;
    const { craft, hunter } = this;
    const { id } = hunter.call;
    const divers = [...this.players.values()].filter((p) => p.out && !p.dead)
      .map((p): Quarry => ({ id: p.id, x: p.x, y: p.y + WAIST, z: p.z, vx: p.vx, vy: p.vy, vz: p.vz, noise: splash(p, craft) }));
    const blow = this.prowler.step(craft, this.loss ? 0 : craft.noise, this.director.welcome && !this.loss, divers);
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

  private knock(strike: Strike, by: Harm = 'rock'): void {
    const C = TUNING.craft;
    const { hard, x, y, z } = strike;
    this.racket += hard * TUNING.noise.knock;
    this.craft.jolt = { id: this.craft.jolt.id + 1, x: round(x), y: round(y), z: round(z), hard: round(hard) };
    this.knockRest = hard > C.leakAt ? C.knockRest : 0.8;
    if (hard > C.leakAt && this.leaking && !this.loss && this.leaks.length < TUNING.leaks.mostOpen) {
      // The nearest stretch of hull to the blow gives way.
      const panels = this.level.panels.map((p) => {
        const middle = spotOn(p, 0.5, 0.5);
        return { p, away: Math.hypot(middle.x - x, middle.y - y, middle.z - z) };
      }).sort((a, b) => a.away - b.away).slice(0, hard > C.floorAt ? 2 : 1);
      for (const { p } of panels) {
        const spot = findSpot({ ...this.level, panels: [p] }, this.leaks, this.patches, this.random);
        const leak = spot && this.addLeak(spot, by);
        if (leak) leak.size = Math.min(0.6, 0.12 + hard * 0.16);
      }
    }
    if (hard < C.floorAt) return;
    for (const p of this.players.values()) {
      if (p.dead || p.climbing > 0 || p.out || p.lock) continue;
      p.down = Math.round(1.1 / STEP);
      p.post = -1;
      const away = x > MIDDLE.x ? -1 : 1;
      p.vx = away * hard * 1.2;
      p.vz = -Math.sign(z) * hard * 0.5;
      this.rest(p);
    }
  }

  private stepWater(): void {
    const { rooms } = this.level;
    const { volumes } = this;
    for (const leak of this.leaks) {
      const before = volumes[leak.room]!;
      volumes[leak.room] = Math.min(crammed(rooms[leak.room]!), before + inflow(leak) * TUNING.crewed.pour[this.crew() - 1]! * STEP);
      this.harm.get(leak.id)!.tonnes += volumes[leak.room]! - before;
    }
    flow(this.level, volumes, this.open, STEP);
    for (const i of rooms.keys()) this.drain(i, TUNING.water.seep);
  }

  private drain(room: number, rate: number): void {
    this.volumes[room] = Math.max(0, this.volumes[room]! - rate * STEP);
  }

  /** The pump's pipes run down to every room on the lowest deck, and draw from the fullest. */
  private pumped(): number {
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
    if (this.loss) {
      const asked = using && !this.spent.has(player.id) && (this.tick - this.lostAt) * STEP > TUNING.wipe.pause;
      if (asked && !this.loss.ready.includes(player.id)) this.loss = { ...this.loss, ready: [...this.loss.ready, player.id] };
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
    const target = using && player.down === 0 && player.climbing === 0 && !this.spent.has(player.id) ? findTarget(this.level, this.leaks, aboard(this.craft, player)) : null;
    if (!target) return this.rest(player);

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
    if (target.kind === 'leak') {
      this.bustle += TUNING.noise.hammer;
      this.repair.work(this.leaks.find((l) => l.id === target.id)!, STEP);
      this.workedOn.add(target.id);
      player.task = 'hammer';
      player.work = 0;
      return;
    }
    player.task = 'station';
    if (target.kind === 'engine') {
      player.work += STEP / TUNING.hatch.seconds;
      if (player.work < 1) return;
      this.craft.running = !this.craft.running;
      this.spent.add(player.id);
      return this.rest(player);
    }
    if (target.kind === 'pump') {
      this.bustle += TUNING.noise.pump;
      player.work = 0;
      this.crank += STEP * 0.8;
      this.drain(this.pumped(), TUNING.water.pump);
      return;
    }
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

  /** One at a time. */
  get potTaken(): boolean {
    return [...this.players.values()].some((p) => p.lock !== 0);
  }

  /** At the helm or the sonar. E again lets go, and so does deep water. */
  private manPost(player: Player, buttons: number, using: boolean): void {
    const afloat = this.around.waterAt(player.x, player.y, player.z) - player.y > TUNING.goblin.swimDepth;
    if (player.down > 0 || afloat || (using && !this.spent.has(player.id))) {
      player.post = -1;
      this.spent.add(player.id);
      return this.rest(player);
    }
    player.task = 'station';
    const on = (bit: number) => Number((buttons & bit) !== 0);
    if (this.level.posts[player.post]!.kind === 'helm') {
      this.hands = {
        wheel: on(BUTTON.right) - on(BUTTON.left), throttle: on(BUTTON.forward) - on(BUTTON.back), ballast: on(BUTTON.jump) - on(BUTTON.crouch),
      };
    } else if (on(BUTTON.jump)) this.ping();
  }

  /** Send a ping, if the last has had time to come home. */
  ping(): boolean {
    const { craft } = this;
    if (craft.ping && craft.ping.age < TUNING.sonar.restSeconds) return false;
    craft.ping = sendPing(craft, this.hunter);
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
      }
      return;
    }

    queue.starved = 0;
    if (++queue.steady % N.steadySteps === 0) queue.cushion = Math.max(queue.cushion - 1, N.inputCushion);
    const count = queue.waiting.length > queue.cushion + N.inputBacklog ? 2 : 1;
    for (const input of queue.waiting.splice(0, count)) {
      const { lock } = player;
      stepBody(player, input, this.around);
      if (lock < 0 && !player.lock) this.volumes[LOCK]! += TUNING.diver.bilge;
      this.useHands(player, input.buttons);
      player.seq = input.seq;
    }
  }
}
