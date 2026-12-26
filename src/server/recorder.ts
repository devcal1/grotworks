/**
 * Writes down what happens in one crew's dives, so that a problem can be traced afterwards. One JSON
 * object to a line: `at` is seconds since the crew began. Read it with `npm run review`.
 * Holds no names or addresses, only which goblin did what.
 */
import { createWriteStream, mkdirSync, type WriteStream } from 'node:fs';
import { join } from 'node:path';
import { STEP } from '../sim/movement.ts';
import { TRADES } from '../sim/trades.ts';
import { PARTS } from '../sim/parts.ts';
import { CIRCUITS } from '../sim/power.ts';
import { roomAt } from '../sim/water.ts';
import type { World } from '../sim/world.ts';

/** Where everyone and everything was, once a second. */
export interface Moment {
  t: 'moment'; at: number; phase: string;
  /** x, y, z, heading. */
  sub: number[];
  noise: number; strain: number; water: number; air: number; leaks: number; tension: number;
  hunter: { mood: string; act: string; interest: number; away: number } | null;
  /** Goblins by look. `room` is as in Loss: -1 in a doorway or ashore, -2 outside. `keys` are BUTTON bits, as the server got them. */
  crew: { look: number; x: number; y: number; z: number; room: number; post: number; task: string | null; breath: number; dead: boolean; awake: boolean; yaw: number; keys: number; down: boolean }[];
}
export interface Event { t: 'event'; at: number; what: string; [detail: string]: unknown }
export type Entry = Moment | Event;

const round = (n: number) => Math.round(n * 100) / 100;

export class Recorder {
  readonly file: string;
  private readonly out: WriteStream;
  /** What was so when last looked at. */
  private was: ReturnType<typeof glance> | undefined;
  private broken = false;

  constructor(folder: string, code: string, when = new Date()) {
    mkdirSync(folder, { recursive: true });
    this.file = join(folder, `${when.toISOString().slice(0, 19).replaceAll(':', '-')}-${code}.jsonl`);
    this.out = createWriteStream(this.file, { flags: 'a' });
    // A full disk must not end anyone's dive.
    this.out.on('error', (e) => {
      if (!this.broken) console.error(`Recording stopped: ${e.message}`);
      this.broken = true;
    });
  }

  private write(entry: Entry): void {
    if (!this.broken) this.out.write(`${JSON.stringify(entry)}\n`);
  }

  /** Look at the world after each step, and note whatever is new. */
  step(world: World): void {
    const at = round(world.tick * STEP);
    const now = glance(world);
    const was = this.was ?? { ...now, phase: '', players: new Map() };
    this.was = now;
    const say = (what: string, detail: object = {}) => this.write({ t: 'event', at, what, ...detail });
    for (const [id, p] of now.players) {
      const before = was.players.get(id);
      const { look } = p;
      if (!before) say('joined', { look, ...(p.bot && { bot: true }) });
      else if (before.awake !== p.awake) say(p.awake ? 'reconnected' : 'dropped', { look });
      if (before && before.dead !== p.dead) say(p.dead ? 'died' : 'woke', { look, ...(p.dead && { cause: p.dead, room: p.room }) });
      if (before && before.out !== p.out) say(p.out ? 'went out' : 'came in', { look });
      if (before && before.adrift !== p.adrift) say(p.adrift ? 'overboard' : 'hauled in', { look });
      if (p.floored > (before?.floored ?? 0)) say('floored', { look });
      if (p.pings > (before?.pings ?? 0)) say('pinged', { look });
      if (before) for (const trade of p.trades) if (!before.trades.includes(trade)) say('learned', { look, trade });
    }
    for (const [id, p] of was.players) if (!now.players.has(id)) say('left', { look: p.look });
    if (now.dials !== was.dials) say('dials', { ...world.dials });
    if (now.phase !== was.phase || now.dive !== was.dive) say(now.phase, { dive: now.dive, job: now.job, mission: now.mission, crew: now.players.size });
    else if (now.job !== was.job || now.mission !== was.mission) say('took job', { job: now.job, mission: now.mission });
    if (now.dive === was.dive) {
      for (const id of now.leaks) if (!was.leaks.has(id)) say('leak', { id, room: world.harm.get(id)?.room, by: world.harm.get(id)?.by });
      for (const id of was.leaks) if (!now.leaks.has(id)) say('mended', { id, tonnes: round(world.harm.get(id)?.tonnes ?? 0) });
      if (now.stowed > was.stowed) say('stowed', { piece: world.voyage.is.stowed.at(-1), worth: world.voyage.worth });
      if (now.stowed < was.stowed && now.wrecked === was.wrecked) say('dumped', { pieces: was.stowed - now.stowed });
      if (now.wrecked > was.wrecked) say('broke up', { pieces: now.wrecked - was.wrecked, left: now.rack });
      if (now.fitted > was.fitted) say('fitted', { left: now.rack });
      if (now.rack.some((n, i) => !n && was.rack[i])) say('rack empty', { of: PARTS.filter((_, i) => !now.rack[i] && was.rack[i]) });
    }
    if (now.rogue && now.rogue !== was.rogue) say('great wave');
    if (now.gust && now.gust !== was.gust) say('gust');
    if (now.dive === was.dive && now.passed > was.passed) say('mark', { passed: now.passed });
    if (now.dive === was.dive && now.torn !== was.torn) say(now.torn ? 'sail split' : 'sail mended');
    if (now.dive === was.dive && now.struck > was.struck) say('struck', { by: world.racing.is.jolt.by, hard: round(world.racing.is.jolt.hard) });
    if (now.dive === was.dive && now.gnomes !== was.gnomes) say('gnomes', { doing: now.gnomes, loot: world.racing.is.gnomes?.loot });
    if (now.dive === was.dive && now.shots > was.shots) for (const s of world.racing.is.shots) if (s.id > was.shots) say('fired', { by: s.by, kind: s.kind });
    if (now.dive === was.dive && now.tow !== was.tow) say(now.tow ? 'harpooned' : 'rope gone');
    if (now.dive === was.dive) {
      for (const id of now.fires) if (!was.fires.has(id)) say('fire', { id, room: world.undersea.fires.all.find((f) => f.id === id)?.room });
      for (const id of was.fires) if (!now.fires.has(id)) say('fire out', { id });
      if (now.main !== was.main) say(now.main ? 'main shut' : 'main fell');
      for (const [i, broken] of [...now.broken].entries()) if (broken !== was.broken[i]) say(broken === '1' ? 'short' : 'rewired', { circuit: CIRCUITS[i] });
      for (const [i, on] of [...now.on].entries()) if (on !== was.on[i]) say('switched', { circuit: CIRCUITS[i], on: on === '1' });
    }
    if (now.launched > was.launched) say('sent off', { left: now.hooks });
    if (now.pulsed > was.pulsed) say('pulsed', { jars: round(world.undersea.grid.charge) });
    for (const ware of now.owned) if (!was.owned.includes(ware)) say('bought', { ware, left: now.bank });
    if (now.running !== was.running) say(now.running ? 'engine on' : 'engine off');
    if (now.octopuses !== was.octopuses) say('octopuses', { clinging: now.octopuses });
    if (now.sharks !== was.sharks) say('sharks', { near: now.sharks });
    if (now.pack !== was.pack) say('lampjaws', { mood: now.pack });
    if (now.giant !== was.giant) say('giant', { mood: now.giant });
    if (now.ticks !== was.ticks) say('ticks', { feeding: now.ticks });
    if (now.mood !== was.mood) say('hunter', { mood: now.mood });
    if (was.act === 'charge' && now.act === 'recover') say('rammed');
    if (now.loss && !was.loss) say('lost', { loss: world.loss });
    if (now.phase === 'home' && was.phase !== 'home') say('result', { result: world.voyage.is.result });
    if (world.tick % Math.round(1 / STEP) === 0) this.write(moment(world, at));
  }

