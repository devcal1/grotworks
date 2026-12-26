import * as THREE from 'three/webgpu';
import { attribute, cameraPosition, cameraViewMatrix, cross, exp, float, Fn, fract, If, int, Loop, max, mix, mx_noise_float, normalize, output, positionGeometry, positionWorld, sin, smoothstep, texture, varying, vec2, vec3, vec4 } from 'three/tsl';
import { AVENUES, bent, type Building, BUILDINGS, CITY, type Kind, RINGS, RIVER, riverAt } from '../../sim/city.ts';
import { type Blast, blastLight, DAY, going, SOUND, spotAt } from './blasts.ts';
import { hazed, shade, time } from './heights.ts';
import { noiseTexture } from './noise.ts';

type Scalar = THREE.Node<'float'>;
type Vec = THREE.Node<'vec3'>;
type P = [number, number, number, number?];

const [WALL, ROOF, STONE, LEAF, GOLD] = [0, 1, 2, 3, 4];

/**
 * Builds one kind of building out of pieces, each of which can be blown off by itself. Places are given as shares of
 * its width, its height to the eaves and its depth. A fourth number is height above that, as a share of its depth, so
 * that roofs keep their slope however tall the walls are.
 */
class Pieces {
  private readonly at: number[] = [];
  private readonly rise: number[] = [];
  private readonly normals: number[] = [];
  private readonly looks: number[] = [];
  private readonly pivots: number[] = [];
  private pending: number[] = [];

  face(what: number, ...corners: P[]): this {
    const [a, b, c] = corners as [P, P, P];
    const v = (p: P) => new THREE.Vector3(p[0], p[1] + (p[3] ?? 0), p[2]);
    // Heights only matter to the slope where there is a roof, and there they are in shares of the depth.
    const n = v(b).sub(v(a)).cross(v(corners.length > 3 ? corners[3]! : c).sub(v(a))).normalize();
    for (let i = 1; i + 1 < corners.length; i++) for (const p of [corners[0]!, corners[i]!, corners[i + 1]!]) {
      this.pending.push(this.at.length / 3);
      this.at.push(p[0], p[1], p[2]);
      this.rise.push(p[3] ?? 0);
      this.normals.push(n.x, n.y, n.z);
      this.looks.push(what);
    }
    return this;
  }
  /** Everything since the last of these is one piece. */
  piece(): this {
    let [x, y, z, r, luck] = [0, 0, 0, 0, Math.random()];
    for (const i of this.pending) {
      x += this.at[i * 3]!; y += this.at[i * 3 + 1]!; z += this.at[i * 3 + 2]!; r += this.rise[i]!;
    }
    const n = this.pending.length;
    luck = ((this.at.length * 0.61803) % 1);
    for (let i = 0; i < n; i++) this.pivots.push(x / n, y / n + 0, z / n, r / n, luck);
    this.pending = [];
    return this;
  }
  box(what: number, x0: number, x1: number, y0: P | number, y1: P | number, z0: number, z1: number, top = what): this {
    const h = (y: P | number): [number, number] => (typeof y === 'number' ? [y, 0] : [y[1], y[3] ?? 0]);
    const [[l, lr], [u, ur]] = [h(y0), h(y1)];
    const p = (x: number, up: boolean, z: number): P => [x, up ? u : l, z, up ? ur : lr];
    this.face(what, p(x0, false, z1), p(x1, false, z1), p(x1, true, z1), p(x0, true, z1));
    this.face(what, p(x1, false, z0), p(x0, false, z0), p(x0, true, z0), p(x1, true, z0));
    this.face(what, p(x1, false, z1), p(x1, false, z0), p(x1, true, z0), p(x1, true, z1));
    this.face(what, p(x0, false, z0), p(x0, false, z1), p(x0, true, z1), p(x0, true, z0));
    this.face(top, p(x0, true, z1), p(x1, true, z1), p(x1, true, z0), p(x0, true, z0));
    return this.piece();
  }
  /** Walls, in so many pieces each way. */
  walls(x: number, y: number, z: number, x0 = -0.5, x1 = 0.5, z0 = -0.5, z1 = 0.5, high = 1): this {
    for (let i = 0; i < x; i++) for (let j = 0; j < y; j++) for (let k = 0; k < z; k++) {
      this.box(WALL, x0 + ((x1 - x0) * i) / x, x0 + ((x1 - x0) * (i + 1)) / x, (high * j) / y, (high * (j + 1)) / y, z0 + ((z1 - z0) * k) / z, z0 + ((z1 - z0) * (k + 1)) / z);
    }
    return this;
  }
  /** A roof with a ridge along it, in so many lengths. */
  gable(parts: number, tall: number, x0 = -0.52, x1 = 0.52, z = 0.56, y = 1): this {
    for (let i = 0; i < parts; i++) {
      const [a, b] = [x0 + ((x1 - x0) * i) / parts, x0 + ((x1 - x0) * (i + 1)) / parts];
      this.face(ROOF, [a, y, z, -0.04], [b, y, z, -0.04], [b, y, 0, tall], [a, y, 0, tall]);
      this.face(ROOF, [b, y, -z, -0.04], [a, y, -z, -0.04], [a, y, 0, tall], [b, y, 0, tall]);
      if (i === 0) this.face(WALL, [a, y, -z, -0.04], [a, y, z, -0.04], [a, y, 0, tall]);
      if (i === parts - 1) this.face(WALL, [b, y, z, -0.04], [b, y, -z, -0.04], [b, y, 0, tall]);
      this.piece();
    }
    return this;
  }
  /** Round things: rings of (radius, height, rise). */
  round(what: number, sides: number, rings: [number, number, number][], pieces = 1, x = 0, z = 0, squash = 1): this {
    const p = (i: number, [r, y, up]: [number, number, number]): P => {
      const a = (i / sides) * Math.PI * 2;
      return [x + Math.cos(a) * r * squash, y, z - Math.sin(a) * r, up];
    };
    for (let k = 0; k + 1 < rings.length; k++) {
      for (let i = 0; i < sides; i++) {
        const [lo, hi] = [rings[k]!, rings[k + 1]!];
        if (hi[0] < 1e-4) this.face(what, p(i, lo), p(i + 1, lo), p(i, hi));
        else this.face(what, p(i, lo), p(i + 1, lo), p(i + 1, hi), p(i, hi));
        if ((i + 1) % Math.ceil(sides / pieces) === 0) this.piece();
      }
      if (this.pending.length) this.piece();
    }
    return this;
  }
  geometry(all: Building[]): THREE.InstancedBufferGeometry {
    const g = new THREE.InstancedBufferGeometry();
    const put = (name: string, from: number[], n: number) => g.setAttribute(name, new THREE.Float32BufferAttribute(from, n));
    put('position', this.at, 3);
    put('normal', this.normals, 3);
    const count = this.rise.length;
    const [pivot, more] = [new Float32Array(count * 4), new Float32Array(count * 3)];
    for (let i = 0; i < count; i++) {
      for (let k = 0; k < 4; k++) pivot[i * 4 + k] = this.pivots[i * 5 + k]!;
      more.set([this.rise[i]!, this.looks[i]!, this.pivots[i * 5 + 4]!], i * 3);
    }
    g.setAttribute('pivot', new THREE.BufferAttribute(pivot, 4));
    g.setAttribute('more', new THREE.BufferAttribute(more, 3));
    g.setAttribute('stand', new THREE.InstancedBufferAttribute(new Float32Array(all.flatMap((b) => [b.x, b.z, b.turn, b.luck])), 4));
    g.setAttribute('sizes', new THREE.InstancedBufferAttribute(new Float32Array(all.flatMap((b) => [b.wide, b.high, b.deep || b.wide])), 3));
    g.setAttribute('hit', new THREE.InstancedBufferAttribute(new Float32Array(all.flatMap(() => [1e6, 0, 0, 0])), 4).setUsage(THREE.DynamicDrawUsage));
    g.instanceCount = all.length;
    return g;
  }
}

