import type { ResolvedEnv } from './env';
import { HubSdkError } from './errors';
import type { SessionEndReason } from './sessionState';
import type { HubSdk, InitResult } from './types';
/** What this layer needs from the live SDK. */
export interface LiveLink {
    resolved: ResolvedEnv;
    /** Is there a hub session? */
    active(): boolean;
    /** Did the login of this page's player end? The page then has a player, but no session to ask with. */
    lost(): boolean;
    /** Has a session ended here, also before this page loaded, and `exit()` has not taken the player back to the hub yet? */
    ended(): boolean;
    /** Is another player's session on its way, in an `init` that is not through? The page is still the player's before. */
    arriving(): boolean;
    /** The id of that session. It stays the same when the login is renewed. */
    sid(): string | null;
    /** Whose look that session shows: the player and the game. Null without a session. */
    wearer(): {
        playerId: string;
        game: string;
    } | null;
    /** Is this visit's origin proven (see `beginHubVisit`)? Import is not offered otherwise. */
    verified(): boolean;
    /** One RPC on the active session, with the token refresh. */
    call<T>(id: string, body: object): Promise<T>;
    /** The hub said this login is over: drop the session, so nothing more is saved to it. The game hears of it after that. */
    signedOut(): void;
    /** What a call for the player before rejects with while another one is arriving. */
    over(): HubSdkError;
}
type LiveMembers = Required<Pick<HubSdk, 'supports' | 'rpc' | 'sessionState' | 'onSessionState' | 'setMatureOk' | 'importStatus' | 'recordImport' | 'getInventory' | 'equipItem'>>;
export interface LiveFeatures {
    readonly members: LiveMembers;
    /** A new `init` starts: forget what the last one learned. Call the answer when that `init` is through, in every case. */
    begin(): () => void;
    /** Another session begins, perhaps another player's, with or without a new `init`: nothing that is known about the one before counts, and its inventory calls end with `no_session`. */
    forget(): void;
    /** Call it before a `profile.get` goes out, and give the answer to `read`. */
    asking(): number;
    /** Takes one `profile.get` answer. `since` says when it was asked for: a look that the hub has confirmed after that is newer. */
    read(profile: object, since: number): void;
    /** Adds the 0.17.0 fields to `init`'s answer. Nothing from an older server. */
    decorate(result: InitResult): InitResult;
    /** `init` has a session, whether or not its profile could be read. */
    opened(): void;
    /** The session is over for `reason`. */
    end(reason: SessionEndReason, savesContinue: boolean): void;
    /** This `init` has no session, and the ending from before it still counts. */
    stillEnded(): void;
    /** The session may be over: asks a hub that can say. No answer changes nothing. */
    look(): void;
    /** The hub refused an economy call because the session is over. Finds out why, where the hub can say. */
    closed(): Promise<void>;
    /**
     * The same for a waiting row that `init` sent. False when this hub cannot say why (older than 0.17.0,
     * or not reached yet): then nothing has changed, and the caller decides.
     */
    explain(): Promise<boolean>;
    /** Did the hub say this session can no longer earn? Its rows then wait for the next session. */
    isOver(): boolean;
    /** The page is leaving the hub session. */
    stop(): void;
}
export declare function createLiveFeatures(link: LiveLink): LiveFeatures;
export {};
