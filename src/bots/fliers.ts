/** Simulated crews for the aeroplane, working her through the same buttons as people. So far only to check the balance: see scripts/raids.ts. */
import { type Engine, RUNWAY, running, STANDS } from '../sim/flight.ts';
import { outOf } from '../sim/hull.ts';
import { BUTTON, STEP } from '../sim/movement.ts';
import { FLOORS, PLANE, TREADS } from '../sim/plane.ts';
import { roomAt } from '../sim/water.ts';
import { type Player, World } from '../sim/world.ts';
import { TUNING } from '../tuning.ts';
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
  works: { x: -2.72, y: FLOORS.works, z: 0, to: ['hatch', 'bay', 'middle'] },
  middle: { x: -5.4, y: FLOORS.works, z: 0, to: ['works', 'stairs'] },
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
 * `careful` ones look after her. `steerers` get her off the ground and then only fly her. `idle` ones do nothing at all.
 * They circle over the city until it is time to go home.
 */
export class Fliers {
  readonly world: World;
  readonly habit: 'careful' | 'steerers' | 'idle';
  /** Seconds aloft before they turn for home. */
  readonly stay: number;
  private readonly jobs = new Map<number, Job | null>();
  private seq = 0;
  /** For the table: how many fell out, and how many of those were hauled in. */
  fell = 0;
  saved = 0;
  /** Goblin seconds spent getting about, and in all. */
  walking = 0;
  all = 0;
  lowest = Infinity;

  constructor(size: number, habit: Fliers['habit'], seed: number, stay = 700) {
    this.world = new World({ random: seeded(seed), docked: true });
    this.habit = habit;
    this.stay = stay;
    this.world.choose('raid');
    for (let i = 0; i < size; i++) Object.assign(this.world.addPlayer(), PLANE.aboard[i]);
    Object.assign(this.world.voyage.is, { phase: 'dive', job: 0 });
  }

