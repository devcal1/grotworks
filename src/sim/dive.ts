/** The dive: the sub's engine, air and suits, what lives in the sea, and what is brought up from it. */
import { TUNING } from '../tuning.ts';
import { burn, type Craft, type Hands, handle, hasSteam, launch, leap, listen, openValve, MIDDLE, powerOf, sendPing, stepCraft, type Strike } from './craft.ts';
import { Director } from './director.ts';
import { aboard, canLeave, DEEP, deepAt, type Waters, LOCK_STEPS, hullGap, splash, toLocal, toWorld, WAIST } from './diving.ts';
import { Fires, inSmoke } from './fire.ts';
import { calmed, countOf, doing, jetAt } from './geysers.ts';
import { breathOf, type Colossus, Watcher } from './giant.ts';
import { fromSub, type Hunter, Prowler, type Quarry } from './hunter.ts';
import { ASHORE, HULL } from './hull.ts';
import { BURNT, carriedAt, type Loose } from './loose.ts';
import { LOW, POT, SUB } from './level.ts';
import { breathe, type Cause, used } from './lungs.ts';
import type { Mission } from './mission.ts';
import { BUTTON, STEP } from './movement.ts';
import { type Octopus, octopusAt, Octopuses, SEATS } from './octopus.ts';
import { canPulse, discharge, drowned, freshGrid, type Grid, LAMPS, live, mend, PUMP, SCRUBBER, short, SONAR, stepBoxes, stepPower } from './power.ts';
import { cheapest, fullRack, makes, type Part, PARTS, scarcest } from './parts.ts';
import { isLure, LURES, Lures } from './lures.ts';
import { fetchToRepair } from './repair.ts';
import { SALVAGE } from './salvage.ts';
import { Lampjaws, middleOf, type Pack } from './pack.ts';
import { Sharks } from './sharks.ts';
import { SPOTS, Ticks } from './ticks.ts';
import { CHORES, choresOf, GEYSERS, KETTLES, SUMP } from './sites.ts';
import type { Target } from './use.ts';
import { Wildlife } from './wildlife.ts';
import { fitted, type Ware } from './yard.ts';
import { type Dart, type Harm, type Player, round, type Sub, type World } from './world.ts';

const ENGINE = SUB.rooms.findIndex((r) => r.name === 'engine');
const LOCK = SUB.rooms.findIndex((r) => r.name === 'lock');
const JAB_STEPS = Math.round(TUNING.harpoon.rest / STEP);
/** While this many steps or more are left, the point is out in front. */
const JAB_OUT = JAB_STEPS - Math.round(TUNING.harpoon.out / STEP);

export class Diving implements Mission {
  private readonly world: World;
  private readonly random: () => number;
  craft = launch();
  /** What is left in the oxygen tank, 0 to 1. */
  tank = 1;
  /** Turn off to keep the hunter and the giant where they are. For tests and pictures. */
  prowling = true;
  /** Turn off to keep other creatures away, lampjaws too. For tests and pictures. */
  teeming = true;
  /** Turn off to keep octopuses and ticks from coming, and sharks after them. For tests and pictures. */
  clingy = true;
  wildlife!: Wildlife;
  octopuses!: Octopuses;
  sharks!: Sharks;
  lampjaws!: Lampjaws;
  ticks!: Ticks;
  watcher!: Watcher;
  /** Blows her windows have taken since the last leak. */
  private cracked = 0;
  director!: Director;
  grid!: Grid;
  fires!: Fires;
  /** What is left in the rack of each kind of part. */
  rack: number[] = fullRack();
  readonly repair = fetchToRepair;
  /** Turn off to keep her circuits from shorting. For tests and pictures. */
  sparking = true;
  /** What has been sent off to draw things away, and what is left to send. */
  lures!: Lures;
  /** Harpoons thrown, and who by. */
  darts: (Dart & { by: number })[] = [];
  private dartId = 1;
  private prowler!: Prowler;
  /** How deep this dive has been. */
  private deepest = 0;
  private knockRest = 0;
  /** Seconds until the next bit of worn wiring goes. */
  private nextFray = 0;
  /** What the pilot's and the engineer's hands did this step. */
  private hands: Hands | null = null;

  constructor(world: World, random: () => number) {
    this.world = world;
    this.random = random;
    this.reset();
  }

  reset(): void {
    this.craft = this.world.docked ? launch(TUNING.voyage.top, 0) : launch();
    this.tank = 1;
    this.prowler = new Prowler(this.random);
    this.wildlife = new Wildlife(this.random);
    this.octopuses = new Octopuses(this.random);
    this.sharks = new Sharks(this.random);
    this.lampjaws = new Lampjaws(this.random);
    this.ticks = new Ticks(this.random);
    this.watcher = new Watcher();
    this.cracked = 0;
    this.director = new Director();
    this.grid = freshGrid();
    this.fires = new Fires(SUB, this.random);
    this.rack = fullRack();
    this.lures = new Lures();
    this.deepest = this.knockRest = 0;
    this.nextFray = TUNING.power.frays[1]!;
    this.hands = null;
    this.darts = [];
    this.sea = DEEP;
  }

  private has(ware: Ware): boolean {
    return fitted(this.world.trip, ware);
  }

  /** The last thing before she goes: whatever is kept aboard is tipped out into the hold. */
  castOff(): void {
    if (this.has('crate')) this.tip();
  }

  /** A crate of fittings comes open in the hold. */
  private tip(): void {
    for (const [i, many] of TUNING.parts.crate.entries()) for (let n = 0; n < many; n++) this.make(PARTS[i]!);
  }

  /** Made again each step, because the Kettles go by the clock. */
  sea: Waters = DEEP;
  get pose(): Craft {
    return this.craft;
  }

  get hunter(): Hunter {
    return this.prowler.is;
  }

  step(): void {
    this.craft.clock += STEP;
    this.sea = deepAt(this.craft.clock, this.world.trip.chores);
    this.stepGround();
    this.stepCurrent();
    this.stepFires();
    this.stepSub();
    this.stepSalvage();
    this.lures.step();
    this.stepHunter();
    this.stepGiant();
    this.stepArms();
    this.stepPack();
    this.stepTicks();
    this.stepDarts();
    this.hands = null;
  }

