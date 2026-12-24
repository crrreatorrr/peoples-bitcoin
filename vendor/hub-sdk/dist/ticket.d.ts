import { type GameId } from './types';
/**
 * Dev-only HMAC key. M0 tickets are shaped like the real fragment (`#t=`)
 * but are not a credential. M1 replaces this with `portal.enter`.
 */
export declare const MOCK_TICKET_KEY = "metaverse-hub-m0-mock-ticket-key";
declare const ISSUER = "hub-mock";
export interface TicketClaims {
    jti: string;
    game: GameId;
    ranked: boolean;
    /** Unix seconds. */
    exp: number;
    iat: number;
    iss: typeof ISSUER;
    playerId: string;
}
export interface MintTicketOptions {
    game: GameId;
    playerId: string;
    ranked?: boolean;
    ttlSeconds?: number;
    now?: number;
    jti?: string;
}
export declare function bytesToBase64Url(bytes: Uint8Array): string;
export declare function base64UrlToBytes(value: string): Uint8Array;
export declare function mintMockTicket(options: MintTicketOptions): Promise<string>;
export declare function verifyMockTicket(token: string): Promise<TicketClaims | null>;
/** One `key=value` part of a fragment, or null. */
export declare function readHashParam(hash: string, key: string): string | null;
/**
 * The fragment without those keys. Everything else stays as it was written, `#level-3` included.
 * `readHashParam` finds none of them in the result: names are compared as it reads them (`%74` is `t`,
 * and a `?` before the first one does not count), or a ticket could be read and never removed.
 */
export declare function dropHashParams(hash: string, keys: readonly string[]): string;
export declare function readTicketParam(hash: string): string | null;
/** Puts `ticket` back into a fragment, next to whatever else it holds. */
export declare function withTicketParam(hash: string, ticket: string): string;
export declare function stripTicketParam(hash: string): string;
export {};
