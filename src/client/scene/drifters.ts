import * as THREE from 'three/webgpu';
import {
  attribute, cameraPosition, cameraProjectionMatrix, cameraViewMatrix, color, float, fract, length, mix, normalGeometry, normalView, positionGeometry, positionView, positionWorld, sin, smoothstep, transformNormalToView, uniform, vec2, vec3, vec4,
} from 'three/tsl';
import { EVERY, groundAt, MARKS } from '../../sim/seafloor.ts';
import { daylight, openSea, seaTime, through } from './sea.ts';

const SPECKS = 1500;
/** Side of the cube of water round the eye that specks fill. */
const BOX = 15;

/** Flecks hanging in the water, which slide past as the diver swims, and catch the lantern close to. */
export class Specks {
  readonly mesh: THREE.Mesh;
  private readonly eye = uniform(new THREE.Vector3());
  private readonly turn = uniform(new THREE.Vector2(1, 0));
  readonly lamp = uniform(0);

  constructor() {
    const plane = new THREE.PlaneGeometry(2, 2);
    const g = new THREE.InstancedBufferGeometry();
    g.index = plane.index;
    g.setAttribute('position', plane.getAttribute('position'));
    g.instanceCount = SPECKS;
    const seeds = new Float32Array(SPECKS * 4);
    let s = 31;
    for (let i = 0; i < seeds.length; i++) seeds[i] = (s = (s * 16807) % 2147483647) / 2147483647;
    g.setAttribute('seed', new THREE.InstancedBufferAttribute(seeds, 4));
    const seed = attribute<'vec4'>('seed', 'vec4');
    const t = seaTime;
    const wander = vec3(sin(t.mul(0.21).add(seed.w.mul(40))).mul(0.4), t.mul(-0.05), sin(t.mul(0.17).add(seed.x.mul(50))).mul(0.4));
    const off = fract(seed.xyz.add(wander.sub(this.eye).div(BOX))).sub(0.5).mul(BOX).toVar();
    // From the world's axes to the scene's.
    const place = vec3(off.x.mul(this.turn.x).add(off.z.mul(this.turn.y)), off.y, off.z.mul(this.turn.x).sub(off.x.mul(this.turn.y))).add(cameraPosition);
    const view = cameraViewMatrix.mul(vec4(place, 1));
    const size = seed.w.pow(6).mul(0.024).add(0.0045);
    const material = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
    material.vertexNode = cameraProjectionMatrix.mul(vec4(view.xyz.add(vec3(positionGeometry.xy.mul(size), 0)), 1));
    const far = length(off);
    const lit = this.lamp.mul(1.5).div(far.mul(far).mul(0.5).add(1));
    const edge = smoothstep(BOX / 2, BOX / 4, far).mul(smoothstep(0.25, 0.9, far));
    const own = smoothstep(0.985, 0.995, seed.y).mul(smoothstep(0.75, 0.2, daylight)).mul(sin(t.mul(seed.x.add(0.6)).add(seed.z.mul(60))).mul(0.5).add(0.5)).mul(1.6);
    const tint = color('#a9e6dc').mul(daylight.mul(0.4).add(0.03)).add(color('#ffcf98').mul(lit)).add(mix(color('#2fe6f0'), color('#8b7bff'), seed.x).mul(own));
    const soft = smoothstep(1, 0.15, length(positionGeometry.xy).toVarying());
    material.colorNode = tint.mul(edge).toVarying().mul(soft).mul(0.8);
    this.mesh = new THREE.Mesh(g, material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 9;
  }

  update(eye: THREE.Vector3, heading: number, lamp: number): void {
    this.eye.value.copy(eye);
    this.turn.value.set(Math.cos(heading), Math.sin(heading));
    this.lamp.value = lamp;
  }
}

const JELLIES = 320;
/** Where they hang, all along the road, the same for everyone. */
export function jellies(): { x: number; y: number; z: number; size: number; lean: [number, number]; a: number; b: number }[] {
  let s = 4242;
  const random = () => (s = (s * 16807) % 2147483647) / 2147483647;
  return Array.from({ length: JELLIES }, (_, i) => {
    const m = EVERY[Math.floor(((i + random()) / JELLIES) * EVERY.length)]!;
    const aside = (random() * 2 - 1) * m.half * 1.25;
    const [x, z] = [m.x - m.dz * aside, m.z + m.dx * aside];
    const ground = groundAt(x, z);
    return {
      x, z, y: Math.min(-7, ground + 3.5 + random() ** 1.5 * Math.min(34, -ground - 8)), size: 0.28 + random() ** 3 * 1.7,
      lean: [(random() - 0.5) * 0.7, (random() - 0.5) * 0.7], a: random(), b: random(),
    };
  });
}

/** Slow bells with a lamp inside and long trailing ribbons, all along the road. */
export class Jellies {
  readonly group = new THREE.Group();

