/** Who a set of bots plays, and what the people sailing with them are up to, so as to leave them to it. */
import { SUB } from '../sim/level.ts';
import type { Target } from '../sim/use.ts';
import { SIGN_SHIFT, STEP } from '../sim/movement.ts';
import type { Player, World } from '../sim/world.ts';
import { TUNING } from '../tuning.ts';

const B = TUNING.bots;

/** Waving back, half a second late, as if it had thought of it itself. */
export const answers = (p: Player, friend: Player): number =>
  (friend.signing > 0 && friend.signing * STEP < TUNING.goblin.signSeconds - 0.5 && !p.signing ? friend.sign << SIGN_SHIFT : 0);

export class Company {
  readonly world: World;
  /** Are there people aboard as well? Otherwise the bots are the whole crew. */
  protected readonly mixed: boolean;
  /** When a person last held each post, in steps. */
  private readonly held = new Map<number, number>();
  /** What people have switched, and until when bots leave it so. */
  private readonly hands = new Map<string, number>();
  private was: Map<string, boolean> | null = null;

  constructor(world: World, mixed: boolean) {
    this.world = world;
    this.mixed = mixed;
  }

  protected plays(p: Player): boolean {
    return !this.mixed || p.bot;
  }
  /** The goblins it plays. */
  protected get mine(): Player[] {
    return [...this.world.players.values()].filter((p) => this.plays(p));
  }
  /** The living ones it does not. */
  protected get people(): Player[] {
    return [...this.world.players.values()].filter((p) => !this.plays(p) && p.awake && !p.dead);
  }

  /** Look round at what people are doing. Once a step. */
  protected watch(): void {
    if (!this.mixed) return;
    const { tick } = this.world;
    for (const p of this.people) if (p.post >= 0) this.held.set(p.post, tick);
    if (this.world.trip.mission !== 'dive') return;
    const { grid } = this.world.undersea;
    const now = new Map<string, boolean>([['engine', this.world.craft.running], ['main', grid.main], ...grid.on.map((on, i): [string, boolean] => [`${i}`, on])]);
    for (const [key, on] of now) {
      if (!this.was || this.was.get(key) === on) continue;
      // It was whoever stood nearest.
      const at = key === 'engine' ? SUB.flywheel : SUB.board.main;
      const far = (p: Player) => Math.hypot(p.x - at.x, p.y - at.y, p.z - at.z);
      const near = Math.min(...this.people.map(far));
      if (near < B.near && near < Math.min(...this.mine.map(far))) this.hands.set(key, tick + B.defers * TUNING.net.stepsPerSecond);
    }
    this.was = now;
  }

  /** Has a person got this post, or only just left it? */
  protected manned(post: number): boolean {
    const last = this.held.get(post);
    return last !== undefined && this.world.tick - last < B.waits * TUNING.net.stepsPerSecond;
  }
  /** Did a person choose how this stands? */
  protected handsOff(key: string): boolean {
    return (this.hands.get(key) ?? 0) > this.world.tick;
  }
  /** Is a person at work on one of these? */
  protected attended(kind: Target['kind']): boolean {
    return this.people.some((p) => p.at?.kind === kind);
  }
  /** What people are mending and pumping, as bots name such jobs. */
  protected engaged(): Map<string, number> {
    const jobs = new Map<string, number>();
    for (const { at } of this.people) {
      const key = at?.kind === 'leak' ? `leak ${at.index}` : at?.kind === 'box' ? `box ${at.index}` : at?.kind === 'pump' ? (this.world.trip.mission === 'race' ? 'pump' : `pump ${at.index}`) : null;
      if (key) jobs.set(key, (jobs.get(key) ?? 0) + 1);
    }
    return jobs;
  }
}
