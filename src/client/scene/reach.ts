import * as THREE from 'three/webgpu';
import type { Animator } from './animator.ts';

type V3 = THREE.Vector3;

/** Somewhere for a hand to be, in the vessel's coordinates. */
export interface Grip {
  at: V3;
  /** Which way the palm faces. */
  palm: V3;
  /** What the fingers close round runs this way, either way along it. */
  bar?: V3;
  /** For a flat hand instead: which way the fingers point. */
  along?: V3;
  /** How firmly it is held there, 0 to 1, if not altogether. */
  hold?: number;
  /** Leave the fingers as the movement has them. */
  loose?: boolean;
}
export type Grips = [right: Grip | undefined, left: Grip | undefined];

// The right hand as art/grot/rig.py builds it: along the fingers, towards the thumb, and out of the palm.
const [ELBOW, WRIST] = [new THREE.Vector3(0.292, 0.6, 0.03), new THREE.Vector3(0.375, 0.42, -0.02)];
const ALONG = WRIST.clone().sub(ELBOW).normalize();
const THUMB = new THREE.Vector3(0, 0, -1).addScaledVector(ALONG, ALONG.z).normalize();
const PALM = ALONG.clone().cross(THUMB);
if (PALM.x > 0) PALM.negate();
/** Where in the hand a thing is held, from the wrist: well down the palm, and just off it. */
const HELD = { along: 0.075, off: 0.03, flat: 0.012 };
/** How far a hand jumps before it is seen to let go and take hold again. */
const JUMP = 0.07;

/** The furthest a wrist turns, in radians. */
const BENT = 1.35;
const STRAIGHT = new THREE.Quaternion();

const UP = new THREE.Vector3(0, 1, 0);
const mirrored = (v: V3, sign: number) => new THREE.Vector3(v.x * sign, v.y, v.z);
const square = (x: V3, y: V3, z: V3) => new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
/** The part of `v` that is at right angles to `way`, made one long. */
const across = (v: V3, way: V3) => {
  const flat = v.clone().addScaledVector(way, -v.dot(way));
  return flat.lengthSq() < 1e-8 ? new THREE.Vector3(way.y, way.z, way.x).addScaledVector(way, -(way.y * way.x + way.z * way.y + way.x * way.z)).normalize() : flat.normalize();
};
/** Turned so that X is along a bone and Y is the way its joint sticks out. */
const limb = (along: V3, pole: V3) => {
  const x = along.clone().normalize();
  const y = across(pole, x);
  return square(x, y, x.clone().cross(y));
};

/** Puts a goblin's hands where they should be, bending its arms to suit, over whatever its movements did with them. */
export class Arms {
  private readonly rig: Animator;
  private readonly root: THREE.Object3D;
  private readonly sides = ([['_r', 1], ['_l', -1]] as const).map(([side, sign]) => ({
    side, sign, weight: 0, slip: new THREE.Vector3(), last: null as Grip | null,
    hand: { along: mirrored(ALONG, sign), thumb: mirrored(THUMB, sign), palm: mirrored(PALM, sign) },
  }));

  /** `root` is what the skeleton's rest pose is measured in. */
  constructor(rig: Animator, root: THREE.Object3D) {
    [this.rig, this.root] = [rig, root];
  }

  /**
   * After every movement has been laid. `into` turns a place or, with `way`, a direction, from the
   * vessel's coordinates to the model's; `near` may then draw a place in to where an arm can get to.
   */
  hold(grips: Grips, dt: number, into: (v: V3, way: boolean) => V3, near: (v: V3, shoulder: V3) => V3 = (v) => v): void {
    if (!grips[0] && !grips[1] && this.sides.every((s) => s.weight < 0.01)) return;
    this.root.updateWorldMatrix(true, true);
    const back = this.root.matrixWorld.clone().invert();
    for (const [i, own] of this.sides.entries()) {
      const grip = grips[i];
      const now = grip ? grip.hold ?? 1 : 0;
      own.weight += (now - own.weight) * (1 - Math.exp(-(grip?.hold === undefined ? 11 : 30) * dt));
      if (grip) {
        // From one spoke to the next, or one rope to another: let go, and reach across.
        const from = own.last?.at;
        if (from && own.weight > 0.3 && from.distanceTo(grip.at) > JUMP) own.slip.add(from).sub(grip.at);
        if (own.slip.length() > 0.9 || own.weight < 0.05) own.slip.set(0, 0, 0);
        own.last = grip;
      }
      own.slip.multiplyScalar(Math.exp(-13 * dt));
      if (own.last && own.weight > 0.01) this.reach(own, own.last, back, into, near);
      else if (!grip) own.last = null;
    }
  }

