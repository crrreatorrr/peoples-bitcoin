import { devices, expect, test, type Page } from 'playwright/test';
import type { GameState } from '../src/sim/state';
import { guard } from './netguard';

/**
 * The phone layout (src/ui/phoneLayout.ts, src/ui/phone.css) in Chromium's phone emulation, at the
 * sizes it is made for: everything on the screen, big enough for a finger, and closable. The
 * arithmetic behind it is in tests/phone-layout.test.ts, the graphics levels in tests/quality.test.ts.
 */
const { userAgent } = devices['Pixel 7'];
const SIZES = [
  { width: 390, height: 844 },
  { width: 844, height: 390 },
  { width: 360, height: 640 },
  { width: 320, height: 568 },
];
/** 44 px, or 40 where seven or more stand in a row on the narrowest phones. */
const TARGET = 40;

test.use({ userAgent, viewport: SIZES[0], isMobile: true, hasTouch: true });

async function playOffline(page: Page): Promise<void> {
  await page.goto('');
  const office = page.locator('.world-select .floor-office');
  await expect(office).toBeEnabled({ timeout: 90_000 });
  await office.tap();
  await page.waitForFunction(() => !!window.__game, null, { timeout: 120_000 });
  const hint = page.locator('.touch-hint button');
  if (await hint.count()) await hint.tap();
}

async function eachSize(page: Page, check: (name: string) => Promise<void>): Promise<void> {
  for (const size of SIZES) {
    await page.setViewportSize(size);
    // The size is there at once; the layout follows with the resize event, a frame later.
    const settled = () =>
      page.evaluate(() => ({
        width: document.querySelector('#viewport')!.clientWidth,
        side: document.documentElement.classList.contains('phone-side'),
      }));
    await expect.poll(settled).toEqual({ width: size.width, side: size.width > size.height });
    await check(`${size.width}x${size.height}`);
  }
}

/** The page has drawn since the last step, so its layout and size observers have had their turn. */
const drawn = (page: Page): Promise<void> =>
  page.evaluate(
    () =>
      new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))),
  );

/**
 * What is wrong with the controls inside `root`: off the screen, under something else, or too
 * small. One that has to be scrolled to inside its own window is brought into view first.
 */
const faults = (page: Page, root: string, min = TARGET): Promise<string[]> =>
  page.evaluate(
    ({ root, min }) => {
      const CONTROLS =
        'button, .orb, .inv-slot, .bank-slot, .equip-slot:not(.equip-unused), .skill-cell, .terminal-item, .friends-list li, .menu-row';
      const wrong: string[] = [];
      for (const box of document.querySelectorAll<HTMLElement>(root)) {
        if (box.getClientRects().length === 0) continue;
        for (const el of box.querySelectorAll<HTMLElement>(CONTROLS)) {
          if (el.getClientRects().length === 0 || el.matches(':disabled')) continue;
          if (getComputedStyle(el).opacity === '0') continue;
          const name = `${el.className || el.tagName} "${(el.textContent ?? '').slice(0, 20)}"`;
          let r = el.getBoundingClientRect();
          if (r.top < 0 || r.bottom > innerHeight || r.left < 0 || r.right > innerWidth) {
            el.scrollIntoView({ block: 'nearest', inline: 'nearest' });
            r = el.getBoundingClientRect();
          }
          if (r.left < -1 || r.top < -1 || r.right > innerWidth + 1 || r.bottom > innerHeight + 1)
            wrong.push(`${name} is off the screen`);
          if (Math.round(r.width) < min || Math.round(r.height) < min)
            wrong.push(`${name} is ${Math.round(r.width)}x${Math.round(r.height)}`);
        }
      }
      return wrong;
    },
    { root, min },
  );

/** The rectangle of the first visible match. */
const rect = (page: Page, selector: string) =>
  page.locator(selector).first().boundingBox({ timeout: 10_000 });

interface Picks {
  pick(x: number, y: number): { entityIds: string[]; tile: { x: number; y: number } | null };
}

