import * as THREE from 'three/webgpu';
import type { Player } from '../../sim/world.ts';
import { WAIST } from '../../sim/diving.ts';
import { CLIMB_STEPS } from '../../sim/movement.ts';
import { type Guise, worn } from '../../sim/guise.ts';
import { Animator, skeletonOf } from './animator.ts';
import type { Assets } from './assets.ts';
import { dressed } from './body.ts';
import { type Expression, Face } from './face.ts';
import { harpoon, JABBING } from './raiders.ts';
import { dress, SQUEEZE, type HandLantern, makeLantern } from './gear.ts';

/** What a goblin is doing with its hands. Each is a clip laid over its legs. */
export type Task = 'carry' | 'hammer' | 'station' | 'choke';

/** What a goblin shows beyond where it is. */
export interface Mood {
  task?: Task;
  /** Knocked flat. Turning it off makes the goblin get up. */
  down?: boolean;
  /** 0 calm, 1 terrified: ears flatten, eyes widen. */
  fear?: number;
  /** Limp, and afloat or not. */
  dead?: boolean;
  afloat?: boolean;
  /** Pulls this face, whatever is going on. */
  face?: Expression;
}

/** Metres covered by one cycle of each walking clip: reach / stance in art/moves.py. */
const STRIDE = { walk: 0.6, run: 1.278, creep: 0.567 };

/** Smoothly approach a value regardless of frame rate. */
export const ease = (from: number, to: number, rate: number, dt: number) => to + (from - to) * Math.exp(-rate * dt);
const between = (low: number, high: number, v: number) => THREE.MathUtils.smoothstep(v, low, high);
const clamp = THREE.MathUtils.clamp;

/** A value on a spring, for ears that flop and settle. */
class Spring {
  at = 0;
  private speed = 0;
  step(target: number, dt: number, stiff = 160, damp = 13): number {
    // Small steps: a slow frame must not fling an ear into orbit.
    for (let left = Math.min(dt, 0.1); left > 0; left -= 0.008) {
      const h = Math.min(left, 0.008);
      this.speed += ((target - this.at) * stiff - this.speed * damp) * h;
      this.at += this.speed * h;
    }
    return this.at;
  }
}

/** One of the crew, as others see it. */
export class Goblin {
  readonly group = new THREE.Group();
  mood: Mood = {};
  /** Height of the water it stands in. */
  readonly wet = { y: -10 };
  /** Did it hit the floor since the last frame, and how fast? Others hear it. */
  landed = 0;
  private readonly rig: Animator;
  private readonly held: { hammer: THREE.Object3D; bundle: THREE.Object3D };
  private readonly suit: THREE.Object3D[];
  private readonly lantern: HandLantern;
  /** Turns about the waist, as a swimmer does. */
  private readonly waist = new THREE.Group();
  private swim = 0;
  private pitch = 0;
  private readonly weight: Record<Task, number> = { carry: 0, hammer: 0, station: 0, choke: 0 };
  private readonly ears = ['_r', '_l'].map((side, i) => ({
    side, sign: i === 0 ? 1 : -1, lift: new Spring(), turn: new Spring(), tip: new Spring(), twitch: 0,
  }));
  /** The latest sound worth turning an ear to. */
  private heard = { x: 0, y: 0, z: 0, strength: 0 };
  private readonly seed: number;
  private stride = 0;
  private moving = 0;
  private running = 0;
  private squat = 0;
  private sleep = 0;
  private ladder = 0;
  private air = 0;
  private lean = 0;
  private fear = 0;
  private shut = 0;
  private dead = 0;
  private float = 0;
  private fall = 0;
  private lastYaw: number | null = null;
  private floor: number | null = null;
  private down: 'no' | 'falling' | 'rising' = 'no';
  private downFor = 0;

  private readonly assets: Assets;
  private readonly flesh: THREE.Material;
  private readonly model: THREE.Object3D;
  private readonly skeleton: THREE.Skeleton;
  private readonly face: Face;
  /** What it has on: out of a suit, and in one. Each is made when first wanted. */
  private readonly outfits: (THREE.SkinnedMesh | null)[] = [null, null];
  /** How its ears differ from the ones its face was modelled with. */
  private readonly ear: { size: number; lift: number };
  readonly guise: Guise;

