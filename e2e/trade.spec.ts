import { expect, test, type Page } from 'playwright/test';
import { guard } from './netguard';

/**
 * Trading with a real mouse in the test world (`?net=loopback`, the server code in the page).
 * The bot's side of the trade is sent through the in-page host; ours is real clicks and keys.
 */
interface TradeHook {
  state: { player: { pos: { x: number; y: number } } };
  online: {
    replica: { selfId: string; others: Map<string, { id: string; kind: string }> };
    sendTrade(msg: { op: string; to?: string }): void;
    transport: {
      bots: { userId: string }[];
      botsAct: () => void;
      host: {
        message(from: { userId: string }, op: number, data: string): void;
        viewOf(uid: string): {
          player: {
            pos: { x: number; y: number };
            inventory: ({ itemId: string; qty: number } | null)[];
          };
        };
      };
    };
  };
}

const TRADE_OP = 4;

/** Both sides ask to trade; resolves when the window is up. */
async function openTrade(page: Page): Promise<void> {
  await page.evaluate((op) => {
    const { online } = window.__game as unknown as TradeHook;
    const { host, bots } = online.transport;
    const me = online.replica.selfId;
    const other = [...online.replica.others.values()].find((o) => o.kind === 'p')!.id;
    host.message(bots[0], op, JSON.stringify({ op: 'request', to: me }));
    online.sendTrade({ op: 'request', to: other });
  }, TRADE_OP);
  await expect(page.locator('.trade-window')).toBeVisible();
}

const pos = (page: Page) =>
  page.evaluate(() => (window.__game as unknown as TradeHook).state.player.pos);

test('trade by mouse in the test world: offer, remove, decline, Esc and a full swap', async ({
  page,
  context,
}) => {
  await guard(context);
  await page.goto('?net=loopback&bots=1&chat=0');
  await page.waitForFunction(() => {
    const g = window.__game as unknown as TradeHook | undefined;
    return !!g?.online && [...g.online.replica.others.values()].some((o) => o.kind === 'p');
  });
  await page.evaluate(() => {
    const { transport } = (window.__game as unknown as TradeHook).online;
    transport.botsAct = () => undefined; // the bot stands still beside us
    const me = transport.host.viewOf('me').player;
    const bot = transport.host.viewOf('bot1').player;
    bot.pos.x = me.pos.x;
    bot.pos.y = me.pos.y;
    me.inventory[3] = { itemId: 'item_rounds', qty: 100 };
  });
  const win = page.locator('.trade-window');
  const mine = win.locator('.trade-cols > div:first-child li');
  const bagRow = win.locator(':scope > div:not(.trade-cols):not(.trade-actions) li', {
    hasText: 'Rounds',
  });
  const start = await pos(page);

  await openTrade(page);
  await expect(bagRow).toBeVisible();
  // Presses longer than a redraw used to be: every one must count.
  for (let i = 0; i < 12; i++) await bagRow.click({ delay: 110 });
  await expect(mine).toHaveText('Rounds × 12');
  await mine.click();
  await expect(mine).toHaveCount(0);
  await win.getByRole('button', { name: 'Decline' }).click();
  await expect(win).toBeHidden();

  await openTrade(page);
  await page.keyboard.press('Escape');
  await expect(win).toBeHidden();

  await openTrade(page);
  await bagRow.click({ button: 'right' });
  await expect(mine).toHaveText('Rounds × 100');
  const botAccepts = () =>
    page.evaluate((op) => {
      const { host, bots } = (window.__game as unknown as TradeHook).online.transport;
      host.message(bots[0], op, JSON.stringify({ op: 'accept' }));
    }, TRADE_OP);
  await page.waitForTimeout(3000); // the accept lock after a changed offer
  await win.getByRole('button', { name: 'Accept' }).click();
  await botAccepts();
  await expect(win).toContainText('Are you sure');
  await win.getByRole('button', { name: 'Accept' }).click();
  await botAccepts();
  await expect(win).toBeHidden();
  const rounds = await page.evaluate(() => {
    const { host } = (window.__game as unknown as TradeHook).online.transport;
    const count = (uid: string) =>
      host
        .viewOf(uid)
        .player.inventory.reduce((n, s) => n + (s?.itemId === 'item_rounds' ? s.qty : 0), 0);
    return [count('me'), count('bot1')];
  });
  expect(rounds[1]).toBeGreaterThanOrEqual(100);
  expect(rounds[0]).toBe(0);
  // Nothing was clicked through to the world.
  expect(await pos(page)).toEqual(start);
});
