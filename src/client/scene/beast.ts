import * as THREE from 'three/webgpu';
import { abs, attribute, cameraPosition, color, exp, float, Fn, fract, length, mix, normalLocal, normalWorld, output, positionGeometry, positionLocal, positionWorld, sin, smoothstep, texture, uniform, vec2, vec3, vec4 } from 'three/tsl';
import type { Hunter } from '../../sim/hunter.ts';
import type { Assets } from './assets.ts';
import { ease } from './goblin.ts';
import { noiseTexture } from './noise.ts';
import { daylight, openSea, seaTime, through } from './sea.ts';

/** Head to tail, as in porthole.ts, which draws the same creature on glass. */
const LONG = 17;
/** Where its pieces join, as art/monsters.py has them. */
const HINGE = [-2.35, -0.02, 0] as const;
const NECK = [-2.55, 0.1, 0.52] as const;
const SHOULDER = [-4.5, -0.55, 0.62] as const;

/** How it holds itself: mouth open, frills spread, and arms, from trailing (-2) to reaching out ahead (0.4). */
export interface Bearing { gape: number; flare: number; reach: number }
export function bearing(h: Pick<Hunter, 'act' | 'mood'>, time: number): Bearing {
  const idle = 0.07 + Math.sin(time * 0.7) * 0.05;
  switch (h.act) {
    case 'lunge': return { gape: 1, flare: 1, reach: 0.45 };
    case 'poise': return { gape: 0.42, flare: 0.85, reach: 0.12 };
    case 'windup': return { gape: 0.3, flare: 1, reach: -0.5 };
    case 'charge': return { gape: 0.55, flare: 0.1, reach: -1.9 };
    case 'brush': return { gape: idle, flare: 0.55, reach: 0.2 };
    case 'pass': case 'stalk': return { gape: idle + 0.06, flare: 0.4, reach: -0.35 + Math.sin(time * 0.8) * 0.2 };
    default: return { gape: idle, flare: 0.2, reach: -1.0 + Math.sin(time * 0.9) * 0.25 };
  }
}
/** How far its body is to one side, `part` of the way from nose to tail. The same as in the shader. */
const sideways = (part: number, bend: number, time: number) => Math.sin(part * LONG * 0.42 - time * 2.1) * part * part * 1.5 - bend * part * part * 5;

/**
 * The hunter as a diver meets it: a long starved shape that the water hides most of, and a lantern shows in pieces.
 * In the world's coordinates, its nose at the origin and its body trailing towards -X. It is blind.
 */
export class Beast {
  readonly group = new THREE.Group();
  private readonly bend = uniform(0);
  private readonly jaws: THREE.Mesh[];
  private readonly sides: { side: THREE.Group; frill: THREE.Mesh; arm: THREE.Mesh }[];
  private readonly held: Bearing = { gape: 0.05, flare: 0.2, reach: -1 };
  private last: { heading: number; time: number; call: number } | null = null;
  /** What is left of the start it gives when it calls. */
  private start = 0;

  constructor({ hunter }: Pick<Assets, 'hunter'>) {
    const mesh = (name: string, kind: 'trunk' | 'mouth' | 'limb', at: readonly [number, number, number] = [0, 0, 0]) => {
      const m = new THREE.Mesh(hunter.get(name)!, this.hide(kind, name === 'jaw' ? 1 : -1));
      m.position.set(...at);
      m.frustumCulled = false;
      return m;
    };
    this.jaws = [mesh('skull', 'mouth', HINGE), mesh('jaw', 'mouth', HINGE)];
    const limb = this.hide('limb', 1);
    // The models are its left, which is -Z. The right is the same turned inside out.
    this.sides = [1, -1].map((s) => {
      const side = new THREE.Group();
      side.scale.z = s;
      const part = (name: string, [x, y, z]: readonly [number, number, number]) => {
        const m = new THREE.Mesh(hunter.get(name)!, limb);
        m.position.set(x, y, -z);
        m.frustumCulled = false;
        side.add(m);
        return m;
      };
      return { side, frill: part('frill', NECK), arm: part('arm', SHOULDER) };
    });
    this.group.add(mesh('trunk', 'trunk'), ...this.jaws, ...this.sides.map((s) => s.side));
  }

