import { bangsOf } from '../sim/bombs.ts';
import { LANDMARKS, TANKS } from '../sim/city.ts';
import { powerOf, running, RUNWAY } from '../sim/flight.ts';
import type { Loose } from '../sim/loose.ts';
import { ENGINES, PLANE, RACKS } from '../sim/plane.ts';
import { TURRETS } from '../sim/turrets.ts';
import type { Plane } from '../sim/raid.ts';
import { TUNING } from '../tuning.ts';
import { sound } from './boom.ts';
import { scoreOf, verdict } from './score.ts';
import { GOES, STRIKES } from './scene/cityscape.ts';
import type { Kit } from './seasounds.ts';

type Spot = { x: number; y: number; z: number };
interface Drone { gain: GainNode; tones: OscillatorNode[]; filter: BiquadFilterNode; /** Its blades going round, which chop at the rest of it. */ beat: OscillatorNode; chop: GainNode }
interface Rush { gain: AudioParam; pitch: AudioParam }

/** Metres a second. */
const SOUND = 340;
/** Where whatever comes up from the ground seems to be. */
const BELOW = { x: 1.4, y: -2.4, z: 0 };

/** Four engines, the air going by, and the holes it goes by. Listens to state, changes nothing. */
export class AirSounds {
  private readonly kit: Kit;
  private readonly drones: Drone[];
  private readonly wind: Rush;
  private readonly howl: Rush;
  private was: { clock: number; phase: Plane['phase']; gone: boolean[]; lit: boolean[]; runs: number } | null = null;
  private bombs: { clock: number; doors: number; jams: number; holds: number; lit: boolean; drops: number; near: boolean } | null = null;
  private readonly loud: GainNode;
  private fight: { clock: number; bangs: number[]; jams: boolean[]; foes: Map<number, { bangs: number; hurt: number; falls: boolean; at: Spot }>; crew: number } | null = null;
  /** Seconds until each kind of them, and each gnome aboard, is next heard. */
  private readonly next = new Map<string, number>();
  private rattle = 0;
  /** Seconds until each alarm is next heard, and how long the fire bell has been at it. */
  private readonly alarms = { bell: 0, horn: 0, kettle: [0, 0.4, 0.9, 1.3], rung: 0 };
  private lids = 0;
  /** How she lay a moment ago, to feel her being thrown about. */
  private lay = { bank: 0, climb: 0 };
  private pops = 0;
  private timbers = 3;
  private cough = 0;
  private quiet = true;

  constructor(kit: Kit) {
    this.kit = kit;
    const c = kit.context;
    this.loud = c.createGain();
    this.loud.gain.value = 0.75;
    this.loud.connect(kit.out);
    this.drones = ENGINES.map(({ z }, i) => {
      const [gain, filter, side] = [c.createGain(), c.createBiquadFilter(), c.createStereoPanner()];
      gain.gain.value = 0;
      Object.assign(filter, { type: 'lowpass' });
      filter.frequency.value = 260;
      side.pan.value = Math.sign(z) * 0.35;
      const [chop, beat, deep, breath, rasp] = [c.createGain(), c.createOscillator(), c.createGain(), c.createBufferSource(), c.createGain()];
      chop.gain.value = 0.7;
      deep.gain.value = 0.42;
      beat.frequency.value = 9 + i * 0.4;
      beat.connect(deep).connect(chop.gain);
      beat.start();
      // Air off the blades, and fire up the pipe.
      Object.assign(breath, { buffer: kit.noise, loop: true });
      rasp.gain.value = 0.5;
      breath.connect(rasp).connect(filter);
      breath.start(c.currentTime, i * 0.7);
      filter.connect(chop).connect(gain).connect(side).connect(kit.out);
      // No two quite in tune, so that they beat against one another.
      const tones = [1, 2.01].map((times) => {
        const o = c.createOscillator();
        o.type = 'sawtooth';
        o.frequency.value = 40 * times + i;
        o.connect(filter);
        o.start();
        return o;
      });
      return { gain, tones, filter, beat, chop };
    });
    const rush = (type: BiquadFilterType, pitch: number, q: number): Rush => {
      const [source, tone, gain] = [c.createBufferSource(), c.createBiquadFilter(), c.createGain()];
      Object.assign(source, { buffer: kit.noise, loop: true });
      Object.assign(tone, { type });
      tone.frequency.value = pitch;
      tone.Q.value = q;
      gain.gain.value = 0;
      source.connect(tone).connect(gain).connect(kit.out);
      source.start(c.currentTime, Math.random() * 3);
      return { gain: gain.gain, pitch: tone.frequency };
    };
    this.wind = rush('bandpass', 300, 0.6);
    this.howl = rush('bandpass', 700, 7);
  }

