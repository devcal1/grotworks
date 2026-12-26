import * as THREE from 'three/webgpu';
import { ARCH, BERTHS, DOCK, FIELD, WING } from '../../sim/dock.ts';
import { FLOORS } from '../../sim/plane.ts';
import { RAIDS } from '../../sim/raids.ts';
import type { Trip } from '../../sim/voyage.ts';
import { airframe } from './aircraft.ts';
import { paintNote } from './dock.ts';
import { Sign, slate } from './signs.ts';
import { Timber, WOOD } from './timber.ts';
import { barrier, rope } from './wing.ts';

const v3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const place = (x: number, y: number, z: number) => new THREE.Matrix4().setPosition(x, y, z);
const { z0, z1 } = DOCK;
const { x0, x1, plank, steps, tread, rise } = FIELD;
const [LONG, HIGH] = [steps * tread, steps * rise];
/** She stands with her tail at the gangplank and her wings clear of the roof, level with its top step at her tail walk. */
const HER = { x: plank + 9.2, y: HIGH - FLOORS.tail, z: z1 + LONG + 1.75 };
/** The top of the cliff, under her wheels, and where it ends. */
const LAND = { y: HER.y - 3.82, x0: 242, x1: 300, z1: 52 };

/** The flying wing of the dock: its board, its gangplank, and the aeroplane on a cliff top beyond it. */
export class Field {
  readonly group = new THREE.Group();
  private readonly notes: Sign[];
  private readonly rope: THREE.Object3D;

