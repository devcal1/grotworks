/**
 * Short sounds of real stuff: boards, iron, glass, water, steam. Each is worked out once as a list of
 * samples, a few takes of each, and then played like a recording. Nothing here needs a browser.
 */

/** Samples a second in every take. Browsers convert it to whatever they play at. */
export const RATE = 32_000;

type Random = () => number;
/** One way a thing rings: its pitch, how strongly, and the seconds until it has all but gone. */
type Mode = readonly [pitch: number, loud: number, long: number];

const blank = (seconds: number) => new Float32Array(Math.ceil(seconds * RATE));

/** Add a set of ringing modes, struck at `at` seconds. */
function ring(to: Float32Array, modes: readonly Mode[], at = 0, loud = 1): void {
  const from = Math.floor(at * RATE);
  for (const [pitch, l, long] of modes) {
    if (pitch >= RATE * 0.45) continue;
    // A decaying sine by recurrence, which is far quicker than asking for each one.
    const turn = (2 * Math.PI * pitch) / RATE;
    const keep = Math.exp(-6.9 / (long * RATE));
    const [a, b] = [2 * keep * Math.cos(turn), -keep * keep];
    let [y1, y2] = [0, -Math.sin(turn) / keep * l * loud];
    const until = Math.min(to.length, from + Math.ceil(long * RATE));
    for (let i = from; i < until; i++) {
      const y = a * y1 + b * y2;
      to[i]! += y;
      y2 = y1;
      y1 = y;
    }
  }
}

/** Add noise between two pitches, which fade from the first pair to the second. `shape` is its loudness from 0 to 1 through its length. */
function hiss(to: Float32Array, random: Random, o: { at?: number; long: number; high: number; highTo?: number; low?: number; loud: number; shape?: (t: number) => number }): void {
  const from = Math.floor((o.at ?? 0) * RATE);
  const n = Math.floor(o.long * RATE);
  const shape = o.shape ?? ((t: number) => (1 - t) ** 3);
  const highTo = o.highTo ?? o.high;
  let [a, b, c] = [0, 0, 0];
  const low = 1 - Math.exp((-2 * Math.PI * (o.low ?? 20)) / RATE);
  for (let i = 0; i < n && from + i < to.length; i++) {
    const t = i / n;
    const k = 1 - Math.exp((-2 * Math.PI * (o.high + (highTo - o.high) * t)) / RATE);
    a += (random() * 2 - 1 - a) * k;
    b += (a - b) * k;
    c += (b - c) * low;
    to[from + i]! += (b - c) * o.loud * shape(t);
  }
}

/** Make the loudest moment `peak`, and end on silence, so that nothing clicks. */
function finish(sound: Float32Array, peak = 0.9): Float32Array {
  const tail = Math.min(sound.length, Math.floor(0.012 * RATE));
  const head = Math.floor(0.0008 * RATE);
  let most = 1e-6;
  for (let i = 0; i < sound.length; i++) {
    sound[i]! *= Math.min(1, i / head, (sound.length - 1 - i) / tail);
    most = Math.max(most, Math.abs(sound[i]!));
  }
  for (let i = 0; i < sound.length; i++) sound[i]! *= peak / most;
  return sound;
}

const near = (random: Random, x: number, by: number) => x * (1 + (random() * 2 - 1) * by);

/** A board: a few short, dull modes that are not in tune with one another, and the knock itself. */
function board(random: Random, pitch: number, long: number, bright: number): Float32Array {
  const s = blank(long * 1.5);
  ring(s, ([[1, 1, 1], [1.83, 0.55, 0.7], [2.71, 0.4, 0.5], [4.2, 0.22, 0.35], [6.1, 0.12, 0.22]] as const).map(([k, l, d]) => [near(random, pitch * k, 0.07), l * near(random, 1, 0.35) * (k > 2 ? bright : 1), long * d]));
  hiss(s, random, { long: 0.012 + long * 0.08, high: 1400 + 2600 * bright, loud: 1.6 * bright });
  hiss(s, random, { long: long * 0.5, high: pitch * 2.2, loud: 1.1 });
  return finish(s);
}

/** Iron: many modes, which last. */
function iron(random: Random, pitch: number, long: number, harsh = 1): Float32Array {
  const s = blank(long);
  const modes = [[1, 0.7, 1], [1.61, 0.5, 0.8], [2.43, 0.62, 0.72], [3.37, 0.4, 0.55], [4.55, 0.42 * harsh, 0.42], [6.12, 0.3 * harsh, 0.3], [7.9, 0.22 * harsh, 0.2]] as const;
  // Each in two halves a hair apart, so that it wavers as it dies.
  for (const [k, l, d] of modes) for (const split of [0.9985, 1.0015]) ring(s, [[near(random, pitch * k, 0.015) * split, l * near(random, 0.6, 0.4), long * d]]);
  hiss(s, random, { long: 0.012, high: 6000, low: 700, loud: 1.4 * harsh });
  return finish(s);
}

