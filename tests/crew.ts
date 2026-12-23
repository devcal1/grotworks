/** Simulated goblins that walk, swim, hammer and pump through the same buttons as people. */
import { NORMAL, SUB } from '../src/sim/level.ts';
import { BUTTON, eyeHeight, hasRoom, isSwimming, STEP } from '../src/sim/movement.ts';
import { TUNING } from '../src/tuning.ts';
import { type Craft, type Hands } from '../src/sim/craft.ts';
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
interface Job { key: string; x: number; z: number; look: { x: number; y: number; z: number }; post?: number }

/** Sailing crews mend leaks like careful ones, and also work the helm and the sonar. */
export type Habit = 'careful' | 'idle' | 'sailing';

export class Crew {
  readonly world: World;
  readonly habit: Habit;
  private seq = 0;
  /** What the pilot last decided. People do not think thirty times a second. */
  private stopping = false;
  private helm: Hands = { wheel: 0, throttle: 0, ballast: 0 };
  private readonly jobs = new Map<number, Job | null>();

  constructor(size: number, habit: Habit, seed: number) {
    this.world = new World({ random: seeded(seed) });
    this.habit = habit;
    for (let i = 0; i < size; i++) this.world.addPlayer();
  }

  /** Play until the crew is lost or the time is up. */
  play(seconds: number): void {
    for (let i = 0; i < seconds / STEP && !this.world.loss && !this.world.craft.through; i++) {
      const { players, tick } = this.world;
      // People take a moment to notice things.
      if (this.habit !== 'idle' && tick % 20 === 0) this.share();
      this.seq++;
      for (const p of players.values()) this.world.queueInput(p.id, { seq: this.seq, ...this.act(p) });
      this.world.step();
    }
  }

  /** Everyone takes the nearest leak nobody has; then second pairs of hands; then the pump. */
  private share(): void {
    const { world } = this;
    const taken = new Map<string, number>();
    const hands = [...world.players.values()].filter((p) => !p.dead);
    // Someone always steers. The sonar is left when there is mending to do and nobody spare.
    const c = world.craft;
    // A pair in real trouble stops the engine's pull, lets the sub hang there, and both go mending.
    const wet = world.volumes.reduce((a, b) => a + b, 0);
    this.stopping = hands.length < 3 && (world.leaks.some((l) => l.size > 0.45) || world.leaks.length > 1 || wet > (this.stopping ? 8 : 25));
    const still = this.stopping && Math.abs(c.throttle) < 0.08 && Math.hypot(c.vx, c.vz) < 0.9;
    const pilot = this.habit === 'sailing' && !still ? hands[0] : undefined;
    const busy = world.leaks.some((l) => l.size > 0.15) || world.volumes.reduce((a, b) => a + b, 0) > 12;
    // A pair shares: whoever mends runs back for a ping before the last one is too old to steer by.
    const blind = (world.craft.ping?.age ?? 99) > 12 && !world.leaks.some((l) => l.size > 0.7);
    const ears = pilot && (hands.length > 2 || !busy || blind) ? hands[1] : undefined;
    for (const p of world.players.values()) {
      if (p === pilot || p === ears) {
        const index = p === pilot ? 0 : 1;
        const { x, z, at: look } = SUB.posts[index]!;
        this.jobs.set(p.id, { key: `post ${index}`, x, z, look, post: index });
        continue;
      }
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
    if (p.post >= 0) {
      // Let go of the wrong post, or work the right one.
      const tap = this.world.tick % 6 < 3 ? BUTTON.use : 0;
      if (job.post !== p.post) return { ...still, buttons: tap };
      if (job.post === 1) return { ...still, buttons: (this.world.craft.ping?.age ?? 99) > 7 ? BUTTON.jump : 0 };
      if (this.world.tick % 6 === 0) this.helm = steer(this.world.craft, this.stopping);
      const { wheel, throttle, ballast } = this.helm;
      const buttons = (wheel > 0 ? BUTTON.right : wheel < 0 ? BUTTON.left : 0) | (throttle > 0 ? BUTTON.forward : throttle < 0 ? BUTTON.back : 0)
        | (ballast > 0 ? BUTTON.jump : ballast < 0 ? BUTTON.crouch : 0);
      return { ...still, buttons };
    }
    const face = (t: { x: number; z: number }) => Math.atan2(-(t.x - p.x), -(t.z - p.z));
    const away = Math.hypot(job.x - p.x, job.z - p.z);
    if (away < 0.3) {
      const { look } = job;
      const pitch = Math.atan2(look.y - p.y - eyeHeight(p.crouched), Math.hypot(look.x - p.x, look.z - p.z));
      return { buttons: job.post !== undefined && this.world.tick % 6 < 3 ? 0 : BUTTON.use, yaw: face(look), pitch };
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

/**
 * A pilot being told what is on the sonar. Knows only the last ping, the bell's bearing, its own
 * speed and depth: never the canyon itself.
 */
export function steer(c: Craft, stop = false): Hands {
  const lever = (now: number, want: number) => (Math.abs(want - now) < 0.06 ? 0 : Math.sign(want - now));
  if (!c.ping) return { wheel: 0, throttle: lever(c.throttle, 0), ballast: lever(c.ballast, 0) };
  const { ping } = c;
  const [cos, sin] = [Math.cos(c.heading), Math.sin(c.heading)];
  const rocks = ping.echoes.flatMap((echo, i) => {
    if (!echo) return [];
    const way = ping.heading + (i / ping.echoes.length) * Math.PI * 2;
    const [x, z] = [ping.x + Math.cos(way) * Math.abs(echo) - c.x, ping.z + Math.sin(way) * Math.abs(echo) - c.z];
    return [{ ahead: x * cos + z * sin, aside: -x * sin + z * cos, low: echo < 0 }];
  });
  /** How far a hull could go that way before it met something. */
  const free = (turn: number, wide: number, any: boolean) => {
    let far = 80;
    for (const r of rocks) {
      if (r.low && !any) continue;
      const along = r.ahead * Math.cos(turn) + r.aside * Math.sin(turn);
      const off = Math.abs(-r.ahead * Math.sin(turn) + r.aside * Math.cos(turn));
      if (along > 0 && off < wide) far = Math.min(far, along);
    }
    return far;
  };
  const bell = c.heard.find((h) => h.kind === 'bell')?.bearing ?? 0;
  let best = 0;
  let most = -Infinity;
  for (let turn = -1.6; turn <= 1.6; turn += 0.08) {
    const score = Math.min(free(turn, 7, false), 70) + Math.min(free(turn, 11, false), 60) * 0.6 - Math.abs(turn) * 14 - Math.abs(turn - bell) * 5;
    if (score > most) [best, most] = [turn, score];
  }
  const ahead = free(0, 7, false);
  const stale = ping.age > 14;
  const way = c.vx * cos + c.vz * sin;
  const speed = stale || stop ? (way > 0.9 ? -0.4 : 0) : ahead < 26 ? 0.25 : ahead < 45 ? 0.5 : 0.8;
  const climb = free(best, 7, true) < free(best, 7, false) - 4;
  const want = stop ? 0.15 : climb ? 0.8 : ping.under < 7 ? 0.6 : ping.under > 15 ? -0.6 : 0;
  const swing = best - c.turning * 2.5;
  return { wheel: Math.abs(swing) < 0.05 ? 0 : Math.sign(swing), throttle: lever(c.throttle, speed), ballast: lever(c.ballast, want) };
}
