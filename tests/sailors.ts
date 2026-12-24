/** Simulated goblins keeping the ship afloat through the same buttons as people. */
import { BOTTOM, BULWARK, DECKS, graspable, GUNS, seaOn, SHEER, SHIP } from '../src/sim/ship.ts';
import { BUTTON, STEP } from '../src/sim/movement.ts';
import { type Player, World } from '../src/sim/world.ts';
import { seeded } from './crew.ts';
import { CELL, facing, type Keys, Paths, type Spot } from './paths.ts';

const [clear, shut] = [-1, 2].map((ladder) => new Paths(SHIP, [DECKS.low, DECKS.gun, DECKS.top, DECKS.wheel], -11.5, 24, ladder)) as [Paths, Paths];
interface Job { key: string; at: Spot; look: Spot; near?: number }
const PUMP: Job = { key: 'pump', at: { x: -4.35, y: DECKS.low, z: 0 }, look: SHIP.pumps[0]! };
const AFT = SHIP.covers[0]!;
const middle = (b: { x0: number; x1: number; y0: number; y1: number; z0: number; z1: number }) => ({ x: (b.x0 + b.x1) / 2, y: (b.y0 + b.y1) / 2, z: (b.z0 + b.z1) / 2 });

/** `hands` mend, pump, bail and throw ropes. `menders` do all but bail. `pumpers` only ever pump. */
export class Sailors {
  readonly world: World;
  readonly habit: 'hands' | 'menders' | 'pumpers' | 'idle';
  /** The way about, with the forward cover as it is now. */
  private get paths(): Paths {
    return this.world.open[SHIP.hatches.length + 1] ? clear : shut;
  }
  private readonly jobs = new Map<number, Job | null>();
  private readonly bailers = new Set<number>();
  private seq = 0;
  /** Times anyone was hauled back aboard, and the most water she held. */
  saved = 0;
  deepest = 0;
  overboard = 0;

  constructor(size: number, habit: Sailors['habit'], seed: number, storm: number | null = null) {
    this.world = new World({ random: seeded(seed), docked: true });
    this.world.choose('race');
    this.habit = habit;
    for (let i = 0; i < size; i++) Object.assign(this.world.addPlayer(), SHIP.spawns[i]);
    this.world.voyage.is.phase = 'dive';
    this.world.racing.weather = storm;
  }

  play(seconds: number): void {
    const { world } = this;
    for (let i = 0; i < seconds / STEP && !world.loss; i++) {
      if (this.habit !== 'idle' && world.tick % 20 === 0) this.share();
      this.seq++;
      const adrift = [...world.players.values()].filter((p) => p.adrift);
      for (const p of world.players.values()) world.queueInput(p.id, { seq: this.seq, ...this.act(p) });
      world.step();
      this.saved += adrift.filter((p) => !p.adrift && !p.dead).length;
      this.overboard += [...world.players.values()].filter((p) => p.adrift && !adrift.includes(p)).length;
      this.deepest = Math.max(this.deepest, world.volumes.reduce((a, b) => a + b, 0));
    }
  }

  private share(): void {
    const { world } = this;
    const free = new Set([...world.players.values()].filter((p) => !p.dead && !p.adrift && !p.climbing));
    const give = (job: Job, who?: Player) => {
      const far = (p: Player) => {
        const steps = this.paths.steps(p, job.at);
        return steps < 0 ? Infinity : steps * CELL - (this.jobs.get(p.id)?.key === job.key ? 5 : 0);
      };
      const p = who ?? [...free].sort((a, b) => far(a) - far(b))[0];
      if (!p || far(p) === Infinity) return;
      free.delete(p);
      this.bailers.delete(p.id);
      this.jobs.set(p.id, job);
    };
    this.jobs.forEach((_, id) => !free.has(world.players.get(id)!) && this.jobs.set(id, null));
    if (this.habit === 'pumpers') {
      for (const p of [...free]) give(PUMP, p);
      return;
    }
    // A rope for whoever is in the sea.
    for (const lost of [...world.players.values()].filter((p) => p.adrift && !p.dead)) {
      const l = SHIP.lines[lost.z < 0 ? 0 : 1]!;
      give({ key: 'line', at: { x: l.x, y: DECKS.top, z: l.z - Math.sign(l.z) * 0.6 }, look: l });
    }
    for (const leak of [...world.leaks].sort((a, b) => b.size - a.size)) {
      const at = this.paths.besides(leak)[0];
      if (at) give({ key: `leak ${leak.id}`, at, look: leak });
    }
    const [low, gun] = [world.volumes[BOTTOM]!, world.volumes[GUNS]!];
    if (low > 1.5) give(PUMP);
    // The forward ladder's hole can be done without. The other is the way to the rail.
    if (this.habit === 'hands' && world.racing.is.storm > 0.4 && world.open[SHIP.hatches.length + 1] && !this.danger()) give({ key: 'cover', at: { x: 5.1, y: DECKS.top, z: -1.2 }, look: middle(SHIP.covers[1]!) });
    for (const p of free) {
      this.jobs.set(p.id, null);
      if (this.habit === 'hands' && gun + low > (this.bailers.has(p.id) ? 3 : 9)) this.bailers.add(p.id);
      else this.bailers.delete(p.id);
    }
  }