/** Dry timber under load. It sticks and slips, each slip a small knock, and they run together into a groan. */
function creak(random: Random, long: number, rate: number, pitch: number): Float32Array {
  const s = blank(long + 0.15);
  const bend = random() < 0.5 ? 1 : -1;
  const waver = random() * 6;
  const body: Mode[] = [[pitch, 1, 0.05], [near(random, pitch * 2.3, 0.1), 0.6, 0.035], [near(random, pitch * 3.9, 0.1), 0.4, 0.022], [near(random, pitch * 6.4, 0.1), 0.2, 0.012]];
  for (let t = 0.01; t < long;) {
    const part = t / long;
    const push = Math.sin(Math.PI * part ** 0.8) ** 0.7 * (0.75 + 0.25 * Math.sin(part * 17 + waver));
    ring(s, body, t, push * near(random, 0.8, 0.25));
    // Slower as the strain comes on, or quicker.
    t += near(random, 1, 0.16) / (rate * (1 + bend * 0.55 * (part - 0.5)) * (0.75 + 0.45 * push));
  }
  return finish(s);
}

/** A bubble closing: a tone that rises as it goes. */
function bubble(to: Float32Array, at: number, pitch: number, long: number, loud: number, rise = 1.6): void {
  const from = Math.floor(at * RATE);
  const n = Math.floor(long * RATE);
  let turn = 0;
  for (let i = 0; i < n && from + i < to.length; i++) {
    const t = i / n;
    turn += (2 * Math.PI * pitch * (1 + (rise - 1) * t * t)) / RATE;
    to[from + i]! += Math.sin(turn) * loud * Math.exp(-5 * t) * Math.min(1, i / 24);
  }
}

/** Water being hit: the slap, the spray, and the air it swallowed coming back up. */
function splash(random: Random, long: number, deep: number): Float32Array {
  const s = blank(long);
  hiss(s, random, { long: long * 0.9, high: 2600 / deep, highTo: 900 / deep, low: 160 / deep, loud: 1.2, shape: (t) => Math.min(1, t * 22) * (1 - t) ** 2.6 });
  hiss(s, random, { long: 0.06 * deep, high: 700 / deep, loud: 1.6 });
  const many = Math.round(10 + 16 * long);
  for (let i = 0; i < many; i++) bubble(s, 0.03 + random() ** 1.4 * long * 0.75, near(random, 620 / deep ** 0.6, 0.6), 0.03 + random() * 0.05, 0.16 + random() * 0.2);
  return finish(s);
}

