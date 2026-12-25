/** What goblins say. None of it means anything, but it is always clear what they mean by it. */

export type Saying = 'mutter' | 'hail' | 'look' | 'cheer' | 'hush' | 'taunt' | 'heave' | 'yelp' | 'panic' | 'gasp' | 'die' | 'grumble' | 'throw' | 'snore';

type Vowel = 'a' | 'e' | 'i' | 'o' | 'u' | 'r';
/** Where a small creature's throat rings for each vowel: three pitches. */
const VOWELS: Record<Vowel, readonly [number, number, number]> = {
  a: [860, 1450, 2850], e: [620, 2080, 2950], i: [360, 2650, 3400], o: [560, 980, 2750], u: [390, 860, 2600], r: [520, 1350, 1850],
};

/** One syllable. `pitch` is a multiple of the goblin's own, sliding to `to`. `rasp` is how much of it is breath. */
export interface Syllable { at: number; long: number; vowel: Vowel; into: Vowel; pitch: number; to: number; loud: number; rasp: number; start: '' | 'k' | 's' | 'm' | 'b' }

/** A goblin's own throat. */
export interface Throat { pitch: number; size: number; gravel: number }
/** Every seat in the crew has a voice of its own: a squeaker, a grumbler, and two between. */
const THROATS: Throat[] = [{ pitch: 205, size: 1.04, gravel: 0.3 }, { pitch: 300, size: 1.24, gravel: 0.12 }, { pitch: 148, size: 0.9, gravel: 0.6 }, { pitch: 248, size: 1.12, gravel: 0.42 }];
export const throatOf = (look: number): Throat => THROATS[((look % THROATS.length) + THROATS.length) % THROATS.length]!;

const ANY: Vowel[] = ['a', 'e', 'i', 'o', 'u', 'r'];
const STARTS = ['k', 'b', 'm', 's', '', 'b', 'k'] as const;

export function phrase(what: Saying, random: () => number = Math.random): Syllable[] {
  const said: Syllable[] = [];
  let at = 0;
  const between = (a: number, b: number) => a + (b - a) * random();
  const pick = <T>(from: readonly T[]): T => from[Math.floor(random() * from.length) % from.length]!;
  const say = (long: number, vowel: Vowel, into: Vowel, pitch: number, to: number, loud: number, o: { rasp?: number; start?: Syllable['start']; gap?: number } = {}) => {
    said.push({ at, long, vowel, into, pitch, to, loud, rasp: o.rasp ?? 0.12, start: o.start ?? '' });
    at += long + (o.gap ?? 0.03);
  };
  const babble = (many: number, high: number, loud: number, quick: number, rasp = 0.14) => {
    for (let i = 0; i < many; i++) {
      // A sentence falls as it goes, with a stress here and there.
      const line = high * (1.12 - (0.3 * i) / many) * between(0.9, 1.14);
      const stress = random() < 0.35 ? 1.25 : 1;
      say(quick * between(0.75, 1.3) * stress, pick(ANY), pick(ANY), line * stress, line * between(0.82, 1.05), loud * between(0.75, 1) * stress, { start: pick(STARTS), rasp, gap: random() < 0.2 ? 0.09 : 0.02 });
    }
  };
  if (what === 'mutter') babble(3 + Math.floor(random() * 6), 0.9, 0.5, 0.11, 0.3);
  else if (what === 'grumble') babble(6 + Math.floor(random() * 3), 1.05, 0.8, 0.12, 0.25);
  else if (what === 'hail') {
    say(0.12, 'o', 'o', 1.2, 1.35, 0.8, { gap: 0.02 });
    say(0.34, 'o', 'i', 1.75, 1.3, 1);
  } else if (what === 'look') {
    say(0.1, 'e', 'a', 1.3, 1.5, 0.9, { start: 'k', gap: 0.05 });
    say(0.24, 'a', 'a', 1.8, 1.2, 1, { start: 'b' });
  } else if (what === 'cheer') {
    say(0.14, 'i', 'i', 1.4, 1.7, 0.8, { gap: 0.01 });
    say(0.72, 'a', 'e', 2.1, 1.55, 1, { rasp: 0.25 });
  } else if (what === 'hush') {
    // Hardly a voice in it at all.
    said.push({ at, long: 0.95, vowel: 'u', into: 'u', pitch: 1, to: 1, loud: 0.75, rasp: 1, start: 's' });
  } else if (what === 'taunt') {
    for (const k of [1.5, 1.25, 1.65, 1.38, 1.25]) say(0.17, 'a', 'e', k, k * 0.97, 0.9, { start: 'm', gap: 0.015 });
    say(0.42, 'r', 'u', 0.8, 0.55, 1, { rasp: 0.55, start: 'b' });
  } else if (what === 'heave') {
    say(between(0.26, 0.4), pick(['u', 'r', 'o']), 'a', between(0.72, 0.85), between(0.95, 1.1), 0.6, { rasp: 0.35, gap: 0.02 });
    say(0.18, 'a', 'u', 0.8, 0.6, 0.35, { rasp: 0.8 });
  } else if (what === 'throw') say(0.2, 'e', 'a', 1.05, 1.45, 0.6, { rasp: 0.25, start: 'k' });
  else if (what === 'yelp') {
    say(between(0.24, 0.36), 'a', 'i', 1.9, 2.7, 1, { rasp: 0.15, gap: 0.02 });
    say(0.2, 'i', 'u', 2.4, 1.1, 0.8);
  } else if (what === 'panic') {
    const many = 2 + Math.floor(random() * 3);
    for (let i = 0; i < many; i++) say(between(0.13, 0.22), 'a', 'e', between(1.9, 2.3), between(2.2, 2.7), 0.85, { rasp: 0.25, gap: 0.05 });
  } else if (what === 'gasp') say(0.34, 'a', 'e', 1.3, 1.7, 0.55, { rasp: 0.93 });
  else if (what === 'die') {
    say(0.3, 'a', 'e', 2.1, 1.7, 1, { rasp: 0.2, gap: 0 });
    say(0.95, 'e', 'u', 1.6, 0.42, 0.9, { rasp: 0.4, gap: 0.05 });
    say(0.3, 'r', 'u', 0.45, 0.35, 0.4, { rasp: 0.8 });
  } else {
    say(1.15, 'r', 'o', 0.42, 0.5, 0.5, { rasp: 0.75, gap: 0.45 });
    say(0.9, 'u', 'i', 0.8, 1.05, 0.16, { rasp: 0.9 });
  }
  return said;
}

