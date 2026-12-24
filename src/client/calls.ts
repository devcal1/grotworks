import { GATES, MARKS } from '../sim/course.ts';
import { LOOT, worthOf } from '../sim/salvage.ts';
import type { Sub } from '../sim/world.ts';

const STAYS = 4500;

/** What the whole crew hears of the race as it happens, however often they have raced: marks passed, sails lost, rocks found, salvage got aboard. */
export class Calls {
  private was: { dive: number; passed: number; torn: boolean; jolt: number; anchor: string; stowed: number } | null = null;
  private words = '';
  private until = 0;

  /** `swimming`: is any diver out in the sea? */
  say({ ship, dive, trip }: Sub, now: number, swimming = false): string {
    if (!ship || trip.phase === 'dock') {
      this.was = null;
      this.words = '';
      return '';
    }
    const is = { dive, passed: ship.passed, torn: ship.torn > 0, jolt: ship.jolt.id, anchor: ship.anchor.is as string, stowed: trip.stowed.length };
    const { was } = this;
    this.was = is;
    if (was && was.dive === dive) {
      const news = is.jolt !== was.jolt ? 'Rock! Look below for leaks.'
        : is.torn && !was.torn ? 'The sail has split! Somebody has to climb to the nest and sew it up.'
          : is.anchor !== was.anchor ? { down: 'The anchor is down.', home: `The anchor is up!${swimming ? ' But somebody is still in the water!' : ''}`, gone: `The cable is cut!${swimming ? ' But somebody is still in the water!' : ''}` }[is.anchor]!
          : is.stowed > was.stowed ? `Got the ${LOOT.race[trip.stowed.at(-1)!]!.name}! ${worthOf(trip.stowed, LOOT.race)} brass aboard.`
          : !is.torn && was.torn ? 'The sail is mended.'
            : is.passed > was.passed ? marked(is.passed) : '';
      if (news) [this.words, this.until] = [news, now + STAYS];
    }
    return now < this.until ? this.words : '';
  }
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
