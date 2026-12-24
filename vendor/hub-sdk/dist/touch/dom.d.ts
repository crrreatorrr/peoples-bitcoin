/** Listens, and returns the function that stops listening. A missing target, or one without
 *  addEventListener, is skipped, so callers need no feature check. */
export declare function listen<E extends Event>(target: EventTarget | null | undefined, type: string, fn: (e: E) => void, options?: AddEventListenerOptions): () => void;
/** Runs a game's callback. An error is reported like any uncaught one, but it never stops our work. */
export declare function guard<T>(fn: () => T): T | undefined;
/** False when the browser has no matchMedia. */
export declare function mediaMatches(win: Window, query: string): boolean;
