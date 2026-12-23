import { NORMAL, type Level } from '../sim/level.ts';
import { roomAt, waterAt } from '../sim/water.ts';
import type { Player, Sub } from '../sim/world.ts';
import { TUNING } from '../tuning.ts';

type Spot = { x: number; y: number; z: number };

/** Metres walked per footstep. */
const STRIDE = 0.95;
/** Seconds per swing in the hammering movement, and when in it the hammer lands. */
const SWING = 0.75;

interface Walker { travelled: number; grounded: boolean; wet: boolean; swing: number; down: boolean }
interface Roar { gain: GainNode; tone: BiquadFilterNode; panner: PannerNode; source: AudioBufferSourceNode; drip: number }

/** Every sound in the game, made from noise and tones as it plays. Listens to state, changes nothing. */
export class Sound {
  private readonly level: Level;
  private context: AudioContext | null = null;
  private out!: BiquadFilterNode;
  private noise!: AudioBuffer;
  private rumble!: GainNode;
  private slosh!: GainNode;
  private readonly roars = new Map<number, Roar>();
  private readonly walkers = new Map<number, Walker>();
  private open: boolean[] | null = null;
  private patches = 0;
  private crank = 0;
  private nextGroan = 6;
  private under = false;

  constructor(level: Level) {
    this.level = level;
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
    this.out.connect(volume).connect(squash).connect(c.destination);

    this.noise = c.createBuffer(1, c.sampleRate * 3, c.sampleRate);
    const data = this.noise.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;

    // The sea leaning on the hull, and water moving about inside it.
    this.rumble = this.hum(90, 0.16);
    this.slosh = this.hum(420, 0);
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

  private at(spot: Spot, reach = 2.2): PannerNode {
    const c = this.context!;
    const p = new PannerNode(c, {
      panningModel: 'equalpower', distanceModel: 'inverse', refDistance: reach, rolloffFactor: 1.4,
      positionX: spot.x, positionY: spot.y, positionZ: spot.z,
    });
    p.connect(this.out);
    return p;
  }

  /** A burst of filtered noise. */
  private puff(spot: Spot, o: { pitch: number; to?: number; q?: number; loud: number; long: number; type?: BiquadFilterType; after?: number }): void {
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
  }

  /** A struck or sliding tone. */
  private ring(spot: Spot, o: { pitch: number; to?: number; loud: number; long: number; type?: OscillatorType; attack?: number; after?: number }): void {
    const c = this.context!;
    const when = c.currentTime + (o.after ?? 0);
    const source = c.createOscillator();
    source.type = o.type ?? 'sine';
    source.frequency.setValueAtTime(o.pitch, when);
    source.frequency.exponentialRampToValueAtTime(o.to ?? o.pitch, when + o.long);
    source.connect(this.fade(when, o.loud, o.long, o.attack)).connect(this.at(spot));
    source.start(when);
    source.stop(when + o.long + 0.05);
  }

  private fade(when: number, loud: number, long: number, attack = 0.004): GainNode {
    const gain = this.context!.createGain();
    gain.gain.setValueAtTime(0.0001, when);
    gain.gain.exponentialRampToValueAtTime(loud, when + attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, when + long);
    return gain;
  }

  update(self: Player, others: Player[], sub: Sub, patches: number, under: boolean, dt: number): void {
    const c = this.context;
    if (!c || c.state !== 'running') return;
    this.listen(self);
    const now = c.currentTime;
    if (under !== this.under) {
      this.under = under;
      this.out.frequency.setTargetAtTime(under ? 420 : 18_000, now, 0.05);
      this.puff(self, { pitch: 700, to: 180, loud: 0.5, long: 0.5, type: 'lowpass' });
    }
    this.rumble.gain.setTargetAtTime(under ? 0.5 : 0.16, now, 0.2);
    const room = Math.max(0, roomAt(this.level, self.x, self.z));
    const deep = sub.levels[room]! - this.level.rooms[room]!.floors.at(-1)!.y;
    this.slosh.gain.setTargetAtTime(Math.min(0.12, Math.max(0, deep) * 0.12) * (0.7 + 0.3 * Math.sin(now * 1.3)), now, 0.3);

    this.groan(self, sub, dt);
    this.water(sub, dt);
    this.fittings(sub, patches, self);
    for (const p of [self, ...others]) this.goblin(p, sub, dt);
  }

  private listen(self: Player): void {
    const { listener } = this.context!;
    const set = (names: readonly ['positionX' | 'forwardX' | 'upX', 'positionY' | 'forwardY' | 'upY', 'positionZ' | 'forwardZ' | 'upZ'], v: number[]) =>
      names.forEach((n, i) => { listener[n].value = v[i]!; });
    set(['positionX', 'positionY', 'positionZ'], [self.x, self.y + 1, self.z]);
    set(['forwardX', 'forwardY', 'forwardZ'], [-Math.sin(self.yaw), 0, -Math.cos(self.yaw)]);
    set(['upX', 'upY', 'upZ'], [0, 1, 0]);
  }

  /** The hull complains now and then, more often the more water is aboard. */
  private groan(self: Player, sub: Sub, dt: number): void {
    if ((this.nextGroan -= dt) > 0) return;
    const wet = sub.levels.reduce((sum, l, i) => sum + Math.max(0, l - this.level.rooms[i]!.rest), 0);
    this.nextGroan = (9 + Math.random() * 16) / (1 + wet * 0.25);
    const side = Math.random() < 0.5 ? -4 : 4;
    this.creak({ x: self.x + (Math.random() - 0.5) * 16, y: 1, z: side }, 0.16 + Math.random() * 0.14);
  }

  private creak(spot: Spot, loud: number): void {
    const pitch = 48 + Math.random() * 40;
    const long = 1.2 + Math.random() * 1.6;
    this.ring(spot, { pitch, to: pitch * (Math.random() < 0.5 ? 0.7 : 1.35), loud, long, type: 'sawtooth', attack: long * 0.35 });
    this.ring(spot, { pitch: pitch * 2.03, to: pitch * 1.6, loud: loud * 0.5, long: long * 0.8, type: 'triangle', attack: long * 0.3, after: 0.1 });
    // Timber fibres letting go, one after another.
    for (let i = 0, t = long * 0.2; i < 7; i++, t += 0.03 + Math.random() * 0.14) this.puff(spot, { pitch: 500 + Math.random() * 900, q: 9, loud: loud * 0.9, long: 0.035, after: t });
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
        const source = c.createBufferSource();
        source.buffer = this.noise;
        source.loop = true;
        const tone = c.createBiquadFilter();
        tone.type = 'bandpass';
        tone.Q.value = 0.6;
        const gain = c.createGain();
        gain.gain.value = 0;
        const n = NORMAL[leak.faces];
        const panner = this.at({ x: leak.x + n.x * 0.3, y: leak.y, z: leak.z + n.z * 0.3 }, 1.8);
        source.connect(tone).connect(gain).connect(panner);
        source.start(now, Math.random() * 2);
        roar = { gain, tone, panner, source, drip: 0.4 };
        this.roars.set(leak.id, roar);
        // A new leak announces itself: a groan, then the crack.
        if (leak.size < 0.05) {
          this.creak(leak, 0.35);
          this.puff(leak, { pitch: 1400, to: 300, loud: 0.8, long: 0.12, q: 2, after: 0.5 });
        }
      }
      const drowned = (sub.levels[leak.room] ?? 0) > leak.y;
      const force = leak.size * (1 - leak.fixed * 0.7);
      roar.gain.gain.setTargetAtTime((0.02 + force ** 1.6 * 2.2) * (drowned ? 0.35 : 1) * (leak.size < 0.12 ? 0.2 : 1), now, 0.15);
      roar.tone.frequency.setTargetAtTime(drowned ? 260 : 1700 - force * 900, now, 0.2);
      if (leak.size < 0.45 && !drowned && (roar.drip -= dt) <= 0) {
        roar.drip = (0.09 + 0.6 * (1 - leak.size * 2) ** 2) * (0.6 + Math.random() * 0.8);
        const pitch = 700 + Math.random() * 700;
        this.ring({ x: leak.x, y: 0, z: leak.z }, { pitch, to: pitch * 1.9, loud: 0.3, long: 0.07 });
      }
    }
  }

  private fittings(sub: Sub, patches: number, self: Player): void {
    this.open ??= sub.open;
    for (const [i, open] of sub.open.entries()) {
      if (open === this.open[i]) continue;
      const h = this.level.hatches[i]!;
      const spot = { x: (h.x0 + h.x1) / 2, y: 1, z: (h.z0 + h.z1) / 2 };
      this.ring(spot, { pitch: open ? 190 : 260, to: open ? 330 : 170, loud: 0.13, long: 0.5, type: 'sawtooth', attack: 0.15 });
      this.puff(spot, { pitch: 160, to: 60, loud: 1.4, long: 0.3, type: 'lowpass', after: open ? 0.45 : 0.4 });
      this.ring(spot, { pitch: 410, to: 395, loud: 0.12, long: 0.5, type: 'triangle', after: 0.42 });
    }
    this.open = sub.open;
    if (patches > this.patches && this.patches > 0) this.puff(self, { pitch: 900, to: 300, loud: 0.12, long: 0.2 });
    this.patches = patches;
    // The pump wheezes twice a turn.
    if (Math.floor(sub.crank * 2) !== Math.floor(this.crank * 2)) {
      const { pump } = this.level;
      this.puff(pump, { pitch: 300, to: 900, loud: 0.5, long: 0.45, q: 2 });
      this.ring(pump, { pitch: 230, to: 310, loud: 0.07, long: 0.35, type: 'sawtooth', attack: 0.1 });
    }
    this.crank = sub.crank;
  }

  private goblin(p: Player, sub: Sub, dt: number): void {
    const depth = waterAt(this.level, sub.levels, p.x, p.z) - p.y;
    let w = this.walkers.get(p.id);
    if (!w) this.walkers.set(p.id, w = { travelled: 0, grounded: true, wet: false, swing: 0, down: false });
    const feet = { x: p.x, y: p.y, z: p.z };
    const speed = Math.hypot(p.vx, p.vz);
    const soft = p.crouched ? 0.3 : 1;

    const step = (loud: number) => {
      if (depth > 0.04) {
        this.puff(feet, { pitch: 500 + Math.random() * 300, to: 1500, loud: loud * Math.min(1, 0.5 + depth), long: 0.22, q: 0.8 });
        return;
      }
      this.puff(feet, { pitch: 150 + Math.random() * 60, to: 70, loud: loud * 1.6, long: 0.09, type: 'lowpass' });
      this.puff(feet, { pitch: 900 + Math.random() * 500, loud: loud * 0.12, long: 0.03, q: 2 });
    };
    if ((p.grounded || depth > TUNING.goblin.swimDepth * 0.7) && p.down === 0) w.travelled += speed * dt;
    if (w.travelled > STRIDE) {
      w.travelled = 0;
      step(0.34 * soft);
    }
    if (p.grounded && !w.grounded) step(0.6);
    w.grounded = p.grounded;

    const wet = depth > 0.25;
    if (wet && !w.wet && speed + Math.abs(p.vy) > 1) this.puff(feet, { pitch: 900, to: 250, loud: 0.6, long: 0.5, type: 'lowpass' });
    w.wet = wet;

    if (p.down > 0 && !w.down) {
      this.puff(feet, { pitch: 120, to: 50, loud: 1.6, long: 0.25, type: 'lowpass', after: 0.25 });
      // A goblin's opinion of being hosed off its feet.
      this.ring(feet, { pitch: 420, to: 190, loud: 0.16, long: 0.32, type: 'sawtooth', attack: 0.03 });
    }
    w.down = p.down > 0;

    if (p.task !== 'hammer') return void (w.swing = SWING * 0.5);
    w.swing += dt;
    if (w.swing < SWING) return;
    w.swing -= SWING;
    const face = { x: p.x - Math.sin(p.yaw) * 0.7, y: p.y + 1, z: p.z - Math.cos(p.yaw) * 0.7 };
    this.puff(face, { pitch: 320, to: 110, loud: 1.5, long: 0.11, type: 'lowpass' });
    this.ring(face, { pitch: 1350 + Math.random() * 120, to: 1250, loud: 0.13, long: 0.12, type: 'triangle' });
  }
}
