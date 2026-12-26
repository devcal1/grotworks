/** The crew's side of the weapons: fetching, loading, aiming, letting fly, and what it does to the gnomes and to whoever stands behind. */
import { alongBow, alongGun, bowJob, FITS, type Shot, fromSea, gunJob, layGun, muzzleOf, RAILING, stepShot, strikes, takes, tipped, toSea } from './gunnery.ts';
import { BURNT, type Loose } from './loose.ts';
import { bodyHeight, BUTTON, STEP } from './movement.ts';
import { DECKS, GUNS, PORT, SHEER, SHIP, seaOn } from './ship.ts';
import type { Ship } from './race.ts';
import type { Rival } from './gnomes.ts';
import type { Target } from './use.ts';
import { heightAt } from './water.ts';
import type { Player, World } from './world.ts';
import { TUNING } from '../tuning.ts';

const G = TUNING.guns;
const H = TUNING.towing;
const B = TUNING.throwers;
type Store = Extract<Target, { kind: 'store' }>['of'];

export class Armoury {
  private readonly world: World;
  private readonly is: Ship;
  private readonly rival: Rival;
  private readonly random: () => number;
  /** Metres a second the ship truly moves. */
  private readonly going: () => { x: number; z: number };
  /** A ball has come aboard, somewhere on her. */
  private readonly holed: (what: 'hull' | 'sail', on: { x: number; y: number; z: number }) => void;
  /** How many have ever been let off. */
  shots = 0;
  /** How many have a hand to the rope this step. */
  private heaving = 0;

  constructor(world: World, is: Ship, rival: Rival, random: () => number, going: Armoury['going'], holed: Armoury['holed']) {
    [this.world, this.is, this.rival, this.random, this.going, this.holed] = [world, is, rival, random, going, holed];
  }

  reset(): void {
    this.heaving = 0;
  }

  step(): void {
    this.perish();
    this.fly();
    this.drag();
  }

  /** Powder that gets wet is spoilt. */
  private perish(): void {
    const { world } = this;
    const state = world.flooding();
    const under = (l: Loose) => SHIP.rooms.some((r, i) => l.x > r.x0 && l.x < r.x1 && l.y > r.floor - 0.1 && l.y < r.ceiling && heightAt(SHIP, state, i, l.x, l.z) > l.y + 0.08);
    for (const l of world.loose) if (l.by !== BURNT && l.kind === 'charge') l.full ||= under(l);
  }

  /** The sea coming in at open ports: tonnes this step. */
  leak(): number {
    const { is, world } = this;
    let gain = 0;
    for (const [i, g] of is.guns.entries()) {
      if (!g.port) continue;
      const { x, z } = SHIP.cannons[i]!;
      const wide = Math.sign(z) * SHEER.halfAt(x, PORT.sill);
      const over = Math.min(1.2, seaOn(is, x, wide) - Math.max(PORT.sill, heightAt(SHIP, world.flooding(), GUNS, x, wide)));
      if (over > 0) gain += G.pours * over ** 1.5 * STEP;
    }
    return gain;
  }

  private launch(kind: Shot['kind'], by: Shot['by'], at: { x: number; y: number; z: number }, way: { x: number; y: number; z: number }, speed: number, going: { x: number; z: number }): void {
    this.is.shots.push({ id: ++this.shots, by, kind, at: this.is.clock, ...at, vx: way.x * speed + going.x, vy: way.y * speed, vz: way.z * speed + going.z, end: null });
  }

  /** It goes off, jumps back inboard, and floors anyone who was standing behind it. Whoever fired it knows better. */
  private fire(i: number): void {
    const { is } = this;
    const g = is.guns[i]!;
    const side = Math.sign(SHIP.cannons[i]!.z);
    this.launch(g.shot!, 'us', toSea(is, muzzleOf(i)), tipped(is, alongGun(side, g.aim, g.lift)), G.speed, this.going());
    this.spend(i);
    this.kick(i, (p, x) => Math.abs(p.x - x) < 0.62 && p.z * side < 2.1 && p.z * side > 0.2);
  }
  private spend(i: number): void {
    const g = this.is.guns[i]!;
    Object.assign(g, { step: 0, foul: true, shot: null, out: false, work: 0, bangs: g.bangs + 1 });
  }
  private kick(i: number, caught: (p: Player, x: number) => boolean): void {
    const { x, z } = SHIP.cannons[i]!;
    for (const p of this.world.players.values()) {
      if (p.out || p.adrift || p.y < DECKS.gun - 0.2 || p.y > DECKS.gun + 1 || (p.post >= 0 && SHIP.posts[p.post]!.gun === i) || !caught(p, x)) continue;
      this.world.floor(p, G.floors, 0, -Math.sign(z) * G.push);
    }
  }

