/**
 * The graphics level the plaza ran in when it opened this page, or null when it said nothing. It is a
 * hint: a choice the player saved in the game wins, and each game decides what "low" means. The hint
 * stays in the address, so a page the phone had to load again still finds it.
 */
export declare function graphicsHint(win?: Window | undefined): 'low' | 'high' | null;
