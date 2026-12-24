import * as THREE from 'three/webgpu';
import { float, mix, smoothstep, texture, uniform, uv, vec2, vec3 } from 'three/tsl';
import { drawing, loadOn, type Rig, windAt, windFrom } from '../../sim/sails.ts';
import { DECKS, NEST, PINS, SHEER, SHIP, YARD } from '../../sim/ship.ts';
import type { Assets } from './assets.ts';
import { ease } from './goblin.ts';
import { noiseTexture } from './noise.ts';
import { BRASS, IRON, Timber, WOOD } from './timber.ts';
import { blackFlag, type Livery } from './vessel.ts';
import { Dial } from './works.ts';

const v3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const place = (x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) =>
  new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)).setPosition(x, y, z);

const { x: MX } = SHIP.mast;
/** The yard is this far in front of the mast, and swings round it. */
const REACH = YARD.x - MX;
const WHEEL = SHIP.posts.find((p) => p.kind === 'wheel')!.at;
/** The flag's staff is the top of the mast. */
const FLAG = NEST + 1.55;
/** How low the sail comes with all of it set, clear of goblins' heads. */
const FOOT = DECKS.top + 1.55;
const HEAD = YARD.y - 0.12;
const [ACROSS, DOWN] = [18, 14];

/** The yard and what holds it off the mast, about the mast's axis at the yard's height. */
function yard(t: Timber, look: Livery, x = 0, y = 0): void {
  t.shape(new THREE.CylinderGeometry(0.08, 0.08, YARD.long, 12), place(x + REACH, y, 0, Math.PI / 2), look.trim, WOOD, 0.4);
  for (const z of [-0.24, 0.24]) t.beam(v3(x + REACH / 2, y + 0.1, z), v3(REACH, 0, 0), v3(0, 1, 0), [REACH + 0.2, 0.08, 0.08], look.trim);
  t.shape(new THREE.TorusGeometry(0.27, 0.035, 8, 20), place(x, y + 0.1, 0, Math.PI / 2), '#33323a', IRON, 0.5);
}
function rolled(t: Timber, look: Livery, x = 0, y = 0): void {
  for (let i = -5; i <= 5; i++) t.shape(new THREE.SphereGeometry(0.27, 14, 10).scale(0.9, 0.85, 1.9), place(x + t.random(-0.03, 0.03), y + t.random(-0.04, 0.04), i * 0.78), look.sail, WOOD, 0.25);
}
function flag(t: Timber, look: Livery, x = 0, y = 0): void {
  if (look.patched) blackFlag(t, x - 0.14, y);
  else t.block([x - 1.2, y + 0.3, -0.015], [x - 0.15, y + 0.85, 0.015], look.stripe);
}
function helm(t: Timber, look: Livery, at = v3(0, 0, 0)): void {
  t.shape(new THREE.TorusGeometry(0.42, 0.04, 8, 24), place(at.x, at.y, at.z, 0, Math.PI / 2), look.trim, WOOD, 0.6);
  for (let i = 0; i < 4; i++) t.beam(at, v3(0, Math.cos(i * Math.PI / 4), Math.sin(i * Math.PI / 4)), v3(1, 0, 0), [1.16, 0.035, 0.035], look.deck);
  // One spoke is bound with cord, to tell by touch when the rudder is straight.
  t.shape(new THREE.CylinderGeometry(0.036, 0.036, 0.13, 10), place(at.x, at.y + 0.52, at.z), '#b89a64', WOOD, 0.3);
}

/** All of that as it lies at a quay: the sail rolled up, and everything straight. */
export function furled(seed: number, look: Livery): THREE.BufferGeometry {
  const t = new Timber(seed);
  yard(t, look, MX, YARD.y);
  rolled(t, look, MX + REACH, YARD.y - 0.22);
  flag(t, look, MX, FLAG);
  helm(t, look, v3(WHEEL.x, WHEEL.y, WHEEL.z));
  return t.geometry();
}

/** A rope that is always taut: a rod moved to lie between two points. */
class Line {
  readonly mesh: THREE.Mesh;
  private static readonly rod = new THREE.CylinderGeometry(0.02, 0.02, 1, 6);
  constructor(material: THREE.Material) {
    this.mesh = new THREE.Mesh(Line.rod, material);
    this.mesh.frustumCulled = false;
  }
  run(a: THREE.Vector3, b: THREE.Vector3): void {
    const way = b.clone().sub(a);
    const long = way.length();
    this.mesh.position.copy(a).addScaledVector(way, 0.5);
    this.mesh.scale.set(1, long, 1);
    this.mesh.quaternion.setFromUnitVectors(v3(0, 1, 0), way.divideScalar(long));
  }
}

/** As much of a ship as her rigging has to know. */
type Sails = Rig & { heading: number; clock: number; storm: number };

