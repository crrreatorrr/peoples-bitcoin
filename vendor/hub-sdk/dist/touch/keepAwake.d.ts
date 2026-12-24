/**
 * Keeps the screen on until `release`. Browsers take the lock back when the page is hidden, so it is
 * asked for again when the page returns. Call this inside a tap or a key press: Safari refuses the
 * first request anywhere else.
 */
export declare function keepAwake(): {
    /** Whether the screen is being kept on, once any request in progress is answered. */
    active(): Promise<boolean>;
    release(): void;
};
