/**
 * The gnomes who come after the aeroplane, her three pairs of guns, and what flies between them. All of it is in her own
 * coordinates, like everything aboard. Plain shapes for now: docs/BOMBER.md finishes them in B7.
 */
import * as THREE from 'three/webgpu';
import type { Foe, FoeKind } from '../../sim/hunters.ts';
import type { Plane } from '../../sim/raid.ts';
import { lookOf } from '../../sim/gunnery.ts';
import { TURRETS } from '../../sim/turrets.ts';
import { TUNING } from '../../tuning.ts';
import { drawGnome } from './gnome.ts';
import { BRASS, IRON, Timber, WOOD } from './timber.ts';

const v3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const place = (x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) => new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)).setPosition(x, y, z);
const built = (seed: number, draw: (t: Timber) => void) => {
  const t = new Timber(seed);
  draw(t);
  return t.geometry();
};

/** Two barrels, along -Z from the gunner's eyes and a little below them. */
const guns = () => built(901, (t) => {
  for (const s of [-1, 1]) {
    t.shape(new THREE.CylinderGeometry(0.045, 0.055, 1.35, 12).rotateX(Math.PI / 2), place(s * 0.2, -0.3, -0.95), '#4a4a52', IRON, 0.5);
    t.shape(new THREE.CylinderGeometry(0.075, 0.06, 0.16, 12).rotateX(Math.PI / 2), place(s * 0.2, -0.3, -1.6), '#a8742f', BRASS, 0.5);
    t.block([s * 0.2 - 0.08, -0.42, -0.4], [s * 0.2 + 0.08, -0.2, 0.02], '#5a4a3a', IRON);
  }
  t.block([-0.26, -0.4, -0.3], [0.26, -0.33, -0.18], '#6d5138');
});
/** A bicycle that has been told it can fly, with its bow along +X. */
const copter = () => built(902, (t) => {
  t.beam(v3(-0.5, -0.1, 0), v3(1, 0.12, 0), v3(0, 1, 0), [2.6, 0.1, 0.1], '#c9c2b2');
  t.beam(v3(0.1, 0.45, 0), v3(0, 1, 0), v3(1, 0, 0), [1.4, 0.07, 0.07], '#4a4a52', { finish: IRON });
  t.shape(new THREE.TorusGeometry(0.36, 0.035, 8, 22), place(0.55, -0.35, 0), '#a8742f', BRASS, 0.5);
  t.shape(new THREE.TorusGeometry(0.28, 0.035, 8, 22), place(-0.45, -0.4, 0), '#a8742f', BRASS, 0.5);
  t.shape(new THREE.CylinderGeometry(0.06, 0.08, 0.8, 10).rotateZ(Math.PI / 2), place(1.05, 0.05, 0.2), '#3a3a42', IRON, 0.5);
  t.shape(new THREE.SphereGeometry(0.17, 12, 8), place(0.62, 0.05, 0.2), '#a8742f', BRASS, 0.5);
  t.shape(new THREE.ConeGeometry(0.3, 0.7, 4).rotateZ(Math.PI / 2), place(-1.7, 0, 0), '#b3392c', WOOD, 0.3);
});
const rider = () => built(909, (t) => drawGnome(t, place(-0.05, -0.02, 0, 0, -Math.PI / 2).scale(v3(1.5, 1.5, 1.5))));
const rotor = () => built(903, (t) => {
  for (const s of [-1, 1]) t.beam(v3(s * 0.85, 0, 0), v3(1, 0, 0), v3(0, 1, s * 0.25), [1.65, 0.04, 0.24], '#d8d0bc');
  t.shape(new THREE.SphereGeometry(0.11, 10, 8), place(0, 0, 0), '#a8742f', BRASS, 0.5);
});
/** With somebody's rocket tied to it. Its beak is along +X. */
const goose = () => built(904, (t) => {
  t.shape(new THREE.SphereGeometry(0.42, 18, 12).scale(1.7, 0.85, 0.9), place(0, 0, 0), '#efeadf', WOOD, 0.15);
  t.beam(v3(1.0, 0.24, 0), v3(1, 0.3, 0), v3(0, 1, 0), [0.95, 0.17, 0.17], '#efeadf');
  t.shape(new THREE.SphereGeometry(0.17, 12, 10), place(1.48, 0.4, 0), '#efeadf', WOOD, 0.15);
  t.shape(new THREE.ConeGeometry(0.09, 0.34, 8).rotateZ(-Math.PI / 2), place(1.75, 0.38, 0), '#d8761e', WOOD, 0.3);
  for (const s of [-1, 1]) t.shape(new THREE.SphereGeometry(0.03, 8, 6), place(1.55, 0.47, s * 0.13), '#120c0a', WOOD, 0);
  t.shape(new THREE.CylinderGeometry(0.17, 0.17, 1.5, 14).rotateZ(Math.PI / 2), place(-0.25, 0.48, 0), '#b3392c', WOOD, 0.3);
  t.shape(new THREE.ConeGeometry(0.17, 0.35, 14).rotateZ(-Math.PI / 2), place(0.67, 0.48, 0), '#e2b02c', WOOD, 0.3);
  for (const x of [-0.7, 0.2]) t.shape(new THREE.TorusGeometry(0.42, 0.03, 6, 20).rotateY(Math.PI / 2), place(x, 0.13, 0), '#6d5138', WOOD, 0.4);
});
const wing = () => built(905, (t) => t.beam(v3(-0.1, 0, 0.75), v3(0, 0, 1), v3(0, 1, 0), [1.5, 0.08, 0.6], '#e4dfd2'));
const envelope = () => built(906, (t) => {
  // Striped, and as clean as the day it was sewn.
  for (let k = 0; k < 10; k++) t.shape(new THREE.SphereGeometry(2.7, 5, 18, (k * Math.PI) / 5, Math.PI / 5), place(0, 5.2, 0), k % 2 ? '#f0ead8' : '#3f6f9c', WOOD, 0.1);
  t.shape(new THREE.ConeGeometry(1.5, 1.6, 18, 1, true).rotateX(Math.PI), place(0, 2.35, 0), '#f0ead8', WOOD, 0.1);
});
const basket = () => built(907, (t) => {
  t.block([-0.6, -0.4, -0.6], [0.6, -0.3, 0.6], '#8d7050');
  for (const s of [-1, 1]) {
    t.block([-0.6, -0.4, s * 0.58 - 0.03], [0.6, 0.35, s * 0.58 + 0.03], '#a5855c');
    t.block([s * 0.58 - 0.03, -0.4, -0.6], [s * 0.58 + 0.03, 0.35, 0.6], '#a5855c');
    for (const q of [-1, 1]) t.beam(v3(s * 0.62, 1.05, q * 0.62), v3(s * 0.12, 1, q * 0.12), v3(1, 0, 0), [1.5, 0.03, 0.03], '#6d5138');
  }
});
const party = () => built(910, (t) => {
  for (const s of [-1, 1]) drawGnome(t, place(0, 0.02, s * 0.27).scale(v3(1.3, 1.3, 1.3)));
});
const umbrella = () => built(908, (t) => {
  t.shape(new THREE.SphereGeometry(1, 16, 6, 0, Math.PI * 2, 0, 1.15).scale(1, 0.7, 1), place(0, 1.35, 0), '#3f6f9c', WOOD, 0.2);
  t.shape(new THREE.CylinderGeometry(0.02, 0.02, 1.7, 6), place(0, 1.15, 0), '#6d5138', WOOD, 0.4);
  drawGnome(t, place(0, 0, 0).scale(v3(1.4, 1.4, 1.4)));
});

