import { CLASSIC, type Guise } from '../sim/guise.ts';
import { unpackLoose } from '../sim/loose.ts';
import { type Practice, unpractised } from '../sim/trades.ts';
import { type ClientMessage, type Hello, PROTOCOL, type Refusal, type ServerMessage, SOCKET_PATH } from '../net/protocol.ts';
import type { Patch } from '../sim/damage.ts';
import { ahead, deepAt, type Waters } from '../sim/diving.ts';
import { vesselOf } from '../sim/levels.ts';
import { type Body, type Input, STEP, stepBody, type Surroundings } from '../sim/movement.ts';
import { AIR } from '../sim/raid.ts';
import { shallows } from '../sim/shallows.ts';
import { surroundings } from '../sim/water.ts';
import type { Dials, Player, Sub } from '../sim/world.ts';
import { TUNING } from '../tuning.ts';

/**
 * One browser's side of the game: the connection, prediction of our own goblin, and smoothing
 * of everyone else's. Uses no DOM or rendering, so tests drive exactly the code players run.
 */

export type Status = 'idle' | 'connecting' | 'playing' | 'reconnecting' | 'refused';

export interface TokenStore {
  load(crew: string): Pick<Hello, 'token' | 'claim'>;
  save(crew: string, token: string): void;
}

export interface SessionOptions {
  /** Such as ws://localhost:5173 */
  url: string;
  tokens?: TokenStore;
  /** Pretend network: one-way delay, and up to this much more at random. Milliseconds. */
  lag?: number;
  jitter?: number;
  onStatus?(status: Status, why?: Refusal): void;
}

interface Snapshot { tick: number; players: Player[]; sub: Sub }

const STEP_MS = 1000 / TUNING.net.stepsPerSecond;
/** The longest wait between snapshots when none are late. */
const SNAPSHOT_GAP_MS = Math.ceil(TUNING.net.stepsPerSecond / TUNING.net.snapshotsPerSecond) * STEP_MS;
const SILENCE_MS = 6000;
const TIMING_SAMPLES = 40;

export class Session {
  status: Status = 'idle';
  crew = '';
  id = 0;

  /** What our goblin has learned, to tell a crew that has not met it. */
  practice: Practice | undefined;

  private readonly options: SessionOptions;
  private socket: WebSocket | null = null;
  private token = '';
  private retries = 0;
  private retryTimer: ReturnType<typeof setTimeout> | undefined;
  private lastHeard = 0;

  private seq = 0;
  private pending: Input[] = [];
  /** Which of the crew's looks is ours. */
  private look = 0;
  private body: Body | null = null;
  private before: Body | null = null;
  /** What is left of past prediction errors, faded out so corrections never jerk the view. */
  private slip = { x: 0, y: 0, z: 0 };
  /** The same for where the sub is reckoned to be, which matters only from outside it. */
  private stray = { x: 0, y: 0, z: 0, heading: 0 };
  /** Largest correction so far, in metres. Should stay near zero until something shoves us. */
  worstCorrection = 0;

  /** Every mended leak so far. Replaced, never changed, when there are more. */
  patches: Patch[] = [];
  /** What our own goblin is up to beyond moving, by the server's latest word. */
  private own: Omit<Player, keyof Body | 'id' | 'look' | 'seq'> = { name: '', guise: CLASSIC[0]!, bot: false, task: null, at: null, work: 0, awake: true, breath: 1, dead: null, back: 0, lamp: false, armed: false, jab: 0, sign: 0, signing: 0, practice: unpractised() };
  /** The latest state of the sub, for predicting our own movement in it. */
  private around: Surroundings | null = null;

  private snapshots: Snapshot[] = [];
  private timing: number[] = [];
  /** Add to a server step's time to get when we should be showing it. */
  private playback: number | null = null;
  private lastView = 0;

  constructor(options: SessionOptions) {
    this.options = options;
  }

  /** Join a crew by code, or start one if no code is given. */
  join(crew?: string): void {
    this.leave();
    this.crew = crew ?? '';
    this.token = '';
    this.connect('connecting');
  }

  leave(): void {
    clearTimeout(this.retryTimer);
    const old = this.socket;
    this.socket = null;
    old?.close();
    this.retries = 0;
    this.setStatus('idle');
  }

  /** Cut the connection as if the network had failed. For tests. */
  breakConnection(): void {
    this.socket?.close();
  }

  private setStatus(status: Status, why?: Refusal): void {
    if (status === this.status && !why) return;
    this.status = status;
    this.options.onStatus?.(status, why);
  }

