import { buoysOf, GATES } from '../sim/course.ts';
import { lightning } from '../sim/ocean.ts';
import { progress } from '../sim/pilot.ts';
import type { Ship } from '../sim/race.ts';
import { drawing, gusting, windAt, windFrom } from '../sim/sails.ts';
import { DECKS, FLOAT, SHIP } from '../sim/ship.ts';
import { TUNING } from '../tuning.ts';

type Spot = { x: number; y: number; z: number };

/** What audio.ts makes sounds with. */
export interface Kit {
  context: AudioContext;
  noise: AudioBuffer;
  out: AudioNode;
  puff(spot: Spot, o: { pitch: number; to?: number; q?: number; loud: number; long: number; type?: BiquadFilterType; after?: number }): void;
  ring(spot: Spot, o: { pitch: number; to?: number; loud: number; long: number; type?: OscillatorType; attack?: number; after?: number }, reach?: number): void;
  creak(spot: Spot, loud: number): void;
}

/** Things out at sea are heard from the side of our ship they are on, and from as far as they are, more or less. */
export function heardAt(ship: Pick<Ship, 'x' | 'z' | 'heading'>, x: number, z: number): Spot & { far: number } {
  const [dx, dz] = [x - ship.x, z - ship.z];
  const far = Math.max(1, Math.hypot(dx, dz));
  const near = Math.min(far, 14) / far;
  return { x: (dx * Math.cos(ship.heading) + dz * Math.sin(ship.heading)) * near, y: 2, z: (dz * Math.cos(ship.heading) - dx * Math.sin(ship.heading)) * near, far };
}

const MAST: Spot = { x: SHIP.mast.x, y: 6, z: 0 };
const BELLS = GATES.flatMap(buoysOf);
const over = (x: number, from: number, to: number) => Math.max(0, Math.min(1, (x - from) / (to - from)));

/** The weather, the sea and the ship in it. Listens to state, changes nothing. */
export class SeaSounds {
  private readonly kit: Kit;
  /** Everything that comes from outside goes through this, which dulls it below deck. */
  private readonly outside: BiquadFilterNode;
  private readonly wind: Layer;
  private readonly howl: Layer;
  private readonly waves: Layer;
  private readonly rain: Layer;
  private readonly roar: Layer;
  private was: { clock: number; pitch: number; falling: boolean; sail: number; brace: number; torn: boolean; gust: number; flash: number; rogue: number } | null = null;
  private timbers = 3;
  private flap = 0;
  private gull = 5;
  private bell = 1;
  private jeer = 4;
  private lap = 1;

  constructor(kit: Kit) {
    this.kit = kit;
    const c = kit.context;
    this.outside = c.createBiquadFilter();
    this.outside.type = 'lowpass';
    this.outside.frequency.value = 18_000;
    this.outside.connect(kit.out);
    const layer = (type: BiquadFilterType, pitch: number, q: number): Layer => {
      const source = c.createBufferSource();
      source.buffer = kit.noise;
      source.loop = true;
      const tone = c.createBiquadFilter();
      Object.assign(tone, { type });
      tone.frequency.value = pitch;
      tone.Q.value = q;
      const gain = c.createGain();
      gain.gain.value = 0;
      source.connect(tone).connect(gain).connect(this.outside);
      source.start(c.currentTime, Math.random() * 3);
      return { gain: gain.gain, pitch: tone.frequency };
    };
    this.wind = layer('bandpass', 260, 0.7);
    this.howl = layer('bandpass', 760, 11);
    this.waves = layer('lowpass', 420, 0.5);
    this.rain = layer('highpass', 2600, 0.4);
    this.roar = layer('lowpass', 150, 0.8);
  }

  private set(l: Layer, loud: number, pitch: number, slow = 0.25): void {
    const now = this.kit.context.currentTime;
    l.gain.setTargetAtTime(loud, now, slow);
    l.pitch.setTargetAtTime(pitch, now, slow);
  }

