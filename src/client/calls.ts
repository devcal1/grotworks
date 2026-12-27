import { scoreOf } from './score.ts';
import { GATES, MARKS } from '../sim/course.ts';
import { progress } from '../sim/pilot.ts';
import { LOOT, worthOf } from '../sim/salvage.ts';
import { bangsOf, SPECIAL } from '../sim/bombs.ts';
import { LANDMARKS } from '../sim/city.ts';
import type { Plane } from '../sim/raid.ts';
import type { Ship } from '../sim/race.ts';
import type { LooseKind } from '../sim/level.ts';
import type { Sub } from '../sim/world.ts';
import { TUNING } from '../tuning.ts';

const STAYS = 4500;
const FALLEN: Record<(typeof LANDMARKS)[number]['key'], string> = {
  fireworks: 'The fireworks factory is going up, and up!', gasworks: 'There goes the gasworks, one tank at a time!', cheese: 'The cheese vaults! It is raining toast.',
  statue: 'The Duke has lost his head!', clock: 'The clock tower is coming down, right on time!', guildhall: 'The Guildhall is gone! So are the rules.',
};
const SILLY: Partial<Record<LooseKind, string>> = {
  duck: 'We have hit the gnomes with a duck. They are speechless.', boot: 'We have hit the gnomes with a boot. They are holding it up and pointing at it.', fish: 'We have hit the gnomes with a fish. Their deck was clean this morning.',
  skull: 'We have hit the gnomes with a skull. They have stopped to give it a funeral.', bottle: 'We have hit the gnomes with a bottle. Somebody is sweeping it up.',
};

/** What the whole crew hears of the race as it happens, however often they have raced: marks passed, sails lost, rocks found, salvage got aboard. */
export class Calls {
  private was: { dive: number; passed: number; torn: boolean; jolt: number; anchor: string; stowed: number; doing: string; ahead: boolean; tow: boolean; port: boolean; bangs: number; cross: boolean } | null = null;
  /** Shots whose end has been told. */
  private told = 0;
  private words = '';
  private until = 0;

  /** Are we in front? It takes some metres to change its mind, so that two ships side by side are not news. */
  private ahead(ship: Ship): boolean {
    const by = ship.gnomes ? progress(ship) - progress(ship.gnomes) : 0;
    return Math.abs(by) < 18 ? this.was?.ahead ?? true : by > 0;
  }

  /** What our guns have done, and what the gnomes are about to do with theirs. */
  private guns(ship: Ship, was: { tow: boolean; port: boolean; bangs: number; cross: boolean }, is: { tow: boolean; port: boolean; bangs: number; cross: boolean }): string {
    if (is.port && !was.port) return 'The gnomes have opened a gun port! Turn away, or duck.';
    if (is.cross && !was.cross) return 'Now the gnomes are cross. They have bolt throwers too! Crouch when they shoot.';
    if (is.tow !== was.tow) return is.tow ? 'Got them! Wind in the rope at the harpoon gun, before they chop through it.' : 'The harpoon\'s rope is gone.';
    if (is.bangs > was.bangs && !ship.shots.some((s) => s.by === 'us' && s.kind !== 'harpoon' && s.kind !== 'bolt' && ship.clock - s.at < 1)) return 'A gun went off early! Swab them out before loading.';
    const down = ship.shots.find((s) => s.id > this.told && s.by === 'us' && s.end && s.kind !== 'bolt');
    if (!down) return '';
    this.told = down.id;
    const { what, x, z } = down.end!;
    if (what === 'hull' || what === 'sail') return down.kind === 'ball' ? (what === 'hull' ? 'A hit! The gnomes are holed.' : 'We have split their sail!') : down.kind === 'harpoon' ? '' : SILLY[down.kind as LooseKind] ?? 'That hit them. They do not know what to say.';
    const near = ship.gnomes ? Math.hypot(x - ship.gnomes.x, z - ship.gnomes.z) : Infinity;
    return what === 'rock' ? 'We have hit a rock. It has not noticed.' : near < TUNING.guns.insults ? 'Missed, but near enough to annoy them.' : 'Missed.';
  }

