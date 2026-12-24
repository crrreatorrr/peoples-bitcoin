/** CSS pixels that a notch, rounded corners or the home bar cover on each side. */
export interface Insets {
    top: number;
    right: number;
    bottom: number;
    left: number;
}
/** All zeros unless the page's viewport meta tag has `viewport-fit=cover`. */
export declare function safeAreaInsets(doc?: Document | undefined): Insets;
/** Calls back when the insets change, as on rotation. Read the first values with safeAreaInsets. */
export declare function onSafeAreaChange(cb: (i: Insets) => void, win?: Window | undefined): () => void;
