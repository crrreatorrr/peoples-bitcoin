/** The phone layout's arithmetic, the drawer and the chat strip. */
import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ViewShift } from '../src/render/lowres';
import { Chat, type OnlineChat } from '../src/ui/chat';
import {
  isKeyboardResize,
  keyboardInset,
  layoutFor,
  PhoneScreen,
  worldCentre,
  type Cover,
} from '../src/ui/phoneLayout';
import { SidePanel, type TabDef } from '../src/ui/sidepanel';
import { el, fake, fakeDom } from './domFakes';

beforeEach(fakeDom);
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('which layout a screen gets', () => {
  it('a mouse on an ordinary window keeps the desktop layout', () => {
    for (const [w, h] of [
      [1280, 720],
      [1024, 560],
      [800, 600],
      [760, 500],
    ])
      expect(layoutFor(w, h, false), `${w}x${h}`).toBe('off');
  });

  it('phones held upright get the bottom drawer, on their side the side drawer', () => {
    for (const [w, h] of [
      [390, 844],
      [360, 640],
      [320, 568],
      [430, 932],
    ]) {
      expect(layoutFor(w, h, true), `${w}x${h}`).toBe('bottom');
      expect(layoutFor(h, w, true), `${h}x${w}`).toBe('side');
    }
  });

  it('tablets get the side drawer both ways', () => {
    expect(layoutFor(768, 1024, true)).toBe('side');
    expect(layoutFor(1024, 768, true)).toBe('side');
  });

  it('a tiny desktop window gets it too', () => {
    expect(layoutFor(390, 844, false)).toBe('bottom');
    expect(layoutFor(568, 320, false)).toBe('side');
    expect(layoutFor(500, 300, false)).toBe('side');
  });
});

describe('the on-screen keyboard', () => {
  it('leaves the panels where they are until the press that puts it away has landed', () => {
    vi.useFakeTimers();
    const root = Object.assign(el('html'), { clientWidth: 390 });
    Object.defineProperty(root, 'clientHeight', { value: 844 });
    const kb: string[] = [];
    Object.assign(root.style, {
      setProperty: (name: string, value: string) => name === '--kb' && kb.push(value),
    });
    const line = Object.assign(el('input'), {
      tagName: 'INPUT',
      type: 'text',
      scrollIntoView() {},
    });
    const coarse = { matches: true, addEventListener() {} };
    Object.assign(document, { documentElement: root, activeElement: line });
    Object.assign(window, {
      scrollY: 0,
      matchMedia: () => coarse,
      visualViewport: Object.assign(el(), { height: 464, offsetTop: 0, scale: 1 }),
    });
    vi.stubGlobal(
      'MutationObserver',
      class {
        observe(): void {}
      },
    );
    new PhoneScreen().start();
    expect(kb.at(-1)).toBe('380px');

    // Android gives a pressed button the focus before its click: moved now, it would miss it.
    Object.assign(document, { activeElement: Object.assign(el('button'), { tagName: 'BUTTON' }) });
    fake(document).fire('focusout');
    fake(document).fire('focusin');
    expect(kb.at(-1)).toBe('380px');
    vi.runAllTimers();
    expect(kb.at(-1)).toBe('0px');
  });

  it('is as tall as what it hides of the page', () => {
    // iOS: the page keeps its size, the visible part shrinks and may slide down.
    expect(keyboardInset(844, { height: 508, offsetTop: 0, scale: 1 }, true)).toBe(336);
    expect(keyboardInset(844, { height: 508, offsetTop: 100, scale: 1 }, true)).toBe(236);
  });
  it('is nothing when no text field has focus, when it is closed, or while zoomed in', () => {
    const shut = { height: 844, offsetTop: 0, scale: 1 };
    expect(keyboardInset(844, { ...shut, height: 508 }, false)).toBe(0);
    expect(keyboardInset(844, shut, true)).toBe(0);
    expect(keyboardInset(844, { height: 850, offsetTop: 0, scale: 1 }, true)).toBe(0);
    expect(keyboardInset(844, { height: 422, offsetTop: 100, scale: 2 }, true)).toBe(0);
    expect(keyboardInset(844, null, true)).toBe(0);
  });
  it('a browser that shrinks the page for it is told from a turned phone', () => {
    const upright = { width: 390, height: 844 };
    expect(isKeyboardResize(upright, { width: 390, height: 508 }, true)).toBe(true);
    expect(isKeyboardResize(upright, { width: 390, height: 508 }, false)).toBe(false);
    expect(isKeyboardResize(upright, { width: 844, height: 390 }, true)).toBe(false);
    expect(isKeyboardResize(upright, { width: 390, height: 800 }, true)).toBe(false); // address bar
  });
});

