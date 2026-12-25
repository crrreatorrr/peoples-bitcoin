/**
 * The hub account in this game: whether to offer signing in, and what to say when a session ends
 * or when a player signs in for the first time. No save moves here: the world server keeps the
 * online character, and the offline game stays in this browser (./saveOwner.ts).
 */
import { SESSION_ENDED_TEXT, type HubSessionState, type HubVisitStart } from '@metaverse/hub-sdk';
import { errorCode, HUB_GAME_ID, type HubBridge } from './bridge';
import { ownedKey } from './saveOwner';

/** The device's own offline save (src/persist.ts). */
const DEVICE_SAVE_KEY = 'peoples-bitcoin.save';
/** Set per account once it has played in this browser: from then on `OFFLINE_STAYS` is no news. */
const SEEN_KEY = 'peoples-bitcoin.accountSeen';

/**
 * True for a new character and for one the account made on another computer: this page cannot tell
 * which it is.
 */
export const OFFLINE_STAYS =
  'Your offline game stays on this device. Your online character has its own progress.';

const UNSAVED_SIGN_IN = 'This game is not being saved. Sign in and lose it?';

/** The SDK's words all say where the progress is kept, which would be untrue here. */
const ENDED_UNSAVED =
  'Your hub session has ended. This game is not being saved. Sign in to earn rewards again.';

/** In the main menu no world has the character, and the account itself may be gone. */
const ENDED_IN_MENU = 'Your hub session has ended. Sign in again to play online.';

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
 *   session ended, so its progress is saved. With `cut` this page has no connection to that world:
 *   if the login is gone too, the account may have been deleted, and nobody can promise it.
 * - `menu`: the main menu and its list of worlds. The hub may have ended the login because the account
 *   was deleted, so a kept character is promised only when the SDK knows it.
 * - `practice`: offline play, kept in this browser. After a hub sign-out it waits here for the
 *   account to come back.
 * - `unsaved`: offline play that this browser does not keep (storage full or blocked, or a visit
 *   whose owner is not known).
 *
 * After a sign-out before this page loaded, what is played now belongs to no account.
 */
export function sessionEndedText(
  playing: 'world' | 'menu' | 'practice' | 'unsaved',
  state?: HubSessionState,
  cut = false,
): string {
  if (playing === 'unsaved') return ENDED_UNSAVED;
  if (playing === 'menu' && !(state?.status === 'ended' && (state.savesContinue || state.atLoad)))
    return ENDED_IN_MENU;
  if (state?.status !== 'ended' || state.savesContinue) return SESSION_ENDED_TEXT.saved;
  if (playing === 'world' && cut) return ENDED_UNSAVED;
  if (state.atLoad) return SESSION_ENDED_TEXT.loaded;
  return playing === 'world' ? SESSION_ENDED_TEXT.saved : SESSION_ENDED_TEXT.device;
}

type Store = Pick<Storage, 'getItem' | 'setItem'>;

/** The game under way, as far as leaving it matters. */
export interface Playing {
  /** Leaves the online world, which keeps the character. Null offline. */
  leaveWorld: (() => void) | null;
  /** Another tab plays and saves this offline game now, so nothing is lost here. */
  takenOver(): boolean;
  /** Saves the offline game; false when it could not. */
  save(): boolean;
  /** Runs `run`, but first asks `question` unless it is null. */
  ask(run: () => void, question: string | null): void;
}

export class HubAccount {
  /** Null in the main menu, where there is nothing to save or to leave. */
  playing: Playing | null = null;
  /** The world said that the session is over. */
  private over = false;
  /** This page has left for the sign-in. */
  private left = false;
  private readonly listeners = new Set<() => void>();
  /** What `onEnded` was given; each passes on one ending once. */
  private readonly tellers = new Set<(state: HubSessionState) => void>();

  constructor(private readonly bridge: HubBridge) {}

  /** The button's words, or null for a player who is signed in. */
  label(): 'Sign in' | 'Create account' | null {
    if (this.over || this.bridge.mode !== 'hub' || this.bridge.sessionState().status !== 'live')
      return 'Sign in';
    return this.bridge.profile?.account?.guest ? 'Create account' : null;
  }

  /**
   * The world, or the list of worlds, refused this player with `err`. When the reason is that the
   * session is over, the SDK may not know it yet, but the player is told to sign in.
   */
  refused(err: unknown): void {
    if (this.over || !(sessionIsOver(err) || errorCode(err) === 'unauthorized')) return;
    this.over = true;
    for (const listener of this.listeners) listener();
  }

  /**
   * As `refused`, for what the player does in a world: the end is told to `onEnded` now. The SDK asks
   * the hub first and says it a moment later, and then nobody is told again.
   */
  refusedInWorld(err: unknown): void {
    this.refused(err);
    if (!sessionIsOver(err)) return;
    for (const tell of this.tellers) tell(this.bridge.sessionState());
  }

  /** Runs whenever `label` may have changed: a session began or ended, or a slow `init` answered. */
  onChange(listener: () => void): void {
    this.listeners.add(listener);
    this.bridge.sdk.onSessionState?.(listener);
    void this.bridge.settled().then(listener);
  }

  /**
   * Leaves for the hub's sign-in, which comes back to this address. Every Sign in button calls this:
   * it leaves the world or saves the game first, and asks only when that game cannot be saved.
   */
  signIn(): void {
    const go = () => {
      this.left = true;
      this.bridge.sdk.signIn?.(HUB_GAME_ID);
    };
    const { playing } = this;
    if (!playing) return go();
    if (playing.leaveWorld) {
      playing.leaveWorld();
      return go();
    }
    const safe = playing.takenOver() || playing.save();
    playing.ask(go, safe ? null : UNSAVED_SIGN_IN);
  }

  /**
   * The browser's Back button can bring this page back as it was left, without loading it: from the
   * sign-in, or after somebody else has opened a game in this tab. Then it loads again, as the SDK
   * looks only then at how a visit began and who plays. A page that had no account and did not leave
   * for the sign-in goes on as it was. Call it before the main menu opens.
   */
  reloadOnReturn(win: Window): void {
    win.addEventListener('pageshow', (e) => {
      if (e.persisted && (this.left || this.bridge.accountId())) win.location.reload();
    });
  }

  /** Calls back once when the session ends while this page is open. */
  onEnded(listener: (state: HubSessionState) => void): void {
    let told = this.bridge.sessionState().status === 'ended';
    const tell = (state: HubSessionState) => {
      if (!told) listener(state);
      told = true;
    };
    this.tellers.add(tell);
    this.bridge.sdk.onSessionState?.((state) => {
      if (state.status === 'ended') tell(state);
      else told = false;
    });
  }

  /**
   * What the main menu says first, once `init` has answered: that the session had already ended,
   * or, once per account, that the offline game found in this browser does not come along.
   */
  greeting(visit: HubVisitStart['kind'], store: Store | null): string | undefined {
    const state = this.bridge.sessionState();
    if (state.status === 'ended') return sessionEndedText('menu', state);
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
