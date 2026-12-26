/**
 * What happens outside the aeroplane because of what is dropped out of her, besides the bangs themselves: bombs on the way down, what
 * each landmark does when it goes, and what the city sends back. Everything is worked out from the clock, so that all browsers see the same.
 */
import * as THREE from 'three/webgpu';
import { attribute, cameraProjectionMatrix, exp, float, fract, max, mix, modelViewMatrix, positionGeometry, smoothstep, uniform, uniformArray, uv, varying, vec3, vec4 } from 'three/tsl';
import { fallenTo, landing, SPECIAL } from '../../sim/bombs.ts';
import { LANDMARKS } from '../../sim/city.ts';
import type { Plane } from '../../sim/raid.ts';
import { TUNING } from '../../tuning.ts';
import { zoomed } from './blasts.ts';
import { time } from './heights.ts';
import { BRASS, IRON, Timber, WOOD } from './timber.ts';

type Scalar = THREE.Node<'float'>;
type Vec = THREE.Node<'vec3'>;

const F = TUNING.raid.flak;
/** Rockets, and sparks in each. They go up for a minute. */
const [ROCKETS, STARS, LASTS] = [190, 72, 60];
const TOAST = 340;
const COINS = 420;
const PUFFS = 26;

/** Adds light to what is behind, and hides none of it. */
const glowing = { transparent: true, depthWrite: false, depthTest: false, fog: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor } as const;

/** Many little squares that face the eye. */
function squares(many: number, luck: (i: number) => number[]): THREE.InstancedBufferGeometry {
  const g = new THREE.InstancedBufferGeometry();
  const quad = new THREE.PlaneGeometry(1, 1);
  g.setIndex(quad.index);
  g.setAttribute('position', quad.getAttribute('position'));
  g.setAttribute('uv', quad.getAttribute('uv'));
  g.setAttribute('luck', new THREE.InstancedBufferAttribute(new Float32Array(Array.from({ length: many }, (_, i) => luck(i)).flat()), 4));
  g.instanceCount = many;
  return g;
}
const mesh = (g: THREE.BufferGeometry, m: THREE.Material, order: number) => Object.assign(new THREE.Mesh(g, m), { frustumCulled: false, renderOrder: order });
/** Puts a square of some width at `place`, no smaller than can be seen, and says how much it had to be grown. */
function facing(material: THREE.NodeMaterial, place: Vec, wide: Scalar, on: THREE.Node<'bool'>): Scalar {
  const seen = modelViewMatrix.mul(vec4(place, 1));
  const shown = max(wide, seen.z.negate().mul(3.2).div(zoomed).div(1000));
  material.vertexNode = cameraProjectionMatrix.mul(seen.add(vec4(positionGeometry.xy.mul(shown).mul(on.select(float(1), float(0))), 0, 0)));
  return wide.div(shown);
}
const round = smoothstep(1, 0, uv().sub(0.5).length().mul(2)) as Scalar;
/** All the colours there are, by a number from 0 to 1. */
const rainbow = (h: Scalar): Vec => vec3(h, h.add(0.667), h.add(0.333)).fract().mul(6).sub(3).abs().sub(1).clamp(0, 1).pow(1.6).mul(0.97).add(0.03) as unknown as Vec;

export class Shows {
  /** For the scene of solid things. */
  readonly solid = new THREE.Group();
  /** For the scene of fire and smoke. */
  readonly bright = new THREE.Group();
  /** When each of LANDMARKS went, or long from now. */
  private readonly when = uniformArray<'float'>(LANDMARKS.map(() => 1e6), 'float');
  private readonly bombs: THREE.InstancedMesh[];
  private readonly beams: THREE.Mesh[];
  private readonly puffs: THREE.InstancedBufferAttribute;
  private readonly held = uniform(0);
  /** Which way each light points, eased. */
  private readonly ways: THREE.Vector3[];

  constructor(painted: THREE.Material) {
    this.bombs = [0, 1, 2, 3].map((kind) => {
      const m = new THREE.InstancedMesh(bombShape(kind), painted, 8);
      m.frustumCulled = false;
      m.count = 0;
      return m;
    });
    this.solid.add(...this.bombs);
    const lights = Array.from({ length: LIGHTS }, (_, i) => this.beam(i));
    this.beams = lights;
    this.ways = lights.map(() => new THREE.Vector3(0, 1, 0));
    const smoke = this.smoke();
    this.puffs = smoke.where;
    this.bright.add(this.rockets(), this.toast(), this.coins(), smoke.mesh, ...lights);
  }

