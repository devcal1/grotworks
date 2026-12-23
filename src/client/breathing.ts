import type { Player } from '../sim/world.ts';

export interface Breath { id: number; way: 'in' | 'out' }

/** When each goblin in a suit draws a breath and lets it go, so bubbles and sound agree. */
export class Breathing {
  private readonly parts = new Map<number, number>();

  /** Move on by `dt`, and return the breaths that began. `haste` is 0 at rest to 1 in terror. */
  step(crew: Player[], suits: number[], haste: (p: Player) => number, dt: number): Breath[] {
    const began: Breath[] = [];
    for (const id of this.parts.keys()) if (!crew.some((p) => p.id === id && p.suit >= 0 && !p.dead)) this.parts.delete(id);
    for (const p of crew) {
      if (p.suit < 0 || p.dead) continue;
      const was = this.parts.get(p.id) ?? 0.4;
      const low = Math.max(0, 1 - (suits[p.suit] ?? 1) / 0.25);
      const now = was + dt * (0.27 + 0.3 * Math.max(haste(p), low * 0.8, 1 - p.breath));
      if (was < 0.45 && now >= 0.45) began.push({ id: p.id, way: 'out' });
      if (now >= 1) began.push({ id: p.id, way: 'in' });
      this.parts.set(p.id, now % 1);
    }
    return began;
  }

  /** How far through its breath someone is: in from 0 to 0.45, then out. */
  at(id: number): number {
    return this.parts.get(id) ?? 0;
  }
}
