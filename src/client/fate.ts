import { type Level, SUB } from '../sim/level.ts';
import { canWake, ROOM_NAMES, vesselOf } from '../sim/levels.ts';
import type { Result } from '../sim/voyage.ts';
import type { Loss, Player, Sub } from '../sim/world.ts';
import { TUNING } from '../tuning.ts';
import { RACES } from '../sim/race.ts';
import { LANDMARKS } from '../sim/city.ts';
import { RAIDS } from '../sim/raid.ts';
import { JOBS, LOOT } from '../sim/salvage.ts';
import { awards, headline } from './awards.ts';
import { prospects } from './learned.ts';
import { called } from './names.ts';

const place = (level: Level, room: number) => (room === OUTSIDE ? 'the open water' : level.rooms[room] ? `the ${ROOM_NAMES[level.rooms[room]!.name]}` : level.kind === 'ship' ? 'the rigging' : level.kind === 'plane' ? 'the gun turret' : 'a doorway');
const count = (n: number, what: string) => `${n} ${what}${n === 1 ? '' : 's'}`;

/** What `Loss` calls it when someone dies out of the sub. */
const OUTSIDE = -2;
const ENDS = { drowned: 'drowned', choked: 'ran out of air', smoked: 'was overcome by smoke', taken: 'was taken', eaten: 'was eaten by a shark', torn: 'was torn up by lampjaws', plucked: 'was picked up, and not put down', swept: 'was carried off by the sea', sunk: 'went down with the ship', left: 'was left behind', fell: 'fell out', crashed: 'was aboard when she came down' };

export function lasted(seconds: number): string {
  const [m, s] = [Math.floor(seconds / 60), seconds % 60];
  if (!m) return count(s, 'second');
  return s && m < 10 ? `${count(m, 'minute')} ${s} seconds` : count(m, 'minute');
}

/** Is the raid itself paid for? Something has to have come down, and she has to be brought back. */
const asBill = (down: { how: string; downs: number[] }) => down.downs.length > 0 && down.how !== 'astray';

/** What killed the crew, in a sentence or two. */
export function verdict(loss: Loss, level: Level = SUB): { title: string; why: string } {
  const last = loss.deaths.at(-1);
  if (level.kind === 'ship') return wrecked(loss, level);
  if (level.kind === 'plane') {
    if (last?.cause === 'crashed') return { title: 'She came down', why: 'All of a sudden, and in more than one piece. Three good engines hold her up, and holes drag her down.' };
    if (last?.cause === 'fell') return { title: 'The last of you fell out', why: 'Nobody was left aboard to haul on the line, and the barrel was empty.' };
    return { title: 'Nobody was left to fly her', why: 'The barrel was empty, and she went on without you for a while.' };
  }
  if (last?.cause === 'taken' || last?.cause === 'plucked') return { title: 'It took the last of you', why: 'Nobody was left aboard to wake another goblin.' };
  if (last?.room === OUTSIDE) return { title: 'Nobody came back in', why: 'The last goblin died outside, and nobody was left aboard to wake another.' };
  if (last?.cause === 'smoked') return { title: 'The sub burned', why: 'The smoke got the last of you. It is thinnest near the floor.' };
  const drowned = last?.cause !== 'choked';
  const { worst } = loss;
  if (!drowned) {
    const spent = Math.round(loss.woken * TUNING.spares.air * 100);
    return { title: 'The air ran out', why: spent >= 20 ? `Waking ${loss.woken} spare goblins used ${Math.min(spent, 100)}% of the tank.` : 'The tank emptied with everyone still aboard.' };
  }
  if (!worst || worst.tonnes < 1) return { title: 'The sub flooded', why: 'There was more water inside than goblins could breathe.' };
  const open = worst.mended ? `before it was mended, after ${lasted(worst.seconds)}` : `and was open for ${lasted(worst.seconds)}`;
  const cause = { wear: '', depth: ' The depth opened it.', rock: ' Hitting rock opened it.', flak: '', beast: ' Something out there rammed it open.', arms: ' An octopus squeezed it open.', waves: ' The storm opened it.', gnomes: ' The gnomes had a hand in it.', giant: ' Something squeezed it open, because somebody would not keep still.', pack: ' Lampjaws broke it open, coming for the light.', tick: ' A tick bit through it.' }[worst.by];
  return { title: 'The sub flooded', why: `The worst leak was in ${place(level, worst.room)}. It let in ${count(worst.tonnes, 'tonne')} of water ${open}.${cause}` };
}

