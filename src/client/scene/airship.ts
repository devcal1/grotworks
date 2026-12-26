/**
 * The *Decorum*, as big as everything else the gnomes have is small, its broadsides, and its crew leaving under umbrellas. It is
 * in the aeroplane's coordinates, as its simulation is. Plain shapes for now: docs/BOMBER.md finishes them in B8.
 */
import * as THREE from 'three/webgpu';
import type { Airship } from '../../sim/decorum.ts';
import type { Plane } from '../../sim/raid.ts';
import { TUNING } from '../../tuning.ts';
import { ease } from './ease.ts';
import { drawGnome } from './gnome.ts';
import { BRASS, IRON, Timber, WOOD } from './timber.ts';

const D = TUNING.raid.decorum;
const v3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const place = (x: number, y: number, z: number) => new THREE.Matrix4().setPosition(x, y, z);
const built = (seed: number, draw: (t: Timber) => void) => {
  const t = new Timber(seed);
  draw(t);
  return t.geometry();
};
/** Gun ports a side, how far below the bags its deck is, and how many leave it when it goes. */
const PORTS = 7;
const DECK = -11.5;
const LEAVE = 16;
const portAt = (i: number) => (i - (PORTS - 1) / 2) * 3.4;

/** One of three, striped, as wide as a gunner has to hit. Its bow is along +X. */
const bag = () => built(921, (t) => {
  for (let k = 0; k < 12; k++) t.shape(new THREE.SphereGeometry(D.size, 5, 20, (k * Math.PI) / 6, Math.PI / 6).rotateZ(Math.PI / 2).scale(1.38, 1, 1), place(0, 0, 0), k % 2 ? '#f0ead8' : '#3f6f9c', WOOD, 0.08);
  for (const x of [-4.4, 0, 4.4]) t.shape(new THREE.TorusGeometry(D.size * Math.sqrt(1 - (x / (D.size * 1.38)) ** 2) + 0.03, 0.1, 6, 40).rotateY(Math.PI / 2), place(x, 0, 0), '#c9a23a', BRASS, 0.4);
});
/** What hangs under them: a town hall with the manners of a warship. */
const hull = () => built(922, (t) => {
  t.block([-15, DECK - 3.4, -2.6], [14, DECK, 2.6], '#e9e2d0');
  t.block([-15.2, DECK - 0.1, -2.9], [14.2, DECK + 0.12, 2.9], '#6d5138');
  t.block([-15.1, DECK - 1.15, -2.68], [14.1, DECK - 0.95, 2.68], '#3f6f9c');
  t.shape(new THREE.ConeGeometry(2.45, 5.5, 4, 1).rotateY(Math.PI / 4).rotateZ(-Math.PI / 2), place(16.6, DECK - 1.7, 0), '#e9e2d0', WOOD, 0.15);
  // A front door, a clock and window boxes, right aft where the captain lives.
  t.block([-14, DECK, -2], [-7.5, DECK + 3.2, 2], '#f0ead8');
  t.block([-14.3, DECK + 3.2, -2.3], [-7.2, DECK + 3.5, 2.3], '#b3392c');
  for (const s of [-1, 1]) {
    for (const x of [-13, -11.2, -9.4]) {
      t.block([x, DECK + 1.2, s * 2 - 0.05], [x + 0.9, DECK + 2.5, s * 2 + 0.05], '#31445a', IRON);
      t.block([x - 0.1, DECK + 0.95, s * 2.12 - 0.12], [x + 1, DECK + 1.2, s * 2.12 + 0.12], '#8d3f5a');
    }
    for (let x = -6.5; x < 14; x += 1.7) t.beam(v3(x, DECK + 0.55, s * 2.75), v3(0, 1, 0), v3(1, 0, 0), [1.1, 0.08, 0.08], '#f0ead8');
    t.beam(v3(3.5, DECK + 1.1, s * 2.75), v3(1, 0, 0), v3(0, 1, 0), [21, 0.1, 0.12], '#c9a23a');
    for (let i = 0; i < PORTS; i++) {
      t.block([portAt(i) - 0.8, DECK - 3, s * 2.62 - 0.05], [portAt(i) + 0.8, DECK - 1.5, s * 2.62 + 0.05], '#1c1a20', IRON);
      t.shape(new THREE.CylinderGeometry(0.3, 0.36, 2.2, 14).rotateX(Math.PI / 2), place(portAt(i), DECK - 2.25, s * 2.5), '#a8742f', BRASS, 0.5);
    }
    for (const k of [-1, 0, 1]) for (const e of [-4, 4]) t.beam(v3(k * D.apart * 0.62 + e * 0.7, DECK / 2 - 2.4, s * 2.5), v3(e * 0.35, 7.5, s * 0.5), v3(1, 0, 0), [7.6, 0.07, 0.07], '#6d5138');
    for (const x of [-16, -13]) t.shape(new THREE.CylinderGeometry(0.09, 0.09, 2.4, 8).rotateX(Math.PI / 2), place(x, DECK - 1.6, s * 3.6), '#4a4a52', IRON, 0.5);
  }
  // A keel along under all three, so that they stay in line.
  t.beam(v3(0, -D.size - 0.4, 0), v3(1, 0, 0), v3(0, 1, 0), [D.apart * 2 + 12, 0.35, 0.5], '#6d5138');
  for (const x of [-4, 0, 5, 10]) drawGnome(t, place(x, DECK + 0.12, 1.6).scale(v3(1.6, 1.6, 1.6)));
});
const rudder = () => built(923, (t) => {
  for (const s of [-1, 1]) t.beam(v3(-26, s * 4, 0), v3(1, -s * 0.12, 0), v3(0, 0, 1), [6, 0.2, 5], '#b3392c');
  for (const s of [-1, 1]) t.beam(v3(-26, 0, s * 4), v3(1, 0, -s * 0.12), v3(0, 1, 0), [6, 0.2, 5], '#b3392c');
});
/** A port's lid, hinged along its top edge. */
const lid = () => built(924, (t) => t.block([-0.85, -1.55, -0.06], [0.85, 0, 0.06], '#b3392c'));
const screw = () => built(925, (t) => {
  for (let k = 0; k < 4; k++) t.beam(v3(0, Math.cos((k * Math.PI) / 2) * 0.95, Math.sin((k * Math.PI) / 2) * 0.95), v3(0, Math.cos((k * Math.PI) / 2), Math.sin((k * Math.PI) / 2)), v3(1, 0, 0), [1.9, 0.08, 0.4], '#d8d0bc');
});
const umbrella = () => built(926, (t) => {
  t.shape(new THREE.SphereGeometry(1.1, 16, 6, 0, Math.PI * 2, 0, 1.15).scale(1, 0.7, 1), place(0, 1.35, 0), '#3f6f9c', WOOD, 0.2);
  t.shape(new THREE.CylinderGeometry(0.02, 0.02, 1.7, 6), place(0, 1.15, 0), '#6d5138', WOOD, 0.4);
  drawGnome(t, new THREE.Matrix4().makeScale(1.6, 1.6, 1.6));
});

