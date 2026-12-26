/**
 * The gnomes: a tidy, painted, smug little ship in the same race. She has the same course, waves, wind, squalls
 * and rocks as ours, and the same sail and rudder. Only what goes on aboard her is simplified, to tonnes of
 * water, holes, and what her hands are busy with. She never sinks, and never gives up.
 */
import { BERTH, GATES, MARKS, passes, ROCKS } from './course.ts';
import { liftFor, muzzleOf, toSea } from './gunnery.ts';
import { STEP } from './movement.ts';
import { type Pose, ride, rogueAt, type Sway } from './ocean.ts';
import { headFor, makeFor, progress, type Spot, through } from './pilot.ts';
import type { Ship } from './race.ts';
import { bestBrace, gusting, heelOf, type Rig, rigged, stepRig, windAt, windFrom } from './sails.ts';
import { fend, lieTo } from './seamanship.ts';
import { WRECK } from './shallows.ts';
import { HAWSE, SHIP } from './ship.ts';
import { TUNING } from '../tuning.ts';

const G = TUNING.gnomes;
const B = TUNING.throwers;
const S = TUNING.sailing;
const A = TUNING.anchor;

/** The gnomes' ship. Plain data, sent to browsers. */
export interface Gnomes extends Pose, Omit<Rig, 'gust'> {
  passed: number;
  /** What her hands are busy with, besides sailing her. */
  doing: 'waiting' | 'sailing' | 'pumping' | 'mending' | 'sewing' | 'diving' | 'heaving' | 'home';
  /** Tonnes of water in her, and holes in her. */
  water: number;
  holes: number;
  /** Her anchor, while it is down. */
  anchor: { x: number; z: number; cable: number } | null;
  /** Pieces she has had from the wreck. */
  loot: number;
  /** Seconds into the race that she got home, or 0. */
  home: number;
  /** Have we fired on them? They never fire first. */
  provoked: boolean;
  /** Their own gun, once its port is open: which side of her, and the clock when it goes off. */
  gun: { side: -1 | 1; at: number } | null;
  /** Are they cross enough about our bolts to be sending some back? And how many they ever have. */
  cross: boolean;
  bolts: number;
  /** Are the oars out? */
  rowing: boolean;
}

const turned = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** Everything a step needs, which is more than is sent. */
type Afloat = Gnomes & Rig & { clock: number; storm: number; rogue: Ship['rogue'] };

/** Upwind of the wreck, on the side of it away from the light, so that she comes to lie clear of us. */
export const THEIR_DROP: Spot = (() => {
  const up = TUNING.ocean.waves[0]!.way + Math.PI;
  return { x: WRECK.x + Math.cos(up) * G.upwind - Math.sin(up) * G.beyond, z: WRECK.z + Math.sin(up) * G.upwind + Math.cos(up) * G.beyond };
})();
/** Where she lies before the race, and where she goes when it is over. */
const QUAY = { x: BERTH.x - Math.sin(BERTH.heading) * G.aside, z: BERTH.z + Math.cos(BERTH.heading) * G.aside, heading: BERTH.heading };

const fresh = (): Afloat => ({ ...QUAY, y: 0, pitch: 0, roll: 0, ...rigged(), passed: 0, doing: 'waiting', water: 0, holes: 0, anchor: null, loot: 0, home: 0, provoked: false, gun: null, cross: false, bolts: 0, rowing: false, clock: 0, storm: 0, rogue: null });

export class Rival {
  readonly is: Afloat = fresh();
  private readonly luck: () => number;
  private readonly sway: Sway = { y: 0, pitch: 0, roll: 0 };
  /** Seconds since both ships were let go. */
  private out = 0;
  /** How far off the middle she means to take the next mark, and which mark that is. */
  private line = 0;
  private lined = -1;
  /** The last squall she thought about, and whether she misjudged it. */
  private squall = 0;
  private slipped = false;
  private drenched = 0;
  /** How much of a hole is mended, seconds spent at the wreck and how many she means to, and seconds since we left it. */
  private mended = 0;
  private lain = 0;
  private stay = 0;
  private alone = 0;
  private dived = false;
  private struck = -Infinity;

  constructor(luck: () => number) {
    this.luck = luck;
  }