  hush(): void {
    this.was = this.bombs = this.fight = this.band = null;
    if (this.quiet) return;
    this.quiet = true;
    for (const g of [...this.drones.map((d) => d.gain.gain), this.wind.gain, this.howl.gain]) g.setTargetAtTime(0, this.kit.context.currentTime, 0.3);
  }

  /** `outside` is on the end of a line. */
  fly(plane: Plane, holes: { x: number; y: number; z: number; pull: number }[], ears: Spot, outside: boolean, dt: number, loose: Loose[] = [], fires = 0): void {
    const { kit } = this;
    const now = kit.context.currentTime;
    this.quiet = false;
    const { clock } = plane;
    for (const [i, e] of plane.engines.entries()) {
      const d = this.drones[i]!;
      const at = ENGINES[i]!;
      const near = 1 / (1 + Math.hypot(at.x - ears.x, at.z - ears.z) * 0.28);
      const power = running(e) ? 0.3 + 0.7 * powerOf(e) : 0;
      const idle = plane.phase === 'stands' || plane.phase === 'down' ? 0.6 : 1;
      // One that is racing hunts up and down, and misses.
      const race = e.fit ? 1.22 + Math.sin(clock * 5 + i) * 0.1 : 1;
      const pitch = (34 + i * 0.9) * (0.62 + power * 0.42) * idle ** 0.5 * race * (1 - e.blaze * 0.12) + (plane.speed - 40) * 0.12;
      for (const [k, o] of d.tones.entries()) o.frequency.setTargetAtTime(Math.max(12, pitch * [1, 2.01][k]!), now, 0.25);
      d.beat.frequency.setTargetAtTime(Math.max(2, pitch * 0.27), now, 0.25);
      d.gain.gain.setTargetAtTime(power * idle * (0.05 + near * 0.17) * (e.fit && Math.sin(clock * 23) > 0.6 ? 0.45 : 1), now, 0.06);
      d.filter.frequency.setTargetAtTime(130 + near * 420 + (e.fit ? 160 : 0), now, 0.2);
      if (e.fit || e.blaze) if ((this.cough -= dt) <= 0) {
        this.cough = 0.15 + Math.random() * 0.9;
        kit.puff(at, { pitch: 190, to: 60, loud: 1.1, long: 0.16, type: 'lowpass' });
      }
    }
    this.warn(plane, fires, dt);
    this.war(plane, ears, dt);
    this.gnomes(plane, ears, loose, dt);
    this.decorum(plane, ears);
    const breath = 0.8 + 0.14 * Math.sin(clock * 0.61) + 0.1 * Math.sin(clock * 1.73 + 1);
    const fast = Math.min(1.4, plane.speed / 42);
    const near = holes.reduce((sum, h) => sum + h.pull / (0.6 + Math.hypot(h.x - ears.x, h.y - ears.y, h.z - ears.z) ** 1.3), 0);
    this.wind.gain.setTargetAtTime(fast ** 2 * breath * (outside ? 0.55 : 0.075) + Math.min(0.35, near * 0.24), now, 0.2);
    this.wind.pitch.setTargetAtTime(220 + fast * 180 * breath + Math.min(1, near) * 420, now, 0.2);
    this.howl.gain.setTargetAtTime(plane.phase === 'flies' ? Math.min(0.2, near * 0.13) * breath + Math.max(0, plane.speed - 47) * 0.014 : 0, now, 0.3);
    this.howl.pitch.setTargetAtTime(480 + 260 * breath + Math.min(1.2, near) * 260 + Math.max(0, plane.speed - 44) * 22, now, 0.3);

    const is = { clock, phase: plane.phase, gone: plane.engines.map((e) => e.gone), lit: plane.engines.map(running), runs: this.was?.runs ?? 0 };
    const { was } = this;
    this.was = is;
    if (!was || clock < was.clock) return;
    for (const [i, at] of ENGINES.entries()) {
      if (is.gone[i] && !was.gone[i]) {
        kit.creak(at, 0.9);
        kit.puff(at, { pitch: 300, to: 40, loud: 3, long: 1.1, type: 'lowpass' });
        kit.ring(at, { pitch: 1400, to: 160, loud: 0.3, long: 3.5, attack: 0.2, after: 0.4 });
      } else if (is.lit[i] && !was.lit[i]) for (let k = 0; k < 4; k++) kit.puff(at, { pitch: 150 + k * 30, to: 60, loud: 1.2, long: 0.14, type: 'lowpass', after: k * (0.24 - k * 0.04) });
      else if (!is.lit[i] && was.lit[i] && !is.gone[i]) for (let k = 0; k < 3; k++) kit.puff(at, { pitch: 170 - k * 30, to: 50, loud: 1.1, long: 0.2, type: 'lowpass', after: k * 0.35 });
    }
    // Over the joins between the boards of the runway, faster and faster.
    const rolling = plane.phase === 'runs' || plane.phase === 'down';
    if (rolling && (is.runs += plane.speed * dt) > 3.1) {
      is.runs = 0;
      kit.puff({ x: ears.x + 1, y: ears.y - 2, z: ears.z }, { pitch: 130, to: 60, loud: 0.45, long: 0.09, type: 'lowpass' });
    }
    this.strain(plane, ears, rolling, dt);
  }