interface Ball { from: THREE.Vector3; to: THREE.Vector3; age: number }
interface Puff { at: THREE.Vector3; way: THREE.Vector3; age: number; size: number; lasts: number }

export class Decor {
  readonly group = new THREE.Group();
  private readonly ship = new THREE.Group();
  private readonly bags: THREE.Mesh[];
  private readonly lids: THREE.Mesh[] = [];
  private readonly screws: THREE.Mesh[];
  private readonly balls: THREE.InstancedMesh;
  private readonly smoke: THREE.InstancedMesh;
  private readonly bails: THREE.InstancedMesh;
  private readonly shots: Ball[] = [];
  private readonly puffs: Puff[] = [];
  private readonly left = [1, 1, 1];
  private was: { bangs: number; bags: number[] } | null = null;
  private sinking = 0;
  private lean = 0;
  private from = v3(0, 0, 0);

  constructor(painted: THREE.Material) {
    const [balloon, flap, fan] = [bag(), lid(), screw()];
    this.bags = [1, 0, -1].map((k) => {
      const m = new THREE.Mesh(balloon, painted);
      m.position.x = k * D.apart;
      return m;
    });
    for (const s of [-1, 1]) for (let i = 0; i < PORTS; i++) {
      const m = new THREE.Mesh(flap, painted);
      m.position.set(portAt(i), DECK - 1.45, s * 2.74);
      m.userData.side = s;
      this.lids.push(m);
    }
    this.screws = [-1, 1].map((s) => {
      const m = new THREE.Mesh(fan, painted);
      m.position.set(-16.4, DECK - 1.6, s * 4.8);
      return m;
    });
    this.ship.add(new THREE.Mesh(hull(), painted), new THREE.Mesh(rudder(), painted), ...this.bags, ...this.lids, ...this.screws);
    this.ship.visible = false;
    const many = (g: THREE.BufferGeometry, m: THREE.Material, most: number) => {
      const mesh = new THREE.InstancedMesh(g, m, most);
      mesh.frustumCulled = false;
      mesh.count = 0;
      return mesh;
    };
    this.balls = many(new THREE.SphereGeometry(0.45, 14, 10), new THREE.MeshStandardNodeMaterial({ color: '#24242a', roughness: 0.5 }), 24);
    this.smoke = many(new THREE.IcosahedronGeometry(1, 2), new THREE.MeshStandardNodeMaterial({ color: '#e8e2d8', roughness: 1, transparent: true, opacity: 0.55, depthWrite: false }), 70);
    this.bails = many(umbrella(), painted, LEAVE);
    this.group.add(this.ship, this.balls, this.smoke, this.bails);
  }