  private connect(status: Status): void {
    this.setStatus(status);
    const socket = new WebSocket(this.options.url + SOCKET_PATH);
    this.socket = socket;
    this.lastHeard = performance.now();
    this.reset();

    socket.onopen = () => {
      const proof = this.token
        ? { token: this.token, claim: 'tab' as const }
        : this.crew ? this.options.tokens?.load(this.crew) : undefined;
      this.send({ t: 'hello', v: PROTOCOL, crew: this.crew || undefined, name: this.name, guise: this.guise ?? undefined, practice: this.practice, ...proof });
    };
    const receive = this.delayed((text: string) => {
      if (socket === this.socket) this.receive(JSON.parse(text));
    });
    socket.onmessage = (event) => receive(String(event.data));
    socket.onclose = () => {
      if (socket !== this.socket || this.status === 'refused') return;
      this.socket = null;
      this.setStatus(this.token ? 'reconnecting' : 'connecting');
      const wait = Math.min(250 * 2 ** this.retries++, 4000);
      this.retryTimer = setTimeout(() => this.connect(this.status), wait);
    };
  }

  private reset(): void {
    this.seq = 0;
    this.pending = [];
    this.body = this.before = null;
    this.slip = { x: 0, y: 0, z: 0 };
    this.snapshots = [];
    this.patches = [];
    this.around = null;
    this.timing = [];
    this.playback = null;
    const { socket } = this;
    this.transmit = this.delayed((text: string) => {
      if (socket?.readyState === WebSocket.OPEN) socket.send(text);
    });
  }

  private transmit: (text: string) => void = () => {};

  /** What this player wants to be called, on every crew it joins. */
  name = '';
  rename(name: string): void {
    if (name === this.name) return;
    this.name = name;
    if (this.status === 'playing') this.send({ t: 'name', name });
  }

  /** What this player chose to look like, if it has. The server may find it another skin. */
  guise: Guise | null = null;
  dress(guise: Guise): void {
    this.guise = guise;
    if (this.status === 'playing') this.send({ t: 'guise', guise });
  }

  /** Have a bot join the crew, or send one away. */
  bot(dismiss?: number): void {
    this.send({ t: 'bot', dismiss });
  }

  /** Everyone in the crew, by the latest word. */
  get everyone(): Player[] {
    return this.snapshots.at(-1)?.players ?? [];
  }

  /** Change how hard the game is. The server ignores it without the right key. */
  tune(key: string, dials: Dials): void {
    this.send({ t: 'tune', key, dials });
  }

  private send(message: ClientMessage): void {
    this.transmit(JSON.stringify(message));
  }

  /** Wrap a function so calls arrive late but in order, as they would over a slow connection. */
  private delayed(deliver: (text: string) => void): (text: string) => void {
    const { lag = 0, jitter = 0 } = this.options;
    if (!lag && !jitter) return deliver;
    let earliest = 0;
    // Timers due in the same millisecond can fire in either order, so each just takes the oldest.
    const waiting: string[] = [];
    return (text) => {
      waiting.push(text);
      const now = performance.now();
      earliest = Math.max(earliest, now + lag + Math.random() * jitter);
      setTimeout(() => deliver(waiting.shift()!), earliest - now);
    };
  }

  private receive(packed: ServerMessage): void {
    const message = packed.t === 'snapshot' ? { ...packed, sub: { ...packed.sub, loose: unpackLoose(vesselOf(packed.sub).loose, packed.sub.loose) } } : packed;
    this.lastHeard = performance.now();
    if (message.t === 'welcome') {
      this.id = message.id;
      this.token = message.token;
      this.crew = message.crew;
      this.retries = 0;
      this.options.tokens?.save(message.crew, message.token);
    } else if (message.t === 'refused') {
      this.setStatus('refused', message.why);
      this.socket?.close();
      this.socket = null;
    } else {
      this.timing.push(this.lastHeard - message.tick * STEP_MS);
      if (this.timing.length > TIMING_SAMPLES) this.timing.shift();
      this.snapshots.push(message);
      if (this.snapshots.length > TIMING_SAMPLES) this.snapshots.shift();
      if (message.patches) this.patches = message.patches;
      const was = this.outside ? this.reckon(1) : null;
      const dive = this.snapshots.at(-2)?.sub.dive;
      this.around = surroundings(vesselOf(message.sub), message.sub, message.sub.craft, seaOf(message.sub));
      const me = message.players.find((p) => p.id === this.id);
      if (me) this.settle(me);
      if (was && dive === message.sub.dive) {
        const now = this.reckon(1)!;
        for (const k of ['x', 'y', 'z', 'heading'] as const) this.stray[k] += was[k] - now[k];
      } else this.stray = { x: 0, y: 0, z: 0, heading: 0 };
      this.setStatus('playing');
    }
  }

