/**
 * Simulated crews for the aeroplane, working her through the same buttons as people: whole ones, to check the balance (see
 * scripts/raids.ts), and the bots who fly with people, who do whatever those people are not doing.
 */
import { aimAt, hangs } from '../sim/bay.ts';
import { SPECIAL } from '../sim/bombs.ts';
import { type Landmark, LANDMARKS } from '../sim/city.ts';
import { bagsOf } from '../sim/decorum.ts';
import { inSmoke } from '../sim/fire.ts';
import { type Engine, RUNWAY, running, STANDS } from '../sim/flight.ts';
import { ASHORE, outOf } from '../sim/hull.ts';
import { BUTTON, STEP } from '../sim/movement.ts';
import { FLOORS, PLANE, TREADS, WALLS } from '../sim/plane.ts';
import { bearsOn, TURRETS } from '../sim/turrets.ts';
import { RAIDS } from '../sim/raids.ts';
import { roomAt } from '../sim/water.ts';
import { type Player, World } from '../sim/world.ts';
import { TUNING } from '../tuning.ts';
import { answers, Company } from './company.ts';
import { seeded } from './crew.ts';
import { facing, type Keys, type Spot } from './paths.ts';

/**
 * Places on the way about her, and which can be reached from which in a straight line. A few by hand are enough: she is
 * one long corridor, with a tunnel over it and a crawlway to each side.
 */
const NODES: Record<string, Spot & { to: string[] }> = {
  nose: { x: 9.7, y: FLOORS.nose, z: 0.3, to: ['steps'] },
  steps: { x: 8.5, y: FLOORS.flight, z: 0.72, to: ['nose', 'wheel'] },
  wheel: { x: 7.4, y: FLOORS.flight, z: 0.72, to: ['steps', 'flight'] },
  flight: { x: 6.2, y: FLOORS.flight, z: 0, to: ['wheel', 'fore'] },
  fore: { x: 4.68, y: FLOORS.flight, z: 0, to: ['flight', 'low', 'high'] },
  low: { x: 4.68, y: FLOORS.bay, z: 0, to: ['fore', 'high', 'bay'] },
  high: { x: 4.4, y: FLOORS.tunnel, z: 0, to: ['fore', 'low', 'before'] },
  before: { x: 2.75, y: FLOORS.tunnel, z: 0, to: ['high', 'cross'] },
  behind: { x: 0.45, y: FLOORS.tunnel, z: 0, to: ['hatch', 'cross'] },
  bay: { x: -1.9, y: FLOORS.bay, z: 0, to: ['low', 'works'] },
  cross: { x: 1.55, y: FLOORS.wing, z: 0, to: ['before', 'behind', 'port', 'starboard'] },
  port: { x: 1.55, y: FLOORS.wing, z: -4.8, to: ['cross', 'out port'] },
  'out port': { x: 1.55, y: FLOORS.wing, z: -8.8, to: ['port'] },
  starboard: { x: 1.55, y: FLOORS.wing, z: 4.8, to: ['cross', 'out starboard'] },
  'out starboard': { x: 1.55, y: FLOORS.wing, z: 8.8, to: ['starboard'] },
  hatch: { x: -2.72, y: FLOORS.tunnel, z: 0, to: ['behind', 'works'] },
  works: { x: -2.72, y: FLOORS.works, z: 0, to: ['hatch', 'bay', 'foot'] },
  middle: { x: -5.4, y: FLOORS.works, z: 0, to: ['foot', 'stairs'] },
  foot: { x: -4.6, y: FLOORS.works, z: 0, to: ['works', 'middle', 'dome'] },
  dome: { x: -4.6, y: 1.2, z: 0, to: ['foot'] },
  stairs: { x: -7.0, y: FLOORS.works, z: 0, to: ['middle', 'tail'] },
  tail: { x: -8.8, y: FLOORS.tail, z: 0, to: ['stairs', 'stern'] },
  stern: { x: -12.4, y: TREADS[3]!.y, z: 0, to: ['tail'] },
};
const NAMES = Object.keys(NODES);
const far = (a: Spot, b: Spot) => Math.hypot(a.x - b.x, (a.y - b.y) * 1.5, a.z - b.z);
/** The way to each place from every other: the next place along, and how far it is in all. */
const WAYS = new Map(NAMES.map((goal) => {
  const next = new Map<string, { by: string; left: number }>([[goal, { by: goal, left: 0 }]]);
  for (let changed = true; changed;) {
    changed = false;
    for (const name of NAMES) for (const by of NODES[name]!.to) {
      const via = next.get(by);
      const left = via && via.left + far(NODES[name]!, NODES[by]!);
      if (left !== undefined && left < (next.get(name)?.left ?? Infinity) - 1e-6) {
        next.set(name, { by, left });
        changed = true;
      }
    }
  }
  return [goal, next];
}));
/** The place one is at, or nearly. Only those in the same part of her count. */
function nearest(p: Spot): string {
  const room = roomAt(PLANE, p.x, p.y + 0.05, p.z);
  const same = NAMES.filter((n) => Math.abs(NODES[n]!.y - p.y) < 0.75 && (roomAt(PLANE, NODES[n]!.x, NODES[n]!.y + 0.05, NODES[n]!.z) === room || room < 0));
  return (same.length ? same : NAMES).reduce((a, b) => (far(NODES[b]!, p) < far(NODES[a]!, p) ? b : a));
}