  private puff(at: THREE.Vector3, way: THREE.Vector3, size: number, lasts: number): void {
    if (this.puffs.length >= 70) this.puffs.shift();
    this.puffs.push({ at, way, size, lasts, age: 0 });
  }

  update(plane: Plane, time: number, dt: number): void {
    const a = plane.decorum;
    const { ship } = this;
    // A cloud hides it as well as it hides her.
    ship.visible = !!a && (a.mood === 'sinks' || plane.hidden < 0.9);
    if (a) this.pose(a, time, dt);
    else [this.was, this.sinking, this.lean] = [null, 0, 0];
    this.fly(dt);
    this.leave(a, time);
  }

  private pose(a: Airship, time: number, dt: number): void {
    const { ship, was } = this;
    const sinks = a.mood === 'sinks';
    if (sinks && !this.sinking) this.from = v3(a.x, a.y + DECK, a.z);
    this.sinking = sinks ? this.sinking + dt : 0;
    if (!was) this.left.fill(1);
    // Down by whichever end has less to hold it up.
    const [fore, , aft] = a.bags.map((h) => (h >= 1 ? 0 : 1)) as [number, number, number];
    this.lean = ease(this.lean, sinks ? -0.32 : (fore - aft) * 0.14, 0.7, dt);
    ship.position.set(a.x, a.y, a.z);
    ship.rotation.set(Math.sin(time * 0.6) * 0.03 + (sinks ? Math.min(0.5, this.sinking * 0.06) : 0), -a.heading, this.lean, 'YXZ');
    for (const [i, m] of this.bags.entries()) {
      const burst = a.bags[i]! >= 1;
      this.left[i] = ease(this.left[i]!, burst ? 0.12 : 1 - a.bags[i]! * 0.12, burst ? 1.4 : 4, dt);
      const full = this.left[i]!;
      // Empty, it hangs over the keel like washing.
      m.scale.set(0.7 + full * 0.3, full, 0.45 + full * 0.55);
      m.position.y = -(1 - full) * D.size * 0.9;
      m.rotation.x = burst ? Math.sin(time * 9 + i) * 0.12 * full : 0;
    }
    for (const m of this.lids) m.rotation.x = -(m.userData.side as number) * Math.min(1, a.ports * 1.15) * 1.9;
    for (const m of this.screws) m.rotation.x += dt * (sinks ? 2 : 9);
    ship.updateMatrixWorld();
    if (was && a.bangs > was.bangs) {
      const side = a.z > 0 ? -1 : 1;
      for (let i = 0; i < PORTS; i++) {
        const from = v3(portAt(i), DECK - 2.25, side * 4).applyMatrix4(ship.matrix);
        // Most go wide of her. Whatever damage is done is told by holes.
        this.shots.push({ from, to: v3((Math.random() - 0.5) * 40, (Math.random() - 0.35) * 22, -Math.sign(a.z) * 60), age: -Math.random() * 0.25 });
        for (let k = 0; k < 3; k++) this.puff(from.clone(), v3(-6 + Math.random() * 3, 1 + Math.random() * 2, side * (4 + k * 4)), 1.4 + Math.random() * 1.3, 2.4 + Math.random());
      }
    }
    if (was) for (const [i, h] of a.bags.entries()) if (h > was.bags[i]!) {
      const at = this.bags[i]!.getWorldPosition(v3(0, 0, 0));
      for (let k = 0; k < (h >= 1 ? 14 : 1); k++) this.puff(at.clone().add(v3((Math.random() - 0.5) * 9, (Math.random() - 0.5) * 8, (Math.random() - 0.5) * 8)), v3((Math.random() - 0.7) * 12, Math.random() * 8, (Math.random() - 0.5) * 12), h >= 1 ? 2.2 : 0.7, h >= 1 ? 2 : 0.7);
    }
    this.was = { bangs: a.bangs, bags: [...a.bags] };
  }

