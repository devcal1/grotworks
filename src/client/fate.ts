import { SUB } from '../sim/level.ts';
import type { Loss, Player, Sub } from '../sim/world.ts';
import { TUNING } from '../tuning.ts';

const NAMES = ['The green one', 'The teal one', 'The yellow one', 'The purple one'];
const PLACES: Record<string, string> = { helm: 'helm', hold: 'hold', engine: 'engine room', lock: 'diving lock', stores: 'stores', sonar: 'sonar nest', loft: 'crew loft' };
const place = (room: number) => (room === OUTSIDE ? 'the open water' : SUB.rooms[room] ? `the ${PLACES[SUB.rooms[room]!.name]}` : 'a doorway');
const count = (n: number, what: string) => `${n} ${what}${n === 1 ? '' : 's'}`;

/** What `Loss` calls it when someone dies out of the sub. */
const OUTSIDE = -2;
const ENDS = { drowned: 'drowned', choked: 'ran out of air', taken: 'was taken' };

export function lasted(seconds: number): string {
  const [m, s] = [Math.floor(seconds / 60), seconds % 60];
  if (!m) return count(s, 'second');
  return s && m < 10 ? `${count(m, 'minute')} ${s} seconds` : count(m, 'minute');
}

/** What killed the crew, in a sentence or two. */
export function verdict(loss: Loss): { title: string; why: string } {
  const last = loss.deaths.at(-1);
  if (last?.cause === 'taken') return { title: 'It took the last of you', why: 'Nobody was left aboard to wake another goblin.' };
  if (last?.room === OUTSIDE) return { title: 'Nobody came back in', why: 'The last goblin died outside, and nobody was left aboard to wake another.' };
  const drowned = last?.cause !== 'choked';
  const { worst } = loss;
  if (!drowned) {
    const spent = Math.round(loss.woken * TUNING.spares.air * 100);
    return { title: 'The air ran out', why: spent >= 20 ? `Waking ${loss.woken} spare goblins used ${Math.min(spent, 100)}% of the tank.` : 'The tank emptied with everyone still aboard.' };
  }
  if (!worst || worst.tonnes < 1) return { title: 'The sub flooded', why: 'There was more water inside than goblins could breathe.' };
  const open = worst.mended ? `before it was mended, after ${lasted(worst.seconds)}` : `and was open for ${lasted(worst.seconds)}`;
  const cause = { wear: '', depth: ' The depth opened it.', rock: ' Hitting rock opened it.', beast: ' Something out there rammed it open.' }[worst.by];
  return { title: 'The sub flooded', why: `The worst leak was in ${place(worst.room)}. It let in ${count(worst.tonnes, 'tonne')} of water ${open}.${cause}` };
}

const $ = (id: string) => document.getElementById(id)!;

/** What the page itself shows of breath, death and defeat, over the picture. */
export class Fate {
  private written = '';

  update(me: Player | null, sub: Sub | null, watching: boolean): void {
    const dead = !!me?.dead && !!sub;
    const loss = sub?.loss ?? null;
    const gone = dead ? TUNING.spares.seconds - me.back : 0;
    // The edges close in as breath runs out, then everything goes.
    const dark = !me ? 0 : dead ? (watching ? Math.max(0, 1 - (gone - BLACKOUT) * 1.2) : Math.min(1, 0.55 + gone / BLACKOUT)) : Math.max(0, 0.65 - me.breath) * 1.1;
    $('dark').style.opacity = dark.toFixed(2);
    $('peep').hidden = !(dead && watching && !loss);
    $('waiting').hidden = !dead || !!loss || gone < 1;
    if (dead && !loss) {
      const left = Math.ceil(me.back);
      const died = me.dead === 'taken' ? 'It took you.' : me.dead === 'drowned' ? 'You drowned.' : 'You ran out of air.';
      const next = sub.air <= 0 ? 'No air is left to wake another goblin.' : left > 0 ? `Your next goblin is ready in ${left}.` : 'Your next goblin is waiting for the barrel.';
      this.write('waiting', `${died} ${next}`);
    }
    $('loss').hidden = !loss;
    if (!loss || !me) return;
    const { title, why } = verdict(loss);
    this.write('loss-title', title);
    this.write('loss-why', why);
    this.write('loss-facts', `You lasted ${lasted(loss.seconds)} and mended ${count(loss.mended, 'leak')}.`);
    const list = JSON.stringify([loss.deaths, me.look]);
    if (list !== this.written) {
      this.written = list;
      const recent = loss.deaths.slice(-6);
      $('loss-deaths').replaceChildren(...recent.map((d) => {
        const item = document.createElement('li');
        item.textContent = `${NAMES[d.look]}${d.look === me.look ? ' (you)' : ''} ${ENDS[d.cause]} in ${place(d.room)}`;
        return item;
      }));
    }
    const asked = loss.ready.includes(me.id);
    $('loss-again').hidden = asked;
    this.write('loss-ready', asked ? 'Waiting for the rest of the crew.' : loss.ready.length ? `${loss.ready.length} ready` : '');
  }

  private write(id: string, words: string): void {
    const box = $(id);
    if (box.textContent !== words) box.textContent = words;
  }
}

/** Seconds from death until the view moves to the barrel. */
export const BLACKOUT = 3;