  wear(): { strain: number; pace: number; by: Harm } {
    const { strain } = this.craft;
    // While it reaches or holds, what it does is trouble enough.
    return { strain, pace: this.director.pace * TUNING.power.leaks * (this.gripped ? 0.25 : 1), by: strain > 0.25 ? 'depth' : 'wear' };
  }

  air(everyone: Player[]): void {
    // Divers bring their own.
    const living = everyone.filter((p) => !p.dead && !p.out);
    if (this.tank > 0) this.tank = Math.max(0, this.tank - this.world.divers.fill(everyone) * TUNING.diver.fillAir);
    if (!this.world.loss) this.tank = Math.max(0, this.tank - used(living.length, living.filter((p) => p.task && p.post < 0).length, everyone.length, STEP / this.world.dials.air) * (live(this.grid, SCRUBBER) ? 1 : TUNING.power.stale));
  }

  breathe(p: Player, drowning: boolean): Cause | null {
    const under = p.out || p.lock !== 0 || drowning;
    const smoky = !under && inSmoke(SUB, this.fires.smoke, p);
    // The helmet takes over wherever the sub's air will not do.
    if ((under || smoky || this.tank <= 0) && this.world.divers.helmet(p)) return null;
    p.breath = breathe(p.breath, under, p.out ? 1 : this.tank, STEP, smoky);
    return p.breath > 0 ? null : under ? 'drowned' : smoky ? 'smoked' : 'choked';
  }

  /** Nobody at all wakes without air. */
  get spare(): boolean {
    return this.tank > 0;
  }

  woke(): void {
    this.tank = Math.max(0, this.tank - TUNING.spares.air);
  }

  /** Back in through the pot, which brings some of the sea with it. */
  cameIn(): void {
    this.world.volumes[LOCK]! += TUNING.diver.bilge;
  }

  /** What a diver outside does this step. */
  reach(player: Player, target: Target | null, stabbing: boolean): void {
    if (stabbing) this.stab(player);
    if (target?.kind === 'octopus') {
      this.world.spent.add(player.id);
      this.stab(player);
    } else if (target?.kind === 'throw') {
      this.world.spent.add(player.id);
      this.hurl(player);
    } else if (target?.kind !== 'tick' && target?.kind !== 'chore') this.world.divers.handle(player, target);
  }

  /** The salvage, and whether the sub has brought it home. */
  private stepSalvage(): void {
    const { craft } = this;
    const V = TUNING.voyage;
    this.world.divers.step();
    this.deepest = Math.min(this.deepest, craft.y);
    if (this.world.loss || craft.y < V.surface || this.deepest > V.deep) return;
    this.world.finish((p) => p.out);
  }

  /** Something has come down the chute into the hold. */
  landed(index: number): void {
    const { heavy, shape } = SALVAGE[index]!;
    this.world.racket += TUNING.noise.thump * (heavy ? 2 : 1);
    if (shape === 'flask') this.tank = Math.min(1, this.tank + TUNING.salvage.flask);
    if (shape === 'fittings') this.tip();
  }

  /** The Kettles: what a blast does to a sub over it, and to a diver at the mouth of it. */
  private stepGround(): void {
    const { craft: c, world } = this;
    const G = TUNING.geyser;
    if (Math.hypot(c.x - KETTLES.x, c.z - KETTLES.z) > G.near) return;
    const { chores } = world.trip;
    const [cos, sin] = [Math.cos(c.heading), Math.sin(c.heading)];
    let most = 0;
    let where = 0;
    for (const x of [-9, -6, -3, 0, 3, 6, 9]) {
      const up = jetAt(c.x + x * cos, c.y - 2, c.z + x * sin, c.clock, chores)?.y ?? 0;
      if (up > most) [most, where] = [up, x];
    }
    if (most > 0.8) {
      const share = most / G.speed;
      c.moored = false;
      c.vy += share * G.lifts * STEP * 2;
      if (this.knockRest === 0) this.knock({ x: where, y: MIDDLE.y - 3, z: 0, hard: G.knock * Math.min(1, 0.35 + share * 1.4) });
    }
    for (const [i, g] of GEYSERS.entries()) {
      if (calmed(i, chores) || doing(g, c.clock).blast < 0.3) continue;
      for (const p of world.players.values()) {
        if (!p.out || p.dead || Math.hypot(p.x - g.x, p.z - g.z) > G.scalds || p.y > KETTLES.floor + 5) continue;
        if (this.blown.get(p.id) === `${i},${countOf(g, c.clock)}`) continue;
        this.blown.set(p.id, `${i},${countOf(g, c.clock)}`);
        world.voyage.letGo(p.id);
        Object.assign(p, { load: 0, down: Math.round(G.downSeconds / STEP), jab: 0 });
        world.did(p).floored++;
        world.rest(p);
      }
    }
  }
  /** The last blast that knocked each goblin about. */
  private readonly blown = new Map<number, string>();

  /** Two hands on a lamp or a valve, for as long as it takes. */
  private labour(p: Player, index: number): void {
    const { trip } = this.world;
    const { kind } = CHORES[index]!;
    if (kind === 'sounding' || p.load) return this.world.rest(p);
    p.task = 'station';
    this.world.bustle += TUNING.chores.noise;
    const now = Math.min(1, trip.chores[index]! + STEP / TUNING.chores[kind]);
    trip.chores = trip.chores.map((n, i) => (i === index ? now : n));
    p.work = now;
    if (now < 1) return;
    this.world.spent.add(p.id);
    this.world.rest(p);
  }

  /** What the hunter makes out of the sub's noise. Near the Kettles, less. */
  private get heardAs(): number {
    const { craft: c } = this;
    return c.noise * (Math.hypot(c.x - KETTLES.x, c.z - KETTLES.z) < TUNING.geyser.near ? TUNING.geyser.hides : 1);
  }

