import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { TradeIn, TradeOut } from '../src/net/protocol';
import type { Inventory } from '../src/sim/state';
import { TradeWindow } from '../src/ui/trade';
import { content } from './helpers';

/** Just enough DOM for the trade window: it builds elements and listens for clicks. */
class El {
  className = '';
  textContent = '';
  title = '';
  hidden = false;
  children: El[] = [];
  readonly on = new Map<string, () => void>();
  constructor(readonly tag: string) {}
  append(...els: El[]): void {
    this.children.push(...els);
  }
  replaceChildren(...els: El[]): void {
    this.children = els;
  }
  addEventListener(type: string, fn: () => void): void {
    this.on.set(type, fn);
  }
  all(): El[] {
    return [this, ...this.children.flatMap((c) => c.all())];
  }
}

const offer = (extra: Partial<TradeOut> = {}): TradeOut => ({
  stage: 'offer',
  with: 'Bob',
  mine: [],
  theirs: [],
  accepted: { me: false, them: false },
  theirFree: 20,
  ...extra,
});

describe('trade window', () => {
  let page: El;
  beforeEach(() => {
    page = new El('window');
    vi.stubGlobal('document', { createElement: (tag: string) => new El(tag) });
    vi.stubGlobal('window', page);
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  const setup = () => {
    const host = new El('div');
    const sent: TradeIn[] = [];
    const bag: Inventory = [{ itemId: 'item_rounds', qty: 100 }];
    const win = new TradeWindow(
      host as unknown as HTMLElement,
      content(),
      (m) => sent.push(m),
      () => bag,
    );
    const row = () => host.all().find((e) => e.tag === 'li')!;
    return { win, sent, bag, row, el: host.children[0] };
  };

  it('keeps its buttons and rows while nothing changed, so a slow click is not lost (PLAY-6)', () => {
    const { win, row } = setup();
    win.update(offer());
    const before = row();
    win.refresh();
    win.update(offer());
    expect(row()).toBe(before);
  });

  it('holds a redraw while a press is under way, then shows the change (PLAY-6)', () => {
    const { win, bag, row, el } = setup();
    win.update(offer());
    const before = row();
    el.on.get('pointerdown')!();
    bag[0] = { itemId: 'item_rounds', qty: 99 };
    win.refresh();
    expect(row()).toBe(before);
    page.on.get('pointerup')!();
    expect(row()).toBe(before); // the click still lands on the pressed row
    vi.runAllTimers();
    expect(row().textContent).toContain('99');
  });

  it('redraws when the bag, the offer or the accepts change', () => {
    const { win, bag, row } = setup();
    win.update(offer());
    const first = row();
    bag[0] = { itemId: 'item_rounds', qty: 99 };
    win.refresh();
    expect(row()).not.toBe(first);
    expect(row().textContent).toContain('99');
    const second = row();
    win.update(offer({ accepted: { me: false, them: true } }));
    expect(row()).not.toBe(second);
  });

  it('draws again for a new trade that looks like the last one', () => {
    const { win } = setup();
    win.update(offer());
    win.update(offer({ stage: 'closed' }));
    expect(win.isOpen).toBe(false);
    win.update(offer());
    expect(win.isOpen).toBe(true);
  });

  it('close() declines an open trade and does nothing without one (PLAY-5)', () => {
    const { win, sent } = setup();
    win.close();
    expect(sent).toEqual([]);
    win.update(offer());
    win.close();
    expect(sent).toEqual([{ op: 'decline' }]);
  });

  it('takes the mouse: #hud lets clicks through unless a window asks for them (PLAY-1)', () => {
    const css = new TextDecoder().decode(readFileSync('src/styles.css'));
    const rule = /#hud > section,([^{]*)\{\s*pointer-events: auto;/.exec(css);
    expect(rule?.[1]).toContain('.trade-window');
  });
});
