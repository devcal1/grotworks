/** What is round Grand Pompington: villages, woods, windmills, roads and barges, and the hills that people watch from. Nothing here can be hit, so only the browsers know of it. */
import * as THREE from 'three/webgpu';
import { attribute, cameraViewMatrix, float, Fn, fract, fwidth, mix, normalize, positionGeometry, positionWorld, sin, smoothstep, texture, uniformArray, varying, vec2, vec3, vec4 } from 'three/tsl';
import { AVENUES, bent, type Building, CITY, type Kind, LANDMARKS, riverAt, wet } from '../../sim/city.ts';
import { HOLDS, JUDGES, type Score } from '../score.ts';
import { blastLight } from './blasts.ts';
import { through } from './cityscape.ts';
import { shade, time } from './heights.ts';
import { noiseTexture } from './noise.ts';

type Scalar = THREE.Node<'float'>;
type Vec = THREE.Node<'vec3'>;
type Flat = THREE.Node<'vec2'>;
type Spot = { x: number; z: number };

/** Kinds that the city's own plan knows nothing of. */
export type Look = Kind | 'stall' | 'mill';
export type Stands = Omit<Building, 'kind'> & { kind: Look };

function lucky(seed: number): () => number {
  let s = seed;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/** The avenues, once they are roads. */
const ROADS: Spot[][] = Array.from({ length: AVENUES }, (_, i) => {
  const from = bent(1318, (i / AVENUES) * Math.PI * 2);
  const [r0, a0] = [Math.hypot(from.x, from.z), Math.atan2(from.z, from.x)];
  return Array.from({ length: 90 }, (_, k) => {
    const r = r0 + k * 68;
    const a = a0 + 0.1 * (Math.sin((r - r0) / 830 + i * 1.7) - Math.sin(i * 1.7)) + 0.03 * Math.sin((r - r0) / 260);
    return { x: Math.cos(a) * r, z: Math.sin(a) * r };
  });
});

/** Half the width of a hill, and how high it goes. */
const [WIDE, TALL] = [230, 58];
/** Cards across and up each hill, and metres between one and the next. */
const [ACROSS, UP, EACH] = [20, 28, 5.6];
/** The hills, clear of the roads and the river. `way` is out from the city, which is up for whoever reads them. */
export const HILLS: (Spot & { way: number })[] = Array.from({ length: AVENUES }, (_, i) => {
  const { x, z } = bent(1560, ((i + 0.5) / AVENUES) * Math.PI * 2);
  return { x, z, way: Math.atan2(z, x) };
}).filter(({ x, z }) => !wet(x, z, 190) && ROADS.every((road) => road.every((p) => Math.hypot(p.x - x, p.z - z) > 170))).slice(0, JUDGES);
/** Steeper towards the city, for the view. `u` is along it and `v` away from the city. */
const rise = (u: number, v: number) => {
  const r = Math.hypot(u / WIDE, v / WIDE);
  return TALL * Math.exp(-((u / 125) ** 2) - ((v - 60) / 95) ** 2) * Math.max(0, 1 - r ** 4) - 1.5 * Math.min(1, r) ** 6;
};
const nearHill = (x: number, z: number) => HILLS.some((h) => Math.hypot(h.x - x, h.z - z) < WIDE);

export function countryside(): Stands[] {
  const luck = lucky(77);
  const any = (a: number, b: number) => a + luck() * (b - a);
  const all: Stands[] = [];
  const put = (kind: Look, x: number, z: number, turn: number, wide: number, deep: number, high: number, clear = 14) => {
    if (!wet(x, z, clear) && !nearHill(x, z)) all.push({ kind, x, z, turn, wide, deep, high, luck: luck() });
  };
  const tree = (x: number, z: number, big = 1) => put('tree', x, z, luck() * 6, any(7, 12) * big, 0, any(8, 14) * big, 6);
  // Villages, along the roads, with a church each and a mill if they have been good.
  for (const [i, road] of ROADS.entries()) for (const at of [16 + ((i * 5) % 9), 48 + ((i * 11) % 24)]) {
    for (let k = -5; k <= 5; k++) for (const side of [-1, 1]) {
      if (luck() < 0.22) continue;
      const [p, q] = [road[at + k]!, road[at + k + 1]!];
      const way = Math.atan2(q.z - p.z, q.x - p.x);
      for (let row = 0; row < (Math.abs(k) < 3 ? 2 : 1); row++) for (const step of [0.25, 0.7]) {
        const out = side * (19 + row * 38 + any(-3, 3));
        put(luck() < 0.25 ? 'terrace' : 'house', p.x + (q.x - p.x) * step - Math.sin(way) * out, p.z + (q.z - p.z) * step + Math.cos(way) * out, -way + (side > 0 ? Math.PI : 0), any(12, 20), any(10, 14), any(5, 8));
        if (luck() < 0.7) tree(p.x + (q.x - p.x) * step - Math.sin(way) * (out + side * 16), p.z + (q.z - p.z) * step + Math.cos(way) * (out + side * 16), 0.7);
      }
    }
    const [p, q] = [road[at]!, road[at + 1]!];
    const way = Math.atan2(q.z - p.z, q.x - p.x);
    put('spire', p.x - Math.sin(way) * 95, p.z + Math.cos(way) * 95, -way, 17, 34, 15);
    if (i % 2) put('mill', p.x + Math.sin(way) * 170, p.z - Math.cos(way) * 170, any(0, 6), 11, 11, 19);
  }
  // Woods, and a line of poplars down both sides of each road out.
  for (let i = 0; i < 74; i++) {
    const [r, a] = [any(1750, 7600), any(0, Math.PI * 2)];
    const [x, z] = [Math.cos(a) * r, Math.sin(a) * r];
    const [long, wide, lies] = [any(60, 210), any(40, 90), any(0, 3)];
    if (ROADS.some((road) => road.some((p) => Math.hypot(p.x - x, p.z - z) < 130))) continue;
    for (let k = 0; k < 46; k++) {
      const [b, d] = [any(0, Math.PI * 2), Math.sqrt(luck())];
      const [u, v] = [Math.cos(b) * d * long, Math.sin(b) * d * wide];
      tree(x + u * Math.cos(lies) - v * Math.sin(lies), z + u * Math.sin(lies) + v * Math.cos(lies), 1.25);
    }
  }
  for (const road of ROADS) for (let k = 0; k < 14; k++) for (const side of [-1, 1]) {
    const [p, q] = [road[k]!, road[k + 1]!];
    const way = Math.atan2(q.z - p.z, q.x - p.x);
    put('tree', p.x - Math.sin(way) * side * 13, p.z + Math.cos(way) * side * 13, 0, 5, 0, 15, 4);
  }
  // It is market day in the square.
  for (let i = 0; i < 64; i++) {
    const { x, z } = bent(i % 2 ? 97 : 80, (i / 64) * Math.PI * 2);
    if (LANDMARKS.every((m) => Math.hypot(x - m.x, z - m.z) > m.clear) && !wet(x, z, 6)) all.push({ kind: 'stall', x, z, turn: any(0, 6), wide: any(4, 6), deep: any(3, 4.5), high: 2.6, luck: luck() });
  }
  return all;
}

const hashed = (p: Flat): Scalar => fract(sin(p.dot(vec2(127.1, 311.7))).mul(43758.5453));
const tones = { wheat: vec3(0.6, 0.42, 0.13), straw: vec3(0.62, 0.52, 0.28), grass: vec3(0.23, 0.32, 0.09), kale: vec3(0.13, 0.23, 0.08), plough: vec3(0.3, 0.19, 0.12), mustard: vec3(0.68, 0.55, 0.08) };
/** Fields, from above: no two the same shape, each with something of its own in it and a hedge round it. */
export const fields = (p: Vec): Vec => Fn(() => {
  // Gently bent, as lanes are, or it would be graph paper.
  const q = vec2(p.x.add(sin(p.z.div(710)).mul(120)).add(sin(p.z.div(263).add(p.x.div(900))).mul(28)), p.z.add(sin(p.x.div(930).add(1)).mul(190)).add(sin(p.x.div(310).add(p.z.div(700))).mul(34))).toVar();
  // How much ground there is to one dot, which says how much of this is worth drawing.
  const dot = max2(fwidth(q)).toVar();
  const row = q.y.div(175).floor();
  const long = hashed(vec2(row, 3)).mul(150).add(210);
  const along = q.x.div(long).add(hashed(vec2(row, 9)).mul(7));
  const id = vec2(along.floor(), row);
  const [kind, own] = [hashed(id), hashed(id.add(17.3))];
  const crop = kind.lessThan(0.2).select(tones.wheat, kind.lessThan(0.34).select(tones.straw, kind.lessThan(0.6).select(tones.grass, kind.lessThan(0.76).select(tones.kale, kind.lessThan(0.92).select(tones.plough, tones.mustard))))) as unknown as Vec;
  // Up and down, or across, as whoever ploughs it likes.
  const lines = sin(own.lessThan(0.5).select(q.x, q.y).mul(0.85)).mul(0.13).mul(smoothstep(4, 1.2, dot));
  const off = fract(along).sub(0.5).abs().oneMinus().sub(0.5).mul(long).min(fract(q.y.div(175)).sub(0.5).abs().oneMinus().sub(0.5).mul(175));
  const hedge = smoothstep(dot.max(1).add(3.5), 3, off).mul(smoothstep(60, 12, dot));
  const lumps = texture(noiseTexture(), p.xz.div(46));
  const grown = crop.mul(own.mul(0.35).add(0.82)).mul(lines.add(1));
  const field = mix(mix(vec3(0.38, 0.33, 0.13), grown, smoothstep(260, 60, dot)), vec3(0.055, 0.1, 0.035).mul(lumps.b.add(0.6)), hedge.mul(0.9));
  // And here and there it is too wet, or too steep, or somebody's uncle's.
  const wood = smoothstep(0.7, 0.72, texture(noiseTexture(), p.xz.div(9000).add(0.21)).b.add(lumps.r.sub(0.5).mul(0.06)));
  return mix(field, vec3(0.075, 0.13, 0.045).mul(lumps.b.mul(1.2).add(0.4)), wood);
})() as Vec;
const max2 = (v: Flat): Scalar => v.x.max(v.y);

/** Roads that go on after the avenues stop, over whatever is in the way. */
export function buildRoads(): THREE.Mesh {
  const [at, index]: [number[], number[]] = [[], []];
  for (const road of ROADS) {
    const from = at.length / 3;
    for (const [k, p] of road.entries()) {
      const [a, b] = [road[Math.max(0, k - 1)]!, road[Math.min(road.length - 1, k + 1)]!];
      const way = Math.atan2(b.z - a.z, b.x - a.x);
      const half = k < 3 ? 8 : 5.5;
      for (const s of [-1, 1]) at.push(p.x - Math.sin(way) * half * s, 0.4, p.z + Math.cos(way) * half * s);
      if (k) index.push(from + k * 2 - 2, from + k * 2 - 1, from + k * 2, from + k * 2, from + k * 2 - 1, from + k * 2 + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(at.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  g.setIndex(index);
  const material = new THREE.MeshLambertNodeMaterial({ side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -30 });
  const worn = texture(noiseTexture(), positionWorld.xz.div(37)).b;
  material.colorNode = vec3(0.5, 0.4, 0.27).mul(worn.mul(0.4).add(0.75)).mul(shade(positionWorld));
  material.emissiveNode = vec3(0.4, 0.32, 0.2).mul(blastLight(positionWorld, vec3(0, 1, 0)));
  material.outputNode = through();
  const mesh = new THREE.Mesh(g, material);
  mesh.frustumCulled = false;
  return mesh;
}

/** The hills themselves, of the same stuff as the ground. */
export function buildHills(ground: THREE.Material): THREE.Group {
  const group = new THREE.Group();
  for (const h of HILLS) {
    const g = new THREE.PlaneGeometry(WIDE * 2, WIDE * 2, 36, 36).rotateX(-Math.PI / 2);
    const p = g.getAttribute('position');
    const [c, s] = [Math.cos(h.way), Math.sin(h.way)];
    for (let i = 0; i < p.count; i++) {
      const [v, u] = [p.getX(i), p.getZ(i)];
      p.setXYZ(i, h.x + v * c - u * s, rise(u, v), h.z + v * s + u * c);
    }
    g.computeVertexNormals();
    group.add(new THREE.Mesh(g, ground));
  }
  return group;
}

/** Glyphs of a card stunt, 0 to 10, a dot to a card. */
function glyphs(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = [ACROSS * 11, UP];
  const c = canvas.getContext('2d')!;
  c.fillStyle = '#000';
  c.fillRect(0, 0, canvas.width, UP);
  c.fillStyle = '#fff';
  c.textAlign = 'center';
  for (let n = 0; n <= 10; n++) {
    c.save();
    c.translate((n + 0.5) * ACROSS, UP - 3);
    c.scale(n === 10 ? 0.62 : 1.06, 1);
    c.font = '900 31px Arial, Helvetica, sans-serif';
    c.fillText(String(n), 0, 0);
    c.restore();
  }
  const t = new THREE.CanvasTexture(canvas);
  t.flipY = false;
  t.generateMipmaps = false;
  t.minFilter = t.magFilter = THREE.NearestFilter;
  return t;
}

const COATS = ['#a8322a', '#2f5f8a', '#c98a24', '#5c7a34', '#7a4a86', '#d6c8a4', '#3a3440', '#b8603a'];

/** Everybody who has come to watch, and what they think of it. */
export class Crowd {
  readonly mesh: THREE.Mesh;
  /** For each hill, what it says and since when. */
  private readonly says = Array.from({ length: JUDGES }, () => new THREE.Vector4(0, 1e6, 0, 0));

  constructor() {
    const g = new THREE.InstancedBufferGeometry();
    const [at, normal, part]: [number[], number[], number[]] = [[], [], []];
    const add = (from: THREE.BufferGeometry, what: number) => {
      const loose = from.index ? from.toNonIndexed() : from;
      at.push(...loose.getAttribute('position').array);
      normal.push(...loose.getAttribute('normal').array);
      for (let i = 0; i < loose.getAttribute('position').count; i++) part.push(what);
    };
    // Along the hill, up, and away from the city: a body, a head, and a hat or not.
    add(new THREE.CylinderGeometry(0.7, 1.15, 2.6, 5).translate(0, 1.3, 0), 0);
    add(new THREE.SphereGeometry(0.85, 6, 4).translate(0, 3.2, 0), 1);
    add(new THREE.PlaneGeometry(EACH * 0.95, EACH * 0.95).rotateX(-Math.PI / 2), 2);
    g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
    g.setAttribute('part', new THREE.Float32BufferAttribute(part, 1));
    const [seats, cards]: [number[], number[]] = [[], []];
    const luck = lucky(5);
    for (const [n, h] of HILLS.entries()) for (let i = 0; i < ACROSS; i++) for (let k = 0; k < UP; k++) {
      const [u, v] = [(i + 0.5 - ACROSS / 2) * EACH, (k + 0.5 - UP / 2) * EACH];
      const [c, s] = [Math.cos(h.way), Math.sin(h.way)];
      seats.push(h.x + v * c - u * s, rise(u, v), h.z + v * s + u * c, luck());
      cards.push(i, k, n, h.way);
    }
    g.setAttribute('seat', new THREE.InstancedBufferAttribute(new Float32Array(seats), 4));
    g.setAttribute('card', new THREE.InstancedBufferAttribute(new Float32Array(cards), 4));
    g.instanceCount = seats.length / 4;

    const material = new THREE.MeshLambertNodeMaterial({ side: THREE.DoubleSide });
    const [seat, card] = [attribute<'vec4'>('seat', 'vec4'), attribute<'vec4'>('card', 'vec4')];
    const what = attribute<'float'>('part', 'float');
    const says = uniformArray<'vec4'>(this.says, 'vec4').element(card.z.toInt()) as THREE.Node<'vec4'>;
    const isCard = what.greaterThan(1.5);
    // From the front row to the back, and not quite together.
    const since = time.sub(says.y).sub(card.y.div(UP).mul(0.9)).sub(seat.w.mul(0.35));
    const open = smoothstep(0, 0.3, since).mul(smoothstep(HOLDS + 0.3, HOLDS, since));
    const [cos, sine] = [card.w.cos(), card.w.sin()];
    const turned = (v: Vec): Vec => vec3(v.z.mul(cos).sub(v.x.mul(sine)), v.y, v.z.mul(sine).add(v.x.mul(cos)));
    // While there is nothing to mark they send a wave round, and jump about if it was good.
    const wave = sin(card.x.mul(0.3).add(card.y.mul(0.05)).sub(time.mul(1.4)).add(card.z.mul(2))).max(0).pow(10).mul(1.6);
    const glee = sin(time.mul(11).add(seat.w.mul(40))).abs().mul(says.x.sub(6).max(0)).mul(0.35).mul(open);
    const body = positionGeometry.mul(vec3(1, seat.w.mul(0.3).add(0.85), 1)).add(vec3(0, wave.add(glee), 0));
    // Held up over the head, and tipped to face whoever is over the city.
    const held = vec3(positionGeometry.x.mul(open), positionGeometry.z.mul(0.34).mul(open).add(4.7), positionGeometry.z.mul(open));
    material.positionNode = turned(isCard.select(held, body) as unknown as Vec).add(seat.xyz);
    const facing = isCard.select(vec3(0, 0.95, -0.32), attribute<'vec3'>('normal', 'vec3')) as unknown as Vec;
    const outward = varying(turned(facing)) as Vec;
    material.normalNode = normalize(cameraViewMatrix.mul(vec4(normalize(outward), 0)).xyz);
    const cell = varying(vec2(card.x.add(0.5).add(says.x.mul(ACROSS)).div(ACROSS * 11), float(UP - 0.5).sub(card.y).div(UP))) as Flat;
    const ink = texture(glyphs(), cell).level(float(0)).r;
    const which = varying(what) as Scalar;
    const own = varying(seat.w) as Scalar;
    const coat = COATS.reduce<Vec>((so, hex, i) => { const { r, g: green, b } = new THREE.Color(hex); return own.mul(COATS.length).greaterThan(i).select(vec3(r, green, b), so) as unknown as Vec; }, vec3(0));
    const face = mix(vec3(0.24, 0.42, 0.13), vec3(0.42, 0.5, 0.2), fract(own.mul(7)));
    const paper = mix(vec3(0.95, 0.9, 0.76), vec3(0.5, 0.03, 0.03), smoothstep(0.4, 0.6, ink)).mul(fract(own.mul(13)).mul(0.12).add(0.9));
    const paint = which.greaterThan(1.5).select(paper, which.greaterThan(0.5).select(face, coat)) as unknown as Vec;
    material.colorNode = paint.mul(shade(positionWorld));
    material.emissiveNode = paint.mul(blastLight(positionWorld, vec3(0, 1, 0)).add(which.greaterThan(1.5).select(float(0.35), float(0.05))));
    material.outputNode = through();
    this.mesh = new THREE.Mesh(g, material);
    this.mesh.frustumCulled = false;
  }

  /** What was thought of the last one, if anybody still has their card up. */
  show(score: Score | null): void {
    for (const [i, s] of this.says.entries()) s.set(score?.marks[i] ?? 0, score ? score.at + i * 0.3 : 1e6, 0, 0);
  }
}

/** Barges, which have been told to expect a war and are not going to be made late by it. */
export class Barges {
  readonly mesh: THREE.InstancedMesh;
  constructor() {
    const parts: [THREE.BufferGeometry, string][] = [
      [new THREE.BoxGeometry(20, 2.6, 6).translate(-1, 1.3, 0), '#4a3426'], [new THREE.ConeGeometry(3, 5, 4).rotateY(Math.PI / 4).rotateZ(-Math.PI / 2).scale(1, 0.6, 1.4).translate(11.4, 1.4, 0), '#4a3426'],
      [new THREE.BoxGeometry(5, 2.4, 4.4).translate(-7, 3.6, 0), '#a8452e'], [new THREE.BoxGeometry(8, 1.4, 4.6).translate(1.6, 3, 0), '#c9a45c'], [new THREE.BoxGeometry(0.5, 13, 0.5).translate(6.4, 8, 0), '#3a2a20'],
      [new THREE.BoxGeometry(9, 8, 0.3).translate(1.8, 9, 0).rotateY(0.12), '#d9cfb4'],
    ];
    const [at, normal, colour]: [number[], number[], number[]] = [[], [], []];
    for (const [from, hex] of parts) {
      const g = from.toNonIndexed();
      at.push(...g.getAttribute('position').array);
      normal.push(...g.getAttribute('normal').array);
      const c = new THREE.Color(hex);
      for (let i = 0; i < g.getAttribute('position').count; i++) colour.push(c.r, c.g, c.b);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(normal, 3));
    g.setAttribute('tone', new THREE.Float32BufferAttribute(colour, 3));
    const material = new THREE.MeshLambertNodeMaterial();
    material.colorNode = attribute<'vec3'>('tone', 'vec3').mul(shade(positionWorld));
    material.emissiveNode = attribute<'vec3'>('tone', 'vec3').mul(blastLight(positionWorld, vec3(0, 1, 0)));
    material.outputNode = through();
    this.mesh = new THREE.InstancedMesh(g, material, 18);
    this.mesh.frustumCulled = false;
  }
  update(clock: number): void {
    const [LONG, m] = [5200, new THREE.Matrix4()];
    for (let i = 0; i < this.mesh.count; i++) {
      const way = i % 2 ? 1 : -1;
      const on = (((i * 419 + clock * (2 + (i % 5) * 0.4)) % LONG) + LONG) % LONG;
      const x = way * (on - LONG / 2);
      const slope = (riverAt(x + 4) - riverAt(x - 4)) / 8;
      m.makeRotationY(-Math.atan2(slope * way, way)).setPosition(x, 0, riverAt(x) + way * CITY.river * 0.2);
      this.mesh.setMatrixAt(i, m);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
