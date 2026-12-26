/**
 * What the sub sends off to draw creatures away from her. A wind-up tin goblin swims off banging a drum, for what listens;
 * and a flare burns as it sinks, for what comes to light. Both go out through the tube in the loft's roof.
 */
import { TUNING } from '../tuning.ts';
import type { Craft } from './craft.ts';
import { type Place, toWorld } from './diving.ts';
import type { LooseKind } from './level.ts';
import { STEP } from './movement.ts';
import { clearance } from './seafloor.ts';

const L = TUNING.lures;

/** In the order they hang in the loft. */
export const LURES = ['drummer', 'flare'] as const;
export type LureKind = (typeof LURES)[number];
export const isLure = (kind: LooseKind): kind is LureKind => (LURES as readonly string[]).includes(kind);

/** Plain data, sent to browsers as it is. */
export interface Lure extends Place {
  id: number;
  kind: LureKind;
  /** The way it swims, in radians clockwise from +X. */
  heading: number;
  /** Seconds it has been going, and that it still has in it. */
  age: number;
  left: number;
}

/** Where the tube comes out through the planks, in the sub's coordinates, and which way it points. */
export const MUZZLE = { x: 8.1, y: 4.55, z: 1.6, out: { x: 0.42, y: 0.62, z: 0.66 } };

export class Lures {
  readonly all: Lure[] = [];
  /** What still hangs in the loft, in the order of LURES. */
  readonly left: number[] = [...L.many];
  /** Seconds until the tube can be used again. */
  rest = 0;
  private readonly speeds = new Map<number, Place>();
  private nextId = 1;

  /** Out through the roof. False if the tube is not ready. */
  launch(c: Craft, kind: LureKind): boolean {
    if (this.rest > 0) return false;
    this.rest = L.reload;
    const from = toWorld(c, MUZZLE);
    const to = toWorld(c, { x: MUZZLE.x + MUZZLE.out.x, y: MUZZLE.y + MUZZLE.out.y, z: MUZZLE.z + MUZZLE.out.z });
    const way = { x: to.x - from.x, y: to.y - from.y, z: to.z - from.z };
    const lure: Lure = { id: this.nextId++, kind, ...from, heading: Math.atan2(way.z, way.x), age: 0, left: kind === 'drummer' ? L.drummer.seconds : L.flare.seconds };
    this.all.push(lure);
    this.speeds.set(lure.id, { x: c.vx + way.x * L.speed, y: c.vy + way.y * L.speed, z: c.vz + way.z * L.speed });
    return true;
  }

  step(): void {
    this.rest = Math.max(0, this.rest - STEP);
    const slow = 1 - Math.exp(-L.drag * STEP);
    for (let i = this.all.length - 1; i >= 0; i--) {
      const l = this.all[i]!;
      const v = this.speeds.get(l.id)!;
      const { swims, sinks } = L[l.kind];
      v.x += (Math.cos(l.heading) * swims - v.x) * slow;
      v.y += (-sinks - v.y) * slow;
      v.z += (Math.sin(l.heading) * swims - v.z) * slow;
      [l.x, l.y, l.z] = [l.x + v.x * STEP, Math.min(-1, l.y + v.y * STEP), l.z + v.z * STEP];
      const { gap, nx, ny, nz } = clearance(l.x, l.y, l.z);
      if (gap < 0.4) {
        const out = Math.min(0.4 - gap, 0.5);
        [l.x, l.y, l.z] = [l.x + nx * out, l.y + ny * out, l.z + nz * out];
      }
      l.age += STEP;
      l.left -= STEP;
      if (l.left > 0) continue;
      this.all.splice(i, 1);
      this.speeds.delete(l.id);
    }
  }

  /** Something has got its teeth into one. It will not last long. */
  maul(id: number): void {
    const l = this.all.find((o) => o.id === id);
    if (l) l.left = Math.min(l.left, L.drummer.mauled);
  }

  /** The drummer that makes the most noise, which is the newest. */
  get drummer(): Lure | null {
    return this.all.findLast((l) => l.kind === 'drummer') ?? null;
  }

  get flares(): Lure[] {
    return this.all.filter((l) => l.kind === 'flare');
  }
}
