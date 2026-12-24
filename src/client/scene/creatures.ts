import * as THREE from 'three/webgpu';
import { abs, attribute, cameraPosition, color, float, Fn, length, mix, normalWorld, positionGeometry, positionWorld, sin, smoothstep, texture, varying, vec2, vec3 } from 'three/tsl';
import type { Creature, Species } from '../../sim/wildlife.ts';
import { TUNING } from '../../tuning.ts';
import { ease } from './goblin.ts';
import { noiseTexture } from './noise.ts';
import { daylight, openSea, seaTime, through } from './sea.ts';

/**
 * The large harmless things a diver meets: whale, ray, oarfish, squid and angler. Each is one mesh built
 * here, nose towards +X, that the graphics card bends. porthole.ts has simpler ones for the windows.
 */

type Vec = THREE.Node<'vec3'>;
type Scalar = THREE.Node<'float'>;
type Point = [number, number, number];

/** Gathers pieces into one mesh. Each corner knows its colour, how far out on a fin it is, and how it glows. */
export class Flesh {
  private readonly position: number[] = [];
  private readonly tint: number[] = [];
  /** How far out along something that flaps (signed by side), how much it glows, and where round the body it is. */
  private readonly nature: number[] = [];
  private readonly index: number[] = [];

  private corner(p: Point, tint: THREE.Color, flap: number, glow: number, round: number): number {
    this.position.push(...p);
    this.tint.push(tint.r, tint.g, tint.b);
    this.nature.push(flap, glow, round);
    return this.position.length / 3 - 1;
  }

  /** A body: [x, middle, half height, half width] from nose to tail, smoothed. */
  loft(spine: [number, number, number, number][], back: string, belly: string, glow = 0, around = 20): this {
    const curve = (k: 1 | 2 | 3) => new THREE.SplineCurve(spine.map((s) => new THREE.Vector2(s[0], s[k])));
    const [mid, tall, wide] = [curve(1), curve(2), curve(3)];
    const [a, b] = [new THREE.Color(back), new THREE.Color(belly)];
    const long = Math.max(12, spine.length * 7);
    let last = -1;
    for (let i = 0; i <= long; i++) {
      const [m, h, w] = [mid.getPoint(i / long), tall.getPoint(i / long), wide.getPoint(i / long)];
      const first = this.position.length / 3;
      for (let k = 0; k <= around; k++) {
        const t = (k / around) * Math.PI * 2;
        const up = Math.cos(t);
        const shade = a.clone().lerp(b, THREE.MathUtils.smoothstep(-up, -0.1, 0.55));
        this.corner([m.x, m.y + up * Math.max(0.004, h.y), Math.sin(t) * Math.max(0.004, w.y)], shade, 0, glow, up);
        if (i && k) this.index.push(first + k, first + k - 1, last + k - 1, first + k, last + k - 1, last + k);
      }
      last = first;
    }
    return this;
  }

  /** A blade between a root and a tip, each from its front to its back. `flap` is how much its tip moves. */
  fin(root: [Point, Point], tip: [Point, Point], tint: string, flap = 0, glow = 0): this {
    const colour = new THREE.Color(tint);
    const [n, m] = [8, 4];
    const first = this.position.length / 3;
    for (let i = 0; i <= n; i++) for (let k = 0; k <= m; k++) {
      const [out, across] = [i / n, k / m];
      const at = [0, 1, 2].map((c) => {
        const front = root[0][c]! + (tip[0][c]! - root[0][c]!) * out;
        const back = root[1][c]! + (tip[1][c]! - root[1][c]!) * out ** 0.8;
        return front + (back - front) * across;
      }) as Point;
      this.corner(at, colour, flap * out ** 1.4, glow * out, 0.2);
      if (i && k) {
        const c = first + i * (m + 1) + k;
        this.index.push(c, c - 1, c - m - 2, c, c - m - 2, c - m - 1);
      }
    }
    return this;
  }

