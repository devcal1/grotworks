import * as THREE from 'three/webgpu';
import { HULL, halfAt, inwardAt, radiusAt } from '../../sim/hull.ts';
import type { SubLevel } from '../../sim/level.ts';
import type { Player, Sub } from '../../sim/world.ts';
import type { Ware } from '../../sim/yard.ts';
import { ease } from './ease.ts';
import { Sign } from './signs.ts';
import { BRASS, IRON, Timber } from './timber.ts';

/** What the crew has bought, where it can be seen: inside the sub, and on her hull. */

const v3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const place = (x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) =>
  new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)).setPosition(x, y, z);
/** Mungo's red lead, so that new iron can be told from old. */
const LEAD = '#6e2c22';

/** A bent bar of new iron through some points, bolted at each. `out` is roughly the way it faces. */
export function ironRib(t: Timber, points: THREE.Vector3[], out: THREE.Vector3 | ((p: THREE.Vector3) => THREE.Vector3), thick: number, wide: number, bolt: number): void {
  const facing = (p: THREE.Vector3) => (out instanceof THREE.Vector3 ? out : out(p));
  for (const [i, a] of points.slice(0, -1).entries()) {
    const b = points[i + 1]!;
    const middle = a.clone().add(b).multiplyScalar(0.5);
    t.beam(middle, b.clone().sub(a), facing(middle), [a.distanceTo(b) + thick * 0.6, thick, wide], LEAD, { finish: IRON, vary: 0.12, crooked: 0.002 });
    t.shape(new THREE.SphereGeometry(bolt, 8, 6), new THREE.Matrix4().setPosition(middle.addScaledVector(facing(middle), thick * 0.55)), '#5b5860', IRON, 0.8);
  }
}

/** The slamming lever's arm, standing up from the origin and out from a wall behind it, at -Z. */
export function slamHandle(t: Timber, long: number): void {
  t.shape(new THREE.CylinderGeometry(0.014, 0.019, long, 10), place(0, long / 2 - 0.16, 0.05), '#8f6330', BRASS, 0.6);
  t.shape(new THREE.CylinderGeometry(0.026, 0.026, 0.17, 12), place(0, long - 0.16, 0.05, 0, 0, Math.PI / 2), '#a3412c', [0, 0.6, 1], 0.5);
  for (const s of [-1, 1]) t.shape(new THREE.SphereGeometry(0.03, 10, 8), place(s * 0.088, long - 0.16, 0.05), '#b9802f', BRASS, 0.7);
}

/** Where in each room a rib stands, clear of the windows and of the stretches that leak. */
const RIBS = { helm: 7.45, hold: 2.95, lock: 2.15, stores: 6.2, loft: 5.5, engine: -6.4, sonar: -6.2 } as Record<string, number>;

export class Fitted {
  readonly group = new THREE.Group();
  /** One for each room that has them, and which. */
  readonly ribs: { mesh: THREE.Mesh; room: number }[] = [];
  /** The lever by the helm's door, and all that goes with it. */
  readonly slam = new THREE.Group();
  private readonly arm: THREE.Mesh;
  private pull = 0;

  constructor(level: SubLevel, painted: THREE.Material, lit: THREE.Light[]) {
    const mesh = (t: Timber) => {
      const m = new THREE.Mesh(t.geometry(), painted);
      m.castShadow = m.receiveShadow = true;
      return m;
    };
    for (const [room, { name, floor, ceiling }] of level.rooms.entries()) {
      const x = RIBS[name];
      if (x === undefined) continue;
      const t = new Timber(940 + room);
      const top = Math.min(ceiling, HULL.axis + radiusAt(x) - 0.12);
      for (const side of [-1, 1]) {
        const points = Array.from({ length: 9 }, (_, i) => {
          const y = floor + ((top - floor) * i) / 8;
          const at = { x, y, z: side * halfAt(x, y) };
          const n = inwardAt(at.x, at.y, at.z);
          return v3(at.x + n.x * 0.09, at.y + n.y * 0.09, at.z + n.z * 0.09);
        });
        ironRib(t, points, (p) => { const n = inwardAt(p.x, p.y, p.z); return v3(n.x, n.y, n.z).normalize(); }, 0.075, 0.15, 0.024);
      }
      const m = mesh(t);
      this.ribs.push({ mesh: m, room });
      this.group.add(m);
    }

    // On a wall that faces the bow: +X is to port, and +Z out from the wall.
    const { x, y, z } = level.slam;
    this.slam.position.set(x, y, z);
    this.slam.rotation.y = Math.PI / 2;
    const t = new Timber(950);
    t.block([-0.11, -0.3, 0], [0.11, 0.06, 0.035], '#34333b', IRON);
    for (const s of [-1, 1]) {
      t.block([s * 0.035 - 0.008, -0.23, 0.03], [s * 0.035 + 0.008, -0.08, 0.11], '#4a4850', IRON);
      for (const h of [-0.26, 0.03]) t.shape(new THREE.SphereGeometry(0.013, 8, 6), place(s * 0.085, h, 0.037), '#8f6330', BRASS, 0.8);
    }
    // Wires, over pulleys, to every hatch there is.
    for (const s of [-1, 1]) {
      t.shape(new THREE.CylinderGeometry(0.006, 0.006, 0.86, 6), place(s * 0.055, 0.49, 0.02), '#8a7a5c', IRON, 0.4);
      t.shape(new THREE.CylinderGeometry(0.035, 0.035, 0.02, 16), place(s * 0.055, 0.9, 0.03, Math.PI / 2), '#a87434', BRASS, 0.7);
    }
    const a = new Timber(951);
    slamHandle(a, 0.46);
    this.arm = mesh(a);
    this.arm.position.set(0, -0.02, 0.02);
    const says = new Sign(0.34, 0.13, lit, 900);
    says.mesh.position.set(0, -0.39, 0.02);
    says.write('says', (g, w, h) => {
      g.fillStyle = '#e6d6ab';
      g.fillRect(0, 0, w, h);
      g.strokeStyle = '#8d2c1c';
      g.lineWidth = h * 0.05;
      g.strokeRect(h * 0.07, h * 0.07, w - h * 0.14, h * 0.86);
      g.fillStyle = '#8d2c1c';
      g.textAlign = 'center';
      g.font = `900 ${h * 0.4}px Georgia`;
      g.fillText('ALL HATCHES', w / 2, h * 0.63, w * 0.88);
    });
    this.slam.add(mesh(t), this.arm, says.mesh);
    this.group.add(this.slam);
  }

