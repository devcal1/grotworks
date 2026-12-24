import type { Refusal } from '../net/protocol.ts';
import type { Status } from './session.ts';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

const REFUSED: Record<Refusal, string> = {
  'no-crew': 'No crew has that code. Check it, or start a new crew.',
  full: 'That crew is full.',
  replaced: 'This goblin is being played in another tab.',
  version: 'The game has been updated. Refresh this page.',
  busy: 'Too many crews are out at the moment. Try again in ten minutes.',
};

export interface MenuActions {
  start(): void;
  join(code: string): void;
  play(): void;
  leave(): void;
  rename(name: string): void;
}

export class Menu {
  private status: Status = 'idle';
  private playing = false;

  constructor(actions: MenuActions) {
    $('start').onclick = actions.start;
    $('play').onclick = actions.play;
    $('leave').onclick = actions.leave;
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

  setStatus(status: Status, crew: string, why?: Refusal): void {
    this.status = status;
    $('crew').textContent = crew;
    $('message').textContent = why ? REFUSED[why] : status === 'connecting' ? 'Connecting…' : '';
    this.draw();
  }

  setPlaying(playing: boolean): void {
    this.playing = playing;
    this.draw();
  }

  fail(text: string): void {
    $('message').textContent = text;
    $('lobby').hidden = $('aboard').hidden = $('who').hidden = true;
  }

  private draw(): void {
    const aboard = this.status === 'playing' || this.status === 'reconnecting';
    $('menu').hidden = this.playing && aboard;
    $('dot').hidden = !(this.playing && aboard);
    $('lobby').hidden = aboard;
    $('aboard').hidden = !aboard;
    $<HTMLButtonElement>('start').disabled = this.status === 'connecting';
    $('notice').hidden = this.status !== 'reconnecting';
    $('notice').textContent = 'Connection lost. Getting you back…';
  }
}
