import type { Pose, Waters } from './diving.ts';
import type { Fires } from './fire.ts';
import type { Loose } from './loose.ts';
import type { Cause } from './lungs.ts';
import type { Repair } from './repair.ts';
import type { Target } from './use.ts';
import type { Slope } from './water.ts';
import type { Harm, Player } from './world.ts';

/**
 * What one mission adds to the world: its own dangers, its own machinery, and how its crew breathes.
 * `World` runs what both share, which is goblins, water, leaks, loose things, the dock and the end.
 */
export interface Mission {
  /** Where its vessel is, and the sea about her, for whoever is out in it. */
  readonly pose: Pose;
  readonly sea: Waters;
  /** Begin again from the start. */
  reset(): void;
  /** Setting out, just after leaving the dock or starting over. */
  castOff?(): void;
  /** Its own part of a step under way, after everyone has moved and before water does. */
  step(): void;
  /** How hard the hull is strained, how trouble is paced, and what to blame for a new leak. Null if she does not leak. */
  wear(): { strain: number; pace: number; by: Harm } | null;
  /** Time passing at the dock, for whatever does not wait. */
  idle?(): void;
  /** How the deck slopes, if more than the water aboard decides it. */
  readonly slope?: Slope;
  /** What burns aboard, if anything there can. */
  readonly fires?: Fires;
  /** A bucket of water thrown in front of somebody. */
  splash?(p: Player, sin: number, cos: number): void;
  /** Something that burns, put into the firebox. */
  burn?(player: Player, item: Loose): void;
  /** Look after the air, before anyone breathes it. */
  air(everyone: Player[]): void;
  /** One living goblin's breath, given whether its head is under water. What kills it, if anything does. */
  breathe(p: Player, under: boolean): Cause | null;
  /** Can another goblin be had out of the barrel? */
  readonly spare: boolean;
  /** One has been. */
  woke(): void;
  /** What someone out in the sea does this step. */
  reach(player: Player, target: Target | null, stabbing: boolean): void;
  /** A piece of salvage has come aboard. */
  landed(index: number): void;
  /** E on something only this mission has. `raking` is F instead. */
  use(player: Player, target: Target, raking: boolean): void;
  /** How its damage is mended. */
  readonly repair: Repair;
  /** What a goblin carries, put into something only this mission has. False if it will not go. */
  feed?(player: Player, item: Loose, index: number): boolean;
  /** A part fitted where it was wanted, or hung back in the rack. */
  fit?(player: Player, item: Loose, target: Target): void;
  /** Hands on the controls at one of its posts. */
  man(player: Player, on: (bit: number) => number): void;
}