/** What moves on her as she sails: yard, sail and their ropes, the flag, and the wheel with its compass. In her coordinates. */
export class Rigging {
  readonly group = new THREE.Group();
  private readonly swing = new THREE.Group();
  private readonly roll: THREE.Mesh;
  private readonly sail: THREE.Mesh;
  private readonly flag: THREE.Mesh;
  private readonly wheel: THREE.Mesh;
  private readonly compass: Dial;
  private readonly lines: Line[];
  private readonly torn = uniform(0);
  /** How far the sail bellies, and which way. */
  private belly = 0;

  constructor(assets: Assets, painted: THREE.Material, look: Livery) {
    const mesh = (seed: number, draw: (t: Timber, look: Livery) => void) => {
      const t = new Timber(seed);
      draw(t, look);
      const m = new THREE.Mesh(t.geometry(), painted);
      m.castShadow = m.receiveShadow = false;
      return m;
    };
    this.roll = mesh(913, rolled);
    this.roll.position.set(REACH, -0.2, 0);
    this.sail = new THREE.Mesh(sheet(), canvas(look, this.torn));
    this.sail.frustumCulled = false;
    this.swing.position.set(MX, YARD.y, 0);
    this.swing.add(mesh(911, yard), this.roll, this.sail);
    this.flag = mesh(917, flag);
    this.flag.position.set(MX, FLAG, 0);
    this.wheel = mesh(919, helm);
    this.wheel.position.set(WHEEL.x, WHEEL.y, WHEEL.z);

    // A compass on a post beside the wheel, tipped towards whoever steers.
    const post = new Timber(921);
    const [cx, cy, cz] = [WHEEL.x + 0.3, WHEEL.y + 0.3, 1.0];
    post.shape(new THREE.CylinderGeometry(0.07, 0.11, cy - DECKS.wheel - 0.16, 10), place(cx, (cy + DECKS.wheel - 0.16) / 2, cz), '#7a5b40', WOOD);
    post.shape(new THREE.CylinderGeometry(0.17, 0.17, 0.05, 16), place(cx, DECKS.wheel + 0.025, cz), '#5f5046', WOOD);
    this.compass = new Dial(assets, painted, 0.24, { title: '', marks: [], most: 1, compass: true });
    this.compass.group.position.set(cx, cy + 0.06, cz);
    const bowl = new Timber(923);
    bowl.shape(new THREE.SphereGeometry(0.26, 20, 12, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2).scale(1, 0.8, 1), place(0, 0, -0.03, Math.PI / 2), '#a8742f', BRASS, 0.5);
    this.compass.group.add(new THREE.Mesh(bowl.geometry(), painted));
    this.compass.group.lookAt(SHIP.posts[0]!.x, DECKS.wheel + 1.7, 0.1);

    const cord = new THREE.MeshStandardNodeMaterial({ color: '#8d7a54', roughness: 0.95 });
    this.lines = Array.from({ length: 6 }, () => new Line(cord));
    this.group.add(this.swing, this.flag, this.wheel, new THREE.Mesh(post.geometry(), painted), this.compass.group, ...this.lines.map((l) => l.mesh));
  }

  update(ship: Sails, time: number, dt: number): void {
    const { way, strong } = windAt(ship.clock, ship.storm, ship.gust);
    const from = windFrom(ship.heading, way);
    const well = drawing(ship.brace, from);
    // Turned with her: the way the wind goes, against the way the sail faces.
    const push = Math.cos(way - ship.heading - ship.brace);
    this.swing.rotation.y = -ship.brace;
    this.belly = ease(this.belly, Math.max(-0.35, Math.sign(push) * Math.abs(push) ** 0.5) * Math.min(1.25, strong) * (0.35 + 0.65 * well), 3, dt);
    this.roll.scale.set(1 - ship.sail * 0.72, 1 - ship.sail * 0.72, 1);
    this.torn.value = ship.torn;
    this.sail.visible = ship.sail > 0.02;
    this.shape(ship, time, strong, well, loadOn(ship, strong));

    // It shivers more the harder it blows, and lies along the wind.
    this.flag.rotation.y = -(way - ship.heading) + Math.PI + Math.sin(time * 7.3) * 0.1 * strong + Math.sin(time * 2.1) * 0.12;
    this.wheel.rotation.x = ship.wheel * 2.6;
    this.compass.turn(ship.heading);

    // Braces from the yard's ends to the rail aft of it, and sheets from the sail's foot to the pins.
    const spot = (x: number, y: number, z: number) => v3(x, y, z).applyAxisAngle(v3(0, 1, 0), -ship.brace).add(this.swing.position);
    const at = this.sail.geometry.getAttribute('position') as THREE.BufferAttribute;
    for (const [i, side] of [-1, 1].entries()) {
      const end = spot(REACH, 0, side * YARD.long * 0.49);
      this.lines[i]!.run(end, v3(-3.4, DECKS.top + 0.7, side * SHEER.halfAt(-3.4, DECKS.top)));
      this.lines[i + 2]!.run(end, v3(MX, NEST - 0.35, 0));
      const corner = v3(0, 0, 0).fromBufferAttribute(at, DOWN * (ACROSS + 1) + (i ? ACROSS : 0));
      this.lines[i + 4]!.run(ship.sail > 0.02 ? spot(corner.x, corner.y, corner.z) : end, v3(PINS.x, DECKS.top + 0.8, side * PINS.z));
    }
  }

