import * as THREE from 'three/webgpu';
import { letGo } from './letgo.ts';
import { alongBow, alongGun, type Cannon, flying, fromSea, type Shot, tipped, toSea, untipped } from '../../sim/gunnery.ts';
import type { LooseKind } from '../../sim/level.ts';
import type { Ship } from '../../sim/race.ts';
import { PORT, SHEER, SHIP } from '../../sim/ship.ts';
import { TUNING } from '../../tuning.ts';
import type { Assets } from './assets.ts';
import { ease } from './ease.ts';
import { Glow } from './seamarks.ts';
import type { Spray } from './spray.ts';
import { Launcher } from './throwers.ts';
import { Timber, WOOD } from './timber.ts';
import { piece } from './vessel.ts';

const DRY = { y: -100 };
const v3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const G = TUNING.guns;
const SKIN = 0.16;
/** Metres a gun runs out, and how far inboard it jumps. */
const [OUT, KICK] = [0.5, 0.35];

/** The middle of a port, just outside her boards. */
const portAt = (x: number, side: number) => side * (Math.max(SHEER.halfAt(x, PORT.sill), SHEER.halfAt(x, PORT.top)) + SKIN + 0.04);

/** Point something built along +Z this way, without any roll. */
const point = (o: THREE.Object3D, way: { x: number; y: number; z: number }) => o.rotation.set(-Math.asin(way.y / Math.hypot(way.x, way.y, way.z)), Math.atan2(way.x, way.z), 0, 'YXZ');

interface Gun { carriage: THREE.Group; barrel: THREE.Group; lid: THREE.Group; rod: THREE.Mesh; out: number; lift: number; bangs: number; x: number; side: number }

/** Her weapons as they are being used, in her coordinates, and in `sky` everything they have let off, in the sea's directions. */
export class Battery {
  readonly group = new THREE.Group();
  readonly sky = new THREE.Group();
  private readonly guns: Gun[];
  private readonly bow = new THREE.Group();
  private readonly loaded: THREE.Mesh;
  private readonly coil: THREE.Mesh;
  private readonly crank: THREE.Mesh;
  private readonly rope: THREE.Mesh;
  private readonly stuck: THREE.Mesh;
  private readonly flash = new Glow('#ffb060', 5);
  private lit = 0;
  private bangs = -1;
  private readonly flyers = new Map<number, { mesh: THREE.Mesh; trail: number; ended: boolean }>();
  private readonly painted: THREE.Material;
  private readonly shape: (kind: Shot['kind']) => THREE.BufferGeometry;
  private readonly launchers: Launcher[];
  /** Bolts left standing in either ship, where they went in and which way, in her own coordinates. */
  private quills: { mesh: THREE.Mesh; ours: boolean; at: { x: number; y: number; z: number }; way: { x: number; y: number; z: number } }[] = [];
  private clock = 0;
  private readonly spray: Spray;

  constructor(assets: Assets, painted: THREE.Material, shape: (kind: LooseKind) => THREE.BufferGeometry, spray: Spray) {
    [this.painted, this.shape, this.spray] = [painted, (kind) => (kind === 'bolt' ? assets.tackle.get('bolt')! : shape(kind)), spray];
    const mesh = (name: string) => piece(assets, name, painted);
    this.guns = SHIP.cannons.map(({ x, z }, i) => {
      const side = Math.sign(z);
      const wood = new THREE.Group();
      wood.add(mesh('carriage'));
      wood.rotation.y = side > 0 ? 0 : Math.PI;
      const iron = new THREE.Group();
      const rod = mesh('rammer');
      iron.add(mesh(`our_gun_${i % 2}`), rod);
      // Hung from its hinge, so that the side it faces can be turned about without its swing.
      const flap = new THREE.Group();
      const boards = mesh('our_lid');
      boards.rotation.y = side > 0 ? 0 : Math.PI;
      flap.add(boards);
      flap.position.set(x, PORT.top, portAt(x, side));
      this.group.add(wood, iron, flap);
      return { carriage: wood, barrel: iron, lid: flap, rod, out: 0, lift: 0, bangs: -1, x, side };
    });
    this.launchers = SHIP.throwers.map((_, i) => new Launcher(assets, painted, 'our', i));
    this.group.add(...this.launchers.map((l) => l.group));
    this.loaded = mesh('harpoon');
    this.loaded.rotation.y = -Math.PI / 2;
    this.loaded.position.z = 0.55;
    this.coil = mesh('harpoon_coil');
    this.crank = mesh('harpoon_crank');
    this.crank.position.z = -0.25;
    this.bow.position.set(SHIP.bowgun.x, SHIP.bowgun.y, SHIP.bowgun.z);
    this.bow.add(mesh('our_harpoon_gun'), this.loaded, this.coil, this.crank);
    this.rope = new THREE.Mesh(new THREE.BufferGeometry(), painted);
    this.rope.userData.wet = DRY;
    this.rope.frustumCulled = false;
    this.stuck = mesh('harpoon');
    this.group.add(this.bow, this.rope, this.stuck);
    this.sky.add(this.flash.sprite);
  }

