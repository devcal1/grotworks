import { TUNING } from '../tuning.ts';
import { type Level, TEST_ROOM } from './level.ts';
import { type Body, type Input, stepBody } from './movement.ts';

export interface Player extends Body {
  id: number;
  /** Which of the crew's looks this goblin wears; unique within the crew. */
  look: number;
  /** False while the player's connection is down and the goblin is asleep. */
  awake: boolean;
  /** Last input applied, so the player's browser knows which predictions are settled. */
  seq: number;
}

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

  constructor(level: Level = TEST_ROOM) {
    this.level = level;
  }

  addPlayer(): Player {
    const taken = new Set([...this.players.values()].map((p) => p.look));
    let look = 0;
    while (taken.has(look)) look++;
    const spawn = this.level.spawns[look % this.level.spawns.length]!;
    const player: Player = {
      id: this.nextId++, look, awake: true, seq: 0,
      x: spawn.x, y: spawn.y, z: spawn.z, vx: 0, vy: 0, vz: 0,
      yaw: spawn.yaw, pitch: 0, crouched: false, grounded: true,
    };
    this.players.set(player.id, player);
    this.queues.set(player.id, freshQueue());
    return player;
  }

  removePlayer(id: number): void {
    this.players.delete(id);
    this.queues.delete(id);
  }

  /** Mark a player's connection as up or down. Either way its input numbering starts afresh. */
  setAwake(id: number, awake: boolean): void {
    const player = this.players.get(id);
    if (!player) return;
    player.awake = awake;
    player.seq = 0;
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
    for (const player of this.players.values()) this.stepPlayer(player);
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
        stepBody(player, { seq: player.seq, buttons: 0, yaw: player.yaw, pitch: player.pitch }, this.level.boxes);
      }
      return;
    }

    queue.starved = 0;
    if (++queue.steady % N.steadySteps === 0) queue.cushion = Math.max(queue.cushion - 1, N.inputCushion);
    const count = queue.waiting.length > queue.cushion + N.inputBacklog ? 2 : 1;
    for (const input of queue.waiting.splice(0, count)) {
      stepBody(player, input, this.level.boxes);
      player.seq = input.seq;
    }
  }
}
