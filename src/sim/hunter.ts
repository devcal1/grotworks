/**
 * The thing that listens. It cannot see: it goes by the noise the sub makes. It comes to a noise
 * curious, hunts if the noise goes on, and loses interest in silence. Everything it does is
 * announced by a call, and it never rams without a call of its own first. A goblin swimming outside
 * makes noise too, and is a good deal easier to swallow: it stalks, calls, and lunges.
 */
import { TUNING } from '../tuning.ts';
import { clearance, groundAt } from './seafloor.ts';
import type { Craft, Strike } from './craft.ts';
import { HULL } from './hull.ts';
import { STEP } from './movement.ts';

const H = TUNING.hunter;
const S = TUNING.stalker;
const D = TUNING.lures.drummer;

export type Temper = 'away' | 'curious' | 'hunting' | 'losing' | 'stalking' | 'fooled';
export type Call = Exclude<Temper, 'away'> | 'charge' | 'scrape' | 'lunge' | 'stung';
type Act = 'come' | 'circle' | 'pass' | 'brush' | 'windup' | 'charge' | 'recover' | 'leave' | 'stalk' | 'poise' | 'lunge' | 'worry';

/** Plain data, sent to browsers as it is. */
export interface Hunter {
  /** Its head, in the world. The rest of it trails behind. */
  x: number; y: number; z: number;
  vx: number; vy: number; vz: number;
  /** Radians clockwise from +X, like the sub's. Never wrapped. */
  heading: number;
  mood: Temper;
  act: Act;
  /** How sure it is that there is something here, 0 to 1. */
  interest: number;
  /** The last sound it made. `id` counts up. */
  call: { id: number; kind: Call };
  /** The player it is after, or -1. */
  prey: number;
}

/** A goblin outside, as the hunter hears it: the middle of its body, and how loud it is. */
export interface Quarry { id: number; x: number; y: number; z: number; vx: number; vy: number; vz: number; noise: number }

type Local = { ahead: number; up: number; aside: number };
type Place = { x: number; y: number; z: number };

/** Where something in the world is from the middle of the sub. `ahead` and `aside` are the goblins' x and z. */
export function fromSub(c: Pick<Craft, 'x' | 'y' | 'z' | 'heading'>, p: Place): Local {
  const [cos, sin] = [Math.cos(c.heading), Math.sin(c.heading)];
  const [dx, dz] = [p.x - c.x, p.z - c.z];
  return { ahead: dx * cos + dz * sin, up: p.y - c.y, aside: -dx * sin + dz * cos };
}
function inWorld(c: Craft, l: Local): Place {
  const [cos, sin] = [Math.cos(c.heading), Math.sin(c.heading)];
  return { x: c.x + l.ahead * cos - l.aside * sin, y: c.y + l.up, z: c.z + l.ahead * sin + l.aside * cos };
}

export const awayFrom = (h: Place, c: Place) => Math.hypot(h.x - c.x, h.y - c.y, h.z - c.z);

/** How strongly it is felt aboard, 0 to 1: flames gutter and ears go flat. */
export function menace(h: Hunter, c: Craft): number {
  if (h.mood === 'away') return 0;
  const t = Math.max(0, Math.min(1, (H.feltFrom - awayFrom(h, c)) / (H.feltFrom - H.feltFully)));
  return t * t * (3 - 2 * t) * { curious: 0.55, hunting: 1, losing: 0.4, stalking: 0.75, fooled: 0.5 }[h.mood];
}

/** Is there only water between two places? */
export function openWater(a: Place, b: Place): boolean {
  const far = awayFrom(a, b);
  for (let d = 2; d < far; d += 3) {
    const t = d / far;
    if (groundAt(a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t) > a.y + (b.y - a.y) * t - 0.5) return false;
  }
  return true;
}

/** How much of the way round the sub is close rock, 0 to 1. Tucked in, it is harder to hear. */
export function shelter(c: Place): number {
  let shut = 0;
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    for (const far of [9, H.snug]) if (groundAt(c.x + Math.cos(a) * far, c.z + Math.sin(a) * far) > c.y - 1) { shut++; break; }
  }
  return shut / 16;
}

