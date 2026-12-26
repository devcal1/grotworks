/**
 * What the city does about her: searchlights that try to hold her, and clockwork guns that burst where she would be if she flew
 * straight on. Both go by the same guess at where she is, which a turn or a dive leaves behind. It gets better at it with each pass.
 */
import { TUNING } from '../tuning.ts';
import type { Way } from './flight.ts';
import { STEP } from './movement.ts';

const F = TUNING.raid.flak;

/** Where one bursts, and when. */
export interface Shell { id: number; at: number; x: number; y: number; z: number }
export interface Defence {
  /** How many times she has come over. */
  passes: number;
  /** How well the lights have hold of her, 0 to 1, and where they point, or null while nobody is looking. */
  lit: number;
  guess: { x: number; y: number; z: number } | null;
  shells: Shell[];
}
export const asleep = (): Defence => ({ passes: 0, lit: 0, guess: null, shells: [] });

export class Flak {
  readonly is: Defence;
  private readonly random: () => number;
  private readonly going = { x: 0, y: 0, z: 0 };
  private next = 0;
  private ids = 0;
  private away = true;

  constructor(is: Defence, random: () => number) {
    this.is = is;
    this.random = random;
  }
  reset(): void {
    Object.assign(this.is, asleep());
    this.next = this.ids = 0;
    this.away = true;
  }

  private spread(): number {
    return (this.random() + this.random() + this.random() - 1.5) * 2;
  }

  /** One step. `eager` is how fast everything goes wrong, for the size of the crew. Returns those that have just burst, with how near they were. */
  step(way: Way, clock: number, eager: number): { shell: Shell; far: number }[] {
    const { is, going } = this;
    const off = Math.hypot(way.x, way.z);
    const burst = is.shells.filter((s) => s.at <= clock && s.at > clock - STEP).map((shell) => ({ shell, far: Math.hypot(shell.x - way.x, shell.y - way.y, shell.z - way.z) }));
    is.shells = is.shells.filter((s) => s.at > clock - F.lingers);
    if (off > F.leaves) this.away = true;
    if (off > F.range || way.phase !== 'flies') {
      is.guess = null;
      is.lit = Math.max(0, is.lit - STEP);
      return burst;
    }
    const v = { x: Math.cos(way.heading) * way.speed, y: way.climb, z: Math.sin(way.heading) * way.speed };
    if (this.away) {
      this.away = false;
      is.passes++;
      this.next = F.wakes;
    }
    if (!is.guess) {
      is.guess = { x: way.x + this.spread() * 260, y: way.y, z: way.z + this.spread() * 260 };
      Object.assign(going, v);
    }
    const [learns, closes] = [1 - Math.exp(-STEP / F.learns), 1 - Math.exp(-STEP / F.closes)];
    for (const k of ['x', 'y', 'z'] as const) {
      going[k] += (v[k] - going[k]) * learns;
      is.guess[k] += going[k] * STEP + (way[k] - is.guess[k]) * closes;
    }
    const wide = Math.hypot(is.guess.x - way.x, is.guess.y - way.y, is.guess.z - way.z);
    is.lit = Math.max(0, Math.min(1, is.lit + (wide < F.beam ? STEP / 2 : -STEP)));
    this.next -= STEP * eager;
    if (this.next > 0) return burst;
    const pass = Math.min(is.passes, F.every.length) - 1;
    this.next = F.every[pass]! * (0.7 + this.random() * 0.6);
    // The lower she is, the better they shoot.
    const miss = (F.miss[0]! + (F.miss[1]! - F.miss[0]!) * is.lit) * Math.max(0.4, Math.min(1.3, way.y / TUNING.raid.height));
    const put = (k: 'x' | 'y' | 'z') => Math.round(is.guess![k] + going[k] * F.flies + this.spread() * miss);
    is.shells.push({ id: ++this.ids, at: Math.round((clock + F.flies) * 100) / 100, x: put('x'), y: put('y'), z: put('z') });
    return burst;
  }
}
