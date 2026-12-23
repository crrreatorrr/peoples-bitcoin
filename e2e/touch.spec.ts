import { devices, expect, test, type CDPSession, type Page } from 'playwright/test';
import { guard } from './netguard';

/**
 * Playing with nothing but fingers, in Chromium's phone emulation: real touch input goes in through
 * the DevTools protocol, so the browser's own scrolling, clicks and long-press menu take part. The
 * recogniser's finer points are unit tests (tests/touch.test.ts, tests/touch-panels.test.ts).
 */
const { userAgent } = devices['Pixel 7'];
const phone = { userAgent, viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true };
const hint = (page: Page) => page.locator('.touch-hint');
const menu = (page: Page) => page.locator('#contextmenu');

interface Point {
  x: number;
  y: number;
}

async function playOffline(page: Page, press: 'tap' | 'click'): Promise<void> {
  await page.goto('');
  const office = page.locator('.world-select .floor-office');
  await expect(office).toBeEnabled({ timeout: 90_000 });
  await office[press]();
  await page.waitForFunction(() => !!window.__game, null, { timeout: 120_000 });
}

/** Fingers on the screen. Each call says where every finger is now. */
class Fingers {
  constructor(private readonly cdp: CDPSession) {}
  private send(type: 'touchStart' | 'touchMove' | 'touchEnd' | 'touchCancel', at: Point[]) {
    const touchPoints = at.map((p, id) => ({ x: p.x, y: p.y, id }));
    return this.cdp.send('Input.dispatchTouchEvent', { type, touchPoints });
  }
  down = (...at: Point[]) => this.send('touchStart', at);
  move = (...at: Point[]) => this.send('touchMove', at);
  /** Lifts the fingers not given. */
  up = (...left: Point[]) => this.send('touchEnd', left);
  cancel = () => this.send('touchCancel', []);
}

/** One quick gesture, all sent at once: with waits between, a slow machine makes it a hold. */
const quick = (...sent: Promise<unknown>[]) => Promise.all(sent);

const camera = (page: Page) =>
  page.evaluate(() => {
    const { cam } = window.__game as unknown as { cam: { yawRad: number; distance: number } };
    return { yaw: cam.yawRad, distance: cam.distance };
  });
const position = (page: Page) => page.evaluate(() => ({ ...window.__game!.state.player.pos }));
const pass = (page: Page, ms = 2400) => page.evaluate((t) => window.__game!.advance(t), ms);

/** A spot of open world, away from the player, with nothing over it for 24 px around. */
const ground = (page: Page): Promise<Point> =>
  page.evaluate(() => {
    const clear = (x: number, y: number) =>
      document.elementFromPoint(x, y)?.classList.contains('game-canvas') === true;
    for (let y = Math.round(innerHeight * 0.62); y > 120; y -= 20)
      for (let x = 60; x < innerWidth - 60; x += 20)
        if ([-24, 0, 24].every((dx) => [-24, 0, 24].every((dy) => clear(x + dx, y + dy))))
          return { x, y };
    throw new Error('the world is covered');
  });

const middle = async (page: Page, selector: string): Promise<Point> => {
  const box = (await page.locator(selector).first().boundingBox())!;
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
};

async function openTab(page: Page, name: string, shows: string): Promise<void> {
  if (!(await page.locator(shows).first().isVisible()))
    await page.locator(`.tab-btn[aria-label="${name}"]`).tap();
  await expect(page.locator(shows).first()).toBeVisible();
}