  /** Water about the piles of the dock, and ropes taking the strain. */
  dock(ears: Spot, dt: number): void {
    this.was = null;
    this.open(1);
    this.set(this.wind, 0.05, 240, 1);
    this.set(this.howl, 0, 700);
    this.set(this.rain, 0, 2600);
    this.set(this.roar, 0, 150);
    this.set(this.waves, 0.035, 380, 1);
    if ((this.lap -= dt) <= 0) {
      this.lap = 0.8 + Math.random() * 2.2;
      this.kit.puff({ x: ears.x + (Math.random() - 0.5) * 8, y: -1, z: 4 }, { pitch: 420 + Math.random() * 300, to: 240, loud: 0.12 + Math.random() * 0.12, long: 0.35, q: 1.4 });
    }
    if ((this.timbers -= dt) <= 0) {
      this.timbers = 7 + Math.random() * 9;
      this.kit.creak({ x: ears.x + (Math.random() - 0.5) * 12, y: 1, z: 6 }, 0.12);
    }
  }

  /** Nothing of the kind to be heard. */
  hush(): void {
    this.was = null;
    for (const l of [this.wind, this.howl, this.waves, this.rain, this.roar]) l.gain.setTargetAtTime(0, this.kit.context.currentTime, 0.3);
  }

  private open(much: number): void {
    this.outside.frequency.setTargetAtTime(380 * (18_000 / 380) ** much, this.kit.context.currentTime, 0.12);
  }

  /** `ears` is in the ship's coordinates. `wet` is with one's head under. */
  sail(ship: Ship, ears: Spot, wet: boolean, dt: number): void {
    const { kit } = this;
    const { clock, storm } = ship;
    const inside = ears.y < DECKS.top - 0.2 || ears.x < -5.2 && ears.y < DECKS.wheel - 0.2;
    const air = inside ? 0.62 : 1;
    this.open(inside ? 0.12 : 1);
    const { way, strong } = windAt(clock, storm, ship.gust);
    const gust = gusting(ship.gust, clock);
    // It comes and goes in long breaths of no particular length.
    const breath = 0.75 + 0.16 * Math.sin(clock * 0.61) + 0.13 * Math.sin(clock * 0.237 + 2) + 0.09 * Math.sin(clock * 1.73 + 1);
    const blow = over(strong, 0, 26) * 0.4 + storm * 0.6 + gust * 0.35;
    const alow = wet ? 0.15 : air;
    const aloft = 1 + over(ears.y, 4, 10) * 0.5;
    this.set(this.wind, (0.07 + blow * 0.25) * breath * alow * aloft, 190 + blow * 330 * breath);
    this.set(this.howl, (storm ** 1.6 * 0.3 + gust * 0.3) * breath ** 2 * alow * aloft, 460 + 620 * breath * (0.5 + storm * 0.6) + gust * 260, 0.4);
    const speed = over(ship.speed, 0, 9);
    this.set(this.waves, (0.07 + speed * 0.08 + storm * 0.13) * (0.8 + 0.25 * Math.sin(clock * 0.9)) * air, 300 + speed * 420 + storm * 380);
    this.set(this.rain, over(storm, 0.3, 0.85) * 0.1 * alow, inside ? 1500 : 2600);

    // A great wave is heard before it is felt.
    const { rogue } = ship;
    const due = rogue ? rogue.at - clock : 99;
    this.set(this.roar, due > 9 || due < -5 ? 0 : (due > 0 ? (1 - due / 9) ** 1.8 : 1 + due / 5) * 1.5 * (wet ? 0.6 : 1), 110 + (due > 0 ? over(due, 9, 0) * 240 : 200), 0.15);

    const was = this.was;
    const falling = !!was && ship.pitch < was.pitch - 1e-5;
    const flash = lightning(clock, storm);
    this.was = { clock, pitch: ship.pitch, falling, sail: ship.sail, brace: ship.brace, torn: !!ship.torn, gust: ship.gust?.id ?? 0, flash: flash?.id ?? was?.flash ?? -1, rogue: rogue?.id ?? 0 };
    if (!was || clock < was.clock) return;
    if (flash && flash.id !== was.flash) this.thunder(heardAt(ship, ship.x + Math.cos(flash.way) * flash.far, ship.z + Math.sin(flash.way) * flash.far), flash.far, inside || wet ? 0.7 : 1);

    // Her bow at the bottom of its fall, and the sea thrown off it.
    if (was.falling && !falling && ship.pitch < -0.02) {
      const hard = over(-ship.pitch, 0.02, 0.2) * (0.35 + 0.65 * storm) + speed * 0.12;
      const bow = { x: 10, y: FLOAT, z: (Math.random() - 0.5) * 4 };
      kit.puff(bow, { pitch: 150, to: 45, loud: 2.6 * hard, long: 0.55, type: 'lowpass' });
      if (!inside && !wet) kit.puff({ ...bow, y: 3 }, { pitch: 1100, to: 3200, loud: 0.9 * hard, long: 0.9, q: 0.5, after: 0.12 });
    }
    if (rogue && was.clock < rogue.at && clock >= rogue.at) {
      kit.puff({ x: ears.x, y: 3, z: 0 }, { pitch: 700, to: 90, loud: 3.4, long: 2.4, type: 'lowpass' });
      for (let i = 0; i < 3; i++) kit.creak({ x: -6 + i * 6, y: 1, z: 0 }, 0.55);
    }
    // Every timber in her, one at a time.
    if ((this.timbers -= dt * (1 + storm * 5 + Math.abs(ship.roll) * 6)) <= 0) {
      this.timbers = 5 + Math.random() * 7;
      kit.creak({ x: ears.x + (Math.random() - 0.5) * 9, y: ears.y - 0.5 + Math.random() * 2, z: Math.random() < 0.5 ? -3 : 3 }, (inside ? 0.17 : 0.11) + storm * 0.16);
    }
    this.canvas(ship, was, strong, windFrom(ship.heading, way), gust, dt);
    this.company(ship, storm, inside || wet, dt);
  }

