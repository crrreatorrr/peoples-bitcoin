import type { ItemDef, ItemTarget } from '../inventory';
import type { GameId, RelicId } from '../types';
export interface ItemRule {
    game: GameId;
    event: string;
    /** Every field here must be in the event's data, with this value. */
    match: Readonly<Record<string, unknown>>;
    itemId: string;
    /** The least trust the rule needs. */
    trust: 'reported' | 'verified';
    /** Items the account must own already. */
    requires?: readonly string[];
    /** The hub keeps the item back until a person has looked at it, so nobody owns it yet. */
    held?: true;
}
export declare const CATALOG_VERSION = "30d8905812bb3419";
/** What can be worn where. A game without a row has no slots. The plaza pet has its own RPC, `loadout.set_hub`. */
export declare const SLOTS: Readonly<Partial<Record<ItemTarget, readonly string[]>>>;
/** The places items can be used in, as players read them. */
export declare const TARGET_NAMES: Readonly<Record<string, string>>;
/** What every account has. */
export declare const STARTERS: readonly string[];
/** A Relic and the items that come with it. */
export declare const FROM_RELIC: Readonly<Partial<Record<RelicId, readonly string[]>>>;
export declare const CATALOG: readonly ItemDef[];
export declare const ITEM_RULES: ItemRule[];
