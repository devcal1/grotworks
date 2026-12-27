import { TUNING } from '../tuning.ts';
import { dreadOf } from '../sim/giant.ts';
import { awayFrom } from '../sim/hunter.ts';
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
/** The funk: a slapped bass, in steps above the root, with popped octaves and dead notes (x). Two bars that answer each other. */
const SLAP: (number | 'x' | null)[][] = [
  [0, null, 'x', 0, null, null, 12, null, 'x', 0, null, 10, 12, null, 7, null],
  [0, null, 'x', 0, null, null, 12, 'x', null, 3, null, 5, null, 'x', 7, 10],
];
const FUNK_KICK = [[0, 7, 10], [0, 3, 10, 13]];
/** Where the clavinet chops, and how hard. */
const CHOPS: Record<number, number> = { 2: 0.6, 3: 1, 6: 1, 9: 0.6, 11: 0.8, 14: 1 };
/** Bars of the boss's riff, in half steps above a low E, and the chords that stand over it. */
const RIFF = [[0, 0, 12, 0, 1, 0, 12, 0, 0, 0, 12, 0, 3, 1, 0, 1], [0, 0, 12, 0, 1, 0, 12, 0, 6, 0, 5, 0, 3, 0, 1, 0]];
const DOOM = [[52, 55, 59], [53, 57, 60], [52, 55, 59], [50, 53, 58]];
const DIRGE: (number | null)[] = [76, null, null, 77, null, null, 76, null, 72, null, null, 71, null, null, 70, null];
/** Bars of calm before the band takes a rest, and how long that is. */
const PLAYS = [26, 44] as const;
const RESTS = [14, 22] as const;
const ARP = [0, 2, 1, 3, 2, 0, 3, 1];
const STABS = [0, 3, 6, 10, 12];

/** Triplets in a bar of the shanty, which goes along in twelves, as anybody walking round a windlass does. */
const REEL = 12;
/** The shanty: a verse of four bars that one sings and a chorus of four that they all do, as keys and how many triplets each lasts. 0 is a breath. */
const SHANTY: [number, number][][] = [
  [[69, 2], [69, 1], [72, 2], [72, 1], [76, 3], [76, 2], [74, 1]], [[74, 2], [71, 1], [67, 2], [71, 1], [74, 3], [0, 3]],
  [[69, 2], [69, 1], [72, 2], [74, 1], [76, 2], [79, 1], [76, 3]], [[74, 2], [72, 1], [71, 2], [67, 1], [69, 3], [0, 3]],
  [[81, 3], [81, 2], [79, 1], [77, 2], [79, 1], [81, 3]], [[79, 2], [76, 1], [72, 2], [76, 1], [79, 3], [0, 3]],
  [[74, 2], [76, 1], [77, 2], [76, 1], [74, 2], [71, 1], [67, 2], [71, 1]], [[72, 2], [71, 1], [68, 2], [71, 1], [69, 3], [0, 3]],
];
/** Under it: the bass's note and the chord of each half bar. */
const HAULED: { root: number; notes: number[] }[][] = ([
  ['Am', 'Am'], ['G', 'G'], ['Am', 'C'], ['Em', 'Am'], ['F', 'F'], ['C', 'C'], ['G', 'G'], ['E', 'Am'],
] as const).map((bar) => bar.map((name) => ({ Am: { root: 33, notes: [57, 60, 64] }, G: { root: 31, notes: [55, 59, 62] }, C: { root: 36, notes: [55, 60, 64] }, Em: { root: 28, notes: [55, 59, 64] }, F: { root: 29, notes: [57, 60, 65] }, E: { root: 28, notes: [56, 59, 64] } })[name]));

/** The march, for the raids: brisk, brassy, and a little too pleased with itself. Eight bars, as keys and how many sixteenths each lasts. */
const MARCH: [number, number][][] = [
  [[67, 3], [67, 1], [70, 2], [67, 2], [74, 4], [70, 4]], [[72, 3], [70, 1], [69, 2], [70, 2], [67, 6], [0, 2]],
  [[67, 3], [67, 1], [70, 2], [74, 2], [79, 4], [77, 4]], [[75, 3], [74, 1], [72, 2], [69, 2], [74, 6], [0, 2]],
  [[79, 6], [77, 2], [75, 4], [74, 4]], [[77, 6], [75, 2], [74, 4], [72, 4]],
  [[75, 3], [74, 1], [72, 2], [70, 2], [69, 2], [70, 2], [72, 2], [69, 2]], [[67, 4], [62, 2], [66, 2], [67, 4], [0, 4]],
];
/** Under it, for each half bar. */
const MARCHED: { root: number; notes: number[] }[][] = ([
  ['Gm', 'Gm'], ['F', 'Gm'], ['Gm', 'Gm'], ['Cm', 'D'], ['Eb', 'Eb'], ['Bb', 'Bb'], ['Cm', 'D'], ['D', 'Gm'],
] as const).map((bar) => bar.map((name) => ({ Gm: { root: 31, notes: [55, 58, 62] }, F: { root: 29, notes: [57, 60, 65] }, Cm: { root: 36, notes: [55, 60, 63] }, D: { root: 38, notes: [54, 57, 62] }, Eb: { root: 39, notes: [55, 58, 63] }, Bb: { root: 34, notes: [53, 58, 62] } })[name]));
/** Beats a minute of it. */
export const marchAt = (wild: number) => 112 + 40 * wild;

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
    dreadOf(sub) * 0.85,
    over(sub.air, 0.35, 0.05) * 0.8,
    sub.pack.mood === 'hunting' ? 0.35 : 0,
    self.dead ? 0 : over(self.breath, 0.8, 0.15) * 0.85,
    sub.craft.strain * 0.4,
    sub.plane?.decorum ? { comes: 0.3, busy: 0.45, seeks: 0.2, goes: 0, sinks: 0 }[sub.plane.decorum.mood] : 0,
    Math.min(0.75, sub.fires.reduce((sum, f) => sum + 0.12 + f.size * 0.2, 0)),
  ];
  return 1 - woes.reduce((calm, woe) => calm * (1 - Math.max(0, Math.min(1, woe))), 1);
}

