import { ASHORE, outOf } from '../sim/hull.ts';
import type { Beat } from './scene/beats.ts';
import { dreadOf, type Notice, watching } from '../sim/giant.ts';
import { type Call, fromSub } from '../sim/hunter.ts';
import { GIANT } from '../sim/seafloor.ts';
import { type Level, type LooseKind, SUB } from '../sim/level.ts';
import { LAMPS, live, SCRUBBER } from '../sim/power.ts';
import { canWake, vesselOf } from '../sim/levels.ts';
import { potWater } from '../sim/diving.ts';
import { headUnder } from '../sim/lungs.ts';
import { brimming, covered, passages, running, roomAt, waterAt } from '../sim/water.ts';
import { POT, LOW } from '../sim/level.ts';
import { LOOT } from '../sim/salvage.ts';
import { DOCK, STALL } from '../sim/dock.ts';
import { WARES } from '../sim/yard.ts';
import { BLOCK, HAWSE, SHIP } from '../sim/ship.ts';
import { MOUTH, toLocal } from '../sim/diving.ts';
import { octopusAt, SEATS } from '../sim/octopus.ts';
import type { Lure } from '../sim/lures.ts';
import { SPOTS } from '../sim/ticks.ts';
import { swallow } from './scene/board.ts';
import { worried } from './scene/lures.ts';
import type { Trip } from '../sim/voyage.ts';
import type { Player, Sub } from '../sim/world.ts';
import type { Ship } from '../sim/race.ts';
import type { Breath } from './breathing.ts';
import { powerOf } from '../sim/craft.ts';
import { calmed, HAMMER } from '../sim/geysers.ts';
import { JOBS, NEPHEW } from '../sim/salvage.ts';
import { CHORES, GEYSERS, KETTLES, PLACES, voiceOf } from '../sim/sites.ts';
import { TUNING } from '../tuning.ts';
import { moodOf, Music } from './music.ts';
import { AirSounds } from './airsounds.ts';
import { heardAt, type Kit, SeaSounds } from './seasounds.ts';
import { ENGINES } from '../sim/plane.ts';
import { DRY_AT } from './prompt.ts';
import { clearness, Echo, loudThrough, pitchThrough, placeOf } from './acoustics.ts';
import { RATE, STUFF, type Stuff, take, TAKES } from './foley.ts';
import { lengthOf, phrase, type Saying, speak, throatOf } from './gibberish.ts';
import { chatting } from './scene/face.ts';

type Spot = { x: number; y: number; z: number };

/** Metres walked per footstep. */
const STRIDE = 0.95;

interface Walker { travelled: number; grounded: boolean; wet: boolean; down: boolean; dead: boolean; climbing: boolean; gasp: number; sign: number; signing: number; heave: number; chat: boolean; fret: number; until: number }
/** An endless rush of something from one place. `veil` is whatever stands between it and the ears. */
interface Stream { gain: GainNode; tone: BiquadFilterNode; veil: BiquadFilterNode; panner: PannerNode; source: AudioBufferSourceNode }
interface Roar extends Stream { drip: number }

/** Things a goblin has to put its back into. */
const HEAVY = new Set(['pump', 'winch', 'anchor', 'hatch', 'cover', 'line', 'gun', 'bowgun', 'pot']);
/** What each gesture sounds like, in the order of SIGNS. */
const SAID: Saying[] = ['hail', 'look', 'cheer', 'hush', 'taunt'];
/** What each loose thing sounds like when it lands: the stuff, how small, and how loud. */
const LANDS: Partial<Record<LooseKind, readonly [Stuff, number, number]>> = {
  cask: ['thump', 0.85, 1.4], crate: ['thump', 1.1, 1.3], keg: ['thump', 1.5, 1.1], box: ['knock', 1, 1], plank: ['knock', 1.3, 1], brick: ['knock', 0.7, 1.1], bucket: ['knock', 0.9, 0.9], buoy: ['thump', 1.8, 0.8],
  gnome: ['flop', 1.5, 1], bottle: ['glass', 1, 0.7], pan: ['clang', 1.7, 0.7], boot: ['flop', 1, 1], fish: ['flop', 1.3, 1], charge: ['flop', 0.8, 1], skull: ['knock', 1.9, 0.8], ball: ['clang', 0.62, 1.2], harpoon: ['clink', 0.8, 0.9], drummer: ['clang', 1.9, 0.6], flare: ['knock', 1.7, 0.6], plate: ['clang', 1.25, 1], coil: ['clink', 0.7, 0.9],
};
/** What a tin goblin plays, over and over: which of eight steps have a stroke in them. */
const MARCH = [1, 0, 1, 1, 1, 0, 1, 0, 1, 0, 1, 1, 1, 1, 1, 1];
/** Short sounds at once, past which only the loud ones are let through. */
const CROWD = 70;

/** Every take of every short sound, made while the game loads, since it is some work. */
const takes = new Map<Stuff, Float32Array[]>();
export function rehearse(): void {
  for (const stuff of STUFF) if (!takes.has(stuff)) takes.set(stuff, Array.from({ length: TAKES }, () => take(stuff)));
}

/** The street organ's tune, in half tones from A, a beat at a time. */
const WALTZ: (number | null)[] = [-5, 0, 4, 7, 7, null, 7, 11, 11, null, 7, 4, -5, 0, 4, 5, 5, null, 5, 9, 9, null, 5, 2, -7, -2, 2, 5, 4, 2, 0, 4, 7, 12, 11, 9, 7, 5, 4, 2, 7, -1, 0, null, null, null, null, null];

/** Every sound in the game, made from noise and tones as it plays. Listens to state, changes nothing. */
export class Sound {
  /** The vessel the crew is using. What only the sub has is always where the sub has it. */
  private level: Level = SUB;
  private context: AudioContext | null = null;
  /** The last thing before the speakers. */
  master!: AudioNode;
  private out!: BiquadFilterNode;
  private noise!: AudioBuffer;
  private rumble!: GainNode;
  private slosh!: GainNode;
  private readonly falls: Stream[] = [];
  /** Doorways, in the order of the hatches, and then drains. */
  private ways = passages(SUB, SUB.hatches.map(() => true));
  private readonly roars = new Map<number, Roar>();
  private crew: Player[] = [];
  private readonly walkers = new Map<number, Walker>();
  private open: boolean[] | null = null;
  private patches = 0;
  private cranks: number[] = [];
  private air = 1;
  private beat = 0;
  private knock = 0;
  private lost = false;
  private nextGroan = 6;
  private turns = 0;
  private engine!: GainNode;
  private engineTone!: BiquadFilterNode;
  private fire!: Stream;
  /** The nearest blaze, whatever hums while there is current, and the fan. */
  private blaze!: Stream;
  private fan!: Stream;
  private mains!: { gain: GainNode; pitch: OscillatorNode[]; veil: BiquadFilterNode };
  private arcs = 0;
  private licks = 0;
  private lit: boolean | null = null;
  private music!: Music;
  private sea!: SeaSounds;
  private sky!: AirSounds;
  /** How loud the player wants the music, 0 to 1. */
  tunes = 0.7;
  /** And everything else, 0 to 1. */
  effects = 1;
  private mix!: GainNode;
  /** The music has a muffling of its own, so that its loudness and the other sounds' are separate. */
  private band!: BiquadFilterNode;
  private coal: number | null = null;
  private spit = 0;
  private pinged = 0;
  private jolted: number | null = null;
  private omen = '';
  private creakIn = 0;
  private toll = 0;
  private called: number | null = null;
  private levers = [0, 0, 0];
  private muffled = '';
  /** Past the filter that dulls everything under water: what is inside one's own helmet. */
  private close!: GainNode;
  private rush!: Stream;
  private drone!: BiquadFilterNode;
  /** The sea as the sonar hears it, for whoever is listening. */
  private phones!: { gain: GainNode; tone: BiquadFilterNode };
  private echo!: Echo;
  /** Where what is far off in the sea goes: a long, dark answer. */
  private abyss!: GainNode;
  /** While set, sounds are made out there. */
  private seaward = false;
  /** Is a tick in the middle of a swallow? */
  private gulping = false;
  private readonly stock = new Map<Stuff, AudioBuffer[]>();
  private readonly lastTake = new Map<Stuff, number>();
  /** Short sounds now playing. */
  private live = 0;
  private ears: Spot = { x: 0, y: 0, z: 0 };
  /** How clearly each room is heard from where the ears are, and whatever is in none of them. */
  private clear: number[] = [];
  private clearOutside = 1;
  /** How far the music has stood back for something that matters more, 0 to 1. */
  private duck = 0;
  /** Who was in the pot last, and which way. */
  private lock = 0;
  private readonly abroad = new Map<number, boolean>();

  /** Forget what was heard aboard the last vessel, which has other things in other places. */
  private board(level: Level): void {
    this.level = level;
    this.ways = passages(level, level.hatches.map(() => true));
    this.open = null;
    this.cranks.length = 0;
    const now = this.context!.currentTime;
    // Not every opening has ever had water through it, so there are gaps in this list, which `forEach` skips.
    this.falls.forEach(({ gain }) => gain.gain.setTargetAtTime(0, now, 0.1));
    for (const s of [this.fire, this.blaze, this.fan]) s.gain.gain.setTargetAtTime(0, now, 0.1);
    this.mains.gain.gain.setTargetAtTime(0, now, 0.1);
    this.lit = null;
    this.engine.gain.setTargetAtTime(0, now, 0.1);
    this.phones.gain.gain.setTargetAtTime(0, now, 0.1);
    this.coal = this.jolted = this.called = null;
  }

  /** Browsers only allow sound to begin from a click. */
  start(): void {
    if (this.context) return void this.context.resume();
    const c = this.context = new AudioContext();
    const squash = c.createDynamicsCompressor();
    this.out = c.createBiquadFilter();
    this.out.type = 'lowpass';
    this.out.frequency.value = 18_000;
    const volume = c.createGain();
    volume.gain.value = 0.8;
    // The loudest moments are rounded off, not cut off. The curve takes in twice what it can give out.
    const [half, soft] = [c.createGain(), c.createWaveShaper()];
    half.gain.value = 0.5;
    soft.curve = Float32Array.from({ length: 2049 }, (_, i) => {
      const x = (i / 1024 - 1) * 2;
      return Math.abs(x) < 0.65 ? x : Math.sign(x) * (0.65 + 0.3 * Math.tanh((Math.abs(x) - 0.65) / 0.3));
    });
    volume.connect(squash).connect(half).connect(soft).connect(c.destination);
    this.master = soft;
    rehearse();
    for (const [stuff, all] of takes) this.stock.set(stuff, all.map((samples) => {
      const buffer = c.createBuffer(1, samples.length, RATE);
      buffer.getChannelData(0).set(samples);
      return buffer;
    }));
    this.mix = c.createGain();
    this.mix.gain.value = this.effects;
    this.mix.connect(volume);
    this.out.connect(this.mix);
    this.echo = new Echo(c, this.out);
    this.abyss = c.createGain();
    this.abyss.gain.value = 0.7;
    const sea = c.createConvolver();
    sea.normalize = false;
    sea.buffer = Echo.buffer(c, 'deep');
    this.abyss.connect(sea).connect(this.out);
    this.close = c.createGain();
    this.close.connect(this.mix);
    this.band = c.createBiquadFilter();
    this.band.type = 'lowpass';
    this.band.frequency.value = 18_000;
    this.band.connect(volume);

    this.noise = c.createBuffer(1, c.sampleRate * 3, c.sampleRate);
    const data = this.noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;

    // The sea leaning on the hull, and water moving about inside it.
    this.rumble = this.hum(90, 0.16);
    this.slosh = this.hum(420, 0);
    this.phones = this.murmur();
    this.fire = this.torrent(SUB.firebox);
    this.blaze = this.torrent(SUB.firebox, 2, 0.5);
    this.fan = this.torrent(SUB.junctions[SCRUBBER]!, 1, 1.4);
    this.mains = this.dynamo();
    this.rush = this.torrent({ x: POT.x, y: LOW + 1, z: POT.z });

    this.music = new Music(c, this.noise, this.band);
    const kit: Kit = { context: c, noise: this.noise, out: this.out, puff: (at, o) => this.puff(at, o), ring: (at, o, reach) => this.ring(at, o, reach), creak: (at, loud) => this.creak(at, loud) };
    this.sea = new SeaSounds(kit);
    this.sky = new AirSounds(kit);

    // The engine's drone. Its beat is struck separately, turn by turn.
    const drone = c.createOscillator();
    drone.type = 'sawtooth';
    drone.frequency.value = 41;
    this.engineTone = c.createBiquadFilter();
    this.engineTone.type = 'lowpass';
    this.engineTone.frequency.value = 120;
    this.engine = c.createGain();
    this.drone = c.createBiquadFilter();
    this.drone.type = 'lowpass';
    this.engine.gain.value = 0;
    drone.connect(this.engineTone).connect(this.engine).connect(this.drone).connect(this.stand(SUB.flywheel, 5));
    drone.start();
  }

  stop(): void {
    void this.context?.suspend();
  }

  /** Endless filtered noise with no place of its own. */
  private hum(pitch: number, loudness: number): GainNode {
    const c = this.context!;
    const source = c.createBufferSource();
    source.buffer = this.noise;
    source.loop = true;
    const tone = c.createBiquadFilter();
    tone.type = 'lowpass';
    tone.frequency.value = pitch;
    const gain = c.createGain();
    gain.gain.value = loudness;
    source.connect(tone).connect(gain).connect(this.out);
    source.start();
    return gain;
  }

  /** The power board's hum: two notes not quite in tune. */
  private dynamo(): { gain: GainNode; pitch: OscillatorNode[]; veil: BiquadFilterNode } {
    const c = this.context!;
    const tone = new BiquadFilterNode(c, { type: 'lowpass', frequency: 420, Q: 2 });
    const gain = new GainNode(c, { gain: 0 });
    const veil = new BiquadFilterNode(c, { type: 'lowpass' });
    const pitch = [100, 150.7].map((frequency) => {
      const o = new OscillatorNode(c, { type: 'sawtooth', frequency });
      o.connect(tone);
      o.start();
      return o;
    });
    tone.connect(gain).connect(veil).connect(this.stand(SUB.board.switches[1]!, 1.2));
    return { gain, pitch, veil };
  }

