/** The sound of a bomb going off a long way below, which arrives long after the flash. */
import { SOUND } from './scene/blasts.ts';

let context: AudioContext | undefined;
/** Browsers let nothing be heard until something has been pressed. */
export function listening(): void {
  context ??= new AudioContext();
  void context.resume();
}
export function boom(wait: number, far: number): void {
  if (context) sound(context, context.destination, context.currentTime + wait, far);
}

let hiss: AudioBuffer | undefined;
/** Puts the whole of it on `out`, for a bomb that goes off at `at`, `far` metres away. */
export function sound(c: BaseAudioContext, out: AudioNode, at: number, far: number): void {
  if (!hiss || hiss.sampleRate !== c.sampleRate) {
    hiss = c.createBuffer(1, c.sampleRate * 4, c.sampleRate);
    const d = hiss.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  const noise = hiss;
  const when = at + far / SOUND;
  const near = Math.min(1, 1500 / far);
  const all = c.createDynamicsCompressor();
  all.threshold.value = -14;
  all.ratio.value = 6;
  all.attack.value = 0.002;
  all.connect(out);
  /** One roll of it: noise through a filter that closes, or a note that sinks. */
  const roll = (after: number, loud: number, rise: number, long: number, high: number, low: number, what: 'noise' | 'note' = 'noise') => {
    const start = when + after;
    const gain = c.createGain();
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, loud * near), start + rise);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + long);
    gain.connect(all);
    if (what === 'note') {
      const o = c.createOscillator();
      o.frequency.setValueAtTime(high, start);
      o.frequency.exponentialRampToValueAtTime(low, start + long * 0.8);
      o.connect(gain);
      o.start(start);
      o.stop(start + long);
      return;
    }
    const s = c.createBufferSource();
    s.buffer = noise;
    s.loop = true;
    const f = c.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.setValueAtTime(high, start);
    f.frequency.exponentialRampToValueAtTime(low, start + long * 0.85);
    s.connect(f).connect(gain);
    s.start(start, Math.random() * 3);
    s.stop(start + long);
  };
  // The front of it, then its weight, then the city's walls giving it back.
  roll(0, 1.5, 0.004, 0.16, 5200, 500);
  roll(0, 1.5, 0.012, 1.7, 88, 24, 'note');
  roll(0.01, 2.6, 0.02, 1.4, 700, 60);
  roll(0.12, 3, 0.16, 6.5, 260, 40);
  for (const [after, loud] of [[0.5, 0.9], [0.95, 0.7], [1.7, 0.55], [2.9, 0.35]] as const) roll(after, loud, 0.09, 2.6, 330, 45);
  // Bits of town coming down.
  for (let i = 0; i < 9; i++) roll(0.7 + Math.random() * 2.4, 0.12 + Math.random() * 0.2, 0.01, 0.35, 1700, 260);
}
