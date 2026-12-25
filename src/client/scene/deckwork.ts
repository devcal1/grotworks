import * as THREE from 'three/webgpu';
import { RAIL, SHIP } from '../../sim/ship.ts';
import type { Player, Sub } from '../../sim/world.ts';
import type { Assets } from './assets.ts';
import { ease } from './goblin.ts';
import { piece } from './vessel.ts';

const ROPE = '#b89a64';
/** Radius of a rope, and points along one that is out. */
const THICK = 0.021;
const POINTS = 14;

/** What the crew works on deck: the covers over the ladders' holes, and the ropes for whoever goes overboard. */
export class Deckwork {
  readonly group = new THREE.Group();
  private readonly covers: { lid: THREE.Group; swing: number | null }[];
  private readonly lines: { coil: THREE.Mesh; rope: THREE.Mesh }[];

  constructor(assets: Assets, painted: THREE.Material) {
    this.covers = SHIP.covers.map((c, i) => {
      const mesh = piece(assets, `cover_${i}`, painted);
      const lid = new THREE.Group();
      lid.position.set(c.x1, c.y1 + 0.004, (c.z0 + c.z1) / 2);
      lid.add(mesh);
      this.group.add(lid);
      return { lid, swing: null };
    });
    this.lines = SHIP.lines.map((l) => {
      const coil = piece(assets, 'life_line', painted);
      coil.position.set(l.x, l.y, l.z);
      const rope = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshStandardNodeMaterial({ color: ROPE, roughness: 0.95 }));
      rope.visible = rope.frustumCulled = false;
      this.group.add(coil, rope);
      return { coil, rope };
    });
  }

  update(sub: Sub, crew: Player[], time: number, dt: number): void {
    for (const [i, c] of this.covers.entries()) {
      const target = sub.open[SHIP.hatches.length + i] === false ? 0 : 1;
      c.swing = c.swing === null ? target : ease(c.swing, target, 7, dt);
      // Thrown right over, it lies on the deck beside its hole.
      c.lid.rotation.z = -c.swing * (Math.PI - 0.02);
      c.lid.position.y = SHIP.covers[i]!.y1 + 0.004 + c.swing * 0.01;
    }
    for (const [i, { coil, rope }] of this.lines.entries()) {
      const line = sub.ship?.lines[i];
      const them = line?.to ? crew.find((p) => p.id === line.to) : undefined;
      rope.visible = !!them;
      // What is out is no longer on the peg.
      coil.scale.setScalar(ease(coil.scale.x, them ? 0.62 : 1, 6, dt));
      if (!them) continue;
      const at = SHIP.lines[i]!;
      const from = new THREE.Vector3(at.x, RAIL, at.z);
      const to = new THREE.Vector3(them.x, them.y + 0.8, them.z);
      // Held off to one side of whoever it is, and not in their eyes.
      const aside = to.clone().sub(from).setY(0).normalize();
      to.add(new THREE.Vector3(-aside.z * 0.24, -0.12, aside.x * 0.24)).addScaledVector(aside, -0.3);
      const { part } = line!;
      // In the air it is thrown up and out; caught, it hangs between them.
      const far = from.distanceTo(to) * part;
      const bow = part < 1 ? 1.6 * Math.sin(part * Math.PI) : -Math.min(0.5, far * 0.05);
      const points = Array.from({ length: POINTS }, (_, k) => {
        const u = k / (POINTS - 1);
        const p = from.clone().lerp(to, u * part);
        p.y += Math.sin(u * Math.PI) * bow + Math.sin(u * 9 + time * 7) * 0.03 * u * (1 - u) * 4;
        return p;
      });
      rope.geometry.dispose();
      rope.geometry = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 30, THICK, 6);
    }
  }
}