  /** Accept the server's word on our goblin, then replay the inputs it has not seen yet. */
  private settle(me: Player): void {
    this.pending = this.pending.filter((i) => i.seq > me.seq);
    this.look = me.look;
    this.own = { name: me.name, guise: me.guise, bot: false, task: me.task, at: me.at, work: me.work, awake: true, breath: me.breath, dead: me.dead, back: me.back, lamp: me.lamp, armed: me.armed, jab: me.jab, sign: me.sign, signing: me.signing, practice: me.practice };
    const body = bodyOf(me);
    for (const [i, input] of this.pending.entries()) this.advance(body, input, i);
    if (this.body && this.before && this.body.out === body.out && this.before.out === body.out) {
      const dx = body.x - this.body.x;
      const dy = body.y - this.body.y;
      const dz = body.z - this.body.z;
      const size = Math.hypot(dx, dy, dz);
      this.worstCorrection = Math.max(this.worstCorrection, size);
      this.before.x += dx;
      this.before.y += dy;
      this.before.z += dz;
      this.slip = size > 1.5
        ? { x: 0, y: 0, z: 0 }
        : { x: this.slip.x - dx, y: this.slip.y - dy, z: this.slip.z - dz };
    } else {
      // Nothing to compare: it is new, or has just gone in or out of the sub.
      this.before = { ...body };
      this.slip = { x: 0, y: 0, z: 0 };
    }
    this.body = body;
  }

  /** Step a body as the server will, with the sub as far on as it will be by then. */
  private advance(body: Body, input: Input, later: number): void {
    const around = this.around!;
    const { craft } = this.latest!;
    if (body.out || body.lock) around.craft = ahead(craft, later);
    // And the sea as it will be by then: the race's goes up and down, and the Kettles blow.
    if (body.out) around.sea = seaOf(this.latest!, later);
    stepBody(body, input, around);
  }

  /** Is our goblin outside the sub? */
  get outside(): boolean {
    return !!this.body?.out;
  }

  /**
   * Where the sub is at the moment `self(part)` shows. Our own goblin is drawn a little ahead of
   * everything else, so from outside, the sub it swims beside must be too.
   */
  reckon(part: number): Sub['craft'] | null {
    if (!this.latest) return null;
    const craft = ahead(this.latest.craft, this.pending.length - 1 + part);
    for (const k of ['x', 'y', 'z', 'heading'] as const) craft[k] += this.stray[k];
    return craft;
  }

  /** Call exactly once per simulation step with what the player is pressing. */
  step(buttons: number, yaw: number, pitch: number): void {
    if (this.socket && performance.now() - this.lastHeard > SILENCE_MS) this.socket.close();
    if (this.status !== 'playing' || !this.body || !this.around) return;
    const input: Input = { seq: ++this.seq, buttons, yaw: yaw % (Math.PI * 2), pitch };
    this.pending.push(input);
    if (this.pending.length > 90) this.pending.shift();
    this.send({ t: 'input', inputs: [input] });
    this.before = { ...this.body };
    this.advance(this.body, input, this.pending.length - 1);
    // Going out changes what every coordinate means, so there is nothing to blend from.
    if (this.body.out !== this.before.out) {
      this.before = { ...this.body };
      this.slip = { x: 0, y: 0, z: 0 };
    }
    for (const k of ['x', 'y', 'z', 'heading'] as const) this.stray[k] *= 0.8;
    for (const axis of ['x', 'y', 'z'] as const) this.slip[axis] *= 0.8;
  }

  /** Our own goblin, `part` of the way (0 to 1) from the previous step to the latest. */
  self(part: number): Player | null {
    if (!this.body || !this.before) return null;
    const mix = blend(this.before, this.body, part);
    mix.x += this.slip.x;
    mix.y += this.slip.y;
    mix.z += this.slip.z;
    return { ...mix, id: this.id, look: this.look, seq: this.seq, ...this.own };
  }

  /** Everyone else, slightly in the past so there is always a next position to move towards. */
  others(now: number): Player[] {
    return this.scene(now)?.others ?? [];
  }

