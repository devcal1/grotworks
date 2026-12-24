/** The race. For now she lies at anchor, to be walked about, and her bell takes the crew home. */
import { type Cause, breathe } from './lungs.ts';
import type { Mission } from './mission.ts';
import { STEP } from './movement.ts';
import type { Target } from './use.ts';
import type { Player, World } from './world.ts';
import { TUNING } from '../tuning.ts';

/** What the ship has that the sub does not. Plain data, sent to browsers as it is. */
export interface Ship {
  /** Goblins left in the barrel. There is no tank to run out, so they are counted instead. */
  spares: number;
}

export interface Race { title: string; ask: string; from: string; pay: number }
/** What is on the race board. */
export const RACES: Race[] = [
  { title: 'The Lantern Run', ask: 'Out past the rocks and home, before the gnomes. Bring a bucket.', from: 'The Harbour Committee', pay: 120 },
];

export class Racing implements Mission {
  readonly is: Ship = { spares: TUNING.race.spares };
  private readonly world: World;
  /** Has the bell been rung? */
  private rung = false;

  constructor(world: World) {
    this.world = world;
  }

  reset(): void {
    this.is.spares = TUNING.race.spares;
    this.rung = false;
  }

  step(): void {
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