  /** The sea through the sonar's horns: a thin band of it that wanders about. */
  private murmur(): { gain: GainNode; tone: BiquadFilterNode } {
    const c = this.context!;
    const source = c.createBufferSource();
    source.buffer = this.noise;
    source.loop = true;
    const tone = c.createBiquadFilter();
    tone.type = 'bandpass';
    tone.frequency.value = 600;
    tone.Q.value = 3;
    const gain = c.createGain();
    gain.gain.value = 0;
    source.connect(tone).connect(gain).connect(this.out);
    gain.connect(this.abyss);
    source.start();
    return { gain, tone };
  }

  /** Water forced through a pipe, silent until wanted. */
  private torrent(spot: Spot, reach = 1.6, q = 0.7): Stream {
    const c = this.context!;
    const source = c.createBufferSource();
    source.buffer = this.noise;
    source.loop = true;
    const tone = c.createBiquadFilter();
    tone.type = 'bandpass';
    tone.Q.value = q;
    const gain = c.createGain();
    gain.gain.value = 0;
    const veil = c.createBiquadFilter();
    veil.type = 'lowpass';
    const panner = this.stand(spot, reach);
    source.connect(tone).connect(gain).connect(veil).connect(panner);
    const wet = c.createGain();
    wet.gain.value = 0.7;
    panner.connect(wet).connect(this.echo.into);
    // Each from its own place in the noise, so that they do not sound as one.
    source.start(c.currentTime, Math.random() * 3);
    return { gain, tone, veil, panner, source };
  }

  /** A place for a sound to come from, for good. */
  private stand(spot: Spot, reach: number): PannerNode {
    const p = new PannerNode(this.context!, {
      panningModel: 'equalpower', distanceModel: 'inverse', refDistance: reach, rolloffFactor: 1.4,
      positionX: spot.x, positionY: spot.y, positionZ: spot.z,
    });
    p.connect(this.inHelmet ? this.close : this.out);
    return p;
  }

  /** How clearly a place is heard, past whatever walls are between. What is made to carry gets through better. */
  private clearAt(spot: Spot, reach = 0): number {
    if (this.inHelmet || this.seaward || spot.x > ASHORE) return 1;
    const room = roomAt(this.level, spot.x, spot.y, spot.z);
    return Math.max(room < 0 ? this.clearOutside : this.clear[room] ?? 1, reach >= 8 ? 0.62 : 0);
  }

  /** A place for one short sound, with the walls between and the room round it. */
  private at(spot: Spot, reach = 2.2): AudioNode {
    const c = this.context!;
    const p = this.stand(spot, reach);
    if (!this.inHelmet) {
      const wet = c.createGain();
      const far = Math.hypot(spot.x - this.ears.x, spot.y - this.ears.y, spot.z - this.ears.z);
      // The further off, the more of what one hears is the room.
      wet.gain.value = 0.7 + Math.min(1.8, far / 6);
      p.connect(wet).connect(this.seaward ? this.abyss : this.echo.into);
    }
    const clear = this.clearAt(spot, reach);
    if (clear > 0.97) return p;
    const veil = c.createBiquadFilter();
    veil.type = 'lowpass';
    veil.frequency.value = pitchThrough(clear);
    veil.Q.value = 0.4;
    const less = c.createGain();
    less.gain.value = loudThrough(clear);
    veil.connect(less).connect(p);
    return veil;
  }

  /** Is this too faint to be worth making, or lost in the crowd? */
  private faint(spot: Spot, loud: number, reach = 2.2): boolean {
    const far = Math.hypot(spot.x - this.ears.x, spot.y - this.ears.y, spot.z - this.ears.z);
    const heard = (loud * reach) / (reach + 1.4 * Math.max(0, far - reach)) * loudThrough(this.clearAt(spot, reach));
    return heard < 0.004 || (this.live > CROWD && heard < 0.08) || this.live > CROWD * 2;
  }

  private count(source: AudioScheduledSourceNode): void {
    this.live++;
    source.onended = () => { this.live--; };
  }

  /** One of the sounds of real stuff, never the same take twice running. `rate` makes it smaller and higher, or larger and lower. */
  private cast(spot: Spot, stuff: Stuff, loud: number, o: { rate?: number; after?: number; reach?: number } = {}): void {
    if (this.faint(spot, loud, o.reach)) return;
    const c = this.context!;
    const all = this.stock.get(stuff)!;
    const last = this.lastTake.get(stuff) ?? 0;
    const next = (last + 1 + Math.floor(Math.random() * (all.length - 1))) % all.length;
    this.lastTake.set(stuff, next);
    const source = c.createBufferSource();
    source.buffer = all[next]!;
    source.playbackRate.value = (o.rate ?? 1) * (0.95 + Math.random() * 0.1);
    const gain = c.createGain();
    gain.gain.value = loud;
    source.connect(gain).connect(this.at(spot, o.reach));
    source.start(c.currentTime + (o.after ?? 0));
    this.count(source);
  }

  /** How loud goblins talk, 0 to 1. */
  voices = 1;

  /** A goblin says something, unless it is already talking. What `cuts` in does so regardless. */
  private say(p: Player, what: Saying, loud: number, o: { cuts?: boolean; under?: boolean; after?: number } = {}): void {
    const c = this.context!;
    const w = this.walkers.get(p.id);
    if (!this.voices || (w && c.currentTime < w.until && !o.cuts)) return;
    loud *= this.voices;
    const head = { x: p.x, y: p.y + 0.9, z: p.z };
    if (this.faint(head, loud, 3)) return;
    const said = phrase(what);
    const long = lengthOf(said);
    if (w) w.until = c.currentTime + (o.after ?? 0) + long + 0.15;
    let out = this.at(head, 3);
    if (p.suit >= 0 || o.under) {
      // From inside a copper pot, or through water.
      const tone = c.createBiquadFilter();
      tone.type = o.under ? 'lowpass' : 'bandpass';
      tone.frequency.value = o.under ? 620 : 780;
      tone.Q.value = o.under ? 2 : 1.1;
      tone.connect(out);
      out = tone;
      if (o.under) for (let t = 0; t < long; t += 0.07) this.blip(head, t + Math.random() * 0.05, 0.3 * loud);
    }
    speak(c, this.noise, out, said, throatOf(p.look), loud, c.currentTime + (o.after ?? 0));
  }

  /** While set, sounds are made inside one's own helmet. */
  private inHelmet = false;

  /** A burst of filtered noise. */
  private puff(spot: Spot, o: { pitch: number; to?: number; q?: number; loud: number; long: number; type?: BiquadFilterType; after?: number }): void {
    if (this.faint(spot, o.loud)) return;
    const c = this.context!;
    const when = c.currentTime + (o.after ?? 0);
    const source = c.createBufferSource();
    source.buffer = this.noise;
    const tone = c.createBiquadFilter();
    tone.type = o.type ?? 'bandpass';
    tone.Q.value = o.q ?? 1;
    tone.frequency.setValueAtTime(o.pitch, when);
    tone.frequency.exponentialRampToValueAtTime(o.to ?? o.pitch, when + o.long);
    source.connect(tone).connect(this.fade(when, o.loud, o.long)).connect(this.at(spot));
    source.start(when, Math.random() * 2, o.long + 0.05);
    this.count(source);
  }

  /** A struck or sliding tone. */
  private ring(spot: Spot, o: { pitch: number; to?: number; loud: number; long: number; type?: OscillatorType; attack?: number; after?: number }, reach?: number): void {
    if (this.faint(spot, o.loud, reach)) return;
    const c = this.context!;
    const when = c.currentTime + (o.after ?? 0);
    const source = c.createOscillator();
    source.type = o.type ?? 'sine';
    source.frequency.setValueAtTime(o.pitch, when);
    source.frequency.exponentialRampToValueAtTime(o.to ?? o.pitch, when + o.long);
    source.connect(this.fade(when, o.loud, o.long, o.attack)).connect(this.at(spot, reach));
    source.start(when);
    source.stop(when + o.long + 0.05);
    this.count(source);
  }

  private fade(when: number, loud: number, long: number, attack = 0.004): GainNode {
    const gain = this.context!.createGain();
    gain.gain.setValueAtTime(0.0001, when);
    gain.gain.exponentialRampToValueAtTime(loud, when + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, when + long);
    return gain;
  }

  /** `ears` is where the player hears from, which after death is not where its goblin lies. */
  update(self: Player, ears: Spot, others: Player[], sub: Sub, patches: number, seen: { under: boolean; abroad: boolean; breaths: Breath[]; beats: Beat[] }, dt: number): void {
    const c = this.context;
    if (!c || c.state !== 'running') return;
    const level = vesselOf(sub);
    this.crew = [self, ...others];
    if (level !== this.level) this.board(level);
    this.listen(self, ears);
    this.surround(self, ears, sub, seen.abroad);
    this.mix.gain.setTargetAtTime(this.effects, c.currentTime, 0.05);
    const now = c.currentTime;
    const { under, abroad } = seen;
    // A helmet dulls the sea less than water in one's ears.
    const muffled = abroad ? 'sea' : under ? 'water' : 'no';
    if (muffled !== this.muffled) {
      this.muffled = muffled;
      for (const f of [this.out, this.band]) f.frequency.setTargetAtTime(abroad ? 950 : under ? 420 : 18_000, now, 0.05);
      this.puff(self, { pitch: 700, to: 180, loud: 0.5, long: 0.5, type: 'lowpass' });
    }
    const way = Math.hypot(sub.craft.vx, sub.craft.vz) / TUNING.craft.speed;
    this.rumble.gain.setTargetAtTime(abroad ? 0.34 : under ? 0.5 : (0.14 + way * 0.1 + sub.craft.strain * 0.08) * (1 - 0.6 * dreadOf(sub)), now, 0.4);
    const room = Math.max(0, roomAt(this.level, self.x, self.y, self.z));
    const deep = self.out ? 0 : sub.levels[room]! - this.level.rooms[room]!.floor;
    this.slosh.gain.setTargetAtTime(Math.min(0.12, Math.max(0, deep) * 0.12) * (0.7 + 0.3 * Math.sin(now * 1.3)), now, 0.3);

    if (level.kind === 'sub') {
      this.craft(self, sub, dt);
      this.current(sub, dt);
      this.burning(sub, dt);
      this.hunter(self, sub);
      this.giant(sub);
      this.wild(self, sub);
      this.places(self, sub);
      this.raiders(self, others, sub);
      this.trades(self, others, sub, dt);
      this.lures(sub, dt);
      this.pot([self, ...others], now);
    }
    if (sub.trip.phase === 'dock') this.sea.dock(ears, dt);
    else if (sub.ship) this.sea.sail(sub.ship, ears, under || abroad, dt);
    else this.sea.hush();
    if (sub.plane && sub.trip.phase !== 'dock' && !sub.loss) {
      this.sky.fly(sub.plane, sub.holes ?? [], ears, self.adrift, dt, sub.loose, sub.fires.length);
      this.burning({ ...sub, fires: [...sub.fires, ...sub.plane.engines.flatMap((e, i) => (e.blaze > 0 && !e.gone ? [{ id: -1 - i, ...ENGINES[i]!, room: 2, size: Math.min(1, e.blaze) }] : []))] }, dt);
    } else this.sky.hush();
    if (level.kind === 'sub') this.groan(self, sub, dt);
    this.water(sub, dt);
    this.pouring(sub);
    this.fittings(sub, patches, self);
    this.voyage(self, sub);
    this.anchor(sub);
    this.gunnery(sub);
    this.clatter(sub, seen.beats, self);
    // It stops dead when the sub is lost, and hangs back while its goblin is dead.
    this.duck *= Math.exp(-dt / 2.2);
    this.music.level(sub.loss ? 0 : this.tunes * (self.dead ? 0.5 : 1) * (1 - 0.6 * this.duck), sub.loss ? 1.5 : 0.25);
    this.music.play(moodOf(this.level, sub, self), dt);
    this.lungs(self, others, sub, dt);
    for (const { id, way } of seen.breaths) {
      const p = id === self.id ? self : others.find((o) => o.id === id);
      if (p) this.breath(p, way, p === self && !self.dead, sub.suits[p.suit] ?? 1);
    }
    for (const id of this.walkers.keys()) if (id !== self.id && !others.some((p) => p.id === id)) this.walkers.delete(id);
    for (const p of [self, ...others]) this.goblin(p, sub, dt, p === self);
  }

  /** Put this much wall in front of something that goes on sounding. Asked every frame, so it does nothing unless that has changed. */
  private dull(veil: BiquadFilterNode, clear: number): void {
    if (this.dulled.get(veil) === clear) return;
    this.dulled.set(veil, clear);
    veil.frequency.setTargetAtTime(pitchThrough(clear), this.context!.currentTime, 0.1);
  }
  private readonly dulled = new WeakMap<BiquadFilterNode, number>();
  /** Where the ears were and what stood open when `clear` was last worked out. */
  private surrounds = '';

  /** What stands between the ears and everything else, and what the place they are in does to it. */
  private surround(self: Player, ears: Spot, sub: Sub, abroad: boolean): void {
    this.ears = ears;
    const from = abroad ? -1 : roomAt(this.level, ears.x, ears.y, ears.z);
    const key = `${this.level.kind} ${from} ${sub.open}`;
    if (key !== this.surrounds) this.clear = clearness(this.level, sub.open, from);
    this.surrounds = key;
    // Below deck, what is out in the air comes by way of the deck.
    const deck = this.level.rooms.findIndex((r) => r.name === 'deck');
    this.clearOutside = deck < 0 || from < 0 ? 1 : this.clear[deck]!;
    this.echo.enter(placeOf(this.level, ears, abroad));
    const now = this.context!.currentTime;
    const [fire, rush, wheel] = [SUB.firebox, { x: POT.x, y: LOW + 1, z: POT.z }, SUB.flywheel];
    if (this.level.kind !== 'sub') return;
    for (const [veil, spot] of [[this.fire.veil, fire], [this.rush.veil, rush], [this.drone, wheel]] as const) this.dull(veil, this.clearAt(spot));
    const listening = self.post >= 0 && this.level.posts[self.post]?.kind === 'sonar';
    this.phones.gain.gain.setTargetAtTime(listening ? 0.05 : 0, now, 0.4);
    this.phones.tone.frequency.setTargetAtTime(560 + 210 * Math.sin(now * 0.37) + 130 * Math.sin(now * 0.93), now, 0.3);
  }