  /** The sub's own movement, what it runs into, and what the sea hears of it. */
  private stepSub(): void {
    const c = this.craft;
    const N = TUNING.noise;
    handle(c, this.hands, [...this.world.players.values()].some((p) => p.post >= 0 && this.world.level.posts[p.post]!.kind === 'ballast'));
    burn(c, this.world.flooding().levels[ENGINE]! > this.world.level.rooms[ENGINE]!.floor + TUNING.craft.douse);
    const flooded = this.world.volumes.reduce((sum, v) => sum + v, 0);
    const held = this.octopuses.clinging;
    const strike = stepCraft(c, flooded + held * TUNING.octopus.weighs, this.world.voyage.cargo, this.world.slope.x, this.watcher.is.mood === 'holding' ? 0.97 : Math.min(0.6, held * TUNING.octopus.drags), this.has('ribs') ? TUNING.yard.braced : 0);
    this.knockRest = Math.max(0, this.knockRest - STEP);
    if (strike && this.knockRest === 0 && strike.hard > 0.25) this.knock(strike);
    if (c.ping) c.ping = { ...c.ping, age: c.ping.age + STEP };

    this.world.racket *= Math.exp(-STEP / N.fade);
    const power = powerOf(c);
    const engine = power * (N.idle + N.engine * (this.has('screw') ? TUNING.yard.hushed : 1) * Math.abs(c.throttle)) + (c.steam > 0 && c.running ? TUNING.trades.steam.noise : 0) + (c.running ? N.roar * Math.max(0, (c.fire - TUNING.craft.roarAt) / (1 - TUNING.craft.roarAt)) : 0);
    const now = engine + this.world.bustle + this.world.racket;
    c.noise += (now - c.noise) * (1 - Math.exp(-4 * STEP));
    if (this.world.tick % 10 === 0) c.heard = live(this.grid, SONAR) ? listen(c, this.hunter, this.wildlife.all, middleOf(this.lampjaws.is), breathOf(this.watcher.is, c)) : [];
  }

  /** What the dynamo makes and the circuits use, and water in the wrong places. */
  private stepCurrent(): void {
    const { grid, world } = this;
    if (world.loss) return;
    stepPower(grid, this.craft, this.ticks.drinks);
    if (live(grid, PUMP)) {
      world.crank(0, TUNING.power.motor);
      world.bustle += TUNING.power.hum;
    }
    if (!this.sparking) return;
    // Not on top of everything else.
    if (this.director.tension < 0.35) this.nextFray -= STEP * this.eager;
    if (this.nextFray <= 0) {
      const [least, most] = TUNING.power.frays as [number, number];
      this.nextFray = least + this.random() * (most - least);
      const sound = grid.boxes.filter((_, i) => live(grid, i));
      if (sound.length) sound[Math.floor(this.random() * sound.length)]!.frayed = true;
    }
    for (const i of stepBoxes(grid, { waterAt: this.waterAt, leaks: world.leaks, fires: this.fires.all })) this.catch(i);
  }

  /** How readily things catch, for this many goblins. */
  private get eager(): number {
    return this.world.dials.fire * TUNING.crewed.fire[this.world.crew() - 1]!;
  }

  private readonly waterAt = (x: number, y: number, z: number): number => this.world.waterAt(x, y, z);

  /** A box goes, all at once. */
  private burst(circuit: number): void {
    short(this.grid, circuit);
    this.catch(circuit);
  }

  /** The wall over a box that has just shorted, if it is still dry there. */
  private catch(circuit: number): void {
    const F = TUNING.fire;
    const { x, y, z, yaw } = SUB.junctions[circuit]!;
    this.world.racket += TUNING.noise.thump;
    if (this.random() >= TUNING.power.burns * this.world.dials.fire) return;
    const at = { x: x + Math.sin(yaw) * 0.12, y: y + 0.1, z };
    if (this.waterAt(at.x, at.y, at.z) < at.y) this.fires.light(at.x, at.y, at.z, F.starts * 1.5);
  }

  /** Everything that burns, what it does to the air, and whoever stands too near. */
  private stepFires(): void {
    const F = TUNING.fire;
    const { fires, world, craft } = this;
    const { eager } = this;
    if (craft.running && craft.fire > F.embersAt && this.sparking && this.random() < (eager * STEP) / F.emberSeconds) {
      const { x, y, z } = SUB.firebox;
      fires.light(x + 0.7, y - 0.61, z + (this.random() - 0.5) * 0.5);
    }
    const burnt = fires.step({ air: this.tank, eager, loose: world.loose, open: world.open, clearing: live(this.grid, SCRUBBER), waterAt: this.waterAt });
    if (!world.loss) this.tank = Math.max(0, this.tank - burnt / world.dials.air);
    for (const p of world.players.values()) {
      if (p.dead || p.out || p.lock || p.climbing > 0 || p.down) continue;
      for (const f of fires.all) {
        const [dx, dz] = [p.x - f.x, p.z - f.z];
        const far = Math.hypot(dx, dz);
        if (f.size < 0.25 || far > 0.2 + f.size * F.scorches || p.y > f.y + 0.4 + f.size || p.y + 1 < f.y) continue;
        const [nx, nz] = far > 0.02 ? [dx / far, dz / far] : [1, 0];
        if (world.floor(p, F.downSeconds, nx * F.push, nz * F.push) && world.mortal) p.breath = Math.max(0.02, p.breath - F.gasp);
        break;
      }
    }
  }

  /** A bucket of water goes over whatever burns in front of its thrower. */
  splash(p: Player, sin: number, cos: number): void {
    for (const f of [...this.fires.all]) {
      const [dx, dz] = [f.x - p.x, f.z - p.z];
      const far = Math.hypot(dx, dz);
      if (far > TUNING.bucket.flies + 0.6 || Math.abs(f.y - p.y) > 1.8 || dx * sin + dz * cos < far * 0.75) continue;
      if (this.fires.quench(f, TUNING.fire.bucket)) this.world.did(p).doused++;
    }
  }

  /** One of a kind of part out of nowhere, or none if every one there could be is lying about. */
  private unused(kind: Loose['kind']): Loose | undefined {
    return this.world.loose.find((l) => l.kind === kind && l.by === BURNT);
  }

  /** A new part, tumbling out onto the deck in front of the pen. None if there are as many about as there can be, since the rack needs the rest. */
  private make(kind: Part): Loose | null {
    const item = this.unused(kind);
    if (!item || this.world.loose.filter((l) => l.kind === kind && l.by === BURNT).length <= this.rack[PARTS.indexOf(kind)]!) return null;
    const { x0, y1, z0, z1 } = SUB.pen;
    return Object.assign(item, { by: 0, still: false, full: false, afloat: false, thrown: 0, x: x0 - 0.4, y: y1, z: z0 + 0.3 + this.random() * (z1 - z0 - 0.6), vx: -0.5 - this.random(), vy: 0.6, vz: this.random() - 0.5 });
  }

