import * as THREE from 'three/webgpu';

/** How a surface behaves, as the painted material reads it: metal, rough, round (no wood grain). */
export type Finish = readonly [metal: number, rough: number, round: number];
export const WOOD: Finish = [0, 0.8, 0];
export const IRON: Finish = [0.85, 0.5, 1];
export const BRASS: Finish = [0.9, 0.35, 1];
const BLACKNESS: Finish = [0, 1, 0];

type Vec = [number, number, number];
export interface Rect { u0: number; u1: number; v0: number; v1: number }
/** A flat side of a room: boards run along `u`, courses stack along `v`, and `out` faces the room. */
export interface Side { at: THREE.Vector3; u: THREE.Vector3; v: THREE.Vector3; out: THREE.Vector3 }

const v3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/**
 * Builds plain timber shapes in the browser, in the same form as the Blender models so the same
 * painted material draws them. For rooms whose layout may still change.
 */
export class Timber {
  private readonly position: number[] = [];
  private readonly normal: number[] = [];
  private readonly uv: number[] = [];
  private readonly tint: number[] = [];
  private readonly mat: number[] = [];
  private readonly index: number[] = [];
  private seed: number;

  constructor(seed: number) {
    this.seed = seed * 7919 + 1;
  }

  random(low = 0, high = 1): number {
    this.seed = (this.seed * 16807) % 2147483647;
    return low + (this.seed / 2147483647) * (high - low);
  }

  /** A colour as models store it, aged a little lighter, darker or greyer. */
  private paint(hex: string, vary: number): Vec {
    const c = new THREE.Color(hex).multiplyScalar(1 + this.random(-vary, vary));
    const grey = (c.r + c.g + c.b) / 3;
    c.lerp(new THREE.Color(grey, grey * 0.95, grey * 0.97), this.random(0, vary));
    return [Math.sqrt(c.r), Math.sqrt(c.g), Math.sqrt(c.b)];
  }

  private corner(p: THREE.Vector3, n: THREE.Vector3, u: number, v: number, tint: Vec, wear: number, finish: Finish, luck: number): number {
    this.position.push(p.x, p.y, p.z);
    this.normal.push(n.x, n.y, n.z);
    this.uv.push(u, v);
    this.tint.push(...tint, wear);
    this.mat.push(...finish, luck);
    return this.position.length / 3 - 1;
  }