  update(ship: Ship, out: THREE.Matrix4, dt: number): void {
    for (const [i, g] of ship.guns.entries()) this.gun(this.guns[i]!, g, dt);
    for (const [i, t] of ship.throwers.entries()) this.launchers[i]!.update(t, dt);
    const { bow, tow } = ship;
    point(this.bow, alongBow(bow.aim, bow.lift));
    this.loaded.visible = bow.step > 0;
    this.loaded.position.z = ease(this.loaded.position.z, bow.step === 3 ? 0.3 : 0.62, 4, dt);
    this.coil.visible = bow.step > 1 || !tow && bow.step === 1 && bow.work > 0;
    if (tow || bow.step === 2) this.crank.rotation.x = -(tow ? tow.long * 2.2 : bow.work * 26);
    if (this.bangs >= 0 && bow.bangs > this.bangs) this.smoke(v3(SHIP.bowgun.x, SHIP.bowgun.y, 0).applyMatrix4(out), v3(1, 0.1, 0).transformDirection(out), 14, 0.7);
    this.bangs = bow.bangs;
    this.fly(ship);
    this.bristle(ship);
    this.line(ship, out);
    this.lit *= Math.exp(-14 * dt);
    this.flash.sprite.visible = this.lit > 0.02;
    this.flash.set(this.lit * 2.2, 0, 0);
  }

  private gun(own: Gun, g: Cannon, dt: number): void {
    const { x, side } = own;
    if (own.bangs >= 0 && g.bangs > own.bangs) own.out = -KICK;
    own.bangs = g.bangs;
    // Hauled out as the ropes come in, a heave at a time.
    const hauling = g.step === 4 && !g.out ? g.work * 0.9 : 0;
    own.out = ease(own.out, g.out ? OUT : hauling * OUT, own.out < -0.01 ? 2.2 : 9, dt);
    own.lift = ease(own.lift, g.port || hauling > 0.1 ? 1 : 0, 8, dt);
    const z = SHIP.cannons[this.guns.indexOf(own)]!.z;
    own.carriage.position.set(x, 0, z + side * Math.min(own.out, 0.32));
    own.barrel.position.set(x, G.barrel, z + side * (own.out - 0.1));
    // It only swings once it is through the port.
    const free = THREE.MathUtils.clamp(own.out / OUT, 0, 1);
    point(own.barrel, alongGun(side, g.aim * free, g.lift * free));
    own.lid.rotation.x = -side * own.lift * 1.75;
    own.rod.visible = g.work > 0 && g.step < 4;
    own.rod.position.z = 0.35 - Math.abs(Math.sin(g.work * 9)) * 0.75;
  }

