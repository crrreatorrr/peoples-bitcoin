import { isMissing } from './realtime/friends';
export { isMissing };
import type { Friend, FriendState, HubFriends, HubRealtime, Unsubscribe } from './realtime/types';
import type { GameId, HubSdk } from './types';
/** `presence` also takes `everyone`; invites and direct messages are for friends or nobody. */
export type Who = 'everyone' | 'friends' | 'nobody';
export interface SocialPrefs {
    /** Who sees where you are. Default `friends`. */
    presence: Who;
    /** Who may invite you to a party. Default `friends`. */
    invites: 'friends' | 'nobody';
    /** Who may message you directly. Default `friends`. No direct chat is open yet. */
    dms: 'friends' | 'nobody';
}
export interface Place {
    where: 'offline' | 'plaza' | 'game';
    /** Only when `where` is `game`, and not when that game is for 18+ and you have not said you are. */
    game?: GameId;
    /** True when you can join this person's party right now. */
    joinable: boolean;
}
export interface SocialFriend extends Friend {
    /** Friends only (state 0). */
    place?: Place;
}
export interface SocialFriends extends Omit<HubFriends, 'add'> {
    list(state?: FriendState): Promise<SocialFriend[]>;
    /** `state` 0: you are friends now. 1: the request waits. Missing from an older hub. */
    add(target: {
        userId?: string;
        username?: string;
    }): Promise<{
        state?: FriendState;
    }>;
    /** Plaza only. The friendship does not come back. */
    unblock(userId: string): Promise<void>;
}
/**
 * One member's seat on a trip.
 * `held`: reserved. `entered`: their game page has opened. `joined`: they are in the room.
 */
export type SeatState = 'held' | 'entered' | 'joined' | 'failed' | 'declined';
/** `private`: a room for the party. `world`: one shared world with places for all. `none`: everyone plays alone. */
export type RoomKind = 'private' | 'world' | 'none';
export interface PartyMember {
    userId: string;
    name: string;
    leader: boolean;
    /** `away` after 150 s without a sign of life. The place in the party stays. */
    state: 'here' | 'away';
    where: Place['where'];
    /** As in `Place`. */
    game?: GameId;
}
export interface TravelView {
    travelId: string;
    game: GameId;
    room: RoomKind;
    /** Epoch ms. After this, a seat that never entered is closed. */
    enterBy: number;
    seats: {
        userId: string;
        state: SeatState;
        code?: string;
    }[];
}
export interface PartyView {
    partyId: string;
    /** Goes up on every change. Ignore a view of the same party with a lower number. */
    rev: number;
    leaderId: string;
    /** `friends` lets the leader's friends join without an invite. Default `invite`. */
    open: 'invite' | 'friends';
    max: 6;
    members: PartyMember[];
    /** The open trip, or the last one while its room still runs and you have a seat in it: offer "Rejoin". */
    travel: TravelView | null;
    /** Plaza only: the leader's plaza instance, so the party can stand in the same one. */
    leaderShard?: string;
    /** Only you see this: why you were left out of the last trip. */
    blocked?: {
        game: GameId;
        code: string;
    };
}
export interface PartyInvite {
    inviteId: string;
    partyId: string;
    from: {
        userId: string;
        name: string;
    };
    size: number;
    expiresAt: number;
}
/**
 * What a game page finds when its player arrived with a party.
 * - `ready`: join `matchId`.
 * - `wait`: someone else is opening the room; ask again after `retryMs`.
 * - `solo`: this game has no shared room; just play.
 * - `ended`: the room is gone, or too few came (`code: 'party_too_small'`).
 */
