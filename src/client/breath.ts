import type { Player, Sub } from '../sim/world.ts';
import { TUNING } from '../tuning.ts';

const BUBBLES = 8;

/** How long you can go on holding your breath: a row of bubbles that burst one by one, and the seconds left. */
export class BreathMeter {
  private readonly box = document.getElementById('breath')!;
  private readonly bubbles: HTMLElement[];
  private readonly left = this.box.querySelector('b')!;
  private shown = '';

  constructor() {
    this.bubbles = Array.from({ length: BUBBLES }, () => document.createElement('i'));
    this.box.querySelector('span')!.append(...this.bubbles);
  }

  /** `under` is whether the player's eyes are under water. */
  update(me: Player | null, sub: Sub | null, under: boolean): void {
    const A = TUNING.air;
    const choking = !!sub && sub.air <= 0 && !me?.out;
    // A diver breathes from the suit, whose gauge is in the helmet.
    const suited = !!me && me.suit >= 0 && (sub?.suits[me.suit] ?? 0) > 0;
    const holding = under || choking;
    const wanted = !!me && !me.dead && !me.climbing && !suited && (holding || me.breath < 0.98);
    const rate = (under ? 1 / A.drownSeconds : 0) + (choking ? 1 / A.chokeSeconds : 0);
    const breath = me?.breath ?? 1;
    const words = !wanted ? '' : holding ? `${Math.ceil(breath / rate)} s` : 'phew';
    const whole = Math.ceil(breath * BUBBLES);
    const state = `${wanted} ${words} ${whole}`;
    if (state === this.shown) return;
    this.shown = state;
    this.box.hidden = !wanted;
    this.box.classList.toggle('low', holding && breath < 0.36);
    this.left.textContent = words;
    for (const [i, b] of this.bubbles.entries()) b.classList.toggle('gone', i >= whole);
  }
}