  /** What she is made of, complaining: the more she is asked to do, the more of it and the louder. */
  private strain(plane: Plane, ears: Spot, rolling: boolean, dt: number): void {
    const { kit, lay } = this;
    const part = 1 - Math.exp(-3 * dt);
    const load = Math.min(1, Math.abs(plane.bank) * 1.1 + Math.abs(plane.bank - lay.bank) * 5 + Math.abs(plane.climb - lay.climb) * 0.25 + Math.max(0, plane.speed - 46) * 0.05 + (rolling ? 0.5 : 0));
    lay.bank += (plane.bank - lay.bank) * part;
    lay.climb += (plane.climb - lay.climb) * part;
    if ((this.timbers -= dt * (1 + load * 7)) > 0) return;
    this.timbers = 3.5 + Math.random() * 5;
    const side = Math.random() < 0.5 ? -1 : 1;
    const at = { x: ears.x + (Math.random() - 0.5) * 7, y: ears.y, z: side * 1.5 };
    kit.creak(at, 0.12 + load * 0.35 + Math.random() * 0.1);
    const luck = Math.random();
    // A wing takes it up, or a wire sings, or somebody's crockery shifts along its shelf.
    if (luck < 0.2 + load * 0.4) kit.puff({ x: 1.6, y: 1.1, z: side * 4 }, { pitch: 150, to: 62, loud: 0.5 + load, long: 0.7, type: 'lowpass', after: 0.25 });
    if (load > 0.35 && luck > 0.5) for (const [times, loud] of [[1, 0.1], [2.76, 0.04]] as const) kit.ring({ x: 1, y: 2, z: side * 3 }, { pitch: 196 * times, to: 185 * times, loud: loud * (0.6 + load), long: 1.6, after: 0.1 });
    if (luck > 0.6) for (let k = 0; k < 3 + load * 4; k++) kit.ring(at, { pitch: 1900 + Math.random() * 1700, loud: 0.02 + Math.random() * 0.03, long: 0.09, after: 0.2 + k * 0.07 + Math.random() * 0.05 });
  }

