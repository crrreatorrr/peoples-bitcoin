/**
 * Touch gestures. A finger acts on release, never on press: a tap is the left click, a finger held
 * still is the right click, one finger moving drags and two pinch. `TouchGestures` reads
 * pointer-like events and a clock, so it is tested without a DOM (tests/touch.test.ts);
 * `bindTouch` feeds it an element's real pointer events. The mouse never gets here.
 *
 * Each surface has its own recogniser: the game canvas (`attachTouch`), the panels
 * (panelTouch.ts), the inventory and the minimap. `releaseTouches` drops them all, with nothing
 * done, when the browser takes the touch away or a menu opens over the game.
 */
import { CAMERA } from '../config/balance';
import { TOUCH } from './config';
import type { MouseHandlers } from './mouse';
import { isFinger } from './touchMode';

export interface TouchHandlers {
  /** The first finger is down. Return true to swallow it (it only closed a menu). */
  press?(x: number, y: number): boolean | void;
  tap?(x: number, y: number): void;
  /** The finger has been held still, and is still down. Lifting it then does nothing. */
  longPress?(x: number, y: number): void;
  /** A finger left the spot where it was pressed, given here; `drag` follows. */
  dragStart?(x: number, y: number): void;
  drag?(dx: number, dy: number, x: number, y: number): void;
  /** The dragging finger lifted at `x`, `y`. */
  dragEnd?(x: number, y: number): void;
  /** The drag ended without a release: a second finger, or the touch was taken away. */
  dragCancel?(): void;
  /** Two fingers moved: how many times as far apart they are as at the last call. */
  pinch?(ratio: number): void;
}

/** Timers and the time, in ms on the clock pointer events are stamped with. */
export interface TouchClock {
  now(): number;
  set(fn: () => void, ms: number): number;
  clear(id: number): void;
}

const browserClock: TouchClock = {
  now: () => performance.now(),
  set: (fn, ms) => setTimeout(fn, ms) as unknown as number,
  clear: (id) => clearTimeout(id),
};

/**
 * `press`: one finger down, still where it landed. `rest`: one finger left of two, which may drag
 * again but never taps. `held`: a long press fired; the rest of the touch does nothing.
 */
type Stage = 'idle' | 'press' | 'drag' | 'pinch' | 'rest' | 'held';

interface Point {
  x: number;
  y: number;
}

export class TouchGestures {
  private readonly fingers = new Map<number, Point>();
  private stage: Stage = 'idle';
  private from: Point = { x: 0, y: 0 };
  private pressedAt = 0;
  private swallowed = false;
  private spread = 0;
  private timer: number | null = null;

  constructor(
    private readonly h: TouchHandlers,
    private readonly clock: TouchClock = browserClock,
  ) {}

  /** A finger is down on this surface. */
  get active(): boolean {
    return this.fingers.size > 0;
  }

  has(id: number): boolean {
    return this.fingers.has(id);
  }

  /** `time`: the event's timeStamp, so a busy page can't turn a tap into a hold. */
  down(id: number, x: number, y: number, time: number): void {
    if (this.fingers.size === 2) return;
    this.fingers.set(id, { x, y });
    if (this.fingers.size === 2) return this.second();
    this.stage = 'press';
    this.from = { x, y };
    this.pressedAt = time;
    this.swallowed = this.h.press?.(x, y) === true;
    this.wait(TOUCH.longPressMs, this.clock.now());
  }

  move(id: number, x: number, y: number): void {
    const finger = this.fingers.get(id);
    if (!finger) return;
    const dx = x - finger.x;
    const dy = y - finger.y;
    finger.x = x;
    finger.y = y;
    if (this.stage === 'pinch') {
      const spread = this.measure();
      if (spread > 0 && this.spread > 0) this.h.pinch?.(spread / this.spread);
      this.spread = spread;
      return;
    }
    if ((this.stage === 'press' || this.stage === 'rest') && this.strayed(finger)) {
      this.stopTimer();
      this.stage = 'drag';
      this.h.dragStart?.(this.from.x, this.from.y);
    }
    if (this.stage === 'drag') this.h.drag?.(dx, dy, x, y);
  }

  up(id: number, x: number, y: number, time: number): void {
    if (!this.fingers.delete(id)) return;
    const [left] = this.fingers.values();
    if (left) {
      // Two fingers to one: the one that stays starts from where it is, so nothing jumps.
      if (this.stage === 'pinch') this.stage = 'rest';
      this.from = { ...left };
      return;
    }
    const stage = this.stage;
    this.stage = 'idle';
    this.stopTimer();
    if (stage === 'drag') this.h.dragEnd?.(x, y);
    if (stage !== 'press' || this.swallowed || this.strayed({ x, y })) return;
    // Held long enough, but the page was too busy to run the timer.
    if (time - this.pressedAt >= TOUCH.longPressMs) this.h.longPress?.(this.from.x, this.from.y);
    else this.h.tap?.(this.from.x, this.from.y);
  }

