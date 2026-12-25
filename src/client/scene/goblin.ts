import * as THREE from 'three/webgpu';
import { ease } from './ease.ts';
import { letGo } from './letgo.ts';
import { type Player, SIGNS } from '../../sim/world.ts';
import { WAIST } from '../../sim/diving.ts';
import { bodyHeight, CLIMB_STEPS, eyeHeight, isSwimming, STEP } from '../../sim/movement.ts';
import { TUNING } from '../../tuning.ts';
import { type Act, LABOURS, type Movement, STANCES } from './acts.ts';
import { type Guise, worn } from '../../sim/guise.ts';
import { Animator, skeletonOf } from './animator.ts';
import type { Assets } from './assets.ts';
import { dressed } from './body.ts';
import { type Expression, Face } from './face.ts';
import { medals } from './medals.ts';
import { harpoon, JABBING } from './raiders.ts';
import { dress, SQUEEZE, type HandLantern, makeLantern } from './gear.ts';
import { Arms, type Grips } from './reach.ts';
import { BRASS, IRON, Timber, WOOD } from './timber.ts';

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
  /** Exactly what its hands are on. See acts.ts. */
  act?: Act | null;
  /** Has it just thrown something? */
  threw?: boolean;
}

/** Every movement laid for some work, and the one for having no air. */
type Work = Movement | 'choke';
const UPPERS = [...LABOURS, 'choke'] as const;
/** How long a throw takes to follow through, in seconds, and how much of it is over before anyone can tell. */
export const THROW = { seconds: 0.55, late: 0.2 };

/** Which part of a gesture has been reached, going on by itself between words from the server. */
export class Signing {
  part = 1;
  private sign = 0;
  private left = 0;
  /** Returns the movement to lay, or null. */
  step(p: Player, dt: number): string | null {
    if (p.signing > this.left || p.sign !== this.sign) this.part = p.sign ? 0 : this.part;
    [this.sign, this.left] = [p.sign, p.signing];
    if (!p.sign) return null;
    this.part = Math.min(1, Math.max(this.part + dt / TUNING.goblin.signSeconds, 1 - (p.signing * STEP) / TUNING.goblin.signSeconds - 0.08));
    return `sign-${SIGNS[p.sign - 1]}`;
  }
  /** How far up the hands are. */
  get up(): number {
    return between(0, 0.1, this.part) * (1 - between(0.88, 1, this.part));
  }
}

let spade: THREE.BufferGeometry | null = null;
/** A coal shovel along -Z, held by the end of its shaft, with a heap on it as a second mesh. */
export function makeShovel(painted: THREE.Material): THREE.Group {
  const flat = (x: number, y: number, z: number, rx = Math.PI / 2, ry = 0, rz = 0) => new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz)).setPosition(x, y, z);
  if (!spade) {
    const t = new Timber(655);
    t.shape(new THREE.CylinderGeometry(0.017, 0.019, 0.78, 10), flat(0, 0, -0.33), '#96784f', WOOD, 0.5);
    t.shape(new THREE.CylinderGeometry(0.018, 0.018, 0.13, 10), flat(0, 0, 0.06, 0, 0, Math.PI / 2), '#96784f', WOOD, 0.6);
    t.shape(new THREE.CylinderGeometry(0.024, 0.021, 0.12, 10), flat(0, 0, -0.68), '#a8742f', BRASS, 0.6);
    t.block([-0.115, -0.022, -1.0], [0.115, -0.006, -0.72], '#4a4850', IRON);
    for (const s of [-1, 1]) t.block([s * 0.115 - 0.008, -0.02, -0.98], [s * 0.115 + 0.008, 0.045, -0.72], '#4a4850', IRON);
    t.block([-0.115, -0.02, -0.73], [0.115, 0.055, -0.714], '#4a4850', IRON);
    spade = t.geometry();
  }
  const heap = new Timber(656);
  for (let i = 0; i < 9; i++) heap.shape(new THREE.IcosahedronGeometry(0.036 + (i % 3) * 0.009, 0), flat(Math.sin(i * 2.4) * 0.06, 0.016 + (i % 4) * 0.012, -0.85 + Math.cos(i * 2.4) * 0.075, i, i * 2, 0), '#1b191f', IRON, 0.35);
  const group = new THREE.Group();
  for (const g of [spade, heap.geometry()]) {
    const m = new THREE.Mesh(g, painted);
    m.castShadow = m.receiveShadow = true;
    group.add(m);
  }
  return group;
}
/** Lay it through both hands, in the space `group` is in, with coal on it from the dig to the throw. */
export function carryShovel(group: THREE.Group, parent: THREE.Object3D, rig: Animator, part: number): void {
  const at = (side: string) => parent.worldToLocal(rig.bone(`grip${side}`).getWorldPosition(new THREE.Vector3()));
  const [back, front] = [at('_r'), at('_l')];
  group.position.copy(back);
  group.up.set(0, 1, 0);
  const way = front.sub(back).normalize();
  group.quaternion.setFromRotationMatrix(new THREE.Matrix4().lookAt(new THREE.Vector3(), way, group.up));
  group.children[1]!.visible = part > 0.27 && part < 0.74;
}