  constructor(guise: Guise, assets: Assets, flesh: THREE.Material, painted: THREE.Material, seed: number) {
    this.seed = seed * 7.31;
    [this.guise, this.assets, this.flesh] = [guise, assets, flesh];
    const { face, build, ears, top } = worn(guise);
    const { model, skeleton } = skeletonOf(assets.goblins[face]!.root);
    [this.model, this.skeleton] = [model, skeleton];
    model.scale.set(build.wide, build.tall, build.wide);
    // Ears go so far and no further, and not through a hat.
    this.ear = { size: ears.size, lift: clamp(build.ears + ears.lift, -0.85, top.hat ? 0.45 : 1.4) - build.ears };
    this.waist.position.y = WAIST;
    model.position.y = -WAIST;
    this.waist.add(model);
    this.group.add(this.waist);
    this.rig = new Animator(model, assets.moves);
    this.face = new Face((name) => this.rig.bone(name), this.seed);
    this.wear(false);
    const hold = (prop: string, bone: string) => {
      const mesh = new THREE.Mesh(assets.props.get(prop)!, painted);
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.visible = false;
      this.rig.bone(bone).add(mesh);
      return mesh;
    };
    this.held = { hammer: hold('hammer', 'grip_r'), bundle: hold('bundle', 'carry') };
    this.suit = dress((name) => this.rig.bone(name), painted);
    this.lantern = makeLantern(assets);
    this.spear = harpoon(painted);
    this.group.add(this.spear);
    this.rig.bone('grip_l').add(this.lantern.group);
  }

  private readonly spear: THREE.Mesh;
  private thrust = 0;

  /** Show it in its suit or out of it. */
  private wear(suited: boolean): void {
    const now = suited ? 1 : 0;
    if (!this.outfits[now]) {
      const mesh = new THREE.SkinnedMesh(dressed(this.assets, this.guise, this.skeleton.bones.map((b) => b.name), suited, 'body'), this.flesh);
      mesh.castShadow = mesh.receiveShadow = true;
      // Its bounds are those of the rest pose, which a flying goblin leaves.
      mesh.frustumCulled = false;
      mesh.userData = { wet: this.wet };
      this.model.add(mesh);
      mesh.bind(this.skeleton, new THREE.Matrix4());
      this.outfits[now] = mesh;
    }
    for (const [i, mesh] of this.outfits.entries()) if (mesh) mesh.visible = i === now;
  }

  /** Where the lantern it carries is burning. */
  get flame(): THREE.Vector3 {
    return this.lantern.flame.getWorldPosition(new THREE.Vector3());
  }

  /** Something made a noise. Loudness 1 is a dropped pot across the room. */
  hear(at: { x: number; y: number; z: number }, loudness: number): void {
    const far = Math.hypot(at.x - this.group.position.x, at.z - this.group.position.z);
    const strength = clamp((loudness * 1.6) / (1 + far * 0.25), 0, 1);
    if (strength > this.heard.strength) this.heard = { ...at, strength };
  }

