import * as THREE from 'three/webgpu';
import { letGo } from './letgo.ts';
import type { Box } from '../../sim/boxes.ts';
import { LOOT } from '../../sim/salvage.ts';
import type { Sub } from '../../sim/world.ts';
import { treasureOf } from './treasure.ts';

/** All the salvage aboard, thrown in a heap. New pieces drop in from above. */
export class Pile {
  readonly group = new THREE.Group();
  private readonly pieces = new Map<number, { mesh: THREE.Mesh; rest: number; speed: number }>();
  private readonly pen: Omit<Box, 'kind'>;
  private readonly painted: THREE.Material;
  private readonly falls: number;
  private known = '';

  /** `pen` is what it lies in, and `falls` the height that things drop from. */
  constructor(pen: Omit<Box, 'kind'>, painted: THREE.Material, falls: number) {
    this.pen = pen;
    this.painted = painted;
    this.falls = falls;
  }

  update(sub: Sub, wet: { y: number }, dt: number): void {
    this.stack(sub, wet);
    for (const p of this.pieces.values()) {
      if (p.mesh.position.y <= p.rest) continue;
      p.speed += 9 * dt;
      p.mesh.position.y = Math.max(p.rest, p.mesh.position.y - p.speed * dt);
      p.mesh.rotation.x += (p.mesh.position.y - p.rest) * dt * 2;
    }
  }

  /** Pile up what is aboard, in the order it came. */
  private stack({ trip, dive }: Sub, wet: { y: number }): void {
    const key = `${dive}:${trip.stowed}`;
    if (key === this.known) return;
    const fresh = this.known !== '' && this.known.startsWith(`${dive}:`);
    this.known = key;
    const { pen } = this;
    const kinds = LOOT[trip.mission];
    for (const [i, p] of this.pieces) if (!trip.stowed.includes(i)) {
      letGo(p.mesh);
      this.pieces.delete(i);
    }
    const lying: { x: number; z: number; r: number; top: number }[] = [];
    for (const [n, i] of trip.stowed.entries()) {
      const heavy = !!kinds[i]!.heavy;
      const [r, tall] = heavy ? [0.36, 0.5] : [0.2, 0.42];
      // Wherever in the pen it would come to rest lowest.
      let best = { x: 0, z: 0, y: Infinity };
      for (let k = 0; k < 24; k++) {
        const x = pen.x0 + r + 0.05 + (((k * 0.618 + n * 0.37) % 1) * (pen.x1 - pen.x0 - r * 2 - 0.1));
        const z = pen.z0 + r + 0.05 + (((k * 0.414 + n * 0.71) % 1) * (pen.z1 - pen.z0 - r * 2 - 0.1));
        const y = lying.reduce((most, l) => (Math.hypot(l.x - x, l.z - z) < (l.r + r) * 0.85 ? Math.max(most, l.top) : most), pen.y0 + 0.02);
        if (y < best.y) best = { x, z, y };
      }
      lying.push({ x: best.x, z: best.z, r, top: best.y + tall * 0.8 });
      const rest = best.y + tall * 0.55;
      if (this.pieces.has(i)) continue;
      const mesh = new THREE.Mesh(treasureOf(kinds[i]!), this.painted);
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.userData.wet = wet;
      mesh.scale.setScalar(heavy ? 0.56 : 0.92);
      mesh.position.set(best.x, fresh ? this.falls : rest, best.z);
      mesh.rotation.set(Math.sin(i * 3.1) * 0.35, i * 2.1, Math.sin(i * 5.3) * 0.4);
      this.pieces.set(i, { mesh, rest, speed: 1 });
      this.group.add(mesh);
    }
  }
}
