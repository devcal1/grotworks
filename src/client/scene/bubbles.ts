import * as THREE from 'three/webgpu';
import { mix, normalView, vec3 } from 'three/tsl';

const MOST = 160;
interface Bubble { x: number; y: number; z: number; size: number; rise: number; phase: number; top: number; left: number }
const lay = new THREE.Matrix4();
const NONE = new THREE.Matrix4().makeScale(0, 0, 0);

/** Breath leaving goblins under water, rising to the surface. */
export class Bubbles {
  readonly mesh: THREE.InstancedMesh;
  private readonly live: Bubble[] = [];
  private shown = 0;

  constructor() {
    const material = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
    // Bright rims and clear middles.
    const rim = normalView.z.clamp(0, 1).oneMinus();
    material.colorNode = mix(vec3(0.12, 0.3, 0.3), vec3(0.75, 1, 0.95), rim.mul(rim));
    material.opacityNode = rim.mul(0.75).add(0.12);
    this.mesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 2), material, MOST);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 8;
    for (let i = 0; i < MOST; i++) this.mesh.setMatrixAt(i, NONE);
  }

  /** Let some go from a mouth. `top` is the surface above it. */
  blow(at: { x: number; y: number; z: number }, top: number, count: number, spread = 0.08): void {
    for (let i = 0; i < count && this.live.length < MOST; i++) {
      const off = () => (Math.random() - 0.5) * 2 * spread;
      const size = 0.008 + Math.random() ** 2 * 0.032;
      this.live.push({ x: at.x + off(), y: at.y + off(), z: at.z + off(), size, rise: 0.45 + size * 14 + Math.random() * 0.25, phase: Math.random() * 7, top, left: 0.3 + Math.random() * 0.9 });
    }
  }

  update(time: number, dt: number): void {
    for (let i = this.live.length - 1; i >= 0; i--) {
      const b = this.live[i]!;
      b.y = Math.min(b.y + b.rise * dt, b.top - b.size);
      // They gather under the surface for a moment before they burst.
      if (b.y >= b.top - b.size && (b.left -= dt) <= 0) this.live.splice(i, 1);
    }
    for (const [i, b] of this.live.entries()) {
      const wobble = Math.sin(time * 6 + b.phase) * 0.02;
      lay.makeScale(b.size * 1.1, b.size * (0.9 + Math.sin(time * 9 + b.phase) * 0.1), b.size * 1.1).setPosition(b.x + wobble, b.y, b.z + Math.cos(time * 5 + b.phase) * 0.02);
      this.mesh.setMatrixAt(i, lay);
    }
    // The renderer fixes how many there are when it first draws, so spare ones shrink to nothing.
    for (let i = this.live.length; i < this.shown; i++) this.mesh.setMatrixAt(i, NONE);
    this.shown = this.live.length;
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
