import * as THREE from 'three/webgpu';
import type { Loose } from '../../sim/loose.ts';
import type { Assets } from './assets.ts';
import { ease } from './goblin.ts';

/** Kegs, buckets and the like: where the simulation says, bobbing if the water has them. */
export class Afloat {
  readonly group = new THREE.Group();
  private readonly items: { mesh: THREE.Mesh; lift: number }[] = [];
  private readonly assets: Assets;
  private readonly painted: THREE.Material;

  constructor(assets: Assets, painted: THREE.Material) {
    this.assets = assets;
    this.painted = painted;
  }

  update(loose: Loose[], wet: (x: number, y: number, z: number) => { y: number }, time: number, dt: number): void {
    for (const [i, item] of loose.entries()) {
      let own = this.items[i];
      if (!own) {
        const mesh = new THREE.Mesh(this.assets.props.get(item.kind)!, this.painted);
        mesh.castShadow = mesh.receiveShadow = true;
        mesh.rotation.order = 'YXZ';
        own = this.items[i] = { mesh, lift: 0 };
        this.group.add(mesh);
      }
      own.lift = ease(own.lift, item.afloat ? 1 : 0, 3, dt);
      const t = time + i * 3.7;
      own.mesh.position.set(item.x, item.y + Math.sin(t * 1.7) * 0.018 * own.lift, item.z);
      own.mesh.rotation.set(
        (Math.sin(t * 1.3) * 0.16 + (item.kind === 'bottle' ? 0.9 : 0.1)) * own.lift, item.yaw, Math.sin(t * 1.05 + 1) * 0.14 * own.lift,
      );
      own.mesh.userData.wet = wet(item.x, item.y, item.z);
    }
  }
}