const between = ([low, high]: number[], random: () => number) => low! + random() * (high! - low!);
/** What it does while it hunts, in order, before it rams. */
const HUNT: Act[] = ['circle', 'brush', 'circle', 'pass', 'windup'];
const CURIOUS: Act[] = ['circle', 'pass'];

export class Prowler {
  readonly is: Hunter = { x: 0, y: -500, z: 0, vx: 0, vy: 0, vz: 0, heading: 0, mood: 'away', act: 'leave', interest: 0, call: { id: 0, kind: 'losing' }, prey: -1 };
  /** The drummer it has its teeth in, for this step only. */
  mauling: number | null = null;
  /** Who it has just caught, for this step only. */
  caught: number | null = null;
  /** How sure it is of each diver, 0 to 1. */
  private readonly scent = new Map<number, number>();
  private readonly random: () => number;
  /** Seconds at the present act, and how long it is meant to last. */
  private spent = 0;
  private long = 0;
  private plan = 0;
  private callIn = 0;
  /** Which way round it goes, and where on the circle it is. */
  private spin = 1;
  private angle = 0;
  /** For passing along the hull: which end it starts from, which side, and how far through. */
  private end = 1;
  private side = 1;
  /** Where its prey was when it leapt out of the way of a charge. */
  private fooled: Place | null = null;
  private crossing = false;
  private touched = false;
  /** Where it gathers itself before a charge: a direction in the world, and how far out. */
  private run = { x: 1, z: 0, far: 0 };

  constructor(random: () => number) {
    this.random = random;
  }

  /** How quickly noise rouses it, as a multiple of the usual. */
  private eager = 1;
  /** One step. `welcome` is whether the director will have it now. `drum` is something louder than any sub. Returns the blow if it rams. */
  step(c: Craft, noise: number, welcome: boolean, divers: Quarry[] = [], eager = 1, drum: (Place & { id: number }) | null = null): Strike | null {
    this.eager = eager;
    const h = this.is;
    this.caught = this.mauling = null;
    this.listen(c, noise + (h.mood === 'away' && drum ? D.noise : 0) + divers.reduce((sum, d) => sum + d.noise, 0) * S.draw);
    if (h.mood === 'away') {
      if (!welcome) h.interest = Math.min(h.interest, H.comeAt * 0.8);
      else if (h.interest >= H.comeAt) this.arrive(c);
      return null;
    }
    this.spent += STEP;
    const far = awayFrom(h, c);
    // Once it has begun to charge, nothing will turn it aside.
    if (drum && h.act !== 'charge' && h.act !== 'recover' && awayFrom(h, drum) < D.hearing) return this.worry(c, drum);
    if (h.mood === 'fooled') this.forget(D.leaves);
    this.sniff(divers);
    const prey = divers.find((d) => d.id === h.prey);
    if (h.mood === 'stalking') {
      if (!prey || this.scent.get(prey.id)! < S.loseAt) this.giveUp();
      else {
        if (h.act === 'stalk' && (this.callIn -= STEP) <= 0) this.call('stalking');
        this.stalk(c, prey);
        return null;
      }
    }
    if (h.mood !== 'hunting' && h.interest >= H.huntAt && far < H.closeBy * 1.6) this.feel('hunting');
    else if (h.mood === 'hunting' && h.interest < H.loseAt) this.feel('losing');
    else if (h.mood === 'curious' && h.interest < H.boredAt) this.feel('losing');
    if (h.mood === 'losing' && h.interest < 0.05 && (far > H.goneAt || this.spent > 45)) {
      h.mood = 'away';
      h.y = -500;
      return null;
    }
    if (h.act !== 'windup' && h.act !== 'charge' && (this.callIn -= STEP) <= 0) this.call(h.mood);
    return this.act(c, far);
  }

  private listen(c: Craft, noise: number): void {
    const h = this.is;
    const far = h.mood === 'away' ? H.farEar : awayFrom(h, c);
    let heard = noise / (1 + (far / H.hearing) ** 2);
    if (h.mood !== 'away') {
      heard *= 1 - H.muffled * shelter(c);
      if (far > 20 && !openWater(h, c)) heard *= 1 - H.muffled;
    }
    const over = heard - H.quiet;
    h.interest = Math.max(0, Math.min(1, h.interest + (over > 0 ? over * H.rouse * this.eager : (over / H.quiet) * H.forget) * STEP));
    // Having come this far, it will at least have a look.
    if (h.act === 'come' && h.mood === 'curious') h.interest = Math.max(h.interest, H.comeAt);
  }

