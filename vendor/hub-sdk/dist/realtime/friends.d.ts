import { HubSdkError } from '../errors';
import type { SocialFriends } from '../social';
/** One hub RPC, over HTTP or a socket. Rejects with `HubSdkError`. */
export type HubRpc = <T>(id: string, body: object) => Promise<T>;
/** What a page throws itself when the hub does not have friends and parties. */
export declare function missing(what: string): HubSdkError;
/**
 * As far as this page knows, this hub does not have friends and parties: it is older, or does not list them.
 * `arrival()` may still find parties later on the same page, and then the other calls go out too.
 * Any other `unsupported` comes from a hub whose switch is off at this moment. The next call may go through.
 */
export declare function isMissing(error: unknown): boolean;
/** The hub has no such function: it is older than this SDK. */
export declare function asUnsupported(error: unknown): unknown;
/** The friends RPCs of `friends.v1` (docs/contracts/social-travel.md §4.2). */
export declare function createFriends(rpc: HubRpc): SocialFriends;