  /** Everything in the air, ours and theirs. */
  private fly(): void {
    const { is, rival } = this;
    for (const s of is.shots) {
      if (s.end) continue;
      const them = is.gnomes;
      const target = s.by === 'us' ? them : is;
      const size = s.by === 'us' ? TUNING.gnomes.size : 1;
      const bolt = s.kind === 'bolt';
      const over = bolt && s.by === 'us' ? RAILING : 0;
      stepShot(s, is, (from, to) => (bolt && s.by === 'gnomes' && this.skewer(from, to, s)) || (target && strikes(target, from, to, size, over)?.what) || null);
      const end = s.end as Shot['end'];
      if (!end) continue;
      const { what } = end;
      if (s.by === 'gnomes') {
        if (!bolt && (what === 'hull' || what === 'sail')) this.holed(what, fromSea(is, end));
        continue;
      }
      if (!them) continue;
      if (bolt) {
        if (what === 'hull' || what === 'sail') rival.prick(what);
        else if (Math.hypot(end.x - them.x, end.z - them.z) < G.insults) rival.sulk();
        continue;
      }
      // They know when they are being shot at, however badly.
      if (Math.hypot(end.x - them.x, end.z - them.z) < G.insults) rival.provoke();
      if (what !== 'hull' && what !== 'sail') continue;
      if (s.kind !== 'harpoon') rival.hit(what, s.kind === 'ball');
      else if (what === 'hull') {
        const far = Math.hypot(...this.between(them).slice(0, 2) as [number, number]);
        is.tow = { long: Math.max(H.least, far), chop: 0, since: is.clock };
      }
    }
    is.shots = is.shots.filter((s) => !s.end || is.clock - s.end.at < 2.5);
  }

  /** Has one of their bolts caught anybody? It takes them off their feet, and that is all. Whoever crouches is a smaller mark. */
  private skewer(from: { x: number; y: number; z: number }, to: { x: number; y: number; z: number }, s: Shot): 'goblin' | null {
    const { is, world } = this;
    if (Math.hypot(to.x - is.x, to.z - is.z) > 16) return null;
    const [a, b] = [fromSea(is, from), fromSea(is, to)];
    const [dx, dy, dz] = [b.x - a.x, b.y - a.y, b.z - a.z];
    for (const p of world.players.values()) {
      if (p.out || p.adrift || p.dead || p.down || p.y < DECKS.top - 0.2) continue;
      const chest = { x: p.x, y: p.y + bodyHeight(p.crouched) * 0.6, z: p.z };
      const part = Math.max(0, Math.min(1, ((chest.x - a.x) * dx + (chest.y - a.y) * dy + (chest.z - a.z) * dz) / (dx * dx + dy * dy + dz * dz)));
      if (Math.hypot(a.x + dx * part - chest.x, a.y + dy * part - chest.y, a.z + dz * part - chest.z) > B.hits) continue;
      const flat = Math.hypot(dx, dz) || 1;
      if (!world.floor(p, B.floors, (dx / flat) * B.push, (dz / flat) * B.push)) continue;
      return 'goblin';
    }
    return null;
  }

  /** From our bow to their stern. */
  private between(them: { x: number; z: number; heading: number }): [number, number] {
    const { is } = this;
    const stern = -9 * TUNING.gnomes.size;
    return [them.x + Math.cos(them.heading) * stern - is.x - Math.cos(is.heading) * SHIP.bowgun.x, them.z + Math.sin(them.heading) * stern - is.z - Math.sin(is.heading) * SHIP.bowgun.x];
  }

