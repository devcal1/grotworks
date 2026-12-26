/** Bots who do the whole job: takes a note, sails to the wreck, dives, hauls, and comes home. */
import { aboard, MOUTH, toLocal, toWorld, WAIST } from '../sim/diving.ts';
import { ASHORE } from '../sim/hull.ts';
import { LOW, MID, POT, SUB } from '../sim/level.ts';
import { inView, watching } from '../sim/giant.ts';
import { LAMPS } from '../sim/power.ts';
import { BUTTON, eyeHeight, STEP } from '../sim/movement.ts';
import { doing } from '../sim/geysers.ts';
import { JOBS, SALVAGE } from '../sim/salvage.ts';
import { CHORES, choresOf, from, GEYSERS, KETTLES, SITES, SUMP } from '../sim/sites.ts';
import { TUNING } from '../tuning.ts';
import type { Player, World } from '../sim/world.ts';
import { Crew, type Habit, type Job } from './crew.ts';

type Act = { buttons: number; yaw: number; pitch: number };
type Place = { x: number; y: number; z: number };
/** Where to hang the sub, what to fetch from there, what else to do, and how high to go over whatever is on the way there. */
export interface Stop { at: Place; pieces: number[]; chores?: number[]; over?: number }

export const SHELF: Stop = { at: { x: 601, y: -144, z: 124 }, pieces: [0, 1, 6, 4, 7, 5, 2, 3] };
export const TRENCH: Stop = { at: { x: 604, y: -166, z: 157 }, pieces: [11, 14, 10, 9] };
/** Everything at the bottom, as deep as the hull will bear. */
export const BOTTOM: Stop = { at: { x: 605, y: -184, z: 163 }, pieces: [16, 17, 15, 13] };

/** Over the village street, and over the middle of the Kettles. */
const STREET = { at: from(SUMP, 2, 0, 20), over: SUMP.floor + 27 };
const WORKS = { at: from(KETTLES, 1, 0, 17), over: KETTLES.floor + 32 };
const named = (...names: string[]) => names.map((n) => SALVAGE.findIndex((k, i) => i >= 20 && k.name === n));
/** What a crew goes for on each job away from the wreck, by its place in JOBS. */
export const ERRANDS: Record<number, Stop[]> = {
  3: [{ ...STREET, pieces: named("Mungo's nephew", "mayor's skull", 'other left boot', 'station clock') }],
  4: [{ ...STREET, pieces: named('other left boot', 'station clock'), chores: choresOf('lantern') }],
  5: [{ ...STREET, pieces: named('chapel bell', 'crate of fittings', "mayor's skull", 'station clock') }],
  6: [...choresOf('sounding').map((i): Stop => ({ at: { x: CHORES[i]!.x, y: KETTLES.floor + 42, z: CHORES[i]!.z }, pieces: [], chores: [i], over: KETTLES.floor + 42 })), { ...WORKS, pieces: named('tin mug', 'iron boot') }],
  7: [{ ...WORKS, pieces: named('tin mug', 'iron boot'), chores: choresOf('valve') }],
  8: [{ ...WORKS, pieces: named('steam heart', "miner's lamp", 'tin mug') }],
};

export class Salvors extends Crew {
  readonly job: number;
  private readonly stops: Stop[];
  /** Whether they bother with leaks once they are there. */
  private readonly mends: boolean;
  /** Pull the red lever once this much is aboard. */
  private readonly panicAt: number;
  private stop = 0;
  private hanging = false;
  private charging = false;
  /** Seconds at which each part of the dive was reached. */
  readonly log: Record<string, number> = {};

  constructor(size: number | World, seed: number, { job = 0, stops = [SHELF], habit = 'sailing' as Habit, panicAt = Infinity, mends = true } = {}) {
    super(size, habit, seed, true);
    this.job = job;
    this.bound = JOBS[job]!.site;
    // Whatever else the board has on it today.
    const { trip } = this.world;
    if (!this.mixed) trip.offers = trip.offers.map((o) => (JOBS[o]!.site === this.bound ? job : o));
    this.stops = stops;
    this.panicAt = panicAt;
    this.mends = mends;
  }

