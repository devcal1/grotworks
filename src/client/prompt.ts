import { SUB } from '../sim/level.ts';
import type { Target } from '../sim/use.ts';
import { canLeave } from '../sim/diving.ts';
import type { Player, Sub } from '../sim/world.ts';

const key = (k: string, what: string) => `<kbd>${k}</kbd> ${what}`;
const HELP: Record<string, string> = {
  helm: [key('A', '') + key('D', 'steer'), key('W', '') + key('S', 'throttle'), key('Space', 'rise'), key('C', 'sink'), key('E', 'let go')].join(' &ensp; '),
  sonar: [key('Space', 'ping'), key('E', 'let go')].join(' &ensp; '),
  ladder: [key('W', 'climb'), key('Space', 'on up'), key('C', 'down')].join(' &ensp; '),
  suit: ['The suit is heavy. The copper pot leads out.', key('F', 'lantern')].join(' &ensp; '),
  pot: 'The hatch opens when the pot is full.',
  drain: 'Pumping out.',
  out: [key('W', 'swim where you look'), key('Space', 'rise'), key('C', 'sink'), key('F', 'lantern')].join(' &ensp; '),
  through: 'You have reached the bell. The canyon is behind you.',
};

/** The one line of help on screen: what E would do to the thing in front of you. */
export class Prompt {
  private readonly box = document.getElementById('prompt')!;
  private readonly words = this.box.querySelector('span')!;
  private readonly key = this.box.querySelector('kbd')!;
  private readonly bar = this.box.querySelector('i')!;
  private said = '';

  private readonly help = document.getElementById('help')!;
  private helpFor = '';
  private helpUntil = 0;

  /** Which keys do what at a post, on a ladder or in a suit, for a few seconds after taking it. And once, that the canyon is behind. */
  advise(me: Player | null, through: boolean, now: number): void {
    const what = through ? 'through' : !me ? '' : me.out ? 'out' : me.lock ? (me.lock > 0 ? 'pot' : 'drain') : me.post >= 0 ? SUB.posts[me.post]!.kind : me.ladder >= 0 ? 'ladder' : me.suit >= 0 ? 'suit' : '';
    if (what !== this.helpFor) {
      this.helpFor = what;
      this.helpUntil = now + (through ? 14_000 : 12_000);
      this.help.innerHTML = HELP[what] ?? '';
    }
    this.help.hidden = !what || now > this.helpUntil;
  }

  /** `taken` is what other goblins are using: posts, suits, and the pot. */
  show(target: Target | null, sub: Sub | null, me: Player | null, taken: { posts: Set<number>; suits: Set<number>; pot: boolean }): void {
    const work = me?.work ?? 0;
    let words = '';
    let use = true;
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
      if (!taken.posts.has(target.index)) words = SUB.posts[target.index]!.kind === 'helm' ? 'Take the wheel' : 'Work the sonar';
    } else if (target?.kind === 'suit') {
      if (!taken.suits.has(target.index)) {
        const air = Math.round((sub?.suits[target.index] ?? 0) * 100);
        words = me && me.suit >= 0 ? 'Take off the suit' : air < 5 ? 'Put on the suit. Its tank is empty' : `Put on the suit, ${air}% air`;
      }
      done = work;
    } else if (target?.kind === 'pot') {
      const why = taken.pot ? 'Someone is in the pot' : !me || me.suit < 0 ? 'You need a suit to go out' : !me.out && sub && !canLeave(sub.craft) ? 'Rock is blocking the hatch' : '';
      words = why || (me?.out ? 'Climb back in' : 'Go outside');
      use = !why;
    } else if (target) words = 'Pump';
    if (words !== this.said) {
      this.said = words;
      this.key.hidden = !use;
      this.box.hidden = !words;
      this.words.textContent = words;
    }
    if (words) this.bar.style.width = `${Math.round(done * 100)}%`;
  }
}
