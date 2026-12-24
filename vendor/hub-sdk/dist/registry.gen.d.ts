import type { RelicId } from './types';
/** Game ids stored on the server and used in `/hub#from=<game>` and `play/<game>`. */
export declare const GAME_IDS: readonly ["hpos10i", "nobu", "peoples-bitcoin", "sproto", "sproto-fighter", "sproto-arcade", "sproto-coop-battle", "sproto-open-world", "sproto-racer"];
/** The type is written out: the built types then name no game a second time. */
export declare const GAME_RELICS: Readonly<Partial<Record<(typeof GAME_IDS)[number], RelicId>>>;
/**
 * Nakama leaderboard ids. Sort direction matches the architecture:
 * times are ascending best, XP and meta are set, Sproto wins increment.
 */
export declare const BoardId: {
    readonly Hpos10iActTime: "hpos10i_act_time";
    readonly NobuTrialTime: "nobu_trial_time";
    readonly PbTotalXp: "pb_total_xp";
    readonly SprotoWins: "sproto_wins";
    readonly Meta: "meta";
};
export declare const BOARD_ORDER: {
    readonly hpos10i_act_time: "asc";
    readonly nobu_trial_time: "asc";
    readonly pb_total_xp: "desc";
    readonly sproto_wins: "incr";
    readonly meta: "desc";
};
