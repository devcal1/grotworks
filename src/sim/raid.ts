/**
 * The bombing raid. So far she only flies straight and level, high over nothing in particular, until somebody rings
 * the bell: engines, bombs and gnomes come in the later stages of docs/BOMBER.md.
 */
import { TUNING } from '../tuning.ts';
import type { Pose, Waters } from './diving.ts';
import { Fires } from './fire.ts';
import { beat, douse } from './hearth.ts';
import { breathe, type Cause } from './lungs.ts';
import type { Mission } from './mission.ts';
import { STEP } from './movement.ts';
import { PLANE } from './plane.ts';
import { holdToRepair } from './repair.ts';
import type { Target } from './use.ts';
import type { Slope } from './water.ts';
import type { Player, World } from './world.ts';

const R = TUNING.raid;

/** What the aeroplane has that the others do not. Plain data, sent to browsers as it is. `y` is metres above the ground. */
export interface Plane { x: number; y: number; z: number; heading: number; /** Metres a second. */ speed: number; /** Goblins left in the barrel. */ spares: number; /** Seconds since she set out. */ clock: number }
const aloft = (): Plane => ({ x: 0, y: R.height, z: 0, heading: 0, speed: R.speed, spares: R.spares, clock: 0 });

export interface Raid { title: string; ask: string; from: string; pay: number }
/** What is on the raid board. */
export const RAIDS: Raid[] = [
  { title: 'The Grand Opening', ask: 'Fly over Grand Pompington and leave it something to remember us by. Mind the gnomes.', from: 'A Well-wisher', pay: 200 },
];

/** There is nothing out there but air, and nobody swims in it. */
export const AIR: Waters = {
  clearance: () => ({ gap: Infinity, nx: 0, ny: 1, nz: 0 }),
  driftAt: () => ({ x: 0, z: 0 }),
  hullGap: () => ({ gap: Infinity, nx: 0, ny: 1, nz: 0 }),
  ceilingAt: () => Infinity,
  mouth: { x: 0, y: -Infinity, z: 0 },
  block: { x: 0, y: 0, z: 0 },
  hangs: 0,
};
const STEADY: Slope = { x: 0, z: 0 };

export class Raiding implements Mission {
  readonly repair = holdToRepair;
  readonly is: Plane = aloft();
  readonly sea = AIR;
  readonly slope = STEADY;
  readonly fires: Fires;
  private readonly world: World;
  private rung = false;

  constructor(world: World, random: () => number) {
    this.world = world;
    this.fires = new Fires(PLANE, random);
  }

  get pose(): Pose {
    const { x, y, z, heading, speed } = this.is;
    return { x, y, z, heading, turning: 0, vx: Math.cos(heading) * speed, vy: 0, vz: Math.sin(heading) * speed };
  }

  reset(): void {
    Object.assign(this.is, aloft());
    this.fires.all.length = 0;
    this.fires.smoke.fill(0);
    this.rung = false;
  }

  step(): void {
    const { is } = this;
    if (this.rung) return this.world.restart(true);
    is.clock += STEP;
    is.x += Math.cos(is.heading) * is.speed * STEP;
    is.z += Math.sin(is.heading) * is.speed * STEP;
  }

  wear(): null {
    return null;
  }
  air(): void {}
  breathe(p: Player, under: boolean): Cause | null {
    p.breath = breathe(p.breath, under, 1, STEP);
    return p.breath > 0 ? null : 'drowned';
  }
  get spare(): boolean {
    return this.is.spares > 0;
  }
  woke(): void {
    this.is.spares--;
  }
  /** Nobody is ever out there, and nothing is brought up from it. */
  reach(): void {}
  landed(): void {}
  man(): void {}

  splash(p: Player, sin: number, cos: number): void {
    douse(this.world, p, this.fires, sin, cos);
  }

  use(player: Player, target: Target): void {
    const { world } = this;
    if (target.kind === 'blaze') return beat(world, player, this.fires, target.id);
    if (target.kind !== 'bell') return world.rest(player);
    player.task = 'station';
    player.work += STEP / R.bellSeconds;
    if (player.work < 1) return;
    world.spent.add(player.id);
    world.rest(player);
    this.rung = true;
  }
}
