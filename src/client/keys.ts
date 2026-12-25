import { BUTTON } from '../sim/movement.ts';

/** Which key does what. The player can change any of them, so nothing else in the game names a key without asking here. */

interface Deed {
  /** As the settings page says it. */
  does: string;
  button: number;
  usual: string;
  /** These do it too, unless they have been given something else to do. */
  also?: string[];
}
const DEEDS = {
  forward: { does: 'Forward', button: BUTTON.forward, usual: 'KeyW', also: ['ArrowUp'] },
  back: { does: 'Back', button: BUTTON.back, usual: 'KeyS', also: ['ArrowDown'] },
  left: { does: 'Left', button: BUTTON.left, usual: 'KeyA', also: ['ArrowLeft'] },
  right: { does: 'Right', button: BUTTON.right, usual: 'KeyD', also: ['ArrowRight'] },
  jump: { does: 'Jump, or swim up', button: BUTTON.jump, usual: 'Space' },
  crouch: { does: 'Crouch, or swim down', button: BUTTON.crouch, usual: 'KeyC', also: ['ShiftLeft', 'ShiftRight'] },
  use: { does: 'Pick up, use, work', button: BUTTON.use, usual: 'KeyE' },
  lamp: { does: 'Lantern', button: BUTTON.lamp, usual: 'KeyF' },
  wave: { does: 'Wave', button: 0, usual: 'Digit1' },
  point: { does: 'Point', button: 0, usual: 'Digit2' },
  cheer: { does: 'Cheer', button: 0, usual: 'Digit3' },
  hush: { does: 'Hush', button: 0, usual: 'Digit4' },
  taunt: { does: 'Taunt', button: 0, usual: 'Digit5' },
  music: { does: 'Music on or off', button: 0, usual: 'KeyM' },
} satisfies Record<string, Deed>;
export type Action = keyof typeof DEEDS;
export const ACTIONS = Object.keys(DEEDS) as Action[];
export const deed = (action: Action): Deed => DEEDS[action];
/** Gestures, in the order of SIGNS. */
const GESTURES: Action[] = ['wave', 'point', 'cheer', 'hush', 'taunt'];

/** Not Ctrl, as Ctrl+W would close the tab mid-dive, nor anything the browser keeps for itself. */
const ALLOWED = /^(Key[A-Z]|Digit\d|Numpad\w+|Arrow\w+|Shift(Left|Right)|Space|Enter|Backspace|Backquote|Minus|Equal|Bracket(Left|Right)|Backslash|Semicolon|Quote|Comma|Period|Slash|Intl\w+|Insert|Delete|Home|End|Page(Up|Down))$/;
const NAMED: Record<string, string> = {
  ArrowUp: 'Up', ArrowDown: 'Down', ArrowLeft: 'Left', ArrowRight: 'Right', ShiftLeft: 'Shift', ShiftRight: 'Shift', PageUp: 'PgUp', PageDown: 'PgDn',
  Backquote: '`', Minus: '-', Equal: '=', BracketLeft: '[', BracketRight: ']', Backslash: '\\', Semicolon: ';', Quote: "'", Comma: ',', Period: '.', Slash: '/', IntlBackslash: '\\',
};
/** The keys as the game's own words have them, before any are changed. */
const WRITTEN: Record<string, Action> = { W: 'forward', S: 'back', A: 'left', D: 'right', Space: 'jump', C: 'crouch', E: 'use', F: 'lamp', M: 'music' };

export class Keys {
  private bound = {} as Record<Action, string>;
  private doing = new Map<string, Action>();
  /** What is printed on the keys of this keyboard, where the browser says. */
  private printed: ReadonlyMap<string, string> = new Map();
  private readonly told: (() => void)[] = [];

  constructor(kept: unknown = null) {
    const had = (kept && typeof kept === 'object' ? kept : {}) as Partial<Record<Action, unknown>>;
    for (const a of ACTIONS) this.bound[a] = DEEDS[a].usual;
    for (const a of ACTIONS) {
      const code = had[a];
      if (typeof code === 'string') this.assign(a, code);
    }
    this.sort();
  }

  /** Call this whenever a key changes, or its name. */
  onChange(tell: () => void): void {
    this.told.push(tell);
  }

  /** What a key does. */
  action(code: string): Action | undefined {
    return this.doing.get(code);
  }

  button(code: string): number {
    const action = this.doing.get(code);
    return action ? DEEDS[action].button : 0;
  }

  /** Which gesture a key makes, from 1, or 0. */
  sign(code: string): number {
    const action = this.doing.get(code);
    return action ? GESTURES.indexOf(action) + 1 : 0;
  }

  /** Give a key something to do. Whatever did it before swaps with it. False if that key cannot be had. */
  bind(action: Action, code: string): boolean {
    if (!this.assign(action, code)) return false;
    this.changed();
    return true;
  }

  reset(): void {
    for (const a of ACTIONS) this.bound[a] = DEEDS[a].usual;
    this.changed();
  }

  /** Only what is not as usual, for keeping. */
  get kept(): Partial<Record<Action, string>> {
    return Object.fromEntries(ACTIONS.filter((a) => this.bound[a] !== DEEDS[a].usual).map((a) => [a, this.bound[a]]));
  }

  /** What to call the key for something. */
  name(action: Action): string {
    return this.label(this.bound[action]);
  }

  /** Every key that does something, as "C or Shift". */
  names(action: Action): string {
    return [...new Set([...this.doing].filter(([, a]) => a === action).map(([code]) => this.label(code)))].join(' or ');
  }

