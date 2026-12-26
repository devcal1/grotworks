import * as THREE from 'three/webgpu';
import { uniform } from 'three/tsl';
import type { Gnomes } from '../../sim/gnomes.ts';
import type { Ship } from '../../sim/race.ts';
import { progress } from '../../sim/pilot.ts';
import { BULWARK, DECKS, ENDS, FLOAT, NEST, PINS, RAIL, SHEER, SHIP } from '../../sim/ship.ts';
import { TUNING } from '../../tuning.ts';
import type { Assets } from './assets.ts';
import { Retort } from './battery.ts';
import { Gnome, STANCES, type Stance } from './gnomefolk.ts';
import { fleshMaterial, paintedMaterial } from './painted.ts';
import { glowMaterial } from './quarters.ts';
import { Rigging } from './rigging.ts';
import { Launcher } from './throwers.ts';
import { aired, Glow } from './seamarks.ts';
import { Timber, WOOD } from './timber.ts';
import { hullOf, THEIRS } from './vessel.ts';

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

/** Who they are, where each has its work, and which way it looks at it. */
const CREW = ['captain', 'port', 'starboard', 'bow', 'waist', 'lookout', 'mate'] as const;
type Hand = (typeof CREW)[number];
interface Station { x: number; y: number; z: number; yaw: number }
const { top, wheel } = DECKS;
const by = (x: number, side: number, inboard = 0.55) => side * (SHEER.halfAt(x, top) - inboard);
const STATIONS: Record<Hand, Station> = {
  captain: { x: -7.62, y: wheel, z: 0, yaw: 0 },
  port: { x: PINS.x, y: top, z: -2, yaw: 0.3 }, starboard: { x: PINS.x, y: top, z: 2, yaw: -0.3 },
  bow: { x: 7.2, y: top, z: by(7.2, -1), yaw: -0.6 }, waist: { x: -2.4, y: top, z: by(-2.4, 1), yaw: 1.5 },
  lookout: { x: 1.7, y: NEST, z: 0.35, yaw: 0 },
  mate: { x: -9.8, y: wheel, z: -1.4, yaw: 0.5 },
};
/** Four to each pair of oars, looking aft, as one does. */
const OARS = [-3.2, 0.2, 3.6].flatMap((x) => [-1, 1].map((side) => ({ x, side })));
const ROWERS: Partial<Record<Hand, number>> = { port: 2, starboard: 3, bow: 4, waist: 1, mate: 0 };
/** Metres off at which goblins are worth shouting at, and metres ahead at which there is time for tea. */
const [EARSHOT, COMFY] = [75, 110];

/** One of their oars, pivoting at the origin, its blade out along +Z. */
function oar(): THREE.BufferGeometry {
  const t = new Timber(1203);
  const along = (z: number) => new THREE.Matrix4().makeRotationX(Math.PI / 2).setPosition(0, 0, z);
  t.shape(new THREE.CylinderGeometry(0.045, 0.055, 6.2, 10), along(2.1), '#c9a873', WOOD, 0.4);
  t.shape(new THREE.CylinderGeometry(0.07, 0.07, 0.3, 10), along(0), '#8a3a2c', WOOD, 0.4);
  t.block([-0.02, -0.15, 4.6], [0.02, 0.15, 6.0], '#e6dcc8');
  t.block([-0.024, -0.152, 5.55], [0.024, 0.152, 5.8], '#b8322a');
  return t.geometry();
}

/** The gnomes' ship, under way: her hull, sail, lamps and crew. In the sea's directions, about the point our ship floats over. */
export class Rival {
  readonly group = new THREE.Group();
  /** From our ship's coordinates to the sea's directions. */
  private readonly turn = uniform(new THREE.Matrix4());
  private readonly rigging: Rigging;
  private readonly crew: { hand: Hand; gnome: Gnome; at: THREE.Vector3; yaw: number }[];
  private readonly oars: THREE.Mesh[];
  /** How far out the oars are, 0 to 1, and how far round their stroke. */
  private out = 0;
  private stroke = 0;
  private readonly lamps: Glow[];
  private readonly retort: Retort;
  private readonly launchers: Launcher[];
  /** How far back the string of the one in use is, and how many they had shot when it was last looked at. */
  private wound = 0;
  private bolts = 0;

