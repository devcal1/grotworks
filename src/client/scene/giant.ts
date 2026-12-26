import * as THREE from 'three/webgpu';
import { attribute, cameraPosition, color, exp, float, Fn, length, mix, normalWorld, output, positionGeometry, positionLocal, positionWorld, sin, smoothstep, texture, uniform, uv, vec2, vec3, vec4 } from 'three/tsl';
import type { Craft } from '../../sim/craft.ts';
import { type Colossus, roundOf, SHOULDER } from '../../sim/giant.ts';
import { GIANT } from '../../sim/seafloor.ts';
import { TUNING } from '../../tuning.ts';
import { ease } from './ease.ts';
import type { Assets } from './assets.ts';
import { noiseTexture } from './noise.ts';
import { openSea, seaTime, through } from './sea.ts';

type Scalar = THREE.Node<'float'>;

const G = TUNING.giant;
/** Seconds into a round of its eyes, by the dive's own clock, so that they close for the whole crew at once and just when it stops seeing. */
const round = uniform(0);
/** 1 while it is roused and does not shut them at all. */
const stare = uniform(0);
const dazed = uniform(0);
/** How many metres it has leaned out over the gulf, towards whatever it has seen. */
export const bowed = uniform(0);
/** Is this eye open? `turn`, from 0 to 1, is when it goes in the row. They look like lit windows, and go out one by one. */
export const opened = (turn: Scalar): Scalar =>
  smoothstep(turn.mul(1.6), turn.mul(1.6).add(0.5), round).mul(smoothstep(turn.mul(4).add(G.open - 4.2), turn.mul(4).add(G.open - 4.7), round)).max(stare).mul(stare.mul(0.7).add(1)).mul(dazed.mul(0.97).oneMinus());

const LEAN: Record<Colossus['mood'], number> = { away: 0, curious: 16, hunting: 32, holding: 52, losing: 8 };
let reckoned = -1;
/** Settle what the eyes and the body are doing. Asked by the windows and by the sea, and done once a frame. */
export function reckon(g: Colossus, clock: number, now: number, dt: number): void {
  if (now === reckoned) return;
  reckoned = now;
  round.value = roundOf(clock);
  stare.value = ease(stare.value, g.mood === 'hunting' || g.mood === 'holding' ? 1 : 0, 1.2, dt);
  // Screwed up tight against a flare, and opened again slowly.
  dazed.value = ease(dazed.value, g.dazzled > 0 ? 1 : 0, g.dazzled > 0 ? 7 : 1.4, dt);
  bowed.value = ease(bowed.value, LEAN[g.mood], 0.35, dt);
}
/** The faint light in the water behind it, `at` metres from its middle. */
export const gloaming = (at: THREE.Node<'vec2'>): THREE.Node<'vec3'> => {
  const noise = noiseTexture();
  const wisps = texture(noise, at.mul(vec2(0.0016, 0.0032)).add(vec2(seaTime.mul(0.0006), 0))).level(float(0)).r.mul(0.7).add(texture(noise, at.mul(vec2(0.005, 0.009)).sub(vec2(seaTime.mul(0.0011), 0))).level(float(0)).r.mul(0.4));
  const r = length(at.sub(vec2(0, -14)).div(vec2(118, 74)));
  return mix(color('#1d6f7c'), color('#3a3f9a'), smoothstep(10, 70, at.y)).mul(exp(r.mul(r).mul(-2.6)).sub(exp(-2.6)).max(0)).mul(smoothstep(0.2, 0.85, wisps).mul(0.8).add(0.3));
};

/** How plainly it shows to an eye here, 0 to 1. Only from deep down; and to anyone who goes to look, there is nothing there. */
export function apparent(eye: { x: number; y: number; z: number }): number {
  const away = Math.hypot(eye.x - GIANT.x, eye.y - GIANT.y, eye.z - GIANT.z + bowed.value);
  // Unless it has come to look at them.
  const near = THREE.MathUtils.smoothstep(away, 62, 100);
  return THREE.MathUtils.smoothstep(-eye.y, 138, 176) * (near + (1 - near) * Math.min(1, bowed.value / 24)) * (1 - THREE.MathUtils.smoothstep(away, 175, 225));
}