  /** Listen for divers, and turn on one it is sure of. */
  private sniff(divers: Quarry[]): void {
    const h = this.is;
    for (const id of this.scent.keys()) if (!divers.some((d) => d.id === id)) this.scent.delete(id);
    let best: Quarry | null = null;
    for (const d of divers) {
      const heard = d.noise / (1 + (awayFrom(h, d) / S.hearing) ** 2) * (openWater(h, d) ? 1 : S.muffled);
      const over = heard - S.quiet;
      const scent = Math.max(0, Math.min(1, (this.scent.get(d.id) ?? 0) + (over > 0 ? over * S.rouse * this.eager : -S.forget) * STEP));
      this.scent.set(d.id, scent);
      if (scent > (best ? this.scent.get(best.id)! : S.noticeAt)) best = d;
    }
    // Once it has drawn back to ram the sub, nothing small distracts it.
    if (!best || h.mood === 'stalking' || h.act === 'windup' || h.act === 'charge' || h.act === 'recover') return;
    h.prey = best.id;
    this.feel('stalking');
    this.begin('stalk');
  }

  /** Straight at the thing that drums, and then all over it. */
  private worry(c: Craft, drum: Place & { id: number }): null {
    const h = this.is;
    if (h.mood !== 'fooled') {
      h.prey = -1;
      this.scent.clear();
      this.feel('fooled');
      this.begin('worry');
    }
    const far = awayFrom(h, drum);
    if (far < D.bite) this.mauling = drum.id;
    if ((this.callIn -= STEP) <= 0) this.call('fooled');
    // Shaking it from side to side, as a dog does a slipper.
    const shake = far < D.bite * 2 ? Math.sin(this.spent * 5) * 1.5 : 0;
    this.swim({ x: drum.x - Math.sin(h.heading) * shake, y: drum.y, z: drum.z + Math.cos(h.heading) * shake }, D.speed, 1.8, c, 'lunge');
    return null;
  }

  /** Off it goes, as good as having never been sure. */
  private forget(sure: number): void {
    const h = this.is;
    h.interest = Math.min(h.interest, sure);
    h.prey = -1;
    this.scent.clear();
    this.feel('losing');
  }

  /** The hull has bitten back. True if it was there to feel it. */
  sting(): boolean {
    const h = this.is;
    if (h.mood === 'away') return false;
    this.forget(TUNING.pulse.leaves);
    this.call('stung');
    h.vx *= -0.6;
    h.vz *= -0.6;
    // Off at once, without casting about.
    this.spent = H.lingerSeconds;
    return true;
  }

  private giveUp(): void {
    this.is.prey = -1;
    this.scent.clear();
    this.feel('losing');
  }

  /** After one diver: round and round, nearer each time, then a call, then all at once. */
  private stalk(c: Craft, d: Quarry): void {
    const h = this.is;
    const far = awayFrom(h, d);
    if (h.act === 'stalk') {
      const [wide, near] = S.circle as [number, number];
      const reach = wide + (near - wide) * Math.min(1, this.spent / this.long);
      this.angle += (this.spin * S.speed.stalk * STEP) / reach;
      this.swim({ x: d.x + Math.cos(this.angle) * reach, y: d.y + Math.sin(this.angle * 1.3) * 2.5, z: d.z + Math.sin(this.angle) * reach }, S.speed.stalk * 1.2, 1.5, c, 'free');
      if (this.spent > this.long && far < wide * 1.4 && openWater(h, d)) {
        this.begin('poise');
        this.call('lunge');
      }
    } else if (h.act === 'poise') {
      // Hangs off at a distance, facing its meal.
      const [x, z] = [(h.x - d.x) / far, (h.z - d.z) / far];
      this.swim({ x: d.x + x * S.poiseAt, y: d.y, z: d.z + z * S.poiseAt }, S.speed.stalk, 1.8, c, 'free');
      if (this.spent > S.warnSeconds) this.begin(openWater(h, d) ? 'lunge' : 'stalk');
    } else {
      this.swim({ x: d.x + d.vx * 0.3, y: d.y + d.vy * 0.3, z: d.z + d.vz * 0.3 }, S.speed.lunge, 2, c, 'lunge');
      if (far < S.bite) {
        this.caught = d.id;
        h.interest = Math.min(h.interest, H.boredAt);
        this.giveUp();
        // Straight off into the dark with it.
        this.spent = H.lingerSeconds;
      } else if (this.spent > S.lungeSeconds) {
        this.scent.set(d.id, Math.max(0, this.scent.get(d.id)! - S.missed));
        this.begin('stalk');
      }
    }
  }

