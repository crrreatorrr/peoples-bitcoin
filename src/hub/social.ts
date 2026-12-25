/**
 * The hub's friends, blocks and reports, as far as this game uses them: friends in the plaza see
 * that the player is here, and a player can be blocked and reported. Nothing of it shows without
 * `supports('friends.v1')`.
 */
import {
  HubSdkError,
  socialFromSdk,
  type HubRealtime,
  type HubSocial as SocialClient,
  type ReportReason,
} from '@metaverse/hub-sdk';
import { sessionEndedText, sessionIsOver } from './account';
import { errorCode, type HubBridge } from './bridge';

export type { ReportReason };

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

export class HubSocial {
  /** The page's one client for friends, blocks and parties, or null without a hub session. */
  client: SocialClient | null = null;
  private realtime: HubRealtime | null = null;
  private listed = false;
  private beating = false;

  constructor(
    private readonly bridge: Pick<HubBridge, 'sdk' | 'sessionState'> &
      Partial<Pick<HubBridge, 'profile'>>,
  ) {}

  /**
   * Keeps up with the hub session: the heartbeat runs while it is live, and ends with it. Call it
   * once, when `init` has answered. The world's socket then brings the hub's news at once.
   */
  follow(realtime: HubRealtime | null = null): void {
    this.realtime = realtime;
    this.bridge.sdk.onSessionState?.(() => this.update());
    this.update();
  }

  /** The hub has led the player here with a party: it has friends, whatever its list said. */
  found(): void {
    this.listed = true;
    this.update();
  }

  /**
   * Whether this hub has friends and blocks. It stays so for as long as the page is open: the world
   * goes by the hub too, so what a block does there does not change when this session ends.
   */
  get on(): boolean {
    return this.client !== null && this.listed;
  }

  async block(userId: string): Promise<void> {
    if (!this.client || !this.listed)
      throw new HubSdkError('unsupported', 'This hub has no friends');
    await this.client.friends.block(userId);
  }

  async report(input: Report): Promise<void> {
    if (!this.client || !this.listed)
      throw new HubSdkError('unsupported', 'This hub has no friends');
    await this.client.report(input);
  }

  private update(): void {
    const { sdk, profile } = this.bridge;
    const live = this.bridge.sessionState().status === 'live';
    if (live) {
      this.client ??= socialFromSdk(sdk, { realtime: this.realtime });
      this.listed ||= sdk.supports?.('friends.v1') === true;
    }
    // Nobody can be a friend of a guest.
    const beat = live && this.on && !profile?.account?.guest;
    if (!this.client || beat === this.beating) return;
    this.beating = beat;
    if (beat) this.client.start();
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

/** How long, in words: '40 seconds', '5 hours'. */
export function waitText(ms: number): string {
  const seconds = Math.max(1, Math.ceil(ms / 1000));
  if (seconds < 90) return seconds === 1 ? '1 second' : `${seconds} seconds`;
  const minutes = Math.ceil(seconds / 60);
  return minutes < 90 ? `${minutes} minutes` : `${Math.ceil(minutes / 60)} hours`;
}
