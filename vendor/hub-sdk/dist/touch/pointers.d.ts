/**
 * Why a finger ended. Only 'up' is a deliberate lift; everything else is an interruption.
 * - cancel: the browser took the finger, or the device was rotated
 * - lost: the element lost the finger (it was removed, or the browser dropped the pointer)
 * - blur / hidden: the window lost focus, or the page was hidden
 * - stopped: the game called releaseAll or dispose
 */
export type PointerEnd = 'up' | 'cancel' | 'lost' | 'blur' | 'hidden' | 'stopped';
/** One finger. The same object is updated in place until its `end`. */
export interface Finger {
    readonly id: number;
    readonly type: 'touch' | 'pen' | 'mouse';
    /** CSS pixels from the element's top left corner, where the finger landed. */
    readonly startX: number;
    readonly startY: number;
    /** CSS pixels from the element's top left corner, wherever the element is now. */
    readonly x: number;
    readonly y: number;
    /** How far the finger itself moved on screen since the last event. */
    readonly dx: number;
    readonly dy: number;
}
export interface TrackOptions {
    /** Return false to ignore this finger. It joins `fingers` after this returns. */
    down(f: Finger, e: PointerEvent): boolean | void;
    move?(f: Finger, e: PointerEvent): void;
    /** Exactly once per accepted finger. Only 'up' is a deliberate lift. */
    end(f: Finger, why: PointerEnd): void;
    /** Also follow the mouse's main button. Default false. */
    mouse?: boolean;
}
export interface Tracker {
    /** The accepted fingers that are down now. */
    readonly fingers: ReadonlyMap<number, Finger>;
    /** Ends every finger with 'stopped', for a pause. Each is ignored until it lifts and lands again. */
    releaseAll(): void;
    dispose(): void;
}
/**
 * Follows every finger that lands on `el` until it ends, even when it slides off the element.
 * The element needs `touch-action: none` in CSS, or the browser takes the finger to scroll.
 */
export declare function trackPointers(el: HTMLElement, opts: TrackOptions): Tracker;
