/**
 * Reads a recording made by the server, and says what happened. `npm run review` takes the newest;
 * `npm run review -- <file>` any other. `--all` also lists the small things.
 */
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import type { Entry, Event, Moment } from '../src/server/recorder.ts';
import type { MissionKind } from '../src/sim/dock.ts';
import { LEVELS } from '../src/sim/levels.ts';
import { RACES } from '../src/sim/race.ts';
import { RAIDS } from '../src/sim/raids.ts';
import { JOBS, LOOT } from '../src/sim/salvage.ts';

const FOLDER = fileURLToPath(new URL('../recordings/', import.meta.url));
const NAMES = ['green', 'teal', 'yellow', 'purple'];
const SMALL = new Set(['pinged', 'floored', 'engine on', 'engine off', 'mended', 'leak', 'fire out', 'switched', 'rewired']);

const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;
/** Recordings from before there was a ship do not say which mission it was. */
const missionOf = (e: Event) => (e.mission as MissionKind | undefined) ?? 'dive';
const place = (mission: MissionKind, room: number) => (room === -2 ? 'outside' : LEVELS[mission].rooms[room]?.name ?? 'a doorway');
const mean = (list: number[]) => (list.length ? list.reduce((a, b) => a + b, 0) / list.length : 0);
const share = (list: unknown[], of: unknown[]) => `${Math.round((list.length / Math.max(1, of.length)) * 100)}%`;

/** The longest run of moments that all pass, in seconds, and when it began. */
export function longest(moments: Moment[], test: (m: Moment) => boolean): { from: number; long: number } {
  let best = { from: 0, long: 0 };
  let from: number | null = null;
  for (const m of moments) {
    if (!test(m)) from = null;
    else if (m.at - (from ??= m.at) > best.long) best = { from, long: m.at - from };
  }
  return best;
}

function words(e: Event, mission: MissionKind): string {
  const who = typeof e.look === 'number' ? `${NAMES[e.look]} ` : '';
  if (e.what === 'died') return `${who}${e.cause}, ${place(mission, e.room as number)}`;
  if (e.what === 'leak') return `leak in ${place(mission, e.room as number)} (${e.by})`;
  if (e.what === 'mended') return `leak mended after ${e.tonnes} tonnes`;
  if (e.what === 'stowed') return `stowed the ${LOOT[mission][e.piece as number]!.name}, ${e.worth} brass aboard`;
  if (e.what === 'dumped') return `dropped ${e.pieces} pieces`;
  if (e.what === 'broke up') return `broke up ${e.pieces} of the haul for parts`;
  if (e.what === 'fitted') return `fitted a part, ${(e.left as number[]).join(', ')} left`;
  if (e.what === 'bought') return `bought ${e.ware}, ${e.left} brass left`;
  if (e.what === 'rack empty') return `no ${(e.of as string[]).join(' or ')} left`;
  if (e.what === 'hunter') return `hunter: ${e.mood}`;
  if (e.what === 'took job') return `took "${{ dive: JOBS, race: RACES, raid: RAIDS }[missionOf(e)][e.job as number]?.title}"`;
  if (e.what === 'dials') return `TUNING leaks ${e.leaks}, water ${e.water}, air ${e.air}, hunter ${e.hunter}, fire ${e.fire}`;
  if (e.what === 'fire') return `fire in ${place(mission, e.room as number)}`;
  if (e.what === 'short' || e.what === 'rewired') return `${e.what}: ${e.circuit}`;
  if (e.what === 'switched') return `switched ${e.on ? 'on' : 'off'} ${e.circuit}`;
  if (e.what === 'dive') return `CAST OFF with ${e.crew}`;
  if (e.what === 'dock') return 'at the dock';
  if (e.what === 'home') return 'HOME';
  if (e.what === 'lost') return 'LOST';
  if (e.what === 'rammed') return 'RAMMED';
  if (e.what === 'result') {
    const r = e.result as { worth: number; pay: number };
    return `banked ${r.worth} + ${r.pay} brass`;
  }
  return who + e.what;
}

