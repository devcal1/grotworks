import * as THREE from 'three/webgpu';
import { alongBow, alongGun, type Cannon, flying, type Shot, toSea } from '../../sim/gunnery.ts';
import type { LooseKind } from '../../sim/level.ts';
import type { Ship } from '../../sim/race.ts';
import { DECKS, PORT, SHEER, SHIP } from '../../sim/ship.ts';
import { TUNING } from '../../tuning.ts';
import { ease } from './goblin.ts';
import { Glow } from './seamarks.ts';
import type { Spray } from './spray.ts';
import { BRASS, IRON, Timber, WOOD } from './timber.ts';

const DRY = { y: -100 };
const v3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const place = (x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) =>
  new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)).setPosition(x, y, z);
const G = TUNING.guns;
const SKIN = 0.16;
/** Metres a gun runs out, and how far inboard it jumps. */
const [OUT, KICK] = [0.5, 0.35];

/** A carriage, facing along +Z, from the middle of the gun's place on the deck. */
export function carriage(t: Timber, x: number, z: number, side: number, trim: string, wheels: string): void {
  const y = DECKS.gun;
  t.block([x - 0.32, y + 0.12, z - 0.55], [x + 0.32, y + 0.4, z + 0.55], trim);
  // Cheeks, stepped down towards the back.
  for (const dx of [-0.26, 0.26]) for (const [from, high] of [[-0.5, 0.58], [-0.12, 0.76]] as const) {
    const [a, b] = [z + side * from, z + side * 0.5];
    t.block([x + dx - 0.05, y + 0.36, Math.min(a, b)], [x + dx + 0.05, y + high, Math.max(a, b)], trim);
  }
  for (const [dx, dz] of [[-0.36, -0.38], [0.36, -0.38], [-0.36, 0.38], [0.36, 0.38]] as const) t.shape(new THREE.CylinderGeometry(0.14, 0.14, 0.08, 16), place(x + dx, y + 0.14, z + dz, 0, 0, Math.PI / 2), wheels, WOOD, 0.5);
}
/** A barrel along +Z, about the pins it rests on. */
export function barrel(t: Timber, at: THREE.Matrix4, iron: string, band: string): void {
  const put = (z: number, turn = Math.PI / 2) => place(0, 0, z, turn).premultiply(at);
  t.shape(new THREE.CylinderGeometry(0.135, 0.19, 1.6, 20), put(0.05), iron, IRON, 0.6);
  t.shape(new THREE.CylinderGeometry(0.085, 0.085, 0.02, 16), put(0.86), '#08070a', WOOD, 0);
  t.shape(new THREE.TorusGeometry(0.125, 0.035, 8, 22), put(0.84, 0), iron, IRON, 0.8);
  for (const [z, r] of [[0.35, 0.155], [-0.2, 0.175], [-0.62, 0.187]] as const) t.shape(new THREE.TorusGeometry(r, 0.02, 6, 22), put(z, 0), band, BRASS, 0.7);
  t.shape(new THREE.SphereGeometry(0.19, 18, 10), put(-0.75), iron, IRON, 0.5);
  t.shape(new THREE.SphereGeometry(0.07, 12, 8), put(-0.98), iron, IRON, 0.8);
  t.shape(new THREE.CylinderGeometry(0.05, 0.05, 0.62, 10), place(0, 0, 0, 0, 0, Math.PI / 2).premultiply(at), iron, IRON, 0.7);
}
/** The lid of a port, hung from the origin, for the side it is on. */
function lid(t: Timber, at: THREE.Matrix4, colour: string, trim: string): void {
  const high = PORT.top - PORT.sill;
  const o = v3(0, 0, 0).applyMatrix4(at);
  for (let i = 0; i < 3; i++) t.block([o.x - PORT.half - 0.03, o.y - ((i + 1) * high) / 3 + 0.008, o.z - 0.035], [o.x + PORT.half + 0.03, o.y - (i * high) / 3, o.z + 0.035], colour);
  for (const dx of [-0.32, 0.32]) t.block([o.x + dx - 0.04, o.y - high + 0.06, o.z - 0.055], [o.x + dx + 0.04, o.y + 0.05, o.z + 0.055], trim, IRON);
}
/** The middle of a port, just outside her boards. */
const portAt = (x: number, side: number) => side * (Math.max(SHEER.halfAt(x, PORT.sill), SHEER.halfAt(x, PORT.top)) + SKIN + 0.04);