  /** Any ready-made shape. */
  shape(g: THREE.BufferGeometry, tint: string, glow = 0, flap = 0): this {
    const colour = new THREE.Color(tint);
    const p = g.getAttribute('position');
    const first = this.position.length / 3;
    for (let i = 0; i < p.count; i++) this.corner([p.getX(i), p.getY(i), p.getZ(i)], colour, flap, glow, 0);
    if (g.index) for (let i = 0; i < g.index.count; i++) this.index.push(first + g.index.getX(i));
    else for (let i = 0; i < p.count; i++) this.index.push(first + i);
    return this;
  }

  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.position, 3));
    g.setAttribute('tint', new THREE.Float32BufferAttribute(this.tint, 3));
    g.setAttribute('nature', new THREE.Float32BufferAttribute(this.nature, 3));
    g.setIndex(this.index);
    g.computeVertexNormals();
    return g;
  }
}
export const both = [-1, 1] as const;
export const ball = (r: number, x: number, y: number, z: number) => new THREE.SphereGeometry(r, 14, 10).translate(x, y, z);

function whale(): Flesh {
  const f = new Flesh().loft([[10.5, -0.3, 0.25, 0.3], [9.6, -0.1, 1.15, 1.1], [7, 0, 1.95, 1.8], [3, 0.05, 2.35, 2.15], [-1, 0.15, 2.05, 1.9], [-5, 0.3, 1.2, 1.1], [-8.3, 0.4, 0.55, 0.42], [-10.1, 0.42, 0.24, 0.14]], '#26323f', '#94a3a0', 0, 28);
  f.fin([[-4.2, 1.5, 0], [-6, 1.05, 0]], [[-5.9, 2.35, 0], [-6.3, 2.2, 0]], '#222d39');
  for (const s of both) {
    f.fin([[-9, 0.42, s * 0.1], [-10.2, 0.42, s * 0.05]], [[-11.1, 0.42, s * 3.3], [-11.5, 0.42, s * 3.2]], '#25303c');
    f.fin([[5.6, -1, s * 1.7], [3.9, -1.15, s * 1.8]], [[1.9, -2.1, s * 5.6], [1.4, -2.1, s * 5.3]], '#55646a', s);
    f.shape(ball(0.13, 7.2, -0.35, s * 1.83), '#d9c9a0', 0.25);
  }
  return f;
}

function ray(): Flesh {
  const f = new Flesh();
  // The body and its wings in one sheet, thick in the middle.
  for (const side of [1, -1]) for (const s of both) {
    f.fin([[2, side * 0.12, 0], [-1.7, side * 0.1, 0]], [[-0.5, 0, s * 4.1], [-0.85, 0, s * 4]], side > 0 ? '#2b3b52' : '#c3cfcb', s, side > 0 ? 0.35 : 0);
  }
  f.loft([[2.05, 0, 0.05, 0.5], [1.4, 0, 0.34, 0.85], [0, 0, 0.42, 0.9], [-1.4, 0, 0.2, 0.42], [-2, 0, 0.06, 0.08], [-5.4, 0, 0.018, 0.018]], '#2b3b52', '#c3cfcb', 0.12);
  for (const s of both) f.fin([[1.9, 0, s * 0.45], [1.5, 0, s * 0.62]], [[2.75, -0.18, s * 0.34], [2.6, -0.2, s * 0.44]], '#2b3b52').shape(ball(0.06, 1.75, 0.08, s * 0.72), '#ffe9a8', 0.8);
  return f;
}

function eel(): Flesh {
  const f = new Flesh().loft([[6.5, 0, 0.08, 0.06], [6.2, 0, 0.32, 0.17], [5, 0, 0.45, 0.17], [0, 0, 0.42, 0.15], [-4, 0, 0.27, 0.1], [-6.5, 0, 0.04, 0.02]], '#8fa9b5', '#cfdcdc', 0.1);
  for (let i = 0; i < 24; i++) {
    const [a, b] = [5.9 - i * 0.5, 5.9 - (i + 1) * 0.5];
    const base = (x: number) => 0.42 * Math.min(1, (x + 7) / 5);
    f.fin([[a, base(a) - 0.05, 0], [b, base(b) - 0.05, 0]], [[a - 0.1, base(a) + 0.24, 0], [b - 0.02, base(b) + 0.2, 0]], '#c8324a', 0, 0.9);
  }
  // A crest, and two long whiskers.
  for (let i = 0; i < 5; i++) f.fin([[6.15 - i * 0.12, 0.26, 0], [6.08 - i * 0.12, 0.26, 0]], [[6.0 - i * 0.3, 1.35 - i * 0.16, 0], [5.95 - i * 0.3, 1.33 - i * 0.16, 0]], '#e0405a', 0, 1.2);
  for (const s of both) f.fin([[5.6, -0.35, s * 0.1], [5.5, -0.35, s * 0.1]], [[3.6, -1.9, s * 0.5], [3.55, -1.92, s * 0.5]], '#c8324a', 0, 0.8).shape(ball(0.09, 6.12, 0.08, s * 0.15), '#eef6e8', 0.7);
  return f;
}

