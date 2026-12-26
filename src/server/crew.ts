import { packLoose } from '../sim/loose.ts';
import { randomUUID } from 'node:crypto';
import type { WebSocket } from 'ws';
import { practiceSent } from '../sim/trades.ts';
import type { Hello, Refusal, ServerMessage } from '../net/protocol.ts';
import { Bots } from '../bots/bots.ts';
import { World } from '../sim/world.ts';
import { TUNING } from '../tuning.ts';
import type { Ledgers } from './ledgers.ts';
import { Recorder } from './recorder.ts';

interface Seat {
  token: string;
  playerId: number;
  socket: WebSocket | null;
  /** When the connection dropped, in server milliseconds. */
  droppedAt: number;
  /** How many patches this player's browser has been told of. */
  patches: number;
  /** The dive they belonged to. */
  dive: number;
}

const N = TUNING.net;

/** One room: a world, and the connections of the players in it. */
export class Crew {
  readonly code: string;
  readonly world: World;
  private readonly bots: Bots;
  private seats: Seat[] = [];
  private emptySince: number;
  private readonly recorder: Recorder | null;

  /** Who opened it, if known. See `visitor` in server.ts. */
  readonly opener: string | undefined;

  private readonly ledgers: Ledgers | undefined;
  /** What was last written down of its brass and fittings. */
  private saved: string;

  /** `record` is a folder to write its dives down in, and `ledgers` where what it earns is kept. */
  constructor(code: string, now: number, { docked = true, record, opener, ledgers }: { docked?: boolean; record?: string; opener?: string; ledgers?: Ledgers } = {}) {
    this.world = new World({ docked, ledger: ledgers?.load(code) });
    this.bots = new Bots(this.world);
    this.ledgers = ledgers;
    this.saved = this.worth;
    this.code = code;
    this.opener = opener;
    this.emptySince = now;
    this.recorder = record ? new Recorder(record, code) : null;
  }

  join(socket: WebSocket, hello: Hello): Seat | Refusal {
    let seat = this.seats.find((s) => s.token === hello.token && (hello.claim === 'tab' || !s.socket));
    if (seat) {
      const old = seat.socket;
      seat.socket = socket;
      seat.patches = -1;
      if (old) {
        send(old, { t: 'refused', why: 'replaced' });
        old.close();
      }
      this.world.setAwake(seat.playerId, true);
    } else {
      if (this.seats.length >= TUNING.crew.max) return 'full';
      // A bot makes way for a person.
      if (this.world.players.size >= TUNING.crew.max) this.bots.dismiss();
      seat = { token: randomUUID(), playerId: this.world.addPlayer().id, socket, droppedAt: 0, patches: -1, dive: 0 };
      this.seats.push(seat);
    }
    if (hello.name !== undefined) this.world.rename(seat.playerId, hello.name);
    if (hello.guise) this.world.dress(seat.playerId, hello.guise);
    if (hello.practice) this.world.recall(seat.playerId, hello.practice);
    send(socket, { t: 'welcome', id: seat.playerId, token: seat.token, crew: this.code });
    return seat;
  }

  /** A connection closed. Ignored if the seat has already moved to a newer connection. */
  drop(seat: Seat, socket: WebSocket, now: number): void {
    if (seat.socket !== socket) return;
    seat.socket = null;
    seat.droppedAt = now;
    this.world.setAwake(seat.playerId, false);
  }

  /** Send a bot away, or without an `id`, add one if there is room. */
  bot(id?: number): void {
    if (id !== undefined) this.bots.dismiss(id);
    else if (this.world.players.size < TUNING.crew.max) this.bots.add();
  }

  step(now: number): void {
    for (const seat of this.seats) {
      if (!seat.socket && now - seat.droppedAt > N.rejoinSeconds * 1000) this.world.removePlayer(seat.playerId);
    }
    this.seats = this.seats.filter((s) => this.world.players.has(s.playerId));
    if (this.seats.length) this.emptySince = now;
    else return;

    this.bots.step();
    this.world.step();
    this.recorder?.step(this.world);
    this.keep();
    const ratio = N.snapshotsPerSecond / N.stepsPerSecond;
    const { tick } = this.world;
    if (Math.floor(tick * ratio) !== Math.floor((tick - 1) * ratio)) this.broadcast();
  }

  /** Everything about it that is worth keeping, in a few letters. */
  private get worth(): string {
    const { bank, trips, owned } = this.world.trip;
    return `${bank} ${trips} ${owned.length}`;
  }

  /** Write it down whenever it has changed. */
  private keep(): void {
    const { worth } = this;
    if (worth === this.saved) return;
    this.saved = worth;
    this.ledgers?.save(this.code, this.world.trip);
  }

  close(): void {
    this.recorder?.close();
  }

  expired(now: number): boolean {
    return this.seats.length === 0 && now - this.emptySince > N.emptyRoomSeconds * 1000;
  }

  private broadcast(): void {
    const { tick, players, patches, dive } = this.world;
    const snapshot: ServerMessage = { t: 'snapshot', tick, players: [...players.values()].map((p) => ({ ...p, practice: practiceSent(p.practice) })), sub: { ...this.world.sub(), loose: packLoose(this.world.loose) } };
    const text = JSON.stringify(snapshot);
    for (const seat of this.seats) {
      const { socket } = seat;
      // Skip anyone whose connection is badly backed up; the next snapshot replaces this one.
      if (!socket || socket.readyState !== socket.OPEN || socket.bufferedAmount >= 64_000) continue;
      socket.send(seat.patches === patches.length && seat.dive === dive ? text : JSON.stringify({ ...snapshot, patches } satisfies ServerMessage));
      seat.patches = patches.length;
      seat.dive = dive;
    }
  }
}

export function send(socket: WebSocket, message: ServerMessage): void {
  if (socket.readyState === socket.OPEN) socket.send(JSON.stringify(message));
}