  constructor() {
    const all = jellies();
    const luck = new Float32Array(all.flatMap((j) => [j.a, j.y, j.size, j.b]));
    const places = new Float32Array(all.flatMap((j) => [j.x, j.y, j.z]));
    const leans = new Float32Array(all.flatMap((j) => j.lean));
    const still = new THREE.Matrix4();
    const make = (geometry: THREE.BufferGeometry, material: THREE.Material) => {
      geometry.setAttribute('luck', new THREE.InstancedBufferAttribute(luck, 4));
      const mesh = new THREE.InstancedMesh(geometry, material, JELLIES);
      geometry.setAttribute('spot', new THREE.InstancedBufferAttribute(places, 3));
      geometry.setAttribute('lean', new THREE.InstancedBufferAttribute(leans, 2));
      for (let i = 0; i < JELLIES; i++) mesh.setMatrixAt(i, still);
      mesh.frustumCulled = false;
      mesh.renderOrder = 6;
      this.group.add(mesh);
    };
    const mine = attribute<'vec4'>('luck', 'vec4');
    const beat = seaTime.mul(mine.x.mul(0.5).add(0.9)).add(mine.x.mul(30));
    const deep = smoothstep(-20, -75, mine.y);
    const tint = mix(mix(color('#3fd8e0'), color('#7d6cff'), smoothstep(0.3, 0.7, mine.w)), color('#ff7ab8'), smoothstep(0.86, 0.9, mine.w)).toVarying();
    const strong = deep.mul(0.75).add(0.25).toVarying();
    const veil = () => through(length(positionWorld.sub(cameraPosition)), 0.75);
    const bob = vec3(sin(beat.mul(0.13)).mul(0.8), sin(beat.mul(0.21)).mul(1.1), 0);
    /** Put a place on one jelly where that jelly is. */
    const placed = (p: THREE.Node<'vec3'>) => {
      const lean = attribute<'vec2'>('lean', 'vec2').mul(p.y);
      return p.add(vec3(lean.x, 0, lean.y)).mul(mine.z).add(attribute<'vec3'>('spot', 'vec3')).add(bob);
    };
    const glowing = () => new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false, blending: THREE.AdditiveBlending });

    const bell = glowing();
    const up = positionGeometry.y;
    // Squeezes from the top down, as they do.
    const squeeze = sin(beat.mul(1.6).sub(up.mul(-1.6))).mul(0.13).mul(smoothstep(0.75, -0.1, up)).add(1);
    bell.positionNode = placed(positionGeometry.mul(vec3(squeeze, float(2).sub(squeeze), squeeze)));
    const angle = attribute<'vec2'>('uv', 'vec2');
    const rim = normalView.z.abs().oneMinus().pow(1.7);
    const spots = smoothstep(0.17, 0.05, length(vec2(fract(angle.x.mul(16)).sub(0.5).mul(0.8), fract(angle.y.mul(5)).sub(0.5)))).mul(smoothstep(0.62, 0.35, angle.y));
    const ribs = sin(angle.x.mul(Math.PI * 32)).mul(0.5).add(0.5).mul(smoothstep(0.35, 0.95, angle.y));
    const heart = smoothstep(0.55, 0.0, length(vec2(normalView.x, normalView.y))).mul(0.35);
    bell.colorNode = tint.mul(rim.mul(0.75).add(ribs.mul(0.16)).add(heart).add(0.05).add(spots.mul(1.5))).mul(strong).add(openSea(vec3(0, 0.7, 0)).mul(rim).mul(0.3)).mul(veil());
    const shape = [[0, 0.62], [0.22, 0.59], [0.42, 0.49], [0.57, 0.32], [0.64, 0.12], [0.62, -0.03], [0.56, -0.08], [0.5, -0.02], [0.42, 0.12]] as const;
    make(new THREE.LatheGeometry(new THREE.SplineCurve(shape.map(([x, y]) => new THREE.Vector2(x, y))).getPoints(22), 32), bell);

