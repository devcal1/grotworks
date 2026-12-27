/**
 * The gnomes who come after the aeroplane, her three pairs of guns, and what flies between them. All of it is in her own
 * coordinates, like everything aboard. Their craft are made by art/flyers.py, and whoever is in them by art/gnomes.py.
 */
import * as THREE from 'three/webgpu';
import { mix, positionGeometry, smoothstep, vec3 } from 'three/tsl';
import type { Foe, FoeKind } from '../../sim/hunters.ts';
import type { Plane } from '../../sim/raid.ts';
import { lookOf } from '../../sim/gunnery.ts';
import { TURRETS } from '../../sim/turrets.ts';
import { TUNING } from '../../tuning.ts';
import type { Assets } from './assets.ts';
import { Gnome, STANCES } from './gnomefolk.ts';
import { fleshMaterial } from './painted.ts';
import { glowMaterial } from './quarters.ts';

const v3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
/** How much smaller they are than they were made, and where the pedals and the sails of a copter go. */
const SMALL = 0.74;
const [CRANK, SAILS] = [v3(0.3, -0.3, 0), v3(0.1, 1.2, 0)];
/** Where a goose's wings leave it, and how long the inner half of each is. */
const SHOULDER = v3(0.05, 0.12, 0.24);
const ELBOW = 0.72;

interface Figure { all: THREE.Group; body: THREE.Object3D; spins: THREE.Object3D[]; /** The outer halves of a goose's wings. */ tips: THREE.Object3D[]; flame: THREE.Object3D | null; bails: THREE.Object3D; /** Whoever is on the umbrella, and in it until then. */ faller: Gnome; crew: Gnome[]; since: number; roll: number; /** How high it was when it was hit. */ top: number }
interface Streak { from: THREE.Vector3; way: THREE.Vector3; age: number; speed: number; lasts: number; long: number }
const STREAKS = 90;
/** Metres a second. */
const FAST = 240;

export class Skirmish {
  readonly group = new THREE.Group();
  private readonly painted: THREE.Material;
  private readonly assets: Assets;
  private readonly skin: THREE.Material;
  private readonly shine = glowMaterial();
  private readonly mounts: THREE.Mesh[];
  private readonly figures = new Map<number, Figure>();
  private readonly streaks: Streak[] = [];
  private readonly lines: THREE.InstancedMesh;
  private readonly flame: THREE.Mesh;
  private was: { bangs: number[]; foes: Map<number, { bangs: number; hurt: number }> } | null = null;
  private readonly kicks = [0, 0, 0];

