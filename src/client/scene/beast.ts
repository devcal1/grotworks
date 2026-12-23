import * as THREE from 'three/webgpu';
import { abs, cameraPosition, color, exp, float, Fn, fract, length, mix, normalWorld, positionGeometry, positionWorld, sin, smoothstep, texture, uniform, varying, vec2, vec3 } from 'three/tsl';
import type { Hunter } from '../../sim/hunter.ts';
import { ease } from './goblin.ts';
import { noiseTexture } from './noise.ts';
import { openSea, seaTime, through } from './sea.ts';

/** Head to tail, as in porthole.ts, which draws the same creature on glass. */
const LONG = 17;

/**
 * The hunter as a diver meets it: a long dark shape that the water hides most of. In the world's
 * coordinates, its head at the origin and its body trailing towards -X.
 */
export class Beast {
  readonly group = new THREE.Group();
  private readonly bend = uniform(0);
  private gape = 0;
  private last: { heading: number; time: number } | null = null;

  constructor() {
    const { bend } = this;
    const noise = noiseTexture();
    const [long, round] = [72, 20];
    const g = new THREE.CylinderGeometry(1, 1, 1, round, long, true).rotateZ(-Math.PI / 2).translate(0.5, 0, 0);
    // Now x runs from 0 at the head to 1 at the tail, with a unit circle about it.
    const body = new THREE.MeshBasicNodeMaterial({ fog: false, side: THREE.DoubleSide });
    // Its head is made apart, so that it can open; the body begins inside the back of it.
    const part = positionGeometry.x.mul(0.89).add(0.11);
    const girthAt = (p: THREE.Node<'float'>) => smoothstep(-0.035, 0.12, p).mul(smoothstep(1.03, 0.1, p)).mul(1.22).mul(smoothstep(0.1, 0.27, p).mul(0.3).add(0.7)).add(0.02);
    const flank = (p: THREE.Node<'float'>) => sin(p.mul(LONG * 0.42).sub(seaTime.mul(2.1))).mul(p.mul(p)).mul(1.5).sub(bend.mul(p.mul(p)).mul(5));
    body.positionNode = Fn(() => {
      const [y, z] = [positionGeometry.y, positionGeometry.z];
      const wide = girthAt(part).toVar();
      // Deeper than broad, with a ridge of a fin and a tall ragged tail.
      const fin = smoothstep(0.2, 0.3, part).mul(smoothstep(0.52, 0.32, part)).mul(smoothstep(0.75, 1, y)).mul(1.15);
      const tail = smoothstep(0.82, 0.93, part).mul(smoothstep(1.01, 0.96, part)).mul(1.5);
      const ragged = sin(part.mul(210)).mul(0.12).add(1);
      const high = wide.mul(1.08).add(fin.mul(ragged)).add(tail.mul(ragged));
      return vec3(part.mul(-LONG), y.mul(high), z.mul(wide.mul(0.86)).add(flank(part)));
    })();
    const p = varying(part).toVar();
    const side = varying(positionGeometry.y).toVar();
    const sight = positionWorld.sub(cameraPosition).toVar();
    const far = length(sight).toVar();
    const way = sight.div(far).toVar();
    const hide = texture(noise, vec2(p.mul(2.7), side.mul(0.24))).a.mul(0.8).add(0.35);
    const facing = abs(normalWorld.normalize().dot(way));
    // Wet edges catch what light there is; close to, a lantern shows more than anyone wants.
    const rim = facing.oneMinus().pow(3).mul(openSea(vec3(0, 0.6, 0))).mul(0.5);
    const close = color('#5a4452').mul(hide).mul(facing).mul(float(1.3).div(far.mul(far).mul(0.09).add(1)));
    const beads = exp(length(vec2(fract(p.mul(LONG * 0.75)).sub(0.5).div(0.75), side.add(0.12).mul(1.3))).mul(-12)).mul(smoothstep(0.14, 0.2, p)).mul(smoothstep(0.85, 0.6, p));
    const pulse = sin(p.mul(LONG * 0.9).add(seaTime.mul(1.7))).mul(0.5).add(0.5).pow(2).mul(0.85).add(0.15);
    const skin = color('#0b0a12').mul(hide).add(rim).add(close).add(color('#8fe0a8').mul(beads).mul(pulse).mul(1.6));
    // Darker than any water, it shows further off than rock does.
    body.colorNode = mix(openSea(way), skin, through(far, 0.72));
    const hull = new THREE.Mesh(g, body);

    // What is at the front of it, seen once.
    const glow = (tint: string, much: number) => {
      const m = new THREE.MeshBasicNodeMaterial({ fog: false });
      const off = positionWorld.sub(cameraPosition).length();
      m.colorNode = mix(openSea(vec3(0, 0, 1)), color(tint).mul(much), through(off, 0.6));
      return m;
    };
    const flesh = new THREE.MeshBasicNodeMaterial({ fog: false, side: THREE.DoubleSide });
    const throat = new THREE.MeshBasicNodeMaterial({ fog: false, side: THREE.DoubleSide });
    {
      const sight = positionWorld.sub(cameraPosition).toVar();
      const far = length(sight).toVar();
      const way = sight.div(far).toVar();
      const facing = abs(normalWorld.normalize().dot(way));
      const pocks = texture(noise, positionGeometry.xz.mul(0.3)).b.mul(0.7).add(texture(noise, positionGeometry.xy.mul(0.9)).r.mul(0.5)).add(0.15);
      const rim = facing.oneMinus().pow(3).mul(openSea(vec3(0, 0.6, 0))).mul(0.5);
      const near = float(1.3).div(far.mul(far).mul(0.09).add(1));
      flesh.colorNode = mix(openSea(way), color('#0b0a12').mul(pocks).add(rim).add(color('#5a4452').mul(pocks).mul(facing).mul(near)), through(far, 0.72));
      // Darkest at the back.
      const inward = smoothstep(-2.2, 0.1, positionGeometry.x);
      throat.colorNode = mix(openSea(way), color('#6e1a22').mul(pocks).mul(inward.mul(near).mul(0.8).add(0.02)), through(far, 0.72));
    }
    const wide = (u: number) => 1.18 * (1 - u ** 2.4) ** 0.62 + 0.03;
    const jaw = (up: 1 | -1, inside: boolean): THREE.BufferGeometry => {
      const [n, m] = [22, 18];
      const position: number[] = [];
      const index: number[] = [];
      for (let i = 0; i <= n; i++) for (let k = 0; k <= m; k++) {
        const u = i / n;
        const a = ((k / m) * 2 - 1) * (Math.PI / 2);
        const tall = (up > 0 ? 1.12 : 0.92) * (1 - u ** 2) ** 0.7 * (inside ? 0.45 : 1) + 0.02;
        // A brow over the eyes.
        const brow = !inside && up > 0 ? Math.exp(-(((u - 0.42) / 0.16) ** 2)) * Math.exp(-(((Math.abs(a) - 0.8) / 0.3) ** 2)) * 0.2 : 0;
        position.push(u * 2.45, up * (Math.cos(a) * tall + brow), Math.sin(a) * wide(u) * (inside ? 0.97 : 1));
        if (i && k) {
          const c = i * (m + 1) + k;
          index.push(c, c - 1, c - m - 2, c, c - m - 2, c - m - 1);
        }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
      g.setIndex(index);
      g.computeVertexNormals();
      return g;
    };
    const fang = new THREE.ConeGeometry(0.035, 1, 6).translate(0, 0.42, 0);
    const bone = glow('#b9b094', 0.55);
    this.jaws = ([1, -1] as const).map((up) => {
      const half = new THREE.Group();
      half.position.x = -2.2;
      const teeth = new THREE.InstancedMesh(fang, bone, 30);
      for (let i = 0; i < 30; i++) {
        const side = i % 2 ? 1 : -1;
        const u = 0.3 + (Math.floor(i / 2) / 14) * 0.68;
        // Needles, no two alike, that do not fit inside its own mouth.
        const long = 0.22 + (((i * 7 + (up > 0 ? 0 : 3)) % 5) / 5) * 0.42 * (0.5 + u * 0.5);
        teeth.setMatrixAt(i, new THREE.Matrix4().compose(
          new THREE.Vector3(u * 2.45, 0, side * wide(u) * 0.98),
          new THREE.Quaternion().setFromEuler(new THREE.Euler(side * -0.12 * up + (up > 0 ? Math.PI : 0), 0, up * -0.2 + (i % 3) * 0.08)),
          new THREE.Vector3(1, long, 1),
        ));
      }
      half.add(new THREE.Mesh(jaw(up, false), flesh), new THREE.Mesh(jaw(up, true), throat), teeth);
      if (up > 0) for (const s of [-1, 1]) for (const [x, y, z, r] of [[1.12, 0.52, 0.9, 0.105], [0.78, 0.42, 1.02, 0.06]] as const) {
        const eye = new THREE.Mesh(new THREE.SphereGeometry(r, 14, 10), glow('#efe6a0', 2.2));
        eye.position.set(x, y, z * s);
        half.add(eye);
      }
      return half;
    });
    // The back of its throat.
    const gullet = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 14).scale(0.35, 0.86, 1.02), throat);
    gullet.position.x = -2.1;
    this.group.add(hull, gullet, ...this.jaws);
    this.group.traverse((o) => { o.frustumCulled = false; });
  }
  /** Upper, then lower, each turning about the back of the head. */
  private readonly jaws: THREE.Group[];

  update(h: Hunter, dt: number, time: number): void {
    this.group.visible = h.mood !== 'away';
    this.group.position.set(h.x, h.y, h.z);
    // It looks where it is going, up and down as well.
    const level = Math.hypot(h.vx, h.vz);
    this.group.rotation.set(0, -h.heading, THREE.MathUtils.clamp(Math.atan2(h.vy, Math.max(level, 1)), -0.7, 0.7), 'YZX');
    if (this.last && time > this.last.time) {
      const rate = THREE.MathUtils.clamp((h.heading - this.last.heading) / (time - this.last.time), -1, 1);
      this.bend.value = ease(this.bend.value, rate, 2, dt);
    }
    this.last = { heading: h.heading, time };
    this.gape = ease(this.gape, h.act === 'lunge' ? 1 : h.act === 'poise' ? 0.4 : 0.06 + Math.sin(time * 0.7) * 0.04, h.act === 'lunge' ? 6 : 2, dt);
    this.jaws[0]!.rotation.z = this.gape * 0.5;
    this.jaws[1]!.rotation.z = -this.gape * 0.75;
  }
}