  /** A part where it was wanted, or back in the rack. */
  fit(player: Player, item: Loose, target: Target): void {
    const { world } = this;
    if (target.kind === 'rack') this.rack[target.index]!++;
    else if (target.kind === 'hook') this.lures.left[target.index]!++;
    else if (target.kind === 'tube') {
      if (!isLure(item.kind) || !this.lures.launch(this.craft, item.kind)) return;
      world.racket += TUNING.lures.noise;
      world.did(player).launched++;
    }
    else if (target.kind === 'fit') {
      if (target.to === 'leak') Object.assign(world.leaks.find((l) => l.id === target.index)!, { needs: null });
      else {
        const { x, y, z } = SUB.junctions[target.index]!;
        const box = this.grid.boxes[target.index]!;
        // Not with the thing still spitting, nor under water.
        if (box.wired || box.sparks > 0 || drowned(target.index, this.waterAt(x, y, z))) return;
        box.wired = true;
      }
      world.did(player).fitted++;
      if (target.to === 'leak') world.practise(player, 'carpenter', 1);
    } else return;
    item.by = BURNT;
  }

  /** What browsers are told of it all. */
  powerSent(): Pick<Sub, 'grid' | 'fires' | 'smoke' | 'rack' | 'hooks' | 'tube' | 'lures'> {
    const g = this.grid;
    return {
      grid: { ...g, on: [...g.on], charge: round(g.charge), leech: round(g.leech, 100), made: round(g.made, 100), drawn: round(g.drawn, 100), boxes: g.boxes.map((b) => ({ ...b, fixed: round(b.fixed), damp: round(b.damp, 100), sparks: round(b.sparks, 100) })) },
      fires: this.fires.all.map((f) => ({ ...f, x: round(f.x, 100), y: round(f.y, 100), z: round(f.z, 100), size: round(f.size) })),
      smoke: this.fires.smoke.map((s) => round(s)),
      rack: [...this.rack],
      hooks: [...this.lures.left],
      tube: round(this.lures.rest, 100),
      lures: this.lures.all.map((l) => ({ ...l, x: round(l.x, 100), y: round(l.y, 100), z: round(l.z, 100), heading: round(l.heading), age: round(l.age, 100), left: round(l.left, 100) })),
    };
  }

  /** The hunter, and the pacing of trouble as a whole. */
  private stepHunter(): void {
    this.director.step(this.world.leaks, this.world.volumes.reduce((sum, v) => sum + v, 0), this.hunter.mood, this.random, this.world.dials.hunter, this.fires.heat);
    if (this.teeming) this.wildlife.step(this.craft, this.hunter, [...this.world.players.values()].filter((p) => p.out && !p.dead).map((p) => ({ id: p.id, x: p.x, y: p.y + WAIST, z: p.z })));
    if (!this.prowling) return;
    const { craft, hunter } = this;
    const { id } = hunter.call;
    const divers = [...this.world.players.values()].filter((p) => p.out && !p.dead)
      .map((p): Quarry => ({ id: p.id, x: p.x, y: p.y + WAIST, z: p.z, vx: p.vx, vy: p.vy, vz: p.vz, noise: splash(p, craft, this.sea) }));
    const blow = this.prowler.step(craft, this.world.loss || !this.world.dials.hunter ? 0 : this.heardAs, this.director.welcome && !this.gripped && !this.world.loss && this.world.dials.hunter > 0, this.world.dials.hunter ? divers : [], this.world.dials.hunter, this.lures.drummer);
    if (this.prowler.mauling !== null) this.lures.maul(this.prowler.mauling);
    if (blow) this.knock(blow, 'beast');
    const caught = this.prowler.caught !== null && this.world.players.get(this.prowler.caught);
    if (caught && this.world.mortal) this.world.kill(caught, 'taken');
    // It keeps what it takes.
    for (const p of this.world.players.values()) {
      if (p.dead === 'taken' && p.out && hunter.mood !== 'away') Object.assign(p, { x: hunter.x, y: hunter.y - WAIST, z: hunter.z, vx: hunter.vx, vy: hunter.vy, vz: hunter.vz });
    }
    if (hunter.call.id === id || hunter.call.kind !== 'scrape') return;
    // It leans on the hull in passing. Nothing breaks.
    const { ahead, aside } = fromSub(craft, hunter);
    craft.jolt = { id: craft.jolt.id + 1, x: round(ahead), y: MIDDLE.y, z: round(Math.sign(aside) * 4), hard: 0.35 };
  }

  /** Is the giant's hand out? */
  private get gripped(): boolean {
    const { mood } = this.watcher.is;
    return mood === 'hunting' || mood === 'holding';
  }

  /** The giant: what it sees move, whom it takes, and what it does to a sub that will not keep still. */
  private stepGiant(): void {
    const { craft, watcher, world } = this;
    const K = TUNING.giant;
    const { is } = watcher;
    const everyone = [...world.players.values()].filter((p) => !p.dead);
    const divers = everyone.filter((p) => p.out).map((p) => ({ id: p.id, x: p.x, y: p.y + WAIST, z: p.z, vx: p.vx, vy: p.vy, vz: p.vz }));
    // In the light of the lamps it can see who walks about, and it can always feel the screw.
    const walking = (p: Player) => !p.lock && !p.climbing && !p.down && p.post < 0 && Math.hypot(p.vx, p.vz) > K.walks;
    const stirring = is.mood === 'holding' && (powerOf(craft) * Math.abs(craft.throttle) > 0.15 || divers.some((d) => Math.hypot(d.vx - craft.vx, d.vy - craft.vy, d.vz - craft.vz) > K.still.diver)
      || (!is.dazzled && live(this.grid, LAMPS) && everyone.some((p) => !p.out && walking(p))));
    const may = this.prowling && world.dials.hunter > 0 && !world.loss && !craft.blown && this.hunter.mood === 'away';
    const { caught, squeeze } = watcher.step(craft, divers, stirring, may, this.lures.flares);
    const victim = caught === null ? undefined : world.players.get(caught);
    if (victim && world.mortal) world.kill(victim, 'plucked');
    // What it picks up goes down with its hand.
    for (const p of world.players.values()) {
      if (p.dead === 'plucked' && p.out && is.mood === 'losing') Object.assign(p, { x: is.hand.x, y: is.hand.y - WAIST - 0.8, z: is.hand.z, vx: 0, vy: 0, vz: 0 });
    }
    if (!squeeze) return;
    this.knockRest = 0;
    const { x, y, z } = toLocal(craft, is.hand);
    this.knock({ x: x + (this.random() - 0.5) * 12, y, z: Math.sign(z) * HULL.radius, hard: K.hard }, 'giant');
  }