  /** Valves, a rush of water climbing in pitch as the pot fills, and the clang of the hatch. */
  private pot(crew: Player[], now: number): void {
    const lock = crew.find((p) => p.lock)?.lock ?? 0;
    const spot = { x: POT.x, y: LOW + 1, z: POT.z };
    const clang = (after = 0) => {
      this.puff(spot, { pitch: 190, to: 60, loud: 1.7, long: 0.35, type: 'lowpass', after });
      this.cast(spot, 'clang', 0.7, { after, reach: 4 });
    };
    if (lock && !this.lock) {
      clang();
      this.ring(spot, { pitch: 480, to: 910, loud: 0.07, long: 0.6, type: 'sawtooth', attack: 0.2, after: 0.35 });
    } else if (!lock && this.lock) clang();
    this.lock = lock;
    const fill = potWater(lock);
    const busy = fill > 0 && fill < 1 ? 1 : 0;
    this.rush.gain.gain.setTargetAtTime(busy * 0.8, now, 0.12);
    this.rush.tone.frequency.setTargetAtTime(380 + fill * 1100, now, 0.1);
  }

  /** Air in through a valve, and out in a roar of bubbles. Our own fills the helmet. */
  private breath(p: Player, way: 'in' | 'out', own: boolean, air: number): void {
    const wet = p.out || p.lock !== 0;
    const mouth = { x: p.x, y: p.y + 1, z: p.z };
    this.inHelmet = own;
    const loud = own ? 1 : 0.35;
    if (way === 'in') {
      this.puff(mouth, { pitch: 1500, to: 2600, q: 1.6, loud: 0.13 * loud, long: 1.1 });
      this.puff(mouth, { pitch: 620, to: 900, q: 2.5, loud: 0.12 * loud, long: 1.0 });
      this.ring(mouth, { pitch: 190, to: 170, loud: 0.05 * loud, long: 0.05, type: 'square' });
      // The whistle that says to turn back.
      if (air < TUNING.diver.low) {
        const pitch = 1750 + (1 - air / TUNING.diver.low) * 700;
        this.ring(mouth, { pitch, to: pitch * 1.12, loud: 0.07 * loud, long: 0.7, attack: 0.1 });
        this.ring(mouth, { pitch: pitch * 1.013, to: pitch * 1.14, loud: 0.05 * loud, long: 0.7, attack: 0.1 });
      }
    } else {
      this.puff(mouth, { pitch: 480, to: 260, q: 1.2, loud: 0.3 * loud, long: 1.2 });
      if (wet) for (let i = 0; i < 9; i++) this.blip(mouth, 0.05 + i * 0.11 + Math.random() * 0.08, 0.13 * loud);
    }
    this.inHelmet = false;
  }

  private listen(self: Player, ears: Spot): void {
    const { listener } = this.context!;
    const set = (names: readonly ['positionX' | 'forwardX' | 'upX', 'positionY' | 'forwardY' | 'upY', 'positionZ' | 'forwardZ' | 'upZ'], v: number[]) =>
      names.forEach((n, i) => { listener[n].value = v[i]!; });
    set(['positionX', 'positionY', 'positionZ'], [ears.x, ears === self ? self.y + 1 : ears.y, ears.z]);
    set(['forwardX', 'forwardY', 'forwardZ'], [-Math.sin(self.yaw), 0, -Math.cos(self.yaw)]);
    set(['upX', 'upY', 'upZ'], [0, 1, 0]);
  }

  /** The tank's bell, one's own heart, the barrel, and the end. */
  private lungs(self: Player, others: Player[], sub: Sub, dt: number): void {
    const { gauge } = SUB;
    const { spares } = this.level;
    for (const [i, mark] of TUNING.air.bells.entries()) {
      if (this.air <= mark || sub.air > mark) continue;
      // One stroke more at each mark.
      for (let n = 0; n <= i; n++) {
        this.ring(gauge, { pitch: 1180, to: 1174, loud: 0.6, long: 1.6, after: n * 0.42 }, 9);
        this.ring(gauge, { pitch: 2790, to: 2780, loud: 0.22, long: 0.7, after: n * 0.42 }, 9);
      }
    }
    this.air = sub.air;

    if (!self.dead && self.breath < 0.55 && (this.beat -= dt) <= 0) {
      this.beat = 0.42 + self.breath * 0.7;
      for (const after of [0, 0.16]) this.ring(self, { pitch: 62, to: 38, loud: 0.75 * (0.75 - self.breath), long: 0.16, after });
    }

    const waiting = [self, ...others].some((p) => p.dead && p.back < 6) && canWake(sub) && !sub.loss;
    if (waiting && (this.knock -= dt) <= 0) {
      this.knock = 0.5 + Math.random() * 1.1;
      const knocks = 1 + Math.floor(Math.random() * 3);
      for (let n = 0; n < knocks; n++) this.cast(spares, 'knock', 0.7, { after: n * 0.13, rate: 0.8 });
    }

    if (sub.loss && !this.lost) {
      this.ring(self, { pitch: 55, to: 27, loud: 0.9, long: 4, type: 'triangle', attack: 0.05 });
      this.creak(self, 0.4);
    }
    this.lost = !!sub.loss;
  }

  /** What the view saw happen this frame: hammers coming down, and loose things picked up, thrown and landing, each with the sound of what it is made of. */
  private clatter(sub: Sub, beats: Beat[], self: Player): void {
    for (const { what, at, who, hard, index, open } of beats) {
      const doer = this.crew.find((p) => p.id === who);
      if (what === 'blow') {
        this.cast(at, 'nail', 0.95);
        if (doer && Math.random() < 0.18) this.say(doer, 'heave', doer === self ? 0.16 : 0.26);
      } else if (what === 'fit') {
        // It goes home against the hull, with the whole boat behind it.
        this.cast(at, open ? 'clang' : 'thump', 0.8, { rate: open ? 0.95 : 1.2 });
        this.cast(at, 'creak', 0.3, { after: 0.08 });
        if (doer) this.say(doer, 'heave', doer === self ? 0.2 : 0.3);
      } else if (what === 'rag') {
        this.cast(at, 'flop', 0.42, { rate: 0.85 + Math.random() * 0.35 });
        if (Math.random() < 0.35) this.cast(at, 'splash', 0.18, { after: 0.04, rate: 1.6 });
      } else if (what === 'hang') this.cast(at, index === 0 || index === 4 ? 'knock' : 'clink', 0.5, { rate: index === 1 ? 0.62 : index! > 2 ? 1.5 : 1.05 });
      else if (what === 'launch') this.shoot(at, doer, self);
      else if (what === 'pulse') this.discharge(at);
      else if (what === 'smash') {
        this.cast(at, 'crack', 0.95, { reach: 4 });
        this.cast(at, 'thump', 0.8, { after: 0.05 });
        this.cast(at, 'clang', 0.55, { after: 0.12, rate: 1.5 });
        this.cast(at, 'coins', 0.4, { after: 0.25 });
      } else if (what === 'take') this.puff(at, { pitch: 520, to: 900, loud: 0.22, long: 0.09 });
      else if (what === 'let') {
        this.puff(at, { pitch: 500, to: 1500, loud: 0.35, long: 0.16, q: 0.8 });
        if (doer && hard > 3) this.say(doer, 'throw', 0.3);
      } else if (what === 'zap') {
        this.cast(at, 'zap', 1.15, { reach: 4 });
        this.puff(at, { pitch: 240, to: 60, loud: 0.9, long: 0.4, type: 'lowpass' });
      } else if (what === 'main') {
        this.cast(at, 'breaker', open ? 0.8 : 1, { rate: open ? 0.86 : 1, reach: 5 });
        if (!open && doer) this.say(doer, 'heave', doer === self ? 0.2 : 0.3);
      } else if (what === 'flip') this.cast(at, 'breaker', 0.42, { rate: open ? 1.6 : 1.85 });
      else if (what === 'flare') this.puff(at, { pitch: 190, to: 720, loud: 0.75, long: 0.5, type: 'lowpass' });
      else if (what === 'beat') {
        this.cast(at, 'flop', 0.75, { rate: 0.75 });
        this.cast(at, 'lick', 0.3, { after: 0.05, rate: 1.4 });
        if (doer && Math.random() < 0.15) this.say(doer, 'heave', doer === self ? 0.16 : 0.26);
      } else if (what === 'out') this.cast(at, 'quench', 0.3 + 0.35 * Math.min(1, hard));
      else if (what === 'fill') this.cast(at, 'splash', 0.45, { rate: 1.25 });
      else if (what === 'douse') this.cast(at, 'splash', 0.75, { after: 0.12 });
      else if (what === 'thud') this.thud(sub.loose[index!]!, hard, sub.loose[index!]!.afloat);
    }
  }

  /** The tube: a slam of brass, a great belch of air, and the pipe ringing after it. */
  private shoot(at: Spot, doer: Player | undefined, self: Player): void {
    this.cast(at, 'clang', 0.7, { rate: 0.8, reach: 4 });
    this.puff(at, { pitch: 95, to: 420, loud: 2.6, long: 0.42, type: 'lowpass', after: 0.05 });
    this.puff(at, { pitch: 700, to: 2600, loud: 0.8, long: 0.7, q: 0.7, after: 0.1 });
    this.ring(at, { pitch: 150, to: 52, loud: 0.8, long: 0.5, after: 0.05 }, 5);
    this.ring(at, { pitch: 392, to: 388, loud: 0.16, long: 1.8, type: 'triangle', after: 0.1 }, 5);
    for (let i = 0; i < 14; i++) this.blip(at, 0.35 + i * 0.06 + Math.random() * 0.05, 0.3);
    if (doer) this.say(doer, 'throw', doer === self ? 0.2 : 0.3);
  }

  /** The jars going through the hull: a crack at the board, and then every hoop of her in turn, from one end to the other. */
  private discharge(at: Spot): void {
    this.cast(at, 'zap', 1.3, { reach: 12, rate: 0.75 });
    for (const [i, x] of [-8, -5, 1, 4, 7, 10].entries()) for (const z of [-2.4, 2.4]) this.cast({ x, y: 1.5, z }, 'zap', 0.55, { after: 0.03 + i * 0.035, rate: 0.9 + i * 0.09, reach: 5 });
    const here = { x: this.ears.x, y: this.ears.y + 1, z: this.ears.z };
    this.puff(here, { pitch: 900, to: 45, loud: 1.7, long: 0.9, type: 'lowpass' });
    this.ring(here, { pitch: 100, to: 31, loud: 0.55, long: 1.5, type: 'sawtooth' }, 6);
    this.ring(here, { pitch: 48, to: 30, loud: 0.9, long: 1.8, attack: 0.02 }, 6);
    for (let i = 0; i < 9; i++) this.cast({ x: Math.random() * 18 - 8, y: 1, z: Math.random() < 0.5 ? -2 : 2 }, 'snap', 0.35, { after: 0.25 + Math.random() * 1.1, reach: 4 });
  }

  /** A tin drum getting further away, whatever finds it, and flares spitting as they sink. */
  private lures({ lures, craft, dive }: Sub, dt: number): void {
    const was = this.sent;
    this.sent = { dive, all: new Map(lures.map((l) => [l.id, { ...l, bitten: worried(l) }])) };
    if (!was || was.dive !== dive) return;
    this.seaward = true;
    /** Brought near enough to make out, from the side it is on. */
    const spotOf = (l: Lure) => {
      const at = toLocal(craft, l);
      const off = { x: at.x - this.ears.x, y: at.y - this.ears.y, z: at.z - this.ears.z };
      const far = Math.max(1, Math.hypot(off.x, off.y, off.z));
      const near = Math.min(1, 7 / far);
      return { spot: { x: this.ears.x + off.x * near, y: this.ears.y + off.y * near, z: this.ears.z + off.z * near }, much: 1 / (1 + (far / 26) ** 1.5) };
    };
    for (const l of lures) {
      const old = was.all.get(l.id);
      const { spot, much } = spotOf(l);
      if (l.kind === 'flare') {
        if (!old) {
          this.cast(spot, 'snap', 0.8, { rate: 0.6, reach: 6 });
          this.puff(spot, { pitch: 700, to: 3200, loud: 1.8, long: 1.6, q: 0.6 });
        } else if (Math.random() < dt * 9) {
          this.puff(spot, { pitch: 2300 + Math.random() * 1400, to: 1700, loud: 0.8 * much, long: 0.3, q: 0.8 });
          if (Math.random() < 0.4) this.cast(spot, 'spit', 0.5 * much, { reach: 6 });
        }
        continue;
      }
      const bitten = worried(l);
      if (bitten && old && !old.bitten) {
        // Teeth through tin.
        this.cast(spot, 'crack', 1 * much + 0.2, { reach: 8, rate: 1.2 });
        this.cast(spot, 'clang', 1.1 * much + 0.2, { reach: 8, rate: 1.7, after: 0.06 });
        this.ring(spot, { pitch: 1900, to: 700, loud: 0.3 * much, long: 0.5, type: 'sawtooth', after: 0.1 }, 8);
      }
      // A march, until something shakes it out of time.
      const step = Math.floor(l.age / 0.155);
      if (!old || Math.floor(old.age / 0.155) === step) continue;
      if (bitten ? Math.random() < 0.45 : MARCH[step % MARCH.length]) {
        const strong = step % 8 === 0;
        this.cast(spot, 'knock', (strong ? 1 : 0.62) * much, { rate: strong ? 1.45 : 1.75, reach: 8 });
        this.cast(spot, 'clink', 0.3 * much, { rate: 1.7, reach: 8 });
      }
      if (bitten && Math.random() < 0.2) this.cast(spot, 'clang', 0.75 * much, { rate: 1.4 + Math.random() * 0.6, reach: 8 });
    }
    for (const [id, l] of was.all) if (!lures.some((o) => o.id === id)) {
      const { spot, much } = spotOf(l);
      if (l.kind === 'flare') this.cast(spot, 'quench', 0.5 * much, { reach: 6 });
      // The spring lets go.
      else this.ring(spot, { pitch: 900, to: 160, loud: 0.25 * much, long: 0.8, type: 'triangle' }, 8);
    }
    this.seaward = false;
  }
  private sent: { dive: number; all: Map<number, Lure & { bitten: boolean }> } | null = null;

