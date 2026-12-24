/** Simulated goblins that walk, swim, hammer and pump through the same buttons as people. */
import { aboard, MOUTH, type Place, toLocal, WAIST } from '../src/sim/diving.ts';
import { HULL, outOf } from '../src/sim/hull.ts';
import { octopusAt } from '../src/sim/octopus.ts';
import { LOW, MID, POT, SUB, TOP } from '../src/sim/level.ts';
import { BUTTON, eyeHeight, hasRoom, isSwimming, STEP } from '../src/sim/movement.ts';
import { TUNING } from '../src/tuning.ts';
import { type Craft, type Hands } from '../src/sim/craft.ts';
import type { Leak } from '../src/sim/damage.ts';
import { waterAt } from '../src/sim/water.ts';
import { type Player, World } from '../src/sim/world.ts';

export function seeded(seed: number) {
  return () => (seed = (seed * 16807) % 2147483647) / 2147483647;
}

const CELL = 0.25;
const X0 = -9.5;
const Z0 = -4;
const WIDE = Math.round(21 / CELL);
const DEEP = Math.round(8 / CELL);
const DECK = WIDE * DEEP;
const DECKS = [LOW, MID, TOP];
const at = (i: number) => ({ x: X0 + ((i % WIDE) + 0.5) * CELL, z: Z0 + (Math.floor((i % DECK) / WIDE) + 0.5) * CELL });
const deckOf = (y: number) => (y < MID - 0.7 ? 0 : y < TOP - 0.7 ? 1 : 2);
const cellOf = (x: number, y: number, z: number) =>
  Math.max(0, Math.min(WIDE - 1, Math.floor((x - X0) / CELL))) + WIDE * Math.max(0, Math.min(DEEP - 1, Math.floor((z - Z0) / CELL))) + DECK * deckOf(y);

/** Height of the floor in each square of each deck, or null where nobody can stand. */
const FLOOR = Array.from({ length: DECK * DECKS.length }, (_, i) => {
  const { x, z } = at(i);
  const deck = DECKS[Math.floor(i / DECK)]!;
  // The foot of a ladder is in the way of anyone walking aft: they would only climb it.
  if (SUB.ladders.some((l) => l.y0 === deck && x < l.x - 0.2 && x > l.x - 0.8 && Math.abs(l.z - z) < 0.5)) return null;
  // Walking across a ladder's hole works, since goblins catch hold and step off the other side.
  const over = SUB.ladders.some((l) => l.y1 >= deck && Math.abs(l.x - x) < 0.45 && Math.abs(l.z - z) < 0.45);
  let y = over ? deck : -Infinity;
  for (const b of SUB.boxes) if (b.y1 <= deck + 0.3 && b.y1 > y && b.y1 > deck - 0.1 && x > b.x0 - 0.25 && x < b.x1 + 0.25 && z > b.z0 - 0.25 && z < b.z1 + 0.25) y = b.y1;
  return Number.isFinite(y) && hasRoom(SUB.boxes, x, y, z, TUNING.goblin.height) ? y : null;
});
/** The squares at each deck a ladder serves, lowest first. */
const LADDERS = SUB.ladders.map((l) => [l.y0, ...l.stops].map((y) => cellOf(l.x, y + 0.1, l.z)));
const maps = new Map<number, Int16Array>();

/** Steps from every square to one of them. */
function mapTo(goal: number): Int16Array {
  let map = maps.get(goal);
  if (map) return map;
  maps.set(goal, map = new Int16Array(FLOOR.length).fill(-1));
  map[goal] = 0;
  const queue = [goal];
  const reach = (j: number, from: number) => {
    if (map[j] !== -1) return;
    map[j] = map[from]! + 1;
    queue.push(j);
  };
  for (let q = 0; q < queue.length; q++) {
    const i = queue[q]!;
    for (const ends of LADDERS) {
      const n = ends.indexOf(i);
      if (n >= 0) for (const j of [ends[n - 1], ends[n + 1]]) if (j !== undefined) reach(j, i);
    }
    for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const [cx, cz] = [(i % WIDE) + dx, Math.floor((i % DECK) / WIDE) + dz];
      if (cx < 0 || cz < 0 || cx >= WIDE || cz >= DEEP) continue;
      const j = i + dx + dz * WIDE;
      // Walking from j to i: up no more than a step.
      if (FLOOR[j] === null || (FLOOR[i] ?? FLOOR[j]!) - FLOOR[j]! > TUNING.goblin.stepHeight) continue;
      reach(j, i);
    }
  }
  return map;
}