  giantSent(): Colossus {
    const { is } = this.watcher;
    return { ...is, interest: round(is.interest, 100), grip: round(is.grip, 100), dazzled: round(is.dazzled, 100), calm: round(is.calm, 100), hand: { x: round(is.hand.x, 100), y: round(is.hand.y, 100), z: round(is.hand.z, 100) } };
  }

  /** Octopuses on the hull, the sharks that come for whoever goes out to them, and the harpoons. */
  private stepArms(): void {
    const { craft, octopuses, sharks } = this;
    const H = TUNING.harpoon;
    const sprung = octopuses.step(-craft.y, this.world.crew(), this.clingy && !this.gripped && !this.ticks.all.length && !this.world.loss && !craft.blown);
    for (const at of sprung) {
      this.world.racket += TUNING.octopus.noise;
      craft.jolt = { id: craft.jolt.id + 1, x: round(at.x), y: round(at.y), z: round(at.z), hard: 0.3 };
      if (this.world.leaking && !this.world.loss && this.world.leaks.length < TUNING.leaks.mostOpen) this.world.spring(at, 1, TUNING.octopus.leak, 'arms');
    }
    const out = [...this.world.players.values()].filter((p) => p.out && !p.dead);
    const bitten = sharks.step(craft, out.map((p) => ({ id: p.id, x: p.x, y: p.y + WAIST, z: p.z })), this.clingy && octopuses.clinging > 0 && this.hunter.mood !== 'hunting' && this.hunter.mood !== 'stalking', TUNING.sharks.most[this.world.crew() - 1]!);
    const victim = bitten === null ? undefined : this.world.players.get(bitten);
    if (victim && this.world.mortal) this.bite(victim, TUNING.sharks.rips, 'eaten', 0.8);
    for (const p of this.world.players.values()) {
      if (!p.jab) continue;
      if (p.jab >= JAB_OUT && p.out) {
        const way = { x: -Math.sin(p.yaw) * Math.cos(p.pitch), y: Math.sin(p.pitch), z: -Math.cos(p.yaw) * Math.cos(p.pitch) };
        for (const s of sharks.all) {
          const [dx, dy, dz] = [s.x - p.x, s.y - p.y - WAIST, s.z - p.z];
          const far = Math.hypot(dx, dy, dz);
          if (s.mood === 'leaving' || far > H.shark || dx * way.x + dy * way.y + dz * way.z < far * 0.4) continue;
          sharks.stab(s.id);
          this.world.did(p).stabbed++;
        }
        for (const f of this.lampjaws.is.fish) {
          const [dx, dy, dz] = [f.x - p.x, f.y - p.y - WAIST, f.z - p.z];
          const far = Math.hypot(dx, dy, dz);
          if (f.mood === 'leaving' || far > H.shark || dx * way.x + dy * way.y + dz * way.z < far * 0.4) continue;
          this.lampjaws.stab(f.id);
          this.world.did(p).stabbed++;
        }
      }
      p.jab--;
    }
  }

  /** Those who come to light: at the windows while the lamps burn, and at any diver with a lantern. */
  private stepPack(): void {
    const { craft, lampjaws, world } = this;
    const K = TUNING.pack;
    if (!this.teeming && lampjaws.is.mood === 'away') return;
    const lanterns = [...world.players.values()].filter((p) => p.out && !p.dead && p.lamp).map((p) => ({ id: p.id, x: p.x, y: p.y + WAIST, z: p.z }));
    const coming = lampjaws.is.mood !== 'away';
    // Not on top of everything else, and never within reach of what hunts them.
    const may = !world.loss && !craft.blown && this.hunter.mood === 'away' && (coming || this.director.tension < TUNING.director.tooMuch);
    // A lit street draws them too, and there is no switching that off.
    const street = Math.hypot(craft.x - SUMP.x, craft.z - SUMP.z) < TUNING.chores.near ? choresOf('lantern').filter((i) => world.trip.chores[i]! >= 1).length * TUNING.chores.glow : 0;
    const { bitten, window } = lampjaws.step(craft, live(this.grid, LAMPS), lanterns, world.crew(), may, street, this.lures.flares);
    const victim = bitten === null ? undefined : world.players.get(bitten);
    if (victim && world.mortal) this.bite(victim, K.rips, 'torn', K.downSeconds);
    if (window === null) return;
    const { x, y, z } = SEATS[window]!;
    world.racket += K.noise;
    craft.jolt = { id: craft.jolt.id + 1, x: round(x), y: round(y), z: round(z), hard: 0.3 };
    if (++this.cracked < K.cracks) return;
    this.cracked = 0;
    this.hole({ x, y, z }, K.leak, 'pack');
  }

  /** Something has come through the planks, if leaks are allowed at all. */
  private hole(at: { x: number; y: number; z: number }, size: number, by: 'pack' | 'tick'): void {
    const { world } = this;
    if (world.leaking && world.dials.leaks > 0 && !world.loss && world.leaks.length < TUNING.leaks.mostOpen) world.spring(at, 1, size, by);
  }

  packSent(): Pack {
    const { is } = this.lampjaws;
    return { ...is, interest: round(is.interest, 100), fish: is.fish.map((f) => ({ ...f, x: round(f.x, 100), y: round(f.y, 100), z: round(f.z, 100), heading: round(f.heading), pitch: round(f.pitch) })) };
  }

  /** What drinks the current. One job outside at a time is enough. */
  private stepTicks(): void {
    const { craft, ticks, world } = this;
    const K = TUNING.tick;
    const may = this.clingy && !world.loss && !craft.blown && !this.octopuses.all.length;
    for (const at of ticks.step(-craft.y, world.crew(), may, this.grid.main && this.grid.charge > 0)) {
      world.racket += K.noise;
      this.hole(at, K.leak, 'tick');
    }
  }

