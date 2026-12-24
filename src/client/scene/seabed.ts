import * as THREE from 'three/webgpu';
import { attribute, cameraProjectionMatrix, cameraViewMatrix, color, float, Fn, length, mix, modelWorldMatrix, normalLocal, normalView, positionGeometry, positionLocal, sin, smoothstep, texture, transformNormalToView, vec2, vec3, vec4, varying } from 'three/tsl';
import { clearance, GRID, groundAt, heights, nearest, VOICES } from '../../sim/seafloor.ts';
import * as shelf from '../../sim/shallows.ts';
import { wreckGap } from '../../sim/wreck.ts';
import { noiseTexture } from './noise.ts';
import { caustics, daylight, openSea, seaTime, through } from './sea.ts';

type Vec = THREE.Node<'vec3'>;
type Scalar = THREE.Node<'float'>;

/** How far from the eye things growing on the rock are drawn, and how far it moves before they are chosen afresh. */
const NEAR = 40;
const MOVED = 5;
/** East of here is the sub's wreck. */
const SITE = 562;

/** A stretch of sea floor: its grid, how high it is, and what may grow where. */
interface Land {
  x0: number; z0: number; cell: number; wide: number; deep: number;
  heights(): ArrayLike<number>;
  groundAt(x: number, z: number): number;
  clearance(x: number, y: number, z: number): { nx: number; ny: number; nz: number };
  /** Nothing is sown here, or nothing may stand on this very spot. */
  bare(x: number, z: number): boolean;
  taken(x: number, y: number, z: number): boolean;
  /** Where things are kept small, or they would bury what people come for. */
  low(x: number, z: number): boolean;
}
const TRENCH: Land = {
  ...GRID, heights, groundAt, clearance,
  bare: (x, z) => { const { index, away } = nearest(x, z); return away > 88 || index < 1; },
  taken: (x, y, z) => { const under = wreckGap(x, y, z); return !!under && under.gap <= 0.4; },
  low: (x) => x > SITE,
};
const SHELF: Land = {
  x0: shelf.WRECK.x - 150, z0: shelf.WRECK.z - 150, cell: 1.5, wide: 201, deep: 201, groundAt: shelf.groundAt, clearance: shelf.clearance,
  heights() { return Float32Array.from({ length: this.wide * this.deep }, (_, i) => shelf.groundAt(this.x0 + (i % this.wide) * this.cell, this.z0 + Math.floor(i / this.wide) * this.cell)); },
  bare: (x, z) => Math.hypot(x - shelf.WRECK.x, z - shelf.WRECK.z) > 110,
  taken: (x, y, z) => shelf.clearance(x, y, z).gap < 0.45,
  low: (x, z) => Math.hypot(x - shelf.WRECK.x, z - shelf.WRECK.z) < shelf.WRECK.reach + 4,
};

/** The sea floor and what grows, scuttles and smokes on it, in the world's coordinates: the sub's, or the shelf that the race's wreck lies on. */
export class Seabed {
  readonly group = new THREE.Group();
  private readonly beds: Bed[];
  private readonly last = new THREE.Vector3(1e9, 0, 0);

  constructor(where: 'trench' | 'shelf' = 'trench') {
    const land = where === 'trench' ? TRENCH : SHELF;
    const ground = new THREE.Mesh(landGeometry(land), stoneMaterial(false));
    this.beds = [
      new Bed(boulder(), stoneMaterial(true), 700), new Bed(weed(), weedMaterial(), 2200),
      new Bed(pipes(), pipeMaterial(), 600), new Bed(bulbs(), bulbMaterial(), 700),
      new Bed(kelp(), kelpMaterial(), 260), new Bed(fan(), fanMaterial(), 420), new Bed(clam(), clamMaterial(), 160), new Bed(crab(), crabMaterial(), 220),
    ];
    sow(this.beds, land);
    this.group.add(ground, ...this.beds.map((b) => b.mesh));
    if (where === 'trench') this.group.add(skeletons(), chimneys(), smoke());
  }

