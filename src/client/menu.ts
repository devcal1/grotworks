import type { Refusal } from '../net/protocol.ts';
import type { Player } from '../sim/world.ts';
import { TUNING } from '../tuning.ts';
import type { Status } from './session.ts';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

const REFUSED: Record<Refusal, string> = {
  'no-crew': 'No crew has that code. Check it, or start a new crew.',
  full: 'That crew is full.',
  replaced: 'This goblin is being played in another tab.',
  version: 'The game has been updated. Refresh this page.',
  guesses: 'That is a lot of wrong codes. Wait a minute, and check it with whoever gave it to you.',
  busy: 'Too many crews are out at the moment. Try again in ten minutes.',
};

export interface MenuActions {
  start(): void;
  /** Carry on with the crew this browser was last in. */
  resume(): void;
  join(code: string): void;
  play(): void;
  leave(): void;
  /** Add a bot, or send one away. */
  bot(dismiss?: number): void;
  rename(name: string): void;
}

export class Menu {
  private status: Status = 'idle';
  private playing = false;
  /** Showing the settings, or the keys, in place of everything else. */
  private setting: 'settings' | 'keys' | null = null;

  private readonly actions: MenuActions;
  /** What the list of the crew says now. */
  private listed = '';

  constructor(actions: MenuActions) {
    this.actions = actions;
    $('add-bot').onclick = () => actions.bot();
    $('start').onclick = actions.start;
    $('resume').onclick = actions.resume;
    $('play').onclick = actions.play;
    $('leave').onclick = actions.leave;
    $('options').onclick = () => this.settings('settings', 'settings-back');
    $('settings-back').onclick = () => this.settings(null, 'options');
    $('keys-open').onclick = () => this.settings('keys', 'keys-back');
    $('keys-back').onclick = () => this.settings('settings', 'keys-open');
    $('join').onsubmit = (e) => {
      e.preventDefault();
      const code = $<HTMLInputElement>('code').value.trim();
      if (code) actions.join(code);
    };
    const name = $<HTMLInputElement>('name');
    name.oninput = () => actions.rename(name.value);
    // Enter only finishes typing.
    $('who').onsubmit = (e) => {
      e.preventDefault();
      name.blur();
    };
    $('copy').onclick = async () => {
      try {
        await navigator.clipboard.writeText(location.href);
        $('copy').textContent = 'Link copied';
      } catch {
        $('copy').textContent = 'Copy it from the address bar';
      }
      setTimeout(() => ($('copy').textContent = 'Copy invite link'), 2500);
    };
  }

  /** Offer to carry on with a crew, or with none if it is empty. */
  setLast(crew: string): void {
    $('resume').hidden = !crew;
    $('resume').textContent = `Carry on with ${crew}`;
  }

  setStatus(status: Status, crew: string, why?: Refusal): void {
    this.status = status;
    $('crew').textContent = crew;
    $('message').textContent = why ? REFUSED[why] : status === 'connecting' ? 'Connecting…' : '';
    this.draw();
  }

  /** Who is in the crew, and whether there is room for a bot. */
  setCrew(everyone: Player[], self: number): void {
    const says = JSON.stringify(everyone.map((p) => [p.id, p.name, p.awake]).concat([[self, '', true]]));
    if (says === this.listed) return;
    this.listed = says;
    const list = $('crew-list');
    // Whoever is on the list by keyboard stays there.
    const focused = list.contains(document.activeElement);
    list.replaceChildren(...everyone.map((p) => {
      const line = document.createElement('li');
      const name = document.createElement('span');
      name.textContent = p.name || 'Nameless goblin';
      const kind = document.createElement('i');
      kind.textContent = p.id === self ? 'you' : p.bot ? 'bot' : p.awake ? '' : 'lost connection';
      line.append(name, kind);
      if (p.bot) {
        const away = document.createElement('button');
        away.textContent = 'Send away';
        away.setAttribute('aria-label', `Send ${p.name} away`);
        away.onclick = () => this.actions.bot(p.id);
        line.append(away);
      }
      return line;
    }));
    const full = everyone.length >= TUNING.crew.max;
    $<HTMLButtonElement>('add-bot').disabled = full || !everyone.length;
    $('add-bot').textContent = full ? 'Crew is full' : 'Add a bot';
    $('bots-note').hidden = !everyone.some((p) => p.bot);
    if (focused) (list.querySelector('button') ?? $('add-bot')).focus();
  }

  private settings(on: Menu['setting'], focus: string): void {
    this.setting = on;
    this.draw();
    // Whoever uses the keyboard carries on from where they were.
    $(focus).focus();
  }

  /** How much of the game has come, 0 to 1, or null once it is ready to play. */
  setLoading(part: number | null): void {
    $('loading').hidden = part === null;
    if (part !== null) $<HTMLProgressElement>('loaded').value = part;
    $<HTMLButtonElement>('play').disabled = part !== null;
  }

  setPlaying(playing: boolean): void {
    this.playing = playing;
    if (playing) this.setting = null;
    this.draw();
  }

  fail(text: string): void {
    $('message').textContent = text;
    $('lobby').hidden = $('aboard').hidden = $('who').hidden = $('options').hidden = $('settings').hidden = $('keys').hidden = $('loading').hidden = true;
  }

  private draw(): void {
    const aboard = this.status === 'playing' || this.status === 'reconnecting';
    $('menu').hidden = this.playing && aboard;
    $('dot').hidden = !(this.playing && aboard);
    $('lobby').hidden = aboard || !!this.setting;
    $('aboard').hidden = !aboard || !!this.setting;
    $('who').hidden = $('options').hidden = !!this.setting;
    $('settings').hidden = this.setting !== 'settings';
    $('keys').hidden = this.setting !== 'keys';
    $<HTMLButtonElement>('start').disabled = $<HTMLButtonElement>('resume').disabled = this.status === 'connecting';
    $('notice').hidden = this.status !== 'reconnecting';
    $('notice').textContent = 'Connection lost. Getting you back…';
  }
}
