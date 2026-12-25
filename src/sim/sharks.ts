/**
 * Sharks, drawn by whoever goes out to an octopus. They circle, and every so often one turns, waits a
 * moment, and comes straight in. It cannot turn sharply once it has started, and it hates harpoons.
 */
import { TUNING } from '../tuning.ts';
import type { Craft } from './craft.ts';
import { hullGap, type Place, toLocal } from './diving.ts';
import { STEP } from './movement.ts';
import { clearance } from './seafloor.ts';

const S = TUNING.sharks;

/** Plain data, sent to browsers as it is. */
export interface Shark extends Place {
  id: number;
  heading: number;
  pitch: number;
  /** `turning` is the moment it faces its prey before `lunging`. */
  mood: 'circling' | 'turning' | 'lunging' | 'leaving';
  /** The diver it wants. */
  prey: number;
}
interface Mind extends Swimmer { timer: number; round: 1 | -1; phase: number }
type Diver = Place & { id: number };

const apart = (a: Place, b: Place) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z);

export class Sharks {
  readonly all: Shark[] = [];
  private readonly minds = new Map<number, Mind>();
  private readonly random: () => number;
  private nextId = 1;
  /** Seconds until the next arrives, and since there was anything to come for. */
  private wait: number = S.first;
  private bored = 0;

  constructor(random: () => number) {
    this.random = random;
  }

  private between([least, most]: number[]): number {
    return least! + this.random() * (most! - least!);
  }

  /** `drawn` is whether an octopus is on the hull, `most` how many may come. Returns the diver bitten this step, if any. */
  step(c: Craft, divers: Diver[], drawn: boolean, most: number): number | null {
    this.bored = drawn && divers.length ? 0 : this.bored + STEP;
    const wanted = this.bored < S.patience && divers.length > 0;
    if (!wanted) {
      if (this.bored > S.patience) this.wait = S.first;
      for (const s of this.all) if (s.mood !== 'leaving') this.flee(s);
    } else if (this.all.length < most && (this.wait -= STEP) <= 0) {
      this.wait = S.next;
      this.arrive(divers[Math.floor(this.random() * divers.length)]!);
    }
    let bitten: number | null = null;
    for (let i = this.all.length - 1; i >= 0; i--) {
      const s = this.all[i]!;
      const mind = this.minds.get(s.id)!;
      const prey = divers.find((d) => d.id === s.prey) ?? divers[0];
      if (prey) s.prey = prey.id;
      if (s.mood === 'leaving' || !prey) {
        swimTo(c, s, mind, { x: s.x + Math.cos(s.heading) * 20, y: s.y + 1, z: s.z + Math.sin(s.heading) * 20 }, S.speed.flee, 1);
        if ((mind.timer += STEP) > S.gone) {
          this.all.splice(i, 1);
          this.minds.delete(s.id);
        }
        continue;
      }
      mind.timer -= STEP;
      const far = apart(s, prey);
      if (s.mood === 'circling') {
        // Round and round, closer as it makes up its mind.
        const wide = S.circle[1]! + (S.circle[0]! - S.circle[1]!) * Math.min(1, Math.max(0, mind.timer / S.circleSeconds[1]!));
        const angle = Math.atan2(s.z - prey.z, s.x - prey.x) + mind.round * 0.5;
        mind.phase += STEP;
        swimTo(c, s, mind, { x: prey.x + Math.cos(angle) * wide, y: prey.y + Math.sin(mind.phase * 0.5) * 1.6, z: prey.z + Math.sin(angle) * wide }, S.speed.circle, 2.4);
        // One at a time, and never through the sub.
        if (mind.timer <= 0 && far < S.circle[0]! + 2 && !this.all.some((o) => o.mood === 'turning' || o.mood === 'lunging') && openTo(c, s, prey)) {
          s.mood = 'turning';
          mind.timer = S.warnSeconds;
        }
      } else if (s.mood === 'turning') {
        swimTo(c, s, mind, prey, far > S.circle[1]! ? S.speed.circle * 0.6 : 0.4, 3.2);
        if (mind.timer <= 0) {
          s.mood = 'lunging';
          mind.timer = S.lungeSeconds;
        }
      } else {
        swimTo(c, s, mind, prey, S.speed.lunge, S.steer);
        const mouth = { x: s.x + Math.cos(s.heading) * 1.1, y: s.y, z: s.z + Math.sin(s.heading) * 1.1 };
        const hit = apart(mouth, prey) < S.bite;
        if (hit) bitten = prey.id;
        // Once past, it has to come all the way round again.
        const past = (prey.x - s.x) * Math.cos(s.heading) + (prey.z - s.z) * Math.sin(s.heading) < -0.5;
        if (hit || past || mind.timer <= 0) {
          s.mood = 'circling';
          mind.timer = this.between(S.circleSeconds);
        }
      }
    }
    return bitten;
  }

