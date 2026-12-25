import * as THREE from 'three/webgpu';
import type { SubLevel } from '../../sim/level.ts';
import { PARTS } from '../../sim/parts.ts';
import type { Sub } from '../../sim/world.ts';
import { TUNING } from '../../tuning.ts';
import type { Beat } from './beats.ts';
import { Sign } from './signs.ts';
import { BRASS, IRON, Timber, WOOD } from './timber.ts';

const place = (x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) =>
  new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)).setPosition(x, y, z);
const rod = (r0: number, r1: number, long: number, sides = 12) => new THREE.CylinderGeometry(r0, r1, long, sides);

/** A square of boiler iron, lying flat, with a rivet hole in each corner and one to hang it by. */
export function plate(t: Timber): void {
  t.block([-0.2, 0.02, -0.2], [0.2, 0.045, 0.2], '#5b5f68', IRON);
  // Turned up a little all round, from when it was cut.
  for (const s of [-1, 1]) {
    t.block([-0.2, 0.012, s * 0.19 - 0.014], [0.2, 0.05, s * 0.19 + 0.014], '#747983', IRON);
    t.block([s * 0.19 - 0.014, 0.012, -0.2], [s * 0.19 + 0.014, 0.05, 0.2], '#747983', IRON);
  }
  for (const x of [-0.145, 0.145]) for (const z of [-0.145, 0.145]) t.shape(rod(0.02, 0.02, 0.012), place(x, 0.047, z), '#15141a', IRON, 0);
  t.shape(rod(0.026, 0.026, 0.012), place(0, 0.047, 0), '#15141a', IRON, 0);
  // Rust creeping in from one corner.
  for (const [x, z, r] of [[0.13, 0.15, 0.05], [0.09, 0.165, 0.035], [0.155, 0.1, 0.03], [-0.17, -0.12, 0.024], [0.05, 0.172, 0.018]] as const) t.shape(new THREE.CircleGeometry(r, 7), place(x, 0.0475 + r * 0.01, z, -Math.PI / 2, 0, r * 60), '#6b5148', IRON, 0.05);
}

/** Copper wire wound on a wooden bobbin, standing on its end. */
export function coil(t: Timber): void {
  for (const y of [0.014, 0.146]) t.shape(rod(0.115, 0.115, 0.026, 20), place(0, y, 0), '#7a5638', WOOD, 0.5);
  t.shape(rod(0.05, 0.05, 0.17, 12), place(0, 0.085, 0), '#4b3324', WOOD, 0.3);
  for (let i = 0; i < 6; i++) t.shape(new THREE.TorusGeometry(0.083 + (i % 2) * 0.006, 0.0125, 6, 24), place(0, 0.038 + i * 0.0165, 0, Math.PI / 2, 0.03 * (i % 3 - 1)), i % 2 ? '#c4662e' : '#d9803f', BRASS, 0.5);
  t.shape(new THREE.TorusGeometry(0.06, 0.007, 5, 12, 2.3), place(0.09, 0.1, 0.05, 0.4, 0.9, 0.3), '#d9803f', BRASS, 0.6);
}

/** The rack in the stores, with exactly as many of everything in it as there are. */
export class Rack {
  readonly group = new THREE.Group();
  private readonly hung: THREE.Mesh[][];
  /** Still swinging from being touched, by part. */
  private readonly swing = PARTS.map(() => 0);

