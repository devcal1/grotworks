/** Bots that walk, swim, hammer and pump through the same buttons as people. They play whole crews in tests, and fill up real ones: see bots.ts. */
import { aboard, canLeave, MOUTH, type Place, toLocal, WAIST } from '../sim/diving.ts';
import { HULL } from '../sim/hull.ts';
import { isLure, LURES } from '../sim/lures.ts';
import { octopusAt } from '../sim/octopus.ts';
import { tickAt } from '../sim/ticks.ts';
import { LOW, MID, POT, SUB, TOP } from '../sim/level.ts';
import { BUTTON, STEP } from '../sim/movement.ts';
import { PLACES, type Site } from '../sim/sites.ts';
import { TUNING } from '../tuning.ts';
import { type Craft, type Hands } from '../sim/craft.ts';
import type { Leak } from '../sim/damage.ts';
import { inSmoke } from '../sim/fire.ts';
import { drowned, PUMP, SCRUBBER, SONAR } from '../sim/power.ts';
import { cheapest, isPart, type Part, PARTS } from '../sim/parts.ts';
import { takesRags } from '../sim/repair.ts';
import { type Player, World } from '../sim/world.ts';
import { CELL, facing, Paths, type Spot } from './paths.ts';
import { Company } from './company.ts';

export function seeded(seed: number) {
  return () => (seed = (seed * 16807) % 2147483647) / 2147483647;
}

const paths = new Paths(SUB, [LOW, MID, TOP], -9.5, 21);
/** Can someone walk and climb from one place to another? */
export const canReach = (from: Spot, to: Spot) => paths.steps(from, to) >= 0;
export const besides = (leak: Leak) => paths.besides(leak);

/** A place to stand, and what to look at from there. */
export interface Job { key: string; x: number; y: number; z: number; look: { x: number; y: number; z: number }; post?: number; /** For a switch: how it should stand. */ want?: boolean }

/**
 * Sailing crews mend leaks like careful ones, work the helm and the sonar, and go silent when they
 * hear the hunter. Loud ones do all of that but the last.
 */
export type Habit = 'careful' | 'idle' | 'sailing' | 'loud';

export class Crew extends Company {
  readonly habit: Habit;
  protected seq = 0;
  /** What the pilot last decided. People do not think thirty times a second. */
  private stopping = false;
  /** Lying silent, going only by the calls heard. */
  protected hush = false;
  protected call = { id: 0, at: 0 };
  /** Blows from the hunter, by time in seconds. */
  readonly rams: number[] = [];
  /** Every fire seen, seconds in the dark, and boxes gone. */
  readonly fires = new Set<number>();
  dark = 0;
  shorts = 0;
  /** Times the giant has reached out, taken hold of the sub, and squeezed. */
  readonly giant = { reached: 0, held: 0, squeezed: 0 };
  /** Do they know to keep still for it? */
  heeds = true;
  /** Times the lampjaws have come, and every tick seen. */
  packs = 0;
  readonly ticks = new Set<number>();
  /** Times the hunter has come. */
  visits = 0;
  /** Which of the places they are making for. */
  protected bound: Site = 'wreck';
  protected helm: Hands = { wheel: 0, throttle: 0, ballast: 0 };
  /** Where the crew wants the ballast lever, as shouted down to the engine room. */
  protected trim = 0;
  private trimming = false;
  protected readonly jobs = new Map<number, Job | null>();
  /** Seconds a goblin stands about before each new job, as people do, and the smallest leak it bothers with. */
  dither = 0;
  shrugs = 0;
  /** Things that could not be got hold of, and when to try again. */
  private readonly missed = new Map<number, number>();
  private readonly since = new Map<number, { key: string; at: number }>();

  /** `size` goblins in a world of their own, or the bots in one that has people in it. */
  constructor(size: number | World, habit: Habit, seed: number, docked = false) {
    super(typeof size === 'number' ? new World({ random: seeded(seed), docked }) : size, typeof size !== 'number');
    this.habit = habit;
    if (typeof size === 'number') for (let i = 0; i < size; i++) this.world.addPlayer();
  }