  /** Its skin. `gum` is which way up the inside of the mouth faces. */
  private hide(kind: 'trunk' | 'mouth' | 'limb', gum: 1 | -1): THREE.Material {
    const noise = noiseTexture();
    const m = new THREE.MeshStandardNodeMaterial({ fog: false, metalness: 0 });
    const ink = attribute<'vec4'>('_tint', 'vec4');
    const [light, thin, loose, bone] = [ink.x.mul(ink.x), ink.y.mul(ink.y), ink.z.mul(ink.z), ink.w];
    const at = positionGeometry;
    m.positionNode = Fn(() => {
      const p = positionLocal.toVar();
      const flutter = sin(seaTime.mul(2.6).add(at.x.mul(1.9)).add(at.y.mul(1.3))).mul(loose);
      if (kind === 'trunk') {
        const part = at.x.div(-LONG).max(0);
        p.z.addAssign(sin(part.mul(LONG * 0.42).sub(seaTime.mul(2.1))).mul(part.mul(part)).mul(1.5).sub(this.bend.mul(part.mul(part)).mul(5)));
        p.z.addAssign(flutter.mul(0.3));
      } else p.addAssign(vec3(0, flutter.mul(0.13), sin(seaTime.mul(2.1).add(at.x.mul(2.4))).mul(loose).mul(0.1)));
      return p;
    })();

    const blotch = texture(noise, at.xy.mul(vec2(0.11, 0.17)).add(at.z.mul(0.05))).toVar();
    const fine = texture(noise, vec2(at.x.mul(0.9), at.y.add(at.z).mul(0.7))).toVar();
    const eye = smoothstep(0.7, 0.9, thin).mul(bone).toVar();
    const bare = mix(color('#08080e'), color('#3d3d49'), light.mul(blotch.r.mul(0.7).add(fine.a.mul(0.5)).add(0.1)).clamp(0, 1));
    // Old scars, paler, and skin so thin that it is mostly the colour of what is behind it.
    const scarred = mix(bare, color('#5f5a64'), smoothstep(0.86, 0.97, fine.g).mul(smoothstep(0.5, 0.7, blotch.b)).mul(0.45));
    let paint: THREE.Node<'vec3'> = mix(scarred, color('#4a3440').mul(fine.a.mul(0.7).add(0.5)), thin);
    if (kind === 'mouth') {
      const inside = smoothstep(0.25, 0.75, normalLocal.y.mul(gum)).mul(smoothstep(0.36, 0.2, at.y.abs())).mul(bone.oneMinus());
      paint = mix(paint, color('#7a1c26').mul(light.mul(0.8).add(0.15)).mul(smoothstep(-0.4, 1.8, at.x).mul(0.8).add(0.2)), inside);
    }
    paint = mix(paint, color('#c9b98e').mul(light.mul(0.85).add(0.1)).mul(fine.a.mul(0.4).add(0.7)), bone);
    m.colorNode = mix(paint, color('#d9d8c4'), eye);
    // Always wet.
    m.roughnessNode = mix(mix(fine.b.mul(0.35).add(0.42), 0.32, bone), 0.12, eye);

    const sight = positionWorld.sub(cameraPosition).toVar();
    const far = length(sight).toVar();
    const way = sight.div(far).toVar();
    const facing = abs(normalWorld.normalize().dot(way));
    // Its edges catch what light there is, and thin skin lets some of it through.
    const above = openSea(vec3(0, 0.6, 0));
    // Teeth show from further off than anything else does, as if they had a little light of their own.
    let glow: THREE.Node<'vec3'> = color('#b9b094').mul(bone.mul(eye.oneMinus())).mul(light).mul(smoothstep(2, 9, far)).mul(0.2).add(above.mul(facing.oneMinus().pow(3).mul(0.4))).add(above.mul(thin).mul(eye.oneMinus()).mul(0.3))
      .add(color('#1c4a4a').mul(facing.oneMinus().pow(4)).mul(0.16).mul(daylight.oneMinus()))
      .add(color('#d8dcae').mul(eye).mul(0.3));
    if (kind === 'trunk') {
      // A row of sickly lights down each side, and a row of lesser ones below.
      const row = (apart: number, low: number, size: number) => {
        const u = at.x.div(apart);
        return exp(length(vec2(fract(u).sub(0.5).mul(apart), at.y.sub(low).add(sin(at.x.mul(0.9)).mul(0.06)))).div(size).pow(2).negate());
      };
      const beat = sin(at.x.mul(-0.9).add(seaTime.mul(1.7))).mul(0.5).add(0.5).pow(2).mul(0.9).add(0.1);
      const along = smoothstep(-3.2, -4.2, at.x).mul(smoothstep(-14.5, -11, at.x)).mul(smoothstep(0.02, 0.12, abs(at.z))).mul(thin.oneMinus()).mul(bone.oneMinus());
      glow = glow.add(color('#8fe0a8').mul(row(1.24, 0.12, 0.085).mul(2.6).add(row(1.24, 0.12, 0.3).mul(0.16)).add(row(0.62, -0.42, 0.036).mul(1.5))).mul(beat).mul(along));
    }
    m.emissiveNode = glow;
    // Darker than any water, it shows further off than rock does.
    // The front of the trunk is only ever seen down the throat, where no light gets.
    const lit = kind === 'trunk' ? output.rgb.mul(mix(vec3(1), vec3(0.16, 0.03, 0.03), smoothstep(-2.45, -2, at.x))) : output.rgb;
    m.outputNode = vec4(mix(openSea(way), lit, through(far, 0.72)), float(1));
    return m;
  }