  private get trip() {
    return this.world.voyage.is;
  }
  private note(what: string): void {
    this.log[what] ??= Math.round(this.world.tick * STEP);
  }

  protected override get finished(): boolean {
    return !!this.world.loss || this.trip.phase === 'home';
  }

  /** Those who dive: the last of a pair, or the last two of four. The first always stays. */
  private get divers(): Player[] {
    const all = this.mine;
    // One bot and one person cannot both be out.
    if (this.mixed && all.length < 2 && this.people.some((q) => q.out || q.lock || q.suit >= 0)) return [];
    return all.slice(all.length > 3 ? -2 : -1);
  }
  /** What is still to be fetched at this stop. */
  private get wanted(): number[] {
    return (this.stops[this.stop]?.pieces ?? []).filter((i) => this.trip.pieces[i]!.at === 'sea');
  }
  /** The chapel is gone into, and come out of, by the gap in its side: the walls are in the way of anything straighter. `to` is the next place to swim to and `goal` what it is for, both as seen from the sub. */
  private through(p: Player, to: Place, goal: Place): Place {
    const c = this.world.craft;
    const along = (at: Place) => {
      const [dx, dz] = [at.x - SUMP.x, at.z - SUMP.z];
      return { u: dx * Math.cos(SUMP.turn) + dz * Math.sin(SUMP.turn), w: dz * Math.cos(SUMP.turn) - dx * Math.sin(SUMP.turn), up: at.y - SUMP.floor };
    };
    const inside = ({ u, w, up }: ReturnType<typeof along>) => u > 21 && u < 33 && Math.abs(w) < 3.9 && up < 5;
    const [now, then] = [along(p), along(toWorld(c, goal))];
    if (inside(now) === inside(then)) return to;
    const gate = (w: number, up: number) => toLocal(c, from(SUMP, 30.2, w, up));
    if (inside(now)) return gate(6.5, 1.9);
    // Round the tower, down to the gap, and in.
    if (now.w > 3 && now.w < 7.5 && Math.abs(now.u - 30.2) < 1.8 && now.up < 2.6) return gate(1, 1.3);
    return now.w > 5 && now.w < 11 && Math.abs(now.u - 30.2) < 1.8 ? gate(5.8, 1.3) : gate(8, 6);
  }
  /** And to be done there: by hand, or from the sonar. */
  private get undone(): number[] {
    return (this.stops[this.stop]?.chores ?? []).filter((i) => this.trip.chores[i]! < 1);
  }

