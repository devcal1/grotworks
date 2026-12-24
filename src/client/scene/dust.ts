import * as THREE from 'three/webgpu';
import {
  attribute, cameraPosition, cameraProjectionMatrix, cameraViewMatrix, float, fract, length, positionGeometry, sin, smoothstep, uniform, vec3, vec4,
} from 'three/tsl';
import { HULL } from '../../sim/hull.ts';
import type { Room } from '../../sim/level.ts';

const MOTES = 700;

/** Motes hanging in the air of whichever room the camera is in, seen only where its lamp catches them. */
export class Dust {
  readonly object: THREE.Mesh;
  private readonly time = uniform(0);
  private readonly lamp = uniform(new THREE.Vector3());
  private readonly tint = uniform(new THREE.Color());
  private readonly low = uniform(new THREE.Vector3());
  private readonly size = uniform(new THREE.Vector3(1, 1, 1));

  constructor() {
    const plane = new THREE.PlaneGeometry(2, 2);
    const geometry = new THREE.InstancedBufferGeometry();
    geometry.index = plane.index;
    geometry.setAttribute('position', plane.getAttribute('position'));
    geometry.instanceCount = MOTES;
    const seeds = new Float32Array(MOTES * 4);
    for (let i = 0; i < seeds.length; i++) seeds[i] = ((i + 4) * 0.754877666 + Math.sin((i + 4) * 12.9898) * 43758.5453) % 1 + 1;
    for (let i = 0; i < seeds.length; i++) seeds[i]! %= 1;
    for (let i = 3; i < seeds.length; i += 4) seeds[i] = 0.2 + 0.8 * seeds[i]!;
    geometry.setAttribute('seed', new THREE.InstancedBufferAttribute(seeds, 4));

    const seed = attribute<'vec4'>('seed', 'vec4');
    const t = this.time;
    // Slow sinking and wandering, wrapping round when they leave the room.
    const part = vec3(fract(seed.x.add(t.mul(0.0021).mul(seed.w))), fract(seed.y.sub(t.mul(0.0042).mul(seed.w))), fract(seed.z.add(t.mul(0.0016))));
    const place = this.low.add(part.mul(this.size))
      .add(vec3(sin(t.mul(0.31).add(seed.y.mul(40))), sin(t.mul(0.23).add(seed.z.mul(50))), sin(t.mul(0.27).add(seed.x.mul(60)))).mul(0.12));
    const view = cameraViewMatrix.mul(vec4(place, 1));
    const size = seed.w.mul(seed.w).mul(0.0065).add(0.0022);
    const material = new THREE.MeshBasicNodeMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
    });
    material.vertexNode = cameraProjectionMatrix.mul(vec4(view.xyz.add(vec3(positionGeometry.xy.mul(size), 0)), 1));

    const lampAway = length(place.sub(this.lamp));
    const eyeAway = length(place.sub(cameraPosition));
    const caught = float(1).div(lampAway.mul(lampAway).mul(1.5).add(0.5)).mul(smoothstep(0.25, 0.8, eyeAway));
    const twinkle = sin(t.mul(seed.x.mul(0.8).add(0.4)).add(seed.y.mul(70))).mul(0.35).add(0.65);
    const soft = smoothstep(1, 0.1, length(positionGeometry.xy).toVarying());
    material.colorNode = this.tint.mul(soft).mul(caught.mul(twinkle).toVarying()).mul(2.4);
    this.object = new THREE.Mesh(geometry, material);
    this.object.frustumCulled = false;
    this.object.renderOrder = 10;
  }

  update(time: number, room: Room, lamp: { flame: THREE.Vector3; flicker: number; light: THREE.PointLight }): void {
    this.time.value = time;
    this.lamp.value.copy(lamp.flame);
    // Dimmer lamps catch fewer.
    this.tint.value.copy(lamp.light.color).multiplyScalar(lamp.flicker * (lamp.light.castShadow ? 1 : 0.6));
    this.low.value.set(room.x0, room.floor, -HULL.radius);
    this.size.value.set(room.x1 - room.x0, room.ceiling - room.floor, HULL.radius * 2);
  }
}