  /**
   * A crooked timber with rubbed edges. `along` is its grain, `up` its thickness.
   * Size is length, thickness, width.
   */
  beam(centre: THREE.Vector3, along: THREE.Vector3, up: THREE.Vector3, size: Vec, colour: string, options: { finish?: Finish; vary?: number; crooked?: number } = {}): void {
    const { finish = WOOD, vary = 0.28, crooked = 0.008 } = options;
    const axes = [along.clone().normalize(), up.clone().normalize(), v3(0, 0, 0)];
    axes[2]!.crossVectors(axes[0]!, axes[1]!);
    const half = size.map((s) => s / 2) as Vec;
    const bevel = Math.min(0.012, ...half.map((h) => h * 0.4));
    const tint = this.paint(colour, vary);
    const luck = this.random();
    const [du, dv] = [this.random(0, 9), this.random(0, 9)];
    const nudge = new Map<string, Vec>();
    const signs: Vec[] = [];
    for (const a of [-1, 1]) for (const b of [-1, 1]) for (const c of [-1, 1]) {
      signs.push([a, b, c]);
      nudge.set(`${a}${b}${c}`, [0, this.random(-crooked, crooked), this.random(-crooked, crooked)]);
    }
    /** The corner `s` as it lies on face `k`. */
    const local = (k: number, s: Vec): Vec => {
      const n = nudge.get(s.join(''))!;
      return [0, 1, 2].map((i) => s[i]! * (half[i]! - (i === k ? 0 : bevel)) + n[i]!) as Vec;
    };
    const facet = (corners: { k: number; s: Vec }[], edge: boolean) => {
      const flat = corners.map(({ k, s }) => local(k, s));
      const points = flat.map((l) => centre.clone().addScaledVector(axes[0]!, l[0]).addScaledVector(axes[1]!, l[1]).addScaledVector(axes[2]!, l[2]));
      const n = v3(0, 0, 0).crossVectors(points[1]!.clone().sub(points[0]!), points[2]!.clone().sub(points[0]!)).normalize();
      const middle = points.reduce((sum, p) => sum.add(p), v3(0, 0, 0)).divideScalar(points.length);
      const flipped = n.dot(middle.sub(centre)) < 0;
      if (flipped) n.negate();
      const ids = points.map((p, i) => {
        const l = flat[i]!;
        const across = corners[0]!.k === 1 || (edge && corners.some((c) => c.k === 1)) ? l[2] : l[1];
        return this.corner(p, n, l[0] + du, across + dv, tint, edge ? 0.62 : 0.1, finish, luck);
      });
      if (flipped) ids.reverse();
      for (let i = 2; i < ids.length; i++) this.index.push(ids[0]!, ids[i - 1]!, ids[i]!);
    };
    const with2 = (k: number, a: number, m: number, b: number, n: number, c: number): Vec => {
      const s: Vec = [0, 0, 0];
      s[k] = a; s[m] = b; s[n] = c;
      return s;
    };
    for (let k = 0; k < 3; k++) {
      const [m, n] = [(k + 1) % 3, (k + 2) % 3];
      for (const a of [-1, 1]) {
        facet([[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([b, c]) => ({ k, s: with2(k, a, m, b!, n, c!) })), false);
        for (const b of [-1, 1]) {
          const [p, q] = [with2(k, a, m, b, n, 1), with2(k, a, m, b, n, -1)];
          facet([{ k, s: p }, { k: m, s: p }, { k: m, s: q }, { k, s: q }], true);
        }
      }
    }
    for (const s of signs) facet([{ k: 0, s }, { k: 1, s }, { k: 2, s }], true);
  }

  /** A box between two corners, its grain along its longest side. */
  block(a: Vec, b: Vec, colour: string, finish: Finish = WOOD): void {
    const size = a.map((n, i) => b[i]! - n);
    const long = size.indexOf(Math.max(...size));
    const unit = (i: number) => v3(Number(i === 0), Number(i === 1), Number(i === 2));
    const up = long === 1 ? 0 : 1;
    const wide = 3 - long - up;
    this.beam(v3((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2), unit(long), unit(up), [size[long]!, size[up]!, size[wide]!], colour, { finish });
  }

  /** Any three.js shape, painted. */
  shape(geometry: THREE.BufferGeometry, place: THREE.Matrix4, colour: string, finish: Finish, wear = 0.2): void {
    const { position, normal, uv } = geometry.attributes as Record<string, THREE.BufferAttribute>;
    const tint = this.paint(colour, 0.05);
    const luck = this.random();
    const turn = new THREE.Matrix3().getNormalMatrix(place);
    const first = this.position.length / 3;
    for (let i = 0; i < position!.count; i++) {
      const p = v3(0, 0, 0).fromBufferAttribute(position!, i).applyMatrix4(place);
      const n = v3(0, 0, 0).fromBufferAttribute(normal!, i).applyMatrix3(turn).normalize();
      this.corner(p, n, uv!.getX(i) * 1.5, uv!.getY(i), tint, wear, finish, luck);
    }
    const order = geometry.index;
    for (let i = 0; i < (order?.count ?? position!.count); i++) this.index.push(first + (order ? order.getX(i) : i));
  }

  /** Board over one side of a room, leaving rectangular holes. */
  planks(side: Side, area: Rect, holes: Rect[], colour: string, options: { wide?: [number, number]; long?: [number, number]; thick?: number } = {}): void {
    const { wide = [0.2, 0.36], long = [1.1, 2.8], thick = 0.06 } = options;
    // Courses break at the edges of holes, so boards end cleanly there.
    const breaks = [...new Set([area.v0, area.v1, ...holes.flatMap((h) => [h.v0, h.v1])])].filter((v) => v >= area.v0 && v <= area.v1).sort((a, b) => a - b);
    for (let i = 1; i < breaks.length; i++) {
      const [low, high] = [breaks[i - 1]!, breaks[i]!];
      const count = Math.max(1, Math.round((high - low) / ((wide[0] + wide[1]) / 2)));
      const widths = Array.from({ length: count }, () => this.random(...wide));
      const scale = (high - low) / widths.reduce((a, b) => a + b, 0);
      let v = low;
      for (const w of widths) {
        const top = v + w * scale;
        for (const [a, b] of gaps(area.u0, area.u1, holes.filter((h) => h.v0 < top - 1e-6 && h.v1 > v + 1e-6))) {
          let u = a;
          while (b - u > 1e-3) {
            let end = u + this.random(...long);
            if (b - end < long[0] * 0.5) end = b;
            this.board(side, (u + end) / 2, (v + top) / 2, end - u - this.random(0.006, 0.02), top - v - this.random(0.006, 0.018), thick, colour);
            u = end;
          }
        }
        v = top;
      }
    }
    this.blackness(side, area, holes);
  }

  private board(side: Side, u: number, v: number, long: number, wide: number, thick: number, colour: string): void {
    const centre = side.at.clone().addScaledVector(side.u, u).addScaledVector(side.v, v).addScaledVector(side.out, -thick / 2 + this.random(-0.006, 0.004));
    const tilt = this.random(-0.008, 0.008) / Math.max(long, 1);
    const along = side.u.clone().addScaledVector(side.v, tilt);
    const up = side.out.clone().addScaledVector(side.v, this.random(-0.03, 0.03));
    this.beam(centre, along, up.addScaledVector(along, -up.dot(along) / along.lengthSq()), [long, thick, wide], colour);
  }

  /** Near-black just behind the boards, so gaps look deep. */
  private blackness(side: Side, area: Rect, holes: Rect[]): void {
    const cuts = (a: number, b: number, low: 'u0' | 'v0', high: 'u1' | 'v1') =>
      [...new Set([a, b, ...holes.flatMap((h) => [h[low], h[high]])])].filter((n) => n >= a && n <= b).sort((x, y) => x - y);
    const us = cuts(area.u0 - 0.06, area.u1 + 0.06, 'u0', 'u1');
    const vs = cuts(area.v0 - 0.06, area.v1 + 0.06, 'v0', 'v1');
    const flipped = v3(0, 0, 0).crossVectors(side.u, side.v).dot(side.out) < 0;
    for (let i = 1; i < us.length; i++) for (let j = 1; j < vs.length; j++) {
      const [u0, u1, v0, v1] = [us[i - 1]!, us[i]!, vs[j - 1]!, vs[j]!];
      const [u, v] = [(u0 + u1) / 2, (v0 + v1) / 2];
      if (holes.some((h) => u > h.u0 && u < h.u1 && v > h.v0 && v < h.v1)) continue;
      const ids = [[u0, v0], [u1, v0], [u1, v1], [u0, v1]].map(([a, b]) => this.corner(
        side.at.clone().addScaledVector(side.u, a!).addScaledVector(side.v, b!).addScaledVector(side.out, -0.055), side.out, a!, b!, [0.17, 0.14, 0.15], 0, BLACKNESS, 0,
      ));
      if (flipped) ids.reverse();
      this.index.push(ids[0]!, ids[1]!, ids[2]!, ids[0]!, ids[2]!, ids[3]!);
    }
  }

  geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.position, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.normal, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('_tint', new THREE.Float32BufferAttribute(this.tint, 4));
    g.setAttribute('_mat', new THREE.Float32BufferAttribute(this.mat, 4));
    g.setIndex(this.index);
    return g;
  }
}

/** What is left of a..b between holes. */
function gaps(a: number, b: number, holes: Rect[]): [number, number][] {
  const out: [number, number][] = [];
  let from = a;
  for (const h of [...holes].sort((p, q) => p.u0 - q.u0)) {
    if (h.u0 > from) out.push([from, Math.min(h.u0, b)]);
    from = Math.max(from, h.u1);
  }
  if (from < b) out.push([from, b]);
  return out;
}
