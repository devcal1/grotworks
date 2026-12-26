import { type Input } from '../sim/movement.ts';
import type { Patch } from '../sim/damage.ts';
import { cleanPractice, type Practice } from '../sim/trades.ts';
import { cleanGuise, type Guise } from '../sim/guise.ts';
import { DIAL_RANGE, type Dials, type Player, type Sub } from '../sim/world.ts';

/** Raised whenever messages change, so an old tab is told to refresh. */
export const PROTOCOL = 31;
export const SOCKET_PATH = '/ws';

export interface Hello {
  t: 'hello';
  v: number;
  /** Absent to start a new crew. */
  crew?: string;
  /** Proves which goblin was ours. */
  token?: string;
  /**
   * `tab`: this very tab held the goblin, so take it back even if the old connection has not
   * been noticed as dead. `browser`: only take it if its player is away.
   */
  claim?: 'tab' | 'browser';
  /** What the player calls itself. May be empty. */
  name?: string;
  /** What it chose to look like, if it ever has. */
  guise?: Guise;
  /** What its browser remembers it has learned. Taken on trust: it is a game among friends. */
  practice?: Practice;
}

/** A change of name while aboard. */
export interface NameMessage {
  t: 'name';
  name: string;
}

/** A change of looks. */
export interface GuiseMessage {
  t: 'guise';
  guise: Guise;
}

export interface InputMessage {
  t: 'input';
  inputs: Input[];
}

/** Whoever holds the key printed when the server started may change how hard the game is, mid-dive. */
export interface TuneMessage {
  t: 'tune';
  key: string;
  dials: Dials;
}

/** Anyone in a crew may have a bot join it, or send one away. */
export interface BotMessage {
  t: 'bot';
  /** The one to send away. Absent to add one. */
  dismiss?: number;
}

export type ClientMessage = Hello | BotMessage | InputMessage | TuneMessage | NameMessage | GuiseMessage;

export type Refusal = 'no-crew' | 'full' | 'replaced' | 'version' | 'busy' | 'guesses';

export type ServerMessage =
  | { t: 'welcome'; id: number; token: string; crew: string }
  | { t: 'refused'; why: Refusal }
  /** `patches` comes only when it has changed since this player was last told. */
  | { t: 'snapshot'; tick: number; players: Player[]; sub: PackedSub; patches?: Patch[] };

/** Loose things travel as bare numbers. See loose.ts. */
export type PackedSub = Omit<Sub, 'loose'> & { loose: number[] };

/** No vowels, so no accidental words; no characters that are misheard or misread. */
const CODE_LETTERS = 'BCDFGHJKLMNPQRTVWXZ';
export const CODE_LENGTH = 5;

export function makeCode(random: () => number = Math.random): string {
  let code = '';
  for (let i = 0; i < CODE_LENGTH; i++) code += CODE_LETTERS[Math.floor(random() * CODE_LETTERS.length)];
  return code;
}

export function cleanCode(text: string): string {
  return text.toUpperCase().replace(/[^A-Z]/g, '').slice(0, CODE_LENGTH);
}

export const isCode = (code: string) =>
  code.length === CODE_LENGTH && [...code].every((c) => CODE_LETTERS.includes(c));

export const NAME_LENGTH = 16;
/** A name fit to show others: one line, nothing invisible or piled up, and not too long. */
export const cleanName = (text: string): string =>
  [...text.slice(0, 200).normalize('NFKC').replace(/\s+/gu, ' ').replace(/\p{C}/gu, '').replace(/(\p{M}{2})\p{M}+/gu, '$1').trim()].slice(0, NAME_LENGTH).join('').trim();

/** Parse a message from a browser. Anything malformed returns null; nothing here is trusted. */
export function readClientMessage(text: string): ClientMessage | null {
  let m: any;
  try {
    m = JSON.parse(text);
  } catch {
    return null;
  }
  if (typeof m !== 'object' || m === null) return null;
  if (m.t === 'hello') {
    if (typeof m.v !== 'number') return null;
    return {
      t: 'hello',
      v: m.v,
      crew: typeof m.crew === 'string' ? cleanCode(m.crew) : undefined,
      token: typeof m.token === 'string' ? m.token.slice(0, 64) : undefined,
      claim: m.claim === 'tab' ? 'tab' : 'browser',
      name: typeof m.name === 'string' ? cleanName(m.name) : undefined,
      guise: cleanGuise(m.guise),
      practice: cleanPractice(m.practice),
    };
  }
  if (m.t === 'name') return typeof m.name === 'string' ? { t: 'name', name: cleanName(m.name) } : null;
  if (m.t === 'guise') {
    const guise = cleanGuise(m.guise);
    return guise ? { t: 'guise', guise } : null;
  }
  if (m.t === 'bot') {
    if (m.dismiss === undefined) return { t: 'bot' };
    return Number.isSafeInteger(m.dismiss) ? { t: 'bot', dismiss: m.dismiss } : null;
  }
  if (m.t === 'input' && Array.isArray(m.inputs) && m.inputs.length <= 10) {
    const inputs: Input[] = [];
    for (const i of m.inputs) {
      if (!Number.isSafeInteger(i?.seq) || !Number.isInteger(i.buttons)) return null;
      if (!Number.isFinite(i.yaw) || !Number.isFinite(i.pitch)) return null;
      inputs.push({
        seq: i.seq,
        buttons: i.buttons & 4095,
        yaw: i.yaw % (Math.PI * 2),
        pitch: Math.max(-1.55, Math.min(1.55, i.pitch)),
      });
    }
    return { t: 'input', inputs };
  }
  if (m.t === 'tune' && typeof m.key === 'string' && typeof m.dials === 'object' && m.dials) {
    const dials = {} as Dials;
    for (const [k, [least, most]] of Object.entries(DIAL_RANGE) as [keyof Dials, [number, number]][]) {
      if (!Number.isFinite(m.dials[k])) return null;
      dials[k] = Math.max(least, Math.min(most, m.dials[k]));
    }
    return { t: 'tune', key: m.key, dials };
  }
  return null;
}
