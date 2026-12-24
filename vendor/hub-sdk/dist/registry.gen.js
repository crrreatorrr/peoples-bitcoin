/** Game ids stored on the server and used in `/hub#from=<game>` and `play/<game>`. */
export const GAME_IDS = [
    'hpos10i',
    'nobu',
    'peoples-bitcoin',
    'sproto',
    'sproto-fighter',
    'sproto-arcade',
    'sproto-coop-battle',
    'sproto-open-world',
    'sproto-racer',
];
/** The type is written out: the built types then name no game a second time. */
export const GAME_RELICS = {
    'hpos10i': 'hpos10i_core',
    'nobu': 'cones_tip',
    'peoples-bitcoin': 'genesis_shard',
    'sproto': 'tinubu_crown',
    'sproto-fighter': 'tidebreaker_belt',
    'sproto-arcade': 'breakwater_coin',
    'sproto-coop-battle': 'marina_anchor',
};
/**
 * Nakama leaderboard ids. Sort direction matches the architecture:
 * times are ascending best, XP and meta are set, Sproto wins increment.
 */
export const BoardId = {
    Hpos10iActTime: 'hpos10i_act_time',
    NobuTrialTime: 'nobu_trial_time',
    PbTotalXp: 'pb_total_xp',
    SprotoWins: 'sproto_wins',
    Meta: 'meta',
};
export const BOARD_ORDER = {
    hpos10i_act_time: 'asc',
    nobu_trial_time: 'asc',
    pb_total_xp: 'desc',
    sproto_wins: 'incr',
    meta: 'desc',
};
