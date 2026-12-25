import * as THREE from 'three/webgpu';
import { STALL } from '../../sim/dock.ts';
import type { Trip } from '../../sim/voyage.ts';
import { priceOf, type Ware, WARES } from '../../sim/yard.ts';
import { TUNING } from '../../tuning.ts';
import { ironRib, slamHandle } from './fitted.ts';
import { Sign, wrapped } from './signs.ts';
import { BRASS, IRON, Timber, WOOD } from './timber.ts';

const v3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const place = (x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) =>
  new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)).setPosition(x, y, z);
const rod = (r0: number, r1: number, long: number, sides = 12) => new THREE.CylinderGeometry(r0, r1, long, sides);

/** Each ware as it hangs on the wall: about 0.35 high round the origin, facing +Z. */
const SAMPLES: Record<Ware, (t: Timber) => void> = {
  crate(t) {
    t.block([-0.2, -0.17, -0.02], [0.2, -0.14, 0.2], '#8a6c4a');
    for (const y of [-0.1, 0.0]) {
      t.block([-0.21, y - 0.035, 0.19], [0.21, y + 0.035, 0.215], '#96784f');
      for (const s of [-1, 1]) t.block([s * 0.2 - 0.012, y - 0.035, -0.02], [s * 0.2 + 0.012, y + 0.035, 0.2], '#7d6246');
    }
    // What sticks out of the top is what is in it.
    for (const [x, r] of [[-0.12, 0.16], [-0.06, -0.08], [0.02, 0.05]] as const) t.beam(v3(x, 0.04, 0.05), v3(r, 1, 0), v3(0, 0, 1), [0.36, 0.022, 0.07], '#a5814f');
    t.shape(new THREE.BoxGeometry(0.2, 0.2, 0.016), place(0.08, 0.05, 0.11, -0.15, 0, 0.3), '#6b6f78', IRON, 0.7);
    for (let i = 0; i < 4; i++) t.shape(new THREE.TorusGeometry(0.052, 0.011, 6, 20), place(0.13, 0.05 + i * 0.02, 0.16, Math.PI / 2), i % 2 ? '#c4662e' : '#d9803f', BRASS, 0.5);
  },
  rope(t) {
    t.shape(rod(0.02, 0.024, 0.2), place(0, 0.12, 0.08, Math.PI / 2 - 0.1), '#33323a', IRON, 0.6);
    for (let i = 0; i < 8; i++) t.shape(new THREE.TorusGeometry(0.14 + (i % 3) * 0.008, 0.0145, 7, 30).scale(1, 1.12, 1), place(0.004 * (i % 2), -0.03, 0.03 + i * 0.018, 0, 0.05 * (i % 3 - 1), i), i % 2 ? '#b39a68' : '#9c8456', WOOD, 0.4);
    for (const y of [-0.1, -0.13]) t.shape(new THREE.TorusGeometry(0.045, 0.012, 6, 16).scale(1, 0.7, 1.9), place(-0.12, y + 0.05, 0.09, 0.2, 0, 0.9), '#b39a68', WOOD, 0.4);
  },
  slam(t) {
    slamHandle(t, 0.34);
    t.block([-0.09, -0.17, 0], [0.09, 0.02, 0.03], '#34333b', IRON);
  },
  tanks(t) {
    for (const s of [-1, 1]) {
      t.shape(new THREE.CapsuleGeometry(0.062, 0.2, 6, 18), place(s * 0.085, -0.02, 0.08), '#a3412c', IRON, 0.5);
      for (const y of [-0.09, 0.05]) t.shape(new THREE.TorusGeometry(0.065, 0.009, 6, 22), place(s * 0.085, y, 0.08, Math.PI / 2), '#8f6330', BRASS, 0.7);
      t.shape(rod(0.016, 0.02, 0.04), place(s * 0.085, 0.16, 0.08), '#a87434', BRASS, 0.7);
    }
    t.shape(new THREE.TorusGeometry(0.085, 0.01, 6, 18, Math.PI), place(0, 0.17, 0.08), '#a87434', BRASS, 0.7);
  },
  screw(t) {
    for (let i = 0; i < 5; i++) t.shape(rod(0.052, 0.022, 0.13, 12).scale(1, 1, 0.14), place(0, 0, 0.09, 0, 0, (i * Math.PI * 2) / 5).multiply(place(0, 0.085, 0, 0, 0.6)), '#a8742f', BRASS, 0.6);
    t.shape(new THREE.SphereGeometry(0.035, 12, 9), place(0, 0, 0.09), '#a8742f', BRASS, 0.7);
    t.shape(new THREE.TorusGeometry(0.17, 0.014, 8, 36).scale(1, 1, 3), place(0, 0, 0.09), '#4a4850', IRON, 0.7);
    for (let i = 0; i < 4; i++) t.shape(rod(0.007, 0.007, 0.34, 6), place(0, 0, 0.055, 0, 0, i * Math.PI / 4), '#34333b', IRON, 0.5);
  },
  ribs(t) {
    for (const [i, x] of [-0.13, 0, 0.13].entries()) {
      const at = (a: number) => v3(x + Math.cos(a) * 0.1, Math.sin(a) * 0.17, 0.05 + i * 0.012);
      ironRib(t, Array.from({ length: 7 }, (_, k) => at(-1.25 + k * 0.417)), v3(0, 0, 1), 0.03, 0.045, 0.008);
    }
  },
};