  update({ trip }: Pick<Sub, 'trip'>, crew: Player[], dt: number): void {
    for (const { mesh } of this.ribs) mesh.visible = trip.owned.includes('ribs');
    this.slam.visible = trip.owned.includes('slam');
    const work = Math.max(0, ...crew.filter((p) => p.at?.kind === 'slam').map((p) => p.work));
    // It springs back up by itself.
    this.pull = work ? ease(this.pull, work, 20, dt) : ease(this.pull, 0, 5, dt);
    this.arm.rotation.x = this.pull * SLAM_FALLS;
  }
}
/** How far the arm comes down, in radians. */
export const SLAM_FALLS = 1.25;
/** Where the grip is with the arm so far down, in the sub's coordinates. */
export function slamGrip({ slam }: SubLevel, pull: number): THREE.Vector3 {
  const a = pull * SLAM_FALLS;
  const [out, up] = [0.05, 0.3];
  return v3(slam.x + 0.02 + up * Math.sin(a) + out * Math.cos(a), slam.y - 0.02 + up * Math.cos(a) - out * Math.sin(a), slam.z);
}

/** Where the extra hoops go round her, clear of windows and of the hatch. */
const HOOPS = [-7.0, -2.0, 1.6, 5.25, 7.4];
/** The new iron on the outside of her hull, whose timbers are `skin` thick. The screw turns at `stern`. Each piece is named after its ware. */
export function hullFittings(painted: THREE.Material, skin: number, stern: number): THREE.Object3D[] {
  const ribs = new Timber(960);
  for (const x of HOOPS) {
    const r = radiusAt(x) + skin + 0.05;
    ribs.shape(new THREE.TorusGeometry(r, 0.07, 6, 60).scale(1, 1, 2.4), place(x, HULL.axis, 0, 0, Math.PI / 2), LEAD, IRON, 0.35);
    for (let i = 0; i < 30; i++) {
      const a = (i / 30) * Math.PI * 2;
      ribs.shape(new THREE.SphereGeometry(0.06, 7, 5), place(x, HULL.axis + Math.cos(a) * (r + 0.06), Math.sin(a) * (r + 0.06)), '#5b5860', IRON, 0.8);
    }
  }
  // A barrel round the screw, held off the stern by struts.
  const ring = new Timber(961);
  const R = 1.52;
  ring.shape(new THREE.CylinderGeometry(R, R + 0.1, 0.72, 44, 1, true), place(0, 0, 0, 0, 0, Math.PI / 2), '#4a4850', IRON, 0.5);
  ring.shape(new THREE.CylinderGeometry(R - 0.03, R + 0.07, 0.72, 44, 1, true).scale(-1, 1, 1), place(0, 0, 0, 0, 0, Math.PI / 2), '#2f2d36', IRON, 0.3);
  for (const x of [-0.36, 0.36]) ring.shape(new THREE.TorusGeometry(R + (x > 0 ? 0 : 0.1), 0.055, 8, 48), place(-x, 0, 0, 0, Math.PI / 2), LEAD, IRON, 0.5);
  for (let i = 0; i < 4; i++) {
    const a = Math.PI / 4 + (i * Math.PI) / 2;
    const [c, s] = [Math.cos(a), Math.sin(a)];
    const [from, to] = [v3(0.1, c * R, s * R), v3(1.0, c * 1.15, s * 1.15)];
    ring.beam(from.clone().add(to).multiplyScalar(0.5), to.clone().sub(from), v3(0, c, s), [from.distanceTo(to), 0.07, 0.16], LEAD, { finish: IRON });
  }
  const screw = new THREE.Mesh(ring.geometry(), painted);
  screw.position.set(stern, HULL.axis, 0);
  const pieces: [Ware, THREE.Mesh][] = [['ribs', new THREE.Mesh(ribs.geometry(), painted)], ['screw', screw]];
  return pieces.map(([ware, m]) => Object.assign(m, { name: `ware-${ware}`, visible: false }));
}

/** Show whatever has been bought on a hull that `hullFittings` are part of, or a copy of one. */
export function fitOut(hull: THREE.Object3D, owned: Ware[]): void {
  for (const ware of ['ribs', 'screw'] as const) {
    const piece = hull.getObjectByName(`ware-${ware}`);
    if (piece) piece.visible = owned.includes(ware);
  }
}
