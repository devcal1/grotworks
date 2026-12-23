import * as THREE from 'three/webgpu';
import { attribute, color, float, Fn, mix, normalLocal, normalView, positionGeometry, positionLocal, sin, smoothstep, texture, transformNormalToView, vec2, vec3, varying } from 'three/tsl';
import { clearance, GRID, groundAt, heights, nearest } from '../../sim/canyon.ts';
import { wreckGap } from '../../sim/wreck.ts';
import { noiseTexture } from './noise.ts';
import { caustics, daylight, seaTime } from './sea.ts';

type Vec = THREE.Node<'vec3'>;
type Scalar = THREE.Node<'float'>;

/** How far from the eye things growing on the rock are drawn, and how far it moves before they are chosen afresh. */
const NEAR = 40;
const MOVED = 5;
/** East of here is the wreck. */
const SITE = 562;

/** The canyon and what grows in it, in the world's coordinates. */
export class Seabed {
  readonly group = new THREE.Group();
  private readonly beds: Bed[];
  private readonly last = new THREE.Vector3(1e9, 0, 0);

  constructor() {
    const ground = new THREE.Mesh(landGeometry(), stoneMaterial(false));
    this.beds = [
      new Bed(boulder(), stoneMaterial(true), 700), new Bed(weed(), weedMaterial(), 2200),
      new Bed(pipes(), pipeMaterial(), 600), new Bed(bulbs(), bulbMaterial(), 700),
    ];
    sow(this.beds);
    this.group.add(ground, ...this.beds.map((b) => b.mesh));
  }

  /** `eye` is in the world. */
  update(eye: THREE.Vector3): void {
    if (eye.distanceTo(this.last) < MOVED) return;
    this.last.copy(eye);
    for (const bed of this.beds) bed.gather(eye);
  }
}

function landGeometry(): THREE.BufferGeometry {
  const h = heights();
  const { x0, z0, cell, wide, deep } = GRID;
  const position = new Float32Array(wide * deep * 3);
  for (let j = 0; j < deep; j++) for (let i = 0; i < wide; i++) position.set([x0 + i * cell, h[j * wide + i]!, z0 + j * cell], (j * wide + i) * 3);
  const index = new Uint32Array((wide - 1) * (deep - 1) * 6);
  let n = 0;
  for (let j = 0; j < deep - 1; j++) for (let i = 0; i < wide - 1; i++) {
    const a = j * wide + i;
    // Split each square along its flatter diagonal, or cliffs come out as saw teeth.
    const cut = Math.abs(h[a]! - h[a + wide + 1]!) < Math.abs(h[a + 1]! - h[a + wide]!);
    index.set(cut ? [a, a + wide, a + wide + 1, a, a + wide + 1, a + 1] : [a, a + wide, a + 1, a + 1, a + wide, a + wide + 1], n);
    n += 6;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(position, 3));
  g.setIndex(new THREE.BufferAttribute(index, 1));
  g.computeVertexNormals();
  return g;
}