/** Her guns run in behind shut ports, for wherever nobody is going to touch them. */
export function stowed(t: Timber, trim: string, wheels: string): void {
  for (const { x, z } of SHIP.cannons) {
    const s = Math.sign(z);
    carriage(t, x, z, s, trim, wheels);
    barrel(t, place(x, G.barrel, z - s * 0.1, 0, s > 0 ? 0 : Math.PI), '#2f2e35', '#4a4954');
    lid(t, place(x, PORT.top, portAt(x, s)), trim, '#34333b');
  }
  harpoonGun(t, place(SHIP.bowgun.x, SHIP.bowgun.y, 0, 0, Math.PI / 2), trim);
}
function harpoonGun(t: Timber, at: THREE.Matrix4, trim: string): void {
  const put = (x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) => place(x, y, z, rx, ry, rz).premultiply(at);
  t.shape(new THREE.CylinderGeometry(0.085, 0.12, 1.15, 16), put(0, 0, 0.18, Math.PI / 2), '#34333b', IRON, 0.6);
  t.shape(new THREE.CylinderGeometry(0.055, 0.055, 0.02, 14), put(0, 0, 0.762, Math.PI / 2), '#08070a', WOOD, 0);
  for (const z of [0.72, 0.3, -0.1]) t.shape(new THREE.TorusGeometry(z > 0.5 ? 0.09 : 0.115, 0.02, 6, 20), put(0, 0, z), '#b8863a', BRASS, 0.8);
  // A fork under it, and a stock to swing it by.
  for (const x of [-0.16, 0.16]) t.shape(new THREE.BoxGeometry(0.05, 0.36, 0.1), put(x, -0.12, 0.05), '#34333b', IRON, 0.5);
  t.shape(new THREE.CylinderGeometry(0.025, 0.032, 0.4, 10), put(0, -0.03, -0.52, Math.PI / 2 - 0.25), trim, WOOD, 0.6);
}
/** An iron point on a wooden shaft, along +X, the middle of it at `y`. */
export function harpoonShape(t: Timber, y = 0): void {
  t.shape(new THREE.CylinderGeometry(0.02, 0.024, 1.1, 10), place(-0.1, y, 0, 0, 0, -Math.PI / 2), '#96784f', WOOD, 0.6);
  t.shape(new THREE.ConeGeometry(0.05, 0.24, 8), place(0.56, y, 0, 0, 0, -Math.PI / 2), '#8d8c96', IRON, 0.9);
  for (const s of [-1, 1]) t.beam(v3(0.43, y, s * 0.05), v3(1, 0, -s * 0.8), v3(0, 1, 0), [0.15, 0.02, 0.025], '#8d8c96', { finish: IRON });
  t.shape(new THREE.TorusGeometry(0.035, 0.01, 6, 14), place(-0.66, y, 0), '#34333b', IRON, 0.7);
}

/** Point something built along +Z this way, without any roll. */
const point = (o: THREE.Object3D, way: { x: number; y: number; z: number }) => o.rotation.set(-Math.asin(way.y / Math.hypot(way.x, way.y, way.z)), Math.atan2(way.x, way.z), 0, 'YXZ');