interface Job { key: string; node: string; at: Spot; look: Spot; /** What must be in its arms, if anything, before it goes. */ wants?: 'brick' | 'plank' }
const BOX = PLANE.stores;
const ENDS = ['out port', 'port', 'starboard', 'out starboard'];
const motor = (i: number) => ({ node: ENDS[i]!, at: { ...NODES[ENDS[i]!]!, z: PLANE.motors[i]!.z }, look: PLANE.motors[i]! });
/** Where to stand to work on something in her skin. */
function beside(l: Spot & { yaw: number; tilt: number; room: number }): { node: string; at: Spot } {
  const n = outOf(l);
  const node = nearest({ x: l.x, y: PLANE.rooms[l.room]!.floor, z: 0 });
  return { node, at: { x: l.x + n.x * 0.4, y: NODES[node]!.y, z: l.z + n.z * 0.72 } };
}
const turn = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/**
 * How well they bomb: metres that the pilot is off the line and that whoever is at the sight is early or late, as often as not, and
 * how many they let go of each time. A guess at people who have done it a few times.
 */
const AIM = { line: 62, timing: 62, stick: 2, apart: 1.1 };

/** How well they shoot: radians that the sight wanders off the mark. */
const SHOOTING = { wanders: 0.05 };
const GUNS = PLANE.posts.flatMap((p, post) => (p.turret === undefined ? [] : [{ post, turret: p.turret, at: p, look: p.at, node: ['dome', 'middle', 'stern'][p.turret]! }]));

/**
 * `careful` ones look after her, and bomb. `careless` ones bomb too, but see to things late or not at all, and never know when to stop.
 * `steerers` get her off the ground and then only fly her. `idle` ones do nothing at all.
 * They circle over the city until it is time to go home.
 */
export class Fliers extends Company {
  readonly habit: 'careful' | 'careless' | 'steerers' | 'idle';
  /** Seconds aloft before they turn for home, and how many times they go over the city first. */
  readonly stay: number;
  readonly passes: number;
  /** Do they man the guns? */
  readonly armed: boolean;
  /** Goblin seconds spent at the guns, for the table. */
  gunning = 0;
  private readonly jobs = new Map<number, Job | null>();
  private seq = 0;
  private readonly luck: () => number;
  /** What they are flying at, how far off they will be, and when they last let one go. */
  private run: { mark: Landmark; index: number; wide: number; late: number; left: number; last: number } | null = null;
  /** Have they had all that she can take? */
  private enough = false;
  /** Those who have come out of the smoke for a breath. */
  private readonly gasping = new Set<number>();
  /** Too high to go straight down to the runway from here, so they are going the other way first. */
  private long = false;
  /** For the table: how many landmarks they have flown at with something to drop. */
  runs = 0;
  /** For the table: how many fell out, and how many of those were hauled in. */
  fell = 0;
  saved = 0;
  /** Goblin seconds spent getting about, and in all. */
  walking = 0;
  all = 0;
  lowest = Infinity;
  /** Whether they met the *Decorum*, and how many broadsides it fired at them. */
  met = 0;
  broad = 0;

  /** `crew` is how many, for a world of their own, or a world with people in it, in which it plays only the bots. */
  constructor(crew: number | World, habit: Fliers['habit'], seed: number, stay = 900, passes = 2, armed = true, job = 0) {
    super(typeof crew === 'number' ? new World({ random: seeded(seed), docked: true }) : crew, typeof crew !== 'number');
    this.armed = armed && habit !== 'careless';
    this.habit = habit;
    this.stay = stay;
    this.passes = passes;
    this.luck = seeded(seed + 7000);
    if (typeof crew !== 'number') return;
    this.world.choose('raid');
    for (let i = 0; i < crew; i++) Object.assign(this.world.addPlayer(), PLANE.aboard[i]);
    Object.assign(this.world.voyage.is, { phase: 'dive', job });
  }

