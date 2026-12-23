/** Touch gestures on one surface (src/input/touch.ts), driven with a fake clock and no DOM. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CAMERA } from '../src/config/balance';
import { TOUCH } from '../src/input/config';
import { Keyboard } from '../src/input/keyboard';
import { attachMouse, type MouseHandlers } from '../src/input/mouse';
import {
  attachTouch,
  bindTouch,
  pinchWheel,
  releaseTouches,
  swallowNextClick,
  TouchGestures,
  type TouchHandlers,
} from '../src/input/touch';

const HOLD = TOUCH.longPressMs;
const SLOP = TOUCH.slopPx;

/** Timers that run only when told to. */
class FakeClock {
  time = 0;
  private next = 1;
  private readonly timers = new Map<number, { at: number; fn: () => void }>();
  now = () => this.time;
  set = (fn: () => void, ms: number) => {
    this.timers.set(this.next, { at: this.time + ms, fn });
    return this.next++;
  };
  clear = (id: number) => void this.timers.delete(id);
  get pending(): number {
    return this.timers.size;
  }
  /** Moves time on, running what falls due. */
  tick(ms: number): void {
    const end = this.time + ms;
    for (;;) {
      const due = [...this.timers].filter(([, t]) => t.at <= end).sort((a, b) => a[1].at - b[1].at);
      if (!due[0]) break;
      this.time = Math.max(this.time, due[0][1].at);
      this.timers.delete(due[0][0]);
      due[0][1].fn();
    }
    this.time = end;
  }
  /** Time passes with the page too busy to run timers. */
  stall(ms: number): void {
    this.time += ms;
  }
  /** One turn of the event loop: runs the timers already due, not ones they set. */
  turn(): void {
    for (const [id, t] of [...this.timers].filter(([, t]) => t.at <= this.time)) {
      this.timers.delete(id);
      t.fn();
    }
  }
}

function recorder(extra: Partial<TouchHandlers> = {}) {
  const log: string[] = [];
  const clock = new FakeClock();
  const at = (x: number, y: number) => `${Math.round(x)},${Math.round(y)}`;
  const g = new TouchGestures(
    {
      press: (x, y) => void log.push(`press ${at(x, y)}`),
      tap: (x, y) => log.push(`tap ${at(x, y)}`),
      longPress: (x, y) => log.push(`hold ${at(x, y)}`),
      dragStart: (x, y) => log.push(`start ${at(x, y)}`),
      drag: (dx, dy) => log.push(`drag ${at(dx, dy)}`),
      dragEnd: (x, y) => log.push(`end ${at(x, y)}`),
      dragCancel: () => log.push('dropped'),
      pinch: (ratio) => log.push(`pinch ${ratio.toFixed(2)}`),
      ...extra,
    },
    clock,
  );
  const down = (id: number, x: number, y: number) => g.down(id, x, y, clock.time);
  const up = (id: number, x: number, y: number) => g.up(id, x, y, clock.time);
  const move = (id: number, x: number, y: number) => g.move(id, x, y);
  return { g, log, clock, down, up, move };
}

