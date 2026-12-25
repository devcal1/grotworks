import * as THREE from 'three/webgpu';
import { cameraPosition, mix, output, positionWorld, uniform, vec3, vec4 } from 'three/tsl';
import type { Gnomes } from '../../sim/gnomes.ts';
import type { Ship } from '../../sim/race.ts';
import { BULWARK, DECKS, ENDS, FLOAT, NEST, PINS, RAIL, SHEER, SHIP } from '../../sim/ship.ts';
import { TUNING } from '../../tuning.ts';
import type { Assets } from './assets.ts';
import { Retort } from './battery.ts';
import { paintedMaterial } from './painted.ts';
import { glowMaterial } from './quarters.ts';
import { Rigging } from './rigging.ts';
import { Glow } from './seamarks.ts';
import { BRASS, Timber, WOOD } from './timber.ts';
import { hullOf, THEIRS } from './vessel.ts';
import { haze, sky } from './weather.ts';

const DRY = { y: -100 };
const { size } = TUNING.gnomes;
/** Theirs burn clean and white, and are all at the same height. */
const LAMP = '#cfe4ff';

/** How a ship lies in the sea, from her own coordinates to the world's directions, about the calm sea under her. */
export const lying = (s: { heading: number; pitch: number; roll: number; y: number }, scale = 1): THREE.Matrix4 =>
  new THREE.Matrix4().makeTranslation(0, s.y, 0)
    .multiply(new THREE.Matrix4().makeRotationY(-s.heading))
    .multiply(new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(s.roll, 0, s.pitch, 'ZXY')))
    .multiply(new THREE.Matrix4().makeScale(scale, scale, scale))
    .multiply(new THREE.Matrix4().makeTranslation(0, -FLOAT, 0));

/** Where each of her crew stands, which way it looks when it has nothing better to do, and which of them go below to pump. */
const STATIONS: { x: number; y: number; z: number; yaw: number; below?: boolean }[] = [
  { x: -8, y: DECKS.wheel, z: 0, yaw: 0 },
  { x: PINS.x, y: DECKS.top, z: -2, yaw: 0.3 }, { x: PINS.x, y: DECKS.top, z: 2, yaw: -0.3 },
  { x: 5.6, y: DECKS.top, z: -SHEER.halfAt(5.6, DECKS.top) + 0.55, yaw: 1.5, below: true }, { x: -2.4, y: DECKS.top, z: SHEER.halfAt(-2.4, DECKS.top) - 0.5, yaw: -1.5, below: true },
  { x: 1.7, y: NEST, z: 0.35, yaw: 0 },
];

/** One gnome, facing along +X, without the arm it shakes. Plain until R7. */
function gnome(coat: string, hat: string): THREE.BufferGeometry {
  const t = new Timber(1201 + coat.charCodeAt(2));
  const at = (x: number, y: number, z: number, rz = 0, rx = 0) => new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, 0, rz)).setPosition(x, y, z);
  for (const z of [-0.11, 0.11]) t.shape(new THREE.SphereGeometry(0.12, 12, 8).scale(1.4, 0.8, 0.9), at(0.05, 0.08, z), '#3a2c26', WOOD);
  t.shape(new THREE.CylinderGeometry(0.17, 0.28, 0.6, 16), at(0, 0.42, 0), coat, WOOD);
  t.shape(new THREE.CylinderGeometry(0.265, 0.275, 0.07, 16), at(0, 0.36, 0), '#3a2c26', WOOD);
  t.block([0.24, 0.33, -0.05], [0.29, 0.4, 0.05], '#d0a23c', BRASS);
  t.shape(new THREE.SphereGeometry(0.19, 16, 12), at(0.02, 0.84, 0), '#e2a98a', WOOD);
  t.shape(new THREE.SphereGeometry(0.06, 10, 8), at(0.22, 0.85, 0), '#d2795f', WOOD);
  for (const z of [-0.075, 0.075]) t.shape(new THREE.SphereGeometry(0.025, 8, 6), at(0.19, 0.91, z), '#1c1618', WOOD);
  // A beard, combed.
  t.shape(new THREE.ConeGeometry(0.17, 0.42, 14).scale(0.7, 1, 1), at(0.14, 0.62, 0, Math.PI - 0.15), '#f1efe6', WOOD);
  t.shape(new THREE.ConeGeometry(0.21, 0.58, 16), at(-0.02, 1.23, 0, 0.12), hat, WOOD);
  t.shape(new THREE.CylinderGeometry(0.06, 0.07, 0.36, 8), at(0.05, 0.55, -0.25, 0.3, -0.35), coat, WOOD);
  return t.geometry();
}
function arm(coat: string): THREE.BufferGeometry {
  const t = new Timber(1207);
  t.shape(new THREE.CylinderGeometry(0.06, 0.07, 0.36, 8), new THREE.Matrix4().makeTranslation(0, 0.18, 0), coat, WOOD);
  t.shape(new THREE.SphereGeometry(0.085, 10, 8), new THREE.Matrix4().makeTranslation(0, 0.4, 0), '#e2a98a', WOOD);
  return t.geometry();
}