/** What the band has to go by. */
export interface Mood {
  peril: number;
  /** How near the hunter is while it is about, 0 to 1. It starts above 0 as soon as it comes. */
  shark: number;
  /** It has made up its mind. */
  boss: boolean;
  /** At sea, where quiet has something to be filled with. */
  sea: boolean;
  /** Is it the ship they are going in? She has a tune of her own, and the weather is in it. */
  sails: boolean;
  storm: number;
  /** Is it the aeroplane? That has a march, and `gentry` is whether the *Decorum* is there to spoil it. */
  flies?: boolean;
  gentry?: boolean;
}

/** How close the two notes creep for the giant, whatever it is about. It has no theme: everybody is holding their breath. */
const VAST: Record<Sub['giant']['mood'], number> = { away: 0, curious: 0.3, hunting: 0.75, holding: 1, losing: 0.2 };

export function moodOf(level: Level, sub: Sub, self: Player): Mood {
  const { hunter, trip } = sub;
  const sea = trip.phase !== 'dock' && !trip.result;
  const about = sea && hunter.mood !== 'away';
  // Whoever is outside hears it by how near it is to them.
  const far = about ? Math.min(awayFrom(hunter, sub.craft), self.out ? awayFrom(hunter, self) : Infinity) : Infinity;
  const near = about ? 0.12 + 0.88 * over(far, TUNING.hunter.arriveFrom * 0.8, 14) : 0;
  // The small ones count too, for whoever is out there with them.
  const small = self.out && !self.dead ? sub.sharks.reduce((most, s) => (s.mood === 'leaving' ? most : Math.max(most, 0.25 + 0.65 * over(awayFrom(s, self), 24, 4))), 0) : 0;
  const pack = self.out && !self.dead && (sub.pack.mood === 'curious' || sub.pack.mood === 'hunting') ? sub.pack.fish.reduce((most, f) => Math.max(most, 0.2 + 0.6 * over(awayFrom(f, self), 24, 4)), 0) : 0;
  return { peril: danger(level, sub, self), shark: Math.max(small, pack, sea ? VAST[sub.giant.mood] : 0, hunter.mood === 'losing' ? near * 0.6 : near), boss: about && (hunter.mood === 'hunting' || hunter.act === 'lunge'), sea, sails: trip.mission === 'race', flies: trip.mission === 'raid', gentry: !!sub.plane?.decorum && sub.plane.decorum.mood !== 'sinks', storm: sea ? sub.ship?.storm ?? 0 : 0 };
}

export type Tune = 'funk' | 'shanty' | 'march' | 'rest' | 'shark' | 'boss';

/** Chooses what to play, a beat at a time. Trouble cuts in at once; peace has to last. */
export class Leader {
  tune: Tune = 'funk';
  private beats = 0;
  private quiet = 0;
  private long: number;
  private readonly random: () => number;

  constructor(random: () => number = Math.random) {
    this.random = random;
    this.long = this.between(PLAYS);
  }

  private between([a, b]: readonly [number, number]): number { return Math.round(a + (b - a) * this.random()); }

  /** Call on every beat. `bar` is whether it is the first of a bar. */
  beat({ peril, shark, boss, sea, sails, storm, flies }: Mood, bar: boolean): Tune {
    this.beats++;
    const own: Tune = sails ? 'shanty' : flies ? 'march' : 'funk';
    const foe: Tune | null = boss ? 'boss' : shark > 0 ? 'shark' : null;
    // Worse at once; better only at a bar line, once it has had a few bars.
    const worse = foe === 'boss' ? this.tune !== 'boss' : foe === 'shark' && this.tune !== 'boss' && this.tune !== 'shark';
    if (worse) return this.to(foe!);
    if (this.tune === 'boss' || this.tune === 'shark') {
      if (foe !== this.tune && bar && this.beats >= 16) this.to(foe ?? own);
      return this.tune;
    }
    const calm = sea && peril < 0.12 && storm < 0.3;
    if (this.tune === 'rest') {
      if (!calm || (bar && this.beats >= this.long * 4)) {
        this.to(own);
        this.long = this.between(PLAYS);
      }
      return this.tune;
    }
    if (this.tune !== own && bar) return this.to(own);
    this.quiet = calm ? this.quiet + 1 : 0;
    if (bar && this.quiet >= this.long * 4) {
      this.to('rest');
      this.long = this.between(RESTS);
    }
    return this.tune;
  }

