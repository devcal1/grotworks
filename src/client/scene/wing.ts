import * as THREE from 'three/webgpu';
import { ARCH, BERTHS, DOCK, GANGWAY, WING } from '../../sim/dock.ts';
import { RACES } from '../../sim/race.ts';
import type { Trip } from '../../sim/voyage.ts';
import type { Assets } from './assets.ts';
import { paintNote } from './dock.ts';
import { FLOAT } from '../../sim/ship.ts';
import { Sign, slate } from './signs.ts';
import { Timber, WOOD } from './timber.ts';
import { furled } from './rigging.ts';
import { OURS, shipLadders, THEIRS } from './vessel.ts';

const v3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const place = (x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) =>
  new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)).setPosition(x, y, z);

const { z0, z1 } = DOCK;
const { x0, x1, plank, steps, tread, rise } = WING;
const LONG = steps * tread;
/** Our ship alongside, and the gnomes' across the water, bow the other way. */
const OURS_AT = { x: 226, z: z1 + LONG + 0.1 + 4.15 };
const THEIRS_AT = { x: 219, z: 27, size: 0.88 };

/** The sailing wing of the dock, in plain shapes: its board, its gangplank, and the two ships. */
export class Wing {
  readonly group = new THREE.Group();
  private readonly note: Sign;
  private readonly ropes: Record<Trip['mission'], THREE.Object3D>;
  private readonly ships: { ship: THREE.Object3D; y: number }[] = [];

  constructor(assets: Assets, boards: THREE.Material, lit: THREE.Light[], hull: THREE.BufferGeometry, theirs: THREE.BufferGeometry, tide: number) {
    const t = new Timber(655);
    const wide = { wide: [0.22, 0.36] as [number, number], long: [1.4, 3.6] as [number, number] };
    t.planks({ at: v3(0, 0, 0), u: v3(1, 0, 0), v: v3(0, 0, 1), out: v3(0, 1, 0) }, { u0: x0 - 0.3, u1: x1, v0: z0, v1: z1 }, [], '#75604c', wide);
    t.planks({ at: v3(0, 0, z0), u: v3(1, 0, 0), v: v3(0, 1, 0), out: v3(0, 0, 1) }, { u0: x0, u1: x1, v0: 0, v1: 4.3 }, [], '#4f5650', wide);
    t.planks({ at: v3(x1, 0, 0), u: v3(0, 0, 1), v: v3(0, 1, 0), out: v3(-1, 0, 0) }, { u0: z0, u1: z1, v0: 0, v1: 4.3 }, [], '#4c524e', wide);
    const arch = { u0: ARCH.z0, u1: ARCH.z1, v0: -0.1, v1: ARCH.top };
    t.planks({ at: v3(x0, 0, 0), u: v3(0, 0, 1), v: v3(0, 1, 0), out: v3(1, 0, 0) }, { u0: z0, u1: z1, v0: 0, v1: 4.3 }, [arch], '#4c524e', wide);
    // The archway's lining, with its corners cut across.
    const [middle, high] = [(DOCK.x1 + x0) / 2, ARCH.top];
    for (const z of [ARCH.z0, ARCH.z1]) t.beam(v3(middle, high / 2, z), v3(0, 1, 0), v3(0, 0, 1), [high, 0.1, 0.46], '#7d6246');
    t.beam(v3(middle, high, (ARCH.z0 + ARCH.z1) / 2), v3(0, 0, 1), v3(0, 1, 0), [ARCH.z1 - ARCH.z0 + 0.1, 0.1, 0.46], '#7d6246');
    for (const s of [-1, 1]) t.beam(v3(middle, high - 0.24, (ARCH.z0 + ARCH.z1) / 2 + s * 1.12), v3(0, 1, -s), v3(0, 1, s), [0.72, 0.09, 0.44], '#7d6246');

    for (let x = x0 + 0.5; x < x1; x += 1.9) t.beam(v3(x, 4.0, 0), v3(0, -0.09, 1), v3(0, 1, 0), [7.4, 0.22, 0.16], '#4d3f38');
    for (const [z, y] of [[-2.9, 4.2], [z1 - 0.1, 3.7]] as const) t.beam(v3((x0 + x1) / 2, y, z), v3(1, 0, 0), v3(0, 1, 0), [x1 - x0 + 0.3, 0.22, 0.2], '#574840');
    for (let z = z0; z < 1.6; z += 0.36) for (let x = x0; x < x1 - 1; x += 3.6) if (t.random() > 0.12 + Math.max(0, z) * 0.28) t.beam(v3(Math.min(x + 1.75, x1 - 1.75), 4.25 - z * 0.09, z), v3(1, t.random(-0.01, 0.01), 0), v3(0, 1, 0.09), [3.5, 0.05, 0.32], '#443a3a');
    const posts = [x0 + 0.1, 211.6, 216.6, 221.4, plank - 0.75, plank + 0.75, x1 - 0.1];
    for (const x of posts) t.shape(new THREE.CylinderGeometry(0.12, 0.15, 6.7, 12), place(x, 0.35, z1 + 0.02), '#5b4636', WOOD, 0.5);
    const rope = (a: THREE.Vector3, b: THREE.Vector3, sag: number, into = t) => {
      const low = a.clone().lerp(b, 0.5);
      low.y -= sag;
      into.shape(new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(a, low, b), 16, 0.026, 7), new THREE.Matrix4(), '#a08c62', WOOD, 0.4);
    };
    for (const [i, x] of posts.entries()) if (i && i !== 5) for (const y of [0.95, 0.55]) rope(v3(posts[i - 1]!, y, z1), v3(x, y, z1), 0.2);
    for (const s of [-1, 1]) {
      const x = plank + s * 0.58;
      t.beam(v3(x, GANGWAY + 0.45, z1 + LONG), v3(0, 1, 0), v3(1, 0, 0), [1.3, 0.08, 0.08], '#6b5642');
      rope(v3(plank + s * 0.75, 1.0, z1), v3(x, GANGWAY + 1.0, z1 + LONG), 0.12);
      t.beam(v3(x, GANGWAY / 2 - 0.1, z1 + LONG / 2), v3(0, GANGWAY, LONG), v3(1, 0, 0), [Math.hypot(GANGWAY, LONG) + 0.1, 0.09, 0.14], '#5b4636');
    }
    for (let i = 0; i < steps * 2; i++) t.beam(v3(plank, 0.01 + (i * rise) / 2, z1 + 0.12 + i * tread / 2), v3(1, t.random(-0.02, 0.02), 0), v3(0, 1, -rise / tread), [1.14, 0.05, 0.2], i % 5 === 3 ? '#96784f' : '#7a6048');