  /** The fireworks factory: everything it has, all at once, in every colour. */
  private rockets(): THREE.Mesh {
    const { x, z } = LANDMARKS[0]!;
    // Which rocket, which of its stars, and two of chance.
    const g = squares(ROCKETS * STARS, (i) => [Math.floor(i / STARS) / ROCKETS, (i % STARS) / STARS, Math.random(), Math.random()]);
    const m = new THREE.MeshBasicNodeMaterial(glowing);
    const l = attribute<'vec4'>('luck', 'vec4');
    const own = (n: number) => fract(l.x.mul(n * 127.1).sin().mul(4375.85)) as Scalar;
    const age = time.sub(this.when.element(0));
    // Most go early, and the last few when everybody thought it was over.
    const since = age.sub(l.x.pow(1.35).mul(LASTS)).sub(own(1).mul(0.6));
    const climbs = own(2).mul(1.1).add(1.1);
    const top = own(3).mul(620).add(180);
    const [way, lean] = [own(4).mul(6.283), own(5).mul(330)];
    const open = since.sub(climbs);
    const going = since.clamp(0, 1000).min(climbs).div(climbs);
    const from = vec3(way.cos().mul(lean).mul(going).add(x), going.mul(float(2).sub(going)).mul(top).add(8), way.sin().mul(lean).mul(going).add(z));
    const [turn, up] = [l.y.mul(397).add(l.z), l.w.mul(2).sub(1)];
    const flat = up.mul(up).oneMinus().sqrt();
    // Balls, rings, and those that only fizz.
    const kind = own(6);
    const ball = vec3(turn.cos().mul(flat), up, turn.sin().mul(flat));
    const ring = vec3(turn.cos(), turn.sin().mul(own(7).sub(0.5)), turn.sin());
    const flies = kind.lessThan(0.66).select(ball, ring).mul(own(8).mul(130).add(115)).mul(kind.lessThan(0.66).select(l.z.mul(0.25).add(0.8), float(1)));
    const t = open.max(0);
    const place = from.add(flies.mul(t.mul(-1.7).exp().oneMinus())).sub(vec3(0, t.mul(t).mul(5), 0)) as Vec;
    // On the way up its stars are its tail.
    const tail = l.y.mul(0.34).mul(l.z);
    const rising = from.sub(vec3(0, tail.mul(170), 0)) as Vec;
    const lives = own(9).mul(1.3).add(1.9);
    const burst = open.greaterThan(0);
    const left = burst.select(open.div(lives).oneMinus().clamp(0, 1), tail.mul(3).oneMinus().clamp(0, 1).mul(0.32));
    const on = since.greaterThan(0).and(open.lessThan(lives)).and(age.lessThan(LASTS + 9));
    const small = facing(m, burst.select(place, rising) as Vec, float(13), on);
    const twinkle = open.mul(l.z.mul(20).add(17)).add(l.w.mul(40)).sin().mul(0.5).add(0.5);
    const strength = varying(left.pow(0.7).mul(mix(float(1), twinkle, smoothstep(0.3, 0.8, open.div(lives)))).mul(small)) as Scalar;
    const hue = varying(own(10).add(kind.greaterThan(0.85).select(l.z.mul(0.35), float(0))).fract()) as Scalar;
    const flash = varying(exp(open.max(0).mul(-9)).mul(burst.select(float(1), float(0)))) as Scalar;
    const [core, halo] = [round.pow(5), round.pow(1.6).mul(0.35)];
    m.fragmentNode = vec4(rainbow(hue).mul(core.add(halo)).add(vec3(1, 0.9, 0.75).mul(core.mul(0.1).add(flash))).mul(strength).mul(13), 0);
    return mesh(g, m, 6);
  }

