import { ASHORE } from '../sim/hull.ts';
import { SIGN_SHIFT, STEP } from '../sim/movement.ts';
import type { Player, World } from '../sim/world.ts';
import { TUNING } from '../tuning.ts';
import { facing, type Keys } from './paths.ts';

/** Half a second late, as if it had thought of it itself. */
export const answers = (p: Player, friend: Player): number =>
  (friend.signing > 0 && friend.signing * STEP < TUNING.goblin.signSeconds - 0.5 && !p.signing ? friend.sign << SIGN_SHIFT : 0);

/** Bots aboard the aeroplane, who have no work there yet: they stay where they got in, watch whoever is nearest, and wave back. */
export class Riders {
  private readonly world: World;

  constructor(world: World) {
    this.world = world;
  }

  think(): Map<number, Keys> {
    const all = [...this.world.players.values()];
    return new Map(all.filter((p) => p.bot).map((p) => {
      const far = (q: Player) => Math.hypot(q.x - p.x, q.y - p.y, q.z - p.z);
      const friend = all.filter((q) => !q.bot && q.awake && !q.dead && q.x < ASHORE).sort((a, b) => far(a) - far(b))[0];
      return [p.id, friend && !p.dead ? facing(p, { x: friend.x, y: friend.y + 1, z: friend.z }, answers(p, friend)) : { buttons: 0, yaw: p.yaw, pitch: 0 }];
    }));
  }
}