  /** What each of them presses next, by who they are. Once a step. */
  think(): Map<number, Keys> {
    const { world } = this;
    this.watch();
    if (this.habit !== 'idle' && world.tick % (this.careless ? 90 : 20) === 0) this.share();
    return new Map(this.mine.map((p) => [p.id, this.act(p)]));
  }

  play(seconds: number): void {
    const { world } = this;
    for (let i = 0; i < seconds / STEP && !world.loss && !world.voyage.is.result; i++) {
      this.seq++;
      const out = [...world.players.values()].filter((p) => p.adrift);
      for (const [id, keys] of this.think()) world.queueInput(id, { seq: this.seq, ...keys });
      world.step();
      this.fell += [...world.players.values()].filter((p) => p.adrift && !out.includes(p)).length;
      this.saved += out.filter((p) => !p.adrift && !p.dead).length;
      const { decorum } = world.raiding.is;
      if (decorum) [this.met, this.broad] = [1, Math.max(this.broad, decorum.bangs)];
      if (world.raiding.is.been) this.lowest = Math.min(this.lowest, world.raiding.is.y);
    }
  }

  private get careless(): boolean {
    return this.habit === 'careless';
  }
  /** Do they mean to bomb anything? */
  private get bombers(): boolean {
    return this.habit === 'careful' || this.careless;
  }
  /** The job they took. */
  private get errand(): (typeof RAIDS)[number] {
    return RAIDS[this.world.trip.job] ?? RAIDS[0]!;
  }
  /** Has a person got this post? */
  private taken(kind: 'yoke' | 'sight'): boolean {
    return this.manned(PLANE.posts.findIndex((p) => p.kind === kind));
  }
  /** Is a person at this already? */
  private seenTo({ key }: Job): boolean {
    if (key === 'sight') return this.taken('sight');
    if (key.startsWith('gun ')) return this.manned(GUNS[Number(key.slice(4))]!.post);
    const [what, n] = key.split(' ');
    return this.people.some(({ at }) => at && ((at.kind === 'motor' && (what === 'cool' || what === 'feed') && `${at.index}` === n) || (at.kind === 'leak' && what === 'leak' && `${at.index}` === n)
      || (at.kind === 'bomb' && what === 'bomb' && `${at.index}` === n) || (at.kind === 'blaze' && what === 'fire') || (at.kind === 'line' && what === 'line')));
  }

  private holds(p: Player): string | null {
    return this.world.loose.find((l) => l.by === p.id)?.kind ?? null;
  }

  /** What wants doing, the most pressing first. */
  private wanted(): Job[] {
    // While a wing is thick with smoke, nobody goes out there but to put out what is making it.
    const thick = this.habit === 'careful' && this.world.raiding.fires.smoke[2]! > 0.45;
    return this.chores().filter((j) => !(thick && ENDS.includes(j.node) && j.key.startsWith('feed')) && !(this.mixed && this.seenTo(j)));
  }
  private chores(): Job[] {
    const { world, careless } = this;
    const { is } = world.raiding;
    const jobs: Job[] = [];
    const flying = is.phase === 'flies';
    if (this.habit === 'steerers' && is.phase !== 'stands') return [];
    if (is.opening || (this.bombers && this.run && this.ahead < 1300 && this.run.left > 0)) jobs.push({ key: 'sight', node: 'nose', at: PLANE.posts[1]!, look: PLANE.posts[1]!.at });
    // Somebody small is walking about undoing her.
    const gnomes = is.stowaways.filter(({ index }) => world.loose[index]!.by === 0);
    for (const { index } of gnomes) {
      const { x, y, z } = world.loose[index]!;
      jobs.push({ key: `gnome ${index}`, node: nearest({ x, y, z: 0 }), at: { x: x + (x < -11 ? 0.55 : -0.55), y, z: z * 0.6 }, look: { x, y: y + 0.28, z } });
    }
    if (is.lines.length) jobs.push({ key: 'line', node: 'stern', at: NODES.stern!, look: PLANE.stern });
    const hot = (e: Engine) => !e.gone && (careless ? e.blaze > 0.3 : e.blaze > 0 || e.fit || e.heat > 0.88 || e.ice > 0.4);
    for (const [i, e] of is.engines.entries()) if (hot(e)) jobs.push({ key: `cool ${i}`, ...motor(i) });
    for (const f of world.raiding.fires.all) jobs.push({ key: `fire ${f.id}`, node: nearest(f), at: { x: 1.5, y: f.y, z: f.z - Math.sign(f.z) * 1.05 }, look: { ...f, y: f.y + 0.2 } });
    const low = [...is.engines.entries()].filter(([, e]) => !e.gone && e.fire < (flying ? 0.55 : 0.64)).sort(([, a], [, b]) => a.fire - b.fire);
    for (const [i, e] of low) if (e.fire < (careless ? 0.08 : 0.22) || !flying) jobs.push({ key: `feed ${i}`, wants: 'brick', ...motor(i) });
    if (this.armed) jobs.push(...this.guns());
    for (const l of world.leaks.filter((l) => !careless || l.size > 0.6).sort((a, b) => b.size - a.size)) jobs.push({ key: `leak ${l.id}`, look: l, ...(l.needs && { wants: 'plank' as const }), ...beside(l) });
    if (!careless) for (const [i, e] of low) if (e.fire >= 0.22 && flying) jobs.push({ key: `feed ${i}`, wants: 'brick', ...motor(i) });
    if (!this.bombers || !this.bombing) return jobs;
    // Not while the doors are open.
    if (is.doors > 0) return jobs;
    const big = world.crew() > 2 || !!LANDMARKS[this.errand.mark ?? 0]!.tough;
    if (big && is.stock[SPECIAL] && is.next !== SPECIAL) jobs.push({ key: 'pile', node: 'middle', at: { x: -6.1, y: FLOORS.works, z: 0.1 }, look: PLANE.pile });
    // Those who are free on the ground see to it before they go.
    for (const [i, r] of is.racks.entries()) {
      const { x, z } = PLANE.hooks[i]!;
      const job = { node: x > 1.39 ? 'low' : 'bay', at: { x, y: FLOORS.bay, z: Math.sign(z) * 0.08 }, look: PLANE.hooks[i]! };
      if (r.holds === SPECIAL && r.wound >= 1 && !r.jam && r.armed < 1) jobs.push({ key: `arm ${i} a`, ...job }, { key: `arm ${i} b`, ...job });
      else if (r.jam || (r.holds < 0 ? is.stock.some((n) => n > 0) && (r.wound < 1) : r.wound < 1)) jobs.push({ key: `bomb ${i}`, ...job });
    }
    return jobs;
  }

