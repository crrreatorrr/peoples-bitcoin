import type { HubSdkEnv, ResolvedEnv } from './env';
import { type KeyValue } from './storage';
import { type GameId } from './types';
/** How this page load began. See `docs/contracts/sign-in-import.md`. */
export type HubVisitStart = 
/** Opened on its own: play without a hub session. */
{
    kind: 'none';
}
/** This tab already holds a hub session for this game. */
 | {
    kind: 'resume';
}
/** Came from the plaza. `verified` is false when the browser hid where the link came from. */
 | {
    kind: 'portal';
    verified: boolean;
}
/** Came back from `signIn()` with a session. The address the player left is restored. */
 | {
    kind: 'signed_in';
}
/** Came back from `signIn()` without signing in. The address the player left is restored. */
 | {
    kind: 'cancelled';
}
/** Another site sent this ticket. It was removed, and nothing redeems it. */
 | {
    kind: 'refused';
    reason: 'origin';
};
/** Everything has a browser default. Tests pass their own, and so does a page that changes its address before the SDK has loaded. */
export interface HubVisitEnv {
    /** The same value the game passes to `createHubSdk`. An absolute one names the hub's host. */
    hubUrl?: string;
    session?: KeyValue;
    now?: () => number;
    /** Defaults to `document.referrer`. */
    referrer?: string;
    /** How the browser loaded this page: `navigate`, `reload` or `back_forward`, and with which address. Defaults to what it says itself. */
    navigation?: {
        type: string;
        name: string;
    };
    /** Page address. Later calls with the same object return the first answer. */
    location?: {
        host: string;
        pathname: string;
        search: string;
        hash: string;
    };
    /** Replaces the address (path, query and fragment) without navigating. */
    replaceUrl?: (url: string) => void;
}
/** Options for `HubSdk.signIn`. */
export interface SignInOptions {
    /** Query and fragment to come back to. Default: this page's own. Reserved keys are removed. */
    search?: string;
    hash?: string;
}
/** Fragment keys the hub and the SDK own. A game never uses them for itself. */
export declare const RESERVED_HASH_KEYS: readonly ["t", "state", "signin", "from", "realm", "reset", "g"];
/** Where `signIn()` keeps the way back, in this tab's sessionStorage. */
export declare function signInKey(game: GameId): string;
/**
 * How did this page load begin (0.17.0)? Call it once at page start, before the game reads its own
 * address: after a sign-in it puts the query and fragment back that the player left. Synchronous, and
 * it never throws. Later calls return the first answer. `init` calls it when the game has not.
 */
export declare function beginHubVisit(gameId: GameId, env?: HubVisitEnv): HubVisitStart;
/** Did the hub itself send the ticket that opened this session? */
export declare function isVerifiedVisit(game: GameId, ticket: string | undefined, session: KeyValue): boolean;
/** The page `init` and `signIn` act on: the browser's own, or what the caller's `HubSdkEnv` stands in for. */
export declare function visitEnvOf(env: HubSdkEnv, resolved: ResolvedEnv): HubVisitEnv;
/** Leaves for the hub's sign-in. The way back is kept in this tab. */
export declare function goSignIn(game: GameId, options: SignInOptions, env: HubVisitEnv, assign: (url: string) => void): void;