/** Steps left from a place, which may be in a tight spot between squares. -1 if there is no way. */
function stepsFrom(map: Int16Array, p: { x: number; y: number; z: number }): number {
  const here = map[cellOf(p.x, p.y, p.z)]!;
  if (here >= 0) return here;
  const near = [-1, 0, 1].flatMap((dx) => [-1, 0, 1].map((dz) => map[cellOf(p.x + dx * CELL, p.y, p.z + dz * CELL)]!)).filter((n) => n >= 0);
  return near.length ? Math.min(...near) + 1 : -1;
}

/** Can someone walk and climb from one place to another? */
export const canReach = (from: { x: number; y: number; z: number }, to: { x: number; y: number; z: number }) =>
  stepsFrom(mapTo(cellOf(to.x, to.y, to.z)), from) >= 0;

/** Places to stand and hammer at a leak, out of its jet: one each side. */
export function besides(leak: Leak): { x: number; y: number; z: number }[] {
  const n = outOf(leak);
  const floor = DECKS[deckOf(leak.y)]!;
  return [0.5, -0.5].flatMap((aside) => {
    // Where the hull slopes, there is no standing right against it.
    for (let out = 0.6; out < 1.7; out += 0.1) {
      const [x, z] = [leak.x + n.x * out + n.z * aside, leak.z + n.z * out - n.x * aside];
      const near = Math.hypot(x - leak.x, floor + eyeHeight(false) - leak.y, z - leak.z) < TUNING.repair.reach;
      if (near && hasRoom(SUB.boxes, x, floor, z, TUNING.goblin.height)) return [{ x, y: floor, z }];
    }
    return [];
  });
}

/** A place to stand, and what to look at from there. */
export interface Job { key: string; x: number; y: number; z: number; look: { x: number; y: number; z: number }; post?: number }

/**
 * Sailing crews mend leaks like careful ones, work the helm and the sonar, and go silent when they
 * hear the hunter. Loud ones do all of that but the last.
 */
export type Habit = 'careful' | 'idle' | 'sailing' | 'loud';

export class Crew {
  readonly world: World;
  readonly habit: Habit;
  protected seq = 0;
  /** What the pilot last decided. People do not think thirty times a second. */
  private stopping = false;
  /** Lying silent, going only by the calls heard. */
  protected hush = false;
  protected call = { id: 0, at: 0 };
  /** Blows from the hunter, by time in seconds. */
  readonly rams: number[] = [];
  /** Times the hunter has come. */
  visits = 0;
  protected helm: Hands = { wheel: 0, throttle: 0, ballast: 0 };
  /** Where the crew wants the ballast lever, as shouted down to the engine room. */
  protected trim = 0;
  private trimming = false;
  protected readonly jobs = new Map<number, Job | null>();
  /** Seconds a goblin stands about before each new job, as people do, and the smallest leak it bothers with. */
  dither = 0;
  shrugs = 0;
  private readonly since = new Map<number, { key: string; at: number }>();

  constructor(size: number, habit: Habit, seed: number, docked = false) {
    this.world = new World({ random: seeded(seed), docked });
    this.habit = habit;
    for (let i = 0; i < size; i++) this.world.addPlayer();
  }

  protected get finished(): boolean {
    return !!this.world.loss || this.world.craft.through;
  }

