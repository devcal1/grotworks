import * as THREE from 'three/webgpu';
import { uniform } from 'three/tsl';
import { depthOf, type Craft, MIDDLE } from '../../sim/craft.ts';
import { toWorld } from '../../sim/diving.ts';
import { LOOT } from '../../sim/salvage.ts';
import { heldAt, type Trip } from '../../sim/voyage.ts';
import type { Player } from '../../sim/world.ts';
import { Bubbles } from './bubbles.ts';
import type { Goblin } from './goblin.ts';
import { DRY, treasureOf } from './treasure.ts';

/** Pixels across the picture of them, at most. The water and the glass leave nothing finer to see. */
const WIDEST = 1920;
/** As far as they are drawn, in metres. Beyond it there is only the lantern. */
export const DIM = 55;
const LANTERN = '#ffbe7c';
const UP = new THREE.Vector3(0, 1, 0);

/** For the windows: the picture, how many are in it, and where each of them and its lantern is, in the scene's own coordinates. */
export const swum = {
  picture: new THREE.RenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 }),
  many: uniform(0),
  each: Array.from({ length: 4 }, () => ({ at: uniform(new THREE.Vector3()), here: uniform(0), lamp: uniform(new THREE.Vector3()), shine: uniform(0) })),
};

/** Which way the sea lies to a sub that leans: the other way round from `upright` in porthole.ts. */
export function leaning(roll: number, pitch: number, into = new THREE.Quaternion()): THREE.Quaternion {
  return into.setFromEuler(new THREE.Euler(-roll, 0, -pitch));
}

/**
 * Divers as those aboard see them. They are the same goblins as anywhere, drawn by themselves from where the eye is
 * into a picture of their own, and the windows lay that into the sea they paint: behind rock, and lost in the murk.
 */
export class Swimmers {
  readonly scene = new THREE.Scene();
  /** Holds whatever is in the sub's coordinates but outside it, which keeps level when she leans. */
  readonly level = new THREE.Group();
  /** Holds whatever belongs to the world. */
  private readonly world = new THREE.Group();
  private readonly bubbles = new Bubbles();
  private readonly sun = new THREE.DirectionalLight('#a9ecdc', 0);
  private readonly air = new THREE.HemisphereLight('#6fb9c4', '#1a2438', 0);
  /** What comes out of the window that is being looked through. */
  private readonly spill = new THREE.PointLight('#ffa04e', 0, 14, 1.6);
  private readonly lamps: THREE.PointLight[];
  private readonly held = new Map<number, THREE.Mesh>();
  private readonly painted: THREE.Material;

  constructor(painted: THREE.Material, suits: number) {
    this.painted = painted;
    this.lamps = Array.from({ length: suits }, () => new THREE.PointLight(LANTERN, 0, 22, 1));
    this.world.add(this.bubbles.mesh);
    this.level.add(this.world);
    this.scene.add(this.level, this.sun, this.air, this.spill, ...this.lamps);
  }

  size(wide: number, high: number): void {
    const part = Math.min(1, WIDEST / wide);
    swum.picture.setSize(Math.max(1, Math.round(wide * part)), Math.max(1, Math.round(high * part)));
  }

  /** Where something outside is drawn while the sub leans. Changes what it is given. */
  lean(at: THREE.Vector3): THREE.Vector3 {
    return at.applyMatrix4(this.level.matrix);
  }

  /** Lean them, before they are put in their places. */
  tip(craft: Craft, roll: number, pitch: number): void {
    const middle = new THREE.Vector3(MIDDLE.x, MIDDLE.y, MIDDLE.z);
    leaning(roll, pitch, this.level.quaternion);
    this.level.position.copy(middle).sub(middle.clone().applyQuaternion(this.level.quaternion));
    this.level.updateMatrix();
    this.world.rotation.y = craft.heading;
    this.world.position.set(-craft.x, -craft.y, -craft.z).applyAxisAngle(UP, craft.heading).y += MIDDLE.y;
  }

  /** Let breath go from a mouth, given in the sub's coordinates. */
  breathe(craft: Craft, mouth: { x: number; y: number; z: number }, count: number, spread?: number): void {
    const at = toWorld(craft, mouth);
    this.bubbles.blow(at, Math.min(-0.05, at.y + 7), count, spread);
  }