describe('where the player stands on the screen', () => {
  const cover = (over: Partial<Cover> = {}): Cover => ({
    side: 390,
    bottom: 844,
    map: null,
    window: null,
    ...over,
  });
  it('is the middle with nothing in the way', () => {
    expect(worldCentre(390, 844, cover())).toEqual({ x: 195, y: 422 });
  });
  it('is above an open bottom drawer and below the map', () => {
    const map = { left: 170, right: 386, top: 4, bottom: 150 };
    const at = worldCentre(390, 844, cover({ bottom: 500, map }));
    expect(at).toEqual({ x: 195, y: 325 });
  });
  it('is left of a side drawer', () => {
    const map = { left: 380, right: 590, top: 4, bottom: 120 };
    expect(worldCentre(844, 390, cover({ side: 594, bottom: 340, map }))).toEqual({
      x: 297,
      y: 170,
    });
    // On the smallest phone the orbs hang over the middle: below them.
    const small = { left: 110, right: 312, top: 4, bottom: 100 };
    expect(worldCentre(568, 320, cover({ side: 316, bottom: 276, map: small }))).toEqual({
      x: 158,
      y: 188,
    });
  });
  it('makes room for a window where there is any', () => {
    const top = { left: 4, right: 386, top: 4, bottom: 400 };
    expect(worldCentre(390, 844, cover({ bottom: 750, window: top })).y).toBe(575);
    const left = { left: 4, right: 384, top: 4, bottom: 340 };
    expect(worldCentre(844, 390, cover({ side: 794, bottom: 390, window: left })).x).toBe(589);
    // The bank fills all there is: no use moving.
    const full = { left: 4, right: 386, top: 4, bottom: 480 };
    expect(worldCentre(390, 844, cover({ bottom: 500, window: full })).y).toBe(250);
  });
});

describe('the view shift', () => {
  const [w, h] = [390, 844];
  const setup = () => {
    const camera = new THREE.PerspectiveCamera(45, w / h, 0.1, 100);
    camera.position.set(0, 8, 6);
    camera.lookAt(0, 0, 0);
    /** Where the player, whom the camera looks at, is drawn. */
    const player = () => {
      camera.updateMatrixWorld();
      const at = new THREE.Vector3(0, 0, 0).project(camera);
      return [((at.x + 1) / 2) * w, ((1 - at.y) / 2) * h].map(Math.round);
    };
    return { camera, player, shift: new ViewShift() };
  };

  it('puts the player where the layout wants them, and back in the middle', () => {
    const t = setup();
    expect(t.player()).toEqual([195, 422]);
    t.shift.aim({ x: 150, y: 260 }, w, h);
    t.shift.update(t.camera, w, h, Infinity);
    expect(t.player()).toEqual([150, 260]);
    t.shift.aim(null, w, h);
    t.shift.update(t.camera, w, h, Infinity);
    expect(t.player()).toEqual([195, 422]);
    expect(t.camera.view?.enabled).toBe(false);
  });

  it('stays put when the clock steps back, as in the first frame of a busy start', () => {
    const t = setup();
    t.shift.aim({ x: 195, y: 260 }, w, h);
    t.shift.update(t.camera, w, h, -0.5);
    expect(t.player()).toEqual([195, 422]);
    t.shift.update(t.camera, w, h, 1 / 60);
    const [, y] = t.player();
    expect(y).toBeLessThan(422);
    expect(y).toBeGreaterThan(260);
  });

  it('slides there over a few frames, and arrives', () => {
    const t = setup();
    t.shift.aim({ x: 195, y: 260 }, w, h);
    t.shift.update(t.camera, w, h, 1 / 60);
    const [, y] = t.player();
    expect(y).toBeLessThan(422);
    expect(y).toBeGreaterThan(260);
    for (let i = 0; i < 120; i++) t.shift.update(t.camera, w, h, 1 / 60);
    expect(t.player()).toEqual([195, 260]);
  });
});

