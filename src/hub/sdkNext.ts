/**
 * What hub SDK 0.17.0 adds and this game uses: signing in from the game, how a session ended, and
 * the message for an item the hub's server granted. The vendored 0.16.1 has none of it, so every
 * member is optional and callers check for it: without it there is no Sign in button, no item
 * message, and the words of before. Once 0.17.0 is vendored, the SDK's own types replace these.
 *
 * Read the module as `sdk.name` only: passing the namespace around would keep all of it in the build.
 */
import * as sdk from '@metaverse/hub-sdk';
import { HubSdkError } from '@metaverse/hub-sdk';
import type { HubSdk, InitResult } from '@metaverse/hub-sdk';

type GameId = Parameters<HubSdk['init']>[0];

/** Why a hub session ended. After `signed_out` alone the SDK drops the session. */
export type SessionEndReason = 'expired' | 'superseded' | 'closed' | 'signed_out';

export type SessionState =
  | { status: 'none' }
  | { status: 'live'; leaseUntil?: number }
  /** `atLoad`: it was over before `init` answered, so this page never had a session. */
  | { status: 'ended'; reason: SessionEndReason; savesContinue: boolean; atLoad?: true };

/** `loaded` came after the preview of 0.17.0. */
export type SessionEndedWords = Readonly<
  Record<'saved' | 'device', string> & Partial<Record<'loaded', string>>
>;

export type HubSdkNext = HubSdk & {
  signIn?(gameId: GameId): void;
  sessionState?(): SessionState;
  onSessionState?(listener: (state: SessionState) => void): () => void;
};

export type InitResultNext = InitResult & {
  /** Item ids the account owns. Empty: the hub could not read them (every account has some). */
  items?: string[];
  account?: { name: string | null; guest: boolean };
};

/** How this page load began. `signed_in`: back from `signIn()`, with the hub's ticket. */
export type VisitKind = 'none' | 'resume' | 'portal' | 'signed_in' | 'cancelled' | 'refused';

export interface EarnedItem {
  def: { id: string; name: string };
  text: string;
}

interface SdkModule {
  beginHubVisit?(gameId: GameId, env: object): { kind: VisitKind };
  SESSION_ENDED_TEXT?: SessionEndedWords;
  rewardWaits?(err: unknown): boolean;
  announceEarned?(
    sdk: HubSdk,
    init: InitResult,
    show: (item: EarnedItem) => void,
    granted?: string[],
  ): Promise<void>;
}

/**
 * Lets the SDK look at how this page load began. After a sign-in it puts the query and fragment
 * back that the player left, so call it before anything reads the address. `env`: tests only.
 */
export function beginVisit(gameId: GameId, hubUrl: string, env: object = {}): VisitKind {
  const begin = (sdk as unknown as SdkModule).beginHubVisit;
  return begin ? begin(gameId, { hubUrl, ...env }).kind : 'none';
}

/** Whether this SDK can take a player to the hub's sign-in and back. */
export function canSignIn(hub: HubSdkNext): boolean {
  return (
    typeof (sdk as unknown as SdkModule).beginHubVisit === 'function' &&
    typeof hub.signIn === 'function'
  );
}

/** The words every game shows when a session ends, or undefined with an SDK that has none. */
export function sessionEndedWords(): SessionEndedWords | undefined {
  return (sdk as unknown as SdkModule).SESSION_ENDED_TEXT;
}

/** Refusals after which 0.16.1 keeps an exchange, besides those with an HTTP status or `retryable`. */
const KEPT: ReadonlySet<string> = new Set([
  'rpc_failed',
  'session_closed',
  'session_superseded',
  'unauthorized',
  'not_game_session',
  'missing_ticket_key',
  'missing_recovery_pepper',
]);

/**
 * Whether an exchange that failed with `err` is still undecided: the SDK holds on to it and sends it
 * again by itself at the next visit. Then nobody may say that nothing was taken, nor start another
 * one under a new key. 0.17.0 says so in `details.queued`; for 0.16.1 this is the rule of its outbox.
 */
export function exchangeWaits(err: unknown): boolean {
  if (!(err instanceof HubSdkError) || err.code === 'offline') return true; // no answer at all
  const next = (sdk as unknown as SdkModule).rewardWaits;
  if (next) return next(err);
  if (typeof err.details?.queued === 'boolean') return err.details.queued;
  return err.status !== undefined || err.retryable || KEPT.has(err.code);
}

/** Whether this SDK and this hub can say which items the account owns. */
export function canAnnounceItems(hub: HubSdk): boolean {
  return (
    typeof (sdk as unknown as SdkModule).announceEarned === 'function' &&
    typeof (hub as { getInventory?: unknown }).getInventory === 'function'
  );
}

/**
 * Asks the hub now and 4 seconds later whether the account owns `ids`, and calls `show` once for
 * each that it does and that `init.items` does not list. It never rejects.
 */
export async function announceItems(
  hub: HubSdk,
  init: InitResult,
  ids: string[],
  show: (item: EarnedItem) => void,
): Promise<void> {
  await (sdk as unknown as SdkModule).announceEarned?.(hub, init, show, ids);
}
