/**
 * The sea's other lives. Now and then something large comes out of the dark, passes close or stops to
 * look, and goes away again. None of them does any harm. They scatter at a ping or a hard knock, and
 * when the hunter is about there are none at all, which is a warning to anyone who has noticed.
 */
import { TUNING } from '../tuning.ts';
import type { Craft } from './craft.ts';
import { HULL } from './hull.ts';
import { type Hunter, openWater } from './hunter.ts';
import { STEP } from './movement.ts';
import { clearance, groundAt } from './seafloor.ts';

const W = TUNING.wildlife;

export type Species = 'whale' | 'ray' | 'eel' | 'squid' | 'angler';

/** Plain data, sent to browsers as it is. */
export interface Creature {
  id: number;
  species: Species;
  /** Its middle, in the world. */
  x: number; y: number; z: number;
  /** Radians clockwise from +X, never wrapped; and nose up. */
  heading: number;
  pitch: number;
  /** 1 is the usual size of its kind. */
  size: number;
  /** Counts up each time it makes a sound. */
  cries: number;
  /** Is it fleeing? */
  afraid: boolean;
}

type Place = { x: number; y: number; z: number };
interface Mind {
  is: Creature;
  vx: number; vy: number; vz: number;
  /** Whom it has come to see: a diver, or -1 for the sub. */
  about: number;
  /** The line it means to take past them: which way, how far to one side, and how far along it is. */
  way: number; aside: number; along: number; up: number;
  /** Seconds it will still stop and look, and seconds until it next calls. */
  stay: number;
  cryIn: number;
}

/** Which kinds live at a depth, with how likely each is. */
export function living(depth: number): [Species, number][] {
  const between = (from: number, to: number) => Math.max(0, Math.min(1, (depth - from) / (to - from)));
  const all: [Species, number][] = [
    ['whale', 1], ['ray', 1.2 * (1 - between(90, 150))], ['eel', 0.9 * between(30, 70)], ['squid', 1.1 * between(45, 90)], ['angler', 1.5 * between(95, 135)],
  ];
  return all.filter(([, much]) => much > 0.05);
}

export class Wildlife {
  private readonly minds: Mind[] = [];
  private readonly random: () => number;
  private nextIn: number = W.first;
  private id = 1;
  private pinged = 0;
  private jolted = 0;

  constructor(random: () => number) {
    this.random = random;
  }

  get all(): Creature[] {
    return this.minds.map((m) => m.is);
  }

  /** Send one along now. For tests and pictures too. */
  invite(species: Species, at: Place, about = -1): Creature {
    const { random } = this;
    const kind = W[species];
    const [near, far] = kind.pass as [number, number];
    const mind: Mind = {
      is: { id: this.id++, species, x: 0, y: 0, z: 0, heading: 0, pitch: 0, size: 0.8 + random() * 0.45, cries: 0, afraid: false },
      vx: 0, vy: 0, vz: 0, about, way: 0, aside: 0, along: -W.from, up: (random() - 0.5) * 7,
      stay: kind.stay ? kind.stay * (0.7 + random() * 0.6) : 0, cryIn: 2 + random() * 6,
    };
    // Whichever way in is clearest of rock.
    let best = -Infinity;
    for (let k = 0; k < 8; k++) {
      const way = random() * Math.PI * 2;
      const aside = (random() < 0.5 ? -1 : 1) * (near + random() ** 1.5 * (far - near)) * (about < 0 ? 1 : 0.7);
      const from = this.line(at, way, aside, -W.from);
      const room = Math.min(20, at.y - groundAt(from.x, from.z)) + Math.min(20, at.y - groundAt(at.x - Math.sin(way) * aside, at.z + Math.cos(way) * aside));
      if (room <= best) continue;
      best = room;
      Object.assign(mind, { way, aside });
      Object.assign(mind.is, { ...from, y: Math.min(-6, Math.max(at.y + mind.up, groundAt(from.x, from.z) + kind.girth + 3)), heading: way });
    }
    this.minds.push(mind);
    return mind.is;
  }

  private line(at: Place, way: number, aside: number, along: number): { x: number; z: number } {
    return { x: at.x + Math.cos(way) * along - Math.sin(way) * aside, z: at.z + Math.sin(way) * along + Math.cos(way) * aside };
  }

  step(c: Craft, hunter: Hunter, divers: (Place & { id: number })[]): void {
    const hunted = hunter.mood !== 'away';
    const startled = (c.ping !== null && c.ping.id !== this.pinged) || (c.jolt.id !== this.jolted && c.jolt.hard > 0.6);
    this.pinged = c.ping?.id ?? 0;
    this.jolted = c.jolt.id;
    this.nextIn -= STEP;
    if (hunted) this.nextIn = Math.max(this.nextIn, W.shy);
    if (this.nextIn <= 0 && this.minds.length < W.most) {
      const [least, most] = W.every as [number, number];
      this.nextIn = least + this.random() * (most - least);
      // As ready to look at a diver as at the sub.
      const diver = this.random() < 0.6 ? divers[Math.floor(this.random() * divers.length)] : undefined;
      const at = diver ?? c;
      const kinds = living(-at.y);
      let pick = this.random() * kinds.reduce((sum, [, much]) => sum + much, 0);
      this.invite((kinds.find(([, much]) => (pick -= much) < 0) ?? kinds[0]!)[0], at, diver?.id ?? -1);
    }
    for (let i = this.minds.length - 1; i >= 0; i--) {
      const m = this.minds[i]!;
      const at = divers.find((d) => d.id === m.about) ?? c;
      if (hunted || startled) m.is.afraid = true;
      this.swim(m, at, c);
      if ((m.along > 0 || m.is.afraid) && Math.hypot(m.is.x - at.x, m.is.y - at.y, m.is.z - at.z) > W.gone) this.minds.splice(i, 1);
    }
  }

