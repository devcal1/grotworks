import { TUNING } from '../tuning.ts';
import { findSpot, inflow, inJet, type Leak, type Patch } from './damage.ts';
import { type Level, NORMAL, SUB } from './level.ts';
import { type Loose, stepLoose } from './loose.ts';
import { type Body, BUTTON, type Input, STEP, stepBody, type Surroundings } from './movement.ts';
import { holdToRepair, type Repair } from './repair.ts';
import { findTarget } from './use.ts';
import { capacity, flow, type Flooding, levelOf, shutBox, surroundings, volumeAt } from './water.ts';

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
}

/** Everything about the sub that changes. Plain data, sent to browsers as it is. */
export interface Sub extends Flooding {
  leaks: Leak[];
  loose: Loose[];
  /** Turns of the pump's crank so far. */
  crank: number;
}

export interface WorldOptions {
  level?: Level;
  random?: () => number;
  repair?: Repair;
}

const round = (n: number, places = 1000) => Math.round(n * places) / places;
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
  private around: Surroundings;
  private nextLeak: number = TUNING.leaks.first;
  private leakId = 1;
  private readonly random: () => number;
  private readonly repair: Repair;
  /** Steps before each goblin can be knocked over again. */
  private readonly mercy = new Map<number, number>();
  /** Goblins that must let go of E before they start another hatch. */
  private readonly spent = new Set<number>();

  constructor({ level = SUB, random = Math.random, repair = holdToRepair }: WorldOptions = {}) {
    this.level = level;
    this.random = random;
    this.repair = repair;
    this.open = level.hatches.map(() => true);
    this.volumes = level.rooms.map((r) => volumeAt(r, r.rest));
    this.around = surroundings(level, this.flooding());
    this.loose = level.loose.map((l, i) => ({ ...l, y: 0, yaw: i * 2.1, afloat: false, vx: 0, vz: 0 }));
  }

  flooding(): Flooding {
    return { open: this.open, levels: this.level.rooms.map((r, i) => round(levelOf(r, this.volumes[i]!), 1e4)) };
  }

  /** What browsers are sent. Rounded, because most of a long number is wasted on the wire. */
  sub(): Sub {
    return {
      ...this.flooding(),
      crank: round(this.crank),
      leaks: this.leaks.map((l) => ({ ...l, x: round(l.x), y: round(l.y), z: round(l.z), size: round(l.size), fixed: round(l.fixed) })),
      loose: this.loose.map((l) => ({ ...l, x: round(l.x), y: round(l.y), z: round(l.z), yaw: round(l.yaw), vx: 0, vz: 0 })),
    };
  }

  addPlayer(): Player {
    const taken = new Set([...this.players.values()].map((p) => p.look));
    let look = 0;
    while (taken.has(look)) look++;
    const spawn = this.level.spawns[look % this.level.spawns.length]!;
    const player: Player = {
      id: this.nextId++, look, awake: true, seq: 0,
      x: spawn.x, y: spawn.y, z: spawn.z, vx: 0, vy: 0, vz: 0,
      yaw: spawn.yaw, pitch: 0, crouched: false, grounded: true, down: 0,
      task: null, work: 0,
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
    this.around = surroundings(this.level, this.flooding());
    for (const player of this.players.values()) this.stepPlayer(player);
    // With everyone's connection down, the sea waits for them.
    if (![...this.players.values()].some((p) => p.awake)) return;
    this.stepLeaks();
    this.stepWater();
    this.stepJets();
    stepLoose(this.loose, this.players.values(), this.around, this.tick * STEP);
  }

  /** Spring a leak somewhere, or at a chosen panel spot. */
  addLeak(spot = findSpot(this.level, this.leaks, this.patches, this.random)): Leak | null {
    if (!spot) return null;
    const leak: Leak = { ...spot, id: this.leakId++, size: 0, fixed: 0 };
    this.leaks.push(leak);
    return leak;
  }

  private stepLeaks(): void {
    const L = TUNING.leaks;
    if (this.leaking && (this.nextLeak -= STEP) <= 0) {
      if (this.leaks.length < L.mostOpen) this.addLeak();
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
      this.patches.push({ id: leak.id, x: round(leak.x), y: round(leak.y), z: round(leak.z), faces: leak.faces });
    }
  }
  private readonly workedOn = new Set<number>();

  private stepWater(): void {
    const { rooms } = this.level;
    const { volumes } = this;
    const limit = (i: number) => (volumes[i] = Math.min(volumes[i]!, capacity(rooms[i]!)));
    for (const leak of this.leaks) {
      volumes[leak.room]! += inflow(leak) * STEP;
      limit(leak.room);
    }
    flow(this.level, volumes, this.open, STEP);
    for (const [i, room] of rooms.entries()) this.drain(i, TUNING.water.seep, volumeAt(room, room.rest));
  }

  private drain(room: number, rate: number, floor: number): void {
    const now = this.volumes[room]!;
    if (now > floor) this.volumes[room] = Math.max(floor, now - rate * STEP);
  }

  private stepJets(): void {
    const L = TUNING.leaks;
    for (const player of this.players.values()) {
      const mercy = this.mercy.get(player.id) ?? 0;
      if (mercy > 0) {
        this.mercy.set(player.id, mercy - 1);
        continue;
      }
      const water = this.around.waterAt(player.x, player.z);
      const leak = this.leaks.find((l) => inJet(l, water, player));
      if (!leak) continue;
      const n = NORMAL[leak.faces];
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
  private useHands(player: Player, using: boolean): void {
    if (!using) this.spent.delete(player.id);
    const target = using && player.down === 0 && !this.spent.has(player.id) ? findTarget(this.level, this.leaks, player) : null;
    if (!target) return this.rest(player);

    if (target.kind === 'leak') {
      this.repair.work(this.leaks.find((l) => l.id === target.id)!, STEP);
      this.workedOn.add(target.id);
      player.task = 'hammer';
      player.work = 0;
      return;
    }
    player.task = 'station';
    if (target.kind === 'pump') {
      player.work = 0;
      const engine = this.level.rooms.length - 1;
      this.crank += STEP * 0.8;
      this.drain(engine, TUNING.water.pump, 0);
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

  private blocked(index: number): boolean {
    const box = shutBox(this.level.hatches[index]!);
    const near = (x: number, z: number, radius: number) =>
      x > box.x0 - radius && x < box.x1 + radius && z > box.z0 - radius && z < box.z1 + radius;
    return [...this.players.values()].some((p) => near(p.x, p.z, TUNING.goblin.radius));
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
      }
      return;
    }

    queue.starved = 0;
    if (++queue.steady % N.steadySteps === 0) queue.cushion = Math.max(queue.cushion - 1, N.inputCushion);
    const count = queue.waiting.length > queue.cushion + N.inputBacklog ? 2 : 1;
    for (const input of queue.waiting.splice(0, count)) {
      stepBody(player, input, this.around);
      this.useHands(player, (input.buttons & BUTTON.use) !== 0);
      player.seq = input.seq;
    }
  }
}
