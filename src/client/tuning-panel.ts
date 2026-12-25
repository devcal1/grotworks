import { DIAL_RANGE, DIALS, type Dials } from '../sim/world.ts';

const $ = (id: string) => document.getElementById(id)!;
const NAMES: Record<keyof Dials, string> = { leaks: 'New leaks', water: 'Water through leaks', air: 'Oxygen lasts', hunter: 'Hunter', fire: 'Fire' };
const KEY = 'grotworks:host';

/**
 * The key from the server's own link. It is taken out of the address straight away, so that it is
 * neither on show nor copied into an invitation.
 */
export function hostKey(): string {
  const url = new URL(location.href);
  const given = url.searchParams.get('host');
  try {
    if (given) sessionStorage.setItem(KEY, given);
  } catch { /* Storage is blocked; the panel is only lost on a refresh. */ }
  if (given !== null) {
    url.searchParams.delete('host');
    history.replaceState(null, '', url);
  }
  try {
    return given ?? sessionStorage.getItem(KEY) ?? '';
  } catch {
    return given ?? '';
  }
}

/** Sliders in the Esc menu that change how hard the dive is while it goes on. */
export class TuningPanel {
  private readonly inputs = new Map<keyof Dials, { slider: HTMLInputElement; says: HTMLOutputElement }>();
  /** When a slider was last moved, so that older news from the server does not pull it back. */
  private touched = -Infinity;

  constructor(change: (dials: Dials) => void) {
    const send = () => {
      this.touched = performance.now();
      const dials = { ...DIALS };
      for (const [k, { slider }] of this.inputs) dials[k] = Number(slider.value);
      this.show(dials);
      change(dials);
    };
    for (const k of Object.keys(DIAL_RANGE) as (keyof Dials)[]) {
      const [least, most] = DIAL_RANGE[k];
      const label = document.createElement('label');
      const says = document.createElement('output');
      const slider = Object.assign(document.createElement('input'), { type: 'range', min: String(least), max: String(most), step: '0.05', value: '1' });
      slider.oninput = send;
      label.append(NAMES[k], says, slider);
      $('dials').append(label);
      this.inputs.set(k, { slider, says });
    }
    $('dials-reset').onclick = () => {
      for (const [k, { slider }] of this.inputs) slider.value = String(DIALS[k]);
      send();
    };
    this.show(DIALS);
  }

  /** What the server says is so. */
  update(dials: Dials | undefined): void {
    $('tuning').hidden = !dials;
    if (dials && performance.now() - this.touched > 1000) this.show(dials);
  }

  private show(dials: Dials): void {
    for (const [k, { slider, says }] of this.inputs) {
      if (Number(slider.value) !== dials[k]) slider.value = String(dials[k]);
      const words = dials[k] === 0 ? 'none' : `${dials[k].toFixed(2).replace(/\.?0+$/, '')}×`;
      if (says.textContent !== words) says.textContent = words;
    }
  }
}
