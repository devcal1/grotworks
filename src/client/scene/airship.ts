/**
 * The *Decorum*, as big as everything else the gnomes have is small, its broadsides, and its crew leaving under umbrellas. It is
 * in the aeroplane's coordinates, as its simulation is. It is made by art/flyers.py.
 */
import * as THREE from 'three/webgpu';
import type { Airship } from '../../sim/decorum.ts';
import type { Plane } from '../../sim/raid.ts';
import { TUNING } from '../../tuning.ts';
import { ease } from './ease.ts';
import type { Assets } from './assets.ts';
import { figure, Gnome, type Stance, STANCES } from './gnomefolk.ts';
import { fleshMaterial } from './painted.ts';
import { glowMaterial } from './quarters.ts';

const D = TUNING.raid.decorum;
const v3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
/** Gun ports a side, how far below the bags its deck is, and how many leave it when it goes. */
const PORTS = 7;
const DECK = -11.5;
const LEAVE = 16;
const portAt = (i: number) => (i - (PORTS - 1) / 2) * 3.4;

/** Who is on deck, where, and what about. The captain has the bow, and a telescope. */
const HANDS: { look: number; at: [number, number]; does: keyof typeof STANCES }[] = [
  { look: 0, at: [12.4, 0], does: 'watching' }, { look: 1, at: [6.6, -0.9], does: 'gloating' }, { look: 2, at: [9.4, 0.95], does: 'gloating' }, { look: 3, at: [-4, 0], does: 'idling' }, { look: 1, at: [1.4, 1.6], does: 'shouting' }, { look: 2, at: [1.4, -1.6], does: 'shouting' }, { look: 3, at: [-6.9, 0.9], does: 'waving' },
];
/** Theirs are larger than life here, or nobody would make them out. */
const LARGE = 1;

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
  private readonly bails: THREE.InstancedMesh[];
  private readonly hands: Gnome[];
  private reek = 0;
  private readonly shots: Ball[] = [];
  private readonly puffs: Puff[] = [];
  private readonly left = [1, 1, 1];
  private was: { bangs: number; bags: number[] } | null = null;
  private sinking = 0;
  private lean = 0;
  private from = v3(0, 0, 0);

  constructor(assets: Assets, painted: THREE.Material) {
    const made = (name: string) => assets.decorum.get(name)!;
    const [balloon, flap, fan] = [made('bag'), made('lid'), made('screw')];
    const skin = fleshMaterial(assets);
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
      m.position.set(-16.6, DECK - 1.6, s * 4.8);
      return m;
    });
    this.hands = HANDS.map(({ look, at: [x, z] }) => {
      const g = new Gnome(assets, look, skin, ['spyglass', 'cup']);
      g.group.position.set(x, DECK + 0.05, z);
      g.group.scale.setScalar(LARGE);
      return g;
    });
    this.ship.add(new THREE.Mesh(made('hull'), painted), new THREE.Mesh(made('rudder'), painted), new THREE.Mesh(made('glow'), glowMaterial()), ...this.hands.map((h) => h.group), ...this.bags, ...this.lids, ...this.screws);
    this.ship.visible = false;
    const many = (g: THREE.BufferGeometry, m: THREE.Material, most: number) => {
      const mesh = new THREE.InstancedMesh(g, m, most);
      mesh.frustumCulled = false;
      mesh.count = 0;
      return mesh;
    };
    this.balls = many(new THREE.SphereGeometry(0.45, 14, 10), new THREE.MeshStandardNodeMaterial({ color: '#24242a', roughness: 0.5 }), 24);
    this.smoke = many(new THREE.IcosahedronGeometry(1, 2), new THREE.MeshStandardNodeMaterial({ color: '#e8e2d8', roughness: 1, transparent: true, opacity: 0.55, depthWrite: false }), 70);
    // The umbrella, and whoever is on it.
    this.bails = [many(assets.flyers.get('umbrella')!, painted, LEAVE), many(figure(assets, 1, STANCES.dangling(0, 0), 0.62).translate(0, -0.27, -0.1), skin, LEAVE)];
    this.group.add(this.ship, this.balls, this.smoke, ...this.bails);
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
    for (const [i, h] of this.hands.entries()) {
      h.group.visible = !sinks;
      const { does } = HANDS[i]!;
      const pose = STANCES[a.mood === 'seeks' && does === 'gloating' ? 'watching' : does] as (t: number, i: number) => Stance;
      h.pose(pose(time, i));
      // All of them are looking at us, in one way or another.
      h.group.rotation.y = does === 'idling' ? Math.sin(time * 0.3) * 2 : Math.atan2(a.z, -a.x) + a.heading;
    }
    // Somebody is making tea.
    if ((this.reek -= dt) <= 0) {
      this.reek = 0.35;
      this.puff(v3(-13.2, DECK + 5.7, 1.1).applyMatrix4(ship.matrix), v3(-9, 1.6, 0), 0.7, 3);
    }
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
      this.bails[0]!.setMatrixAt(n++, new THREE.Matrix4().compose(v3(x, this.from.y - (this.sinking - since) * 9 - since * 2.6 + Math.min(1, since) * 1.5, this.from.z + side * (3 + Math.min(4, since) * 2)), new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.sin(time * 1.7 + i) * 0.2, i, 0)), v3(1.6, 1.6, 1.6)));
    }
    for (const b of this.bails) {
      b.instanceMatrix = this.bails[0]!.instanceMatrix;
      b.count = n;
    }
    this.bails[0]!.instanceMatrix.needsUpdate = true;
  }
}