  private call(kind: Call): void {
    const h = this.is;
    h.call = { id: h.call.id + 1, kind };
    if (h.mood !== 'away') this.callIn = H.calls[h.mood] * (0.85 + this.random() * 0.3);
  }

  private feel(mood: Exclude<Temper, 'away'>): void {
    const h = this.is;
    h.mood = mood;
    this.plan = -1;
    this.call(mood);
    if (mood === 'losing') this.begin('leave');
  }

  /** Out of the dark, from any side with room for it. */
  private arrive(c: Craft): void {
    const h = this.is;
    let best = -Infinity;
    for (let i = 0; i < 6; i++) {
      const way = this.random() * Math.PI * 2;
      const [x, z] = [c.x + Math.cos(way) * H.arriveFrom, c.z + Math.sin(way) * H.arriveFrom];
      const room = Math.min(12, c.y - groundAt(x, z));
      if (room <= best) continue;
      best = room;
      Object.assign(h, { x, z, y: Math.max(c.y, groundAt(x, z) + 6), heading: way + Math.PI });
    }
    Object.assign(h, { vx: 0, vy: 0, vz: 0, interest: Math.max(h.interest, H.comeAt) });
    this.feel('curious');
    this.begin('come');
  }

  private begin(act: Act, c?: Craft): void {
    const h = this.is;
    h.act = act;
    this.spent = 0;
    this.crossing = this.touched = false;
    this.fooled = null;
    if (act === 'stalk') {
      this.long = between(S.circleSeconds, this.random);
      this.angle = this.random() * Math.PI * 2;
      this.spin = this.random() < 0.5 ? 1 : -1;
    }
    if (!c) return;
    const at = fromSub(c, h);
    if (act === 'circle' || act === 'recover') {
      this.long = act === 'recover' ? H.recoverSeconds : between(h.mood === 'hunting' ? H.circleSeconds : H.wonderSeconds, this.random);
      this.angle = Math.atan2(at.aside / 0.55, at.ahead);
      // Carry on whichever way it is already going.
      this.spin = at.ahead * (-h.vx * Math.sin(c.heading) + h.vz * Math.cos(c.heading)) - at.aside * (h.vx * Math.cos(c.heading) + h.vz * Math.sin(c.heading)) >= 0 ? 1 : -1;
    }
    if (act === 'pass' || act === 'brush') {
      this.end = at.ahead >= 0 ? 1 : -1;
      const free = [Math.sign(at.aside) || 1, -Math.sign(at.aside) || -1].find((side) => [-10, 0, 10].every((ahead) => {
        const p = inWorld(c, { ahead, up: 0, aside: side * (this.beside() + 1) });
        return groundAt(p.x, p.z) < c.y - 1.5;
      }));
      if (!free) return this.begin('circle', c);
      this.side = free;
    }
    if (act === 'windup') {
      // From the open side with the longest run at the sub. Rock all round, and it cannot.
      let best = 0;
      for (let i = 0; i < 16; i++) {
        const a = (i / 16) * Math.PI * 2;
        const [x, z] = [Math.cos(a), Math.sin(a)];
        let run = 0;
        while (run < H.runUp && groundAt(c.x + x * (run + 5), c.z + z * (run + 5)) < c.y - 2) run += 2;
        const score = run * (0.75 + this.random() * 0.25);
        if (run >= H.leastRun && score > best) [best, this.run] = [score, { x, z, far: run }];
      }
      if (!best) return this.begin('circle', c);
      this.call('charge');
    }
  }

