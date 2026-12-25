/**
 * Online play: intents go to the world right away (a small batch per frame);
 * there is no local sim and no prediction, RuneScape-style. The click cross
 * shows at once and the move starts on the next server tick. Server ticks are
 * played back through a jitter buffer into the replica.
 *
 * While the connection is away nothing the player does is kept for later: a walk or a purchase from
 * 20 s ago is not what they want now. Only a blip is bridged. What they ask for by name (chat, the
 * lists, a trade) answers with false then, and the caller says so.
 */
import { NET } from '../config/balance';
import { CONNECTION } from '../input/config';
import type { Content } from '../sim/content';
import type { Intent, SimEvent } from '../sim/state';
import {
  OP,
  PROTOCOL_VERSION,
  decode,
  type ChatIn,
  type ChatOut,
  type Delta,
  type Kick,
  type Pong,
  type Snapshot,
  type SocialIn,
  type SocialOut,
  type TradeIn,
  type TradeOut,
  type HubInfo,
  type Welcome,
} from '../net/protocol';
import { Playout } from '../net/playout';
import { Replica } from '../net/replica';
import { SIM_VERSION } from '../net/simVersion';
import { Listeners, type Transport } from '../net/transport';
import type { GameDriver } from './driver';

type TickFrame =
  | { kind: 'snapshot'; body: Snapshot & { ev?: SimEvent[]; ack?: number } }
  | { kind: 'delta'; body: Delta };

export class OnlineDriver implements GameDriver {
  readonly mode = 'online' as const;
  readonly replica: Replica;
  readonly chat = new Listeners<[ChatOut]>();
  readonly trade = new Listeners<[TradeOut]>();
  readonly social = new Listeners<[SocialOut]>();
  /** The last of them: the first can come while the page still loads and nobody listens. */
  lists: SocialOut | null = null;
  readonly kicked = new Listeners<[string]>();
  /** Fires when WELCOME arrives (join waits on this instead of polling). */
  readonly welcomed = new Listeners<[]>();
  /** A picture of the world came, with its tick. `replica.tick`, the one on screen, comes later. */
  readonly pictured = new Listeners<[number]>();
  /** The connection broke so soon after a chat line that the world may not have it. */
  readonly unsure = new Listeners<[]>();
  welcome: Welcome | null = null;
  /** Round trip in ms, from PING/PONG. */
  rtt: number | null = null;
  private pending: Intent[] = [];
  private seq = 0;
  /** The newest intent batch the played ticks include. */
  private acked = 0;
  private readonly playout = new Playout<TickFrame>();
  private lastPing = 0;
  private lost = false;
  /** For how long the transport has been trying to come back, or null while it is there. */
  private awayMs: number | null = null;
  /** For how long the world has said nothing. */
  private quietMs = 0;
  private lastFrame: number | null = null;
  /** When the last chat line went out, until the world was heard for long enough after it. */
  private saidAt: number | null = null;
  /** The batches up to this one went out before a break: the next snapshot has them, or nothing has. */
  private broken = 0;
  private readonly unsubs: (() => void)[] = [];

  constructor(
    content: Content,
    zoneId: string,
    readonly transport: Transport,
    private readonly clock: () => number,
  ) {
    this.replica = new Replica(content, zoneId);
    this.unsubs.push(
      transport.onMessage((op, text) => this.receive(op, text)),
      transport.onRejoin(() => {
        this.checkLastLine();
        this.broken = this.seq;
        this.hello();
      }),
      transport.onClose((reason) =>
        this.kicked.emit(reason === 'rejoin_failed' ? 'connection_lost' : reason),
      ),
    );
  }

  get state() {
    return this.replica.state;
  }

  /** The connection is away for longer than a blip: the player should hear of it. */
  get away(): boolean {
    return this.lost;
  }

  hello(): void {
    this.playout.clear();
    this.transport.send(OP.HELLO, { proto: PROTOCOL_VERSION, sim: SIM_VERSION, client: 'web' });
  }

  queue(intent: Intent): boolean {
    // Online chat goes through the CHAT op (server filters and routing).
    if (intent.type === 'chat') return this.say({ ch: 'public', text: intent.text });
    this.pending.push(intent);
    return true;
  }

  /** False here and below: it was not sent, and nothing sends it later. */
  say(msg: ChatIn): boolean {
    const sent = this.ask(OP.CHAT, msg);
    if (sent) this.saidAt = this.clock();
    return sent;
  }

  sendTrade(msg: TradeIn): boolean {
    if (msg.op !== 'decline') return this.ask(OP.TRADE, msg);
    // A trade may always end. Over a silent socket this may still arrive, but no answer comes now.
    return this.transport.send(OP.TRADE, msg) && !this.lost;
  }

