import { type ItemDef, type OwnedItem } from '../inventory';
import { type HubGateView } from '../types';
import type { MockArea, MockCtx, MockEvent, MockItem, MockOwned, MockStoryBoss } from './types';
/** The hub's catalog with a test's own rows. A row the real hub could not have is a mistake in the test, so it throws. */
export declare function catalogOf(added?: readonly MockItem[]): ReadonlyMap<string, ItemDef>;
/** The bosses a test adds. One that could never pay, or gives an item that is not there, is a mistake in the test. */
export declare function bossesOf(added: readonly MockStoryBoss[] | undefined, catalog: ReadonlyMap<string, ItemDef>): readonly MockStoryBoss[];
/** The pets of `profile.get`. Never filtered: players own and see them today (items-rewards.md §2.5). */
export declare function pets(ctx: MockCtx): {
    owned: string[];
    active: string | null;
};
/** The plaza's pet picker, which the hub had before 0.17.0. */
export declare function setHubPet(ctx: MockCtx, body: Record<string, unknown>): object;
/** The Tickets of this win: 0 when the boss has paid today, null when it is no story boss. */
export declare function bossTickets(ctx: MockCtx, event: MockEvent): number | null;
export declare function bossPaid(ctx: MockCtx, event: MockEvent): void;
/** The catalog, what an account owns, goals and what is worn. */
export declare const itemsArea: MockArea;
/** Everything this account owns, each id once: Relics, what they stand for, starters and granted items. */
export declare function ownedItems(owned: MockOwned): OwnedItem[];
/** The hub's locked doors. For a guest every one stays locked. */
export declare function gates(owned: MockOwned, guest?: boolean): HubGateView[];