  private reach(own: (typeof this.sides)[number], grip: Grip, back: THREE.Matrix4, into: (v: V3, way: boolean) => V3, near: (v: V3, shoulder: V3) => V3): void {
    const { side, sign, hand, weight, slip } = own;
    const { rig } = this;
    const [collar, upper, fore, wrist] = ['clavicle', 'arm', 'forearm', 'hand'].map((n) => rig.bone(`${n}${side}`)) as [THREE.Bone, THREE.Bone, THREE.Bone, THREE.Bone];
    const chest = back.clone().multiply(collar.matrixWorld);
    const shoulder = upper.position.clone().applyMatrix4(chest);
    const held = new THREE.Quaternion().setFromRotationMatrix(chest);

    const at = near(into(grip.at.clone().add(slip), false), shoulder);
    const outward = at.clone().sub(shoulder).normalize();
    let palm = into(grip.palm.clone(), true).normalize();
    let along: V3;
    if (grip.bar) {
      let thumb = into(grip.bar.clone(), true).normalize();
      palm = across(palm, thumb);
      // The fingers follow from the other two. Whichever way round has them pointing on from the arm.
      along = palm.clone().cross(thumb).multiplyScalar(sign);
      if (along.dot(outward) + along.dot(UP) * 0.15 < 0) {
        along.negate();
        thumb = thumb.negate();
      }
    } else along = across(grip.along ? into(grip.along.clone(), true) : outward, palm);
    const thumb = along.clone().cross(palm).multiplyScalar(sign);
    const turn = square(along, thumb, palm.clone().multiplyScalar(-sign)).multiply(square(hand.along, hand.thumb, hand.palm.clone().multiplyScalar(-sign)).invert());
    const goal = at.clone().addScaledVector(along, -HELD.along).addScaledVector(palm, -(grip.bar ? HELD.off : HELD.flat));
    // While it is off what it held, it comes round and not through.
    goal.addScaledVector(palm, -Math.min(0.07, slip.length() * 0.5));

    const [r1, r2] = [fore.position, wrist.position];
    const [l1, l2] = [r1.length(), r2.length()];
    const way = goal.clone().sub(shoulder);
    const far = THREE.MathUtils.clamp(way.length(), Math.abs(l1 - l2) + 0.03, (l1 + l2) * 0.995);
    way.normalize();
    const pole = across(new THREE.Vector3(0.75 * sign, -0.55, 0.3), way);
    const bend = THREE.MathUtils.clamp((l1 * l1 + far * far - l2 * l2) / (2 * l1 * far), -1, 1);
    const elbow = way.clone().multiplyScalar(bend * l1).addScaledVector(pole, Math.sqrt(1 - bend * bend) * l1);
    const bulge = new THREE.Vector3(0.5 * sign, -0.25, 0.8);
    const first = limb(elbow, pole).multiply(limb(r1, bulge).invert());
    const second = limb(way.multiplyScalar(far).sub(elbow), pole).multiply(limb(r2, bulge).invert());
    const w = THREE.MathUtils.smoothstep(weight, 0, 1);
    upper.quaternion.slerp(held.invert().multiply(first), w);
    fore.quaternion.slerp(first.clone().invert().multiply(second), w);
    // A wrist only goes so far; past that the hand sits a little askew instead.
    const bent = second.clone().invert().multiply(turn);
    const most = BENT / Math.max(BENT, bent.angleTo(STRAIGHT));
    wrist.quaternion.slerp(STRAIGHT.clone().slerp(bent, most), w);
    if (!grip.loose) rig.lay(grip.bar ? 'grip' : 'flat', 0, w, side);
  }
}
