import * as THREE from 'three/webgpu';
import { attribute, float, length, positionLocal, positionWorld, sin, smoothstep, uniform, vec2, vec3 } from 'three/tsl';
import { DOOR, type Hatch, type Level } from '../../sim/level.ts';
import type { Assets } from './assets.ts';
import { CRANK, crankAt, setBack } from './acts.ts';
import { ease } from './ease.ts';
import { paintedMaterial } from './painted.ts';
import { roomLayer } from './sight.ts';
import { BRASS, IRON, Timber, WOOD } from './timber.ts';

/** Every room but the helm, as built by art/cabin.py, with the parts of them that glow, and the ladders and hatches between. */

const BEAM = '#574840';
const at = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const place = (x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) =>
  new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)).setPosition(x, y, z);
/** One clock for everything that glows. */
const time = uniform(0);
/** How well the air feeds the candles, 0 to 1. */
const fed = uniform(1);

export const setGlowTime = (now: number, flames: number) => { time.value = now; fed.value = flames; };

/** `lit` is every light in the room, for what is not baked, and `live` the ones left out of the bake. */
export function buildQuarters(level: Level, index: number, assets: Assets, live: THREE.Light[], lit: THREE.Light[], day?: THREE.Node<'vec3'>): THREE.Group {
  const room = level.rooms[index]!;
  const made = assets.rooms.get(room.name)!;
  const group = new THREE.Group();
  const shell = new THREE.Mesh(made.shell, paintedMaterial(assets, { baked: { live, light: made.light, fire: made.fire, day: day && made.day && { map: made.day, level: day } } }));
  shell.castShadow = shell.receiveShadow = true;
  group.add(shell);
  if (made.glow) group.add(new THREE.Mesh(made.glow, glowMaterial()));
  if (made.pane && day) {
    // Old glass, bright with whatever there is outside.
    const tint = attribute<'vec4'>('_tint', 'vec4').xyz;
    group.add(glowing(made.pane, day.mul(tint.mul(tint)).mul(1.2)));
  }

  const drains = level.drains.filter((d) => d.rooms.includes(index));
  if (drains.length) {
    const t = new Timber(index + 3);
    for (const d of drains) {
      const [face, out] = d.rooms[0] === index ? [d.x0, -1] : [d.x1, 1];
      // In front of the beam along the foot of the wall.
      const x = face + out * 0.11;
      t.block([Math.min(face, x), d.y0, d.z0 - 0.05], [Math.max(face, x), d.y1 + 0.05, d.z1 + 0.05], '#4a4650', IRON);
      grating(t, x + (out > 0 ? -0.002 : -0.008), d.y0 + 0.01, d.y1, d.z0, d.z1);
    }
    group.add(new THREE.Mesh(t.geometry(), paintedMaterial(assets, { only: lit })));
  }
  if (room.name === 'engine') group.add(...fires(level));
  group.traverse((o) => { if (o instanceof THREE.Mesh) o.layers.set(roomLayer(index)); });
  return group;
}

/** How well what glows is fed with current, in `userData.fed` of whatever needs it. */
const current = uniform(1).onObjectUpdate(({ object }) => (object?.userData.fed as number | undefined) ?? 1);
/** Candles, bulbs and tubes: their own colour, brighter than anything lit by them, and never quite steady. */
export function glowMaterial(): THREE.MeshBasicNodeMaterial {
  const material = new THREE.MeshBasicNodeMaterial({ fog: false });
  const tint = attribute<'vec4'>('_tint', 'vec4').xyz;
  const own = positionWorld.x.mul(3.1).add(positionWorld.z.mul(5.3)).floor();
  const waver = sin(time.mul(8.3).add(own.mul(1.7))).mul(0.06).add(sin(time.mul(3.1).add(own.mul(2.9))).mul(0.08)).add(1);
  material.colorNode = tint.mul(tint).mul(5.5).mul(waver).mul(fed.mul(0.8).add(0.2)).mul(current.pow(3).mul(0.996).add(0.004));
  return material;
}