interface Gun { carriage: THREE.Group; barrel: THREE.Group; lid: THREE.Mesh; rod: THREE.Mesh; spark: Glow; out: number; lift: number; bangs: number; x: number; side: number }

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
  private readonly shape: (kind: LooseKind) => THREE.BufferGeometry;
  private readonly spray: Spray;

  constructor(painted: THREE.Material, shape: (kind: LooseKind) => THREE.BufferGeometry, spray: Spray) {
    [this.painted, this.shape, this.spray] = [painted, shape, spray];
    const mesh = (seed: number, draw: (t: Timber) => void) => {
      const t = new Timber(seed);
      draw(t);
      const m = new THREE.Mesh(t.geometry(), painted);
      m.castShadow = m.receiveShadow = true;
      m.userData.wet = DRY;
      return m;
    };
    this.guns = SHIP.cannons.map(({ x, z }, i) => {
      const side = Math.sign(z);
      const wood = new THREE.Group();
      wood.add(mesh(760 + i, (t) => carriage(t, 0, 0, side, '#7d5a3a', '#8a7052')));
      const iron = new THREE.Group();
      iron.add(mesh(764 + i, (t) => barrel(t, new THREE.Matrix4(), '#2f2e35', i % 2 ? '#4a4954' : '#8a6a3a')));
      const rod = mesh(768 + i, (t) => {
        t.shape(new THREE.CylinderGeometry(0.02, 0.02, 1.5, 8), place(0, 0, 0.75, Math.PI / 2), '#a08c62', WOOD, 0.4);
        t.shape(new THREE.CylinderGeometry(0.07, 0.07, 0.16, 12), place(0, 0, 0.04, Math.PI / 2), '#c9bda0', WOOD, 0.3);
      });
      const spark = new Glow('#ff9a40', 0.6);
      spark.sprite.position.set(0, 0.22, -0.6);
      iron.add(rod, spark.sprite);
      const flap = mesh(772 + i, (t) => lid(t, new THREE.Matrix4(), '#7d5a3a', '#34333b'));
      flap.position.set(x, PORT.top, portAt(x, side));
      this.group.add(wood, iron, flap);
      return { carriage: wood, barrel: iron, lid: flap, rod, spark, out: 0, lift: 0, bangs: -1, x, side };
    });
    this.loaded = mesh(780, (t) => harpoonShape(t));
    this.loaded.rotation.y = -Math.PI / 2;
    this.loaded.position.z = 0.55;
    this.coil = mesh(781, (t) => { for (let i = 0; i < 5; i++) t.shape(new THREE.TorusGeometry(0.2 - i * 0.012, 0.022, 6, 22), place(0.19 + (i % 2) * 0.03, -0.12, 0.05 + i * 0.012, 0, Math.PI / 2), i % 2 ? '#a08c62' : '#8f7a52', WOOD, 0.4); });
    this.crank = mesh(782, (t) => {
      t.shape(new THREE.CylinderGeometry(0.06, 0.06, 0.12, 14), place(-0.16, 0, 0, 0, 0, Math.PI / 2), '#8f6330', BRASS, 0.6);
      t.beam(v3(-0.24, 0.1, 0), v3(0, 1, 0), v3(1, 0, 0), [0.24, 0.03, 0.05], '#34333b', { finish: IRON });
      t.shape(new THREE.CylinderGeometry(0.022, 0.022, 0.12, 8), place(-0.31, 0.2, 0, 0, 0, Math.PI / 2), '#96784f', WOOD, 0.7);
    });
    this.crank.position.z = -0.25;
    this.bow.position.set(SHIP.bowgun.x, SHIP.bowgun.y, SHIP.bowgun.z);
    this.bow.add(mesh(783, (t) => harpoonGun(t, new THREE.Matrix4(), '#7d5a3a')), this.loaded, this.coil, this.crank);
    this.rope = mesh(784, (t) => t.block([0, 0, 0], [0.01, 0.01, 0.01], '#a08c62'));
    this.rope.frustumCulled = false;
    this.rope.castShadow = false;
    this.stuck = mesh(785, (t) => harpoonShape(t));
    this.group.add(this.bow, this.rope, this.stuck);
    this.sky.add(this.flash.sprite);
  }

  update(ship: Ship, out: THREE.Matrix4, time: number, dt: number): void {
    for (const [i, g] of ship.guns.entries()) this.gun(this.guns[i]!, g, time, dt);
    const { bow, tow } = ship;
    point(this.bow, alongBow(bow.aim, bow.lift));
    this.loaded.visible = bow.step > 0;
    this.loaded.position.z = ease(this.loaded.position.z, bow.step === 3 ? 0.3 : 0.62, 4, dt);
    this.coil.visible = bow.step > 1 || !tow && bow.step === 1 && bow.work > 0;
    if (tow || bow.step === 2) this.crank.rotation.x = -(tow ? tow.long * 2.2 : bow.work * 26);
    if (this.bangs >= 0 && bow.bangs > this.bangs) this.smoke(v3(SHIP.bowgun.x, SHIP.bowgun.y, 0).applyMatrix4(out), v3(1, 0.1, 0).transformDirection(out), 14, 0.7);
    this.bangs = bow.bangs;
    this.fly(ship);
    this.line(ship, out);
    this.lit *= Math.exp(-14 * dt);
    this.flash.sprite.visible = this.lit > 0.02;
    this.flash.set(this.lit * 2.2, 0, 0);
  }

  private gun(own: Gun, g: Cannon, time: number, dt: number): void {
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
    own.spark.sprite.visible = g.fuse > 0;
    if (g.fuse) own.spark.set(1.2 + Math.sin(time * 70) * 0.5, 0, 0);
  }

  /** What is in the air, what it trails, and what it does where it comes down. */
  private fly(ship: Ship): void {
    const seen = new Set<number>();
    for (const s of ship.shots) {
      seen.add(s.id);
      let own = this.flyers.get(s.id);
      if (!own) {
        const mesh = new THREE.Mesh(this.shape(s.kind), this.painted);
        mesh.userData.wet = DRY;
        mesh.scale.setScalar(s.kind === 'ball' ? 1.35 : s.kind === 'harpoon' ? 1 : 1.5);
        this.sky.add(mesh);
        this.flyers.set(s.id, own = { mesh, trail: 0, ended: false });
        if (s.kind !== 'harpoon' && ship.clock - s.at < 0.5) this.boom(s, ship);
      }
      const { mesh } = own;
      const p = flying(s, ship.clock);
      mesh.position.set(p.x - ship.x, p.y, p.z - ship.z);
      const age = ship.clock - s.at;
      if (s.kind === 'harpoon') mesh.quaternion.setFromUnitVectors(v3(1, 0, 0), v3(s.vx, s.vy - G.falls * age, s.vz).normalize());
      else mesh.rotation.set(age * 9, age * 3, age * 6);
      const down = !!s.end && ship.clock >= s.end.at;
      mesh.visible = !down && age >= 0;
      if (mesh.visible && s.kind !== 'harpoon' && age - own.trail > 0.035) {
        own.trail = age;
        this.spray.smoke({ x: mesh.position.x, y: mesh.position.y, z: mesh.position.z }, { x: 0, y: 0.1, z: 0 }, 1, 0.35, 0.3);
      }
      if (!down || own.ended) continue;
      own.ended = true;
      const at = v3(s.end!.x - ship.x, s.end!.y, s.end!.z - ship.z);
      if (s.end!.what === 'sea') this.spray.plume(at, s.kind === 'ball' ? 1 : 0.45);
      else if (s.kind !== 'harpoon') {
        this.spray.smoke(at, { x: -s.vx * 0.06, y: 1.5, z: -s.vz * 0.06 }, 16, 0.9, 1);
        if (s.end!.what === 'hull') this.splinters(at, s);
      }
    }
    for (const [id, own] of this.flyers) if (!seen.has(id)) {
      this.sky.remove(own.mesh);
      this.flyers.delete(id);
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
  private readonly lid: THREE.Mesh;
  private readonly barrel: THREE.Mesh;
  private readonly match = new Glow('#ff9a40', 1.4);
  private readonly dark: THREE.Mesh;
  private open = 0;
  private side = 1;

  constructor(painted: THREE.Material) {
    const mesh = (seed: number, draw: (t: Timber) => void) => {
      const t = new Timber(seed);
      draw(t);
      return new THREE.Mesh(t.geometry(), painted);
    };
    this.lid = mesh(790, (t) => lid(t, new THREE.Matrix4(), '#a8322a', '#d0a23c'));
    this.barrel = mesh(791, (t) => barrel(t, new THREE.Matrix4(), '#b8863a', '#efece0'));
    this.dark = mesh(792, (t) => t.block([-PORT.half - 0.02, PORT.sill - 0.02, -0.02], [PORT.half + 0.02, PORT.top + 0.02, 0.02], '#0c0a0c'));
    this.group.add(this.lid, this.barrel, this.dark, this.match.sprite);
  }

  update(gun: { side: -1 | 1; at: number } | null, clock: number, far: number, time: number, dt: number): void {
    if (gun) this.side = gun.side;
    this.open = ease(this.open, gun ? 1 : 0, 3, dt);
    this.group.visible = this.open > 0.02;
    if (!this.group.visible) return;
    const { x } = SHIP.cannons[0]!;
    const z = portAt(x, this.side) + this.side * 0.05;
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
