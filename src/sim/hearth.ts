/** What goblins and fire do to each other, whichever vessel it is: stoking a firebox, standing too near, beating flames out, and throwing water at them. */
import { TUNING } from '../tuning.ts';
import type { Fires } from './fire.ts';
import { BURNT, type Loose, SHAPE } from './loose.ts';
import { STEP } from './movement.ts';
import type { Player, World } from './world.ts';

const F = TUNING.fire;

/** Something with a fire in it that wants feeding. */
export interface Hearth { /** How well it is burning, 0 to 1. */ fire: number }

/** Shovel coal in, or rake it out. */
export function stoke(world: World, player: Player, hearth: Hearth, raking: boolean): void {
  const C = TUNING.craft;
  if (raking ? hearth.fire <= 0 : hearth.fire >= 1) return world.rest(player);
  world.bustle += TUNING.noise.stoke;
  player.work += STEP / C.stokeSeconds;
  if (player.work < 1) return;
  player.work = 0;
  hearth.fire = Math.max(0, Math.min(1, hearth.fire + (raking ? -C.shovelful : C.shovelful)));
  if (raking) return;
  world.did(player).stoked++;
  world.practise(player, 'stoker', 1);
}

/** Put what one carries on the fire. */
export function burn(world: World, player: Player, hearth: Hearth, item: Loose): void {
  item.by = BURNT;
  hearth.fire = Math.min(1, hearth.fire + SHAPE[item.kind].burns!);
  world.did(player).stoked++;
}

/** Knock back whoever stands too near something burning. */
export function scorch(world: World, fires: Fires): void {
  for (const p of world.players.values()) {
    if (p.dead || p.out || p.lock || p.climbing > 0 || p.down) continue;
    for (const f of fires.all) {
      const [dx, dz] = [p.x - f.x, p.z - f.z];
      const far = Math.hypot(dx, dz);
      if (f.size < 0.25 || far > 0.2 + f.size * F.scorches || p.y > f.y + 0.4 + f.size || p.y + 1 < f.y) continue;
      const [nx, nz] = far > 0.02 ? [dx / far, dz / far] : [1, 0];
      if (world.floor(p, F.downSeconds, nx * F.push, nz * F.push) && world.mortal) p.breath = Math.max(0.02, p.breath - F.gasp);
      break;
    }
  }
}

/** Beat at one of them for a step. */
export function beat(world: World, player: Player, fires: Fires, id: number): void {
  const fire = fires.all.find((f) => f.id === id);
  if (fire && fires.quench(fire, F.beaten * STEP)) world.did(player).doused++;
  player.work = 0;
}

/** A bucket of water goes over whatever burns in front of its thrower. */
export function douse(world: World, p: Player, fires: Fires, sin: number, cos: number): void {
  for (const f of [...fires.all]) {
    const [dx, dz] = [f.x - p.x, f.z - p.z];
    const far = Math.hypot(dx, dz);
    if (far > TUNING.bucket.flies + 0.6 || Math.abs(f.y - p.y) > 1.8 || dx * sin + dz * cos < far * 0.75) continue;
    if (fires.quench(f, F.bucket)) world.did(p).doused++;
  }
}