  /** What is there to tell a crew of it: a kettle on each engine, a bell for fire, and a horn for the ground. */
  private warn(plane: Plane, fires: number, dt: number): void {
    const { kit, alarms } = this;
    for (const [i, e] of plane.engines.entries()) {
      const at = ENGINES[i]!;
      if (e.gone || (e.heat < 0.75 && !e.fit)) { alarms.kettle[i] = Math.min(alarms.kettle[i]!, 0.3); continue; }
      // Its lids jump, and then it whistles, higher as it gets hotter.
      if ((this.lids -= dt) <= 0) {
        this.lids = 0.05 + Math.random() * 0.12;
        kit.ring(at, { pitch: 1250 + Math.random() * 900, to: 900, loud: 0.12, long: 0.05, type: 'triangle' });
      }
      if ((alarms.kettle[i]! -= dt) > 0) continue;
      alarms.kettle[i] = 3.4;
      const pitch = 1750 + Math.min(1, e.heat) * 600 + i * 37;
      kit.ring(at, { pitch: pitch * 0.8, to: pitch * 1.1, loud: 0.2, long: 2.6, attack: 0.12 }, 9);
      kit.ring(at, { pitch: pitch * 0.805, to: pitch * 1.113, loud: 0.15, long: 2.6, attack: 0.12 }, 9);
    }
    // Hard at first, and then only now and then: whoever is going to come has heard it.
    const burning = fires > 0 || plane.engines.some((e) => e.blaze > 0 && !e.gone);
    alarms.rung = burning ? alarms.rung + dt : 0;
    if (!burning) alarms.bell = 0;
    else if ((alarms.bell -= dt) <= 0) {
      const tired = alarms.rung > 9;
      alarms.bell = tired ? 5 : 1.5;
      for (let k = 0; k < (tired ? 3 : 6); k++) for (const [times, loud] of [[1, 0.2], [2.4, 0.11], [4.1, 0.05]] as const) {
        kit.ring(PLANE.bell, { pitch: 830 * times, to: 822 * times, loud: loud * (tired ? 0.55 : 1), long: 0.6, attack: 0.002, after: k * 0.15 });
      }
    }
    // Not while she is coming in to land, when the ground is where she wants to be.
    const home = plane.been && Math.hypot(plane.x - RUNWAY.edge, plane.z) < 3500;
    const falls = plane.phase === 'flies' && !home && plane.climb < -2 && plane.y / -plane.climb < 16;
    if (!falls) alarms.horn = 0;
    else if ((alarms.horn -= dt) <= 0) {
      alarms.horn = 1.7;
      const at = { x: 8.4, y: 1, z: 0.9 };
      for (const [from, to, after, long] of [[250, 330, 0, 0.35], [390, 430, 0.3, 0.45], [330, 210, 0.7, 0.45]] as const) for (const off of [1, 1.013]) kit.ring(at, { pitch: from * off, to: to * off, loud: 0.5, long, type: 'sawtooth', attack: 0.04, after });
    }
  }

