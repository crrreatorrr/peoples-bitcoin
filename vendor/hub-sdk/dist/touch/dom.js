/** Listens, and returns the function that stops listening. A missing target, or one without
 *  addEventListener, is skipped, so callers need no feature check. */
export function listen(target, type, fn, options) {
    if (typeof target?.addEventListener !== 'function')
        return () => undefined;
    target.addEventListener(type, fn, options);
    return () => target.removeEventListener(type, fn, options);
}
/** Runs a game's callback. An error is reported like any uncaught one, but it never stops our work. */
export function guard(fn) {
    try {
        return fn();
    }
    catch (error) {
        if (typeof globalThis.reportError === 'function')
            globalThis.reportError(error);
        else
            setTimeout(() => { throw error; });
        return undefined;
    }
}
/** False when the browser has no matchMedia. */
export function mediaMatches(win, query) {
    return win.matchMedia?.(query)?.matches ?? false;
}
