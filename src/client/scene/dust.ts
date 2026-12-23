import * as THREE from 'three/webgpu';
import {
  attribute, cameraPosition, cameraProjectionMatrix, cameraViewMatrix, color, exp, float, fract, length, mix, positionGeometry, sin, smoothstep, uniform, vec3, vec4,
} from 'three/tsl';
import { HULL } from '../../sim/hull.ts';

const MOTES = 600;

/** Motes hanging in the air, seen only where the lamp catches them, and a soft glow about the flame. */
export class Dust {
  readonly object: THREE.Mesh;
  private readonly time = uniform(0);
  private readonly lamp = uniform(new THREE.Vector3());
  private readonly strength = uniform(1);

  constructor(bounds: { x0: number; x1: number; height: number }) {
    const plane = new THREE.PlaneGeometry(2, 2);
    const geometry = new THREE.InstancedBufferGeometry();
    geometry.index = plane.index;
    geometry.setAttribute('position', plane.getAttribute('position'));
    geometry.instanceCount = MOTES + 1;
    // The first is the glow; the rest are motes.
    const seeds = new Float32Array((MOTES + 1) * 4);
    for (let i = 4; i < seeds.length; i++) seeds[i] = (i * 0.754877666 + Math.sin(i * 12.9898) * 43758.5453) % 1 + 1;
    for (let i = 4; i < seeds.length; i++) seeds[i]! %= 1;
    for (let i = 0; i < seeds.length; i += 4) seeds[i + 3] = i === 0 ? 0 : 0.2 + 0.8 * seeds[i + 3]!;
    geometry.setAttribute('seed', new THREE.InstancedBufferAttribute(seeds, 4));

    const seed = attribute<'vec4'>('seed', 'vec4');
    const isMote = smoothstep(0.05, 0.1, seed.w);
    const t = this.time;
    const { x0, x1, height } = bounds;
    // Slow sinking and wandering, wrapping round when they leave the room.
    const place = vec3(
      fract(seed.x.add(t.mul(0.0021).mul(seed.w))).mul(x1 - x0).add(x0),
      fract(seed.y.sub(t.mul(0.0042).mul(seed.w))).mul(height),
      fract(seed.z.add(t.mul(0.0016))).mul(2).sub(1).mul(HULL.radius),
    ).add(vec3(sin(t.mul(0.31).add(seed.y.mul(40))), sin(t.mul(0.23).add(seed.z.mul(50))), sin(t.mul(0.27).add(seed.x.mul(60)))).mul(0.12));
    const centre = mix(this.lamp, place, isMote);
    const view = cameraViewMatrix.mul(vec4(centre, 1));
    const size = mix(float(0.62), seed.w.mul(seed.w).mul(0.0065).add(0.0022), isMote);
    const material = new THREE.MeshBasicNodeMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
    });
    material.vertexNode = cameraProjectionMatrix.mul(vec4(view.xyz.add(vec3(positionGeometry.xy.mul(size), 0)), 1));

    const lampAway = length(place.sub(this.lamp));
    const eyeAway = length(place.sub(cameraPosition));
    const caught = float(1).div(lampAway.mul(lampAway).mul(1.5).add(0.5)).mul(smoothstep(0.25, 0.8, eyeAway));
    const twinkle = sin(t.mul(seed.x.mul(0.8).add(0.4)).add(seed.y.mul(70))).mul(0.35).add(0.65);
    const r = length(positionGeometry.xy).toVarying();
    const soft = smoothstep(1, 0.1, r);
    const glow = exp(r.mul(r).mul(-5)).sub(0.0068).max(0).mul(0.13);
    const brightness = mix(glow, soft.mul(caught.mul(twinkle).toVarying()).mul(2.4), isMote.toVarying());
    material.colorNode = color('#ffb878').mul(this.strength).mul(brightness);
    this.object = new THREE.Mesh(geometry, material);
    this.object.frustumCulled = false;
    this.object.renderOrder = 10;
  }

  /** `strength` is 1 at the lamp's normal brightness. */
  update(time: number, lamp: THREE.Vector3, strength: number): void {
    this.time.value = time;
    this.lamp.value.copy(lamp);
    this.strength.value = strength;
  }
}
