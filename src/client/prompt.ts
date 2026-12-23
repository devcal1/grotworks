import type { Target } from '../sim/use.ts';
import type { Sub } from '../sim/world.ts';

/** The one line of help on screen: what E would do to the thing in front of you. */
export class Prompt {
  private readonly box = document.getElementById('prompt')!;
  private readonly words = this.box.querySelector('span')!;
  private readonly bar = this.box.querySelector('i')!;
  private said = '';

  show(target: Target | null, sub: Sub | null, work: number): void {
    let words = '';
    let done = 0;
    if (target?.kind === 'leak') {
      words = 'Hammer';
      done = sub?.leaks.find((l) => l.id === target.id)?.fixed ?? 0;
    } else if (target?.kind === 'hatch') {
      words = sub?.open[target.index] ? 'Shut hatch' : 'Open hatch';
      done = work;
    } else if (target) words = 'Pump';
    if (words !== this.said) {
      this.said = words;
      this.box.hidden = !words;
      this.words.textContent = words;
    }
    if (words) this.bar.style.width = `${Math.round(done * 100)}%`;
  }
}
