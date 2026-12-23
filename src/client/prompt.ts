import { SUB } from '../sim/level.ts';
import type { Target } from '../sim/use.ts';
import type { Sub } from '../sim/world.ts';

const key = (k: string, what: string) => `<kbd>${k}</kbd> ${what}`;
const HELP: Record<string, string> = {
  helm: [key('A', '') + key('D', 'steer'), key('W', '') + key('S', 'throttle'), key('Space', 'rise'), key('C', 'sink'), key('E', 'let go')].join(' &ensp; '),
  sonar: [key('Space', 'ping'), key('E', 'let go')].join(' &ensp; '),
  ladder: [key('W', 'climb'), key('Space', 'on up'), key('C', 'down')].join(' &ensp; '),
  through: 'You have reached the bell. The canyon is behind you.',
};

/** The one line of help on screen: what E would do to the thing in front of you. */
export class Prompt {
  private readonly box = document.getElementById('prompt')!;
  private readonly words = this.box.querySelector('span')!;
  private readonly bar = this.box.querySelector('i')!;
  private said = '';

  private readonly help = document.getElementById('help')!;
  private helpFor = '';
  private helpUntil = 0;

  /** Which keys do what at a post or on a ladder, for a few seconds after taking it. And once, that the canyon is behind. */
  advise(post: number, ladder: boolean, through: boolean, now: number): void {
    const what = through ? 'through' : post >= 0 ? SUB.posts[post]!.kind : ladder ? 'ladder' : '';
    if (what !== this.helpFor) {
      this.helpFor = what;
      this.helpUntil = now + (through ? 14_000 : 12_000);
      this.help.innerHTML = HELP[what] ?? '';
    }
    this.help.hidden = !what || now > this.helpUntil;
  }

  /** `taken` holds the posts other goblins are at. */
  show(target: Target | null, sub: Sub | null, work: number, taken: Set<number>): void {
    let words = '';
    let done = 0;
    if (target?.kind === 'leak') {
      words = 'Hammer';
      done = sub?.leaks.find((l) => l.id === target.id)?.fixed ?? 0;
    } else if (target?.kind === 'hatch') {
      words = sub?.open[target.index] ? 'Shut hatch' : 'Open hatch';
      done = work;
    } else if (target?.kind === 'engine') {
      words = sub?.craft.running ? 'Stop engine' : 'Start engine';
      done = work;
    } else if (target?.kind === 'post') {
      if (!taken.has(target.index)) words = SUB.posts[target.index]!.kind === 'helm' ? 'Take the wheel' : 'Work the sonar';
    } else if (target) words = 'Pump';
    if (words !== this.said) {
      this.said = words;
      this.box.hidden = !words;
      this.words.textContent = words;
    }
    if (words) this.bar.style.width = `${Math.round(done * 100)}%`;
  }
}