  update(h: Hunter, dt: number, time: number): void {
    this.group.visible = h.mood !== 'away';
    this.group.position.set(h.x, h.y, h.z);
    // It turns where it is going, up and down as well.
    const level = Math.hypot(h.vx, h.vz);
    this.group.rotation.set(0, -h.heading, THREE.MathUtils.clamp(Math.atan2(h.vy, Math.max(level, 1)), -0.7, 0.7), 'YZX');
    if (this.last && time > this.last.time) {
      const rate = THREE.MathUtils.clamp((h.heading - this.last.heading) / (time - this.last.time), -1, 1);
      this.bend.value = ease(this.bend.value, rate, 2, dt);
    }
    if (this.last && this.last.call !== h.call.id) this.start = 1;
    this.last = { heading: h.heading, time, call: h.call.id };
    this.start *= Math.exp(-0.9 * dt);
    const want = bearing(h, time);
    const { held } = this;
    const quick = h.act === 'lunge' ? 6 : 2;
    held.gape = ease(held.gape, Math.max(want.gape, this.start * 0.45), quick, dt);
    held.flare = ease(held.flare, Math.max(want.flare, this.start), quick, dt);
    held.reach = ease(held.reach, want.reach, quick * 0.7, dt);
    this.jaws[0]!.rotation.z = held.gape * 0.42;
    this.jaws[1]!.rotation.z = -0.03 - held.gape * 0.78;
    const drift = sideways(-SHOULDER[0] / LONG, this.bend.value, time);
    for (const [i, { side, frill, arm }] of this.sides.entries()) {
      const s = i ? -1 : 1;
      // Spread, they shiver.
      frill.rotation.y = 0.4 - held.flare * 1.25 + Math.sin(time * 9 + i) * 0.025 * held.flare;
      frill.rotation.z = Math.sin(time * 0.9 + i * 0.6) * 0.05;
      side.position.z = drift;
      arm.rotation.set(0.12 * Math.sin(time * 0.8 + i * 1.9), -0.18 - held.reach * 0.1 + s * this.bend.value * 0.3, held.reach + Math.sin(time * 1.1 + i * 2.2) * 0.13, 'YZX');
    }
  }
}
