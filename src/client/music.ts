import { menace } from '../sim/hunter.ts';
import type { Level } from '../sim/level.ts';
import type { Player, Sub } from '../sim/world.ts';

/** Beats a minute with nothing wrong, and with everything wrong. */
const TEMPO = [106, 160] as const;
/** Sixteenths in a bar. */
const BAR = 16;
/** Seconds of music written ahead, so that a slow frame leaves no hole. */
const AHEAD = 0.28;

/** Roots and chords, a bar each, as piano key numbers. A minor, the way every warehouse liked it. */
const CHORDS: { root: number; notes: number[] }[] = [
  { root: 33, notes: [57, 60, 64, 67] }, { root: 33, notes: [57, 60, 64, 71] }, { root: 29, notes: [57, 60, 65, 69] }, { root: 31, notes: [55, 59, 62, 69] },
  { root: 38, notes: [57, 62, 65, 69] }, { root: 29, notes: [57, 60, 65, 67] }, { root: 33, notes: [57, 60, 64, 69] }, { root: 28, notes: [56, 59, 64, 68] },
];
/** The squelchy line: steps above the root, with slides and accents. */
const ACID: ({ up: number; hard?: boolean; slide?: boolean } | null)[] = [
  { up: 12, hard: true }, null, { up: 12 }, { up: 24, slide: true }, null, { up: 12 }, { up: 15, hard: true }, null,
  { up: 12 }, { up: 22, slide: true }, { up: 24 }, null, { up: 12, hard: true }, { up: 19, slide: true }, null, { up: 15 },
];
const ARP = [0, 2, 1, 3, 2, 0, 3, 1];
const STABS = [0, 3, 6, 10, 12];

const hertz = (key: number) => 440 * 2 ** ((key - 69) / 12);
const over = (x: number, from: number, to: number) => Math.max(0, Math.min(1, (x - from) / (to - from)));

/** How badly things are going for this goblin, 0 to 1. */
export function danger(level: Level, sub: Sub, self: Player): number {
  if (sub.trip.phase === 'dock' || sub.trip.result) return 0;
  let wet = 0;
  for (const [i, room] of level.rooms.entries()) wet += over(sub.levels[i]!, room.floor, room.floor + 2) / level.rooms.length;
  const woes = [
    Math.min(0.45, sub.leaks.length * 0.12),
    Math.min(0.8, wet * 1.7),
    menace(sub.hunter, sub.craft) * 0.85,
    over(sub.air, 0.35, 0.05) * 0.8,
    self.dead ? 0 : over(self.breath, 0.8, 0.15) * 0.85,
    sub.craft.strain * 0.4,
  ];
  return 1 - woes.reduce((calm, woe) => calm * (1 - Math.max(0, Math.min(1, woe))), 1);
}

export const tempoAt = (peril: number) => TEMPO[0] + (TEMPO[1] - TEMPO[0]) * Math.max(0, Math.min(1, peril));

/** A small techno band, made up as it goes: the worse things are, the faster it plays and the more of it joins in. */
export class Music {
  private readonly c: BaseAudioContext;
  private readonly noise: AudioBuffer;
  private readonly volume: GainNode;
  /** Everything but the drums, which steps back at every kick. */
  private readonly pumped: GainNode;
  private readonly echo: GainNode;
  private readonly delay: DelayNode;
  private readonly acidTone: BiquadFilterNode;
  private readonly acid: OscillatorNode;
  private readonly acidGain: GainNode;
  private next = 0;
  private step = 0;
  /** Smoothed danger: quick to rise, slow to forgive. */
  peril = 0;

  constructor(c: BaseAudioContext, noise: AudioBuffer, out: AudioNode) {
    this.c = c;
    this.noise = noise;
    this.volume = c.createGain();
    this.volume.gain.value = 0;
    this.volume.connect(out);
    this.pumped = c.createGain();
    this.pumped.connect(this.volume);
    this.echo = c.createGain();
    this.delay = c.createDelay(1.5);
    const again = c.createGain();
    again.gain.value = 0.42;
    const dull = c.createBiquadFilter();
    dull.type = 'lowpass';
    dull.frequency.value = 2600;
    this.echo.connect(this.delay).connect(dull).connect(again).connect(this.delay);
    dull.connect(this.pumped);

    this.acid = c.createOscillator();
    this.acid.type = 'sawtooth';
    this.acidTone = c.createBiquadFilter();
    this.acidTone.type = 'lowpass';
    this.acidTone.Q.value = 15;
    this.acidTone.frequency.value = 200;
    this.acidGain = c.createGain();
    this.acidGain.gain.value = 0;
    this.acid.connect(this.acidTone).connect(this.acidGain).connect(this.pumped);
    this.acidGain.connect(this.echo);
    this.acid.start();
  }

