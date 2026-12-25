import * as THREE from 'three/webgpu';
import type { SubLevel } from '../../sim/level.ts';

/** How far each kind of lever on the power board falls forward when it is open, in radians from upright. */
export const FALLS = { main: 2.15, knife: 1.75 };
export const LONG = { main: 0.4, knife: 0.24 };
/** How far the levers' hinges stand out from the wall's face, and how far under the simulation's places for them. */
export const PROUD = 0.09;
export const UNDER = { main: 0.16, knife: 0.1 };

/** Where the grip of the main lever is, `up` being 1 when it is shut. It faces aft. */
export function mainGrip({ board }: SubLevel, up: number): THREE.Vector3 {
  const a = (1 - up) * FALLS.main;
  const { x, y, z } = board.main;
  return new THREE.Vector3(x - PROUD - Math.sin(a) * LONG.main, y - UNDER.main + Math.cos(a) * LONG.main, z);
}

/** Seconds between blows with a sack, and where in each it lands. */
export const BEATS = { every: 0.62, lands: 0.62 };
/** How far through a blow a goblin is, each to its own time. */
export const beating = (time: number, id: number) => (((time + id * 7.31) / BEATS.every) % 1 + 1) % 1;
