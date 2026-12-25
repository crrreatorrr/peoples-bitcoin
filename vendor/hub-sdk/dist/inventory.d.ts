import type { GameId, HubSdk, InitResult } from './types';
export type ItemType = 'relic' | 'pet' | 'wearable' | 'trophy' | 'title' | 'effect';
/** Where an item can be used: the plaza (`hub`) or one game. */
export type ItemTarget = 'hub' | GameId;
export interface ItemUse {
    /** The slot it fills at this target, or null when it is not worn (a key, for example). */
    slot: string | null;
    /** `perk` changes play, so it applies only in solo or private play that posts no score. */
    kind: 'look' | 'perk' | 'key';
    text: string;
}
/** One row of the hub's item catalog. */
export interface ItemDef {
    id: string;
    name: string;
    type: ItemType;
    /** A game id, or `hub`. */
    sourceGame: string;
    howTo: string;
    art: {
        icon?: string;
        model?: string;
    };
    uses: Partial<Record<ItemTarget, ItemUse>>;
    maxQty: number;
    accountBound: boolean;
    /** 18+: the panel hides it until the account has said yes. */
    mature: boolean;
    /** Guests cannot win it: the hub's server gives it, to signed-in players only. */
    signedInOnly: boolean;
    status: 'live' | 'unreleased' | 'retired';
    sort: number;
}
export interface OwnedItem {
    id: string;
    qty: number;
    /** Epoch ms, or null for an item that has no date (a starter). */
    acquiredAt: number | null;
    from: 'relic' | 'derived' | 'starter' | 'event' | 'store' | 'migration' | 'meta';
}
/** What is worn at one target. A null slot is empty on purpose. */
export interface WornRow {
    target: ItemTarget;
    slots: Record<string, string | null>;
    seq: number;
    updatedAt: number;
}
/** What an account wears, as this session may read it. */
export interface Worn {
    hub: WornRow;
    /** This session's game. Null in the plaza. */
    game: WornRow | null;
    /** Plaza sessions only: one row for each game the account changed something in, for the items panel. */
    games?: WornRow[];
}
/** Slot to item id: what others see. */
export type Look = Record<string, string>;
export interface Inventory {
    catalogVersion: string;
    /** Every item there is, 18+ ones too: outside the 18+ game, draw those only with `matureOk`. */
    defs: ReadonlyMap<string, ItemDef>;
    /** Target to its name as players read it, `hub` included. The SDK itself holds no game's name. */
    targetNames: Readonly<Record<string, string>>;
    /** The account's own answer about 18+ things. `items` and `worn` were filtered with it, except in the 18+ game, which hides nothing. */
    matureOk: boolean;
    items: OwnedItem[];
    worn: Worn;
    /** What this session's target shows, after the hub has applied the account-wide looks. */
    shown: Look;
}
export interface EquipInput {
    target: ItemTarget;
    slot: string;
    /** Null empties the slot. */
    itemId: string | null;
}
export interface EquipResponse {
    ok: boolean;
    v: 1;
    target: ItemTarget;
    /** Always the stored row, also when `ok` is false. */
    slots: Record<string, string | null>;
    seq: number;
    updatedAt: number;
    /** `no_session` is the SDK's own answer standalone; the rest are the server's. */
    reason?: 'not_owned' | 'bad_slot' | 'stale_seq' | 'no_session';
}
/** Goals a game reports from the browser. Each one grants a single account-bound item, once. */
export type GoalEvent = 'hpos10i.emeralds_complete' | 'nobu.kennel_complete' | 'sproto.gauntlet_complete' | 'openworld.boss_defeated' | 'arcade.campaign_complete';
/** What each goal sends, and the item it gives. A game names the goal and cannot get the data wrong. */
export declare const GOALS: Readonly<Record<GoalEvent, {
    data: Readonly<Record<string, unknown>>;
    itemId: string;
}>>;
/**
 * Tells the hub that the player reached `goal`, and resolves with the item ids this call granted.
 * `facts` is what else the game knows about it. With `godMode` in it, nothing is sent: that run does not
 * count, and a later one without it still can. No rule reads the rest today; a stricter one could.
 * Never throws. Call it when the goal is reached, and after `init` when the save shows it was reached
 * before: it sends nothing when `init.items` has the item, without a session, or a second time in one
 * page load. Only a send that got no answer may go out again.
 */