  /** Play until the crew is lost, or through, or the time is up. */
  play(seconds: number): void {
    for (let i = 0; i < seconds / STEP && !this.finished; i++) {
      const { players, tick } = this.world;
      // People take a moment to notice things.
      if (this.habit !== 'idle' && tick % 20 === 0) this.share();
      this.seq++;
      for (const p of players.values()) this.world.queueInput(p.id, { seq: this.seq, ...this.act(p) });
      const { act: was, mood } = this.world.hunter;
      this.world.step();
      if (mood === 'away' && this.world.hunter.mood !== 'away') this.visits++;
      if (was === 'charge' && this.world.hunter.act === 'recover') this.rams.push(this.world.tick * STEP);
    }
  }

  /** Whoever is seeing to the octopuses, from the first grumble until the suit is off again. */
  protected fender = 0;
  /** Has the sub to hang still for them? */
  protected get waiting(): boolean {
    const p = this.world.players.get(this.fender);
    return !!p && !p.dead && (p.suit >= 0 || p.out);
  }

  /** Send someone to deal with what has hold of the hull. Returns who it is, already given its job. */
  protected fend(pilot: Player | undefined): Player | null {
    const { world } = this;
    const clinging = world.octopuses.clinging > 0;
    let who = world.players.get(this.fender);
    const wet = world.volumes.reduce((a, b) => a + b, 0) > 20 || world.leaks.some((l) => l.size > 0.4);
    if (!who || who.dead) {
      who = undefined;
      const free = [...world.players.values()].filter((p) => !p.dead && !p.out && !p.lock && p !== pilot);
      if (clinging && !this.hush && !(wet && free.length < 2)) who = free.find((p) => p.armed) ?? free.at(-1);
      this.fender = who?.id ?? 0;
    }
    if (!who) return null;
    if (!clinging && who.suit < 0) {
      this.fender = 0;
      return null;
    }
    if (who.out || who.lock) this.jobs.set(who.id, null);
    else if (who.suit < 0) {
      const peg = SUB.pegs.findIndex((_, i) => world.suits[i]! > 0.6 && ![...world.players.values()].some((q) => q.suit === i));
      if (peg < 0) return this.fender = 0, null;
      const { x, z } = SUB.pegs[peg]!;
      this.jobs.set(who.id, { key: `peg ${peg}`, x: x + 0.6, y: LOW, z, look: SUB.pegs[peg]! });
    } else if (!clinging || world.suits[who.suit]! < 0.5) {
      const { x, z } = SUB.pegs[who.suit]!;
      this.jobs.set(who.id, { key: 'undress', x: x + 0.6, y: LOW, z, look: SUB.pegs[who.suit]! });
    } else if (!who.armed) this.jobs.set(who.id, { key: 'harpoon', x: SUB.harpoons.x - 0.7, y: LOW, z: SUB.harpoons.z, look: SUB.harpoons });
    else this.jobs.set(who.id, { key: 'pot', x: POT.x + 0.15, y: LOW, z: -1.15, look: { ...POT, y: LOW + 1 } });
    return who;
  }