  reset(): void {
    Object.assign(this.is, fresh());
    Object.assign(this.sway, { y: 0, pitch: 0, roll: 0 });
    this.out = this.line = this.squall = this.drenched = this.mended = this.lain = this.stay = this.alone = 0;
    this.loading = this.speechless = this.battered = this.ducking = this.pricks = this.temper = this.winding = 0;
    this.lined = -1;
    this.slipped = this.dived = false;
    this.struck = -Infinity;
    this.nearest = this.least = Infinity;
    this.leg = this.idle = 0;
    this.clear = false;
    this.tries = 1;
    this.shipped = -Infinity;
  }

  /** Share our sea and weather, and float on it. */
  ride(ours: Ship): void {
    const { is } = this;
    Object.assign(is, { clock: ours.clock, storm: ours.storm, rogue: ours.rogue, gust: ours.gust });
    ride(is, this.sway, is.clock, is.storm, STEP, is.water * TUNING.race.settles, is.rogue, heelOf(is, is.heading, is.clock, is.storm));
  }

  /** Something has gone through her side. */
  knock(): void {
    const { is } = this;
    if (is.clock - this.struck < TUNING.course.mercy) return;
    this.struck = is.clock;
    is.holes++;
  }

  /** We have fired on them, and that will not be forgotten. */
  provoke(): void {
    if (this.is.provoked) return;
    this.is.provoked = true;
    this.loading = 5;
  }
  /** Something of ours has landed: a ball, or something sillier. */
  hit(what: 'hull' | 'sail', ball: boolean): void {
    const { is } = this;
    this.provoke();
    if (!ball) this.speechless = G.speechless;
    else if (what === 'sail') is.torn = 1;
    else {
      is.holes += G.holed;
      this.battered = Math.min(G.battered, this.battered + 1);
    }
  }
  /** One of our bolts has struck her. They keep their heads down for a moment, and enough of them spring a plank. */
  prick(what: 'hull' | 'sail'): void {
    this.sulk();
    this.ducking = B.ducks;
    if (what === 'hull' && ++this.pricks % B.springs === 0 && !this.is.holes) this.is.holes = 1;
  }
  /** Or only come near. Either way they send some back for a while. */
  sulk(): void {
    if (!this.temper) this.winding = B.first;
    this.temper = B.sulks;
  }
  private ducking = 0;
  private pricks = 0;
  /** Seconds until they let it go, and until their next is wound back. */
  private temper = 0;
  private winding = 0;
  private speechless = 0;
  /** Balls that have gone through her side. She is never quite so quick again. */
  private battered = 0;
  private loading = 0;
  /** Lets fly: from where, which way, and how fast she was going. */
  fires: (at: { x: number; y: number; z: number }, way: { x: number; y: number; z: number }, going: { x: number; z: number }, kind: 'ball' | 'bolt') => void = () => {};
  /** The goblins out where they can be seen, in our coordinates. */
  sees: () => { x: number; y: number; z: number }[] = () => [];

  /** Provoked, they shoot back: slowly, only at something abeam and near, and never without a port opening first. */
  private retort(ours: Ship): void {
    const { is } = this;
    const { warns, every, near, far, errs } = G.gun;
    if (!is.provoked || is.home || is.anchor) return void (is.gun = null);
    this.loading = Math.max(0, this.loading - STEP);
    const [dx, dz] = [ours.x - is.x, ours.z - is.z];
    const away = Math.hypot(dx, dz);
    const across = (dz * Math.cos(is.heading) - dx * Math.sin(is.heading)) / away;
    const side = across < 0 ? -1 : 1;
    const able = away > near && away < far && Math.abs(across) > 0.82;
    if (!is.gun) {
      if (able && !this.loading) is.gun = { side, at: is.clock + warns };
      return;
    }
    if (!able || is.gun.side !== side) {
      is.gun = null;
      this.loading = 8;
      return;
    }
    if (is.clock < is.gun.at) return;
    is.gun = null;
    this.loading = every * (0.8 + this.luck() * 0.4);
    const { speed, barrel } = TUNING.guns;
    const at = toSea(is, { x: SHIP.cannons[0]!.x, y: barrel, z: side * Math.abs(muzzleOf(0).z) }, G.size);
    const going = { x: Math.cos(is.heading) * is.speed, z: Math.sin(is.heading) * is.speed };
    // Where we will be by the time it gets there, as near as they can judge.
    const t = away / speed;
    const to = { x: ours.x + (Math.cos(ours.heading) * ours.speed - going.x) * t, z: ours.z + (Math.sin(ours.heading) * ours.speed - going.z) * t };
    const err = () => (this.luck() + this.luck() - 1) * errs;
    const way = Math.atan2(to.z - at.z, to.x - at.x) + err();
    const lift = (liftFor(Math.hypot(to.x - at.x, to.z - at.z), ours.y + 0.9 - at.y, speed) ?? 0.4) + err() * 0.5;
    this.fires(at, { x: Math.cos(way) * Math.cos(lift), y: Math.sin(lift), z: Math.sin(way) * Math.cos(lift) }, going, 'ball');
  }