  /** `loud` 0 to 1. Fades over `seconds`. */
  level(loud: number, seconds = 0.3): void {
    this.volume.gain.setTargetAtTime(loud * 0.42, this.c.currentTime, seconds / 3);
  }

  /** Write whatever falls due before `now` plus a little. */
  play(target: number, dt: number, now = this.c.currentTime): void {
    this.peril += (target - this.peril) * (1 - Math.exp(-dt / (target > this.peril ? 1.6 : 7)));
    // After a pause, carry on from here instead of cramming in what was missed.
    if (this.next < now) this.next = now + 0.04;
    while (this.next < now + AHEAD) {
      const sixteenth = 15 / tempoAt(this.peril);
      this.write(this.next, this.step, sixteenth);
      this.next += sixteenth;
      this.step++;
    }
  }

  private write(at: number, step: number, long: number): void {
    const { peril } = this;
    const beat = step % BAR;
    const bar = Math.floor(step / BAR);
    const chord = CHORDS[bar % CHORDS.length]!;
    // Every so often most of it drops out for half a bar, and crashes back in.
    const hole = bar % 8 === 7 && beat >= 8;
    const swing = step % 2 ? long * 0.12 * (1 - peril) : 0;
    const t = at + swing;
    if (beat === 0) {
      this.delay.delayTime.setTargetAtTime(long * 3, at, 0.05);
      this.pad(at, chord.notes, long * BAR, peril);
      if (bar % 8 === 0 && bar && peril > 0.25) this.hiss(at, 5200, 1.4, 0.22);
    }

    // Drums.
    if (beat % 4 === 0 && !(hole && peril < 0.7)) this.kick(at, 0.5 + 0.45 * over(peril, 0.05, 0.4), 0.45 + 0.55 * over(peril, 0, 0.3));
    if (hole && peril >= 0.7 && beat % 2 === 0) this.kick(at, 0.6, 0.8);
    if (beat % 4 === 2) this.hiss(t, 8200, 0.05 + 0.13 * over(peril, 0.3, 0.6), 0.24 + 0.2 * peril);
    else if (peril > 0.18) this.hiss(t, 9600, 0.028, 0.1 + 0.13 * peril);
    if (beat % 8 === 4 && peril > 0.22) for (const n of [0, 0.012, 0.025]) this.hiss(at + n, 1700, n === 0.025 ? 0.16 : 0.012, 0.6 * over(peril, 0.15, 0.45), 1.1);
    // A roll of snares up to the top of the eighth bar.
    if (hole && peril > 0.4) this.hiss(t, 2100, 0.07, 0.12 + 0.05 * (beat - 8), 0.9);

    // Bass: off the beat, and in sixteenths once things are bad.
    if (!hole && (beat % 4 === 2 || (peril > 0.55 && beat % 4 !== 0))) this.bass(t, chord.root + (beat === 14 ? 12 : 0), long * 0.9, beat % 4 === 2 ? 0.42 : 0.3);

    // A plucked tune, thinning as the squelch takes over.
    if (step % 2 === 0 || bar % 4 === 3) {
      const which = ARP[(step + bar) % ARP.length]!;
      this.pluck(t, chord.notes[which]! + (beat % 8 >= 6 ? 24 : 12), 0.13 * (1 - 0.6 * over(peril, 0.4, 0.8)), 900 + 1700 * peril);
    }

    this.squelch(t, ACID[beat]!, chord.root, long, over(peril, 0.3, 0.55), bar);
    if (peril > 0.62 && STABS.includes(beat) && bar % 2 === 1) this.stab(t, chord.notes, 0.13 * over(peril, 0.55, 0.85));
    if (peril > 0.8 && beat === 0 && bar % 2 === 0) this.siren(at, long * BAR, 0.05 * over(peril, 0.75, 1));
  }