type Tapped = ReturnType<Picks['pick']>;

const setInterface = (page: Page, value: unknown) =>
  page.evaluate((v) => {
    window.__game!.state.player.interface = v as never;
  }, value);

/** Chromium's emulation has no keyboard: shrink the visible part of the page by its height. */
const setKeyboard = (page: Page, height: number) =>
  page.evaluate((h) => {
    const area = window.visualViewport!;
    Object.defineProperty(area, 'height', { configurable: true, get: () => innerHeight - h });
    area.dispatchEvent(new Event('resize'));
  }, height);

/** With the keyboard up, the chat then has room for its line and a little of the log only. */
const onItsSide = (page: Page) => page.viewportSize()!.width > page.viewportSize()!.height;

test.beforeEach(async ({ context }) => {
  await guard(context);
});

test('world select and the settings desk fit a phone', async ({ page }) => {
  await page.goto('');
  await expect(page.locator('.world-select .floor-office')).toBeEnabled({ timeout: 90_000 });
  await eachSize(page, async (size) => {
    expect(await faults(page, '.exchange-floor'), `world select at ${size}`).toEqual([]);
  });
  await page.locator('.floor-settings').tap();
  await eachSize(page, async (size) => {
    expect(await faults(page, '.exchange-desk'), `settings at ${size}`).toEqual([]);
    await expect(page.locator('.desk-back')).toBeInViewport();
  });
});

test('the drawer opens and closes, and everything stays in reach', async ({ page }) => {
  await playOffline(page);
  const drawer = page.locator('.tab-body');
  const tab = (i: number) => page.locator('.tab-btn').nth(i);
  await eachSize(page, async (size) => {
    await expect(drawer, `${size}: starts closed`).toBeHidden();
    // Nothing takes focus on its own: that would bring up the keyboard.
    expect(await page.evaluate(() => document.activeElement?.tagName)).not.toBe('INPUT');
    for (let i = 0; i < 7; i++) {
      await tab(i).tap();
      await expect(drawer).toBeVisible();
      expect(await faults(page, '#sidepanel, #orbs'), `${size}, tab ${i}`).toEqual([]);
      const text = await page.evaluate(() =>
        [...document.querySelectorAll('#hud *')]
          .filter((el) => el.getClientRects().length > 0 && el.childElementCount === 0)
          .filter((el) => el.textContent!.trim() && parseFloat(getComputedStyle(el).fontSize) < 12)
          .map((el) => `${el.className}: ${el.textContent}`),
      );
      expect(text, `${size}: text under 12px`).toEqual([]);
    }
    await tab(6).tap();
    await expect(drawer, `${size}: the open tab closes it`).toBeHidden();
  });
});

test('turned upright with both open, the drawer waits for the chat', async ({ page }) => {
  await playOffline(page);
  const [drawer, chat] = [page.locator('.tab-body'), page.locator('.chat-tabs')];
  await page.setViewportSize(SIZES[1]);
  await page.locator('.tab-btn').nth(3).tap();
  await page.locator('.chat-toggle').tap();
  await expect(drawer).toBeVisible();
  await expect(chat).toBeVisible();
  await page.setViewportSize(SIZES[0]);
  await expect(drawer).toBeHidden();
  await expect(chat).toBeVisible();
  await page.locator('.chat-toggle').tap();
  await expect(chat).toBeHidden();
  await expect(drawer).toBeVisible();
});