/** How much fire there is under the boiler, 0 to 1. */
export const fireGlow = uniform(1);
/** Something that glows by itself. */
function glowing(geometry: THREE.BufferGeometry, colour: THREE.Node<'vec3'>): THREE.Mesh {
  const material = new THREE.MeshBasicNodeMaterial();
  material.colorNode = colour;
  return new THREE.Mesh(geometry, material);
}

/** The fires seen through the boiler's door and in the firebox, which the bake has as light but not as sights. */
function fires(level: Level): THREE.Mesh[] {
  const boiler = level.boxes.find((b) => b.kind === 'boiler')!;
  const b = level.boxes.find((q) => q.kind === 'firebox')!;
  const d = boiler.z1 - boiler.z0;
  const front = (boiler.x0 + boiler.x1) / 2 + d * 0.49;
  const flicker = sin(time.mul(7)).mul(0.12).add(sin(time.mul(11.3)).mul(0.1)).add(0.9);
  const bars = smoothstep(0.25, 0.4, sin(positionLocal.x.mul(70)).abs());
  const door = glowing(new THREE.CircleGeometry(0.2, 24), vec3(3.4, 0.95, 0.16).mul(flicker).mul(smoothstep(0, 0.7, fireGlow).mul(0.95).add(0.05)).mul(bars).mul(smoothstep(0.24, 0.02, length(positionLocal.xy)).add(float(0.12))));
  door.position.set(front + 0.015, boiler.y0 + 0.5, (boiler.z0 + boiler.z1) / 2);
  door.rotation.y = Math.PI / 2;
  const [face, mid, z] = [b.x1 - 0.02, b.y0 + 0.6, (b.z0 + b.z1) / 2];
  const [half, tall] = [0.23, 0.17];
  // Coals, banked higher and brighter as there are more of them, with flames licking over the top.
  const p = positionLocal.xy.div(vec2(half, tall));
  const lump = sin(p.x.mul(9).add(sin(p.y.mul(7)).mul(2))).mul(sin(p.y.mul(8).add(p.x.mul(3)))).mul(0.5).add(0.5);
  const lick = sin(p.x.mul(8).add(time.mul(5))).mul(0.16).add(sin(p.x.mul(17).sub(time.mul(9))).mul(0.1));
  const banked = fireGlow.mul(1.25).sub(1);
  const coals = smoothstep(0.05, -0.05, p.y.sub(banked));
  const flames = smoothstep(0.75, 0, p.y.sub(banked).add(lick)).mul(smoothstep(0, 0.12, fireGlow));
  const beat = sin(time.mul(3).add(lump.mul(6))).mul(0.2).add(0.85);
  const glow = vec3(1.9, 0.34, 0.03).mul(lump.mul(0.8).add(0.35)).mul(beat).mul(coals).add(vec3(1.9, 0.62, 0.07).mul(flames).mul(coals.oneMinus())).mul(smoothstep(0, 0.25, fireGlow));
  const fire = glowing(new THREE.PlaneGeometry(half * 2, tall * 2), glow.add(vec3(0.012, 0.008, 0.01)));
  fire.position.set(face + 0.012, mid, z);
  fire.rotation.y = Math.PI / 2;
  return [door, fire];
}

