import * as THREE from 'three/webgpu';
import type { Level, LooseKind } from '../../sim/level.ts';
import { BURNT, carriedAt, type Loose, SHAPE } from '../../sim/loose.ts';
import type { Player } from '../../sim/world.ts';
import type { Assets } from './assets.ts';
import { ease } from './ease.ts';
import { figure, STANCES } from './gnomefolk.ts';
import { heldBefore } from './hands.ts';
import { lureShape } from './lures.ts';
import { fleshMaterial } from './painted.ts';
import { coil, plate } from './parts.ts';
import { carry } from './sight.ts';
import { BRASS, IRON, Timber, WOOD } from './timber.ts';

/** How each kind sits in the arms, turned from how it stands. */
const HELD: Partial<Record<LooseKind, [number, number, number]>> = { buoy: [1.35, 0, 0], pan: [0.5, 0, 0], plank: [0, Math.PI / 2, 0], fish: [0.4, 0.6, 0], flare: [0.35, 0, 0.5], plate: [1.05, 0, 0], coil: [0.35, 0, 0.5], harpoon: [0, Math.PI / 2 - 0.25, 0.1], gnome: [0, Math.PI, 0], bottle: [0.3, 0, 0] };
/** Extra size for models made for something else. */
const SIZE: Partial<Record<LooseKind, number>> = { cask: 0.8, crate: 0.72 };

/** Kegs, boots, ducks and the like: where the simulation says, bobbing if the water has them, tumbling if they were thrown. */
export class Afloat {
  readonly group = new THREE.Group();
  private readonly items: { mesh: THREE.Mesh; lift: number; by: number; slip: THREE.Vector3; last: THREE.Vector3; tumble: number; spin: number }[] = [];
  readonly shapes: Record<LooseKind, THREE.BufferGeometry>;
  private readonly painted: THREE.Material;
  private readonly skin: THREE.Material;
  /** What shows in a full bucket. */
  private readonly brim = new THREE.Mesh(new THREE.CircleGeometry(0.135, 20).rotateX(-Math.PI / 2), new THREE.MeshStandardNodeMaterial({ color: '#2b6a68', roughness: 0.12, metalness: 0.1 }));

  constructor(assets: Assets, painted: THREE.Material) {
    const prop = (name: string) => assets.props.get(name)!;
    this.shapes = { cask: prop('cask'), crate: prop('crate'), keg: prop('keg'), bucket: prop('bucket'), box: prop('box'), bottle: prop('bottle'), harpoon: assets.tackle.get('harpoon')!.clone().translate(0, 0.05, 0), /** Made facing +X, where all that is loose faces -Z. */ gnome: figure(assets, 3, STANCES.shouting(0.3, 1), 0.4).rotateY(Math.PI / 2), ...made() };
    this.painted = painted;
    this.skin = fleshMaterial(assets);
  }

  /** `self` is the player's own goblin, whose arms are in front of `camera`. */
  update(loose: Loose[], crew: Player[], self: Player | null, camera: THREE.Camera, wet: (x: number, y: number, z: number) => { y: number }, time: number, dt: number, level?: Level): void {
    for (const [i, item] of loose.entries()) {
      let own = this.items[i];
      if (!own) {
        const mesh = new THREE.Mesh(this.shapes[item.kind], item.kind === 'gnome' ? this.skin : this.painted);
        mesh.castShadow = mesh.receiveShadow = true;
        mesh.rotation.order = 'YXZ';
        mesh.scale.setScalar(SIZE[item.kind] ?? 1);
        own = this.items[i] = { mesh, lift: 0, by: item.by, slip: new THREE.Vector3(), last: new THREE.Vector3(item.x, item.y, item.z), tumble: 0, spin: 0 };
        if (item.kind === 'bucket') {
          const water = this.brim.clone();
          water.position.y = 0.215;
          mesh.add(water);
        }
        this.group.add(mesh);
      }
      const { mesh } = own;
      mesh.visible = item.by !== BURNT;
      if (!mesh.visible) continue;
      if (mesh.children[0]) mesh.children[0].visible = item.full;
      const mine = !!self && item.by === self.id;
      const holder = mine ? self : item.by ? crew.find((p) => p.id === item.by) : undefined;
      const spot = new THREE.Vector3(item.x, item.y, item.z);
      if (mine) {
        spot.copy(heldBefore(item.kind)).applyQuaternion(camera.quaternion).add(camera.position);
      } else if (holder) Object.assign(spot, carriedAt(holder, item.kind));
      if (own.by !== item.by) {
        // Into or out of somebody's arms: slide there rather than jump.
        own.by = item.by;
        own.slip.copy(mesh.position).sub(spot);
        if (own.slip.length() > 2.5) own.slip.set(0, 0, 0);
      }
      own.slip.multiplyScalar(Math.exp(-14 * dt));
      spot.add(own.slip);

      const speed = dt > 0 ? spot.distanceTo(own.last) / dt : 0;
      own.last.copy(spot);
      // It turns over in the air, and rights itself once it is down.
      const loosed = !holder && !item.afloat && speed > 2.4 && speed < 20;
      own.spin = ease(own.spin, loosed ? 9 : 0, loosed ? 20 : 9, dt);
      own.tumble += own.spin * dt;
      if (own.spin < 1) own.tumble = ease(own.tumble, Math.round(own.tumble / (Math.PI * 2)) * Math.PI * 2, 10, dt);
      own.lift = ease(own.lift, item.afloat ? 1 : 0, 3, dt);
      const t = time + i * 3.7;
      const high = (SHAPE[item.kind].height / 2) * (1 - Math.cos(own.tumble));
      mesh.position.copy(spot);
      mesh.position.y += Math.sin(t * 1.7) * 0.018 * own.lift + high;
      if (holder) {
        const [rx, ry, rz] = HELD[item.kind] ?? [0, 0, 0];
        if (mine) mesh.quaternion.copy(camera.quaternion).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(rx + 0.12, ry, rz)));
        else mesh.rotation.set(rx, holder.yaw + ry, rz);
      } else {
        mesh.rotation.set(
          (Math.sin(t * 1.3) * 0.16 + (item.kind === 'bottle' ? 0.9 : 0.1)) * own.lift + own.tumble, item.yaw, Math.sin(t * 1.05 + 1) * 0.14 * own.lift,
        );
      }
      // A gnome waddles along, and kicks when it is carried.
      if (item.kind === 'gnome') mesh.rotateZ(holder ? Math.sin(t * 13) * 0.13 : speed > 0.25 && own.spin < 1 ? Math.sin(t * 11) * 0.12 : 0);
      mesh.userData.wet = wet(item.x, item.y, item.z);
      if (level) carry(level, mesh, mesh.position, 0.5, 0.7);
    }
  }
}