  /** Out in the sea with a harpoon. Knows to stay off the middle of the hull, and mostly sees a shark coming. */
  protected fight(p: Player): { buttons: number; yaw: number; pitch: number } {
    const { world } = this;
    const c = world.craft;
    const at = aboard(c, p);
    const on = world.tick % 6 < 3;
    const toward = (to: Place, buttons: number) => {
      const [dx, dy, dz] = [to.x - at.x, to.y - at.y - WAIST, to.z - at.z];
      return { buttons, yaw: Math.atan2(-dx, -dz) - c.heading, pitch: Math.max(-1.5, Math.min(1.5, Math.atan2(dy, Math.hypot(dx, dz)))) };
    };
    const shark = world.sharks.all.find((s) => s.mood === 'lunging' && s.prey === p.id);
    if (shark && shark.id % 4) {
      const near = Math.hypot(shark.x - p.x, shark.y - p.y - WAIST, shark.z - p.z) < 5;
      return toward(toLocal(c, shark), near && on ? BUTTON.throw : 0);
    }
    const away = (o: Place) => Math.hypot(o.x - at.x, o.y - at.y - WAIST, o.z - at.z);
    const goal = p.armed && world.suits[p.suit]! > 0.3 ? world.octopuses.all.filter((o) => o.mood === 'clinging').map(octopusAt).sort((a, b) => away(a) - away(b))[0] : undefined;
    const side = Math.sign(goal?.z ?? at.z) || 1;
    const abeam = at.z * side > HULL.radius + 0.8;
    if (goal) {
      if (away(goal) < TUNING.harpoon.reach - 0.3) return toward(goal, on ? BUTTON.throw : 0);
      // Out from under, up beside it, and only then in.
      if (at.y < -1.5 && !abeam && goal.y > -2) return toward({ x: goal.x, y: -5, z: side * 6.5 }, BUTTON.forward);
      return toward(at.y < goal.y - 1.8 ? { ...goal, z: side * 5.8 } : goal, BUTTON.forward);
    }
    if (at.y > MOUTH.y - 0.6 && Math.hypot(at.x - MOUTH.x, at.z) > 1.4) return toward({ x: at.x, y: MOUTH.y - 3, z: side * (at.y > 2 ? 9 : 6) }, BUTTON.forward);
    const near = Math.hypot(at.x - MOUTH.x, at.y + 1 - MOUTH.y, at.z) < TUNING.diver.reach - 0.4;
    return toward({ ...MOUTH, y: MOUTH.y - 1.2 }, near && on ? BUTTON.use : BUTTON.forward);
  }

  /** Everyone takes the nearest leak nobody has; then second pairs of hands; then the pump. */
  protected share(): void {
    const { world } = this;
    const taken = new Map<string, number>();
    const alive = [...world.players.values()].filter((p) => !p.dead);
    const sails = this.habit === 'sailing' || this.habit === 'loud';
    const fender = sails ? this.fend(alive[0]) : null;
    const hands = alive.filter((p) => p !== fender);
    // Someone always steers. The sonar is left when there is mending to do and nobody spare.
    const c = world.craft;
    const { call } = world.hunter;
    if (call.id !== this.call.id) this.call = { id: call.id, at: world.tick * STEP };
    // Nothing heard for a while means it has gone.
    this.hush = this.habit === 'sailing' && this.call.id > 0 && world.tick * STEP - this.call.at < 14;
    // A pair in real trouble stops the engine's pull, lets the sub hang there, and both go mending.
    const wet = world.volumes.reduce((a, b) => a + b, 0);
    this.stopping = hands.length < 3 && (world.leaks.some((l) => l.size > 0.45) || world.leaks.length > 1 || wet > (this.stopping ? 8 : 25)) || this.waiting;
    const still = this.stopping && !this.waiting && Math.abs(c.throttle) < 0.08 && Math.hypot(c.vx, c.vz) < 0.9;
    const pilot = sails && !still ? hands[0] : undefined;
    const busy = world.leaks.some((l) => l.size > 0.15) || world.volumes.reduce((a, b) => a + b, 0) > 12;
    // A pair shares: whoever mends runs back for a ping before the last one is too old to steer by.
    const blind = (world.craft.ping?.age ?? 99) > 12 && !world.leaks.some((l) => l.size > 0.7);
    if (sails) this.trim = this.wish().ballast;
    // One goes below to stop the engine, and later to start it again.
    const stoker = sails && c.running === this.hush ? hands.at(-1) : undefined;
    const ears = pilot && !this.hush && (hands.length > 3 || !busy || blind) ? hands[1] : undefined;
    const engineer = sails ? this.engineer(hands.filter((p) => p !== pilot && p !== stoker && (hands.length < 4 || p !== ears)), !this.hush && !still) : null;
    for (const p of world.players.values()) {
      if (p === fender) continue;
      if (engineer && p === engineer.who) {
        this.jobs.set(p.id, engineer.job);
        continue;
      }
      if (p === stoker && p !== pilot) {
        this.jobs.set(p.id, { key: 'engine', x: SUB.flywheel.x + 0.9, y: LOW, z: SUB.flywheel.z, look: SUB.flywheel });
        continue;
      }
      if (p === pilot || p === ears) {
        const index = p === pilot ? 0 : 1;
        const { x, y, z, at: look } = SUB.posts[index]!;
        this.jobs.set(p.id, { key: `post ${index}`, x, y, z, look, post: index });
        continue;
      }
      this.jobs.set(p.id, this.chore(p, taken));
    }
  }