test('quick chat has room above its button, even from behind the keyboard', async ({
  page,
  context,
}) => {
  await page.goto('?net=loopback&bots=1&chat=0');
  await page.waitForFunction(
    () => !!(window.__game as unknown as { online?: unknown })?.online,
    null,
    { timeout: 120_000 },
  );
  await page.locator('.touch-hint button').tap();
  const menu = page.locator('.quickchat-menu');
  await eachSize(page, async (size) => {
    await page.locator('.chat-toggle').tap();
    await page.locator('.chat-input').tap();
    await setKeyboard(page, Math.round(page.viewportSize()!.height * 0.45));
    if (onItsSide(page)) {
      await expect(page.locator('.chat-quick'), `${size}: no room yet`).toBeHidden();
      await setKeyboard(page, 0);
    }
    await page.locator('.chat-quick').tap();
    await expect(menu).toBeVisible();
    await setKeyboard(page, 0);
    await expect(menu.locator('button').first()).toBeInViewport({ ratio: 1 });
    const [box, button] = [await rect(page, '.quickchat-menu'), await rect(page, '.chat-quick')];
    expect(box!.height, `${size}: three rows at least`).toBeGreaterThanOrEqual(3 * TARGET);
    expect(box!.y + box!.height, `${size}: above its button`).toBeLessThanOrEqual(button!.y);
    // The longest list, every skill: it starts at its first row and scrolls to its last.
    await menu.getByText('About me').tap();
    await menu.getByText('My … level is ….').tap();
    await expect(menu.locator('button').first()).toBeInViewport({ ratio: 1 });
    expect(await faults(page, '.quickchat-menu'), size).toEqual([]);
    await menu.getByText('‹ Back').tap();
    await menu.getByText('Close').tap();
    await page.locator('.chat-toggle').tap();
  });

  // A finger on the world closes the menu as it lands: iOS sends no click there.
  await page.locator('.chat-toggle').tap();
  await page.locator('.chat-quick').tap();
  await expect(menu).toBeVisible();
  const spot = await page.evaluate(() => {
    for (let y = 60; y < innerHeight; y += 10)
      for (let x = 10; x < innerWidth; x += 10)
        if (document.elementFromPoint(x, y)?.classList.contains('game-canvas')) return { x, y };
    throw new Error('no world in sight');
  });
  const cdp = await context.newCDPSession(page);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [spot] });
  await expect(menu).toHaveCount(0);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] });
});

test('the player stays in view beside an open drawer', async ({ page }) => {
  await playOffline(page);
  await eachSize(page, async (size) => {
    await page.locator('.tab-btn').nth(3).tap();
    await drawn(page); // only then does the page report what the drawer covers
    await page.evaluate(() => window.__game!.advance(1500));
    const covered = await page.evaluate(() => {
      const { view, cam, renderer } = window.__game as unknown as {
        view(): {
          entities: {
            playerPosition: unknown;
            toScreen(at: unknown, h: number, c: unknown, el: unknown): { x: number; y: number };
          };
        };
        cam: { camera: unknown };
        renderer: { domElement: HTMLElement };
      };
      const { entities } = view();
      const at = entities.toScreen(entities.playerPosition, 0.9, cam.camera, renderer.domElement);
      const top = document.elementFromPoint(at.x, at.y);
      return top === renderer.domElement ? null : `${at.x},${at.y} is under ${top?.className}`;
    });
    expect(covered, size).toBeNull();
    await page.locator('.tab-btn').nth(3).tap();
  });
});