  /** The guns that can be pointed at something, the best first, and no more of them than can be spared. */
  private guns(): Job[] {
    const { is } = this.world.raiding;
    const { decorum } = is;
    const ship = decorum && decorum.mood !== 'goes' ? bagsOf(decorum).filter((b) => Math.hypot(b.x, b.y, b.z) < TUNING.raid.guns.range + 40).map((b) => ({ ...b, kind: 'decorum' as const })) : [];
    const about = [...is.foes.filter((f) => f.mood === 'comes' || f.mood === 'busy'), ...ship.slice(0, 2)];
    if (!about.length) return [];
    const spare = Math.max(1, Math.min(about.length, this.world.crew() - 2));
    const score = (turret: number) => about.reduce((n, f) => n + Number(bearsOn(turret, f).bears), 0) + (about.some((f) => f.kind === 'balloon') && turret === 1 ? 0.5 : 0)
      // Nobody runs from one end of her to the other because a copter has bobbed up.
      + ([...this.jobs.values()].some((j) => j?.key === `gun ${turret}`) ? 9 : 0);
    return GUNS.filter((g) => about.some((f) => bearsOn(g.turret, f).bears)).sort((a, b) => score(b.turret) - score(a.turret) || a.turret - b.turret).slice(0, spare).map((g) => ({ key: `gun ${g.turret}`, node: g.node, at: g.at, look: g.look }));
  }
  /** At a turret: onto the nearest it can reach, with a hand that is not quite steady. */
  private gun(p: Player, turret: number): Keys {
    const { is, hunters, airship } = this.world.raiding;
    const { eye, yaw } = TURRETS[turret]!;
    this.gunning += STEP;
    const marks = [...hunters.marks(), ...airship.marks()].map((m) => ({ ...m, ...bearsOn(turret, m), far: Math.hypot(m.x - eye.x, m.y - eye.y, m.z - eye.z) })).filter((m) => m.bears).sort((a, b) => a.far - b.far);
    const m = marks[0];
    if (!m) return { yaw, pitch: 0, buttons: 0 };
    const t = is.clock * 1.9 + p.id * 3;
    const off = SHOOTING.wanders;
    // In bursts, so that it never quite overheats.
    const firing = m.far < (m.size > 5 ? 230 : 170) && is.turrets[turret]!.heat < 0.85 && is.clock % 3.4 < 2.6;
    return { yaw: m.yaw + Math.sin(t) * off + Math.sin(t * 2.7) * off * 0.5, pitch: m.pitch + Math.cos(t * 1.3) * off * 0.7, buttons: firing ? BUTTON.throw : 0 };
  }

