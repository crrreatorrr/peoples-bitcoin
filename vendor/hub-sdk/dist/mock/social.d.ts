import type { PartyArrival, PartyView } from '../social';
import { type GameId } from '../types';
import type { MockArea, MockHub, MockHubCore, MockPage } from './types';
/** Friends, blocks, presence, parties and travel. */
export declare const socialArea: MockArea;
export declare function makeFriends(hub: MockHubCore, a: string, b: string): void;
/** This area's keys of a sample's `given` (§11). `player` and `friend` are put in place before. */
export interface SocialGiven {
    others?: Record<string, {
        asked?: boolean;
        blocksYou?: boolean;
        blockedByYou?: boolean;
    }>;
    party?: {
        leader: string;
        members: string[];
        open?: PartyView['open'];
    };
}
export declare function seedSocial(hub: MockHub, given: SocialGiven): void;
export interface MockArrival {
    hub: MockHub;
    /** The first member's page, just opened: `createHubSdk(page.env)`, `init`, then `runPartyArrival`. */
    page: MockPage;
    /** The pages of the other members, each on a device of its own. */
    others: MockPage[];
    travelId: string;
}
/**
 * A party that has just travelled to `game`, for a game's own tests. The first page that asks opens the
 * room: the match the test registered under the server's name for it, or else a plain relay room.
 * `state` is what the first page is told: `wait` for the first 10 s, `solo` as if the game had no room
 * for parties, `ended` as if the room is over.
 */
export declare function mockArrival(options: {
    game: GameId;
    size: number;
    state?: PartyArrival['state'];
}): Promise<MockArrival>;