test('windows fit, scroll inside, and always show how to close them', async ({ page }) => {
  await playOffline(page);
  await page.evaluate(() => {
    const { state, content } = window.__game as unknown as {
      state: GameState;
      content: { items: Map<string, unknown> };
    };
    const ids = [...content.items.keys()];
    state.player.inventory = state.player.inventory.map((_, i) => ({ itemId: ids[i], qty: 1 }));
    state.player.bank = ids.slice(0, 60).map((itemId) => ({ itemId, qty: 5 }));
    state.player.currencies.tickets = 12_345_678; // a long wallet line
  });
  // The guide and the journal open from their own tab, whose drawer stays open under them.
  const [skills, quests] = [1, 2].map((i) => page.locator('.tab-btn').nth(i));
  const windows: [string, () => Promise<void>, typeof skills?][] = [
    ['.bank', () => setInterface(page, { kind: 'bank' })],
    [
      '.terminal-window:not(.exchange-window)',
      () => setInterface(page, { kind: 'terminal', shopId: 'shop_terminal' }),
    ],
    [
      '.exchange-window',
      async () => {
        await setInterface(page, { kind: 'exchange' });
        // Offline it has no amounts: put in as many as a full wallet gives in a world. The window
        // has drawn itself by then, and does so again only when the wallet changes.
        await expect(page.locator('.exchange-status')).not.toBeEmpty();
        await page.locator('.exchange-amounts').evaluate((box) => {
          for (let n = 10; n <= 500; n += 10) {
            const button = document.createElement('button');
            button.className = 'stone-btn';
            button.textContent = String(n);
            box.append(button);
          }
        });
      },
    ],
    [
      '.skill-guide',
      async () => {
        await skills.tap();
        await page.locator('.skill-cell').first().tap();
      },
      skills,
    ],
    [
      '.quest-journal',
      async () => {
        await quests.tap();
        await page.locator('.quest-name').first().tap();
      },
      quests,
    ],
  ];
  for (const [selector, open, tab] of windows) {
    await open();
    await expect(page.locator(selector)).toBeVisible();
    await eachSize(page, async (size) => {
      const at = `${selector} at ${size}`;
      const box = (await rect(page, selector))!;
      const view = page.viewportSize()!;
      expect(box.x, at).toBeGreaterThanOrEqual(0);
      expect(box.y, at).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width, at).toBeLessThanOrEqual(view.width);
      expect(box.y + box.height, at).toBeLessThanOrEqual(view.height);
      expect(await faults(page, selector), at).toEqual([]);
      const spills = await page.locator(selector).evaluate((el) => {
        const own = el.getBoundingClientRect();
        return [...el.children]
          .filter((c) => c.getBoundingClientRect().bottom > own.bottom + 1)
          .map((c) => c.className);
      });
      expect(spills, `${at}: all inside it`).toEqual([]);
      await expect(page.locator(`${selector} .window-close`)).toBeInViewport({ ratio: 1 });
      if (selector === '.exchange-window')
        await expect(page.locator('.exchange-amounts button'), at).toHaveCount(50);
      if (selector === '.bank' || selector.startsWith('.terminal')) {
        // The inventory is beside it, and neither covers the other.
        const bag = (await rect(page, '#sidepanel'))!;
        await expect(page.locator('.inventory'), at).toBeVisible();
        const apart = box.y + box.height <= bag.y + 1 || box.x + box.width <= bag.x + 1;
        expect(apart, `${at}: the inventory is in reach`).toBe(true);
      }
    });
    await page.locator(`${selector} .window-close`).tap();
    await setInterface(page, null);
    await page.evaluate(() => window.__game!.advance(700));
    await expect(page.locator(selector)).toBeHidden();
    await tab?.tap();
    await expect(page.locator('.tab-body'), `after ${selector}`).toBeHidden();
  }

  await page.locator('.orb-menu').tap();
  await eachSize(page, async (size) => {
    expect(await faults(page, '.exchange-desk'), `game menu at ${size}`).toEqual([]);
  });
});

test('the trade window fits too', async ({ page }) => {
  await playOffline(page);
  // Offline has no trades: open the real window by hand.
  await page.evaluate(async () => {
    const file = '/play/peoples-bitcoin/src/ui/trade.ts';
    const { TradeWindow } = await import(file);
    const { content } = window.__game as unknown as { content: { items: Map<string, unknown> } };
    const rows = [...content.items.keys()].slice(0, 28).map((itemId) => ({ itemId, qty: 2 }));
    const trade = new TradeWindow(
      document.querySelector('#hud'),
      content,
      () => undefined,
      () => rows,
    );
    Object.assign(window, {
      trade: (stage: string) =>
        trade.update({
          stage,
          with: 'Citizen 1234567',
          mine: rows.slice(0, 12),
          theirs: rows.slice(5, 17),
          accepted: { me: false, them: true },
          theirFree: 3,
          value: { mine: 1200, theirs: 3 },
        }),
    });
  });
  for (const stage of ['offer', 'confirm']) {
    await page.evaluate(
      (s) => (window as unknown as { trade(stage: string): void }).trade(s),
      stage,
    );
    await eachSize(page, async (size) => {
      const box = (await rect(page, '.trade-window'))!;
      const view = page.viewportSize()!;
      expect(box.y, size).toBeGreaterThanOrEqual(0);
      expect(box.x + box.width, size).toBeLessThanOrEqual(view.width);
      expect(box.y + box.height, size).toBeLessThanOrEqual(view.height);
      expect(await faults(page, '.trade-window'), `${stage} at ${size}`).toEqual([]);
      for (const name of ['Accept', 'Decline'])
        await expect(page.locator('.trade-window').getByRole('button', { name })).toBeInViewport();
    });
  }
});