  private thud(l: Sub['loose'][number], loud: number, wet: boolean): void {
    if (wet) return this.cast(l, 'splash', 0.6 * loud, { rate: 1.35 });
    const { kind } = l;
    if (kind === 'duck') {
      this.ring(l, { pitch: 640, to: 1150, loud: 0.3 * loud, long: 0.09, type: 'sawtooth' });
      return this.ring(l, { pitch: 1000, to: 560, loud: 0.26 * loud, long: 0.14, type: 'sawtooth', after: 0.09 });
    }
    if (kind === 'gnome') this.ring(l, { pitch: 900, to: 480, loud: 0.2 * loud, long: 0.2, type: 'triangle' });
    const [stuff, rate, much] = LANDS[kind] ?? ['knock', 1, 1];
    this.cast(l, stuff, 0.75 * much * loud, { rate });
  }

  /** The board's hum, which sags as the jars run down; the fan; and boxes that are going, or have gone. */
  private current({ grid }: Sub, dt: number): void {
    const now = this.context!.currentTime;
    const { board, junctions } = SUB;
    const load = grid.main ? grid.drawn / 4.5 : 0;
    const starved = grid.main && grid.made < grid.drawn ? Math.max(0, 1 - grid.charge / 0.14) : 0;
    this.mains.gain.gain.setTargetAtTime(grid.main ? 0.012 + load * 0.05 : 0, now, grid.main ? 0.25 : 0.06);
    for (const [i, o] of this.mains.pitch.entries()) o.frequency.setTargetAtTime((i ? 150.7 : 100) * (grid.main ? 1 - starved * 0.28 : 0.35), now, 0.2);
    this.dull(this.mains.veil, this.clearAt(board.main));
    const fan = live(grid, SCRUBBER);
    this.fan.gain.gain.setTargetAtTime(fan ? 0.13 : 0, now, fan ? 0.6 : 0.9);
    this.fan.tone.frequency.setTargetAtTime((fan ? 430 : 130) + Math.sin(now * 31) * 25, now, fan ? 0.7 : 0.6);
    this.dull(this.fan.veil, this.clearAt(junctions[SCRUBBER]!));
    // Lamps going out are a sigh all through the boat, and coming back a rise.
    const lit = live(grid, LAMPS);
    if (this.lit !== null && lit !== this.lit) this.ring({ x: this.ears.x, y: this.ears.y + 1, z: this.ears.z }, lit ? { pitch: 62, to: 118, loud: 0.2, long: 0.7, attack: 0.1, type: 'triangle' } : { pitch: 124, to: 34, loud: 0.34, long: 1.3, type: 'triangle' });
    this.lit = lit;
    if ((this.arcs -= dt) > 0) return;
    this.arcs = 0.05 + Math.random() * 0.12;
    for (const [i, box] of grid.boxes.entries()) {
      // Loud enough to be hunted for, and quicker as it gets worse.
      const wild = box.sparks > 0 ? 0.9 : live(grid, i) && box.damp > 0.04 ? 0.3 + box.damp * 0.6 : box.broken ? 0.015 : 0;
      if (Math.random() < wild) this.cast(junctions[i]!, 'snap', 0.3 + wild * 0.4, { reach: 3.4 });
    }
  }

  /** All the fires as one roar, from the one that is loudest here, with each spitting for itself. */
  private burning({ fires }: Sub, dt: number): void {
    const now = this.context!.currentTime;
    const loud = (f: Sub['fires'][number]) => f.size / (1 + Math.hypot(f.x - this.ears.x, f.y - this.ears.y, f.z - this.ears.z));
    const [first] = [...fires].sort((a, b) => loud(b) - loud(a));
    const all = Math.min(1.6, fires.reduce((sum, f) => sum + f.size, 0));
    this.blaze.gain.gain.setTargetAtTime(first ? 0.12 + all * 0.55 : 0, now, 0.25);
    this.blaze.tone.frequency.setTargetAtTime(150 + all * 170 + Math.sin(now * 7.3) * 30, now, 0.1);
    if (!first) return;
    const { panner, veil } = this.blaze;
    for (const [axis, to] of [[panner.positionX, first.x], [panner.positionY, first.y + 0.4], [panner.positionZ, first.z]] as const) axis.setTargetAtTime(to, now, 0.3);
    this.dull(veil, this.clearAt(first));
    if ((this.licks -= dt) > 0) return;
    this.licks = (0.03 + Math.random() * 0.16) / (0.5 + all * 0.6);
    const f = fires[Math.floor(Math.random() * fires.length)]!;
    this.cast(f, Math.random() < 0.72 ? 'spit' : 'lick', (0.12 + Math.random() * 0.3) * (0.4 + f.size * 0.7), { rate: Math.random() < 0.2 ? 0.55 : 1 });
  }

  /** Engine, sonar, knocks, and the hull about to give. */
  private craft(self: Player, sub: Sub, dt: number): void {
    const c = sub.craft;
    const now = this.context!.currentTime;
    const push = powerOf(c) * (0.25 + Math.abs(c.throttle) * 0.75);
    const { firebox } = SUB;
    this.fire.gain.gain.setTargetAtTime(c.fire * 0.22 + Math.max(0, c.fire - TUNING.craft.roarAt) * 1.6, now, 0.3);
    this.fire.tone.frequency.setTargetAtTime(170 + c.fire * 330, now, 0.3);
    if (c.fire > 0.03 && (this.spit -= dt) <= 0) {
      this.spit = (0.08 + Math.random() * 0.7) / (0.3 + c.fire);
      this.cast(firebox, 'spit', 0.06 + Math.random() * 0.14);
    }
    // A shovel goes in with a scrape and a whoosh. A rake drags it out again.
    if (this.coal !== null && Math.abs(c.fire - this.coal) > 0.05) {
      const into = c.fire > this.coal;
      this.cast(firebox, 'coal', 0.6, { rate: into ? 1 : 0.85 });
      this.cast(firebox, 'clink', 0.2, { rate: 0.6 });
      if (into) this.puff(firebox, { pitch: 260, to: 520, loud: 0.7, long: 0.55, type: 'lowpass', after: 0.26 });
    }
    this.coal = c.fire;
    this.engine.gain.setTargetAtTime(push * 0.3, now, 0.4);
    this.engineTone.frequency.setTargetAtTime(90 + push * 190, now, 0.4);
    const { flywheel } = SUB;
    if (Math.floor(c.turns * 2) !== Math.floor(this.turns * 2)) {
      // Steam in one end of the cylinder, then the valve gear going over.
      this.cast(flywheel, 'chuff', 0.28 + push * 0.5, { rate: 0.85 + push * 0.3, reach: 3 });
      this.cast(flywheel, 'clack', 0.1 + push * 0.14, { after: 0.11 / (0.6 + push) });
    }
    this.turns = c.turns;

    const sonar = SUB.posts.find((p) => p.kind === 'sonar')!.at;
    this.seaward = true;
    if (c.ping && c.ping.id !== this.pinged && c.ping.age < 1) {
      // Heard all over the sub, and by anything outside it.
      this.ring(sonar, { pitch: 1240, to: 1215, loud: 0.5, long: 2.2 }, 10);
      this.ring(sonar, { pitch: 622, to: 610, loud: 0.3, long: 1.4 }, 10);
      const near = c.ping.echoes.filter(Boolean).map(Math.abs).sort((a, b) => a - b);
      for (const part of [0, 0.35, 0.7]) {
        const far = near[Math.floor(near.length * part)];
        if (far) this.ring(sonar, { pitch: 1225, to: 1190, loud: 0.13 * (1 - part * 0.6), long: 0.9, attack: 0.06, after: far / TUNING.sonar.speed }, 3);
      }
    }
    if (c.ping?.shape && c.ping.id !== this.pinged && c.ping.age < 1) {
      // Rock rings back clean. This does not.
      const after = Math.hypot(c.ping.shape.x - c.ping.x, c.ping.shape.z - c.ping.z) / TUNING.sonar.speed;
      this.ring(sonar, { pitch: 930, to: 610, loud: 0.28, long: 0.8, attack: 0.05, type: 'triangle', after }, 4);
    }
    this.seaward = false;
    this.pinged = c.ping?.id ?? 0;
    // In the operator's ears: whatever they are steering by, far away.
    const bound = voiceOf(JOBS[sub.trip.job]?.site);
    const bell = c.heard.find((h) => h.kind === bound);
    if (bell && self.post >= 0 && this.level.posts[self.post]?.kind === 'sonar' && (this.toll -= dt) <= 0) {
      this.toll = { bell: 2.85, organ: 0.45, hammer: HAMMER.every }[bound];
      const ahead = bell.bearing;
      // The bow is +X, so a bearing becomes a place to the side it comes from.
      const spot = { x: self.x + Math.cos(ahead) * 3, y: self.y + 1, z: self.z + Math.sin(ahead) * 3 };
      this.seaward = true;
      const loud = 0.06 + bell.loud * 0.3;
      if (bound === 'bell') this.ring(spot, { pitch: 740, to: 732, loud, long: 2.2, attack: 0.02 }, 4);
      else if (bound === 'organ') this.pipe(spot, Math.floor(c.clock / 0.45), loud * 0.7, 4);
      else this.stroke(spot, loud * 1.6, 4);
      this.seaward = false;
    }

    const jolt = sub.ship?.jolt ?? (sub.plane ? { x: this.ears.x, y: this.ears.y - 1, z: this.ears.z, id: sub.plane.jolt.id, hard: sub.plane.jolt.hard * 2 } : c.jolt);
    if (this.jolted !== null && jolt.id && jolt.id !== this.jolted) {
      const { hard, ...spot } = jolt;
      const loud = Math.min(1, hard / 2);
      this.puff(spot, { pitch: 110, to: 34, loud: 1.2 + loud * 2, long: 0.5 + loud * 0.5, type: 'lowpass' });
      this.puff(spot, { pitch: 700, to: 240, loud: 0.5 * loud, long: 1.1, q: 1.2, after: 0.05 });
      this.creak(spot, 0.2 + loud * 0.35);
      this.cast(spot, 'crack', 0.3 + loud * 0.6, { reach: 5 });
      // Everything on a shelf or a hook, all over the vessel.
      for (let i = 0; i < 3 + loud * 6; i++) this.cast({ x: this.ears.x + (Math.random() - 0.5) * 6, y: this.ears.y + Math.random(), z: this.ears.z + (Math.random() - 0.5) * 3 }, (['clink', 'knock', 'glass'] as const)[i % 3]!, 0.05 + loud * 0.09, { after: 0.08 + Math.random() * 0.7 });
      this.duck = Math.max(this.duck, loud * 0.8);
    }
    this.jolted = jolt.id;

    // The hull creaks at the very place it will open, faster as it goes.
    const omen = sub.omen ? `${sub.omen.x},${sub.omen.z}` : '';
    if (omen !== this.omen) [this.omen, this.creakIn] = [omen, 0];
    if (sub.omen && (this.creakIn -= dt) <= 0) {
      this.creakIn = 1.3 + Math.random() * 0.5;
      this.creak(sub.omen, 0.3 + c.strain * 0.15);
    }

    // Levers click along their teeth.
    const helm = SUB.levers;
    for (const [i, [value, spot]] of ([[c.throttle, helm.throttle], [c.ballast, helm.ballast], [c.wheel, helm.throttle]] as const).entries()) {
      const tooth = Math.round(value * 5);
      if (tooth !== this.levers[i]) this.cast({ ...spot, y: spot.y + 0.8 }, i === 2 ? 'creak' : 'tooth', i === 2 ? 0.1 : 0.32, { rate: i === 2 ? 1.5 : 1.1 });
      this.levers[i] = tooth;
    }
  }

  /** One beat of the organ's waltz, a little flat, from a tune that never gets to the end. */
  private pipe(spot: Spot, beat: number, loud: number, reach: number): void {
    const note = WALTZ[beat % WALTZ.length]!;
    const pitch = (n: number) => 440 * 2 ** ((n + Math.sin(beat * 1.7) * 0.12) / 12);
    if (note !== null) for (const [up, part] of [[0, 1], [12.1, 0.4], [19, 0.15]] as const) this.ring(spot, { pitch: pitch(note + up), loud: loud * part, long: beat % 3 ? 0.42 : 0.75, type: 'triangle', attack: 0.04 }, reach);
    if (beat % 3 === 0) this.ring(spot, { pitch: pitch(beat % 6 ? -22 : -17), loud: loud * 0.7, long: 0.5, type: 'triangle', attack: 0.03 }, reach);
  }
  /** One blow of the steam hammer. */
  private stroke(spot: Spot, loud: number, reach: number): void {
    this.ring(spot, { pitch: 92, to: 38, loud: loud * 1.6, long: 0.5, type: 'triangle' }, reach);
    this.ring(spot, { pitch: 1370, to: 1350, loud: loud * 0.3, long: 0.9 }, reach);
    this.ring(spot, { pitch: 2210, to: 2180, loud: loud * 0.12, long: 0.5 }, reach);
    this.puff(spot, { pitch: 900, to: 3200, loud: loud * 0.5, long: 0.5, q: 0.6, after: 0.35 });
  }