  constructor(level: SubLevel, shapes: Record<(typeof PARTS)[number], THREE.BufferGeometry>, painted: THREE.Material) {
    const { racks } = level;
    const middle = (racks[0]!.z + racks[2]!.z) / 2;
    const floor = racks[0]!.y - 1;
    // Its own directions: +X is to port, and +Z out from the wall towards whoever stands at it.
    this.group.position.set(racks[0]!.x - 0.05, floor, middle);
    this.group.rotation.y = Math.PI / 2;
    const across = racks.map((r) => middle - r.z);
    const [planks, plates, coils] = across as [number, number, number];
    const mesh = (g: THREE.BufferGeometry) => {
      const m = new THREE.Mesh(g, painted);
      m.castShadow = m.receiveShadow = true;
      this.group.add(m);
      return m;
    };

    const t = new Timber(911);
    const [left, right] = [coils - 0.2, planks + 0.29];
    for (const y of [0.42, 0.98, 1.46]) t.block([left, y - 0.06, -0.01], [right, y + 0.06, 0.035], '#6b4f38');
    for (const x of [left, (plates + planks) / 2 + 0.01, right]) t.block([x - 0.03, 0.02, -0.005], [x + 0.03, 1.56, 0.05], '#7a5b40');
    // A trough for the planks to stand in, and a bar to keep them there.
    t.block([planks - 0.25, 0.1, 0.03], [planks + 0.26, 0.14, 0.27], '#6b4f38');
    t.block([planks - 0.25, 0.1, 0.25], [planks + 0.26, 0.27, 0.28], '#7a5b40');
    t.shape(rod(0.013, 0.013, 0.52), place(planks, 0.93, 0.255, 0, 0, Math.PI / 2), '#33323a', IRON, 0.6);
    for (const s of [-1, 1]) t.shape(rod(0.013, 0.013, 0.24), place(planks + s * 0.25, 0.93, 0.14, Math.PI / 2), '#33323a', IRON, 0.6);
    // A long peg for the plates, and one for each bobbin.
    t.shape(rod(0.016, 0.02, 0.4), place(plates, 0.98, 0.2, Math.PI / 2 - 0.06), '#33323a', IRON, 0.6);
    for (let i = 0; i < TUNING.parts.racks[2]!; i++) t.shape(rod(0.016, 0.02, 0.26), place(coils, 1.32 - i * 0.29, 0.13, Math.PI / 2 - 0.08), '#33323a', IRON, 0.6);
    mesh(t.geometry());

    const words = new Sign(right - left, 0.13, undefined, 620);
    words.write('names', (g, w, h) => {
      for (const [i, name] of ['PLANKS', 'IRON', 'WIRE'].entries()) {
        const [x, long] = [((across[i]! - left) / (right - left)) * w, ([0.46, 0.36, 0.32][i]! / (right - left)) * w];
        g.fillStyle = '#e6d6ab';
        g.fillRect(x - long / 2, h * 0.08, long, h * 0.84);
        g.strokeStyle = '#0006';
        g.lineWidth = 3;
        g.strokeRect(x - long / 2, h * 0.08, long, h * 0.84);
        g.fillStyle = '#2a1a12';
        g.font = `900 ${h * 0.56}px Georgia, serif`;
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillText(name, x, h * 0.53, long * 0.88);
      }
    });
    words.mesh.position.set((left + right) / 2, 1.47, 0.046);
    this.group.add(words.mesh);

    const luck = new Timber(912);
    const at = (kind: (typeof PARTS)[number], put: (m: THREE.Mesh, i: number) => void) => Array.from({ length: TUNING.parts.racks[PARTS.indexOf(kind)]! }, (_, i) => {
      const m = mesh(shapes[kind]);
      put(m, i);
      return m;
    });
    this.hung = [
      // On end, edge out, leaning on the wall and on one another. The nearest to hand goes first.
      at('plank', (m, i) => {
        m.position.set(planks - 0.2 + i * 0.058, 0.65, 0.13 + luck.random(-0.02, 0.02));
        m.rotation.set(luck.random(-0.05, 0.02), 0, Math.PI / 2 + luck.random(-0.03, 0.03));
      }),
      at('plate', (m, i) => {
        m.position.set(plates, 0.955, 0.045 + i * 0.036);
        m.rotation.set(Math.PI / 2 - 0.04, luck.random(-0.16, 0.16), 0, 'ZXY');
      }),
      at('coil', (m, i) => {
        m.position.set(coils, 1.32 - (TUNING.parts.racks[2]! - 1 - i) * 0.29, 0.05);
        m.rotation.set(Math.PI / 2 - 0.05, luck.random(0, 6), 0);
      }),
    ];
    for (const row of this.hung) for (const m of row) m.userData.rest = m.rotation.clone();
  }

  update({ rack }: Pick<Sub, 'rack'>, beats: Beat[], time: number, dt: number): void {
    for (const b of beats) if (b.what === 'hang' && b.index !== undefined) this.swing[b.index] = 1;
    for (const [k, row] of this.hung.entries()) {
      const swing = this.swing[k] = this.swing[k]! * Math.exp(-2.2 * dt);
      for (const [i, m] of row.entries()) {
        m.visible = i < rack[k]!;
        const rest = m.userData.rest as THREE.Euler;
        // Planks rattle; what hangs from a peg swings about it.
        const now = Math.sin(time * 9 + i * 0.5) * swing;
        if (k === 0) m.rotation.x = rest.x + now * 0.025;
        else m.rotation.y = rest.y + now * (k === 1 ? 0.16 : 0.3);
      }
    }
  }
}