  protected override share(): void {
    const { world, trip } = this;
    if (trip.phase === 'dock') return;
    if (!world.craft.through) return super.share();
    this.note('there');
    const { hunter, tick, craft: c } = world;
    if (hunter.call.id !== this.call.id) this.call = { id: hunter.call.id, at: tick * STEP };
    // A loud crew never stops its engine, whatever it hears.
    const loud = this.habit === 'loud';
    this.recall();
    this.hush = !loud && this.call.id > 0 && tick * STEP - this.call.at < 14;

    while (this.stop < this.stops.length && !this.wanted.length && !this.undone.length) this.stop++;
    const listening = this.undone.some((i) => CHORES[i]!.kind === 'sounding');
    const [first, ...rest] = this.mine;
    const helm = this.manned(0);
    const { divers } = this;
    const hands = this.mine.filter((p) => !p.dead && !p.out && !p.lock);
    const pilot = helm ? undefined : first!.dead ? hands[0] : first;
    const done = this.stop >= this.stops.length || this.recalled;
    const goal = this.stops[this.stop]?.at;
    const off = goal ? Math.hypot(goal.x - c.x, goal.z - c.z) : 0;
    this.hanging = !!goal && off < (this.hanging ? 14 : 5) && Math.abs(goal.y - c.y) < 4 && Math.hypot(c.vx, c.vy, c.vz) < (this.hanging ? 1 : 0.4);
    if (this.hanging) this.note(`stop ${this.stop}`);
    const outside = [...world.players.values()].some((p) => !p.dead && (p.out || p.lock));
    if (done && !outside) this.note('homeward');
    this.leaving = done && !outside && !helm;
    this.trim = this.wish().ballast;

    const fender = this.fend(pilot);
    // Silence while hiding, and while hanging still with people out: an idling engine and one hammer are enough to call it.
    // Unless the jars are going: then it is a little noise, or the dark.
    const { charge } = world.undersea.grid;
    this.charging = !this.hush && charge < (this.charging ? 0.5 : 0.12);
    const quiet = !loud && (this.hush || ((this.hanging || (done && outside)) && !this.charging));
    const stoker = world.craft.running === quiet && !this.handsOff('engine') ? hands.filter((p) => p.suit < 0 && p !== fender).at(-1) ?? hands.at(-1) : undefined;
    // With nobody else aboard, the pilot leaves the wheel to see to the lever.
    const below = hands.filter((p) => p !== pilot && p !== stoker && p !== fender && p.suit < 0);
    const dry = below.filter((p) => !divers.includes(p));
    const spare = dry.length ? dry : below;
    const wirer = this.electrician(spare.length ? spare : this.hanging ? hands.filter((p) => p === pilot && p !== stoker) : [], quiet && !this.leaving);
    const engineer = this.engineer(dry.length ? dry : this.hanging || !below.length ? hands.filter((p) => p === pilot && p !== stoker) : below, !quiet && !this.leaving);
    const taken = this.engaged();
    const spot = (key: string, x: number, y: number, z: number, look: Place, post?: number): Job => ({ key, x, y, z, look, post });
    for (const p of [first!, ...rest]) {
      if (p.dead) { this.jobs.set(p.id, null); continue; }
      if (p === fender) continue;
      const leaking = world.leaks.some((l) => l.size > 0.3) || world.volumes.reduce((a, b) => a + b, 0) > 20;
      const steering = (!this.hanging && !(done && outside)) || (done && !outside);
      let job: Job | null = null;
      if (p === wirer?.who && !(p === engineer?.who && c.fire < 0.1)) { this.jobs.set(p.id, wirer.job); continue; }
      if (p === engineer?.who) { this.jobs.set(p.id, engineer.job); continue; }
      if (p === stoker) { this.jobs.set(p.id, { key: 'engine', x: SUB.flywheel.x + 0.9, y: LOW, z: SUB.flywheel.z, look: SUB.flywheel }); continue; }
      if (trip.stowed.length >= this.panicAt && p === hands.at(-1) && !c.blown) job = spot('dump', 3.0, MID, 0.95, SUB.dump);
      else if (p === pilot && steering) job = spot('post 0', SUB.posts[0]!.x, MID, 0, SUB.posts[0]!.at, 0);
      else if (listening && !this.manned(1) && p === (below[0] ?? hands[0]) && off < 20 && world.undersea.grid.on[1]) job = spot('post 1', SUB.posts[1]!.x, SUB.posts[1]!.y, SUB.posts[1]!.z, SUB.posts[1]!.at, 1);
      else if (divers.includes(p) && !listening && this.hanging && !this.hush && p.suit < 0) {
        const peg = SUB.pegs.findIndex((_, i) => (world.suits[i]! > 0.9) && ![...world.players.values()].some((q) => q.suit === i || (q !== p && this.jobs.get(q.id)?.key === `peg ${i}`)));
        if (peg >= 0 && !(leaking && hands.length < 3)) job = spot(`peg ${peg}`, SUB.pegs[peg]!.x + 0.6, LOW, SUB.pegs[peg]!.z, SUB.pegs[peg]!);
      } else if (p.suit >= 0) {
        // Back on its peg if it needs filling, or is finished with.
        const spent = world.suits[p.suit]! < 0.6 || done || !this.hanging;
        const peg = SUB.pegs[p.suit]!;
        job = spent ? spot('undress', peg.x + 0.6, LOW, peg.z, peg) : spot('pot', POT.x + 0.15, LOW, -1.15, { ...POT, y: LOW + 1 });
      }
      if (!job && (trip.rope.piece >= 0) && !taken.has('winch') && !this.attended('winch') && !this.hush && !leaking) {
        taken.set('winch', 1);
        job = spot('winch', SUB.winch.x - 0.75, MID, SUB.winch.z, SUB.winch);
      }
      this.jobs.set(p.id, job ?? (this.mends || !world.craft.through ? this.chore(p, taken) : null));
    }
  }