  /** What is heard of the village and of the Kettles from close by, through the hull or in the water. */
  private places(self: Player, sub: Sub): void {
    const { craft: c, trip } = sub;
    const was = this.site;
    this.site = { clock: c.clock, chores: trip.chores, dive: sub.dive };
    if (!was || was.dive !== sub.dive || c.clock <= was.clock || c.clock - was.clock > 1) return;
    const ears = this.ears;
    /** Something out in the world, brought near enough to hear and made as soft as it should be. */
    const from = (at: { x: number; y: number; z: number }, most: number): { spot: Spot; near: number } | null => {
      const l = toLocal(c, at);
      const [dx, dy, dz] = [l.x - ears.x, l.y - ears.y, l.z - ears.z];
      const far = Math.hypot(dx, dy, dz);
      if (far > most) return null;
      const k = Math.min(1, 5 / Math.max(far, 0.1));
      return { spot: { x: ears.x + dx * k, y: ears.y + dy * k, z: ears.z + dz * k }, near: (1 - far / most) ** 1.6 * (self.out ? 1 : 0.55) };
    };
    const passed = (every: number, start = 0) => Math.floor((c.clock - start) / every) !== Math.floor((was.clock - start) / every);
    this.seaward = true;
    if (passed(0.45)) {
      const o = from(PLACES.sump.beacon, 75);
      if (o) this.pipe(o.spot, Math.floor(c.clock / 0.45), 0.04 + o.near * 0.2, 7);
    }
    if (passed(HAMMER.every)) {
      const h = from(PLACES.kettles.beacon, 90);
      if (h) this.stroke(h.spot, 0.06 + h.near * 0.75, 8);
    }
    for (const [i, g] of GEYSERS.entries()) {
      if (calmed(i, trip.chores)) continue;
      const at = { x: g.x, y: KETTLES.floor + 1, z: g.z };
      const { warns, blows } = TUNING.geyser;
      if (passed(g.every, g.start - warns)) {
        const r = from(at, 50);
        if (r) for (let k = 0; k < 6; k++) this.ring(r.spot, { pitch: 38 + k * 5, to: 46 + k * 7, loud: (0.1 + k * 0.05) * (0.3 + r.near), long: 1.1, type: 'triangle', attack: 0.3, after: k * 0.8 }, 6);
      }
      if (passed(g.every, g.start)) {
        const b = from(at, 80);
        if (!b) continue;
        this.puff(b.spot, { pitch: 160, to: 60, loud: 0.4 + b.near * 2.6, long: 0.8, type: 'lowpass' });
        this.puff(b.spot, { pitch: 500, to: 1500, loud: 0.15 + b.near * 1.5, long: blows, q: 0.4 });
        this.puff(b.spot, { pitch: 240, to: 110, loud: 0.2 + b.near * 1.6, long: blows, type: 'lowpass' });
        for (let k = 0; k < 14; k++) this.blip(b.spot, Math.random() * blows, b.near * 0.4);
        this.duck = Math.max(this.duck, b.near * 0.7);
      }
    }
    for (const [i, now] of trip.chores.entries()) {
      const before = was.chores[i] ?? 0;
      if (now <= before) continue;
      const { kind } = CHORES[i]!;
      const at = kind === 'sounding' ? { spot: SUB.posts.find((p) => p.kind === 'sonar')!.at, near: 1 } : from(CHORES[i]!, 30);
      if (!at) continue;
      if (now >= 1) {
        // Done: two notes going up, for the lamp, the valve and the sounding alike.
        for (const [k, pitch] of [523, 784].entries()) this.ring(at.spot, { pitch, loud: 0.16, long: 0.9, attack: 0.01, after: k * 0.13 }, 6);
        if (kind === 'valve') this.cast(at.spot, 'clack', 0.8, { rate: 0.6, reach: 5 });
        if (kind === 'lantern') this.puff(at.spot, { pitch: 300, to: 900, loud: 0.5, long: 0.35 });
      } else if (Math.floor(now * 14) !== Math.floor(before * 14)) this.cast(at.spot, kind === 'valve' ? 'creak' : 'tooth', kind === 'valve' ? 0.45 : 0.3, { rate: kind === 'valve' ? 0.7 : 1.5, reach: 4 });
    }
    // Somebody in a barrel, who has heard them coming.
    if (passed(3.4) || passed(3.4, 0.22) || passed(3.4, 0.44)) {
      const n = trip.pieces[NEPHEW];
      const aboard = trip.stowed.includes(NEPHEW);
      const at = aboard ? { spot: { x: (SUB.pen.x0 + SUB.pen.x1) / 2, y: (SUB.pen.y0 + SUB.pen.y1) / 2, z: (SUB.pen.z0 + SUB.pen.z1) / 2 }, near: 0.35 } : n && from(n, 22);
      if (at) this.cast(at.spot, 'knock', 0.12 + at.near * 0.5, { rate: 0.8, reach: 4 });
    }
    this.seaward = false;
  }
  private site: { clock: number; chores: number[]; dive: number } | null = null;

  /** What the hunter says, through the hull, from the side it is on. The sonar operator hears it best. */
  private hunter(self: Player, sub: Sub): void {
    const { call, mood } = sub.hunter;
    const fresh = this.called !== null && call.id !== this.called;
    this.called = call.id;
    if (!fresh || mood === 'away') return;
    const at = fromSub(sub.craft, sub.hunter);
    const far = Math.hypot(at.ahead, at.up, at.aside);
    const near = Math.min(1, 7 / Math.max(far, 1));
    const spot = { x: at.ahead * near, y: 1 + at.up * near, z: at.aside * near };
    const listening = self.post >= 0 && this.level.posts[self.post]?.kind === 'sonar';
    const loud = Math.min(1, (listening ? 0.55 : 0.2) + 0.8 / (1 + (far / 30) ** 2));
    this.duck = Math.max(this.duck, 0.4 + loud * 0.6);
    this.seaward = true;
    this.voice(call.kind, spot, loud);
    this.seaward = false;
  }

  /** What stands in the gulf: its breath as its eyes open and shut, and what it says when it is roused. All of it lower than anything else. */
  private giant(sub: Sub): void {
    const { giant, craft } = sub;
    const was = this.vast;
    const open = giant.mood === 'hunting' || giant.mood === 'holding' || watching(craft.clock);
    this.vast = { call: giant.call.id, open, dive: sub.dive };
    if (!was || was.dive !== sub.dive || craft.y > TUNING.giant.heard.depth) return;
    const at = fromSub(craft, GIANT);
    const far = Math.hypot(at.ahead, at.up, at.aside);
    if (far > TUNING.giant.heard.from) return;
    const near = 7 / Math.max(far, 7);
    const spot = { x: at.ahead * near, y: 1 + at.up * near, z: at.aside * near };
    this.seaward = true;
    if (giant.call.id !== was.call) this.moan(giant.call.kind, spot, fromSub(craft, giant.hand));
    else if (open !== was.open) {
      // In, as they open; and out.
      const loud = 0.6 * Math.min(1, 150 / far);
      this.puff(spot, open ? { pitch: 130, to: 420, q: 1.3, loud, long: 2.6 } : { pitch: 380, to: 90, q: 1.3, loud, long: 3.4 });
      this.ring(spot, { pitch: open ? 41 : 55, to: open ? 55 : 34, loud: loud * 0.3, long: 3, attack: 1.2 }, 11);
    }
    this.seaward = false;
  }
  private vast: { call: number; open: boolean; dive: number } | null = null;

  private moan(kind: Notice, spot: Spot, hand: { ahead: number; up: number; aside: number }): void {
    const low = (pitch: number, to: number, loud: number, long: number, after = 0) => {
      // Too low for small speakers by itself, so its overtones go along.
      for (const [k, share] of [[1, 1], [2.02, 0.55], [3.05, 0.3]] as const) this.ring(spot, { pitch: pitch * k, to: to * k, loud: loud * share * 0.6, long, attack: long * 0.35, after }, 11);
    };
    this.duck = Math.max(this.duck, 0.8);
    if (kind === 'stir') {
      low(36, 58, 0.55, 4);
      this.growl(spot, 44, 60, 0.5, 3.6, 0.4, 9);
    } else if (kind === 'reach') {
      low(34, 88, 0.75, 4.5);
      this.growl(spot, 48, 104, 0.9, 4, 0.3, 11);
      // Rock let go of, after a very long time.
      for (let i = 0; i < 14; i++) this.puff(spot, { pitch: 90 + Math.random() * 190, to: 60, q: 2, loud: 0.8, long: 0.3 + Math.random() * 0.4, after: 1 + i * 0.22 + Math.random() * 0.15 });
    } else if (kind === 'grab' || kind === 'squeeze') {
      const on = { x: Math.max(-8, Math.min(8, hand.ahead)), y: 1, z: Math.sign(hand.aside) * 4 };
      const hard = kind === 'grab' ? 1 : 1.3;
      this.puff(on, { pitch: 120, to: 38, loud: 2.4 * hard, long: 0.9, type: 'lowpass' });
      for (let i = 0; i < 5; i++) this.creak({ ...on, x: on.x - 6 + i * 3 }, 0.35 * hard);
      this.growl(spot, kind === 'grab' ? 62 : 96, 40, 0.8 * hard, 3, 0.2, 10);
      low(kind === 'grab' ? 58 : 80, 36, 0.5, 3.5, 0.2);
    } else {
      low(66, 29, 0.55, 5.5);
      this.puff(spot, { pitch: 420, to: 80, q: 0.9, loud: 0.7, long: 5 });
    }
  }

  /** Songs and clicks from the harmless, a long way softer than the hunter and never sharp-edged. */
  private wild(self: Player, sub: Sub): void {
    for (const id of this.cries.keys()) if (!sub.wild.some((w) => w.id === id)) this.cries.delete(id);
    for (const w of sub.wild) {
      const was = this.cries.get(w.id);
      this.cries.set(w.id, w.cries);
      if (was === undefined || was === w.cries) continue;
      const at = fromSub(sub.craft, w);
      const far = Math.hypot(at.ahead, at.up, at.aside);
      const near = Math.min(1, 7 / Math.max(far, 1));
      const spot = { x: at.ahead * near, y: 1 + at.up * near, z: at.aside * near };
      const listening = self.post >= 0 && this.level.posts[self.post]?.kind === 'sonar';
      const loud = (listening ? 0.2 : 0.1) + 0.26 / (1 + (far / 28) ** 2);
      this.seaward = true;
      if (w.species === 'whale') {
        // Three or four long notes, never the same song twice, with the sea floor answering.
        const root = 88 / w.size;
        let after = 0;
        for (let i = 0; i < 3 + (w.cries % 2); i++) {
          const pitch = root * [1, 1.5, 1.335, 2, 1.782][(w.id * 3 + w.cries * 2 + i * 3) % 5]!;
          const long = 1.7 + ((w.id + w.cries + i) % 3) * 0.7;
          const to = pitch * (i % 2 ? 1.26 : 0.84);
          this.ring(spot, { pitch, to, loud, long, attack: long * 0.45, after }, 11);
          this.ring(spot, { pitch: pitch * 2.01, to: to * 2, loud: loud * 0.22, long, attack: long * 0.5, after }, 11);
          this.ring(spot, { pitch, to, loud: loud * 0.28, long: long * 1.3, attack: long * 0.6, after: after + 0.9 }, 11);
          after += long * 0.8;
        }
      } else for (let i = 0; i < 7; i++) this.puff(spot, { pitch: 1900 - i * 130, q: 12, loud: loud * 2.4, long: 0.03, after: i * 0.09 + (i > 3 ? 0.3 : 0) });
      this.seaward = false;
    }
  }
  private readonly cries = new Map<number, number>();

  private voice(kind: Call, spot: Spot, loud: number): void {
    const say = (pitch: number, to: number, l: number, long: number, after = 0, type: OscillatorType = 'triangle') => {
      // Two throats, not quite in tune.
      this.ring(spot, { pitch, to, loud: l * loud, long, attack: long * 0.3, after, type }, 9);
      this.ring(spot, { pitch: pitch * 1.03, to: to * 1.045, loud: l * loud * 0.6, long, attack: long * 0.35, after }, 9);
    };
    if (kind === 'curious') {
      // A question, asked twice.
      say(105, 225, 0.5, 1.3);
      say(120, 290, 0.5, 1.5, 1.5);
    } else if (kind === 'hunting') {
      // Clicks closing up into a growl.
      for (let i = 0, t = 0; i < 12; i++, t += 0.27 * 0.84 ** i) this.puff(spot, { pitch: 1150, to: 700, q: 7, loud: loud * 2.2, long: 0.05, after: t });
      say(74, 49, 0.3, 1.6, 1.45, 'sawtooth');
      this.growl(spot, 74, 46, 0.8 * loud, 1.9, 1.4);
    } else if (kind === 'losing') {
      // A long way down.
      say(250, 72, 0.5, 3.6);
    } else if (kind === 'charge') {
      say(82, 330, 0.75, 2.4, 0, 'sawtooth');
      say(164, 640, 0.35, 2.4, 0.1);
      this.puff(spot, { pitch: 260, to: 1500, q: 1.5, loud: 1.3 * loud, long: 2.5 });
      say(96, 41, 0.4, 1.8, 2.3, 'sawtooth');
      this.growl(spot, 78, 230, 0.8 * loud, 2.5);
      this.growl(spot, 110, 38, 1.3 * loud, 2.2, 2.25);
    } else if (kind === 'stalking') {
      // Low, close, and almost a purr. It has seen something small.
      for (let i = 0, t = 0; i < 9; i++, t += 0.19 + i * 0.012) this.puff(spot, { pitch: 420, to: 260, q: 9, loud: loud * 1.8, long: 0.06, after: t });
      say(58, 88, 0.45, 2.6, 0.4);
      this.growl(spot, 52, 66, 0.5 * loud, 2.6, 0.4, 13);
      say(171, 158, 0.16, 2.2, 0.9);
    } else if (kind === 'lunge') {
      say(130, 540, 0.8, 0.9, 0, 'sawtooth');
      say(70, 34, 0.5, 1.5, 0.7, 'sawtooth');
      this.growl(spot, 150, 480, 1.1 * loud, 0.9);
      this.growl(spot, 92, 34, 1.3 * loud, 1.6, 0.7);
      this.puff(spot, { pitch: 300, to: 2200, q: 1.1, loud: 1.8 * loud, long: 1.1 });
    } else if (kind === 'fooled') {
      // Two barks of delight, and a mouthful.
      for (const [k, after] of [0, 0.5].entries()) {
        say(120 + k * 30, 260 + k * 60, 0.55, 0.36, after, 'sawtooth');
        this.growl(spot, 120 + k * 25, 210, 0.9 * loud, 0.4, after, 34);
      }
      this.growl(spot, 96, 62, 0.8 * loud, 1.7, 1.05, 19);
    } else if (kind === 'stung') {
      // It did not know that anything could hurt.
      say(760, 130, 0.7, 1.1, 0, 'sawtooth');
      say(1130, 210, 0.3, 0.9, 0.04);
      this.growl(spot, 210, 48, 1.2 * loud, 1.9, 0.15, 41);
      this.puff(spot, { pitch: 1700, to: 240, q: 1, loud: 1.5 * loud, long: 1.6, after: 0.2 });
    } else {
      // Its side dragging down the planks.
      for (let i = 0; i < 9; i++) this.puff(spot, { pitch: 240 + Math.random() * 260, to: 130, q: 5, loud: 1.1, long: 0.35, after: i * 0.24 + Math.random() * 0.1 });
      this.creak(spot, 0.4);
    }
  }

