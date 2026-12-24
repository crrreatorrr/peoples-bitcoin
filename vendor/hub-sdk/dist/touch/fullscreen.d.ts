export type FullscreenResult = 'entered' | 'left' | 'refused' | 'unsupported';
/**
 * Fullscreen for a page or an element. Safari on a phone has none for elements, so `available()` is
 * false there: hide the button. `toggle` never throws, and works only inside a tap or a key press.
 */
export declare const fullscreen: {
    available(): boolean;
    active(): boolean;
    toggle(el?: Element): Promise<FullscreenResult>;
    onChange(cb: (on: boolean) => void): () => void;
};