export declare function reportGoal(sdk: Pick<HubSdk, 'reportEvent'>, init: Pick<InitResult, 'playerId' | 'items'>, goal: GoalEvent, facts?: Readonly<Record<string, unknown>>): Promise<string[]>;
/**
 * How `target` uses this item now, or null: it has no use there, or it is a perk and the player is in
 * `competitive` play (ranked, PvP, a time trial, or any run that posts a score).
 */
export declare function usableHere(def: ItemDef | undefined, target: ItemTarget, competitive: boolean): ItemUse | null;
export interface EarnedItem {
    def: ItemDef;
    /** The line to show, from `earnedText`. */
    text: string;
}
/** "You earned Racing Stripes. Use it in …", with every place where the item can be used. */
export declare function earnedText(def: ItemDef, targetNames: Readonly<Record<string, string>>): string;
/** The line for a reward that `rewardWaits(error)` says is kept. `name` is what the player earned, such as "Marina Anchor". */
export declare function waitingText(name: string, error: unknown): string;
/** The words for an item in a game's own menu, and for a list that is not there yet. `failed`: only when there is no last copy to show. */
export declare const ITEM_TEXT: Readonly<{
    worn: "Worn";
    owned: "Owned";
    locked: "Locked";
    loading: "Loading your items…";
    failed: "Your items could not be loaded.";
}>;
/**
 * The line for what `equipItem` answered or rejected with, or an empty text when the change is saved. Anything it does
 * not know, a lost connection above all, reads as "no answer": the hub may have saved the change.
 */
export declare function equipText(result: unknown): string;
/**
 * Calls `show` once for each item the player has just earned in this game. The game draws the message.
 *
 * - After a finished match, call it without `granted`: the hub's server grants the item, which can be after the
 *   page has the result. It asks the hub 2 and 6 seconds later. It does nothing for guests: they win nothing in a match.
 * - After `reportGoal`, pass what that resolved with. It asks at once, for these items only. This works also when
 *   `init` could not read the profile.
 * - After `init`, pass `init.newItems ?? []`: what a waiting reward has just brought. The call after a match leaves those out.
 *
 * What comes with a Relic is not announced, only the Relic. It does nothing offline, without a session, or on a hub without `items.v1`, and never rejects because of the hub.
 */
export declare function announceEarned(sdk: Pick<HubSdk, 'supports' | 'getInventory' | 'onSessionState' | 'getSession'>, init: Pick<InitResult, 'playerId' | 'items' | 'newItems' | 'relics' | 'otherRelics' | 'account'>, show: (item: EarnedItem) => void, granted?: readonly string[]): Promise<void>;
/** Slot to item id. Anything else on the wire is dropped. */
export declare function readLook(value: unknown): Look;
/** What `getInventory` answers without a hub session. */
export declare function noSessionInventory(): Inventory;
/** What `equipItem` answers without a hub session. */
export declare function noSessionEquip(input: EquipInput): EquipResponse;
export interface InventoryClient {
    /** What is worn is never older than the last change that the hub has confirmed. Waits up to five seconds for the changes under way. */
    get(): Promise<Inventory>;
    equip(input: EquipInput): Promise<EquipResponse>;
    /** Another account may sign in: drop what is known about this one. The catalog is the same for all. */
    forget(): void;
}
export interface InventoryClientOptions {
    /** Sends one RPC for whoever is signed in at that moment. */
    call<T>(id: string, body: object): Promise<T>;
    now(): number;
    /** The session `call` would use now, null for none. Left out: `forget` alone says when another player is here. */
    session?(): string | null;
}
/** For the SDK itself, not part of `InventoryClient`. */
interface HiddenItems {
    /** Is it an 18+ item, which the hub hides from a player who has not said yes? Also true when its catalog row is not here. */
    mayHide(itemId: string): boolean;
}
/** `inventory.get` and `loadout.equip`. Keeps the catalog, so it is sent once per version. */
export declare function createInventoryClient(options: InventoryClientOptions): InventoryClient & HiddenItems;
export {};
