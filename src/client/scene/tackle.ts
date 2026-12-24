import * as THREE from 'three/webgpu';
import { groundAt } from '../../sim/shallows.ts';
import { BLOCK, DECKS, HAWSE, SHEER, SHIP } from '../../sim/ship.ts';
import type { Ship } from '../../sim/race.ts';
import type { Sub } from '../../sim/world.ts';
import { ease } from './goblin.ts';
import { Pile } from './pile.ts';
import { BRASS, IRON, Timber, WOOD } from './timber.ts';
import { DRY, Reel } from './treasure.ts';

const v3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const place = (x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) =>
  new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)).setPosition(x, y, z);
const { top: TOP } = DECKS;
/** Where the cable comes out of her bow, and where the anchor hangs when it is home. */
export const EYE = v3(HAWSE + 0.2, TOP + 0.3, 0.66);
const HOME = v3(HAWSE - 0.5, TOP - 0.55, SHEER.halfAt(HAWSE - 0.5, TOP - 0.55) + 0.42);
const CABLE = 0.055;

/** An anchor, hung by its ring from the origin. */
function anchorShape(): THREE.BufferGeometry {
  const t = new Timber(730);
  const iron = '#4a4954';
  t.shape(new THREE.TorusGeometry(0.13, 0.03, 8, 20), place(0, -0.1, 0), iron, IRON, 0.7);
  t.shape(new THREE.CylinderGeometry(0.055, 0.085, 1.5, 12), place(0, -0.95, 0), iron, IRON, 0.6);
  t.beam(v3(0, -0.34, 0), v3(0, 0, 1), v3(0, 1, 0), [1.35, 0.15, 0.13], '#6b5642');
  for (const z of [-0.36, 0.36]) t.shape(new THREE.TorusGeometry(0.095, 0.018, 6, 16), place(0, -0.34, z), iron, IRON, 0.7);
  t.shape(new THREE.TorusGeometry(0.62, 0.07, 8, 26, 2.3).scale(1, 1, 1), place(0, -1.08, 0, 0, 0, Math.PI + 0.42), iron, IRON, 0.6);
  for (const s of [-1, 1]) t.beam(v3(s * 0.56, -1.28, 0), v3(s * 0.35, 1, 0), v3(0, 0, 1), [0.36, 0.05, 0.3], iron, { finish: IRON });
  return t.geometry();
}

/** The anchor and its cable, wherever they are. Everything is given in the vessel's coordinates. */
export class Mooring {
  readonly group = new THREE.Group();
  private readonly anchor: THREE.Mesh;
  private readonly cable: THREE.Mesh;

  constructor(painted: THREE.Material) {
    this.anchor = new THREE.Mesh(anchorShape(), painted);
    this.cable = new THREE.Mesh(new THREE.BufferGeometry(), painted);
    this.cable.frustumCulled = false;
    this.anchor.userData.wet = this.cable.userData.wet = DRY;
    this.anchor.castShadow = true;
    this.group.add(this.anchor, this.cable);
  }

  /** `out` takes the vessel's coordinates to the sea's directions about the point she floats over. */
  update(ship: Ship, out: THREE.Matrix4): void {
    const { anchor } = ship;
    this.group.visible = anchor.is !== 'gone';
    if (!this.group.visible) return;
    const back = out.clone().invert();
    const ring = HOME.clone();
    this.anchor.rotation.set(0, 0, 0);
    if (anchor.is === 'down') {
      // It goes down with the cable as that runs out, and then lies on its side.
      const floor = groundAt(anchor.x, anchor.z);
      const eye = EYE.clone().applyMatrix4(out);
      const y = Math.max(floor + 0.45, eye.y - Math.max(1, anchor.cable));
      ring.set(anchor.x - ship.x, y, anchor.z - ship.z);
      if (y - floor < 1) this.anchor.rotation.set(1.25, 0.4, 0.2);
      ring.applyMatrix4(back);
    }
    this.anchor.position.copy(ring);
    // Tight in a squall and hanging in a curve between them, always towards the real floor.
    const far = EYE.distanceTo(ring);
    const slack = anchor.is === 'down' ? Math.min(2.2, Math.sqrt(Math.max(0, anchor.cable ** 2 - far ** 2)) * 0.25) : 0.1;
    const down = v3(0, -1, 0).transformDirection(back);
    const points = Array.from({ length: 9 }, (_, i) => EYE.clone().lerp(ring, i / 8).addScaledVector(down, 4 * (i / 8) * (1 - i / 8) * slack));
    const t = new Timber(731);
    t.shape(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points), 28, CABLE, 7), new THREE.Matrix4(), '#8f7a52', WOOD, 0.4);
    this.cable.geometry.dispose();
    this.cable.geometry = t.geometry();
  }
}

/** What turns on her deck when there is a wreck below, the ropes that go over her side, and all the salvage she has aboard. */
export class Tackle {
  readonly group = new THREE.Group();
  private readonly mooring: Mooring;
  private readonly reel: Reel;
  private readonly pile: Pile;
  private readonly drum: THREE.Mesh;
  private readonly barrel: THREE.Mesh;
  private readonly coil: THREE.Mesh;
  private wound = 0;