  /** The giant has its hand out, or hold of her, and they have had a moment to notice. */
  private get frozen(): boolean {
    const { is } = this.world.undersea.watcher;
    if (is.call.id !== this.groan.id) this.groan = { id: is.call.id, at: this.world.tick * STEP };
    return this.heeds && this.habit !== 'loud' && (is.mood === 'hunting' || is.mood === 'holding') && this.world.tick * STEP - this.groan.at > 2;
  }
  private groan = { id: 0, at: 0 };

  /** Whatever they were about to do, but standing still if it can see them, or hanging still in the water. */
  protected override act(p: Player): Act {
    const act = this.busy(p);
    const { is } = this.world.undersea.watcher;
    const { grid } = this.world.undersea;
    const wary = this.heeds && this.habit !== 'loud' && is.mood === 'curious' && watching(this.world.craft.clock) && p.out && inView(p);
    if (!wary && !(this.frozen && (p.out || (is.mood === 'holding' && grid.main && grid.on[LAMPS])))) return act;
    const moves = BUTTON.forward | BUTTON.back | BUTTON.left | BUTTON.right | (p.out ? BUTTON.jump | BUTTON.crouch : 0);
    return p.post >= 0 ? act : { ...act, buttons: act.buttons & ~moves };
  }

  private busy(p: Player): Act {
    const { world, trip } = this;
    if (trip.phase === 'dock') return this.onDock(p);
    if (p.lock || p.dead) return { buttons: 0, yaw: p.yaw, pitch: 0 };
    if (p.out) {
      const act = p.id === this.fender || !world.craft.through ? this.fight(p) : this.swim(p);
      this.douse(p, act);
      return act;
    }
    if (world.craft.through && p.post === 0 && this.jobs.get(p.id)?.post === 0) return { buttons: this.hold(), yaw: p.yaw, pitch: 0 };
    return super.act(p);
  }

  private onDock(p: Player): Act {
    if (p.x < ASHORE) return { buttons: 0, yaw: p.yaw, pitch: 0 };
    const { notes, plank } = SUB.dock;
    const note = notes[SITES.indexOf(this.bound)]!;
    const reading = p.id === 1 && this.trip.job !== this.job;
    const way = (to: Place, buttons: number): Act => ({ buttons, yaw: Math.atan2(-(to.x - p.x), -(to.z - p.z)), pitch: Math.atan2(to.y - p.y - eyeHeight(false), Math.hypot(to.x - p.x, to.z - p.z)) });
    if (reading) return way(note, p.z > note.z + 1.1 ? BUTTON.forward : this.world.tick % 6 < 3 ? BUTTON.use : 0);
    if (Math.abs(p.x - plank.x) > 0.25 && p.z < 3) return way({ x: plank.x, y: 1, z: 2 }, BUTTON.forward);
    return way({ x: plank.x, y: 2, z: plank.z }, p.z < plank.z - 1.2 ? BUTTON.forward : this.world.tick % 6 < 3 ? BUTTON.use : 0);
  }