  /** What is in the air, what it trails, and what it does where it comes down. */
  private fly(ship: Ship): void {
    const seen = new Set<number>();
    for (const s of ship.shots) {
      seen.add(s.id);
      const slim = s.kind === 'harpoon' || s.kind === 'bolt';
      let own = this.flyers.get(s.id);
      if (!own) {
        const mesh = new THREE.Mesh(this.shape(s.kind), this.painted);
        mesh.userData.wet = DRY;
        mesh.scale.setScalar(s.kind === 'ball' ? 1.35 : s.kind === 'harpoon' ? 1 : s.kind === 'bolt' ? 1.6 : 1.5);
        this.sky.add(mesh);
        this.flyers.set(s.id, own = { mesh, trail: 0, ended: false });
        if (!slim && ship.clock - s.at < 0.5) this.boom(s, ship);
      }
      const { mesh } = own;
      const p = flying(s, ship.clock);
      mesh.position.set(p.x - ship.x, p.y, p.z - ship.z);
      const age = ship.clock - s.at;
      if (slim) mesh.quaternion.setFromUnitVectors(v3(1, 0, 0), v3(s.vx, s.vy - G.falls * age, s.vz).normalize());
      else mesh.rotation.set(age * 9, age * 3, age * 6);
      const down = !!s.end && ship.clock >= s.end.at;
      mesh.visible = !down && age >= 0;
      if (mesh.visible && !slim && age - own.trail > 0.035) {
        own.trail = age;
        this.spray.smoke({ x: mesh.position.x, y: mesh.position.y, z: mesh.position.z }, { x: 0, y: 0.1, z: 0 }, 1, 0.35, 0.3);
      }
      if (!down || own.ended) continue;
      own.ended = true;
      const at = v3(s.end!.x - ship.x, s.end!.y, s.end!.z - ship.z);
      if (s.end!.what === 'sea') this.spray.plume(at, s.kind === 'ball' ? 1 : s.kind === 'bolt' ? 0.25 : 0.45);
      else if (s.kind === 'bolt') {
        if (s.end!.what === 'hull') this.stick(s, ship, at);
      }
      else if (s.kind !== 'harpoon') {
        this.spray.smoke(at, { x: -s.vx * 0.06, y: 1.5, z: -s.vz * 0.06 }, 16, 0.9, 1);
        if (s.end!.what === 'hull') this.splinters(at, s);
      }
    }
    for (const [id, own] of this.flyers) if (!seen.has(id)) {
      letGo(own.mesh);
      this.flyers.delete(id);
    }
  }
  /** A bolt goes into her planks, and there it stays. */
  private stick(s: Shot, ship: Ship, at: THREE.Vector3): void {
    this.spray.bits(at, { x: -s.vx * 0.06, y: 2, z: -s.vz * 0.06 }, 7);
    const ours = s.by === 'gnomes';
    const hull = ours ? ship : ship.gnomes;
    if (!hull) return;
    const t = s.end!.at - s.at;
    const mesh = new THREE.Mesh(this.shape('bolt'), this.painted);
    mesh.userData.wet = DRY;
    mesh.scale.setScalar(1.3);
    this.quills.push({ mesh, ours, at: fromSea(hull, s.end!, ours ? 1 : TUNING.gnomes.size), way: untipped(hull, { x: s.vx, y: s.vy - G.falls * t, z: s.vz }) });
    this.sky.add(mesh);
    if (this.quills.length > 40) letGo(this.quills.shift()!.mesh);
  }
  private bristle(ship: Ship): void {
    // Another race, and somebody has pulled them all out.
    if (ship.clock < this.clock - 5) for (const q of this.quills.splice(0)) letGo(q.mesh);
    this.clock = ship.clock;
    for (const { mesh, ours, at, way } of this.quills) {
      const hull = ours ? ship : ship.gnomes;
      mesh.visible = !!hull;
      if (!hull) continue;
      const p = toSea(hull, at, ours ? 1 : TUNING.gnomes.size);
      const w = tipped(hull, way);
      mesh.position.set(p.x - ship.x, p.y, p.z - ship.z);
      mesh.quaternion.setFromUnitVectors(v3(1, 0, 0), v3(w.x, w.y, w.z).normalize());
    }
  }

  private boom(s: Shot, ship: Ship): void {
    const at = v3(s.x - ship.x, s.y, s.z - ship.z);
    this.flash.sprite.position.copy(at);
    this.lit = 1;
    this.smoke(at, v3(s.vx, s.vy, s.vz).normalize(), 40, 1.5);
  }
  private smoke(at: THREE.Vector3, way: THREE.Vector3, many: number, size: number): void {
    for (let i = 0; i < many; i++) {
      const hard = (i / many) * 7 + 0.6;
      this.spray.smoke(at, { x: way.x * hard, y: way.y * hard + 0.3, z: way.z * hard }, 1, size, 0.6);
    }
  }
  private splinters(at: THREE.Vector3, s: Shot): void {
    this.spray.bits(at, { x: -s.vx * 0.1, y: 3.5, z: -s.vz * 0.1 }, 26);
  }