/** Ladders, and the timbers and iron round the holes they go through. */
export function buildLadders(level: Pick<Level, 'ladders' | 'openings'>, painted: THREE.Material): THREE.Mesh {
  const t = new Timber(171);
  for (const l of level.ladders) {
    // On the side its climbers face, and no higher than the floor where they come out on hands and knees.
    const way = l.fore ? 1 : -1;
    const x = l.x + way * 0.4;
    for (const z of [-0.27, 0.27]) {
      const top = l.y1 + (l.low ? 0.02 : 0.78);
      t.beam(at(x, (l.y0 + top) / 2, l.z + z), at(0, 1, 0), at(1, 0, 0), [top - l.y0, 0.07, 0.065], '#7d6246');
      t.shape(new THREE.SphereGeometry(0.048, 12, 8), place(x, top + 0.02, l.z + z), '#8f6330', BRASS, 0.6);
    }
    const rungs = Math.round((l.y1 - l.y0) / 0.29);
    for (let i = 1; i < rungs; i++) {
      const y = l.y0 + ((l.y1 - l.y0) * i) / rungs;
      t.beam(at(x - way * 0.012, y, l.z), at(0, 0, 1), at(0, 1, 0), [0.5, 0.04, 0.055], '#96784f', { crooked: 0.004 });
    }
  }
  for (const o of level.openings) {
    const [cx, cz, w] = [(o.x0 + o.x1) / 2, (o.z0 + o.z1) / 2, o.x1 - o.x0];
    for (const side of [-1, 1]) {
      // Linings, then a worn iron-shod lip that stands a finger's width proud of the deck.
      t.beam(at(cx + (side * w) / 2, (o.y0 + o.y1) / 2, cz), at(0, 0, 1), at(1, 0, 0), [w + 0.08, 0.05, o.y1 - o.y0 + 0.06], '#5f5046');
      t.beam(at(cx, (o.y0 + o.y1) / 2, cz + (side * w) / 2), at(1, 0, 0), at(0, 0, 1), [w + 0.08, 0.05, o.y1 - o.y0 + 0.06], '#5f5046');
      t.beam(at(cx + side * (w / 2 + 0.06), o.y1 + 0.008, cz), at(0, 0, 1), at(0, 1, 0), [w + 0.24, 0.03, 0.12], '#a08a6c');
      t.beam(at(cx, o.y1 + 0.007, cz + side * (w / 2 + 0.06)), at(1, 0, 0), at(0, 1, 0), [w, 0.03, 0.12], '#a08a6c');
      for (const end of [-1, 1]) t.block([cx + side * (w / 2 + 0.06) - 0.07, o.y1 + 0.02, cz + end * (w / 2 + 0.06) - 0.07], [cx + side * (w / 2 + 0.06) + 0.07, o.y1 + 0.032, cz + end * (w / 2 + 0.06) + 0.07], '#2b2a30', IRON);
    }
  }
  const mesh = new THREE.Mesh(t.geometry(), painted);
  mesh.castShadow = mesh.receiveShadow = true;
  return mesh;
}

/** A dark slot barred with iron, on a wall across the sub. */
function grating(t: Timber, x: number, y0: number, y1: number, z0: number, z1: number): void {
  t.block([x, y0, z0], [x + 0.01, y1, z1], '#0b0c10');
  const bars = Math.round((z1 - z0) / 0.085);
  for (let i = 0; i <= bars; i++) {
    const z = z0 + ((z1 - z0) * i) / bars;
    t.block([x - 0.008, y0, z - 0.011], [x + 0.018, y1, z + 0.011], '#3a3840', IRON);
  }
}

/** A pump's crank: a wheel with a wooden handle on its rim. */
export function buildCrank(pump: Level['pumps'][number], level: Level, assets: Assets, painted: THREE.Material): THREE.Mesh {
  const crank = new THREE.Mesh(assets.props.get('handwheel')!, painted);
  // Drawn at half its size here, as the wheel it is on is doubled.
  const t = new Timber(657);
  t.shape(new THREE.CylinderGeometry(0.012, 0.012, 0.13, 8), place(0, CRANK.round / 2, 0.135, Math.PI / 2), '#34333b', IRON, 0.5);
  t.shape(new THREE.CylinderGeometry(0.0165, 0.0145, 0.095, 12), place(0, CRANK.round / 2, CRANK.out / 2, Math.PI / 2), '#a8814f', WOOD, 0.7);
  t.shape(new THREE.SphereGeometry(0.018, 12, 8), place(0, CRANK.round / 2, CRANK.out / 2 + 0.05), '#8f6330', BRASS, 0.7);
  crank.add(new THREE.Mesh(t.geometry(), painted));
  crank.scale.setScalar(2);
  crank.position.copy(crankAt(pump, setBack(level)));
  crank.rotation.y = pump.yaw;
  return crank;
}

/** A hatch that swings on its hinge as the simulation opens and shuts it. */
export class HatchDoor {
  readonly group = new THREE.Group();
  private readonly leaf = new THREE.Group();
  private readonly wheel: THREE.Mesh;
  private readonly back: THREE.Mesh;
  private readonly wide: number;
  private readonly hatch: Hatch;
  private swing: number | null = null;