    const { x } = BERTHS.race;
    t.block([x - 0.95, 0.72, z0], [x + 0.95, 1.86, z0 + 0.03], '#4c5a4c');
    for (const y of [0.7, 1.88]) t.beam(v3(x, y, z0 + 0.03), v3(1, 0, 0), v3(0, 1, 0), [2.0, 0.07, 0.08], '#8a6c4a');
    for (const s of [-1, 1]) t.beam(v3(x + s * 0.97, 1.29, z0 + 0.03), v3(0, 1, 0), v3(0, 0, 1), [1.25, 0.07, 0.08], '#8a6c4a');
    const wood = new THREE.Mesh(t.geometry(), boards);
    wood.castShadow = wood.receiveShadow = true;
    wood.userData.wet = { y: tide + 0.12 };
    this.group.add(wood);

    const barrier = (at: number) => {
      const r = new Timber(660);
      for (const y of [0.95, 0.55]) rope(v3(at - 0.75, y, z1), v3(at + 0.75, y, z1), 0.16, r);
      for (const dx of [-0.35, 0, 0.35]) r.block([at + dx - 0.05, 0.52, z1 - 0.012], [at + dx + 0.05, 0.82, z1 + 0.012], '#a8322a');
      const mesh = new THREE.Mesh(r.geometry(), boards);
      this.group.add(mesh);
      return mesh;
    };
    this.ropes = { dive: barrier(DOCK.plank), race: barrier(plank) };

    this.note = new Sign(0.72, 0.92, lit);
    const at = BERTHS.race.notes[0]!;
    this.note.mesh.position.set(at.x, at.y + 0.04, at.z + 0.012);
    this.note.mesh.rotation.z = -0.03;
    this.group.add(this.note.mesh);
    // Which way to go, over each side of the archway.
    for (const [words, side, turn] of [['Sailing', DOCK.x1 - 0.06, -1], ['Diving', x0 + 0.06, 1]] as const) {
      const s = new Sign(1.3, 0.42, lit);
      s.mesh.position.set(side, 3.28, 0.5);
      s.mesh.rotation.y = turn * Math.PI / 2;
      s.write(words, (g, w, h) => {
        slate(g, w, h);
        g.font = `bold ${h * 0.5}px Georgia`;
        g.fillText(words, w / 2, h * 0.67);
      });
      this.group.add(s.mesh);
    }

    for (const [geometry, look, spot, turn, size] of [[hull, OURS, OURS_AT, 0, 1], [theirs, THEIRS, THEIRS_AT, Math.PI, THEIRS_AT.size]] as const) {
      const ship = new THREE.Group();
      ship.add(new THREE.Mesh(geometry, boards), new THREE.Mesh(furled(turn ? 931 : 930, look), boards), shipLadders(boards));
      const y = tide - FLOAT * size;
      ship.position.set(spot.x, y, spot.z);
      ship.rotation.y = turn;
      ship.scale.setScalar(size);
      ship.traverse((o) => { o.userData.wet = { y: tide + 0.25 }; });
      this.group.add(ship);
      this.ships.push({ ship, y });
    }
  }

  update(trip: Trip, time: number): void {
    this.ropes.dive.visible = trip.mission !== 'dive';
    this.ropes.race.visible = trip.mission !== 'race';
    const taken = trip.mission === 'race' && trip.job === 0;
    this.note.write(`${taken}`, (g, w, h) => paintNote(g, w, h, RACES[0]!, 0, taken));
    for (const [i, { ship, y }] of this.ships.entries()) {
      ship.position.y = y + Math.sin(time * 0.55 + i * 2) * 0.03;
      ship.rotation.x = Math.sin(time * 0.43 + i) * 0.008;
    }
  }
}