/** The boathouse's end wall, where Mungo hangs what the crew might be talked into. */
export class Stall {
  readonly group = new THREE.Group();
  private readonly wares: { hung: THREE.Mesh; tag: Sign }[];

  constructor(painted: THREE.Material, lit: THREE.Light[]) {
    const [first, last] = [STALL[0]!, STALL.at(-1)!];
    // Its own directions: +X is to port of the door, and +Z out from the wall.
    this.group.position.set(first.x - 0.05, 0, (first.z + last.z) / 2);
    this.group.rotation.y = Math.PI / 2;
    const middle = (first.z + last.z) / 2;
    const mesh = (t: Timber) => {
      const m = new THREE.Mesh(t.geometry(), painted);
      m.castShadow = m.receiveShadow = true;
      this.group.add(m);
      return m;
    };
    const t = new Timber(930);
    const half = 1.2;
    for (const y of [0.36, 1.2, 2.04]) t.beam(v3(0, y, 0.04), v3(1, 0, 0), v3(0, 1, 0), [half * 2 + 0.06, 0.06, 0.07], '#8a6c4a');
    for (const x of [-half, -0.39, 0.39, half]) t.beam(v3(x, 1.2, 0.035), v3(0, 1, 0), v3(1, 0, 0), [1.72, 0.055, 0.06], '#7d6246');
    t.block([-half, 0.36, 0.0], [half, 2.04, 0.018], '#4d3b30');
    // The arm that his lamp hangs from.
    t.beam(v3(0, 3.06, 0.6), v3(0, 0, 1), v3(0, 1, 0), [1.2, 0.08, 0.08], '#7d6246');
    t.beam(v3(0, 2.8, 0.3), v3(0, 0.85, 1), v3(1, 0, 0), [0.74, 0.06, 0.06], '#6b5138');
    mesh(t);

    const over = new Sign(1.7, 0.3, lit, 520);
    over.mesh.position.set(0, 2.24, 0.05);
    over.mesh.rotation.z = -0.012;
    over.write('over', (g, w, h) => {
      g.fillStyle = '#7d2f22';
      g.fillRect(0, 0, w, h);
      g.strokeStyle = '#d9b65e';
      g.lineWidth = h * 0.05;
      g.strokeRect(h * 0.07, h * 0.07, w - h * 0.14, h - h * 0.14);
      g.fillStyle = '#f0d795';
      g.textAlign = 'center';
      g.font = `900 ${h * 0.42}px Georgia`;
      g.fillText('MUNGO WILL FIT IT', w / 2, h * 0.52);
      g.font = `italic ${h * 0.21}px Georgia`;
      g.fillText('No refunds. No questions. No survivors have complained.', w / 2, h * 0.8);
    });
    this.group.add(over.mesh);

    this.wares = WARES.map(({ key }, i) => {
      const { y, z } = STALL[i]!;
      const s = new Timber(932 + i);
      SAMPLES[key](s);
      const hung = mesh(s);
      hung.position.set(middle - z, y + 0.185, 0.03);
      const tag = new Sign(0.7, 0.36, lit, 760);
      tag.mesh.position.set(middle - z, y - 0.2, 0.06);
      tag.mesh.rotation.set(-0.06, 0, [0.02, -0.015, 0.01, -0.02, 0.012, -0.01][i]!);
      this.group.add(tag.mesh);
      return { hung, tag };
    });
  }

  update({ bank, owned }: Trip): void {
    for (const [i, { hung, tag }] of this.wares.entries()) {
      const has = owned.includes(WARES[i]!.key);
      hung.visible = !has;
      tag.write(`${has},${bank >= priceOf(i)}`, (g, w, h) => paintTag(g, w, h, i, has, bank >= priceOf(i)));
    }
  }
}

function paintTag(g: CanvasRenderingContext2D, w: number, h: number, index: number, has: boolean, enough: boolean): void {
  const { title, does, key } = WARES[index]!;
  g.fillStyle = ['#e6d3a4', '#efe2c0', '#dcc592'][index % 3]!;
  g.fillRect(w * 0.01, h * 0.02, w * 0.98, h * 0.96);
  // What is fitted already is of no more interest.
  g.fillStyle = has ? '#3a241870' : '#3a2418';
  g.textAlign = 'center';
  g.font = `bold ${h * 0.21}px Georgia`;
  g.fillText(title, w / 2, h * 0.22);
  g.font = `600 ${h * 0.165}px Georgia`;
  for (const [i, line] of wrapped(g, does, w * 0.94).entries()) g.fillText(line, w / 2, h * (0.41 + i * 0.175));
  // A price that is out of reach is in pencil.
  g.fillStyle = has ? '#3a241866' : enough ? '#8c3b17' : '#7a6a5a';
  g.font = `bold ${h * 0.22}px Georgia`;
  g.fillText(`${TUNING.yard.price[key]} brass`, w / 2, h * 0.9);
  if (!has) return;
  g.translate(w / 2, h * 0.52);
  g.rotate(-0.14);
  g.strokeStyle = g.fillStyle = 'rgba(168,28,20,0.92)';
  g.lineWidth = h * 0.035;
  g.strokeRect(-w * 0.31, -h * 0.2, w * 0.62, h * 0.4);
  g.font = `bold ${h * 0.31}px Georgia`;
  g.fillText('FITTED', 0, h * 0.11);
}
