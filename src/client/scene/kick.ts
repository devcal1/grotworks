import type { Beat } from './beats.ts';
import { Spring } from './motion.ts';

/** How far off somebody else's work can still be felt through the boards. */
const FELT = 4;

/**
 * What the player's own body feels of things: a dip on landing, a jar up the arm at each blow, a shove at each knock.
 * Everything is a push on a spring, so blows that come together add up and nothing ever snaps.
 */
export class Kick {
  private readonly nods = new Spring();
  private readonly leans = new Spring();
  private readonly dips = new Spring();
  private readonly shoves = new Spring();
  private readonly hands = new Spring();

  feel(beats: Beat[], me: { id: number; x: number; y: number; z: number }): void {
    for (const { what, at, who, hard, open } of beats) {
      const own = who === me.id;
      const near = Math.max(0, 1 - Math.hypot(at.x - me.x, at.y - me.y - 0.8, at.z - me.z) / FELT);
      const side = Math.random() < 0.5 ? -1 : 1;
      // Down is a nod, and forward a shove.
      if (own) switch (what) {
        case 'blow': this.push({ nod: -0.42, lean: side * 0.12, shove: 0.12, hands: -0.1 }); break;
        case 'fit': this.push({ nod: -0.3, shove: 0.5, hands: -0.4 }); break;
        case 'rag': this.push({ nod: -0.12, shove: 0.22, lean: side * 0.06 }); break;
        case 'hang': this.push({ nod: -0.12, shove: 0.16, hands: -0.2 }); break;
        case 'smash': this.push({ nod: -1.0, lean: side * 0.4, dip: -0.4, hands: -0.6 }); break;
        case 'land': this.push({ nod: -0.09 * Math.min(hard, 7), dip: -0.27 * Math.min(hard, 7), hands: -0.36 * Math.min(hard, 7) }); break;
        case 'fell': this.push({ nod: 1.5, lean: side * 0.8, dip: -0.6 }); break;
        case 'splash': this.push({ nod: -0.25, dip: 0.3, hands: 0.6 }); break;
        case 'take': this.push({ nod: -0.32, dip: -0.4, hands: -0.8 }); break;
        case 'let': this.push(hard > 3 ? { nod: -0.62, shove: 0.55, hands: -0.7 } : { nod: -0.12, hands: 0.4 }); break;
        case 'slam': this.push({ nod: -0.5, lean: side * 0.3, shove: 0.35 }); break;
        case 'coal': case 'burn': this.push({ nod: -0.4, shove: 0.3, dip: -0.2 }); break;
        case 'jab': this.push({ nod: -0.35, shove: 0.9 }); break;
        case 'main': this.push({ nod: open ? -0.3 : 0.4, shove: 0.3, dip: -0.2 }); break;
        case 'launch': this.push({ nod: 0.7, shove: -0.4, dip: -0.3, hands: 0.5 }); break;
        case 'pulse': this.push({ nod: 1.5, lean: side * 0.7, shove: -0.8, dip: 0.3, hands: 0.8 }); break;
        case 'flip': this.push({ nod: -0.12, shove: 0.12 }); break;
        case 'beat': this.push({ nod: -0.4, lean: side * 0.1, dip: -0.16, hands: -0.2 }); break;
        case 'douse': this.push({ nod: -0.5, shove: 0.55, hands: -0.6 }); break;
        case 'fill': this.push({ nod: -0.25, dip: -0.3 }); break;
        case 'crank': this.push({ nod: -0.09, lean: hard * 0.11, dip: -0.11 }); break;
        case 'rung': this.push({ lean: hard * 0.13, dip: -0.16, hands: -0.2 }); break;
      }
      // Everybody aboard feels that one, through whatever they are standing on.
      else if (what === 'pulse') this.push({ nod: 0.8, lean: side * 0.5, dip: 0.25 });
      else if (near > 0) switch (what) {
        case 'blow': this.push({ nod: -0.05 * near, dip: 0.05 * near }); break;
        case 'land': this.push({ dip: 0.05 * near * Math.min(hard, 6) }); break;
        case 'thud': this.push({ dip: 0.12 * near * hard }); break;
        case 'slam': this.push({ nod: 0.3 * near * hard, lean: side * 0.2 * near }); break;
        case 'launch': this.push({ nod: 0.35 * near, dip: -0.2 * near }); break;
        case 'zap': this.push({ nod: 1.1 * near, lean: side * 0.6 * near, dip: 0.2 * near }); break;
        case 'crack': this.push({ nod: 0.9 * near, lean: side * 0.7 * near, dip: 0.3 * near }); break;
      }
    }
  }

  private push(o: { nod?: number; lean?: number; dip?: number; shove?: number; hands?: number }): void {
    this.nods.speed += o.nod ?? 0;
    this.leans.speed += o.lean ?? 0;
    this.dips.speed += o.dip ?? 0;
    this.shoves.speed += o.shove ?? 0;
    this.hands.speed += o.hands ?? 0;
  }

  step(dt: number): void {
    for (const s of [this.nods, this.leans, this.shoves]) s.step(0, dt, 210, 17);
    this.dips.step(0, dt, 150, 16);
    // Arms hang more loosely than heads.
    this.hands.step(0, dt, 95, 11);
  }

  /** Radians of nod and lean, and metres down and forward. */
  get eyes(): { nod: number; lean: number; dip: number; shove: number } {
    return { nod: this.nods.at, lean: this.leans.at, dip: Math.max(-0.22, this.dips.at), shove: this.shoves.at };
  }
  get droop(): number {
    return Math.max(-0.16, Math.min(0.1, this.hands.at));
  }
}
