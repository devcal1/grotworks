import * as THREE from 'three/webgpu';
import { cameraPosition, exp, length, positionLocal, positionWorld, smoothstep, vec3 } from 'three/tsl';
import { BELL } from '../../sim/seafloor.ts';
import { groundAt } from '../../sim/seafloor.ts';
import { beamAt, DECKS, fromHalf, HALVES, railAt, SHIP, shipSkin, SPARS } from '../../sim/wreck.ts';
import { DRY } from './treasure.ts';
import { BRASS, IRON, Timber, WOOD } from './timber.ts';

const v3 = (p: { x: number; y: number; z: number }) => new THREE.Vector3(p.x, p.y, p.z);
const place = (x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) =>
  new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)).setPosition(x, y, z);

/** Old oak, some of it gone green, and a stripe of paint that somebody was once proud of. */
export const HULL = ['#5a5348', '#4b5248', '#64584a', '#3f4c46', '#574a44'];
const INSIDE = ['#4a3f3a', '#544639', '#3d4240'];
const FRAME = '#3f3833';

/** The wreck, in the world's coordinates, boarded over the same shape goblins bump into; and its bell, which still rings. */
export class Hulk {
  readonly group = new THREE.Group();
  private readonly bell: THREE.Mesh;

  constructor(painted: THREE.Material) {
    const t = new Timber(601);
    const pick = (from: string[]) => from[Math.floor(t.random() * from.length)]!;
    for (const h of HALVES) {
      const area = { u0: h.u0, u1: h.u1, v0: 0, v1: SHIP.girth };
      const boards = { wide: [0.34, 0.58] as [number, number], long: [1.2, 3.2] as [number, number] };
      t.curve((u, v, sunk) => v3(shipSkin(h, u, v, 0.1 - sunk)), area, h.holes, () => pick(HULL), boards);
      t.curve((u, v, sunk) => v3(shipSkin(h, u, v, sunk - 0.08)), area, h.holes, () => pick(INSIDE), boards);
      // Ribs, which the planking has left standing in places.
      for (let u = h.u0 + 0.3; u < h.u1; u += 1.15) {
        for (let v = 0.1; v < SHIP.girth - 0.6; v += 0.62) {
          const gone = h.holes.some((q) => u > q.u0 && u < q.u1 && v + 0.3 > q.v0 + 0.5 && v + 0.3 < q.v1 - 0.5);
          if (gone) continue;
          const [a, b] = [v3(shipSkin(h, u, v, -0.22)), v3(shipSkin(h, u, v + 0.62, -0.22))];
          const middle = a.clone().add(b).multiplyScalar(0.5);
          t.beam(middle, b.clone().sub(a), v3(shipSkin(h, u, v + 0.31, 1)).sub(v3(shipSkin(h, u, v + 0.31, 0))), [a.distanceTo(b) + 0.05, 0.24, 0.22], FRAME);
        }
      }
      // Rails, wales, and the keel.
      for (const [v, wide, tall, colour] of [[0, 0.34, 0.16, '#6b5a48'], [SHIP.girth, 0.34, 0.16, '#6b5a48'], [2.3, 0.2, 0.3, '#7d3f34'], [SHIP.girth - 2.3, 0.2, 0.3, '#7d3f34'], [SHIP.girth / 2, 0.4, 0.4, FRAME]] as const) {
        for (let u = h.u0; u < h.u1 - 0.1; u += 1.1) {
          const end = Math.min(u + 1.1, h.u1);
          if (h.holes.some((q) => (u + end) / 2 > q.u0 && (u + end) / 2 < q.u1 && v >= q.v0 && v <= q.v1)) continue;
          const [a, b] = [v3(shipSkin(h, u, v, 0.14)), v3(shipSkin(h, end, v, 0.14))];
          t.beam(a.clone().add(b).multiplyScalar(0.5), b.clone().sub(a), v3(shipSkin(h, u, v, 1)).sub(v3(shipSkin(h, u, v, 0))), [a.distanceTo(b) + 0.06, wide, tall], colour);
        }
      }
      // Torn ends: planks that go on past the break by whatever length was left.
      const broken = h.name === 'stern' ? h.u1 : h.u0;
      const on = h.name === 'stern' ? 1 : -1;
      for (let v = 0.3; v < SHIP.girth; v += 0.5) {
        if (h.holes.some((q) => broken >= q.u0 - 0.1 && broken <= q.u1 + 0.1 && v > q.v0 && v < q.v1)) continue;
        const long = t.random(0.2, 1.7);
        const [a, b] = [v3(shipSkin(h, broken - on * 0.3, v, 0.05)), v3(shipSkin(h, broken + on * long, v + t.random(-0.12, 0.12), 0.05 + t.random(-0.2, 0.35)))];
        t.beam(a.clone().add(b).multiplyScalar(0.5), b.clone().sub(a), v3(shipSkin(h, broken, v, 1)).sub(v3(shipSkin(h, broken, v, 0))), [a.distanceTo(b), 0.09, 0.4], pick(HULL));
      }
    }
    for (const d of DECKS) {
      const h = HALVES[d.half]!;
      for (let u = d.u0 + 0.2; u < d.u1; u += 0.42) {
        const half = beamAt(u) * 0.93;
        const [a, b] = [v3(fromHalf(h, u, d.up, -half)), v3(fromHalf(h, u, d.up, half))];
        t.beam(a.clone().add(b).multiplyScalar(0.5), b.clone().sub(a), v3(fromHalf(h, u, d.up + 1, 0)).sub(v3(fromHalf(h, u, d.up, 0))), [half * 2, 0.12, 0.38], pick(['#6b5d4c', '#5c5a4c', '#74644e']));
      }
      // What is left of a rail at the deck's edge.
      const edge = h.name === 'stern' ? d.u1 : d.u0;
      for (let k = -3; k <= 3; k++) if (k !== 1) {
        const [a, b] = [v3(fromHalf(h, edge, d.up, k * 0.9)), v3(fromHalf(h, edge, d.up + 0.85, k * 0.9))];
        t.beam(a.clone().add(b).multiplyScalar(0.5), b.clone().sub(a), v3(fromHalf(h, edge + 1, d.up, 0)).sub(v3(fromHalf(h, edge, d.up, 0))), [0.9, 0.12, 0.12], '#7a6850');
      }
    }
    for (const [a, b, r] of SPARS) {
      const [p, q] = [v3(a), v3(b)];
      const turn = new THREE.Matrix4().makeRotationFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), q.clone().sub(p).normalize()));
      t.shape(new THREE.CylinderGeometry(r * 0.6, r, p.distanceTo(q), 12, 6), turn.clone().setPosition(p.clone().add(q).multiplyScalar(0.5)), '#6a5844', WOOD, 0.5);
      for (const part of [0.15, 0.45, 0.75]) t.shape(new THREE.TorusGeometry(r * (1.05 - part * 0.4), 0.05, 6, 16).rotateX(Math.PI / 2), turn.clone().setPosition(p.clone().lerp(q, part)), '#34333b', IRON, 0.5);
    }
    // Rigging still made fast from the mast to the rails.
    const [stern] = HALVES;
    const top = v3(SPARS[1]![1]);
    for (const [u, side] of [[-12.5, 1], [-12.5, -1], [-6.5, 1], [-6.5, -1]] as const) {
      const foot = v3(fromHalf(stern!, u, railAt(u), side * beamAt(u)));
      const sag = top.clone().lerp(foot, 0.5);
      sag.y -= 0.9;
      t.shape(new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(top.clone().lerp(foot, 0.06), sag, foot), 14, 0.035, 5), new THREE.Matrix4(), '#7b6f55', WOOD, 0.3);
    }
    this.belfry(t);
    const hull = new THREE.Mesh(t.geometry(), painted);
    hull.userData.wet = DRY;

    const b = new Timber(602);
    b.shape(new THREE.LatheGeometry([[0, 0], [0.12, 0], [0.24, -0.08], [0.3, -0.3], [0.34, -0.52], [0.48, -0.68], [0.5, -0.74], [0.44, -0.74], [0.3, -0.5], [0.22, -0.12], [0, -0.08]].map(([x, y]) => new THREE.Vector2(x, y)), 28), new THREE.Matrix4(), '#b98a3c', BRASS, 0.4);
    b.shape(new THREE.SphereGeometry(0.09, 12, 8), place(0, -0.74, 0), '#34333b', IRON, 0.6);
    b.shape(new THREE.CylinderGeometry(0.02, 0.02, 0.6, 8), place(0, -0.45, 0), '#34333b', IRON, 0.6);
    this.bell = new THREE.Mesh(b.geometry(), painted);
    this.bell.position.set(BELL.x, BELL.y + 0.55, BELL.z);
    this.bell.userData.wet = DRY;

    // Someone's lantern hangs there, and has not gone out.
    const light = new THREE.PointLight('#6fffc4', 26, 30, 1.3);
    light.position.set(BELL.x + 0.95, BELL.y + 0.25, BELL.z);
    // And a fainter one at the masthead shows the shape of her from above.
    const mast = new THREE.PointLight('#58c8ff', 42, 32, 1.2);
    mast.position.copy(top).y += 0.9;
    const m = new THREE.SpriteNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
    const r = length(positionLocal.xy).mul(2);
    const far = length(positionWorld.sub(cameraPosition));
    m.colorNode = vec3(0.3, 1, 0.68).mul(exp(r.mul(-5)).sub(exp(-5)).max(0).add(exp(r.mul(-40)).mul(4))).mul(exp(far.mul(-0.022))).mul(smoothstep(0.6, 3, far));
    const glow = (at: THREE.Vector3, size: number) => {
      const s = new THREE.Sprite(m as unknown as THREE.SpriteMaterial);
      s.scale.setScalar(size);
      s.position.copy(at);
      s.renderOrder = 7;
      return s;
    };
    this.group.add(hull, this.bell, light, mast, glow(light.position, 6), glow(mast.position, 3.5));
  }

  /** The frame the bell hangs in, torn off the ship and stood up in the silt by somebody. */
  private belfry(t: Timber): void {
    const floor = groundAt(BELL.x, BELL.z);
    const top = BELL.y + 0.75;
    for (const side of [-1, 1]) {
      t.beam(new THREE.Vector3(BELL.x, (floor + top) / 2, BELL.z + side * 0.85), new THREE.Vector3(0, 1, -side * 0.06), new THREE.Vector3(1, 0, 0), [top - floor + 0.5, 0.22, 0.22], '#5c4a3a');
      t.beam(new THREE.Vector3(BELL.x + side * 0.55, floor + 0.7, BELL.z - 0.85), new THREE.Vector3(side * -0.8, 1.6, 0), new THREE.Vector3(0, 0, 1), [1.9, 0.14, 0.14], '#5c4a3a');
    }
    t.beam(new THREE.Vector3(BELL.x, top, BELL.z), new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 1, 0), [2.3, 0.2, 0.24], '#6b5744');
    t.beam(new THREE.Vector3(BELL.x + 0.5, top + 0.1, BELL.z), new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0), [1.3, 0.1, 0.1], '#6b5744');
    t.shape(new THREE.CylinderGeometry(0.1, 0.12, 0.26, 10), place(BELL.x + 0.95, BELL.y + 0.25, BELL.z), '#2e4a42', IRON, 0.5);
    t.shape(new THREE.CylinderGeometry(0.012, 0.012, 0.5, 6), place(BELL.x + 0.95, BELL.y + 0.6, BELL.z), '#34333b', IRON, 0.5);
  }

  /** It tolls every few seconds, which is what the sub has been steering by. */
  update(time: number): void {
    this.bell.rotation.x = Math.sin((time / 2.85) * Math.PI * 2) * 0.42;
  }
}
