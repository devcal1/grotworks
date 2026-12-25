import * as THREE from 'three/webgpu';
import { color, normalView, positionLocal, smoothstep, uniform, vec3 } from 'three/tsl';
import type { Level } from '../../sim/level.ts';
import type { Player } from '../../sim/world.ts';
import type { Assets } from './assets.ts';
import { emptySuit } from './body.ts';
import { cageMaterial } from './lantern.ts';
import { fleshMaterial } from './painted.ts';
import { BRASS, IRON, Timber } from './timber.ts';

/** What a diver wears: a brass helmet, a tank and lead on its back and belly, and a lantern. The canvas suit itself is part of the goblin's mesh: see body.ts. */

const place = (x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) =>
  new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)).setPosition(x, y, z);
/** How small a head has to be to fit in a helmet. */
export const SQUEEZE = 0.86;
const BRASSY = '#a87434';
const R = 0.27;
/** Windows in the helmet: which way each faces and how wide it is, as an angle. Goblins face -Z. */
const WINDOWS = [{ x: 0, y: -0.04, z: -1, wide: 0.62 }, { x: 0.93, y: 0.02, z: -0.3, wide: 0.36 }, { x: -0.93, y: 0.02, z: -0.3, wide: 0.36 }, { x: 0, y: 0.8, z: -0.6, wide: 0.25 }]
  .map(({ x, y, z, wide }) => ({ way: new THREE.Vector3(x, y, z).normalize(), wide }));

/** A ball with its windows cut out. */
function shell(r: number): THREE.BufferGeometry {
  const g = new THREE.SphereGeometry(r, 72, 52);
  const [p, index] = [g.getAttribute('position'), g.index!];
  const kept: number[] = [];
  const v = new THREE.Vector3();
  const seen = (i: number) => WINDOWS.some(({ way, wide }) => v.fromBufferAttribute(p, i).angleTo(way) < wide - 0.05);
  for (let i = 0; i < index.count; i += 3) {
    const three = [index.getX(i), index.getX(i + 1), index.getX(i + 2)];
    if (!three.every(seen)) kept.push(...three);
  }
  g.setIndex(kept);
  return g;
}