  private to(tune: Tune): Tune {
    this.beats = this.quiet = 0;
    return this.tune = tune;
  }
}

/** How wild the shanty has gone, 0 to 1: with the weather, or with whatever else is wrong. */
export const wildness = ({ storm, peril }: Pick<Mood, 'storm' | 'peril'>) => 1 - (1 - over(storm, 0.15, 1) * 0.85) * (1 - over(peril, 0.1, 1) * 0.8);
/** Beats a minute of it. */
export const reelAt = (wild: number) => 94 + 62 * wild;

export const tempoAt = (peril: number) => TEMPO[0] + (TEMPO[1] - TEMPO[0]) * Math.max(0, Math.min(1, peril));

/**
 * A small band, made up as it goes. Funk while all is well, turning to techno as things go wrong: the
 * worse they are, the faster it plays and the more of it joins in. The hunter has two tunes of its own.
 * In the aeroplane it is a march. On the ship they play a shanty instead, which starts as a stroll round the windlass and ends as a brawl.
 */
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
  readonly leader: Leader;
  private shark = 0;
  private wild = 0;
  /** Which of the shark's two notes comes next. */
  private second = false;

  constructor(c: BaseAudioContext, noise: AudioBuffer, out: AudioNode, random?: () => number) {
    this.leader = new Leader(random);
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
  play(mood: Mood, dt: number, now = this.c.currentTime): void {
    const target = mood.peril;
    this.shark += (mood.shark - this.shark) * (1 - Math.exp(-dt / 0.8));
    this.peril += (target - this.peril) * (1 - Math.exp(-dt / (target > this.peril ? 1.6 : 7)));
    const wild = wildness(mood);
    this.wild += (wild - this.wild) * (1 - Math.exp(-dt / (wild > this.wild ? 2.5 : 8)));
    // After a pause, carry on from here instead of cramming in what was missed.
    if (this.next < now) this.next = now + 0.04;
    while (this.next < now + AHEAD) {
      const before = this.leader.tune;
      const [beat, bar] = before === 'shanty' ? [3, REEL] : [4, BAR];
      if (this.step % beat === 0) this.leader.beat(mood, this.step % bar === 0);
      const { tune } = this.leader;
      if (tune !== before) this.turn(before, tune);
      const tempo = tune === 'boss' ? 138 + 14 * this.peril : tune === 'shark' ? 96 + 54 * this.shark : tempoAt(this.peril);
      const sixteenth = 15 / tempo;
      if (tune === 'shanty') {
        const triplet = 20 / reelAt(this.wild);
        this.haul(this.next, this.step, triplet);
        this.next += triplet;
        this.step++;
        continue;
      }
      if (tune === 'march') {
        const sixteenth = 15 / marchAt(this.wild);
        this.strut(this.next, this.step, sixteenth, !!mood.gentry);
        this.next += sixteenth;
        this.step++;
        continue;
      }
      if (tune === 'boss') this.fight(this.next, this.step, sixteenth);
      else if (tune === 'shark') this.creep(this.next, this.step, sixteenth);
      else if (tune === 'rest') this.drift(this.next, this.step, sixteenth);
      else this.write(this.next, this.step, sixteenth);
      this.next += sixteenth;
      this.step++;
    }
  }

  /** From one tune to another. New ones start from the top. */
  private turn(from: Tune, to: Tune): void {
    this.acidGain.gain.setTargetAtTime(0, this.next, 0.02);
    // Into a rest the last chord just rings; everything else starts with a crash.
    if (from === 'shanty') this.step = 0;
    if (to !== 'rest') {
      this.step = 0;
      this.hiss(this.next, 4200, to === 'boss' ? 2.4 : 1.2, to === 'shark' ? 0.08 : 0.26);
    }
    if (to === 'shark' || to === 'boss') this.second = false;
    if (to === 'boss') this.drum(this.next, 46, 1.1, 1.4);
    if (from === 'rest') for (const n of [0, 0.09]) this.snare(this.next + n, 0.4);
  }

  /** The band rests: long soft chords, and now and then a note like light on glass. */
  private drift(at: number, step: number, long: number): void {
    const bar = Math.floor(step / BAR);
    const chord = CHORDS[Math.floor(bar / 2) % CHORDS.length]!;
    if (step % (BAR * 4) === 0) this.pad(at, chord.notes, long * BAR * 3.2, 0, 0.034);
    if (step % 8 === 0 && (step * 7919) % 5 < 1) {
      const g = this.shaped(at, 0.05, 2.6, this.pumped, 0.02);
      g.connect(this.echo);
      const key = chord.notes[(step / 8) % 4]! + 24;
      this.tone('sine', hertz(key), at, 2.6, g);
      this.tone('sine', hertz(key) * 2.01, at, 0.9, this.shaped(at, 0.012, 0.9, this.pumped, 0.01));
    }
  }

  /** Two low notes, a half step apart. The nearer it is, the less time there is between them. */
  private creep(at: number, step: number, long: number): void {
    const near = this.shark;
    // Far off, a pair and then a long wait; close by, no waiting at all.
    const due = near < 0.3 ? step % 32 === 0 || step % 32 === 4 : near < 0.5 ? step % 16 === 0 || step % 16 === 3 || step % 16 === 8 || step % 16 === 11 : near < 0.72 ? step % 4 === 0 : step % 2 === 0;
    if (due) {
      const key = 28 + Number(this.second);
      const hard = 0.42 + 0.4 * near;
      this.bow(at, key, Math.min(0.62, long * (near < 0.5 ? 3.4 : near < 0.72 ? 3 : 1.7)), hard * (this.second ? 0.85 : 1), 520 + 800 * near);
      if (near > 0.5 && !this.second) this.drum(at, 52, 0.35 * near, 0.4);
      this.second = !this.second;
    }
    // Something shivering above, that will not settle.
    if (step % 32 === 0) this.shiver(at, [64, 65, 71], long * 32, 0.018 + 0.05 * near);
    if (near > 0.6 && step % 32 === 24) for (const key of [52, 53, 58]) this.bow(at, key, long * 6, 0.13 * near, 1500);
    if (this.peril > 0.6 && step % 4 === 0) this.kick(at, 0.5, 0.5);
  }

  /** It has made up its mind: heavy drums, a driving riff on the same two notes, and an organ over the top. */
  private fight(at: number, step: number, long: number): void {
    const beat = step % BAR;
    const bar = Math.floor(step / BAR);
    const chord = DOOM[bar % DOOM.length]!;
    if (beat === 0) {
      this.pad(at, chord.flatMap((k) => [k, k + 12]), long * BAR, 0.8, 0.05);
      if (bar % 4 === 0) this.toll(at);
      this.delay.delayTime.setTargetAtTime(long * 3, at, 0.05);
    }
    if (beat % 4 === 0) this.kick(at, 0.95, 0.9);
    if (beat % 8 === 4) this.snare(at, 0.62);
    // Great drums rolling up to each second bar.
    if ([3, 6, 11].includes(beat)) this.drum(at, 62 + beat * 2, 0.5, 0.35);
    if (bar % 2 === 1 && beat >= 12) this.drum(at, 110 - (beat - 12) * 16, 0.62, 0.3);
    this.hiss(at, 9000, 0.03, beat % 4 === 2 ? 0.3 : 0.14);
    this.bass(at, 28 + RIFF[bar % 2]![beat]!, long * 0.85, beat % 4 === 0 ? 0.4 : 0.3);
    if ([0, 3, 6].includes(beat) && bar % 2 === 0) this.stab(at, chord.map((k) => k - 12), 0.12);
    const note = bar % 4 >= 2 ? DIRGE[beat] : null;
    if (note) {
      const g = this.shaped(at, 0.1, long * 3.4, this.pumped, 0.02);
      g.connect(this.echo);
      const f = this.filter('lowpass', 1900, 1, g);
      for (const [type, detune] of [['sawtooth', -9], ['square', 8]] as const) this.tone(type, hertz(note - (bar % 8 >= 6 ? 0 : 12)), at, long * 3.4, f, detune);
    }
    if (this.peril > 0.75 && beat === 0 && bar % 4 === 2) this.siren(at, long * BAR, 0.04);
  }

  /**
   * The shanty. A squeezebox and a stamping foot to begin with, and a whistle for the tune. As it blows up, a
   * fiddle takes the tune and will not leave it alone, the feet turn to a kick drum, and the squelch comes aboard.
   */
  private haul(at: number, step: number, long: number): void {
    const { wild } = this;
    const beat = step % REEL;
    const bar = Math.floor(step / REEL);
    const [verse, round] = [bar % 8, Math.floor(bar / 8)];
    const { root, notes } = HAULED[verse]![beat < 6 ? 0 : 1]!;
    const chorus = verse >= 4;
    // Nobody stamps exactly together.
    const t = at + (beat % 3 === 2 ? long * 0.12 * (1 - wild) : 0);
    if (beat === 0) this.delay.delayTime.setTargetAtTime(long * 2, at, 0.05);

    if (beat % 6 === 0) wild > 0.45 ? this.kick(at, 0.7 + 0.25 * wild, 0.4 + 0.5 * wild) : this.drum(at, 58, 0.55 + 0.3 * wild, 0.24);
    if (beat % 6 === 3) {
      this.snare(at, 0.24 + 0.3 * wild);
      if (chorus) for (const n of [0.004, 0.017, 0.03]) this.hiss(at + n, 1500, 0.04, 0.16, 1.1);
      if (wild > 0.6) this.kick(at, 0.7, 0.8);
    }
    this.hiss(t, 7600, 0.03, (beat % 3 === 0 ? 0.05 : beat % 3 === 2 ? 0.1 : 0.02) * (0.5 + wild));
    // A roll round into every fourth bar, over more and more of it.
    if (verse % 4 === 3 && beat >= 12 - Math.round(3 + wild * 6)) this.drum(at, 128 - (beat % 6) * 11, 0.2 + 0.34 * wild, 0.22);

    if (beat % 6 === 0) this.slap(t, root, long * 1.4, false, false);
    else if (beat % 6 === 3) this.slap(t, root + (beat === 9 ? 12 : 7), long * 1.3, false, wild > 0.3);
    else if (beat % 6 === 5 && wild > 0.25) this.slap(t, root + 12, long * 0.7, bar % 2 === 1, true);
    // The squeezebox, in between everybody's feet.
    if (beat % 3 === 2 || wild > 0.5 && beat % 3 === 1) this.squeeze(t, notes, long * 0.95, 0.055 + 0.03 * wild);
    if (beat === 0) this.pad(at, notes, long * REEL, wild, 0.022);

    for (let i = 0, from = 0; i < SHANTY[verse]!.length; i++) {
      const [key, lasts] = SHANTY[verse]![i]!;
      if (from === beat && key) this.sing(t, key, long * lasts, chorus, round, wild);
      from += lasts;
    }
    // Where the tune draws breath, all hands say something.
    if (beat === 9 && [1, 3, 5, 7].includes(verse)) this.shout(at, root + 24, long * 2, 0.16 + 0.1 * wild);
    // The fiddle fills whatever is left.
    if (wild > 0.55 && beat >= 6 && verse % 2 === 1) this.fiddle(at, notes[beat % 3]! + 24 + (beat >= 9 ? 1 : 0) * (wild > 0.8 ? 1 : 0), long * 0.8, 0.05 * wild);
    this.squelch(t, ACID[(beat + (bar % 2) * 4) % BAR]!, root, long, over(wild, 0.45, 0.85) * 0.9, bar);
    if (wild > 0.75 && beat === 0 && verse % 4 === 2) this.siren(at, long * REEL * 2, 0.03);
  }

  /**
   * The march. A tuba, somebody's kazoo and a drum to begin with. Brass takes the tune over, and the worse things
   * get the more of the funk band turns up to help. The gentry bring a harpsichord, and play it over the top.
   */
  private strut(at: number, step: number, long: number, gentry: boolean): void {
    const { wild } = this;
    const [beat, bar] = [step % BAR, Math.floor(step / BAR)];
    const [verse, round] = [bar % 8, Math.floor(bar / 8)];
    const { root, notes } = MARCHED[verse]![beat < 8 ? 0 : 1]!;
    const swell = verse >= 4;
    if (beat === 0) this.delay.delayTime.setTargetAtTime(long * 3, at, 0.05);
    // Left, right.
    if (beat % 8 === 0) wild > 0.4 ? this.kick(at, 0.75 + 0.2 * wild, 0.35 + 0.5 * wild) : this.drum(at, 62, 0.6, 0.2);
    if (beat % 8 === 4 && wild > 0.6) this.kick(at, 0.65, 0.7);
    if (beat % 4 === 0) this.tuba(at, beat % 8 === 0 ? root : root - 5, long * 2.6, 0.34);
    else if (wild > 0.5 && beat % 4 === 2) this.slap(at, root + 12, long, false, true);
    // The snare has been waiting all its life for this.
    const tap = [0.5, 0, 0.16, 0.2, 0.42, 0, 0.18, 0.12, 0.5, 0, 0.16, 0.2, 0.42, 0.14, 0.2, 0.24][beat]!;
    this.snare(at, tap * (0.42 + 0.4 * wild));
    if (verse % 4 === 3 && beat >= 12) for (const n of [0, long / 2]) this.snare(at + n, 0.1 + 0.05 * (beat - 12) + 0.15 * wild);
    if (beat % 4 === 2) {
      this.squeeze(at, notes, long * 1.1, 0.05 + 0.02 * wild);
      this.hiss(at, 8200, 0.04, 0.09 + 0.08 * wild);
    }
    if (beat === 0 && verse % 4 === 0) this.hiss(at, 5200, 0.9, 0.16 + 0.1 * wild);
    for (let i = 0, from = 0; i < MARCH[verse]!.length; i++) {
      const [key, lasts] = MARCH[verse]![i]!;
      if (from === beat && key) {
        const time = long * lasts * (lasts > 3 ? 0.9 : 0.7);
        const brass = swell || round % 2 === 1 || wild > 0.45;
        if (brass) {
          this.brass(at, key, time, 0.085 + 0.03 * wild);
          if (swell || wild > 0.6) this.brass(at, notes.reduce((best, n) => (Math.abs(n + 12 - key + 4) < Math.abs(best - key + 4) ? n + 12 : best), 0), time, 0.045 + 0.02 * wild);
        } else this.kazoo(at, key, time, 0.075);
        if (wild > 0.7) this.fiddle(at, key + 12, time, 0.045);
      }
      from += lasts;
    }
    if (beat === 12 && (verse === 1 || verse === 7)) this.shout(at, root + 24, long * 2.4, 0.13 + 0.1 * wild);
    if (gentry) for (const n of [0, long / 2]) this.pluck(at + n, notes[(beat + (n ? 1 : 0)) % 3]! + 24 + (beat % 8 >= 4 ? 12 : 0), 0.075, 6500);
    this.squelch(at, ACID[beat]!, root, long, over(wild, 0.5, 0.9) * 0.85, bar);
    if (wild > 0.8 && beat === 0 && verse % 4 === 2) this.siren(at, long * BAR * 2, 0.03);
  }
  private tuba(at: number, key: number, long: number, loud: number): void {
    const f = this.filter('lowpass', 520, 1.5, this.shaped(at, loud, long, this.pumped, 0.02));
    f.frequency.setValueAtTime(260, at);
    f.frequency.linearRampToValueAtTime(620, at + 0.05);
    for (const [type, up] of [['sawtooth', 0], ['triangle', 0], ['sine', 12]] as const) this.tone(type, hertz(key + up), at, long, f);
  }
  /** Bright as it is blown, and duller as it is held. */
  private brass(at: number, key: number, long: number, loud: number): void {
    const g = this.shaped(at, loud, Math.max(0.09, long), this.pumped, 0.022);
    g.connect(this.echo);
    const f = this.filter('lowpass', 1500, 1.2, g);
    f.frequency.setValueAtTime(700, at);
    f.frequency.linearRampToValueAtTime(3400, at + 0.05);
    f.frequency.setTargetAtTime(1700, at + 0.06, 0.12);
    for (const detune of [-11, 8]) {
      const o = this.tone('sawtooth', hertz(key) * 0.985, at, long, f, detune);
      o.frequency.exponentialRampToValueAtTime(hertz(key), at + 0.035);
    }
  }
  private kazoo(at: number, key: number, long: number, loud: number): void {
    const g = this.shaped(at, loud, Math.max(0.08, long), this.pumped, 0.012);
    const f = this.filter('bandpass', 1350, 1.4, g);
    const o = this.tone('square', hertz(key) * 0.94, at, long, f);
    o.frequency.exponentialRampToValueAtTime(hertz(key), at + 0.05);
    this.tone('sawtooth', hertz(key), at, long, f, 14);
  }

  /** One note of the tune, by whoever has it. */
  private sing(at: number, key: number, long: number, chorus: boolean, round: number, wild: number): void {
    // A whistle has the first verse in fair weather, then they take it in turns.
    const whistle = wild < 0.35 && (!chorus || round % 2 === 0);
    if (whistle) {
      const g = this.shaped(at, 0.075, long * 0.95, this.pumped, 0.018);
      g.connect(this.echo);
      const o = this.tone('sine', hertz(key + 12) * 0.97, at, long, g);
      o.frequency.exponentialRampToValueAtTime(hertz(key + 12), at + 0.03);
      this.tone('triangle', hertz(key + 24), at, long, this.shaped(at, 0.012, long * 0.7, this.pumped, 0.01));
    } else this.fiddle(at, key, long * 0.96, 0.1 + 0.05 * wild);
    if (wild > 0.5) this.fiddle(at, key + 12, long * 0.6, 0.05 * wild);
    if (chorus || wild < 0.35 && round % 2 === 1) this.voices(at, key - 12, long * 0.95, chorus ? 0.15 + 0.05 * wild : 0.08);
  }

  /** Reeds, a pair to each note and not quite in tune with each other. */
  private squeeze(at: number, notes: number[], long: number, loud: number): void {
    const f = this.filter('lowpass', 2400, 0.8, this.shaped(at, loud, long, this.pumped, 0.02));
    for (const key of notes) for (const detune of [-9, 9]) this.tone('square', hertz(key + 12), at, long, f, detune);
  }

  /** Bowed hard, and sliding up to where it should have started. */
  private fiddle(at: number, key: number, long: number, loud: number): void {
    const g = this.shaped(at, loud, Math.max(0.08, long), this.pumped, 0.025);
    g.connect(this.echo);
    const f = this.filter('bandpass', 1700, 0.6, g);
    const wobble = this.c.createGain();
    wobble.gain.value = long > 0.25 ? 14 : 0;
    this.tone('sine', 6.2, at, long, wobble);
    for (const detune of [-5, 6]) {
      const o = this.tone('sawtooth', hertz(key) * 0.965, at, long, f, detune);
      o.frequency.exponentialRampToValueAtTime(hertz(key), at + 0.045);
      wobble.connect(o.detune);
    }
  }

  /** All hands, singing something with an open mouth. */
  private voices(at: number, key: number, long: number, loud: number): void {
    const g = this.shaped(at, loud, Math.max(0.12, long), this.pumped, 0.035);
    const mouths = [[560, 1], [1050, 0.5]] as const;
    const throats = [-17, -4, 9, 21].map((detune) => this.tone('sawtooth', hertz(key), at, long, this.c.createGain(), detune));
    for (const [pitch, much] of mouths) {
      const part = this.c.createGain();
      part.gain.value = much;
      part.connect(g);
      const f = this.filter('bandpass', pitch, 4, part);
      for (const o of throats) o.connect(f);
    }
  }

  /** "Hey!" */
  private shout(at: number, key: number, long: number, loud: number): void {
    const g = this.shaped(at, loud, long, this.volume, 0.02);
    const f = this.filter('bandpass', 700, 2.5, g);
    f.frequency.setValueAtTime(520, at);
    f.frequency.exponentialRampToValueAtTime(1700, at + long * 0.6);
    for (const [step, detune] of [[0, -20], [0, 15], [7, 0], [12, 10]] as const) this.tone('sawtooth', hertz(key + step), at, long, f, detune).frequency.exponentialRampToValueAtTime(hertz(key + step) * 0.86, at + long);
    this.hiss(at, 1900, 0.09, loud * 0.4, 0.9);
  }

  private write(at: number, step: number, long: number): void {
    const { peril } = this;
    const beat = step % BAR;
    const bar = Math.floor(step / BAR);
    const chord = CHORDS[bar % CHORDS.length]!;
    // Every so often most of it drops out for half a bar, and crashes back in.
    const hole = bar % 8 === 7 && beat >= 8;
    const swing = step % 2 ? long * 0.2 * (1 - over(peril, 0.1, 0.6)) : 0;
    // How much of the funk is left.
    const funk = 1 - over(peril, 0.3, 0.6);
    const t = at + swing;
    if (beat === 0) {
      this.delay.delayTime.setTargetAtTime(long * 3, at, 0.05);
      this.pad(at, chord.notes, long * BAR, peril);
      if (bar % 8 === 0 && bar && peril > 0.25) this.hiss(at, 5200, 1.4, 0.22);
    }

    // Drums.
    if (funk > 0.5 ? FUNK_KICK[bar % 2]!.includes(beat) && !hole : beat % 4 === 0 && !(hole && peril < 0.7)) this.kick(funk > 0.5 ? t : at, 0.62 + 0.33 * over(peril, 0.05, 0.4), 0.45 + 0.55 * over(peril, 0, 0.3));
    if (hole && peril >= 0.7 && beat % 2 === 0) this.kick(at, 0.6, 0.8);
    if (funk > 0.5) this.hiss(t, 8800, beat === 6 || beat === 14 ? 0.16 : 0.03, [0.2, 0.07, 0.15, 0.09][beat % 4]!);
    else if (beat % 4 === 2) this.hiss(t, 8200, 0.05 + 0.13 * over(peril, 0.3, 0.6), 0.24 + 0.2 * peril);
    else if (peril > 0.18) this.hiss(t, 9600, 0.028, 0.1 + 0.13 * peril);
    if (beat % 8 === 4 && funk > 0) this.snare(at, 0.5 * funk);
    if (funk > 0.5 && !hole && (beat === 7 || beat === 9)) this.hiss(t, 1900, 0.03, 0.07, 0.9);
    if (funk > 0.5 && bar % 4 >= 2 && [0, 3, 6, 10, 12].includes(beat)) this.cowbell(t, 0.035);
    if (beat % 8 === 4 && peril > 0.22) for (const n of [0, 0.012, 0.025]) this.hiss(at + n, 1700, n === 0.025 ? 0.16 : 0.012, 0.6 * over(peril, 0.15, 0.45), 1.1);
    // A roll of snares up to the top of the eighth bar.
    if (hole && peril > 0.4) this.hiss(t, 2100, 0.07, 0.12 + 0.05 * (beat - 8), 0.9);

    // Bass: off the beat, and in sixteenths once things are bad.
    if (funk > 0.5) {
      const note = hole && beat < 12 ? null : SLAP[bar % 2]![beat]!;
      if (note !== null) this.slap(t, chord.root + (note === 'x' ? 0 : note), long, note === 'x', note !== 'x' && note >= 10);
      const chop = CHOPS[beat];
      if (chop && !hole) this.clav(t, chord.notes, long * 0.75, 0.085 * chop * funk, bar + beat / BAR);
      // Horns, answering at the end of every fourth bar, and a glassy chord to open each second one.
      if (bar % 4 === 3 && (beat === 8 || beat === 11)) this.stab(t, chord.notes, 0.075);
      if (bar % 2 === 0 && beat === 0) this.keys(t, chord.notes, long * 7);
    } else if (!hole && (beat % 4 === 2 || (peril > 0.55 && beat % 4 !== 0))) this.bass(t, chord.root + (beat === 14 ? 12 : 0), long * 0.9, beat % 4 === 2 ? 0.42 : 0.3);

    // A plucked tune, thinning as the squelch takes over.
    if (step % 2 === 0 || bar % 4 === 3) {
      const which = ARP[(step + bar) % ARP.length]!;
      this.pluck(t, chord.notes[which]! + (beat % 8 >= 6 ? 24 : 12), 0.13 * (1 - 0.6 * over(peril, 0.4, 0.8)) * (1 - 0.55 * funk), 900 + 1700 * peril);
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

  /** A snare with the reverb cut off short, as every record had it. */
  private snare(at: number, loud: number): void {
    if (loud < 0.02) return;
    const o = this.tone('triangle', 230, at, 0.14, this.shaped(at, loud * 0.7, 0.14, this.volume));
    o.frequency.exponentialRampToValueAtTime(150, at + 0.1);
    const s = this.c.createBufferSource();
    s.buffer = this.noise;
    const g = this.c.createGain();
    g.gain.setValueAtTime(0.0001, at);
    g.gain.linearRampToValueAtTime(loud, at + 0.002);
    g.gain.setTargetAtTime(loud * 0.34, at + 0.004, 0.03);
    g.gain.setTargetAtTime(0, at + 0.17, 0.008);
    g.connect(this.volume);
    s.connect(this.filter('bandpass', 2300, 0.5, g));
    s.start(at, (at * 5.1) % 2, 0.25);
  }

  private drum(at: number, pitch: number, loud: number, long: number): void {
    const o = this.tone('sine', pitch * 1.9, at, long, this.shaped(at, loud, long, this.volume));
    o.frequency.exponentialRampToValueAtTime(pitch, at + 0.07);
    this.hiss(at, 420, 0.05, loud * 0.3, 0.9);
  }

  private cowbell(at: number, loud: number): void {
    const f = this.filter('bandpass', 900, 1.5, this.shaped(at, loud, 0.11, this.volume, 0.001));
    for (const pitch of [562, 845]) this.tone('square', pitch, at, 0.11, f);
  }

  /** A string hit with a thumb, or snapped off the neck by a finger. */
  private slap(at: number, key: number, long: number, dead: boolean, popped: boolean): void {
    if (dead) return this.hiss(at, 900, 0.03, 0.16, 0.9);
    const time = long * (popped ? 0.8 : 1.7);
    const f = this.filter('lowpass', 900, popped ? 7 : 4, this.shaped(at, popped ? 0.3 : 0.44, time, this.pumped, 0.002));
    f.frequency.setValueAtTime(popped ? 3400 : 2000, at);
    f.frequency.exponentialRampToValueAtTime(popped ? 700 : 260, at + 0.09);
    this.tone('sawtooth', hertz(key), at, time, f);
    this.tone('square', hertz(key), at, time, f, 5);
    this.hiss(at, 2600, 0.012, popped ? 0.16 : 0.07, 0.9);
  }

  /** Short, scratchy chords through a pedal that opens and shuts like a mouth. */
  private clav(at: number, notes: number[], long: number, loud: number, when: number): void {
    const f = this.filter('bandpass', 700 + 900 * (0.5 - 0.5 * Math.cos(when * Math.PI * 1.5)), 3.2, this.shaped(at, loud * 3, long, this.pumped, 0.002));
    for (const key of notes.slice(1)) this.tone('square', hertz(key), at, long, f);
  }

  /** The electric piano nobody could avoid in 1985: a bell on top of a soft tone. */
  private keys(at: number, notes: number[], long: number): void {
    const soft = this.shaped(at, 0.05, long, this.pumped, 0.004);
    soft.connect(this.echo);
    const bright = this.shaped(at, 0.011, 0.5, this.pumped, 0.002);
    for (const key of notes) {
      this.tone('triangle', hertz(key + 12), at, long, soft);
      this.tone('sine', hertz(key + 12) * 7, at, 0.5, bright);
    }
  }

  /** Low strings and a tuba, dug into. */
  private bow(at: number, key: number, long: number, loud: number, bright: number): void {
    const f = this.filter('lowpass', bright, 1.5, this.shaped(at, loud, long, this.pumped, 0.03));
    f.frequency.setValueAtTime(bright * 1.6, at);
    f.frequency.exponentialRampToValueAtTime(bright * 0.5, at + long);
    for (const [octave, detune] of [[0, -8], [0, 7], [12, 4]] as const) this.tone('sawtooth', hertz(key + octave), at, long, f, detune);
  }

  /** High strings trembling. */
  private shiver(at: number, notes: number[], long: number, loud: number): void {
    const g = this.c.createGain();
    g.gain.setValueAtTime(0.0001, at);
    g.gain.linearRampToValueAtTime(loud, at + long * 0.6);
    g.gain.linearRampToValueAtTime(0.0001, at + long);
    g.connect(this.pumped);
    const shake = this.c.createGain();
    shake.gain.value = 0.6;
    this.tone('triangle', 8.5, at, long, this.depth(at, long, shake.gain));
    const f = this.filter('bandpass', 1500, 0.8, shake);
    shake.connect(g);
    for (const key of notes) this.tone('sawtooth', hertz(key), at, long, f, (key % 3) * 6 - 6);
  }
  private depth(at: number, long: number, to: AudioParam): GainNode {
    const g = this.c.createGain();
    g.gain.setValueAtTime(0.4, at);
    g.gain.setValueAtTime(0.4, at + long);
    g.connect(to);
    return g;
  }

  /** A great bell. */
  private toll(at: number): void {
    for (const [times, loud, long] of [[1, 0.13, 3.2], [2.02, 0.07, 2.2], [2.41, 0.06, 1.8], [3.9, 0.03, 1]] as const) this.tone('sine', hertz(40) * times, at, long, this.shaped(at, loud, long, this.volume));
  }

  private pad(at: number, notes: number[], long: number, peril: number, most = 0.05): void {
    const g = this.c.createGain();
    const loud = most * (1 - 0.45 * peril);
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