  /** The rope behind a harpoon, in the air or fast in the gnomes. */
  private line(ship: Ship, out: THREE.Matrix4): void {
    const { tow, gnomes } = ship;
    const flight = ship.shots.find((s) => s.kind === 'harpoon' && !(s.end && ship.clock >= s.end.at));
    this.rope.visible = !!flight || !!(tow && gnomes);
    this.stuck.visible = !flight && !!(tow && gnomes);
    if (!this.rope.visible) return;
    const back = out.clone().invert();
    const from = v3(SHIP.bowgun.x + 0.5, SHIP.bowgun.y - 0.05, 0);
    const at = flight ? flying(flight, ship.clock) : toSea(gnomes!, { x: -10.6, y: 2.2, z: 0.6 }, TUNING.gnomes.size);
    const to = v3(at.x - ship.x, at.y, at.z - ship.z).applyMatrix4(back);
    const far = from.distanceTo(to);
    const slack = flight ? far * 0.05 : Math.min(3, Math.sqrt(Math.max(0, (tow!.long + 2) ** 2 - far ** 2)) * 0.1) + 0.15;
    const down = v3(0, -1, 0).transformDirection(back);
    const points = Array.from({ length: 9 }, (_, i) => from.clone().lerp(to, i / 8).addScaledVector(down, 4 * (i / 8) * (1 - i / 8) * slack));
    // It frays as they chop.
    const worn = 0.04 * (1 - 0.45 * (tow?.chop ?? 0));
    const t = new Timber(786);
    t.shape(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 30, worn, 6), new THREE.Matrix4(), '#b49c68', WOOD, 0.4);
    this.rope.geometry.dispose();
    this.rope.geometry = t.geometry();
    this.stuck.position.copy(to);
    this.stuck.quaternion.setFromUnitVectors(v3(1, 0, 0), to.clone().sub(from).normalize());
  }
}

/** The gnomes' one gun a side, seen only when its port comes up. In their ship's coordinates. */
export class Retort {
  readonly group = new THREE.Group();
  private readonly lid = new THREE.Group();
  private readonly barrel: THREE.Mesh;
  private readonly match = new Glow('#ff9a40', 1.4);
  private readonly dark: THREE.Mesh;
  private open = 0;
  private side = 1;

  constructor(assets: Assets, painted: THREE.Material) {
    this.lid.add(piece(assets, 'their_lid', painted, false));
    this.barrel = piece(assets, 'their_gun', painted, false);
    const t = new Timber(792);
    t.block([-PORT.half - 0.02, PORT.sill - 0.02, -0.02], [PORT.half + 0.02, PORT.top + 0.02, 0.02], '#0c0a0c');
    this.dark = new THREE.Mesh(t.geometry(), painted);
    this.group.add(this.lid, this.barrel, this.dark, this.match.sprite);
  }

  update(gun: { side: -1 | 1; at: number } | null, clock: number, far: number, time: number, dt: number): void {
    if (gun) this.side = gun.side;
    this.open = ease(this.open, gun ? 1 : 0, 3, dt);
    this.group.visible = this.open > 0.02;
    if (!this.group.visible) return;
    const { x } = SHIP.cannons[0]!;
    const z = portAt(x, this.side) + this.side * 0.1;
    this.lid.children[0]!.rotation.y = this.side > 0 ? 0 : Math.PI;
    this.lid.position.set(x, PORT.top, z + this.side * 0.05);
    this.lid.rotation.x = -this.side * this.open * 1.75;
    this.dark.position.set(x, 0, z);
    this.barrel.position.set(x, G.barrel + 0.05, z - this.side * (0.9 - this.open * 0.55));
    this.barrel.rotation.y = this.side > 0 ? 0 : Math.PI;
    // It burns brighter as it comes down on the powder.
    const soon = gun ? THREE.MathUtils.clamp(1 - (gun.at - clock) / TUNING.gnomes.gun.warns, 0, 1) : 0;
    this.match.sprite.visible = !!gun;
    this.match.sprite.position.set(x + 0.3, PORT.top - 0.2 - soon * 0.2, z + this.side * 0.2);
    this.match.set(0.5 + soon * 1.6 + Math.sin(time * 40) * 0.2, far, 0);
  }
}
