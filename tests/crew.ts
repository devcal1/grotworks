/** Simulated goblins that walk, swim, hammer and pump through the same buttons as people. */
import { NORMAL, SUB } from '../src/sim/level.ts';
import { BUTTON, eyeHeight, hasRoom, isSwimming, STEP } from '../src/sim/movement.ts';
import { TUNING } from '../src/tuning.ts';
import { waterAt } from '../src/sim/water.ts';
import { type Player, World } from '../src/sim/world.ts';

export function seeded(seed: number) {
  return () => (seed = (seed * 16807) % 2147483647) / 2147483647;
}

const CELL = 0.25;
const X0 = -26.5;
const Z0 = -3.5;
const WIDE = Math.round(31.5 / CELL);
const DEEP = Math.round(7 / CELL);
const at = (i: number) => ({ x: X0 + ((i % WIDE) + 0.5) * CELL, z: Z0 + (Math.floor(i / WIDE) + 0.5) * CELL });
const cellOf = (x: number, z: number) =>
  Math.max(0, Math.min(WIDE - 1, Math.floor((x - X0) / CELL))) + WIDE * Math.max(0, Math.min(DEEP - 1, Math.floor((z - Z0) / CELL)));

/** Height of the floor in each square of the sub, or null where nobody can stand. */
const FLOOR = Array.from({ length: WIDE * DEEP }, (_, i) => {
  const { x, z } = at(i);
  let y = -Infinity;
  for (const b of SUB.boxes) if (b.y1 <= 0.65 && b.y1 > y && x > b.x0 - 0.25 && x < b.x1 + 0.25 && z > b.z0 - 0.25 && z < b.z1 + 0.25) y = b.y1;
  return Number.isFinite(y) && hasRoom(SUB.boxes, x, y, z, TUNING.goblin.height) ? y : null;
});
const maps = new Map<number, Int16Array>();

/** Steps from every square to one of them. */
function mapTo(goal: number): Int16Array {
  let map = maps.get(goal);
  if (map) return map;
  maps.set(goal, map = new Int16Array(WIDE * DEEP).fill(-1));
  map[goal] = 0;
  const queue = [goal];
  for (let q = 0; q < queue.length; q++) {
    const i = queue[q]!;
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const [cx, cz] = [(i % WIDE) + dx, Math.floor(i / WIDE) + dz];
      const j = cx + cz * WIDE;
      if (cx < 0 || cz < 0 || cx >= WIDE || cz >= DEEP || map[j] !== -1 || FLOOR[j] === null) continue;
      // Walking from j to i: up no more than a step.
      if ((FLOOR[i] ?? 0) - FLOOR[j]! > TUNING.goblin.stepHeight) continue;
      map[j] = map[i]! + 1;
      queue.push(j);
    }
  }
  return map;
}

/** A place to stand, and what to look at from there. */
interface Job { key: string; x: number; z: number; look: { x: number; y: number; z: number } }

export type Habit = 'careful' | 'idle';

export class Crew {
  readonly world: World;
  readonly habit: Habit;
  private seq = 0;
  private readonly jobs = new Map<number, Job | null>();

  constructor(size: number, habit: Habit, seed: number) {
    this.world = new World({ random: seeded(seed) });
    this.habit = habit;
    for (let i = 0; i < size; i++) this.world.addPlayer();
  }

  /** Play until the crew is lost or the time is up. */
  play(seconds: number): void {
    for (let i = 0; i < seconds / STEP && !this.world.loss; i++) {
      const { players, tick } = this.world;
      // People take a moment to notice things.
      if (this.habit === 'careful' && tick % 20 === 0) this.share();
      this.seq++;
      for (const p of players.values()) this.world.queueInput(p.id, { seq: this.seq, ...this.act(p) });
      this.world.step();
    }
  }

  /** Everyone takes the nearest leak nobody has; then second pairs of hands; then the pump. */
  private share(): void {
    const { world } = this;
    const taken = new Map<string, number>();
    for (const p of world.players.values()) {
      let best: Job | null = null;
      let bestCost = Infinity;
      if (!p.dead) {
        for (const leak of world.leaks) {
          const n = NORMAL[leak.faces];
          const key = `leak ${leak.id}`;
          const spots = [0.5, -0.5].map((aside) => ({ x: leak.x + n.x * 0.6 + n.z * aside, z: leak.z + n.z * 0.6 + n.x * aside }));
          for (const spot of spots) {
            const far = mapTo(cellOf(spot.x, spot.z))[cellOf(p.x, p.z)]!;
            if (FLOOR[cellOf(spot.x, spot.z)] === null || far < 0) continue;
            const cost = far * CELL - leak.size * 8 + (taken.get(key) ?? 0) * 12;
            if (cost < bestCost) [best, bestCost] = [{ key, ...spot, look: leak }, cost];
          }
        }
        const wet = world.volumes.reduce((a, b) => a + b, 0) > 3;
        if (wet && !taken.has('pump') && bestCost > 6) best = { key: 'pump', x: SUB.pump.x, z: SUB.pump.z - 0.7, look: SUB.pump };
      }
      if (best) taken.set(best.key, (taken.get(best.key) ?? 0) + 1);
      this.jobs.set(p.id, best);
    }
  }

  private act(p: Player): { buttons: number; yaw: number; pitch: number } {
    const job = this.jobs.get(p.id);
    const still = { buttons: 0, yaw: p.yaw, pitch: 0 };
    if (!job || p.dead) return still;
    const face = (t: { x: number; z: number }) => Math.atan2(-(t.x - p.x), -(t.z - p.z));
    const away = Math.hypot(job.x - p.x, job.z - p.z);
    if (away < 0.3) {
      const { look } = job;
      const pitch = Math.atan2(look.y - p.y - eyeHeight(p.crouched), Math.hypot(look.x - p.x, look.z - p.z));
      return { buttons: BUTTON.use, yaw: face(look), pitch };
    }
    const map = mapTo(cellOf(job.x, job.z));
    let here = cellOf(p.x, p.z);
    let next: { x: number; z: number } = job;
    if (map[here]! > 1 || map[here] === -1) {
      // The best of the squares round about, looking two ahead so corners are cut.
      let least = Infinity;
      for (let dx = -2; dx <= 2; dx++) for (let dz = -2; dz <= 2; dz++) {
        const j = cellOf(p.x + dx * CELL, p.z + dz * CELL);
        const cost = map[j]!;
        if (cost < 0 || cost + Math.hypot(dx, dz) * 0.2 >= least) continue;
        const middle = cellOf(p.x + dx * CELL / 2, p.z + dz * CELL / 2);
        if (FLOOR[middle] === null) continue;
        least = cost + Math.hypot(dx, dz) * 0.2;
        next = at(j);
      }
    }
    let buttons: number = BUTTON.forward;
    const water = waterAt(SUB, this.world.flooding().levels, p.x, p.z);
    // Duck under the lintel when the water is up to it.
    const door = SUB.hatches.some((h) => Math.hypot((h.x0 + h.x1) / 2 - p.x, (h.z0 + h.z1) / 2 - p.z) < 1.3);
    if (isSwimming(p, water) && door && p.y + TUNING.goblin.height > 1.85) buttons |= BUTTON.crouch;
    return { buttons, yaw: face(next), pitch: 0 };
  }
}