  /** The sail: shaking when it is badly set, cracking in a squall, and going from top to bottom. */
  private canvas(ship: Ship, was: NonNullable<SeaSounds['was']>, strong: number, from: number, gust: number, dt: number): void {
    const { kit } = this;
    if (ship.torn && !was.torn) {
      kit.puff(MAST, { pitch: 3400, to: 700, loud: 3, long: 0.9, q: 0.7 });
      for (let i = 0; i < 14; i++) kit.puff(MAST, { pitch: 1500 + Math.random() * 2200, to: 800, loud: 1.2, long: 0.05, q: 2, after: 0.1 + i * 0.05 });
      kit.puff(MAST, { pitch: 260, to: 60, loud: 2.6, long: 0.5, type: 'lowpass', after: 0.75 });
    }
    const slack = ship.torn ? 0.8 : ship.sail * over(1 - drawing(ship.brace, from), 0.12, 0.6);
    const shake = Math.min(1, slack * over(strong, 0, 16) + gust * ship.sail * 0.5 + ship.fray * 0.5);
    if (shake > 0.05 && (this.flap -= dt * (3 + shake * 8)) <= 0) {
      this.flap = 0.6 + Math.random() * 0.8;
      kit.puff(MAST, { pitch: 300 + Math.random() * 260, to: 130, loud: 0.35 + shake * 1.5, long: 0.13, q: 0.8 });
      if (Math.random() < shake * 0.5) kit.puff(MAST, { pitch: 2300, to: 900, loud: 0.5 + shake, long: 0.05, q: 0.9 });
    }
    // Rope through blocks, and the yard on its ropes.
    if (Math.floor(ship.sail * 14) !== Math.floor(was.sail * 14)) {
      kit.ring({ ...MAST, y: 4 }, { pitch: 540 + Math.random() * 160, to: 760, loud: 0.09, long: 0.13, type: 'sawtooth', attack: 0.05 });
      kit.puff({ ...MAST, y: 3 }, { pitch: 900, to: 420, loud: 0.45, long: 0.2 });
    }
    if (Math.floor(ship.brace * 9) !== Math.floor(was.brace * 9)) kit.creak(MAST, 0.24);
    if (ship.gust && ship.gust.id !== was.gust) kit.puff({ x: 0, y: 8, z: 0 }, { pitch: 240, to: 1500, loud: 0.9, long: Math.max(1, Math.min(6, ship.gust.at - ship.clock)), q: 1.2 });
  }