  /** Our guns and theirs, and everything of theirs that is heard coming before it is seen. */
  private gnomes(plane: Plane, ears: Spot, loose: Loose[], dt: number): void {
    const { kit } = this;
    const { clock } = plane;
    const was = this.fight;
    const is = { clock, bangs: plane.turrets.map((t) => t.bangs), jams: plane.turrets.map((t) => t.jammed), foes: new Map(plane.foes.map((f) => [f.id, { bangs: f.bangs, hurt: f.hurt, falls: f.mood === 'falls', at: { x: f.x, y: f.y, z: f.z } }])), crew: plane.stowaways.length };
    this.fight = is;
    if (!was || clock < was.clock || clock > was.clock + 2) return;
    const every = (key: string, seconds: number) => {
      const left = (this.next.get(key) ?? 0) - dt;
      this.next.set(key, left > 0 ? left : seconds);
      return left <= 0;
    };
    for (const [i, { eye }] of TURRETS.entries()) {
      if (is.bangs[i]! > was.bangs[i]!) {
        kit.puff(eye, { pitch: 1300 + Math.random() * 200, to: 180, loud: 1.5, long: 0.07, type: 'lowpass' });
        kit.puff(eye, { pitch: 170, to: 60, loud: 1.2, long: 0.09, type: 'lowpass' });
      }
      if (is.jams[i] && !was.jams[i]) kit.puff(eye, { pitch: 3800, to: 2200, loud: 0.9, long: 1.6, type: 'highpass' });
      if (!is.jams[i] && was.jams[i]) for (const after of [0, 0.12]) kit.puff(eye, { pitch: 1700, to: 700, loud: 0.8, long: 0.05, type: 'bandpass', after });
    }
    for (const f of plane.foes) {
      const before = was.foes.get(f.id);
      // Brought closer than it is, along the way it lies, so that far things are quiet but not lost.
      const [dx, dy, dz] = [f.x - ears.x, f.y - ears.y, f.z - ears.z];
      const far = Math.hypot(dx, dy, dz) || 1;
      const near = Math.min(far, 3 + Math.log1p(far / 12) * 3);
      const at = { x: ears.x + (dx / far) * near, y: ears.y + (dy / far) * near, z: ears.z + (dz / far) * near };
      if (f.mood === 'falls') {
        if (before && !before.falls) {
          kit.ring(at, { pitch: 1500, to: 260, loud: 0.5, long: 2.4, attack: 0.1 });
          for (let k = 0; k < 4; k++) kit.puff(at, { pitch: 700 - k * 90, to: 150, loud: 1.3, long: 0.12, type: 'lowpass', after: k * 0.09 });
        }
        continue;
      }
      if (before && f.hurt > before.hurt) kit.ring(at, { pitch: 900 + Math.random() * 700, to: 700, loud: 0.3, long: 0.09, type: 'triangle' });
      if (before && f.bangs > before.bangs) for (let k = 0; k < 5; k++) {
        kit.puff(at, { pitch: 2100, to: 500, loud: 1.7, long: 0.05, type: 'bandpass', after: k * 0.075 });
        kit.puff({ x: ears.x + (Math.random() - 0.5) * 6, y: ears.y + 0.5, z: Math.sign(f.z) * 1.7 }, { pitch: 900, to: 240, loud: 0.8, long: 0.05, type: 'bandpass', after: 0.25 + k * 0.08 });
      }
      if (f.kind === 'goose' && every(`goose ${f.id}`, far > 200 ? 0.8 : 0.4)) {
        // One honk is two notes, neither of them right.
        const up = 1 + (f.id % 3) * 0.08 + Math.max(0, 1 - far / 200) * 0.25;
        kit.ring(at, { pitch: 330 * up, to: 420 * up, loud: 0.42, long: 0.12, type: 'sawtooth' });
        kit.ring(at, { pitch: 430 * up, to: 290 * up, loud: 0.42, long: 0.2, type: 'sawtooth', after: 0.12 });
      }
      if (f.kind === 'copter' && every(`copter ${f.id}`, 0.085)) kit.puff(at, { pitch: 620 + (f.id % 4) * 60, to: 300, loud: 0.55, long: 0.045, type: 'bandpass' });
      if (f.kind === 'copter' && every(`bell ${f.id}`, 4 + Math.random() * 3)) for (const after of [0, 0.13]) kit.ring(at, { pitch: 2350, loud: 0.12, long: 0.35, after });
      if (f.kind === 'balloon' && every(`balloon ${f.id}`, 3.4)) kit.puff(at, { pitch: 480, to: 900, loud: 1.1, long: 1.5, type: 'bandpass' });
    }
    for (const [id, { at, falls }] of was.foes) if (!is.foes.has(id) && !falls && Math.hypot(at.x, at.y, at.z) < 20) {
      // Into an engine, with one last thing to say about it.
      kit.puff(at, { pitch: 900, to: 60, loud: 3, long: 0.5, type: 'lowpass' });
      kit.ring(at, { pitch: 620, to: 210, loud: 0.7, long: 0.35, type: 'sawtooth' });
    }
    for (const g of plane.stowaways) {
      const item = loose[g.index];
      if (!item) continue;
      // A ratchet while it is at the screws, and something to say when it is picked up.
      if (g.work > 0 && every(`screw ${g.index}`, 0.55)) for (const after of [0, 0.09, 0.18]) kit.puff(item, { pitch: 2700, to: 1500, loud: 0.8, long: 0.03, type: 'bandpass', after });
      else if (item.by > 0 && every(`grumble ${g.index}`, 0.5)) kit.ring(item, { pitch: 520 + Math.random() * 380, to: 420 + Math.random() * 420, loud: 0.13, long: 0.16, type: 'triangle' });
      else if (!g.work && every(`hum ${g.index}`, 2.6)) for (const [k, pitch] of [660, 784, 660, 523].entries()) kit.ring(item, { pitch, loud: 0.07, long: 0.14, type: 'triangle', after: k * 0.16 });
    }
    if (is.crew < was.crew) kit.ring(BELOW, { pitch: 1300, to: 240, loud: 0.3, long: 2.2, attack: 0.05 });
  }

