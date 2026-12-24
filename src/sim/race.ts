/** The race. For now she rides out a rising storm at anchor, and her bell takes the crew home. */
import { type Cause, breathe } from './lungs.ts';
import type { Mission } from './mission.ts';
import { STEP } from './movement.ts';
import { type Pose, ride, type Sway } from './ocean.ts';
import type { Target } from './use.ts';
import type { Slope } from './water.ts';
import type { Player, World } from './world.ts';
import { TUNING } from '../tuning.ts';

/** What the ship has that the sub does not. Plain data, sent to browsers as it is. */
export interface Ship extends Pose {
  /** Goblins left in the barrel. There is no tank to run out, so they are counted instead. */
  spares: number;
  /** Seconds the sea has been going, which with `storm` says where every wave is. */
  clock: number;
  /** How wild the weather is, 0 to 1. */
  storm: number;
}
const afloat = (): Ship => ({ spares: TUNING.race.spares, clock: 0, storm: 0, x: 0, z: 0, heading: 0, y: 0, pitch: 0, roll: 0 });

export interface Race { title: string; ask: string; from: string; pay: number }
/** What is on the race board. */
export const RACES: Race[] = [
  { title: 'The Lantern Run', ask: 'Out past the rocks and home, before the gnomes. Bring a bucket.', from: 'The Harbour Committee', pay: 120 },
];

export class Racing implements Mission {
  readonly is: Ship = afloat();
  private readonly world: World;
  /** Has the bell been rung? */
  private rung = false;
  private sway: Sway = { y: 0, pitch: 0, roll: 0 };
  /** Seconds since she cast off. */
  private out = 0;
  /** Holds the weather at this. For tests and pictures. */
  weather: number | null = null;

  constructor(world: World) {
    this.world = world;
  }

  reset(): void {
    Object.assign(this.is, afloat());
    this.sway = { y: 0, pitch: 0, roll: 0 };
    this.out = 0;
    this.rung = false;
  }

  idle(): void {
    const { is } = this;
    is.clock += STEP;
    const T = TUNING.race;
    const part = Math.max(0, Math.min(1, (this.out - T.fairSeconds) / T.buildSeconds));
    is.storm = this.weather ?? part * part * (3 - 2 * part);
    ride(is, this.sway, is.clock, is.storm, STEP);
  }

  get slope(): Slope {
    const { tips } = TUNING.race;
    return { x: -Math.tan(this.is.pitch) * tips, z: Math.tan(this.is.roll) * tips };
  }

  step(): void {
    this.out += STEP;
    this.idle();
    if (this.rung) this.world.restart(true);
  }

  wear(): null {
    return null;
  }

  air(): void {}

  breathe(p: Player, under: boolean): Cause | null {
    p.breath = breathe(p.breath, under, 1, STEP);
    return p.breath <= 0 ? 'drowned' : null;
  }

  get spare(): boolean {
    return this.is.spares > 0;
  }

  woke(): void {
    this.is.spares--;
  }

  use(player: Player, target: Target): void {
    if (target.kind !== 'bell') return this.world.rest(player);
    player.task = 'station';
    player.work += STEP / TUNING.race.bellSeconds;
    if (player.work < 1) return;
    this.rung = true;
    this.world.rest(player);
  }

  man(): void {}
}
