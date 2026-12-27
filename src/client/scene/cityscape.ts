import * as THREE from 'three/webgpu';
import { attribute, cameraPosition, cameraViewMatrix, cross, exp, float, Fn, fract, If, int, Loop, max, mix, modelWorldMatrix, mx_noise_float, normalize, output, positionGeometry, positionWorld, sin, smoothstep, texture, varying, vec2, vec3, vec4 } from 'three/tsl';
import { AVENUES, bent, BUILDINGS, CITY, LANDMARKS, RINGS, RIVER, riverAt } from '../../sim/city.ts';
import { type Score } from '../score.ts';
import { type Blast, blastLight, DAY, going, SOUND, spotAt } from './blasts.ts';
import { Barges, buildHills, buildRoads, countryside, Crowd, fields, type Look, type Stands } from './country.ts';
import { hazed, shade, time } from './heights.ts';
import { noiseTexture } from './noise.ts';

type Scalar = THREE.Node<'float'>;
type Vec = THREE.Node<'vec3'>;
type P = [number, number, number, number?];

const [WALL, ROOF, STONE, LEAF, GOLD, DIAL] = [0, 1, 2, 3, 4, 5];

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
  geometry(all: Stands[]): THREE.InstancedBufferGeometry {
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
const MODELS: Record<Look, (p: Pieces) => Pieces> = {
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
  factory: (p) => {
    // A saw's teeth of skylights, two tall stacks, and a rocket on the roof so that nobody mistakes it.
    p.walls(6, 2, 3);
    for (let i = 0; i < 6; i++) {
      const [a, b] = [-0.5 + i / 6, -0.5 + (i + 1) / 6];
      p.face(ROOF, [a, 1, 0.5, 0], [b, 1, 0.5, 0.26], [b, 1, -0.5, 0.26], [a, 1, -0.5, 0]);
      p.face(WALL, [b, 1, 0.5, 0], [b, 1, -0.5, 0], [b, 1, -0.5, 0.26], [b, 1, 0.5, 0.26]).piece();
    }
    for (const x of [-0.4, -0.25]) p.round(STONE, 8, [[0.06, 0, 0], [0.045, 1, 0.9], [0.06, 1, 0.94], [0.06, 1, 1]], 2, x, -0.36, 0.5);
    p.round(ROOF, 10, [[0.13, 1, 0.24], [0.13, 1, 0.95]], 2, 0.22, 0, 0.5).round(GOLD, 10, [[0.17, 1, 0.95], [0, 1, 1.45]], 2, 0.22, 0, 0.5);
    return p;
  },
  tank: (p) => {
    p.round(ROOF, 16, [[0.46, 0, 0], [0.46, 0.5, 0], [0.46, 1, 0]], 4).round(STONE, 16, [[0.47, 0.94, 0], [0.47, 1, 0.03], [0.25, 1, 0.12], [0, 1, 0.15]], 4);
    for (let k = 0; k < 8; k++) { const a = (k / 8) * Math.PI * 2; p.box(GOLD, Math.cos(a) * 0.5 - 0.02, Math.cos(a) * 0.5 + 0.02, 0, 1.2, Math.sin(a) * 0.5 - 0.02, Math.sin(a) * 0.5 + 0.02); }
    return p.round(GOLD, 16, [[0.52, 1.18, 0], [0.52, 1.25, 0]], 4);
  },
  vault: (p) => {
    // Three wheels of cheese on a roof of the same.
    p.walls(4, 2, 3).box(STONE, -0.54, 0.54, 1, eaves(0.05), -0.54, 0.54);
    for (const [x, z, r] of [[-0.24, 0.1, 0.26], [0.22, 0.16, 0.24], [0.06, -0.24, 0.22]] as const) p.round(GOLD, 18, [[r, 1, 0.05], [r * 1.04, 1, 0.16], [r, 1, 0.28], [0, 1, 0.29]], 3, x, z, 0.74);
    return p;
  },
  guild: (p) => {
    p.walls(6, 3, 4).gable(6, 0.34, -0.52, 0.52, 0.55);
    // A front of columns under a gable, and a dome that says how much it all cost.
    for (let i = 0; i < 6; i++) p.round(STONE, 7, [[0.035, 0, 0], [0.03, 1, 0]], 1, -0.25 + i * 0.1, 0.62, 0.64);
    p.face(STONE, [-0.3, 1, 0.68, 0], [0.3, 1, 0.68, 0], [0, 1, 0.68, 0.24]).face(ROOF, [0.3, 1, 0.68, 0], [0.3, 1, 0.3, 0], [0, 1, 0.3, 0.24], [0, 1, 0.68, 0.24]).face(ROOF, [-0.3, 1, 0.3, 0], [-0.3, 1, 0.68, 0], [0, 1, 0.68, 0.24], [0, 1, 0.3, 0.24]).piece();
    p.round(STONE, 14, [[0.26, 1, 0.1], [0.25, 1, 0.5]], 7, 0, 0, 0.64).round(GOLD, 14, [[0.28, 1, 0.5], [0.26, 1, 0.68], [0.17, 1, 0.86], [0.05, 1, 0.95], [0, 1, 0.96]], 7, 0, 0, 0.64);
    p.round(GOLD, 6, [[0.05, 1, 0.94], [0.04, 1, 1.1], [0, 1, 1.4]], 1, 0, 0, 0.64);
    for (const x of [-0.48, 0.48]) for (const z of [-0.46, 0.46]) p.round(STONE, 8, [[0.09, 0, 0], [0.085, 1, 0.3]], 2, x, z, 0.64).round(ROOF, 8, [[0.11, 1, 0.3], [0, 1, 0.75]], 1, x, z, 0.64);
    return p;
  },
  // A striped awning on four posts, and something underneath that will not be the same tomorrow.
  stall: (p) => {
    for (const x of [-0.46, 0.46]) for (const z of [-0.44, 0.44]) p.box(STONE, x - 0.03, x + 0.03, 0, 1, z - 0.03, z + 0.03);
    return p.box(WALL, -0.4, 0.4, 0, 0.4, -0.3, 0.3, LEAF).face(ROOF, [-0.56, 1, 0.56, -0.1], [0.56, 1, 0.56, -0.1], [0.56, 1, 0, 0.22], [-0.56, 1, 0, 0.22]).face(ROOF, [0.56, 1, -0.56, -0.1], [-0.56, 1, -0.56, -0.1], [-0.56, 1, 0, 0.22], [0.56, 1, 0, 0.22]).piece();
  },
  mill: (p) => {
    p.round(WALL, 8, [[0.5, 0, 0], [0.42, 0.5, 0], [0.34, 1, 0]], 2).round(ROOF, 8, [[0.4, 1, 0], [0.3, 1, 0.25], [0, 1, 0.5]], 1);
    for (let k = 0; k < 4; k++) {
      const a = 0.4 + (k / 4) * Math.PI * 2;
      const at = (r: number, w: number): P => [Math.cos(a) * r - Math.sin(a) * w, 1, 0.5, 0.12 + Math.sin(a) * r + Math.cos(a) * w];
      p.face(DIAL, at(0.12, -0.03), at(1.15, -0.03), at(1.15, 0.24), at(0.12, 0.2)).piece();
    }
    return p;
  },
  tree: (p) => p.round(LEAF, 7, [[0.2, 0.12, 0], [0.5, 0.4, 0], [0.42, 0.74, 0], [0.18, 0.96, 0], [0, 1, 0]], 1),
};

/** The landmarks' own buildings, which stand up to anything but what brings the whole landmark down. */
const MARKED: Partial<Record<Look, number>> = { factory: 0, tank: 1, vault: 2, guild: 5 };
const [STATUE, CLOCK] = [LANDMARKS[3]!, LANDMARKS[4]!];
/** What the two that fall over in one piece are made of, in metres. The Duke is larger than life, and always was. */
const PLINTH = 16;
const DUKE = (p: Pieces) => p.box(GOLD, -5, -1, 0, 17, -2.4, 2.4).box(GOLD, 1, 5, 0, 17, -2.4, 2.4)
  .round(GOLD, 12, [[6.5, 15, 0], [8.4, 22, 0], [8, 34, 0], [5, 38, 0], [2.4, 40, 0], [0, 40, 0]], 2)
  .box(GOLD, 7, 10.5, 20, 35, -2, 2).face(GOLD, [-8, 33, -2], [-8, 33, 2], [-19, 47, 2], [-19, 47, -2]).face(GOLD, [-8, 33, 2], [-8, 29, 2], [-20, 44, 2], [-19, 47, 2]).face(GOLD, [-8, 29, -2], [-8, 33, -2], [-19, 47, -2], [-20, 44, -2]).piece();
/** About its own middle, so that it rolls. */
const HEAD = (p: Pieces) => p.round(GOLD, 14, [[0, -7, 0], [5, -5.4, 0], [6.8, -1, 0], [6, 4, 0], [3, 6.6, 0], [0, 7, 0]], 2).box(GOLD, -1.4, 1.4, -2, 1.4, 5, 9.6).round(STONE, 14, [[9, 3.4, 0], [9, 4.4, 0], [5.6, 4.6, 0], [5.2, 11, 0], [0, 11.2, 0]], 2);
const TOWER = (p: Pieces) => {
  p.box(WALL, -9, 9, 0, 28, -9, 9).box(WALL, -8.4, 8.4, 28, 54, -8.4, 8.4).box(STONE, -10.4, 10.4, 54, 56, -10.4, 10.4).box(WALL, -9.4, 9.4, 56, 73, -9.4, 9.4).box(STONE, -10.8, 10.8, 73, 75, -10.8, 10.8);
  for (const turn of [0, 1, 2, 3]) {
    const [cos, sin] = [Math.round(Math.cos((turn * Math.PI) / 2)), Math.round(Math.sin((turn * Math.PI) / 2))];
    const at = (x: number, y: number, z: number): P => [x * cos + z * sin, y, z * cos - x * sin];
    // A face, with its hands at five to.
    const disc = (r: number, z: number, what: number) => { for (let i = 0; i < 20; i++) { const [a, b] = [(i / 20) * Math.PI * 2, ((i + 1) / 20) * Math.PI * 2]; p.face(what, at(0, 64.5, z), at(Math.cos(a) * r, 64.5 + Math.sin(a) * r, z), at(Math.cos(b) * r, 64.5 + Math.sin(b) * r, z)); } };
    disc(7.6, 9.6, GOLD);
    disc(6.7, 9.8, DIAL);
    for (const [a, long, wide] of [[Math.PI / 2 + 0.5, 5.8, 0.5], [Math.PI / 2 + 0.06, 3.9, 0.7]] as const) {
      const [c, d] = [Math.cos(a), Math.sin(a)];
      p.face(STONE, at(-d * wide, 64.5 + c * wide, 10), at(d * wide, 64.5 - c * wide, 10), at(c * long + d * wide * 0.4, 64.5 + d * long - c * wide * 0.4, 10), at(c * long - d * wide * 0.4, 64.5 + d * long + c * wide * 0.4, 10));
    }
  }
  return p.piece().round(ROOF, 4, [[14.5, 75, 0], [6, 90, 0], [3.4, 93, 0]], 1).round(GOLD, 8, [[4, 93, 0], [4, 98, 0], [0, 108, 0]], 1);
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
    const line = Array.from({ length: 60 }, (_, k) => bent(CITY.square - 20 + (k / 59) * (CITY.wall - CITY.square + 142), a));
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

/** Seconds between one of the gasworks' tanks and the next. */
export const GOES = 1.3;
/** Seconds that the Duke's head rolls for, and that the clock tower takes to come down. */
const ROLLS = 15;
export const FALLS = 13;
/** Seconds after it is hit at which it strikes, each time leaning further, and how far it has leant by then. */
export const STRIKES = [2, 3.9, 5.8, 7.7, 9.6];
const LEANS = [0.035, 0.08, 0.14, 0.23, 0.36];
/** How far over the clock tower is, so long after it was hit. */
function tipped(late: number): number {
  if (late <= 0) return 0;
  const n = STRIKES.filter((s) => s <= late).length;
  const [from, to] = [LEANS[n - 2] ?? 0, LEANS[n - 1] ?? 0];
  // A lurch with each stroke, and a shudder after it.
  const since = n ? late - STRIKES[n - 1]! : 0;
  const lean = from + (to - from) * (1 - Math.exp(-since * 3) * Math.cos(since * 7));
  if (n < STRIKES.length) return lean;
  const last = Math.min(1, since / (FALLS - STRIKES.at(-1)!));
  return Math.min(Math.PI / 2 - 0.02, lean + (Math.PI / 2 - 0.02 - lean) * last ** 3);
}

/** Metres from a plain bomb within which nothing is left standing. */
const FLATTENS = 150;
const SCARS = 48;

/** Grand Pompington. */
export class Cityscape {
  readonly group = new THREE.Group();
  private readonly kinds: { kind: Look; all: Stands[]; hit: THREE.InstancedBufferAttribute }[] = [];
  /** The Duke, his head, and the clock tower, which are moved about whole. */
  private readonly whole: Record<'duke' | 'head' | 'tower', THREE.Mesh>;
  /** When each of LANDMARKS was hit and which way it was pushed, for those that have been. */
  private readonly fallen = new Map<number, { at: number; way: number }>();
  private readonly scars = new THREE.InstancedBufferAttribute(new Float32Array(SCARS * 4), 4).setUsage(THREE.DynamicDrawUsage);
  private struck = 0;
  private readonly crowd = new Crowd();
  private readonly barges = new Barges();

  constructor() {
    const material = this.stuff();
    const stands: Stands[] = [...BUILDINGS, ...countryside()];
    for (const kind of Object.keys(MODELS) as Look[]) {
      const all = stands.filter((b) => b.kind === kind);
      const g = MODELS[kind](new Pieces()).geometry(all);
      const mesh = new THREE.Mesh(g, material);
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      this.kinds.push({ kind, all, hit: g.getAttribute('hit') as THREE.InstancedBufferAttribute });
      this.group.add(mesh);
    }
    const one = (make: (p: Pieces) => Pieces, luck: number) => {
      const mesh = new THREE.Mesh(make(new Pieces()).geometry([{ kind: 'tower', x: 0, z: 0, turn: 0, wide: 1, high: 1, deep: 1, luck }]), material);
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      this.group.add(mesh);
      return mesh;
    };
    const plinth = one((p) => p.box(STONE, -13, 13, 0, 4, -13, 13).box(STONE, -9, 9, 4, PLINTH, -9, 9), 0.4);
    plinth.position.set(STATUE.x, 0, STATUE.z);
    plinth.rotation.y = STATUE.turn;
    this.whole = { duke: one(DUKE, 0.4), head: one(HEAD, 0.4), tower: one(TOWER, 0.74) };
    this.topple(0);
    this.group.add(this.ground(), this.burns(), this.crowd.mesh, this.barges.mesh);
  }

  /** Knocks down whatever a bomb would. The pieces are flung by the shader, from here on. */
  hit(b: Blast): void {
    const reach = FLATTENS * Math.cbrt(b.big);
    for (const { kind, all, hit } of this.kinds) {
      if (MARKED[kind] !== undefined) continue;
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
  /** One of LANDMARKS has been brought down. Its buildings go as any would, but all together, or a tank at a time. */
  fell(mark: number, at: number, way: number): void {
    this.fallen.set(mark, { at, way });
    for (const { kind, all, hit } of this.kinds) {
      if (MARKED[kind] !== mark) continue;
      for (const i of all.keys()) hit.setXYZW(i, at + (kind === 'tank' ? GOES * i : 0), Math.cos(way) * 0.5, Math.sin(way) * 0.5, kind === 'vault' ? 0.72 : 1);
      hit.needsUpdate = true;
    }
    if (mark !== 3 && mark !== 4) return;
    // The lamps in it go out, and that is all: the rest is done by `topple`.
    const hit = this.whole[mark === 4 ? 'tower' : 'duke'].geometry.getAttribute('hit') as THREE.InstancedBufferAttribute;
    hit.setXYZW(0, at, 0, 0, -1);
    hit.needsUpdate = true;
  }

  /** What moves about in it, whatever else is going on. */
  live(clock: number, score: Score | null): void {
    this.barges.update(clock);
    this.crowd.show(score);
  }

  /** Puts the Duke and the clock tower wherever they have got to. True while either is on the move. */
  topple(clock: number): boolean {
    const { duke, head, tower } = this.whole;
    const up = new THREE.Vector3(0, 1, 0);
    // About a line on the ground across the way it falls.
    const over = (mesh: THREE.Mesh, m: { x: number; z: number; turn: number }, base: number, way: number, angle: number, edge: number) => {
      const push = new THREE.Vector3(Math.cos(way), 0, Math.sin(way));
      const tip = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3().crossVectors(up, push), angle);
      const foot = push.multiplyScalar(edge);
      mesh.quaternion.copy(tip).multiply(new THREE.Quaternion().setFromAxisAngle(up, m.turn));
      mesh.position.copy(foot.clone().negate().applyQuaternion(tip)).add(foot).add(new THREE.Vector3(m.x, base, m.z));
    };
    const [d, c] = [this.fallen.get(3), this.fallen.get(4)];
    const age = d ? clock - d.at : -1;
    const [flat, neck] = [Math.min(1, Math.max(0, age) / 1.5) ** 2, 45];
    over(duke, STATUE, PLINTH - flat * (PLINTH - 5), d?.way ?? 0, flat * (Math.PI / 2 + 0.06), 5);
    if (age <= 0) {
      head.position.set(STATUE.x, PLINTH + neck, STATUE.z);
      head.rotation.set(0, STATUE.turn, 0);
    } else {
      // Off his shoulders, down on to the avenue, and away along it, slower and slower.
      const t = Math.min(age, ROLLS);
      const far = 520 * (1 - (1 - t / ROLLS) ** 2);
      const drop = PLINTH + neck - 7;
      const landed = Math.sqrt((2 * drop) / 22);
      const since = t - landed;
      const high = since < 0 ? PLINTH + neck - 11 * t * t : 7 + Math.abs(Math.sin(since * 2.7)) * 13 * Math.exp(-since * 0.55);
      // The avenue that he looks down.
      const ways = (6 / AVENUES) * Math.PI * 2;
      const [line, on] = [bent(430 + far, ways), bent(434 + far, ways)];
      const near = Math.min(1, far / 90);
      head.position.set(STATUE.x + (line.x - STATUE.x) * near, high, STATUE.z + (line.z - STATUE.z) * near);
      head.quaternion.setFromAxisAngle(new THREE.Vector3(on.z - line.z, 0, line.x - on.x).normalize(), far / 9).multiply(new THREE.Quaternion().setFromAxisAngle(up, STATUE.turn));
    }
    const late = c ? clock - c.at : -1;
    over(tower, CLOCK, 0, c?.way ?? 0, tipped(late), 9);
    return (age > 0 && age < ROLLS + 1) || (late > 0 && late < FALLS + 1);
  }

  /** As it was before the war. */
  mend(): void {
    this.fallen.clear();
    for (const mesh of Object.values(this.whole)) {
      const hit = mesh.geometry.getAttribute('hit') as THREE.InstancedBufferAttribute;
      hit.setXYZW(0, 1e6, 0, 0, 0);
      hit.needsUpdate = true;
    }
    this.topple(0);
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
    const gone = loose.and(since.greaterThan(0));
    // Some of the ground floor only loses its top, and is left standing in the rubble like bad teeth.
    const column = fract(sin(pivot.xz.dot(vec2(37.7, 71.3)).add(stand.w.mul(57))).mul(4375.5));
    const force = hit.w.clamp(0, 1);
    const upper = pivot.y.greaterThan(0.5);
    // Further out there is some upstairs left as well.
    const stump = gone.and(more.y.lessThan(0.5)).and(pivot.y.lessThan(0.9)).and(column.lessThan(upper.select(float(0.55).sub(force.mul(0.75)), float(0.95).sub(force.mul(0.55)))));
    const flying = gone.and(stump.not());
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
    const bitten = fract(sin(positionGeometry.xz.dot(vec2(41.3, 89.7)).add(seed.mul(57))).mul(4375.5)).mul(0.85).add(0.1);
    const whole = column.lessThan(float(0.55).sub(force.mul(0.75))).and(upper.not());
    const left = whole.select(float(1), mix(float(1), upper.select(bitten.mul(0.5).add(0.5), bitten), smoothstep(0, 0.5, since)));
    const placed = Fn(() => {
      const at = turn(stump.select(local.mul(vec3(1, left, 1)), local) as unknown as Vec).toVar();
      If(flying, () => { at.assign(tumble(turn(local.sub(middle))).mul(0.85).add(turn(vec3(middle.x, 0, middle.z))).add(flown)); });
      return at.add(vec3(stand.x, 0, stand.y));
    })() as Vec;
    material.positionNode = placed;
    const facing = turn(normalize(attribute<'vec3'>('normal', 'vec3').div(vec3(sizes.x, sizes.z, sizes.z))));
    // Most stand where they are put by `stand`, and the few that move are moved by their own matrix.
    const outward = varying(modelWorldMatrix.mul(vec4(flying.select(tumble(facing), facing), 0)).xyz) as Vec;
    material.normalNode = normalize(cameraViewMatrix.mul(vec4(normalize(outward), 0)).xyz);

    const what = varying(more.y) as Scalar;
    const luck = varying(stand.w) as Scalar;
    const place = varying(local) as Vec;
    const flat = varying(attribute<'vec3'>('normal', 'vec3')) as Vec;
    const down = varying(gone.select(float(1), float(0))) as Scalar;
    const lampsOut = varying(time.greaterThan(hit.x).select(float(1), float(0))) as Scalar;
    const black = varying(gone.select(stump.select(power.mul(0.3).add(0.35), power.mul(0.6).add(0.25)), float(0)).add(lampsOut.mul(hit.w.add(1).clamp(0, 1)).mul(0.35)).clamp(0, 0.92)) as Scalar;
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
    const paint = is(ROOF).select(roof.mul(rows), is(WALL).select(wall, is(LEAF).select(mix(vec3(0.1, 0.17, 0.05), vec3(0.33, 0.24, 0.06), fract(luck.mul(3.3)).pow(3)), is(GOLD).select(vec3(1, 0.62, 0.16), is(DIAL).select(vec3(0.95, 0.9, 0.74), vec3(0.42, 0.37, 0.32))))));
    const shaded = mix(paint.mul(strokes.a.mul(0.7).add(0.62)), vec3(0.05, 0.06, 0.09), pane.mul(0.85));
    const coal = mix(shaded, vec3(0.03, 0.024, 0.022), black);
    material.colorNode = coal.mul(shade(positionWorld));
    const glass = vec3(1, 0.55, 0.17).mul(pane).mul(smoothstep(0.42, 0.5, home)).mul(lampsOut.oneMinus()).mul(2.6);
    const ember = vec3(1, 0.27, 0.04).mul(burning).mul(strokes.g.mul(0.8).add(0.5)).mul(5);
    material.emissiveNode = glass.add(ember).add(coal.mul(blastLight(positionWorld, normalize(outward))));
    material.outputNode = through();
    return material;
  }

  private ground(): THREE.Mesh {
    const { ground, lamps } = drawMap();
    const material = new THREE.MeshLambertNodeMaterial();
    const p = positionWorld;
    const at = p.xz.div(HALF * 2).add(0.5);
    const inside = smoothstep(HALF, HALF - 90, max(p.x.abs(), p.z.abs()));
    const drawn = texture(ground, at);
    const map = drawn.rgb;
    const grain = texture(noiseTexture(), p.xz.div(23));
    const broad = texture(noiseTexture(), p.xz.div(310));
    const paint = mix(fields(p), map, inside.mul(smoothstep(0.3, 0.7, drawn.a))).mul(grain.b.mul(0.35).add(broad.r.mul(0.3)).add(0.62));
    // The river, by the same sum as in city.ts, for it runs off the map.
    const x = p.x;
    const mid = (at: Scalar): Scalar => RIVER.bends.reduce<Scalar>((z, { wide, long, off }) => z.add(at.div(long).add(off).sin().mul(wide)), float(RIVER.past));
    const slope = mid(x.add(5)).sub(mid(x.sub(5))).div(10);
    const bridge = smoothstep(0.02, 0.0, map.b.sub(map.r)).mul(inside).mul(smoothstep(0.3, 0.7, drawn.a));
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
    mesh.add(buildHills(material), buildRoads());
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
    const embers = smoothstep(0.62, 0.05, r).mul(smoothstep(0.5, 0.78, fine.g.mul(0.5).add(torn.b.mul(0.5)))).mul(flicker).mul(exp(age.div(-22))).mul(3.6);
    // Brick, slate and plaster, in heaps, and a hole in the middle with a pale lip.
    const bits = texture(noiseTexture(), p.xz.div(9.7));
    const rubble = mix(vec3(0.16, 0.075, 0.05), vec3(0.2, 0.18, 0.16), bits.r).mul(smoothstep(0.5, 0.74, bits.b.mul(0.6).add(fine.r.mul(0.45)))).mul(smoothstep(0.12, 0.3, r)).mul(smoothstep(0.85, 0.5, r));
    const lip = vec3(0.17, 0.13, 0.1).mul(exp(r.sub(0.13).div(0.035).pow(2).negate())).mul(fine.b.add(0.3));
    const soot = vec3(0.026, 0.021, 0.02).mul(fine.b.add(0.4)).add(rubble).add(lip).mul(blastLight(p, vec3(0, 1, 0)).add(1));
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
