import * as THREE from 'three/webgpu';
import { clone } from 'three/addons/utils/SkeletonUtils.js';

interface Track { bone: THREE.Bone; turns: boolean; at: THREE.Interpolant }
interface Move { seconds: number; tracks: Track[] }

/** A fresh skeleton from a goblin's model, with nothing on it. */
export function skeletonOf(root: THREE.Object3D): { model: THREE.Object3D; skeleton: THREE.Skeleton } {
  const model = clone(root);
  const meshes: THREE.SkinnedMesh[] = [];
  model.traverse((o) => { if (o instanceof THREE.SkinnedMesh) meshes.push(o); });
  for (const mesh of meshes) mesh.removeFromParent();
  return { model, skeleton: meshes[0]!.skeleton };
}

const turned = new THREE.Quaternion();
const placed = new THREE.Vector3();

/**
 * Lays movement clips over one skeleton, one after another. A clip only touches the bones it
 * lists, so `carry` laid over `run` keeps the legs running.
 */
export class Animator {
  readonly bones = new Map<string, THREE.Bone>();
  private readonly clips: Map<string, THREE.AnimationClip>;
  private readonly moves = new Map<string, Move>();
  private readonly rest: { bone: THREE.Bone; turn: THREE.Quaternion; at: THREE.Vector3 }[] = [];

  constructor(root: THREE.Object3D, clips: Map<string, THREE.AnimationClip>) {
    root.traverse((o) => {
      if (!(o instanceof THREE.Bone)) return;
      this.bones.set(o.name, o);
      this.rest.push({ bone: o, turn: o.quaternion.clone(), at: o.position.clone() });
    });
    this.clips = clips;
  }

  /** A movement, got ready the first time it is wanted. Few goblins ever make all of them. */
  private move(name: string): Move {
    let move = this.moves.get(name);
    if (move) return move;
    const clip = this.clips.get(name)!;
    move = { seconds: clip.duration, tracks: [] };
    for (const track of clip.tracks) {
      const [bone, property] = track.name.split('.') as [string, string];
      const target = this.bones.get(bone);
      if (!target) continue;
      // `createInterpolant` is set per track by three.js but missing from its types.
      const at = (track as unknown as { createInterpolant(): THREE.Interpolant }).createInterpolant();
      move.tracks.push({ bone: target, turns: property === 'quaternion', at });
    }
    this.moves.set(name, move);
    return move;
  }

  bone(name: string): THREE.Bone {
    const bone = this.bones.get(name);
    if (!bone) throw new Error(`The goblin model has no bone called ${name}`);
    return bone;
  }

  seconds(name: string): number {
    return this.clips.get(name)!.duration;
  }

  /** Back to the pose the model was built in, before laying clips. */
  reset(): void {
    for (const { bone, turn, at } of this.rest) {
      bone.quaternion.copy(turn);
      bone.position.copy(at);
    }
  }

  /** Lay a clip over what is there, `part` (0 to 1, wrapping) of the way through it. With `side`, only on bones that end in that. */
  lay(name: string, part: number, weight = 1, side = ''): void {
    if (weight < 0.001) return;
    const move = this.move(name);
    const time = (part === 1 ? 1 : part - Math.floor(part)) * move.seconds;
    for (const { bone, turns, at } of move.tracks) {
      if (side && !bone.name.endsWith(side)) continue;
      const value = at.evaluate(time) as ArrayLike<number>;
      if (turns) bone.quaternion.slerp(turned.fromArray(value as number[]), weight);
      else bone.position.lerp(placed.fromArray(value as number[]), weight);
    }
  }
}