/** How long it all takes, in seconds. */
export const lengthOf = (said: Syllable[]) => Math.max(...said.map((s) => s.at + s.long));

/** Say it. One buzzing throat and one breath go through three resonances, all of them moved from syllable to syllable. */
export function speak(c: BaseAudioContext, noise: AudioBuffer, out: AudioNode, said: Syllable[], throat: Throat, loud: number, when = c.currentTime): void {
  const end = when + lengthOf(said) + 0.12;
  const [buzz, wobble, depth, breath] = [c.createOscillator(), c.createOscillator(), c.createGain(), c.createBufferSource()];
  buzz.type = 'sawtooth';
  // Gravel: the pitch shaken faster than anyone could sing it.
  wobble.frequency.value = 33 + throat.pitch * 0.06;
  depth.gain.value = throat.pitch * throat.gravel * 0.22;
  wobble.connect(depth).connect(buzz.frequency);
  breath.buffer = noise;
  const [voiced, airy, mouth] = [c.createGain(), c.createGain(), c.createGain()];
  for (const g of [voiced, airy]) g.gain.setValueAtTime(0, when);
  buzz.connect(voiced);
  breath.connect(airy);
  mouth.gain.value = loud;
  mouth.connect(out);
  const rings = [0, 1, 2].map((i) => {
    const f = c.createBiquadFilter();
    f.type = 'bandpass';
    f.Q.value = [5, 8, 9][i]!;
    const g = c.createGain();
    g.gain.value = [1.6, 1.25, 0.7][i]!;
    voiced.connect(f);
    airy.connect(f);
    f.connect(g).connect(mouth);
    return f;
  });
  for (const s of said) {
    const at = when + s.at;
    const done = at + s.long;
    buzz.frequency.setValueAtTime(throat.pitch * s.pitch, at);
    buzz.frequency.exponentialRampToValueAtTime(throat.pitch * s.to, done);
    for (const [i, f] of rings.entries()) {
      f.frequency.setValueAtTime(VOWELS[s.vowel][i]! * throat.size, at);
      f.frequency.exponentialRampToValueAtTime(VOWELS[s.into][i]! * throat.size, done);
    }
    // A hard start is a moment's silence, a soft one swells.
    const rise = s.start === 'k' || s.start === 'b' ? 0.008 : s.start === 'm' ? 0.05 : 0.022;
    for (const [g, much] of [[voiced, 1 - s.rasp], [airy, s.rasp * 1.5]] as const) {
      g.gain.setValueAtTime(0, at);
      g.gain.linearRampToValueAtTime(much * s.loud, at + Math.min(rise, s.long * 0.4));
      g.gain.setValueAtTime(much * s.loud, at + s.long * 0.6);
      g.gain.linearRampToValueAtTime(0, done);
    }
    if (s.start !== 'k' && s.start !== 's') continue;
    const [spit, tone, g] = [c.createBufferSource(), c.createBiquadFilter(), c.createGain()];
    const long = s.start === 's' ? Math.max(0.07, s.rasp === 1 ? s.long : 0) : 0.02;
    spit.buffer = noise;
    tone.type = 'bandpass';
    tone.frequency.value = (s.start === 's' ? 4300 : 2100) * throat.size;
    tone.Q.value = s.start === 's' ? 1.6 : 1.1;
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(s.loud * 0.5, at + Math.min(0.06, long * 0.3));
    g.gain.linearRampToValueAtTime(0, at + long);
    spit.connect(tone).connect(g).connect(mouth);
    spit.start(at, (at * 7.7) % 2, long + 0.02);
  }
  buzz.start(when);
  wobble.start(when);
  breath.start(when, (when * 3.1) % 1.5);
  for (const n of [buzz, wobble, breath]) n.stop(end);
}