  private arrive(prey: Diver): void {
    const way = this.random() * Math.PI * 2;
    const s: Shark = {
      id: this.nextId++, x: prey.x + Math.cos(way) * S.from, y: prey.y + 3, z: prey.z + Math.sin(way) * S.from,
      heading: way + Math.PI, pitch: 0, mood: 'circling', prey: prey.id,
    };
    this.all.push(s);
    this.minds.set(s.id, { timer: this.between(S.eager), round: this.random() < 0.5 ? 1 : -1, phase: this.random() * 6, speed: S.speed.circle });
  }

  private flee(s: Shark): void {
    s.mood = 'leaving';
    this.minds.get(s.id)!.timer = 0;
  }

  /** A harpoon reaches it. It turns tail. */
  stab(id: number): void {
    const s = this.all.find((k) => k.id === id);
    if (!s || s.mood === 'leaving') return;
    s.heading += Math.PI * 0.8;
    this.flee(s);
    this.wait = Math.max(this.wait, S.next);
  }
}

/** How fast something is going at the moment. */
export interface Swimmer { speed: number }

/** Head for a place, turning no faster than `turn` radians a second, clear of rock and hull. */
export function swimTo(c: Craft, s: Place & { heading: number; pitch: number }, mind: Swimmer, to: Place, speed: number, turn: number, girth: number = S.girth): void {
  mind.speed += (speed - mind.speed) * (1 - Math.exp(-3 * STEP));
  const off = Math.atan2(to.z - s.z, to.x - s.x) - s.heading;
  const most = turn * STEP;
  s.heading += Math.max(-most, Math.min(most, Math.atan2(Math.sin(off), Math.cos(off))));
  const climb = Math.atan2(to.y - s.y, Math.max(1, Math.hypot(to.x - s.x, to.z - s.z)));
  s.pitch += Math.max(-most, Math.min(most, Math.max(-0.7, Math.min(0.7, climb)) - s.pitch));
  const flat = Math.cos(s.pitch) * mind.speed * STEP;
  s.x += Math.cos(s.heading) * flat;
  s.z += Math.sin(s.heading) * flat;
  s.y = Math.min(-1.2, s.y + Math.sin(s.pitch) * mind.speed * STEP);
  const rock = clearance(s.x, s.y, s.z);
  if (rock.gap < girth) {
    const push = Math.min(girth - rock.gap, 0.5);
    s.x += rock.nx * push;
    s.y += rock.ny * push;
    s.z += rock.nz * push;
  }
  const hull = hullGap(toLocal(c, s));
  if (hull.gap >= girth) return;
  const push = Math.min(girth - hull.gap, 0.5);
  const [cos, sin] = [Math.cos(c.heading), Math.sin(c.heading)];
  s.x += (hull.nx * cos - hull.nz * sin) * push;
  s.y += hull.ny * push;
  s.z += (hull.nx * sin + hull.nz * cos) * push;
}

/** Is there only water between two places in the world? */
export function openTo(c: Craft, a: Place, b: Place): boolean {
  for (let i = 1; i < 6; i++) {
    const t = i / 6;
    const p = { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, z: a.z + (b.z - a.z) * t };
    if (hullGap(toLocal(c, p)).gap < 0 || clearance(p.x, p.y, p.z).gap < 0) return false;
  }
  return true;
}