/** Slabs of rock in loose strokes, silt where it is flat, weed and light near the surface. */
function stoneMaterial(loose: boolean): THREE.Material {
  const material = new THREE.MeshStandardNodeMaterial({ roughness: 0.95 });
  const noise = noiseTexture();
  // Boulders carry their own place in the world in with them.
  const p = varying(positionLocal).toVar();
  const n = varying(normalLocal).normalize().toVar();
  const along = p.x.add(p.z).mul(0.7);
  const strokes = texture(noise, vec2(along.mul(0.05), p.y.mul(0.085))).a.toVar();
  const lumps = texture(noise, vec2(along.mul(0.1), p.y.mul(0.13).add(p.x.mul(0.05)))).toVar();
  const fine = texture(noise, vec2(along.mul(0.36), p.y.mul(0.42).add(p.z.mul(0.2)))).toVar();
  // Grit and pebbles, which only show close to.
  const grit = texture(noise, p.xz.mul(0.9).add(p.y.mul(0.7))).toVar();
  const silty = smoothstep(0.62, 0.9, n.y.add(lumps.r.sub(0.5).mul(0.3))).mul(loose ? 0.45 : 1).toVar();
  const tone = smoothstep(0.32, 0.68, strokes.mul(0.5).add(lumps.b.mul(0.32)).add(fine.a.mul(0.2)));
  const crack = smoothstep(0.7, 0.96, lumps.g).mul(0.65).max(smoothstep(0.78, 0.97, fine.g).mul(0.4));
  const cold = mix(color('#26333f'), color('#7d8f8c'), tone);
  const warm = mix(color('#3a2f38'), color('#94796a'), tone);
  const stone: Vec = mix(cold, warm, smoothstep(0.4, 0.62, texture(noise, p.xz.mul(0.011)).r)).mul(crack.oneMinus());
  // Ripples in the silt, all lying the same way.
  const ripple = sin(p.x.mul(5.2).add(p.z.mul(2.1)).add(lumps.r.mul(9))).mul(0.5).add(0.5);
  const silt = mix(color('#6d6a62'), color('#a39a80'), texture(noise, p.xz.mul(0.09)).b.mul(0.5).add(ripple.mul(0.22)).add(grit.a.sub(0.5).mul(0.5)).clamp(0, 1)).mul(grit.b.mul(0.35).add(0.82));
  const moss = mix(color('#2f5a3c'), color('#6b3d63'), smoothstep(-30, -62, p.y)).mul(fine.b.mul(0.8).add(0.5));
  const growth = smoothstep(0.5, 0.64, texture(noise, p.xz.mul(0.045).add(p.y.mul(0.03))).r).mul(smoothstep(0.15, 0.55, n.y)).mul(silty.mul(0.6).oneMinus()).mul(smoothstep(-105, -70, p.y).mul(0.75));
  material.colorNode = mix(mix(stone, silt, silty), moss, growth).mul(0.85);
  // Rough strokes catch the light at every angle, which hides how coarse the rock really is.
  const rough = vec3(fine.r.sub(0.5), fine.b.sub(0.5).mul(0.6), texture(noise, vec2(p.z.mul(0.31).add(p.y.mul(0.17)), along.mul(0.27))).r.sub(0.5)).add(vec3(grit.r.sub(0.5), 0, grit.b.sub(0.5)).mul(0.9));
  const broad = vec3(lumps.r.sub(0.5), 0, lumps.b.sub(0.5));
  material.normalNode = transformNormalToView(n.add(rough.mul(mix(float(1.15), float(0.4), silty))).add(broad.mul(silty.oneMinus().mul(1.1))).normalize());
  material.emissiveNode = color('#9fe8d0').mul(caustics(p)).mul(n.y.max(0)).mul(daylight.mul(daylight)).mul(0.42);
  return material;
}

interface Seed { x: number; y: number; z: number; turn: THREE.Quaternion; size: number; luck: number }

/** Many of one thing, of which only those near the eye are drawn. */
class Bed {
  readonly mesh: THREE.InstancedMesh;
  private readonly squares = new Map<string, Seed[]>();
  private readonly most: number;
  private readonly luck: THREE.InstancedBufferAttribute;
  private shown = 0;

  constructor(geometry: THREE.BufferGeometry, material: THREE.Material, most: number) {
    this.most = most;
    this.luck = new THREE.InstancedBufferAttribute(new Float32Array(most * 3), 3);
    geometry.setAttribute('luck', this.luck);
    this.mesh = new THREE.InstancedMesh(geometry, material, most);
    this.mesh.frustumCulled = false;
    for (let i = 0; i < most; i++) this.mesh.setMatrixAt(i, GONE);
  }

  plant(seed: Seed): void {
    const key = `${Math.floor(seed.x / 16)},${Math.floor(seed.z / 16)}`;
    const square = this.squares.get(key);
    if (square) square.push(seed);
    else this.squares.set(key, [seed]);
  }