  /** What the pilot would do with every control, knowing what the crew knows. */
  protected wish(): Hands & { ballast: number } {
    return this.hush ? { wheel: 0, throttle: 0, ballast: level(this.world.craft) } : { ...this.helm, ballast: depthWish(this.world.craft, this.stopping) };
  }

  /** Whoever looks after the fire and the ballast, if either wants it. */
  protected engineer(free: Player[], going: boolean): { who: Player; job: Job } | null {
    const c = this.world.craft;
    const who = free.at(-1);
    if (!who) return null;
    // A jet comes before anything when there is nobody else to see to it, but a dying fire that is still wanted.
    if (free.length < 2 && this.world.leaks.some((l) => l.size > 0.4) && (c.fire > 0.1 || !going)) return null;
    // Once at it, fill the firebox properly, but not so that it roars.
    const stoking = this.jobs.get(who.id)?.key === 'fire';
    if (going && c.fire < (stoking ? 0.75 : 0.3)) return { who, job: { key: 'fire', x: SUB.firebox.x + 0.75, y: LOW, z: SUB.firebox.z, look: SUB.firebox } };
    const off = Math.abs(this.trim - c.ballast);
    // The lever does not stay where it is put, so a climb or a dive means staying with it.
    this.trimming = off > 0.28 || Math.abs(this.trim) > (this.trimming ? 0.1 : 0.28);
    if (!this.trimming) return null;
    const { x, y, z, at: look } = SUB.posts[2]!;
    return { who, job: { key: 'post 2', x, y, z, look, post: 2 } };
  }

  /** The most pressing leak this goblin could see to, or the pump. */
  protected chore(p: Player, taken: Map<string, number>): Job | null {
    const { world } = this;
    let best: Job | null = null;
    let bestCost = Infinity;
    if (!p.dead) {
      for (const leak of world.leaks) {
        // While hiding, one hammer at most, and only for a leak that cannot wait.
        if (this.hush && (leak.size < 0.4 || taken.size)) continue;
        if (leak.size < this.shrugs) continue;
        const key = `leak ${leak.id}`;
        for (const spot of besides(leak)) {
          const far = stepsFrom(mapTo(cellOf(spot.x, spot.y, spot.z)), p);
          if (far < 0) continue;
          // Whoever has started on one sees it through.
          const mine = this.jobs.get(p.id)?.key === key ? 5 : 0;
          const cost = far * CELL - leak.size * 8 + (taken.get(key) ?? 0) * 12 - mine;
          if (cost < bestCost) [best, bestCost] = [{ key, ...spot, look: leak }, cost];
        }
      }
      // The engine room has a pump of its own; the one in the hold sees to the rest, or helps.
      const wet = SUB.rooms.map((r, i) => (r.floor === LOW ? world.volumes[i]! : 0));
      const [hold, engine] = [SUB.pumps[0]!, SUB.pumps[1]!];
      const own = wet[engine.room]!;
      const rest = Math.max(...wet.filter((_, i) => i !== engine.room));
      const choice = own > 1.5 && own >= rest && !taken.has('pump 1') ? 1 : Math.max(own, rest) > 1.5 && !taken.has('pump 0') ? 0 : own > 1.5 && !taken.has('pump 1') ? 1 : -1;
      if (choice >= 0 && bestCost > 6) best = choice ? { key: 'pump 1', x: engine.x - 0.7, y: LOW, z: engine.z, look: engine } : { key: 'pump 0', x: hold.x, y: MID, z: hold.z - 0.7, look: hold };
    }
    if (best) taken.set(best.key, (taken.get(best.key) ?? 0) + 1);
    return best;
  }

