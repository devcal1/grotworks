import { BUTTON, SIGN_SHIFT } from '../sim/movement.ts';

const KEYS: Record<string, number> = {
  KeyW: BUTTON.forward, ArrowUp: BUTTON.forward,
  KeyS: BUTTON.back, ArrowDown: BUTTON.back,
  KeyA: BUTTON.left, ArrowLeft: BUTTON.left,
  KeyD: BUTTON.right, ArrowRight: BUTTON.right,
  Space: BUTTON.jump,
  // Not Ctrl: Ctrl+W would close the tab mid-dive.
  KeyE: BUTTON.use,
  KeyF: BUTTON.lamp,
  KeyC: BUTTON.crouch, ShiftLeft: BUTTON.crouch, ShiftRight: BUTTON.crouch,
};
/** Gestures, in the order of SIGNS. */
const SIGN_KEYS = ['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5'];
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
      if (this.captured && !e.repeat && SIGN_KEYS.includes(e.code)) this.sign = SIGN_KEYS.indexOf(e.code) + 1;
      if (!this.captured || !(e.code in KEYS)) return;
      e.preventDefault();
      this.held.add(e.code);
      this.tapped |= KEYS[e.code]!;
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

  take(): number {
    let buttons = this.tapped | (this.sign << SIGN_SHIFT);
    this.tapped = this.sign = 0;
    for (const code of this.held) buttons |= KEYS[code]!;
    return buttons;
  }
}