  gather(eye: THREE.Vector3): void {
    const near: { s: Seed; far: number }[] = [];
    const [ci, cj] = [Math.floor(eye.x / 16), Math.floor(eye.z / 16)];
    for (let i = ci - 3; i <= ci + 3; i++) for (let j = cj - 3; j <= cj + 3; j++) for (const s of this.squares.get(`${i},${j}`) ?? []) {
      const far = Math.hypot(s.x - eye.x, s.y - eye.y, s.z - eye.z);
      if (far < NEAR) near.push({ s, far });
    }
    if (near.length > this.most) near.sort((a, b) => a.far - b.far).length = this.most;
    const size = new THREE.Vector3();
    const at = new THREE.Vector3();
    for (const [i, { s }] of near.entries()) {
      this.mesh.setMatrixAt(i, lay.compose(at.set(s.x, s.y, s.z), s.turn, size.setScalar(s.size)));
      this.luck.setXYZ(i, s.luck, s.y, s.size);
    }
    for (let i = near.length; i < this.shown; i++) this.mesh.setMatrixAt(i, GONE);
    this.shown = near.length;
    this.mesh.instanceMatrix.needsUpdate = this.luck.needsUpdate = true;
  }
}
const lay = new THREE.Matrix4();
const GONE = new THREE.Matrix4().makeScale(0, 0, 0);

/** Decide, once, where everything grows. The same for everyone. */
function sow([rocks, weeds, tubes, lights]: Bed[]): void {
  let seed = 77;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const up = new THREE.Vector3(0, 1, 0);
  for (let x = GRID.x0 + 20; x < GRID.x0 + GRID.wide * GRID.cell - 20; x += 3) for (let z = GRID.z0 + 10; z < GRID.z0 + GRID.deep * GRID.cell - 10; z += 3) {
    const patch = Math.sin(x * 0.11 + Math.sin(z * 0.07) * 2) + Math.sin(z * 0.13 + 1);
    const { index, away } = nearest(x, z);
    if (away > 42 || index < 1) continue;
    const drop = (many: number, put: (at: { x: number; y: number; z: number }, n: THREE.Vector3) => void) => {
      for (let k = many; k > 0; k--) {
        if (random() > k) continue;
        const [px, pz] = [x + random() * 3, z + random() * 3];
        const y = groundAt(px, pz);
        const { nx, ny, nz } = clearance(px, y, pz);
        // Nothing grows up through the wreck.
        const under = wreckGap(px, y + 0.6, pz);
        if (y < 1 && (!under || under.gap > 0.4)) put({ x: px, y, z: pz }, new THREE.Vector3(nx, ny, nz));
      }
    };
    const stand = (n: THREE.Vector3, lean: number) => new THREE.Quaternion().setFromUnitVectors(up, up.clone().lerp(n, lean).normalize()).multiply(new THREE.Quaternion().setFromAxisAngle(up, random() * 7));
    // Round the wreck they are kept small, or they would bury what people come for.
    const most = x > SITE ? 0.55 : 2.6;
    drop(patch * patch * 0.5 + 0.25, (at, n) => rocks!.plant({ ...at, y: at.y - 0.12, turn: stand(n, 1), size: 0.25 + random() ** 4 * most, luck: random() }));
    drop(patch > 0 ? 4.2 : 0.8, (at, n) => {
      if (n.y < 0.4 || at.y < -96) return;
      const tall = at.y > -50 && random() < 0.16 ? 2.2 + random() * 2 : 1;
      weeds!.plant({ ...at, turn: stand(n, 0.4), size: (0.35 + random() * 0.55) * tall, luck: random() });
    });
    drop(patch < -0.5 ? 1.0 : 0.2, (at, n) => tubes!.plant({ ...at, turn: stand(n, 0.8), size: 0.45 + random() ** 2 * 1.3, luck: random() }));
    drop(Math.sin(x * 0.19) * Math.sin(z * 0.17 + 2) > 0.3 ? 1.2 : 0.12, (at, n) => {
      if (at.y < -30 || random() < 0.15) lights!.plant({ ...at, turn: stand(n, 0.9), size: 0.6 + random() ** 2 * 1.2, luck: random() });
    });
  }
}