/** The same for the ship. */
function wrecked(loss: Loss, level: Level): { title: string; why: string } {
  const last = loss.deaths.at(-1)?.cause;
  const { worst } = loss;
  const over = `${count(loss.shipped, 'tonne')} of sea came over her sides`;
  if (last === 'swept') return { title: 'The sea took the last of you', why: 'Nobody was left aboard to throw a rope or wake another goblin.' };
  const title = last === 'sunk' ? 'She foundered' : 'Nobody was left to bail';
  if (!worst || worst.tonnes < 1) return { title, why: `${over}, and too little of it went back.` };
  return { title, why: `${over}. The worst leak, in ${place(level, worst.room)}, let in ${worst.tonnes} more.` };
}

/** How the gnomes did. */
function rivals({ gnomes, seconds }: Result): string {
  if (!gnomes) return '';
  if (!gnomes.home) return ' The gnomes are still out there, blaming each other.';
  return ` The gnomes were home ${lasted(Math.max(1, seconds - gnomes.home))} before, with ${count(gnomes.loot, 'piece')}, and had put the kettle on.`;
}

const $ = (id: string) => document.getElementById(id)!;

/** What the page itself shows of breath, death and defeat, over the picture. */
export class Fate {
  private written = '';
  /** Those who have left are remembered as they were. */
  private readonly known = new Map<number, Player>();
  private who(look: number, me: Player): string {
    return `${called(this.known.get(look) ?? { look, name: '' })}${look === me.look ? ' (you)' : ''}`;
  }