describe('one finger', () => {
  it('a tap acts on release, never on press', () => {
    const t = recorder();
    t.down(1, 50, 60);
    expect(t.log).toEqual(['press 50,60']);
    t.clock.tick(80);
    t.up(1, 52, 61);
    expect(t.log).toEqual(['press 50,60', 'tap 50,60']);
    expect(t.clock.pending).toBe(0);
  });

  it('a wobble inside the slop is still a tap', () => {
    const t = recorder();
    t.down(1, 50, 60);
    t.move(1, 50 + SLOP - 1, 60);
    t.up(1, 50 + SLOP - 1, 60);
    expect(t.log.at(-1)).toBe('tap 50,60');
  });

  it('past the slop it drags, and lifting fires no tap', () => {
    const t = recorder();
    t.down(1, 50, 60);
    t.move(1, 50 + SLOP + 5, 60);
    t.move(1, 50 + SLOP + 9, 63);
    t.clock.tick(HOLD * 2);
    t.up(1, 50 + SLOP + 9, 63);
    expect(t.log).toEqual([
      'press 50,60',
      'start 50,60',
      `drag ${SLOP + 5},0`,
      'drag 4,3',
      `end ${50 + SLOP + 9},63`,
    ]);
  });

  it('lifting far from the press without a move event in between is no tap', () => {
    const t = recorder();
    t.down(1, 50, 60);
    t.up(1, 150, 60);
    expect(t.log).toEqual(['press 50,60']);
  });

  it('a hold fires once at the press, and lifting that finger does nothing', () => {
    const t = recorder();
    t.down(1, 50, 60);
    t.clock.tick(HOLD - 1);
    expect(t.log).toHaveLength(1);
    t.clock.tick(1);
    t.move(1, 200, 200);
    t.up(1, 200, 200);
    expect(t.log).toEqual(['press 50,60', 'hold 50,60']);
  });

  it('a held press whose timer could not run is still a hold when the finger lifts', () => {
    const t = recorder();
    t.down(1, 50, 60);
    t.clock.stall(HOLD + 100);
    t.up(1, 50, 60);
    expect(t.log).toEqual(['press 50,60', 'hold 50,60']);
    expect(t.clock.pending).toBe(0);
  });

  it('a quick tap behind a long stall stays a tap: a late timer waits for queued input', () => {
    const t = recorder();
    t.down(1, 50, 60);
    t.clock.stall(HOLD + 400);
    t.clock.turn(); // the overdue timer runs before the release that was queued long ago
    expect(t.log).toEqual(['press 50,60']);
    t.g.up(1, 50, 60, 80);
    expect(t.log).toEqual(['press 50,60', 'tap 50,60']);
  });

  it('a swallowed press neither taps nor holds, but may drag', () => {
    const t = recorder({ press: () => true });
    t.down(1, 50, 60);
    t.up(1, 50, 60);
    t.down(1, 50, 60);
    t.clock.tick(HOLD * 2);
    t.up(1, 50, 60);
    expect(t.log).toEqual([]);
    t.down(1, 50, 60);
    t.move(1, 90, 60);
    expect(t.log).toEqual(['start 50,60', 'drag 40,0']);
  });
});

describe('two fingers', () => {
  it('pinch by the change in spread; the second finger cancels a tap or a hold', () => {
    const t = recorder();
    t.down(1, 100, 100);
    t.down(2, 200, 100);
    t.clock.tick(HOLD * 2);
    t.move(2, 300, 100);
    t.move(1, 200, 100);
    t.up(1, 200, 100);
    t.up(2, 300, 100);
    expect(t.log).toEqual(['press 100,100', 'pinch 2.00', 'pinch 0.50']);
  });

  it('going back to one finger never jumps or taps; it drags again from where it is', () => {
    const t = recorder();
    t.down(1, 100, 100);
    t.down(2, 300, 100);
    t.up(1, 100, 100);
    t.move(2, 300 + SLOP - 1, 100);
    t.clock.tick(HOLD * 2);
    expect(t.log).toEqual(['press 100,100']);
    t.move(2, 300 + SLOP + 1, 100);
    expect(t.log.slice(1)).toEqual([`start 300,100`, 'drag 2,0']);
    t.up(2, 300 + SLOP + 1, 100);
    expect(t.log.some((l) => l.startsWith('tap') || l.startsWith('hold'))).toBe(false);
  });

  it('a second finger ends a drag without a drop', () => {
    const t = recorder();
    t.down(1, 100, 100);
    t.move(1, 150, 100);
    t.down(2, 300, 100);
    t.up(2, 300, 100);
    t.up(1, 150, 100);
    expect(t.log.slice(1)).toEqual(['start 100,100', 'drag 50,0', 'dropped']);
  });

  it('a third finger is ignored', () => {
    const t = recorder();
    t.down(1, 100, 100);
    t.down(2, 200, 100);
    t.down(3, 900, 900);
    t.move(3, 100, 900);
    t.up(3, 100, 900);
    expect(t.log).toEqual(['press 100,100']);
    t.move(2, 300, 100);
    expect(t.log.at(-1)).toBe('pinch 2.00');
  });

  it('zooms so the ground keeps pace with the fingers', () => {
    const scale = (ratio: number) => Math.exp(pinchWheel(ratio) * CAMERA.zoomPerWheel);
    expect(scale(2)).toBeCloseTo(0.5); // fingers twice as far apart: half the distance
    expect(scale(0.5)).toBeCloseTo(2);
    expect(pinchWheel(1)).toBeCloseTo(0);
  });
});

