/**
 * The hub's friends, blocks and reports, as far as this game uses them (hub SDK 0.17.0): friends
 * in the plaza see that the player is here, and a player can be blocked and reported. The vendored
 * 0.16.1 has none of it, so everything is read by name and checked, and nothing of it shows
 * without `supports('friends.v1')`. Once 0.17.0 is vendored, the SDK's own types replace these.
 *
 * Read the module as `sdk.name` only: passing the namespace around would keep all of it in the build.
 */
import * as sdk from '@metaverse/hub-sdk';
import { HubSdkError, type HubSdk } from '@metaverse/hub-sdk';
import { sessionEndedText, sessionIsOver } from './account';
import { errorCode, type HubBridge } from './bridge';

export type ReportReason =
  'harassment' | 'hate' | 'sexual' | 'spam' | 'cheating' | 'name' | 'other';

/** The hub's reasons, in the plaza's words and order (its apps/hub/src/social/texts.ts). */
export const REPORT_REASONS: readonly (readonly [reason: ReportReason, label: string])[] = [
  ['harassment', 'Mean to me or others'],
  ['hate', 'Hate'],
  ['sexual', 'Sexual'],
  ['spam', 'Spam'],
  ['cheating', 'Cheating'],
  ['name', 'Bad name'],
  ['other', 'Something else'],
];

export interface Report {
  /** The hub account. */
  userId: string;
  reason: ReportReason;
  /** The chat line, as it was written. */
  text?: string;
  /** Where it was read. The hub puts the game's name in front of it. */
  channelId: string;
}

/** What this game uses of the SDK's `HubSocial`. */
interface SocialClient {
  /** The heartbeat: friends in the plaza see this game. */
  start(): void;
  stop(): void;
  report(input: Report): Promise<void>;
  readonly friends: { block(userId: string): Promise<unknown> };
}

interface SdkModule {
  socialFromSdk?(sdk: HubSdk): SocialClient | null;
}

type Bridge = Pick<HubBridge, 'sessionState'> & {
  sdk: HubSdk & {
    supports?(feature: string): boolean;
    onSessionState?(listener: () => void): () => void;
  };
};

export class HubSocial {
  private client: SocialClient | null = null;
  private beating = false;

  constructor(private readonly bridge: Bridge) {}

  /**
   * Keeps up with the hub session: the heartbeat runs while it is live, and ends with it. Call it
   * once, before `init`.
   */
  follow(): void {
    this.bridge.sdk.onSessionState?.(() => this.update());
    this.update();
  }

  /**
   * Whether this hub has friends and blocks. It stays so for as long as the page is open: the world
   * goes by the hub too, so what a block does there does not change when this session ends.
   */
  get on(): boolean {
    return this.client !== null;
  }

  async block(userId: string): Promise<void> {
    if (!this.client) throw new HubSdkError('unsupported', 'This hub has no friends');
    await this.client.friends.block(userId);
  }

  async report(input: Report): Promise<void> {
    if (!this.client) throw new HubSdkError('unsupported', 'This hub has no friends');
    await this.client.report(input);
  }

  private update(): void {
    const live = this.bridge.sessionState().status === 'live';
    if (live && !this.client && this.bridge.sdk.supports?.('friends.v1') === true)
      this.client = (sdk as unknown as SdkModule).socialFromSdk?.(this.bridge.sdk) ?? null;
    if (!this.client || live === this.beating) return;
    this.beating = live;
    if (live) this.client.start();
    else this.client.stop();
  }
}

/** The account behind an id of the world (`p:<account>`) or of a private message (the account). */
export function accountOf(id: unknown): string | null {
  if (typeof id !== 'string') return null;
  return id.replace(/^p:/, '') || null;
}

const TEXTS: Readonly<Record<string, string>> = {
  unsupported: 'This is switched off right now.',
  wrong_scope: 'Reload the page and try again.',
  sign_in_required: 'Create an account to do that.',
  not_found: 'That player is not there any more.',
  self: 'That is you.',
  blocks_full: 'Your block list is full. Unblock someone in the plaza first.',
  bad_target: 'You cannot report this player.',
};
const FALLBACK = 'That did not work. Try again in a moment.';

/**
 * No answer came, or one that says nothing about the request: it may have been carried out all the
 * same, so nobody may say that it was not.
 */
export function unanswered(err: unknown): boolean {
  const code = errorCode(err);
  const status = (err as { status?: unknown } | null)?.status;
  return (
    code === 'offline' ||
    code === 'timeout' ||
    code === 'rpc_failed' ||
    (typeof status === 'number' && status >= 500 && code !== 'maintenance')
  );
}

/** Why the hub refused, for the player. `now`: this page's clock. */
export function refusalText(err: unknown, now = Date.now()): string {
  const code = errorCode(err);
  // The world keeps the character, so its words are the ones for every end of a session.
  if (sessionIsOver(err) || code === 'unauthorized') return sessionEndedText('world');
  const retryAt = (err as { retryAt?: unknown } | null)?.retryAt;
  const wait = typeof retryAt === 'number' && retryAt > now ? `in ${waitText(retryAt - now)}` : '';
  if (code === 'rate_limited') return `Not so fast. Try again ${wait || 'in a moment'}.`;
  if (code === 'maintenance') return `The hub is being updated. Try again ${wait || 'soon'}.`;
  return Object.hasOwn(TEXTS, code) ? TEXTS[code] : FALLBACK;
}

function waitText(ms: number): string {
  const seconds = Math.max(1, Math.ceil(ms / 1000));
  if (seconds < 90) return seconds === 1 ? '1 second' : `${seconds} seconds`;
  const minutes = Math.ceil(seconds / 60);
  return minutes < 90 ? `${minutes} minutes` : `${Math.ceil(minutes / 60)} hours`;
}
