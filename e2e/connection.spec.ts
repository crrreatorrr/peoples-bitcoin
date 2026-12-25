import { devices, expect, test, type Page } from 'playwright/test';
import { guard } from './netguard';

/**
 * The line that says that the connection to the world is away (src/ui/connectionLine.ts) and the
 * screen that says why the world is gone (src/ui/worldGone.ts), in the in-page world with a stand-in
 * for the break. What a break does to what the player sends is in tests/connection-lost.test.ts.
 */
interface World {
  away: boolean;
  send(op: number, body: unknown): boolean;
  pump(): void;
  rejoins: { emit(): void };
}
interface Online {
  transport: World;
  kicked: { emit(reason: string): void };
  trade: { emit(trade: object): void };
  chat: { emit(line: object): void };
}

const { userAgent } = devices['Pixel 7'];
const SIZES = [
  { width: 320, height: 568, phone: true },
  { width: 568, height: 320, phone: true },
  { width: 1280, height: 720, phone: false },
];

async function enter(page: Page): Promise<void> {
  await guard(page.context());
  await page.goto('?net=loopback&bots=1&chat=0');
  await page.waitForFunction(() => !!document.querySelector('.nameplate'), null, {
    timeout: 120_000,
  });
  await page.evaluate(() =>
    document.querySelector<HTMLButtonElement>('.touch-hint button')?.click(),
  );
  await page.evaluate(() => {
    const world = (window.__game as unknown as { online: Online }).online.transport;
    const { send, pump } = world;
    let away = false;
    Object.defineProperty(world, 'away', { get: () => away, set: (on: boolean) => (away = on) });
    world.send = (op, body) => !away && send.call(world, op, body);
    world.pump = () => void (away || pump.call(world));
  });
}

const cut = (page: Page) =>
  page.evaluate(() => {
    (window.__game as unknown as { online: Online }).online.transport.away = true;
  });
const back = (page: Page) =>
  page.evaluate(() => {
    const { transport } = (window.__game as unknown as { online: Online }).online;
    transport.away = false;
    transport.rejoins.emit();
  });

/**
 * What is wrong with the line: cut off, or on a control. It takes no press itself. The closed chat strip is one button, and
 * the line is a row of it.
 */
const under = (page: Page) =>
  page.evaluate(() => {
    const el = document.querySelector('.connection-line')!;
    const line = el.getBoundingClientRect();
    const CONTROLS =
      'button, input, canvas, .orb, .inv-slot, .dialogue-option, .trade-window li, .party-card';
    const wrong = new Set<string>();
    if (line.left < 0 || line.right > innerWidth || line.top < 0 || line.bottom > innerHeight)
      wrong.add('the line is off the screen');
    if (el.scrollWidth > el.clientWidth) wrong.add('the line is cut off');
    for (let x = line.left + 1; x < line.right; x += 4)
      for (const y of [line.top + 1, (line.top + line.bottom) / 2, line.bottom - 1]) {
        const el = document.elementFromPoint(x, y)?.closest<HTMLElement>(CONTROLS);
        if (!el || el.closest('#viewport') || el.matches('#chatbox:not(.open) .chat-toggle'))
          continue;
        wrong.add(`${el.className || el.tagName} "${(el.textContent ?? '').slice(0, 20)}"`);
      }
    return [...wrong];
  });