  /** Is there anything that has to be done before they go? Bombs can be loaded on the way. */
  private get pressing(): boolean {
    return this.wanted().some((j) => !/^(bomb|arm|pile)/.test(j.key));
  }
  /** Have they anything to drop, and time to drop it? */
  private get bombing(): boolean {
    const { is } = this.world.raiding;
    const over = is.passes > this.passes || (is.passes === this.passes && !this.run && Math.hypot(is.x, is.z) > TUNING.raid.flak.range);
    // Another go is for those who still have an aeroplane to do it with.
    if (this.habit === 'careful' && is.passes && !this.run && (this.world.raiding.holes.reduce((sum, h) => sum + h.pull, 0) > 1.8 || is.y < TUNING.raid.height - 180)) this.enough = true;
    return this.bombers && !over && !this.enough && is.clock < this.stay && is.engines.filter(running).length > 2 && is.downs.length < LANDMARKS.length && (is.racks.some((r) => r.holds >= 0) || is.stock.some((n) => n > 0));
  }
  /** Metres still to go before the moment to drop. */
  private get ahead(): number {
    const { is } = this.world.raiding;
    const at = aimAt(is);
    const { mark } = this.run!;
    return (mark.x - at.x) * Math.cos(is.heading) + (mark.z - at.z) * Math.sin(is.heading);
  }
  /** Is it too late to drop anything on what they are flying at? */
  private get past(): boolean {
    const { is } = this.world.raiding;
    const { mark } = this.run!;
    return Math.hypot(mark.x - is.x, mark.z - is.z) < aimAt(is).after * is.speed - 100;
  }
  private spread(): number {
    return (this.luck() + this.luck() + this.luck() - 1.5) * 2;
  }

  /** Which landmark to fly at from here, if there is one in front of her and far enough off. */
  private plan(wide = 0.75): void {
    const { is } = this.world.raiding;
    const special = is.racks.some((r) => hangs(r) && r.holds === SPECIAL && r.armed >= 1);
    const ready = is.racks.some((r) => hangs(r) && r.holds !== SPECIAL);
    const off = (m: Landmark) => Math.abs(turn(Math.atan2(m.z - is.z, m.x - is.x) - is.heading));
    const far = (m: Landmark) => Math.hypot(m.x - is.x, m.z - is.z);
    const outside = Math.hypot(is.x, is.z) > TUNING.raid.flak.leaves + 40;
    // What they were asked for comes first, and then whatever wants the least turning.
    const cost = (l: { mark: Landmark; index: number }) => (l.index === this.errand.mark ? -99 : l.mark.tough ? -9 : off(l.mark));
    const list = LANDMARKS.map((mark, index) => ({ mark, index })).filter(({ mark, index }) => !is.downs.some((d) => d.mark === index) && (mark.tough ? special : ready) && far(mark) > 1050 && ((outside && wide > 0.6) || off(mark) < wide));
    const best = list.sort((a, b) => cost(a) - cost(b))[0];
    if (!best) return;
    this.runs++;
    this.run = { ...best, wide: this.spread() * AIM.line, late: this.spread() * AIM.timing, left: best.mark.tough ? 1 : AIM.stick, last: -Infinity };
  }

  /** At the sight. */
  private bomb(): number {
    const { is } = this.world.raiding;
    // Whoever is at the wheel flies where they like. What lies under that is what there is to aim at.
    if (this.taken('yoke')) this.spot();
    const { run } = this;
    // Every other step, since only a fresh press counts.
    if (this.world.tick % 2) return 0;
    if (!run) return is.opening ? BUTTON.lamp : 0;
    const { ahead } = this;
    const call = this.calls();
    const seconds = ahead / Math.max(20, is.speed);
    if (is.opening !== (seconds < 9 && run.left > 0)) return BUTTON.lamp;
    const want = run.mark.tough ? SPECIAL : -1;
    const picked = is.racks[is.pick];
    if (!picked || (want >= 0 ? picked.holds !== want : picked.holds === SPECIAL)) return BUTTON.forward;
    const apart = AIM.stick > 1 && !run.mark.tough ? AIM.apart * is.speed * 0.5 : 0;
    if (run.left < 1 || is.doors < 1 || is.clock - run.last < AIM.apart || ahead > run.late + apart || Math.abs(this.aside) > run.mark.size + 110) return call;
    run.left--;
    run.last = is.clock;
    return BUTTON.throw;
  }