  /** `eye` is in the world. */
  update(eye: THREE.Vector3): void {
    if (eye.distanceTo(this.last) < MOVED) return;
    this.last.copy(eye);
    for (const bed of this.beds) bed.gather(eye);
  }
}

function landGeometry(land: Land): THREE.BufferGeometry {
  const h = land.heights();
  const { x0, z0, cell, wide, deep } = land;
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
  const moss = mix(color('#2f5a3c'), color('#6b3d63'), smoothstep(-62, -100, p.y)).mul(fine.b.mul(0.8).add(0.5));
  const growth = smoothstep(0.5, 0.64, texture(noise, p.xz.mul(0.045).add(p.y.mul(0.03))).r).mul(smoothstep(0.15, 0.55, n.y)).mul(silty.mul(0.6).oneMinus()).mul(smoothstep(-165, -115, p.y).mul(0.75));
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
function sow([rocks, weeds, tubes, lights, forest, fans, clams, crabs]: Bed[], land: Land): void {
  let seed = 77;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const up = new THREE.Vector3(0, 1, 0);
  for (let x = land.x0 + 20; x < land.x0 + land.wide * land.cell - 20; x += 3) for (let z = land.z0 + 10; z < land.z0 + land.deep * land.cell - 10; z += 3) {
    const patch = Math.sin(x * 0.11 + Math.sin(z * 0.07) * 2) + Math.sin(z * 0.13 + 1);
    if (land.bare(x, z)) continue;
    const low = land.low(x, z);
    const drop = (many: number, put: (at: { x: number; y: number; z: number }, n: THREE.Vector3) => void) => {
      for (let k = many; k > 0; k--) {
        if (random() > k) continue;
        const [px, pz] = [x + random() * 3, z + random() * 3];
        const y = land.groundAt(px, pz);
        const { nx, ny, nz } = land.clearance(px, y, pz);
        // Nothing grows up through the wreck.
        if (y < 1 && !land.taken(px, y + 0.6, pz)) put({ x: px, y, z: pz }, new THREE.Vector3(nx, ny, nz));
      }
    };
    const stand = (n: THREE.Vector3, lean: number) => new THREE.Quaternion().setFromUnitVectors(up, up.clone().lerp(n, lean).normalize()).multiply(new THREE.Quaternion().setFromAxisAngle(up, random() * 7));
    // Round the wreck they are kept small, or they would bury what people come for.
    const most = low ? 0.55 : 2.6;
    drop(patch * patch * 0.5 + 0.25, (at, n) => rocks!.plant({ ...at, y: at.y - 0.12, turn: stand(n, 1), size: 0.25 + random() ** 4 * most, luck: random() }));
    drop(patch > 0 ? 4.2 : 0.8, (at, n) => {
      if (n.y < 0.4 || at.y < -150) return;
      const tall = at.y > -80 && random() < 0.16 ? 2.2 + random() * 2 : 1;
      weeds!.plant({ ...at, turn: stand(n, 0.4), size: (0.35 + random() * 0.55) * tall, luck: random() });
    });
    drop(patch < -0.5 ? 1.0 : 0.2, (at, n) => tubes!.plant({ ...at, turn: stand(n, 0.8), size: 0.45 + random() ** 2 * 1.3, luck: random() }));
    drop(Math.sin(x * 0.19) * Math.sin(z * 0.17 + 2) > 0.3 ? 1.2 : 0.12, (at, n) => {
      if (at.y < -58 || random() < 0.15) lights!.plant({ ...at, turn: stand(n, 0.9), size: 0.6 + random() ** 2 * 1.2, luck: random() });
    });
    // Whole forests in the shallows, taller than the sub, with clearings between.
    const vent = VOICES.some((v) => v.kind === 'vent' && Math.hypot(v.x - x, v.z - z) < 20);
    const wood = vent ? -1 : Math.sin(x * 0.043 + 1) + Math.sin(z * 0.051 + Math.sin(x * 0.03) * 2);
    drop(wood > 0.55 ? 0.42 : 0, (at, n) => {
      if (n.y < 0.5 || at.y < -88 || at.y > -6 || (low && land === SHELF)) return;
      forest!.plant({ ...at, turn: stand(n, 0), size: Math.min(9 + random() * 13, land === SHELF ? -at.y - 2.5 : Infinity), luck: random() });
    });
    // Fans crowd wherever the rock is steep, for the current.
    drop(patch < 0.4 ? 0.55 : 0.12, (at, n) => {
      if (n.y < 0.9 || random() < 0.35) fans!.plant({ ...at, turn: stand(n, 0.75), size: (0.6 + random() ** 2 * 2) * (low ? 0.5 : 1), luck: random() });
    });
    drop(0.07, (at, n) => {
      if (n.y > 0.75) clams!.plant({ ...at, turn: stand(n, 0.9), size: 0.4 + random() ** 3 * 1.5, luck: random() });
    });
    drop(0.16, (at, n) => {
      if (n.y > 0.85) crabs!.plant({ ...at, turn: new THREE.Quaternion().setFromUnitVectors(up, n).multiply(new THREE.Quaternion().setFromAxisAngle(up, random() < 0.5 ? Math.PI : 0)), size: 0.16 + random() ** 4 * 0.5, luck: random() });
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

/** One long stem to the light with leaves all the way up, a metre tall before it is stretched. */
function kelp(): THREE.BufferGeometry {
  const pieces: Parameters<typeof join>[0] = [];
  for (let s = 0; s < 3; s++) {
    const [ox, oz] = [Math.sin(s * 2.1) * 0.026, Math.cos(s * 2.1) * 0.026];
    const top = 1 - s * 0.17;
    pieces.push({ g: new THREE.CylinderGeometry(0.0009, 0.0019, top, 4, 14, true).translate(ox, top / 2, oz), part: (): number => 0, own: s / 3 });
    for (let i = 0; i < 44; i++) {
      const up = ((i + 1.4 + s * 0.3) / 45) * top;
      const g = new THREE.PlaneGeometry(0.0062, 0.042 + ((i * 5) % 4) * 0.007, 1, 4);
      const p = g.getAttribute('position');
      for (let k = 0; k < p.count; k++) {
        // Narrow at both ends, and drooping.
        const along = p.getY(k) / 0.05 + 0.5;
        p.setXYZ(k, p.getX(k) * (0.15 + Math.sin(Math.min(1, Math.max(0, along)) * Math.PI)), p.getY(k), -along * along * 0.013);
      }
      g.translate(0, 0.025, 0).rotateX(0.95 + ((i * 3) % 5) * 0.14).rotateY(i * 2.4 + s).translate(ox, up, oz);
      pieces.push({ g, part: (): number => 1, own: (i * 0.31) % 1 });
    }
  }
  return join(pieces);
}

/** A fan of fine branches, cut out of a curved sheet. */
function fan(): THREE.BufferGeometry {
  const g = new THREE.PlaneGeometry(1.5, 1.15, 12, 8).translate(0, 0.53, 0);
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) p.setZ(i, Math.sin(p.getX(i) * 2.4 + 0.5) * 0.13 * p.getY(i) + p.getX(i) ** 2 * 0.2);
  g.computeVertexNormals();
  return join([{ g, part: (v) => v.y, own: 0 }]);
}

/** Two rippled shells ajar, and something shining between them. */
function clam(): THREE.BufferGeometry {
  const shell = (up: 1 | -1) => {
    const g = new THREE.SphereGeometry(0.6, 26, 8, 0, Math.PI * 2, 0, Math.PI / 2);
    const p = g.getAttribute('position');
    for (let i = 0; i < p.count; i++) {
      const a = Math.atan2(p.getZ(i), p.getX(i));
      const rim = Math.hypot(p.getX(i), p.getZ(i)) / 0.6;
      p.setXYZ(i, p.getX(i) * (1 + Math.cos(a * 9) * 0.06 * rim), p.getY(i) * 0.5 + Math.cos(a * 9) * 0.05 * rim ** 3, p.getZ(i) * 0.8 * (1 + Math.cos(a * 9) * 0.06 * rim));
    }
    if (up < 0) g.rotateX(Math.PI);
    g.translate(0, 0, 0.45).rotateX(up > 0 ? -0.62 : 0.08).translate(0, 0.27, -0.45);
    g.computeVertexNormals();
    return { g, part: (): number => 0, own: up > 0 ? 1 : 0 };
  };
  return join([shell(1), shell(-1), { g: new THREE.SphereGeometry(0.42, 16, 8).scale(1, 0.2, 0.75).translate(0, 0.33, 0.02), part: (): number => 0.5, own: 0 }, { g: new THREE.SphereGeometry(0.11, 14, 10).translate(0, 0.44, 0.08), part: (): number => 1, own: 0 }]);
}

function crab(): THREE.BufferGeometry {
  const pieces: Parameters<typeof join>[0] = [{ g: new THREE.SphereGeometry(0.5, 14, 8).scale(1, 0.42, 0.78).translate(0, 0.42, 0), part: (): number => 0, own: 0 }];
  for (const s of [-1, 1]) {
    for (let i = 0; i < 4; i++) {
      const z = (i - 1.5) * 0.24;
      const own = i / 4 + (s > 0 ? 0.125 : 0);
      const knee = new THREE.Vector3(s * 0.85, 0.62, z * 1.5);
      const bone = (a: THREE.Vector3, b: THREE.Vector3, r: number) => new THREE.CylinderGeometry(r * 0.5, r, a.distanceTo(b), 5, 1, true)
        .applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize())).translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
      pieces.push({ g: bone(new THREE.Vector3(s * 0.4, 0.4, z), knee, 0.07), part: (): number => 0.5, own }, { g: bone(knee, new THREE.Vector3(s * 1.2, 0, z * 1.9), 0.05), part: (): number => 1, own });
    }
    pieces.push({ g: new THREE.SphereGeometry(0.2, 10, 6).scale(0.75, 0.6, 1.4).translate(s * 0.62, 0.42, 0.68), part: (): number => 0.3, own: 0 });
    pieces.push({ g: new THREE.SphereGeometry(0.055, 8, 6).translate(s * 0.16, 0.68, 0.34), part: (): number => 0.1, own: 0 });
  }
  return join(pieces);
}

/** What is left of something that came here to die. Each lies where a diver might find it. */
const GRAVES = [
  { x: 62, z: 24, way: 0.7, long: 17 }, { x: 205, z: -30, way: -0.6, long: 13 }, { x: 330, z: 40, way: 1.9, long: 19 },
  { x: 455, z: 128, way: 0.3, long: 24 }, { x: 569, z: 106, way: 2.5, long: 15 },
];
function skeletons(): THREE.Mesh {
  const pieces: Parameters<typeof join>[0] = [];
  for (const [k, { x, z, way, long }] of GRAVES.entries()) {
    const turn = new THREE.Matrix4().makeRotationY(-way);
    const lay = (g: THREE.BufferGeometry, along: number, up: number, aside: number) => {
      const p = new THREE.Vector3(along, 0, aside).applyMatrix4(turn);
      const y = groundAt(x + p.x, z + p.z);
      pieces.push({ g: g.applyMatrix4(turn).translate(x + p.x, y + up, z + p.z), part: (v) => v.y - y, own: (k * 0.3 + along * 0.07 + 10) % 1 });
    };
    const spine = long * 0.62;
    const tall = long * 0.24;
    for (let i = 0; i < 24; i++) {
      const t = i / 23;
      const r = (0.34 - t * 0.24) * (long / 17);
      lay(new THREE.IcosahedronGeometry(r, 1).scale(1.1, 1, 1.25), spine * 0.45 - t * (spine + long * 0.3), 0.2 + tall * 0.16 * Math.sin(Math.min(1, t * 1.6) * Math.PI), Math.sin(t * 5 + k) * 0.35);
    }
    for (let i = 0; i < 11; i++) for (const s of [-1, 1]) {
      // One or two have fallen.
      if ((i * 7 + k * 3 + s) % 9 === 0) continue;
      const t = i / 10;
      const high = tall * (0.62 + Math.sin(t * Math.PI) * 0.4);
      const wide = tall * (0.5 + Math.sin(t * Math.PI) * 0.22);
      const rib = new THREE.QuadraticBezierCurve3(new THREE.Vector3(0, 0.1, s * 0.2), new THREE.Vector3(-0.25, high * 0.55, s * wide * 1.75), new THREE.Vector3(-0.6 - t * 0.5, high * 1.25, s * wide * 0.5));
      lay(new THREE.TubeGeometry(rib, 12, 0.105 * (long / 17) * (1.15 - t * 0.4), 6), spine * (0.36 - t * 0.62), 0, 0);
    }
    // A long skull, and its jaws fallen open.
    const s = long / 17;
    lay(new THREE.SphereGeometry(1, 16, 10).scale(1.25 * s, 0.75 * s, 0.95 * s), spine * 0.45 + 1.5 * s, 0.45 * s, 0);
    for (const side of [-1, 1]) {
      lay(new THREE.ConeGeometry(0.34 * s, 3.4 * s, 8).rotateZ(-Math.PI / 2), spine * 0.45 + 3.6 * s, 0.35 * s, side * 0.35 * s);
      lay(new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(new THREE.Vector3(-1.8 * s, 0.1, 0), new THREE.Vector3(0, 0.15, side * 1.1 * s), new THREE.Vector3(2.4 * s, 0.1, 0)), 10, 0.15 * s, 6), spine * 0.45 + 3 * s, 0, side * 1.1 * s);
    }
  }
  const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.8 });
  const p = varying(positionLocal);
  const n = texture(noiseTexture(), vec2(p.x.add(p.z).mul(0.21), p.y.mul(0.35)));
  const old = smoothstep(0.35, 0.7, n.r).mul(smoothstep(2.2, 0, part.x.toVarying()).mul(0.5).add(0.3));
  m.colorNode = mix(color('#c9c1a6').mul(n.a.mul(0.5).add(0.6)), color('#4c5a48'), old).mul(smoothstep(0.75, 1, n.g).mul(0.5).oneMinus());
  // Small bright worms have moved in.
  const worms = smoothstep(0.22, 0.06, texture(noiseTexture(), vec2(p.x.add(p.y).mul(0.42), p.z.sub(p.y).mul(0.42))).g).mul(smoothstep(0.45, 0.6, n.b));
  m.emissiveNode = color('#ff5f7a').mul(worms).mul(smoothstep(0.35, 0.1, daylight)).mul(sin(seaTime.add(p.x)).mul(0.3).add(0.7)).mul(1.2);
  const mesh = new THREE.Mesh(join(pieces), m);
  mesh.frustumCulled = false;
  return mesh;
}