for (const { width, height, phone } of SIZES) {
  const at = `${width}x${height}`;
  const open = async (browser: import('playwright/test').Browser) => {
    const context = await browser.newContext({
      viewport: { width, height },
      ...(phone ? { userAgent, isMobile: true, hasTouch: true } : {}),
    });
    const page = await context.newPage();
    await enter(page);
    return page;
  };

  test(`the line about the connection covers no control, ${at}`, async ({ browser }, info) => {
    const page = await open(browser);
    const line = page.locator('.connection-line');
    const shot = (name: string) => page.screenshot({ path: info.outputPath(`${name}.png`) });
    await expect(line).toBeHidden();
    await cut(page);
    await expect(line).toHaveText('Connection lost. Reconnecting…');
    expect(await under(page), 'the world').toEqual([]);
    await shot('world');

    await page.locator('.tab-btn').nth(3).click();
    expect(await under(page), 'the side panel').toEqual([]);
    await shot('panel');

    // A line that cannot be sent stays in the box, by the button on a phone and by Enter.
    if (phone) await page.locator('.chat-toggle').tap();
    const input = page.locator('.chat-input');
    await input.click();
    await input.fill('are you there');
    if (phone) {
      expect(await under(page), 'the open chat').toEqual([]);
      await page.evaluate(() => {
        const area = window.visualViewport!;
        const keyboard = Math.round(innerHeight * 0.45);
        Object.defineProperty(area, 'height', {
          configurable: true,
          get: () => innerHeight - keyboard,
        });
        area.dispatchEvent(new Event('resize'));
      });
      await expect(page.locator('html')).toHaveClass(/typing/);
      expect(await under(page), 'the keyboard').toEqual([]);
      await expect(page.locator('.chat-send')).toBeInViewport({ ratio: 1 });
      await page.locator('.chat-send').tap();
    } else await input.press('Enter');
    await expect(input).toHaveValue('are you there');
    await expect(page.locator('.chat-line').last()).toContainText('Your line was not sent');
    await shot('chat');
    await page.evaluate(() => {
      Reflect.deleteProperty(window.visualViewport!, 'height');
      (document.activeElement as HTMLElement).blur();
      window.visualViewport!.dispatchEvent(new Event('resize'));
    });
    if (phone) await page.locator('.chat-toggle').tap();

    await page.evaluate(() => {
      const rows = Array.from({ length: 12 }, (_, i) => ({
        itemId: `x${i}`,
        name: 'Rounds',
        qty: 9,
      }));
      (window.__game as unknown as { online: Online }).online.trade.emit({
        stage: 'offer',
        with: 'Bob',
        mine: rows,
        theirs: rows,
        accepted: { me: false, them: false },
      });
    });
    await expect(page.locator('.trade-window')).toBeVisible();
    expect(await under(page), 'a trade').toEqual([]);
    await shot('trade');
    await page.locator('.trade-actions button').last().click();
    await expect(page.locator('.trade-window')).toBeHidden();

    await page.evaluate(() => {
      const { state } = window.__game!;
      const npc = state.zone.npcs[0];
      state.player.dialogue = {
        npcId: npc.id,
        lines: [{ options: ['One', 'Two', 'Three', 'Four'].map((text) => ({ text })) }],
        line: 0,
      } as never;
    });
    await expect(page.locator('.dialogue-option').first()).toBeVisible();
    expect(await under(page), 'a question').toEqual([]);
    await shot('dialogue');

    await back(page);
    await expect(line).toBeHidden();
    if (phone) await page.locator('#chatbox').waitFor();
    await page.context().close();
  });

  test(`the world is gone: one reason, and no menu of a live world, ${at}`, async ({
    browser,
  }, info) => {
    const page = await open(browser);
    await page.evaluate(() => {
      const { kicked } = (window.__game as unknown as { online: Online }).online;
      kicked.emit('shutdown');
      kicked.emit('connection_lost');
    });
    const gone = page.locator('.kicked');
    await expect(gone).toHaveCount(1);
    await expect(gone.locator('p').first()).toHaveText('The world is restarting.');
    for (let i = 0; i < 2; i++) await page.keyboard.press('Escape');
    await page.keyboard.press('F1');
    await page.keyboard.press('h');
    await expect(page.locator('.pause-menu')).toHaveCount(0);
    await expect(gone).toHaveCount(1);
    await expect(page.locator('.connection-line')).toBeHidden();
    // Tab, the arrow keys and Esc stay in it.
    await page.keyboard.press('Tab');
    await page.keyboard.press('ArrowDown');
    expect(await page.evaluate(() => !!document.activeElement?.closest('.kicked'))).toBe(true);
    for (const button of await gone.locator('button:visible').all())
      await expect(button).toBeInViewport({ ratio: 1 });
    await page.evaluate(() =>
      (window.__game as unknown as { online: Online }).online.kicked.emit('session_closed'),
    );
    await expect(gone).toHaveCount(1);
    await expect(gone.locator('p').first()).toHaveText(
      'The world is restarting. Your hub session has ended. Sign in again to play online.',
    );
    await page.screenshot({ path: info.outputPath('gone.png') });
    // Controller settings opens over it and leads back to it.
    await page.waitForTimeout(450); // src/input/config.ts ASK.freshMs
    const controls = gone.locator('[data-option="controls"]');
    await (phone ? controls.tap() : controls.click());
    await expect(page.locator('.world-select')).toHaveCount(2);
    await page.keyboard.press('Escape');
    await expect(page.locator('.world-select')).toHaveCount(1);
    await page.context().close();
  });
}