  /** The rope: it holds them back and pulls us along, and wrenches our bow about in a big sea. They chop at it all the while. */
  private drag(): void {
    const { is } = this;
    const { tow, gnomes: them } = is;
    const hands = this.heaving;
    this.heaving = 0;
    if (!tow) return;
    if (!them || them.home) return void (is.tow = null);
    tow.long = Math.max(H.least, tow.long - hands * H.winds * STEP);
    const [dx, dz] = this.between(them);
    const far = Math.max(1e-6, Math.hypot(dx, dz));
    const over = far - tow.long;
    tow.chop += (STEP / H.chops) * (them.doing === 'sailing' ? 1 : H.distracted);
    if (tow.chop >= 1 || over > H.breaks) return void (is.tow = null);
    if (over <= 0) return;
    const [nx, nz] = [dx / far, dz / far];
    const taut = Math.min(1, over / 3);
    const [ours, theirs] = [is, them].map((s) => Math.cos(s.heading) * nx + Math.sin(s.heading) * nz) as [number, number];
    is.speed = Math.max(0, is.speed + H.pulls * taut * ours * STEP);
    them.speed = Math.max(0, them.speed - H.pulls * taut * theirs * STEP);
    // Together they give way to it a little, whatever the wind says.
    const give = Math.min(over / 2, H.gives * taut * STEP);
    is.x += nx * give;
    is.z += nz * give;
    if (!them.anchor) {
      them.x -= nx * give;
      them.z -= nz * give;
    }
    const old = Math.min(1, (is.clock - tow.since) / H.wearies);
    is.turning += ((Math.cos(is.heading) * nz - Math.sin(is.heading) * nx) * H.swings + Math.sin(is.clock * 0.45) * H.wrenches * is.storm * old) * taut * STEP;
  }

  /** The gnomes let fly. `way` is in the world. */
  answer(at: { x: number; y: number; z: number }, way: { x: number; y: number; z: number }, going: { x: number; z: number }, kind: 'ball' | 'bolt'): void {
    this.launch(kind, 'gnomes', at, way, kind === 'ball' ? G.speed : B.speed, going);
  }

  /** Is what is kept in a store fit to take? Powder in a flooded powder room is not. */
  private wet(): boolean {
    const { x, z } = SHIP.stores.find((s) => s.of === 'charge')!;
    return heightAt(SHIP, this.world.flooding(), 2, x, z) > DECKS.gun + G.dry;
  }

  /** Out of a store and into someone's arms. There are only so many of each about, so the one longest forgotten turns up again. */
  private take(player: Player, of: Store): void {
    const { world } = this;
    world.rest(player);
    world.spent.add(player.id);
    const all = world.loose.filter((l) => l.kind === of);
    const far = (l: Loose) => Math.hypot(l.x - player.x, l.z - player.z) + (l.full ? 100 : 0);
    const item = all.find((l) => l.by === BURNT) ?? all.filter((l) => !l.by).sort((a, b) => far(b) - far(a))[0];
    if (!item) return;
    Object.assign(item, { by: player.id, full: of === 'charge' && this.wet(), still: false, afloat: false, x: player.x, y: player.y + 0.6, z: player.z, vx: 0, vy: 0, vz: 0, thrown: 0 });
    player.task = 'carry';
  }

  /** Into a gun with whatever is in its arms. False if it will not go. */
  feed(player: Player, item: Loose, index: number): boolean {
    const { is } = this;
    if (index < 0) {
      if (item.kind !== 'harpoon' || is.bow.step || is.tow) return false;
      Object.assign(is.bow, { step: 1, work: 0 });
      item.by = BURNT;
      return true;
    }
    const g = is.guns[index]!;
    if (!takes(g, item) || (item.kind === 'charge' && item.full)) return false;
    if (FITS.has(item.kind)) g.shot = item.kind;
    g.step++;
    g.work = 0;
    item.by = BURNT;
    return true;
  }

  /** Empty hands on a gun, the harpoon gun, or a store. False if it is none of these. */
  use(player: Player, target: Target, other: boolean): boolean {
    if (target.kind === 'store') this.take(player, target.of);
    else if (target.kind === 'gun') this.serve(player, target.index, other);
    else if (target.kind === 'bowgun') this.bow(player, other);
    else return false;
    return true;
  }