  /** The cheese vaults: what goes up as cheese comes down as toast. */
  private toast(): THREE.Mesh {
    const { x, z } = LANDMARKS[2]!;
    const g = squares(TOAST, () => Array.from({ length: 4 }, Math.random));
    const m = new THREE.MeshBasicNodeMaterial(glowing);
    const l = attribute<'vec4'>('luck', 'vec4');
    const age = time.sub(this.when.element(2)).sub(l.w.mul(2.2));
    const [way, out] = [l.x.mul(6.283), l.y.sqrt().mul(24).add(1)];
    const up = l.z.mul(62).add(66);
    // It is light stuff, and comes down more slowly than it went up.
    const drag = age.mul(-0.16).exp().oneMinus().div(0.16);
    const place = vec3(way.cos().mul(out).mul(drag).add(x), up.add(56).mul(drag).sub(age.mul(56)).add(20), way.sin().mul(out).mul(drag).add(z)) as Vec;
    const on = age.greaterThan(0).and(place.y.greaterThan(2)).and(age.lessThan(40));
    const small = facing(m, place, l.w.mul(9).add(6), on);
    const flicker = varying(age.mul(l.z.mul(9).add(6)).add(l.x.mul(50)).sin().mul(0.35).add(0.75).mul(small).mul(age.mul(-0.05).exp())) as Scalar;
    m.fragmentNode = vec4(mix(vec3(1, 0.16, 0.02), vec3(1, 0.66, 0.12), round.pow(1.5)).mul(round.pow(1.4)).mul(flicker).mul(5.5), 0);
    return mesh(g, m, 6);
  }

  /** The Guildhall: all the fines and fees, going back to the people. */
  private coins(): THREE.Mesh {
    const { x, z } = LANDMARKS[5]!;
    const g = squares(COINS, () => Array.from({ length: 4 }, Math.random));
    const m = new THREE.MeshBasicNodeMaterial(glowing);
    const l = attribute<'vec4'>('luck', 'vec4');
    const age = time.sub(this.when.element(5)).sub(1.2);
    const [way, out] = [l.x.mul(6.283), l.y.sqrt().mul(70)];
    const drag = age.mul(-0.2).exp().oneMinus().div(0.2);
    const place = vec3(way.cos().mul(out).mul(drag).add(x), l.z.mul(210).add(150).mul(drag).sub(age.mul(age.min(9)).mul(4.2)).add(30), way.sin().mul(out).mul(drag).add(z)) as Vec;
    const on = age.greaterThan(0).and(place.y.greaterThan(2)).and(age.lessThan(45));
    const small = facing(m, place, float(7), on);
    // Each shines when it is turned towards the sun.
    const glint = varying(age.mul(l.w.mul(7).add(5)).add(l.x.mul(90)).sin().max(0).pow(5).add(0.12).mul(small)) as Scalar;
    m.fragmentNode = vec4(vec3(1, 0.72, 0.22).mul(round.pow(3).mul(9)).mul(glint), 0);
    return mesh(g, m, 6);
  }

