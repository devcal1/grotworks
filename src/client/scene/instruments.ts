/** The board of dials in front of the aeroplane's wheel: how high, whether that is changing, which way, and how each engine is. */
import * as THREE from 'three/webgpu';
import { RUNWAY } from '../../sim/flight.ts';
import { WHEEL } from '../../sim/plane.ts';
import type { Plane } from '../../sim/raid.ts';
import { TUNING } from '../../tuning.ts';
import type { Assets } from './assets.ts';
import { Timber } from './timber.ts';
import { Dial } from './works.ts';

const v3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const HIGHEST = 2000;
/** The steepest climb that the needle can show, metres a second. */
const STEEPEST = 10;
/** Where each engine's own dial is: on the side of her that it is, and in the same order. */
const ASIDE = [-0.53, -0.38, 0.38, 0.53];

export class Instruments {
  readonly group = new THREE.Group();
  private readonly height: Dial;
  private readonly climb: Dial;
  private readonly compass: Dial;
  private readonly engines: Dial[];
  private readonly lamps: { mesh: THREE.Mesh; tint: THREE.Color }[];
  /** Beads round the compass: the city, and home. */
  private readonly beads: THREE.Object3D[];

  constructor(assets: Assets, painted: THREE.Material) {
    const { group } = this;
    // In a row over the top of the wheel's rim, tipped back to face whoever stands at it, and below where the runway will be.
    group.position.set(WHEEL.x + 0.4, 0.31, 0);
    group.rotation.set(-0.32, -Math.PI / 2, 0, 'YXZ');
    const t = new Timber(931);
    t.block([-0.64, -0.08, -0.07], [0.64, 0.05, -0.03], '#6d5138');
    for (const s of [-1, 1]) t.beam(v3(s * 0.45, -0.42, -0.08), v3(0, 1, 0), v3(1, 0, 0), [0.75, 0.06, 0.05], '#5a4a3a');
    const board = new THREE.Mesh(t.geometry(), painted);
    board.castShadow = board.receiveShadow = true;
    group.add(board);
    const put = (dial: Dial, x: number, y: number) => {
      dial.group.position.set(x, y, 0);
      group.add(dial.group);
      return dial;
    };
    this.height = put(new Dial(assets, painted, 0.09, { title: 'HEIGHT', marks: [0, 500, 1000, 1500, 2000], most: HIGHEST }), -0.21, 0);
    this.compass = put(new Dial(assets, painted, 0.09, { title: '', marks: [], most: 1, compass: true }), 0, 0);
    this.climb = put(new Dial(assets, painted, 0.09, { title: 'DOWN OR UP', marks: [], most: 1, red: 0, green: [0.5, 1] }), 0.21, 0);
    this.engines = [0, 1, 2, 3].map((i) => put(new Dial(assets, painted, 0.056, { title: 'FUEL', marks: [], most: 1, green: [0.22, 1] }), ASIDE[i]!, -0.02));
    this.lamps = this.engines.map((_, i) => {
      const tint = new THREE.Color('#241c18');
      const material = new THREE.MeshBasicNodeMaterial();
      material.color = tint;
      const mesh = new THREE.Mesh(new THREE.SphereGeometry(0.017, 12, 8), material);
      mesh.position.set(ASIDE[i]!, 0.062, 0.01);
      group.add(mesh);
      return { mesh, tint };
    });
    this.beads = ['#d8401f', '#3f8f4a'].map((color) => {
      const arm = new THREE.Group();
      const bead = new THREE.Mesh(new THREE.SphereGeometry(0.014, 10, 8), new THREE.MeshBasicNodeMaterial({ color }));
      bead.position.set(0, 0.1, 0.03);
      arm.add(bead);
      arm.position.copy(this.compass.group.position);
      group.add(arm);
      return arm;
    });
  }

  update(plane: Plane, time: number, dt: number): void {
    this.height.point(Math.max(0, Math.min(1, plane.y / HIGHEST)), dt);
    this.climb.point(Math.max(0, Math.min(1, 0.5 + plane.climb / STEEPEST / 2)), dt);
    // The city lies due east of where she starts.
    this.compass.turn(plane.heading + Math.PI / 2);
    for (const [i, x] of [0, RUNWAY.edge].entries()) this.beads[i]!.rotation.z = plane.heading - Math.atan2(-plane.z, x - plane.x);
    for (const [i, e] of plane.engines.entries()) {
      this.engines[i]!.point(e.gone ? 0 : e.fire, dt);
      const { cooled } = TUNING.raid.engine;
      const { tint } = this.lamps[i]!;
      if (e.gone) tint.set('#0a0808');
      else if (e.blaze > 0) tint.set('#ff2a18').multiplyScalar(1.6 + Math.sin(time * 14));
      else if (e.fit || e.heat > 0.75) tint.set('#ff8a20').multiplyScalar(1 + Math.sin(time * 7) * 0.5);
      else if (e.heat > cooled) tint.set('#7a5a20');
      else tint.set('#2f7a3a');
    }
  }
}