const eaves = (up: number): P => [0, 1, 0, up];
const MODELS: Record<Kind, (p: Pieces) => Pieces> = {
  house: (p) => p.walls(2, 2, 2).gable(3, 0.52)
    .box(STONE, -0.36, -0.27, eaves(0.2), eaves(0.72), 0.06, 0.2).box(STONE, 0.28, 0.36, eaves(0.2), eaves(0.68), -0.2, -0.06)
    .box(WALL, -0.12, 0.08, eaves(0.02), eaves(0.3), 0.3, 0.46, ROOF).box(WALL, -0.3, -0.14, eaves(0.02), eaves(0.28), -0.46, -0.3, ROOF),
  terrace: (p) => {
    p.walls(2, 2, 2);
    // A steep skirt of slates, and a nearly flat top.
    for (const s of [-1, 1]) {
      const [a, b] = s < 0 ? [-0.53, 0] : [0, 0.53];
      const [c, d] = s < 0 ? [-0.38, 0] : [0, 0.38];
      p.face(ROOF, [a, 1, 0.54, 0], [b, 1, 0.54, 0], [d, 1, 0.33, 0.32], [c, 1, 0.33, 0.32]);
      p.face(ROOF, [b, 1, -0.54, 0], [a, 1, -0.54, 0], [c, 1, -0.33, 0.32], [d, 1, -0.33, 0.32]);
      p.face(ROOF, [c, 1, 0.33, 0.32], [d, 1, 0.33, 0.32], [d, 1, 0, 0.44], [c, 1, 0, 0.44]);
      p.face(ROOF, [d, 1, -0.33, 0.32], [c, 1, -0.33, 0.32], [c, 1, 0, 0.44], [d, 1, 0, 0.44]);
      if (s < 0) p.face(ROOF, [a, 1, -0.54, 0], [a, 1, 0.54, 0], [c, 1, 0.33, 0.32], [c, 1, -0.33, 0.32]);
      else p.face(ROOF, [b, 1, 0.54, 0], [b, 1, -0.54, 0], [d, 1, -0.33, 0.32], [d, 1, 0.33, 0.32]);
      p.piece();
    }
    return p.box(STONE, -0.46, -0.38, eaves(0.1), eaves(0.62), -0.16, 0.16).box(STONE, 0.38, 0.46, eaves(0.1), eaves(0.6), -0.16, 0.16)
      .box(WALL, -0.24, -0.1, eaves(0.02), eaves(0.27), 0.34, 0.5, ROOF).box(WALL, 0.1, 0.24, eaves(0.02), eaves(0.27), 0.34, 0.5, ROOF);
  },
  hall: (p) => {
    p.walls(4, 2, 2, -0.5, 0.5, -0.4, 0.4).gable(4, 0.24, -0.52, 0.52, 0.44);
    p.box(STONE, -0.17, 0.17, 0, eaves(0.1), 0.36, 0.52).round(STONE, 12, [[0.24, 1, 0.1], [0.24, 1, 0.42]], 4, 0, 0, 0.6);
    p.round(ROOF, 12, [[0.27, 1, 0.42], [0.25, 1, 0.56], [0.17, 1, 0.7], [0.06, 1, 0.78], [0, 1, 0.79]], 3, 0, 0, 0.6);
    p.round(GOLD, 6, [[0.045, 1, 0.77], [0.035, 1, 0.92], [0, 1, 1.12]], 1, 0, 0, 0.6);
    for (const x of [-0.46, 0.46]) for (const z of [-0.37, 0.37]) p.round(STONE, 8, [[0.09, 0, 0], [0.09, 1, 0.12]], 2, x, z, 0.6).round(ROOF, 8, [[0.11, 1, 0.12], [0, 1, 0.42]], 1, x, z, 0.6);
    return p;
  },
  tower: (p) => p.round(WALL, 8, [[0.46, 0, 0], [0.44, 0.35, 0], [0.42, 0.7, 0], [0.42, 1, 0]], 2).round(STONE, 8, [[0.42, 0.97, 0], [0.55, 1, 0.02], [0.55, 1, 0.22]], 2)
    .round(ROOF, 8, [[0.6, 1, 0.18], [0.3, 1, 0.75], [0.1, 1, 1.35], [0, 1, 1.7]], 2).round(GOLD, 6, [[0.05, 1, 1.6], [0.09, 1, 1.75], [0, 1, 2]], 1),
  spire: (p) => {
    p.walls(2, 2, 4, -0.36, 0.36, -0.5, 0.3, 0.8);
    // Its ridge runs back from the tower, so it is made of slopes to either side.
    for (let i = 0; i < 4; i++) {
      const [a, b] = [-0.52 + i * 0.21, -0.31 + i * 0.21];
      p.face(ROOF, [0.4, 0.8, b, 0], [0.4, 0.8, a, 0], [0, 0.8, a, 0.34], [0, 0.8, b, 0.34]);
      p.face(ROOF, [-0.4, 0.8, a, 0], [-0.4, 0.8, b, 0], [0, 0.8, b, 0.34], [0, 0.8, a, 0.34]);
      if (i === 0) p.face(WALL, [0.4, 0.8, a, 0], [-0.4, 0.8, a, 0], [0, 0.8, a, 0.34]);
      p.piece();
    }
    p.walls(2, 3, 2, -0.23, 0.23, 0.26, 0.5, 1.55);
    p.round(ROOF, 8, [[0.17, 1.55, 0], [0.09, 1.55, 0.5], [0, 1.55, 1.15]], 2, 0, 0.38, 1.5).round(GOLD, 6, [[0.025, 1.55, 1.1], [0.02, 1.55, 1.2], [0, 1.55, 1.32]], 1, 0, 0.38, 1.5);
    for (const x of [-0.24, 0.24]) for (const z of [0.27, 0.49]) p.round(STONE, 4, [[0.035, 1.3, 0], [0.03, 1.55, 0.06], [0, 1.55, 0.26]], 1, x, z, 1.5);
    for (const x of [-0.42, 0.42]) for (const z of [-0.45, -0.22, 0.01, 0.2]) p.box(STONE, x - 0.05, x + 0.05, 0, 0.72, z - 0.02, z + 0.02);
    return p;
  },
  rampart: (p) => {
    p.box(STONE, -0.5, 0, 0, 1, -0.5, 0.5).box(STONE, 0, 0.5, 0, 1, -0.5, 0.5);
    for (let i = 0; i < 6; i++) p.box(STONE, -0.48 + i / 6, -0.39 + i / 6, 1, eaves(0.28), -0.5, -0.32);
    return p;
  },
  turret: (p) => p.round(STONE, 10, [[0.5, 0, 0], [0.46, 0.5, 0], [0.45, 1, 0]], 2).round(STONE, 10, [[0.45, 0.94, 0], [0.55, 1, 0], [0.55, 1, 0.16], [0, 1, 0.16]], 2)
    .round(ROOF, 10, [[0.46, 1, 0.16], [0.2, 1, 0.6], [0, 1, 0.95]], 2),
  tree: (p) => p.round(LEAF, 7, [[0.2, 0.12, 0], [0.5, 0.4, 0], [0.42, 0.74, 0], [0.18, 0.96, 0], [0, 1, 0]], 1),
};

