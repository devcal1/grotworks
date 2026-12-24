/** What each player likes, kept in the browser for next time. */
export interface Likes {
  /** Loudness, 0 to 100. */
  music: number;
  sounds: number;
  /** Speed of looking round, as a share of the usual, in hundredths. */
  mouse: number;
}

const USUAL: Likes = { music: 70, sounds: 100, mouse: 100 };
const LIMITS: Record<keyof Likes, [number, number]> = { music: [0, 100], sounds: [0, 100], mouse: [20, 300] };
const KEYS = Object.keys(USUAL) as (keyof Likes)[];

const box = (key: keyof Likes) => document.querySelector<HTMLInputElement>(`#settings input[name="${key}"]`)!;

/** The settings page of the menu: a slider for each thing, applied as it moves. */
export class Settings {
  private readonly likes: Likes = { ...USUAL };
  private readonly apply: (likes: Likes) => void;
  /** What the music goes back to when it is switched on again. */
  private unmuted = USUAL.music;

  constructor(apply: (likes: Likes) => void) {
    this.apply = apply;
    for (const key of KEYS) {
      let kept: string | null = null;
      try {
        kept = localStorage.getItem(`grotworks:${key}`);
      } catch { /* Storage is blocked; everything starts as usual. */ }
      const [least, most] = LIMITS[key];
      const value = Number(kept ?? USUAL[key]);
      this.set(key, value >= least && value <= most ? value : USUAL[key], false);
      box(key).oninput = () => this.set(key, Number(box(key).value));
    }
    document.getElementById('settings-reset')!.onclick = () => KEYS.forEach((key) => this.set(key, USUAL[key]));
  }

  private set(key: keyof Likes, value: number, keep = true): void {
    if (key === 'music' && value > 0) this.unmuted = value;
    this.likes[key] = value;
    const input = box(key);
    input.value = String(value);
    input.parentElement!.querySelector('output')!.textContent = value ? `${value}%` : 'off';
    this.apply(this.likes);
    try {
      if (keep) localStorage.setItem(`grotworks:${key}`, String(value));
    } catch { /* As above; it is only forgotten. */ }
  }

  /** The M key. */
  toggleMusic(): void {
    this.set('music', this.likes.music > 0 ? 0 : this.unmuted);
  }
}
