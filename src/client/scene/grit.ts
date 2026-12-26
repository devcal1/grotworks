import * as THREE from 'three/webgpu';
import { attribute, cameraProjectionMatrix, length, mix, modelViewMatrix, positionGeometry, smoothstep, uv, varying, vec2, vec4 } from 'three/tsl';
import type { Level } from '../../sim/level.ts';
import { type Loose } from '../../sim/loose.ts';
import { roomAt } from '../../sim/water.ts';
import type { Beat } from './beats.ts';

const MOST = 420;
interface Spot { x: number; y: number; z: number }
type Stuff = 'dust' | 'chip' | 'spark' | 'drop' | 'ember';
interface Speck { stuff: Stuff; x: number; y: number; z: number; vx: number; vy: number; vz: number; size: number; age: number; life: number; r: number; g: number; b: number; thick: number; /** What it comes to rest on. */ floor: number }

/** What each is like: how hard it falls, how fast the air stops it, and whether it shines by itself. */
const KIND: Record<Stuff, { falls: number; drag: number; shines: boolean; hard: number }> = {
  dust: { falls: 0.12, drag: 3.2, shines: false, hard: 0 },
  chip: { falls: 9, drag: 0.5, shines: false, hard: 1 },
  spark: { falls: 7, drag: 1.2, shines: true, hard: 0.8 },
  drop: { falls: 9, drag: 0.2, shines: false, hard: 0.7 },
  ember: { falls: -0.35, drag: 1.1, shines: true, hard: 0.5 },
};
const any = (low: number, high: number) => low + Math.random() * (high - low);
/** What flies off each loose thing when it lands. */
const METAL = new Set<Loose['kind']>(['pan', 'harpoon', 'ball']);
const SOFT = new Set<Loose['kind']>(['duck', 'fish', 'charge', 'boot', 'buoy']);

/** Dust, splinters, sparks, drops and embers: whatever comes off things when they are struck. */
export class Grit {
  readonly mesh: THREE.Mesh;
  private readonly live: Speck[] = [];
  private readonly spots: THREE.InstancedBufferAttribute;
  private readonly ways: THREE.InstancedBufferAttribute;
  private readonly tints: THREE.InstancedBufferAttribute;
  private shown = 0;