  /** Clockwork shells: a flash, and a round of dirty smoke that hangs about. */
  private smoke(): { mesh: THREE.Mesh; where: THREE.InstancedBufferAttribute } {
    const g = squares(PUFFS, () => Array.from({ length: 4 }, Math.random));
    const where = new THREE.InstancedBufferAttribute(new Float32Array(PUFFS * 4).fill(1e6), 4).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('puff', where);
    const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, depthTest: false, fog: false, premultipliedAlpha: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor });
    const [l, w] = [attribute<'vec4'>('luck', 'vec4'), attribute<'vec4'>('puff', 'vec4')];
    const age = time.sub(w.w);
    const wide = age.max(0).mul(-3).exp().oneMinus().mul(30).add(age.mul(2.4)).add(6);
    facing(m, w.xyz.add(vec3(age.mul(5.5), 0, age.mul(3))) as unknown as Vec, wide as Scalar, age.greaterThan(0).and(age.lessThan(F.lingers)));
    const old = varying(age) as Scalar;
    const luck = varying(l) as THREE.Node<'vec4'>;
    const p = uv().sub(0.5).mul(2);
    // Lumps round its edge, a different lot on each.
    const a = p.y.atan(p.x);
    const edge = a.mul(3).add(luck.x.mul(6)).sin().mul(0.09).add(a.mul(7).add(luck.y.mul(6)).sin().mul(0.06)).add(0.76);
    const r = p.length().div(edge);
    const thick = smoothstep(1, 0.35, r).mul(smoothstep(F.lingers, 1.5, old)).mul(0.82);
    const lit = smoothstep(-0.9, 0.8, p.y.add(p.x.mul(0.5))).mul(0.32).add(0.1);
    const flash = exp(old.mul(-11));
    m.fragmentNode = vec4(vec3(1, 0.86, 0.74).mul(lit).mul(thick).add(vec3(16, 8, 2.4).mul(flash).mul(smoothstep(1.1, 0, r))), thick);
    return { mesh: mesh(g, m, 5), where };
  }

  private beam(i: number): THREE.Mesh {
    const g = new THREE.CylinderGeometry(LONG * 0.026, 3, LONG, 20, 1, true).translate(0, LONG / 2, 0);
    const m = new THREE.MeshBasicNodeMaterial({ ...glowing, side: THREE.DoubleSide });
    const along = varying(positionGeometry.y.div(LONG)) as Scalar;
    // Softer towards its sides than a cut-out cone would be.
    const normal = varying(modelViewMatrix.mul(vec4(positionGeometry.x, 0, positionGeometry.z, 0)).xyz) as Vec;
    const view = varying(modelViewMatrix.mul(vec4(positionGeometry, 1)).xyz) as Vec;
    // Whoever is in a beam sees along it, and is not blinded by it.
    const near = view.length().smoothstep(60, 700).mul(0.75).add(0.25);
    const face = normal.normalize().dot(view.normalize()).abs().pow(2).mul(near);
    m.fragmentNode = vec4(mix(vec3(1, 0.86, 0.6), vec3(1, 0.62, 0.4), this.held).mul(face).mul(along.oneMinus().pow(0.8).mul(0.2).add(0.025)).mul(this.held.mul(2.6).add(0.8)), 0);
    const b = mesh(g, m, 4);
    const at = (i / LIGHTS) * Math.PI * 2 + 0.4;
    b.position.set(Math.cos(at) * 980, 6, Math.sin(at) * 980);
    return b;
  }

  update(plane: Plane, eye: THREE.Vector3, dt: number): void {
    const { clock } = plane;
    const when = this.when.array as number[];
    for (const i of LANDMARKS.keys()) when[i] = plane.downs.find((d) => d.mark === i)?.at ?? 1e6;

    const at = new THREE.Matrix4();
    const count = [0, 0, 0, 0];
    for (const d of plane.drops) {
      if (clock < d.at || clock > d.at + landing(d).after) continue;
      const p = fallenTo(d, clock);
      const far = Math.hypot(p.x - eye.x, p.y - eye.y, p.z - eye.z);
      // It turns its nose down as it goes. Far off it is drawn larger than it is, or nobody would see where it went.
      const down = d.vy - TUNING.raid.bombs.gravity * (clock - d.at);
      const big = Math.max(1, Math.min(9, far / 95)) * (d.kind === SPECIAL ? 1.15 : 1);
      const turn = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, -Math.atan2(d.vz, d.vx), Math.atan2(down, Math.hypot(d.vx, d.vz)) + Math.PI / 2, 'YXZ'));
      if (d.kind === 1) turn.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(clock * 2 + d.seed * 9, clock, clock * 1.3)));
      const m = this.bombs[d.kind]!;
      if (count[d.kind]! < 8) m.setMatrixAt(count[d.kind]!++, at.compose(new THREE.Vector3(p.x, p.y, p.z), turn, new THREE.Vector3(big, big, big)));
    }
    for (const [k, m] of this.bombs.entries()) {
      m.count = count[k]!;
      if (m.count) m.instanceMatrix.needsUpdate = true;
    }

    // The lights go looking about by themselves until somebody has seen her.
    this.held.value = plane.lit;
    const seen = plane.guess;
    for (const [i, b] of this.beams.entries()) {
      const idle = new THREE.Vector3(Math.sin(clock * 0.21 + i * 1.7) * 0.6, 1, Math.cos(clock * 0.17 + i * 2.3) * 0.6);
      // Not all of them are any good at it.
      const loose = (1 - plane.lit) * 60 + 6;
      const want = seen ? new THREE.Vector3(seen.x + Math.sin(clock * 0.9 + i * 2) * loose, seen.y, seen.z + Math.cos(clock * 0.8 + i * 3) * loose).sub(b.position) : idle;
      this.ways[i]!.lerp(want.normalize(), 1 - Math.exp(-dt * (seen ? 2.2 : 0.8))).normalize();
      b.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), this.ways[i]!);
      b.visible = plane.phase === 'flies' && Math.hypot(plane.x, plane.z) < 6000;
    }

    for (let i = 0; i < PUFFS; i++) {
      const s = plane.shells.at(-1 - i);
      this.puffs.setXYZW(i, s?.x ?? 0, s?.y ?? 0, s?.z ?? 0, s?.at ?? 1e6);
    }
    this.puffs.needsUpdate = true;
  }
}
const LIGHTS = 7;
const LONG = 2600;