  /** Hang the sail from its yard: full of wind, or slatting about in it. */
  private shape(ship: Sails, time: number, strong: number, well: number, load: number): void {
    if (!this.sail.visible) return;
    const at = this.sail.geometry.getAttribute('position') as THREE.BufferAttribute;
    const drop = (HEAD - FOOT) * ship.sail;
    // Idle canvas flogs, and canvas about to split quivers.
    const slat = (1 - well) * 0.34 * strong;
    const quiver = Math.max(ship.fray, load - 0.85) * 0.09;
    const rags = ship.torn * 0.55 * strong;
    let i = 0;
    for (let d = 0; d <= DOWN; d++) for (let a = 0; a <= ACROSS; a++) {
      const [u, v] = [a / ACROSS, d / DOWN];
      const wide = (YARD.long * 0.46) * (1 - 0.05 * Math.sin(v * Math.PI));
      const full = Math.sin(u * Math.PI) ** 0.75 * Math.sin((0.06 + v * 0.8) * Math.PI) * this.belly * 1.35 * Math.sqrt(ship.sail);
      const flog = Math.sin(time * 9 + u * 7 - v * 5) * slat * v + Math.sin(time * 41 + u * 23 + v * 17) * quiver * v + Math.sin(time * 13 + u * 31) * rags * v * v;
      // Its foot is pulled up a little in the middle.
      at.setXYZ(i++, REACH + 0.1 + full + flog, -0.12 - v * drop + Math.sin(u * Math.PI) * 0.35 * v * ship.sail, (u * 2 - 1) * wide);
    }
    at.needsUpdate = true;
    this.sail.geometry.computeVertexNormals();
  }
}

function sheet(): THREE.BufferGeometry {
  return new THREE.PlaneGeometry(1, 1, ACROSS, DOWN);
}

/** Old canvas, sewn from strips, patched, and split from its foot upwards by as much as `torn` says. */
function canvas(look: Livery, torn: THREE.UniformNode<'float', number>): THREE.Material {
  const material = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide, roughness: 0.95 });
  const at = uv();
  const stain = texture(noiseTexture(), at.mul(vec2(0.55, 0.4)));
  const weave = texture(noiseTexture(), at.mul(vec2(2.3, 0.7)).add(0.31));
  const strips = at.x.mul(9);
  const seam = smoothstep(0.03, 0.012, strips.fract().sub(0.5).abs().sub(0.5).abs());
  const strip = texture(noiseTexture(), vec2(strips.floor().mul(0.173), 0.4)).level(float(0)).b;
  const base = vec3(...new THREE.Color(look.sail).toArray());
  const patch = (x: number, y: number, w: number, h: number) => smoothstep(w, w - 0.004, at.x.sub(x).add(at.y.sub(y).mul(0.12)).abs()).mul(smoothstep(h, h - 0.006, at.y.sub(y).sub(at.x.sub(x).mul(0.2)).abs()));
  const patches = look.patched ? [[patch(0.27, 0.62, 0.055, 0.07), '#6d5a72'], [patch(0.68, 0.36, 0.07, 0.05), '#7c4a38'], [patch(0.55, 0.78, 0.035, 0.05), '#5b6e5a'], [patch(0.36, 0.2, 0.05, 0.06), '#a49a78']] as const : [];
  let paint: THREE.Node<'vec3'> = base.mul(strip.sub(0.5).mul(0.35).add(1)).mul(stain.r.mul(0.5).add(0.72)).mul(weave.a.mul(0.24).add(0.86));
  for (const [where, colour] of patches) paint = mix(paint, vec3(...new THREE.Color(colour).toArray()).mul(weave.r.mul(0.5).add(0.7)), where);
  material.colorNode = paint.mul(seam.mul(0.4).oneMinus());
  // Some light comes through from behind.
  material.emissiveNode = paint.mul(0.05);
  // Three rips, each wandering, widest at the foot.
  const rip = (x: number, high: number, k: number) => {
    const low = at.y.oneMinus();
    const wander = texture(noiseTexture(), vec2(at.y.mul(0.8).add(k), k)).level(float(0)).b.sub(0.5).mul(0.09);
    const wide = low.sub(float(1).sub(torn.mul(high))).max(0).mul(0.16);
    return at.x.sub(x).sub(wander).abs().sub(wide);
  };
  const hole = rip(0.31, 0.75, 0.13).min(rip(0.54, 0.95, 0.47)).min(rip(0.76, 0.6, 0.71));
  material.maskNode = hole.greaterThan(0).or(torn.lessThan(0.01));
  return material;
}