  /** Once there: over to the next stop and hang still, or up and home. */
  protected override wish() {
    const c = this.world.craft;
    if (!c.through) return super.wish();
    const goal = this.stops[this.stop]?.at;
    // Somebody else is steering, and not to where a bot would have gone: only keep her off the bottom.
    if (this.manned(0) && (!goal || Math.hypot(goal.x - c.x, goal.z - c.z) > 30)) return super.wish();
    if (this.frozen) return { wheel: 0, throttle: this.world.undersea.watcher.is.mood === 'holding' ? 0 : -(c.vx * Math.cos(c.heading) + c.vz * Math.sin(c.heading)) * 0.4, ballast: Math.max(-0.5, Math.min(0.6, -c.vy * 1.5)) };
    if (this.aground) return { wheel: 0, throttle: 0, ballast: 1 };
    if (this.waiting && !this.hanging) return { wheel: 0, throttle: -(c.vx * Math.cos(c.heading) + c.vz * Math.sin(c.heading)) * 0.4, ballast: Math.max(-0.5, Math.min(0.6, -c.vy * 1.5)) };
    if (!goal) return { wheel: 0, throttle: 0, ballast: this.leaving ? 1 : 0 };
    const [dx, dz] = [goal.x - c.x, goal.z - c.z];
    const far = Math.hypot(dx, dz);
    const turn = Math.atan2(dz, dx) - c.heading;
    const off = Math.atan2(Math.sin(turn), Math.cos(turn));
    const way = c.vx * Math.cos(c.heading) + c.vz * Math.sin(c.heading);
    // Near enough, it is easier to back up than to turn round.
    const astern = far < 22 && Math.abs(off) > Math.PI / 2;
    const along = far * Math.cos(off);
    // Clear of the shelf before going down past it.
    const depth = far > 14 ? Math.max(goal.y, this.stops[this.stop]!.over ?? SHELF.at.y - 3) : goal.y;
    const ballast = Math.max(-1, Math.min(1, (depth - c.y) * 0.25 - c.vy * 0.8));
    // Over the lip only once high enough.
    const high = c.y > goal.y - 4 || far < 12;
    const throttle = !high || far < 2.5 ? -way * 0.4 : Math.max(-0.45, Math.min(0.6, (along * 0.09 - way * 0.35)));
    const swing = (astern ? -Math.atan2(Math.sin(off - Math.PI), Math.cos(off - Math.PI)) : off) - c.turning * 2.5;
    return { wheel: Math.abs(swing) < 0.06 || far < 3 ? 0 : Math.sign(swing), throttle, ballast };
  }
  /** Finished, and everyone back aboard. */
  private leaving = false;
  /** Have people decided it is time to go home? They say so by holding the ballast lever up, and take it back by holding it down. */
  private recalled = false;
  private pulling = 0;
  private recall(): void {
    const { ballast } = this.world.craft;
    const pulls = this.mixed && this.people.some((p) => p.post === 2) && Math.abs(ballast) > 0.5;
    this.pulling = pulls ? this.pulling + 1 : 0;
    // Looked at every 20 steps.
    if (this.pulling > 4) this.recalled = ballast > 0;
  }

  /** The pilot's own keys. */
  private hold(): number {
    const { throttle } = this.world.craft;
    const want = this.wish();
    const push = Math.abs(want.throttle - throttle) < 0.05 ? 0 : want.throttle > throttle ? BUTTON.forward : BUTTON.back;
    return push | (want.wheel > 0 ? BUTTON.right : want.wheel < 0 ? BUTTON.left : 0);
  }