/** Metres covered by one cycle of each walking clip: reach / stance in art/moves.py. */
const STRIDE = { walk: 0.6, run: 1.278, creep: 0.567 };

/** What its face does with each of SIGNS. */
const SIGN_FACES: Expression[] = ['grinning', 'shouting', 'grinning', 'afraid', 'shouting'];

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
  /** Has its suit second tanks? */
  tanks = false;
  private readonly lantern: HandLantern;
  /** Turns about the waist, as a swimmer does. */
  private readonly waist = new THREE.Group();
  private swim = 0;
  private pitch = 0;
  private readonly weight = Object.fromEntries([...STANCES, ...UPPERS].map((w) => [w, 0])) as Record<Work, number>;
  /** How far through each it was last. */
  private readonly part: Partial<Record<Work, number>> = {};
  private readonly arms: Arms;
  private readonly shovel: THREE.Group;
  private readonly signing = new Signing();
  /** How far it has shuffled from where the simulation has it, to get at what it is working. */
  private readonly nudge = new THREE.Vector3();
  /** Turned to face its work or a ladder: how much, and which way that is. */
  private turned = 0;
  private facing = 0;
  /** Swimming indoors or in the sea without a suit, and how fast. */
  private afloat = 0;
  private pace = 0;
  private stroke = 0;
  private panic = 0;
  private cower = 0;
  private stoop = 0;
  private threw = 1;
  private wasThrowing = false;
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
  private fell: 'knocked' | 'die' = 'knocked';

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
    this.arms = new Arms(this.rig, model);
    this.shovel = makeShovel(painted);
    this.shovel.visible = false;
    this.group.add(this.shovel);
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
    // Two rows of three, on the left of its chest.
    this.medals = medals(painted);
    for (const [i, m] of this.medals.entries()) {
      m.position.set(-0.03 - (i % 3) * 0.05, 0.085 - Math.floor(i / 3) * 0.1, -0.163);
      m.scale.setScalar(1.2);
      m.visible = false;
      this.rig.bone('chest').add(m);
    }
    this.lantern = makeLantern(assets);
    this.spear = harpoon(painted);
    this.group.add(this.spear);
    this.rig.bone('grip_l').add(this.lantern.group);
  }

  private readonly spear: THREE.Mesh;
  private readonly medals: THREE.Mesh[];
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
    const act = mood.act ?? null;
    const shuffle = this.settle(p, act, dt);
    this.group.position.set(p.x + this.nudge.x, this.floor, p.z + this.nudge.z);
    // On a ladder the body faces the rungs, and at work what it is working, wherever the eyes go.
    this.ladder = ease(this.ladder, p.ladder >= 0 ? 1 : 0, 10, dt);
    const round = Math.atan2(Math.sin(this.facing - p.yaw), Math.cos(this.facing - p.yaw)) * this.turned;
    this.group.rotation.y = p.yaw + round;

    const suited = p.suit >= 0;
    for (const [i, piece] of this.suit.entries()) piece.visible = suited && (i < 2 || this.tanks);
    this.wear(suited);
    for (const [i, m] of this.medals.entries()) m.visible = !suited && (p.practice?.[i] ?? 0) >= 1;
    // A goblin has to squeeze to fit.
    rig.bone('head').scale.setScalar(suited ? SQUEEZE : 1);
    for (const { side } of this.ears) rig.bone(`ear${side}`).scale.setScalar(suited ? 0.001 : this.ear.size);
    this.lantern.group.visible = suited && (p.out || p.lamp);
    this.swim = ease(this.swim, p.out && !p.dead ? 1 : 0, 3, dt);
    const swims = !p.dead && !p.out && !p.lock && p.climbing === 0 && p.ladder < 0 && (p.adrift || isSwimming(p, this.wet.y));
    this.afloat = ease(this.afloat, swims ? 1 : 0, 6, dt);

    const climbing = p.climbing > 0;
    const speed = climbing || p.dead || p.out || swims ? 0 : Math.max(Math.hypot(p.vx, p.vz), shuffle);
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
    this.air = ease(this.air, p.grounded || climbing || p.ladder >= 0 || p.out || swims || p.dead ? 0 : 1, p.grounded ? 16 : 11, dt);

    // One stride position shared by every gait, so blending between them keeps feet in step.
    const cycle = THREE.MathUtils.lerp(THREE.MathUtils.lerp(STRIDE.walk, STRIDE.run, this.running), STRIDE.creep, this.squat);
    this.stride += (back * speed * dt) / cycle + (p.ladder >= 0 ? (p.vy * dt) / 0.58 : 0);

    rig.reset();
    const own = time + this.seed;
    rig.lay('idle', own / rig.seconds('idle'));
    const moving = act ? act.move : mood.task;
    for (const work of STANCES) this.work(work, moving, act, own, dt, 1 - this.moving);
    // Bent, but no further than whatever is low needs.
    const low = act?.at && !(STANCES as readonly string[]).includes(act.move) ? clamp((0.52 - (act.at.y - p.y)) / 0.3, 0, 1) : 0;
    this.stoop = ease(this.stoop, low, 8, dt);
    rig.lay('stoop', own / rig.seconds('stoop'), this.stoop * (1 - this.moving) * (1 - this.squat));
    rig.lay('walk', this.stride, this.moving);
    rig.lay('run', this.stride, this.moving * this.running);
    // Fear makes anyone cower.
    rig.lay('crouch', own / rig.seconds('crouch'), Math.max(this.squat, this.fear * 0.42 * (1 - this.moving), this.cower * 0.9));
    rig.lay('creep', this.stride, this.squat * this.moving);
    // Hand over hand: arms held to the rungs, swung a little with the climbing legs.
    rig.lay('creep', this.stride, this.ladder * 0.7);
    rig.lay('station', this.stride, this.ladder * 0.85);
    rig.lay('air', own / rig.seconds('air'), this.air * (1 - this.squat * 0.6));
    this.paddle(p, own, dt);
    this.bob(p, own, dt);
    this.fright(p, act, own, dt);
    // At the sonar both ears are wanted, but on a ladder the arms have the rungs.
    for (const work of UPPERS) this.work(work, p.ladder >= 0 || climbing ? undefined : moving, act, own, dt);
    this.fling(dt);
    const sign = this.signing.step(p, dt);
    if (sign) rig.lay(sign, this.signing.part, 1 - this.sleep);
    this.held.hammer.visible = this.weight.hammer > 0.4;
    // Out in the sea, what is carried is a real thing, drawn by treasure.ts.
    this.held.bundle.visible = this.weight.carry > 0.4 && !p.out && p.task !== 'carry' && !act;
    rig.lay('sleep', own / rig.seconds('sleep'), this.sleep);

    this.dead = climbing ? 0 : ease(this.dead, mood.dead ? 1 : 0, 3, dt);
    this.float = climbing ? 0 : ease(this.float, mood.dead && mood.afloat ? 1 : 0, 2.2, dt);

    // Point the legs where it is going and keep the chest where it is looking.
    const way = speed > 0.3 ? clamp(Math.atan2(left * back, Math.abs(ahead)), -1.1, 1.1) : 0;
    this.lean = ease(this.lean, way * this.moving, 10, dt);
    rig.bone('hips').rotateY(this.lean * 0.75);
    rig.bone('spine').rotateY(-this.lean * 0.4 - clamp(round, -1, 1) * 0.5 * this.ladder);
    rig.bone('chest').rotateY(-this.lean * 0.35);

    // A new goblin does not get up from where the last one fell.
    if (climbing) this.down = 'no';
    const fallen = this.fallOver(dt);
    rig.lay('drowned', own / rig.seconds('drowned'), this.float);
    if (climbing) rig.lay('climb', 1 - p.climbing / CLIMB_STEPS);
    const flat = Math.max(fallen, this.float);
    // The eyes go on looking where they were, as far as a neck allows.
    const aside = clamp(-round * (1 - this.ladder * 0.5), -1.25, 1.25) * (1 - flat);
    rig.bone('neck').rotateY(aside * 0.35);
    rig.bone('head').rotateY(aside * 0.65);
    const up = (1 - this.sleep) * (1 - flat);
    // Looking up and down is shared out from the waist to the head.
    rig.bone('chest').rotateX(p.pitch * 0.16 * up);
    rig.bone('neck').rotateX(p.pitch * 0.24 * up);
    rig.bone('head').rotateX(p.pitch * 0.42 * up);

    this.reach(p, act, sign, dt);
    this.shovel.visible = this.weight.shovel > 0.5;
    if (this.shovel.visible) {
      this.group.updateWorldMatrix(true, true);
      carryShovel(this.shovel, this.group, rig, (this.part.shovel ?? 0) % 1);
    }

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
      waking: climbing ? 1 - p.climbing / CLIMB_STEPS : 0, startled: this.heard.strength, working: mood.task === 'hammer' || p.load > 0 || p.work > 0 || (!!act && act.move !== 'station' && act.move !== 'listen' && act.move !== 'carry'),
      ...(sign && this.signing.up > 0.3 ? { face: SIGN_FACES[p.sign - 1] } : {}),
    }, own, dt);
  }

  /** Lay one kind of work, faded in and out, as far through as its own machine or the clock says. */
  private work(name: Work, now: string | undefined, act: Act | null, own: number, dt: number, share = 1): void {
    this.weight[name] = ease(this.weight[name], now === name ? 1 : 0, 11, dt);
    if (now === name) this.part[name] = act?.part ?? own / this.rig.seconds(name);
    this.rig.lay(name, this.part[name] ?? 0, this.weight[name] * share);
  }

  /** Shuffle up to whatever it is working and turn to it. Returns how fast its feet are going. */
  private settle(p: Player, act: Act | null, dt: number): number {
    const to = new THREE.Vector3();
    if (act?.at) {
      const [x, z] = [act.at.x - p.x, act.at.z - p.z];
      const far = Math.hypot(x, z);
      const step = clamp(far - (act.stand ?? 0.44), -0.2, 0.75);
      if (far > 0.05) to.set((x / far) * step, 0, (z / far) * step);
      if (far > 0.12) this.facing = Math.atan2(-x, -z);
    } else if (p.ladder >= 0) this.facing = Math.PI / 2;
    this.turned = ease(this.turned, act?.at || p.ladder >= 0 ? 1 : 0, 9, dt);
    const was = this.nudge.clone();
    this.nudge.lerp(to, 1 - Math.exp(-(act ? 7 : 10) * dt));
    const speed = dt > 0 ? this.nudge.distanceTo(was) / dt : 0;
    return speed > 0.25 && act ? Math.min(speed, 1.6) : 0;
  }

  /** Put its hands on the real thing. */
  private reach(p: Player, act: Act | null, sign: string | null, dt: number): void {
    let grips: Grips = act?.hands ?? [undefined, undefined];
    if (sign === 'sign-point' && this.signing.up > 0.2) {
      // Straight at whatever it is looking at.
      const [sin, cos, flat] = [Math.sin(p.yaw), Math.cos(p.yaw), Math.cos(p.pitch)];
      const way = new THREE.Vector3(-sin * flat, Math.sin(p.pitch), -cos * flat);
      const from = new THREE.Vector3(p.x + cos * 0.11, (this.floor ?? p.y) + eyeHeight(p.crouched) - 0.22, p.z - sin * 0.11);
      grips = [{ at: from.addScaledVector(way, 0.5), palm: new THREE.Vector3(0, -1, 0).addScaledVector(way, Math.sin(p.pitch)), along: way, loose: true }, undefined];
    }
    const { matrixWorld } = this.model;
    let back: THREE.Matrix4 | null = null;
    this.arms.hold(grips, dt, (v, way) => {
      back ??= matrixWorld.clone().invert();
      return way ? v.transformDirection(back) : v.applyMatrix4(back);
    });
  }

  /** The end of a throw. The start of it is over before the thing is seen to have gone. */
  private fling(dt: number): void {
    const { threw } = this.mood;
    if (threw && !this.wasThrowing) this.threw = THROW.late;
    this.wasThrowing = !!threw;
    if (this.threw >= 1) return;
    this.threw = Math.min(1, this.threw + dt / THROW.seconds);
    this.rig.lay('throw', this.threw, 1 - between(0.6, 1, this.threw));
  }

  /** Terror: running about with its arms in the air, or holding its head on. */
  private fright(p: Player, act: Act | null, own: number, dt: number): void {
    const { rig, mood } = this;
    const idle = !act && !mood.task && !p.armed && !p.load && !p.sign && !p.dead && p.awake && p.suit < 0 && p.climbing === 0 && p.ladder < 0 && this.afloat < 0.5 && this.fear > 0.6;
    this.panic = ease(this.panic, idle && this.running > 0.5 && this.moving > 0.5 ? 1 : 0, 9, dt);
    this.cower = ease(this.cower, idle && this.moving < 0.3 && p.grounded ? 1 : 0, 5, dt);
    rig.lay('panic', own / rig.seconds('panic'), this.panic);
    rig.lay('cower', own / rig.seconds('cower'), this.cower);
  }

  /** Swimming without a suit: treading water with its chin up, or tipped over and paddling like a dog. */
  private bob(p: Player, own: number, dt: number): void {
    const { rig, afloat: on } = this;
    const ahead = -Math.sin(p.yaw) * p.vx - Math.cos(p.yaw) * p.vz;
    const under = this.wet.y - p.y > bodyHeight(false) + 0.1;
    this.pace = ease(this.pace, on * clamp((ahead + (under ? Math.abs(p.vy) * 0.6 : 0)) / 1.3, 0, 1), 4, dt);
    if (on < 0.01) return;
    this.stroke += dt * (0.7 + this.pace * 0.9);
    rig.lay('tread', own / rig.seconds('tread'), on);
    rig.lay('swim', this.stroke, on * this.pace);
    const tip = this.pace * (under ? 1.35 - clamp(p.pitch, -0.9, 0.9) : 1.0);
    this.waist.rotation.x -= tip;
    // Tipping would put its face under, so it rides higher.
    this.waist.position.y = WAIST + (1 - Math.cos(tip)) * (under ? 0.1 : 0.42) * on;
  }

  /** Hung in the water: slow scissoring legs, arms out, leaning the way it is going. */
  private paddle(p: Player, own: number, dt: number): void {
    const { rig } = this;
    const on = this.swim;
    // The sub's own speed is in there too, so go by where it looks and how hard it could be trying.
    const fast = Math.min(1, Math.hypot(p.vx, p.vy, p.vz) / 2.5) * on;
    this.pitch = ease(this.pitch, on * (p.pitch * 0.55 - fast * 0.75), 3, dt);
    this.waist.rotation.set(this.pitch, 0, Math.sin(own * 0.8) * 0.06 * Math.max(on, this.afloat));
    this.waist.position.y = WAIST;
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
    // The living are knocked flying; the dead simply go down, unless they were flat already.
    if (mood.down && this.down !== 'falling') [this.down, this.downFor, this.fell] = ['falling', 0, mood.dead ? 'die' : 'knocked'];
    if (!mood.down && this.down === 'falling' && this.downFor >= rig.seconds(this.fell)) [this.down, this.downFor] = ['rising', 0];
    if (this.down === 'no') return 0;
    this.downFor += dt;
    const falling = this.down === 'falling';
    const part = this.downFor / rig.seconds(falling ? this.fell : 'rise');
    if (!falling && part >= 1) {
      this.down = 'no';
      return 0;
    }
    const quick = this.fell === 'die' ? 0.3 : 0.08;
    rig.lay(falling ? this.fell : 'rise', Math.min(part, 1), falling ? Math.min(this.downFor / quick, 1) : 1 - between(0.85, 1, part));
    return falling ? (this.fell === 'die' ? between(0.4, 0.8, part) : Math.min(this.downFor / quick, 1)) : 1 - between(0.6, 1, part);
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
    letGo(this.group);
    // Materials and props are shared by the whole crew.
    for (const mesh of this.outfits) mesh?.geometry.dispose();
    this.skeleton.dispose();
  }
}