  private swim(m: Mind, at: Place, c: Craft): void {
    const { is } = m;
    const kind = W[is.species];
    const [dx, dy, dz] = [is.x - at.x, is.y - at.y, is.z - at.z];
    const far = Math.hypot(dx, dy, dz) || 1;
    let to: Place;
    let speed: number = kind.speed;
    let looking = false;
    if (is.afraid) {
      speed = kind.flee;
      to = { x: is.x + (dx / far) * 20, y: is.y + (dy / far) * 8, z: is.z + (dz / far) * 20 };
    } else {
      looking = m.stay > 0 && m.along > -3;
      if (looking) m.stay -= STEP;
      else m.along += speed * STEP;
      // Swings in from further out, and away again.
      const wide = m.aside * (1 + (m.along / W.from) ** 2 * 0.8);
      to = { ...this.line(at, m.way, wide, m.along + (looking ? 0 : 5)), y: at.y + m.up * (0.4 + Math.abs(m.along) / W.from) };
    }
    // Under way beside the sub it keeps pace, or it would be left behind before anyone saw it.
    const pace = is.afraid ? 0 : Math.max(0, 1 - far / (W.from * 1.3)) ** 0.5;
    const [ox, oy, oz] = [to.x - is.x, to.y - is.y, to.z - is.z];
    const off = Math.hypot(ox, oy, oz) || 1;
    const go = Math.min(speed * 1.5, off * 0.6);
    const grip = 1 - Math.exp(-(is.afraid ? 2.2 : 0.9) * STEP);
    m.vx += ((ox / off) * go + c.vx * pace - m.vx) * grip;
    m.vy += ((oy / off) * go + c.vy * pace - m.vy) * grip;
    m.vz += ((oz / off) * go + c.vz * pace - m.vz) * grip;
    is.x += m.vx * STEP;
    is.y = Math.min(-kind.girth - 2, is.y + m.vy * STEP);
    is.z += m.vz * STEP;
    const { gap, nx, ny, nz } = clearance(is.x, is.y, is.z);
    if (gap < kind.girth + 1) {
      const out = Math.min(kind.girth + 1 - gap, 0.4);
      is.x += nx * out;
      is.y += ny * out;
      is.z += nz * out;
    }
    // Never through the hull, whatever the pilot does.
    const [cos, sin] = [Math.cos(c.heading), Math.sin(c.heading)];
    const [hx, hz] = [is.x - c.x, is.z - c.z];
    const [ahead, up, side] = [hx * cos + hz * sin, is.y - c.y, -hx * sin + hz * cos];
    const near = Math.hypot(ahead / (HULL.long + kind.long / 2), up / (HULL.radius + kind.girth + 1), side / (HULL.radius + kind.girth + 1));
    if (near < 1) {
      const push = Math.min(0.25, 1 - near) / Math.max(0.1, Math.hypot(up, side));
      is.y += up * push;
      is.x += -sin * side * push;
      is.z += cos * side * push;
    }
    // Something that has stopped turns to face what it came to see. A squid flees tail first, but that is only how it is drawn.
    const face = looking ? Math.atan2(-dz, -dx) : Math.hypot(m.vx - c.vx * pace, m.vz - c.vz * pace) > 0.2 ? Math.atan2(m.vz - c.vz * pace, m.vx - c.vx * pace) : is.heading;
    const turn = Math.atan2(Math.sin(face - is.heading), Math.cos(face - is.heading));
    is.heading += turn * (1 - Math.exp(-(is.afraid ? 3 : 1) * STEP));
    const climb = looking ? Math.atan2(-dy, Math.hypot(dx, dz)) : Math.atan2(m.vy, Math.max(1, Math.hypot(m.vx, m.vz)));
    is.pitch += (Math.max(-0.5, Math.min(0.5, climb)) - is.pitch) * (1 - Math.exp(-STEP));
    if (kind.sings && !is.afraid && (m.cryIn -= STEP) <= 0) {
      is.cries++;
      m.cryIn = kind.sings * (0.8 + this.random() * 0.5);
    }
  }
}

/** Those a ping would find. */
export const echoing = (all: Creature[], c: Craft): { x: number; z: number; size: number }[] =>
  all.filter((w) => Math.hypot(w.x - c.x, w.y - c.y, w.z - c.z) < TUNING.sonar.range && openWater(c, w))
    .map((w) => ({ x: Math.round(w.x * 10) / 10, z: Math.round(w.z * 10) / 10, size: Math.round(W[w.species].long * w.size) }));