  /** Hold on until a job is done. Two at it are twice as quick. */
  private work(player: Player, on: { work: number }, seconds: number): boolean {
    on.work += STEP / seconds;
    player.task = 'station';
    player.work = Math.min(1, on.work);
    if (on.work < 1) return false;
    on.work = 0;
    this.world.spent.add(player.id);
    this.world.rest(player);
    return true;
  }

  private aim(player: Player, gun: number): void {
    const { world } = this;
    const post = SHIP.posts.findIndex((p) => p.gun === gun);
    world.rest(player);
    world.spent.add(player.id);
    if ([...world.players.values()].some((p) => p.post === post)) return;
    Object.assign(player, { post, crouched: false, task: 'station' });
  }

  private serve(player: Player, i: number, other: boolean): void {
    const { is, world } = this;
    const g = is.guns[i]!;
    if (other) {
      if (!g.port) return world.rest(player);
      if (this.work(player, g, G.shuts)) Object.assign(g, { port: false, out: false });
      return;
    }
    const job = gunJob(g);
    if (!job) return world.rest(player);
    if (job === 'aim') return this.aim(player, i);
    if (!this.work(player, g, { swab: G.swabs, ram: G.rams, haul: G.hauls }[job])) return;
    if (job === 'swab') g.foul = false;
    else if (job === 'haul') g.port = g.out = true;
    // A spark left in a barrel nobody swabbed.
    else if (g.step === 1 && g.foul && this.random() < G.early) {
      this.spend(i);
      const { x, z } = SHIP.cannons[i]!;
      this.kick(i, (p) => Math.hypot(p.x - x, p.z - z) < G.near);
    } else g.step++;
  }

  private bow(player: Player, other: boolean): void {
    const { is, world } = this;
    const { bow } = is;
    if (other) {
      if (!is.tow) return world.rest(player);
      if (this.work(player, bow, H.cuts)) is.tow = null;
      return;
    }
    const job = bowJob(is);
    if (!job) return world.rest(player);
    if (job === 'aim') return this.aim(player, -1);
    if (job === 'heave') {
      this.heaving++;
      Object.assign(player, { task: 'station', work: 0 });
      world.did(player).hoisted += STEP;
      return;
    }
    if (this.work(player, bow, job === 'tie' ? H.ties : H.cocks)) bow.step++;
  }

  /** At one of the guns: it points wherever its gunner looks, and a click lets fly. A bolt thrower is wound back from here too. */
  man(player: Player, on: (bit: number) => number): void {
    const { is, world } = this;
    const post = SHIP.posts[player.post]!;
    const { gun, thrower } = post;
    const own = thrower !== undefined ? is.throwers[thrower]! : gun! < 0 ? is.bow : is.guns[gun!]!;
    const { aim, lift } = layGun(is, post, player.yaw, player.pitch, G.slack);
    Object.assign(own, { aim, lift });
    const click = on(BUTTON.throw);
    if (thrower !== undefined) {
      const t = is.throwers[thrower]!;
      if (on(BUTTON.jump)) t.wound = Math.min(1, t.wound + STEP / B.winds);
      if (!click || t.wound < 1) return;
      const way = alongGun(Math.sign(post.at.z), aim, lift);
      this.launch('bolt', 'us', toSea(is, along(post.at, way, 0.5)), tipped(is, way), B.speed, this.going());
      Object.assign(t, { wound: 0, bangs: t.bangs + 1 });
      return;
    }
    if (!click) return;
    if (gun! >= 0) {
      const g = is.guns[gun!]!;
      if (gunJob(g) !== 'aim') return;
      world.did(player).fired++;
      return this.fire(gun!);
    }
    if (is.bow.step !== 3) return;
    const way = alongBow(aim, lift);
    this.launch('harpoon', 'us', toSea(is, along(SHIP.bowgun, way, 0.9)), tipped(is, way), H.speed, this.going());
    Object.assign(is.bow, { step: 0, work: 0, bangs: is.bow.bangs + 1 });
    world.did(player).fired++;
  }
}

/** So far along a way from somewhere. */
const along = (at: { x: number; y: number; z: number }, way: { x: number; y: number; z: number }, far: number) => ({ x: at.x + way.x * far, y: at.y + way.y * far, z: at.z + way.z * far });