const ROOFS = ['#3d6f78', '#a9452f', '#b7582f', '#5b4a72', '#8c3a34', '#2f5660', '#c0713a', '#74433f'];
const WALLS = ['#e0c79c', '#d8a987', '#cfc4b0', '#c9966f', '#e6d6b4', '#a9aab0'];
const pick = (list: string[], luck: Scalar): Vec => {
  const at = luck.mul(list.length);
  const tone = (c: string) => { const { r, g, b } = new THREE.Color(c); return vec3(r, g, b); };
  return list.slice(1).reduce<Vec>((so, c, i) => at.lessThan(i + 1).select(so, tone(c)) as unknown as Vec, tone(list[0]!));
};

/** Half the width of the ground that is drawn as a map. */
const HALF = 1330;

/** The streets, river and squares from above, and where the street lamps shine. */
function drawMap(): { ground: THREE.CanvasTexture; lamps: THREE.CanvasTexture } {
  const sheet = (n: number) => {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = n;
    const c = canvas.getContext('2d')!;
    c.scale(n / (HALF * 2), n / (HALF * 2));
    c.translate(HALF, HALF);
    return { canvas, c };
  };
  const [{ canvas, c }, { canvas: dark, c: l }] = [sheet(4096), sheet(2048)];
  const path = (on: CanvasRenderingContext2D, points: { x: number; z: number }[], shut = false) => {
    on.beginPath();
    for (const [i, p] of points.entries()) i ? on.lineTo(p.x, p.z) : on.moveTo(p.x, p.z);
    if (shut) on.closePath();
  };
  const round = (r: number, from = 0, to = Math.PI * 2, steps = 240) => Array.from({ length: steps + 1 }, (_, i) => bent(r, from + ((to - from) * i) / steps));
  c.fillStyle = '#6c7a45';
  c.fillRect(-HALF, -HALF, HALF * 2, HALF * 2);
  // Cobbles everywhere inside the walls, then a garden in the middle of each block.
  path(c, round(CITY.wall), true);
  c.fillStyle = '#93826f';
  c.fill();
  const greens = ['#5b6f3b', '#66753f', '#546a42', '#7a7746', '#6d6046'];
  let n = 0;
  for (const { from, to, blocks, off } of RINGS) for (let b = 0; b < blocks; b++) {
    const each = (Math.PI * 2) / blocks;
    const middle = (b + 0.5 + off) * each;
    const half = CITY.street / 2;
    const side = (r: number, a0: number, a1: number) => round(r, a0, a1, 8);
    const [a, z] = [middle - each / 2 + half / from, middle + each / 2 - half / from];
    path(c, [...side(from + half, a, z), ...side(to - half, z, a)], true);
    c.fillStyle = '#7d6c59';
    c.fill();
    const inner = 14 / from;
    path(c, [...side(from + half + 13, a + inner, z - inner), ...side(to - half - 13, z - inner, a + inner)], true);
    c.fillStyle = greens[n++ % greens.length]!;
    c.fill();
  }
  c.lineCap = 'round';
  for (let i = 0; i < AVENUES; i++) {
    const a = (i / AVENUES) * Math.PI * 2;
    const line = Array.from({ length: 60 }, (_, k) => bent(CITY.square - 20 + (k / 59) * (CITY.wall - CITY.square + 150), a));
    path(c, line);
    c.strokeStyle = '#a7937a';
    c.lineWidth = CITY.avenue;
    c.stroke();
    c.strokeStyle = '#c0ac8c';
    c.lineWidth = 9;
    c.stroke();
  }
  path(c, round(CITY.square), true);
  c.fillStyle = '#c2ad8b';
  c.fill();
  for (const r of [104, 88]) {
    path(c, round(r), true);
    c.strokeStyle = '#8f7a63';
    c.lineWidth = 3;
    c.stroke();
  }
  const bank = Array.from({ length: 140 }, (_, i) => ({ x: -HALF + (i / 139) * HALF * 2, z: riverAt(-HALF + (i / 139) * HALF * 2) }));
  path(c, bank);
  for (const [w, colour] of [[CITY.river + 16, '#a59479'], [CITY.river, '#28485a'], [CITY.river * 0.66, '#1f3e52']] as const) {
    c.lineWidth = w;
    c.strokeStyle = colour;
    c.lineCap = 'butt';
    c.stroke();
  }
  // The avenues go over the river.
  const bridges: { x: number; z: number; way: number }[] = [];
  for (let i = 0; i < AVENUES; i++) for (let r = CITY.square; r < CITY.wall + 90; r += 4) {
    const [p, q] = [bent(r, (i / AVENUES) * Math.PI * 2), bent(r + 4, (i / AVENUES) * Math.PI * 2)];
    if (Math.sign(p.z - riverAt(p.x)) === Math.sign(q.z - riverAt(q.x))) continue;
    bridges.push({ ...p, way: Math.atan2(q.z - p.z, q.x - p.x) });
  }
  for (const b of bridges) for (const [w, colour] of [[24, '#5d4c40'], [18, '#c4b08e']] as const) {
    path(c, [-1, 1].map((s) => ({ x: b.x + Math.cos(b.way) * 60 * s, z: b.z + Math.sin(b.way) * 60 * s })));
    c.lineWidth = w;
    c.strokeStyle = colour;
    c.stroke();
  }
  l.fillStyle = '#000';
  l.fillRect(-HALF, -HALF, HALF * 2, HALF * 2);
  l.globalCompositeOperation = 'lighter';
  const lamp = (x: number, z: number, r = 11) => {
    const g = l.createRadialGradient(x, z, 0, x, z, r);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.16, 'rgba(190,190,190,0.75)');
    g.addColorStop(0.45, 'rgba(90,90,90,0.4)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    l.fillStyle = g;
    l.fillRect(x - r, z - r, r * 2, r * 2);
  };
  const dry = (p: { x: number; z: number }) => Math.abs(p.z - riverAt(p.x)) > CITY.river * 0.7;
  for (const { to } of RINGS) for (let a = 0; a < Math.PI * 2; a += 47 / to) {
    const p = bent(to, a);
    if (dry(p)) lamp(p.x, p.z);
  }
  for (let i = 0; i < AVENUES; i++) for (let r = CITY.square; r < CITY.wall; r += 34) for (const s of [-1, 1]) {
    const p = bent(r, (i / AVENUES) * Math.PI * 2 + (s * 10) / r);
    lamp(p.x, p.z, 13);
  }
  for (let a = 0; a < 40; a++) { const p = bent(108, (a / 40) * Math.PI * 2); lamp(p.x, p.z, 13); }
  const made = (from: HTMLCanvasElement, colour: boolean) => {
    const t = new THREE.CanvasTexture(from);
    if (colour) t.colorSpace = THREE.SRGBColorSpace;
    t.flipY = false;
    t.anisotropy = 8;
    return t;
  };
  return { ground: made(canvas, true), lamps: made(dark, false) };
}