  update(me: Player | null, sub: Sub | null, watching: boolean, crew: Player[]): void {
    for (const p of crew) this.known.set(p.look, p);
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
      const died = me.dead === 'taken' ? 'It took you.' : me.dead === 'eaten' ? 'A shark ate you.' : me.dead === 'torn' ? 'The lampjaws got you. They came to your lantern.' : me.dead === 'plucked' ? 'It picked you up. It goes for whatever moves.' : me.dead === 'swept' ? 'The sea carried you off.' : me.dead === 'left' ? 'The ship left without you.' : me.dead === 'fell' ? 'The line parted. It is a long way down.' : me.dead === 'sunk' ? 'You went down with the ship.' : me.dead === 'drowned' ? 'You drowned.' : me.dead === 'smoked' ? 'The smoke got you. It was lower to the floor than you were.' : 'You ran out of air.';
      const next = !canWake(sub) ? (sub.ship || sub.plane ? 'The barrel is empty.' : 'No air is left to wake another goblin.') : left > 0 ? `Your next goblin is ready in ${left}.` : 'Your next goblin is waiting for the barrel.';
      this.write('waiting', `${died} ${next}`);
    }
    $('loss').hidden = !loss;
    this.home(me, sub);
    if (!loss || !me) return;
    const { title, why } = verdict(loss, vesselOf(sub!));
    this.write('loss-title', title);
    this.write('loss-why', why);
    this.write('loss-facts', `You lasted ${lasted(loss.seconds)} and mended ${count(loss.mended, sub!.plane ? 'hole' : 'leak')}.${loss.sunk ? ` ${loss.sunk} brass went down with you.` : ''}${loss.bill ? ` ${sub!.plane ? 'Sweeping her up and building her again' : 'Raising her and putting her right'} cost ${loss.bill} brass, which leaves ${sub!.trip.bank} in the tin.` : ''}`);
    const list = JSON.stringify([loss.deaths, me.look]);
    if (list !== this.written) {
      this.written = list;
      const recent = loss.deaths.slice(-6);
      $('loss-deaths').replaceChildren(...recent.map((d) => {
        const item = document.createElement('li');
        item.textContent = `${this.who(d.look, me)} ${ENDS[d.cause]}${d.cause === 'swept' || d.cause === 'sunk' || d.cause === 'crashed' || d.cause === 'fell' ? '' : ` in ${place(vesselOf(sub!), d.room)}`}`;
        return item;
      }));
    }
    const asked = loss.ready.includes(me.id);
    $('loss-again').hidden = asked;
    this.write('loss-ready', asked ? 'Waiting for the rest of the crew.' : loss.ready.length ? `${loss.ready.length} ready` : '');
  }

  /** Safe at the surface, with everything counted out. */
  private home(me: Player | null, sub: Sub | null): void {
    const result = sub?.trip.result ?? null;
    $('home').hidden = !result;
    if (!result || !me) return void (this.counted = null);
    const { trip } = sub!;
    const asked = result.ready.includes(me.id);
    $('home-again').hidden = asked;
    this.write('home-ready', asked ? 'Waiting for the rest of the crew.' : result.ready.length ? `${result.ready.length} ready` : '');
    if (this.counted === trip.trips) return;
    this.counted = trip.trips;
    this.write('home-title', headline(result, trip.mission));
    const line = (what: string, brass: string, kind = '') => {
      const row = document.createElement('li');
      const [a, b] = [document.createElement('span'), document.createElement('b')];
      [a.textContent, b.textContent, row.className] = [what, brass, kind];
      row.append(a, b);
      return row;
    };
    // The best of it by name, and the rest in a heap.
    const kinds = LOOT[trip.mission];
    const best = [...result.stowed].sort((a, b) => kinds[b]!.worth - kinds[a]!.worth);
    const rest = best.slice(6);
    const race = trip.mission === 'race';
    const job = { dive: JOBS, race: RACES, raid: RAIDS }[trip.mission][trip.job];
    const rows = [
      ...best.slice(0, 6).map((i) => line(`The ${kinds[i]!.name}`, String(kinds[i]!.worth))),
      ...(rest.length ? [line(`${rest.length} other ${rest.length === 1 ? 'thing' : 'things'}`, String(rest.reduce((sum, i) => sum + kinds[i]!.worth, 0)))] : []),
      ...(result.down ? result.down.downs.map((m) => line(`The ${LANDMARKS[m]!.name}, flattened`, result.down!.how === 'astray' ? '0' : `+${LANDMARKS[m]!.pays}`, result.down!.how === 'astray' ? 'none' : '')) : []),
      ...(job && result.down ? [line(`${job.title}, ${asBill(result.down) ? 'paid by' : result.down.how === 'astray' && result.down.downs.length ? 'and the aeroplane is in a field, says' : 'not done for'} ${job.from}`, asBill(result.down) ? `+${job.pay}` : '0', asBill(result.down) ? '' : 'none')] : []),
      ...(job && !result.down ? [line(`${job.title}, ${result.pay ? 'paid by' : 'not done for'} ${job.from}`, result.pay ? `+${result.pay}` : '0', result.pay ? '' : 'none')] : []),
      ...(result.down?.cost ? [line('Putting the wheels back on', `-${result.down.cost}`)] : []),
      ...(job && 'purse' in job && result.gnomes ? [result.purse ? line('The purse, for being first home from the wreck', `+${result.purse}`) : line(result.gnomes.home ? 'The purse. The gnomes have it' : 'The purse. Nothing from the wreck, so the gnomes have it', '0', 'none')] : []),
      ...(result.dumped ? [line(`${count(result.dumped, 'piece')} dropped to get home`, 'gone', 'none')] : []),
      line('In the tin', String(trip.bank), 'sum'),
    ];
    for (const [i, row] of rows.entries()) row.style.animationDelay = `${0.4 + i * 0.22}s`;
    $('home-haul').replaceChildren(...rows);
    this.write('home-facts', `${result.down ? 'Up' : race ? 'Out' : 'Down'} for ${lasted(result.seconds)}. ${count(result.mended, result.down ? 'hole' : 'leak')} mended, ${result.woken ? `${count(result.woken, 'spare goblin')} used up` : 'and nobody used up'}.${rivals(result)}${trip.mission === 'dive' ? prospects(me.practice) : ''}`);
    $('home-awards').replaceChildren(...awards(result, trip.mission).map((a, i) => {
      const item = document.createElement('li');
      const title = document.createElement('b');
      title.textContent = a.title;
      item.append(title, ` ${this.who(a.look, me)} ${a.why}.`);
      item.style.animationDelay = `${0.8 + rows.length * 0.22 + i * 0.35}s`;
      return item;
    }));
  }
  private counted: number | null = null;

  /** Everything goes dark for a moment: through a hatch, or away. */
  blink(): void {
    const box = $('blink');
    box.classList.remove('go');
    // Reading its size makes the browser start the animation afresh.
    void box.offsetWidth;
    box.classList.add('go');
  }

  private write(id: string, words: string): void {
    const box = $(id);
    if (box.textContent !== words) box.textContent = words;
  }
}

/** Seconds from death until the view moves to the barrel. */
export const BLACKOUT = 3;