/** The mouths of the vents: where they are, and how tall. */
const MOUTHS = VOICES.filter((v) => v.kind === 'vent').flatMap((v, k) => Array.from({ length: 7 }, (_, i) => {
  const a = i * 2.4 + k;
  const out = i ? 1.2 + Math.sqrt(i) * 1.7 : 0;
  const [x, z] = [v.x + Math.cos(a) * out, v.z + Math.sin(a) * out];
  return { x, z, y: groundAt(x, z), tall: 5.6 - i * 0.55 + ((i * 5) % 3) * 0.6, lean: ((i * 3) % 5 - 2) * 0.05 };
}));
/** Black chimneys, with the fire inside showing through. */
function chimneys(): THREE.Mesh {
  const pieces = MOUTHS.map(({ x, y, z, tall, lean }, i) => {
    const wide = 0.32 + tall * 0.05;
    const line = Array.from({ length: 15 }, (_, k) => {
      const t = k / 14;
      return new THREE.Vector2(wide * (1.9 - t * 1.25) * (1 + Math.sin(k * 2.7 + i) * 0.16), t * tall - 0.6);
    });
    line.push(new THREE.Vector2(wide * 0.42, tall - 0.75), new THREE.Vector2(0.02, tall - 1.3));
    const g = new THREE.LatheGeometry(line, 12);
    const p = g.getAttribute('position');
    for (let k = 0; k < p.count; k++) p.setX(k, p.getX(k) * (1 + Math.sin(p.getY(k) * 3 + i) * 0.12) + p.getY(k) * lean);
    g.computeVertexNormals();
    return { g: g.translate(x, y, z), part: (v: THREE.Vector3) => (v.y - y) / tall, own: (i * 0.37) % 1 };
  });
  const m = new THREE.MeshStandardNodeMaterial({ roughness: 0.95, side: THREE.DoubleSide });
  const p = varying(positionLocal);
  const n = texture(noiseTexture(), vec2(p.x.add(p.z).mul(0.16), p.y.mul(0.11)));
  const up = part.x.toVarying();
  m.colorNode = mix(color('#17141a'), color('#7a5a3a'), smoothstep(0.55, 0.8, n.b).mul(0.7)).mul(n.a.mul(0.7).add(0.5));
  const crack = smoothstep(0.86, 0.99, n.g).mul(smoothstep(0.1, 0.8, up));
  const beat = sin(seaTime.mul(1.9).add(part.y.toVarying().mul(9))).mul(0.25).add(0.75);
  m.emissiveNode = color('#ff5a1c').mul(crack.mul(1.6).add(smoothstep(0.86, 1, up).mul(2.2))).mul(beat);
  const mesh = new THREE.Mesh(join(pieces), m);
  mesh.frustumCulled = false;
  return mesh;
}
/** What pours out of them: dark billows, lit from below, and sparks. */
function smoke(): THREE.InstancedMesh {
  const each = 16;
  const spots = MOUTHS.slice().flatMap((m, i) => Array.from({ length: each }, (_, k) => [m.x + (m.tall - 0.8) * m.lean, m.y + m.tall - 0.8, m.z, (k + ((i * 0.37) % 1)) / each]));
  const g = new THREE.PlaneGeometry(1, 1);
  g.setAttribute('spot', new THREE.InstancedBufferAttribute(new Float32Array(spots.flat()), 4));
  const spot = attribute<'vec4'>('spot', 'vec4');
  const age = spot.w.add(seaTime.mul(0.11)).fract();
  const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false });
  const at = spot.xyz.add(vec3(sin(age.mul(5).add(seaTime.mul(0.4)).add(spot.x)).mul(age).mul(1.3).add(age.mul(age).mul(2.5)), age.mul(11), sin(age.mul(4).add(seaTime.mul(0.3)).add(spot.z)).mul(age).mul(1.3)));
  const view = cameraViewMatrix.mul(modelWorldMatrix).mul(vec4(at, 1));
  m.vertexNode = cameraProjectionMatrix.mul(vec4(view.xyz.add(vec3(positionGeometry.xy.mul(age.mul(4.2).add(0.7)), 0)), 1));
  const far = length(view.xyz).toVarying();
  const young = age.oneMinus().toVarying();
  const uv = positionGeometry.xy.toVarying();
  const curl = texture(noiseTexture(), uv.mul(0.3).add(vec2(spot.w.toVarying().mul(7), young.mul(0.6)))).r;
  const soft = smoothstep(0.5, 0.1, length(uv)).mul(smoothstep(0.25, 0.7, curl.add(0.12)));
  m.colorNode = mix(openSea(vec3(0, 0.1, 0)).mul(0.6), mix(color('#0d0b10'), color('#ff6a26'), young.pow(7).mul(0.9)), through(far));
  m.opacityNode = soft.mul(young).mul(smoothstep(0, 0.08, age.toVarying())).mul(0.75).mul(smoothstep(1, 4, far)).mul(through(far, 0.7).g);
  const mesh = new THREE.InstancedMesh(g, m, spots.length);
  const still = new THREE.Matrix4();
  for (let i = 0; i < spots.length; i++) mesh.setMatrixAt(i, still);
  mesh.frustumCulled = false;
  mesh.renderOrder = 5;
  return mesh;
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
  const paint = mix(shallow, dark, deep(62, 98)).mul(luck.x.mul(0.5).add(0.7)).toVarying();
  material.colorNode = paint;
  // Light comes through the blades from above, and their tips glimmer where there is none.
  material.emissiveNode = paint.mul(color('#7fd9c0')).mul(daylight.mul(0.22)).mul(part.x.toVarying())
    .add(color('#5a4dff').mul(smoothstep(0.55, 1, part.x).mul(deep(72, 105)).mul(smoothstep(0.55, 0.9, part.y)).mul(0.5).toVarying()));
  return material;
}

