import type { LooseKind } from '../sim/level.ts';
import { SUB } from '../sim/level.ts';
import { TUNING } from '../tuning.ts';
import type { Target } from '../sim/use.ts';
import { canLeave } from '../sim/diving.ts';
import { JOBS, SALVAGE } from '../sim/salvage.ts';
import { inReach } from '../sim/voyage.ts';
import type { Player, Sub } from '../sim/world.ts';

const key = (k: string, what: string) => `<kbd>${k}</kbd> ${what}`;
const HELP: Record<string, string> = {
  helm: [key('A', '') + key('D', 'steer'), key('W', '') + key('S', 'throttle'), key('E', 'let go')].join(' &ensp; '),
  ballast: [key('W', 'rise'), key('S', 'sink'), key('E', 'let go'), 'It drifts level when nobody holds it.'].join(' &ensp; '),
  sonar: [key('Space', 'ping'), key('E', 'let go')].join(' &ensp; '),
  ladder: [key('W', 'climb'), key('Space', 'on up'), key('C', 'down')].join(' &ensp; '),
  suit: ['The suit is heavy. The copper pot leads out.', key('F', 'lantern')].join(' &ensp; '),
  pot: 'The hatch opens when the pot is full.',
  drain: 'Pumping out.',
  out: [key('W', 'swim where you look'), key('Space', 'rise'), key('C', 'sink'), key('F', 'lantern')].join(' &ensp; '),
};

const NAMES: Record<LooseKind, string> = {
  cask: 'barrel', crate: 'crate', keg: 'keg', box: 'box', bucket: 'bucket', bottle: 'bottle', plank: 'plank', pan: 'pan', boot: 'boot', duck: 'duck', buoy: 'life ring', fish: 'fish', skull: 'skull',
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
  private post = -1;
  private keysUntil = 0;

  /** Which keys do what at a post, on a ladder or in a suit, for a few seconds after taking it. What `news` there is comes before any of that. */
  advise(me: Player | null, news: string, now: number): void {
    // Whoever has just taken hold of something needs its keys more than advice.
    const post = me && !me.dead ? me.post : -1;
    if (post !== this.post) [this.post, this.keysUntil] = [post, post >= 0 ? now + 7000 : 0];
    if (now < this.keysUntil) news = '';
    const what = news ? `news ${news}` : !me ? '' : me.out ? 'out' : me.lock ? (me.lock > 0 ? 'pot' : 'drain') : me.post >= 0 ? SUB.posts[me.post]!.kind : me.ladder >= 0 ? 'ladder' : me.suit >= 0 ? 'suit' : '';
    if (what !== this.helpFor) {
      this.helpFor = what;
      this.helpUntil = news ? Infinity : now + 12_000;
      if (news) this.help.textContent = news;
      else this.help.innerHTML = HELP[what] ?? '';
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
    } else if (target?.kind === 'fire') {
      const fire = sub?.craft.fire ?? 0;
      words = fire >= 1 ? 'The firebox is full. Hold F to rake coal out' : `Hold to shovel coal${fire > TUNING.craft.roarAt ? '. It is roaring already' : fire < 0.02 ? '. The fire is out' : ''}${fire > 0.02 && me && me.suit < 0 ? '. F rakes it out' : ''}`;
      done = work;
    } else if (target?.kind === 'loose') words = `Pick up the ${NAMES[sub!.loose[target.index]!.kind]}`;
    else if (target?.kind === 'burn') words = `Burn the ${NAMES[sub!.loose[target.index]!.kind]}`;
    else if (target?.kind === 'put') words = 'Put it down. Click to throw it';
    else if (target?.kind === 'post') {
      if (!taken.posts.has(target.index)) words = { helm: 'Take the wheel', sonar: 'Work the sonar', ballast: 'Work the ballast' }[SUB.posts[target.index]!.kind];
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
    } else if (target?.kind === 'winch') {
      const { line } = sub!.trip;
      words = line ? `Wind in the ${SALVAGE[line.piece]!.name}, ${Math.ceil(line.long)} metres out` : 'Winch. Nothing is on the cable';
      use = !!line;
    } else if (target?.kind === 'dump') {
      const { stowed } = sub!.trip;
      const kept = Math.ceil(stowed.length * TUNING.salvage.keep);
      words = sub!.craft.blown ? '' : stowed.length > 1 ? `Hold to dump ${stowed.length - kept} of ${stowed.length} pieces and shoot to the surface` : 'Hold to blow every tank and shoot to the surface';
      done = work;
    } else if (target?.kind === 'piece') {
      const kind = SALVAGE[target.index]!;
      words = `${sub!.trip.pieces[target.index]!.by.length ? 'Help with' : 'Take'} the ${kind.name}, ${kind.worth} brass`;
    } else if (target?.kind === 'stow') words = `Send up the ${SALVAGE[target.index]!.name}`;
    else if (target?.kind === 'hook') words = `Too heavy alone. Hook the cable to the ${SALVAGE[target.index]!.name}`;
    else if (target?.kind === 'drop') {
      const { line, pieces } = sub!.trip;
      const why = me?.load !== 3 ? '' : line ? 'Too heavy alone, and the cable is in use. ' : !inReach(sub!.craft, pieces[target.index]!) ? 'Too heavy alone, and too far for the cable. ' : '';
      words = `${why}Let go`;
    } else if (target?.kind === 'note') {
      words = sub!.trip.job === target.index ? 'This is the job you took' : `Take the job: ${JOBS[target.index]!.title}`;
      use = sub!.trip.job !== target.index;
    } else if (target?.kind === 'plank') {
      use = sub!.trip.job >= 0;
      words = use ? 'Go aboard' : 'Take a job from the board first';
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