  constructor() {
    const g = new THREE.InstancedBufferGeometry();
    const quad = new THREE.PlaneGeometry(1, 1);
    g.setIndex(quad.index);
    for (const name of ['position', 'uv']) g.setAttribute(name, quad.getAttribute(name));
    const each = (name: string) => {
      const made = new THREE.InstancedBufferAttribute(new Float32Array(MOST * 4), 4);
      made.setUsage(THREE.DynamicDrawUsage);
      g.setAttribute(name, made);
      return made;
    };
    [this.spots, this.ways, this.tints] = [each('spot'), each('way'), each('tint')];
    g.instanceCount = MOST;
    // Its own light is added, and its own thickness hides what is behind, so that sparks and dust can share a draw.
    const material = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor });
    const spot = attribute<'vec4'>('spot', 'vec4');
    const way = attribute<'vec4'>('way', 'vec4');
    const tint = varying(attribute<'vec4'>('tint', 'vec4')) as THREE.Node<'vec4'>;
    const hard = varying(way.w) as THREE.Node<'float'>;
    // Square on to the eye, and drawn out along the way it is going.
    const middle = modelViewMatrix.mul(vec4(spot.xyz, 1));
    const run = modelViewMatrix.mul(vec4(way.xyz, 0)).xy;
    const fast = length(run);
    const along = run.add(vec2(0, 0.00001)).div(fast.add(0.00001));
    const offset = vec2(along.y, along.x.negate()).mul(positionGeometry.x.mul(spot.w)).add(along.mul(positionGeometry.y.mul(spot.w.add(fast))));
    material.vertexNode = cameraProjectionMatrix.mul(middle.add(vec4(offset, 0, 0)));
    const r = uv().sub(0.5).length().mul(2);
    const soft = smoothstep(1, 0, r);
    const shape = mix(soft.mul(soft), smoothstep(1, 0.7, r), hard);
    material.colorNode = tint.xyz.mul(shape);
    material.opacityNode = tint.w.mul(shape);
    this.mesh = new THREE.Mesh(g, material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 8;
  }

  /** `eye` is where it is all seen from, `lit` is how bright a place is, and `floor` what is below it. */
  strew(beats: Beat[], level: Level, loose: Loose[], eye: Spot, lit: (at: Spot) => number, floor: (x: number, y: number, z: number) => number): void {
    for (const b of beats) {
      const { x, y, z } = b.at;
      const bright = lit(b.at);
      const ground = floor(x, y + 0.1, z);
      const out = b.yaw === undefined ? { x: 0, z: 0 } : { x: Math.sin(b.yaw), z: Math.cos(b.yaw) };
      const add = (stuff: Stuff, many: number, o: { size: [number, number]; life: [number, number]; tint: [number, number, number]; thick?: number; up?: [number, number]; wide?: number; push?: number; near?: number; from?: Spot }) => {
        const { shines } = KIND[stuff];
        const from = o.from ?? b.at;
        for (let i = 0; i < many && this.live.length < MOST; i++) {
          const near = o.near ?? 0.03;
          const wide = o.wide ?? 0.6;
          const shade = shines ? any(0.7, 1.3) : bright * any(0.75, 1.2);
          this.live.push({
            stuff, x: from.x + any(-near, near) + out.x * 0.04, y: from.y + any(-near, near) * 0.6, z: from.z + any(-near, near) + out.z * 0.04,
            vx: any(-wide, wide) + out.x * (o.push ?? 0) * any(0.4, 1.2), vy: any(...(o.up ?? [0, 0.6])), vz: any(-wide, wide) + out.z * (o.push ?? 0) * any(0.4, 1.2),
            size: any(...o.size), age: 0, life: any(...o.life), r: o.tint[0] * shade, g: o.tint[1] * shade, b: o.tint[2] * shade, thick: shines ? 0 : o.thick ?? 1, floor: ground + 0.006,
          });
        }
      };
      const puff = (many: number, big = 1, from?: Spot) => add('dust', many, { size: [0.08 * big, 0.26 * big], life: [0.6, 1.7], tint: [0.36, 0.23, 0.14], thick: 0.34, up: [0.05, 0.5], wide: 0.75 * big, near: 0.12 * big, from });
      const chips = (many: number, push = 1.2) => add('chip', many, { size: [0.004, 0.013], life: [0.7, 1.6], tint: [0.2, 0.11, 0.055], up: [0.3, 2], wide: 0.9, push });
      const sparks = (many: number, push = 1.5) => add('spark', many, { size: [0.004, 0.01], life: [0.15, 0.5], tint: [9, 4.2, 1.1], up: [-0.3, 1.9], wide: 1.6, push });
      const drops = (many: number, up: [number, number], wide: number) => add('drop', many, { size: [0.008, 0.026], life: [0.5, 1.1], tint: [0.2, 0.3, 0.29], thick: 0.5, up, wide, near: 0.16 });
      const wet = ground < y - 0.25 ? false : floor(x, y + 1.5, z) > y + 0.03;
      switch (b.what) {
        case 'blow': sparks(7); chips(5); puff(2, 0.6); break;
        case 'fit': if (b.open) sparks(16, 1.2); else chips(12, 1); puff(3, 0.7); drops(8, [-0.2, 1], 0.9); break;
        case 'rag': drops(7, [-0.3, 0.8], 0.7); break;
        case 'hang': puff(2, 0.6); break;
        case 'launch': puff(7, 1); drops(16, [-0.2, 1.6], 1.1); break;
        case 'pulse': sparks(46, 2.2); puff(4, 1); break;
        case 'smash': chips(46, 0.4); sparks(18, 0.4); puff(16, 1.6); break;
        case 'land': if (wet) drops(14, [0.6, 2.2], 1.1); else puff(Math.min(18, Math.round(b.hard * 2.6)), 1.1); break;
        case 'fell': puff(6); break;
        case 'splash': drops(34, [0.8, 1.3 + Math.min(2.4, b.hard * 0.6)], 1.3); break;
        case 'thud': {
          const { kind, afloat } = loose[b.index!]!;
          if (afloat) drops(Math.round(6 + 18 * b.hard), [0.6, 2.4], 0.9);
          else {
            puff(Math.round(2 + 6 * b.hard), 0.7);
            if (METAL.has(kind)) sparks(Math.round(9 * b.hard), 0);
            else if (!SOFT.has(kind)) chips(Math.round(7 * b.hard), 0);
          }
          break;
        }
        case 'slam': {
          // Out of the crack all round it.
          for (let i = 0; i < 7; i++) puff(2, 0.9, { x, y: y + any(-0.8, 0.8), z: z + any(-0.5, 0.5) });
          break;
        }
        case 'coal': case 'burn':
          add('ember', b.open === false ? 5 : 26, { size: [0.006, 0.016], life: [0.7, 2.2], tint: [8, 2.6, 0.5], up: [0.2, 1.7], wide: 0.75, near: 0.13, from: level.kind === 'sub' ? { ...level.firebox, x: level.firebox.x + 0.2 } : undefined });
          break;
        case 'crack': chips(22, 3.2); drops(26, [-0.4, 1.4], 1.2); puff(5); break;
        case 'spark':
          for (let i = 0; i < 1 + 5 * b.hard; i++) add('spark', 1, { size: [0.004, 0.012], life: [0.25, 0.9], tint: Math.random() < 0.4 ? [5, 7, 12] : [12, 6.5, 2], up: [-0.4, 2.2], wide: 1.1, push: 1.4 });
          break;
        case 'zap':
          add('spark', 70, { size: [0.005, 0.016], life: [0.35, 1.3], tint: [13, 8, 3.5], up: [-0.2, 3.4], wide: 2.2, push: 2.6 });
          add('spark', 24, { size: [0.006, 0.014], life: [0.2, 0.6], tint: [6, 9, 16], up: [-1, 2], wide: 2.8, push: 2 });
          add('dust', 12, { size: [0.12, 0.34], life: [0.9, 2.4], tint: [0.05, 0.045, 0.05], thick: 0.6, up: [0.3, 1.1], wide: 0.6, near: 0.12 });
          break;
        case 'main': add('spark', b.open ? 14 : 26, { size: [0.004, 0.011], life: [0.15, 0.5], tint: [6, 8, 13], up: [-0.5, 1.4], wide: 1.1 }); break;
        case 'flip': add('spark', 6, { size: [0.004, 0.009], life: [0.1, 0.3], tint: [6, 8, 13], up: [-0.3, 0.9], wide: 0.7 }); break;
        case 'ember': add('ember', 1, { size: [0.005, 0.015], life: [0.8, 2.6], tint: [9, 2.9, 0.5], up: [0.5, 1.6], wide: 0.35, near: 0.12 }); break;
        case 'flare': add('ember', 22, { size: [0.006, 0.017], life: [0.6, 1.9], tint: [9, 3, 0.6], up: [0.5, 2.1], wide: 0.7, near: 0.16 }); break;
        case 'beat':
          add('ember', 16, { size: [0.006, 0.015], life: [0.4, 1.4], tint: [9, 3, 0.6], up: [0.4, 1.8], wide: 1.5, near: 0.16 });
          add('dust', 3, { size: [0.1, 0.26], life: [0.7, 1.6], tint: [0.09, 0.08, 0.08], thick: 0.45, up: [0.2, 0.8], wide: 0.7, near: 0.2 });
          break;
        case 'out':
          // Steam, or the last of the smoke.
          add('dust', 30, { size: [0.1, 0.3], life: [1, 2.8], tint: [0.5, 0.48, 0.47], thick: 0.36, up: [0.6, 1.8], wide: 0.32, near: 0.14 });
          break;
        case 'fill': drops(18, [0.6, 1.6], 0.7); break;
        case 'douse': add('drop', 90, { size: [0.012, 0.045], life: [0.5, 1.1], tint: [0.24, 0.36, 0.35], thick: 0.55, up: [0.2, 2.1], wide: 0.75, near: 0.12, push: 5.2 }); break;
        case 'jolt':
          // It comes down from between the boards overhead, along the whole length of whatever room was hit.
          for (let i = 0; i < Math.min(30, 10 * b.hard); i++) {
            // Most of it where it will be seen.
            const here = roomAt(level, eye.x, eye.y, eye.z);
            const room = level.rooms[here >= 0 && Math.random() < 0.7 ? here : Math.floor(Math.random() * level.rooms.length)]!;
            if (room.name === 'deck') continue;
            const from = { x: any(room.x0 + 0.2, room.x1 - 0.2), y: room.ceiling - 0.08, z: any(-1.4, 1.4) };
            add('dust', 5, { size: [0.05, 0.24], life: [1.2, 2.8], tint: [0.36, 0.24, 0.15], thick: 0.34, up: [-1.3, -0.3], wide: 0.12, near: 0.1, from });
          }
          break;
      }
    }
  }

  update(dt: number): void {
    const step = Math.min(dt, 0.05);
    for (let i = this.live.length - 1; i >= 0; i--) {
      const s = this.live[i]!;
      s.age += step;
      if (s.age > s.life) {
        this.live[i] = this.live.at(-1)!;
        this.live.pop();
        continue;
      }
      const { falls, drag } = KIND[s.stuff];
      const slow = Math.exp(-drag * step);
      s.vx *= slow;
      s.vz *= slow;
      s.vy = s.vy * slow - falls * step;
      if (s.stuff === 'ember') s.vx += Math.sin(s.age * 9 + s.life * 40) * step * 1.5;
      s.x += s.vx * step;
      s.y += s.vy * step;
      s.z += s.vz * step;
      if (s.stuff === 'dust') s.size *= 1 + step * 0.9;
      if (s.y > s.floor || s.vy > 0) continue;
      s.y = s.floor;
      // Splinters skip and lie there. Drops are gone.
      if (s.stuff === 'drop') s.age = s.life;
      s.vy = s.stuff === 'dust' ? 0 : -s.vy * 0.3;
      s.vx *= 0.5;
      s.vz *= 0.5;
    }
    for (const [i, s] of this.live.entries()) {
      const { shines, hard } = KIND[s.stuff];
      const part = s.age / s.life;
      const left = s.stuff === 'dust' ? Math.min(1, part * 8) * (1 - part) ** 1.4 : shines ? 1 - part : Math.min(1, (1 - part) * 4);
      const long = s.stuff === 'dust' || s.stuff === 'ember' ? 0 : s.stuff === 'chip' ? 0.022 : 0.014;
      this.spots.setXYZW(i, s.x, s.y, s.z, s.size);
      this.ways.setXYZW(i, s.vx * long, s.vy * long, s.vz * long, hard);
      const dim = left * (shines ? 1 : s.thick);
      this.tints.setXYZW(i, s.r * dim, s.g * dim, s.b * dim, s.thick * left);
    }
    for (let i = this.live.length; i < this.shown; i++) this.spots.setXYZW(i, 0, 0, 0, 0);
    if (!this.live.length && !this.shown) return;
    this.shown = this.live.length;
    this.spots.needsUpdate = this.ways.needsUpdate = this.tints.needsUpdate = true;
  }
}