/** Each kind of bomb, hanging by its tail, nose down, its middle at the origin. */
export function bombShape(kind: number): THREE.BufferGeometry {
  const t = new Timber(830 + kind);
  const at = (y = 0, rx = 0, ry = 0, rz = 0) => new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)).setPosition(0, y, 0);
  if (kind === 1) {
    // A crate, with somebody looking out of it.
    for (let k = 0; k < 4; k++) {
      const turn = new THREE.Matrix4().makeRotationY((k * Math.PI) / 2);
      for (const y of [-0.33, -0.11, 0.11, 0.33]) t.shape(new THREE.BoxGeometry(0.68, 0.16, 0.035).translate(0, y, 0.33), turn, '#96784f', WOOD, 0.4);
      t.shape(new THREE.BoxGeometry(0.07, 0.86, 0.07).translate(0.33, 0, 0.33), turn, '#6b5642', WOOD, 0.4);
    }
    for (const y of [-0.42, 0.42]) t.block([-0.35, y - 0.02, -0.35], [0.35, y + 0.02, 0.35], '#80694f');
    t.shape(new THREE.SphereGeometry(0.27, 12, 9), at(), '#d9c9a0', WOOD, 0.6);
    for (const [y, r] of [[0.22, 0.4], [-0.02, 2.2], [0.21, 4.1]] as const) t.shape(new THREE.ConeGeometry(0.045, 0.15, 6).rotateX(Math.PI / 2).translate(0, y, 0.4), at(0, 0, r), '#d8862a', WOOD, 0.4);
    return t.geometry();
  }
  if (kind === 2) {
    t.shape(new THREE.SphereGeometry(0.4, 20, 14), at(), '#8a3a34', IRON, 0.5);
    for (const rx of [0, Math.PI / 2]) t.shape(new THREE.TorusGeometry(0.4, 0.035, 6, 28), at(0, rx), '#a8742f', BRASS, 0.5);
    t.shape(new THREE.TorusGeometry(0.4, 0.035, 6, 28).rotateY(Math.PI / 2), at(), '#a8742f', BRASS, 0.5);
    return t.geometry();
  }
  const [r, long, colour, fins] = kind === SPECIAL ? [0.42, 1.55, '#3a3436', '#a8742f'] : [0.21, 1.25, '#3e4a3f', '#a8322a'];
  t.shape(new THREE.CapsuleGeometry(r!, long! - r! * 2, 8, 18), at(), colour!, IRON, 0.4);
  for (const turn of [0, Math.PI / 2]) t.shape(new THREE.BoxGeometry(r! * 2.1, r! * 1.3, 0.025).translate(0, long! / 2 - r! * 0.1, 0), at(0, 0, turn), fins!, IRON, 0.4);
  if (kind === SPECIAL) {
    // It has a face, painted by somebody who meant it.
    for (const y of [-0.2, 0.28]) t.shape(new THREE.TorusGeometry(r! + 0.005, 0.028, 6, 26).rotateX(Math.PI / 2), at(y), '#a8742f', BRASS, 0.5);
    for (const a of [0, Math.PI]) for (const s of [-1, 1]) t.shape(new THREE.SphereGeometry(0.085, 10, 8).scale(1, 1.2, 0.4).translate(s * 0.14, 0.05, 0.395), at(0, 0, a), '#d9c9a0', WOOD, 0.5);
    for (const a of [0, Math.PI]) for (let k = -3; k <= 3; k++) t.shape(new THREE.ConeGeometry(0.035, 0.1, 4).rotateX(Math.PI).translate(Math.sin(k * 0.24) * 0.42, -0.07 - Math.abs(k) * -0.012, Math.cos(k * 0.24) * 0.42), at(0, 0, a), '#d9c9a0', WOOD, 0.5);
  }
  return t.geometry();
}
