/**
 * The hub's list of friends, as far as this game changes it: requests that wait for the player, a
 * request to somebody in the world, and requests to the old names of the game's own list
 * (`pb.friends_move`, metaverse-hub docs/contracts/social-travel.md §10.1).
 *
 * None of it is there until the hub has answered that call once: an older hub does not know it, and
 * one with the switch off refuses it. Nobody is asked anything unless the player chose them.
 */
import { FRIENDS } from '../input/config';
import { sessionIsOver } from './account';
import { errorCode, type HubBridge } from './bridge';
import { refusalText, type HubSocial } from './social';

const MOVE = 'pb.friends_move';
/** `FriendState` of somebody who has asked the player. */
const ASKED_ME = 2;

export interface FriendRequest {
  userId: string;
  name: string;
}

/** What a request to an old name would do. `no`: they cannot be asked, or only from `retryAt` on. */
export type OldState = 'ask' | 'waits' | 'friends' | 'no';

export interface OldName {
  userId: string;
  name: string;
  state: OldState;
  /** Epoch ms. */
  retryAt?: number;
}

export interface OldNames {
  names: OldName[];
  /** How many requests the player still has for old names. */
  left: number;
}

/** What became of one person of a call. */
export interface Asked {
  userId: string;
  state?: 'waits' | 'friends';
  /** The hub's code, when they were not asked. */
  error?: string;
  retryAt?: number;
}

/** `gone`: the request was not open any more. The hub does not say why, and neither may the page. */
export type Answered = 'friends' | 'declined' | 'gone';

type Json = Record<string, unknown>;

export class HubFriends {
  /** This hub has one list for all games, and this game's page may change it. */
  on = false;
  /** Those who have asked the player, as last read. */
  requests: readonly FriendRequest[] = [];

  /** The hub does not know the call: it is older than this page. */
  private unknown = false;
  private refusedGuest = false;
  private lookedAt = -Infinity;
  private readAt = -Infinity;
  private reads = 0;
  /** An answer to this read or an earlier one is from before the player's last answer. */
  private stale = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private watching = false;
  /** The window's last read failed. It has a button for that, so it is made up for when it closes. */
  private missed = false;
  private stopped = false;
  private listening = false;
  private readonly listeners = new Set<() => void>();

  constructor(
    private readonly bridge: Pick<HubBridge, 'sdk' | 'sessionState' | 'profile'>,
    private readonly social: Pick<HubSocial, 'on' | 'client'>,
  ) {}

  /** A guest cannot be anybody's friend in the hub. */
  get guest(): boolean {
    return this.refusedGuest || this.bridge.profile?.account?.guest === true;
  }

  /** Runs when `on` or `requests` have changed. */
  onChange(listener: () => void): void {
    this.listeners.add(listener);
  }

  /** Finds out whether this hub has the list. Call it with every list of the world. */
  look(): void {
    if (this.on || this.unknown || this.stopped || !this.social.on) return;
    if (performance.now() - this.lookedAt < FRIENDS.lookAgainMs) return;
    this.lookedAt = performance.now();
    this.oldNames().catch(() => undefined); // `move` has noted what the refusal means
  }

  /** The player looks at the requests: they are kept up to date meanwhile. */
  watch(on: boolean): void {
    const due = this.missed || this.timer !== undefined;
    this.watching = on;
    clearTimeout(this.timer);
    this.timer = undefined;
    if (due) this.soon(); // at the pace that holds now
  }

  /** The requests may have changed. */
  soon(): void {
    if (!this.on || this.guest || this.stopped || this.timer !== undefined) return;
    const every = this.watching ? FRIENDS.readOpenMs : FRIENDS.readEveryMs;
    const wait = Math.max(0, this.readAt + every - performance.now());
    this.timer = setTimeout(() => {
      this.read().catch(() => {
        if (this.missed) this.soon();
      });
    }, wait);
  }

  /** Reads the requests that wait for the player. */
  async read(): Promise<void> {
    clearTimeout(this.timer);
    this.timer = undefined;
    if (!this.social.client || this.guest) return;
    this.readAt = performance.now();
    const read = ++this.reads;
    let list: Awaited<ReturnType<typeof this.social.client.friends.list>>;
    try {
      list = await this.asking(this.social.client.friends.list(ASKED_ME));
    } catch (err) {
      // The hub tells of news once, so a read that failed is made up for.
      this.missed = !sessionIsOver(err) && this.bridge.sessionState().status === 'live';
      if (this.missed && !this.watching) this.soon();
      throw err;
    }
    this.missed = false;
    if (read <= this.stale) return this.soon();
    if (read < this.reads) return; // a newer one is on its way
    this.take(
      list
        .filter((one) => one.state === ASKED_ME)
        .map((one) => ({ userId: one.userId, name: one.username })),
    );
  }