  protected get finished(): boolean {
    return !!this.world.loss || this.world.craft.through;
  }

  /** What each of them presses next. */
  think(): Map<number, { buttons: number; yaw: number; pitch: number }> {
    const { tick } = this.world;
    this.watch();
    // People take a moment to notice things.
    if (this.habit !== 'idle' && tick % 20 === 0) {
      this.share();
      if (this.deters) this.sendOff();
    }
    return new Map(this.mine.map((p) => [p.id, this.act(p)]));
  }

  /** Do they use the tube and the jars? Only crews that take care do. */
  deters = true;
  private pulsed = 0;
  /** Drummers and flares sent off, and pulses. */
  get deterred(): number {
    return [...this.world.tally.values()].reduce((sum, t) => sum + t.launched + t.pulsed, 0);
  }

  /** What would send off whatever is about: a place on the rack, the pulse, or nothing. */
  private answer(): number | 'pulse' | null {
    const { hunter, undersea: { lures, lampjaws, watcher, grid }, octopuses, players } = this.world;
    const about = [...lures.all];
    if ((hunter.mood === 'hunting' || hunter.mood === 'stalking') && !about.some((l) => l.kind === 'drummer')) return 0;
    if ((lampjaws.is.mood === 'hunting' || (watcher.is.mood === 'hunting' && watcher.is.sees)) && !about.some((l) => l.kind === 'flare')) return 1;
    // One that nobody has gone out to yet, and current to spare.
    if (octopuses.clinging && grid.main && grid.charge > 0.8 && hunter.mood === 'away' && ![...players.values()].some((p) => p.out || p.lock)) return 'pulse';
    return null;
  }

  /** Somebody who is not steering takes something from the loft to the tube, or a hand to the main. */
  protected sendOff(): void {
    if (this.habit !== 'sailing' || this.world.trip.phase === 'dock') return;
    const { world } = this;
    const { left } = world.undersea.lures;
    const answer = this.answer();
    const inside = this.mine.filter((p) => !p.dead && !p.out && !p.lock && p.suit < 0 && !p.down);
    const holder = inside.find((p) => world.loose.some((l) => l.by === p.id && isLure(l.kind)));
    if (holder) {
      const { kind } = world.loose.find((l) => l.by === holder.id)!;
      const index = LURES.indexOf(kind as 'flare');
      const { tube, hooks } = SUB;
      // Hung up again if it is not wanted after all: a drummer with nothing about only calls the beast back.
      this.jobs.set(holder.id, answer === index ? { key: 'tube', x: 6.75, y: TOP, z: 1.1, look: tube } : { key: 'hang', x: 6.7, y: TOP, z: hooks[index]!.z, look: hooks[index]! });
      return;
    }
    // Whoever let the jars go pushes the main back up.
    const { grid } = world.undersea;
    if (grid.pulses > this.pulsed) {
      if (grid.main || grid.charge < 0.08) this.pulsed = grid.pulses;
      else {
        const back = inside.find((p) => p.post < 0 && !this.bearing(p));
        if (back) this.jobs.set(back.id, { key: 'board main', x: -3.2, y: MID, z: SUB.board.main.z, look: SUB.board.main });
        return;
      }
    }
    if (answer === null || (answer !== 'pulse' && !left[answer])) return;
    const who = inside.filter((p) => p.post < 0 && !this.bearing(p)).at(-1) ?? inside.find((p) => p.post > 0);
    if (!who || world.leaks.some((l) => l.size > 0.5)) return;
    this.jobs.set(who.id, answer === 'pulse' ? { key: 'pulse', x: -3.2, y: MID, z: SUB.board.main.z, look: SUB.board.main } : { key: `hook ${answer}`, x: 6.7, y: TOP, z: SUB.hooks[answer]!.z, look: SUB.hooks[answer]! });
  }