  private band: { clock: number; mood: string; bangs: number; bags: number; hurt: number; ports: boolean } | null = null;
  /** The *Decorum*: a horn with manners, seven ports, a broadside, and what comes of shooting at it. */
  private decorum(plane: Plane, ears: Spot): void {
    const { kit, band: was } = this;
    const { clock, decorum: a } = plane;
    const is = { clock, mood: a?.mood ?? '', bangs: a?.bangs ?? 0, bags: a?.bags.filter((h) => h >= 1).length ?? 0, hurt: a?.bags.reduce((sum, h) => sum + h, 0) ?? 0, ports: (a?.ports ?? 0) > 0 };
    this.band = is;
    if (!was || !a || clock < was.clock || clock > was.clock + 2) return;
    const far = Math.hypot(a.x - ears.x, a.y - ears.y, a.z - ears.z) || 1;
    const at = { x: ears.x + (a.x / far) * 7, y: ears.y + (a.y / far) * 7, z: ears.z + (a.z / far) * 7 };
    const later = far / SOUND;
    const chord = (notes: number[], after: number, long: number, to = 1) => { for (const n of notes) kit.ring(at, { pitch: n, to: n * to, loud: 0.3, long, type: 'sawtooth', attack: 0.06, after: after + later }); };
    // Two notes on the horn, as if it were asking to come past.
    if (a.mood === 'comes' && was.mood !== 'comes') [chord([147, 185, 220], 0, 0.8), chord([110, 139, 165], 0.7, 1.7)];
    if (is.ports && !was.ports) for (let i = 0; i < 7; i++) kit.puff(at, { pitch: 800 - i * 30, to: 200, loud: 1.5, long: 0.09, type: 'lowpass', after: later + i * 0.13 });
    if (is.bangs > was.bangs) for (let i = 0; i < 7; i++) {
      const after = later + Math.random() * 0.25;
      kit.puff(at, { pitch: 420, to: 38, loud: 3.4, long: 0.9, type: 'lowpass', after });
      // And then the balls, going by.
      kit.ring({ x: ears.x + (Math.random() - 0.5) * 8, y: ears.y + 1, z: ears.z + Math.sign(a.z) * 3 }, { pitch: 1300 + Math.random() * 300, to: 380, loud: 0.12, long: 0.9, attack: 0.5, after: TUNING.raid.decorum.flies - 0.6 + Math.random() * 0.3 });
    }
    if (is.bags > was.bags) {
      kit.puff(at, { pitch: 900, to: 70, loud: 3, long: 0.5, type: 'lowpass', after: later });
      // A great deal of gas, leaving by a small hole.
      kit.ring(at, { pitch: 190, to: 520, loud: 0.4, long: 0.5, type: 'sawtooth', after: later + 0.15 });
      kit.ring(at, { pitch: 520, to: 70, loud: 0.4, long: 1.9, type: 'sawtooth', after: later + 0.6 });
    } else if (is.hurt > was.hurt) kit.puff(at, { pitch: 520, to: 180, loud: 1.1, long: 0.09, type: 'lowpass', after: later });
    if (a.mood === 'sinks' && was.mood !== 'sinks') chord([110, 139, 165], 1.4, 4, 0.45);
  }

