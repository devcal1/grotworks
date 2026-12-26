/**
 * What the gnomes send up after her, one lot at a time: pedal-copters that keep off and shoot holes in her, rocket geese that
 * fly into engines, and balloons that rise from below with somebody in the basket. All of them are kept in her own
 * coordinates, so when she turns they are swung round her. Those who get aboard are in stowaways.ts.
 */
import { TUNING } from '../tuning.ts';
import { inCloud } from './clouds.ts';
import type { Place } from './diving.ts';
import { RUNWAY, running, type Way } from './flight.ts';
import { STEP } from './movement.ts';
import { ENGINES } from './plane.ts';

const F = TUNING.raid.foes;
export type FoeKind = 'copter' | 'goose' | 'balloon';
export interface Foe extends Place {
  id: number;
  kind: FoeKind;
  /** Which way it points, as a heading in her coordinates: 0 along her bow. */
  heading: number;
  /** Coming, busy about her, going, or shot down. */
  mood: 'comes' | 'busy' | 'goes' | 'falls';
  /** How much of it has been shot away, 0 to 1. */
  hurt: number;
  /** Bursts a copter has fired. */
  bangs: number;
}
/** What browsers are not told. */
interface Mind { vx: number; vy: number; vz: number; hits: number; at: number; rest: number; busy: number; since: number; pitch: number; engine: number; /** How fast a goose is being left to one side by her turning. */ slipX: number; slipZ: number; trail: Place[] }
export interface Hunted {
  foes: Foe[];
  /** How thoroughly she is hidden in cloud, 0 to 1. At 1 they have lost her. */
  hidden: number;
}
/** What has just come of one of them. */
export type Deed = { what: 'burst' | 'arrives' | 'boards'; foe: Foe; engine: number };

export const unseen = (): Hunted => ({ foes: [], hidden: 0 });
/** What comes, lot by lot, and then the last two over and over. */
const LOTS: FoeKind[][] = [['copter'], ['goose'], ['balloon', 'goose'], ['copter', 'goose'], ['copter', 'balloon', 'goose']];
export const lotOf = (n: number): FoeKind[] => LOTS[n < LOTS.length ? n : 3 + ((n - 3) % 2)]!;
export const sizeOf = (kind: FoeKind): number => F[kind].size;

export class Hunters {
  readonly is: Hunted;
  private readonly random: () => number;
  private readonly minds = new Map<number, Mind>();
  private next = F.first;
  private lot = 0;
  private ids = 0;

  constructor(is: Hunted, random: () => number) {
    this.is = is;
    this.random = random;
  }
  reset(): void {
    Object.assign(this.is, unseen());
    this.minds.clear();
    this.next = F.first;
    this.lot = this.ids = 0;
  }

  /** Some of one kind set out, for a crew of this size. */
  launch(kind: FoeKind, crew: number, many = F[kind].many[crew - 1]!): void {
    // From somewhere behind or beside her, where a gunner has a chance to see them.
    const from = Math.PI + (this.random() - 0.5) * 3.4;
    for (let i = 0; i < many; i++) {
      const way = from + (i - (many - 1) / 2) * 0.35;
      const rises = kind === 'balloon';
      const far = kind === 'balloon' ? 24 : F[kind].sees;
      const spot = rises ? { x: -8 + (this.random() - 0.5) * 8, y: -250, z: (this.random() < 0.5 ? -1 : 1) * far } : { x: Math.cos(way) * far, y: kind === 'goose' ? 60 + this.random() * 50 : -30 + this.random() * 100, z: Math.sin(way) * far };
      const foe: Foe = { id: ++this.ids, kind, ...spot, heading: way + Math.PI, mood: 'comes', hurt: 0, bangs: 0 };
      this.is.foes.push(foe);
      this.minds.set(foe.id, { vx: -Math.cos(way) * 20, vy: 0, vz: -Math.sin(way) * 20, hits: 0, at: way, rest: 2 + this.random() * 3 + i * 1.5, busy: 0, since: 0, pitch: 0, engine: -1, slipX: 0, slipZ: 0, trail: [] });
    }
  }

  /** Where each still worth shooting at was, so many tenths of a second ago. */
  marks(back = 0): (Place & { size: number; id: number })[] {
    return this.is.foes.filter((f) => f.mood !== 'falls').map((f) => {
      const { trail } = this.minds.get(f.id)!;
      const was = trail[Math.max(0, trail.length - 1 - back * 3)] ?? f;
      return { x: was.x, y: was.y, z: was.z, size: sizeOf(f.kind), id: f.id };
    });
  }
  /** One shot has gone into it. True if that was the last it could take. */
  hit(id: number): boolean {
    const foe = this.is.foes.find((f) => f.id === id);
    const mind = this.minds.get(id);
    if (!foe || !mind || foe.mood === 'falls') return false;
    mind.hits++;
    foe.hurt = Math.min(1, mind.hits / F[foe.kind].tough);
    if (foe.hurt < 1) return false;
    foe.mood = 'falls';
    mind.since = 0;
    return true;
  }