  /** Bolts are answered with bolts: at some goblin on deck, or the ship if there is none, until they have got over it. */
  private snipe(ours: Ship): void {
    const { is } = this;
    this.ducking = Math.max(0, this.ducking - STEP);
    this.temper = is.home || is.anchor ? 0 : Math.max(0, this.temper - STEP);
    is.cross = this.temper > 0;
    if (!is.cross) return;
    this.winding = Math.max(0, this.winding - STEP);
    const away = Math.hypot(ours.x - is.x, ours.z - is.z);
    if (this.winding || this.ducking > B.ducks - 1 || away < B.near || away > B.far) return;
    const side = (ours.z - is.z) * Math.cos(is.heading) - (ours.x - is.x) * Math.sin(is.heading) < 0 ? -1 : 1;
    const from = SHIP.throwers.filter((t) => Math.sign(t.z) === side);
    const at = toSea(is, from[is.bolts % from.length]!, G.size);
    const seen = this.sees();
    const mark = seen[Math.floor(this.luck() * seen.length)];
    const goal = toSea(ours, mark ? { x: mark.x, y: mark.y + 0.6, z: mark.z } : { x: this.luck() * 8 - 4, y: 1.2, z: 0 });
    const going = { x: Math.cos(is.heading) * is.speed, z: Math.sin(is.heading) * is.speed };
    const t = Math.hypot(goal.x - at.x, goal.z - at.z) / B.speed;
    const [dx, dz] = [goal.x + (Math.cos(ours.heading) * ours.speed - going.x) * t - at.x, goal.z + (Math.sin(ours.heading) * ours.speed - going.z) * t - at.z];
    const err = () => (this.luck() + this.luck() - 1) * B.errs;
    const way = Math.atan2(dz, dx) + err();
    const lift = (liftFor(Math.hypot(dx, dz), goal.y - at.y, B.speed) ?? 0.5) + err();
    is.bolts++;
    this.winding = B.every[0]! + this.luck() * (B.every[1]! - B.every[0]!);
    this.fires(at, { x: Math.cos(way) * Math.cos(lift), y: Math.sin(lift), z: Math.sin(way) * Math.cos(lift) }, going, 'bolt');
  }

  step(ours: Ship, crew: number): void {
    const { is } = this;
    this.out += STEP;
    // It would hardly be sporting to start without us.
    if (is.doing === 'waiting' && ours.speed < 0.8 && ours.passed === 0 && this.out < G.patience) return;
    this.toil(ours);
    this.retort(ours);
    this.snipe(ours);
    this.speechless = Math.max(0, this.speechless - STEP);
    if (is.doing === 'home' && Math.hypot(is.x - QUAY.x, is.z - QUAY.z) < 14) return void Object.assign(is, { speed: 0, turning: 0, sail: 0, wheel: 0 });
    const from = { x: is.x, z: is.z };
    const to = this.goal();
    const by = is.anchor ? 0 : headFor(is, to, this.slipped ? null : is.rogue, this.shy(ours));
    const off = is.anchor ? 0 : by - is.turning * 1.3;
    const { set, swing } = this.trim(to);
    stepRig(is, is.heading, is.clock, is.storm, off > 0.05 ? 1 : off < -0.05 ? -1 : 0, { set: set > 0.03 ? 1 : set < -0.03 ? -1 : 0, swing: swing > 0.05 ? 1 : swing < -0.05 ? -1 : 0 }, is.water);
    this.row(to, turned(by));
    is.heading += is.turning * STEP;
    const { way, strong } = windAt(is.clock, is.storm, is.gust);
    const lee = S.leeway * strong;
    const pace = this.pace(ours, crew);
    is.x += (Math.cos(is.heading) * is.speed * pace + Math.cos(way) * lee) * STEP;
    is.z += (Math.sin(is.heading) * is.speed * pace + Math.sin(way) * lee) * STEP;
    if (is.anchor) lieTo(is, is.anchor, from);
    fend(is, () => this.knock(), G.size);
    this.drop(to);
    if (is.passed >= MARKS.length || !passes(MARKS[is.passed]!, from, is)) return;
    is.passed++;
    if (is.passed === MARKS.length) is.home = this.out;
  }