  /** The sub's latest known state, for deciding what our own hands can reach. */
  get latest(): Sub | null {
    return this.snapshots.at(-1)?.sub ?? null;
  }

  /** Everyone else and the sub, all from the same moment slightly in the past. */
  scene(now: number): { others: Player[]; sub: Sub } | null {
    if (!this.snapshots.length) return null;

    // Show things late enough to cover the slowest recent snapshot, easing towards that point.
    const target = Math.max(...this.timing) + SNAPSHOT_GAP_MS + 10;
    const elapsed = now - this.lastView;
    this.lastView = now;
    if (this.playback === null || Math.abs(target - this.playback) > 400) this.playback = target;
    else {
      const most = elapsed * 0.08;
      this.playback += Math.max(-most, Math.min(most, target - this.playback));
    }

    const tick = (now - this.playback) / STEP_MS;
    let i = this.snapshots.length - 1;
    while (i > 0 && this.snapshots[i]!.tick > tick) i--;
    const from = this.snapshots[i]!;
    const to = this.snapshots[i + 1] ?? from;
    const part = to === from ? 0 : Math.max(0, Math.min(1, (tick - from.tick) / (to.tick - from.tick)));

    const others: Player[] = [];
    for (const b of to.players) {
      if (b.id === this.id) continue;
      const a = from.players.find((p) => p.id === b.id) ?? b;
      const jumped = a.out !== b.out || a.adrift !== b.adrift || Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z) > 2;
      others.push({ ...b, ...blend(jumped ? b : a, b, part) });
    }
    return { others, sub: blendSub(from.sub, to.sub, part) };
  }
}

/** The sea a crew's vessel is in, some steps from now. */
export const seaOf = ({ ship, craft, trip }: Pick<Sub, 'ship' | 'craft' | 'trip'>, later = 0): Waters => (trip.mission === 'raid' ? AIR : ship ? shallows({ ...ship, clock: ship.clock + later * STEP }) : deepAt(craft.clock + later * STEP, trip.chores));

function bodyOf(p: Body): Body {
  const { x, y, z, vx, vy, vz, yaw, pitch, crouched, grounded, down, climbing, post, ladder, out, adrift, lock, suit, load } = p;
  return { x, y, z, vx, vy, vz, yaw, pitch, crouched, grounded, down, climbing, post, ladder, out, adrift, lock, suit, load };
}

function blend(a: Body, b: Body, t: number): Body {
  const mix = (from: number, to: number) => from + (to - from) * t;
  const turn = Math.atan2(Math.sin(b.yaw - a.yaw), Math.cos(b.yaw - a.yaw));
  return {
    x: mix(a.x, b.x), y: mix(a.y, b.y), z: mix(a.z, b.z),
    vx: mix(a.vx, b.vx), vy: mix(a.vy, b.vy), vz: mix(a.vz, b.vz),
    yaw: a.yaw + turn * t, pitch: mix(a.pitch, b.pitch),
    crouched: b.crouched, grounded: b.grounded, down: b.down, climbing: b.climbing, post: b.post, ladder: b.ladder, out: b.out, adrift: b.adrift, lock: b.lock, suit: b.suit, load: b.load,
  };
}