  /** How far to the side of the sub's middle it goes along the hull. */
  private beside(): number {
    return HULL.radius + (this.is.act === 'brush' ? H.girth + 0.2 : H.passAt);
  }

  private next(c: Craft): void {
    const plan = this.is.mood === 'hunting' ? HUNT : CURIOUS;
    this.plan = (this.plan + 1) % plan.length;
    this.begin(plan[this.plan]!, c);
  }

  private act(c: Craft, far: number): Strike | null {
    const h = this.is;
    const hunting = h.mood === 'hunting';
    const pace = hunting ? H.speed.hunting : H.speed.curious;
    switch (h.act) {
      case 'come': {
        if (far < H.closeBy) this.next(c);
        else this.travel(Math.atan2(c.z - h.z, c.x - h.x), c.y, H.speed.come);
        return null;
      }
      case 'leave': {
        // Casts about for a while before giving up.
        if (this.spent < H.lingerSeconds) this.circle(c, 1.25, H.speed.curious);
        else this.travel(Math.atan2(h.z - c.z, h.x - c.x), h.y, H.speed.come);
        return null;
      }
      case 'circle':
      case 'recover': {
        this.circle(c, h.act === 'recover' ? 1.3 : hunting ? 0.72 : 1, pace);
        if (this.spent > this.long) this.next(c);
        return null;
      }
      case 'pass':
      case 'brush': {
        const ahead = this.end * (this.crossing ? -19 : 17);
        const to = inWorld(c, { ahead, up: 0, aside: this.side * this.beside() });
        this.swim(to, pace, 1.8, c);
        const at = fromSub(c, h);
        if (!this.crossing && Math.abs(at.ahead - ahead) < 4 && Math.abs(at.aside - this.side * this.beside()) < 3) this.crossing = true;
        if (h.act === 'brush' && this.crossing && !this.touched && Math.abs(at.ahead) < 8 && Math.abs(at.aside) < this.beside() + 1) {
          this.touched = true;
          this.call('scrape');
        }
        if ((this.crossing && at.ahead * this.end < -15) || this.spent > 16) this.next(c);
        return null;
      }
      case 'windup': {
        const { x, z, far: out } = this.run;
        const from = { x: c.x + x * out, y: c.y, z: c.z + z * out };
        this.swim(from, H.speed.hunting * 1.3, 1.5, c);
        if (this.spent > H.warnSeconds && awayFrom(h, from) < 6 && openWater(h, c)) this.begin('charge');
        else if (this.spent > H.warnSeconds + 12) this.next(c);
        return null;
      }
      case 'charge': {
        // A leap leaves it charging at where she was.
        if (c.leapt < TUNING.trades.leap.fools) this.fooled ??= { x: c.x, y: c.y, z: c.z };
        if (this.fooled) {
          this.swim(this.fooled, H.speed.charge, 2.2, undefined, 'lunge');
          if (awayFrom(h, this.fooled) < 2.5) {
            h.interest = Math.min(h.interest, H.afterwards);
            this.plan = -1;
            this.begin('recover', c);
            return null;
          }
        } else this.swim(c, H.speed.charge, 2.2, c, 'headlong');
        if (this.spent > 12) this.next(c);
        return this.hit(c);
      }
      // Those are for divers. See `stalk`.
      default: return null;
    }
  }

  /** Has it reached the hull? */
  private hit(c: Craft): Strike | null {
    const h = this.is;
    const { ahead, up, aside } = fromSub(c, h);
    if ((ahead / (HULL.long + 0.8)) ** 2 + (up ** 2 + aside ** 2) / (HULL.radius + 0.9) ** 2 > 1) return null;
    const out = 1 / Math.max(0.1, Math.hypot(ahead / HULL.long, up / HULL.radius, aside / HULL.radius));
    if (!c.moored) {
      const speed = Math.hypot(h.vx, h.vz) || 1;
      c.vx += (h.vx / speed) * H.shove;
      c.vz += (h.vz / speed) * H.shove;
      c.turning += (Math.sign(ahead * aside) || 1) * -0.06 * Math.min(1, Math.abs(ahead) / 6);
    }
    h.vx *= -0.3;
    h.vz *= -0.3;
    h.interest = Math.min(h.interest, H.afterwards);
    this.plan = -1;
    this.begin('recover', c);
    return { x: ahead * out, y: up * out + HULL.axis, z: aside * out, hard: H.blow };
  }