  /** The touch under way did its work elsewhere (it closed a menu): no tap or long press from it. */
  swallow(): void {
    this.swallowed = true;
  }

  /** Forgets every finger, with no action: the browser took the touch, or the page lost focus. */
  cancel(): void {
    const stage = this.stage;
    this.fingers.clear();
    this.stage = 'idle';
    this.stopTimer();
    if (stage === 'drag') this.h.dragCancel?.();
  }

  private second(): void {
    this.stopTimer();
    if (this.stage === 'held') return;
    if (this.stage === 'drag') this.h.dragCancel?.();
    this.stage = 'pinch';
    this.spread = this.measure();
  }

  private measure(): number {
    const [a, b] = [...this.fingers.values()];
    return Math.hypot(a.x - b.x, a.y - b.y);
  }

  private strayed(at: Point): boolean {
    return Math.hypot(at.x - this.from.x, at.y - this.from.y) > TOUCH.slopPx;
  }

  private wait(ms: number, since: number): void {
    this.timer = this.clock.set(() => {
      this.timer = null;
      const late = this.clock.now() - since - ms;
      if (ms > 0 && late > TOUCH.lateTimerMs) return this.wait(0, this.clock.now());
      this.stage = 'held';
      if (!this.swallowed) this.h.longPress?.(this.from.x, this.from.y);
    }, ms);
  }

  private stopTimer(): void {
    if (this.timer !== null) this.clock.clear(this.timer);
    this.timer = null;
  }
}

const surfaces = new Set<TouchGestures>();

/** Drops every finger on every surface, with nothing done. */
export function releaseTouches(): void {
  for (const g of surfaces) g.cancel();
}

/** A press that only closed a menu does nothing more, on whatever it landed. */
export function swallowTouch(): void {
  for (const g of surfaces) g.swallow();
  swallowNextClick();
}

/** Feeds an element's touches (never the mouse) to a recogniser. */
export function bindTouch(
  el: EventTarget,
  gestures: TouchGestures,
  opts: { capture?: boolean; accept?: (e: PointerEvent) => boolean } = {},
): void {
  const on = (type: string, fn: (e: PointerEvent) => void) =>
    el.addEventListener(
      type,
      (e) => {
        if (isFinger(e as PointerEvent)) fn(e as PointerEvent);
      },
      { capture: opts.capture === true },
    );
  on('pointerdown', (e) => {
    if (opts.accept && !opts.accept(e)) return;
    gestures.down(e.pointerId, e.clientX, e.clientY, e.timeStamp);
  });
  on('pointermove', (e) => gestures.move(e.pointerId, e.clientX, e.clientY));
  on('pointerup', (e) => gestures.up(e.pointerId, e.clientX, e.clientY, e.timeStamp));
  // After a normal release the finger is already forgotten, so its lost capture changes nothing.
  const taken = (e: PointerEvent) => gestures.has(e.pointerId) && gestures.cancel();
  on('pointercancel', taken);
  on('lostpointercapture', taken);
  surfaces.add(gestures);
  // `visibilitychange` bubbles from the document to the window.
  for (const type of ['blur', 'pagehide', 'visibilitychange'])
    window.addEventListener(type, () => gestures.cancel());
}

/** Two fingers as mouse-wheel units: twice as far apart brings the camera twice as near. */
export function pinchWheel(ratio: number): number {
  return -Math.log(ratio) / CAMERA.zoomPerWheel;
}

/** Touch on the game canvas, through the same handlers as the mouse (mouse.ts). */
export function attachTouch(el: HTMLElement, h: MouseHandlers): void {
  bindTouch(
    el,
    new TouchGestures({
      press: () => {
        h.onLeave(); // a finger has no hover: forget what a mouse was over
        return h.onPress();
      },
      tap: (x, y) => h.onClick(x, y),
      longPress: (x, y) => h.onContextMenu(x, y),
      drag: (dx, dy) => h.onDrag(dx, dy),
      pinch: (ratio) => h.onWheel(0, pinchWheel(ratio)),
    }),
  );
}

/**
 * Browsers follow a touch with a click. When the touch has already done its work (a long press, a
 * dragged item, a tap that closed a menu) this stops that one click. The next press ends it, so a
 * browser that makes no click leaves nothing behind; the controller's own clicks are let through.
 */
export function swallowNextClick(): void {
  const types = ['click', 'pointerdown', 'keydown'];
  const stop = (e: Event) => {
    if (e.type === 'click') {
      if (!e.isTrusted) return;
      e.preventDefault();
      e.stopImmediatePropagation();
    }
    for (const type of types) window.removeEventListener(type, stop, { capture: true });
  };
  for (const type of types) window.addEventListener(type, stop, { capture: true });
}
