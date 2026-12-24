import { type HubSdkEnv } from './env';
import { type NakamaClient } from './nakama';
import { type EarnResult, type HubSdk } from './types';
/**
 * IndexedDB database of SDK 0.12.0 and older for earn, event, and exchange writes that have not
 * been acked. Its rows are keyed by idempotency key alone, so two players or two games on one
 * origin could share a row (HUB-003). From 0.13.0 the SDK only drains it: each row moves to
 * `HUB_OUTBOX_DB_SCOPED` under its owner and is deleted here. Games still on an older SDK keep
 * using it, which is why its name, version and key path stay as they were.
 */
export declare const HUB_OUTBOX_DB = "hub-outbox";
/** 0.13.0: unacked writes, one row per (player, game, idempotency key). */
export declare const HUB_OUTBOX_DB_SCOPED = "hub-outbox-scoped";
/** `earnTickets` answer when there is no live session: nothing was sent (0.12.0). */
export declare const NO_SESSION_EARN: Readonly<EarnResult>;
/** Test hook: close and forget the shared handles (fake-indexeddb resets between cases). */
export declare function resetOutboxHandle(): void;
/**
 * For an error of `reportEvent` or `earnTickets` (0.17.0): true when the SDK keeps the reward on this device and sends
 * it later by itself. A lost connection is a plain `TypeError` without a code, and still true. For an exchange or a
 * purchase, false means that nothing was taken and nothing will be; true, that it is not decided.
 */
export declare function rewardWaits(error: unknown): boolean;
/**
 * Hub SDK backed by Nakama. A `#t=` ticket is exchanged with `authenticateCustom`
 * (`t:` + ticket, create=false) and the server key only. Without a ticket or a
 * cached session every call no-ops so the game still runs standalone.
 */
export declare function createLiveHubSdk(env: HubSdkEnv, client: NakamaClient): HubSdk;