  constructor(assets: Assets) {
    const painted = aired(paintedMaterial(assets), this.turn);
    this.rigging = new Rigging(assets, painted, THEIRS);
    this.rigging.group.traverse((o) => {
      const { material } = o as THREE.Mesh;
      if (material && material !== painted) aired(material as THREE.MeshStandardNodeMaterial, this.turn);
    });
    const skin = aired(fleshMaterial(assets), this.turn);
    this.crew = CREW.map((hand, i) => {
      const gnome = new Gnome(assets, i % 4, skin, ['spyglass', 'axe', 'linstock', 'cup', 'needle']);
      const { x, y, z, yaw } = STATIONS[hand];
      return { hand, gnome, at: new THREE.Vector3(x, y, z), yaw };
    });
    const blade = oar();
    this.oars = OARS.map(() => new THREE.Mesh(blade, painted));
    this.lamps = ([[ENDS.aft - 0.58, DECKS.wheel + BULWARK + 1.12, 0], [SHIP.mast.x, NEST + 2.5, 0], [14.3, RAIL + 0.98, 0]] as const).map(([x, y, z], i) => {
      const lamp = new Glow(LAMP, i === 1 ? 1.6 : 2.1);
      lamp.sprite.position.set(x, y, z);
      return lamp;
    });
    this.retort = new Retort(assets, painted);
    this.launchers = SHIP.throwers.map((_, i) => new Launcher(assets, painted, 'their', i));
    this.group.add(...this.launchers.map((l) => l.group), this.retort.group, hullOf(assets, THEIRS, painted, { shut: true, glow: aired(glowMaterial(), this.turn) }), this.rigging.group, ...this.crew.map((c) => c.gnome.group), ...this.oars, ...this.lamps.map((l) => l.sprite));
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
    this.sling(g, ship, far, dt);
    this.row(g, dt);
    this.pose(g, ship, far, time, dt);
  }

  /** Which of their bolt throwers is next, if they are cross, and where it points. The rest are left as they were tidied. */
  private next(g: Gnomes, ship: Ship): number {
    if (!g.cross) return -1;
    const side = (ship.z - g.z) * Math.cos(g.heading) - (ship.x - g.x) * Math.sin(g.heading) < 0 ? -1 : 1;
    const ours = [...SHIP.throwers.keys()].filter((i) => Math.sign(SHIP.throwers[i]!.z) === side);
    return ours[g.bolts % ours.length]!;
  }
  private sling(g: Gnomes, ship: Ship, far: number, dt: number): void {
    if (g.bolts !== this.bolts) this.wound = 0;
    this.bolts = g.bolts;
    this.wound = g.cross ? Math.min(1, this.wound + dt / 3) : 0;
    const next = this.next(g, ship);
    const toUs = Math.atan2(ship.z - g.z, ship.x - g.x) - g.heading;
    for (const [i, l] of this.launchers.entries()) {
      const side = Math.sign(SHIP.throwers[i]!.z);
      const aim = i === next ? THREE.MathUtils.clamp(Math.atan2(Math.cos(toUs), Math.sin(toUs) * side), -1.4, 1.4) : 0;
      l.update({ wound: i === next ? this.wound : 0, aim, lift: i === next ? 0.03 + far * 0.0024 : 0.1 }, dt);
    }
  }

  private row(g: Gnomes, dt: number): void {
    this.out = THREE.MathUtils.damp(this.out, g.rowing ? 1 : 0, 3, dt);
    this.stroke += dt * 2.6;
    // In while the blades are down, and quicker back.
    const [reach, dip] = [Math.cos(this.stroke), Math.sin(this.stroke)];
    for (const [i, o] of this.oars.entries()) {
      const { x, side } = OARS[i]!;
      o.visible = this.out > 0.03;
      o.position.set(x, RAIL + 0.1, side * (SHEER.halfAt(x, RAIL) - 0.1 - (1 - this.out) * 4.4));
      o.rotation.set(side * (0.36 + dip * 0.13) * this.out, (side > 0 ? 0 : Math.PI) + side * reach * 0.38 * this.out, 0, 'YXZ');
      if (side < 0) o.rotation.x *= -1;
    }
  }