  /** How far to starboard of where the bombs would go the landmark lies. */
  private get aside(): number {
    const { is } = this.world.raiding;
    const { mark } = this.run!;
    return (mark.z - is.z) * Math.cos(is.heading) - (mark.x - is.x) * Math.sin(is.heading);
  }
  /** Which way whoever has the wheel should turn, for somebody who has eyes for nothing but the cross. */
  private calls(): number {
    if (!this.taken('yoke') || Math.abs(this.aside) < 40) return 0;
    return this.aside > 0 ? BUTTON.right : BUTTON.left;
  }
  /** With a person at the wheel: whatever landmark lies nearest to the way they are going. */
  private spot(): void {
    const { is } = this.world.raiding;
    if (this.run && (this.past || is.downs.some((d) => d.mark === this.run!.index))) this.run = null;
    if (!this.run && this.bombing && Math.hypot(is.x, is.z) < 4000) this.plan(0.5);
  }

  /** How many are fit to do anything. */
  private get free(): number {
    return [...this.world.players.values()].filter((p) => !p.dead && !p.adrift && !p.climbing).length;
  }
  /** Is the wheel safe to leave for a moment? */
  private get steady(): boolean {
    const { is } = this.world.raiding;
    return is.phase === 'stands' || (is.phase === 'flies' && is.y > 700 && (this.world.crew() < 2 || (is.lines.length > 0 && this.free < 2)));
  }

  private share(): void {
    const { world } = this;
    const free = new Set(this.mine.filter((p) => !p.dead && !p.adrift && !p.climbing));
    this.jobs.forEach((_, id) => !free.has(world.players.get(id)!) && this.jobs.delete(id));
    const give = (job: Job) => {
      const cost = (p: Player) => {
        const held = this.holds(p);
        // Whoever has a gnome by the collar sees it to the door.
        if (held === 'gnome') return 99;
        const from = nearest(p);
        const straight = WAYS.get(job.node)!.get(from)!.left;
        const fetch = job.wants && held !== job.wants ? 9 : 0;
        return straight + fetch + (held && held !== job.wants ? 4 : 0) - (this.jobs.get(p.id)?.key === job.key ? 7 : 0);
      };
      const p = [...free].sort((a, b) => cost(a) - cost(b))[0];
      if (!p) return;
      free.delete(p);
      this.jobs.set(p.id, job);
    };
    const left = !this.taken('yoke');
    // Nobody is at the wheel to pick a landmark, or somebody is who has not said which.
    if (!left) this.spot();
    if (left && !this.steady) give({ key: 'wheel', node: 'wheel', at: PLANE.posts[0]!, look: PLANE.posts[0]!.at });
    for (const job of this.wanted()) give(job);
    // Nothing to do: stand about somewhere handy, with a brick.
    for (const p of free) this.jobs.set(p.id, null);
    // Everything ready: somebody has to say so. People may want to look round first.
    if (!left || (this.mixed && world.raiding.is.clock < TUNING.bots.lets)) return;
    if (world.raiding.is.phase === 'stands' && !this.pressing) give({ key: 'wheel', node: 'wheel', at: PLANE.posts[0]!, look: PLANE.posts[0]!.at });
    if (world.raiding.is.phase === 'stands' && !this.pressing) this.jobs.set(this.mine[0]!.id, { key: 'wheel', node: 'wheel', at: PLANE.posts[0]!, look: PLANE.posts[0]!.at });
  }