  constructor(assets: Assets, painted: THREE.Material) {
    this.painted = painted;
    this.assets = assets;
    this.skin = fleshMaterial(assets);
    const barrels = assets.flyers.get('guns')!;
    this.mounts = TURRETS.map(() => new THREE.Mesh(barrels, painted));
    for (const m of this.mounts) m.rotation.order = 'YXZ';
    const hot = new THREE.MeshBasicNodeMaterial({ color: new THREE.Color(3, 1.7, 0.6), fog: false });
    this.lines = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), hot, STREAKS);
    this.lines.frustumCulled = false;
    this.lines.count = 0;
    this.flame = new THREE.Mesh(new THREE.ConeGeometry(0.13, 1, 12, 1, true).rotateZ(Math.PI / 2).translate(-0.5, 0, 0), burning());
    this.group.add(...this.mounts, this.lines);
  }

  private figure(kind: FoeKind, id: number): Figure {
    const { painted, assets } = this;
    const part = (name: string, into: THREE.Object3D, at = v3(0, 0, 0), material: THREE.Material = painted) => {
      const m = new THREE.Mesh(assets.flyers.get(name)!, material);
      m.position.copy(at);
      into.add(m);
      return m;
    };
    /** `look` is one of four. The captain, who is 0, has an airship to be on. */
    const gnome = (look: number, into: THREE.Object3D, x: number, y: number, z: number, size = SMALL) => {
      const g = new Gnome(assets, look, this.skin, ['spyglass', 'axe']);
      g.group.position.set(x, y, z);
      g.group.scale.setScalar(size);
      into.add(g.group);
      return g;
    };
    const look = 1 + (id % 3);
    const [all, body] = [new THREE.Group(), new THREE.Group()];
    const crew: Gnome[] = [];
    let spins: THREE.Object3D[] = [];
    let tips: THREE.Object3D[] = [];
    let flame: THREE.Object3D | null = null;
    if (kind === 'copter') {
      part('copter', body);
      part('glow', body, undefined, this.shine);
      crew.push(gnome(look, body, -0.06, -0.36, 0));
      spins = [part('rotor', body, SAILS), part('crank', body, CRANK)];
    } else if (kind === 'goose') {
      part('goose', body);
      for (const s of [1, -1]) {
        const wing = new THREE.Group();
        wing.position.set(SHOULDER.x, SHOULDER.y, SHOULDER.z * s);
        wing.scale.z = s;
        part('wing_in', wing);
        tips.push(part('wing_out', wing, v3(0, 0, ELBOW)));
        body.add(wing);
        spins.push(wing);
      }
      flame = this.flame.clone();
      flame.position.set(-1.0, 0.52, 0);
      body.add(flame);
    } else {
      part('basket', body);
      // On a box each, to see over the side.
      crew.push(gnome(look, body, 0.24, -0.08, 0.26, 0.85), gnome(1 + ((id + 1) % 3), body, -0.2, -0.08, -0.26, 0.85));
      spins = [part('envelope', body)];
    }
    const bails = new THREE.Group();
    part('umbrella', bails);
    // Its hand is where the handle is.
    const faller = gnome(look, bails, 0, -0.27, -0.1, 0.62);
    bails.visible = false;
    all.add(body, bails);
    this.group.add(all);
    return { all, body, spins, tips, flame, bails, faller, crew, since: 0, roll: 0, top: 0 };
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
    if (!g) this.figures.set(f.id, g = this.figure(f.kind, f.id));
    g.all.position.set(f.x, f.y, f.z);
    const falls = f.mood === 'falls';
    g.since = falls ? g.since + dt : 0;
    if (!falls) g.top = f.y;
    const t = time + f.id * 1.7;
    g.body.rotation.set(0, -f.heading, 0);
    if (f.kind === 'copter') {
      g.spins[0]!.rotation.y += dt * (falls ? 4 : 17);
      g.spins[1]!.rotation.z -= dt * (falls ? 0 : 7);
      g.crew[0]!.pose(STANCES.pedalling(t, f.id));
      if (!falls) g.body.rotation.z = Math.sin(t * 2.3) * 0.12;
    } else if (f.kind === 'goose') {
      // Down hard and up easily, the tips always a little behind.
      const beat = t * (falls ? 5 : 15);
      for (const [i, w] of g.spins.entries()) w.rotation.x = -(Math.sin(beat + Math.sin(beat) * 0.35) * 0.62 + 0.12) * (i ? -1 : 1);
      for (const w of g.tips) w.rotation.x = -Math.sin(beat - 1.1) * 0.6 - 0.1;
      g.flame!.scale.set((falls ? 0 : 1.5) + Math.sin(t * 47) * 0.25 + Math.sin(t * 31) * 0.2, 1, 1);
      g.flame!.visible = !falls;
    }
    else {
      g.body.rotation.z = Math.sin(t * 0.8) * 0.05;
      // It goes down like any balloon that has been shot.
      const left = falls ? Math.max(0.2, 1 - g.since * 0.5) : 1 - f.hurt * 0.2;
      g.spins[0]!.scale.set(left, 0.4 + left * 0.6, left);
      g.crew[0]!.pose(falls ? STANCES.shouting(t, f.id) : STANCES.watching(t, f.id));
      g.crew[1]!.pose(f.mood === 'goes' ? STANCES.waving(t, 2) : STANCES.shouting(t, 2 + f.id));
      g.crew[0]!.group.rotation.y = Math.atan2(f.z, -f.x) + f.heading;
    }
    if (falls) {
      g.roll += dt * (f.kind === 'balloon' ? 1 : 5);
      g.body.rotation.z = g.roll;
      g.body.rotation.x = g.roll * 0.6;
    }
    // Nobody is hurt. They have umbrellas.
    g.bails.visible = falls && f.kind !== 'goose' && g.since > 0.35;
    for (const c of g.crew) c.group.visible = !g.bails.visible;
    if (g.bails.visible) g.faller.pose(STANCES.dangling(t, f.id));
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

/** What comes out of the back of a rocket, from its hottest at the nozzle to nothing. Made pointing along -X, a metre long. */
function burning(): THREE.Material {
  const m = new THREE.MeshBasicNodeMaterial({ fog: false, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending });
  const along = positionGeometry.x.negate();
  m.colorNode = mix(vec3(5, 3.6, 2.2), vec3(3, 0.7, 0.12), smoothstep(0.05, 0.5, along)).mul(smoothstep(1, 0.25, along));
  return m;
}