function squid(): Flesh {
  const f = new Flesh().loft([[0.9, 0, 0.3, 0.3], [0.4, 0, 0.5, 0.52], [-0.2, 0, 0.62, 0.66], [-1.6, 0, 0.72, 0.74], [-3, 0, 0.45, 0.46], [-4, 0, 0.03, 0.03]], '#7d2f3c', '#c58a80', 0.5);
  for (const s of both) {
    f.fin([[-2.1, 0, s * 0.6], [-3.9, 0, s * 0.06]], [[-2.8, 0, s * 1.7], [-3.4, 0, s * 1.6]], '#8d3a46', s * 0.6, 0.4);
    f.shape(ball(0.25, 0.38, 0.05, s * 0.45), '#e9dfae', 1.1).shape(ball(0.12, 0.42, 0.05, s * 0.6), '#050508');
  }
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2 + 0.3;
    const long = i % 5 === 2;
    const reach = long ? 4.6 : 2.7 + (i % 3) * 0.35;
    const [y, z] = [Math.cos(a), Math.sin(a)];
    const w = long ? 0.035 : 0.085;
    f.fin([[0.75, y * 0.2 + w * 2, z * 0.2], [0.75, y * 0.2 - w * 2, z * 0.2]], [[reach, y * 0.62 + w * 0.3, z * 0.62], [reach, y * 0.62 - w * 0.3, z * 0.62]], '#a34a50', 0, long ? 0.4 : 0.9);
    if (long) f.shape(new THREE.SphereGeometry(0.055, 10, 8).scale(3.4, 1, 1).translate(reach, y * 0.62, z * 0.62), '#b5605c', 0.35);
  }
  return f;
}

/** Where its light hangs. */
const LURE: Point = [1.95, 1.05, 0];
function angler(): Flesh {
  const f = new Flesh().loft([[1.0, 0.05, 0.62, 0.5], [0.75, 0, 0.86, 0.66], [0.1, 0, 0.92, 0.7], [-0.7, 0, 0.55, 0.38], [-1.2, 0, 0.2, 0.1]], '#4a363c', '#6a4a4c');
  // A mouth too full of teeth to shut.
  f.shape(new THREE.SphereGeometry(0.5, 16, 10).scale(0.3, 1.12, 0.95).translate(0.98, 0, 0), '#12060a');
  for (let i = 0; i < 26; i++) {
    const a = (i / 26) * Math.PI * 2;
    const long = 0.2 + ((i * 7) % 5) * 0.055;
    const inward = new THREE.ConeGeometry(0.022, long, 5).translate(0, long / 2, 0).rotateX(-(a + Math.PI)).translate(1.1, Math.cos(a) * 0.56, -Math.sin(a) * -0.46);
    f.shape(inward, '#c9c2a4', 0.12);
  }
  f.shape(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([[0.5, 0.85, 0], [0.8, 1.45, 0], [1.5, 1.6, 0], LURE].map((p) => new THREE.Vector3(...p as Point))), 16, 0.022, 5), '#3a2a2e');
  f.shape(ball(0.1, ...LURE), '#a8fff0', 5);
  f.fin([[-1.05, 0.2, 0], [-1.05, -0.2, 0]], [[-1.8, 0.62, 0], [-1.8, -0.6, 0]], '#33262b', 0, 0.1);
  for (const s of both) {
    f.fin([[0.1, -0.35, s * 0.62], [-0.2, -0.4, s * 0.55]], [[-0.35, -0.6, s * 1.15], [-0.5, -0.62, s * 1.05]], '#33262b', s * 0.4);
    f.shape(ball(0.075, 0.82, 0.55, s * 0.4), '#e8f4e0', 0.5);
  }
  return f;
}