  /** Whoever and whatever else is out here: gulls in fair weather, bells on the buoys, and gnomes. */
  private company(ship: Ship, storm: number, shut: boolean, dt: number): void {
    const { kit } = this;
    const dull = shut ? 0.35 : 1;
    if ((this.gull -= dt) <= 0) {
      this.gull = 9 + Math.random() * 17;
      if (storm < 0.35) {
        const at = { x: (Math.random() - 0.5) * 24, y: 11, z: (Math.random() - 0.5) * 24 };
        const calls = 2 + Math.floor(Math.random() * 4);
        for (let i = 0; i < calls; i++) {
          const [after, pitch] = [i * 0.34, 1050 - i * 45 + Math.random() * 60];
          kit.ring(at, { pitch: pitch * 0.8, to: pitch * 1.3, loud: 0.16 * dull, long: 0.13, type: 'sawtooth', attack: 0.04, after }, 6);
          kit.ring(at, { pitch: pitch * 1.3, to: pitch * 0.7, loud: 0.2 * dull, long: 0.26, type: 'sawtooth', attack: 0.03, after: after + 0.09 }, 6);
        }
      }
    }
    if ((this.bell -= dt * (0.7 + storm)) <= 0) {
      this.bell = 1.1 + Math.random() * 1.5;
      const near = BELLS.reduce((a, b) => (Math.hypot(a.x - ship.x, a.z - ship.z) < Math.hypot(b.x - ship.x, b.z - ship.z) ? a : b));
      const at = heardAt(ship, near.x, near.z);
      const loud = over(at.far, 130, 10) ** 2 * dull;
      if (loud > 0.01) for (const [times, l, long] of [[1, 0.34, 2.6], [2.02, 0.15, 1.7], [2.99, 0.1, 1.0], [4.21, 0.05, 0.5]] as const) kit.ring(at, { pitch: 622 * times, to: 619 * times, loud: l * loud, long }, 8);
    }
    const { gnomes } = ship;
    if (gnomes && (this.jeer -= dt) <= 0) {
      this.jeer = 5 + Math.random() * 7;
      const at = heardAt(ship, gnomes.x, gnomes.z);
      const loud = over(at.far, 80, 15) * dull;
      if (loud > 0.02) this.say(at, loud, progress(gnomes) > progress(ship));
    }
  }

  /** Gnomes, not in words: laughing when they are ahead of us, and complaining when they are not. */
  private say(at: Spot, loud: number, ahead: boolean): void {
    const base = 430 + Math.random() * 160;
    const many = ahead ? 5 : 3 + Math.floor(Math.random() * 3);
    for (let i = 0, after = 0; i < many; i++) {
      const long = ahead ? 0.11 : 0.12 + Math.random() * 0.16;
      const pitch = base * (ahead ? 1.35 - i * 0.07 : 1 + Math.random() * 0.4);
      this.kit.ring(at, { pitch, to: pitch * (ahead ? 0.86 : i === many - 1 ? 1.45 : 0.8 + Math.random() * 0.4), loud: 0.26 * loud, long, type: 'square', attack: 0.02, after }, 5);
      this.kit.ring(at, { pitch: pitch * 2.98, to: pitch * 2.5, loud: 0.1 * loud, long: long * 0.9, type: 'sawtooth', attack: 0.02, after }, 5);
      after += long + (ahead ? 0.05 : 0.03 + Math.random() * 0.05);
    }
  }

  /** It takes its time to get here, tears if it is near, and rolls away along the bottom of the sky. */
  private thunder(at: Spot, far: number, loud: number): void {
    const { kit } = this;
    const after = far / TUNING.ocean.lightning.sound;
    const near = over(far, 400, 160);
    const above = { ...at, y: 8 };
    if (near > 0) for (const [k, l] of [[0, 1], [0.07, 0.7], [0.19, 0.8], [0.27, 0.4]] as const) kit.puff(above, { pitch: 3800, to: 500, loud: 3.2 * l * near * loud, long: 0.16, q: 0.5, after: after + k });
    for (let i = 0, t = after + 0.05; i < 7; i++, t += 0.25 + Math.random() * 0.6) {
      const fades = (1 - i / 8) * (0.7 + Math.random() * 0.6);
      kit.puff(above, { pitch: 150 + near * 130 - i * 9, to: 38, loud: (4.5 + near * 3) * fades * loud, long: 1.3 + Math.random() * 1.4, type: 'lowpass', after: t });
    }
  }
}

interface Layer { gain: AudioParam; pitch: AudioParam }