describe('letting go cleanly', () => {
  it.each(['press', 'drag', 'pinch'])('cancel during a %s does nothing more', (stage) => {
    const t = recorder();
    t.down(1, 100, 100);
    if (stage === 'drag') t.move(1, 160, 100);
    if (stage === 'pinch') t.down(2, 200, 100);
    t.log.length = 0;
    t.g.cancel();
    expect(t.g.active).toBe(false);
    t.move(1, 300, 300);
    t.clock.tick(HOLD * 2);
    t.up(1, 300, 300);
    t.up(2, 300, 300);
    expect(t.log).toEqual(stage === 'drag' ? ['dropped'] : []);
    // The next touch starts afresh.
    t.down(4, 10, 10);
    t.up(4, 10, 10);
    expect(t.log.slice(-2)).toEqual(['press 10,10', 'tap 10,10']);
  });

  it('a press swallowed later (it closed a menu) neither taps nor holds', () => {
    const t = recorder();
    t.down(1, 100, 100);
    t.g.swallow();
    t.up(1, 100, 100);
    t.down(1, 100, 100);
    t.g.swallow();
    t.clock.tick(HOLD);
    t.up(1, 100, 100);
    expect(t.log).toEqual(['press 100,100', 'press 100,100']);
    t.down(1, 100, 100);
    t.up(1, 100, 100);
    expect(t.log.at(-1)).toBe('tap 100,100');
  });
});

/** An event target that keeps listeners by type (window, the canvas). */
class Target {
  private readonly on = new Map<string, Set<(e: unknown) => void>>();
  addEventListener(type: string, fn: (e: unknown) => void): void {
    this.on.set(type, (this.on.get(type) ?? new Set()).add(fn));
  }
  removeEventListener(type: string, fn: (e: unknown) => void): void {
    this.on.get(type)?.delete(fn);
  }
  setPointerCapture(): void {}
  fire(type: string, e: Record<string, unknown> = {}) {
    let stopped = false;
    let prevented = false;
    const event = {
      type,
      isTrusted: true,
      pointerId: 1,
      clientX: 0,
      clientY: 0,
      button: 0,
      buttons: 0,
      timeStamp: performance.now(),
      preventDefault: () => (prevented = true),
      stopPropagation: () => undefined,
      stopImmediatePropagation: () => (stopped = true),
      ...e,
    };
    for (const fn of [...(this.on.get(type) ?? [])]) if (!stopped) fn(event);
    return { stopped, prevented };
  }
}

