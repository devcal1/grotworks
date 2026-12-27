import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Assets } from './assets.ts';

/** How they were made, in art/gnomes.py: neck and shoulder heights, half across the shoulders, and the lengths of an arm. */
const NECK = 0.715;
const SHOULDER = { y: 0.635, z: 0.215 };
const [UPPER, FORE] = [0.155, 0.19];

type Tool = 'spyglass' | 'axe' | 'linstock' | 'cup' | 'needle';
/** An arm: how far it is raised to the front and out to its side, how far the elbow is bent, and how far what it holds tips up from level. In radians. */
interface Arm { lift: number; out?: number; bend: number; tip?: number }
export interface Stance {
  right: Arm;
  left: Arm;
  /** Body: forwards, and to one side. Head: up, and round to its right. */
  lean?: number;
  sway?: number;
  nod?: number;
  look?: number;
  hop?: number;
  holds?: Tool;
}

/** One gnome, in six pieces, facing along +X with its boots on the ground at the origin. */
export class Gnome {
  readonly group = new THREE.Group();
  private readonly body = new THREE.Group();
  private readonly head: THREE.Mesh;
  private readonly arms: { upper: THREE.Mesh; fore: THREE.Mesh }[];
  private readonly tools: Map<Tool, THREE.Mesh>;

  /** `look` is one of four, the captain first. */
  constructor(assets: Assets, look: number, material: THREE.Material, holds: Tool[] = []) {
    const piece = (name: string) => new THREE.Mesh(assets.gnomes.get(name)!, material);
    this.head = piece(`head_${look}`);
    this.head.position.y = NECK;
    this.arms = [1, -1].map((side) => {
      const [upper, fore] = [piece(`upper_${look}`), piece(`fore_${look}`)];
      upper.position.set(0, SHOULDER.y, side * SHOULDER.z);
      upper.rotation.order = 'XZY';
      fore.position.y = -UPPER;
      fore.scale.z = side;
      upper.add(fore);
      return { upper, fore };
    });
    this.tools = new Map(holds.map((name) => {
      const tool = piece(name);
      tool.position.y = -FORE;
      this.arms[0]!.fore.add(tool);
      return [name, tool];
    }));
    this.body.add(piece(`body_${look}`), this.head, ...this.arms.map((a) => a.upper));
    this.group.add(this.body);
  }

  pose({ right, left, lean = 0, sway = 0, nod = 0, look = 0, hop = 0, holds }: Stance): void {
    this.body.position.y = hop;
    this.body.rotation.set(sway, 0, -lean);
    this.head.rotation.set(0, -look, nod + lean * 0.6, 'YZX');
    for (const [i, { lift, out = 0.12, bend }] of [right, left].entries()) {
      const { upper, fore } = this.arms[i]!;
      upper.rotation.set((i ? 1 : -1) * out, 0, lift);
      fore.rotation.z = bend;
    }
    for (const [name, tool] of this.tools) {
      tool.visible = name === holds;
      tool.rotation.z = (right.tip ?? 0) - right.lift - right.bend + lean;
    }
  }
}

/** One holding still, as a single shape, for whatever there are many of or is seen from far off. */
export function figure(assets: Assets, look: number, stance: Stance, size = 1): THREE.BufferGeometry {
  const gnome = new Gnome(assets, look, new THREE.Material(), stance.holds ? [stance.holds] : []);
  gnome.pose(stance);
  gnome.group.scale.setScalar(size);
  gnome.group.updateMatrixWorld(true);
  const parts: THREE.BufferGeometry[] = [];
  gnome.group.traverse((o) => { if (o instanceof THREE.Mesh) parts.push(loose(o.geometry).applyMatrix4(o.matrixWorld)); });
  return mergeGeometries(parts);
}
/** A copy with every number in a list of its own, as files keep them mixed together. */
function loose(from: THREE.BufferGeometry): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  for (const name of ['position', 'normal', '_tint', '_mat']) {
    const a = from.getAttribute(name);
    const to = new Float32Array(a.count * a.itemSize);
    for (let i = 0; i < a.count; i++) for (let k = 0; k < a.itemSize; k++) to[i * a.itemSize + k] = a.getComponent(i, k);
    g.setAttribute(name, new THREE.BufferAttribute(to, a.itemSize));
  }
  return g.setIndex(from.index!.clone());
}

const beat = (time: number, rate: number, phase: number) => Math.sin(time * rate + phase);

