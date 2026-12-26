import { BUTTON, SIGN_SHIFT } from '../sim/movement.ts';
import { keys } from './keys.ts';

/** At the usual speed. */
const RADIANS_PER_PIXEL = 0.0022;

/** Keyboard and mouse, live only while the mouse is captured. */
export class Controls {
  yaw = 0;
  pitch = 0;
  /** How fast the player likes to look round, as a share of the usual. */
  speed = 1;
  private readonly held = new Set<string>();
  /** Pressed since the last step, so a quick tap between steps still counts. */
  private tapped = 0;
  private sign = 0;
  private readonly surface: HTMLElement;

  constructor(surface: HTMLElement, onCapture: (captured: boolean) => void) {
    this.surface = surface;
    document.addEventListener('pointerlockchange', () => {
      this.held.clear();
      onCapture(this.captured);
    });
    document.addEventListener('mousemove', (e) => {
      // Browsers occasionally report one absurd jump; no hand moves this fast.
      if (!this.captured || Math.abs(e.movementX) > 400 || Math.abs(e.movementY) > 400) return;
      const turn = RADIANS_PER_PIXEL * this.speed;
      this.yaw -= e.movementX * turn;
      this.pitch = Math.max(-1.5, Math.min(1.5, this.pitch - e.movementY * turn));
    });
    addEventListener('keydown', (e) => {
      if (!this.captured || !keys.action(e.code)) return;
      e.preventDefault();
      if (!e.repeat) this.sign = keys.sign(e.code) || this.sign;
      this.held.add(e.code);
      this.tapped |= keys.button(e.code);
    });
    addEventListener('keyup', (e) => this.held.delete(e.code));
    // The click that captures the mouse is not a throw.
    document.addEventListener('mousedown', (e) => {
      if (this.captured && e.button === 0) this.tapped |= BUTTON.throw;
    });
    addEventListener('blur', () => this.held.clear());
  }

  get captured(): boolean {
    return document.pointerLockElement === this.surface;
  }

  async capture(): Promise<boolean> {
    try {
      await this.surface.requestPointerLock();
      return true;
    } catch {
      return false; // Refused for about a second after Esc.
    }
  }

  /** Is this being held down just now? */
  holds(button: number): boolean {
    return [...this.held].some((code) => (keys.button(code) & button) !== 0);
  }
  take(): number {
    let buttons = this.tapped | (this.sign << SIGN_SHIFT);
    this.tapped = this.sign = 0;
    for (const code of this.held) buttons |= keys.button(code);
    return buttons;
  }
}
