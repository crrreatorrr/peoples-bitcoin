/**
 * Whether the player is using a finger. It starts from the device's main pointer and follows the
 * last one used, so a laptop with a touch screen gets the wording, the info text and the row
 * sizes of whichever it is used with. `body[data-touch]` tells the stylesheets.
 */
import { coarsePointer } from '../ui/phoneLayout';

let touch = false;
const listeners = new Set<() => void>();

export function isTouch(): boolean {
  return touch;
}

/**
 * A finger, or the pen of a phone or tablet, which has no right click there. The pen of a computer
 * hovers and right-clicks, so it counts as a mouse.
 */
export function isFinger(e: PointerEvent): boolean {
  return e.pointerType === 'touch' || (e.pointerType === 'pen' && coarsePointer());
}

/** Calls `fn` each time the player goes from mouse to finger or back; returns a way to stop. */
export function onTouchMode(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function setTouchMode(on: boolean): void {
  if (on === touch) return;
  touch = on;
  for (const fn of [...listeners]) fn();
}

/** Starts following the pointer (call once, before the first screen). */
export function watchTouchMode(): void {
  const mark = () => document.body.toggleAttribute('data-touch', touch);
  onTouchMode(mark);
  setTouchMode(coarsePointer());
  mark();
  // The mouse events a browser makes up after a tap are not pointer events, so they don't count.
  const follow = (e: PointerEvent) => {
    if (isFinger(e)) setTouchMode(true);
    else if (e.isTrusted) setTouchMode(false);
  };
  window.addEventListener('pointerdown', follow, { capture: true });
  window.addEventListener('pointermove', follow, { capture: true, passive: true });
}