/** What they are seen doing. `t` is seconds, and `i` keeps any two from doing it in step. */
export const STANCES = {
  /** `wheel` is how far over it is, -1 to 1. */
  steering: (t: number, i: number, wheel: number): Stance => ({ right: { lift: 1.95 + wheel * 0.4, bend: 0.15 }, left: { lift: 1.95 - wheel * 0.4, bend: 0.15 }, sway: wheel * 0.08, look: Math.sin(t * 0.37 + i) * 0.5, nod: 0.08 }),
  hauling: (t: number, i: number): Stance => {
    const pull = beat(t, 3.4, i);
    return { right: { lift: 1.75 + pull * 0.55, bend: 0.7 - pull * 0.4 }, left: { lift: 1.75 - pull * 0.55, bend: 0.7 + pull * 0.4 }, lean: -0.12 + pull * 0.09, nod: 0.4 };
  },
  watching: (t: number, i: number): Stance => ({ right: { lift: 1.15, out: -0.42, bend: 1.55, tip: 0.02 }, left: { lift: 1.2, out: -0.3, bend: 1.0 }, sway: beat(t, 0.8, i) * 0.03, holds: 'spyglass' }),
  /** One fist going, the other on a hip, and unable to keep both feet on the deck. */
  shouting: (t: number, i: number): Stance => ({ right: { lift: 2.6 + beat(t, 12, i) * 0.4, out: 0.55, bend: 0.35 + beat(t, 12, i + 0.9) * 0.3 }, left: { lift: -0.35, out: 0.75, bend: 1.5 }, lean: 0.12 + beat(t, 6, i) * 0.06, nod: 0.12 + beat(t, 9, i) * 0.1, hop: Math.max(0, beat(t, 6, i)) * 0.07 }),
  sewing: (t: number, i: number): Stance => {
    const pull = (beat(t, 2.6, i) + 1) / 2;
    return { right: { lift: 1.25 + pull * 0.8, out: 0.15 + pull * 0.5, bend: 1.15 - pull * 0.7, tip: 0.9 - pull * 1.3 }, left: { lift: 1.45, out: -0.2, bend: 0.9 }, nod: -0.1 + pull * 0.35, holds: 'needle' };
  },
  chopping: (t: number, i: number): Stance => {
    // Up slowly, and down all at once.
    const k = (t * 1.1 + i) % 1;
    const up = k < 0.72 ? THREE.MathUtils.smoothstep(k, 0, 0.72) : 1 - THREE.MathUtils.smoothstep(k, 0.72, 0.86);
    return { right: { lift: 0.55 + up * 2.2, out: -0.25, bend: 0.25 + up * 0.5, tip: -0.75 + up * 2.6 }, left: { lift: 0.6 + up * 2.15, out: -0.4, bend: 0.25 + up * 0.5 }, lean: 0.42 - up * 0.55, holds: 'axe' };
  },
  /** `soon` is how close to going off it is, 0 to 1. */
  firing: (t: number, i: number, soon: number): Stance => ({ right: { lift: 1.5 - soon * 0.45, out: 0.05, bend: 0.2, tip: 0.35 - soon * 0.95 }, left: { lift: 2.6, out: 0.55, bend: 1.5 }, lean: 0.12 + soon * 0.22, nod: -0.1, sway: beat(t, 2, i) * 0.02, holds: 'linstock' }),
  /** A sip now and then, looking over the rim. */
  gloating: (t: number, i: number): Stance => {
    const sip = THREE.MathUtils.smoothstep(beat(t, 0.9, i * 2), 0.45, 0.95);
    return { right: { lift: 0.65 + sip * 0.55, out: 0.05 - sip * 0.4, bend: 1.35 + sip * 0.45, tip: sip * 0.45 }, left: { lift: -0.3, out: 0.7, bend: 1.45 }, lean: -0.1, nod: 0.05 + sip * 0.25, holds: 'cup' };
  },
  waving: (t: number, i: number): Stance => ({ right: { lift: 2.9, out: 0.35 + beat(t, 5, i) * 0.4, bend: 0.15 }, left: { lift: 0.1, bend: 0.3 }, lean: -0.05, hop: Math.max(0, beat(t, 5, i)) * 0.03 }),
  /** `stroke` goes round once for each pull of the oar. */
  rowing: (stroke: number): Stance => ({ right: { lift: 1.3 + Math.sin(stroke) * 0.12, bend: 0.75 - Math.cos(stroke) * 0.6 }, left: { lift: 1.3 + Math.sin(stroke) * 0.12, bend: 0.75 - Math.cos(stroke) * 0.6 }, lean: 0.12 + Math.cos(stroke) * 0.32 }),
  /** Knees up and pedalling, one hand on the bars and the other on whatever goes bang. */
  pedalling: (t: number, i: number): Stance => ({ right: { lift: 1.2, out: 0.25, bend: 0.35 }, left: { lift: 1.25, bend: 0.3 }, lean: 0.2 + beat(t, 6, i) * 0.05, sway: beat(t, 6, i + 1) * 0.07, nod: 0.12, look: beat(t, 0.7, i) * 0.3 }),
  /** On the end of an umbrella. */
  dangling: (t: number, i: number): Stance => ({ right: { lift: 3.0, out: -0.12, bend: 0.05 }, left: { lift: 0.25 + beat(t, 2.3, i) * 0.3, out: 0.5, bend: 0.5 }, sway: beat(t, 1.7, i) * 0.12, nod: 0.25, look: beat(t, 0.8, i) * 0.7 }),
  idling: (t: number, i: number): Stance => ({ right: { lift: 0.1 + beat(t, 1.1, i) * 0.06, bend: 0.35 }, left: { lift: 0.1 - beat(t, 1.1, i) * 0.06, bend: 0.35 }, look: beat(t, 0.5, i * 2) * 0.6, sway: beat(t, 0.9, i) * 0.03 }),
} as const;