  constructor(hatch: Hatch, index: number, assets: Assets, painted: THREE.Material) {
    this.hatch = hatch;
    const { x0: a0, x1: a1, z0: d0, z1: d1 } = hatch;
    this.wide = d1 - d0;
    const tall = hatch.y1 - hatch.y0;

    // The frame lines the opening and stands proud of the wall on both sides.
    const t = new Timber(index + 40);
    const spot = (a: number, y: number, d: number): [number, number, number] => [a, y, d];
    const lip = 0.05;
    t.block(spot(a0 - lip, hatch.y0 - 0.12, d0 - 0.12), spot(a1 + lip, hatch.y0, d1 + 0.12), '#6b5a4c');
    // Slots in the lip that water runs through.
    for (const face of [a0 - lip - 0.006, a1 + lip - 0.004]) grating(t, face, hatch.y0 - DOOR.sill + 0.015, hatch.y0 - 0.02, d0 + 0.02, d1 - 0.02);
    t.block(spot(a0 - lip, hatch.y1, d0 - 0.14), spot(a1 + lip, hatch.y1 + 0.13, d1 + 0.14), '#6b5a4c');
    t.block(spot(a0 - lip, hatch.y0, d0 - 0.12), spot(a1 + lip, hatch.y1, d0 + 0.015), BEAM);
    t.block(spot(a0 - lip, hatch.y0, d1 - 0.015), spot(a1 + lip, hatch.y1, d1 + 0.12), BEAM);
    const frame = new THREE.Mesh(t.geometry(), painted);

    // The leaf, built along +X from its hinge with its outer face to +Z.
    const l = new Timber(index + 60);
    const boards = 5;
    for (let i = 0; i < boards; i++) {
      l.block([(this.wide * i) / boards + 0.012, 0.01, -0.045], [(this.wide * (i + 1)) / boards, tall - 0.01, 0.045], '#7a5b40');
    }
    for (const y of [0.3, tall - 0.3]) for (const face of [-0.06, 0.045]) l.block([0.02, y - 0.05, face], [this.wide - 0.02, y + 0.05, face + 0.015], '#2b2a30', IRON);
    const leaf = new THREE.Mesh(l.geometry(), painted);
    this.wheel = new THREE.Mesh(assets.props.get('handwheel')!, painted);
    this.wheel.scale.setScalar(1.5);
    this.wheel.position.set(this.wide / 2, tall / 2, 0.05);
    const back = this.back = this.wheel.clone();
    back.rotation.y = Math.PI;
    back.position.z = -0.05;
    this.leaf.add(leaf, this.wheel, back);
    this.leaf.traverse((o) => { o.castShadow = o.receiveShadow = true; });
    frame.castShadow = frame.receiveShadow = true;

    const face = hatch.swings > 0 ? a1 - 0.05 : a0 + 0.05;
    this.leaf.position.set(...spot(face, hatch.y0, d0));
    this.group.add(frame, this.leaf);
  }

  /** The middle of whichever of its two wheels is nearer to somebody, and the way that one faces. */
  handle(from: THREE.Vector3): { at: THREE.Vector3; out: THREE.Vector3 } {
    this.leaf.updateWorldMatrix(true, false);
    const out = at(0, 0, 1).transformDirection(this.leaf.matrixWorld);
    const middle = at(this.wide / 2, (this.hatch.y1 - this.hatch.y0) / 2, 0).applyMatrix4(this.leaf.matrixWorld);
    if (out.dot(from.clone().sub(middle)) < 0) out.negate();
    return { at: middle.addScaledVector(out, 0.2), out };
  }

  /** Is there any seeing past it? */
  get ajar(): boolean {
    return this.swing === null || this.swing > 0.01;
  }

  /** `heave` is how far through opening or shutting it somebody is. */
  update(open: boolean, dt: number, heave = 0): void {
    const target = open ? 1 : 0;
    this.swing = this.swing === null ? target : ease(this.swing, target, 5, dt);
    // Shut, the leaf lies along the doorway; open, it is folded back against the wall.
    this.leaf.rotation.y = -Math.PI / 2 + this.hatch.swings * this.swing * 2.95;
    this.wheel.rotation.z = this.swing * 5 + heave * 6;
    this.back.rotation.z = -this.wheel.rotation.z;
  }
}