  /** Is it still making up its mind about this? */
  protected dithers(p: Player, key: string): boolean {
    const now = this.world.tick * STEP;
    const last = this.since.get(p.id);
    if (last?.key !== key) this.since.set(p.id, { key, at: now });
    return now - this.since.get(p.id)!.at < this.dither;
  }

  protected act(p: Player): { buttons: number; yaw: number; pitch: number } {
    const job = this.jobs.get(p.id);
    const still = { buttons: 0, yaw: p.yaw, pitch: 0 };
    if (p.out && !p.dead) return this.fight(p);
    if (!job || p.dead || p.lock) return still;
    // Something picked up by mistake goes straight down again: nobody hammers with a duck in their arms.
    if (this.world.loose.some((l) => l.by === p.id)) return { ...still, buttons: this.world.tick % 6 < 3 ? BUTTON.use : 0 };
    if (this.dither && this.dithers(p, job.key)) return still;
    if (p.post >= 0) {
      // Let go of the wrong post, or work the right one.
      const tap = this.world.tick % 6 < 3 ? BUTTON.use : 0;
      if (job.post !== p.post) return { ...still, buttons: tap };
      if (job.post === 2) {
        const off = this.trim - this.world.craft.ballast;
        return { ...still, buttons: Math.abs(off) < 0.05 ? 0 : off > 0 ? BUTTON.jump : BUTTON.crouch };
      }
      if (job.post === 1) return { ...still, buttons: (this.world.craft.ping?.age ?? 99) > 7 ? BUTTON.jump : 0 };
      if (this.world.tick % 6 === 0) this.helm = this.hush ? drift(this.world.craft) : steer(this.world.craft, this.stopping);
      const { wheel, throttle } = this.helm;
      const buttons = (wheel > 0 ? BUTTON.right : wheel < 0 ? BUTTON.left : 0) | (throttle > 0 ? BUTTON.forward : throttle < 0 ? BUTTON.back : 0);
      return { ...still, buttons };
    }
    const face = (t: { x: number; z: number }) => Math.atan2(-(t.x - p.x), -(t.z - p.z));
    const away = Math.hypot(job.x - p.x, job.z - p.z);
    if (away < 0.3 && deckOf(job.y) === deckOf(p.y)) {
      const { look } = job;
      const pitch = Math.atan2(look.y - p.y - eyeHeight(p.crouched), Math.hypot(look.x - p.x, look.z - p.z));
      return { buttons: job.post !== undefined && this.world.tick % 6 < 3 ? 0 : BUTTON.use, yaw: face(look), pitch };
    }
    const map = mapTo(cellOf(job.x, job.y, job.z));
    const here = cellOf(p.x, p.y, p.z);
    // Is the way on up or down the ladder here?
    const ladder = SUB.ladders.findIndex((l) => Math.abs(l.x - p.x) < 0.5 && Math.abs(l.z - p.z) < 0.5 && p.y > l.y0 - 0.1 && p.y < l.y1 + 0.1);
    if (ladder >= 0) {
      const ends = LADDERS[ladder]!;
      const costs = ends.map((c) => map[c]!);
      const want = costs.indexOf(Math.min(...costs));
      const goal = [SUB.ladders[ladder]!.y0, ...SUB.ladders[ladder]!.stops][want]!;
      if (p.grounded && goal < p.y - 0.15) return { ...still, yaw: face(SUB.ladders[ladder]!), buttons: BUTTON.forward };
      if (Math.abs(goal - p.y) > (want ? 0.15 : 0.005)) return { ...still, yaw: Math.PI / 2, buttons: goal > p.y ? BUTTON.jump : BUTTON.crouch };
    }
    let next: { x: number; z: number } = job;
    if (map[here]! > 1 || map[here] === -1) {
      // The best of the squares round about, looking two ahead so corners are cut.
      let least = Infinity;
      for (let dx = -2; dx <= 2; dx++) for (let dz = -2; dz <= 2; dz++) {
        const j = cellOf(p.x + dx * CELL, p.y, p.z + dz * CELL);
        const cost = map[j]!;
        if (cost < 0 || cost + Math.hypot(dx, dz) * 0.2 >= least) continue;
        const middle = cellOf(p.x + dx * CELL / 2, p.y, p.z + dz * CELL / 2);
        if (FLOOR[middle] === null) continue;
        least = cost + Math.hypot(dx, dz) * 0.2;
        next = at(j);
      }
    }
    let buttons: number = BUTTON.forward;
    const water = waterAt(SUB, this.world.flooding(), p.x, p.y, p.z);
    // Duck under the lintel when the water is up to it.
    const door = SUB.hatches.find((h) => Math.hypot((h.x0 + h.x1) / 2 - p.x, (h.z0 + h.z1) / 2 - p.z) < 1.3 && p.y > h.y0 - 0.5 && p.y < h.y1);
    if (isSwimming(p, water) && door && p.y + TUNING.goblin.height > door.y1 - 0.05) buttons |= BUTTON.crouch;
    return { buttons, yaw: face(next), pitch: 0 };
  }
}