let made: { helmet: THREE.BufferGeometry; glass: THREE.BufferGeometry; tank: THREE.BufferGeometry; more: THREE.BufferGeometry; pane: THREE.Material; flame: THREE.Material } | null = null;
function parts() {
  if (made) return made;
  const h = new Timber(401);
  h.shape(shell(R), place(0, 0, 0), BRASSY, BRASS, 0.45);
  h.shape(shell(R - 0.012).scale(-1, 1, 1), place(0, 0, 0), '#7a5836', IRON, 0.1);
  for (const { way, wide } of WINDOWS) {
    const stand = new THREE.Matrix4().makeRotationFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), way)).setPosition(way.clone().multiplyScalar(R * Math.cos(wide) + 0.008));
    h.shape(new THREE.TorusGeometry(R * Math.sin(wide), 0.02, 8, 32), stand, '#b9802f', BRASS, 0.75);
    const bolts = Math.round(wide * 16);
    for (let i = 0; i < bolts; i++) {
      const a = (i / bolts) * Math.PI * 2;
      h.shape(new THREE.SphereGeometry(0.009, 6, 5), stand.clone().multiply(place(Math.cos(a) * (R * Math.sin(wide) + 0.024), Math.sin(a) * (R * Math.sin(wide) + 0.024), -0.004)), '#8f6330', BRASS, 0.9);
    }
    if (wide < 0.5) h.shape(new THREE.CylinderGeometry(0.006, 0.006, R * Math.sin(wide) * 2, 6), stand, '#8f6330', BRASS, 0.7);
  }
  // Collar, breastplate bolts, the air valve on top and the hose behind.
  h.shape(new THREE.CylinderGeometry(0.185, 0.27, 0.12, 32, 1, true), place(0, -0.27, 0.02), BRASSY, BRASS, 0.55);
  h.shape(new THREE.TorusGeometry(0.195, 0.026, 8, 32), place(0, -0.215, 0.01, Math.PI / 2), '#8f6330', BRASS, 0.8);
  h.shape(new THREE.TorusGeometry(0.268, 0.016, 6, 32), place(0, -0.325, 0.02, Math.PI / 2), '#8f6330', BRASS, 0.7);
  h.shape(new THREE.CylinderGeometry(0.035, 0.045, 0.06, 12), place(0.09, 0.265, 0.05, 0.2, 0, -0.3), '#8f6330', BRASS, 0.7);
  h.shape(new THREE.TorusGeometry(0.035, 0.009, 6, 16), place(0.1, 0.3, 0.06, Math.PI / 2 + 0.2, -0.3), '#a3412c', IRON, 0.6);
  h.shape(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([new THREE.Vector3(0, 0.06, R - 0.01), new THREE.Vector3(0.02, 0.05, R + 0.1), new THREE.Vector3(0.03, -0.12, R + 0.11), new THREE.Vector3(0, -0.24, 0.27)]), 20, 0.022, 8), new THREE.Matrix4(), '#3b3436', IRON, 0.3);

  const t = new Timber(402);
  t.shape(new THREE.CapsuleGeometry(0.095, 0.24, 6, 18), place(0, -0.04, 0.24), '#5f6a52', IRON, 0.5);
  for (const y of [-0.13, 0.05]) t.shape(new THREE.TorusGeometry(0.1, 0.012, 6, 22), place(0, y, 0.24, Math.PI / 2), '#8f6330', BRASS, 0.7);
  t.shape(new THREE.CylinderGeometry(0.025, 0.03, 0.05, 10), place(0, 0.2, 0.24), '#8f6330', BRASS, 0.7);
  // Lead on its chest, hung from straps.
  t.shape(new THREE.SphereGeometry(0.075, 14, 10).scale(1, 1.15, 0.45), place(0, -0.05, -0.155, 0.12), '#4a4850', IRON, 0.65);
  for (const s of [-1, 1]) t.shape(new THREE.TorusGeometry(0.155, 0.013, 5, 26).scale(1, 1.05, 1.6), place(s * 0.085, 0.0, 0.02, 0, Math.PI / 2), '#4d3626', [0, 0.85, 1], 0.4);

  // A slimmer bottle either side of the first, in the red that Mungo paints everything.
  const m = new Timber(403);
  for (const s of [-1, 1]) {
    m.shape(new THREE.CapsuleGeometry(0.062, 0.24, 6, 16), place(s * 0.158, -0.05, 0.215), '#a3412c', IRON, 0.5);
    for (const y of [-0.13, 0.04]) m.shape(new THREE.TorusGeometry(0.066, 0.009, 6, 20), place(s * 0.158, y, 0.215, Math.PI / 2), '#8f6330', BRASS, 0.7);
    m.shape(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([new THREE.Vector3(s * 0.158, 0.13, 0.215), new THREE.Vector3(s * 0.12, 0.2, 0.225), new THREE.Vector3(0, 0.215, 0.24)]), 10, 0.01, 6), new THREE.Matrix4(), '#a87434', BRASS, 0.6);
  }

  const panes = WINDOWS.map(({ way, wide }) => new THREE.SphereGeometry(R + 0.004, 20, 8, 0, Math.PI * 2, 0, wide)
    .applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), way)));
  const glass = new THREE.BufferGeometry();
  const joined = { position: [] as number[], normal: [] as number[], index: [] as number[] };
  for (const g of panes) {
    const first = joined.position.length / 3;
    joined.position.push(...g.getAttribute('position').array);
    joined.normal.push(...g.getAttribute('normal').array);
    for (const i of g.index!.array) joined.index.push(first + i);
  }
  glass.setAttribute('position', new THREE.Float32BufferAttribute(joined.position, 3));
  glass.setAttribute('normal', new THREE.Float32BufferAttribute(joined.normal, 3));
  glass.setIndex(joined.index);
  const pane = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  const edge = normalView.z.clamp(0, 1).oneMinus().pow(2.5);
  const glint = smoothstep(0.955, 0.98, normalView.dot(vec3(-0.35, 0.55, 0.76)));
  pane.colorNode = vec3(0.3, 0.5, 0.5).mul(edge.mul(0.35).add(0.03)).add(vec3(1, 0.85, 0.6).mul(glint).mul(0.35));
  const flame = new THREE.MeshBasicNodeMaterial({ fog: false });
  flame.colorNode = (color('#ffb45c') as unknown as THREE.Node<'vec3'>).mul(normalView.z.clamp(0, 1).mul(7).add(4)).mul(smoothstep(0.09, 0, positionLocal.y).mul(0.5).add(0.6));
  return made = { helmet: h.geometry(), glass, tank: t.geometry(), more: m.geometry(), pane, flame };
}

/** The helmet, its middle at the origin. */
export function makeHelmet(painted: THREE.Material): THREE.Group {
  const { helmet, glass, pane } = parts();
  const group = new THREE.Group();
  const brass = new THREE.Mesh(helmet, painted);
  brass.castShadow = brass.receiveShadow = true;
  const panes = new THREE.Mesh(glass, pane);
  panes.renderOrder = 5;
  group.add(brass, panes);
  return group;
}

const swung = new THREE.Quaternion();
export interface HandLantern { group: THREE.Group; flame: THREE.Mesh; hang(lit: boolean, swing: number): void }