/** Metres from a plain bomb within which nothing is left standing. */
const FLATTENS = 150;
const SCARS = 48;

/** Grand Pompington. */
export class Cityscape {
  readonly group = new THREE.Group();
  private readonly kinds: { all: Building[]; hit: THREE.InstancedBufferAttribute }[] = [];
  private readonly scars = new THREE.InstancedBufferAttribute(new Float32Array(SCARS * 4), 4).setUsage(THREE.DynamicDrawUsage);
  private struck = 0;

  constructor() {
    const material = this.stuff();
    for (const kind of Object.keys(MODELS) as Kind[]) {
      const all = BUILDINGS.filter((b) => b.kind === kind);
      const g = MODELS[kind](new Pieces()).geometry(all);
      const mesh = new THREE.Mesh(g, material);
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      this.kinds.push({ all, hit: g.getAttribute('hit') as THREE.InstancedBufferAttribute });
      this.group.add(mesh);
    }
    this.group.add(this.ground(), this.burns());
  }

  /** Knocks down whatever a bomb would. The pieces are flung by the shader, from here on. */
  hit(b: Blast): void {
    const reach = FLATTENS * Math.cbrt(b.big);
    for (const { all, hit } of this.kinds) {
      let some = false;
      for (const [i, t] of all.entries()) {
        const [dx, dz] = [t.x - b.x, t.z - b.z];
        const far = Math.hypot(dx, dz);
        if (far > reach * 2.4 || hit.getX(i) < 1e5) continue;
        const power = 1 - far / reach + (t.luck - 0.5) * 0.25;
        // Further out it only blows the lamps out, and lifts a few tiles.
        hit.setXYZW(i, b.at + far / SOUND, dx / Math.max(far, 1), dz / Math.max(far, 1), Math.max(power, -1));
        some = true;
      }
      if (some) hit.needsUpdate = true;
    }
    this.scars.setXYZW(this.struck++ % SCARS, b.x, b.z, b.at, reach * 1.55);
    this.scars.needsUpdate = true;
  }
  /** As it was before the war. */
  mend(): void {
    for (const { all, hit } of this.kinds) {
      for (let i = 0; i < all.length; i++) hit.setXYZW(i, 1e6, 0, 0, 0);
      hit.needsUpdate = true;
    }
    this.scars.array.fill(0);
    this.scars.needsUpdate = true;
    this.struck = 0;
  }