interface Figure { all: THREE.Group; body: THREE.Object3D; spins: THREE.Object3D[]; bails: THREE.Object3D; /** Whoever is in it, until they leave. */ crew: THREE.Object3D | null; since: number; roll: number; /** How high it was when it was hit. */ top: number }
interface Streak { from: THREE.Vector3; way: THREE.Vector3; age: number; speed: number; lasts: number; long: number }
const STREAKS = 90;
/** Metres a second. */
const FAST = 240;

export class Skirmish {
  readonly group = new THREE.Group();
  private readonly painted: THREE.Material;
  private readonly mounts: THREE.Mesh[];
  private readonly shapes: Record<'copter' | 'rider' | 'party' | 'rotor' | 'goose' | 'wing' | 'envelope' | 'basket' | 'umbrella', THREE.BufferGeometry>;
  private readonly figures = new Map<number, Figure>();
  private readonly streaks: Streak[] = [];
  private readonly lines: THREE.InstancedMesh;
  private readonly flame: THREE.Mesh;
  private was: { bangs: number[]; foes: Map<number, { bangs: number; hurt: number }> } | null = null;
  private readonly kicks = [0, 0, 0];

  constructor(painted: THREE.Material) {
    this.painted = painted;
    this.shapes = { copter: copter(), rider: rider(), party: party(), rotor: rotor(), goose: goose(), wing: wing(), envelope: envelope(), basket: basket(), umbrella: umbrella() };
    const barrels = guns();
    this.mounts = TURRETS.map(() => new THREE.Mesh(barrels, painted));
    for (const m of this.mounts) m.rotation.order = 'YXZ';
    const hot = new THREE.MeshBasicNodeMaterial({ color: new THREE.Color(3, 1.7, 0.6), fog: false });
    this.lines = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), hot, STREAKS);
    this.lines.frustumCulled = false;
    this.lines.count = 0;
    this.flame = new THREE.Mesh(new THREE.ConeGeometry(0.16, 1.1, 10).rotateZ(Math.PI / 2).translate(-1.55, 0.48, 0), hot);
    this.group.add(...this.mounts, this.lines);
  }

  private figure(kind: FoeKind): Figure {
    const { shapes, painted } = this;
    const part = (g: THREE.BufferGeometry, into: THREE.Object3D, x = 0, y = 0, z = 0) => {
      const m = new THREE.Mesh(g, painted);
      m.position.set(x, y, z);
      into.add(m);
      return m;
    };
    const [all, body] = [new THREE.Group(), new THREE.Group()];
    let spins: THREE.Object3D[] = [];
    let crew: THREE.Object3D | null = null;
    if (kind === 'copter') {
      part(shapes.copter, body);
      crew = part(shapes.rider, body);
      spins = [part(shapes.rotor, body, 0.1, 1.2)];
    } else if (kind === 'goose') {
      part(shapes.goose, body);
      const other = part(shapes.wing, body, 0, 0.1, -0.2);
      other.scale.z = -1;
      spins = [part(shapes.wing, body, 0, 0.1, 0.2), other];
      body.add(this.flame.clone());
    } else {
      part(shapes.basket, body);
      crew = part(shapes.party, body);
      spins = [part(shapes.envelope, body)];
    }
    const bails = part(shapes.umbrella, all);
    bails.visible = false;
    all.add(body);
    this.group.add(all);
    return { all, body, spins, bails, crew, since: 0, roll: 0, top: 0 };
  }

  private streak(from: THREE.Vector3, way: THREE.Vector3, speed = FAST, lasts = 0.9, long = 5): void {
    if (this.streaks.length >= STREAKS) this.streaks.shift();
    this.streaks.push({ from, way: way.normalize(), age: 0, speed, lasts, long });
  }

  /** `self` is the turret the player is at, or -1. Its guns are drawn a little lower, out of the way. */
  update(plane: Plane, self: number, time: number, dt: number): void {
    const { was } = this;
    for (const [i, t] of plane.turrets.entries()) {
      const mount = this.mounts[i]!;
      const { eye } = TURRETS[i]!;
      const fired = was && t.bangs > was.bangs[i]!;
      this.kicks[i] = fired ? 1 : this.kicks[i]! * Math.exp(-16 * dt);
      mount.position.set(eye.x, eye.y - (self === i ? 0.06 : 0), eye.z);
      mount.rotation.set(t.lift, t.aim, 0);
      mount.translateZ(this.kicks[i]! * 0.12);
      if (!fired) continue;
      const look = lookOf(t.aim, t.lift);
      const way = v3(look.x, look.y, look.z);
      const side = v3(Math.cos(t.aim), 0, -Math.sin(t.aim)).multiplyScalar(t.bangs % 2 ? 0.2 : -0.2);
      // From a barrel, to where the crosshair is a good way off.
      const from = v3(eye.x, eye.y - 0.3, eye.z).add(side).addScaledVector(way, 1.7);
      this.streak(from, v3(eye.x, eye.y, eye.z).addScaledVector(way, 90).sub(from));
    }
    const known = new Map<number, { bangs: number; hurt: number }>();
    for (const f of plane.foes) {
      known.set(f.id, { bangs: f.bangs, hurt: f.hurt });
      this.move(f, was?.foes.get(f.id), time, dt);
    }
    for (const [id, figure] of this.figures) if (!known.has(id)) {
      // A goose has found its engine. Balloons and copters are a long way off before they are forgotten.
      const { position } = figure.all;
      if (position.length() < 20 && !figure.bails.visible) for (let k = 0; k < 26; k++) this.streak(position.clone(), v3(Math.random() - 0.7, Math.random() - 0.35, Math.random() - 0.5), 6 + Math.random() * 20, 0.7, 0.5);
      this.group.remove(figure.all);
      this.figures.delete(id);
    }
    this.was = { bangs: plane.turrets.map((t) => t.bangs), foes: known };
    this.fly(dt);
  }

  private move(f: Foe, was: { bangs: number; hurt: number } | undefined, time: number, dt: number): void {
    let g = this.figures.get(f.id);
    if (!g) this.figures.set(f.id, g = this.figure(f.kind));
    g.all.position.set(f.x, f.y, f.z);
    const falls = f.mood === 'falls';
    g.since = falls ? g.since + dt : 0;
    if (!falls) g.top = f.y;
    const t = time + f.id * 1.7;
    g.body.rotation.set(0, -f.heading, 0);
    if (f.kind === 'copter') {
      g.spins[0]!.rotation.y += dt * (falls ? 4 : 17);
      if (!falls) g.body.rotation.z = Math.sin(t * 2.3) * 0.12;
    } else if (f.kind === 'goose') for (const [i, w] of g.spins.entries()) w.rotation.x = Math.sin(t * 15) * 0.7 * (i ? 1 : -1);
    else {
      g.body.rotation.z = Math.sin(t * 0.8) * 0.05;
      // It goes down like any balloon that has been shot.
      const left = falls ? Math.max(0.2, 1 - g.since * 0.5) : 1 - f.hurt * 0.2;
      g.spins[0]!.scale.set(left, 0.4 + left * 0.6, left);
    }
    if (falls) {
      g.roll += dt * (f.kind === 'balloon' ? 1 : 5);
      g.body.rotation.z = g.roll;
      g.body.rotation.x = g.roll * 0.6;
    }
    // Nobody is hurt. They have umbrellas.
    g.bails.visible = falls && f.kind !== 'goose' && g.since > 0.35;
    if (g.crew) g.crew.visible = !g.bails.visible;
    if (g.bails.visible) g.bails.position.set(3, Math.max(2.5, g.top - f.y - 2.5 * g.since), Math.sin(t * 2) * 0.6);
    if (was && f.hurt > was.hurt) for (let k = 0; k < 4; k++) this.streak(g.all.position.clone(), v3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5), 9 + Math.random() * 12, 0.35, 0.3);
    if (was && f.bangs > was.bangs) for (let k = 0; k < 5; k++) {
      // A burst, somewhere along her.
      const from = g.all.position.clone().addScaledVector(v3(Math.cos(f.heading), 0, Math.sin(f.heading)), 1.5);
      const to = v3((Math.random() - 0.6) * 15, (Math.random() - 0.3) * 3, (Math.random() - 0.5) * 3);
      from.addScaledVector(v3(to.x - from.x, to.y - from.y, to.z - from.z).normalize(), k * -4);
      this.streak(from, to.sub(from), 130, from.length() / 130, 2.5);
    }
  }

  private fly(dt: number): void {
    const at = new THREE.Matrix4();
    const [spot, turn] = [new THREE.Vector3(), new THREE.Quaternion()];
    let n = 0;
    for (const s of [...this.streaks]) {
      s.age += dt;
      if (s.age > s.lasts || s.age * s.speed > TUNING.raid.guns.range) {
        this.streaks.splice(this.streaks.indexOf(s), 1);
        continue;
      }
      spot.copy(s.from).addScaledVector(s.way, s.age * s.speed);
      turn.setFromUnitVectors(v3(0, 0, 1), s.way);
      const thin = 0.03 + Math.min(0.12, s.age * s.speed * 0.0009);
      this.lines.setMatrixAt(n++, at.compose(spot, turn, v3(thin, thin, Math.min(s.long, s.age * s.speed + 0.2))));
    }
    this.lines.count = n;
    this.lines.instanceMatrix.needsUpdate = true;
  }
}