  private act(p: Player): Keys {
    const still = { buttons: 0, yaw: p.yaw, pitch: 0 };
    const job = this.jobs.get(p.id);
    if (p.dead || p.adrift || p.down || p.climbing || this.habit === 'idle') return still;
    this.all += STEP;
    if (p.post >= 0) return job?.key === 'wheel' ? { ...still, buttons: this.steer() } : job?.key === 'sight' && p.post === 1 ? { ...still, buttons: this.bomb() } : job?.key.startsWith('gun') && PLANE.posts[p.post]!.turret === Number(job.key.slice(4)) ? this.gun(p, Number(job.key.slice(4))) : { ...still, buttons: this.tap() };
    // Out of the wing while there is still breath to get out with.
    const { fires } = this.world.raiding;
    const out = Math.abs(p.z) / 1.4 + 3;
    if (this.habit === 'careful' && p.y > FLOORS.wing - 0.1 && inSmoke(PLANE, fires.smoke, p) && p.breath * TUNING.fire.chokeSeconds < out) this.gasping.add(p.id);
    if (p.breath > 0.9) this.gasping.delete(p.id);
    if (this.gasping.has(p.id)) return this.go(p, 'high') ?? still;
    if (!job) return (p.y > FLOORS.wing - 0.1 && Math.abs(p.z) > 1 ? this.go(p, 'cross') : null) ?? this.waits(p) ?? still;
    const held = this.holds(p);
    // Out with it, at the stern.
    if (held === 'gnome') return this.go(p, 'stern') ?? facing(p, PLANE.stern, this.tap());
    // The wrong thing in its arms is put down.
    if (held && held !== job.wants && !(job.key === 'wheel')) return { ...still, pitch: -0.9, buttons: this.tap() };
    if (held && (job.key === 'wheel' || job.key === 'sight')) return { ...still, pitch: -0.9, buttons: this.tap() };
    if (job.wants && held !== job.wants) {
      const from = nearest(p);
      const way = (s: Spot) => WAYS.get(nearest({ ...s, y: s.x > 0 ? FLOORS.flight : FLOORS.works, z: 0 }))!.get(from)!.left;
      const store = BOX.filter((s) => s.of === job.wants).sort((a, b) => way(a) - way(b))[0]!;
      const at = { x: store.x + (store.of === 'plank' ? (store.x > 0 ? 0.62 : -0.55) : 0), y: store.x > 0 ? FLOORS.flight : FLOORS.works, z: store.z + (store.of === 'brick' ? 0.72 : 0.45) };
      return this.go(p, nearest(at), at) ?? facing(p, store, this.tap());
    }
    // Up the ladder is as far as it goes.
    if (job.key === 'gun 0' && p.y > 1) return { ...still, buttons: this.tap() };
    // Near enough to a hole is near enough: there may be a barrel in the way of anything better.
    const there = job.key.startsWith('leak') && Math.hypot(job.look.x - p.x, job.look.z - p.z) < 1.3 && Math.abs(job.at.y - p.y) < 0.6;
    return (there ? null : this.go(p, job.node, job.at)) ?? facing(p, job.look, job.wants && job.key.startsWith('leak') ? (this.world.tick % 8 < 4 ? BUTTON.use : 0) : job.key === 'wheel' || job.key === 'sight' || job.key === 'pile' || /^g[nu]/.test(job.key) || job.wants || held ? this.tap() : BUTTON.use);
  }
  /** With nothing to do: out of the way of anybody's bombs, looking at whoever is nearest, and waving back. */
  private waits(p: Player): Keys | null {
    if (!this.mixed) return null;
    if (p.y < FLOORS.wing && p.x > WALLS.works[1] && p.x < WALLS.fore[0]) return this.go(p, 'works');
    const far = (q: Player) => Math.hypot(q.x - p.x, q.y - p.y, q.z - p.z);
    const friend = this.people.filter((q) => q.x < ASHORE).sort((a, b) => far(a) - far(b))[0];
    return friend ? facing(p, { x: friend.x, y: friend.y + 1, z: friend.z }, answers(p, friend)) : null;
  }
  private tap(): number {
    return this.world.tick % 24 < 4 ? BUTTON.use : 0;
  }

  /** One step of the way, or null once it is there. */
  private go(p: Player, node: string, at: Spot = NODES[node]!): Keys | null {
    // The bubble's ladder has nothing to step off onto half way.
    if (p.ladder === 2) return { yaw: p.yaw, pitch: 0, buttons: node === 'dome' ? BUTTON.jump : BUTTON.crouch };
    const here = nearest(p);
    const flat = Math.hypot(at.x - p.x, at.z - p.z);
    if (here === node && Math.abs(at.y - p.y) < 0.6 && p.ladder < 0) {
      if (flat < 0.16) return null;
      this.walking += STEP;
      return this.walk(p, at);
    }
    this.walking += STEP;
    const by = WAYS.get(node)!.get(here)!.by;
    const to = NODES[by]!;
    const from = NODES[here]!;
    // A ladder: to its middle, then up or down it, and only then on.
    const ladder = PLANE.ladders.find((l) => Math.abs(l.x - to.x) < 0.3 && Math.abs(from.x - l.x) < 0.3 && Math.abs(from.y - to.y) > 0.3);
    if (ladder) {
      if (Math.hypot(ladder.x - p.x, ladder.z - p.z) > 0.22) return this.walk(p, ladder);
      return { yaw: p.yaw, pitch: 0, buttons: to.y > p.y ? BUTTON.jump : BUTTON.crouch };
    }
    // Still on one, part of the way up.
    if (p.ladder >= 0 && Math.abs(from.y - p.y) > 0.06) return { yaw: p.yaw, pitch: 0, buttons: from.y > p.y ? BUTTON.jump : BUTTON.crouch };
    // Into the middle of the crossing before turning out along a wing, and back into it before leaving.
    // Round the wheel, by its starboard side.
    if (p.y < 0 && p.x > 7.8 && p.x < 8.9 && to.x < p.x) return this.walk(p, { x: p.z < 0.6 ? p.x : 7.4, z: 0.72 });
    if (p.y < 0 && p.x > 7.2 && p.x < 8.3 && to.x > 8 && p.z < 0.6) return this.walk(p, { x: p.x, z: 0.72 });
    // Out from behind the barrel and the piles along the sides of her, and square to the mouth of the tunnel.
    if (Math.abs(p.z) > (p.y < 0.6 ? 0.45 : 0.17) && Math.abs(p.z) < 2 && Math.abs(to.z) < 0.1 && Math.abs(from.z) < 1 && Math.abs(to.x - p.x) > 0.5) return this.walk(p, { x: p.x, z: 0 });
    if (Math.abs(to.z - from.z) > 2 && Math.abs(p.x - from.x) > 0.22) return this.walk(p, from);
    return this.walk(p, to);
  }
  private walk(p: Player, to: { x: number; z: number }): Keys {
    return { yaw: Math.atan2(-(to.x - p.x), -(to.z - p.z)), pitch: 0, buttons: BUTTON.forward };
  }