  update(p: Player, time: number, dt: number): void {
    const { rig, mood } = this;
    // Glide over stairs, but track jumps and falls exactly.
    if (this.floor === null || !p.grounded || Math.abs(p.y - this.floor) > 0.5) this.floor = p.y;
    else this.floor = ease(this.floor, p.y, 16, dt);
    this.group.position.set(p.x, this.floor, p.z);
    // On a ladder the body faces the rungs, wherever the eyes go.
    this.ladder = ease(this.ladder, p.ladder >= 0 ? 1 : 0, 10, dt);
    const round = Math.atan2(Math.sin(Math.PI / 2 - p.yaw), Math.cos(Math.PI / 2 - p.yaw)) * this.ladder;
    this.group.rotation.y = p.yaw + round;

    const suited = p.suit >= 0;
    for (const piece of this.suit) piece.visible = suited;
    this.wear(suited);
    // A goblin has to squeeze to fit.
    rig.bone('head').scale.setScalar(suited ? SQUEEZE : 1);
    for (const { side } of this.ears) rig.bone(`ear${side}`).scale.setScalar(suited ? 0.001 : this.ear.size);
    this.lantern.group.visible = suited && (p.out || p.lamp);
    this.swim = ease(this.swim, (p.out || p.adrift) && !p.dead ? 1 : 0, 3, dt);

    const climbing = p.climbing > 0;
    const speed = climbing || p.dead || p.out || p.adrift ? 0 : Math.hypot(p.vx, p.vz);
    const ahead = -Math.sin(p.yaw) * p.vx - Math.cos(p.yaw) * p.vz;
    const left = -Math.cos(p.yaw) * p.vx + Math.sin(p.yaw) * p.vz;
    const back = ahead < -0.15 * speed ? -1 : 1;
    this.moving = ease(this.moving, between(0.08, 0.7, speed), 14, dt);
    this.running = ease(this.running, between(1.5, 2.6, speed), 10, dt);
    this.squat = ease(this.squat, p.crouched ? 1 : 0, 13, dt);
    this.sleep = ease(this.sleep, p.awake ? 0 : 1, 4, dt);
    this.landed = 0;
    if (p.out || p.adrift) this.fall = 0;
    else if (!p.grounded && p.ladder < 0) this.fall = Math.max(0, -p.vy);
    else if (this.fall > 0) {
      this.landed = this.fall > 2 ? this.fall : 0;
      this.fall = 0;
    }
    // Only a real jump or fall throws the arms up, not the lip of a step.
    this.air = ease(this.air, p.grounded || climbing || p.ladder >= 0 || p.out || p.adrift ? 0 : 1, p.grounded ? 16 : 11, dt);

    // One stride position shared by every gait, so blending between them keeps feet in step.
    const cycle = THREE.MathUtils.lerp(THREE.MathUtils.lerp(STRIDE.walk, STRIDE.run, this.running), STRIDE.creep, this.squat);
    this.stride += (back * speed * dt) / cycle + (p.ladder >= 0 ? (p.vy * dt) / 0.58 : 0);

    rig.reset();
    const own = time + this.seed;
    rig.lay('idle', own / rig.seconds('idle'));
    rig.lay('walk', this.stride, this.moving);
    rig.lay('run', this.stride, this.moving * this.running);
    // Fear makes anyone cower.
    rig.lay('crouch', own / rig.seconds('crouch'), Math.max(this.squat, this.fear * 0.42 * (1 - this.moving)));
    rig.lay('creep', this.stride, this.squat * this.moving);
    // Hand over hand: arms held to the rungs, swung a little with the climbing legs.
    rig.lay('creep', this.stride, this.ladder * 0.7);
    rig.lay('station', this.stride, this.ladder * 0.85);
    rig.lay('air', own / rig.seconds('air'), this.air * (1 - this.squat * 0.6));
    this.paddle(p, own, dt);
    for (const task of ['carry', 'hammer', 'station', 'choke'] as const) {
      this.weight[task] = ease(this.weight[task], mood.task === task ? 1 : 0, 12, dt);
      rig.lay(task, own / rig.seconds(task), this.weight[task]);
    }
    this.held.hammer.visible = this.weight.hammer > 0.4;
    // Out in the sea, what is carried is a real thing, drawn by treasure.ts.
    this.held.bundle.visible = this.weight.carry > 0.4 && !p.out && p.task !== 'carry';
    rig.lay('sleep', own / rig.seconds('sleep'), this.sleep);

    this.dead = climbing ? 0 : ease(this.dead, mood.dead ? 1 : 0, 3, dt);
    this.float = climbing ? 0 : ease(this.float, mood.dead && mood.afloat ? 1 : 0, 2.2, dt);

    // Point the legs where it is going and keep the chest where it is looking.
    const way = speed > 0.3 ? clamp(Math.atan2(left * back, Math.abs(ahead)), -1.1, 1.1) : 0;
    this.lean = ease(this.lean, way * this.moving, 10, dt);
    rig.bone('hips').rotateY(this.lean * 0.75);
    rig.bone('spine').rotateY(-this.lean * 0.4 - clamp(round, -1, 1) * 0.5);
    rig.bone('chest').rotateY(-this.lean * 0.35);

    // A new goblin does not get up from where the last one fell.
    if (climbing) this.down = 'no';
    const fallen = this.fallOver(dt);
    rig.lay('drowned', own / rig.seconds('drowned'), this.float);
    if (climbing) rig.lay('climb', 1 - p.climbing / CLIMB_STEPS);
    const flat = Math.max(fallen, this.float);
    const up = (1 - this.sleep) * (1 - flat);
    // Looking up and down is shared out from the waist to the head.
    rig.bone('chest').rotateX(p.pitch * 0.16 * up);
    rig.bone('neck').rotateX(p.pitch * 0.24 * up);
    rig.bone('head').rotateX(p.pitch * 0.42 * up);

    this.spear.visible = p.armed && !p.load && !p.dead && !p.lock && p.ladder < 0 && !mood.task;
    if (this.spear.visible) {
      this.thrust = ease(this.thrust, p.jab > JABBING ? 1 : 0, p.jab > JABBING ? 26 : 7, dt);
      rig.bone('arm_r').rotateX(0.5 + this.thrust * 0.7);
      this.group.updateWorldMatrix(true, true);
      const way = new THREE.Vector3(0, 0, -1).applyEuler(new THREE.Euler(p.out ? p.pitch : 1.35, 0, 0));
      this.spear.position.copy(this.group.worldToLocal(rig.bone('grip_r').getWorldPosition(new THREE.Vector3()))).addScaledVector(way, this.thrust * 0.5);
      this.spear.rotation.set(p.out ? p.pitch : 1.35, 0, 0);
    }
    if (this.lantern.group.visible) {
      this.group.updateWorldMatrix(true, true);
      this.lantern.hang(p.lamp, own * 1.7);
    }
    this.fear = ease(this.fear, mood.dead ? 0 : mood.fear ?? 0, 5, dt);
    this.listen(p, own, dt, up);
    this.look(own, dt, flat);
    this.face.update({
      ...mood, fear: this.fear, asleep: !p.awake, falling: this.air > 0.5 && p.vy < -4, knocked: this.down === 'falling' && this.downFor < 1.1,
      waking: climbing ? 1 - p.climbing / CLIMB_STEPS : 0, startled: this.heard.strength, working: mood.task === 'hammer' || p.load > 0 || p.work > 0,
    }, own, dt);
  }