  /** A throat longer than a goblin, torn in the middle: a buzz broken up by something slower, through a mouth that opens. */
  private growl(spot: Spot, pitch: number, to: number, loud: number, long: number, after = 0, flutter = 27): void {
    const c = this.context!;
    const when = c.currentTime + after;
    const end = when + long;
    const [buzz, tear, deep, torn] = [c.createOscillator(), c.createOscillator(), c.createGain(), c.createGain()];
    buzz.type = 'sawtooth';
    buzz.frequency.setValueAtTime(pitch, when);
    buzz.frequency.exponentialRampToValueAtTime(to, end);
    tear.type = 'triangle';
    tear.frequency.setValueAtTime(flutter, when);
    tear.frequency.linearRampToValueAtTime(flutter * 0.6, end);
    deep.gain.value = 0.5;
    torn.gain.value = 0.5;
    tear.connect(deep).connect(torn.gain);
    buzz.connect(torn);
    const all = this.fade(when, loud, long, long * 0.25);
    for (const [from, open, q, much] of [[230, 520, 3, 1.5], [640, 1250, 4, 0.8], [90, 130, 1, 1.2]] as const) {
      const f = c.createBiquadFilter();
      f.type = 'bandpass';
      f.Q.value = q;
      f.frequency.setValueAtTime(from, when);
      f.frequency.linearRampToValueAtTime(open, when + long * 0.4);
      f.frequency.linearRampToValueAtTime(from * 0.8, end);
      const g = c.createGain();
      g.gain.value = much;
      torn.connect(f).connect(g).connect(all);
    }
    all.connect(this.at(spot, 9));
    for (const o of [buzz, tear]) {
      o.start(when);
      o.stop(end + 0.05);
      this.count(o);
    }
  }

  /** The hull complains now and then, more often the more water is aboard. */
  private groan(self: Player, sub: Sub, dt: number): void {
    if ((this.nextGroan -= dt) > 0) return;
    const wet = sub.levels.reduce((sum, l, i) => sum + Math.max(0, l - this.level.rooms[i]!.floor), 0);
    this.nextGroan = (9 + Math.random() * 16) / (1 + wet * 0.25 + sub.craft.strain * 3);
    const side = Math.random() < 0.5 ? -4 : 4;
    const spot = { x: self.x + (Math.random() - 0.5) * 16, y: self.y + 1, z: side };
    this.creak(spot, 0.16 + Math.random() * 0.14 + sub.craft.strain * 0.12);
    // Deep enough, bolts let go somewhere, and the whole hull hums with it.
    if (sub.trip.phase !== 'dock' && Math.random() < sub.craft.strain * 1.4) {
      this.seaward = true;
      this.cast(spot, 'ping', 0.25 + sub.craft.strain * 0.3, { rate: 0.7 + Math.random() * 0.6, after: 0.6 + Math.random(), reach: 5 });
      this.ring(spot, { pitch: 46 + Math.random() * 12, to: 35, loud: 0.3 + sub.craft.strain * 0.3, long: 4.5, attack: 1.4, type: 'triangle', after: 0.9 }, 8);
      this.seaward = false;
    }
  }

  private creak(spot: Spot, loud: number): void {
    this.cast(spot, 'groan', loud * 1.5, { rate: 0.7 + Math.random() * 0.6, reach: 3 });
    const pitch = 48 + Math.random() * 40;
    const long = 1.2 + Math.random() * 1.6;
    this.ring(spot, { pitch, to: pitch * (Math.random() < 0.5 ? 0.7 : 1.35), loud: loud * 0.45, long, type: 'triangle', attack: long * 0.35 });
  }

  /** Water pouring from deck to deck, loudest where it lands, and running from room to room. */
  private pouring(sub: Sub): void {
    for (const [i, o] of this.level.openings.entries()) {
      if (o.rooms[0] === o.rooms[1]) continue;
      const bottom = sub.levels[o.rooms[0]]!;
      const deep = sub.levels[o.rooms[1]]! - o.y1;
      const loud = deep > 0.004 && !brimming(this.level, sub.levels, o) && !covered(this.level, sub.open, o) ? Math.min(1, 0.12 + deep * 2.2) : 0;
      this.fall(i, { x: (o.x0 + o.x1) / 2, y: bottom, z: (o.z0 + o.z1) / 2 }, loud * 0.7 * Math.min(1, 0.3 + (o.y1 - bottom) * 0.5), 1300 - loud * 700);
    }
    for (const [i, way] of this.ways.entries()) {
      const loud = sub.open[i] === false ? 0 : Math.abs(running(this.level, sub, way));
      this.fall(this.level.openings.length + i, { x: way.x, y: way.foot, z: way.z }, loud ** 1.5 * 0.4, 1000 - loud * 450);
    }
  }

  private fall(i: number, spot: Spot, loud: number, pitch: number): void {
    const now = this.context!.currentTime;
    const fall = this.falls[i] ??= this.torrent(spot);
    fall.gain.gain.setTargetAtTime(loud, now, 0.2);
    fall.tone.frequency.setTargetAtTime(pitch, now, 0.3);
    fall.panner.positionY.setTargetAtTime(spot.y, now, 0.1);
    [fall.panner.positionX.value, fall.panner.positionZ.value] = [spot.x, spot.z];
    this.dull(fall.veil, this.clearAt({ ...spot, y: spot.y + 0.1 }));
  }

  private water(sub: Sub, dt: number): void {
    const c = this.context!;
    const now = c.currentTime;
    for (const [id, roar] of this.roars) {
      if (sub.leaks.some((l) => l.id === id)) continue;
      roar.gain.gain.setTargetAtTime(0, now, 0.08);
      roar.source.stop(now + 0.6);
      this.roars.delete(id);
    }
    for (const leak of sub.leaks) {
      let roar = this.roars.get(leak.id);
      if (!roar) {
        const n = outOf(leak);
        roar = { ...this.torrent({ x: leak.x + n.x * 0.3, y: leak.y, z: leak.z + n.z * 0.3 }, 1.8, 0.6), drip: 0.4 };
        this.roars.set(leak.id, roar);
        // A new leak announces itself: a groan, then the crack.
        if (leak.size < 0.05) {
          this.creak(leak, 0.35);
          this.cast(leak, 'crack', 0.8, { after: 0.5, reach: 4 });
        }
      }
      const drowned = (sub.levels[leak.room] ?? 0) > leak.y;
      const force = leak.size * (1 - leak.fixed * 0.7);
      roar.gain.gain.setTargetAtTime((0.02 + force ** 1.6 * 2.2) * (drowned ? 0.35 : 1) * (leak.size < 0.12 ? 0.2 : 1), now, 0.15);
      this.dull(roar.veil, leak.room < 0 ? 1 : this.clear[leak.room] ?? 1);
      roar.tone.frequency.setTargetAtTime(drowned ? 260 : 1700 - force * 900, now, 0.2);
      if (leak.size < 0.45 && !drowned && (roar.drip -= dt) <= 0) {
        roar.drip = (0.09 + 0.6 * (1 - leak.size * 2) ** 2) * (0.6 + Math.random() * 0.8);
        const floor = this.level.rooms[leak.room]!.floor;
        // On bare boards it only pats.
        const wet = (sub.levels[leak.room] ?? floor) > floor + 0.03;
        this.cast({ x: leak.x, y: floor, z: leak.z }, wet ? 'drip' : 'spit', wet ? 0.3 : 0.16, { rate: wet ? 0.8 + Math.random() * 0.5 : 0.35 });
      }
    }
  }

  /** The dock, the winch, whatever lands in the hold, and the counting of money. */
  private voyage(self: Player, { trip, craft, dive }: Sub): void {
    const was = this.trip;
    this.trip = { ...trip, blown: craft.blown, dive };
    if (!was || was.dive !== dive) return;
    const { pen, dump } = SUB;
    const afloat = this.level.kind === 'ship';
    // The aeroplane has none, and nothing that would work one.
    const winch = this.level.kind === 'plane' ? { x: 0, y: 0, z: 0 } : this.level.winch;
    const { notes } = this.level.dock;
    const note = notes[Math.floor(notes.length / 2)]!;
    const heap = afloat ? { x: 6.5, y: winch.y - 0.4, z: 2.35 } : { x: (pen.x0 + pen.x1) / 2, y: pen.y0 + 0.4, z: (pen.z0 + pen.z1) / 2 };
    const toll = (spot: Spot, after: number, loud: number) => {
      for (const [pitch, l, long] of [[523, 0.5, 2.6], [1307, 0.24, 1.6], [2110, 0.1, 0.8]] as const) this.ring(spot, { pitch, to: pitch * 0.994, loud: l * loud, long, after }, 8);
    };
    // A pawl dropping into a toothed wheel, and the rope groaning round the drum.
    if (Math.floor(trip.wound * 9) !== Math.floor(was.wound * 9)) {
      this.cast(winch, 'tooth', 0.4);
    }
    if (Math.floor(trip.wound * 0.8) !== Math.floor(was.wound * 0.8)) this.cast(winch, 'creak', 0.3, { rate: 0.8 });
    if (trip.stowed.length > was.stowed.length) {
      const heavy = !!LOOT[trip.mission][trip.stowed.at(-1)!]!.heavy;
      // Rattling up the chute, then landing on everything else.
      if (!afloat) for (let i = 0; i < 6; i++) this.cast({ ...heap, y: -1.5 + i * 0.6 }, 'clack', 0.25, { rate: 0.8 + i * 0.08, after: i * 0.07 });
      this.puff(heap, { pitch: heavy ? 95 : 210, to: 45, loud: heavy ? 2.6 : 1.3, long: heavy ? 0.6 : 0.25, type: 'lowpass', after: 0.62 });
      this.cast(heap, 'coins', heavy ? 0.5 : 0.35, { after: 0.64, rate: heavy ? 0.7 : 1 });
      if (heavy) this.cast(heap, 'clang', 0.5, { after: 0.62, rate: 0.6 });
    }
    const held = trip.pieces.findIndex((p) => p.by.includes(self.id));
    if (held !== was.pieces.findIndex((p) => p.by.includes(self.id))) this.puff(self, { pitch: held >= 0 ? 380 : 260, to: held >= 0 ? 700 : 120, loud: 0.5, long: 0.2, type: 'lowpass' });
    if (trip.rope.by !== was.rope.by) this.puff(toLocal(craft, trip.rope), { pitch: 700, to: 300, loud: 0.35, long: 0.18 });
    if (trip.rope.piece >= 0 && was.rope.piece < 0) {
      const at = toLocal(craft, trip.pieces[trip.rope.piece]!);
      this.ring(at, { pitch: 880, to: 860, loud: 0.35, long: 0.7, type: 'triangle' }, 6);
      this.puff(afloat ? BLOCK : MOUTH, { pitch: 500, to: 1400, loud: 0.4, long: 0.5 });
    }
    if (craft.blown && !was.blown) {
      // Doors falling open, tonnes of brass going out of them, and every tank blown at once.
      this.puff(dump, { pitch: 130, to: 30, loud: 3.2, long: 1.2, type: 'lowpass' });
      for (let i = 0; i < 6; i++) this.cast(heap, 'coins', 0.6 - i * 0.07, { rate: 0.95 - i * 0.07, after: 0.1 + i * 0.22 });
      for (let i = 0; i < 4; i++) this.cast(heap, 'clang', 0.5, { rate: 0.6 + Math.random() * 0.7, after: 0.15 + i * 0.3 });
      this.puff(self, { pitch: 300, to: 2400, loud: 1.1, long: 3.6, q: 0.6 });
      this.creak(self, 0.5);
    }
    if (trip.owned.length > was.owned.length) {
      // The brass counted out, and then somebody round the corner starts hammering at the sub.
      const till = STALL[WARES.findIndex((w) => w.key === trip.owned.at(-1))]!;
      for (let i = 0; i < 4; i++) this.cast(till, 'coins', 0.5, { rate: 0.9 + i * 0.08, after: i * 0.13 });
      toll(till, 0.62, 0.35);
      for (let i = 0; i < 5; i++) this.cast({ x: DOCK.x, y: 0.4, z: 6.5 }, 'clang', 0.4, { rate: 0.8 + (i % 2) * 0.12, after: 1.1 + i * 0.3 });
    }
    if (trip.phase === 'dock') {
      if (trip.job !== was.job || trip.mission !== was.mission) {
        this.puff(note, { pitch: 2600, to: 900, loud: 0.5, long: 0.16 });
        this.puff(note, { pitch: 160, to: 60, loud: 1.4, long: 0.14, type: 'lowpass', after: 0.22 });
      }
      if (trip.going !== null && Math.ceil(trip.going) !== Math.ceil(was.going ?? 99) && (was.going === null || trip.going < 5)) toll({ ...self, y: self.y + 1.5 }, 0, 0.5);
    }
    if (was.phase === 'dock' && trip.phase === 'dive') {
      for (const n of [0, 0.5, 1.6, 2.1]) toll(self, n, 0.7);
      this.puff(self, { pitch: 240, to: 90, loud: 1.2, long: 2.2, type: 'lowpass', after: 0.3 });
      this.creak(self, 0.3);
    }
    if (trip.phase === 'home' && was.phase === 'dive') {
      this.puff(self, { pitch: 900, to: 140, loud: 1.6, long: 1.6, type: 'lowpass' });
      toll(self, 0.5, 0.8);
      // One clink for each line of the reckoning, and a flourish under the last.
      const lines = Math.min(6, trip.stowed.length) + 1;
      for (let i = 0; i < lines; i++) for (const k of [0, 0.05]) this.ring(self, { pitch: 1700 + i * 110 + k * 5000, to: 1650 + i * 110, loud: 0.16, long: 0.22, after: 0.45 + i * 0.22 + k });
      if (trip.result!.pay) for (const [i, pitch] of [392, 494, 587, 784].entries()) this.ring(self, { pitch, to: pitch * 0.995, loud: 0.22, long: i === 3 ? 1.3 : 0.22, type: 'triangle', attack: 0.02, after: 0.7 + lines * 0.22 + i * 0.16 });
    }
  }
  private trip: (Trip & { blown: boolean; dive: number }) | null = null;

