import * as THREE from 'three/webgpu';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import type { Player } from '../../sim/world.ts';
import { Animator } from './animator.ts';
import type { Assets } from './assets.ts';
import { type HandLantern, makeLantern } from './gear.ts';
import { harpoon, JABBING } from './raiders.ts';
import { ease, type Mood, type Task } from './goblin.ts';

/** Where the `hands-` clips in art/moves.py put the player's eyes, in the model. */
const EYES = new THREE.Vector3(0, 0.98, 0);
/**
 * Drawn smaller and closer by the same amount, which looks identical but keeps fingers from
 * poking through a wall the player is standing against.
 */
const CLOSER = 0.5;
const ARM_BONES = /^(arm|forearm|hand|thumb\d|index\d|middle\d|ring\d)_[rl]$/;

/** The player's own arms: the same goblin with everything but its arms left out. */
export class Hands {
  readonly group = new THREE.Group();
  private readonly rig: Animator;
  private readonly held: { hammer: THREE.Object3D; bundle: THREE.Object3D };
  private readonly lantern: HandLantern;
  private lit = 0;
  private readonly spear: THREE.Mesh;
  private armed = 0;
  /** How far forward a stab has got, 0 to 1. */
  private thrust = 0;
  private readonly weight: Record<Task, number> = { carry: 0, hammer: 0, station: 0, choke: 0 };
  private readonly inner = new THREE.Group();
  private stride = 0;
  private moving = 0;
  private squat = 0;
  private air = 0;
  private ladder = 0;
  private sway = { yaw: 0, pitch: 0 };
  private last: { yaw: number; pitch: number } | null = null;

  readonly look: number;

  constructor(look: number, assets: Assets, flesh: THREE.Material, painted: THREE.Material) {
    this.look = look;
    const model = clone(assets.goblins[look % assets.goblins.length]!);
    model.traverse((o) => {
      if (!(o instanceof THREE.SkinnedMesh)) return;
      o.geometry = armsOnly(o);
      o.material = flesh;
      o.receiveShadow = true;
      o.frustumCulled = false;
    });
    model.position.copy(EYES).negate();
    this.inner.add(model);
    this.group.add(this.inner);
    this.group.scale.setScalar(CLOSER);
    this.rig = new Animator(model, assets.moves);
    const hold = (prop: string, parent: THREE.Object3D) => {
      const mesh = new THREE.Mesh(assets.props.get(prop)!, painted);
      mesh.receiveShadow = true;
      mesh.visible = false;
      parent.add(mesh);
      return mesh;
    };
    this.held = { hammer: hold('hammer', this.rig.bone('grip_r')), bundle: hold('bundle', model) };
    this.held.bundle.position.set(0, 0.655, -0.42);
    this.lantern = makeLantern(assets);
    this.lantern.group.scale.setScalar(0.44);
    this.rig.bone('grip_l').add(this.lantern.group);
    this.spear = harpoon(painted);
    this.spear.castShadow = false;
    this.inner.add(this.spear);
  }