  private circle(c: Craft, wide: number, speed: number): void {
    const [long, across] = [H.circle[0]! * wide, H.circle[1]! * wide];
    this.angle += (this.spin * speed * STEP) / ((long + across) / 2);
    let to: Place = c;
    // Closer in where rock is close.
    for (let k = 1; k > 0.45; k -= 0.1) {
      to = inWorld(c, { ahead: Math.cos(this.angle) * Math.max(17, long * k), up: Math.sin(this.angle * 1.7) * 2.5, aside: Math.sin(this.angle) * Math.max(HULL.radius + H.girth + 1.5, across * k) });
      if (groundAt(to.x, to.z) < to.y - H.girth - 1) break;
    }
    this.swim(to, speed * 1.25, 1.6, c);
  }

  /** Across open country: as near to the wanted way as the rock allows, and over whatever is low. */
  private travel(way: number, y: number, speed: number): void {
    const h = this.is;
    let go = way;
    for (let k = 0; k < 13; k++) {
      go = way + Math.ceil(k / 2) * (k % 2 ? 1 : -1) * 0.25;
      if ([6, 12, 18, 24].every((far) => groundAt(h.x + Math.cos(go) * far, h.z + Math.sin(go) * far) < Math.max(y, h.y) + far * 0.3)) break;
    }
    const to = { x: h.x + Math.cos(go) * 12, z: h.z + Math.sin(go) * 12 };
    this.swim({ ...to, y: Math.max(y, groundAt(to.x, to.z) + 5, groundAt(h.x, h.z) + 5) }, speed, 1.2);
  }

  /** Swim towards a place, which may be moving with the sub, without going into rock or through the hull. */
  private swim(to: Place, speed: number, grip: number, c?: Craft, how: 'beside' | 'headlong' | 'free' | 'lunge' = 'beside'): void {
    const h = this.is;
    const [dx, dy, dz] = [to.x - h.x, to.y - h.y, to.z - h.z];
    const far = Math.hypot(dx, dy, dz) || 1;
    const go = how === 'headlong' || how === 'lunge' ? speed : Math.min(speed, far * 1.5);
    const turn = 1 - Math.exp(-grip * STEP);
    // Near the sub it keeps pace with it. After a diver it does not care what the sub does.
    const pace = how === 'beside' || how === 'headlong' ? c : undefined;
    h.vx += ((dx / far) * go + (pace?.vx ?? 0) - h.vx) * turn;
    h.vy += ((dy / far) * go + (pace?.vy ?? 0) - h.vy) * turn;
    h.vz += ((dz / far) * go + (pace?.vz ?? 0) - h.vz) * turn;
    h.x += h.vx * STEP;
    h.y = Math.min(-3, h.y + h.vy * STEP);
    h.z += h.vz * STEP;
    const { gap, nx, ny, nz } = clearance(h.x, h.y, h.z);
    if (gap < H.girth) {
      const out = Math.min(H.girth - gap, 0.6);
      h.x += nx * out;
      h.y += ny * out;
      h.z += nz * out;
    }
    if (c && how !== 'headlong') {
      // Slide round the hull rather than through it.
      const at = fromSub(c, h);
      const near = Math.hypot(at.ahead / (HULL.long + H.girth), at.up / (HULL.radius + H.girth), at.aside / (HULL.radius + H.girth));
      if (near < 1) Object.assign(h, inWorld(c, { ahead: at.ahead / Math.max(near, 0.2), up: at.up / Math.max(near, 0.2), aside: at.aside / Math.max(near, 0.2) }));
    }
    const way = Math.atan2(h.vz, h.vx) - h.heading;
    if (Math.hypot(h.vx, h.vz) > 0.4) h.heading += Math.atan2(Math.sin(way), Math.cos(way)) * (1 - Math.exp(-3 * STEP));
  }
}