  /** What every building is made of. */
  private stuff(): THREE.MeshLambertNodeMaterial {
    const material = new THREE.MeshLambertNodeMaterial({ side: THREE.DoubleSide });
    const pivot = attribute<'vec4'>('pivot', 'vec4');
    const more = attribute<'vec3'>('more', 'vec3');
    const stand = attribute<'vec4'>('stand', 'vec4');
    const sizes = attribute<'vec3'>('sizes', 'vec3');
    const hit = attribute<'vec4'>('hit', 'vec4');
    const seed = fract(more.z.mul(7.31).add(stand.w.mul(13.7)));
    const other = fract(seed.mul(17.17));
    const third = fract(seed.mul(41.41));
    const [cos, sine] = [stand.z.cos(), stand.z.sin()];
    const turn = (v: Vec): Vec => vec3(v.x.mul(cos).add(v.z.mul(sine)), v.y, v.z.mul(cos).sub(v.x.mul(sine)));
    const full = (p: Vec, rise: Scalar): Vec => vec3(p.x.mul(sizes.x), p.y.mul(sizes.y).add(rise.mul(sizes.z)), p.z.mul(sizes.z));

    const local = full(positionGeometry, more.x);
    const middle = full(pivot.xyz, pivot.w);
    // Seconds since this piece was let go: those nearer the ground hold on longer.
    const since = time.sub(hit.x).sub(hit.w.oneMinus().max(0).mul(seed).mul(1.3)).toVar();
    // Beyond where houses fall, only the odd bit of roof goes.
    const loose = hit.w.greaterThan(0).or(more.y.greaterThan(0.5).and(more.y.lessThan(1.5)).and(seed.lessThan(hit.w.add(0.9).mul(0.3))));
    const flying = loose.and(since.greaterThan(0));
    const power = hit.w.clamp(0, 1);
    const up = power.mul(power).mul(other.mul(62).add(12)).add(third.mul(6)).mul(middle.y.div(sizes.y).mul(0.6).add(0.5));
    const out = power.mul(seed.mul(46).add(10)).add(4);
    const fall = 11;
    const lands = up.add(up.mul(up).add(middle.y.max(0.1).mul(2 * fall)).sqrt()).div(fall);
    const t = since.min(lands);
    const spin = normalize(vec3(seed.sub(0.5), other.sub(0.5), third.sub(0.5)));
    const angle = t.mul(third.mul(5).add(1.5));
    const tumble = (v: Vec): Vec => v.mul(angle.cos()).add(cross(spin, v).mul(angle.sin())).add(spin.mul(spin.dot(v)).mul(angle.cos().oneMinus()));
    const spread = vec3(hit.y, 0, hit.z).add(vec3(other.sub(0.5), 0, third.sub(0.5)).mul(0.9));
    const flown = vec3(0, middle.y.add(up.mul(t)).sub(t.mul(t).mul(fall / 2)).max(0.2), 0).add(spread.mul(out).mul(t));
    const placed = Fn(() => {
      const at = turn(local).toVar();
      If(flying, () => { at.assign(tumble(turn(local.sub(middle))).mul(0.85).add(turn(vec3(middle.x, 0, middle.z))).add(flown)); });
      return at.add(vec3(stand.x, 0, stand.y));
    })() as Vec;
    material.positionNode = placed;
    const facing = turn(normalize(attribute<'vec3'>('normal', 'vec3').div(vec3(sizes.x, sizes.z, sizes.z))));
    const normal = varying(flying.select(tumble(facing), facing)) as Vec;
    material.normalNode = normalize(cameraViewMatrix.mul(vec4(normalize(normal), 0)).xyz);

    const what = varying(more.y) as Scalar;
    const luck = varying(stand.w) as Scalar;
    const place = varying(local) as Vec;
    const flat = varying(attribute<'vec3'>('normal', 'vec3')) as Vec;
    const down = varying(flying.select(float(1), float(0))) as Scalar;
    const lampsOut = varying(time.greaterThan(hit.x).select(float(1), float(0))) as Scalar;
    const black = varying(flying.select(power.mul(0.6).add(0.25), float(0)).add(lampsOut.mul(hit.w.add(1).clamp(0, 1)).mul(0.35)).clamp(0, 0.92)) as Scalar;
    const burning = varying(flying.select(exp(since.div(seed.mul(9).add(2)).negate()).mul(power.add(0.15)).mul(smoothstep(0.45, 0.95, other)), float(0))) as Scalar;
    const wall = pick(WALLS, fract(luck.mul(5.3)));
    const roof = pick(ROOFS, luck);
    const strokes = texture(noiseTexture(), vec2(place.x.add(place.z.mul(0.7)), place.y.add(place.z)).mul(0.055).add(luck));
    const is = (n: number): THREE.Node<'bool'> => what.sub(n).abs().lessThan(0.5);
    const along = flat.x.abs().greaterThan(0.6).select(place.z, place.x);
    const cell = vec2(along.div(2.9).add(luck.mul(9)), place.y.div(3.2));
    const inside = fract(cell).sub(0.5).abs();
    const pane = is(WALL).select(smoothstep(0.24, 0.19, inside.x).mul(smoothstep(0.32, 0.27, inside.y)).mul(smoothstep(0.5, 0.2, flat.y.abs())), float(0)).mul(down.oneMinus());
    const home = fract(sin(cell.floor().dot(vec2(12.99, 78.23)).add(luck.mul(91))).mul(43758.5));
    // Tiles in rows down a roof.
    const rows = fract(place.y.mul(1.4)).mul(0.16).add(0.92);
    const paint = is(ROOF).select(roof.mul(rows), is(WALL).select(wall, is(LEAF).select(mix(vec3(0.1, 0.17, 0.05), vec3(0.33, 0.24, 0.06), fract(luck.mul(3.3)).pow(3)), is(GOLD).select(vec3(1, 0.62, 0.16), vec3(0.42, 0.37, 0.32)))));
    const shaded = mix(paint.mul(strokes.a.mul(0.7).add(0.62)), vec3(0.05, 0.06, 0.09), pane.mul(0.85));
    const coal = mix(shaded, vec3(0.03, 0.024, 0.022), black);
    material.colorNode = coal.mul(shade(positionWorld));
    const glass = vec3(1, 0.55, 0.17).mul(pane).mul(smoothstep(0.42, 0.5, home)).mul(lampsOut.oneMinus()).mul(2.6);
    const ember = vec3(1, 0.27, 0.04).mul(burning).mul(strokes.g.mul(0.8).add(0.5)).mul(5);
    material.emissiveNode = glass.add(ember).add(coal.mul(blastLight(positionWorld, normalize(normal))));
    material.outputNode = through();
    return material;
  }