/** A lantern to carry, hung from the origin by its ring, with its flame lit or not. */
export function makeLantern(assets: Assets): HandLantern {
  const { flame: burning } = parts();
  const group = new THREE.Group();
  const glow = uniform(0);
  const cage = new THREE.Mesh(assets.props.get('lantern')!, cageMaterial(glow));
  cage.position.y = -0.255;
  const flame = new THREE.Mesh(new THREE.SphereGeometry(0.028, 12, 10).scale(1, 1.7, 1), burning);
  flame.position.y = -0.255;
  group.add(cage, flame);
  const upright = new THREE.Quaternion();
  return {
    group, flame,
    hang(lit, swing) {
      flame.visible = lit;
      glow.value = lit ? 1 : 0;
      // Whatever the hand does, it hangs straight down.
      group.parent!.getWorldQuaternion(upright);
      group.quaternion.copy(upright.invert()).multiply(swung.setFromEuler(new THREE.Euler(Math.sin(swing) * 0.12, 0, Math.cos(swing * 0.83) * 0.12)));
    },
  };
}

const mesh = (g: THREE.BufferGeometry, painted: THREE.Material) => {
  const m = new THREE.Mesh(g, painted);
  m.castShadow = m.receiveShadow = true;
  return m;
};

/** Everything but the lantern, hung on a goblin's bones. Returns the pieces, to show and hide; the last is the second tanks. */
export function dress(bone: (name: string) => THREE.Bone, painted: THREE.Material): THREE.Object3D[] {
  const { tank, more } = parts();
  const helmet = makeHelmet(painted);
  helmet.position.set(0, 0.125, -0.035).divideScalar(SQUEEZE);
  helmet.scale.setScalar(1 / SQUEEZE);
  bone('head').add(helmet);
  const back = mesh(tank, painted);
  const extra = mesh(more, painted);
  bone('chest').add(back, extra);
  return [helmet, back, extra];
}

/** The suits waiting on their pegs in the lock, with a dial on each to show its air. */
export class Pegs {
  readonly group = new THREE.Group();
  private readonly suits: { hung: THREE.Group; hand: THREE.Mesh; extra: THREE.Mesh }[];

  constructor(level: Pick<Level, 'pegs'>, assets: Assets, painted: THREE.Material) {
    const { tank, more } = parts();
    const [canvas, cloth] = [emptySuit(assets), fleshMaterial(assets)];
    this.suits = level.pegs.map((peg) => {
      // The rack is behind it, and it faces the room.
      const stand = new THREE.Group();
      stand.position.set(peg.x, peg.y, peg.z);
      stand.rotation.y = -Math.PI / 2;
      const hung = new THREE.Group();
      const helmet = makeHelmet(painted);
      helmet.position.y = 0.2;
      const back = mesh(tank, painted);
      const extra = mesh(more, painted);
      for (const m of [back, extra]) m.position.set(0, -0.24, 0);
      // As a goblin wears it, with its boots just off the boards.
      const suit = mesh(canvas, cloth);
      suit.position.set(0, -0.92, 0.03);
      const lamp = makeLantern(assets);
      lamp.flame.visible = false;
      lamp.group.position.set(0.44, -0.44, -0.02);
      hung.add(helmet, back, extra, suit, lamp.group);
      const dial = mesh(assets.props.get('gauge')!, painted);
      dial.rotation.y = Math.PI;
      dial.scale.setScalar(0.8);
      dial.position.set(-0.34, 0.1, 0.02);
      const hand = mesh(assets.props.get('needle')!, painted);
      hand.scale.setScalar(0.8);
      hand.rotation.y = Math.PI;
      hand.position.set(-0.34, 0.1, -0.02);
      stand.add(hung, dial, hand);
      this.group.add(stand);
      return { hung, hand, extra };
    });
    const t = new Timber(404);
    for (const peg of level.pegs) {
      t.beam(new THREE.Vector3(peg.x - 0.08, peg.y - 0.06, peg.z), new THREE.Vector3(0, 0, 1), new THREE.Vector3(1, 0, 0), [0.95, 0.05, 0.14], '#75634e');
      for (const z of [0.3, 0]) t.shape(new THREE.CylinderGeometry(0.014, 0.018, 0.16, 8), place(peg.x, peg.y - 0.07, peg.z + z, 0, 0, Math.PI / 2 - 0.25), '#8f6330', BRASS, 0.7);
      // The hose that fills it.
      const hose = [[0, 0.02, -0.34], [0.05, 0.42, -0.4], [-0.12, 0.72, -0.36], [-0.2, 1.1, -0.36]].map(([x, y, z]) => new THREE.Vector3(peg.x + x!, peg.y + y!, peg.z + z!));
      t.shape(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(hose), 24, 0.018, 8), new THREE.Matrix4(), '#3b3436', IRON, 0.3);
    }
    this.group.add(mesh(t.geometry(), painted));
  }

  /** `more` is whether they have their second tanks. */
  update(suits: number[], crew: Player[], more = false): void {
    for (const [i, { hung, hand, extra }] of this.suits.entries()) {
      extra.visible = more;
      hung.visible = !crew.some((p) => p.suit === i && !p.dead);
      hand.rotation.z = (0.75 - 1.5 * (suits[i] ?? 0)) * Math.PI * -0.9;
    }
  }
}
