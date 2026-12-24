/** What happens to any ship on the course, ours or the gnomes': rocks, a cable, and each other. */
import { ROCKS } from './course.ts';
import { HAWSE, type Sailing } from './ship.ts';
import { STEP } from './movement.ts';
import { type Rig, windAt, windFrom } from './sails.ts';
import { TUNING } from '../tuning.ts';

const A = TUNING.anchor;
const C = TUNING.course;
export type Sailer = Sailing & Rig;
export interface Cable { x: number; z: number; cable: number }
interface Flat { x: number; z: number }

/** Circles along her that touch things: how far forward, and how wide. */
const KEELS = [[-8.6, 2.6], [-4.5, 3.5], [0, 3.9], [4.5, 3.6], [8.2, 2.3], [10.6, 0.9]] as const;
const turned = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** Keep her off the rocks. `strike` hears of every hard knock: how hard, and where on her, along and across. */
export function fend(is: Sailer, strike: (hard: number, along: number, across: number) => void, size = 1): void {
  for (const rock of ROCKS) {
    if (Math.hypot(rock.x - is.x, rock.z - is.z) > rock.r + 16) continue;
    const [cos, sin] = [Math.cos(is.heading), Math.sin(is.heading)];
    for (const [forward, broad] of KEELS) {
      const [along, wide] = [forward * size, broad * size];
      const [dx, dz] = [is.x + cos * along - rock.x, is.z + sin * along - rock.z];
      const far = Math.hypot(dx, dz);
      const deep = rock.r + wide - far;
      if (deep <= 0) continue;
      const n = { x: dx / Math.max(far, 1e-6), z: dz / Math.max(far, 1e-6) };
      is.x += n.x * deep;
      is.z += n.z * deep;
      // Her bow swings off it, so that nobody is ever stuck for good.
      is.turning += Math.sign(along * (cos * n.z - sin * n.x)) * 0.5 * STEP;
      const into = -(cos * n.x + sin * n.z) * is.speed;
      if (into <= 0) continue;
      is.speed *= into > C.hard ? C.keeps : 1 - STEP;
      if (into >= C.hard) strike(into, along - (n.x * cos + n.z * sin) * wide, (n.x * sin - n.z * cos) * wide);
    }
  }
}

/** Keep two ships out of each other. Returns how hard they met and where on the first, or null. */
export function shoulder(a: Sailer, b: Sailer, size: number): { hard: number; along: number; across: number } | null {
  if (Math.hypot(a.x - b.x, a.z - b.z) > 26) return null;
  const [ca, sa, cb, sb] = [Math.cos(a.heading), Math.sin(a.heading), Math.cos(b.heading), Math.sin(b.heading)];
  let worst: { deep: number; n: Flat; i: number; j: number; wide: number } | null = null;
  for (const [i, wa] of KEELS) for (const [j, wb] of KEELS) {
    const [dx, dz] = [a.x + ca * i - b.x - cb * j * size, a.z + sa * i - b.z - sb * j * size];
    const far = Math.max(Math.hypot(dx, dz), 1e-6);
    const deep = wa + wb * size - far;
    if (deep > (worst?.deep ?? 0)) worst = { deep, n: { x: dx / far, z: dz / far }, i, j, wide: wa };
  }
  if (!worst) return null;
  const { deep, n, i, j, wide } = worst;
  a.x += n.x * deep / 2;
  a.z += n.z * deep / 2;
  b.x -= n.x * deep / 2;
  b.z -= n.z * deep / 2;
  // They turn away from each other.
  a.turning += Math.sign(i * (ca * n.z - sa * n.x)) * 0.5 * STEP;
  b.turning -= Math.sign(j * (cb * n.z - sb * n.x)) * 0.5 * STEP;
  const [ours, theirs] = [-(ca * n.x + sa * n.z) * a.speed, (cb * n.x + sb * n.z) * b.speed];
  const hard = ours + theirs;
  if (hard <= 0) return null;
  const keeps = hard > C.hard ? 0.6 : 1 - STEP;
  if (ours > 0) a.speed *= keeps;
  if (theirs > 0) b.speed *= keeps;
  return { hard, along: i - (n.x * ca + n.z * sa) * wide, across: (n.x * sa - n.z * ca) * wide };
}

/** Lie to an anchor: it holds her, swings her bow to it, and drags when the wind is too much for it. `from` is where she was a step ago. */
export function lieTo(is: Sailer, anchor: Cable, from: Flat): void {
  const bow = { x: is.x + Math.cos(is.heading) * HAWSE, z: is.z + Math.sin(is.heading) * HAWSE };
  const far = Math.hypot(bow.x - anchor.x, bow.z - anchor.z);
  // The wheel can hold her nose to it, and she sheers about if nobody does.
  const sheer = Math.sin(is.clock * 0.19) * Math.sin(is.clock * 0.071 + 1) * A.sheers * is.storm + is.wheel * A.steers;
  const want = far > 2 ? Math.atan2(anchor.z - is.z, anchor.x - is.x) + sheer : is.heading;
  is.turning += (turned(want - is.heading) * A.swings - is.turning) * (1 - Math.exp(-1.5 * STEP));
  const over = far - anchor.cable;
  if (over <= 0) return;
  const { way, strong } = windAt(is.clock, is.storm, is.gust);
  const load = strong * (1 + A.beam * Math.abs(Math.sin(windFrom(is.heading, way)))) + is.sail * A.sail;
  const n = { x: (bow.x - anchor.x) / far, z: (bow.z - anchor.z) / far };
  const drag = Math.min(over, Math.max(0, load - A.holds) * A.drags * STEP);
  anchor.x += n.x * drag;
  anchor.z += n.z * drag;
  // It checks her, but does not fling her back.
  const back = Math.min(over - drag, Math.hypot(is.x - from.x, is.z - from.z) + 1.5 * STEP);
  is.x -= n.x * back;
  is.z -= n.z * back;
  is.speed *= 1 - 0.8 * STEP;
}
