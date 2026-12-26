/**
 * Gnomes who have got aboard. Each is a loose thing with somewhere to go: it walks to a panel of her skin and undoes the screws,
 * unless it is picked up first. Thrown, or put down, it sits and thinks about it for a few seconds and then gets up again.
 */
import { TUNING } from '../tuning.ts';
import type { Leak } from './damage.ts';
import type { Place } from './diving.ts';
import { spotOn } from './damage.ts';
import { BURNT, type Loose, SHAPE } from './loose.ts';
import { pushOut, STEP } from './movement.ts';
import { FLOORS, PLANE } from './plane.ts';

const G = TUNING.raid.foes.gnome;
const { radius, height } = SHAPE.gnome;
/** Where they come in, by the window the tail gunner looks out of. */
export const HATCH = { x: -11.9, z: 0 };
/** A step this high they can climb. */
const CLIMBS = 0.32;
/** Metres a second downwards that it does not land on its feet from. A stair is less. */
const TRIPS = 2.6;

interface Mind { dazed: number; /** Which of her panels it has in mind, or -1. */ goal: number; /** How long it has been at it, and on its way there. */ work: number; walked: number; /** Who had hold of it last. */ by: number }
export interface Stowaway { /** Which of the loose things it is. */ index: number; /** How far undone the panel in front of it is, 0 to 1. */ work: number }

const MIDDLES = PLANE.panels.map((p) => spotOn(p, 0.5, 0.5, PLANE.hull));
const floorAt = (x: number, y: number, z: number) => PLANE.boxes.reduce((top, b) => (x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1 && b.y1 <= y + CLIMBS ? Math.max(top, b.y1) : top), -9);

export class Stowaways {
  /** By their places in the list of loose things. */
  private readonly minds = new Map<number, Mind>();
  private readonly random: () => number;
  constructor(random: () => number) {
    this.random = random;
  }
  reset(): void {
    this.minds.clear();
  }
  get aboard(): Stowaway[] {
    return [...this.minds].map(([index, m]) => ({ index, work: Math.round(m.work * 100) / 100 }));
  }
  /** Is this one on its own feet, and holding on? */
  steady(index: number): boolean {
    return (this.minds.get(index)?.dazed ?? 1) <= 0;
  }

  /** One more climbs in, if there is one left to do so. */
  enter(loose: Loose[]): boolean {
    const index = loose.findIndex((l) => l.kind === 'gnome' && l.by === BURNT);
    if (index < 0) return false;
    Object.assign(loose[index]!, { x: HATCH.x, z: HATCH.z + (this.random() - 0.5) * 0.3, y: floorAt(HATCH.x, 0.3, 0), by: 0, vx: 0, vy: 0, vz: 0, thrown: 0, still: false, yaw: 0 });
    this.minds.set(index, { dazed: 1.2, goal: -1, work: 0, walked: 0, by: 0 });
    return true;
  }

  /** One step for all of them. Says who has thrown one out, and where one has got a panel off. */
  step(loose: Loose[], leaks: Leak[], undo: (at: Place) => void, out: (by: number) => void): void {
    for (const [index, m] of this.minds) {
      const item = loose[index]!;
      if (item.by === BURNT) {
        this.minds.delete(index);
        out(m.by);
        continue;
      }
      if (item.by) m.by = item.by;
      const struck = loose.some((l) => l !== item && l.thrown && Math.hypot(l.x - item.x, l.y - item.y, l.z - item.z) < 0.5);
      if (item.by || item.thrown || struck || item.vy < -TRIPS) {
        Object.assign(m, { dazed: G.dazed, goal: -1, work: 0 });
        continue;
      }
      if (m.dazed > 0) {
        m.dazed -= STEP;
        continue;
      }
      this.walk(item, m, leaks, undo);
    }
  }

  private walk(item: Loose, m: Mind, leaks: Leak[], undo: (at: Place) => void): void {
    const near = (at: Place) => leaks.some((l) => Math.hypot(l.x - at.x, l.z - at.z) < 0.9);
    // The nose and the flight deck are one place to them, and the works and the tail another. From anywhere else they go aft.
    const fore = item.x > 5.1 && item.y < 0.3;
    const settled = fore || (item.x < -2.4 && item.y < 0.6);
    if (settled && (m.goal < 0 || near(MIDDLES[m.goal]!))) {
      const free = PLANE.panels.flatMap((p, i) => ((p.room < 2) === fore && !near(MIDDLES[i]!) ? [i] : []));
      const close = free.sort((a, b) => Math.abs(MIDDLES[a]!.x - item.x) - Math.abs(MIDDLES[b]!.x - item.x)).slice(0, 4);
      Object.assign(m, { goal: close[Math.floor(this.random() * close.length)] ?? -1, work: 0, walked: 0 });
      if (m.goal < 0) return;
    }
    const goal = settled ? MIDDLES[m.goal]! : { x: -5, y: FLOORS.works, z: 0 };
    const [dx, dz] = [goal.x - item.x, goal.z - item.z];
    m.walked += STEP;
    // Against her side, or as near to it as whatever is stowed there lets it.
    if (settled && (Math.hypot(dx, dz) < 0.5 || (Math.abs(dx) < 0.3 && m.walked > 25))) {
      item.yaw = Math.atan2(-dx, -dz);
      m.work += STEP / G.undoes;
      if (m.work < 1) return;
      undo(goal);
      Object.assign(m, { goal: -1, work: 0 });
      return;
    }
    // Along the middle of her, and only then to the side.
    const along = Math.abs(dx) > 0.25;
    const to = along ? { x: Math.abs(item.z) > 0.25 ? 0 : Math.sign(dx), z: Math.abs(item.z) > 0.12 ? -Math.sign(item.z) : 0 } : { x: 0, z: Math.sign(dz) };
    const long = Math.hypot(to.x, to.z) || 1;
    const [x, z] = [item.x + (to.x / long) * G.walks * STEP, item.z + (to.z / long) * G.walks * STEP];
    const boxes = PLANE.boxes.filter((b) => x > b.x0 - 1 && x < b.x1 + 1 && z > b.z0 - 1 && z < b.z1 + 1);
    const at = pushOut(boxes, x, z, radius, item.y + CLIMBS, item.y + height, item.y + CLIMBS, PLANE.hull);
    const floor = floorAt(at.x, item.y, at.z);
    Object.assign(item, { ...at, yaw: Math.atan2(-to.x, -to.z), vx: 0, vz: 0, still: false });
    if (floor > item.y) item.y = floor;
  }
}
