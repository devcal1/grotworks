import { cleanPractice, type Practice, TRADES, unpractised } from '../sim/trades.ts';
import type { Player } from '../sim/world.ts';
import { called } from './names.ts';

const KEPT = 'grotworks:trades';
const STAYS = { ours: 14_000, theirs: 5000 };
/** Milliseconds between writing it down, unless something has been learned. */
const OFTEN = 5000;

/** What this browser's goblin has learned, kept for the next crew it joins, and the news when anybody learns something. */
export class Learned {
  practice: Practice = read();
  private kept = this.practice.join();
  private keptAt = 0;
  private readonly was = new Map<number, Practice>();
  private news: { words: string; until: number; ours: boolean } | null = null;

  /** `me` is null while it is not known what our goblin can do. */
  update(me: Player | null, others: Player[], now: number): void {
    const learned = (p: Player) => {
      const was = this.was.get(p.id);
      this.was.set(p.id, p.practice);
      // What it could do when it was first seen is not news.
      return was ? TRADES.filter((_, i) => p.practice[i]! >= 1 && was[i]! < 1) : [];
    };
    for (const p of others) {
      const [trade] = learned(p);
      if (trade && !this.news?.ours) this.news = { words: `${called(p)} has learned a trade: ${trade.title}.`, until: now + STAYS.theirs, ours: false };
    }
    const [mine] = me ? learned(me) : [];
    if (mine) this.news = { words: `You have learned a trade: ${mine.title}. ${mine.how}`, until: now + STAYS.ours, ours: true };
    if (this.news && now > this.news.until) this.news = null;
    if (!me) return;
    this.practice = this.practice.map((n, i) => Math.max(n, me.practice[i]!));
    if (!mine && now - this.keptAt < OFTEN) return;
    this.keptAt = now;
    const text = this.practice.join();
    if (text === this.kept) return;
    this.kept = text;
    try {
      localStorage.setItem(KEPT, JSON.stringify(this.practice));
    } catch { /* Storage is blocked; it is learned only for as long as the crew lasts. */ }
  }

  /** Those met in one crew are not those of the next. */
  forget(): void {
    this.was.clear();
    this.news = null;
  }

  say(): string {
    return this.news?.words ?? '';
  }
}

/** A line for the way home: the trade this goblin is nearest to learning, or what it has. */
export function prospects(practice: Practice): string {
  const nearest = TRADES.map((t, i) => ({ t, n: practice[i]! })).filter(({ n }) => n < 1 && n >= 0.1).sort((a, b) => b.n - a.n)[0];
  if (!nearest) return '';
  const { t, n } = nearest;
  return ` You are ${n > 0.85 ? 'very nearly' : n > 0.6 ? 'most of the way to being' : n > 0.35 ? 'about half way to being' : 'on the way to being'} our ${t.title}, by ${t.by}.`;
}

function read(): Practice {
  try {
    return cleanPractice(JSON.parse(localStorage.getItem(KEPT) ?? 'null')) ?? unpractised();
  } catch {
    return unpractised();
  }
}
