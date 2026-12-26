import { powerOf, running } from '../sim/flight.ts';
import { ENGINES } from '../sim/plane.ts';
import type { Plane } from '../sim/raid.ts';
import type { Kit } from './seasounds.ts';

type Spot = { x: number; y: number; z: number };
interface Drone { gain: GainNode; tones: OscillatorNode[]; filter: BiquadFilterNode }
interface Rush { gain: AudioParam; pitch: AudioParam }

/** Four engines, the air going by, and the holes it goes by. Listens to state, changes nothing. */
export class AirSounds {
  private readonly kit: Kit;
  private readonly drones: Drone[];
  private readonly wind: Rush;
  private readonly howl: Rush;
  private was: { clock: number; phase: Plane['phase']; gone: boolean[]; lit: boolean[]; runs: number } | null = null;
  private timbers = 3;
  private cough = 0;
  private quiet = true;

  constructor(kit: Kit) {
    this.kit = kit;
    const c = kit.context;
    this.drones = ENGINES.map(({ z }, i) => {
      const [gain, filter, side] = [c.createGain(), c.createBiquadFilter(), c.createStereoPanner()];
      gain.gain.value = 0;
      Object.assign(filter, { type: 'lowpass' });
      filter.frequency.value = 260;
      side.pan.value = Math.sign(z) * 0.35;
      filter.connect(gain).connect(side).connect(kit.out);
      // No two quite in tune, so that they beat against one another.
      const tones = [1, 2.01].map((times) => {
        const o = c.createOscillator();
        o.type = 'sawtooth';
        o.frequency.value = 40 * times + i;
        o.connect(filter);
        o.start();
        return o;
      });
      return { gain, tones, filter };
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
    this.was = null;
    if (this.quiet) return;
    this.quiet = true;
    for (const g of [...this.drones.map((d) => d.gain.gain), this.wind.gain, this.howl.gain]) g.setTargetAtTime(0, this.kit.context.currentTime, 0.3);
  }

  /** `outside` is on the end of a line. */
  fly(plane: Plane, holes: { x: number; y: number; z: number; pull: number }[], ears: Spot, outside: boolean, dt: number): void {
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
      d.gain.gain.setTargetAtTime(power * idle * (0.05 + near * 0.17) * (e.fit && Math.sin(clock * 23) > 0.6 ? 0.45 : 1), now, 0.06);
      d.filter.frequency.setTargetAtTime(130 + near * 420 + (e.fit ? 160 : 0), now, 0.2);
      if (e.fit || e.blaze) if ((this.cough -= dt) <= 0) {
        this.cough = 0.15 + Math.random() * 0.9;
        kit.puff(at, { pitch: 190, to: 60, loud: 1.1, long: 0.16, type: 'lowpass' });
      }
    }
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
    if ((this.timbers -= dt * (1 + Math.abs(plane.bank) * 4 + Math.abs(plane.climb) * 0.2 + (rolling ? 4 : 0))) <= 0) {
      this.timbers = 4 + Math.random() * 6;
      kit.creak({ x: ears.x + (Math.random() - 0.5) * 7, y: ears.y, z: Math.random() < 0.5 ? -1.5 : 1.5 }, 0.12 + Math.random() * 0.1);
    }
  }
}
