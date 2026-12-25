import * as THREE from 'three/webgpu';
import { attribute, cameraProjectionMatrix, cameraWorldMatrix, float, mix, modelViewMatrix, positionGeometry, smoothstep, texture, uv, varying, vec2, vec3, vec4 } from 'three/tsl';
import { PEAKED, seaAt, WAVES, heightOf } from '../../sim/ocean.ts';
import type { Ship } from '../../sim/race.ts';
import { DECKS, ENDS, FLOAT, SHEER } from '../../sim/ship.ts';
import { noiseTexture } from './noise.ts';
import { beamHere } from './swell.ts';
import { flash, storm, WIND } from './weather.ts';

const MOST = 900;
interface Drop { x: number; y: number; z: number; vx: number; vy: number; vz: number; size: number; age: number; life: number; thick: number; /** What else but water it is. */ as?: 'smoke' | 'wood' }
/** Places round her side where the sea can hit her: along, and which side. */
const SIDES = [...[-9, -5, -1, 3, 6, 8.5, 10.4].flatMap((x) => [[x, -1], [x, 1]] as const), [ENDS.fore - 0.1, 1] as const];

/** Water thrown into the air: off her bow and sides as she meets a wave, and off crests by the wind. In the sea's directions, about the point she floats over. */
export class Spray {
  readonly mesh: THREE.Mesh;
  private readonly live: Drop[] = [];
  private readonly spots: THREE.InstancedBufferAttribute;
  private readonly looks: THREE.InstancedBufferAttribute;
  /** How far the sea stood up each side last frame. */
  private readonly was = SIDES.map(() => 0);
  private clock = 0;
  /** Where she was last frame. What is in the air stays behind. */
  private readonly from = { x: 0, z: 0 };