describe('the side panel as a drawer', () => {
  const setup = () => {
    const tab = (id: string): TabDef => ({ id, icon: id, title: id, content: el() });
    const root = el();
    const panel = new SidePanel(
      root,
      ['combat', 'skills', 'quests', 'inventory'].map(tab),
      ['e', 'f', 'g'].map(tab),
    );
    panel.select('inventory', false);
    const press = (id: string) =>
      fake(root)
        .querySelectorAll('.tab-btn')
        .find((b) => b.title === id)!
        .fire('click');
    return { root, panel, press, shut: () => fake(root).classList.contains('closed') };
  };

  it('on a computer nothing opens or closes', () => {
    const t = setup();
    t.press('inventory');
    expect(t.panel.isOpen).toBe(true);
    expect(t.shut()).toBe(false);
  });

  it('starts closed; a tab opens it, another switches, the same one closes it', () => {
    const t = setup();
    const seen: boolean[] = [];
    t.panel.onDrawer = () => seen.push(t.panel.isOpen);
    t.panel.setDrawer(true);
    expect(t.shut()).toBe(true);
    t.press('inventory');
    expect(t.shut()).toBe(false);
    t.press('skills');
    expect([t.panel.currentId, t.panel.isOpen]).toEqual(['skills', true]);
    t.press('skills');
    expect(t.shut()).toBe(true);
    expect(seen).toEqual([false, true, false]);
    t.panel.setDrawer(false);
    expect(t.shut()).toBe(false);
  });

  it('a key, the controller or "More settings" opens the tab it names, never closes it', () => {
    const t = setup();
    t.panel.setDrawer(true);
    t.panel.select('combat');
    t.panel.select('combat');
    expect([t.panel.currentId, t.panel.isOpen]).toEqual(['combat', true]);
  });

  it('Esc puts it away on a phone, and goes to Inventory on a computer', () => {
    const t = setup();
    t.panel.select('combat');
    expect(t.panel.atRest).toBe(false);
    t.panel.rest();
    expect([t.panel.currentId, t.panel.atRest]).toEqual(['inventory', true]);
    t.panel.setDrawer(true);
    t.panel.select('combat');
    expect(t.panel.atRest).toBe(false);
    t.panel.rest();
    expect([t.shut(), t.panel.atRest]).toEqual([true, true]);
  });

  it('the bank and the shops bring the inventory, and leave the drawer as it was', () => {
    const t = setup();
    t.panel.setDrawer(true);
    t.panel.needInventory(true);
    expect([t.panel.currentId, t.panel.isOpen]).toEqual(['inventory', true]);
    t.panel.needInventory(true);
    t.panel.needInventory(false);
    expect(t.shut()).toBe(true);
    t.panel.select('combat');
    t.panel.needInventory(true);
    expect(t.panel.currentId).toBe('inventory');
    t.panel.needInventory(false);
    expect([t.panel.currentId, t.panel.isOpen]).toEqual(['combat', true]);
    // The player put it away meanwhile: it stays away.
    t.panel.needInventory(true);
    t.press('inventory');
    t.panel.needInventory(false);
    expect(t.shut()).toBe(true);
    // A window made narrow with the bank open: the game asks each frame, and gets the drawer.
    t.panel.setDrawer(false);
    t.panel.needInventory(true);
    t.panel.setDrawer(true);
    t.panel.needInventory(true);
    expect([t.panel.currentId, t.panel.isOpen]).toEqual(['inventory', true]);
    t.panel.needInventory(false);
    expect(t.shut()).toBe(true);
    // A computer shows the panel all the time: nothing moves.
    t.panel.setDrawer(false);
    t.panel.select('combat');
    t.panel.needInventory(true);
    expect(t.panel.currentId).toBe('combat');
  });
});