  /** Bombs, guns, and the bay that the one is loaded in to be out of the way of the other. */
  private war(plane: Plane, ears: Spot, dt: number): void {
    const { kit } = this;
    const { clock, racks } = plane;
    const was = this.bombs;
    const is = { clock, doors: plane.doors, jams: racks.filter((r) => r.jam).length, holds: racks.filter((r) => r.holds >= 0 && r.wound >= 1).length, lit: plane.lit > (was?.lit ? 0.3 : 0.75), drops: plane.drops.length, near: plane.phase === 'flies' && Math.hypot(plane.x, plane.z) < (was?.near ? 4600 : 3700) };
    this.bombs = is;
    if (!was || clock < was.clock || clock > was.clock + 2) return;
    const passed = (at: number) => at <= clock && at > was.clock;
    const far = (x: number, z: number, y = 0) => Math.hypot(x - plane.x, y - plane.y, z - plane.z);
    const { context } = kit;
    // The flash comes first and the bang some seconds after, which `sound` sees to.
    const bang = (b: { x: number; z: number }, big: number) => {
      const own = context.createGain();
      own.gain.value = Math.min(1.5, Math.cbrt(big));
      own.connect(this.loud);
      sound(context, own, context.currentTime, far(b.x, b.z));
    };
    for (const d of plane.drops) for (const b of bangsOf(d)) if (passed(b.at)) bang(b, b.big);
    for (const { mark, at } of plane.downs) {
      const m = LANDMARKS[mark]!;
      const later = far(m.x, m.z) / SOUND;
      if (m.key === 'gasworks') for (const [i, t] of TANKS.entries()) if (passed(at + 0.25 + i * GOES)) bang(t, 0.55);
      if (m.key === 'clock') for (const [i, s] of STRIKES.entries()) if (passed(at + s + later)) {
        // Each a little flatter than the last, and the last not at all well.
        const pitch = 330 * 0.955 ** i;
        for (const [times, loud] of [[1, 0.5], [2.02, 0.26], [2.76, 0.2], [5.4, 0.08]] as const) kit.ring(BELOW, { pitch: pitch * times, to: pitch * times * (i === STRIKES.length - 1 ? 0.7 : 0.995), loud, long: 3.2 });
      }
      if (m.key === 'cheese' && passed(at + later + 1)) for (let k = 0; k < 14; k++) kit.puff(BELOW, { pitch: 900 + Math.random() * 1200, to: 300, loud: 0.3, long: 0.12, type: 'bandpass', after: Math.random() * 5 });
      // Rockets: a whistle for some, and a pop and a crackle for all.
      const since = clock - at - later;
      if (m.key === 'fireworks' && since > 1 && since < 62 && (this.pops -= dt) <= 0) {
        this.pops = (0.14 + Math.random() * 0.5) * (1 + since / 25);
        kit.puff(BELOW, { pitch: 420, to: 90, loud: 0.8, long: 0.22, type: 'lowpass' });
        if (Math.random() < 0.4) kit.ring(BELOW, { pitch: 900, to: 2300, loud: 0.05, long: 0.7, attack: 0.1 });
        for (let k = 0; k < 6; k++) kit.puff(BELOW, { pitch: 3000 + Math.random() * 2000, to: 1500, loud: 0.13, long: 0.04, type: 'bandpass', after: 0.2 + Math.random() * 0.8 });
      }
    }
    // Somebody down there has a handle to turn, and three of them start at once, or nearly.
    if (is.near && !was.near && !plane.been) for (const [i, top] of [430, 392, 466].entries()) for (let k = 0; k < 3; k++) {
      const after = i * 1.3 + k * 6.2;
      kit.ring({ x: BELOW.x + 2, y: BELOW.y, z: (i - 1) * 3 }, { pitch: 150, to: top, loud: 0.075, long: 3.3, type: 'sawtooth', attack: 0.9, after });
      kit.ring({ x: BELOW.x + 2, y: BELOW.y, z: (i - 1) * 3 }, { pitch: top, to: 160, loud: 0.075, long: 3.2, type: 'sawtooth', attack: 0.1, after: after + 2.9 });
    }
    // What the hills make of it, if they could be heard from up here, which for this they can.
    for (const d of plane.drops) {
      const score = scoreOf(d, plane.downs);
      if (!passed(score.at)) continue;
      const liked = verdict(score);
      if (liked < 0.5) {
        // One cough.
        for (const after of [1.2, 1.5]) kit.puff(BELOW, { pitch: 620, to: 260, loud: 0.9, long: 0.13, type: 'bandpass', after });
        continue;
      }
      for (let k = 0; k < 14 + liked * 9; k++) kit.puff({ ...BELOW, z: (Math.random() - 0.5) * 6 }, { pitch: 1500 + Math.random() * 900, to: 1100, loud: 0.06 + liked * 0.022, long: 0.035, type: 'bandpass', after: 0.4 + Math.random() ** 1.6 * (1.4 + liked * 0.35) });
      if (liked > 6.5) for (let k = 0; k < 9; k++) {
        const pitch = 330 + Math.random() * 330;
        kit.ring({ ...BELOW, z: (Math.random() - 0.5) * 6 }, { pitch, to: pitch * (1.25 + Math.random() * 0.3), loud: 0.035, long: 1.3 + Math.random(), type: 'sawtooth', attack: 0.25, after: 0.2 + Math.random() * 0.7 });
      } else if (liked < 3) for (let k = 0; k < 6; k++) kit.ring({ ...BELOW, z: (k - 3) }, { pitch: 250 + k * 17, to: 150 + k * 9, loud: 0.035, long: 1.5, type: 'sawtooth', attack: 0.2, after: 0.4 + k * 0.05 });
    }
    // Shells: a flat crack, near enough to hear at once.
    for (const s of plane.shells) if (passed(s.at)) {
      const off = far(s.x, s.z, s.y);
      const loud = Math.min(1, 45 / Math.max(20, off));
      const at = { x: ears.x + (s.x - plane.x) * 0.02, y: ears.y - 0.5, z: ears.z + (s.z - plane.z) * 0.02 };
      kit.puff(at, { pitch: 1500, to: 120, loud: 0.5 + loud * 3, long: 0.35, type: 'lowpass', after: off / SOUND });
      kit.puff(at, { pitch: 160, to: 45, loud: 0.4 + loud * 3, long: 0.7, type: 'lowpass', after: off / SOUND + 0.02 });
      // And bits of it, against her side.
      if (off < TUNING.raid.flak.tears * 1.6) for (let k = 0; k < 6; k++) kit.puff(at, { pitch: 2600, to: 800, loud: 0.6, long: 0.05, type: 'bandpass', after: 0.08 + Math.random() * 0.4 });
    }
    // The doors groan down and bang shut.
    const middle = { x: 1.4, y: -1.6, z: 0 };
    if (is.doors !== was.doors && (was.doors === 0 || was.doors === 1)) kit.creak(middle, 0.9);
    if (is.doors !== was.doors && (is.doors === 0 || is.doors === 1)) kit.puff(middle, { pitch: 210, to: 55, loud: 2.2, long: 0.3, type: 'lowpass' });
    if (is.drops > was.drops) {
      const { kind } = plane.drops.at(-1)!;
      kit.puff(middle, { pitch: 700, to: 200, loud: 1.4, long: 0.1, type: 'lowpass' });
      kit.ring(BELOW, { pitch: kind === 3 ? 900 : 1500, to: kind === 3 ? 120 : 420, loud: 0.16, long: 5, attack: 0.5, after: 0.5 });
      if (kind === 1) for (let k = 0; k < 7; k++) kit.ring(middle, { pitch: 700 + Math.random() * 500, to: 1100 - Math.random() * 600, loud: 0.12, long: 0.12, after: 0.1 + k * 0.19 + Math.random() * 0.1 });
    }
    for (const [i, r] of racks.entries()) {
      const at = { x: RACKS[i]!.x, y: 0.4, z: RACKS[i]!.side * 1.1 };
      // A ratchet for each on its way along the rail.
      if (r.holds >= 0 && r.wound < 1 && (this.rattle -= dt) <= 0) {
        this.rattle = 0.17;
        kit.puff(at, { pitch: 1900, to: 700, loud: 0.5, long: 0.035, type: 'bandpass' });
      }
      if (is.holds > was.holds && r.wound >= 1 && r.holds >= 0 && !r.jam && i === racks.findLastIndex((o) => o.wound >= 1 && o.holds >= 0)) kit.puff(at, { pitch: 900, to: 160, loud: 1.4, long: 0.14, type: 'lowpass' });
      if (is.jams > was.jams && r.jam) for (const after of [0, 0.13, 0.31]) kit.ring(at, { pitch: 520 - after * 300, to: 380, loud: 0.3, long: 0.35, after });
    }
    if (is.lit && !was.lit) kit.ring(ears, { pitch: 340, to: 350, loud: 0.05, long: 1.2, attack: 0.3 });
  }
}