function pipeMaterial(): THREE.Material {
  const material = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide, roughness: 0.75 });
  const lip = smoothstep(0.84, 0.99, part.x).toVarying();
  const body = mix(mix(color('#7d3b2e'), color('#b0694a'), part.y), mix(color('#3b2550'), color('#75457f'), part.y), deep(50, 85)).toVarying();
  material.colorNode = mix(body.mul(part.x.mul(0.8).add(0.3).toVarying()), color('#e0b9c9'), lip.mul(0.6));
  const beat = sin(seaTime.mul(0.8).add(luck.x.mul(40)).add(part.y.mul(3))).mul(0.3).add(0.7);
  material.emissiveNode = mix(color('#ff6fae'), color('#8d6bff'), luck.x.toVarying()).mul(lip).mul(deep(42, 75).mul(beat).mul(0.75).toVarying());
  return material;
}

function bulbMaterial(): THREE.Material {
  const material = new THREE.MeshStandardNodeMaterial({ roughness: 0.4 });
  material.positionNode = swaying(0.09);
  const head = part.x.toVarying();
  material.colorNode = mix(color('#2c2440'), color('#3f7a88'), head);
  // Cyan and violet; very deep, now and then, a colour that does not belong.
  const wrong = smoothstep(0.86, 0.88, luck.x).mul(deep(135, 160));
  const tint = mix(mix(color('#28e0e6'), color('#6f63ff'), smoothstep(0.35, 0.65, luck.x)), color('#ff5a2a'), wrong).toVarying();
  const beat = sin(seaTime.mul(luck.x.mul(0.6).add(0.5)).add(part.y.mul(5)).add(luck.x.mul(50))).mul(0.5).add(0.5);
  // Brightest in the middle, so that they look round and full of light.
  const facing = normalView.z.clamp(0, 1).pow(1.6).mul(1.15).add(0.16);
  material.emissiveNode = tint.mul(head).mul(facing).mul(beat.mul(1.3).add(0.5).mul(deep(48, 80).mul(0.85).add(0.15)).toVarying());
  return material;
}