  private ground(): THREE.Mesh {
    const { ground, lamps } = drawMap();
    const material = new THREE.MeshLambertNodeMaterial();
    const p = positionWorld;
    const at = p.xz.div(HALF * 2).add(0.5);
    const inside = smoothstep(HALF, HALF - 90, max(p.x.abs(), p.z.abs()));
    const map = texture(ground, at).rgb;
    const grain = texture(noiseTexture(), p.xz.div(23));
    const broad = texture(noiseTexture(), p.xz.div(310));
    // Fields beyond the walls, in patches, with hedges between them.
    const cells = texture(noiseTexture(), p.xz.div(vec2(3300, 2600)));
    const crop = texture(noiseTexture(), p.xz.div(3900).add(0.3)).r;
    const wide = texture(noiseTexture(), p.xz.div(17000)).r;
    const field = mix(mix(vec3(0.24, 0.3, 0.09), vec3(0.58, 0.44, 0.15), smoothstep(0.35, 0.65, crop)), vec3(0.09, 0.15, 0.055), smoothstep(0.62, 0.86, cells.g).mul(0.8).max(smoothstep(0.52, 0.66, wide)));
    const paint = mix(field, map, inside).mul(grain.b.mul(0.35).add(broad.r.mul(0.3)).add(0.62));
    // The river, by the same sum as in city.ts, for it runs off the map.
    const x = p.x;
    const mid = (at: Scalar): Scalar => RIVER.bends.reduce<Scalar>((z, { wide, long, off }) => z.add(at.div(long).add(off).sin().mul(wide)), float(RIVER.past));
    const slope = mid(x.add(5)).sub(mid(x.sub(5))).div(10);
    const bridge = smoothstep(0.02, 0.0, map.b.sub(map.r)).mul(inside);
    const water = smoothstep(CITY.river / 2 + 1, CITY.river / 2 - 1, p.z.sub(mid(x)).abs().div(slope.mul(slope).add(1).sqrt())).mul(bridge.oneMinus());
    material.colorNode = mix(paint, vec3(0.03, 0.06, 0.09), water).mul(shade(p));
    // Dust and tiles race out along the ground with the bang.
    const swept = Fn(() => {
      const total = float(0).toVar();
      Loop({ start: int(0), end: going, type: 'int', condition: '<' }, ({ i }) => {
        const s = spotAt(i);
        const off = p.xz.sub(s.xy).length().sub(s.z.mul(SOUND).add(20)).toVar();
        total.addAssign(smoothstep(8, 0, off).mul(exp(off.min(0).div(70))).mul(smoothstep(2.6, 0.3, s.z)).mul(s.z.greaterThan(0).select(float(1), float(0))));
      });
      return total;
    })() as Scalar;
    const lit = texture(lamps, at).r.mul(inside);
    const gleam = vec3(0.3, 0.27, 0.34).mul(water).mul(broad.r.mul(0.8).add(0.35));
    material.emissiveNode = vec3(1, 0.56, 0.2).mul(lit.mul(lit).mul(1.9)).add(gleam).add(paint.mul(blastLight(p, vec3(0, 1, 0)))).add(vec3(0.95, 0.75, 0.55).mul(swept).mul(0.75));
    material.outputNode = through();
    const g = new THREE.PlaneGeometry(60000, 60000, 60, 60).rotateX(-Math.PI / 2);
    const mesh = new THREE.Mesh(g, material);
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    return mesh;
  }

