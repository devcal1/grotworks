import { drawing, loadOn, windAt, windFrom } from '../sim/sails.ts';
import type { LooseKind } from '../sim/level.ts';
import { ROOM_NAMES, vesselOf } from '../sim/levels.ts';
import { canAnchor, RACES, type Ship } from '../sim/race.ts';
import { TUNING } from '../tuning.ts';
import type { Target } from '../sim/use.ts';
import { canLeave } from '../sim/diving.ts';
import { JOBS, LOOT } from '../sim/salvage.ts';
import type { Player, Pumping, Sub } from '../sim/world.ts';

const key = (k: string, what: string) => `<kbd>${k}</kbd> ${what}`;
const HELP: Record<string, string> = {
  helm: [key('A', '') + key('D', 'steer'), key('W', '') + key('S', 'throttle'), key('E', 'let go')].join(' &ensp; '),
  ballast: [key('W', 'rise'), key('S', 'sink'), key('E', 'let go'), 'It drifts level when nobody holds it.'].join(' &ensp; '),
  wheel: [key('A', '') + key('D', 'steer'), key('E', 'let go'), 'She answers slowly, and hardly at all with no way on her.'].join(' &ensp; '),
  sonar: [key('Space', 'ping'), key('E', 'let go')].join(' &ensp; '),
  bucket: [key('Click', 'fill it from the water, or throw what is in it'), key('E', 'put it down, or hand it to a friend')].join(' &ensp; '),
  ladder: [key('W', 'climb'), key('Space', 'on up'), key('C', 'down')].join(' &ensp; '),
  suit: ['The suit is heavy. The copper pot leads out.', key('F', 'lantern')].join(' &ensp; '),
  pot: 'The hatch opens when the pot is full.',
  drain: 'Pumping out.',
  rail: ['The suit is heavy. Go over the side by the rope ladder, to port.', key('F', 'lantern')].join(' &ensp; '),
  out: [key('W', 'swim where you look'), key('Space', 'rise'), key('C', 'sink'), key('F', 'lantern')].join(' &ensp; '),
  hunt: [key('Click', 'stab'), key('W', 'swim where you look'), key('Space', 'rise'), key('C', 'sink')].join(' &ensp; '),
};

const NAMES: Record<LooseKind, string> = {
  cask: 'barrel', crate: 'crate', keg: 'keg', box: 'box', bucket: 'bucket', bottle: 'bottle', plank: 'plank', pan: 'pan', boot: 'boot', duck: 'duck', buoy: 'life ring', fish: 'fish', skull: 'skull',
};

/** Less flow than this and a pump is only sucking air. */
export const DRY_AT = 0.12;
/** Whether it is worth pumping, and whether it is working. */
function pumping(sub: Sub, p: Pumping): string {
  const room = ROOM_NAMES[vesselOf(sub).rooms[p.room]!.name];
  const tonnes = Math.ceil(p.left);
  const much = `${tonnes} ${tonnes === 1 ? 'tonne' : 'tonnes'}`;
  if (!p.on) return p.left > 0.3 ? `Hold to pump out the ${room}, ${much}` : 'Pump. There is nothing to pump out';
  if (p.flow < DRY_AT) return `Sucking air. The ${room} is dry`;
  return p.left > 0.3 ? `Pumping. ${much} left in the ${room}` : `Pumping. The ${room} is nearly dry`;
}

