import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { showTouchNotice, TOUCH_NOTICE } from '../src/ui/touchNotice';

type Handler = (e: unknown) => void;

/** The few page parts the note uses: elements, window events, media queries, storage and pads. */
class El {
  className = '';
  textContent = '';
  type = '';
  children: El[] = [];
  parent: El | null = null;
  readonly on = new Map<string, Handler>();
  setAttribute(): void {}
  append(...els: El[]): void {
    for (const el of els) el.parent = this;
    this.children.push(...els);
  }
  remove(): void {
    if (this.parent) this.parent.children = this.parent.children.filter((c) => c !== this);
  }
  addEventListener(type: string, fn: Handler): void {
    this.on.set(type, fn);
  }
}

describe('touch-only notice (EDGE-4)', () => {
  let body: El;
  let page: Map<string, Handler>;
  let stored: Map<string, string>;
  let pointers: string[];
  let pads: ({ connected: boolean } | null)[];

  beforeEach(() => {
    body = new El();
    page = new Map();
    stored = new Map();
    pointers = ['coarse'];
    pads = [null];
    vi.stubGlobal('document', { createElement: () => new El(), body });
    vi.stubGlobal('window', {
      matchMedia: (q: string) => ({ matches: pointers.some((p) => q === `(any-pointer: ${p})`) }),
      addEventListener: (type: string, fn: Handler) => page.set(type, fn),
      removeEventListener: (type: string) => page.delete(type),
    });
    vi.stubGlobal('navigator', { getGamepads: () => pads });
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => stored.get(k) ?? null,
      setItem: (k: string, v: string) => stored.set(k, v),
    });
  });
  afterEach(() => void vi.unstubAllGlobals());

  it('shows on a touch-only device, and OK dismisses it for good', () => {
    showTouchNotice();
    const [note] = body.children;
    expect(note.children[0].textContent).toBe(TOUCH_NOTICE);
    note.children[1].on.get('click')!({});
    expect(body.children).toHaveLength(0);
    expect(page.size).toBe(0);
    showTouchNotice();
    expect(body.children).toHaveLength(0);
  });

  it('never shows with a mouse, with a mouse beside a touch screen, or with a controller', () => {
    pointers = ['fine'];
    showTouchNotice();
    pointers = ['fine', 'coarse'];
    showTouchNotice();
    pointers = ['coarse'];
    pads = [{ connected: true }];
    showTouchNotice();
    expect(body.children).toHaveLength(0);
  });

  it.each([
    ['pointermove', { pointerType: 'mouse' }],
    ['keydown', { target: { tagName: 'BODY' } }],
    ['gamepadconnected', {}],
  ])('hides when %s shows a real input device, without counting as dismissed', (type, event) => {
    showTouchNotice();
    page.get(type)!(event);
    expect(body.children).toHaveLength(0);
    expect(stored.size).toBe(0);
  });

  it('stays for taps and for the on-screen keyboard typing in chat', () => {
    showTouchNotice();
    page.get('pointerdown')!({ pointerType: 'touch' });
    page.get('keydown')!({ target: { tagName: 'INPUT' } });
    expect(body.children).toHaveLength(1);
  });
});
