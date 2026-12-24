import * as THREE from 'three/webgpu';
import { RAIL, SHIP } from '../../sim/ship.ts';
import type { Player, Sub } from '../../sim/world.ts';
import { ease } from './goblin.ts';
import { IRON, Timber, WOOD } from './timber.ts';

const ROPE = '#b89a64';
/** Radius of a rope, and points along one that is out. */
const THICK = 0.021;
const POINTS = 14;

/** What the crew works on deck: the covers over the ladders' holes, and the ropes for whoever goes overboard. */
export class Deckwork {
  readonly group = new THREE.Group();
  private readonly covers: { lid: THREE.Group; swing: number | null }[];
  private readonly lines: { coil: THREE.Mesh; rope: THREE.Mesh }[];

  constructor(painted: THREE.Material) {
    this.covers = SHIP.covers.map((c, i) => {
      const [long, wide] = [c.x1 - c.x0, c.z1 - c.z0];
      const t = new Timber(700 + i);
      // Built shut, along -X from its hinge, its top flush with the deck.
      const boards = 5;
      for (let b = 0; b < boards; b++) t.block([-long + 0.012, -0.055, -wide / 2 + (wide * b) / boards + 0.008], [-0.012, 0, -wide / 2 + (wide * (b + 1)) / boards - 0.006], ['#7d6042', '#6f5338', '#876a49'][(b + i) % 3]!);
      for (const x of [-long + 0.16, -0.16]) t.block([x - 0.05, -0.1, -wide / 2 + 0.03], [x + 0.05, -0.055, wide / 2 - 0.03], '#5a4430');
      for (const z of [-wide / 2 + 0.14, wide / 2 - 0.14]) t.block([-0.3, 0, z - 0.03], [0.03, 0.012, z + 0.03], '#2b2a30', IRON);
      t.shape(new THREE.TorusGeometry(0.055, 0.012, 8, 18), new THREE.Matrix4().makeRotationX(Math.PI / 2).setPosition(-long + 0.17, 0.014, 0), '#3a3940', IRON, 0.7);
      const mesh = new THREE.Mesh(t.geometry(), painted);
      mesh.castShadow = mesh.receiveShadow = true;
      const lid = new THREE.Group();
      lid.position.set(c.x1, c.y1 + 0.004, (c.z0 + c.z1) / 2);
      lid.add(mesh);
      this.group.add(lid);
      return { lid, swing: null };
    });
    this.lines = SHIP.lines.map((l, i) => {
      const t = new Timber(720 + i);
      const side = Math.sign(l.z);
      // Hung in loops from a peg under the rail.
      for (let k = 0; k < 7; k++) {
        const r = 0.17 + t.random(-0.02, 0.025);
        t.shape(new THREE.TorusGeometry(r, THICK * 0.8, 7, 26).scale(1, 1.25, 1), new THREE.Matrix4().makeRotationZ(t.random(-0.12, 0.12)).setPosition(t.random(-0.02, 0.02), -r * 0.6, side * (k - 3) * 0.022), k % 3 === 1 ? '#a58653' : ROPE, WOOD, 0.4);
      }
      t.block([-0.03, 0.02, -0.12], [0.03, 0.08, 0.12], '#5a4430');
      const coil = new THREE.Mesh(t.geometry(), painted);
      coil.position.set(l.x, l.y, l.z);
      coil.castShadow = true;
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
