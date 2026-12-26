import { TUNING } from '../tuning.ts';
import { type Body, eyeHeight } from './movement.ts';

const A = TUNING.air;

export type Cause = 'drowned' | 'choked' | 'smoked' | 'taken' | 'eaten' | 'torn' | 'plucked' | 'swept' | 'sunk' | 'left' | 'fell' | 'crashed';

/** Is there water over this goblin's nose? */
export const headUnder = (body: Body, water: number) => water > body.y + (body.down > 0 ? 0.3 : eyeHeight(body.crouched));

/** A goblin's breath, 0 to 1, after some seconds in water, in a sub whose tank is empty, or in smoke. */
export function breathe(breath: number, under: boolean, tank: number, seconds: number, smoky = false): number {
  let change = under ? -1 / A.drownSeconds : 0;
  if (tank <= 0) change -= 1 / A.chokeSeconds;
  if (smoky && !under) change -= 1 / TUNING.fire.chokeSeconds;
  return Math.min(1, Math.max(0, breath + (change || 1 / A.recoverSeconds) * seconds));
}

/** How much of the tank the crew breathes in some seconds. A full crew at rest empties it in `minutes`. */
export function used(living: number, working: number, crew: number, seconds: number): number {
  return ((living + working * (A.work - 1)) / Math.max(crew, 1)) * (seconds / (A.minutes * 60));
}
