/**
 * The hub account in this game: whether to offer signing in, and what to say when a session ends
 * or when a player signs in for the first time. No save moves here: the world server keeps the
 * online character, and the offline game stays in this browser (./saveOwner.ts).
 */
import { errorCode, HUB_GAME_ID, type HubBridge } from './bridge';
import { ownedKey } from './saveOwner';
import { canSignIn, sessionEndedWords, type SessionState, type VisitKind } from './sdkNext';

/** The device's own offline save (src/persist.ts). */
const DEVICE_SAVE_KEY = 'peoples-bitcoin.save';
/** Set per account once it has played in this browser: from then on `OFFLINE_STAYS` is no news. */
const SEEN_KEY = 'peoples-bitcoin.accountSeen';

export const OFFLINE_STAYS =
  'Your offline game stays on this device. Your online character starts fresh.';

/** Before hub-sdk 0.17.0 the only way back in is the hub itself. */
const ENDED_WITHOUT_SIGN_IN = 'Your hub session has ended. Return to the hub and enter again.';

/** The refusals that mean the hub session is over. They can come before `onSessionState` says so. */
const OVER = /not_game_session|no_session|session_closed|session_superseded|session_expired/;

export function sessionIsOver(err: unknown): boolean {
  if (!(err instanceof Error)) return false;
  return OVER.test(`${errorCode(err)} ${err.message}`) || sessionIsOver(err.cause);
}

/**
 * What to say when the hub session has ended, chosen here for every screen.
 *
 * - `world`: an online character. The world server keeps it (unpaid Tickets included) however the
 *   session ended, so its progress is always saved.
 * - `practice`: offline play, kept in this browser. After a hub sign-out it waits here for the
 *   account to come back.
 */
export function sessionEndedText(playing: 'world' | 'practice', state?: SessionState): string {
  const words = sessionEndedWords();
  if (!words) return ENDED_WITHOUT_SIGN_IN;
  const kept = playing === 'world' || state?.status !== 'ended' || state.savesContinue;
  return kept ? words.saved : words.device;
}

type Store = Pick<Storage, 'getItem' | 'setItem'>;

export class HubAccount {
  constructor(private readonly bridge: HubBridge) {}

  /**
   * The button's words, or null when there is nothing to offer (signed in, or an older SDK).
   * `over`: the world said that the session has ended, which the SDK may not know yet.
   */
  label(over = false): 'Sign in' | 'Create account' | null {
    if (!canSignIn(this.bridge.sdk)) return null;
    if (over || this.bridge.mode !== 'hub' || this.bridge.sessionState().status !== 'live')
      return 'Sign in';
    return this.bridge.profile?.account?.guest ? 'Create account' : null;
  }

  /** Runs whenever `label` may have changed: a session began or ended, or a slow `init` answered. */
  onChange(listener: () => void): void {
    this.bridge.sdk.onSessionState?.(listener);
    void this.bridge.settled().then(listener);
  }

  /** Leaves for the hub's sign-in, which comes back to this address. Save or leave the world first. */
  signIn(): void {
    this.bridge.sdk.signIn?.(HUB_GAME_ID);
  }

  /** Calls back once when the session ends while this page is open. */
  onEnded(listener: (state: SessionState) => void): void {
    let told = this.bridge.sessionState().status === 'ended';
    this.bridge.sdk.onSessionState?.((state) => {
      if (state.status === 'ended' && !told) listener(state);
      told = state.status === 'ended';
    });
  }

  /**
   * What the main menu says first, once `init` has answered: that the session had already ended,
   * or, once per account, that the offline game found in this browser does not come along.
   */
  greeting(visit: VisitKind, store: Store | null): string | undefined {
    if (this.bridge.sessionState().status === 'ended') return sessionEndedText('world');
    const playerId = this.bridge.accountId();
    if (!playerId || !store) return undefined;
    const keyOf = (base: string) => ownedKey(base, { kind: 'account', playerId })!;
    const known =
      read(store, keyOf(SEEN_KEY)) !== null || read(store, keyOf(DEVICE_SAVE_KEY)) !== null;
    if (known) return undefined;
    try {
      store.setItem(keyOf(SEEN_KEY), '1');
    } catch {
      // Storage is full: the next sign-in says it again.
    }
    return visit === 'signed_in' && read(store, DEVICE_SAVE_KEY) !== null
      ? OFFLINE_STAYS
      : undefined;
  }
}

function read(store: Store, key: string): string | null {
  try {
    return store.getItem(key);
  } catch {
    return null; // Storage is blocked.
  }
}