test('a phone can play with fingers alone', async ({ browser }) => {
  test.setTimeout(600_000);
  const context = await browser.newContext({ ...phone, baseURL: test.info().project.use.baseURL });
  await guard(context);
  const page = await context.newPage();
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  const finger = new Fingers(await context.newCDPSession(page));
  const shot = (name: string) => page.screenshot({ path: test.info().outputPath(`${name}.png`) });
  await playOffline(page, 'tap');

  await test.step('the hint teaches the gestures, blocks nothing and shows once', async () => {
    await expect(hint(page)).toContainText('Hold for more options');
    const box = (await hint(page).boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(phone.viewport.width);
    expect(box.height).toBeLessThan(phone.viewport.height * 0.15);
    await shot('hint');
    const falls = await hint(page).evaluate((el) => {
      const r = el.querySelector('span')!.getBoundingClientRect();
      const under = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
      return under !== null && !el.contains(under);
    });
    expect(falls).toBe(true);
    await hint(page).getByRole('button', { name: 'OK' }).tap();
    await expect(hint(page)).toHaveCount(0);
    expect(await page.evaluate(() => localStorage.getItem('pb.touchhint'))).toBe('1');
  });

  const spot = await ground(page);

  await test.step('a tap walks, on release', async () => {
    const before = await position(page);
    await quick(finger.down(spot), finger.cancel()); // pressed, then taken away: nothing
    await pass(page);
    expect(await position(page)).toEqual(before);
    await expect(menu(page)).toBeHidden();
    await page.touchscreen.tap(spot.x, spot.y);
    await pass(page);
    expect(await position(page)).not.toEqual(before);
  });

  await test.step('one finger turns the camera, and does not walk', async () => {
    await pass(page, 12_000); // arrive
    const [before, at] = [await camera(page), await position(page)];
    await quick(
      finger.down(spot),
      finger.move({ x: spot.x + 40, y: spot.y }),
      finger.move({ x: spot.x + 100, y: spot.y }),
      finger.up(),
    );
    await pass(page);
    expect((await camera(page)).yaw).not.toBeCloseTo(before.yaw, 2);
    expect(await position(page)).toEqual(at);
  });

  await test.step('two fingers zoom; lifting one neither turns the camera nor walks', async () => {
    const at = await position(page);
    const [a, b] = [spot, { x: spot.x + 60, y: spot.y + 10 }];
    const before = await camera(page);
    await quick(finger.down(a), finger.down(a, b), finger.move(a, { x: b.x + 60, y: b.y }));
    const near = await camera(page);
    expect(near.distance).toBeLessThan(before.distance);
    await finger.up(a);
    await finger.move({ x: a.x + 4, y: a.y });
    await finger.up();
    await pass(page);
    expect(await camera(page)).toEqual({ yaw: before.yaw, distance: near.distance });
    expect(await position(page)).toEqual(at);
  });

  await test.step('holding opens the menu; lifting leaves it; a row is chosen by a tap', async () => {
    const at = await position(page);
    await finger.down(spot);
    await expect(menu(page)).toBeVisible();
    await page.waitForTimeout(300); // past Android's own long press
    await finger.up();
    await pass(page);
    await expect(menu(page)).toBeVisible();
    expect(await position(page)).toEqual(at);
    await shot('menu');

    // A tap elsewhere only closes it. (`ground` finds a spot the menu leaves free, however long.)
    const elsewhere = await ground(page);
    await page.touchscreen.tap(elsewhere.x, elsewhere.y);
    await expect(menu(page)).toBeHidden();
    await pass(page);
    expect(await position(page)).toEqual(at);

    await finger.down(spot);
    await expect(menu(page)).toBeVisible();
    await finger.up();
    await menu(page).locator('.menu-row', { hasText: 'Walk here' }).tap();
    await expect(menu(page)).toBeHidden();
    await pass(page);
    expect(await position(page)).not.toEqual(at);
    await pass(page, 12_000);
  });

  await test.step('losing the page in mid-drag leaves nothing stuck', async () => {
    await quick(finger.down(spot), finger.move({ x: spot.x + 60, y: spot.y }));
    const turned = await camera(page);
    await page.evaluate(() => window.dispatchEvent(new Event('blur')));
    await finger.move({ x: spot.x + 120, y: spot.y });
    await page.waitForTimeout(700);
    const at = await position(page);
    await finger.up();
    await pass(page);
    expect(await camera(page)).toEqual(turned);
    expect(await position(page)).toEqual(at);
    await expect(menu(page)).toBeHidden();
    await quick(finger.down(spot), finger.move({ x: spot.x + 60, y: spot.y }), finger.up());
    expect((await camera(page)).yaw).not.toBeCloseTo(turned.yaw, 2);
  });

  await test.step('inventory: hold for the menu, drag to rearrange', async () => {
    await page.evaluate(() => {
      const { inventory } = window.__game!.state.player;
      inventory.fill(null);
      inventory[0] = { itemId: 'item_rounds', qty: 100 };
    });
    await pass(page, 600);
    await openTab(page, 'Inventory', '.inv-slot');
    const slot = (i: number) => `.inv-slot[data-slot="${i}"]`;
    await expect(page.locator(`${slot(0)} img`)).toBeVisible();
    const [from, to] = [await middle(page, slot(0)), await middle(page, slot(5))];
    const items = () =>
      page.evaluate(() => window.__game!.state.player.inventory.map((s) => s?.itemId ?? null));

    await finger.down(from);
    await expect(menu(page)).toContainText('Drop');
    await page.waitForTimeout(300);
    await finger.up();
    await expect(menu(page)).toBeVisible();
    await shot('item-menu');
    await menu(page).locator('.menu-row', { hasText: 'Cancel' }).tap();
    await expect(menu(page)).toBeHidden();
    expect((await items())[0]).toBe('item_rounds');

    await quick(finger.down(from), finger.move({ x: from.x + 15, y: from.y + 5 }), finger.move(to));
    await expect(page.locator('.touch-ghost')).toBeVisible();
    await expect(page.locator(slot(5))).toHaveClass(/drag-over/);
    await shot('drag');
    await finger.up();
    await expect(page.locator('.touch-ghost')).toHaveCount(0);
    await expect(page.locator(`${slot(5)} img`)).toBeVisible();
    await pass(page, 1200);
    expect((await items()).indexOf('item_rounds')).toBe(5);
    await expect(menu(page)).toBeHidden();
  });

  await test.step('holding shows what a mouse reads by hovering', async () => {
    await openTab(page, 'Skills', '.skill-cell');
    await finger.down(await middle(page, '.skill-cell'));
    await expect(page.locator('#tooltip')).toContainText('XP:');
    await expect(page.locator('#tooltip')).toContainText('Tap for the skill guide');
    await finger.up();
    await shot('skill');
    await expect(page.locator('.skill-guide')).toBeHidden();
    await expect(page.locator('#tooltip')).toBeHidden();
    await page.locator('.skill-cell').first().tap();
    await expect(page.locator('.skill-guide')).toBeVisible();
    await page.locator('.skill-guide .window-close').tap();
    await expect(page.locator('.skill-guide')).toBeHidden();

    // A button that is switched off says why (the build window's do).
    await page.evaluate(() => {
      const off = document.createElement('button');
      Object.assign(off, { id: 'off', textContent: 'Build', title: 'Needs a hammer' });
      off.disabled = true;
      off.style.cssText = 'position:fixed;left:20px;top:300px;width:80px;height:44px;z-index:99';
      const box = document.createElement('section');
      box.append(off);
      document.querySelector('#hud')!.append(box);
    });
    await finger.down(await middle(page, '#off'));
    await expect(page.locator('.touch-tip')).toHaveText('Needs a hammer');
    await finger.up();
    await page.evaluate(() => document.querySelector('#off')!.parentElement!.remove());
  });

  await test.step('the map walks on a tap', async () => {
    const before = await position(page);
    const at = await middle(page, '.minimap');
    await page.touchscreen.tap(at.x - 25, at.y + 25);
    await pass(page);
    expect(await position(page)).not.toEqual(before);
  });

  expect(errors).toEqual([]);
  await context.close();
});

test('with a mouse and keyboard the hint never shows', async ({ page, context }) => {
  await guard(context);
  await playOffline(page, 'click');
  await page.mouse.move(640, 300);
  await expect(hint(page)).toHaveCount(0);
  expect(await page.evaluate(() => document.body.hasAttribute('data-touch'))).toBe(false);
});