/** The gnomes' ship, under way: her hull, sail, lamps and crew. In the sea's directions, about the point our ship floats over. */
export class Rival {
  readonly group = new THREE.Group();
  /** From our ship's coordinates to the sea's directions. */
  private readonly turn = uniform(new THREE.Matrix4());
  private readonly rigging: Rigging;
  private readonly crew: { body: THREE.Group; arm: THREE.Mesh; yaw: number; below: boolean }[];
  private readonly lamps: Glow[];
  private readonly retort: Retort;

  constructor(assets: Assets) {
    const painted = this.aired(paintedMaterial(assets));
    this.rigging = new Rigging(assets, painted, THEIRS);
    this.rigging.group.traverse((o) => {
      const { material } = o as THREE.Mesh;
      if (material && material !== painted) this.aired(material as THREE.MeshStandardNodeMaterial);
    });
    const [coats, hats] = [['#33588a', '#3f7a52', '#7a3f6a'], ['#b8322a', '#c2452c', '#a82a3a']];
    const bodies = coats.map((c, i) => [gnome(c, hats[i]!), arm(c)] as const);
    this.crew = STATIONS.map(({ x, y, z, yaw, below }, i) => {
      const [body, fist] = bodies[i % bodies.length]!;
      const group = new THREE.Group();
      const shaken = new THREE.Mesh(fist, painted);
      shaken.position.set(0.02, 0.66, 0.2);
      group.add(new THREE.Mesh(body, painted), shaken);
      group.position.set(x, y, z);
      return { body: group, arm: shaken, yaw, below: !!below };
    });
    this.lamps = ([[ENDS.aft - 0.58, DECKS.wheel + BULWARK + 1.12, 0], [SHIP.mast.x, NEST + 2.5, 0], [14.3, RAIL + 0.98, 0]] as const).map(([x, y, z], i) => {
      const lamp = new Glow(LAMP, i === 1 ? 1.6 : 2.1);
      lamp.sprite.position.set(x, y, z);
      return lamp;
    });
    this.retort = new Retort(assets, painted);
    this.group.add(this.retort.group, hullOf(assets, THEIRS, painted, { shut: true, glow: this.aired(glowMaterial()) }), this.rigging.group, ...this.crew.map((c) => c.body), ...this.lamps.map((l) => l.sprite));
    this.group.traverse((o) => { o.userData.wet = DRY; o.castShadow = false; });
    this.group.matrixAutoUpdate = false;
  }

  update(ship: Ship, out: THREE.Matrix4, time: number, dt: number): void {
    const g = ship.gnomes;
    const far = g ? Math.hypot(g.x - ship.x, g.z - ship.z) : Infinity;
    this.group.visible = far < 640;
    if (!g || !this.group.visible) return;
    this.turn.value.copy(out).setPosition(0, 0, 0);
    this.group.matrix.copy(lying(g, size)).premultiply(new THREE.Matrix4().makeTranslation(g.x - ship.x, 0, g.z - ship.z));
    this.group.matrixWorldNeedsUpdate = true;
    this.rigging.update({ ...g, clock: ship.clock, storm: ship.storm, gust: ship.gust }, time, dt);
    for (const l of this.lamps) l.set(0.5 + ship.storm * 0.5, far, ship.storm);
    this.retort.update(g.gun, ship.clock, far, time, dt);
    this.pose(g, ship, far, time);
  }

  /** At their work, unless there are goblins near enough to be shouted at. */
  private pose(g: Gnomes, ship: Ship, far: number, time: number): void {
    const toUs = Math.atan2(ship.z - g.z, ship.x - g.x) - g.heading;
    const cross = far < 75;
    for (const [i, { body, arm: fist, yaw, below }] of this.crew.entries()) {
      body.visible = far < 260 && !(below && (g.doing === 'pumping' || g.doing === 'mending' || g.doing === 'diving'));
      // Whoever has the wheel keeps an eye on the sea.
      const angry = cross && i > 0;
      body.rotation.y = -(angry ? toUs : yaw + Math.sin(time * 0.4 + i * 2) * 0.3);
      body.position.y = STATIONS[i]!.y + (angry ? Math.max(0, Math.sin(time * 6 + i * 1.9)) * 0.06 : 0);
      fist.rotation.set(0.35, 0, angry ? -0.25 + Math.sin(time * 11 + i * 2.3) * 0.45 : -1.25 + Math.sin(time * 2.2 + i) * 0.2);
    }
  }

  /** The same air between as there is in front of everything else out there. */
  private aired<M extends THREE.NodeMaterial>(material: M): M {
    const sight = this.turn.mul(vec4(positionWorld.sub(cameraPosition), 0)).xyz;
    material.outputNode = vec4(mix(output.rgb, sky(vec3(sight.x, 0.02, sight.z).normalize()), haze(sight.length())), output.a);
    material.fog = false;
    return material;
  }
}