  private over: { dive: number; downs: number; told: number; lit: boolean; jams: number; passes: number; clock: number; foes: number; aboard: number; hidden: boolean; ship: string; bags: number; ports: boolean; marked: number } | null = null;
  /** The same of the bombing raid: what has come down, what missed, and what the city is doing about it. */
  private raid(plane: Plane, dive: number, now: number): string {
    const { over: was } = this;
    const landed = (d: Plane['drops'][number]) => (d.dud ? d.at + 18.5 : bangsOf(d).at(-1)!.at + 0.6);
    const down = plane.drops.filter((d) => plane.clock > landed(d));
    const is = { dive, downs: plane.downs.length, told: down.length, lit: plane.lit > (was?.lit ? 0.15 : 0.75), jams: plane.racks.filter((r) => r.jam).length, passes: plane.passes, clock: plane.clock, foes: Math.max(was?.dive === dive ? was.foes : 0, ...plane.foes.map((f) => f.id)), aboard: plane.stowaways.length, hidden: plane.hidden >= 1, ship: plane.decorum?.mood ?? '', bags: plane.decorum?.bags.filter((h) => h >= 1).length ?? 0, ports: (plane.decorum?.ports ?? 0) > 0, marked: plane.drops.filter((d) => plane.clock > scoreOf(d, plane.downs).at + 1).length };
    this.over = is;
    if (!was || was.dive !== dive || is.clock < was.clock) [this.words, this.until] = ['', 0];
    else {
      const mark = LANDMARKS[plane.downs.at(-1)?.mark ?? 0]!;
      const last = down.at(-1);
      const news = is.downs > was.downs ? `${FALLEN[mark.key]} ${mark.pays} brass!`
        : is.jams > was.jams ? 'It has caught on its hook! Somebody in the bay has to kick it loose.'
          : is.told > was.told && last ? (last.dud ? 'The Special has not gone off. Nobody set its fuse. The city is very relieved.' : plane.downs.some((d) => Math.abs(d.at - bangsOf(last)[0]!.at) < 5) ? '' : last.kind === SPECIAL ? 'The Special has missed! There is a new lake.' : last.kind === 1 ? 'The chickens are loose. Nothing that pays has come down.' : 'Missed. Somebody will want a new roof.')
            : airship(was, is) ? airship(was, is)
            : is.lit && !was.lit ? 'The searchlights have us! Turn!'
              : is.aboard > was.aboard ? 'Gnomes aboard! They are in the tail. Pick them up and throw them out.'
                : is.foes > was.foes ? coming(plane, was.foes)
                  : is.hidden && !was.hidden && plane.foes.length ? 'They have lost us in the cloud.'
                    : is.passes > was.passes && is.passes > 1 ? 'Here we go again. They are ready for us this time.' : '';
      if (news) [this.words, this.until] = [news, now + STAYS];
      // And then the people on the hills hold up their cards, which is said after whatever else there was to say.
      const judged = is.marked > was.marked ? plane.drops[is.marked - 1] : undefined;
      if (judged) {
        const { marks } = scoreOf(judged, plane.downs);
        const said = marks.every((m) => !m) ? 'The people on the hills give it nothing at all.' : `The people on the hills give it ${marks.slice(0, -1).join(', ')} and ${marks.at(-1)}.`;
        [this.words, this.until] = [now < this.until && this.words ? `${this.words} ${said}` : said, now + STAYS];
      }
    }
    return now < this.until ? this.words : '';
  }

  /** `swimming`: is any diver out in the sea? */
  say({ ship, plane, dive, trip }: Sub, now: number, swimming = false): string {
    if (plane && trip.phase !== 'dock') return this.raid(plane, dive, now);
    this.over = null;
    if (!ship || trip.phase === 'dock') {
      this.was = null;
      this.told = 0;
      this.words = '';
      return '';
    }
    const is = { dive, passed: ship.passed, torn: ship.torn > 0, jolt: ship.jolt.id, anchor: ship.anchor.is as string, stowed: trip.stowed.length, doing: ship.gnomes?.doing ?? '', ahead: this.ahead(ship), tow: !!ship.tow, port: !!ship.gnomes?.gun, bangs: ship.guns.reduce((n, g) => n + g.bangs, 0), cross: !!ship.gnomes?.cross };
    const { was } = this;
    this.was = is;
    if (was && was.dive === dive) {
      const fired = this.guns(ship, was, is);
      const news = is.jolt !== was.jolt && ship.jolt.by === 'shot' ? 'The gnomes have hit us! Look below for leaks.'
        : is.jolt !== was.jolt && ship.jolt.by !== 'cable' ? (ship.jolt.by === 'gnomes' ? 'We have hit the gnomes! Look below for leaks.' : 'Rock! Look below for leaks.')
        : is.torn && !was.torn ? 'The sail has split! Somebody has to climb to the nest and sew it up.'
          : fired ? fired
          : is.anchor !== was.anchor ? { down: 'The anchor is down.', home: `The anchor is up!${swimming ? ' But somebody is still in the water!' : ''}`, gone: `The cable is cut!${swimming ? ' But somebody is still in the water!' : ''}` }[is.anchor]!
          : is.stowed > was.stowed ? `Got the ${LOOT.race[trip.stowed.at(-1)!]!.name}! ${worthOf(trip.stowed, LOOT.race)} brass aboard.`
          : !is.torn && was.torn ? 'The sail is mended.'
            : is.passed > was.passed ? marked(is.passed) : rivals(was, is);
      if (news) [this.words, this.until] = [news, now + STAYS];
    }
    return now < this.until ? this.words : '';
  }
}