function kelpMaterial(): THREE.Material {
  const material = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide, roughness: 0.7 });
  // The whole stem leans with the swell; its leaves flutter as well.
  material.positionNode = Fn(() => {
    const up = positionGeometry.y;
    const t = seaTime.mul(0.42).add(luck.x.mul(6.3));
    const bend = up.mul(up).mul(luck.z).mul(0.16);
    const flutter = part.x.mul(sin(seaTime.mul(1.6).add(up.mul(40)).add(part.y.mul(9)))).mul(0.12);
    return positionLocal.add(vec3(sin(t.add(up.mul(2.2))).mul(bend).add(up.mul(luck.z).mul(0.12)), flutter, sin(t.mul(0.8).add(up.mul(2.7))).mul(bend).add(flutter)));
  })();
  const high = positionGeometry.y;
  const paint = mix(color('#1f2f16'), color('#7d7a30'), high.mul(0.6).add(part.y.mul(0.4)).clamp(0, 1)).mul(luck.x.mul(0.4).add(0.75)).toVarying();
  material.colorNode = paint;
  material.emissiveNode = paint.mul(color('#8fe0b0')).mul(daylight.mul(0.4)).mul(part.x.mul(high).toVarying());
  return material;
}

function fanMaterial(): THREE.Material {
  const material = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide, roughness: 0.85, alphaTest: 0.5 });
  material.positionNode = swaying(0.05);
  const p = varying(positionGeometry).toVar();
  // Branches spread from the foot, finer and finer.
  const out = length(p.xy.sub(vec2(0, -0.05))).toVar();
  const angle = p.x.div(p.y.add(0.09).max(0.03)).atan().toVar();
  const twist = texture(noiseTexture(), p.xy.mul(0.7)).r.sub(0.5).mul(0.5);
  const vein = (n: number, w: number) => smoothstep(w, w * 0.4, sin(angle.add(twist).mul(n)).abs());
  const net = smoothstep(0.62, 0.8, texture(noiseTexture(), vec2(angle.mul(0.55), out.mul(0.5))).g);
  const lace = vein(5, 0.22).max(vein(11, 0.4).mul(smoothstep(0.25, 0.4, out))).max(net.mul(smoothstep(0.2, 0.5, out)));
  const edge = smoothstep(0.98, 0.93, out.add(sin(angle.mul(9)).mul(0.04))).mul(smoothstep(0.86, 0.8, angle.abs().mul(0.72)));
  material.opacityNode = lace.mul(edge);
  const red = mix(color('#c23a2e'), color('#e08a2c'), smoothstep(0.4, 0.6, luck.x));
  const violet = mix(color('#6a2f86'), color('#2f6a86'), smoothstep(0.4, 0.6, luck.x));
  const paint = mix(red, violet, deep(85, 135)).toVarying();
  material.colorNode = paint.mul(out.mul(0.5).add(0.6));
  // Little mouths along the edge, alight in the deep.
  const beat = sin(seaTime.mul(0.9).sub(out.mul(7)).add(luck.x.toVarying().mul(30))).mul(0.5).add(0.5);
  material.emissiveNode = mix(color('#ff8a5a'), color('#7f8bff'), deep(95, 140).toVarying()).mul(smoothstep(0.6, 0.95, out)).mul(beat.mul(0.6).add(0.15)).mul(deep(66, 110).toVarying());
  return material;
}

