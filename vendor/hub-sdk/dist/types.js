import { BoardId as BOARDS, GAME_IDS, GAME_RELICS } from './registry.gen.js';
// The games, their Relics and their boards come from registry/games.json (docs/CONTRACTS.md).
export { GAME_IDS };
/** Earn-once relics. The primary key on the server is (user, relic). */
export const RELIC_IDS = [
    'hpos10i_core',
    'genesis_shard',
    'cones_tip',
    'tinubu_crown',
    'tidebreaker_belt',
    'breakwater_coin',
    'marina_anchor',
    'dragon_scale',
];
/**
 * The four Relics that make the Four Lights. The Tidebreaker Belt (Sproto Fighter), the Breakwater
 * Coin (Sproto Arcade), the Marina Anchor (Sproto Coop Battle) and the Dragon Scale (no game grants
 * it now; accounts that earned it keep it) are Relics too, but they do not count toward the Four
 * Lights, the Hall of Champions or the Four Lights pet.
 */
export const FOUR_LIGHTS_RELIC_IDS = ['hpos10i_core', 'genesis_shard', 'cones_tip', 'tinubu_crown'];
/** Each game's Relic. Partial: a game id with no entry cannot grant a Relic. */
export const RELIC_BY_GAME = GAME_RELICS;
/**
 * Nakama leaderboard ids. Sort direction matches the architecture:
 * times are ascending best, XP and meta are set, Sproto wins increment.
 */
export const BoardId = BOARDS;
export const BOARD_IDS = Object.values(BoardId);
/** 10 Tickets = 1 Verse. At most 50 Verse per game per day. */
export const TICKETS_PER_VERSE = 10;
export const VERSE_DAILY_CAP = 50;
/** Mock-only daily earn cap. The real per-event caps arrive with the Go module. */
export const MOCK_TICKET_EARN_CAP = 1000;
/** Portal tickets are single-use and short-lived. */
export const MOCK_TICKET_TTL_SECONDS = 60;
/** Largest save the server accepts, in bytes of its JSON text. */
export const SAVE_MAX_BYTES = 16384;
/** The one act HPOS10I's board takes, in seconds. The same numbers as `server/modules/src/leaderboard.ts`. */
export const HPOS_ACT_TIME = { zone: 'z1_retro_rush_hills', act: 1, least: 23, most: 1800 };
/** NOBU time-trial floors per Classic level, versioned layout or Chapter 2 level, integer ms (Contract C13). */
export const NOBU_TRIAL_FLOOR_MS = {
    '1': 15000, '2': 15000, '3': 12000,
    '1v2': 25700, '2v2': 26000, '3v2': 20600,
    '4': 24000, '6': 30000, '5': 21000,
};
/** NOBU time-trial ceiling, integer ms. */
export const NOBU_TRIAL_CEIL_MS = 1_800_000;
export function isGameId(value) {
    return GAME_IDS.includes(value);
}
/** True when `value` is a stored game id. */
export function canonicalGameId(value) {
    return isGameId(value) ? value : null;
}
export function isRelicId(value) {
    return RELIC_IDS.includes(value);
}
export function isBoardId(value) {
    return BOARD_IDS.includes(value);
}