function boulder(): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(1, 3);
  const p = g.getAttribute('position');
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const lump = 1 + Math.sin(v.x * 3.1 + 1) * 0.16 + Math.sin(v.y * 4.3 + v.z * 2) * 0.13 + Math.sin(v.z * 5.2 + v.x * 3) * 0.08;
    v.multiplyScalar(lump);
    // Knocked flat here and there.
    v.x = Math.min(v.x, 0.82);
    v.z = Math.max(v.z, -0.75);
    p.setXYZ(i, v.x, v.y * 0.72, v.z);
  }
  g.computeVertexNormals();
  g.deleteAttribute('uv');
  return g;
}

/** Join shapes into one, marking each corner with how far up its own piece it is and which piece it belongs to. */
function join(pieces: { g: THREE.BufferGeometry; part: (v: THREE.Vector3) => number; own: number }[]): THREE.BufferGeometry {
  const position: number[] = [];
  const normal: number[] = [];
  const part: number[] = [];
  const index: number[] = [];
  const v = new THREE.Vector3();
  for (const { g, part: far, own } of pieces) {
    const [p, n] = [g.getAttribute('position'), g.getAttribute('normal')];
    const first = position.length / 3;
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      position.push(v.x, v.y, v.z);
      normal.push(n.getX(i), n.getY(i), n.getZ(i));
      part.push(far(v), own);
    }
    if (g.index) for (let i = 0; i < g.index.count; i++) index.push(first + g.index.getX(i));
    else for (let i = 0; i < p.count; i++) index.push(first + i);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
  g.setAttribute('part', new THREE.Float32BufferAttribute(part, 2));
  g.setIndex(index);
  return g;
}

/** A tuft of long blades. */
function weed(): THREE.BufferGeometry {
  return join(Array.from({ length: 13 }, (_, i) => {
    const a = i * 2.4;
    const tall = 0.65 + ((i * 7) % 5) * 0.12;
    const lean = 0.18 + ((i * 3) % 7) * 0.05;
    const g = new THREE.PlaneGeometry(0.075, tall, 1, 6);
    const p = g.getAttribute('position');
    for (let k = 0; k < p.count; k++) {
      const up = p.getY(k) / tall + 0.5;
      p.setXYZ(k, p.getX(k) * (1.1 - up ** 2) * (1 + Math.sin(up * 9) * 0.12), up * tall, up * up * lean + 0.03);
    }
    g.computeVertexNormals();
    g.rotateY(a).translate(Math.sin(a) * 0.09, 0, Math.cos(a) * 0.09);
    return { g, part: (v: THREE.Vector3): number => v.y, own: (i * 0.37) % 1 };
  }));
}

/** Leaning tubes with a lip that glows. */
function pipes(): THREE.BufferGeometry {
  return join(Array.from({ length: 7 }, (_, i) => {
    const a = i * 2.1;
    const [tall, wide] = [0.35 + ((i * 5) % 7) * 0.1, 0.055 + ((i * 3) % 4) * 0.017];
    const line = [[wide * 0.7, 0], [wide * 0.8, tall * 0.5], [wide, tall * 0.92], [wide * 1.35, tall], [wide * 1.2, tall * 1.015], [wide * 0.75, tall * 0.94], [wide * 0.5, tall * 0.6]] as const;
    const g = new THREE.LatheGeometry(line.map(([x, y]) => new THREE.Vector2(x, y)), 10);
    const out = i ? 0.1 + (i % 3) * 0.05 : 0;
    g.rotateX(0.12 + (i % 4) * 0.1).rotateY(a).translate(Math.sin(a) * out, -0.03, Math.cos(a) * out);
    return { g, part: (v: THREE.Vector3) => v.y / tall, own: (i * 0.29) % 1 };
  }));
}

/** Round lights on thin stalks. */
function bulbs(): THREE.BufferGeometry {
  return join(Array.from({ length: 9 }, (_, i) => {
    const a = i * 2.4;
    const [tall, out] = [0.16 + ((i * 5) % 9) * 0.075, 0.04 + Math.sqrt(i) * 0.11];
    const [x, z] = [Math.sin(a) * out, Math.cos(a) * out];
    const own = (i * 0.41) % 1;
    const head = new THREE.SphereGeometry(0.036 + ((i * 7) % 5) * 0.016, 10, 8).translate(x * 1.3, tall, z * 1.3);
    const stalk = new THREE.CylinderGeometry(0.006, 0.013, tall, 5, 1, true).translate(x * 1.15, tall / 2, z * 1.15);
    return [{ g: stalk, part: (): number => 0, own }, { g: head, part: (): number => 1, own }];
  }).flat());
}