function blendSub(a: Sub, b: Sub, t: number): Sub {
  // Another vessel has nothing in common with the last.
  if (a.trip.mission !== b.trip.mission) return b;
  const mix = (from: number, to: number) => from + (to - from) * t;
  return {
    ...b,
    darts: b.darts.map((d) => {
      const was = a.darts.find((o) => o.id === d.id);
      return was ? { ...d, x: mix(was.x, d.x), y: mix(was.y, d.y), z: mix(was.z, d.z) } : d;
    }),
    lures: b.lures.map((l) => {
      const was = a.lures.find((o) => o.id === l.id);
      return was ? { ...l, x: mix(was.x, l.x), y: mix(was.y, l.y), z: mix(was.z, l.z), age: mix(was.age, l.age), left: mix(was.left, l.left) } : l;
    }),
    levels: b.levels.map((level, i) => mix(a.levels[i]!, level)),
    slope: { x: mix(a.slope.x, b.slope.x), z: mix(a.slope.z, b.slope.z) },
    cranks: b.cranks.map((c, i) => mix(a.cranks[i]!, c)),
    craft: blendCraft(a, b, t),
    fires: b.fires.map((f) => ({ ...f, size: mix(a.fires.find((w) => w.id === f.id)?.size ?? f.size, f.size) })),
    smoke: b.smoke.map((s, i) => mix(a.smoke[i]!, s)),
    hunter: blendHunter(a, b, t),
    wild: b.wild.map((w) => {
      const was = a.wild.find((o) => o.id === w.id);
      return was ? { ...w, x: mix(was.x, w.x), y: mix(was.y, w.y), z: mix(was.z, w.z), heading: mix(was.heading, w.heading), pitch: mix(was.pitch, w.pitch) } : w;
    }),
    giant: { ...b.giant, grip: mix(a.giant.grip, b.giant.grip), hand: { x: mix(a.giant.hand.x, b.giant.hand.x), y: mix(a.giant.hand.y, b.giant.hand.y), z: mix(a.giant.hand.z, b.giant.hand.z) } },
    octopuses: b.octopuses.map((o) => ({ ...o, far: mix(a.octopuses.find((w) => w.id === o.id)?.far ?? o.far, o.far) })),
    sharks: b.sharks.map((s) => {
      const was = a.sharks.find((w) => w.id === s.id);
      return was ? { ...s, x: mix(was.x, s.x), y: mix(was.y, s.y), z: mix(was.z, s.z), heading: mix(was.heading, s.heading), pitch: mix(was.pitch, s.pitch) } : s;
    }),
    pack: { ...b.pack, fish: b.pack.fish.map((f) => {
      const was = a.pack.fish.find((w) => w.id === f.id);
      return was ? { ...f, x: mix(was.x, f.x), y: mix(was.y, f.y), z: mix(was.z, f.z), heading: mix(was.heading, f.heading), pitch: mix(was.pitch, f.pitch) } : f;
    }) },
    ticks: b.ticks.map((o) => {
      const was = a.ticks.find((w) => w.id === o.id);
      return was ? { ...o, far: mix(was.far, o.far), fat: mix(was.fat, o.fat), loose: mix(was.loose, o.loose) } : o;
    }),
    trip: blendTrip(a, b, t),
    ship: blendShip(a, b, t),
    plane: blendPlane(a, b, t),
    loose: b.loose.map((item, i) => {
      const was = a.loose[i]!;
      // Picking up and putting down are jumps, which afloat.ts smooths.
      if (was.by !== item.by) return item;
      return { ...item, x: mix(was.x, item.x), y: mix(was.y, item.y), z: mix(was.z, item.z), yaw: mix(was.yaw, item.yaw) };
    }),
  };
}

function blendPlane(a: Sub, b: Sub, t: number): Sub['plane'] {
  const [from, to] = [a.plane, b.plane];
  if (!from || !to || a.dive !== b.dive) return to;
  const mixed = { ...to };
  for (const k of ['x', 'y', 'z', 'heading', 'speed', 'clock', 'climb', 'bank', 'turning', 'wheel'] as const) mixed[k] = from[k] + (to[k] - from[k]) * t;
  for (const k of ['doors', 'lit'] as const) mixed[k] = from[k] + (to[k] - from[k]) * t;
  const [g, h] = [from.guess, to.guess];
  if (g && h) mixed.guess = { x: g.x + (h.x - g.x) * t, y: g.y + (h.y - g.y) * t, z: g.z + (h.z - g.z) * t };
  mixed.racks = to.racks.map((r, i) => { const was = from.racks[i]!; return was.holds === r.holds && r.wound > was.wound ? { ...r, wound: was.wound + (r.wound - was.wound) * t } : r; });
  mixed.turrets = to.turrets.map((g, i) => { const was = from.turrets[i]!; return { ...g, aim: was.aim + Math.atan2(Math.sin(g.aim - was.aim), Math.cos(g.aim - was.aim)) * t, lift: was.lift + (g.lift - was.lift) * t }; });
  mixed.foes = to.foes.map((f) => {
    const was = from.foes.find((o) => o.id === f.id);
    return was ? { ...f, x: was.x + (f.x - was.x) * t, y: was.y + (f.y - was.y) * t, z: was.z + (f.z - was.z) * t, heading: was.heading + Math.atan2(Math.sin(f.heading - was.heading), Math.cos(f.heading - was.heading)) * t } : f;
  });
  const [c, d] = [from.decorum, to.decorum];
  if (c && d) mixed.decorum = { ...d, x: c.x + (d.x - c.x) * t, y: c.y + (d.y - c.y) * t, z: c.z + (d.z - c.z) * t, heading: c.heading + (d.heading - c.heading) * t, ports: d.ports < c.ports ? d.ports : c.ports + (d.ports - c.ports) * t };
  mixed.engines = to.engines.map((e, i) => {
    const was = from.engines[i]!;
    return { ...e, heat: was.heat + (e.heat - was.heat) * t, blaze: was.blaze + (e.blaze - was.blaze) * t };
  });
  return mixed;
}

