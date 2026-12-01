import { type HubSdkEnv } from './env';
import { type NakamaClient } from './nakama';
import { type EarnResult, type HubSdk } from './types';
/** IndexedDB database for earn, event, and exchange writes that have not been acked. */
export declare const HUB_OUTBOX_DB = "hub-outbox";
/** `earnTickets` answer when there is no live session: nothing was sent (0.12.0). */
export declare const NO_SESSION_EARN: Readonly<EarnResult>;
/** Test hook: close and forget the shared handle (fake-indexeddb resets between cases). */
export declare function resetOutboxHandle(): void;
/**
 * Hub SDK backed by Nakama. A `#t=` ticket is exchanged with `authenticateCustom`
 * (`t:` + ticket, create=false) and the server key only. Without a ticket or a
 * cached session every call no-ops so the game still runs standalone.
 */
export declare function createLiveHubSdk(env: HubSdkEnv, client: NakamaClient): HubSdk;
