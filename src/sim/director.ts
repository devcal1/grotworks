/** Spaces trouble out, so that a dive tightens and lets go instead of grinding on evenly. */
import { TUNING } from '../tuning.ts';
import type { Leak } from './damage.ts';
import type { Temper } from './hunter.ts';
import { STEP } from './movement.ts';

const D = TUNING.director;

export class Director {
  /** How much the crew has on its hands: 0 idle, 1 desperate. Quick to rise, slow to settle. */
  tension = 0;
  /** Seconds before the hunter may come (again), and seconds since anything was wrong. */
  private rest: number = D.firstVisit;
  private calm = 0;
  private mood: Temper = 'away';

  step(leaks: Leak[], tonnes: number, mood: Temper, random: () => number, eager = 1, heat = 0): void {
    const now = Math.min(1, leaks.reduce((sum, l) => sum + D.perLeak * (0.3 + l.size), 0) + tonnes * D.perTonne + heat * D.perFire + D.hunter[mood]);
    this.tension += (now - this.tension) * (1 - Math.exp(-STEP / (now > this.tension ? D.tighten : D.settle)));
    this.calm = now < 0.05 ? this.calm + STEP : 0;
    if (mood === 'away') {
      const [least, most] = D.betweenVisits as [number, number];
      if (this.mood !== 'away') this.rest = least + random() * (most - least);
      this.rest -= STEP * eager;
    }
    this.mood = mood;
  }

  /** How fast the next leak comes: slower while the crew is stretched, faster once it is bored. */
  get pace(): number {
    return this.calm > D.boredAfter ? D.boredPace : 1 - (1 - D.stretchedPace) * this.tension;
  }

  /** May the hunter come? One leak at the same time is a decision; three would only be cruel. */
  get welcome(): boolean {
    return this.rest <= 0 && this.tension < D.tooMuch;
  }
}
