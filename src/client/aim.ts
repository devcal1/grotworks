import { gunJob, type Laid } from '../sim/gunnery.ts';
import type { Post } from '../sim/level.ts';
import type { Ship } from '../sim/race.ts';

/** The ship as it is, but for one of her guns, which points as said. */
export function pointed(ship: Ship, { gun, thrower }: Post, { aim, lift }: Laid): Ship {
  const at = { aim, lift };
  if (thrower !== undefined) return { ...ship, throwers: ship.throwers.map((t, i) => (i === thrower ? { ...t, ...at } : t)) };
  if (gun! < 0) return { ...ship, bow: { ...ship.bow, ...at } };
  return { ...ship, guns: ship.guns.map((g, i) => (i === gun ? { ...g, ...at } : g)) };
}

const dot = document.getElementById('dot')!;
let said = '';
/** The spot in the middle of the screen, which at a gun says whether it is ready, whether it bears, and whether that is a gnome. */
export function crosshair(laid: Laid | null, ship: Ship | null, post: Post | undefined): void {
  let [name, wound] = ['', 0];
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