  private act(p: Player): Keys {
    const { world } = this;
    const tap = world.tick % 6 < 3;
    const still = { buttons: 0, yaw: p.yaw, pitch: 0 };
    if (p.dead) return still;
    // Back towards her side, which only buys time.
    if (p.adrift) return facing(p, { x: SHIP.lines[0]!.x, y: p.y, z: 0 }, BUTTON.forward);
    const bucket = world.loose.find((l) => l.by === p.id);
    const job = this.bailers.has(p.id) ? this.bail(p) : this.jobs.get(p.id);
    if (!this.bailers.has(p.id) && bucket) return { ...still, pitch: -0.5, buttons: tap ? BUTTON.use : 0 };
    if (!job) return still;
    // Push up a cover that is in the way.
    const up = world.open[SHIP.hatches.length] === false && p.ladder === 1 && this.paths.deckOf(job.at.y) > 1;
    if (up && p.y > DECKS.top - 1.25) return facing(p, middle(AFT), BUTTON.use);
    // Nobody walks out in front of a wave, and whoever is out there grabs the rail.
    const out = p.y > DECKS.top - 0.6 && p.x > -5;
    if (this.paths.deckOf(job.at.y) === 2 && this.danger()) {
      if (p.ladder >= 0) return p.y > DECKS.top - 0.9 ? { ...still, buttons: BUTTON.crouch } : still;
      if (out && !bucket && graspable(p.x, p.y, p.z) && job.key !== 'line') return { ...still, yaw: p.z > 0 ? Math.PI : 0, pitch: 0.6, buttons: BUTTON.use };
      if (!out) return still;
    }
    if (!this.paths.arrived(p, job.at, job.near)) return this.paths.toward(p, job.at, world.flooding());
    if (job.key === 'dip' || job.key === 'tip') return facing(p, job.look, tap ? BUTTON.throw : 0);
    if (job.key === 'fetch') return facing(p, job.look, tap ? BUTTON.use : 0);
    // One thing done, E has to be let go before it does the next.
    return facing(p, job.look, p.task || tap ? BUTTON.use : 0);
  }

  /** Is a wave about to sweep the deck? Judged as anyone would by looking over the side. */
  private danger(): boolean {
    const { is } = this.world.racing;
    if (this.world.tick - this.looked < 5) return this.wary;
    this.looked = this.world.tick;
    this.wary = [0, 0.6, 1.2, 1.8, 2.4].some((t) => [-3, 2, 7].some((x) => [-1, 1].some((side) => seaOn({ ...is, clock: is.clock + t }, x, side * SHEER.halfAt(x, DECKS.top)) > DECKS.top + BULWARK + 0.3)));
    return this.wary;
  }
  private wary = false;
  private looked = -9;

  /** Round and round: a bucket, the nearest water worth having, and the rail. */
  private bail(p: Player): Job | null {
    const { world } = this;
    const mine = world.loose.find((l) => l.by === p.id);
    if (!mine) {
      const spots = world.loose.filter((l) => l.kind === 'bucket' && !l.by).map((l) => ({ l, steps: this.paths.steps(p, l) })).filter((s) => s.steps >= 0).sort((a, b) => a.steps - b.steps);
      const near = spots[0]?.l;
      return near ? { key: 'fetch', at: near, look: near, near: 0.8 } : null;
    }
    if (mine.full) {
      const z = SHEER.halfAt(-3, DECKS.top) - 0.9;
      return { key: 'tip', at: { x: -2.8, y: DECKS.top, z }, look: { x: -2.8, y: DECKS.top + 0.5, z: z + 3 }, near: 0.45 };
    }
    const from = world.volumes[GUNS]! > 12 ? { x: -2.6, y: DECKS.gun, z: 1.5 } : { x: 0.7, y: DECKS.low, z: 0 };
    return { key: 'dip', at: from, look: { ...from, x: from.x + 1 }, near: 0.6 };
  }
}