  /** Two hands and a boot against the planks. It comes off all at once. */
  private pry(p: Player, id: number): void {
    const t = this.ticks.pry(id);
    if (!t) return this.world.rest(p);
    p.task = 'station';
    p.work = t.loose;
    const hands = [...this.world.players.values()].filter((q) => q.out && q.at?.kind === 'tick' && q.task === 'station').length;
    const K = TUNING.tick;
    if (t.loose + (hands * STEP) / (K.pry[0]! + (K.pry[1]! - K.pry[0]!) * t.fat) < 1) return;
    const { out } = SPOTS[t.spot]!;
    const [cos, sin] = [Math.cos(this.craft.heading), Math.sin(this.craft.heading)];
    Object.assign(p, { vx: p.vx + (out.x * cos - out.z * sin) * 3, vy: p.vy + out.y * 3, vz: p.vz + (out.x * sin + out.z * cos) * 3 });
    this.world.did(p).pried++;
    this.world.spent.add(p.id);
    this.world.rest(p);
  }

  /** The jars, all at once, through every hoop of her. Whatever is touching her, or near it, wishes it were not. */
  private pulse(): void {
    const { craft, grid, world } = this;
    const K = TUNING.pulse;
    const gap = (at: { x: number; y: number; z: number }) => hullGap(toLocal(craft, at)).gap;
    // Nobody lets it go twice, and what is wet goes with it.
    const wet = [...grid.boxes.keys()].filter((i) => live(grid, i) && grid.boxes[i]!.damp > K.damp);
    for (const i of wet) this.burst(i);
    discharge(grid);
    world.racket += K.noise;
    craft.jolt = { id: craft.jolt.id + 1, x: 0, y: MIDDLE.y, z: 0, hard: 0.3 };
    for (const o of this.octopuses.all) this.octopuses.stab(o.id, TUNING.octopus.stabs);
    for (const s of this.sharks.all) if (gap(s) < K.fish) this.sharks.stab(s.id);
    for (const f of this.lampjaws.is.fish) if (gap(f) < K.fish) this.lampjaws.stab(f.id);
    if (this.hunter.mood !== 'away' && gap(this.hunter) < K.hunter) this.prowler.sting();
    this.ticks.gorge();
    for (const p of world.players.values()) {
      if (p.dead || p.lock) continue;
      if (p.out) {
        if (gap({ x: p.x, y: p.y + WAIST, z: p.z }) > K.divers) continue;
        world.voyage.letGo(p.id);
        world.did(p).floored++;
        Object.assign(p, { load: 0, down: Math.round(K.diverSeconds / STEP), jab: 0 });
        world.rest(p);
      } else if (this.waterAt(p.x, p.y, p.z) - p.y > K.wades) world.floor(p, K.downSeconds, 0, 0);
    }
  }

  /** Let go of a harpoon, as hard as it will go. Another is on the wall of the lock by the time anybody looks. */
  private hurl(p: Player): void {
    if (p.jab || !p.armed || !p.out || p.load || p.down || p.dead) return;
    const { speed } = TUNING.trades.dart;
    const way = { x: -Math.sin(p.yaw) * Math.cos(p.pitch), y: Math.sin(p.pitch), z: -Math.cos(p.yaw) * Math.cos(p.pitch) };
    p.armed = false;
    this.darts.push({ id: this.dartId++, by: p.id, x: p.x + way.x * 0.6, y: p.y + WAIST + 0.2 + way.y * 0.6, z: p.z + way.z * 0.6, vx: way.x * speed + p.vx, vy: way.y * speed + p.vy, vz: way.z * speed + p.vz, age: 0 });
  }

  /** Harpoons in the water: straight, until they hit something or run out of go, and then down. */
  private stepDarts(): void {
    const D = TUNING.trades.dart;
    const flies = D.range / D.speed;
    for (const d of this.darts) {
      d.age += STEP;
      if (d.age > flies) {
        const slow = Math.exp(-4 * STEP);
        [d.vx, d.vy, d.vz] = [d.vx * slow, d.vy * slow - 2.4 * STEP, d.vz * slow];
      }
      [d.x, d.y, d.z] = [d.x + d.vx * STEP, d.y + d.vy * STEP, d.z + d.vz * STEP];
      if (d.age > flies) continue;
      const by = this.world.players.get(d.by);
      const hits = (at: { x: number; y: number; z: number }) => Math.hypot(at.x - d.x, at.y - d.y, at.z - d.z) < D.hits;
      const octopus = this.octopuses.all.find((o) => o.mood === 'clinging' && hits(toWorld(this.craft, octopusAt(o))));
      const shark = octopus ? undefined : this.sharks.all.find((s) => s.mood !== 'leaving' && hits(s));
      const fish = octopus || shark ? undefined : this.lampjaws.is.fish.find((f) => f.mood !== 'leaving' && hits(f));
      if (octopus) this.octopuses.stab(octopus.id, TUNING.octopus.stabs);
      if (shark) this.sharks.stab(shark.id);
      if (fish) this.lampjaws.stab(fish.id);
      if ((octopus || shark || fish) && by) this.world.did(by).stabbed++;
      if (octopus || shark || fish || hullGap(toLocal(this.craft, d)).gap < 0 || DEEP.clearance(d.x, d.y, d.z).gap < 0) d.age = Infinity;
    }
    this.darts = this.darts.filter((d) => d.age < flies + D.sinks);
  }

  /** A mouthful: some of the suit's air, or, if there is less than that, the goblin. */
  private bite(p: Player, rips: number, cause: Cause, seconds: number): void {
    const { suits } = this.world;
    const air = suits[p.suit] ?? 0;
    this.world.voyage.letGo(p.id);
    p.load = 0;
    if (air <= rips) return this.world.kill(p, cause);
    suits[p.suit] = air - rips;
    this.world.did(p).floored++;
    p.down = Math.round(seconds / STEP);
    p.jab = 0;
    this.world.rest(p);
  }