/** At the sail's ropes: which keys, and how the sail is doing. */
function sailing(ship: Ship): string {
  const { way, strong } = windAt(ship.clock, ship.storm, ship.gust);
  const from = windFrom(ship.heading, way);
  const load = loadOn(ship, strong);
  const off = drawing(ship.brace, from);
  const how = ship.torn ? 'It is split. Somebody has to sew it up from the nest'
    : load > 1 ? 'Too much for this wind. It will split'
      : ship.sail < 0.03 ? 'It is all taken in'
        : off < 0.75 ? 'It is flapping. Swing it' : load > 0.8 ? 'It is straining' : 'It is drawing well';
  return [key('W', 'set more'), key('S', 'take it in'), key('A', '') + key('D', 'swing it'), key('E', 'let go'), `Sail ${Math.round(ship.sail * 20) * 5}%. ${how}.`].join(' &ensp; ');
}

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
  advise(me: Player | null, sub: Sub | null, news: string, now: number): void {
    // Whoever has just taken hold of something needs its keys more than advice.
    const post = me && !me.dead ? me.post : -1;
    if (post !== this.post) [this.post, this.keysUntil] = [post, post >= 0 ? now + 7000 : 0];
    // The sail wants watching the whole time, and the state of it is the news.
    if (sub?.ship && post >= 0 && vesselOf(sub).posts[post]?.kind === 'sails') {
      const words = sailing(sub.ship);
      if (words !== this.helpFor) this.help.innerHTML = this.helpFor = words;
      this.help.hidden = false;
      return;
    }
    if (now < this.keysUntil) news = '';
    const what = news ? `news ${news}` : !me ? '' : me.out ? (me.armed ? 'hunt' : 'out') : me.lock ? (me.lock > 0 ? 'pot' : 'drain') : me.post >= 0 ? (sub && vesselOf(sub).posts[me.post]?.kind) ?? '' : me.ladder >= 0 ? 'ladder' : sub?.ship && sub.loose.some((l) => l.by === me.id && l.kind === 'bucket') ? 'bucket' : me.suit >= 0 ? (sub?.ship ? 'rail' : 'suit') : '';
    if (what !== this.helpFor) {
      this.helpFor = what;
      this.helpUntil = news ? Infinity : now + 12_000;
      if (news) this.help.textContent = news;
      else this.help.innerHTML = HELP[what] ?? '';
    }
    this.help.hidden = !what || now > this.helpUntil;
  }

  /** `taken` is what other goblins are using: posts, suits, and the pot. */
  show(target: Target | null, sub: Sub | null, me: Player | null, taken: { posts: Set<number>; suits: Set<number>; pot: boolean; armed: Set<number> }, overboard = false): void {
    const work = me?.work ?? 0;
    let words = '';
    let use = true;
    let done = 0;
    const kinds = LOOT[sub?.trip.mission ?? 'dive'];
    const ship = sub?.ship;
    if (target?.kind === 'leak') {
      words = 'Hammer';
      done = sub?.leaks.find((l) => l.id === target.id)?.fixed ?? 0;
    } else if (target?.kind === 'hatch') {
      words = sub?.open[target.index] ? 'Shut hatch' : 'Open hatch';
      done = work;
    } else if (target?.kind === 'cover') {
      const { hatches } = vesselOf(sub!);
      words = sub!.open[hatches.length + target.index] ? 'Cover the hole' : 'Take the cover off';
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
    else if (target?.kind === 'put') {
      const item = sub!.loose[target.index]!;
      words = item.kind !== 'bucket' || !sub!.ship ? 'Put it down. Click to throw it' : item.full ? 'Click to throw the water. Over the rail is best' : 'Put it down. Click in water to fill it';
      use = !(sub!.ship && item.full);
    } else if (target?.kind === 'pass') words = `Hand over the ${NAMES[sub!.loose.find((l) => l.by === me?.id)?.kind ?? 'bucket']}`;
    else if (target?.kind === 'hold') words = 'Hold on';
    else if (target?.kind === 'sew') {
      words = 'Hold to sew up the sail';
      done = 1 - (sub!.ship?.torn ?? 0);
    } else if (target?.kind === 'line') {
      const { to = 0, part = 0 } = sub!.ship?.lines[target.index] ?? {};
      words = to ? (part < 1 ? 'Throwing the rope' : 'Hold to haul them in') : overboard ? 'Hold to throw them the rope' : 'A rope, for when somebody goes overboard';
      use = !!to || overboard;
    }
    else if (target?.kind === 'post') {
      if (!taken.posts.has(target.index)) words = { helm: 'Take the wheel', sonar: 'Work the sonar', ballast: 'Work the ballast', wheel: 'Take the wheel', sails: 'Work the sail' }[vesselOf(sub!).posts[target.index]!.kind];
    } else if (target?.kind === 'suit') {
      if (!taken.suits.has(target.index)) {
        const air = Math.round((sub?.suits[target.index] ?? 0) * 100);
        words = me && me.suit >= 0 ? 'Take off the suit' : air < 5 ? 'Put on the suit. Its tank is empty' : `Put on the suit, ${air}% air`;
      }
      done = work;
    } else if (target?.kind === 'pot') {
      const why = ship ? '' : taken.pot ? 'Someone is in the pot' : !me || me.suit < 0 ? 'You need a suit to go out' : !me.out && sub && !canLeave(sub.craft) ? 'Rock is blocking the hatch' : '';
      words = why || (ship ? (me?.out ? 'Hold to climb aboard' : ship.anchor.is === 'down' ? 'Go over the side' : 'Go over the side. The anchor is not down') : me?.out ? 'Climb back in' : 'Go outside');
      if (ship && me?.out) done = work;
      use = !why;
    } else if (target?.kind === 'winch') {
      const { rope } = sub!.trip;
      const out = Math.ceil(rope.long);
      use = !rope.by && (rope.piece >= 0 || rope.long > TUNING.salvage.hangs);
      words = rope.piece >= 0 ? `Hold to wind in the ${kinds[rope.piece]!.name}, ${out} metres out`
        : rope.by ? `A diver has the end of the rope, ${out} metres out`
          : use ? `Hold to wind the empty rope back in, ${out} metres out` : `Winch. Its rope hangs ${ship ? 'over the side' : 'under the sub'}. A diver has to tie it to something`;
    } else if (target?.kind === 'dump') {
      const { stowed } = sub!.trip;
      const kept = Math.ceil(stowed.length * TUNING.salvage.keep);
      words = sub!.craft.blown ? '' : stowed.length > 1 ? `Hold to dump ${stowed.length - kept} of ${stowed.length} pieces and shoot to the surface` : 'Hold to blow every tank and shoot to the surface';
      done = work;
    } else if (target?.kind === 'piece') {
      const kind = kinds[target.index]!;
      words = `${sub!.trip.pieces[target.index]!.by.length ? 'Help with' : 'Take'} the ${kind.name}, ${kind.worth} brass`;
    } else if (target?.kind === 'stow') words = `${ship ? 'Hand' : 'Send'} up the ${kinds[target.index]!.name}`;
    else if (target?.kind === 'tie') words = `Tie the rope to the ${kinds[target.index]!.name}`;
    else if (target?.kind === 'rope') words = 'Take the end of the rope';
    else if (target?.kind === 'slack') words = 'Swim to some treasure to tie it on, or let go of the rope';
    else if (target?.kind === 'octopus') {
      const hurt = sub!.octopuses.find((o) => o.id === target.id)?.hurt ?? 0;
      use = !!me?.armed;
      words = use ? `Stab the octopus, ${TUNING.octopus.stabs - hurt} more` : 'You need a harpoon. They are on the wall of the diving lock';
      done = hurt / TUNING.octopus.stabs;
    } else if (target?.kind === 'harpoon') {
      use = !!me?.armed || TUNING.harpoon.count - [...taken.armed].length > 0;
      words = me?.armed ? 'Put the harpoon back' : use ? 'Take a harpoon' : 'Both harpoons are taken';
    }
    else if (target?.kind === 'drop') {
      const why = me?.load !== 3 ? '' : 'Too heavy alone. Get another diver, or bring the rope from ' + (ship ? 'the ship\'s side. ' : 'under the sub. ');
      words = `${why}Let go`;
    } else if (target?.kind === 'note') {
      const { job, mission } = sub!.trip;
      use = job !== target.index || mission !== target.mission;
      words = use ? `Take the job: ${(target.mission === 'race' ? RACES : JOBS)[target.index]!.title}` : 'This is the job you took';
    } else if (target?.kind === 'plank') {
      use = sub!.trip.job >= 0 && sub!.trip.mission === target.mission;
      words = use ? 'Go aboard' : 'Take a job from the board first';
    } else if (target?.kind === 'anchor') {
      const { is } = ship!.anchor;
      const deep = !canAnchor(ship!);
      words = is === 'down' ? 'Hold to heave in the anchor. Hold F to cut it loose' : deep ? 'Windlass. It is too deep to anchor here' : 'Hold to drop the anchor';
      use = is === 'down' || !deep;
      done = is === 'down' && !work ? 1 - Math.min(1, ship!.anchor.cable / TUNING.anchor.scope) : work;
    } else if (target?.kind === 'bell') {
      words = 'Hold to ring the bell, give up the race and go home';
      done = work;
    } else if (target?.kind === 'pump') words = pumping(sub!, sub!.pumps[target.index]!);
    if (words !== this.said) {
      this.said = words;
      this.key.hidden = !use;
      this.box.hidden = !words;
      this.words.textContent = words;
    }
    if (words) this.bar.style.width = `${Math.round(done * 100)}%`;
  }
}
