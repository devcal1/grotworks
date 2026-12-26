/** The bomb bay as it is seen from inside: its doors, what hangs in the racks or is on its way along the rail, and what is left in the works. */
import * as THREE from 'three/webgpu';
import { hangs } from '../../sim/bay.ts';
import { SPECIAL } from '../../sim/bombs.ts';
import { RACKS } from '../../sim/plane.ts';
import type { Plane } from '../../sim/raid.ts';
import { BAY } from './airshape.ts';
import type { Assets } from './assets.ts';
import { ease } from './ease.ts';
import { bombShape } from './shows.ts';

/** How far out from the middle of her the racks are, and how high things hang in them and ride along to them. */
const [OUT, HANGS, RIDES] = [1.12, -0.27, 0.56];
/** Where the rail comes through from the works, and how far the doors swing. */
const STARTS = -1.75;
const SWINGS = 1.75;
/** Where each bomb in the works lies, by kind, the last to go first. */
const PLACES: [x: number, y: number, z: number][][] = [
  [[-5.68, -1.18, 0.84], [-5.68, -0.84, 0.84], [-5.68, -0.5, 0.9], [-5.68, -0.5, 1.24], [-5.68, -0.17, 1.07]],
  [[-6.42, -1.07, 0.92], [-6.42, -0.51, 0.96], [-6.42, 0.05, 1.0]],
  [[-6.92, -1.03, 0.95], [-6.92, -0.42, 0.98], [-6.92, 0.19, 1.01]],
  [[-6.1, -1.0, 1.36]],
];

export class BombBay {
  readonly group = new THREE.Group();
  private readonly doors: THREE.Object3D[];
  private readonly racks: { hook: THREE.Group; kinds: THREE.Mesh[]; lamp: THREE.Mesh; swing: number; drop: number }[];
  private readonly pile: THREE.Mesh[][];
  private open = 0;

  constructor(assets: Assets, painted: THREE.Material) {
    const shapes = [0, 1, 2, 3].map(bombShape);
    const bomb = (kind: number) => {
      const m = new THREE.Mesh(shapes[kind], painted);
      m.castShadow = m.receiveShadow = true;
      return m;
    };
    this.doors = [-1, 1].map((side, i) => {
      const door = new THREE.Mesh(assets.plane.get(`door${i}`)!, painted);
      door.position.set(0, BAY.y, side * BAY.half);
      door.castShadow = door.receiveShadow = true;
      return door;
    });
    const red = new THREE.MeshBasicNodeMaterial({ color: new THREE.Color(7, 0.5, 0.25) });
    this.racks = RACKS.map(({ side }) => {
      const hook = new THREE.Group();
      const kinds = shapes.map((_, k) => bomb(k));
      const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.05, 10, 8), red);
      // On the side of its nose that faces the catwalk.
      lamp.position.set(0, 0.36, -side * 0.42);
      hook.add(...kinds, lamp);
      this.group.add(hook);
      return { hook, kinds, lamp, swing: 0, drop: 0 };
    });
    this.pile = PLACES.map((places, k) => places.map(([x, y, z], i) => {
      const m = bomb(k);
      m.position.set(x, y, z);
      m.scale.setScalar(0.8);
      m.rotation.set(0, k === 1 ? Math.PI / 2 + i * 0.3 : 0, k === 1 ? 0 : k === 2 ? i * 0.7 : Math.PI / 2);
      return m;
    }));
    this.group.add(...this.doors, ...this.pile.flat());
  }

  /** True if anything has moved enough for the shadows to be drawn again. */
  update(plane: Plane, time: number, dt: number): boolean {
    const was = this.open;
    this.open = plane.doors;
    let moved = Math.abs(was - this.open) > 0.0005;
    for (const [i, door] of this.doors.entries()) door.rotation.x = (i ? -1 : 1) * this.open * SWINGS;
    for (const [i, r] of plane.racks.entries()) {
      const { hook, kinds, lamp } = this.racks[i]!;
      const { x, side } = RACKS[i]!;
      const own = this.racks[i]!;
      for (const [k, m] of kinds.entries()) {
        if (m.visible !== (k === r.holds)) moved = true;
        m.visible = k === r.holds;
      }
      lamp.visible = r.holds === SPECIAL && (r.armed >= 1 || (r.armed > 0 && Math.sin(time * 14) > 0));
      if (r.holds < 0) { own.swing = own.drop = 0; continue; }
      // Along under the tunnel lying down, and then it swings upright on its hook.
      const along = Math.min(1, r.wound / 0.85);
      const up = Math.max(0, (r.wound - 0.85) / 0.15);
      if (r.wound < 1) moved = true;
      own.drop = ease(own.drop, r.jam ? 1 : 0, 12, dt);
      const loose = r.jam ? 0.34 + Math.sin(time * 2.1 + i) * 0.05 : hangs(r) ? Math.sin(time * 1.3 + i * 2) * 0.012 : 0;
      own.swing = ease(own.swing, loose, 8, dt);
      hook.position.set(STARTS + (x - STARTS) * along, RIDES + (HANGS - RIDES) * up - own.drop * 0.18, side * OUT);
      hook.rotation.set(own.swing * side, 0, r.holds === 1 ? 0 : (1 - up) * Math.PI * 0.5 + own.swing * 0.5);
    }
    for (const [k, list] of this.pile.entries()) for (const [i, m] of list.entries()) m.visible = i < plane.stock[k]!;
    return moved;
  }
}