  /** One stab. The point stays out for a moment, for whatever swims onto it. */
  private stab(p: Player): void {
    if (p.jab || !p.armed || !p.out || p.load || p.down || p.dead) return;
    p.jab = JAB_STEPS;
    const at = aboard(this.craft, p);
    let best: Octopus | null = null;
    let least = TUNING.harpoon.reach;
    for (const o of this.octopuses.all) {
      const on = octopusAt(o);
      const far = Math.hypot(on.x - at.x, on.y - at.y - WAIST, on.z - at.z);
      if (o.mood === 'clinging' && far < least) [best, least] = [o, far];
    }
    if (best && this.octopuses.stab(best.id)) this.world.did(p).stabbed++;
  }

  private toss(high: number): void {
    for (const l of this.world.loose) {
      if (l.by || l.afloat || l.x > ASHORE) continue;
      const way = this.random() * Math.PI * 2;
      Object.assign(l, { still: false, vx: Math.cos(way) * high * 0.7, vz: Math.sin(way) * high * 0.7, vy: high * (0.7 + this.random() * 0.8) });
    }
  }

  private knock(strike: Strike, by: Harm = 'rock'): void {
    const C = TUNING.craft;
    const { hard, x, y, z } = strike;
    this.world.racket += hard * TUNING.noise.knock;
    // Everything not in somebody's arms jumps.
    if (hard > 0.6) this.toss(Math.min(hard, 2.5));
    this.craft.jolt = { id: this.craft.jolt.id + 1, x: round(x), y: round(y), z: round(z), hard: round(hard) };
    this.knockRest = hard > C.leakAt ? C.knockRest : 0.8;
    if (hard > C.leakAt && this.world.leaking && !this.world.loss && this.world.leaks.length < TUNING.leaks.mostOpen) {
      this.world.spring({ x, y, z }, hard > C.floorAt ? (by === 'beast' ? TUNING.crewed.rammed[this.world.crew() - 1]! : 2) : 1, Math.min(0.6, 0.12 + hard * 0.16), by);
    }
    if (hard < C.floorAt) return;
    for (const i of this.grid.boxes.keys()) if (this.sparking && live(this.grid, i) && this.random() < TUNING.power.pops) this.burst(i);
    for (const p of this.world.players.values()) {
      if (p.dead || p.climbing > 0 || p.out || p.lock) continue;
      this.world.did(p).floored++;
      p.down = Math.round(1.1 / STEP);
      p.post = -1;
      const away = x > MIDDLE.x ? -1 : 1;
      p.vx = away * hard * 1.2;
      p.vz = -Math.sign(z) * hard * 0.5;
      this.world.rest(p);
    }
  }

  /** One at a time. */
  get potTaken(): boolean {
    return [...this.world.players.values()].some((p) => p.lock !== 0);
  }

  hunterSent(): Hunter {
    const h = this.hunter;
    return { ...h, x: round(h.x), y: round(h.y), z: round(h.z), vx: round(h.vx, 100), vy: round(h.vy, 100), vz: round(h.vz, 100), heading: round(h.heading), interest: round(h.interest, 100) };
  }