  /** Getting nowhere, against a rock or going round in circles, they put out oars: slow, but she turns on the spot. */
  private row(to: Spot, by: number): void {
    const { is } = this;
    if (is.anchor) return this.ship();
    // Metres still to go, to whatever is next.
    const left = this.diving || is.home ? Math.hypot(to.x - is.x, to.z - is.z) : -progress(is);
    const leg = this.diving ? -1 : is.passed;
    if (leg !== this.leg || left < this.least - (this.is.rowing ? G.oars.clear * this.tries : 4)) {
      // Going through a gate under oars is not the same as being clear of whatever she was on.
      this.clear = leg === this.leg || !this.is.rowing;
      [this.leg, this.least, this.idle] = [leg, left, 0];
    } else this.idle += STEP;
    if (!this.is.rowing && this.idle >= G.oars.after) {
      // Back on the same rock already? Then further, this time.
      this.tries = is.clock - this.shipped < 60 ? this.tries + 1 : 1;
      [this.is.rowing, this.clear] = [true, false];
    }
    // Once out, they stay out until she is well clear, and pointing the right way.
    if (this.is.rowing && this.clear && Math.abs(by) < 0.6) return this.ship();
    if (!this.is.rowing) return;
    is.speed += (G.oars.speed * Math.max(0, Math.cos(by)) - is.speed) * STEP;
    is.turning = Math.max(-G.oars.turns, Math.min(G.oars.turns, by * 1.5));
  }
  /** Oars in. */
  private ship(): void {
    if (this.is.rowing) this.shipped = this.is.clock;
    this.is.rowing = false;
    this.idle = 0;
  }
  /** Times running that the oars have come out, and when they were last put away. */
  private tries = 1;
  private shipped = -Infinity;
  private clear = false;
  private leg = 0;
  private least = Infinity;
  private idle = 0;

  /** Far ahead she takes it easy, and far behind she makes an effort. */
  private pace(ours: Ship, crew: number): number {
    const lead = Math.max(-1, Math.min(1, (progress(this.is) - progress(ours)) / G.within));
    return G.pace[crew - 1]! * (this.speechless ? G.dawdles : this.ducking ? B.dawdles : 1) * (1 - this.battered * G.batters) * (1 - lead * (lead > 0 ? G.eases : G.hurries));
  }

  /** Our ship is one more thing to go round. She gives way, with a good deal of tutting. */
  private shy(ours: Ship): { x: number; z: number; r: number }[] {
    // Under oars she can squeeze by closer.
    const rocks = this.is.rowing ? ROCKS.map(({ x, z, r }) => ({ x, z, r: r - G.oars.closer })) : ROCKS;
    return Math.hypot(ours.x - this.is.x, ours.z - this.is.z) < 70 ? [...rocks, { x: ours.x, z: ours.z, r: 3 }] : rocks;
  }

  private goal(): Spot {
    const { is } = this;
    if (is.home) return QUAY;
    if (this.diving) return THEIR_DROP;
    if (this.lined !== is.passed) {
      this.lined = is.passed;
      this.line = (this.luck() * 2 - 1) * G.line;
    }
    return this.is.rowing ? through(is, is.passed) : makeFor(is, is.passed, this.line);
  }

  /** Let go her anchor, once she is where she wants it or has begun to pass it. */
  private drop(to: Spot): void {
    const { is } = this;
    if (is.anchor || !this.diving) return;
    const bow = { x: is.x + Math.cos(is.heading) * HAWSE, z: is.z + Math.sin(is.heading) * HAWSE };
    const far = Math.hypot(bow.x - to.x, bow.z - to.z);
    const past = far < 26 && far > this.nearest + 0.5;
    this.nearest = Math.min(this.nearest, far);
    if (far > 7 && !past) return;
    is.anchor = { ...bow, cable: 2 };
    this.lain = 0;
    this.stay = G.stay[0]! + this.luck() * (G.stay[1]! - G.stay[0]!);
  }
  private nearest = Infinity;

  /** Is the wreck the next thing? */
  private get diving(): boolean {
    return !this.dived && this.is.passed > GATES.length;
  }