  sendSocial(msg: SocialIn): boolean {
    return this.ask(OP.SOCIAL, msg);
  }

  /**
   * While the world is silent nothing goes into the socket, though it would take it: it could come
   * out long after the player was told that it was not sent.
   */
  private ask(op: number, msg: unknown): boolean {
    return !this.lost && this.transport.send(op, msg);
  }

  /** Follows the connection, once per frame. */
  private watch(now: number): void {
    const passed = Math.min(CONNECTION.frameMs, Math.max(0, now - (this.lastFrame ?? now)));
    this.lastFrame = now;
    this.quietMs += passed;
    if (!this.transport.away) this.awayMs = null;
    else if (this.awayMs === null) {
      this.awayMs = 0;
      this.checkLastLine();
    } else this.awayMs += passed;
    const lost = (this.awayMs ?? 0) >= CONNECTION.blipMs || this.quietMs >= CONNECTION.silentMs;
    if (lost && !this.lost) this.checkLastLine();
    this.lost = lost;
  }

  private checkLastLine(): void {
    if (this.saidAt !== null) this.unsure.emit();
    this.saidAt = null;
  }

  advance(now: number): SimEvent[][] {
    this.watch(now);
    if (this.lost) this.pending.length = 0;
    else if (this.pending.length > 0) {
      const intents = this.pending.slice(0, NET.maxIntentsPerTick);
      if (this.transport.send(OP.INTENTS, { seq: this.seq + 1, intents })) {
        this.seq++;
        this.pending.splice(0, intents.length);
      }
    }
    if (now - this.lastPing > NET.pingEveryMs) {
      this.lastPing = now;
      this.transport.send(OP.PING, { t: now });
    }
    const out: SimEvent[][] = [];
    for (const frame of this.playout.take(now)) {
      const broken = frame.kind === 'snapshot' ? this.broken : 0;
      this.acked = Math.max(this.acked, frame.body.ack ?? 0, broken);
      out.push(
        frame.kind === 'snapshot'
          ? this.replica.applySnapshot(frame.body)
          : this.replica.applyDelta(frame.body),
      );
    }
    return out;
  }

  takeFailure(): null {
    return null;
  }

  settled(): boolean {
    return this.pending.length === 0 && this.acked >= this.seq;
  }

  alpha(now: number): number {
    return this.playout.alpha(now);
  }

  dispose(): void {
    for (const u of this.unsubs) u();
    void this.transport.leave();
  }

  private receive(op: number, text: string): void {
    this.quietMs = 0;
    if (this.saidAt !== null && this.clock() - this.saidAt >= CONNECTION.heardMs)
      this.saidAt = null;
    const body = decode(text);
    if (body === null) return;
    switch (op) {
      case OP.WELCOME:
        this.welcome = body as Welcome;
        this.replica.setSelf(this.welcome.you);
        if (this.welcome.hub) this.applyHub(this.welcome.hub);
        this.welcomed.emit();
        this.hello();
        return;
      case OP.SNAPSHOT: {
        const snap = body as Snapshot & { ev?: SimEvent[] };
        this.pictured.emit(snap.tick);
        this.playout.push(snap.tick, { kind: 'snapshot', body: snap }, this.clock());
        return;
      }
      case OP.DELTA: {
        const delta = body as Delta;
        this.pictured.emit(delta.tick);
        this.playout.push(delta.tick, { kind: 'delta', body: delta }, this.clock());
        return;
      }
      case OP.CHAT_OUT:
        this.chat.emit(body as ChatOut);
        return;
      case OP.TRADE_OUT:
        this.trade.emit(body as TradeOut);
        return;
      case OP.SOCIAL_OUT:
        this.lists = body as SocialOut;
        this.social.emit(this.lists);
        return;
      case OP.KICK:
        this.kicked.emit((body as Kick).reason);
        return;
      case OP.PONG:
        this.rtt = this.clock() - (body as Pong).t;
        return;
      case OP.HUB_OUT:
        this.applyHub(body as HubInfo);
        return;
    }
  }

  /** Asks the world to re-read this character's Ticket balance (after an exchange on the hub). */
  refreshWallet(): void {
    this.transport.send(OP.WALLET, {});
  }

  /**
   * The server read this character's hub profile: show the relic Sprotos it owns (the server
   * checks ownership again on summon) and let the exchange window open.
   */
  private applyHub(hub: HubInfo): void {
    const link = this.state.hubSession;
    link.mode = 'hub';
    link.reachable = true;
    link.relics = Array.isArray(hub.relics) ? hub.relics.filter((r) => typeof r === 'string') : [];
    link.effects = hub.effects && typeof hub.effects === 'object' ? { ...hub.effects } : {};
  }
}