  craftSent(): Craft {
    const c = this.craft;
    const fine = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, heading: 0, turning: 0, wheel: 0, throttle: 0, ballast: 0, turns: 0, fire: 0, strain: 0, noise: 0, leapt: 0, steam: 0, clock: 0 };
    for (const k of Object.keys(fine) as (keyof typeof fine)[]) fine[k] = round(c[k], 1e4);
    return { ...c, ...fine, ping: c.ping && { ...c.ping, age: round(c.ping.age) }, heard: c.heard.map((h) => ({ ...h, bearing: round(h.bearing, 100), loud: round(h.loud, 100) })) };
  }

  /** Send a ping, if the last has had time to come home. */
  ping(): boolean {
    const { craft } = this;
    if (!live(this.grid, SONAR)) return false;
    if (craft.ping && craft.ping.age < TUNING.sonar.restSeconds) return false;
    craft.ping = sendPing(craft, this.hunter, this.wildlife.all);
    this.world.racket += TUNING.noise.ping;
    const { trip } = this.world;
    trip.chores = trip.chores.map((n, i) => (CHORES[i]!.kind === 'sounding' && Math.hypot(CHORES[i]!.x - craft.x, CHORES[i]!.z - craft.z) < TUNING.chores.sounding ? 1 : n));
    return true;
  }

  use(player: Player, target: Target, raking: boolean): void {
    if (target.kind === 'tick') return this.pry(player, target.id);
    if (target.kind === 'chore') return this.labour(player, target.index);
    if (target.kind === 'pot') {
      this.world.rest(player);
      if (player.suit < 0 || this.potTaken || (!player.out && !canLeave(this.craft))) return;
      this.world.spent.add(player.id);
      if (player.out) {
        // Drawn up through the hatch, and part of the sub again.
        Object.assign(player, { out: false, lock: -LOCK_STEPS, x: POT.x, y: LOW - 0.7, z: POT.z, yaw: player.yaw + this.craft.heading });
      } else player.lock = LOCK_STEPS;
      return;
    }
    if (target.kind === 'suit') return this.world.divers.dress(player, target.index);
    if (target.kind === 'harpoon') {
      this.world.spent.add(player.id);
      if (player.armed) player.armed = false;
      else player.armed = [...this.world.players.values()].filter((p) => p.armed).length < TUNING.harpoon.count;
      return this.world.rest(player);
    }
    if (target.kind === 'switch') {
      const box = this.grid.boxes[target.index]!;
      // Caught before it burnt out.
      if (box.frayed && live(this.grid, target.index)) this.world.practise(player, 'sparks', 1);
      box.frayed = false;
      this.grid.on[target.index] = !this.grid.on[target.index];
      this.world.spent.add(player.id);
      return this.world.rest(player);
    }
    if (target.kind === 'rack' || target.kind === 'hook') {
      const kind = target.kind === 'rack' ? PARTS[target.index]! : LURES[target.index]!;
      const kept = target.kind === 'rack' ? this.rack : this.lures.left;
      const item = kept[target.index]! > 0 && this.unused(kind);
      this.world.rest(player);
      this.world.spent.add(player.id);
      if (!item) return;
      kept[target.index]!--;
      Object.assign(item, { by: player.id, full: false, still: false }, carriedAt(player, kind));
      player.task = 'carry';
      return;
    }
    player.task = 'station';
    if (target.kind === 'wreck') {
      // What it makes is settled as it comes apart.
      const { voyage, leaks, loose } = this.world;
      const piece = cheapest(voyage.is.stowed);
      if (piece < 0) return this.world.rest(player);
      player.task = 'hammer';
      this.world.bustle += TUNING.parts.noise;
      player.work += STEP / TUNING.parts.breakSeconds;
      if (player.work < 1) return;
      voyage.wreck(piece);
      this.world.did(player).wrecked++;
      this.world.spent.add(player.id);
      this.world.rest(player);
      for (let n = 0; n < makes(SALVAGE[piece]!); n++) {
        const item = this.make(scarcest({ rack: this.rack, loose, leaks, boxes: this.grid.boxes }));
        if (n || !item) continue;
        item.by = player.id;
        player.task = 'carry';
      }
      return;
    }
    if (target.kind === 'strip') {
      // Nobody puts a hand into a live one.
      if (live(this.grid, target.index)) return this.world.rest(player);
      player.work += STEP / TUNING.trades.stripSeconds;
      if (player.work < 1) return;
      this.world.spent.add(player.id);
      this.world.rest(player);
      const item = this.make('coil');
      if (!item) return;
      Object.assign(this.grid.boxes[target.index]!, { broken: true, fixed: 0, wired: false, damp: 0, frayed: false, sparks: 0 });
      Object.assign(item, { by: player.id }, carriedAt(player, 'coil'));
      player.task = 'carry';
      return;
    }
    if (target.kind === 'main' && raking) {
      if (!canPulse(this.grid)) return this.world.rest(player);
      player.work += STEP / TUNING.pulse.seconds;
      if (player.work < 1) return;
      this.pulse();
      this.world.did(player).pulsed++;
      this.world.spent.add(player.id);
      return this.world.rest(player);
    }
    if (target.kind === 'main') {
      // It drops at a touch, and has to be heaved back up.
      player.work += this.grid.main ? 1 : STEP / TUNING.power.resetSeconds;
      if (player.work < 1) return;
      this.grid.main = !this.grid.main;
      this.world.spent.add(player.id);
      return this.world.rest(player);
    }
    if (target.kind === 'box') {
      const box = this.grid.boxes[target.index]!;
      const { x, y, z } = SUB.junctions[target.index]!;
      if (box.sparks > 0 || drowned(target.index, this.waterAt(x, y, z))) return this.world.rest(player);
      player.task = 'hammer';
      player.work = 0;
      if (mend(box, STEP)) {
        this.world.did(player).rewired++;
        this.world.practise(player, 'sparks', 1);
        this.world.spent.add(player.id);
      }
      return;
    }
    if (target.kind === 'blaze') {
      const fire = this.fires.all.find((f) => f.id === target.id);
      if (fire && this.fires.quench(fire, TUNING.fire.beaten * STEP)) this.world.did(player).doused++;
      player.work = 0;
      return;
    }
    if (target.kind === 'fire') {
      const C = TUNING.craft;
      const { craft } = this;
      if (raking ? craft.fire <= 0 : craft.fire >= 1) return this.world.rest(player);
      this.world.bustle += TUNING.noise.stoke;
      player.work += STEP / C.stokeSeconds;
      if (player.work < 1) return;
      player.work = 0;
      craft.fire = Math.max(0, Math.min(1, craft.fire + (raking ? -C.shovelful : C.shovelful)));
      if (!raking) {
        this.world.did(player).stoked++;
        this.world.practise(player, 'stoker', 1);
      }
      return;
    }
    if (target.kind === 'slam') {
      player.work += STEP / TUNING.yard.slamSeconds;
      if (player.work < 1) return;
      this.world.slam();
      this.world.racket += TUNING.yard.slam;
      this.world.spent.add(player.id);
      return this.world.rest(player);
    }
    if (target.kind === 'engine' && raking) {
      if (!hasSteam(this.craft)) return this.world.rest(player);
      player.work += STEP / TUNING.trades.steam.valve;
      if (player.work < 1) return;
      openValve(this.craft);
      return this.world.rest(player);
    }
    if (target.kind === 'engine') {
      player.work += STEP / TUNING.hatch.seconds;
      if (player.work < 1) return;
      this.craft.running = !this.craft.running;
      this.world.spent.add(player.id);
      return this.world.rest(player);
    }
    if (target.kind === 'winch') {
      if (this.world.divers.wind(player)) this.world.bustle += TUNING.noise.winch;
      return;
    }
    if (target.kind === 'dump') {
      if (this.craft.blown) return this.world.rest(player);
      player.work += STEP / TUNING.salvage.dumpSeconds;
      if (player.work < 1) return;
      this.world.voyage.dump();
      Object.assign(this.craft, { blown: true, moored: false });
      this.world.racket += TUNING.noise.dump;
      this.world.spent.add(player.id);
      return this.world.rest(player);
    }
    this.world.rest(player);
  }

  /** At the helm, the sonar or the ballast. */
  man(player: Player, on: (bit: number) => number): void {
    const { kind } = this.world.level.posts[player.post]!;
    if (kind === 'helm') {
      this.world.did(player).steered += STEP;
      if (Math.hypot(this.craft.vx, this.craft.vz) > 0.6) this.world.practise(player, 'pilot', STEP);
      if (on(BUTTON.jump) && this.world.can(player, 'pilot')) this.jump();
      this.hands = { ballast: 0, ...this.hands, wheel: on(BUTTON.right) - on(BUTTON.left), throttle: on(BUTTON.forward) - on(BUTTON.back) };
    } else if (kind === 'ballast') {
      const up = on(BUTTON.jump) || on(BUTTON.forward);
      const down = on(BUTTON.crouch) || on(BUTTON.back);
      this.hands = { wheel: 0, throttle: 0, ...this.hands, ballast: up - down };
    } else {
      if (!this.craft.moored) this.world.practise(player, 'ears', STEP);
      if (on(BUTTON.jump) && this.ping()) this.world.did(player).pings++;
    }
  }

  /** Up she goes, with everybody's air. Whatever is not in somebody's arms goes up too. */
  private jump(): void {
    const { leap: L } = TUNING.trades;
    if (this.tank <= L.air || !leap(this.craft)) return;
    this.tank -= L.air;
    // Out between its fingers.
    this.watcher.shake();
    this.world.racket += L.noise;
    this.toss(1.4);
    this.craft.jolt = { id: this.craft.jolt.id + 1, x: 0, y: LOW, z: 0, hard: 0.8 };
  }
}
