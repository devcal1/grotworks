import * as THREE from 'three/webgpu';
import { groundAt } from '../../sim/shallows.ts';
import { BLOCK, DECKS, HAWSE, SHEER, SHIP } from '../../sim/ship.ts';
import type { Ship } from '../../sim/race.ts';
import type { Sub } from '../../sim/world.ts';
import type { Assets } from './assets.ts';
import { ease } from './goblin.ts';
import { Pile } from './pile.ts';
import { Timber, WOOD } from './timber.ts';
import { DRY, Reel } from './treasure.ts';
import { piece } from './vessel.ts';

const v3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const { top: TOP } = DECKS;
/** Where the cable comes out of her bow, and where the anchor hangs when it is home. */
export const EYE = v3(HAWSE + 0.2, TOP + 0.3, 0.66);
const HOME = v3(HAWSE - 0.5, TOP - 0.55, SHEER.halfAt(HAWSE - 0.5, TOP - 0.55) + 0.42);
const CABLE = 0.055;

/** The anchor and its cable, wherever they are. Everything is given in the vessel's coordinates. */
export class Mooring {
  readonly group = new THREE.Group();
  private readonly anchor: THREE.Mesh;
  private readonly cable: THREE.Mesh;

  constructor(assets: Assets, painted: THREE.Material) {
    this.anchor = piece(assets, 'anchor', painted);
    this.cable = new THREE.Mesh(new THREE.BufferGeometry(), painted);
    this.cable.frustumCulled = false;
    this.cable.userData.wet = DRY;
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

  constructor(assets: Assets, painted: THREE.Material) {
    this.mooring = new Mooring(assets, painted);
    this.reel = new Reel(painted);
    this.pile = new Pile({ x0: 5.7, x1: 7.4, y0: TOP, y1: TOP + 0.6, z0: 1.5, z1: 2.75 }, painted, TOP + 1.5);
    const { winch, windlass } = SHIP;
    this.drum = piece(assets, 'drum', painted);
    this.drum.position.set(winch.x, winch.y, winch.z);
    this.barrel = piece(assets, 'windlass', painted);
    this.coil = piece(assets, 'cable', painted);
    // From there to the hole in her bow.
    const c = new Timber(734);
    c.shape(new THREE.TubeGeometry(new THREE.LineCurve3(v3(0.02, 0.25, 0.2), v3(EYE.x - windlass.x, EYE.y - windlass.y, EYE.z)), 1, CABLE, 7), new THREE.Matrix4(), '#8f7a52', WOOD, 0.4);
    const taut = new THREE.Mesh(c.geometry(), painted);
    taut.userData.wet = DRY;
    this.coil.add(taut);
    for (const m of [this.barrel, this.coil]) m.position.set(windlass.x, windlass.y, windlass.z);
    // A low coaming round the heap.
    const coaming = piece(assets, 'coaming', painted);
    coaming.position.set(6.55, TOP, 2.125);
    this.group.add(this.mooring.group, this.reel.group, this.pile.group, this.drum, this.barrel, this.coil, coaming);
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