const luck = attribute<'vec3'>('luck', 'vec3');
const part = attribute<'vec2'>('part', 'vec2');
/** Things that bend with the swell, more towards their tips. */
const swaying = (much: number): Vec => Fn(() => {
  const up = positionGeometry.y;
  const t = seaTime.mul(0.9).add(luck.x.mul(6.3));
  const bend = up.mul(up).mul(much).mul(luck.z);
  // `positionLocal` already has each one's own place in it here.
  return positionLocal.add(vec3(sin(t.add(up.mul(1.8))).mul(bend), 0, sin(t.mul(0.77).add(part.y.mul(3)).add(up.mul(2.3))).mul(bend)));
})();
const deep = (from: number, to: number): Scalar => smoothstep(-from, -to, luck.y) as Scalar;

function weedMaterial(): THREE.Material {
  const material = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide, roughness: 0.8 });
  material.positionNode = swaying(0.3);
  const shallow = mix(color('#1d4a2c'), color('#8fa648'), part.x.mul(0.9).add(part.y.mul(0.25)).clamp(0, 1));
  const dark = mix(color('#2a1c45'), color('#8a5aa8'), part.x.mul(0.8).add(part.y.mul(0.3)).clamp(0, 1));
  const paint = mix(shallow, dark, deep(28, 58)).mul(luck.x.mul(0.5).add(0.7)).toVarying();
  material.colorNode = paint;
  // Light comes through the blades from above, and their tips glimmer where there is none.
  material.emissiveNode = paint.mul(color('#7fd9c0')).mul(daylight.mul(0.22)).mul(part.x.toVarying())
    .add(color('#5a4dff').mul(smoothstep(0.55, 1, part.x).mul(deep(42, 66)).mul(smoothstep(0.55, 0.9, part.y)).mul(0.5).toVarying()));
  return material;
}

function pipeMaterial(): THREE.Material {
  const material = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide, roughness: 0.75 });
  const lip = smoothstep(0.84, 0.99, part.x).toVarying();
  const body = mix(mix(color('#7d3b2e'), color('#b0694a'), part.y), mix(color('#3b2550'), color('#75457f'), part.y), deep(20, 48)).toVarying();
  material.colorNode = mix(body.mul(part.x.mul(0.8).add(0.3).toVarying()), color('#e0b9c9'), lip.mul(0.6));
  const beat = sin(seaTime.mul(0.8).add(luck.x.mul(40)).add(part.y.mul(3))).mul(0.3).add(0.7);
  material.emissiveNode = mix(color('#ff6fae'), color('#8d6bff'), luck.x.toVarying()).mul(lip).mul(deep(14, 40).mul(beat).mul(0.75).toVarying());
  return material;
}

function bulbMaterial(): THREE.Material {
  const material = new THREE.MeshStandardNodeMaterial({ roughness: 0.4 });
  material.positionNode = swaying(0.09);
  const head = part.x.toVarying();
  material.colorNode = mix(color('#2c2440'), color('#3f7a88'), head);
  // Cyan and violet; very deep, now and then, a colour that does not belong.
  const wrong = smoothstep(0.86, 0.88, luck.x).mul(deep(80, 100));
  const tint = mix(mix(color('#28e0e6'), color('#6f63ff'), smoothstep(0.35, 0.65, luck.x)), color('#ff5a2a'), wrong).toVarying();
  const beat = sin(seaTime.mul(luck.x.mul(0.6).add(0.5)).add(part.y.mul(5)).add(luck.x.mul(50))).mul(0.5).add(0.5);
  // Brightest in the middle, so that they look round and full of light.
  const facing = normalView.z.clamp(0, 1).pow(1.6).mul(1.15).add(0.16);
  material.emissiveNode = tint.mul(head).mul(facing).mul(beat.mul(1.3).add(0.5).mul(deep(18, 44).mul(0.85).add(0.15)).toVarying());
  return material;
}