  /** Hung in the water: slow scissoring legs, arms out, leaning the way it is going. */
  private paddle(p: Player, own: number, dt: number): void {
    const { rig } = this;
    const on = this.swim;
    // The sub's own speed is in there too, so go by where it looks and how hard it could be trying.
    const fast = Math.min(1, Math.hypot(p.vx, p.vy, p.vz) / 2.5) * on;
    this.pitch = ease(this.pitch, on * (p.pitch * 0.55 - fast * 0.75), 3, dt);
    this.waist.rotation.set(this.pitch, 0, Math.sin(own * 0.8) * 0.06 * on);
    if (on < 0.01) return;
    this.kick += dt * (1.6 + fast * 3.4);
    rig.lay('drowned', own / rig.seconds('drowned'), on * 0.35);
    for (const [side, s] of [['_r', 1], ['_l', -1]] as const) {
      const k = Math.sin(this.kick + (s > 0 ? 0 : Math.PI));
      rig.bone(`thigh${side}`).rotateX((k * (0.25 + fast * 0.25) + 0.12) * on);
      rig.bone(`shin${side}`).rotateX((-0.35 - Math.max(0, -k) * 0.45) * on);
    }
    // One arm holds the light ahead; the other sculls.
    rig.bone('arm_l').rotateX(1.05 * on);
    rig.bone('forearm_l').rotateX(0.35 * on);
    rig.bone('arm_r').rotateX((0.35 + Math.sin(this.kick * 0.5) * 0.35) * on);
    rig.bone('arm_r').rotateZ((0.35 + Math.cos(this.kick * 0.5) * 0.2) * on);
  }
  private kick = 0;

  /** Knocked over, lying there, and getting up. Returns how far from upright it is. */
  private fallOver(dt: number): number {
    const { rig, mood } = this;
    if (mood.down && this.down !== 'falling') [this.down, this.downFor] = ['falling', 0];
    if (!mood.down && this.down === 'falling' && this.downFor >= rig.seconds('knocked')) [this.down, this.downFor] = ['rising', 0];
    if (this.down === 'no') return 0;
    this.downFor += dt;
    const falling = this.down === 'falling';
    const part = this.downFor / rig.seconds(falling ? 'knocked' : 'rise');
    if (!falling && part >= 1) {
      this.down = 'no';
      return 0;
    }
    rig.lay(falling ? 'knocked' : 'rise', Math.min(part, 1), falling ? Math.min(this.downFor / 0.08, 1) : 1 - between(0.85, 1, part));
    return falling ? Math.min(this.downFor / 0.08, 1) : 1 - between(0.6, 1, part);
  }

