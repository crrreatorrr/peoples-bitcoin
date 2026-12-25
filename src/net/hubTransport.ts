/** Transport over hub-sdk's realtime API (Contract C9): pb.worlds, then the pb_world match. */
import type { HubRealtime, HubSdk, MatchHandle } from '@metaverse/hub-sdk';
import { Listeners, type Transport, type WorldInfo } from './transport';

/** How long the socket may be down before the hub is asked whether the session still lives. */
const FIRST_ASK_MS = 2_500;
/** And how often from then on, until the socket is back. */
const ASK_AGAIN_MS = 15_000;

/** What the transport asks about the hub session. */
export type SessionSource = Pick<HubSdk, 'rpc' | 'sessionState' | 'onSessionState'>;

export class HubTransport implements Transport {
  readonly kind = 'hub' as const;
  private handle: MatchHandle | null = null;
  private unsubs: (() => void)[] = [];
  private connected: Promise<void> | null = null;
  private readonly messages = new Listeners<[number, string]>();
  private readonly closes = new Listeners<[string]>();
  private readonly rejoins = new Listeners<[]>();

  private down = false;
  private ask: ReturnType<typeof setTimeout> | undefined;

  /**
   * The SDK tries a lost socket again for ever, also when the hub refuses it because the login is
   * gone (the account was deleted, its password was reset). With `hub` the transport asks why, and
   * closes with 'session_closed' then.
   */
  constructor(
    private readonly rt: HubRealtime,
    private readonly hub?: SessionSource,
  ) {
    if (!hub) return;
    rt.onState((state) => {
      if (state === 'open') this.down = false;
      if (state !== 'reconnecting') return this.stopAsking();
      if (this.down) return;
      this.down = true;
      if (!this.endIfOver()) this.askIn(FIRST_ASK_MS);
    });
    hub.onSessionState?.(() => void (this.down && this.endIfOver()));
  }

  get cut(): boolean {
    return this.down;
  }

  /** Sooner over than `cut`: the match is back before the SDK has restored everything else. */
  get away(): boolean {
    const { handle } = this;
    if (!handle) return false;
    return handle.state ? handle.state === 'reconnecting' : this.down;
  }

  private stopAsking(): void {
    clearTimeout(this.ask);
    this.ask = undefined;
  }

  private askIn(ms: number): void {
    this.stopAsking();
    if (!this.handle) return;
    const ask = setTimeout(() => {
      // Any call will do: the SDK finds out by itself what a refusal means for the session.
      void Promise.resolve(this.hub?.rpc?.('profile.get', {}))
        .catch(() => undefined)
        .then(() => {
          if (this.ask === ask && !this.endIfOver()) this.askIn(ASK_AGAIN_MS);
        });
    }, ms);
    this.ask = ask;
  }

  /** Whether the login is gone for good, so that no try can bring this world back. */
  private endIfOver(): boolean {
    const state = this.hub?.sessionState?.();
    if (!this.handle || state?.status !== 'ended' || state.savesContinue) return false;
    this.stopAsking();
    this.forget();
    this.closes.emit('session_closed');
    this.rt.disconnect();
    return true;
  }

  private forget(): MatchHandle | null {
    const handle = this.handle;
    this.handle = null;
    for (const u of this.unsubs) u();
    this.unsubs = [];
    return handle;
  }

  private connect(): Promise<void> {
    // A failed connect is forgotten, so the next call (world select's Refresh, a join) tries again.
    this.connected ??= this.rt.connect().catch((err: unknown) => {
      this.connected = null;
      throw err;
    });
    return this.connected;
  }

  async listWorlds(): Promise<WorldInfo[]> {
    await this.connect();
    const answer = await this.rt.rpc<{ worlds?: WorldInfo[] }>('pb.worlds', {});
    return Array.isArray(answer.worlds) ? answer.worlds : [];
  }

  async join(matchId: string): Promise<void> {
    await this.connect();
    await this.leave();
    const handle = await this.rt.joinMatch({ matchId });
    this.handle = handle;
    this.unsubs = [
      handle.onMessage((m) => this.messages.emit(m.opCode, m.text())),
      handle.onRejoin(() => this.rejoins.emit()),
      handle.onClose((reason) => {
        if (this.handle === handle) this.handle = null;
        this.closes.emit(reason);
      }),
    ];
  }

  send(op: number, body: unknown): boolean {
    return this.handle?.send(op, typeof body === 'string' ? body : JSON.stringify(body)) ?? false;
  }

  onMessage(cb: (op: number, text: string) => void) {
    return this.messages.add(cb);
  }

  onClose(cb: (reason: string) => void) {
    return this.closes.add(cb);
  }

  onRejoin(cb: () => void) {
    return this.rejoins.add(cb);
  }

  async leave(): Promise<void> {
    this.stopAsking();
    const handle = this.forget();
    if (handle) await handle.leave().catch(() => undefined);
  }
}