  constructor(boards: THREE.Material, lit: THREE.Light[]) {
    const t = new Timber(671);
    const wide = { wide: [0.22, 0.36] as [number, number], long: [1.4, 3.6] as [number, number] };
    t.planks({ at: v3(0, 0, 0), u: v3(1, 0, 0), v: v3(0, 0, 1), out: v3(0, 1, 0) }, { u0: x0 - 0.3, u1: x1, v0: z0, v1: z1 }, [], '#74614b', wide);
    t.planks({ at: v3(0, 0, z0), u: v3(1, 0, 0), v: v3(0, 1, 0), out: v3(0, 0, 1) }, { u0: x0, u1: x1, v0: 0, v1: 4.3 }, [], '#5a5648', wide);
    t.planks({ at: v3(x1, 0, 0), u: v3(0, 0, 1), v: v3(0, 1, 0), out: v3(-1, 0, 0) }, { u0: z0, u1: z1, v0: 0, v1: 4.3 }, [], '#565244', wide);
    t.planks({ at: v3(x0, 0, 0), u: v3(0, 0, 1), v: v3(0, 1, 0), out: v3(1, 0, 0) }, { u0: z0, u1: z1, v0: 0, v1: 4.3 }, [{ u0: ARCH.z0, u1: ARCH.z1, v0: -0.1, v1: ARCH.top }], '#565244', wide);
    for (let x = x0 + 0.5; x < x1; x += 1.9) t.beam(v3(x, 4.0, 0), v3(0, -0.09, 1), v3(0, 1, 0), [7.4, 0.22, 0.16], '#4d3f38');
    for (const [z, y] of [[-2.9, 4.2], [z1 - 0.1, 3.7]] as const) t.beam(v3((x0 + x1) / 2, y, z), v3(1, 0, 0), v3(0, 1, 0), [x1 - x0 + 0.3, 0.22, 0.2], '#574840');
    for (let z = z0; z < 1.6; z += 0.36) for (let x = x0; x < x1 - 1; x += 3.6) if (t.random() > 0.12 + Math.max(0, z) * 0.28) t.beam(v3(Math.min(x + 1.75, x1 - 1.75), 4.25 - z * 0.09, z), v3(1, t.random(-0.01, 0.01), 0), v3(0, 1, 0.09), [3.5, 0.05, 0.32], '#443a3a');
    const posts = [x0 + 0.1, 236.6, 241.4, 246.2, plank - 0.75, plank + 0.75, x1 - 0.1];
    for (const x of posts) t.shape(new THREE.CylinderGeometry(0.12, 0.15, 6.7, 12), place(x, 0.35, z1 + 0.02), '#5b4636', WOOD, 0.5);
    for (const [i, x] of posts.entries()) if (i && i !== 5) for (const y of [0.95, 0.55]) rope(t, v3(posts[i - 1]!, y, z1), v3(x, y, z1), 0.2);
    for (const s of [-1, 1]) {
      const x = plank + s * 0.58;
      t.beam(v3(x, HIGH + 0.45, z1 + LONG), v3(0, 1, 0), v3(1, 0, 0), [1.3, 0.08, 0.08], '#6b5642');
      rope(t, v3(plank + s * 0.75, 1.0, z1), v3(x, HIGH + 1.0, z1 + LONG), 0.12);
      t.beam(v3(x, HIGH / 2 - 0.18, z1 + LONG / 2), v3(0, HIGH, LONG), v3(1, 0, 0), [Math.hypot(HIGH, LONG) + 0.1, 0.09, 0.2], '#5b4636');
      t.beam(v3(x, (HIGH + LAND.y) / 2 - 0.1, z1 + LONG - 0.1), v3(0, 1, 0), v3(1, 0, 0), [HIGH - LAND.y, 0.1, 0.1], '#5b4636');
    }
    for (let i = 0; i < steps; i++) t.beam(v3(plank, (i + 1) * rise - 0.03, z1 + (i + 0.5) * tread), v3(1, t.random(-0.02, 0.02), 0), v3(0, 1, 0), [1.14, 0.06, tread], i % 5 === 3 ? '#96784f' : '#7a6048');
    const { x } = BERTHS.raid;
    t.block([x - 1.45, 0.72, z0], [x + 1.45, 1.86, z0 + 0.03], '#5c4c4a');
    for (const y of [0.7, 1.88]) t.beam(v3(x, y, z0 + 0.03), v3(1, 0, 0), v3(0, 1, 0), [3.0, 0.07, 0.08], '#8a6c4a');
    for (const s of [-1, 1]) t.beam(v3(x + s * 1.47, 1.29, z0 + 0.03), v3(0, 1, 0), v3(0, 0, 1), [1.25, 0.07, 0.08], '#8a6c4a');
    // The crates and barrels that the simulation has along the wall.
    for (const [cx, cz, w, h] of [[x0 + 0.9, -2.7, 1.1, 0.9], [x0 + 2.1, -2.85, 0.8, 0.8]] as const) {
      t.block([cx - w / 2 + 0.02, 0, cz - w / 2 + 0.02], [cx + w / 2 - 0.02, h - 0.02, cz + w / 2 - 0.02], '#8d7355');
      for (const y of [0.06, h - 0.1]) t.block([cx - w / 2, y, cz - w / 2], [cx + w / 2, y + 0.1, cz + w / 2], '#6b5642');
    }
    for (const [cx, cz] of [[x1 - 0.7, -2.8], [x1 - 1.4, -2.95]] as const) {
      t.shape(new THREE.LatheGeometry([[0, 0], [0.25, 0], [0.31, 0.42], [0.25, 0.85], [0, 0.85]].map(([r, y]) => new THREE.Vector2(r, y)), 18), place(cx, 0, cz), '#7a5a3c', WOOD, 0.4);
      for (const y of [0.18, 0.66]) t.shape(new THREE.TorusGeometry(0.29, 0.016, 6, 24).rotateX(Math.PI / 2), place(cx, y, cz), '#33323a', [0.85, 0.5, 1], 0.4);
    }
    const wood = new THREE.Mesh(t.geometry(), boards);
    wood.castShadow = wood.receiveShadow = true;

    // The cliff top, with a strip of boards along it to take off from, and nothing at the end of that.
    const g = new Timber(672);
    g.block([LAND.x0, LAND.y - 4, z1 + 0.2], [LAND.x1, LAND.y, LAND.z1], '#39422f');
    for (let i = 0; i < 26; i++) g.shape(new THREE.DodecahedronGeometry(g.random(0.5, 1.3)), place(LAND.x0 + g.random(-0.5, 0.4), LAND.y - g.random(0.5, 2.4), z1 + 0.8 + i * 1.8), '#4a4844', WOOD, 0.3);
    for (let along = LAND.x0 + 2; along < LAND.x1 - 2; along += 0.62) g.beam(v3(along, LAND.y + 0.02, HER.z), v3(0, g.random(-0.004, 0.004), 1), v3(0, 1, 0), [9 + g.random(-0.5, 0.5), 0.06, 0.55], '#5f5344');
    const land = new THREE.Mesh(g.geometry(), boards);
    land.receiveShadow = true;

    const { group: plane } = airframe(boards, true);
    plane.position.set(HER.x, HER.y, HER.z);
    this.group.add(wood, land, plane, this.rope = barrier(boards, plank));

    this.notes = BERTHS.raid.notes.map((at, i) => {
      const note = new Sign(0.72, 0.92, lit);
      note.mesh.position.set(at.x, at.y + 0.04, at.z + 0.012);
      note.mesh.rotation.z = [0.025, -0.018, 0.03][i]!;
      this.group.add(note.mesh);
      return note;
    });
    for (const [words, side, turn] of [['Flying', WING.x1 - 0.06, -1], ['Sailing', x0 + 0.06, 1]] as const) {
      const s = new Sign(1.3, 0.42, lit);
      s.mesh.position.set(side, 3.28, 0.5);
      s.mesh.rotation.y = (turn * Math.PI) / 2;
      s.write(words, (c, w, h) => {
        slate(c, w, h);
        c.font = `bold ${h * 0.5}px Georgia`;
        c.fillText(words, w / 2, h * 0.67);
      });
      this.group.add(s.mesh);
    }
  }

  update(trip: Trip): void {
    this.rope.visible = trip.mission !== 'raid';
    for (const [i, note] of this.notes.entries()) {
      const at = trip.raids[i]!;
      const taken = trip.mission === 'raid' && trip.job === at;
      note.write(`${at},${taken}`, (g, w, h) => paintNote(g, w, h, RAIDS[at]!, i, taken));
    }
  }
}