  /** The Decorum has opened its ports, or has just fired: turn, first one way and next time the other. Now and then nobody has noticed. */
  private dodge(): number {
    const { is, airship } = this.world.raiding;
    const { decorum } = is;
    if (!decorum || this.habit !== 'careful' || is.y < 500) return 0;
    if (decorum.ports > 0 && this.ducks.bangs !== decorum.bangs) this.ducks = { bangs: decorum.bangs, sees: this.luck() < 0.75 };
    return this.ducks.sees && (decorum.ports > 0.35 || airship.flying) ? (this.ducks.bangs % 2 ? -0.7 : 0.7) : 0;
  }
  private ducks = { bangs: -1, sees: false };

  /** The pilot: up and out to the city, round it, and home to the runway from the city's side. */
  private steer(): number {
    const { is } = this.world.raiding;
    if (is.phase === 'stands') return this.pressing ? 0 : BUTTON.forward;
    if (is.phase !== 'flies') return is.phase === 'runs' && Math.abs(is.heading) > 0.01 ? (is.heading > 0 ? BUTTON.left : BUTTON.right) : 0;
    const early = this.bombers ? this.bombing : is.clock < this.stay && is.engines.filter(running).length > 2;
    if (this.run && (!early || this.past || is.downs.some((d) => d.mark === this.run!.index))) this.run = null;
    if (early && this.bombers && !this.run && (is.passes === 0 ? is.x > -5200 : true)) this.plan();
    const high = is.y - STANDS;
    let want: number;
    let level: number = TUNING.raid.height;
    if (early && this.run) {
      // Onto a line that misses the middle of it by as much as this pilot does.
      const { mark, wide } = this.run;
      const bearing = Math.atan2(mark.z - is.z, mark.x - is.x);
      want = bearing + Math.atan2(wide, Math.hypot(mark.x - is.x, mark.z - is.z));
    } else if (early && this.bombers && is.passes) want = is.heading;
    else if (early) want = is.x < -900 ? Math.atan2(-is.z, 300 - is.x) : is.heading + (Math.hypot(is.x, is.z) > 900 ? Math.sign(turn(Math.atan2(-is.z, -is.x) - is.heading)) * 0.5 : 0);
    else {
      // Onto the line of the runway well before it, then down along that line.
      const away = is.x - RUNWAY.edge;
      const line = Math.max(-0.7, Math.min(0.7, is.z / Math.max(160, Math.min(1200, away * 0.45))));
      const drop = high - RUNWAY.high;
      if (this.long ? drop < away * 0.135 : away > 4000 && drop > away * 0.17) this.long = !this.long;
      // West, and across towards the line.
      want = this.long ? 0 : Math.PI + line;
      // Down so as to be just over the edge when she gets there.
      level = Math.min(TUNING.raid.height, RUNWAY.high + 6 + Math.max(0, away - 60) * 0.15);
      if (away < 30 || this.long) level = RUNWAY.high;
    }
    // A person at the sight can see better than anybody where she should go.
    if (is.call && this.taken('sight')) want = is.heading + is.call * 0.25;
    want += this.dodge();
    const off = turn(want - is.heading - is.turning * 0.9);
    let buttons = off > 0.02 ? BUTTON.right : off < -0.02 ? BUTTON.left : 0;
    const to = level - high;
    if (!early && is.x - RUNWAY.edge < 40) {
      // Let her sink, and hold her off just before she touches.
      const over = high - RUNWAY.high;
      if (is.climb > (over > 4 ? -3 : -1.7)) buttons |= BUTTON.forward;
    } else if (to > 15 && is.climb < to / 3) buttons |= BUTTON.back;
    else if (to < -4 && is.climb > to / 4) buttons |= BUTTON.forward;
    return buttons;
  }
}