  private fly(dt: number): void {
    const [at, spin] = [new THREE.Matrix4(), new THREE.Quaternion()];
    let n = 0;
    for (const s of [...this.shots]) {
      s.age += dt;
      // They get to her as `flies` runs out, and go on past.
      const part = s.age / D.flies;
      if (part > 1.4 || this.shots.length > 24) this.shots.splice(this.shots.indexOf(s), 1);
      else if (part > 0) this.balls.setMatrixAt(n++, at.compose(s.from.clone().lerp(s.to, part * (Math.abs(s.from.z) / Math.abs(s.from.z - s.to.z))).add(v3(0, Math.sin(Math.min(1, part) * Math.PI) * 4, 0)), spin, v3(1, 1, 1)));
    }
    this.balls.count = n;
    this.balls.instanceMatrix.needsUpdate = true;
    n = 0;
    for (const p of [...this.puffs]) {
      p.age += dt;
      const part = p.age / p.lasts;
      if (part >= 1) {
        this.puffs.splice(this.puffs.indexOf(p), 1);
        continue;
      }
      p.at.addScaledVector(p.way, dt * (1 - part));
      const size = p.size * Math.sqrt(0.1 + part * 2) * Math.min(1, (1 - part) * 3);
      this.smoke.setMatrixAt(n++, at.compose(p.at, spin, v3(size, size, size)));
    }
    this.smoke.count = n;
    this.smoke.instanceMatrix.needsUpdate = true;
  }

  /** Over the rail, one after another, in order of seniority. */
  private leave(a: Airship | null, time: number): void {
    let n = 0;
    if (a?.mood === 'sinks') for (let i = 0; i < LEAVE; i++) {
      const since = this.sinking - 0.8 - i * 0.35;
      if (since < 0) continue;
      const side = i % 2 ? 1 : -1;
      const x = this.from.x + (i - LEAVE / 2) * 1.7 - this.sinking * 14 + since * 5;
      this.bails.setMatrixAt(n++, new THREE.Matrix4().compose(v3(x, this.from.y - (this.sinking - since) * 9 - since * 2.6 + Math.min(1, since) * 1.5, this.from.z + side * (3 + Math.min(4, since) * 2)), new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.sin(time * 1.7 + i) * 0.2, i, 0)), v3(1, 1, 1)));
    }
    this.bails.count = n;
    this.bails.instanceMatrix.needsUpdate = true;
  }
}