function blendShip(a: Sub, b: Sub, t: number): Sub['ship'] {
  const [from, to] = [a.ship, b.ship];
  if (!from || !to || a.dive !== b.dive) return to;
  const mixed = { ...to };
  const { anchor } = to;
  if (from.anchor.is === anchor.is) mixed.anchor = { ...anchor, x: from.anchor.x + (anchor.x - from.anchor.x) * t, z: from.anchor.z + (anchor.z - from.anchor.z) * t, cable: from.anchor.cable + (anchor.cable - from.anchor.cable) * t };
  const both = ['x', 'z', 'heading', 'y', 'pitch', 'roll', 'speed', 'turning', 'wheel', 'sail', 'brace', 'fray', 'torn'] as const;
  for (const k of ['clock', 'storm', ...both] as const) mixed[k] = from[k] + (to[k] - from[k]) * t;
  // Pointed smoothly, unless something else has happened to them.
  const mix = (a: number, b: number) => a + (b - a) * t;
  mixed.guns = to.guns.map((g, i) => { const was = from.guns[i]!; return was.step === g.step ? { ...g, aim: mix(was.aim, g.aim), lift: mix(was.lift, g.lift), work: g.work < was.work ? g.work : mix(was.work, g.work) } : g; });
  mixed.bow = { ...to.bow, aim: mix(from.bow.aim, to.bow.aim), lift: mix(from.bow.lift, to.bow.lift) };
  mixed.throwers = to.throwers.map((t2, i) => { const was = from.throwers[i]!; return was.bangs === t2.bangs ? { ...t2, wound: mix(was.wound, t2.wound), aim: mix(was.aim, t2.aim), lift: mix(was.lift, t2.lift) } : t2; });
  if (from.tow && to.tow) mixed.tow = { ...to.tow, long: mix(from.tow.long, to.tow.long) };
  if (from.gnomes && to.gnomes) {
    mixed.gnomes = { ...to.gnomes };
    for (const k of both) mixed.gnomes[k] = from.gnomes[k] + (to.gnomes[k] - from.gnomes[k]) * t;
  }
  return mixed;
}

function blendTrip(a: Sub, b: Sub, t: number): Sub['trip'] {
  if (a.dive !== b.dive) return b.trip;
  const mix = (from: number, to: number) => from + (to - from) * t;
  return {
    ...b.trip, wound: mix(a.trip.wound, b.trip.wound),
    rope: { ...b.trip.rope, x: mix(a.trip.rope.x, b.trip.rope.x), y: mix(a.trip.rope.y, b.trip.rope.y), z: mix(a.trip.rope.z, b.trip.rope.z), long: mix(a.trip.rope.long, b.trip.rope.long) },
    pieces: b.trip.pieces.map((p, i) => {
      const was = a.trip.pieces[i]!;
      return was.at === p.at ? { ...p, x: mix(was.x, p.x), y: mix(was.y, p.y), z: mix(was.z, p.z) } : p;
    }),
  };
}

function blendHunter(a: Sub, b: Sub, t: number): Sub['hunter'] {
  const [from, to] = [a.hunter, b.hunter];
  // It comes out of nowhere, and goes back there.
  if (a.dive !== b.dive || from.mood === 'away' || to.mood === 'away') return to;
  const mixed = { ...to };
  for (const k of ['x', 'y', 'z', 'heading'] as const) mixed[k] = from[k] + (to[k] - from[k]) * t;
  return mixed;
}

function blendCraft(a: Sub, b: Sub, t: number): Sub['craft'] {
  // A new dive starts somewhere else entirely.
  if (a.dive !== b.dive) return b.craft;
  const [from, to] = [a.craft, b.craft];
  const mixed = { ...to };
  for (const k of ['x', 'y', 'z', 'vx', 'vy', 'vz', 'heading', 'turning', 'wheel', 'throttle', 'ballast', 'turns', 'fire', 'strain', 'noise', 'clock'] as const) mixed[k] = from[k] + (to[k] - from[k]) * t;
  if (to.ping && from.ping?.id === to.ping.id) mixed.ping = { ...to.ping, age: from.ping.age + (to.ping.age - from.ping.age) * t };
  return mixed;
}
