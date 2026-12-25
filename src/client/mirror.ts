import { changed, type Guise, PARTS, SKIN_PART } from '../sim/guise.ts';
import { BUTTON } from '../sim/movement.ts';

/**
 * The mirror on the boathouse wall. While a player is at it, the picture is what the mirror sees, the
 * goblin stands still, and the walking keys choose what it looks like.
 */
export class Mirror {
  open = false;
  private row = 0;
  private held = 0;
  private shown = '';
  private readonly box = document.getElementById('mirror')!;
  private readonly rows = document.getElementById('mirror-parts')!;
  private readonly dress: (guise: Guise) => void;

  /** `dress` is told each new choice. */
  constructor(dress: (guise: Guise) => void) {
    this.dress = dress;
  }

  /**
   * One step's buttons go in, and those that are left for the goblin come out. `at` is whether it is
   * looking into the mirror, and `others` what the rest of the crew looks like.
   */
  step(buttons: number, at: boolean, guise: Guise | null, others: Guise[]): number {
    const fresh = buttons & ~this.held;
    this.held = buttons;
    if (!this.open) {
      if (!at || !guise || !(fresh & BUTTON.use)) return buttons;
      this.open = true;
      return 0;
    }
    if (!guise || fresh & BUTTON.use) {
      this.open = false;
      return 0;
    }
    if (fresh & BUTTON.forward) this.row = (this.row + PARTS.length - 1) % PARTS.length;
    if (fresh & BUTTON.back) this.row = (this.row + 1) % PARTS.length;
    const way = (fresh & BUTTON.right ? 1 : 0) - (fresh & BUTTON.left ? 1 : 0);
    if (way) this.dress(changed(guise, this.row, way, others));
    return 0;
  }

  /** The list beside the picture. */
  draw(guise: Guise | null, others: Guise[]): void {
    this.box.hidden = !this.open || !guise;
    if (!this.open || !guise) return;
    const what = JSON.stringify([guise, this.row]);
    if (what === this.shown) return;
    this.shown = what;
    this.rows.replaceChildren(...PARTS.map(({ words, list }, i) => {
      const line = document.createElement('li');
      const [name, choice] = [document.createElement('span'), document.createElement('b')];
      name.textContent = words;
      const picked = list[guise[i]!]!;
      choice.textContent = picked.name;
      // A dab of the colour itself, where there is one.
      const ink = 'base' in picked ? picked.base : 'ink' in picked ? picked.ink : '';
      if (ink) choice.style.setProperty('--ink', ink);
      if (i === SKIN_PART && others.length) line.title = 'No two of a crew have the same skin';
      if (i === this.row) line.setAttribute('aria-current', 'true');
      line.append(name, choice);
      return line;
    }));
  }
}