  /** Draw whoever is out, as seen from here. `flames` is how well the sub's own lamps burn. */
  draw(renderer: THREE.WebGPURenderer, camera: THREE.PerspectiveCamera, craft: Craft, trip: Trip, divers: { p: Player; goblin: Goblin }[], flames: number, time: number, dt: number): void {
    this.bubbles.update(time, dt);
    this.scene.updateMatrixWorld();
    const all = divers.map(({ p, goblin }) => {
      const at = this.lean(new THREE.Vector3(p.x, p.y + 0.6, p.z));
      return { p, goblin, at, far: at.distanceTo(camera.position) };
    }).sort((a, b) => a.far - b.far).slice(0, swum.each.length);
    swum.many.value = all.length;
    for (const lamp of this.lamps) lamp.intensity = 0;
    for (const [i, s] of swum.each.entries()) {
      const d = all[i];
      s.here.value = d ? 1 - THREE.MathUtils.smoothstep(d.far, DIM * 0.6, DIM) : 0;
      s.shine.value = 0;
      if (!d) continue;
      s.at.value.copy(d.at);
      if (!d.p.lamp || d.p.dead) continue;
      s.lamp.value.copy(d.goblin.flame);
      s.shine.value = 1 + Math.sin(time * 9.1 + d.p.id) * 0.03 + Math.sin(time * 3.3) * 0.04;
      const lamp = this.lamps[d.p.suit];
      if (!lamp) continue;
      lamp.position.copy(s.lamp.value);
      lamp.intensity = s.shine.value * 6;
    }
    this.carry(trip, all.map((d) => d.p));
    if (!all.some((d) => d.far < DIM)) return;
    const day = Math.min(1, 1.25 * Math.exp(-depthOf(craft) / 26));
    this.sun.intensity = 3.4 * day ** 1.5;
    this.sun.position.set(-0.42, 1, -0.2).applyAxisAngle(UP, craft.heading).multiplyScalar(20);
    this.air.intensity = 0.14 + 1.5 * day;
    this.spill.intensity = 16 * flames;
    this.spill.position.copy(camera.position);
    this.into(renderer, () => renderer.render(this.scene, camera));
  }

  /** What they have in their arms. */
  private carry(trip: Trip, divers: Player[]): void {
    for (const mesh of this.held.values()) mesh.visible = false;
    for (const [i, piece] of trip.pieces.entries()) {
      const hands = piece.at === 'sea' ? divers.filter((d) => piece.by.includes(d.id)) : [];
      const kind = LOOT[trip.mission][i];
      // Two have to lift a heavy one, and until they do it stays where it lies.
      if (!kind || !hands.length || hands.length < (kind.heavy ? 2 : 1)) continue;
      let mesh = this.held.get(i);
      if (!mesh) {
        this.held.set(i, mesh = new THREE.Mesh(treasureOf(kind), this.painted));
        mesh.userData.wet = DRY;
        this.level.add(mesh);
      }
      mesh.visible = true;
      mesh.position.set(0, 0, 0);
      for (const d of hands) mesh.position.addScaledVector(heldAt(d) as THREE.Vector3, 1 / hands.length);
      const [a, b] = hands;
      mesh.rotation.y = b ? Math.atan2(-(b.z - a!.z), b.x - a!.x) : a!.yaw;
    }
  }

  private into<T>(renderer: THREE.WebGPURenderer, what: () => T): T {
    const was = renderer.getRenderTarget();
    renderer.setRenderTarget(swum.picture);
    const got = what();
    renderer.setRenderTarget(was);
    return got;
  }

  /** The next two get it ready before anybody goes out. */
  async compileAsync(renderer: THREE.WebGPURenderer, camera: THREE.Camera): Promise<void> {
    await this.into(renderer, () => renderer.compileAsync(this.scene, camera));
  }
  warm(renderer: THREE.WebGPURenderer, camera: THREE.Camera): void {
    this.into(renderer, () => renderer.render(this.scene, camera));
  }
}
