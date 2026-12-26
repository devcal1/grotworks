import { gunJob, type Laid } from '../sim/gunnery.ts';
import type { Post } from '../sim/level.ts';
import type { Ship } from '../sim/race.ts';
import { bagsOf } from '../sim/decorum.ts';
import { sizeOf } from '../sim/hunters.ts';
import type { Plane } from '../sim/raid.ts';
import { laidTo, under } from '../sim/turrets.ts';

/** The ship as it is, but for one of her guns, which points as said. */
export function pointed(ship: Ship, { gun, thrower }: Post, { aim, lift }: Laid): Ship {
  const at = { aim, lift };
  if (thrower !== undefined) return { ...ship, throwers: ship.throwers.map((t, i) => (i === thrower ? { ...t, ...at } : t)) };
  if (gun! < 0) return { ...ship, bow: { ...ship.bow, ...at } };
  return { ...ship, guns: ship.guns.map((g, i) => (i === gun ? { ...g, ...at } : g)) };
}

/** One of the aeroplane's turrets, pointed where its gunner looks: her with it so, whether it goes that far round, and which of the gnomes is in its sights, or -1. After the last of `foes` come the airship's bags. */
export interface Trained { plane: Plane; turret: number; bears: boolean; on: number }
export function trained(plane: Plane, turret: number, yaw: number, pitch: number): Trained {
  const { aim, lift, bears } = laidTo(turret, yaw, pitch);
  const marks = [...plane.foes.map((f) => ({ x: f.x, y: f.mood === 'falls' ? -1e6 : f.y, z: f.z, size: sizeOf(f.kind) })), ...(plane.decorum ? bagsOf(plane.decorum) : [])];
  return { plane: { ...plane, turrets: plane.turrets.map((t, i) => (i === turret ? { ...t, aim, lift } : t)) }, turret, bears, on: bears ? under(turret, aim, lift, marks) : -1 };
}

const dot = document.getElementById('dot')!;
let said = '';
/** The spot in the middle of the screen, which at a gun says whether it is ready, whether it bears, and whether that is a gnome. */
export function crosshair(laid: Laid | null, ship: Ship | null, post: Post | undefined, turret: Trained | null = null): void {
  let [name, wound] = ['', 0];
  if (turret) {
    // How hot it is, and whether it has had enough.
    const { heat, jammed } = turret.plane.turrets[turret.turret]!;
    wound = heat;
    name = ['gun', turret.bears && !jammed ? '' : 'off', turret.on >= 0 && !jammed ? 'on' : ''].join(' ').trim();
  }
  if (laid && ship && post) {
    const { gun = 0, thrower } = post;
    if (thrower !== undefined) wound = ship.throwers[thrower]!.wound;
    else wound = (gun < 0 ? ship.bow.step === 3 : gunJob(ship.guns[gun]!) === 'aim') ? 1 : 0;
    name = ['gun', wound >= 1 ? 'ready' : '', laid.bears ? '' : 'off', laid.bears && laid.on === 'gnomes' ? 'on' : ''].join(' ').trim();
  }
  const all = `${name} ${wound.toFixed(2)}`;
  if (all === said) return;
  said = all;
  dot.className = name;
  dot.style.setProperty('--wound', String(wound));
}