export interface PartyArrival {
    travelId: string;
    game: GameId;
    room: RoomKind;
    state: 'ready' | 'wait' | 'solo' | 'ended';
    code?: string;
    matchId?: string;
    retryMs?: number;
    leaderId: string;
    seats: {
        userId: string;
        name: string;
    }[];
    options: Record<string, string | number>;
}
export interface HubParty {
    /** The last known view; null when not in a party. */
    readonly current: PartyView | null;
    get(): Promise<PartyView | null>;
    invites(): Promise<PartyInvite[]>;
    /** Plaza only, a friend, and only the leader. Makes a party first if you have none. */
    invite(userId: string): Promise<void>;
    /** Accepting leaves your current party. */
    respond(inviteId: string, accept: boolean): Promise<PartyView | null>;
    /** Plaza only: joins a friend's party that is open to friends. */
    join(friendId: string): Promise<PartyView>;
    leave(): Promise<void>;
    /** The next five: plaza only, leader only. */
    kick(userId: string): Promise<void>;
    lead(userId: string): Promise<void>;
    setOpen(open: PartyView['open']): Promise<void>;
    /** You always go. Without `members`, everyone who is not away goes with you. */
    travel(game: GameId, opts?: {
        members?: string[];
        options?: Record<string, string | number>;
    }): Promise<PartyView>;
    cancelTravel(): Promise<void>;
    /** Decline your own seat ("Stay here"). Works in the plaza and in a game. */
    stay(travelId: string): Promise<void>;
}
export type ReportReason = 'harassment' | 'hate' | 'sexual' | 'spam' | 'cheating' | 'name' | 'other';
export interface HubSocial {
    readonly friends: SocialFriends;
    readonly party: HubParty;
    prefs(): Promise<SocialPrefs>;
    /** Plaza only. */
    setPrefs(patch: Partial<SocialPrefs>): Promise<SocialPrefs>;
    /** Stores a report. Promise the player nothing more than "Report sent". */
    report(input: {
        userId: string;
        reason: ReportReason;
        text?: string;
        messageId?: string;
        channelId?: string;
    }): Promise<void>;
    /** Game pages, after `init()`. Null when this visit is not party travel, or the hub is older. */
    arrival(versions?: Record<string, string>): Promise<PartyArrival | null>;
    arrived(travelId: string, result: {
        ok: true;
    } | {
        ok: false;
        code: string;
    }): Promise<void>;
    /** Starts the heartbeat (every 45 s). It stops by itself when the session ends. Call it again when the shard changes. */
    start(opts?: {
        shard?: string;
    }): void;
    stop(): void;
    onParty(cb: (party: PartyView | null) => void): Unsubscribe;
    /** Once per invite. */
    onInvite(cb: (invite: PartyInvite) => void): Unsubscribe;
    /** An invite that this page knows is not open any more: answered in any tab, out of time, or the party is over. */
    onInviteGone(cb: (inviteId: string) => void): Unsubscribe;
    /** Friends, requests or blocks may have changed: read the list again if it is on screen. */
    onFriends(cb: () => void): Unsubscribe;
}
/** A clock and a timer. Only tests pass their own. */
export interface SocialTimers {
    now(): number;
    set(run: () => void, ms: number): unknown;
    clear(timer: unknown): void;
}
export interface SocialOptions {
    /** The caller's own RPC function: the hub's client, or `HubSdk.rpc`. Rejects with `HubSdkError`. */
    rpc<T>(id: string, body: object): Promise<T>;
    /** With a socket, changes arrive at once instead of at the next beat. */
    realtime?: HubRealtime | null;
    /** False when the hub lists no `friends.v1` / `party.v1`. Default: assume it does. */
    supports?(feature: SocialFeature): boolean | Promise<boolean>;
    timers?: SocialTimers;
}
export type SocialFeature = 'friends.v1' | 'party.v1';
/** What one game supplies to take part in party travel. */
export interface PartyGameAdapter {
    /** The versions the game's server room checks, for example Coop's `protocol` and `fingerprint`. */
    versions: Record<string, string>;
    /**
     * Join the match and show the game's own lobby. Throw `HubSdkError` with the server's reason. It is called
     * again after a lost connection, so connect anew each time. After 60 s the seat is given back, and the room does
     * not let a page in that comes later.
     */
    join(arrival: PartyArrival & {
        state: 'ready';
        matchId: string;
    }): Promise<void>;
}
export type PartyArrivalResult = {
    result: 'none' | 'solo' | 'joined';
} | {
    result: 'failed';
    code: string;
};
/** Friends and parties over any RPC function: the plaza's own client, or a game's `HubSdk.rpc`. */
export declare function createSocial(options: SocialOptions): HubSocial;
/** For game pages, after `init()`. Null without a hub session, or on an SDK from before 0.17.0. */
export declare function socialFromSdk(sdk: HubSdk, options?: Pick<SocialOptions, 'realtime' | 'timers'>): HubSocial | null;
/**
 * Brings a player who came with a party into its room. Call it after `init()`, at every page load.
 * Never throws, and always ends: `none` as soon as the hub says that there is no trip, or does not have parties.
 * It asks for a room for up to 30 s and tries to get into it for up to 60 s, also after a lost connection or while
 * the hub cannot answer. Without parties in the page's list it gives up within 6 s, with `none`, unless an answer
 * has shown that there is a trip. Unless the result is `joined`, show the game's normal menu: the session is
 * still open.
 */
export declare function runPartyArrival(social: HubSocial, adapter: PartyGameAdapter, timers?: SocialTimers): Promise<PartyArrivalResult>;
