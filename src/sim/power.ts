/** The sub's current: a dynamo that makes too little of it, jars that keep some, and four circuits that want more. */
import { TUNING } from '../tuning.ts';
import { powerOf, type Craft } from './craft.ts';
import type { Leak } from './damage.ts';
import { outOf } from './hull.ts';
import { SUB } from './level.ts';
import { STEP } from './movement.ts';

const P = TUNING.power;

/** In the order of their switches, and of the boxes in level.ts. */
export const CIRCUITS = ['lamps', 'sonar', 'scrubber', 'pump'] as const;
export type Circuit = (typeof CIRCUITS)[number];
export const [LAMPS, SONAR, SCRUBBER, PUMP] = [0, 1, 2, 3] as const;

/** What a circuit runs through, out in one of the rooms. */
export interface Junction {
  /** Burnt out until somebody mends it, and how far along that is, 0 to 1. */
  broken: boolean;
  fixed: number;
  /** Has it a new coil in it, waiting to be wired up? */
  wired: boolean;
  /** How near a live one is to shorting, 0 to 1. It crackles all the while. */
  damp: number;
  /** Worn through, and crackling by itself until it is switched off. */
  frayed: boolean;
  /** Seconds of sparks still to come. */
  sparks: number;
}

/** Plain data, sent to browsers as it is. */
export interface Grid {
  /** Is the main lever up? It falls by itself when it has to. */
  main: boolean;
  /** Where each switch stands. */
  on: boolean[];
  /** What is left in the jars, 0 to 1. */
  charge: number;
  /** What the dynamo makes, and what the circuits take. */
  made: number;
  drawn: number;
  boxes: Junction[];
  /** What something outside is helping itself to. It is in `drawn` too. */
  leech: number;
  /** Counts up each time the main falls. */
  trips: number;
  /** Counts up each time the jars are let go through the hull. */
  pulses: number;
}

export const freshGrid = (): Grid => ({
  main: true, on: [true, true, true, false], charge: 1, made: 0, drawn: 0, leech: 0, trips: 0, pulses: 0,
  boxes: CIRCUITS.map(() => ({ broken: false, fixed: 0, wired: false, damp: 0, frayed: false, sparks: 0 })),
});

/** Is this circuit doing its work? */
export const live = (g: Grid, circuit: number) => g.main && g.on[circuit]! && !g.boxes[circuit]!.broken;

/** The harder the engine pulls, the less it leaves for the dynamo. */
export const madeBy = (c: Pick<Craft, 'fire' | 'running' | 'throttle'>) => powerOf(c) * (P.idle - P.pull * Math.abs(c.throttle));

function trip(g: Grid): void {
  g.main = false;
  g.trips++;
}

/** One step of making, using and keeping current. `leech` is what is stolen while the main is up. */
export function stepPower(g: Grid, craft: Pick<Craft, 'fire' | 'running' | 'throttle'>, leech = 0): void {
  g.made = madeBy(craft);
  g.leech = g.main ? leech : 0;
  g.drawn = P.loads.reduce((sum, load, i) => sum + (live(g, i) ? load : 0), g.leech);
  g.charge = Math.max(0, Math.min(1, g.charge + ((g.made - g.drawn) * STEP) / P.jars));
  if (g.charge <= 0 && g.drawn > g.made) trip(g);
}

/** Is there enough in the jars to let go through the hull? */
export const canPulse = (g: Pick<Grid, 'main' | 'charge'>) => g.main && g.charge >= TUNING.pulse.takes;

/** All at once, and the main with it. */
export function discharge(g: Grid): void {
  g.charge = Math.max(0, g.charge - TUNING.pulse.takes);
  g.pulses++;
  trip(g);
}

/** What might get into the boxes: water in each room, spray, and whatever else is wrong nearby. */
export interface Trouble {
  /** How high water stands at a place. */
  waterAt(x: number, y: number, z: number): number;
  leaks: Leak[];
  fires: { x: number; y: number; z: number; size: number }[];
}

/** Is water standing in this box? */
export const drowned = (circuit: number, water: number) => water > SUB.junctions[circuit]!.y - P.hangs;

/** Which circuits shorted this step. The first of them brings down the main, which saves the rest. */
export function stepBoxes(g: Grid, { waterAt, leaks, fires }: Trouble): number[] {
  const shorted: number[] = [];
  for (const [i, box] of g.boxes.entries()) {
    const at = SUB.junctions[i]!;
    box.sparks = Math.max(0, box.sparks - STEP);
    const sprayed = leaks.some((l) => {
      if (l.room !== at.room || l.size * (1 - l.fixed) < P.sprayAt) return false;
      const n = outOf(l);
      const [dx, dz] = [at.x - l.x, at.z - l.z];
      const far = Math.hypot(dx, at.y - l.y, dz);
      return far < P.sprayReach && dx * n.x + dz * n.z > 0;
    });
    const scorched = fires.some((f) => f.size > 0.6 && Math.hypot(f.x - at.x, f.y - at.y, f.z - at.z) < P.scorch);
    if (!live(g, i)) box.frayed = false;
    const wet = live(g, i) && (drowned(i, waterAt(at.x, at.y, at.z)) || sprayed || scorched);
    box.damp = Math.max(0, Math.min(1, box.damp + (wet ? STEP / P.warning : box.frayed ? STEP / P.fraying : -STEP / P.dries)));
    if (!(wet || box.frayed) || box.damp < 1) continue;
    short(g, i);
    shorted.push(i);
  }
  return shorted;
}

export function short(g: Grid, circuit: number): void {
  Object.assign(g.boxes[circuit]!, { broken: true, fixed: 0, wired: false, damp: 0, frayed: false, sparks: P.sparks } satisfies Junction);
  g.charge *= 1 - P.spills;
  trip(g);
}

/** Work at a burnt-out box with a new coil in it for some seconds. True once it is mended. */
export function mend(box: Junction, seconds: number): boolean {
  box.fixed += seconds / P.mendSeconds;
  if (box.fixed < 1) return false;
  Object.assign(box, { broken: false, fixed: 0, wired: false, damp: 0 });
  return true;
}
