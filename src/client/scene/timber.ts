import * as THREE from 'three/webgpu';
import { attribute, float, mix, mx_noise_float, normalWorld, smoothstep, uv, vec2 } from 'three/tsl';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/** Repeatable randomness, so the room looks the same to everyone, every time. */
export function seeded(seed: number): () => number {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Collects crooked timber pieces and joins them into a single mesh. */
export class Timber {
  private readonly parts: THREE.BufferGeometry[] = [];
  private readonly random: () => number;

  constructor(seed: number) {
    this.random = seeded(seed);
  }

  /** A plank centred at a point. Grain runs along its longest side; `lean` tips it about X. */
  plank(at: [number, number, number], size: [number, number, number], tint: THREE.ColorRepresentation, crook = 0.008, lean = 0): void {
    const r = this.random;
    const g = new RoundedBoxGeometry(...size, 2, Math.min(0.018, Math.min(...size) * 0.3));
    const longest = size.indexOf(Math.max(...size));
    const position = g.getAttribute('position');
    const normal = g.getAttribute('normal');
    const grain = new Float32Array(position.count * 2);
    const color = new Float32Array(position.count * 3);
    const shade = new THREE.Color(tint).multiplyScalar(0.72 + r() * 0.5);
    shade.offsetHSL((r() - 0.5) * 0.02, (r() - 0.5) * 0.08, 0);
    const shift = r() * 100;
    const read = (a: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, i: number) => [a.getX(i), a.getY(i), a.getZ(i)];
    for (let i = 0; i < position.count; i++) {
      const p = read(position, i);
      const n = read(normal, i).map(Math.abs);
      const face = n.indexOf(Math.max(...n));
      const across = [0, 1, 2].find((axis) => axis !== longest && axis !== face)!;
      grain[i * 2] = p[longest]! + shift;
      grain[i * 2 + 1] = p[across]! + shift + face * 3;
      shade.toArray(color, i * 3);
    }
    g.setAttribute('uv', new THREE.BufferAttribute(grain, 2));
    g.setAttribute('tint', new THREE.BufferAttribute(color, 3));
    g.rotateX((r() - 0.5) * crook * 2);
    g.rotateY((r() - 0.5) * crook * 2);
    g.rotateZ((r() - 0.5) * crook * 2);
    g.rotateX(lean);
    g.translate(at[0], at[1], at[2]);
    this.parts.push(g);
  }

  build(): THREE.Mesh {
    const mesh = new THREE.Mesh(mergeGeometries(this.parts), timberMaterial());
    for (const part of this.parts) part.dispose();
    mesh.castShadow = mesh.receiveShadow = true;
    return mesh;
  }
}

/** Stand-in wood until the painted shader of stage 2: streaks along the grain, cool undersides. */
export function timberMaterial(): THREE.MeshStandardNodeMaterial {
  const material = new THREE.MeshStandardNodeMaterial({ roughness: 0.82 });
  const streaks = mx_noise_float(uv().mul(vec2(1.6, 34)));
  const blotches = mx_noise_float(uv().mul(vec2(1.1, 5)));
  const shade = float(1).add(streaks.mul(0.3)).add(blotches.mul(0.28));
  const under = smoothstep(0.2, -0.9, normalWorld.y).mul(0.2);
  const tint = attribute<'vec3'>('tint', 'vec3');
  material.colorNode = mix(tint.mul(shade), tint.bgr.mul(0.5), under);
  material.roughnessNode = float(0.82).sub(streaks.mul(0.15));
  return material;
}
