import type { MockArea, MockHub } from './types';
/** The longest body of `ghosts.put`. Every other body of an area ends at 8,192 characters (`sized`). */
export declare const GHOST_BODY_MAX: number;
export declare const ghostsArea: MockArea;
/** One ghost that is there before a test: by track. HPOS10I's stand on the open board. */
export interface GhostGiven {
    course: string | number;
    time: number;
    /** Default 1. */
    format?: number;
    /** Default: a text that no game reads. */
    text?: string;
    /** The player's time on the board. Default: the ghost's own. Null: no row there. */
    board?: number | null;
}
/** Puts ghosts, and the board rows they came with, in place: `{ '<player id>': { '<track>': … } }`. */
export declare function seedGhosts(hub: MockHub, given: Record<string, Record<string, GhostGiven>>): void;