describe('the drawer makes way for the chat', () => {
  const setup = () => {
    const tab = (id: string): TabDef => ({ id, icon: id, title: id, content: el() });
    const panel = new SidePanel(
      el(),
      ['combat', 'skills', 'quests', 'inventory'].map(tab),
      ['e', 'f', 'g'].map(tab),
    );
    panel.select('inventory', false);
    panel.setDrawer(true);
    return { panel, shows: () => (panel.isOpen ? panel.currentId : null) };
  };

  it('and comes back as it was', () => {
    const t = setup();
    t.panel.makeWay();
    t.panel.comeBack();
    expect(t.shows()).toBeNull(); // it was closed
    t.panel.select('combat');
    t.panel.makeWay();
    expect(t.shows()).toBeNull();
    t.panel.comeBack();
    expect(t.shows()).toBe('combat');
    // Opened meanwhile, by a tab: there is nothing left to bring back.
    t.panel.makeWay();
    t.panel.select('skills');
    t.panel.rest();
    t.panel.comeBack();
    expect(t.shows()).toBeNull();
  });

  it('also when the bank opens or closes behind the chat', () => {
    const t = setup();
    t.panel.needInventory(true); // it was closed before the bank
    t.panel.makeWay();
    t.panel.needInventory(false);
    t.panel.comeBack();
    expect(t.shows()).toBeNull();

    t.panel.select('combat');
    t.panel.needInventory(true);
    t.panel.makeWay();
    t.panel.needInventory(false);
    t.panel.comeBack();
    expect(t.shows()).toBe('combat');

    t.panel.makeWay();
    t.panel.needInventory(true);
    expect(t.shows()).toBe('inventory');
    t.panel.needInventory(false);
    expect(t.shows()).toBe('combat');
  });
});