  /** The player's yes or no to somebody who has asked. */
  async answer(userId: string, yes: boolean): Promise<Answered> {
    const { friends } = this.social.client!;
    let done: Answered = 'declined';
    if (yes) done = (await this.asking(friends.add({ userId }))).state === 0 ? 'friends' : 'gone';
    else await this.asking(friends.remove(userId));
    this.answered(userId);
    return done;
  }

  /** Asks somebody. `waits` says nothing about whether it reached them. */
  async add(userId: string): Promise<'friends' | 'waits'> {
    const { state } = await this.asking(this.social.client!.friends.add({ userId }));
    if (state === 0) this.answered(userId);
    return state === 0 ? 'friends' : 'waits';
  }

  /** The names on the game's own list, as the character was last saved. */
  async oldNames(): Promise<OldNames> {
    const answer = await this.move({});
    const names = rows(answer.names).map((row): OldName => {
      const state = (['ask', 'waits', 'friends'] as const).find((one) => one === row.state);
      return { userId: row.userId, name: String(row.name), state: state ?? 'no', ...when(row) };
    });
    return { names, left: left(answer) };
  }

  /** Sends a request to each of these old names, `FRIENDS.perCall` at most. */
  async ask(userIds: string[]): Promise<{ asked: Asked[]; left: number }> {
    const answer = await this.move({ ask: userIds });
    const asked = rows(answer.asked).map((row): Asked => {
      const { userId, state, error } = row;
      if (state === 'waits' || state === 'friends') return { userId, state };
      return { userId, error: typeof error === 'string' ? error : 'rpc_failed', ...when(row) };
    });
    for (const one of asked) if (one.state === 'friends') this.answered(one.userId);
    return { asked, left: left(answer) };
  }

  /** The world is gone, and with it everything that shows this. */
  stop(): void {
    this.stopped = true;
    this.watch(false);
  }

  private async move(body: { ask?: string[] }): Promise<Json> {
    try {
      const answer = await this.bridge.sdk.rpc!<Json | null>(MOVE, body);
      this.found(true);
      return answer ?? {};
    } catch (err) {
      const { status, message } = err as { status?: unknown; message?: unknown };
      if (status === 404 || /^RPC function not found/.test(String(message))) this.unknown = true;
      if (errorCode(err) === 'sign_in_required') this.refusedGuest = true;
      if (this.unknown || errorCode(err) === 'unsupported') this.found(false);
      else if (this.refusedGuest) this.found(true);
      throw err;
    }
  }

  /** The hub's switch can go off while the page is open: then the game is as it was without it. */
  private async asking<T>(call: Promise<T>): Promise<T> {
    try {
      return await call;
    } catch (err) {
      if (errorCode(err) === 'unsupported') {
        this.lookedAt = performance.now();
        this.found(false);
      }
      throw err;
    }
  }

  private found(on: boolean): void {
    if (on === this.on || this.stopped) return;
    this.on = on;
    if (on && !this.listening) {
      this.listening = true;
      this.social.client?.onFriends(() => this.soon());
    }
    this.soon();
    this.tell();
  }

  private answered(userId: string): void {
    this.stale = this.reads;
    if (this.requests.some((one) => one.userId === userId))
      this.take(this.requests.filter((one) => one.userId !== userId));
  }

  private take(requests: FriendRequest[]): void {
    const same = JSON.stringify(requests) === JSON.stringify(this.requests);
    this.requests = requests;
    if (!same) this.tell();
  }

  private tell(): void {
    for (const listener of this.listeners) listener();
  }
}

function rows(list: unknown): (Json & { userId: string })[] {
  if (!Array.isArray(list)) return [];
  return list.filter((row: Json | null) => typeof row?.userId === 'string' && row.userId !== '');
}

function when({ retryAt }: Json): { retryAt?: number } {
  return typeof retryAt === 'number' ? { retryAt } : {};
}

function left(answer: Json): number {
  return typeof answer.left === 'number' ? Math.max(0, answer.left) : 0;
}

const TEXTS: Readonly<Record<string, string>> = {
  not_found: 'They play without an account, or are gone.',
  muted: 'You cannot send friend requests right now.',
  blocked_by_you: 'You have blocked them. Unblock them in the plaza first.',
  friends_full: 'Your friends list in the hub is full. Remove someone in the plaza first.',
  requests_full: 'Too many of your requests are still waiting. Cancel one in the plaza first.',
  // A game may only decline: they have become friends elsewhere in between.
  wrong_scope: 'You are friends already. Friends can be removed in the plaza.',
};

/** Why the hub refused something about a friend, for the player. `now`: this page's clock. */
export function friendRefusal(err: unknown, now = Date.now()): string {
  const code = errorCode(err);
  return Object.hasOwn(TEXTS, code) ? TEXTS[code] : refusalText(err, now);
}