  /** The anchor going down, its cable running out, the windlass coming round a tooth at a time, and an axe. */
  private anchor({ ship }: Sub): void {
    const was = this.cable;
    const now = this.cable = ship && { ...ship.anchor };
    if (!was || !now) return;
    const { windlass } = SHIP;
    const bow = { x: HAWSE, y: windlass.y - 0.4, z: 0.6 };
    if (now.is === 'down' && was.is === 'home') {
      this.puff(bow, { pitch: 1500, to: 220, loud: 2.2, long: 1.1, type: 'lowpass', after: 0.25 });
      this.ring(bow, { pitch: 210, to: 190, loud: 0.5, long: 1.2 }, 4);
    }
    const teeth = Math.floor(now.cable * 2.6) - Math.floor(was.cable * 2.6);
    if (now.is === 'down' && was.is === 'down' && teeth) {
      const out = teeth > 0;
      this.cast(windlass, out ? 'knock' : 'tooth', out ? 0.55 : 0.5, { rate: out ? 0.7 : 0.75 });
      if (!out && Math.random() < 0.3) this.creak(windlass, 0.25);
    }
    if (now.is === 'home' && was.is === 'down') this.cast(bow, 'clang', 0.8, { rate: 0.75, reach: 5 });
    if (now.is === 'gone' && was.is === 'down') {
      // The last blow, and the end of it whipping out through the bow.
      this.puff(windlass, { pitch: 900, to: 90, loud: 2.6, long: 0.22, type: 'lowpass' });
      this.puff(bow, { pitch: 600, to: 2600, loud: 1.1, long: 0.4, after: 0.1 });
    }
  }
  private cable: { is: string; cable: number } | null = null;

  /** The guns: every job on them, the bang, and what comes of it. */
  private gunnery({ ship }: Sub): void {
    const was = this.armed;
    this.armed = ship && { guns: ship.guns, bow: ship.bow, throwers: ship.throwers, tow: ship.tow, clock: ship.clock, port: !!ship.gnomes?.gun, end: new Set(ship.shots.filter((s) => s.end).map((s) => s.id)), shots: new Set(ship.shots.map((s) => s.id)) };
    if (!was || !ship || ship.clock < was.clock) return;
    const thump = (spot: Spot, loud: number) => this.cast(spot, 'thump', loud * 0.6);
    for (const [i, g] of ship.guns.entries()) {
      const old = was.guns[i]!;
      const { x, z } = SHIP.cannons[i]!;
      const spot = { x, y: 0.9, z };
      if (g.bangs > old.bangs) this.bang(spot, 1);
      else if (g.step > old.step) thump(spot, 1.1);
      // The rammer, the swab and the wheels, each with every stroke.
      if (Math.floor(g.work * 6) > Math.floor(old.work * 6)) {
        if (g.step === 4 || !g.step && !g.foul) this.creak(spot, 0.35);
        else this.puff(spot, { pitch: g.step ? 520 : 900, to: 240, loud: 0.5, long: 0.16, q: 1.6 });
      }
      if (g.port !== old.port) { thump(spot, 1.6); this.creak(spot, 0.4); }
    }
    const bow = { ...SHIP.bowgun };
    if (ship.bow.step > was.bow.step) thump(bow, 0.9);
    if (ship.bow.bangs > was.bow.bangs) {
      this.bang(bow, 0.35);
      this.puff(bow, { pitch: 500, to: 2400, loud: 0.9, long: 0.7, after: 0.05 });
    }
    const teeth = Math.floor((ship.tow?.long ?? 0) * 3) !== Math.floor((was.tow?.long ?? 0) * 3) || Math.floor(ship.bow.work * 12) > Math.floor(was.bow.work * 12);
    if (teeth) this.cast(bow, 'tooth', 0.4, { rate: 0.9 });
    if (was.tow && !ship.tow) this.puff(bow, { pitch: 700, to: 2800, loud: 1.2, long: 0.35 });
    // Ratchets, and strings let go.
    for (const [i, t] of ship.throwers.entries()) {
      const old = was.throwers[i]!;
      if (t.bangs > old.bangs) this.twang(SHIP.throwers[i]!, 1);
      else if (Math.floor(t.wound * 14) > Math.floor(old.wound * 14)) this.cast(SHIP.throwers[i]!, 'tooth', 0.35, { rate: 1.1 + t.wound * 0.35 });
      if (t.wound === 1 && old.wound < 1) this.cast(SHIP.throwers[i]!, 'clack', 0.6);
    }
    const off = (x: number, z: number) => heardAt(ship, x, z);
    for (const s of ship.shots) {
      if (s.by === 'gnomes' && !was.shots.has(s.id)) {
        if (s.kind === 'bolt') this.twang(off(s.x, s.z), 0.8);
        else this.bang(off(s.x, s.z), 0.8);
      }
      if (!s.end || was.end.has(s.id)) continue;
      const at = off(s.end.x, s.end.z);
      const loud = 1.4 * Math.min(1, 45 / at.far);
      if (s.kind === 'bolt') {
        // In the water, through canvas, or a good solid thunk.
        if (s.end.what === 'sea') this.puff(at, { pitch: 1300, to: 500, loud: loud * 0.6, long: 0.3 });
        else if (s.end.what === 'sail') this.puff(at, { pitch: 2100, to: 900, loud: loud * 0.8, long: 0.2 });
        else if (s.end.what !== 'rock') {
          this.puff(at, { pitch: 420, to: 120, loud: loud * 1.6, long: 0.12, type: 'lowpass' });
          this.ring(at, { pitch: 210, to: 170, loud: loud * 0.5, long: 0.35, type: 'triangle' });
        }
      } else if (s.end.what === 'sea') this.puff(at, { pitch: 900, to: 260, loud: loud * 1.5, long: 0.9, type: 'lowpass' });
      else if (s.end.what === 'sail') this.puff(at, { pitch: 1700, to: 500, loud: loud * 1.6, long: 0.4 });
      else {
        this.puff(at, { pitch: 260, to: 60, loud: loud * 2.4, long: 0.35, type: 'lowpass' });
        this.puff(at, { pitch: 1500, to: 500, loud, long: 0.5, q: 0.8, after: 0.04 });
        if (s.kind === 'duck') this.ring(at, { pitch: 900, to: 1500, loud: 0.5, long: 0.16, type: 'square', after: 0.05 });
      }
    }
    // Their port coming up, and somebody over there saying something short.
    if (ship.gnomes?.gun && !was.port) {
      const at = off(ship.gnomes.x, ship.gnomes.z);
      for (const [after, pitch] of [[0, 620], [0.2, 620], [0.4, 820]] as const) this.ring(at, { pitch, to: pitch * 0.96, loud: 0.3, long: 0.16, type: 'triangle', after }, 4);
      thump(at, 1.2);
    }
  }
  private armed: { guns: Ship['guns']; bow: Ship['bow']; throwers: Ship['throwers']; tow: Ship['tow']; clock: number; port: boolean; end: Set<number>; shots: Set<number> } | null = null;

  /** A thick string let go, and what it threw going away. */
  private twang(spot: Spot, loud: number): void {
    this.puff(spot, { pitch: 1500, to: 300, loud: 1.3 * loud, long: 0.07 });
    this.ring(spot, { pitch: 165, to: 118, loud: 0.9 * loud, long: 0.32, type: 'triangle' }, 3);
    this.puff(spot, { pitch: 900, to: 2600, loud: 0.55 * loud, long: 0.3, after: 0.03 });
  }

  private bang(spot: Spot, loud: number): void {
    this.duck = Math.max(this.duck, loud * 0.7);
    this.puff(spot, { pitch: 2600, to: 120, loud: 3 * loud, long: 0.16, type: 'lowpass' });
    this.puff(spot, { pitch: 170, to: 36, loud: 3.8 * loud, long: 1, type: 'lowpass' });
    this.ring(spot, { pitch: 92, to: 30, loud: 1.5 * loud, long: 0.55 }, 5);
    this.puff(spot, { pitch: 420, to: 90, loud: 0.8 * loud, long: 2.4, type: 'lowpass', after: 0.12 });
    // And back off the sea, and off the sea beyond that.
    for (const [after, l] of [[0.34, 1.1], [0.75, 0.7], [1.3, 0.4]] as const) this.puff({ x: spot.x, y: spot.y, z: spot.z * 4 }, { pitch: 210, to: 48, loud: l * loud, long: 1.1, type: 'lowpass', after });
  }

  private fittings(sub: Sub, patches: number, self: Player): void {
    this.open ??= sub.open;
    for (const [i, open] of sub.open.entries()) {
      if (open === this.open[i]) continue;
      const h = [...this.level.hatches, ...this.level.covers][i]!;
      const spot = { x: (h.x0 + h.x1) / 2, y: 'opening' in h ? h.y1 : h.y0 + 0.9, z: (h.z0 + h.z1) / 2 };
      this.cast(spot, 'creak', 0.4, { rate: open ? 1.15 : 0.9 });
      this.puff(spot, { pitch: 160, to: 60, loud: 1.4, long: 0.3, type: 'lowpass', after: open ? 0.45 : 0.4 });
      this.cast(spot, 'thump', 0.6, { after: 0.42 });
      this.cast(spot, 'clink', 0.3, { rate: 0.55, after: 0.44 });
    }
    this.open = sub.open;
    if (patches > this.patches && this.patches > 0) this.puff(self, { pitch: 900, to: 300, loud: 0.12, long: 0.2 });
    this.patches = patches;
    // A pump strokes twice a turn: a fat wet gulp if it is lifting water, a dry squeak if not.
    for (const [i, pump] of this.level.pumps.entries()) {
      if (Math.floor(sub.cranks[i]! * 2) === Math.floor((this.cranks[i] ?? 0) * 2)) continue;
      const { flow } = sub.pumps[i]!;
      if (flow < DRY_AT) {
        this.cast(pump, 'wheeze', 0.4);
        continue;
      }
      this.cast(pump, 'gulp', 0.4 + flow * 0.45, { rate: 0.85 + flow * 0.2 });
      this.cast(pump, 'clack', 0.16, { rate: 0.7, after: 0.05 });
    }
    this.cranks = [...sub.cranks];
  }