describe('chat on a touch screen', () => {
  const setup = () => {
    const sent: string[] = [];
    const root = el();
    const chat = new Chat(root, 'Me', (t) => sent.push(`public:${t}`));
    const hooks: OnlineChat = {
      pm: (to, text) => sent.push(`pm:${to}:${text}`),
      reply: (text) => sent.push(`reply:${text}`),
      filters: () => undefined,
      quickChat: () => undefined,
      knownNames: () => ['Bot 1'],
    };
    chat.goOnline(hooks, 'Me');
    const q = (s: string) => fake(root).querySelector(s)!;
    return { sent, root, chat, q, input: fake(chat.input) };
  };

  it('keeps the newest line in view when a turn or the keyboard resizes the log', () => {
    let resized = () => {};
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(callback: () => void) {
          resized = callback;
        }
        observe(): void {}
      },
    );
    const { chat, q } = setup();
    chat.setCompact(true);
    for (let i = 0; i < 20; i++) chat.add(`line ${i}`, 'game');
    const log = q('.chat-log');
    let height = 60;
    Object.defineProperty(log, 'clientHeight', { get: () => height });
    log.fire('scroll');

    height = 20; // the keyboard opened
    log.scrollTop = 40;
    resized();
    expect(log.scrollTop).toBe(log.scrollHeight);

    log.scrollTop = 5; // reading back: stay there
    log.fire('scroll');
    height = 40;
    resized();
    expect(log.scrollTop).toBe(5);

    // Lines are added and the tabs grow in one frame: the browser tells of the scrolling first.
    chat.add('typed', 'hint');
    log.fire('scroll');
    height = 30;
    log.scrollTop = 60;
    log.fire('scroll');
    resized();
    expect(log.scrollTop).toBe(log.scrollHeight);
  });

  it('goes on with the newest line when the strip closes after the player read back', () => {
    let resized = () => {};
    vi.stubGlobal(
      'ResizeObserver',
      class {
        constructor(callback: () => void) {
          resized = callback;
        }
        observe(): void {}
      },
    );
    const { chat, q } = setup();
    const log = q('.chat-log');
    let height = 60;
    Object.defineProperty(log, 'clientHeight', { get: () => height });
    /** The log gets another height: the browser tells of the scrolling first, then of the size. */
    const becomes = (next: number) => {
      height = next;
      log.fire('scroll');
      resized();
    };
    const readBack = () => {
      log.scrollTop = 5;
      log.fire('scroll');
    };
    chat.setCompact(true);
    for (let i = 0; i < 20; i++) chat.add(`line ${i}`, 'game');
    becomes(60);

    // Opened, read back, closed; then the phone is turned.
    q('.chat-toggle').fire('click');
    becomes(100);
    readBack();
    q('.chat-toggle').fire('click');
    becomes(50);
    log.scrollTop = 40; // the turn wraps the lines, so the strip is no longer at its end
    becomes(30);
    expect(log.scrollTop).toBe(log.scrollHeight);

    // The same when the phone layout itself ends, as on a tablet that is turned.
    readBack();
    chat.setCompact(false);
    becomes(90);
    log.scrollTop = 40;
    becomes(70);
    expect(log.scrollTop).toBe(log.scrollHeight);
  });

  it('has a Send button that does what Enter does', () => {
    const t = setup();
    t.input.value = 'hello';
    t.input.focus();
    t.q('.chat-send').fire('click');
    expect(t.sent).toEqual(['public:hello']);
    expect([t.input.value, t.input.focused]).toEqual(['', false]);
    // A line that is not sent stays, with the keyboard.
    t.input.value = '/m Bob';
    t.input.focus();
    t.q('.chat-send').fire('click');
    expect([t.input.value, t.input.focused]).toEqual(['/m Bob', true]);
  });

  it('pressing Send does not take focus from the line first', () => {
    const t = setup();
    let kept = false;
    t.q('.chat-send').fire('pointerdown', { preventDefault: () => (kept = true) });
    expect(kept).toBe(true);
  });

  it('Enter that picks a word in an input method does not send', () => {
    const t = setup();
    t.input.value = 'konnichiwa';
    t.input.fire('keydown', { key: 'Enter', isComposing: true });
    expect(t.sent).toEqual([]);
  });

  it('a private message is answered by tapping it', () => {
    const t = setup();
    t.chat.setCompact(true);
    t.chat.add('psst', 'private', 'From Bot 1 (world 2)', false, 'Bot 1');
    t.chat.add('hello all', 'public', 'Bot 1');
    const lines = fake(t.root).querySelectorAll('.chat-line');
    lines[1].fire('click');
    expect(t.input.focused).toBe(false);
    lines[0].fire('click');
    expect(t.input.focused).toBe(true);
    expect(t.input.value).toBe('/m "Bot 1" ');
    // Another name replaces a line nothing was added to, or the answer goes to the wrong player.
    t.chat.add('hey', 'private', 'From Eve', false, 'Eve');
    fake(t.root).querySelectorAll('.chat-line')[2].fire('click');
    expect(t.input.value).toBe('/m Eve ');
    // What was being typed is not thrown away.
    t.input.value = 'hello eve';
    lines[0].fire('click');
    expect(t.input.value).toBe('hello eve');
  });

  it('with a mouse a click on a private message does nothing, as before', () => {
    const t = setup();
    t.chat.add('psst', 'private', 'From Bot 1 (world 2)', false, 'Bot 1');
    const line = fake(t.root).querySelector('.chat-line')!;
    line.fire('click');
    expect([t.input.focused, t.input.value, line.title]).toEqual([false, '', '']);
  });

  it('is a strip until it is tapped or typed in, and closes from its button', () => {
    const t = setup();
    const open = () => fake(t.root).classList.contains('open');
    const seen: boolean[] = [];
    t.chat.onOpen = (on) => seen.push(on);
    t.chat.setCompact(true);
    expect([fake(t.root).classList.contains('compact'), open()]).toEqual([true, false]);
    t.q('.chat-toggle').fire('click');
    expect(open()).toBe(true);
    t.q('.chat-toggle').fire('click');
    expect(open()).toBe(false);
    t.input.fire('focus');
    expect(open()).toBe(true);
    t.chat.close();
    expect(open()).toBe(false);
    expect(seen).toEqual([true, false, true, false]);
    // Text on its way is not thrown away.
    t.chat.setCompact(false);
    expect(fake(t.root).classList.contains('compact')).toBe(false);
  });
});