  constructor(painted: THREE.Material) {
    this.mooring = new Mooring(painted);
    this.reel = new Reel(painted);
    this.pile = new Pile({ x0: 5.7, x1: 7.4, y0: TOP, y1: TOP + 0.6, z0: 1.5, z1: 2.75 }, painted, TOP + 1.5);
    const mesh = (t: Timber) => {
      const m = new THREE.Mesh(t.geometry(), painted);
      m.castShadow = m.receiveShadow = true;
      m.userData.wet = DRY;
      return m;
    };
    const { winch, windlass } = SHIP;
    // Both turn about X here, along her, or across her for the windlass.
    const d = new Timber(732);
    d.shape(new THREE.CylinderGeometry(0.15, 0.15, 0.46, 18), place(0, 0, 0, 0, 0, Math.PI / 2), '#8a7a5c', IRON, 0.5);
    for (let i = 0; i < 9; i++) d.shape(new THREE.TorusGeometry(0.16, 0.025, 6, 20), place(-0.18 + i * 0.045, 0, 0, 0, Math.PI / 2), i % 2 ? '#d9b878' : '#c4a468', WOOD, 0.4);
    for (const [s, a] of [[1, 0], [-1, Math.PI]] as const) {
      d.beam(v3(s * 0.36, Math.cos(a) * 0.15, 0), v3(0, Math.cos(a), 0), v3(1, 0, 0), [0.4, 0.04, 0.06], '#34333b', { finish: IRON });
      d.shape(new THREE.CylinderGeometry(0.03, 0.03, 0.2, 10), place(s * 0.46, Math.cos(a) * 0.31, 0, 0, 0, Math.PI / 2), '#96784f', [0, 0.7, 1], 0.5);
    }
    this.drum = mesh(d);
    this.drum.position.set(winch.x, winch.y, winch.z);

    const b = new Timber(733);
    b.shape(new THREE.CylinderGeometry(0.2, 0.2, 1.42, 10), place(0, 0, 0, Math.PI / 2), '#7d6246', WOOD, 0.5);
    for (const z of [-0.62, 0.62]) b.shape(new THREE.CylinderGeometry(0.25, 0.25, 0.09, 16), place(0, 0, z, Math.PI / 2), '#34333b', IRON, 0.6);
    // Bars to heave on.
    for (const [z, a] of [[-0.44, 0.3], [-0.44, 0.3 + Math.PI], [0.44, 1.87], [0.44, 1.87 + Math.PI]] as const) b.beam(v3(Math.cos(a) * 0.36, Math.sin(a) * 0.36, z), v3(Math.cos(a), Math.sin(a), 0), v3(0, 0, 1), [0.62, 0.06, 0.06], '#a08c62');
    this.barrel = mesh(b);
    const c = new Timber(734);
    for (let i = 0; i < 6; i++) c.shape(new THREE.TorusGeometry(0.25, CABLE, 7, 24), place(0, 0, -0.27 + i * 0.108), i % 2 ? '#8f7a52' : '#a08a60', WOOD, 0.4);
    c.shape(new THREE.TubeGeometry(new THREE.LineCurve3(v3(0.02, 0.25, 0.2), v3(EYE.x - windlass.x, EYE.y - windlass.y, EYE.z)), 1, CABLE, 7), new THREE.Matrix4(), '#8f7a52', WOOD, 0.4);
    this.coil = mesh(c);
    for (const m of [this.barrel, this.coil]) m.position.set(windlass.x, windlass.y, windlass.z);
    const net = new Timber(735);
    // A low coaming round the heap.
    const { x0, x1, z0, z1 } = { x0: 5.65, x1: 7.45, z0: 1.43, z1: 2.82 };
    for (const z of [z0, z1]) net.block([x0, TOP, z - 0.035], [x1, TOP + 0.16, z + 0.035], '#8a6c4a');
    for (const x of [x0, x1]) net.block([x - 0.035, TOP, z0], [x + 0.035, TOP + 0.16, z1], '#7d5f40');
    for (const x of [x0, x1]) for (const z of [z0, z1]) net.shape(new THREE.CylinderGeometry(0.05, 0.05, 0.22, 10), place(x, TOP + 0.11, z), '#8f6330', BRASS, 0.6);
    this.group.add(this.mooring.group, this.reel.group, this.pile.group, this.drum, this.barrel, this.coil, mesh(net));
  }

  update(sub: Sub, out: THREE.Matrix4, dt: number): void {
    const { ship, trip } = sub;
    this.reel.group.visible = !!ship && trip.phase === 'dive';
    if (!ship) return;
    this.mooring.update(ship, out);
    this.drum.rotation.x = trip.wound * Math.PI * 2;
    // As much is on the barrel as is not over the side.
    this.wound = ease(this.wound, ship.anchor.is === 'down' ? ship.anchor.cable : 0, 12, dt);
    this.barrel.rotation.z = -this.wound / 0.25;
    this.coil.visible = ship.anchor.is !== 'gone';
    this.pile.update(sub, DRY, dt);
    if (!this.reel.group.visible) return;
    const { rope } = trip;
    const end = v3(rope.x - ship.x, rope.y, rope.z - ship.z).applyMatrix4(out.clone().invert());
    this.reel.lay(v3(BLOCK.x, BLOCK.y, BLOCK.z), end, rope.long, false);
  }
}