/** Every kind of sound, and how to make a take of it. */
const RECIPES = {
  /** A bare foot on planks. */
  step: (r: Random) => {
    const s = board(r, near(r, 118, 0.1), 0.13, 0.35);
    hiss(s, r, { long: 0.05, high: 900, loud: 0.6 });
    return finish(s, 0.8);
  },
  /** On an iron plate. */
  plate: (r: Random) => {
    const s = iron(r, near(r, 176, 0.05), 0.34, 0.35);
    hiss(s, r, { long: 0.05, high: 700, loud: 1.4 });
    return finish(s, 0.8);
  },
  /** Through water that covers the ankles. */
  wade: (r: Random) => splash(r, 0.34, 1),
  splash: (r: Random) => splash(r, 0.95, 1.9),
  knock: (r: Random) => board(r, near(r, 235, 0.08), 0.15, 0.8),
  /** Something large and hollow. */
  thump: (r: Random) => board(r, near(r, 92, 0.08), 0.3, 0.4),
  clang: (r: Random) => iron(r, near(r, 248, 0.03), 1.9),
  clink: (r: Random) => iron(r, near(r, 905, 0.08), 0.42, 0.7),
  /** One tooth of a wheel going by its pawl. */
  tooth: (r: Random) => {
    const s = iron(r, near(r, 690, 0.05), 0.11, 1);
    ring(s, [[near(r, 205, 0.06), 0.9, 0.05]]);
    return finish(s);
  },
  glass: (r: Random) => {
    const s = blank(0.5);
    ring(s, [[near(r, 1720, 0.04), 1, 0.4], [near(r, 3460, 0.04), 0.6, 0.26], [near(r, 5330, 0.04), 0.4, 0.16]]);
    hiss(s, r, { long: 0.006, high: 9000, low: 1500, loud: 1 });
    return finish(s);
  },
  /** An iron nail going into oak: the hammer, the nail, and the plank behind. */
  nail: (r: Random) => {
    const s = board(r, near(r, 165, 0.05), 0.2, 0.6);
    ring(s, [[near(r, 2140, 0.05), 0.42, 0.09], [near(r, 3350, 0.05), 0.24, 0.06], [near(r, 1130, 0.05), 0.3, 0.07]]);
    return finish(s);
  },
  /** A small creak, as of a hinge or a rope. */
  creak: (r: Random) => creak(r, near(r, 0.75, 0.25), near(r, 38, 0.25), near(r, 520, 0.2)),
  /** One of the great timbers. */
  groan: (r: Random) => creak(r, near(r, 2.1, 0.25), near(r, 19, 0.25), near(r, 178, 0.2)),
  /** Something in the frame letting go, and ringing. */
  ping: (r: Random) => {
    const s = iron(r, near(r, 410, 0.12), 1.3, 0.8);
    ring(s, [[62, 1.6, 0.25]]);
    return finish(s);
  },
  crack: (r: Random) => {
    const s = blank(0.5);
    for (let i = 0, t = 0; i < 9; i++, t += 0.004 + r() * 0.03 * i ** 0.6) {
      hiss(s, r, { at: t, long: 0.02, high: 5200, low: 300, loud: 1.4 - i * 0.12 });
      ring(s, [[near(r, 640, 0.4), 0.7 - i * 0.05, 0.04]], t);
    }
    ring(s, [[128, 0.8, 0.2]]);
    return finish(s);
  },
  drip: (r: Random) => {
    const s = blank(0.2);
    hiss(s, r, { long: 0.006, high: 5000, low: 900, loud: 0.3 });
    bubble(s, 0.012, near(r, 920, 0.35), 0.1, 1, 1.9);
    return finish(s);
  },
  bubble: (r: Random) => {
    const s = blank(0.16);
    bubble(s, 0, near(r, 330, 0.45), 0.13, 1, 2.1);
    return finish(s);
  },
  /** A pump full of water. */
  gulp: (r: Random) => {
    const s = blank(0.75);
    hiss(s, r, { long: 0.6, high: 420, highTo: 950, low: 90, loud: 1.5, shape: (t) => Math.sin(Math.PI * t) ** 1.5 });
    for (let i = 0; i < 9; i++) bubble(s, 0.1 + r() * 0.5, near(r, 250, 0.4), 0.06 + r() * 0.06, 0.4, 1.9);
    ring(s, [[near(r, 98, 0.05), 0.9, 0.16]]);
    return finish(s);
  },
  /** The same pump with nothing in it. */
  wheeze: (r: Random) => {
    const s = creak(r, 0.42, near(r, 74, 0.1), near(r, 880, 0.08));
    hiss(s, r, { long: 0.45, high: 3800, low: 1100, loud: 0.6, shape: (t) => Math.sin(Math.PI * t) });
    return finish(s);
  },
  /** One stroke of the engine: steam let out of a cylinder. */
  chuff: (r: Random) => {
    const s = blank(0.5);
    hiss(s, r, { long: 0.42, high: near(r, 1500, 0.1), highTo: 500, low: 140, loud: 1.5, shape: (t) => Math.min(1, t * 26) * (1 - t) ** 2.4 });
    ring(s, [[near(r, 71, 0.03), 0.9, 0.2], [near(r, 143, 0.03), 0.35, 0.12]]);
    return finish(s);
  },
  /** The valve gear, in between. */
  clack: (r: Random) => {
    const s = iron(r, near(r, 520, 0.04), 0.16, 0.6);
    ring(s, [[near(r, 260, 0.04), 0.7, 0.06]]);
    return finish(s);
  },
  /** Coal going off a shovel. */
  coal: (r: Random) => {
    const s = blank(0.65);
    hiss(s, r, { long: 0.16, high: 5200, low: 1300, loud: 0.8, shape: (t) => Math.sin(Math.PI * t) });
    for (let i = 0; i < 22; i++) ring(s, [[near(r, 760, 0.5), 0.5, 0.025], [near(r, 1900, 0.4), 0.3, 0.012]], 0.14 + r() ** 1.5 * 0.42, 0.4 + r() * 0.6);
    return finish(s);
  },
  /** A coal spitting. */
  spit: (r: Random) => {
    const s = blank(0.06);
    ring(s, [[near(r, 2300, 0.4), 1, 0.016]]);
    hiss(s, r, { long: 0.025, high: 7000, low: 1500, loud: 1 });
    return finish(s);
  },
  /** An arc across a wet box: a bang, a tearing buzz, and a rain of small ones. */
  zap: (r: Random) => {
    const s = blank(1.1);
    hiss(s, r, { long: 0.09, high: 9000, highTo: 1200, low: 60, loud: 2.6 });
    ring(s, [[near(r, 88, 0.1), 1.4, 0.16], [near(r, 1480, 0.1), 0.5, 0.05]]);
    for (let t = 0.03; t < 0.5; t += near(r, 0.01, 0.12)) hiss(s, r, { at: t, long: 0.006, high: 7500, low: 1300, loud: 1.5 * (1 - t / 0.55) * (r() < 0.2 ? 0.1 : 1) });
    for (let i = 0; i < 16; i++) hiss(s, r, { at: 0.3 + r() ** 1.4 * 0.7, long: 0.008, high: 8000, low: 2200, loud: 0.3 + r() * 0.6 });
    return finish(s);
  },
  /** One small arc, or a few on top of each other. */
  snap: (r: Random) => {
    const s = blank(0.16);
    for (let i = 0, t = 0; i < 1 + Math.floor(r() * 5); i++, t += 0.008 + r() * 0.03) {
      hiss(s, r, { at: t, long: 0.01, high: 8500, low: 1700, loud: 1.2 * near(r, 1, 0.4) });
      ring(s, [[near(r, 2900, 0.3), 0.4, 0.008]], t);
    }
    return finish(s);
  },
  /** A great copper blade going home between its jaws, and the whole board ringing with it. */
  breaker: (r: Random) => {
    const s = iron(r, near(r, 205, 0.04), 0.7, 0.8);
    ring(s, [[near(r, 74, 0.05), 1.7, 0.16], [near(r, 151, 0.05), 0.9, 0.1]]);
    hiss(s, r, { long: 0.03, high: 4200, low: 300, loud: 2 });
    hiss(s, r, { at: 0.035, long: 0.02, high: 5200, low: 800, loud: 0.9 });
    return finish(s);
  },
  /** A tongue of flame: a soft flap of air. */
  lick: (r: Random) => {
    const s = blank(0.4);
    hiss(s, r, { long: 0.36, high: near(r, 420, 0.3), highTo: near(r, 760, 0.3), low: 60, loud: 1.4, shape: (t) => Math.sin(Math.PI * t) ** 2 * (0.7 + 0.3 * Math.sin(t * 40)) });
    return finish(s);
  },
  /** Water on hot boards. */
  quench: (r: Random) => {
    const s = blank(1.7);
    hiss(s, r, { long: 1.6, high: 9000, highTo: 3200, low: 1500, loud: 1.1, shape: (t) => Math.min(1, t * 30) * (1 - t) ** 2.2 });
    hiss(s, r, { long: 0.4, high: 1200, highTo: 400, low: 120, loud: 0.9 });
    for (let i = 0; i < 14; i++) bubble(s, 0.05 + r() * 0.8, near(r, 900, 0.5), 0.03, 0.15, 1.7);
    return finish(s);
  },
  /** Cloth, rope or a wet fish. */
  flop: (r: Random) => {
    const s = blank(0.22);
    hiss(s, r, { long: 0.2, high: near(r, 760, 0.2), highTo: 240, low: 60, loud: 1.5 });
    ring(s, [[near(r, 104, 0.1), 0.7, 0.09]]);
    return finish(s);
  },
  /** A great soft suck: a tentacle, or a boot out of mud. */
  sucker: (r: Random) => {
    const s = blank(0.14);
    bubble(s, 0, near(r, 210, 0.3), 0.06, 1, 0.5);
    hiss(s, r, { at: 0.03, long: 0.05, high: 2400, low: 500, loud: 1 });
    return finish(s);
  },
  /** Lots of brass at once. */
  coins: (r: Random) => {
    const s = blank(0.9);
    for (let i = 0; i < 16; i++) ring(s, [[near(r, 2500, 0.3), 0.7, 0.18], [near(r, 5100, 0.3), 0.4, 0.1]], r() ** 1.3 * 0.55, 0.3 + r() * 0.7);
    return finish(s);
  },
  /** Teeth, in a cold goblin. */
  teeth: (r: Random) => {
    const s = blank(0.7);
    for (let t = 0; t < 0.62; t += near(r, 0.058, 0.18)) ring(s, [[near(r, 1650, 0.08), 0.8, 0.014], [near(r, 2900, 0.08), 0.5, 0.009]], t, near(r, 0.8, 0.25));
    return finish(s);
  },
} satisfies Record<string, (random: Random) => Float32Array>;

export type Stuff = keyof typeof RECIPES;
export const STUFF = Object.keys(RECIPES) as Stuff[];
/** Takes of each, so that a row of footsteps is not one footstep over and over. */
export const TAKES = 4;

export const take = (stuff: Stuff, random: Random = Math.random): Float32Array => RECIPES[stuff](random);
