export type InputKind = 'touch' | 'mouse' | 'keyboard' | 'gamepad';
/** A first guess, for the first screen. Let the player's last input correct it: see onInputKind. */
export declare function isTouchFirst(win?: Window | undefined): boolean;
/**
 * Calls back with the kind of input the player pressed last: once at the first press, then each time
 * the kind changes. A pen counts as touch. Moving the mouse is not a press. Returns the stop function.
 */
export declare function onInputKind(cb: (kind: InputKind) => void, win?: Window | undefined): () => void;
