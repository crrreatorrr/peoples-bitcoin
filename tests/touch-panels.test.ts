/** Fingers on the panels: long press, the menu, dragging items, the map and the wording. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { UI } from '../src/config/balance';
import { TOUCH } from '../src/input/config';
import { PanelTouch } from '../src/input/panelTouch';
import { releaseTouches } from '../src/input/touch';
import { setTouchMode, watchTouchMode } from '../src/input/touchMode';
import type { TradeOut } from '../src/net/protocol';
import type { Inventory } from '../src/sim/state';
import { ContextMenu, type MenuOption } from '../src/ui/contextmenu';
import { DialogueBox } from '../src/ui/dialogue';
import { InventoryPanel } from '../src/ui/inventory';
import { Minimap } from '../src/ui/minimap';
import { QuickChatMenu } from '../src/ui/quickchat';
import { Tooltip } from '../src/ui/tooltips';
import { showTouchHint, TOUCH_HINT } from '../src/ui/touchHint';
import { touchWords } from '../src/ui/touchWords';
import { TradeWindow } from '../src/ui/trade';
import { el, fake, FakeEl, fakeDom } from './domFakes';
import { content as loadContent } from './helpers';

const content = loadContent();

const doc = () => fake(document);
const win = () => fake(window);
const body = () => fake(document.body);

/** A trusted browser event at the target: the page sees it on the way down, then it bubbles. */
function send(type: string, target: FakeEl, more: Record<string, unknown> = {}) {
  let stopped = false;
  let prevented = false;
  const e = {
    pointerType: 'touch',
    pointerId: 1,
    clientX: 100,
    clientY: 100,
    button: 0,
    isTrusted: true,
    timeStamp: performance.now(),
    ...more,
    target,
    composedPath: () => [target],
    preventDefault: () => (prevented = true),
    stopImmediatePropagation: () => (stopped = true),
  };
  const path: FakeEl[] = [win(), doc()];
  for (let at: FakeEl | null = target; at; at = at.parent) path.push(at);
  for (const node of path) if (!stopped) node.fire(type, e);
  return { stopped, prevented };
}
const hold = () => vi.advanceTimersByTime(TOUCH.longPressMs);
/** The device's main pointer: a finger (phone, tablet) or a mouse. */
const mainPointer = (coarse: boolean) => {
  const matchMedia = () => ({ matches: coarse });
  Object.assign(window, { matchMedia });
  vi.stubGlobal('matchMedia', matchMedia);
};
beforeEach(() => {
  fakeDom();
  vi.useFakeTimers();
  vi.stubGlobal('Element', FakeEl);
  vi.stubGlobal(
    'MouseEvent',
    class {
      constructor(
        readonly type: string,
        init: object,
      ) {
        Object.assign(this, init);
      }
    },
  );
  setTouchMode(true);
});
afterEach(() => {
  releaseTouches();
  setTouchMode(false);
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('a long press on a panel', () => {
  const setup = () => {
    const hud = el('div');
    fake(hud).id = 'hud';
    const button = el('button');
    hud.append(button);
    const seen: string[] = [];
    const panels = new PanelTouch();
    const tip = body().children.at(-1)!;
    const gameTip = el();
    gameTip.hidden = true;
    const tooltip = new Tooltip(gameTip);
    const menu = { isOpen: false };
    panels.attach({ menu, tooltip });
    const swallowed = () => send('click', fake(button)).stopped;
    return { hud, button: fake(button), seen, tip, tooltip, menu, swallowed };
  };

  it('is the right click the panel listens for, and eats the click that follows', () => {
    const t = setup();
    t.button.title = 'Never shown over a menu';
    t.button.addEventListener('contextmenu', (e) => {
      (e.preventDefault as () => void)();
      t.seen.push(`menu ${String(e.clientX)},${String(e.clientY)}`);
      t.menu.isOpen = true;
    });
    send('pointerdown', t.button);
    hold();
    send('pointerup', t.button);
    expect(t.seen).toEqual(['menu 100,100']);
    expect(t.tip.hidden).toBe(true);
    expect(t.swallowed()).toBe(true);
    expect(t.swallowed()).toBe(false);
  });

  it('comes from the pen of a tablet too, which has no right click', () => {
    mainPointer(true);
    const t = setup();
    t.button.addEventListener('contextmenu', () => t.seen.push('menu'));
    send('pointerdown', t.button, { pointerType: 'pen' });
    hold();
    expect(t.seen).toEqual(['menu']);
  });

  it('shows the hover text where there is no menu, in finger words, for a moment', () => {
    const t = setup();
    t.button.title = 'Hat (click to remove)';
    send('pointerdown', t.button);
    hold();
    expect([t.tip.hidden, t.tip.textContent]).toEqual([false, 'Hat (tap to remove)']);
    send('pointerup', t.button);
    expect(t.swallowed()).toBe(true);
    vi.advanceTimersByTime(TOUCH.tipLingerMs - 1);
    expect(t.tip.hidden).toBe(false);
    vi.advanceTimersByTime(1);
    expect(t.tip.hidden).toBe(true);
  });

  it('the next touch puts the text away', () => {
    const t = setup();
    t.button.title = 'Run';
    send('pointerdown', t.button);
    hold();
    send('pointerup', t.button);
    send('pointerdown', body());
    expect(t.tip.hidden).toBe(true);
  });

  it("brings up a panel's own hover text (a skill's XP)", () => {
    const t = setup();
    t.button.addEventListener('mousemove', () => t.tooltip.show({ action: 'Mining' }, 0, 0));
    send('pointerdown', t.button);
    hold();
    expect(t.tooltip.isOpen).toBe(true);
    send('pointerup', t.button);
    vi.advanceTimersByTime(TOUCH.tipLingerMs);
    expect(t.tooltip.isOpen).toBe(false);
  });

  it('on something with nothing more to say, a slow press still presses it', () => {
    const t = setup();
    send('pointerdown', t.button);
    hold();
    send('pointerup', t.button);
    expect(t.swallowed()).toBe(false);
  });

  it.each([
    ['the finger scrolled', 'pointermove', { clientY: 100 + TOUCH.slopPx + 1 }],
    ['the browser took the touch', 'pointercancel', {}],
    ['a second finger came down', 'pointerdown', { pointerId: 2 }],
  ])('does nothing once %s', (_why, type, more) => {
    const t = setup();
    t.button.title = 'Run';
    t.button.addEventListener('contextmenu', () => t.seen.push('menu'));
    send('pointerdown', t.button);
    send(type, t.button, more);
    hold();
    expect(t.seen).toEqual([]);
    expect(t.tip.hidden).toBe(true);
  });

  it('leaves the mouse, text fields and everything outside the panels alone', () => {
    const t = setup();
    t.button.addEventListener('contextmenu', () => t.seen.push('menu'));
    send('pointerdown', t.button, { pointerType: 'mouse' });
    hold();
    const field = el('input');
    t.hud.append(field);
    field.addEventListener('contextmenu', () => t.seen.push('field'));
    send('pointerdown', fake(field));
    hold();
    send('pointerdown', fake(el('canvas')));
    hold();
    expect(t.seen).toEqual([]);
  });

  it("drops the browser's own menu and made-up mouse moves, but only from a finger", () => {
    const t = setup();
    expect(send('contextmenu', t.button)).toEqual({ stopped: true, prevented: true });
    expect(send('mousemove', t.button).stopped).toBe(true);
    expect(send('contextmenu', t.button, { isTrusted: false }).stopped).toBe(false);
    setTouchMode(false);
    expect(send('contextmenu', t.button).stopped).toBe(false);
    expect(send('mousemove', t.button).stopped).toBe(false);
  });
});

describe('the menu', () => {
  const setup = (...actions: string[]) => {
    const root = el();
    root.hidden = true;
    const menu = new ContextMenu(root);
    const ran: string[] = [];
    menu.open(
      actions.map((action) => ({ action, run: () => ran.push(action) })),
      50,
      50,
    );
    const row = (i: number) => fake(root).querySelectorAll('.menu-row')[i];
    const lift = (target: FakeEl, over: FakeEl | null) => {
      Object.assign(document, { elementFromPoint: () => over });
      let prevented = false;
      target.fire('touchend', {
        changedTouches: [{ clientX: 0, clientY: 0 }],
        preventDefault: () => (prevented = true),
      });
      return prevented;
    };
    return { root: fake(root), menu, ran, row, lift };
  };

  it('stays when the finger that opened it lifts, wherever that is', () => {
    const t = setup('Mine', 'Examine');
    t.root.fire('pointerleave', { pointerType: 'touch' });
    t.lift(t.row(0), t.row(0)); // never pressed there
    expect([t.menu.isOpen, t.ran]).toEqual([true, []]);
  });

  it('a row is chosen on release, and only the row that was pressed', () => {
    const t = setup('Mine', 'Examine');
    t.row(1).fire('pointerdown', { pointerType: 'touch', button: 0 });
    expect(t.ran).toEqual([]);
    expect(t.lift(t.row(1), t.row(0))).toBe(false);
    t.row(1).fire('pointerdown', { pointerType: 'touch', button: 0 });
    expect(t.lift(t.row(1), t.row(1))).toBe(true); // no click on what is underneath
    expect([t.menu.isOpen, t.ran]).toEqual([false, ['Examine']]);
  });

  it('scrolling the list chooses nothing', () => {
    const t = setup('Mine', 'Examine');
    t.row(0).fire('pointerdown', { pointerType: 'touch', button: 0 });
    t.root.fire('pointercancel', { pointerType: 'touch' });
    t.lift(t.row(0), t.row(0));
    expect([t.menu.isOpen, t.ran]).toEqual([true, []]);
  });

  it('a tap outside closes it and does nothing else', () => {
    const t = setup('Mine');
    const button = fake(el('button'));
    send('pointerdown', button);
    expect(t.menu.isOpen).toBe(false);
    expect(send('click', button).stopped).toBe(true);
    // A mouse press outside still does its own work.
    t.menu.open([], 0, 0);
    send('pointerdown', button, { pointerType: 'mouse' });
    expect(t.menu.isOpen).toBe(false);
    expect(send('click', button).stopped).toBe(false);
  });

  it('a mouse still chooses on press and closes it by leaving', () => {
    const t = setup('Mine', 'Examine');
    t.row(0).fire('pointerdown', { pointerType: 'mouse', button: 2 });
    expect(t.ran).toEqual([]);
    t.row(0).fire('pointerdown', { pointerType: 'mouse', button: 0 });
    expect([t.menu.isOpen, t.ran]).toEqual([false, ['Mine']]);
    t.menu.open([], 0, 0);
    t.root.fire('pointerleave', { pointerType: 'mouse' });
    expect(t.menu.isOpen).toBe(false);
  });
});

describe('the inventory', () => {
  const items = [...content.items.values()].slice(0, 2).map((d) => d.id);
  const setup = () => {
    const moves: [number, number][] = [];
    const menus: MenuOption[][] = [];
    const inventory: Inventory = [
      { itemId: items[0], qty: 1 },
      { itemId: items[1], qty: 1 },
      null,
      null,
    ];
    const none = () => undefined;
    const panel = new InventoryPanel(content, (id) => id, new Tooltip(el()), 4, {
      examine: none,
      drop: none,
      move: (a, b) => moves.push([a, b]),
      use: none,
      select: none,
      selected: () => null,
      deposit: none,
      sell: none,
      canSell: () => true,
      value: none,
      openMenu: (options) => menus.push(options),
      mode: () => ({ kind: 'normal' }),
    });
    panel.update(inventory);
    const slots = fake(panel.el).querySelectorAll('.inv-slot');
    const names = () => slots.map((s) => String(s.children[0]?.alt ?? ''));
    const ghost = () => body().children.find((c) => c.className === 'touch-ghost');
    /** Presses `from` (at x 100) and moves to `to` (at x 160). */
    const drag = (from: number, to: number | null) => {
      const target = to === null ? null : slots[to];
      Object.assign(document, {
        elementFromPoint: (x: number) => (x === 100 ? slots[from] : target),
      });
      send('pointerdown', slots[from]);
      send('pointermove', slots[from], { clientX: 160 });
    };
    return { panel, slots, moves, names, ghost, drag };
  };

  it('a finger drags one slot onto another, shown at once', () => {
    const t = setup();
    const [a, b] = t.names();
    t.drag(0, 1);
    expect(t.ghost()).toBeDefined();
    expect(t.slots[1].classList.contains('drag-over')).toBe(true);
    send('pointerup', t.slots[0], { clientX: 160 });
    expect(t.moves).toEqual([[0, 1]]);
    expect(t.names().slice(0, 2)).toEqual([b, a]);
    expect(t.ghost()).toBeUndefined();
    expect(t.slots.some((s) => /drag/.test(s.className))).toBe(false);
    expect(send('click', t.slots[0]).stopped).toBe(true); // the drag is not also a tap
  });

  it('moves to an empty slot too; the same slot or none puts it back', () => {
    const t = setup();
    for (const to of [0, null, 3]) {
      t.drag(0, to);
      send('pointerup', t.slots[0], { clientX: 160 });
      expect(t.ghost()).toBeUndefined();
    }
    expect(t.moves).toEqual([[0, 3]]);
  });

  it('a second finger puts it back; the one left over may drag what is under it', () => {
    const t = setup();
    t.drag(0, 1);
    send('pointerdown', t.slots[1], { pointerId: 2, clientX: 160 });
    expect(t.ghost()).toBeUndefined();
    send('pointerup', t.slots[0], { clientX: 160 });
    send('pointermove', t.slots[1], { pointerId: 2, clientX: 100 });
    send('pointerup', t.slots[1], { pointerId: 2, clientX: 100 });
    expect(t.moves).toEqual([[1, 0]]);
  });

  it('a touch that is taken away moves nothing', () => {
    const t = setup();
    t.drag(0, 1);
    win().fire('blur');
    send('pointerup', t.slots[0], { clientX: 160 });
    expect([t.moves, t.ghost()]).toEqual([[], undefined]);
  });

  it('an empty slot, a tap and a held item drag nothing', () => {
    const t = setup();
    t.drag(2, 1);
    send('pointerup', t.slots[2], { clientX: 160 });
    send('pointerdown', t.slots[0]);
    send('pointerup', t.slots[0]);
    send('pointerdown', t.slots[0]);
    hold();
    send('pointermove', t.slots[0], { clientX: 160 });
    send('pointerup', t.slots[0], { clientX: 160 });
    expect([t.moves, t.ghost()]).toEqual([[], undefined]);
  });
});

describe('the minimap', () => {
  const setup = () => {
    const paint = new Proxy({}, { get: () => () => undefined, set: () => true });
    const root = el();
    const create = document.createElement.bind(document);
    document.createElement = ((tag: string) =>
      Object.assign(create(tag), {
        getContext: () => paint,
        clientWidth: UI.minimapSize,
        clientLeft: 4,
        clientTop: 4,
        getBoundingClientRect: () => ({ left: 10, top: 20 }),
      })) as typeof document.createElement;
    const walked: { x: number; y: number }[] = [];
    const map = new Minimap(root, content, {} as never, {
      walk: (t) => walked.push(t),
      faceNorth: () => undefined,
    });
    map.draw({
      playerX: 50.5,
      playerZ: 50.5,
      yaw: 0,
      npcs: [],
      groundItems: [],
      destination: null,
    });
    const el0 = fake(root).children[0];
    /** The middle of the map plus this many pixels. */
    const at = (dx: number) => ({
      clientX: 10 + 4 + UI.minimapSize / 2 + dx,
      clientY: 20 + 4 + UI.minimapSize / 2,
    });
    return { map: el0, walked, at };
  };

  it('walks on release, where a mouse click there would', () => {
    const t = setup();
    send('pointerdown', t.map, t.at(20));
    expect(t.walked).toEqual([]);
    send('pointerup', t.map, t.at(20));
    send('pointerdown', t.map, {
      pointerType: 'mouse',
      offsetX: UI.minimapSize / 2 + 20,
      offsetY: UI.minimapSize / 2,
    });
    expect(t.walked).toHaveLength(2);
    expect(t.walked[0]).toEqual(t.walked[1]);
    expect(t.walked[0].x).toBeGreaterThan(50);
  });

  it('two fingers zoom it, and walk nowhere', () => {
    const t = setup();
    const tile = () => {
      send('pointerdown', t.map, t.at(60));
      send('pointerup', t.map, t.at(60));
      return t.walked.at(-1)!.x;
    };
    const far = tile();
    send('pointerdown', t.map, t.at(-10));
    send('pointerdown', t.map, { ...t.at(10), pointerId: 2 });
    send('pointermove', t.map, { ...t.at(30), pointerId: 2 });
    send('pointerup', t.map, { ...t.at(30), pointerId: 2 });
    send('pointerup', t.map, t.at(-10));
    expect(t.walked).toHaveLength(1);
    expect(tile()).toBeLessThan(far); // closer in: the same spot is fewer tiles away
  });
});

describe('the trade window', () => {
  const offer: TradeOut = {
    stage: 'offer',
    with: 'Bot 1',
    mine: [],
    theirs: [],
    accepted: { me: false, them: false },
  };

  it('names the gesture in use, and waits for the click a finger makes later', () => {
    const host = el();
    const sent: unknown[] = [];
    const bag: Inventory = [{ itemId: [...content.items.keys()][0], qty: 5 }];
    const trade = new TradeWindow(
      host,
      content,
      (m) => sent.push(m),
      () => bag,
    );
    trade.update(offer);
    const text = () => fake(host).textContent;
    expect(text()).toContain('tap: offer 1, hold: all');
    setTouchMode(false);
    expect(text()).toContain('click: offer 1, right-click: all');
    setTouchMode(true);

    const box = fake(host).children[0];
    const row = () =>
      fake(host)
        .all()
        .filter((e) => e.tag === 'li')[0];
    const pressed = row();
    box.fire('pointerdown', { pointerType: 'touch' });
    win().fire('pointerup', { pointerType: 'touch' });
    bag[0]!.qty = 4;
    trade.refresh();
    vi.advanceTimersByTime(TOUCH.clickWaitMs - 1);
    expect(row()).toBe(pressed); // still there for the click
    vi.advanceTimersByTime(1);
    expect(row()).not.toBe(pressed);
    row().fire('contextmenu');
    expect(sent).toEqual([{ op: 'offer', slot: 0, qty: 'all' }]);
  });
});

describe('the quick-chat menu', () => {
  const setup = (top: number) => {
    const button = el('button');
    button.getBoundingClientRect = () => ({ top, left: 10 }) as DOMRect;
    const quick = new QuickChatMenu(content, () => undefined);
    quick.open(button);
    return { quick, menu: () => body().querySelector('.quickchat-menu') };
  };

  it('is no taller than the room above its button, so its first rows can be reached', () => {
    expect(setup(180).menu()!.style.maxHeight).toContain('172px');
  });

  it('goes when a finger lands elsewhere, with or without a click after it', () => {
    const t = setup(180);
    vi.advanceTimersByTime(1);
    send('pointerdown', t.menu()!);
    expect(t.menu()).not.toBeNull();
    send('pointerdown', doc(), { pointerType: 'mouse' }); // a mouse closes it with its click
    expect(t.menu()).not.toBeNull();
    send('pointerdown', doc());
    expect(t.menu()).toBeNull();
  });
});

describe('wording', () => {
  it('turns mouse words into finger words, and leaves the rest', () => {
    for (const [mouse, finger] of [
      ['Click to continue', 'Tap to continue'],
      [
        'Tip: right-click anything to see every option.',
        'Tip: long-press anything to see every option.',
      ],
      ['Right-click to buy.', 'Long-press to buy.'],
      ['Left-click moves 5', 'Tap moves 5'],
      ['Menu (Esc)', 'Menu'],
      ['Inventory (F4)', 'Inventory'],
      ['The Power Cell clicks into place.', 'The Power Cell clicks into place.'],
      ['Bitcoin (BTC)', 'Bitcoin (BTC)'],
    ])
      expect(touchWords(mouse)).toBe(finger);
  });

  it('reaches what NPCs say', () => {
    const say = () => {
      const host = el();
      new DialogueBox(
        host,
        () => undefined,
        () => undefined,
      ).update({ key: 'a', speaker: 'S', text: 'Click me.' });
      return fake(host).textContent;
    };
    expect(say()).toContain('Tap me.');
    setTouchMode(false);
    expect(say()).toContain('Click me.');
  });
});

describe('finger or mouse', () => {
  it('starts from the device and follows what is used last', () => {
    setTouchMode(false);
    mainPointer(true);
    const on = () => body()['data-touch'];
    watchTouchMode();
    expect(on()).toBe(true);
    send('pointermove', body(), { pointerType: 'mouse' });
    expect(on()).toBe(false);
    send('pointerdown', body());
    expect(on()).toBe(true);
    // The controller's made-up mouse events change nothing.
    send('pointerdown', body(), { pointerType: 'mouse', isTrusted: false });
    expect(on()).toBe(true);
  });

  it('a pen is a mouse on a computer, and a finger on a phone or tablet', () => {
    mainPointer(false);
    watchTouchMode();
    const on = () => body()['data-touch'];
    send('pointerdown', body());
    send('pointermove', body(), { pointerType: 'pen' });
    expect(on()).toBe(false);
    mainPointer(true);
    send('pointermove', body(), { pointerType: 'pen' });
    expect(on()).toBe(true);
  });
});

describe('the first-time hint', () => {
  let stored: Map<string, string>;
  const hints = () => body().children.filter((c) => c.className === 'touch-hint');
  beforeEach(() => {
    stored = new Map();
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => stored.get(k) ?? null,
      setItem: (k: string, v: string) => stored.set(k, v),
    });
  });

  it('shows once per browser, and OK closes it', () => {
    showTouchHint();
    const [hint] = hints();
    expect(hint.textContent).toContain(TOUCH_HINT);
    hint.children[1].fire('click');
    expect(hints()).toHaveLength(0);
    showTouchHint();
    expect(hints()).toHaveLength(0);
  });

  it('waits for the first touch of a mouse player, and leaves with the mouse', () => {
    setTouchMode(false);
    showTouchHint();
    expect([hints().length, stored.size]).toEqual([0, 0]);
    setTouchMode(true);
    expect(hints()).toHaveLength(1);
    setTouchMode(false);
    expect(hints()).toHaveLength(0);
    setTouchMode(true);
    expect(hints()).toHaveLength(0);
  });

  it('still shows when storage is blocked', () => {
    vi.stubGlobal('localStorage', {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('blocked');
      },
    });
    showTouchHint();
    expect(hints()).toHaveLength(1);
  });
});