  /** What each of them presses next, by who they are. Once a step. */
  think(): Map<number, Keys> {
    const { world } = this;
    if (this.habit !== 'idle' && world.tick % 20 === 0) this.share();
    return new Map([...world.players.values()].map((p) => [p.id, this.act(p)]));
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
      if (world.raiding.is.been) this.lowest = Math.min(this.lowest, world.raiding.is.y);
    }
  }

  private holds(p: Player): string | null {
    return this.world.loose.find((l) => l.by === p.id)?.kind ?? null;
  }

  /** What wants doing, the most pressing first. */
  private wanted(): Job[] {
    const { world } = this;
    const { is } = world.raiding;
    const jobs: Job[] = [];
    const flying = is.phase === 'flies';
    if (this.habit === 'steerers' && is.phase !== 'stands') return [];
    if (is.lines.length) jobs.push({ key: 'line', node: 'stern', at: NODES.stern!, look: PLANE.stern });
    const hot = (e: Engine) => !e.gone && (e.blaze > 0 || e.fit || e.heat > 0.88);
    for (const [i, e] of is.engines.entries()) if (hot(e)) jobs.push({ key: `cool ${i}`, ...motor(i) });
    for (const f of world.raiding.fires.all) jobs.push({ key: `fire ${f.id}`, node: nearest(f), at: { x: 1.5, y: f.y, z: f.z - Math.sign(f.z) * 1.05 }, look: { ...f, y: f.y + 0.2 } });
    const low = [...is.engines.entries()].filter(([, e]) => !e.gone && e.fire < (flying ? 0.55 : 0.64)).sort(([, a], [, b]) => a.fire - b.fire);
    for (const [i, e] of low) if (e.fire < 0.22 || !flying) jobs.push({ key: `feed ${i}`, wants: 'brick', ...motor(i) });
    for (const l of [...world.leaks].sort((a, b) => b.size - a.size)) jobs.push({ key: `leak ${l.id}`, look: l, ...(l.needs && { wants: 'plank' as const }), ...beside(l) });
    for (const [i, e] of low) if (e.fire >= 0.22 && flying) jobs.push({ key: `feed ${i}`, wants: 'brick', ...motor(i) });
    return jobs;
  }

  /** Is the wheel safe to leave for a moment? */
  private get steady(): boolean {
    const { is } = this.world.raiding;
    return is.phase === 'stands' || (is.phase === 'flies' && is.y > 900 && this.world.crew() < 2);
  }

  private share(): void {
    const { world } = this;
    const free = new Set([...world.players.values()].filter((p) => !p.dead && !p.adrift && !p.climbing));
    this.jobs.forEach((_, id) => !free.has(world.players.get(id)!) && this.jobs.delete(id));
    const give = (job: Job) => {
      const cost = (p: Player) => {
        const held = this.holds(p);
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
    if (!this.steady) give({ key: 'wheel', node: 'wheel', at: PLANE.posts[0]!, look: PLANE.posts[0]!.at });
    for (const job of this.wanted()) give(job);
    // Nothing to do: stand about somewhere handy, with a brick.
    for (const p of free) this.jobs.set(p.id, null);
    // Everything ready: somebody has to say so.
    if (world.raiding.is.phase === 'stands' && !this.wanted().length) give({ key: 'wheel', node: 'wheel', at: PLANE.posts[0]!, look: PLANE.posts[0]!.at });
    if (world.raiding.is.phase === 'stands' && !this.wanted().length) this.jobs.set([...world.players.keys()][0]!, { key: 'wheel', node: 'wheel', at: PLANE.posts[0]!, look: PLANE.posts[0]!.at });
  }

  private act(p: Player): Keys {
    const still = { buttons: 0, yaw: p.yaw, pitch: 0 };
    const job = this.jobs.get(p.id);
    if (p.dead || p.adrift || p.down || p.climbing || this.habit === 'idle') return still;
    this.all += STEP;
    if (p.post >= 0) return job?.key === 'wheel' ? { ...still, buttons: this.steer() } : { ...still, buttons: this.tap() };
    if (!job) return p.y > FLOORS.wing - 0.1 && Math.abs(p.z) > 1 ? this.go(p, 'cross') ?? still : still;
    const held = this.holds(p);
    // The wrong thing in its arms is put down.
    if (held && held !== job.wants && !(job.key === 'wheel')) return { ...still, pitch: -0.9, buttons: this.tap() };
    if (held && job.key === 'wheel') return { ...still, pitch: -0.9, buttons: this.tap() };
    if (job.wants && held !== job.wants) {
      const from = nearest(p);
      const way = (s: Spot) => WAYS.get(nearest({ ...s, y: s.x > 0 ? FLOORS.flight : FLOORS.works, z: 0 }))!.get(from)!.left;
      const store = BOX.filter((s) => s.of === job.wants).sort((a, b) => way(a) - way(b))[0]!;
      const at = { x: store.x + (store.of === 'plank' ? (store.x > 0 ? 0.62 : -0.55) : 0), y: store.x > 0 ? FLOORS.flight : FLOORS.works, z: store.z + (store.of === 'brick' ? 0.72 : 0.45) };
      return this.go(p, nearest(at), at) ?? facing(p, store, this.tap());
    }
    // Near enough to a hole is near enough: there may be a barrel in the way of anything better.
    const there = job.key.startsWith('leak') && Math.hypot(job.look.x - p.x, job.look.z - p.z) < 1.3 && Math.abs(job.at.y - p.y) < 0.6;
    return (there ? null : this.go(p, job.node, job.at)) ?? facing(p, job.look, job.key === 'wheel' || job.wants || held ? this.tap() : BUTTON.use);
  }
  private tap(): number {
    return this.world.tick % 24 < 4 ? BUTTON.use : 0;
  }

  /** One step of the way, or null once it is there. */
  private go(p: Player, node: string, at: Spot = NODES[node]!): Keys | null {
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

  /** The pilot: up and out to the city, round it, and home to the runway from the city's side. */
  private steer(): number {
    const { is } = this.world.raiding;
    if (is.phase === 'stands') return this.wanted().length ? 0 : BUTTON.forward;
    if (is.phase !== 'flies') return is.phase === 'runs' && Math.abs(is.heading) > 0.01 ? (is.heading > 0 ? BUTTON.left : BUTTON.right) : 0;
    const early = is.clock < this.stay && is.engines.filter(running).length > 2;
    const high = is.y - STANDS;
    let want: number;
    let level: number = TUNING.raid.height;
    if (early) want = is.x < -900 ? Math.atan2(-is.z, 300 - is.x) : is.heading + (Math.hypot(is.x, is.z) > 900 ? Math.sign(turn(Math.atan2(-is.z, -is.x) - is.heading)) * 0.5 : 0);
    else {
      // Onto the line of the runway well before it, then down along that line.
      const away = is.x - RUNWAY.edge;
      const line = Math.max(-0.7, Math.min(0.7, is.z / Math.max(160, Math.min(1200, away * 0.45))));
      // West, and across towards the line.
      want = Math.PI + line;
      // Down so as to be just over the edge when she gets there.
      level = Math.min(TUNING.raid.height, RUNWAY.high + 6 + Math.max(0, away - 60) * 0.15);
      if (away < 30) level = RUNWAY.high;
    }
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
