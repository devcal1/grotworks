import { BUTTON } from '../sim/movement.ts';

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
const RADIANS_PER_PIXEL = 0.0022;

/** Keyboard and mouse, live only while the mouse is captured. */
export class Controls {
  yaw = 0;
  pitch = 0;
  private readonly held = new Set<string>();
  /** Pressed since the last step, so a quick tap between steps still counts. */
  private tapped = 0;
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
      this.yaw -= e.movementX * RADIANS_PER_PIXEL;
      this.pitch = Math.max(-1.5, Math.min(1.5, this.pitch - e.movementY * RADIANS_PER_PIXEL));
    });
    addEventListener('keydown', (e) => {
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
    let buttons = this.tapped;
    this.tapped = 0;
    for (const code of this.held) buttons |= KEYS[code]!;
    return buttons;
  }
}