  /** Ears droop asleep, flatten in fear, fly up in a fall, and swivel towards sounds. */
  private listen(p: Player, own: number, dt: number, up: number): void {
    const { heard } = this;
    heard.strength = Math.max(0, heard.strength - dt * 0.55);
    const toward = Math.atan2(-(heard.x - p.x), -(heard.z - p.z)) - p.yaw;
    const aim = Math.atan2(Math.sin(toward), Math.cos(toward));
    const alert = between(0.05, 0.35, heard.strength) * (1 - this.fear * 0.6);
    const turning = this.lastYaw === null || dt === 0 ? 0 : clamp(Math.atan2(Math.sin(p.yaw - this.lastYaw), Math.cos(p.yaw - this.lastYaw)) / dt, -8, 8);
    this.lastYaw = p.yaw;
    const jog = Math.sin(this.stride * Math.PI * 4) * this.moving * (0.05 + this.running * 0.09);

    for (const ear of this.ears) {
      const { side, sign } = ear;
      // Now and then one flicks by itself.
      if (ear.twitch <= 0 && this.dead < 0.1 && Math.random() < dt * 0.22) ear.twitch = 0.16;
      ear.twitch -= dt;
      const flick = ear.twitch > 0 ? 0.35 : 0;
      const shiver = this.fear * Math.sin(own * 47 + sign) * 0.035;
      const lift = this.ear.lift + alert * 0.34 - this.fear * 0.62 - Math.max(this.sleep, this.dead) * 0.75 - this.running * this.moving * 0.12
        + clamp(-p.vy * 0.11, -0.5, 0.6) * this.air + jog + flick + shiver + Math.sin(own * 0.9 + sign) * 0.03;
      // An ear can turn further to its own side than across the face.
      const swivel = clamp(aim, sign > 0 ? -1.4 : -0.55, sign > 0 ? 0.55 : 1.4) * alert * up;
      const pinned = -sign * (this.fear * 0.75 + this.running * this.moving * 0.22 + this.sleep * 0.2);
      const l = ear.lift.step(lift, dt);
      const t = ear.turn.step(swivel + pinned - turning * 0.035, dt);
      // The tip trails behind the root.
      const trail = ear.tip.step(l, dt, 90, 7) - l;
      this.rig.bone(`ear${side}`).rotation.set(0, t, sign * l, 'YZX');
      this.rig.bone(`eartip${side}`).rotation.set(0, t * 0.25, sign * (trail * 1.5 - this.fear * 0.3 - this.sleep * 0.2 + alert * 0.08), 'YZX');
    }
    // The head follows a sharp noise a little, after the ears.
    this.rig.bone('head').rotateY(clamp(aim, -0.9, 0.9) * alert * 0.4 * up);
  }

  private look(own: number, dt: number, flat: number): void {
    const { rig } = this;
    const blink = Math.sin(own * 1.3) > 0.992 || Math.sin(own * 0.71 + 2) > 0.996 ? 1 : 0;
    this.shut = ease(this.shut, Math.max(blink, this.sleep, this.dead), blink ? 45 : 20, dt);
    // Eyes jump from thing to thing rather than drifting.
    const when = Math.floor(own * 0.8);
    const glance = Math.abs(Math.sin(when * 91.7)) > 0.6 ? Math.sin(when * 37.3) * 0.32 : 0;
    for (const side of ['_r', '_l']) {
      const eye = rig.bone(`eye${side}`);
      eye.rotation.y = ease(eye.rotation.y, glance * (1 - this.sleep), 30, dt);
      rig.bone(`lid${side}`).rotation.x = -this.shut * 1.25 + (1 - this.shut) * Math.max(this.fear, flat * 0.7) * 0.42;
    }
  }

  dispose(): void {
    // Materials and props are shared by the whole crew.
    for (const mesh of this.outfits) mesh?.geometry.dispose();
    this.skeleton.dispose();
  }
}
