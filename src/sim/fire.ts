/** Fires aboard the sub, and the smoke they make. Both use up the air that everyone breathes. */
import { TUNING } from '../tuning.ts';
import { type SubLevel, THICK } from './level.ts';
import { BURNT, type Loose, SHAPE } from './loose.ts';
import { type Body, eyeHeight, groundBelow, hasRoom, STEP } from './movement.ts';
import { capacity, covered, roomAt } from './water.ts';

const F = TUNING.fire;

export interface Fire {
  id: number;
  /** The foot of the flames. */
  x: number; y: number; z: number;
  room: number;
  /** 0 to 1. */
  size: number;
}

/** How far down from its ceiling a room is full of smoke. */
export function smokeLine(level: SubLevel, smoke: number[], room: number): number {
  const r = level.rooms[room];
  return r ? r.ceiling - (r.ceiling - r.floor) * smoke[room]! : Infinity;
}

/** Is this goblin's face in it? */
export function inSmoke(level: SubLevel, smoke: number[], body: Body): boolean {
  const eye = body.y + (body.down > 0 ? 0.3 : eyeHeight(body.crouched));
  const room = roomAt(level, body.x, eye, body.z);
  return room >= 0 && smoke[room]! > F.thin && eye > smokeLine(level, smoke, room);
}

export class Fires {
  readonly all: Fire[] = [];
  /** How much of each room is smoke, 0 to 1, from the ceiling down. */
  readonly smoke: number[];
  private nextId = 1;
  private readonly level: SubLevel;
  private readonly random: () => number;

  constructor(level: SubLevel, random: () => number) {
    this.level = level;
    this.random = random;
    this.smoke = level.rooms.map(() => 0);
  }

  /** How much is burning, all told. */
  get heat(): number {
    return this.all.reduce((sum, f) => sum + f.size, 0);
  }

  light(x: number, y: number, z: number, size: number = F.starts): Fire | null {
    const room = roomAt(this.level, x, y, z);
    if (room < 0 || this.all.length >= F.most) return null;
    const fire: Fire = { id: this.nextId++, x, y, z, room, size };
    this.all.push(fire);
    return fire;
  }

  /** Take some of it away. True if that was the end of it. */
  quench(fire: Fire, by: number): boolean {
    fire.size -= by;
    if (fire.size > F.dies) return false;
    const at = this.all.indexOf(fire);
    if (at >= 0) this.all.splice(at, 1);
    return at >= 0;
  }

  /** Burn for one step. Returns how much of a tank of air it took. */
  step(o: { air: number; eager: number; loose: Loose[]; open: boolean[]; clearing: boolean; waterAt(x: number, y: number, z: number): number }): number {
    let burnt = 0;
    for (const f of [...this.all]) {
      if (o.waterAt(f.x, f.y + 0.05, f.z) > f.y + 0.08) {
        this.quench(f, F.drowns * STEP);
        continue;
      }
      if (o.air <= 0) {
        this.quench(f, STEP / F.starves);
        continue;
      }
      f.size = Math.min(1, f.size + (o.eager * STEP) / F.growSeconds);
      burnt += (f.size * STEP) / F.airSeconds;
      this.smoke[f.room] = Math.min(F.thickest, this.smoke[f.room]! + (f.size * F.smokes * STEP) / capacity(this.level.rooms[f.room]!));
      if (f.size < F.spreadsAt) continue;
      // Whatever lies near enough goes up, and feeds it.
      const fuel = o.loose.find((l) => !l.by && !l.afloat && !l.full && l.kind !== 'bucket' && SHAPE[l.kind].burns && Math.hypot(l.x - f.x, l.z - f.z) < F.catches && Math.abs(l.y - f.y) < 1);
      if (fuel && this.random() < STEP / F.fuelSeconds) {
        fuel.by = BURNT;
        this.light(fuel.x, fuel.y, fuel.z, F.starts * 2);
      }
      if (this.random() < (o.eager * STEP) / F.spreadSeconds) this.spread(f, o.waterAt);
    }
    this.drift(o.open, o.clearing);
    return burnt;
  }

  /** On to the next bit of dry deck, through a doorway if that is where it is. */
  private spread(f: Fire, waterAt: (x: number, y: number, z: number) => number): void {
    const { level } = this;
    for (let i = 0; i < 6; i++) {
      const [way, far] = [this.random() * Math.PI * 2, 0.9 + this.random() * 0.8];
      const [x, z] = [f.x + Math.cos(way) * far, f.z + Math.sin(way) * far];
      const y = groundBelow(level.boxes, x, z, f.y + 0.3);
      const room = roomAt(level, x, y + 0.01, z);
      // Not down a ladder's hole, nor inside the boiler.
      const deck = level.rooms[room];
      if (!deck || f.y - y > 1.6 || !hasRoom(level.boxes, x, y, z, 0.8, level.hull)) continue;
      if (this.all.some((o) => Math.hypot(o.x - x, o.z - z) < 0.7 && Math.abs(o.y - y) < 1) || waterAt(x, y + 0.05, z) > y + 0.02) continue;
      this.light(x, y + 0.01, z);
      return;
    }
  }

  /** Smoke rises through the ladder holes, rolls under open lintels, and thins out in the end. */
  private drift(open: boolean[], clearing: boolean): void {
    const { smoke, level } = this;
    if (!smoke.some((s) => s > 0)) return;
    const move = (from: number, to: number, volume: number) => {
      const [a, b] = [capacity(level.rooms[from]!), capacity(level.rooms[to]!)];
      const most = Math.min(volume, smoke[from]! * a, (F.thickest - smoke[to]!) * b);
      if (most <= 0) return;
      smoke[from]! -= most / a;
      smoke[to]! += most / b;
    };
    for (const o of level.openings) {
      const [low, high] = o.rooms;
      if (low === high || covered(level, open, o)) continue;
      if (smoke[low]! > smoke[high]!) move(low, high, F.rises * (smoke[low]! - smoke[high]!) * STEP);
      // It only comes down once there is no more room up there.
      else if (smokeLine(level, smoke, high) < o.y1 + THICK + 0.5) move(high, low, F.rises * 0.3 * (smoke[high]! - smoke[low]!) * STEP);
    }
    for (const [i, h] of level.hatches.entries()) {
      if (!open[i]) continue;
      const [a, b] = h.rooms.map((r) => Math.max(0, h.y1 - smokeLine(level, smoke, r))) as [number, number];
      if (a !== b) move(h.rooms[a > b ? 0 : 1], h.rooms[a > b ? 1 : 0], F.rolls * Math.abs(a - b) * STEP);
    }
    const thins = STEP / (clearing ? F.clears : F.lingers);
    for (const i of smoke.keys()) smoke[i] = Math.max(0, smoke[i]! - thins * Math.min(1, 0.25 + smoke[i]!));
  }
}
