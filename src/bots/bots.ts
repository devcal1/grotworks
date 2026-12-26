/**
 * The bots in one crew. They wait about on the dock, go aboard once a person has, do whatever nobody else is
 * doing, and never choose the job. All they do to the world is press buttons, as people do.
 */
import { BERTHS } from '../sim/dock.ts';
import { ASHORE } from '../sim/hull.ts';
import { BUTTON, SIGN_SHIFT, STEP } from '../sim/movement.ts';
import { JOBS } from '../sim/salvage.ts';
import type { Player, World } from '../sim/world.ts';
import { TUNING } from '../tuning.ts';
import { facing, type Keys } from './paths.ts';
import { ERRANDS, Salvors, SHELF, type Stop, TRENCH } from './salvors.ts';
import { Wreckers } from './wreckers.ts';

const NAMES = ['Snotwick', 'Grubble', 'Mudge', 'Pickle', 'Wartle', 'Bogsworth', 'Nettie', 'Clag'];

/** What they go for on each of JOBS: what was asked for first, and what lies near it. */
const PLANS: Record<number, Stop[]> = {
  ...ERRANDS,
  0: [SHELF],
  1: [{ ...SHELF, pieces: [8, 1, 5, 4, 0] }],
  2: [{ ...SHELF, pieces: [4, 5, 1, 7] }, TRENCH],
};

export class Bots {
  private readonly world: World;
  private brain: Salvors | Wreckers | null = null;
  /** The dive it was made for. */
  private dive = 0;
  /** Something went wrong in it, and has been written to the log. */
  private broken = false;

  constructor(world: World) {
    this.world = world;
  }

  get all(): Player[] {
    return [...this.world.players.values()].filter((p) => p.bot);
  }

  add(): void {
    const taken = new Set([...this.world.players.values()].map((p) => p.name));
    this.world.addPlayer(true).name = NAMES.find((n) => !taken.has(n))!;
  }

  /** Send one away: whichever is asked for, or the last to come. False if there is none. */
  dismiss(id = this.all.at(-1)?.id): boolean {
    if (id === undefined || !this.world.players.get(id)?.bot) return false;
    this.world.removePlayer(id);
    return true;
  }

  /** What each of them presses next. Call it before each step of the world. */
  step(): void {
    const { world } = this;
    const { all } = this;
    if (!all.length || world.trip.phase !== 'dive' || world.loss) this.brain = null;
    if (!all.length || !world.attended) return;
    for (const [id, keys] of this.think(all)) world.queueInput(id, { seq: world.tick + 1, ...keys });
  }

  private think(all: Player[]): Map<number, Keys> {
    const { world } = this;
    if (world.trip.phase === 'dock') return new Map(all.map((p, i) => [p.id, this.ashore(p, i)]));
    // Ready for whatever the people want next.
    if (world.trip.phase === 'home' || world.loss) return new Map(all.map((p) => [p.id, { buttons: world.tick % 30 < 3 ? BUTTON.use : 0, yaw: p.yaw, pitch: 0 }]));
    // A mistake in a bot must not end everyone's dive.
    try {
      if (!this.brain || this.dive !== world.dive) {
        this.brain = this.muster();
        this.dive = world.dive;
      }
      return this.brain.think();
    } catch (error) {
      if (!this.broken) console.error('A bot is stuck:', error);
      this.broken = true;
      return new Map(all.map((p) => [p.id, { buttons: 0, yaw: p.yaw, pitch: 0 }]));
    }
  }

  private muster(): Salvors | Wreckers {
    const { world } = this;
    if (world.trip.mission === 'race') return new Wreckers(world, 1, TUNING.bots.stay);
    const job = JOBS[world.trip.job] ? world.trip.job : 0;
    const crew = new Salvors(world, 1, { job, stops: PLANS[job]! });
    crew.dither = TUNING.bots.dithers;
    return crew;
  }

  /** On the dock: keep near people, answer their waves, and follow them aboard. */
  private ashore(p: Player, index: number): Keys {
    const { world } = this;
    const still: Keys = { buttons: 0, yaw: p.yaw, pitch: 0 };
    if (p.x < ASHORE) return still;
    const people = [...world.players.values()].filter((q) => !q.bot && q.awake);
    const { mission, job } = world.trip;
    // Down the middle of the quay, clear of everything along its walls, each in its own line.
    const lane = 0.3 + (index % 3) * 0.55;
    const walk = (x: number, z: number): Keys => ({ buttons: BUTTON.forward, yaw: Math.atan2(-(x - p.x), -(z - p.z)), pitch: 0 });
    const along = (x: number): Keys => walk(Math.abs(p.z - lane) > 0.5 ? p.x + Math.sign(x - p.x) * 0.3 : x, lane);
    if (job >= 0 && people.some((q) => q.x < ASHORE)) {
      const { plank } = BERTHS[mission];
      if (Math.abs(p.x - plank.x) > 0.25 && p.z < 3) return along(plank.x);
      if (p.z < plank.z - 1.2) return walk(plank.x, plank.z);
      return facing(p, plank, world.tick % 6 < 3 ? BUTTON.use : 0);
    }
    const far = (q: Player) => Math.hypot(q.x - p.x, q.z - p.z);
    const friend = people.filter((q) => q.x > ASHORE).sort((a, b) => far(a) - far(b))[0];
    if (!friend) return still;
    if (Math.abs(friend.x - p.x) > 3 + index * 0.7) return along(friend.x);
    // Half a second late, as if it had thought of it itself.
    const answers = friend.signing > 0 && friend.signing * STEP < TUNING.goblin.signSeconds - 0.5 && !p.signing;
    return facing(p, { x: friend.x, y: friend.y + 1, z: friend.z }, answers ? friend.sign << SIGN_SHIFT : 0);
  }
}