describe('on the page', () => {
  let page: Target;
  beforeEach(() => {
    page = new Target();
    vi.stubGlobal('window', page);
    vi.useFakeTimers();
  });
  afterEach(() => {
    releaseTouches();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  const canvas = () => {
    const el = new Target();
    const log: string[] = [];
    let swallow = false;
    const h: MouseHandlers = {
      onPress: () => swallow,
      onClick: (x, y) => log.push(`click ${x},${y}`),
      onContextMenu: (x, y) => log.push(`menu ${x},${y}`),
      onHover: () => log.push('hover'),
      onLeave: () => log.push('leave'),
      onDrag: (dx, dy) => log.push(`turn ${dx},${dy}`),
      onWheel: (_dx, dy) => log.push(dy < 0 ? 'zoom in' : 'zoom out'),
    };
    attachMouse(el as unknown as HTMLElement, h);
    attachTouch(el as unknown as HTMLElement, h);
    const touch = (type: string, x = 0, y = 0, pointerId = 1) =>
      el.fire(type, { pointerType: 'touch', clientX: x, clientY: y, pointerId });
    return { el, log, touch, swallow: (on: boolean) => (swallow = on) };
  };

  it('taps, turns, pinches and holds the canvas, with no hover text from a finger', () => {
    const c = canvas();
    c.touch('pointerdown', 5, 6);
    expect(c.log).toEqual(['leave']); // whatever a mouse was over is forgotten
    c.log.length = 0;
    c.touch('pointermove', 6, 6);
    c.touch('pointerup', 6, 6);
    expect(c.log).toEqual(['click 5,6']);
    c.touch('pointerdown', 5, 6);
    c.touch('pointermove', 105, 6);
    c.touch('pointerdown', 205, 6, 2);
    c.touch('pointermove', 305, 6, 2);
    c.touch('pointerup', 305, 6, 2);
    c.touch('pointerup', 105, 6);
    c.touch('pointerdown', 7, 8);
    vi.advanceTimersByTime(HOLD);
    c.touch('pointerup', 7, 8);
    expect(c.log.filter((l) => l !== 'leave')).toEqual([
      'click 5,6',
      'turn 100,0',
      'zoom in',
      'menu 7,8',
    ]);
  });

  it('a tap that closes a menu does nothing else', () => {
    const c = canvas();
    c.swallow(true);
    c.touch('pointerdown', 5, 6);
    c.touch('pointerup', 5, 6);
    c.touch('pointerdown', 5, 6);
    vi.advanceTimersByTime(HOLD);
    c.touch('pointerup', 5, 6);
    expect(c.log.filter((l) => l !== 'leave')).toEqual([]);
  });

  it("leaves the mouse and a computer's pen as they were: press acts at once", () => {
    for (const pointerType of ['mouse', 'pen', undefined]) {
      const c = canvas();
      c.el.fire('pointerdown', { pointerType, clientX: 1, clientY: 2 });
      c.el.fire('pointerdown', { pointerType, clientX: 3, clientY: 4, button: 2 });
      c.el.fire('pointermove', { pointerType });
      expect(c.log).toEqual(['click 1,2', 'menu 3,4', 'hover']);
    }
  });

  it.each([
    ['pointercancel', 'el'],
    ['lostpointercapture', 'el'],
    ['blur', 'page'],
    ['pagehide', 'page'],
    ['visibilitychange', 'page'],
    ['an overlay', 'release'],
  ])('%s drops every touch, with nothing done and nothing stuck', (type, where) => {
    for (const stage of ['press', 'drag', 'pinch']) {
      const c = canvas();
      c.touch('pointerdown', 5, 6);
      if (stage === 'drag') c.touch('pointermove', 105, 6);
      if (stage === 'pinch') c.touch('pointerdown', 105, 6, 2);
      c.log.length = 0;
      if (where === 'el') c.touch(type, 5, 6);
      else if (where === 'page') page.fire(type);
      else releaseTouches();
      c.touch('pointermove', 205, 6);
      vi.advanceTimersByTime(HOLD * 2);
      c.touch('pointerup', 205, 6);
      c.touch('pointerup', 205, 6, 2);
      expect(c.log, stage).toEqual([]);
      c.touch('pointerdown', 9, 9);
      c.touch('pointerup', 9, 9);
      expect(c.log.at(-1), stage).toBe('click 9,9');
    }
  });

  it('lostpointercapture after a normal release changes nothing', () => {
    const c = canvas();
    c.touch('pointerdown', 5, 6);
    c.touch('pointerup', 5, 6);
    c.touch('lostpointercapture', 5, 6);
    expect(c.log.at(-1)).toBe('click 5,6');
  });

  it('only listens to touches a surface accepts', () => {
    const el = new Target();
    const tap = vi.fn();
    bindTouch(el as unknown as EventTarget, new TouchGestures({ tap }), {
      accept: (e) => e.clientX > 10,
    });
    for (const x of [5, 50]) {
      el.fire('pointerdown', { pointerType: 'touch', clientX: x });
      el.fire('pointerup', { pointerType: 'touch', clientX: x });
    }
    expect(tap.mock.calls).toEqual([[50, 0]]);
  });

  it('swallows one click, and none after a new press', () => {
    swallowNextClick();
    expect(page.fire('click', { isTrusted: false }).stopped).toBe(false); // the controller's own
    expect(page.fire('click')).toEqual({ stopped: true, prevented: true });
    expect(page.fire('click').stopped).toBe(false);
    swallowNextClick();
    page.fire('pointerdown');
    expect(page.fire('click').stopped).toBe(false);
  });

  it.each(['blur', 'visibilitychange', 'pagehide'])('held camera keys let go on %s', (type) => {
    vi.stubGlobal('HTMLInputElement', class {});
    const kb = new Keyboard(() => undefined);
    page.fire('keydown', { key: 'ArrowLeft', repeat: false, target: null, metaKey: false });
    expect(kb.cameraAxes().yaw).toBe(-1);
    page.fire(type);
    expect(kb.cameraAxes()).toEqual({ yaw: 0, pitch: 0 });
  });
});
