import type { GameId } from './types';
/**
 * Reasons `tickets.earn` accepts and the most one earn may pay: the hub's `game.event_rule` rows with
 * a `max_amount` (server/modules/src/schema.ts 0007 and 0031, games/sproto_arcade.ts). 0 means the
 * reason exists but pays nothing: those wins are paid by story bosses or by the server.
 *
 * SERVER_ONLY_GAME has no row, and none may be added: its Tickets come only from the hub's own server.
 */
export declare const MOCK_EARN_RULES: Partial<Record<GameId, Readonly<Record<string, number>>>>;
/** The game whose Tickets and events a browser can never make: the hub refuses all four calls. */
export declare const SERVER_ONLY_GAME: GameId;
/** Most Tickets one session can credit. */
export declare const MOCK_SESSION_CAP = 200;