  /** Each at its work, unless something matters more: the oars, the gun, the rope we have on her, a torn sail, or us. */
  private pose(g: Gnomes, ship: Ship, far: number, time: number, dt: number): void {
    const toUs = Math.atan2(ship.z - g.z, ship.x - g.x) - g.heading;
    const ahead = progress(g) - progress(ship) > COMFY;
    for (const [i, { hand, gnome, at, yaw }] of this.crew.entries()) {
      gnome.group.visible = far < 260 && !(hand === 'waist' && (g.doing === 'pumping' || g.doing === 'mending')) && !(hand === 'bow' && g.doing === 'diving');
      if (!gnome.group.visible) continue;
      const [stance, facing, spot] = this.work(hand, i, yaw, g, ship, far, toUs, ahead, time);
      gnome.pose(stance);
      // They cross to wherever they are wanted at a trot, not all at once.
      const to = spot ?? STATIONS[hand];
      const gone = Math.hypot(to.x - at.x, to.z - at.z);
      const step = Math.min(1, (dt * 3.4) / Math.max(gone, 0.001));
      const way = gone > 0.3 ? Math.atan2(to.z - at.z, to.x - at.x) : facing;
      at.lerp(new THREE.Vector3(to.x, to.y, to.z), step);
      gnome.group.position.copy(at);
      if (gone > 0.3) gnome.group.position.y += Math.abs(Math.sin(time * 11 + i)) * 0.06;
      const { rotation } = gnome.group;
      rotation.y += Math.atan2(Math.sin(-way - rotation.y), Math.cos(-way - rotation.y)) * (1 - Math.exp(-9 * dt));
    }
  }

  /** What it does, which way it faces, and where, if not at its own station. */
  private work(hand: Hand, i: number, yaw: number, g: Gnomes, ship: Ship, far: number, toUs: number, ahead: boolean, time: number): [Stance, number, Station?] {
    const S = STANCES;
    const near = far < EARSHOT;
    if (hand === 'captain') {
      if (g.anchor || g.doing === 'home') return [ahead || g.doing === 'home' ? S.gloating(time, i) : S.idling(time, i), near ? toUs : 0];
      return [S.steering(time, i, THREE.MathUtils.clamp(g.wheel, -1, 1)), 0];
    }
    const oar = ROWERS[hand];
    if (g.rowing && oar !== undefined) {
      const { x, side } = OARS[oar]!;
      return [S.rowing(this.stroke), Math.PI, { x: x + 0.35, y: top, z: by(x, side, 0.95), yaw: 0 }];
    }
    if (hand === 'mate' && ship.tow) return [S.chopping(time, i), Math.PI, { x: ENDS.aft + 0.85, y: wheel, z: 0.5, yaw: 0 }];
    if (hand === 'waist' && g.gun) {
      const x = SHIP.cannons[0]!.x;
      return [S.firing(time, i, THREE.MathUtils.clamp(1 - (g.gun.at - ship.clock) / TUNING.gnomes.gun.warns, 0, 1)), g.gun.side * Math.PI / 2, { x, y: top, z: by(x, g.gun.side, 0.5), yaw: 0 }];
    }
    const slinger = hand === 'bow' || hand === 'waist' ? this.next(g, ship) : -1;
    if (slinger >= 0 && (slinger < 2) === (hand === 'waist')) {
      const { x, z } = SHIP.throwers[slinger]!;
      return [this.wound < 0.95 ? S.hauling(time * 2, i) : S.steering(time, i, 0), Math.sign(z) * Math.PI / 2, { x, y: top, z: z - Math.sign(z) * 0.85, yaw: 0 }];
    }
    if (g.torn && (hand === 'port' || hand === 'starboard')) return [S.sewing(time, i), 0, { x: 1.2, y: top, z: hand === 'port' ? -0.9 : 0.9, yaw: 0 }];
    if (hand === 'lookout') return [S.watching(time, i), near ? toUs : Math.sin(time * 0.23) * 1.6];
    if (near && !ahead) return [S.shouting(time, i), toUs];
    if (g.doing === 'home') return [S.waving(time, i), toUs];
    if (hand === 'mate') return [ahead ? S.gloating(time, i) : S.idling(time, i), near ? toUs : yaw];
    if (near && hand !== 'port' && hand !== 'starboard') return [S.waving(time, i), toUs];
    return [hand === 'waist' || g.anchor ? S.idling(time, i) : S.hauling(time, i), yaw + Math.sin(time * 0.4 + i * 2) * 0.12];
  }
}