export function review(entries: Entry[], all = false): string {
  const lines: string[] = [];
  // A dive runs from casting off until the crew is home, lost, or gone.
  const starts = entries.flatMap((e, i) => (e.t === 'event' && ['dive', 'dock'].includes(e.what) ? [i] : []));
  for (const [n, start] of starts.entries()) {
    const part = entries.slice(start, starts[n + 1]);
    const first = part[0] as Event;
    if (first.what === 'dock') {
      for (const e of part) if (e.t === 'event' && e.what === 'bought') lines.push(`\n${words(e, missionOf(first))}`);
      continue;
    }
    const over = part.findIndex((e) => e.t === 'event' && ['lost', 'home'].includes(e.what));
    const under = over < 0 ? part : part.slice(0, over);
    const moments = under.filter((e): e is Moment => e.t === 'moment');
    const last = moments.at(-1) ?? { at: first.at };
    lines.push(`\n${missionOf(first).toUpperCase()} ${first.dive}: ${clock(last.at - first.at)}, ${over < 0 ? 'unfinished' : (part[over] as Event).what}`);
    for (const e of part) if (e.t === 'event' && (all || !SMALL.has(e.what))) lines.push(`  ${clock(e.at - first.at).padStart(6)}  ${words(e, missionOf(first))}`);
    const count = (what: string) => under.filter((e) => e.t === 'event' && e.what === what).length;
    const calm = longest(moments, (m) => m.leaks === 0 && !m.hunter);
    lines.push(`  leaks ${count('leak')}, mended ${count('mended')}, fires ${count('fire')}, shorts ${count('short')}, main fell ${count('main fell')}, deaths ${count('died')}, rammed ${count('rammed')}, pings ${count('pinged')}, knocked over ${count('floored')}`);
    lines.push(`  noise ${mean(moments.map((m) => m.noise)).toFixed(2)} on average; most water ${Math.max(0, ...moments.map((m) => m.water))} tonnes; air left ${moments.at(-1)?.air ?? 1}`);
    lines.push(`  nothing wrong for ${share(moments.filter((m) => m.leaks === 0 && !m.hunter), moments)} of it; longest calm ${clock(calm.long)} from ${clock(calm.from - first.at)}`);
    for (const look of NAMES.keys()) {
      const mine = moments.flatMap((m) => m.crew.filter((c) => c.look === look));
      if (!mine.length) continue;
      // Still, with empty hands, is as near to bored as a recording can tell.
      const still = mine.filter((c, i) => i && !c.dead && !c.task && Math.hypot(c.x - mine[i - 1]!.x, c.y - mine[i - 1]!.y, c.z - mine[i - 1]!.z) < 0.3);
      lines.push(`  ${NAMES[look]!.padEnd(6)} helm ${share(mine.filter((c) => c.post === 0), mine)}, sonar ${share(mine.filter((c) => c.post === 1), mine)}, hammering ${share(mine.filter((c) => c.task === 'hammer'), mine)}, outside ${share(mine.filter((c) => c.room === -2), mine)}, dead ${share(mine.filter((c) => c.dead), mine)}, standing about ${share(still, mine)}`);
    }
  }
  return lines.join('\n') || 'No dives in it.';
}

/** Lines cut short by a crash are skipped. */
export const read = (text: string): Entry[] => text.split('\n').flatMap((line) => {
  try {
    return [JSON.parse(line) as Entry];
  } catch {
    return [];
  }
});

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const newest = () => {
    try {
      return FOLDER + readdirSync(FOLDER).filter((f) => f.endsWith('.jsonl')).sort().at(-1);
    } catch {
      return '';
    }
  };
  const file = args.find((a) => !a.startsWith('--')) ?? newest();
  if (!file || file.endsWith('undefined')) console.log('Nothing has been recorded yet.');
  else console.log(`${file}\n${review(read(readFileSync(file, 'utf8')), args.includes('--all'))}`);
}