function clamMaterial(): THREE.Material {
  const material = new THREE.MeshStandardNodeMaterial({ side: THREE.DoubleSide, roughness: 0.6 });
  const p = varying(positionGeometry);
  const [pearl, lips] = [smoothstep(0.7, 0.9, part.x).toVarying(), smoothstep(0.3, 0.45, part.x).mul(smoothstep(0.7, 0.6, part.x)).toVarying()];
  const n = texture(noiseTexture(), p.xz.mul(0.5));
  const shell = mix(color('#5d5548'), color('#b3a88e'), n.a);
  const mantle = mix(color('#2a4fae'), color('#8a35a8'), luck.x.toVarying()).mul(sin(p.x.mul(38)).mul(0.25).add(0.75));
  material.colorNode = mix(mix(shell, mantle, lips), color('#f3ead8'), pearl);
  const breath = sin(seaTime.mul(0.7).add(luck.x.mul(40))).mul(0.35).add(0.65).toVarying();
  material.emissiveNode = color('#9ff5e4').mul(pearl.mul(2.4).mul(breath)).add(mantle.mul(lips).mul(0.8).mul(breath));
  return material;
}

function crabMaterial(): THREE.Material {
  const material = new THREE.MeshStandardNodeMaterial({ roughness: 0.6 });
  // Runs sideways, stops to think, and runs back.
  material.positionNode = Fn(() => {
    const t = seaTime.mul(0.16).add(luck.x.mul(20));
    const run = smoothstep(0.35, 0.65, t.fract().mul(2).sub(1).abs());
    const going = smoothstep(0.02, 0.1, run.mul(run.oneMinus()));
    const step = sin(seaTime.mul(17).add(part.y.mul(6.28))).mul(part.x).mul(going);
    return positionLocal.add(vec3(run.sub(0.5).mul(luck.z).mul(5), step.max(0).mul(luck.z).mul(0.22), step.mul(luck.z).mul(0.12)));
  })();
  const shell = mix(mix(color('#a8452c'), color('#6d5a3a'), smoothstep(0.4, 0.6, luck.x)), color('#cfd3cf'), deep(105, 150)).toVarying();
  const n = texture(noiseTexture(), varying(positionGeometry).xz.mul(0.4));
  material.colorNode = shell.mul(n.a.mul(0.6).add(0.6));
  const eyes = smoothstep(0.05, 0.1, part.x).mul(smoothstep(0.2, 0.12, part.x)).toVarying();
  material.emissiveNode = color('#ffe9a0').mul(eyes).mul(0.7);
  return material;
}