/**
 * Something enormous, standing in the gulf past the trench. It breathes, and shuts its eyes now and then. What it is
 * about is settled in sim/giant.ts; this is how it looks, leans, and reaches.
 */
export class Giant {
  readonly group = new THREE.Group();
  private readonly seen = uniform(0);
  private fresh = true;
  private readonly arm: Arm;

  constructor({ giant }: Pick<Assets, 'giant'>) {
    this.arm = new Arm(giant);
    const ink = attribute<'vec4'>('_tint', 'vec4');
    const loose = ink.z.mul(ink.z);
    const sight = positionWorld.sub(cameraPosition);
    const far = length(sight);
    const way = sight.div(far);

    const dark = new THREE.MeshBasicNodeMaterial({ fog: false });
    dark.positionNode = Fn(() => {
      const at = positionGeometry;
      const t = seaTime.mul(0.21).add(at.x.mul(0.31));
      return positionLocal.add(vec3(sin(t), 0, sin(t.mul(0.8).add(1))).mul(loose).mul(5));
    })();
    // A darkness with an edge, and the least hint of a back.
    const edge = normalWorld.normalize().dot(way).abs().oneMinus().pow(2.5);
    dark.colorNode = openSea(way).mul(0.5).add(color('#12454e').mul(edge.mul(0.2).add(normalWorld.y.max(0).mul(0.035))).mul(this.seen).mul(ink.x));
    const body = new THREE.Mesh(giant.get('giant')!, dark);

    const lit = new THREE.MeshBasicNodeMaterial({ fog: false, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    lit.colorNode = color('#ffb45e').mul(opened(loose as unknown as Scalar)).mul(this.seen).mul(exp(far.mul(-0.0065))).mul(1.7);
    const eyes = new THREE.Mesh(giant.get('eyes')!, lit);

    const mist = new THREE.MeshBasicNodeMaterial({ fog: false, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
    mist.colorNode = gloaming(uv().sub(0.5).mul(vec2(SPAN.wide, SPAN.high)) as THREE.Node<'vec2'>).mul(this.seen).mul(exp(far.mul(-0.005))).mul(0.5);
    const behind = new THREE.Mesh(new THREE.PlaneGeometry(SPAN.wide, SPAN.high), mist);
    // It faces -Z, which is where everybody is.
    behind.rotation.y = Math.PI;
    behind.position.z = 40;
    body.renderOrder = -5;
    behind.renderOrder = -4;
    eyes.renderOrder = -3;
    this.group.add(body, behind, eyes);
    for (const o of this.group.children) o.frustumCulled = false;
  }

  /** The arm is apart from the rest, since it goes where the rest cannot. */
  get reach(): THREE.Group {
    return this.arm.group;
  }

  update(g: Colossus, craft: Craft, eye: THREE.Vector3, time: number, dt: number): void {
    reckon(g, craft.clock, time, dt);
    this.arm.update(g, craft, time, dt);
    this.seen.value = apparent(eye);
    // Drawn the first time whatever happens, so that the graphics card is ready for it.
    this.group.visible = this.seen.value > 0.004 || this.fresh;
    this.fresh = false;
    this.group.position.set(GIANT.x, GIANT.y + Math.sin(time * 0.24) * 0.6 + bowed.value * 0.1, GIANT.z - bowed.value);
  }
}
const SPAN = { wide: 300, high: 200 };

/** Metres from the shoulder to the elbow, and from there to the wrist. As in art/monsters.py. */
const LONG = 70;
const WRIST = 4.6;
/** Where each finger leaves the palm, and how far round it is turned. The last is the thumb. */
const FINGERS = [[2.5, 0.4, -2.1, 0.12], [2.5, 0.4, -0.7, 0.04], [2.5, 0.4, 0.7, -0.04], [2.5, 0.4, 2.1, -0.12], [-0.4, -0.1, 3.2, -0.95]] as const;
/** How far each joint bends, open and closed round a hull. */
const BENDS = [[0.1, 0.5], [0.22, 0.88], [0.25, 0.8]] as const;

/** Its one long arm: two bones to a wrist, and a hand with three joints to a finger. */
class Arm {
  readonly group = new THREE.Group();
  private readonly bones: THREE.Mesh[];
  private readonly palm = new THREE.Group();
  private readonly fingers: THREE.Object3D[][];
  private readonly turn = new THREE.Quaternion();
  private fresh = true;

  constructor(giant: Map<string, THREE.BufferGeometry>) {
    const skin = hide();
    const mesh = (name: string) => {
      const m = new THREE.Mesh(giant.get(name)!, skin);
      m.frustumCulled = false;
      return m;
    };
    this.bones = [mesh('upper'), mesh('fore')];
    this.palm.add(mesh('palm'));
    this.fingers = FINGERS.map(([x, y, z]) => {
      const joints = (['near', 'mid', 'tip'] as const).map((name) => mesh(name));
      joints[0]!.position.set(x, y, z);
      joints[1]!.position.x = 4.6;
      joints[2]!.position.x = 4;
      joints[0]!.add(joints[1]!);
      joints[1]!.add(joints[2]!);
      for (const j of joints) j.rotation.order = 'YZX';
      this.palm.add(joints[0]!);
      return joints;
    });
    this.group.add(...this.bones, this.palm);
  }

  update(g: Colossus, c: Craft, time: number, dt: number): void {
    this.group.visible = g.mood === 'hunting' || g.mood === 'holding' || g.mood === 'losing' || this.fresh;
    if (!this.group.visible) return;
    const hand = v3(g.hand.x, g.hand.y, g.hand.z);
    const shoulder = v3(SHOULDER.x, SHOULDER.y, SHOULDER.z - bowed.value * 0.5);
    // Fingers first towards whatever it is after; or up the side of the hull, with the palm against it.
    const to = v3(c.x - hand.x, 0, c.z - hand.z).normalize();
    const out = hand.clone().sub(shoulder).normalize();
    const along = v3().copy(out).lerp(v3(to.x, -0.15, to.z), 0.4).normalize();
    const open = basis(along, UP);
    const shut = basis(UP, to.clone().negate());
    this.turn.copy(open).slerp(shut, THREE.MathUtils.smoothstep(g.grip, 0.12, 0.7));
    if (this.fresh) this.palm.quaternion.copy(this.turn);
    else this.palm.quaternion.slerp(this.turn, 1 - Math.exp(-3 * dt));
    this.fresh = false;
    this.palm.position.copy(hand);
    // It feels about when it has lost sight of them.
    const gropes = g.mood === 'holding' ? 0 : g.sees ? 0.05 : 0.16;
    for (const [i, joints] of this.fingers.entries()) for (const [k, j] of joints.entries()) {
      const [loose, tight] = BENDS[k]!;
      j.rotation.z = -(loose + (tight - loose) * g.grip) + Math.sin(time * 1.1 + i * 0.9 - k * 0.7) * gropes;
      if (!k) j.rotation.y = FINGERS[i]![3] * (1.6 - g.grip * 0.6);
    }
    // Two bones, bent upwards at the elbow, like a crane.
    const wrist = v3(-WRIST, 0, 0).applyQuaternion(this.palm.quaternion).add(hand);
    const line = wrist.clone().sub(shoulder);
    const far = Math.max(1, line.length());
    const long = Math.max(LONG, far / 1.995);
    const lift = v3(0.45, 1, 0.1).projectOnPlane(line.clone().divideScalar(far)).normalize();
    const elbow = shoulder.clone().add(line.multiplyScalar(0.5)).addScaledVector(lift, Math.sqrt(Math.max(0, long * long - (far * far) / 4)));
    for (const [i, [a, b]] of ([[shoulder, elbow], [elbow, wrist]] as const).entries()) {
      const bone = this.bones[i]!;
      bone.position.copy(a);
      bone.quaternion.copy(basis(b.clone().sub(a).normalize(), UP));
      bone.scale.x = long / LONG;
    }
  }
}
const v3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const UP = v3(0, 1, 0);
/** Turned so that +X points along, and +Y as near as can be to `up`. */
function basis(along: THREE.Vector3, up: THREE.Vector3): THREE.Quaternion {
  const x = along.clone().normalize();
  const flat = up.clone().addScaledVector(x, -up.dot(x));
  const y = (flat.lengthSq() < 1e-4 ? v3(0, 0, 1).addScaledVector(x, -x.z) : flat).normalize();
  return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, x.clone().cross(y)));
}

/** Its hide, close to: like wet rock, with a lamp's worth of light in each fingertip. */
function hide(): THREE.Material {
  const noise = noiseTexture();
  const m = new THREE.MeshStandardNodeMaterial({ fog: false, metalness: 0 });
  const ink = attribute<'vec4'>('_tint', 'vec4');
  const [light, thin, loose] = [ink.x.mul(ink.x), ink.y.mul(ink.y), ink.z.mul(ink.z)];
  const at = positionGeometry;
  m.positionNode = Fn(() => {
    const t = seaTime.mul(0.7).add(at.x.mul(0.4)).add(at.y.mul(0.25));
    return positionLocal.add(vec3(sin(t), 0, sin(t.mul(0.8).add(1))).mul(loose).mul(0.8));
  })();
  const blotch = texture(noise, at.xy.mul(vec2(0.05, 0.11)).add(at.z.mul(0.07)));
  const fine = texture(noise, vec2(at.x.mul(0.31), at.y.add(at.z).mul(0.37)));
  const bare = mix(color('#0a0d12'), color('#566069'), light.mul(blotch.r.mul(0.8).add(fine.a.mul(0.5)).add(0.1)).clamp(0, 1));
  m.colorNode = mix(mix(bare, color('#31524c'), smoothstep(0.5, 0.8, blotch.b).mul(0.45)), color('#ffcf8a'), thin);
  m.roughnessNode = mix(fine.b.mul(0.35).add(0.5), float(0.3), thin);
  const sight = positionWorld.sub(cameraPosition).toVar();
  const far = length(sight).toVar();
  const way = sight.div(far).toVar();
  const edge = normalWorld.normalize().dot(way).abs().oneMinus();
  m.emissiveNode = color('#1d5a62').mul(edge.pow(2.5)).mul(0.3).add(openSea(vec3(0, 0.6, 0)).mul(edge.pow(2)).mul(0.35)).mul(thin.oneMinus()).add(color('#ffb45e').mul(thin).mul(2.6));
  // A blackness against the water, a long way before it is anything else; and its fingertips show from further still.
  const shows = through(far, 0.5);
  m.outputNode = vec4(mix(openSea(way).mul(0.55), output.rgb, shows).add(color('#ffb45e').mul(thin).mul(exp(far.mul(-0.02))).mul(shows.x.oneMinus())), float(1));
  return m;
}

/** The part of it that its outline covers, for the portholes, in metres from its middle. */
export const FRAME = { x0: -96, y0: -110, wide: 192, high: 160 };
/** Its outline as a picture: red where it is, green for eyes, and blue for each eye's turn. */
export function outline({ giant }: Pick<Assets, 'giant'>): THREE.Texture {
  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = [768, 640];
  const c = canvas.getContext('2d')!;
  c.fillStyle = '#000';
  c.fillRect(0, 0, canvas.width, canvas.height);
  c.globalCompositeOperation = 'lighter';
  const draw = (g: THREE.BufferGeometry, fill: (first: number) => string) => {
    const [p, index] = [g.getAttribute('position'), g.getIndex()!];
    const X = (i: number) => ((p.getX(i) - FRAME.x0) / FRAME.wide) * canvas.width;
    const Y = (i: number) => (1 - (p.getY(i) - FRAME.y0) / FRAME.high) * canvas.height;
    let style = '';
    for (let i = 0; i < index.count; i += 3) {
      const [a, b, d] = [index.getX(i), index.getX(i + 1), index.getX(i + 2)];
      const now = fill(a);
      if (now !== style) c.fillStyle = style = now;
      c.beginPath();
      c.moveTo(X(a), Y(a));
      c.lineTo(X(b), Y(b));
      c.lineTo(X(d), Y(d));
      c.fill();
    }
  };
  draw(giant.get('giant')!, () => '#f00');
  const eyes = giant.get('eyes')!;
  const ink = eyes.getAttribute('_tint');
  c.globalCompositeOperation = 'source-over';
  draw(eyes, (i) => `rgb(255 255 ${Math.round(ink.getZ(i) ** 2 * 255)})`);
  const t = new THREE.CanvasTexture(canvas);
  t.colorSpace = THREE.NoColorSpace;
  t.generateMipmaps = false;
  t.minFilter = THREE.LinearFilter;
  return t;
}