test('the chat opens, and its line sits on top of the keyboard', async ({ page, context }) => {
  await playOffline(page);
  const cdp = await context.newCDPSession(page);
  const finger = (type: 'touchStart' | 'touchEnd', at?: { x: number; y: number }) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints: at ? [{ x: at.x, y: at.y }] : [] });
  const log = page.locator('#chatbox');
  const input = page.locator('.chat-input');
  const canvas = () =>
    page.evaluate(() => {
      const c = document.querySelector<HTMLCanvasElement>('.game-canvas')!;
      return [c.width, c.height, c.clientWidth, c.clientHeight];
    });
  await eachSize(page, async (size) => {
    const { height } = page.viewportSize()!;
    expect((await log.boundingBox())!.height, `${size}: a strip`).toBeLessThanOrEqual(48);
    const sliced = await page.evaluate(() => {
      const box = document.querySelector('.chat-log')!.getBoundingClientRect();
      const line = document.createRange();
      return [...document.querySelectorAll('.chat-line')].flatMap((el) => {
        line.selectNodeContents(el);
        // Rows are 18 px. A font's own box can be a little taller, so look at how much of it shows.
        return [...line.getClientRects()]
          .map((r) => r.bottom - box.top)
          .filter((shown) => shown > 1 && shown < 16)
          .map((shown) => `${Math.round(shown)} px of a line: ${el.textContent}`);
      });
    });
    expect(sliced, `${size}: whole lines only`).toEqual([]);
    await page.locator('.chat-toggle').tap();
    await expect(page.locator('.chat-send')).toBeVisible();
    expect(await faults(page, '#chatbox'), size).toEqual([]);

    const before = await canvas();
    await input.tap();
    await expect(input).toBeFocused();
    const kb = Math.round(height * 0.45);
    await setKeyboard(page, kb);
    for (const part of ['.chat-input', '.chat-send', '.chat-log']) {
      const box = (await rect(page, part))!;
      expect(box.y, `${size} ${part}`).toBeGreaterThanOrEqual(0);
      expect(box.y + box.height, `${size} ${part}`).toBeLessThanOrEqual(height - kb + 1);
    }
    const below = () =>
      page
        .locator('.chat-log')
        .evaluate((el) => el.scrollHeight - el.clientHeight - Math.ceil(el.scrollTop));
    await expect.poll(below, `${size}: the newest line shows`).toBeLessThanOrEqual(1);
    // A press on a button puts the keyboard away, and still counts though the panel then moves.
    const tab = (name: string) => page.locator('.chat-tab', { hasText: name });
    if (onItsSide(page)) {
      await expect(page.locator('.chat-tabs'), `${size}: no room for the tabs`).toBeHidden();
    } else {
      await tab('Game').tap();
      await expect(tab('Game'), `${size}: a tab above the keyboard`).toHaveClass(/active/);
      await tab('All').tap();
      await input.tap();
      await expect(input).toBeFocused();
    }
    expect(
      parseFloat(await input.evaluate((el) => getComputedStyle(el).fontSize)),
    ).toBeGreaterThanOrEqual(16); // or iOS zooms in
    expect(await canvas(), `${size}: the world keeps its size`).toEqual(before);

    await input.fill(`hello from ${size}`);
    await page.locator('.chat-send').tap();
    await expect(input).toHaveValue('');
    await expect(input).not.toBeFocused();
    await setKeyboard(page, 0);
    await page.evaluate(() => window.__game!.advance(700));
    await expect(page.locator('.chat-line', { hasText: `hello from ${size}` })).toBeAttached();
    const box = (await log.boundingBox())!;
    expect(box.y + box.height, `${size}: back down`).toBeGreaterThan(height - 70);

    // A tap on the world puts it away, and the keyboard with it. That moves the view, but the tap
    // still means what was under the finger when it came down.
    await input.focus();
    await setKeyboard(page, kb);
    await drawn(page);
    await page.evaluate(() => window.__game!.advance(1500)); // the view has slid to its place
    const spot = await page.evaluate(() => {
      const { picker } = (window.__game as unknown as { view(): { picker: Picks } }).view();
      const pick = Object.getPrototypeOf(picker).pick.bind(picker) as Picks['pick'];
      const seen = window as unknown as { tapped?: unknown };
      delete seen.tapped;
      picker.pick = (x, y) => (seen.tapped = pick(x, y)) as ReturnType<Picks['pick']>;
      // Clear of every button: the browser gives a press just beside one to that button.
      const world = (x: number, y: number) =>
        document.elementFromPoint(x, y)?.classList.contains('game-canvas') === true;
      const sides = [-20, 0, 20];
      for (let y = innerHeight - 30; y > 60; y -= 10)
        for (let x = 30; x < innerWidth - 20; x += 10) {
          if (!sides.every((dx) => sides.every((dy) => world(x + dx, y + dy)))) continue;
          const at = pick(x, y);
          if (at.tile && at.entityIds.length === 0) return { x, y, at };
        }
      throw new Error('no open ground in sight');
    });
    await finger('touchStart', spot);
    await page.waitForTimeout(250); // a slow tap
    await finger('touchEnd');
    // The ground only: a passer-by may have walked in since.
    const tapped = () =>
      page.evaluate(() => (window as unknown as { tapped?: Tapped }).tapped?.tile ?? null);
    await expect.poll(tapped, `${size}: the tile under the finger`).toEqual(spot.at.tile);
    await expect(input).not.toBeFocused();
    await setKeyboard(page, 0);
    await expect(page.locator('.chat-tabs')).toBeHidden();
    await page.evaluate(() => {
      window.__game!.queue({ type: 'walk', ...window.__game!.state.player.pos });
      window.__game!.advance(700);
    });
    await page.locator('#contextmenu').evaluate((el) => el.setAttribute('hidden', ''));
  });
});