const nudge = (now: number, want: number) => (Math.abs(want - now) < 0.06 ? 0 : Math.sign(want - now));
/** Ballast to hang where it is. */
const level = (c: Craft) => Math.max(-0.5, Math.min(0.6, -c.vy * 1.5));
/** Hands off: no thrust. */
const drift = (c: Craft): Hands => ({ wheel: 0, throttle: nudge(c.throttle, 0), ballast: 0 });

/** Whether the pilot last saw something low enough to rise over. */
const climbs = new WeakMap<Craft, boolean>();
const sounded = new WeakMap<Craft, { id: number; y: number }>();
/** Where the ballast lever ought to be, going by the last ping. */
export function depthWish(c: Craft, stop = false): number {
  if (!c.ping) return 0;
  // Knows how far it has risen or sunk since, but not how the bottom has changed.
  if (sounded.get(c)?.id !== c.ping.id) sounded.set(c, { id: c.ping.id, y: c.y });
  if (c.ping.age > 14) return 0;
  const under = c.ping.under + c.y - sounded.get(c)!.y;
  return stop ? 0.15 : climbs.get(c) ? 0.8 : under < 7 ? 0.6 : under > 15 ? -0.6 : 0;
}

/**
 * A pilot being told what is on the sonar. Knows only the last ping, the bell's bearing, its own
 * speed and depth: never the sea floor itself.
 */
export function steer(c: Craft, stop = false): Hands {
  const lever = (now: number, want: number) => (Math.abs(want - now) < 0.06 ? 0 : Math.sign(want - now));
  if (!c.ping) return { wheel: 0, throttle: lever(c.throttle, 0), ballast: 0 };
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
    const score = Math.min(free(turn, 7, false), 70) + Math.min(free(turn, 11, false), 60) * 0.6 - Math.abs(turn) * 6 - Math.abs(turn - bell) * 16;
    if (score > most) [best, most] = [turn, score];
  }
  const ahead = free(0, 7, false);
  const stale = ping.age > 14;
  const way = c.vx * cos + c.vz * sin;
  const speed = stale || stop ? (way > 0.9 ? -0.4 : 0) : ahead < 26 ? 0.25 : ahead < 45 ? 0.5 : 0.8;
  const climb = free(best, 7, true) < free(best, 7, false) - 4;
  climbs.set(c, climb);
  const swing = best - c.turning * 2.5;
  return { wheel: Math.abs(swing) < 0.05 ? 0 : Math.sign(swing), throttle: lever(c.throttle, speed), ballast: 0 };
}