const tint = attribute<'vec3'>('tint', 'vec3');
const nature = attribute<'vec3'>('nature', 'vec3');

/** How each one moves: where a corner goes, given where it was. */
const MOVES: Record<Species, (p: Vec, back: Scalar) => Vec> = {
  // Long slow beats, tail most.
  whale: (p, back) => vec3(p.x, p.y.add(sin(p.x.mul(0.24).add(seaTime.mul(1.15))).mul(back.mul(back)).mul(1.5)).add(abs(nature.x).mul(sin(seaTime.mul(0.6))).mul(0.8)), p.z),
  ray: (p) => vec3(p.x, p.y.add(sin(seaTime.mul(1.7).sub(abs(nature.x).mul(1.3))).mul(abs(nature.x)).mul(1.5)), p.z.mul(abs(nature.x).mul(abs(sin(seaTime.mul(1.7).sub(1)))).mul(-0.12).add(1))),
  eel: (p, back) => vec3(p.x, p.y, p.z.add(sin(p.x.mul(0.85).add(seaTime.mul(2.1))).mul(back.mul(0.75).add(0.08)))),
  // Arms that wander, fins that ripple.
  squid: (p) => {
    const out = p.x.sub(0.8).max(0);
    const curl = sin(seaTime.mul(1.1).sub(out.mul(1.1)).add(p.y.mul(3)).add(p.z.mul(4)));
    return vec3(p.x, p.y.add(curl.mul(out).mul(0.13)).add(sin(seaTime.mul(3).add(p.x.mul(2.4))).mul(abs(nature.x)).mul(0.5)), p.z.add(sin(seaTime.mul(0.8).sub(out).add(p.y.mul(5))).mul(out).mul(0.12)));
  },
  angler: (p, back) => vec3(p.x, p.y.add(sin(seaTime.mul(0.9).add(p.x)).mul(smoothstep(0.95, 1.3, p.y)).mul(0.07)), p.z.add(sin(seaTime.mul(2.4).add(p.x.mul(1.6))).mul(back).mul(0.22)).add(abs(nature.x).mul(sin(seaTime.mul(4))).mul(0.2))),
};

/** How something swimming is lit: by the sky, by whatever light the looker carries, and round its edges. */
export function lit(paint: Vec): { skin: Vec; far: Scalar; way: Vec } {
  const sight = positionWorld.sub(cameraPosition).toVar();
  const far = length(sight).toVar();
  const way = sight.div(far).toVar();
  const n = normalWorld.normalize();
  const facing = abs(n.dot(way));
  const sky = openSea(vec3(0, 0.6, 0)).mul(n.y.mul(0.4).add(0.6)).mul(daylight.mul(1.3).add(0.5));
  const close = vec3(1.1, 0.85, 0.62).mul(facing.mul(0.8).add(0.2)).mul(float(1.5).div(far.mul(far).mul(0.05).add(1)));
  const rim = facing.oneMinus().pow(3).mul(openSea(vec3(0, 0.6, 0))).mul(0.6);
  return { skin: paint.mul(sky.mul(1.8).add(close)).add(rim), far, way };
}

