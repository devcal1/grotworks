/** The dive: the sub's engine, air and suits, what lives in the sea, and what is brought up from it. */
import { TUNING } from '../tuning.ts';
import { burn, type Craft, type Hands, handle, launch, listen, MIDDLE, powerOf, sendPing, stepCraft, type Strike } from './craft.ts';
import { Director } from './director.ts';
import { aboard, canLeave, LOCK_STEPS, splash, WAIST } from './diving.ts';
import { fromSub, type Hunter, Prowler, type Quarry } from './hunter.ts';
import { ASHORE } from './hull.ts';
import { LOW, POT, SUB } from './level.ts';
import { breathe, type Cause, used } from './lungs.ts';
import type { Mission } from './mission.ts';
import { BUTTON, STEP } from './movement.ts';
import { type Octopus, octopusAt, Octopuses } from './octopus.ts';
import { SALVAGE } from './salvage.ts';
import { Sharks } from './sharks.ts';
import type { Target } from './use.ts';
import type { Tally } from './voyage.ts';
import { Wildlife } from './wildlife.ts';
import { type Harm, type Player, round, type World } from './world.ts';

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
  /** Air left in each diving suit. */
  readonly suits: number[] = SUB.pegs.map(() => 1);
  /** Turn off to keep the hunter where it is. For tests and pictures. */
  prowling = true;
  /** Turn off to keep other creatures away. For tests and pictures. */
  teeming = true;
  /** Turn off to keep octopuses from coming, and sharks after them. For tests and pictures. */
  clingy = true;
  wildlife!: Wildlife;
  octopuses!: Octopuses;
  sharks!: Sharks;
  director!: Director;
  private prowler!: Prowler;
  /** How deep this dive has been. */
  private deepest = 0;
  private knockRest = 0;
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
    this.suits.fill(1);
    this.prowler = new Prowler(this.random);
    this.wildlife = new Wildlife(this.random);
    this.octopuses = new Octopuses(this.random);
    this.sharks = new Sharks(this.random);
    this.director = new Director();
    this.deepest = this.knockRest = 0;
    this.hands = null;
  }

  get hunter(): Hunter {
    return this.prowler.is;
  }

  step(): void {
    this.stepSub();
    this.stepSalvage();
    this.stepHunter();
    this.stepArms();
    this.hands = null;
  }

  wear(): { strain: number; pace: number; by: Harm } {
    const { strain } = this.craft;
    return { strain, pace: this.director.pace, by: strain > 0.25 ? 'depth' : 'wear' };
  }

  air(everyone: Player[]): void {
    // Divers bring their own.
    const living = everyone.filter((p) => !p.dead && !p.out);
    this.fillSuits(everyone);
    if (!this.world.loss) this.tank = Math.max(0, this.tank - used(living.length, living.filter((p) => p.task && p.post < 0).length, everyone.length, STEP / this.world.dials.air));
  }

  breathe(p: Player, drowning: boolean): Cause | null {
    const under = p.out || p.lock !== 0 || drowning;
    const suited = this.suits[p.suit] ?? 0;
    if (suited > 0 && (under || this.tank <= 0)) {
      // The helmet takes over wherever the sub's air will not do.
      const work = p.out ? splash(p, this.craft) / TUNING.diver.noise : 0;
      this.suits[p.suit] = Math.max(0, suited - (STEP / TUNING.diver.airSeconds) * (1 + work * TUNING.diver.effort));
      p.breath = breathe(p.breath, false, 1, STEP);
      return null;
    }
    p.breath = breathe(p.breath, under, p.out ? 1 : this.tank, STEP);
    return p.breath > 0 ? null : under ? 'drowned' : 'choked';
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
    this.handle(player, target);
  }

  /** Pieces held, hauled and sinking; and whether the sub has brought them home. */
  private stepSalvage(): void {
    const { craft } = this;
    const { voyage } = this.world;
    const V = TUNING.voyage;
    const divers = [...this.world.players.values()];
    const landed = voyage.step(craft, divers, this.winding);
    this.winding = false;
    if (landed !== null) this.land(landed);
    for (const p of divers) if (p.out && !p.dead) this.world.did(p).outside += STEP;
    this.deepest = Math.min(this.deepest, craft.y);
    if (this.world.loss || craft.y < V.surface || this.deepest > V.deep) return;
    this.world.lostAt = this.world.tick;
    voyage.finish({
      seconds: Math.round(this.world.seconds), mended: this.world.patches.length, woken: this.world.woken,
      left: divers.filter((p) => p.out && !p.dead).map((p) => p.look),
      tally: divers.map((p) => this.world.did(p)).map((t) => Object.fromEntries(Object.entries(t).map(([k, v]) => [k, Math.round(v)])) as unknown as Tally),
    });
    for (const p of divers) this.world.spent.add(p.id);
  }
  /** Is anyone at the winch this step? */
  private winding = false;

  /** Something has come down the chute into the hold. */
  private land(index: number): void {
    const { heavy, shape } = SALVAGE[index]!;
    this.world.racket += TUNING.noise.thump * (heavy ? 2 : 1);
    if (shape === 'flask') this.tank = Math.min(1, this.tank + TUNING.salvage.flask);
  }

  /** The sub's own movement, what it runs into, and what the sea hears of it. */
  private stepSub(): void {
    const c = this.craft;
    const N = TUNING.noise;
    handle(c, this.hands, [...this.world.players.values()].some((p) => p.post >= 0 && this.world.level.posts[p.post]!.kind === 'ballast'));
    burn(c, this.world.flooding().levels[ENGINE]! > this.world.level.rooms[ENGINE]!.floor + TUNING.craft.douse);
    const flooded = this.world.volumes.reduce((sum, v) => sum + v, 0);
    const held = this.octopuses.clinging;
    const strike = stepCraft(c, flooded + held * TUNING.octopus.weighs, this.world.voyage.cargo, this.world.slope.x, Math.min(0.6, held * TUNING.octopus.drags));
    this.knockRest = Math.max(0, this.knockRest - STEP);
    if (strike && this.knockRest === 0 && strike.hard > 0.25) this.knock(strike);
    if (c.ping) c.ping = { ...c.ping, age: c.ping.age + STEP };

    this.world.racket *= Math.exp(-STEP / N.fade);
    const power = powerOf(c);
    const engine = power * (N.idle + N.engine * Math.abs(c.throttle)) + (c.running ? N.roar * Math.max(0, (c.fire - TUNING.craft.roarAt) / (1 - TUNING.craft.roarAt)) : 0);
    const now = engine + this.world.bustle + this.world.racket;
    c.noise += (now - c.noise) * (1 - Math.exp(-4 * STEP));
    if (this.world.tick % 10 === 0) c.heard = listen(c, this.hunter, this.wildlife.all);
  }

  /** The hunter, and the pacing of trouble as a whole. */
  private stepHunter(): void {
    this.director.step(this.world.leaks, this.world.volumes.reduce((sum, v) => sum + v, 0), this.hunter.mood, this.random, this.world.dials.hunter);
    if (this.teeming) this.wildlife.step(this.craft, this.hunter, [...this.world.players.values()].filter((p) => p.out && !p.dead).map((p) => ({ id: p.id, x: p.x, y: p.y + WAIST, z: p.z })));
    if (!this.prowling) return;
    const { craft, hunter } = this;
    const { id } = hunter.call;
    const divers = [...this.world.players.values()].filter((p) => p.out && !p.dead)
      .map((p): Quarry => ({ id: p.id, x: p.x, y: p.y + WAIST, z: p.z, vx: p.vx, vy: p.vy, vz: p.vz, noise: splash(p, craft) }));
    const blow = this.prowler.step(craft, this.world.loss || !this.world.dials.hunter ? 0 : craft.noise, this.director.welcome && !this.world.loss && this.world.dials.hunter > 0, this.world.dials.hunter ? divers : [], this.world.dials.hunter);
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

  /** Octopuses on the hull, the sharks that come for whoever goes out to them, and the harpoons. */
  private stepArms(): void {
    const { craft, octopuses, sharks } = this;
    const H = TUNING.harpoon;
    const sprung = octopuses.step(-craft.y, this.world.crew(), this.clingy && !this.world.loss && !craft.blown);
    for (const at of sprung) {
      this.world.racket += TUNING.octopus.noise;
      craft.jolt = { id: craft.jolt.id + 1, x: round(at.x), y: round(at.y), z: round(at.z), hard: 0.3 };
      if (this.world.leaking && !this.world.loss && this.world.leaks.length < TUNING.leaks.mostOpen) this.world.spring(at, 1, TUNING.octopus.leak, 'arms');
    }
    const out = [...this.world.players.values()].filter((p) => p.out && !p.dead);
    const bitten = sharks.step(craft, out.map((p) => ({ id: p.id, x: p.x, y: p.y + WAIST, z: p.z })), this.clingy && octopuses.clinging > 0 && this.hunter.mood !== 'hunting' && this.hunter.mood !== 'stalking', TUNING.sharks.most[this.world.crew() - 1]!);
    const victim = bitten === null ? undefined : this.world.players.get(bitten);
    if (victim && this.world.mortal) this.bite(victim);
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
      }
      p.jab--;
    }
  }

  /** A shark's mouthful: half the suit's air, or, if there is less than that, the goblin. */
  private bite(p: Player): void {
    const air = this.suits[p.suit] ?? 0;
    this.world.voyage.letGo(p.id);
    p.load = 0;
    if (air <= TUNING.sharks.rips) return this.world.kill(p, 'eaten');
    this.suits[p.suit] = air - TUNING.sharks.rips;
    this.world.did(p).floored++;
    p.down = Math.round(0.8 / STEP);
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

  private knock(strike: Strike, by: Harm = 'rock'): void {
    const C = TUNING.craft;
    const { hard, x, y, z } = strike;
    this.world.racket += hard * TUNING.noise.knock;
    // Everything not in somebody's arms jumps.
    if (hard > 0.6) for (const l of this.world.loose) {
      if (l.by || l.afloat || l.x > ASHORE) continue;
      const [way, high] = [this.random() * Math.PI * 2, Math.min(hard, 2.5)];
      Object.assign(l, { still: false, vx: Math.cos(way) * high * 0.7, vz: Math.sin(way) * high * 0.7, vy: high * (0.7 + this.random() * 0.8) });
    }
    this.craft.jolt = { id: this.craft.jolt.id + 1, x: round(x), y: round(y), z: round(z), hard: round(hard) };
    this.knockRest = hard > C.leakAt ? C.knockRest : 0.8;
    if (hard > C.leakAt && this.world.leaking && !this.world.loss && this.world.leaks.length < TUNING.leaks.mostOpen) {
      this.world.spring({ x, y, z }, hard > C.floorAt ? (by === 'beast' ? TUNING.crewed.rammed[this.world.crew() - 1]! : 2) : 1, Math.min(0.6, 0.12 + hard * 0.16), by);
    }
    if (hard < C.floorAt) return;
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

  /** What a diver does with a piece. Each is a single press. */
  private handle(p: Player, target: Target | null): void {
    if (!target || target.kind === 'pot') return;
    this.world.spent.add(p.id);
    if (target.kind === 'octopus') this.stab(p);
    else if (target.kind === 'rope') this.world.voyage.take(p.id);
    else if (target.kind === 'slack') this.world.voyage.letGo(p.id);
    else if (target.kind === 'piece') this.world.voyage.grab(p.id, target.index);
    else if (target.kind === 'tie') this.world.voyage.tie(p.id, target.index);
    else if (target.kind === 'drop') this.world.voyage.letGo(p.id);
    else if (target.kind === 'stow') {
      this.world.did(p).hauled++;
      this.land(this.world.voyage.stow(target.index));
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
    const fine = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, heading: 0, turning: 0, wheel: 0, throttle: 0, ballast: 0, turns: 0, fire: 0, strain: 0, noise: 0 };
    for (const k of Object.keys(fine) as (keyof typeof fine)[]) fine[k] = round(c[k], 1e4);
    return { ...c, ...fine, ping: c.ping && { ...c.ping, age: round(c.ping.age) }, heard: c.heard.map((h) => ({ ...h, bearing: round(h.bearing, 100), loud: round(h.loud, 100) })) };
  }

  /** Send a ping, if the last has had time to come home. */
  ping(): boolean {
    const { craft } = this;
    if (craft.ping && craft.ping.age < TUNING.sonar.restSeconds) return false;
    craft.ping = sendPing(craft, this.hunter, this.wildlife.all);
    this.world.racket += TUNING.noise.ping;
    return true;
  }

  use(player: Player, target: Target, raking: boolean): void {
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
    if (target.kind === 'suit') {
      if ([...this.world.players.values()].some((p) => p !== player && p.suit === target.index)) return this.world.rest(player);
      player.task = 'station';
      player.work += STEP / TUNING.diver.dressSeconds;
      if (player.work < 1) return;
      player.suit = player.suit < 0 ? target.index : -1;
      player.lamp = player.suit >= 0;
      this.world.spent.add(player.id);
      return this.world.rest(player);
    }
    if (target.kind === 'harpoon') {
      this.world.spent.add(player.id);
      if (player.armed) player.armed = false;
      else player.armed = [...this.world.players.values()].filter((p) => p.armed).length < TUNING.harpoon.count;
      return this.world.rest(player);
    }
    player.task = 'station';
    if (target.kind === 'fire') {
      const C = TUNING.craft;
      const { craft } = this;
      if (raking ? craft.fire <= 0 : craft.fire >= 1) return this.world.rest(player);
      this.world.bustle += TUNING.noise.stoke;
      player.work += STEP / C.stokeSeconds;
      if (player.work < 1) return;
      player.work = 0;
      craft.fire = Math.max(0, Math.min(1, craft.fire + (raking ? -C.shovelful : C.shovelful)));
      if (!raking) this.world.did(player).stoked++;
      return;
    }
    if (target.kind === 'engine') {
      player.work += STEP / TUNING.hatch.seconds;
      if (player.work < 1) return;
      this.craft.running = !this.craft.running;
      this.world.spent.add(player.id);
      return this.world.rest(player);
    }
    if (target.kind === 'winch') {
      player.work = 0;
      const { rope } = this.world.trip;
      // There is nothing to wind while the end is home, or in somebody's hands.
      if (rope.by || (rope.piece < 0 && rope.long <= TUNING.salvage.hangs)) return this.world.rest(player);
      this.world.bustle += TUNING.noise.winch;
      if (rope.piece >= 0) this.world.did(player).hauled += STEP * 0.1;
      this.winding = true;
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
      this.hands = { ballast: 0, ...this.hands, wheel: on(BUTTON.right) - on(BUTTON.left), throttle: on(BUTTON.forward) - on(BUTTON.back) };
    } else if (kind === 'ballast') {
      const up = on(BUTTON.jump) || on(BUTTON.forward);
      const down = on(BUTTON.crouch) || on(BUTTON.back);
      this.hands = { wheel: 0, throttle: 0, ...this.hands, ballast: up - down };
    } else if (on(BUTTON.jump) && this.ping()) this.world.did(player).pings++;
  }

  /** Suits on their pegs fill from the sub's tank. */
  private fillSuits(everyone: Player[]): void {
    const D = TUNING.diver;
    for (const [i, air] of this.suits.entries()) {
      if (air >= 1 || this.tank <= 0 || everyone.some((p) => p.suit === i)) continue;
      const more = Math.min(1 - air, STEP / D.fillSeconds);
      this.suits[i] = air + more;
      this.tank = Math.max(0, this.tank - more * D.fillAir);
    }
  }
}
