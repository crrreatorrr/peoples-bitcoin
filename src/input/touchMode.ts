/**
 * Whether the player is using a finger. It starts from the device's main pointer and follows the
 * last one used, so a laptop with a touch screen gets the wording, the info text and the row
 * sizes of whichever it is used with. `body[data-touch]` tells the stylesheets.
 */
let touch = false;
const listeners = new Set<() => void>();

export function isTouch(): boolean {
  return touch;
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
  setTouchMode(window.matchMedia('(pointer: coarse)').matches);
  mark();
  // The mouse events a browser makes up after a tap are not pointer events, so they don't count.
  const follow = (e: PointerEvent) => {
    if (e.pointerType === 'touch') setTouchMode(true);
    else if (e.isTrusted) setTouchMode(false); // a mouse, or a pen: it hovers and right-clicks too
  };
  window.addEventListener('pointerdown', follow, { capture: true });
  window.addEventListener('pointermove', follow, { capture: true, passive: true });
}
