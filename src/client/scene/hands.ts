import * as THREE from 'three/webgpu';
import { letGo } from './letgo.ts';
import type { Guise } from '../../sim/guise.ts';
import type { Player } from '../../sim/world.ts';
import { Animator, skeletonOf } from './animator.ts';
import type { Assets } from './assets.ts';
import { dressed } from './body.ts';
import { type HandLantern, makeLantern } from './gear.ts';
import { harpoon, JABBING } from './raiders.ts';
import type { LooseKind } from '../../sim/level.ts';
import { CLIMB_STEPS, isSwimming } from '../../sim/movement.ts';
import { SHAPE } from '../../sim/loose.ts';
import type { Doings } from './acts.ts';
import { Arms, type Grips } from './reach.ts';
import { ease } from './ease.ts';
import { carryShovel, makeShovel, type Mood, Signing, type Task, THROW } from './goblin.ts';

/** Where the `hands-` clips in art/moves.py put the player's eyes, in the model. */
const EYES = new THREE.Vector3(0, 0.98, 0);
/**
 * Drawn smaller and closer by the same amount, which looks identical but keeps fingers from
 * poking through a wall the player is standing against.
 */
const CLOSER = 0.5;
/** As far as a hand is drawn from its shoulder. Anything further is drawn nearer and so bigger, which looks the same from here. */
const REACH = 0.4;
/** And no nearer the eyes than this, as its owner would step back, and as nobody wants to see up a sleeve. */
const NEAREST = 0.62;