function hide(species: Species): THREE.Material {
  const long = TUNING.wildlife[species].long;
  const m = new THREE.MeshBasicNodeMaterial({ fog: false, side: THREE.DoubleSide });
  m.positionNode = Fn(() => MOVES[species](positionGeometry, float(0.5).sub(positionGeometry.x.div(long)).clamp(0, 1)))();
  const p = varying(positionGeometry).toVar();
  const own = varying(tint).toVar();
  const kind = varying(nature).toVar();
  const mottle = texture(noiseTexture(), vec2(p.x.mul(1.6 / long), p.z.add(p.y).mul(1.1 / long))).toVar();
  let paint: Vec = own.mul(mottle.a.mul(0.7).add(mottle.b.mul(0.5)).add(0.35));
  // Grooves under a whale's chin; stars on a ray's back.
  if (species === 'whale') paint = paint.mul(sin(p.z.mul(17)).mul(0.22).mul(smoothstep(-0.1, -0.6, kind.z)).mul(smoothstep(-1, 3, p.x)).add(1)).add(vec3(0.3, 0.33, 0.32).mul(smoothstep(0.86, 0.97, texture(noiseTexture(), p.xz.mul(0.13)).g).mul(0.35)));
  const { far, way, ...given } = lit(paint);
  let { skin } = given;
  const dark = smoothstep(0.55, 0.15, daylight);
  const glow = kind.y;
  if (species === 'squid') {
    // Colour runs over it in waves.
    const wave = sin(p.x.mul(2.6).sub(seaTime.mul(3.1)).add(mottle.r.mul(5))).mul(0.5).add(0.5).pow(3);
    skin = skin.add(mix(color('#ff3b4e'), color('#7fd8ff'), sin(seaTime.mul(0.37)).mul(0.5).add(0.5)).mul(wave).mul(glow).mul(dark.mul(0.5).add(0.12)));
  } else if (species === 'ray') {
    const stars = smoothstep(0.35, 0.12, texture(noiseTexture(), p.xz.mul(0.16)).g);
    skin = skin.add(color('#4fd0ff').mul(stars).mul(glow).mul(dark).mul(1.8));
  } else skin = skin.add(own.mul(glow).mul(dark.mul(0.75).add(0.25)));
  m.colorNode = mix(openSea(way), skin, through(far, species === 'angler' ? 0.5 : 0.72));
  return m;
}

const MAKE: Record<Species, () => Flesh> = { whale, ray, eel, squid, angler };

export class Creatures {
  readonly group = new THREE.Group();
  private readonly pools: Record<Species, { body: THREE.Group; inner: THREE.Object3D; id: number }[]>;

  constructor() {
    const halo = new THREE.SpriteNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
    const r = length(positionGeometry.xy).mul(2);
    const pulse = sin(seaTime.mul(1.3)).mul(0.25).add(0.75);
    halo.colorNode = vec3(0.25, 0.95, 0.85).mul(r.mul(-5).exp().sub(Math.exp(-5)).max(0)).mul(pulse).mul(through(length(positionWorld.sub(cameraPosition)), 0.5));
    this.pools = Object.fromEntries((Object.keys(MAKE) as Species[]).map((species) => {
      const [g, m] = [MAKE[species]().build(), hide(species)];
      return [species, Array.from({ length: TUNING.wildlife.most }, () => {
        const inner = new THREE.Group();
        const mesh = new THREE.Mesh(g, m);
        mesh.frustumCulled = false;
        inner.add(mesh);
        if (species === 'angler') {
          const light = new THREE.Sprite(halo as unknown as THREE.SpriteMaterial);
          light.position.set(...LURE);
          light.scale.setScalar(2);
          light.renderOrder = 7;
          inner.add(light);
        }
        const body = new THREE.Group();
        body.visible = false;
        body.add(inner);
        this.group.add(body);
        return { body, inner, id: 0 };
      })];
    })) as unknown as typeof this.pools;
  }

  update(wild: Creature[], dt: number): void {
    for (const [species, pool] of Object.entries(this.pools)) {
      const here = wild.filter((w) => w.species === species);
      for (const slot of pool) if (!here.some((w) => w.id === slot.id)) Object.assign(slot, { id: 0 }).body.visible = false;
      for (const w of here) {
        let slot = pool.find((s) => s.id === w.id);
        if (!slot) {
          slot = pool.find((s) => !s.id);
          if (!slot) continue;
          slot.id = w.id;
          slot.inner.rotation.y = 0;
        }
        slot.body.visible = true;
        slot.body.position.set(w.x, w.y, w.z);
        slot.body.rotation.set(0, -w.heading, w.pitch, 'YZX');
        slot.body.scale.setScalar(w.size);
        // A squid looks with its arms towards you, and leaves the other way round.
        if (species === 'squid') slot.inner.rotation.y = ease(slot.inner.rotation.y, w.afraid ? Math.PI : 0, 3, dt);
      }
    }
  }
}