  /** Play until the crew is lost, or through, or the time is up. */
  play(seconds: number): void {
    for (let i = 0; i < seconds / STEP && !this.finished; i++) {
      this.seq++;
      for (const [id, act] of this.think()) this.world.queueInput(id, { seq: this.seq, ...act });
      const { act: was, mood } = this.world.hunter;
      const { grid, fires, lampjaws } = this.world.undersea;
      const quiet = lampjaws.is.mood === 'away';
      const { mood: watched, call: said } = this.world.undersea.watcher.is;
      const broken = grid.boxes.filter((b) => b.broken).length;
      this.world.step();
      this.shorts += Math.max(0, grid.boxes.filter((b) => b.broken).length - broken);
      if (quiet && lampjaws.is.mood !== 'away') this.packs++;
      const { giant } = this;
      const { is } = this.world.undersea.watcher;
      if (is.mood !== watched && is.mood === 'hunting') giant.reached++;
      if (is.mood !== watched && is.mood === 'holding') giant.held++;
      if (is.call.id !== said.id && is.call.kind === 'squeeze') giant.squeezed++;
      for (const t of this.world.ticks.all) this.ticks.add(t.id);
      if (!grid.main) this.dark += STEP;
      for (const f of fires.all) this.fires.add(f.id);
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

  /** Nobody gets out through the floor of a sub that is sitting on the bottom. */
  protected get aground(): boolean {
    return this.waiting && !canLeave(this.world.craft);
  }

  /** Send someone to deal with what has hold of the hull. Returns who it is, already given its job. */
  protected fend(pilot: Player | undefined): Player | null {
    const { world } = this;
    const held = world.octopuses.clinging > 0;
    // Nobody knows of a tick until the lamps have been dipping for a while.
    const ticks = world.ticks.all.some((t) => t.mood === 'feeding' && t.fat > 0.15);
    const clinging = held || ticks;
    let who = world.players.get(this.fender);
    const wet = world.volumes.reduce((a, b) => a + b, 0) > 20 || world.leaks.some((l) => l.size > 0.4);
    if (!who || who.dead) {
      who = undefined;
      const free = this.mine.filter((p) => !p.dead && !p.out && !p.lock && p !== pilot);
      // People who are dressed for it can see to it themselves.
      if (clinging && !this.people.some((q) => q.suit >= 0) && !this.hush && !(wet && free.length < 2)) who = free.find((p) => p.armed) ?? free.at(-1);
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
    } else if (held && !who.armed) this.jobs.set(who.id, { key: 'harpoon', x: SUB.harpoons.x - 0.7, y: LOW, z: SUB.harpoons.z, look: SUB.harpoons });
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
    const tick = world.suits[p.suit]! > 0.3 ? world.ticks.all.find((t) => t.mood === 'feeding') : undefined;
    const goal = p.armed && world.suits[p.suit]! > 0.3 ? world.octopuses.all.filter((o) => o.mood === 'clinging').map(octopusAt).sort((a, b) => away(a) - away(b))[0] ?? (tick && tickAt(tick)) : tick && tickAt(tick);
    const side = Math.sign(goal?.z ?? at.z) || 1;
    const abeam = at.z * side > HULL.radius + 0.8;
    if (goal) {
      if (tick && away(tickAt(tick)) < TUNING.tick.reach - 0.2) return toward(tickAt(tick), BUTTON.use);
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
    const taken = this.engaged();
    const alive = this.mine.filter((p) => !p.dead);
    const sails = this.habit === 'sailing' || this.habit === 'loud';
    // Whatever people have taken on is left to them.
    const [helm, sonar] = [this.manned(0), this.manned(1)];
    const fender = sails ? this.fend(helm ? undefined : alive[0]) : null;
    const hands = alive.filter((p) => p !== fender);
    const many = hands.length + this.people.length;
    // Someone always steers. The sonar is left when there is mending to do and nobody spare.
    const c = world.craft;
    const { call } = world.hunter;
    if (call.id !== this.call.id) this.call = { id: call.id, at: world.tick * STEP };
    // Nothing heard for a while means it has gone.
    this.hush = this.habit === 'sailing' && this.call.id > 0 && world.tick * STEP - this.call.at < 14;
    // A pair in real trouble stops the engine's pull, lets the sub hang there, and both go mending.
    const wet = world.volumes.reduce((a, b) => a + b, 0);
    this.stopping = many < 3 && (world.leaks.some((l) => l.size > 0.45) || world.leaks.length > 1 || wet > (this.stopping ? 8 : 25)) || (many < 4 && (world.undersea.fires.heat > 0.25 || wet > (this.stopping ? 15 : 45))) || this.waiting;
    const still = this.stopping && !this.waiting && Math.abs(c.throttle) < 0.08 && Math.hypot(c.vx, c.vz) < 0.9;
    const pilot = sails && !still && !helm ? hands[0] : undefined;
    const busy = world.leaks.some((l) => l.size > 0.15) || world.volumes.reduce((a, b) => a + b, 0) > 12;
    // A pair shares: whoever mends runs back for a ping before the last one is too old to steer by.
    const blind = (world.craft.ping?.age ?? 99) > 12 && !world.leaks.some((l) => l.size > 0.7);
    if (sails) this.trim = this.wish().ballast;
    // One goes below to stop the engine, and later to start it again.
    const stoker = sails && c.running === this.hush && !this.handsOff('engine') ? hands.at(-1) : undefined;
    // A bot with nobody to help it runs between the wheel, the sonar and the fire.
    const alone = this.mixed && !!pilot && hands.length === 1;
    const ears = (pilot || helm) && !sonar && !this.hush && (many > 3 || !busy || blind) ? hands[pilot ? 1 : 0] ?? (alone && blind ? pilot : undefined) : undefined;
    // Blind and in the dark, nobody listens.
    const dark = !world.undersea.grid.main || !world.undersea.grid.on[SONAR];
    const wirer = sails ? this.electrician(hands.filter((p) => p !== pilot && p !== stoker && (p !== ears || dark)), this.hush || (still && !c.running)) : null;
    // Nobody trims the boat or listens for echoes while a leak goes begging.
    const begging = world.leaks.filter((l) => l.size > 0.2 && ![...this.jobs].some(([id, j]) => hands.some((p) => p.id === id) && j?.key.endsWith(`leak ${l.id}`))).length > 0;
    const engineer = sails ? this.engineer(hands.filter((p) => (p !== pilot || alone) && p !== stoker && p !== wirer?.who && (hands.length < 4 || p !== ears)), !this.hush && !still, begging) : null;
    for (const p of this.mine) {
      if (p === fender) continue;
      if (wirer && p === wirer.who) {
        this.jobs.set(p.id, wirer.job);
        continue;
      }
      if (engineer && p === engineer.who) {
        this.jobs.set(p.id, engineer.job);
        continue;
      }
      if (p === stoker && p !== pilot) {
        this.jobs.set(p.id, { key: 'engine', x: SUB.flywheel.x + 0.9, y: LOW, z: SUB.flywheel.z, look: SUB.flywheel });
        continue;
      }
      if (p === pilot || p === ears) {
        const index = p === ears ? 1 : 0;
        const { x, y, z, at: look } = SUB.posts[index]!;
        this.jobs.set(p.id, { key: `post ${index}`, x, y, z, look, post: index });
        continue;
      }
      this.jobs.set(p.id, this.chore(p, taken));
    }
  }

  /** What the pilot would do with every control, knowing what the crew knows. */
  protected wish(): Hands & { ballast: number } {
    if (this.aground) return { wheel: 0, throttle: 0, ballast: 1 };
    return this.hush ? { wheel: 0, throttle: 0, ballast: level(this.world.craft) } : { ...this.helm, ballast: depthWish(this.world.craft, this.stopping) };
  }

  /** Whoever looks after the fire and the ballast, if either wants it. */
  protected engineer(all: Player[], going: boolean, begging = false): { who: Player; job: Job } | null {
    const free = all.filter((p) => !this.bearing(p));
    const c = this.world.craft;
    const who = free.at(-1);
    if (!who) return null;
    // A jet comes before anything when there is nobody else to see to it, but a dying fire that is still wanted.
    if (free.length < 2 && this.world.leaks.some((l) => l.size > 0.4) && (c.fire > 0.1 || !going)) return null;
    // Nobody shovels coal into water, or pulls a lever they have to swim to.
    const deep = this.world.flooding().levels[2]! - LOW;
    if (deep > TUNING.goblin.swimDepth * 0.9) return null;
    // Once at it, fill the firebox properly, but not so that it roars.
    const stoking = this.jobs.get(who.id)?.key === 'fire';
    if (going && !this.attended('fire') && deep < TUNING.craft.douse && c.fire < (stoking ? 0.75 : 0.3)) return { who, job: { key: 'fire', x: SUB.firebox.x + 0.75, y: LOW, z: SUB.firebox.z, look: SUB.firebox } };
    if ((begging && !this.aground) || this.manned(2)) return null;
    const off = Math.abs(this.trim - c.ballast);
    // The lever does not stay where it is put, so a climb or a dive means staying with it.
    this.trimming = off > 0.28 || Math.abs(this.trim) > (this.trimming ? 0.1 : 0.28);
    if (!this.trimming) return null;
    const { x, y, z, at: look } = SUB.posts[2]!;
    return { who, job: { key: 'post 2', x, y, z, look, post: 2 } };
  }

  /** What ought to be switched on, for a crew that can count. `resting` is hanging still with the engine stopped. */
  protected wants(resting: boolean): boolean[] {
    const { grid } = this.world.undersea;
    const { charge, on } = grid;
    const enough = (i: number, keep: number, begin: number) => charge > (on[i] ? keep : begin);
    const low = Math.max(this.world.volumes[3]!, this.world.volumes[4]!);
    const box = SUB.junctions[PUMP]!;
    const safe = !drowned(PUMP, this.world.flooding().levels[3]! + 0.15) && !grid.boxes[PUMP]!.broken && box.y > LOW;
    // Dark while there is anything about that comes to light.
    const { mood } = this.world.undersea.lampjaws.is;
    return [!resting && mood === 'away' && enough(0, 0.25, 0.5), !resting && enough(1, 0.05, 0.12), enough(2, 0.04, 0.1), !resting && safe && low > (on[PUMP] ? 0.5 : 3) && enough(3, 0.2, 0.45)].map((want, i) => want && grid.boxes[i]!.damp < 0.05);
  }

  /** Somebody to the board, if it wants anything: the main first, then whatever stands wrong. */
  protected electrician(all: Player[], resting: boolean): { who: Player; job: Job } | null {
    const free = all.filter((p) => !this.bearing(p));
    const { grid } = this.world.undersea;
    const who = free.find((p) => this.jobs.get(p.id)?.key.startsWith('board')) ?? free.at(-1);
    if (!who) return null;
    // A jet comes first when there is nobody else to see to it.
    if (free.length < 2 && this.world.leaks.some((l) => l.size > 0.4)) return null;
    const at = (key: string, look: Job['look'], want?: boolean) => ({ who, job: { key: `board ${key}`, x: -3.2, y: MID, z: look.z, look, want } });
    if (!grid.main && this.shrugs && grid.charge < 0.3) return null;
    const wrong = this.shrugs ? -1 : this.wants(resting).findIndex((want, i) => want !== grid.on[i] && !this.handsOff(`${i}`));
    // Nothing goes back up on empty jars.
    if (!grid.main && grid.charge > 0.08 && !this.handsOff('main')) return at('main', SUB.board.main);
    if (wrong < 0 || (!grid.main && !resting) || (wrong !== SONAR && wrong !== SCRUBBER && this.world.leaks.some((l) => l.size > 0.4) && !grid.boxes[wrong]!.frayed)) return null;
    return at(`${wrong}`, SUB.board.switches[wrong]!, !grid.on[wrong]);
  }

  /** What a goblin has in its arms, if it is a part that something aboard is waiting for. */
  protected bearing(p: Player): Part | null {
    const { world } = this;
    const kind = world.loose.find((l) => l.by === p.id)?.kind;
    if (!kind || !isPart(kind)) return null;
    const wanted = world.leaks.some((l) => l.needs === kind) || (kind === 'coil' && world.undersea.grid.boxes.some((b) => b.broken && !b.wired));
    return wanted ? kind : null;
  }

  /** Where to get a part from, and how far round that makes the trip: the rack, or something lying about, or the haul. */
  private source(p: Player, part: Part, to: Spot): { job: Omit<Job, 'key'> & { key: string }; far: number } | null {
    const { world } = this;
    const i = PARTS.indexOf(part);
    const rack = SUB.racks[i]!;
    const places: (Spot & { key: string; look: Spot; extra: number })[] = [];
    if (world.undersea.rack[i]! > 0) places.push({ key: 'fetch rack', x: rack.x + 0.75, y: LOW, z: Math.min(rack.z, 1.6), look: rack, extra: 0 });
    for (const [n, l] of world.loose.entries()) {
      if (l.kind !== part || l.by || (this.missed.get(n) ?? 0) > world.tick) continue;
      if (world.waterAt(l.x, l.y, l.z) < l.y + 0.5) for (const near of paths.round(l)) if (l.y - near.y < 1.6) places.push({ key: `fetch ${n}`, ...near, look: { x: l.x, y: l.y + 0.05, z: l.z }, extra: l.afloat ? 7 : 4 });
    }
    const { pen } = SUB;
    if (!places.length && cheapest(world.voyage.is.stowed) >= 0) places.push({ key: 'fetch pen', x: pen.x0 - 0.5, y: MID, z: (pen.z0 + pen.z1) / 2, look: { x: pen.x0 + 0.15, y: pen.y1, z: (pen.z0 + pen.z1) / 2 }, extra: 8 });
    let best: ReturnType<Crew['source']> = null;
    for (const { extra, ...place } of places) {
      const [there, back] = [paths.steps(p, place), paths.steps(place, to)];
      if (there >= 0 && back >= 0 && (!best || (there + back) * CELL + extra < best.far)) best = { job: place, far: (there + back) * CELL + extra };
    }
    return best;
  }

  /** The most pressing leak this goblin could see to, or the pump. */
  protected chore(p: Player, taken: Map<string, number>): Job | null {
    const { world } = this;
    let best: Job | null = null;
    let bestCost = Infinity;
    if (!p.dead) {
      const held = this.bearing(p);
      /** Is somebody else already on the way with one? */
      const coming = (part: Part, waiting: number) => [...world.players.values()].filter((q) => q !== p && !q.dead && this.bearing(q) === part).length >= waiting;
      for (const leak of world.leaks) {
        // While hiding, one hammer at most, and only for a leak that cannot wait.
        if (this.hush && (leak.size < 0.4 || taken.size)) continue;
        if (leak.size < this.shrugs) continue;
        const key = `leak ${leak.id}`;
        for (const spot of besides(leak)) {
          const far = paths.steps(p, spot);
          if (far < 0) continue;
          if (leak.needs && leak.needs !== held) {
            if (held) continue;
            // Somebody is seeing to it. Rags will help until they are back.
            const fetched = (taken.get(key) ?? 0) > 0 || coming(leak.needs, world.leaks.filter((l) => l.needs === leak.needs).length);
            const from = fetched ? null : this.source(p, leak.needs, spot);
            if (from) {
              const cost = from.far - leak.size * 8 - (this.jobs.get(p.id)?.key === `${from.job.key} for ${key}` ? 5 : 0);
              if (cost < bestCost) [best, bestCost] = [{ ...from.job, key: `${from.job.key} for ${key}` }, cost];
            } else if (takesRags(leak) && leak.rags < 0.4 && leak.size > 0.2 && !taken.has(`rags ${leak.id}`)) {
              const cost = far * CELL + 2 - leak.size * 8;
              if (cost < bestCost) [best, bestCost] = [{ key: `rags ${leak.id}`, ...spot, look: leak }, cost];
            }
            continue;
          }
          // Whoever has started on one sees it through.
          const mine = this.jobs.get(p.id)?.key === key ? 5 : 0;
          const cost = far * CELL - leak.size * 8 + (taken.get(key) ?? 0) * 12 - mine;
          if (cost < bestCost) [best, bestCost] = [{ key, ...spot, look: leak }, cost];
        }
      }
      for (const f of world.undersea.fires.all) {
        if (f.size < this.shrugs) continue;
        const key = `blaze ${f.id}`;
        for (const spot of paths.round(f)) {
          const far = paths.steps(p, spot);
          if (far < 0) continue;
          const cost = far * CELL - 4 - f.size * 10 + (taken.get(key) ?? 0) * 6 - (this.jobs.get(p.id)?.key === key ? 5 : 0);
          if (cost < bestCost) [best, bestCost] = [{ key, ...spot, look: { ...f, y: f.y + 0.2 + f.size * 0.4 } }, cost];
        }
      }
      for (const [i, b] of world.undersea.grid.boxes.entries()) {
        const { x, y, z, yaw } = SUB.junctions[i]!;
        if (!b.broken || b.sparks || taken.has(`box ${i}`) || drowned(i, world.waterAt(x, y, z))) continue;
        const spot = { x: x + Math.sin(yaw) * 0.75, y: SUB.rooms[SUB.junctions[i]!.room]!.floor, z };
        if (!b.wired && held !== 'coil') {
          const from = held || coming('coil', 1) ? null : this.source(p, 'coil', spot);
          if (from && from.far + 4 < bestCost) [best, bestCost] = [{ ...from.job, key: `${from.job.key} for box ${i}` }, from.far + 4];
          continue;
        }
        const cost = paths.steps(p, spot) * CELL + 4;
        if (cost >= 4 && cost < bestCost) [best, bestCost] = [{ key: `box ${i}`, ...spot, look: { x, y, z } }, cost];
      }
      // The engine room has a pump of its own; the one in the hold sees to the rest, or helps.
      const wet = SUB.rooms.map((r, i) => (r.floor === LOW ? world.volumes[i]! : 0));
      const [hold, engine] = [SUB.pumps[0]!, SUB.pumps[1]!];
      const own = wet[engine.room]!;
      const rest = Math.max(...wet.filter((_, i) => i !== engine.room));
      const choice = own > 1.5 && own >= rest && !taken.has('pump 1') ? 1 : Math.max(own, rest) > 1.5 && !taken.has('pump 0') ? 0 : own > 1.5 && !taken.has('pump 1') ? 1 : -1;
      if (choice >= 0 && !held && bestCost > 6 && !/^blaze|^fetch.*leak/.test(best?.key ?? '')) best = choice ? { key: 'pump 1', x: engine.x - 0.7, y: LOW, z: engine.z, look: engine } : { key: 'pump 0', x: hold.x, y: MID, z: hold.z - 0.7, look: hold };
    }
    const key = best?.key.split(' for ').at(-1);
    if (key) taken.set(key, (taken.get(key) ?? 0) + 1);
    return best;
  }

  /** Is it still making up its mind about this? */
  protected dithers(p: Player, job: string): boolean {
    // Going for a part and coming back with it is all one errand.
    const key = job.split(' for ').at(-1)!;
    const now = this.world.tick * STEP;
    const last = this.since.get(p.id);
    if (last?.key !== key) this.since.set(p.id, { key, at: now });
    return now - this.since.get(p.id)!.at < this.dither;
  }

  /** Coughing goblins get down under it. */
  protected act(p: Player): { buttons: number; yaw: number; pitch: number } {
    const act = this.does(p);
    this.douse(p, act);
    const { fires } = this.world.undersea;
    if (p.breath < 0.75 && p.post < 0 && !p.out && inSmoke(SUB, fires.smoke, { ...p, crouched: false })) act.buttons |= BUTTON.crouch;
    return act;
  }

  /** Lanterns out while there are lampjaws about, by crews that take care; and lit again after. */
  protected douse(p: Player, act: { buttons: number }): void {
    const { mood } = this.world.undersea.lampjaws.is;
    const want = mood === 'away' || this.shrugs > 0;
    if (p.out && !p.dead && p.lamp !== want && this.world.tick % 12 < 3) act.buttons |= BUTTON.lamp;
  }

  private does(p: Player): { buttons: number; yaw: number; pitch: number } {
    const job = this.jobs.get(p.id);
    const still = { buttons: 0, yaw: p.yaw, pitch: 0 };
    if (p.out && !p.dead) return this.fight(p);
    if (!job || p.dead || p.lock) return still;
    // Something picked up by mistake goes straight down again: nobody hammers with a duck in their arms. Looking up, so that it goes nowhere else.
    const held = this.world.loose.some((l) => l.by === p.id);
    if (held && (job.key === 'tube' || job.key === 'hang')) return paths.arrived(p, job) ? facing(p, job.look, this.world.spent.has(p.id) ? 0 : BUTTON.use) : paths.toward(p, job, this.world.flooding());
    if (held && (!this.bearing(p) || !/^(leak|box|fetch)/.test(job.key))) return { ...still, pitch: 1.3, buttons: this.world.tick % 6 < 3 ? BUTTON.use : 0 };
    // Got it. The next look round says where it goes.
    if (held && !/^(leak|box)/.test(job.key)) return still;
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
      if (this.world.tick % 6 === 0) this.helm = this.hush ? drift(this.world.craft) : steer(this.world.craft, this.stopping, PLACES[this.bound].voice);
      const { wheel, throttle } = this.helm;
      const buttons = (wheel > 0 ? BUTTON.right : wheel < 0 ? BUTTON.left : 0) | (throttle > 0 ? BUTTON.forward : throttle < 0 ? BUTTON.back : 0);
      return { ...still, buttons };
    }
    if (job.want !== undefined && (job.want === this.world.undersea.grid.on[Number(job.key.slice(6))] || (paths.arrived(p, job) && this.world.tick % 6 > 2))) return paths.arrived(p, job) ? facing(p, job.look, 0) : still;
    const piece = /^fetch (\d+)/.exec(job.key)?.[1];
    if (piece && paths.arrived(p, job) && this.world.tick % 45 === 0) {
      const l = this.world.loose[Number(piece)]!;
      if (!l.by) this.missed.set(Number(piece), this.world.tick + 900);
    }
    if (job.key === 'pulse' && paths.arrived(p, job)) return facing(p, job.look, BUTTON.lamp);
    if (paths.arrived(p, job)) return facing(p, job.look, (job.post !== undefined && this.world.tick % 6 < 3) || this.world.spent.has(p.id) ? 0 : BUTTON.use);
    return paths.toward(p, job, this.world.flooding());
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
 * A pilot being told what is on the sonar. Knows only the last ping, the bearing of what it is making for, its own
 * speed and depth: never the sea floor itself.
 */
export function steer(c: Craft, stop = false, voice: Craft['heard'][number]['kind'] = 'bell'): Hands {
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
  const bell = c.heard.find((h) => h.kind === voice)?.bearing ?? 0;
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
