import type * as THREE from 'three/webgpu';

/** Faces a goblin can pull. */
export type Expression = 'calm' | 'afraid' | 'straining' | 'shouting' | 'grinning' | 'sour' | 'dead';

/** How wide the jaw hangs, in radians; how far the brows rise, in metres, and tip up in the middle, in radians; and how far the mouth's corners rise and spread. */
interface Shape { jaw: number; brow: number; tip: number; lip: number; wide: number }
const SHAPES: Record<Expression, Shape> = {
  calm: { jaw: 0, brow: 0, tip: 0, lip: 0, wide: 0 },
  afraid: { jaw: 0.17, brow: 0.014, tip: 0.34, lip: -0.007, wide: 0.004 },
  straining: { jaw: 0.07, brow: -0.006, tip: -0.26, lip: 0.004, wide: 0.007 },
  shouting: { jaw: 0.4, brow: 0.012, tip: -0.12, lip: 0.002, wide: -0.002 },
  grinning: { jaw: 0.15, brow: 0.008, tip: 0.04, lip: 0.015, wide: 0.008 },
  sour: { jaw: -0.015, brow: -0.005, tip: -0.12, lip: -0.008, wide: 0 },
  dead: { jaw: 0.3, brow: 0.004, tip: 0.16, lip: -0.004, wide: 0 },
};
const KEYS = ['jaw', 'brow', 'tip', 'lip', 'wide'] as const;

/** What is going on that shows in a face. */
export interface Feeling {
  face?: Expression;
  fear: number;
  dead?: boolean;
  asleep: boolean;
  task?: string;
  /** Putting its back into something. */
  working: boolean;
  falling: boolean;
  /** Just been knocked flat. */
  knocked: boolean;
  /** How far out of the barrel, 0 to 1, or 0. */
  waking: number;
  /** By a noise, 0 to 1. */
  startled: number;
}

/** Is a goblin talking to itself, and how much? The sound of it goes by this too. */
export const chatting = (time: number, seed: number) => Math.max(0, Math.sin(time * 0.47 + seed * 1.9) - 0.72) * 3.5;

/** Brows, jaw and the corners of the mouth. The eyes, lids and ears are goblin.ts's. Runs after every clip is laid. */
export class Face {
  private readonly now: Shape = { ...SHAPES.calm };
  private readonly jaw: THREE.Bone;
  private readonly sides: { sign: number; brow: THREE.Bone; lip: THREE.Bone }[];
  private readonly seed: number;

  constructor(bone: (name: string) => THREE.Bone, seed: number) {
    this.seed = seed;
    this.jaw = bone('jaw');
    this.sides = [['_r', 1], ['_l', -1]].map(([side, sign]) => ({ sign: sign as number, brow: bone(`brow${side}`), lip: bone(`lip${side}`) }));
  }

  update(is: Feeling, time: number, dt: number): void {
    const [pulled, amount] = this.pull(is, time);
    const [calm, full] = [SHAPES.calm, SHAPES[pulled]];
    const quick = 1 - Math.exp(-(is.knocked || is.startled > 0.5 ? 26 : 11) * dt);
    for (const k of KEYS) this.now[k] += (calm[k] + (full[k] - calm[k]) * amount - this.now[k]) * quick;
    const { jaw, brow, tip, lip, wide } = this.now;
    this.jaw.rotation.x = -(jaw + this.mutter(is, time));
    for (const { sign, brow: b, lip: l } of this.sides) {
      // One brow is always a little ahead of the other.
      b.position.y += brow * (sign > 0 ? 1.15 : 0.85);
      b.rotation.z = -sign * tip;
      l.position.x += sign * wide;
      l.position.y += lip;
    }
  }

  private pull(is: Feeling, time: number): [Expression, number] {
    if (is.face) return [is.face, 1];
    if (is.dead) return ['dead', 1];
    if (is.asleep) return ['calm', 1];
    if (is.waking > 0) return is.waking > 0.6 ? ['shouting', 0.75 + 0.25 * Math.sin(time * 19)] : ['straining', 1];
    if (is.knocked || is.falling) return ['shouting', 1];
    if (is.task === 'choke') return ['shouting', 0.55 + 0.4 * Math.sin(time * 5.7)];
    if (is.fear > 0.25) return ['afraid', Math.min(1, is.fear * 1.2)];
    if (is.working) return ['straining', 1];
    if (is.startled > 0.35) return ['afraid', is.startled * 0.7];
    // Left alone, a goblin is mostly calm, sometimes pleased with itself, and sometimes not.
    const whim = Math.sin(time * 0.31 + this.seed) + Math.sin(time * 0.173 + this.seed * 2.7);
    return whim > 1.15 ? ['grinning', 0.8] : whim < -1.05 ? ['sour', 1] : ['calm', 1];
  }

  /** Snoring, teeth that chatter, and now and then a word to itself. */
  private mutter(is: Feeling, time: number): number {
    if (is.dead) return 0;
    if (is.asleep) return 0.07 + 0.06 * Math.sin(time * 1.96);
    if (is.fear > 0.5) return Math.abs(Math.sin(time * 31)) * 0.045 * is.fear;
    return chatting(time, this.seed) * Math.max(0, Math.sin(time * 14) * Math.sin(time * 5.3 + 1)) * 0.11;
  }
}
