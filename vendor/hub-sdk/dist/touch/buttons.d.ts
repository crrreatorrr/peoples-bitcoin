import type { PointerEnd } from './pointers';
export interface HoldHandlers {
    /** Return false to refuse the press. */
    press(e: PointerEvent): boolean | void;
    /** The finger was lifted on purpose. */
    release(): void;
    /** The press was taken away, so nothing should fire. Without it, `release` runs instead. */
    abort?(why: PointerEnd): void;
}
/**
 * A button that is held down by one finger, or by the mouse. Other fingers on it are ignored until
 * that one ends. After each accepted press, exactly one of `release` and `abort` runs.
 */
export declare function holdButton(el: HTMLElement, h: HoldHandlers): {
    cancel(): void;
    dispose(): void;
};
/**
 * Browsers send `click` for the first finger on the screen only. This runs `action` for the others,
 * when they lift while still on the button. Keep the button's own `click` listener for the first
 * finger, the mouse and the keyboard.
 */
export declare function secondFingerTap(el: HTMLElement, action: () => void): {
    cancel(): void;
    dispose(): void;
};