/** Where something in the player's own arms is drawn, from the eyes: in front and low, so that one can still see over it. */
export function heldBefore(kind: LooseKind): THREE.Vector3 {
  const { radius, height } = SHAPE[kind];
  return new THREE.Vector3(0.04, -0.34 - height * 0.62, -0.42 - radius * 1.25);
}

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
  private readonly arms: Arms;
  private readonly shovel: THREE.Group;
  private digging = 0;
  private dug = 0;
  private readonly signing = new Signing();
  private threw = 1;
  private wasThrowing = false;
  private swim = 0;
  private stroke = 0;
  private panic = 0;
  private readonly inner = new THREE.Group();
  private stride = 0;
  private moving = 0;
  private squat = 0;
  private air = 0;
  private ladder = 0;
  private sway = { yaw: 0, pitch: 0 };
  /** 1 with nothing in hand, and how far they trail a sideways step. */
  private loose = 1;
  private drift = 0;
  private last: { yaw: number; pitch: number } | null = null;

  /** Sleeves, and the sleeves of a suit. */
  private readonly sleeves: THREE.SkinnedMesh[];

  readonly guise: Guise;

  constructor(guise: Guise, assets: Assets, flesh: THREE.Material, painted: THREE.Material) {
    this.guise = guise;
    const { model, skeleton } = skeletonOf(assets.goblins[guise[0]!]!.root);
    this.sleeves = [false, true].map((suited) => {
      const mesh = new THREE.SkinnedMesh(dressed(assets, guise, skeleton.bones.map((b) => b.name), suited, 'arms'), flesh);
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      model.add(mesh);
      mesh.bind(skeleton, new THREE.Matrix4());
      return mesh;
    });
    model.position.copy(EYES).negate();
    this.inner.add(model);
    this.group.add(this.inner);
    this.group.scale.setScalar(CLOSER);
    this.rig = new Animator(model, assets.moves);
    this.arms = new Arms(this.rig, model);
    this.shovel = makeShovel(painted);
    this.inner.add(this.shovel);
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

  update(self: Player, camera: THREE.Camera, mood: Mood, doings: Doings, surface: number, droop: number, time: number, dt: number): void {
    const { rig } = this;
    for (const [i, mesh] of this.sleeves.entries()) mesh.visible = (self.suit >= 0) === (i === 1);
    const speed = self.grounded ? Math.hypot(self.vx, self.vz) : 0;
    this.moving = ease(this.moving, Math.min(speed / 3, 1), 10, dt);
    this.squat = ease(this.squat, self.crouched ? 1 : 0, 12, dt);
    this.lit = ease(this.lit, self.suit >= 0 && self.lamp ? 1 : 0, 6, dt);
    this.lantern.group.visible = this.lit > 0.3;
    this.ladder = ease(this.ladder, self.ladder >= 0 ? 1 : 0, 10, dt);
    this.air = ease(this.air, self.grounded || self.ladder >= 0 || self.out || self.adrift || isSwimming(self, surface) ? 0 : 1, 10, dt);
    this.swim = ease(this.swim, !self.out && !self.lock && self.ladder < 0 && (self.adrift || isSwimming(self, surface)) ? 1 : 0, 6, dt);
    this.stroke += dt * (0.35 + Math.min(1, Math.hypot(self.vx, self.vz) / 1.3) * 0.5);
    this.stride += (speed * dt) / (self.crouched ? 0.567 : 1.278) + (self.ladder >= 0 ? (self.vy * dt) / 0.9 : 0);

    rig.reset();
    rig.lay('hands-idle', time / rig.seconds('hands-idle'));
    rig.lay('hands-run', this.stride, this.moving);
    rig.lay('hands-crouch', this.stride, this.squat);
    rig.lay('hands-air', time / rig.seconds('hands-air'), this.air);
    rig.lay('hands-station', this.stride, this.ladder);
    rig.lay('hands-run', this.stride, this.ladder * 0.45);
    rig.lay('hands-swim', this.stroke, this.swim);
    const { act } = mood;
    this.panic = ease(this.panic, (mood.fear ?? 0) > 0.75 && speed > 2 && !act && !mood.task && !self.armed && !self.sign && self.suit < 0 && this.swim < 0.3 ? 1 : 0, 8, dt);
    rig.lay('hands-panic', time / rig.seconds('hands-panic'), this.panic);
    const doing = !act ? mood.task : act.move === 'carry' || act.move === 'hammer' ? act.move : 'station';
    for (const task of ['carry', 'hammer', 'station', 'choke'] as const) {
      this.weight[task] = ease(this.weight[task], doing === task ? 1 : 0, 12, dt);
      rig.lay(`hands-${task}`, task === 'hammer' && act?.part !== undefined ? act.part : time / rig.seconds(task), this.weight[task]);
    }
    if (self.climbing > 0) rig.lay('hands-climb', 1 - self.climbing / CLIMB_STEPS);
    this.digging = ease(this.digging, act?.move === 'shovel' ? 1 : 0, 10, dt);
    if (act?.move === 'shovel') this.dug = act.part ?? 0;
    rig.lay('hands-shovel', this.dug, this.digging);
    if (mood.threw && !this.wasThrowing) this.threw = THROW.late;
    this.wasThrowing = !!mood.threw;
    if (this.threw < 1) {
      this.threw = Math.min(1, this.threw + dt / THROW.seconds);
      rig.lay('hands-throw', this.threw, 1 - THREE.MathUtils.smoothstep(this.threw, 0.6, 1));
    }
    const sign = this.signing.step(self, dt);
    if (sign) rig.lay(`hands-${sign}`, this.signing.part);
    // The lantern is held up and out to the side.
    rig.bone('arm_l').rotateX(0.4 * this.lit);
    rig.bone('arm_l').rotateY(-0.12 * this.lit);
    this.armed = ease(this.armed, self.armed && !self.load && !self.lock && self.post < 0 && self.ladder < 0 && !mood.task && !self.sign && !this.held.bundle.visible ? 1 : 0, 9, dt);
    this.thrust = ease(this.thrust, self.jab > JABBING ? 1 : 0, self.jab > JABBING ? 26 : 7, dt);
    // The fist that holds a hammer will do.
    if (this.armed > 0.01) rig.lay('hands-hammer', 0.02, this.armed * 0.9);
    this.held.hammer.visible = this.weight.hammer > 0.4;
    this.held.bundle.visible = this.weight.carry > 0.4 && !self.out && self.task !== 'carry' && !act;

    // Hands trail a little behind a quick turn of the head.
    const { x: pitch, y: yaw } = camera.rotation;
    if (this.last && dt > 0) {
      const turn = Math.atan2(Math.sin(yaw - this.last.yaw), Math.cos(yaw - this.last.yaw));
      this.sway.yaw = ease(this.sway.yaw, THREE.MathUtils.clamp(-turn / dt * 0.02, -0.12, 0.12), 9, dt);
      this.sway.pitch = ease(this.sway.pitch, THREE.MathUtils.clamp(-(pitch - this.last.pitch) / dt * 0.02, -0.1, 0.1), 9, dt);
    }
    this.last = { yaw, pitch };
    // They drop with a landing or a load, unless they have hold of something, and swing out a little on the run.
    this.loose = ease(this.loose, act ? 0 : 1, 10, dt);
    const across = Math.cos(yaw) * self.vx - Math.sin(yaw) * self.vz;
    this.drift = ease(this.drift, THREE.MathUtils.clamp(-across * 0.006, -0.03, 0.03), 7, dt);
    this.inner.position.set(this.drift * this.loose, droop * this.loose, 0);
    this.inner.rotation.set(this.sway.pitch, this.sway.yaw, this.drift * -1.5 * this.loose);
    this.group.position.copy(camera.position);
    this.group.quaternion.copy(camera.quaternion);
    this.group.updateWorldMatrix(true, false);
    this.reach(self, camera, mood, doings, dt);
    this.shovel.visible = this.digging > 0.4;
    if (this.shovel.visible) {
      this.group.updateWorldMatrix(true, true);
      carryShovel(this.shovel, this.inner, rig, this.dug);
    }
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

  /** Put them on the real thing, as it looks from here. */
  private reach(self: Player, camera: THREE.Camera, { act }: Mood, doings: Doings, dt: number): void {
    let grips: Grips = act ? [act.hands[0], act.hands[1] ?? act.spare] : [undefined, undefined];
    const kind = act?.move === 'carry' ? doings.kindOf(self) : null;
    if (kind) {
      // Where afloat.ts draws it: low, and square to the eyes.
      const spot = heldBefore(kind).applyQuaternion(camera.quaternion).add(camera.position);
      const way = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z).applyQuaternion(camera.quaternion);
      grips = doings.around(spot, kind, { ahead: way(0, 0, -1), right: way(1, 0, 0) });
    }
    const turn = camera.quaternion.clone().invert();
    // Nobody's arms reach behind them, nor right across their own face. A pilot who looks aside has a sleeve in the way sooner than most.
    const cross = self.post >= 0 ? 0.05 : 0.55;
    const seen = (g: Grips[number], side: number) => {
      const { x, z } = g ? g.at.clone().sub(camera.position).applyQuaternion(turn) : camera.position;
      return z < -0.12 && x * side > z * cross ? g : undefined;
    };
    this.arms.hold([grips[0] && seen(grips[0], 1), grips[1] && seen(grips[1], -1)], dt, (v, way) => (way ? v.applyQuaternion(turn) : v.sub(camera.position).applyQuaternion(turn).add(EYES)), (v, shoulder) => {
      const out = v.clone().sub(EYES);
      for (let share = Math.max(1, NEAREST / out.length()); share > 0.15; share *= 0.94) {
        v.copy(EYES).addScaledVector(out, share);
        if (v.distanceTo(shoulder) < REACH) break;
      }
      return v;
    });
  }

  dispose(): void {
    letGo(this.group);
    for (const mesh of this.sleeves) {
      mesh.geometry.dispose();
      mesh.skeleton.dispose();
    }
  }
}