  update(self: Player, camera: THREE.Camera, mood: Mood, time: number, dt: number): void {
    const { rig } = this;
    const speed = self.grounded ? Math.hypot(self.vx, self.vz) : 0;
    this.moving = ease(this.moving, Math.min(speed / 3, 1), 10, dt);
    this.squat = ease(this.squat, self.crouched ? 1 : 0, 12, dt);
    this.lit = ease(this.lit, self.suit >= 0 && self.lamp ? 1 : 0, 6, dt);
    this.lantern.group.visible = this.lit > 0.3;
    this.ladder = ease(this.ladder, self.ladder >= 0 ? 1 : 0, 10, dt);
    this.air = ease(this.air, self.grounded || self.ladder >= 0 || self.out || self.adrift ? 0 : 1, 10, dt);
    this.stride += (speed * dt) / (self.crouched ? 0.567 : 1.278) + (self.ladder >= 0 ? (self.vy * dt) / 0.9 : 0);

    rig.reset();
    rig.lay('hands-idle', time / rig.seconds('hands-idle'));
    rig.lay('hands-run', this.stride, this.moving);
    rig.lay('hands-crouch', this.stride, this.squat);
    rig.lay('hands-air', time / rig.seconds('hands-air'), this.air);
    rig.lay('hands-station', this.stride, this.ladder);
    rig.lay('hands-run', this.stride, this.ladder * 0.45);
    for (const task of ['carry', 'hammer', 'station', 'choke'] as const) {
      this.weight[task] = ease(this.weight[task], mood.task === task ? 1 : 0, 12, dt);
      rig.lay(`hands-${task}`, time / rig.seconds(task), this.weight[task]);
    }
    // The lantern is held up and out to the side.
    rig.bone('arm_l').rotateX(0.4 * this.lit);
    rig.bone('arm_l').rotateY(-0.12 * this.lit);
    this.armed = ease(this.armed, self.armed && !self.load && !self.lock && self.post < 0 && self.ladder < 0 && !mood.task && !this.held.bundle.visible ? 1 : 0, 9, dt);
    this.thrust = ease(this.thrust, self.jab > JABBING ? 1 : 0, self.jab > JABBING ? 26 : 7, dt);
    // The fist that holds a hammer will do.
    if (this.armed > 0.01) rig.lay('hands-hammer', 0.02, this.armed * 0.9);
    this.held.hammer.visible = this.weight.hammer > 0.4;
    this.held.bundle.visible = this.weight.carry > 0.4 && !self.out && self.task !== 'carry';

    // Hands trail a little behind a quick turn of the head.
    const { x: pitch, y: yaw } = camera.rotation;
    if (this.last && dt > 0) {
      const turn = Math.atan2(Math.sin(yaw - this.last.yaw), Math.cos(yaw - this.last.yaw));
      this.sway.yaw = ease(this.sway.yaw, THREE.MathUtils.clamp(-turn / dt * 0.02, -0.12, 0.12), 9, dt);
      this.sway.pitch = ease(this.sway.pitch, THREE.MathUtils.clamp(-(pitch - this.last.pitch) / dt * 0.02, -0.1, 0.1), 9, dt);
    }
    this.last = { yaw, pitch };
    this.inner.rotation.set(this.sway.pitch, this.sway.yaw, 0);
    this.group.position.copy(camera.position);
    this.group.quaternion.copy(camera.quaternion);
    this.spear.visible = this.armed > 0.5;
    if (this.spear.visible) {
      // Wherever the hand is, the point is ahead: level out in the sea, and upright indoors.
      this.group.updateWorldMatrix(true, true);
      const hand = this.inner.worldToLocal(this.rig.bone('grip_r').getWorldPosition(new THREE.Vector3()));
      this.spear.position.copy(hand).add(new THREE.Vector3(0, 0, -this.thrust * 0.55));
      this.spear.rotation.set(self.out ? 0.05 : 1.05, 0.07, 0);
    }
    if (!this.lantern.group.visible) return;
    this.group.updateWorldMatrix(true, true);
    this.lantern.hang(self.lamp, time * 1.7);
  }

  dispose(): void {
    this.group.traverse((o) => {
      if (!(o instanceof THREE.SkinnedMesh)) return;
      o.geometry.dispose();
      o.skeleton.dispose();
    });
  }
}

/** The same corners, but only the triangles that hang on arm bones. */
function armsOnly(mesh: THREE.SkinnedMesh): THREE.BufferGeometry {
  const whole = mesh.geometry;
  const arm = mesh.skeleton.bones.map((b) => ARM_BONES.test(b.name));
  const joints = whole.getAttribute('skinIndex');
  const weights = whole.getAttribute('skinWeight');
  const part: boolean[] = [];
  for (let v = 0; v < joints.count; v++) {
    let share = 0;
    for (let k = 0; k < 4; k++) if (arm[joints.getComponent(v, k)]) share += weights.getComponent(v, k);
    part.push(share > 0.5);
  }
  const index = whole.index!;
  const kept: number[] = [];
  for (let i = 0; i < index.count; i += 3) {
    const [a, b, c] = [index.getX(i), index.getX(i + 1), index.getX(i + 2)];
    if (part[a] && part[b] && part[c]) kept.push(a, b, c);
  }
  const arms = new THREE.BufferGeometry();
  for (const [name, attribute] of Object.entries(whole.attributes)) arms.setAttribute(name, attribute);
  arms.setIndex(kept);
  return arms;
}
