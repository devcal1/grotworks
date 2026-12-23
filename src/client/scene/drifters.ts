import * as THREE from 'three/webgpu';
import {
  attribute, cameraPosition, cameraProjectionMatrix, cameraViewMatrix, color, float, fract, length, mix, normalView, positionGeometry, positionView, positionWorld, sin, smoothstep, uniform, vec2, vec3, vec4,
} from 'three/tsl';
import { groundAt, MARKS } from '../../sim/canyon.ts';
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

const JELLIES = 170;
/** Where they hang, all down the canyon, the same for everyone. */
export function jellies(): { x: number; y: number; z: number; size: number; lean: [number, number]; a: number; b: number }[] {
  let s = 4242;
  const random = () => (s = (s * 16807) % 2147483647) / 2147483647;
  return Array.from({ length: JELLIES }, (_, i) => {
    const m = MARKS[Math.floor(((i + random()) / JELLIES) * MARKS.length)]!;
    const aside = (random() * 2 - 1) * m.half * 0.85;
    const [x, z] = [m.x - m.dz * aside, m.z + m.dx * aside];
    const ground = groundAt(x, z);
    return {
      x, z, y: Math.min(-7, ground + 3.5 + random() ** 1.5 * Math.min(34, -ground - 8)), size: 0.28 + random() ** 3 * 1.7,
      lean: [(random() - 0.5) * 0.7, (random() - 0.5) * 0.7], a: random(), b: random(),
    };
  });
}

/** Slow bells with a lamp inside and long trailing ribbons, all down the canyon. */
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
    const deep = smoothstep(-12, -48, mine.y);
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