  private shaped(at: number, loud: number, long: number, to: AudioNode, attack = 0.003): GainNode {
    const g = this.c.createGain();
    g.gain.setValueAtTime(0.0001, at);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, loud), at + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, at + Math.max(long, attack + 0.01));
    g.connect(to);
    return g;
  }

  private tone(type: OscillatorType, pitch: number, at: number, long: number, to: AudioNode, detune = 0): OscillatorNode {
    const o = this.c.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(pitch, at);
    o.detune.value = detune;
    o.connect(to);
    o.start(at);
    o.stop(at + long + 0.05);
    return o;
  }

  private filter(type: BiquadFilterType, pitch: number, q: number, to: AudioNode): BiquadFilterNode {
    const f = this.c.createBiquadFilter();
    f.type = type;
    f.frequency.value = pitch;
    f.Q.value = q;
    f.connect(to);
    return f;
  }

  private kick(at: number, loud: number, snap: number): void {
    const o = this.tone('sine', 60 + 130 * snap, at, 0.3, this.shaped(at, loud, 0.3, this.volume));
    o.frequency.exponentialRampToValueAtTime(47, at + 0.075);
    const g = this.pumped.gain;
    g.setTargetAtTime(1 - 0.6 * loud, at, 0.006);
    g.setTargetAtTime(1, at + 0.06, 0.07);
  }

  private hiss(at: number, pitch: number, long: number, loud: number, q = 0.7): void {
    if (loud < 0.004) return;
    const s = this.c.createBufferSource();
    s.buffer = this.noise;
    s.connect(this.filter(q > 0.8 ? 'bandpass' : 'highpass', pitch, q, this.shaped(at, loud, long, this.volume, 0.001)));
    s.start(at, (at * 7.3) % 2, long + 0.05);
  }

  private bass(at: number, key: number, long: number, loud: number): void {
    const f = this.filter('lowpass', 500, 3, this.shaped(at, loud, long, this.pumped));
    f.frequency.setValueAtTime(300 + 900 * this.peril, at);
    f.frequency.exponentialRampToValueAtTime(130, at + long);
    this.tone('square', hertz(key), at, long, f);
    this.tone('sawtooth', hertz(key), at, long, f, 9);
  }

  private pluck(at: number, key: number, loud: number, bright: number): void {
    const g = this.shaped(at, loud, 0.24, this.pumped);
    g.connect(this.echo);
    const f = this.filter('lowpass', bright, 5, g);
    f.frequency.setValueAtTime(bright * 1.8, at);
    f.frequency.exponentialRampToValueAtTime(bright * 0.4, at + 0.2);
    this.tone('sawtooth', hertz(key), at, 0.24, f, -5);
    this.tone('square', hertz(key), at, 0.24, f, 6);
  }

  private pad(at: number, notes: number[], long: number, peril: number): void {
    const g = this.c.createGain();
    const loud = 0.05 * (1 - 0.45 * peril);
    g.gain.setValueAtTime(0.0001, at);
    g.gain.linearRampToValueAtTime(loud, at + long * 0.3);
    g.gain.setValueAtTime(loud, at + long * 0.8);
    g.gain.linearRampToValueAtTime(0.0001, at + long * 1.12);
    g.connect(this.pumped);
    const f = this.filter('lowpass', 700, 1.5, g);
    f.frequency.setValueAtTime(420 + 500 * peril, at);
    f.frequency.linearRampToValueAtTime(1300 + 900 * peril, at + long * 0.6);
    f.frequency.linearRampToValueAtTime(420, at + long * 1.1);
    for (const key of notes) for (const detune of [-11, 9]) this.tone('sawtooth', hertz(key), at, long * 1.12, f, detune);
  }

  private squelch(at: number, note: (typeof ACID)[number], root: number, long: number, loud: number, bar: number): void {
    const g = this.acidGain.gain;
    if (!note || loud <= 0) return void g.setTargetAtTime(0, at, 0.02);
    const pitch = hertz(root + note.up);
    if (note.slide) this.acid.frequency.setTargetAtTime(pitch, at, long * 0.25);
    else this.acid.frequency.setValueAtTime(pitch, at);
    // The knob nobody at a rave could leave alone.
    const turned = 0.5 - 0.5 * Math.cos(((bar % 8) / 8) * Math.PI * 2);
    const f = this.acidTone.frequency;
    f.setValueAtTime((note.hard ? 2300 : 1300) * (0.5 + turned) * (0.6 + 0.6 * this.peril), at);
    f.setTargetAtTime(220 + 260 * turned, at + 0.005, long * 0.55);
    g.setTargetAtTime(loud * (note.hard ? 0.17 : 0.12), at, 0.003);
    g.setTargetAtTime(0, at + long * 0.8, 0.02);
  }

  private stab(at: number, notes: number[], loud: number): void {
    const g = this.shaped(at, loud, 0.2, this.pumped);
    g.connect(this.echo);
    const f = this.filter('lowpass', 3400, 2, g);
    for (const key of notes.slice(0, 3)) for (const detune of [-14, 0, 13]) this.tone('sawtooth', hertz(key + 12), at, 0.2, f, detune);
  }

  private siren(at: number, long: number, loud: number): void {
    const f = this.filter('bandpass', 1200, 2, this.shaped(at, loud, long, this.pumped, long * 0.6));
    const o = this.tone('sawtooth', hertz(69), at, long, f);
    o.frequency.linearRampToValueAtTime(hertz(81), at + long * 0.8);
    this.tone('sawtooth', hertz(69), at, long, f, 22).frequency.linearRampToValueAtTime(hertz(81), at + long * 0.8);
  }
}