    const ribbon = glowing();
    const down = attribute<'vec2'>('part', 'vec2');
    const swing = down.x.mul(down.x).mul(0.42);
    const lagged = beat.mul(0.8).sub(down.x.mul(3.4)).add(down.y.mul(6));
    ribbon.positionNode = placed(positionGeometry.add(vec3(sin(lagged).mul(swing), sin(beat.mul(1.6)).mul(0.05), sin(lagged.mul(0.83).add(2)).mul(swing))));
    const fade = smoothstep(1, 0.1, down.x).mul(0.4).add(smoothstep(0.93, 0.99, down.x).mul(0.5));
    ribbon.colorNode = tint.mul(fade.toVarying()).mul(strong).mul(veil()).mul(smoothstep(-0.2, -1.2, positionView.z));
    make(ribbons(), ribbon);
  }
}

function ribbons(): THREE.BufferGeometry {
  const position: number[] = [];
  const part: number[] = [];
  const index: number[] = [];
  const steps = 14;
  for (let i = 0; i < 12; i++) {
    const a = i * 2.4;
    const inner = i % 3 === 0;
    const [r, long, wide] = [inner ? 0.16 : 0.52, inner ? 1.5 : 2.3 + (i % 4) * 0.45, inner ? 0.05 : 0.016];
    const first = position.length / 3;
    for (let k = 0; k <= steps; k++) for (const e of [-1, 1]) {
      const t = k / steps;
      const w = wide * (1 - t * 0.7) * (inner ? 1 + Math.sin(k * 2.2) * 0.4 : 1);
      position.push(Math.cos(a) * r - Math.sin(a) * w * e, -t * long, Math.sin(a) * r + Math.cos(a) * w * e);
      part.push(t, (i * 0.37) % 1);
      if (k && e > 0) {
        const n = first + k * 2;
        index.push(n - 2, n - 1, n, n - 1, n + 1, n);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute('part', new THREE.Float32BufferAttribute(part, 2));
  g.setIndex(index);
  return g;
}

const SHOALS = 84;
const EACH = 34;

/** Shoals that wheel about above the sea floor, part round whoever swims through them, and are gone while something hunts. */
export class Shoals {
  readonly mesh: THREE.Mesh;
  private readonly eye = uniform(new THREE.Vector3());
  private readonly sub = uniform(new THREE.Vector3());
  /** 1 when they have all fled. */
  private readonly hush = uniform(0);

  /** The sub's sea's, or those about one place in another sea. */
  constructor(about?: { x: number; z: number; groundAt(x: number, z: number): number }) {
    const floor = about?.groundAt ?? groundAt;
    let s = 9001;
    const random = () => (s = (s * 16807) % 2147483647) / 2147483647;
    const homes = new Float32Array(SHOALS * EACH * 4);
    const seeds = new Float32Array(SHOALS * EACH * 4);
    const kinds = new Float32Array(SHOALS * EACH * 3);
    for (let i = 0; i < SHOALS; i++) {
      // Every sixth keeps to the wreck.
      const m = (i % 6 ? EVERY[Math.floor(((i + random()) / SHOALS) * EVERY.length)] : MARKS[MARKS.length - 1 - Math.floor(random() * 8)])!;
      const aside = (random() * 2 - 1) * 58;
      const [turn, off] = [random() * 6.28, 6 + random() * 62];
      const [x, z] = about ? [about.x + Math.cos(turn) * off, about.z + Math.sin(turn) * off] : [m.x - m.dz * aside, m.z + m.dx * aside];
      const wide = 2.5 + random() * 4.5;
      const high = Math.max(...[-1, 0, 1].flatMap((a) => [-1, 0, 1].map((b) => floor(x + a * wide * 1.3, z + b * wide * 1.3))));
      const y = about ? Math.min(-3.5, high + 2 + random() * 7) : Math.min(-9, high + 3 + random() ** 1.6 * 22);
      const [pace, size, phase] = [(random() < 0.5 ? -1 : 1) * (0.9 + random() * 0.8), 0.13 + random() ** 2 * 0.3, random() * 6.28];
      for (let k = 0; k < EACH; k++) {
        const at = i * EACH + k;
        homes.set([x, y, z, wide], at * 4);
        seeds.set([random(), random(), random(), random()], at * 4);
        kinds.set([pace, size * (0.75 + random() * 0.5), phase], at * 3);
      }
    }
    const g = new THREE.InstancedBufferGeometry();
    const shape = fish();
    g.setAttribute('position', shape.getAttribute('position'));
    g.setIndex(shape.index);
    g.instanceCount = SHOALS * EACH;
    g.setAttribute('home', new THREE.InstancedBufferAttribute(homes, 4));
    g.setAttribute('seed', new THREE.InstancedBufferAttribute(seeds, 4));
    g.setAttribute('kind', new THREE.InstancedBufferAttribute(kinds, 3));

    const [home, seed, kind] = [attribute<'vec4'>('home', 'vec4'), attribute<'vec4'>('seed', 'vec4'), attribute<'vec3'>('kind', 'vec3')];
    const t = seaTime;
    const round = seed.y.mul(0.65).add(0.55).mul(home.w);
    // Bunched along part of the ring, so that a shoal has a head and a tail.
    const angle = t.mul(kind.x).div(home.w).add(seed.x.mul(3.4)).add(kind.z);
    const middle = home.xyz.add(vec3(sin(t.mul(0.05).add(kind.z)).mul(2.5), sin(t.mul(0.11).add(kind.z.mul(2))).mul(0.8), sin(t.mul(0.043).add(kind.z.mul(3))).mul(2.5)));
    const ring = vec3(angle.cos().mul(round), seed.z.sub(0.5).mul(home.w).mul(0.55).add(sin(t.mul(0.9).add(seed.w.mul(30))).mul(0.15)).add(sin(angle.mul(2)).mul(0.6)), angle.sin().mul(round));
    const spot = middle.add(ring);
    const shy = (from: THREE.Node<'vec3'>, near: number, far: number, push: number) => {
      const off = spot.sub(from);
      const d = length(off).max(0.05);
      return off.div(d).mul(smoothstep(far, near, d)).mul(push);
    };
    const placed = spot.add(shy(this.eye, 0.8, 5, 3.2)).add(shy(this.sub, 7, 15, 8));
    const forward = vec3(angle.sin().negate(), sin(t.mul(0.8).add(seed.w.mul(20))).mul(0.12), angle.cos()).mul(kind.x.sign());
    const side = vec3(forward.z.negate(), 0, forward.x);
    const beat = sin(t.mul(11).add(seed.x.mul(60)).sub(positionGeometry.x.mul(1.8))).mul(positionGeometry.x.sub(0.6).mul(-0.13));
    const size = kind.y.mul(this.hush.oneMinus());
    const material = new THREE.MeshBasicNodeMaterial({ fog: false, side: THREE.DoubleSide });
    material.positionNode = placed.add(forward.mul(positionGeometry.x.mul(size))).add(vec3(0, positionGeometry.y.mul(size), 0)).add(side.mul(positionGeometry.z.add(beat).mul(size)));
    const sight = positionWorld.sub(cameraPosition);
    const far = length(sight);
    const deep = smoothstep(-70, -125, home.y).toVarying();
    // They flash as they turn their sides to the light.
    const flash = sin(t.mul(2.3).add(seed.w.mul(44)).add(angle.mul(3))).mul(0.5).add(0.5).pow(4).toVarying();
    const scale = mix(mix(color('#7f9ba0'), color('#c9a24e'), smoothstep(0.55, 0.6, sin(kind.z.mul(7)).mul(0.5).add(0.5))), color('#3c3557'), deep).toVarying();
    // Dark along the back and pale beneath, so that from above and below there is nothing to see; and an eye.
    const at = positionGeometry.toVarying();
    const coat = mix(float(1.35), float(0.4), smoothstep(-0.12, 0.2, at.y)).mul(smoothstep(0.035, 0.05, length(at.xy.sub(vec2(0.72, 0.045)))).mul(0.95).add(0.05));
    const lit = openSea(vec3(0, 0.7, 0)).mul(daylight.add(0.3)).mul(1.6).add(vec3(1.1, 0.85, 0.6).mul(float(1.1).div(far.mul(far).mul(0.06).add(1))));
    const spark = mix(color('#36e0ff'), color('#8f7bff'), seed.x.toVarying()).mul(deep).mul(smoothstep(0.3, 0.1, positionGeometry.y.abs().add(positionGeometry.x.sub(0.3).abs()).toVarying())).mul(1.3);
    material.colorNode = mix(openSea(sight.div(far)), scale.mul(coat).mul(lit).mul(flash.mul(1.7).add(0.55)).add(spark), through(far, 0.8));
    this.mesh = new THREE.Mesh(g, material);
    this.mesh.frustumCulled = false;
  }

  update(eye: THREE.Vector3, sub: { x: number; y: number; z: number }, hunted: boolean, dt: number): void {
    this.eye.value.copy(eye);
    this.sub.value.set(sub.x, sub.y, sub.z);
    this.hush.value += ((hunted ? 1 : 0) - this.hush.value) * (1 - Math.exp(-dt * (hunted ? 1.2 : 0.15)));
  }
}

/** One small fish, nose towards +X: a plump body, a fin above and below, and a forked tail. */
function fish(): THREE.BufferGeometry {
  const rings = [[1, 0.015, 0.01], [0.86, 0.12, 0.07], [0.62, 0.23, 0.12], [0.3, 0.3, 0.14], [-0.1, 0.24, 0.11], [-0.5, 0.12, 0.05], [-0.8, 0.055, 0.02]] as const;
  const round = 8;
  const position: number[] = [];
  const index: number[] = [];
  for (const [i, [x, tall, wide]] of rings.entries()) for (let k = 0; k < round; k++) {
    const a = (k / round) * Math.PI * 2;
    position.push(x, Math.cos(a) * tall, Math.sin(a) * wide);
    if (!i) continue;
    const [c, d] = [i * round + k, i * round + ((k + 1) % round)];
    index.push(c - round, c, d, c - round, d, d - round);
  }
  const fin = (...points: [number, number][]) => {
    const first = position.length / 3;
    for (const [x, y] of points) position.push(x, y, 0);
    for (let i = 2; i < points.length; i++) index.push(first, first + i - 1, first + i);
  };
  fin([-0.76, 0], [-1.02, 0.17], [-1.28, 0.36], [-1.1, 0.04]);
  fin([-0.76, 0], [-1.1, -0.04], [-1.28, -0.36], [-1.02, -0.17]);
  fin([0.34, 0.27], [0.08, 0.5], [-0.3, 0.38], [-0.36, 0.15]);
  fin([0.02, -0.25], [-0.26, -0.42], [-0.5, -0.12]);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setIndex(index);
  return g;
}

/** Things that hang about by themselves: seahorses among the kelp, and nautiluses down by the wreck and over the trench. */
export class Floaters {
  readonly group = new THREE.Group();

  constructor(growth: Map<string, THREE.BufferGeometry>) {
    let s = 5150;
    const random = () => (s = (s * 16807) % 2147483647) / 2147483647;
    const homes = (many: number, from: number, to: number, above: [number, number], size: [number, number], spots: () => { x: number; z: number }) => {
      const found: number[][] = [];
      for (let tries = 0; tries < many * 30 && found.length < many; tries++) {
        const { x, z } = spots();
        const ground = groundAt(x, z);
        if (ground > -from || ground < -to) continue;
        found.push([x, ground + above[0] + random() * (above[1] - above[0]), z, size[0] + random() ** 2 * (size[1] - size[0])]);
      }
      return found;
    };
    const along = (from: number, wide: number) => () => {
      const m = EVERY[Math.floor((from + random() * (1 - from)) * (EVERY.length - 1))]!;
      const aside = (random() * 2 - 1) * wide;
      return { x: m.x - m.dz * aside, z: m.z + m.dx * aside };
    };
    this.add(growth.get('seahorse')!, homes(150, 12, 92, [0.6, 3.6], [0.3, 0.62], along(0, 45)), ['#6a4a20', '#e0b050', '#f0e0a0'], '#ffd070', 0.35);
    this.add(growth.get('nautilus')!, [
      ...homes(16, 120, 230, [1.6, 9], [0.35, 0.8], along(0.6, 45)),
      ...homes(11, 130, 230, [1.4, 12], [0.35, 0.8], () => ({ x: 575 + random() * 55, z: 100 + random() * 75 })),
    ], ['#5a4a48', '#c9b896', '#8a2f1e'], '#58e0d8', 1);
  }

  private add(shape: THREE.BufferGeometry, homes: number[][], [dark, light, second]: [string, string, string], glow: string, roams: number): void {
    const g = shape.clone();
    const count = homes.length;
    g.setAttribute('home', new THREE.InstancedBufferAttribute(new Float32Array(homes.flat()), 4));
    const home = attribute<'vec4'>('home', 'vec4');
    const ink = attribute<'vec4'>('_tint', 'vec4');
    const m = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide, roughness: 0.4 });
    const own = home.x.mul(0.71).add(home.z.mul(0.37));
    const t = seaTime.mul(0.11).add(own);
    // Round a small loop, tail or shell first, rocking as each puff of water takes it on.
    const wide = home.w.mul(roams * 2.4 + 0.3);
    const puff = sin(seaTime.mul(1.9).add(own.mul(9)));
    const place = home.xyz.add(vec3(t.cos().mul(wide), sin(t.mul(2.3)).mul(0.5).add(puff.mul(0.05)), t.sin().mul(wide)));
    const [c, n] = [t.sin(), t.cos()];
    const turned = (v: THREE.Node<'vec3'>) => {
      const rock = puff.mul(0.09);
      const w = vec3(v.x.sub(v.y.mul(rock)), v.y.add(v.x.mul(rock)), v.z);
      return vec3(w.x.mul(c).add(w.z.mul(n)), w.y, w.z.mul(c).sub(w.x.mul(n)));
    };
    const loose = ink.z.mul(ink.z);
    const flutter = vec3(0, sin(seaTime.mul(3).add(positionGeometry.x.mul(9)).add(own)), sin(seaTime.mul(2.3).add(positionGeometry.y.mul(12)))).mul(loose).mul(0.035);
    m.positionNode = place.add(turned(positionGeometry.add(flutter)).mul(home.w));
    m.normalNode = transformNormalToView(turned(normalGeometry)).toVarying().normalize();
    const value = ink.x.mul(ink.x);
    m.colorNode = mix(mix(color(dark), color(light), value), color(second), ink.y.mul(ink.y)).mul(value.mul(0.5).add(0.5)).toVarying();
    m.emissiveNode = color(glow).mul(ink.w.mul(sin(seaTime.mul(1.2).add(own)).mul(0.4).add(0.8)).mul(smoothstep(-50, -100, home.y)).mul(0.9).toVarying());
    const mesh = new THREE.InstancedMesh(g, m, count);
    const still = new THREE.Matrix4();
    for (let i = 0; i < count; i++) mesh.setMatrixAt(i, still);
    mesh.frustumCulled = false;
    this.group.add(mesh);
  }
}