/** The things simple enough to build here, all standing on y = 0. */
function made(): Record<'plank' | 'pan' | 'boot' | 'duck' | 'buoy' | 'fish' | 'skull' | 'ball' | 'charge' | 'plate' | 'coil' | 'drummer' | 'flare' | 'brick', THREE.BufferGeometry> {
  const m = (x: number, y: number, z: number, rx = 0, ry = 0, rz = 0) => new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)).setPosition(x, y, z);
  const ball = (r: number, x = 1, y = 1, z = 1) => new THREE.SphereGeometry(r, 18, 12).scale(x, y, z);
  const build = (seed: number, draw: (t: Timber) => void) => {
    const t = new Timber(seed);
    draw(t);
    return t.geometry();
  };
  return {
    drummer: lureShape('drummer'),
    flare: lureShape('flare'),
    plate: build(311, plate),
    coil: build(312, coil),
    // Coal dust and goodness knows what, pressed, with a band round it.
    brick: build(313, (t) => {
      t.block([-0.16, 0, -0.1], [0.16, 0.16, 0.1], '#2c2628');
      for (const x of [-0.09, 0.07]) t.block([x, -0.004, -0.104], [x + 0.02, 0.164, 0.104], '#8a4a2a', IRON);
    }),
    plank: build(301, (t) => {
      t.block([-0.5, 0, -0.09], [0.5, 0.05, 0.09], '#8d7050');
      for (const x of [-0.42, 0.42]) t.shape(ball(0.014), m(x, 0.05, 0.03), '#3a3840', IRON, 0.7);
    }),
    pan: build(302, (t) => {
      t.shape(new THREE.CylinderGeometry(0.17, 0.13, 0.07, 24, 1, true), m(0, 0.04, 0), '#a8623a', BRASS, 0.5);
      t.shape(new THREE.CylinderGeometry(0.17, 0.13, 0.07, 24, 1, true).scale(-0.95, 1, 0.95), m(0, 0.04, 0), '#5f3a2a', BRASS, 0.3);
      t.shape(new THREE.CylinderGeometry(0.135, 0.13, 0.012, 24), m(0, 0.008, 0), '#8a4e30', BRASS, 0.4);
      t.shape(new THREE.TorusGeometry(0.17, 0.009, 6, 28), m(0, 0.075, 0, Math.PI / 2), '#c07a48', BRASS, 0.7);
      t.block([0.16, 0.055, -0.018], [0.42, 0.075, 0.018], '#33323a', IRON);
    }),
    boot: build(303, (t) => {
      t.shape(new THREE.CylinderGeometry(0.075, 0.062, 0.18, 16, 1, true), m(-0.05, 0.16, 0), '#5a3a26', WOOD, 0.4);
      t.shape(new THREE.CylinderGeometry(0.067, 0.056, 0.02, 16), m(-0.05, 0.19, 0), '#120c0a', WOOD, 0);
      t.shape(new THREE.TorusGeometry(0.074, 0.013, 8, 20), m(-0.05, 0.245, 0, Math.PI / 2), '#8a6242', WOOD, 0.6);
      t.shape(ball(0.075, 1.75, 0.8, 0.95), m(0.03, 0.07, 0), '#64422c', WOOD, 0.4);
      t.shape(ball(0.05, 1.1, 0.9, 1.1), m(0.12, 0.065, 0), '#7a5236', WOOD, 0.7);
      t.block([-0.12, 0, -0.065], [0.17, 0.028, 0.065], '#2b1f1a');
      t.block([-0.12, 0.02, -0.06], [-0.03, 0.05, 0.06], '#2b1f1a');
    }),
    duck: build(304, (t) => {
      const yellow = '#e2b02c';
      t.shape(ball(0.12, 1.15, 0.72, 0.95), m(0, 0.085, 0), yellow, WOOD, 0.2);
      t.shape(ball(0.05, 1.3, 0.8, 0.8), m(-0.13, 0.13, 0, 0, 0, 0.7), yellow, WOOD, 0.3);
      t.shape(ball(0.072), m(0.075, 0.2, 0), yellow, WOOD, 0.2);
      t.shape(ball(0.035, 1.35, 0.4, 1.1), m(0.15, 0.19, 0), '#d0601e', WOOD, 0.3);
      for (const s of [-1, 1]) {
        t.shape(ball(0.013), m(0.125, 0.225, s * 0.042), '#120c0a', WOOD, 0);
        t.shape(ball(0.06, 1.3, 0.6, 0.35), m(-0.02, 0.11, s * 0.105, 0, 0, 0.25), '#c8961e', WOOD, 0.3);
      }
    }),
    buoy: build(305, (t) => {
      for (let i = 0; i < 8; i++) {
        t.shape(new THREE.TorusGeometry(0.22, 0.068, 10, 8, Math.PI / 4), m(0, 0.068, 0, Math.PI / 2, 0, (i * Math.PI) / 4), i % 2 ? '#a8402c' : '#cdbf9c', WOOD, 0.35);
      }
      for (let i = 0; i < 4; i++) t.shape(new THREE.TorusGeometry(0.076, 0.01, 6, 16), m(Math.cos((i * Math.PI) / 2) * 0.22, 0.068, Math.sin((i * Math.PI) / 2) * 0.22, 0, (-i * Math.PI) / 2 + 0.0, 0), '#7a6a4c', WOOD, 0.5);
    }),
    fish: build(306, (t) => {
      t.shape(ball(0.07, 2.3, 0.62, 1), m(0, 0.045, 0), '#5f8088', BRASS, 0.3);
      t.shape(ball(0.06, 2.2, 0.4, 0.9), m(0.01, 0.028, 0), '#b9c4b4', WOOD, 0.2);
      for (const s of [-1, 1]) t.shape(ball(0.045, 1.5, 0.2, 0.5), m(-0.19, 0.045, s * 0.035, 0, s * 0.6, 0), '#44636c', BRASS, 0.4);
      t.shape(ball(0.05, 1.1, 0.2, 0.5), m(0, 0.06, 0.08, 0, 0.5, 0), '#44636c', BRASS, 0.4);
      t.shape(ball(0.017), m(0.11, 0.078, 0.02), '#e8dfb8', WOOD, 0);
      t.shape(ball(0.009), m(0.115, 0.091, 0.022), '#0c0a0a', WOOD, 0);
    }),
    ball: build(308, (t) => t.shape(ball(0.13), m(0, 0.13, 0), '#33323a', IRON, 0.6)),
    // A bag of powder, tied at the neck.
    charge: build(309, (t) => {
      t.shape(ball(0.14, 1, 0.95, 1), m(0, 0.13, 0), '#c0ad84', WOOD, 0.3);
      t.shape(new THREE.CylinderGeometry(0.075, 0.045, 0.08, 12), m(0, 0.28, 0), '#a8946c', WOOD, 0.4);
      t.shape(new THREE.TorusGeometry(0.052, 0.014, 6, 14), m(0, 0.25, 0, Math.PI / 2), '#8a3a2a', WOOD, 0.4);
    }),
    skull: build(307, (t) => {
      const bone = '#cbbd98';
      t.shape(ball(0.1, 1.15, 0.95, 0.95), m(-0.02, 0.125, 0), bone, WOOD, 0.4);
      t.shape(ball(0.06, 1, 0.8, 1.05), m(0.06, 0.055, 0), bone, WOOD, 0.4);
      for (const s of [-1, 1]) t.shape(ball(0.028, 0.6, 1, 1), m(0.088, 0.115, s * 0.04), '#140c0c', WOOD, 0);
      t.shape(ball(0.014, 0.7, 1.4, 1), m(0.104, 0.08, 0), '#140c0c', WOOD, 0);
      for (let i = -2; i <= 2; i++) t.block([0.095, 0.012, i * 0.018 - 0.007], [0.117, 0.042, i * 0.018 + 0.007], '#e6dbb8');
    }),
  };
}