  /** One step. `eager` is how fast everything goes wrong for a crew of this size. */
  step(way: Way, clock: number, eager: number, crew: number, coming: boolean): Deed[] {
    const { is } = this;
    const flying = way.phase === 'flies';
    is.hidden = Math.max(0, Math.min(1, is.hidden + (flying && inCloud(way, clock) ? STEP : -STEP) / F.loses));
    const lost = is.hidden >= 1 || !flying;
    if (flying && !is.foes.length && coming) {
      const [toCity, toHome] = [Math.hypot(way.x, way.z), Math.hypot(way.x - RUNWAY.edge, way.z)];
      // They wait for her to come out of a cloud, and out from over the city.
      if (is.hidden < 0.5) this.next -= STEP * Math.max(0.6, eager);
      if (this.next <= 0 && !lost && toCity > F.city && (toHome > F.home || Math.cos(way.heading) > 0)) {
        for (const kind of lotOf(this.lot++)) this.launch(kind, crew);
        const [least, most] = F.every as [number, number];
        this.next = least + this.random() * (most - least);
      }
    }
    const deeds: Deed[] = [];
    const [cos, sin] = [Math.cos(way.turning * STEP), Math.sin(way.turning * STEP)];
    for (const foe of [...is.foes]) {
      const mind = this.minds.get(foe.id);
      // Only posing for a picture.
      if (!mind) continue;
      mind.since += STEP;
      // She turns, and leaves them where they were. A balloon has her by a line of its own.
      if (foe.kind !== 'balloon') {
        [foe.x, foe.z] = [foe.x * cos + foe.z * sin, foe.z * cos - foe.x * sin];
        [mind.vx, mind.vz] = [mind.vx * cos + mind.vz * sin, mind.vz * cos - mind.vx * sin];
        foe.heading -= way.turning * STEP;
      }
      // One that has made up its mind is aimed at where she was going. A turn takes her out from in front of it.
      if (foe.kind === 'goose' && foe.mood === 'busy') {
        [mind.slipX, mind.slipZ] = [mind.slipX * cos + mind.slipZ * sin, mind.slipZ * cos - mind.slipX * sin - way.speed * way.turning * STEP];
        foe.x += mind.slipX * STEP;
        foe.z += mind.slipZ * STEP;
      }
      if (foe.mood === 'falls') Object.assign(mind, { vx: mind.vx - 14 * STEP, vy: Math.max(-38, mind.vy - 9 * STEP), vz: mind.vz * 0.99 });
      else if ((lost || (foe.kind !== 'goose' && way.y > F.thin)) && foe.mood !== 'goes') [foe.mood, mind.since] = ['goes', 0];
      else if (foe.kind === 'copter') this.pedal(foe, mind, deeds);
      else if (foe.kind === 'goose') this.honk(foe, mind, way, deeds);
      else this.rise(foe, mind, deeds);
      foe.x += mind.vx * STEP;
      foe.y += mind.vy * STEP;
      foe.z += mind.vz * STEP;
      mind.trail.push({ x: foe.x, y: foe.y, z: foe.z });
      if (mind.trail.length > 10) mind.trail.shift();
      if ((foe.mood === 'falls' && mind.since > 7) || (foe.mood === 'goes' && mind.since > 12) || !is.foes.includes(foe)) this.drop(foe);
    }
    return deeds;
  }
  private drop(foe: Foe): void {
    this.is.foes = this.is.foes.filter((f) => f !== foe);
    this.minds.delete(foe.id);
  }
  /** Leans its speed towards what it wants to be doing. */
  private steer(m: Mind, x: number, y: number, z: number, over: number): void {
    const eased = 1 - Math.exp(-STEP / over);
    m.vx += (x - m.vx) * eased;
    m.vy += (y - m.vy) * eased;
    m.vz += (z - m.vz) * eased;
  }

