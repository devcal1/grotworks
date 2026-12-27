/** What the people of Grand Pompington, who have brought folding chairs, think of each bomb. Worked out alike in every browser. */
import { bangsOf, type Down, type Drop, KINDS, landing } from '../sim/bombs.ts';
import { CITY, LANDMARKS, wet } from '../sim/city.ts';

/** How many hills they sit on, each of which holds up a number of its own. */
export const JUDGES = 5;
/** Seconds after the last of the bangs until the cards go up, and that they stay up for. */
export const THINKS = 1.6;
export const HOLDS = 11;

export interface Score { /** When the cards go up. */ at: number; /** 0 to 10, from each hill. */ marks: number[] }

/** Which of `downs` one drop brought down. */
const felled = (d: Drop, downs: readonly Down[]) => {
  const bangs = bangsOf(d);
  return downs.filter((o) => bangs.some((b) => Math.abs(b.at - o.at) < 0.1));
};

export function scoreOf(d: Drop, downs: readonly Down[]): Score {
  const bangs = bangsOf(d);
  const hits = felled(d, downs);
  const lands = landing(d);
  const at = (bangs.at(-1)?.at ?? d.at + lands.after) + THINKS;
  const best = (() => {
    if (d.dud) return 0;
    if (hits.length) return Math.min(10, 8 + hits.length + (hits.some((h) => LANDMARKS[h.mark]!.tough) ? 1 : 0));
    // Nobody pays to see a field, but a splash is something.
    const inside = bangs.filter((b) => Math.hypot(b.x, b.z) < CITY.wall);
    if (!inside.length) return 1;
    if (inside.every((b) => wet(b.x, b.z))) return 3;
    const near = Math.min(...inside.flatMap((b) => LANDMARKS.map((m) => Math.hypot(b.x - m.x, b.z - m.z) - m.size)));
    // Something for style.
    return (near < 120 ? 6 : near < 260 ? 5 : 4) + (KINDS[d.kind] === 'plain' ? 0 : 1);
  })();
  const marks = Array.from({ length: JUDGES }, (_, i) => {
    const s = Math.sin(d.seed * 733.1 + i * 41.7) * 43758.5453;
    const luck = s - Math.floor(s);
    return Math.max(0, Math.min(10, best + (d.dud ? 0 : luck < 0.28 ? -1 : luck > 0.76 ? 1 : 0)));
  });
  return { at, marks };
}
/** The last one whose cards have gone up, if they are still up. */
export function shown(drops: readonly Drop[], downs: readonly Down[], clock: number): Score | null {
  let last: Score | null = null;
  // Only the last few can matter, as none stays up for long.
  for (const d of drops.slice(-6)) {
    const s = scoreOf(d, downs);
    if (s.at <= clock && clock < s.at + HOLDS + 2 && (!last || s.at > last.at)) last = s;
  }
  return last;
}
/** All the hills together, 0 to 10. */
export const verdict = ({ marks }: Score): number => marks.reduce((a, b) => a + b, 0) / marks.length;