test('the graphics setting applies at once and is kept', async ({ page }) => {
  await playOffline(page);
  const button = page.locator('#sidepanel [data-option=graphics]');
  const buffer = () =>
    page.evaluate(() => document.querySelector<HTMLCanvasElement>('.game-canvas')!.width);
  await page.locator('.tab-btn').nth(6).tap();
  await expect(button).toHaveText(/^Graphics: Auto \((Low|Medium|High)\)$/);
  await button.tap();
  await expect(button).toHaveText('Graphics: Low');
  const low = await buffer();
  await button.tap();
  await button.tap();
  await expect(button).toHaveText('Graphics: High');
  expect(await buffer()).toBeGreaterThan(low);
  await button.tap(); // Auto
  await button.tap(); // Low

  await page.reload();
  await playOffline(page);
  await page.locator('.tab-btn').nth(6).tap();
  await expect(button).toHaveText('Graphics: Low');
  expect(await buffer()).toBe(low);
  // The same setting on the exchange settings desk.
  await page.locator('.orb-menu').tap();
  const desk = page.locator('.exchange-settings [data-option=graphics]');
  await page.locator('.exchange-desk').getByRole('button', { name: 'Settings' }).first().tap();
  await expect(desk).toHaveText('Graphics: Low');
  await desk.tap();
  await expect(button).toHaveText('Graphics: Medium');
});