  /** How much more or less sail she wants, and how much further round. */
  private trim(to: Spot): { set: number; swing: number } {
    const { is } = this;
    const { way, strong } = windAt(is.clock, is.storm, is.gust);
    if (is.gust && is.gust.id !== this.squall) {
      this.squall = is.gust.id;
      this.slipped = this.luck() < G.slips * is.storm;
    }
    if (!is.gust) this.slipped = false;
    const soon = is.gust && is.clock > is.gust.at - 6 && !this.slipped ? S.gust.adds * (1 - gusting(is.gust, is.clock)) : 0;
    let most = this.slipped ? 1 : Math.min(1, (0.88 * S.holds) / (strong + soon) ** 2);
    if (is.doing === 'pumping' || is.doing === 'mending') most = Math.min(most, G.busy);
    const near = Math.hypot(to.x - is.x, to.z - is.z);
    if (is.anchor || this.is.rowing) most = 0;
    else if ((this.diving || is.home) && near < 45) most = Math.min(most, 0.25);
    return { set: most - is.sail, swing: bestBrace(windFrom(is.heading, way)) - is.brace };
  }

  /** The sea coming aboard, and what the gnomes do about that and everything else. */
  private toil(ours: Ship): void {
    const { is } = this;
    const [start, stop, full] = G.wet as [number, number, number];
    const beam = Math.abs(Math.sin(TUNING.ocean.waves[0]!.way - is.heading));
    is.water += (G.ships * is.storm ** 2 * (G.ends + (1 - G.ends) * beam) * (is.anchor ? TUNING.anchor.eases : 1) + is.holes * G.pours) * STEP;
    const { rogue } = is;
    if (rogue && rogue.id !== this.drenched && is.clock >= rogue.at) {
      this.drenched = rogue.id;
      if (rogueAt(rogue, is.x, is.z, is.clock) > rogue.high * 0.3) is.water += G.drenched * Math.abs(Math.sin(rogue.way - is.heading));
    }
    if (this.luck() < (STEP / G.springs) * is.storm) is.holes++;

    const wet = is.water > (is.doing === 'pumping' ? stop : start);
    if (is.water > stop) is.water -= G.pumps * (wet ? 1 : 0.4) * STEP;
    is.water = Math.max(0, Math.min(full, is.water));
    if (is.holes && (this.mended += STEP / G.mends) >= 1) {
      this.mended = 0;
      is.holes--;
    }
    if (is.torn) is.torn = Math.max(0, is.torn - STEP / S.mendSeconds);
    const down = is.anchor && this.lie(ours);
    is.doing = is.home ? 'home' : down ? down : is.torn ? 'sewing' : is.holes ? 'mending' : wet ? 'pumping' : 'sailing';
  }

  /** At the wreck: down, about her business, and up again. */
  private lie(ours: Ship): 'diving' | 'heaving' {
    const anchor = this.is.anchor!;
    this.lain += STEP;
    // Once we have been and gone there is not a moment to lose.
    const gone = this.is.loot > 0 && ours.passed > GATES.length && ours.anchor.is !== 'down' && progress(ours) > progress(this.is) + 40;
    this.alone = gone ? this.alone + STEP : 0;
    if (this.lain < this.stay && this.alone < G.follows) {
      anchor.cable = Math.min(A.scope, anchor.cable + A.runs * STEP);
      this.is.loot = Math.floor(Math.max(0, this.lain - 20) / G.each) + 1;
      return 'diving';
    }
    anchor.cable -= A.heaves * 2 * STEP;
    if (anchor.cable < 1.5) {
      this.is.anchor = null;
      this.dived = true;
    }
    return 'heaving';
  }
}

const round = (n: number, places = 1000) => Math.round(n * places) / places;
/** What browsers are sent of her. The weather is ours. */
export const gnomesSent = (g: Gnomes): Gnomes => ({
  x: round(g.x), z: round(g.z), y: round(g.y), heading: round(g.heading, 1e4), pitch: round(g.pitch, 1e4), roll: round(g.roll, 1e4),
  speed: round(g.speed), turning: round(g.turning), wheel: round(g.wheel), sail: round(g.sail), brace: round(g.brace), fray: round(g.fray, 100), torn: round(g.torn),
  passed: g.passed, doing: g.doing, water: round(g.water, 10), holes: g.holes, anchor: g.anchor && { x: round(g.anchor.x, 100), z: round(g.anchor.z, 100), cable: round(g.anchor.cable, 100) }, loot: g.loot, home: round(g.home, 10), provoked: g.provoked, gun: g.gun && { side: g.gun.side, at: round(g.gun.at, 100) }, cross: g.cross, bolts: g.bolts, rowing: g.rowing,
});