  private pedal(foe: Foe, m: Mind, deeds: Deed[]): void {
    const C = F.copter;
    if (foe.mood === 'goes') return this.steer(m, Math.cos(m.at) * 34, -6, Math.sin(m.at) * 34, 1.5);
    // Up and down and to and fro, off to one side of her.
    const t = m.since + foe.id * 2.1;
    const [round, far] = [m.at + Math.sin(t * 0.31) * 0.4, C.keeps + Math.sin(t * 0.47) * 7];
    const goal = { x: Math.cos(round) * far - 3, y: 4 + Math.sin(t * 0.62) * 9, z: Math.sin(round) * far };
    const [dx, dy, dz] = [goal.x - foe.x, goal.y - foe.y, goal.z - foe.z];
    const off = Math.hypot(dx, dy, dz) || 1;
    const speed = Math.min(C.speed, off * 0.9);
    this.steer(m, (dx / off) * speed, (dy / off) * speed, (dz / off) * speed, 0.6);
    foe.heading = Math.atan2(-foe.z, -foe.x);
    const away = Math.hypot(foe.x, foe.y, foe.z);
    if (foe.mood === 'comes') {
      if (away < C.keeps + 25) foe.mood = 'busy';
      return;
    }
    m.busy += STEP;
    if (m.busy > C.stays) return void ([foe.mood, m.since] = ['goes', 0]);
    m.rest -= STEP;
    if (m.rest > 0) return;
    m.rest = C.every[0]! + this.random() * (C.every[1]! - C.every[0]!);
    foe.bangs++;
    deeds.push({ what: 'burst', foe, engine: -1 });
  }

  private honk(foe: Foe, m: Mind, way: Way, deeds: Deed[]): void {
    const { speed, turns, near } = F.goose;
    const pointed = () => {
      m.vx = Math.cos(foe.heading) * Math.cos(m.pitch) * speed;
      m.vz = Math.sin(foe.heading) * Math.cos(m.pitch) * speed;
      m.vy = Math.sin(m.pitch) * speed;
    };
    if (foe.mood === 'goes') return pointed();
    if (m.engine < 0 || way.engines[m.engine]!.gone) {
      const left = way.engines.flatMap((e, i) => (e.gone ? [] : [i]));
      const lit = left.filter((i) => running(way.engines[i]!) && !way.engines[i]!.blaze);
      const from = lit.length ? lit : left;
      m.engine = from[Math.floor(this.random() * from.length)] ?? -1;
      if (m.engine < 0) return void ([foe.mood, m.since] = ['goes', 0]);
    }
    const e = ENGINES[m.engine]!;
    const [dx, dy, dz] = [e.x - foe.x, e.y - foe.y, e.z - foe.z];
    const off = Math.hypot(dx, dy, dz);
    const flat = Math.atan2(dz, dx);
    const swing = Math.atan2(Math.sin(flat - foe.heading), Math.cos(flat - foe.heading));
    const lift = Math.atan2(dy, Math.hypot(dx, dz)) - m.pitch;
    // Far off it follows her as it likes. From here on it has made up its mind.
    const most = turns * (off > 150 ? 5 : 1) * STEP;
    foe.heading += Math.max(-most, Math.min(most, swing));
    m.pitch += Math.max(-0.5 * STEP, Math.min(0.5 * STEP, lift));
    pointed();
    if (off < 150) foe.mood = 'busy';
    if (off < near) {
      deeds.push({ what: 'arrives', foe, engine: m.engine });
      this.drop(foe);
    // Gone past her, or left behind.
    } else if ((off < 40 && Math.abs(swing) > 1.2) || (foe.mood === 'busy' && off > 170)) [foe.mood, m.since] = ['goes', 0];
  }

  private rise(foe: Foe, m: Mind, deeds: Deed[]): void {
    if (foe.mood === 'goes') return this.steer(m, -25, -4, m.vz, 2);
    // It comes up well out to one side, and is hauled in against the tail once it is level.
    const side = Math.sign(foe.z) || 1;
    const up = foe.y > -26;
    if (up) foe.mood = 'busy';
    const goal = { x: -12, y: -1, z: side * (up ? 4 : 24) };
    const { speed } = F.balloon;
    const to = (gap: number, most: number) => Math.max(-most, Math.min(most, gap * 0.6));
    this.steer(m, to(goal.x - foe.x, 3), to(goal.y - foe.y, speed), to(goal.z - foe.z, 4), 0.8);
    foe.heading = side > 0 ? -Math.PI / 2 : Math.PI / 2;
    if (!up || Math.abs(goal.y - foe.y) > 1 || Math.abs(goal.z - foe.z) > 1) return;
    m.busy += STEP;
    if (m.busy < 2.5) return;
    deeds.push({ what: 'boards', foe, engine: -1 });
    [foe.mood, m.since] = ['goes', 0];
  }
}