  /** Learn what is printed on the keys, which differs from country to country. */
  print(printed: ReadonlyMap<string, string>): void {
    this.printed = printed;
    this.changed();
  }

  /** One of the game's own names for keys, such as "E" or "A D", as this player has them. */
  cap(written: string): string {
    return written.split(' ').map((w) => (Object.hasOwn(WRITTEN, w) ? this.name(WRITTEN[w]!) : w)).join(' ');
  }

  /** Words that may mention E or F. The other letters are only ever named as keys on their own. */
  say(words: string): string {
    return words.replace(/\b[EF]\b/g, (w) => this.cap(w));
  }

  /** The same for a line of HTML with its keys marked. */
  mark(html: string): string {
    return html.replace(/<kbd>([^<]*)<\/kbd>/g, (_, w: string) => `<kbd>${this.cap(w).replace(/[&<>]/g, (c) => `&#${c.charCodeAt(0)};`)}</kbd>`);
  }

  private assign(action: Action, code: string): boolean {
    if (!ALLOWED.test(code)) return false;
    const other = ACTIONS.find((a) => a !== action && this.bound[a] === code);
    if (other) this.bound[other] = this.bound[action];
    this.bound[action] = code;
    return true;
  }

  private changed(): void {
    this.sort();
    for (const tell of this.told) tell();
  }

  private sort(): void {
    this.doing = new Map(ACTIONS.map((a) => [this.bound[a], a]));
    for (const a of ACTIONS) for (const code of deed(a).also ?? []) if (!this.doing.has(code)) this.doing.set(code, a);
  }

  private label(code: string): string {
    // Some keyboards want Shift for the numbers, but the number is still what is looked for.
    if (code.startsWith('Digit')) return code.slice(5);
    const printed = this.printed.get(code)?.trim();
    if (printed) return printed.toUpperCase();
    if (code.startsWith('Key')) return code.slice(3);
    if (code.startsWith('Numpad')) return `Num ${code.slice(6)}`;
    return NAMED[code] ?? code;
  }
}

const KEPT_AS = 'grotworks:keys';
function read(): unknown {
  try {
    return JSON.parse(localStorage.getItem(KEPT_AS) ?? 'null');
  } catch {
    return null; // Storage is blocked, or it was not written by this game.
  }
}

/** This player's keys. */
export const keys = new Keys(typeof localStorage === 'undefined' ? null : read());

/** Keep changes for next time, and put the right names on every key drawn on the page. */
export function startKeys(): void {
  const caps = [...document.querySelectorAll<HTMLElement>('kbd')].map((at) => ({ at, written: at.textContent! }));
  const write = () => {
    for (const { at, written } of caps) at.textContent = keys.cap(written);
    for (const at of document.querySelectorAll<HTMLElement>('[data-keys]')) {
      const names = at.dataset.keys!.split(' ').map((a) => keys.names(a as Action).split(' or '));
      // Four keys side by side are known by their letters run together.
      at.textContent = names.length > 1 ? names.map(([first]) => first!).join(names.every(([n]) => /^[A-Z]$/.test(n!)) ? '' : ' ') : names[0]!.join(' or ');
    }
  };
  write();
  keys.onChange(write);
  keys.onChange(() => {
    try {
      localStorage.setItem(KEPT_AS, JSON.stringify(keys.kept));
    } catch { /* As above; it is only forgotten. */ }
  });
  const board = (navigator as { keyboard?: { getLayoutMap?(): Promise<ReadonlyMap<string, string>> } }).keyboard;
  board?.getLayoutMap?.().then((printed) => keys.print(printed), () => { /* They keep their usual names. */ });
}

/** The page of the menu where keys are changed: a button for each, which takes the next key pressed. */
export class KeysPage {
  private waiting: Action | null = null;
  private readonly buttons = new Map<Action, HTMLButtonElement>();
  private readonly hint = document.getElementById('keys-hint')!;

  constructor() {
    const list = document.getElementById('keys-list')!;
    for (const action of ACTIONS) {
      const row = document.createElement('label');
      const button = document.createElement('button');
      button.type = 'button';
      button.onclick = () => this.wait(this.waiting === action ? null : action);
      button.onblur = () => { if (this.waiting === action) this.wait(null); };
      row.append(`${DEEDS[action].does} `, button);
      list.append(row);
      this.buttons.set(action, button);
    }
    document.getElementById('keys-reset')!.onclick = () => {
      keys.reset();
      this.wait(null);
    };
    addEventListener('keydown', (e) => this.press(e), true);
    keys.onChange(() => this.draw());
    this.draw();
  }

  private press(e: KeyboardEvent): void {
    const { waiting } = this;
    if (!waiting) return;
    e.preventDefault();
    e.stopPropagation();
    if (e.repeat) return;
    // Letting go of Space or Enter would press the button again.
    addEventListener('keyup', (up) => up.preventDefault(), { capture: true, once: true });
    if (e.code === 'Escape') return this.wait(null);
    const swapped = keys.action(e.code);
    if (!keys.bind(waiting, e.code)) return this.wait(waiting, 'The game cannot use that key. Try another.');
    this.wait(null, swapped && swapped !== waiting ? `${DEEDS[swapped].does} is now ${keys.name(swapped)}.` : '');
  }

  private wait(action: Action | null, hint?: string): void {
    this.waiting = action;
    this.hint.textContent = hint ?? (action ? 'Press the key you want, or Esc to leave it.' : '');
    this.draw();
  }

  private draw(): void {
    for (const [action, button] of this.buttons) {
      const now = this.waiting === action;
      button.textContent = now ? '…' : keys.name(action);
      button.classList.toggle('waiting', now);
    }
  }
}
