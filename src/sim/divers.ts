/** Diving suits, and everything goblins do with their hands in the sea. Both missions have two suits and one rope. */
import { TUNING } from '../tuning.ts';
import { splash } from './diving.ts';
import { breathe } from './lungs.ts';
import { STEP } from './movement.ts';
import type { Target } from './use.ts';
import type { Player, World } from './world.ts';
import { fitted } from './yard.ts';

const D = TUNING.diver;
const SUITS = 2;

export class Divers {
  private readonly world: World;
  /** Air left in each suit. */
  readonly suits: number[] = Array.from({ length: SUITS }, () => 1);
  /** Is anyone at the winch this step? */
  private winding = false;

  constructor(world: World) {
    this.world = world;
  }

  reset(): void {
    this.suits.fill(1);
    this.winding = false;
  }

  /** How much more than one tank each suit has. */
  private get holds(): number {
    return fitted(this.world.trip, 'tanks') ? TUNING.yard.tanks : 1;
  }

  /** Breathe from the helmet, if there is air in it. */
  helmet(p: Player): boolean {
    const air = this.suits[p.suit] ?? 0;
    if (air <= 0) return false;
    const { pose, sea } = this.world;
    const work = p.out ? splash(p, pose, sea) / D.noise : 0;
    this.suits[p.suit] = Math.max(0, air - (STEP / (D.airSeconds * this.holds)) * (1 + work * D.effort));
    p.breath = breathe(p.breath, false, 1, STEP);
    return true;
  }

  /** Suits on their pegs fill. Returns how much of a suit went into them. */
  fill(everyone: Player[]): number {
    let all = 0;
    for (const [i, air] of this.suits.entries()) {
      if (air >= 1 || everyone.some((p) => p.suit === i)) continue;
      const more = Math.min(1 - air, STEP / D.fillSeconds);
      this.suits[i] = air + more;
      all += more * this.holds;
    }
    return all;
  }

  /** Into a suit, or out of it. */
  dress(player: Player, index: number): void {
    const { world } = this;
    if ([...world.players.values()].some((p) => p !== player && p.suit === index)) return world.rest(player);
    player.task = 'station';
    player.work += STEP / D.dressSeconds;
    if (player.work < 1) return;
    player.suit = player.suit < 0 ? index : -1;
    player.lamp = player.suit >= 0;
    world.spent.add(player.id);
    world.rest(player);
  }

  /** A hand on the winch. False if there is nothing to wind while the end is home, or in somebody's hands. */
  wind(player: Player): boolean {
    const { rope } = this.world.trip;
    player.task = 'station';
    player.work = 0;
    if (rope.by || (rope.piece < 0 && rope.long <= this.world.sea.hangs)) {
      this.world.rest(player);
      return false;
    }
    if (rope.piece >= 0) this.world.did(player).hauled += STEP * 0.1;
    this.winding = true;
    return true;
  }

  /** Pieces held, hauled and sinking. */
  step(): void {
    const { world } = this;
    const everyone = [...world.players.values()];
    const landed = world.voyage.step(world.pose, everyone, this.winding, world.sea);
    this.winding = false;
    if (landed !== null) world.mission.landed(landed);
    for (const p of everyone) {
      if (!p.out || p.dead) continue;
      world.did(p).outside += STEP;
      world.practise(p, 'frogman', STEP);
    }
  }

  /** What a diver does with a piece or the rope. Each is a single press. */
  handle(p: Player, target: Target | null): void {
    const { voyage } = this.world;
    if (!target || target.kind === 'pot') return;
    this.world.spent.add(p.id);
    if (target.kind === 'rope') voyage.take(p.id);
    else if (target.kind === 'slack' || target.kind === 'drop') voyage.letGo(p.id);
    else if (target.kind === 'piece') voyage.grab(p.id, target.index);
    else if (target.kind === 'tie') voyage.tie(p.id, target.index);
    else if (target.kind === 'stow') {
      this.world.did(p).hauled++;
      this.world.mission.landed(voyage.stow(target.index));
    }
  }
}
