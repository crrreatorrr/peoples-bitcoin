import { devices, expect, test, type Page } from 'playwright/test';
import { guard } from './netguard';

/** The note on touch-only devices (EDGE-4): truthful, dismissible, and never in the way. */
const { userAgent } = devices['Pixel 7'];
const phone = { userAgent, viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true };
const note = (page: Page) => page.locator('.touch-notice');

async function playOffline(page: Page, press: 'tap' | 'click'): Promise<void> {
  await page.goto('');
  const office = page.locator('.world-select .floor-office');
  await expect(office).toBeEnabled({ timeout: 90_000 });
  await expect(note(page)).toHaveCount(press === 'tap' ? 1 : 0);
  await office[press]();
  await page.waitForFunction(() => !!window.__game, null, { timeout: 120_000 });
}

test('a phone gets the note, can play under it, and does not see it again', async ({ browser }) => {
  const context = await browser.newContext({ ...phone, baseURL: test.info().project.use.baseURL });
  await guard(context);
  const page = await context.newPage();
  await playOffline(page, 'tap');
  await expect(note(page)).toContainText('Taps work');

  // Whole, inside the screen, at the smallest sizes too.
  for (const [width, height] of [
    [390, 844],
    [360, 640],
    [320, 568],
  ]) {
    await page.setViewportSize({ width, height });
    const box = (await note(page).boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(width);
    expect(box.height, `${width} wide`).toBeLessThan(height * 0.2);
    await page.screenshot({ path: test.info().outputPath(`note-${width}.png`) });
  }
  await page.setViewportSize({ width: 390, height: 844 });

  // Taps go through the text to whatever is under it.
  const under = await note(page).evaluate((el) => {
    const r = el.querySelector('span')!.getBoundingClientRect();
    const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
    return hit !== null && !el.contains(hit);
  });
  expect(under).toBe(true);
  const before = await page.evaluate(() => ({ ...window.__game!.state.player.pos }));
  const ground = { x: 70, y: 400 };
  const hit = await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.tagName, ground);
  expect(hit).toBe('CANVAS');
  await page.touchscreen.tap(ground.x, ground.y);
  await page.evaluate(() => window.__game!.advance(1800));
  await expect
    .poll(() => page.evaluate(() => ({ ...window.__game!.state.player.pos })))
    .not.toEqual(before);
  await expect(note(page)).toBeVisible();

  await note(page).getByRole('button', { name: 'OK' }).tap();
  await expect(note(page)).toHaveCount(0);
  await page.reload();
  await page.waitForTimeout(500);
  await expect(note(page)).toHaveCount(0);
  await context.close();
});

test('with a mouse and keyboard the note never shows', async ({ page, context }) => {
  await guard(context);
  await playOffline(page, 'click');
  expect(await page.evaluate(() => matchMedia('(any-pointer: fine)').matches)).toBe(true);
  await expect(note(page)).toHaveCount(0);
});