/** What the airship is up to, and what we have done to it. */
function airship(was: { ship: string; bags: number; ports: boolean }, is: { ship: string; bags: number; ports: boolean }): string {
  if (is.ship === 'sinks' && was.ship !== 'sinks') return `The Decorum is going down! They are leaving in order of height. ${TUNING.raid.decorum.pays} brass!`;
  if (is.ship === 'comes' && !was.ship) return 'The Decorum! It has been waiting for us. To the turrets!';
  if (is.ports && !was.ports) return 'It is opening its gun ports! Turn!';
  if (is.bags > was.bags && was.ship) return is.bags === 1 ? 'A gas bag has burst! Two more.' : 'Another bag has burst! One more.';
  if (is.ship === 'seeks' && was.ship !== 'seeks') return 'It has lost us in the cloud. It will be back.';
  if (is.ship === 'comes' && was.ship === 'seeks') return 'The Decorum has found us again!';
  return is.ship === 'goes' && was.ship !== 'goes' ? 'The Decorum is turning back. It is nearly time for tea.' : '';
}

const ABOUT = { copter: ['A pedal-copter', 'pedal-copters'], goose: ['A rocket goose', 'rocket geese'], balloon: ['A balloon', 'balloons'] } as const;
/** What has just set out after us, and from where. `last` is the newest of those before. */
function coming(plane: Plane, last: number): string {
  const fresh = plane.foes.filter((f) => f.id > last && f.mood === 'comes');
  const kinds = [...new Set(fresh.map((f) => f.kind))];
  if (!kinds.length) return '';
  const what = kinds.map((k, i) => {
    const many = fresh.filter((f) => f.kind === k).length;
    const name = many > 1 ? `${['Two', 'Three', 'Four'][many - 2]} ${ABOUT[k][1]}` : ABOUT[k][0];
    return i ? name[0]!.toLowerCase() + name.slice(1) : name;
  }).join(' and ');
  const f = fresh[0]!;
  const from = f.kind === 'balloon' ? 'from below' : Math.abs(Math.atan2(f.z, -f.x)) < 0.5 ? 'from astern' : f.z > 0 ? 'to starboard' : 'to port';
  return `${what}, ${from}! To the turrets!`;
}

/** What to say of the gnomes, when there is nothing nearer home to say. */
function rivals(was: { doing: string; ahead: boolean }, is: { doing: string; ahead: boolean }): string {
  if (is.doing !== was.doing) {
    if (is.doing === 'home') return 'The gnomes are home, and have the purse. What we have aboard is still ours.';
    if (was.doing === 'waiting') return 'The gnomes are off!';
    if (is.doing === 'diving') return 'The gnomes have dropped anchor at the wreck.';
    if (is.doing === 'heaving') return 'The gnomes are heaving in their anchor. They are leaving!';
  }
  return is.ahead === was.ahead ? '' : is.ahead ? 'We are ahead of the gnomes!' : 'The gnomes have got ahead of us!';
}

/** What to say of the mark just passed, and of what comes next. */
export function marked(passed: number): string {
  const [done, next] = [MARKS[passed - 1], MARKS[passed]];
  if (next === undefined) return '';
  if (passed === 1) return 'Over the line! The gates are pairs of lantern buoys. Go between them.';
  if (done === -1) return 'Round the light! Now home, through the same gates.';
  const left = passed <= GATES.length ? GATES.length - passed : MARKS.length - passed - 1;
  const what = next === -1 ? 'Now round the great light.' : next === 0 ? 'Now home, over the line we started from!' : `${left} more ${passed <= GATES.length ? 'before the light' : 'before the line'}.`;
  return `Through the gate! ${what}`;
}