  private swim(p: Player): Act {
    const { world, trip } = this;
    const c = world.craft;
    const { hunter } = world;
    const tap = world.tick % 6 < 3 ? BUTTON.use : 0;
    const at = aboard(c, p);
    // Anyone it is after hangs still, and so does anyone who hears it close.
    if (hunter.mood === 'stalking' || (hunter.mood !== 'away' && Math.hypot(hunter.x - p.x, hunter.y - p.y, hunter.z - p.z) < 26)) return { buttons: 0, yaw: p.yaw, pitch: 0 };
    const mine = world.voyage.heldBy(p.id);
    const toward = (aim: Place, buttons: number, goal = aim): Act => {
      const to = this.through(p, aim, goal);
      const [dx, dy, dz] = [to.x - at.x, to.y - at.y - WAIST, to.z - at.z];
      return { buttons, yaw: Math.atan2(-dx, -dz) - c.heading, pitch: Math.max(-1.5, Math.min(1.5, Math.atan2(dy, Math.hypot(dx, dz)))) };
    };
    const others = this.divers.filter((q) => q !== p).map((q) => this.after.get(q.id));
    const { rope } = trip;
    const roped = rope.by === p.id;
    // The rope does one heavy piece at a time, and one diver at a time sees to it.
    const next = this.wanted.find((i) => i !== rope.piece && !(SALVAGE[i]!.heavy && (rope.piece >= 0 || (rope.by && !roped))) && !others.includes(i) && !this.people.some((q) => trip.pieces[i]!.by.includes(q.id)) && !(roped && !SALVAGE[i]!.heavy));
    if (mine < 0) this.after.set(p.id, next);
    const heavy = mine >= 0 && SALVAGE[mine]!.heavy;
    if (heavy) return { buttons: tap, yaw: p.yaw, pitch: 0 };
    // Anything heavy wants the end of the rope first, and not from half way there.
    if (next !== undefined && SALVAGE[next]!.heavy && !roped && world.suits[p.suit]! >= 0.35) {
      const end = toLocal(c, rope);
      const near = Math.hypot(end.x - at.x, end.y - at.y - WAIST, end.z - at.z) < TUNING.salvage.reach - 0.3;
      return toward(end, near ? tap : BUTTON.forward);
    }
    if (roped && next === undefined) return { buttons: tap, yaw: p.yaw, pitch: 0 };
    // Whatever is to be done by hand, once there is nothing left for these hands to fetch.
    const chore = mine < 0 && next === undefined && !roped && world.suits[p.suit]! >= 0.3 ? this.undone.filter((i) => CHORES[i]!.kind !== 'sounding' && !others.includes(-1 - i)).sort((a, b) => Math.hypot(CHORES[a]!.x - p.x, CHORES[a]!.z - p.z) - Math.hypot(CHORES[b]!.x - p.x, CHORES[b]!.z - p.z))[0] : undefined;
    if (chore !== undefined) {
      this.after.set(p.id, -1 - chore);
      const spot = CHORES[chore]!;
      const c0 = world.craft;
      // Nobody waits on top of one that is about to go.
      const g = GEYSERS.find((k) => Math.hypot(k.x - spot.x, k.z - spot.z) < 5);
      const wary = g && (doing(g, c0.clock).rumble > 0.3 || doing(g, c0.clock).blast > 0);
      const to = toLocal(c, spot);
      const far = Math.hypot(to.x - at.x, to.z - at.z);
      if (wary && far < 8) return toward({ x: at.x * 2 - to.x, y: at.y + WAIST, z: at.z * 2 - to.z }, BUTTON.forward);
      if (wary && far < 11) return { buttons: 0, yaw: p.yaw, pitch: 0 };
      const close = Math.hypot(far, to.y - at.y - WAIST) < TUNING.chores.reach - 0.3;
      return toward(far > 3 ? { ...to, y: Math.max(to.y + 2.5, Math.min(at.y + WAIST, to.y + 7)) } : to, close ? BUTTON.use : BUTTON.forward);
    }
    if (mine >= 0 || next === undefined || world.suits[p.suit]! < 0.35 || this.stop >= this.stops.length || this.recalled) {
      const near = Math.hypot(at.x - MOUTH.x, at.y + 1 - MOUTH.y, at.z) < TUNING.diver.reach - 0.2;
      return toward({ ...MOUTH, y: MOUTH.y - 1.2 }, BUTTON.forward | (near ? tap : 0));
    }
    const piece = toLocal(c, trip.pieces[next]!);
    const flat = Math.hypot(piece.x - at.x, piece.z - at.z);
    const near = Math.hypot(flat, piece.y - at.y - WAIST) < TUNING.salvage.reach - 0.2;
    // Over the top of things, then down on them.
    return toward(flat > 3 ? { ...piece, y: Math.max(piece.y + 4, Math.min(at.y + WAIST, piece.y + 7)) } : piece, near ? tap : BUTTON.forward, piece);
  }
  private readonly after = new Map<number, number | undefined>();
}