  /** The burnt ground where bombs have been, which goes on glowing for a while. */
  private burns(): THREE.Mesh {
    const g = new THREE.InstancedBufferGeometry();
    const quad = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
    g.setIndex(quad.index);
    g.setAttribute('position', quad.getAttribute('position'));
    g.setAttribute('normal', quad.getAttribute('normal'));
    g.setAttribute('scar', this.scars);
    g.instanceCount = SCARS;
    const material = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -40, fog: false });
    const scar = attribute<'vec4'>('scar', 'vec4');
    material.positionNode = positionGeometry.mul(vec3(scar.w, 1, scar.w)).add(vec3(scar.x, 0.25, scar.y));
    const q = varying(positionGeometry.xz) as THREE.Node<'vec2'>;
    const age = varying(time.sub(scar.z)) as Scalar;
    const p = positionWorld;
    const torn = texture(noiseTexture(), p.xz.div(95));
    const fine = texture(noiseTexture(), p.xz.div(31));
    // Long tongues of soot, thrown out from the middle.
    const rays = texture(noiseTexture(), vec2(q.y.atan(q.x).div(Math.PI * 2).mul(3), scar.x.div(97))).b;
    const r = q.length().add(torn.r.sub(0.5).mul(0.35)).add(rays.sub(0.5).mul(0.5));
    const burnt = smoothstep(0.95, 0.42, r).mul(smoothstep(0, 0.4, age));
    const flicker = mx_noise_float(vec3(p.x.div(14), p.z.div(14), time.mul(1.7))).mul(0.5).add(0.6);
    const embers = smoothstep(0.62, 0.05, r).mul(smoothstep(0.42, 0.72, fine.g.mul(0.5).add(torn.b.mul(0.5)))).mul(flicker).mul(exp(age.div(-26))).mul(5);
    const soot = vec3(0.026, 0.021, 0.02).mul(fine.b.add(0.4)).mul(blastLight(p, vec3(0, 1, 0)).add(1));
    const way = normalize(p.sub(cameraPosition));
    material.colorNode = hazed(soot.add(vec3(1, 0.28, 0.045).mul(embers)), way, p.sub(cameraPosition).length());
    material.opacityNode = burnt.mul(0.94);
    const mesh = new THREE.Mesh(g, material);
    mesh.frustumCulled = false;
    return mesh;
  }
}
/** What is seen of something through all the air in between. */
export function through(): THREE.Node<'vec4'> {
  const to = positionWorld.sub(cameraPosition);
  return vec4(hazed(output.rgb, normalize(to), to.length()), 1);
}

/** The sun over the city, whose shadows have to be drawn again only while something is falling. */
export function citySun(): THREE.DirectionalLight {
  const sun = new THREE.DirectionalLight('#ffc48a', 7);
  sun.position.copy(DAY).multiplyScalar(3000);
  sun.castShadow = true;
  Object.assign(sun.shadow.camera, { left: -1350, right: 1350, top: 760, bottom: -760, near: 1000, far: 5000 });
  sun.shadow.mapSize.set(6144, 4096);
  sun.shadow.normalBias = 0.7;
  sun.shadow.bias = -0.0004;
  sun.shadow.autoUpdate = false;
  sun.shadow.needsUpdate = true;
  return sun;
}