  /** Octopuses taking hold and letting go, lampjaws at the glass, ticks swallowing, sharks making up their minds, and the harpoons. */
  private raiders(self: Player, others: Player[], sub: Sub): void {
    const was = this.raid;
    this.raid = { octopuses: sub.octopuses, sharks: sub.sharks, pack: sub.pack, ticks: sub.ticks, jabs: new Set([self, ...others].filter((p) => p.jab > 0).map((p) => p.id)), down: self.out && self.down > 0, dive: sub.dive };
    if (!was || was.dive !== sub.dive) return;
    for (const o of sub.octopuses) {
      const before = was.octopuses.find((k) => k.id === o.id);
      const at = octopusAt(o);
      if (o.mood === 'clinging' && before?.mood === 'coming') {
        // A great wet slap, then suckers taking hold one by one.
        this.puff(at, { pitch: 150, to: 45, loud: 2.6, long: 0.5, type: 'lowpass' });
        for (let i = 0; i < 9; i++) this.cast(at, 'sucker', 0.45, { after: 0.18 + i * 0.09 + Math.random() * 0.05, rate: 0.7 + Math.random() * 0.7, reach: 4 });
        this.creak(at, 0.45);
      }
      if (before && o.hurt > before.hurt) {
        this.puff(at, { pitch: 900, to: 180, loud: 1.2, long: 0.16 });
        this.ring(at, { pitch: 420, to: 150, loud: 0.4, long: 0.35, type: 'sawtooth', attack: 0.02 }, 5);
      }
      if (o.mood === 'leaving' && before?.mood === 'clinging') {
        this.puff(at, { pitch: 260, to: 1300, loud: 1.6, long: 1.1, q: 0.7 });
        for (let i = 0; i < 12; i++) this.blip(at, i * 0.05 + Math.random() * 0.04, 0.35);
      }
      if (o.mood === 'clinging' && Math.random() < 0.0016) this.creak(at, 0.3);
    }
    for (const s of sub.sharks) {
      const before = was.sharks.find((k) => k.id === s.id);
      if (!before || before.mood === s.mood || !self.out) continue;
      const at = toLocal(sub.craft, s);
      // Two low notes as it turns to look, then the rush of it coming.
      if (s.mood === 'turning') for (const [k, pitch] of [62, 66, 62, 66].entries()) this.ring(at, { pitch, to: pitch, loud: 1.1, long: 0.42, type: 'sawtooth', attack: 0.04, after: k * 0.5 }, 10);
      else if (s.mood === 'lunging') this.puff(at, { pitch: 160, to: 900, loud: 2.4, long: 1, q: 0.6 });
      else if (s.mood === 'leaving') this.puff(at, { pitch: 800, to: 120, loud: 1.4, long: 0.6 });
    }
    const { pack } = sub;
    // They come from beyond the hull, but teeth carry.
    this.seaward = true;
    for (const f of pack.fish) {
      const at = toLocal(sub.craft, f);
      const before = was.pack.fish.find((k) => k.id === f.id);
      if (f.mood !== 'leaving' && Math.random() < (pack.mood === 'hunting' ? 0.016 : 0.009)) {
        const quick = 0.034 + Math.random() * 0.02;
        for (let i = 0; i < 5 + Math.random() * 6; i++) this.puff(at, { pitch: 2300 + Math.random() * 900, to: 1500, q: 5, loud: 1.1, long: 0.028, after: i * quick });
      }
      if (!before || before.mood === f.mood) continue;
      if (f.mood === 'turning') for (const [k, pitch] of [880, 1180].entries()) this.ring(at, { pitch, to: pitch * 1.5, loud: 0.3, long: 0.3, type: 'sawtooth', attack: 0.05, after: k * 0.32 }, 6);
      else if (f.mood === 'darting') this.puff(at, { pitch: 300, to: 1700, loud: 1.9, long: 0.75, q: 0.7 });
      else if (f.mood === 'leaving') this.ring(at, { pitch: 1300, to: 420, loud: 0.22, long: 0.4, type: 'sawtooth', attack: 0.02 }, 5);
    }
    this.seaward = false;
    if (pack.blows > was.pack.blows) {
      // A skull against thick glass.
      const at = SEATS[pack.struck]!;
      this.cast(at, 'thump', 1.1, { rate: 1.25, reach: 5 });
      this.cast(at, 'glass', 0.35, { rate: 0.55, reach: 4 });
      this.puff(at, { pitch: 210, to: 60, loud: 1.7, long: 0.3, type: 'lowpass' });
    }
    // A tick's heart, in the planks just where it sits: loudest in that room, and the only way to find it from inside.
    const beat = swallow(performance.now() / 1000) > 0.5;
    for (const t of sub.ticks) {
      const { x, y, z, out } = SPOTS[t.spot]!;
      const at = { x: x - out.x * 0.5, y: y - out.y * 0.5, z: z - out.z * 0.5 };
      const before = was.ticks.find((k) => k.id === t.id);
      if (t.mood === 'feeding' && beat && !this.gulping) {
        this.ring(at, { pitch: 78 - t.fat * 20, to: 40, loud: 0.75 + t.fat * 0.6, long: 0.24, type: 'triangle' }, 5);
        this.cast(at, 'gulp', 0.2 + t.fat * 0.3, { rate: 0.75 - t.fat * 0.2, reach: 4 });
      }
      if (t.mood === 'feeding' && before?.mood === 'coming') this.cast(at, 'knock', 0.4, { rate: 0.6 });
      if (t.mood === 'feeding' && t.loose > (before?.loose ?? 0) && Math.random() < 0.05) this.creak(at, 0.35);
      if (t.mood === 'leaving' && before?.mood === 'feeding') {
        this.cast(at, 'crack', 0.9, { reach: 5 });
        this.cast(at, 'sucker', 0.9, { rate: 0.5, reach: 5 });
        this.puff(at, { pitch: 240, to: 1400, loud: 1.6, long: 0.9, q: 0.7 });
        this.ring(at, { pitch: 950, to: 260, loud: 0.3, long: 0.7, type: 'sawtooth', attack: 0.03 }, 6);
        for (let i = 0; i < 12; i++) this.blip(at, i * 0.05 + Math.random() * 0.04, 0.35);
      }
    }
    this.gulping = beat;
    for (const p of [self, ...others]) if (p.jab > 0 && !was.jabs.has(p.id)) this.puff({ x: p.x, y: p.y + 0.6, z: p.z }, { pitch: 500, to: 1700, loud: 0.5, long: 0.16 });
    // Teeth on brass.
    if (self.out && self.down > 0 && !was.down) {
      this.puff(self, { pitch: 240, to: 50, loud: 3, long: 0.45, type: 'lowpass' });
      this.cast(self, 'clang', 0.9, { rate: 1.3 });
      this.cast(self, 'crack', 0.5, { after: 0.05, rate: 1.4 });
      this.say(self, 'yelp', 0.6, { cuts: true });
      this.puff(self, { pitch: 1200, to: 3000, loud: 0.9, long: 1.6, q: 0.7, after: 0.15 });
    }
  }
  /** What only a goblin with a trade can make happen, and somebody becoming one. */
  private trades(self: Player, others: Player[], sub: Sub, dt: number): void {
    const { craft } = sub;
    const known = new Map([self, ...others].map((p) => [p.id, p.practice.filter((n) => n >= 1).length]));
    const was = this.skilled;
    this.skilled = { leapt: craft.leapt, steam: craft.steam, darts: new Set(sub.darts.map((d) => d.id)), known, dive: sub.dive };
    if (!was) return;
    for (const p of [self, ...others]) {
      if (known.get(p.id)! <= (was.known.get(p.id) ?? Infinity)) continue;
      // A tin whistle's idea of a fanfare, and a cheer.
      const at = { x: p.x, y: p.y + 1, z: p.z };
      for (const [i, pitch] of [523, 659, 784, 1047].entries()) for (const [type, loud] of [['triangle', 0.4], ['sine', 0.3]] as const) this.ring(at, { pitch, to: pitch, loud, long: i === 3 ? 1.1 : 0.16, type, attack: 0.012, after: i * 0.13 }, 9);
      for (let i = 0; i < 3; i++) this.cast(at, 'clink', 0.35, { rate: 1.3 + i * 0.2, after: 0.42 + i * 0.07 });
    }
    if (was.dive !== sub.dive) return;
    if (craft.leapt < was.leapt) {
      const under = { x: this.ears.x, y: this.ears.y - 1.6, z: 0 };
      // Every tank blown at once, under everybody's feet, and the hull complaining about it.
      this.puff(under, { pitch: 180, to: 1500, loud: 3, long: 1.3, q: 0.6 });
      this.puff(under, { pitch: 90, to: 40, loud: 3, long: 0.8, type: 'lowpass' });
      for (let i = 0; i < 16; i++) this.blip({ x: under.x + (Math.random() - 0.5) * 6, y: under.y, z: (Math.random() - 0.5) * 3 }, i * 0.06 + Math.random() * 0.05, 0.4);
      this.creak(under, 0.4);
    }
    const { x, y, z } = SUB.flywheel;
    if (craft.steam > was.steam) {
      this.cast({ x, y, z }, 'clang', 0.6, { rate: 1.2 });
      for (const [pitch, loud] of [[1180, 0.32], [1490, 0.22], [1770, 0.14]] as const) this.ring({ x, y: y + 1, z }, { pitch: pitch * 0.8, to: pitch, loud, long: 1.7, type: 'triangle', attack: 0.12 }, 14);
    }
    if (craft.steam > 0 && craft.running && (this.gasp -= dt) <= 0) {
      // It comes in gasps, quicker than she has any right to go.
      this.gasp = 0.17;
      this.puff({ x, y: y + 0.4, z }, { pitch: 2300, to: 900, loud: 0.5 * Math.min(1, craft.steam / 3), long: 0.13, q: 0.6 });
      this.puff({ x, y, z }, { pitch: 120, to: 50, loud: 0.7 * Math.min(1, craft.steam / 3), long: 0.12, type: 'lowpass' });
    }
    for (const d of sub.darts) if (!was.darts.has(d.id)) this.puff(toLocal(craft, d), { pitch: 420, to: 2100, loud: 1, long: 0.4, q: 0.8 });
  }
  private skilled: { leapt: number; steam: number; darts: Set<number>; known: Map<number, number>; dive: number } | null = null;
  private gasp = 0;

  private raid: { octopuses: Sub['octopuses']; sharks: Sub['sharks']; pack: Sub['pack']; ticks: Sub['ticks']; jabs: Set<number>; down: boolean; dive: number } | null = null;

  /** One bubble. */
  private blip(spot: Spot, after: number, loud: number): void {
    this.cast(spot, 'bubble', loud, { rate: 0.7 + Math.random() * 0.9, after, reach: 4 });
  }

  private goblin(p: Player, sub: Sub, dt: number, own: boolean): void {
    const depth = p.out ? 3 : waterAt(this.level, sub, p.x, p.y, p.z) - p.y;
    let w = this.walkers.get(p.id);
    if (!w) this.walkers.set(p.id, w = { travelled: 0, grounded: true, wet: false, down: false, dead: !!p.dead, climbing: false, gasp: 0.5, sign: p.sign, signing: p.signing, heave: 0.6, chat: true, fret: 1, until: 0 });
    const feet = { x: p.x, y: p.y, z: p.z };
    const speed = Math.hypot(p.vx, p.vz);
    // Iron boots.
    const soft = p.crouched ? 0.3 : p.suit >= 0 ? 1.5 : 1;

    const head = { x: p.x, y: p.y + 0.9, z: p.z };
    const under = headUnder(p, p.y + depth);
    if (p.dead && !w.dead) {
      // One last complaint: a gargle, or a dry wheeze.
      this.say(p, 'die', 0.8, { cuts: true, under });
      if (!under) this.puff(head, { pitch: 1600, to: 400, loud: 0.4, long: 0.9, q: 3 });
    }
    if (p.dead === 'taken' && !w.dead) {
      // The helmet goes first.
      this.puff(head, { pitch: 2600, to: 500, loud: 1.6, long: 0.3, q: 1.5 });
      this.puff(head, { pitch: 140, to: 40, loud: 2.6, long: 0.7, type: 'lowpass' });
    }
    w.dead = !!p.dead;
    // Out through the hatch, or back up into the pot.
    if (this.abroad.has(p.id) && this.abroad.get(p.id) !== p.out) {
      this.puff(head, { pitch: 900, to: 160, loud: 1.1, long: 0.9, type: 'lowpass' });
      for (let i = 0; i < 16; i++) this.blip(head, i * 0.05 + Math.random() * 0.06, 0.3);
    }
    this.abroad.set(p.id, p.out);
    if (p.climbing > 0 && !w.climbing) {
      this.cast(head, 'creak', 0.4);
      this.cast(head, 'thump', 0.8, { after: 0.35 });
      // A short speech about the crew before it.
      this.say(p, 'grumble', own ? 0.35 : 0.6, { cuts: true, after: 0.6 });
    }
    w.climbing = p.climbing > 0;
    if (p.dead || p.climbing > 0) return;
    this.talk(p, w, sub, depth, under, own, dt);
    if (p.out || p.lock) return void Object.assign(w, { grounded: true, wet: true, travelled: 0 });
    if (p.breath < 0.97 && (w.gasp -= dt) <= 0) {
      w.gasp = 0.3 + p.breath * 0.9;
      if (under) for (let i = 0; i < 3; i++) this.blip(head, i * 0.06, 0.16 + (1 - p.breath) * 0.2);
      else if (sub.air <= 0) this.puff(head, { pitch: 900, to: 1900, loud: 0.3, long: 0.35, q: 4 });
      // Coming up for air.
      else this.say(p, 'gasp', 0.5);
    }

    const step = (loud: number) => {
      if (depth > 0.04) {
        this.cast(feet, 'wade', loud * 0.8 * Math.min(1, 0.4 + depth), { rate: 1.15 - Math.min(0.4, depth * 0.4) });
        return;
      }
      this.cast(feet, 'step', loud * 1.15, { rate: 0.92 + (p.look % 4) * 0.06 });
      if (p.suit >= 0) this.cast(feet, 'plate', loud * 0.6, { rate: 0.9 });
      // Now and then a loose board.
      if (Math.random() < 0.05) this.cast(feet, 'creak', 0.12, { rate: 1.25 });
    };
    if ((p.grounded || depth > TUNING.goblin.swimDepth * 0.7) && p.down === 0) w.travelled += speed * dt;
    if (w.travelled > STRIDE) {
      w.travelled = 0;
      step(0.34 * soft);
    }
    // Boots on rungs: a dry knock, a little different each time.
    if (p.ladder >= 0) w.travelled += Math.abs(p.vy) * dt * 2.6;
    if (p.ladder >= 0 && w.travelled > STRIDE * 0.9) {
      w.travelled = 0;
      this.cast(feet, 'knock', 0.3, { rate: 1.2 });
    }
    const held = p.grounded || p.ladder >= 0;
    if (p.grounded && !w.grounded) step(0.6);
    w.grounded = held;

    const wet = depth > 0.25;
    if (wet && !w.wet && speed + Math.abs(p.vy) > 1) this.cast(feet, 'splash', 0.5, { rate: 1.1 });
    w.wet = wet;

    if (p.down > 0 && !w.down) {
      this.puff(feet, { pitch: 120, to: 50, loud: 1.2, long: 0.25, type: 'lowpass', after: 0.25 });
      this.cast(feet, 'thump', 0.8, { after: 0.25 });
      // A goblin's opinion of being hosed off its feet.
      this.say(p, 'yelp', own ? 0.45 : 0.75, { cuts: true, under });
    }
    w.down = p.down > 0;
  }

  /** Everything a goblin says of its own accord. */
  private talk(p: Player, w: Walker, sub: Sub, depth: number, under: boolean, own: boolean, dt: number): void {
    const head = { x: p.x, y: p.y + 0.9, z: p.z };
    const loud = own ? 0.4 : 0.7;
    if (p.sign && (p.sign !== w.sign || p.signing > w.signing)) this.say(p, SAID[p.sign - 1]!, loud, { cuts: true, under });
    [w.sign, w.signing] = [p.sign, p.signing];
    const chat = chatting(performance.now() / 1000, p.id * 7.31) > 0;
    const began = chat && !w.chat;
    w.chat = chat;
    if (!p.awake) {
      if ((w.fret -= dt) <= 0) {
        w.fret = 3.2;
        this.say(p, 'snore', 0.3);
      }
      return;
    }
    const heaving = p.work > 0 || p.task === 'station' && !!p.at && HEAVY.has(p.at.kind);
    if (!heaving) w.heave = Math.min(w.heave, 0.9);
    else if ((w.heave -= dt) <= 0) {
      w.heave = 1.7 + Math.random() * 1.9;
      this.say(p, 'heave', loud * 0.55, { under });
    }
    if (own) return;
    const dread = dreadOf(sub);
    const drowning = !p.out && depth > 0.9 && !under;
    if ((w.fret -= dt) <= 0) {
      w.fret = 2.2 + Math.random() * 3.5;
      if (drowning || p.breath < 0.5) this.say(p, 'panic', 0.55, { under });
      // They know better than to make a sound, but cannot help their teeth.
      else if (dread > 0.45 && p.suit < 0) this.cast(head, 'teeth', 0.1 + dread * 0.12);
    }
    if (began && dread < 0.1 && !drowning && !p.out && Math.random() < 0.5) this.say(p, 'mutter', 0.24);
  }
}