  close(): void {
    this.out.end();
  }
}

/** The few things whose changes are worth a line. */
function glance(world: World) {
  const { voyage: { is }, hunter } = world;
  const sum = (what: 'fitted' | 'wrecked' | 'launched' | 'pulsed') => [...world.tally.values()].reduce((all, t) => all + t[what], 0);
  return {
    phase: is.phase as string, job: is.job, mission: is.mission as string, dive: world.dive, stowed: is.stowed.length, loss: !!world.loss, dials: world.dials,
    fires: new Set(world.undersea.fires.all.map((f) => f.id)), main: world.undersea.grid.main,
    broken: world.undersea.grid.boxes.map((b) => (b.broken ? '1' : '0')).join(''), on: world.undersea.grid.on.map((o) => (o ? '1' : '0')).join(''),
    owned: is.owned, bank: is.bank,
    rack: [...world.undersea.rack], fitted: sum('fitted'), wrecked: sum('wrecked'), launched: sum('launched'), pulsed: sum('pulsed'), hooks: [...world.undersea.lures.left],
    octopuses: world.octopuses.clinging, sharks: world.sharks.all.length, pack: world.undersea.lampjaws.is.mood as string, giant: world.undersea.watcher.is.mood as string, ticks: world.ticks.feeding,
    running: world.craft.running, rogue: world.racing.is.rogue?.id ?? 0, gust: world.racing.is.gust?.id ?? 0, passed: world.racing.is.passed, torn: world.racing.is.torn > 0, struck: world.racing.is.jolt.id, shots: world.racing.armoury.shots, tow: !!world.racing.is.tow, gnomes: (is.mission === 'race' ? world.racing.is.gnomes?.doing : '') ?? '', mood: hunter.mood, act: hunter.act, leaks: new Set(world.leaks.map((l) => l.id)),
    players: new Map([...world.players.values()].map((p) => {
      const t = world.tally.get(p.id);
      return [p.id, { look: p.look, bot: p.bot, awake: p.awake, dead: p.dead, out: p.out, adrift: p.adrift, room: p.out || p.adrift ? -2 : roomAt(world.level, p.x, p.y, p.z), floored: t?.floored ?? 0, pings: t?.pings ?? 0, trades: TRADES.filter((_, i) => p.practice[i]! >= 1).map((t) => t.key as string) }] as const;
    })),
  };
}

function moment(world: World, at: number): Moment {
  const { craft: c, hunter: h } = world;
  return {
    t: 'moment', at, phase: world.voyage.is.phase, sub: [c.x, c.y, c.z, c.heading].map(round),
    noise: round(c.noise), strain: round(c.strain), water: Math.round(world.volumes.reduce((a, b) => a + b, 0)), air: round(world.air),
    leaks: world.leaks.length, tension: round(world.director.tension),
    hunter: h.mood === 'away' ? null : { mood: h.mood, act: h.act, interest: round(h.interest), away: Math.round(Math.hypot(h.x - c.x, h.y - c.y, h.z - c.z)) },
    crew: [...world.players.values()].map((p) => ({
      look: p.look, x: round(p.x), y: round(p.y), z: round(p.z), room: p.out || p.adrift ? -2 : roomAt(world.level, p.x, p.y, p.z),
      post: p.post, task: p.task, breath: round(p.breath), dead: !!p.dead, awake: p.awake,
      yaw: round(p.yaw), keys: world.pressed.get(p.id) ?? 0, down: p.down > 0,
    })),
  };
}