  constructor() {
    const g = new THREE.InstancedBufferGeometry();
    const quad = new THREE.PlaneGeometry(1, 1);
    g.setIndex(quad.index);
    g.setAttribute('position', quad.getAttribute('position'));
    g.setAttribute('uv', quad.getAttribute('uv'));
    this.spots = new THREE.InstancedBufferAttribute(new Float32Array(MOST * 4), 4).setUsage(THREE.DynamicDrawUsage) as THREE.InstancedBufferAttribute;
    this.looks = new THREE.InstancedBufferAttribute(new Float32Array(MOST * 2), 2).setUsage(THREE.DynamicDrawUsage) as THREE.InstancedBufferAttribute;
    g.setAttribute('spot', this.spots);
    g.setAttribute('look', this.looks);
    g.instanceCount = MOST;
    const material = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false });
    const spot = attribute<'vec4'>('spot', 'vec4');
    const look = attribute<'vec2'>('look', 'vec2');
    // Square on to the eye.
    const placed = modelViewMatrix.mul(vec4(spot.xyz, 1)).add(vec4(positionGeometry.xy.mul(spot.w), 0, 0));
    material.vertexNode = cameraProjectionMatrix.mul(placed);
    // It thins out towards her decks, which would otherwise cut it off in a straight line.
    const aboard = varying(cameraWorldMatrix.mul(placed).xyz) as THREE.Node<'vec3'>;
    const deck = aboard.x.lessThan(-5).select(float(DECKS.wheel), float(DECKS.top));
    const clear = aboard.z.abs().greaterThan(beamHere(aboard)).select(float(1), smoothstep(0, 0.6, aboard.y.sub(deck)));
    const seen = varying(look) as THREE.Node<'vec2'>;
    const r = uv().sub(0.5).length().mul(2);
    const torn = texture(noiseTexture(), uv().mul(0.3).add(vec2(seen.y, seen.y.mul(7.3))));
    const drops = smoothstep(1, 0.1, r.add(torn.b.sub(0.5).mul(1.1))).mul(torn.r.mul(0.8).add(0.35));
    // Smoke is softer, and fades out well inside its square.
    const puffs = smoothstep(1, 0.15, r.add(torn.b.sub(0.5).mul(0.7))).mul(smoothstep(1, 0.55, r)).mul(torn.r.mul(0.5).add(0.3));
    material.opacityNode = seen.y.greaterThan(1).and(seen.y.lessThan(2)).select(puffs, drops).mul(seen.x).mul(clear);
    const water = mix(vec3(0.66, 0.56, 0.52), vec3(0.3, 0.38, 0.41), smoothstep(0, 0.7, storm)).add(vec3(0.6, 0.7, 0.9).mul(flash.mul(0.8)));
    const smoke = mix(vec3(0.58, 0.5, 0.45), vec3(0.25, 0.27, 0.29), smoothstep(0, 0.7, storm));
    // Whole numbers in its looks say what it is made of.
    material.colorNode = seen.y.greaterThan(2).select(vec3(0.16, 0.1, 0.06), seen.y.greaterThan(1).select(smoke, water));
    this.mesh = new THREE.Mesh(g, material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 8;
  }

  private throw(d: Drop): void {
    if (this.live.length < MOST) this.live.push(d);
  }

  /** A bucketful, thrown one way from a place, both in the ship's coordinates. */
  splash(from: THREE.Vector3, way: THREE.Vector3, out: THREE.Matrix4): void {
    const at = from.clone().applyMatrix4(out);
    const go = way.clone().transformDirection(out);
    const any = (low: number, high: number) => low + Math.random() * (high - low);
    for (let i = 0; i < 60; i++) {
      const power = any(2, 5.5);
      const fine = Math.random() < 0.25;
      this.throw({
        x: at.x + any(-0.1, 0.1), y: at.y + any(-0.1, 0.1), z: at.z + any(-0.1, 0.1),
        vx: go.x * power + any(-0.6, 0.6), vy: go.y * power + any(0.2, 1.7), vz: go.z * power + any(-0.6, 0.6),
        size: fine ? any(0.25, 0.5) : any(0.05, 0.16), age: 0, life: any(0.4, 0.95), thick: fine ? any(0.15, 0.3) : any(0.6, 1),
      });
    }
  }

  /** Smoke let go at a place, going this way, both in the sea's directions. */
  smoke(at: { x: number; y: number; z: number }, way: { x: number; y: number; z: number }, many: number, size: number, thick: number): void {
    const any = (low: number, high: number) => low + Math.random() * (high - low);
    for (let i = 0; i < many; i++) this.throw({
      x: at.x + any(-0.15, 0.15), y: at.y + any(-0.1, 0.1), z: at.z + any(-0.15, 0.15),
      vx: way.x + any(-0.4, 0.4) * size, vy: way.y + any(-0.2, 0.4) * size, vz: way.z + any(-0.4, 0.4) * size,
      size: size * any(0.6, 1.2), age: 0, life: any(1.4, 3.6) * Math.min(1, 0.4 + size * 0.5), thick: thick * any(0.5, 0.9), as: 'smoke',
    });
  }
  /** Splinters. */
  bits(at: { x: number; y: number; z: number }, way: { x: number; y: number; z: number }, many: number): void {
    const any = (low: number, high: number) => low + Math.random() * (high - low);
    for (let i = 0; i < many; i++) this.throw({ ...at, vx: way.x * any(0.3, 1.4) + any(-3, 3), vy: way.y * any(0.4, 1.5), vz: way.z * any(0.3, 1.4) + any(-3, 3), size: any(0.1, 0.34), age: 0, life: any(0.7, 1.6), thick: 1, as: 'wood' });
  }
  /** The column that goes up where something heavy comes down in the sea. */
  plume(at: { x: number; y: number; z: number }, big: number): void {
    const any = (low: number, high: number) => low + Math.random() * (high - low);
    for (let i = 0; i < 70 * big; i++) {
      const up = any(0.1, 1);
      const fine = Math.random() < 0.35;
      const wide = (1.1 - up) * 2.2 * big;
      this.throw({ x: at.x + any(-0.3, 0.3), y: at.y, z: at.z + any(-0.3, 0.3), vx: any(-wide, wide), vy: up * 11 * Math.sqrt(big), vz: any(-wide, wide), size: (fine ? any(0.7, 1.6) : any(0.2, 0.5)) * Math.sqrt(big), age: 0, life: any(0.9, 2), thick: fine ? any(0.3, 0.5) : any(0.6, 1) });
    }
  }

  update(ship: Ship, out: THREE.Matrix4, dt: number): void {
    const { clock, storm: wild } = ship;
    // The sea's clock, not the page's, so it hangs still when the sea does.
    const passed = clock - this.clock;
    this.clock = clock;
    if (passed < 0 || passed > 0.5) this.live.length = 0;
    const step = Math.min(dt, 0.05);
    const [goneX, goneZ] = [ship.x - this.from.x, ship.z - this.from.z];
    Object.assign(this.from, { x: ship.x, z: ship.z });
    const [cos, sin] = [Math.cos(ship.heading), Math.sin(ship.heading)];
    const at = new THREE.Vector3();
    const any = (low: number, high: number) => low + Math.random() * (high - low);

    for (const [i, [x, side]] of SIDES.entries()) {
      at.set(x, FLOAT, side * (SHEER.halfAt(x, FLOAT) + 0.25)).applyMatrix4(out);
      const up = seaAt(ship.x + at.x, ship.z + at.z, clock, wild, ship.rogue) - at.y;
      const rush = step > 0 ? (up - this.was[i]!) / Math.max(step, 0.008) : 0;
      this.was[i] = up;
      const hard = rush * (x > 5 ? 1.35 : 0.8) - 1.1;
      if (passed <= 0 || passed > 0.5 || hard <= 0 || up < -0.7) continue;
      const deck = DECKS.top - FLOAT;
      const many = Math.min(14, hard * hard * 26 * step + Math.random());
      for (let k = 1; k < many; k++) {
        const outward = { x: x > 9 ? 0.5 : 0, z: side };
        const power = Math.min(5, hard) * any(0.5, 1.15);
        const vx = (outward.x * cos - outward.z * sin) * power * 0.55;
        const vz = (outward.x * sin + outward.z * cos) * power * 0.55;
        const fine = Math.random() < 0.4;
        this.throw({
          x: at.x + any(-0.8, 0.8), y: at.y + Math.min(up, deck) + any(-0.1, 0.3), z: at.z + any(-0.8, 0.8),
          vx: vx + WIND.x * wild * 2, vy: power * any(0.9, 1.7) + 0.6, vz: vz + WIND.z * wild * 2,
          size: fine ? any(0.5, 1.3) : any(0.1, 0.35), age: 0, life: any(0.7, 1.7), thick: fine ? any(0.12, 0.3) : any(0.5, 0.95),
        });
      }
    }

    // The wind takes the tops off the steepest waves.
    if (wild > 0.3 && passed > 0) for (let k = 0; k < 26 * wild; k++) {
      const [far, way] = [any(7, 75), any(0, Math.PI * 2)];
      const [x, z] = [Math.cos(way) * far, Math.sin(way) * far];
      if (Math.random() > step * 60) continue;
      const press = PEAKED * WAVES.reduce((sum, w) => sum + heightOf(w, wild) * w.k * Math.cos(w.k * (w.x * (ship.x + x) + w.z * (ship.z + z)) - w.w * clock + w.phase), 0);
      if (press < 0.36) continue;
      this.throw({ x, y: seaAt(ship.x + x, ship.z + z, clock, wild, ship.rogue) + 0.15, z, vx: WIND.x * any(6, 12), vy: any(0.3, 1.8), vz: WIND.z * any(6, 12), size: any(0.8, 2.4), age: 0, life: any(0.7, 1.6), thick: any(0.12, 0.34) });
    }

    let n = 0;
    for (let i = this.live.length - 1; i >= 0; i--) {
      const d = this.live[i]!;
      d.age += step;
      if (d.age > d.life) {
        this.live[i] = this.live.at(-1)!;
        this.live.pop();
        continue;
      }
      const slow = Math.exp(-step * (d.as === 'smoke' ? 2.4 : d.size > 0.45 ? 1.4 : 0.3));
      d.vx = d.vx * slow + WIND.x * wild * 9 * (1 - slow);
      d.vz = d.vz * slow + WIND.z * wild * 9 * (1 - slow);
      d.vy = d.vy * slow - (d.as === 'smoke' ? -0.25 : d.size > 0.45 ? 4 : 9) * step;
      d.x += d.vx * step - goneX;
      d.y += d.vy * step;
      d.z += d.vz * step - goneZ;
      d.size *= 1 + step * 0.7;
    }
    for (const d of this.live) {
      const part = d.age / d.life;
      this.spots.setXYZW(n, d.x, d.y, d.z, d.size);
      this.looks.setXY(n++, d.thick * Math.min(1, part * 9) * (1 - part) ** 0.8, ((d.life * 13.7) % 1) + (d.as === 'smoke' ? 1 : d.as === 'wood' ? 2 : 0));
    }
    for (; n < MOST; n++) this.spots.setXYZW(n, 0, 0, 0, 0);
    this.spots.needsUpdate = this.looks.needsUpdate = true;
  }
}
