import { expect, test, type BrowserContext, type Page } from 'playwright/test';
import type { GameState, Intent } from '../src/sim/state';
import { guard } from './netguard';

/** Client QA findings, played offline (and once in the test world) with real keys and clicks. */
interface Hook {
  state: GameState;
  queue(intent: Intent): void;
  advance(ms: number): void;
  renderer: { domElement: HTMLCanvasElement };
}

const TICK = 600;

const advance = (page: Page, ticks = 1) =>
  page.evaluate(
    ([n, ms]) => {
      for (let i = 0; i < n; i++) (window.__game as unknown as Hook).advance(ms);
    },
    [ticks, TICK],
  );

async function playOffline(page: Page, context: BrowserContext): Promise<void> {
  await guard(context);
  await page.goto('');
  const office = page.locator('.world-select .floor-office');
  await expect(office).toBeEnabled({ timeout: 90_000 });
  await office.click();
  await page.waitForFunction(() => !!window.__game, null, { timeout: 120_000 });
  await expect(page.locator('.world-select')).toHaveCount(0);
}

const talk = (page: Page) =>
  page.evaluate(() => {
    const g = window.__game as unknown as Hook;
    const npc = g.state.zone.npcs.find((n) => n.defId === 'npc_morelight')!;
    g.queue({ type: 'interact', targetId: npc.id, action: 'Talk-to' });
  });

async function openDialogue(page: Page): Promise<void> {
  await talk(page);
  const box = page.locator('.dialogue');
  for (let i = 0; i < 60 && !(await box.isVisible()); i++) await advance(page);
  await expect(box).toBeVisible();
}

test('chat, dialogue, inventory and windows', async ({ page, context }) => {
  await playOffline(page, context);
  const input = page.locator('.chat-input');

  await test.step('a mistyped private message stays in the box (PLAY-2)', async () => {
    await page.keyboard.press('Enter');
    await page.keyboard.type('/m "Bot 1 my secret');
    await page.keyboard.press('Enter');
    await advance(page);
    await expect(input).toHaveValue('/m "Bot 1 my secret');
    await expect(page.locator('.chat-hint')).toBeInViewport();
    await expect(page.locator('.chat-line', { hasText: 'secret' })).toHaveCount(0);
    await input.fill('');
    await page.keyboard.press('Escape');
  });

  await test.step('Continue and Talk-to in one tick leave a live dialogue (PLAY-3)', async () => {
    await openDialogue(page);
    const box = page.locator('.dialogue');
    for (let i = 0; i < 20; i++) {
      await page.keyboard.press('Space');
      if (await box.evaluate((el) => el.classList.contains('waiting'))) break;
    }
    await talk(page);
    await advance(page, 2);
    await expect(box).toBeVisible();
    await expect(box).not.toHaveClass(/waiting/);
    await page.evaluate(() => {
      const g = window.__game as unknown as Hook;
      g.queue({ type: 'walk', ...g.state.player.pos });
    });
    await advance(page);
    await expect(box).toBeHidden();
  });

  await test.step('"Use" is dropped when its item is dragged (PLAY-4)', async () => {
    await page.evaluate(() => {
      const inv = (window.__game as unknown as Hook).state.player.inventory;
      inv.fill(null);
      inv[0] = { itemId: 'item_rounds', qty: 5 };
      inv[1] = { itemId: 'item_scrap_hash', qty: 1 };
      inv[2] = { itemId: 'item_campaign_hat', qty: 1 };
    });
    await advance(page);
    const slot = page.locator('.inv-slot');
    await slot.nth(0).click({ button: 'right' });
    await page.locator('.menu-row', { hasText: /^Use/ }).click();
    await expect(slot.nth(0)).toHaveClass(/selected/);
    await slot.nth(0).dragTo(slot.nth(1));
    await advance(page, 2);
    await expect(page.locator('.inv-slot.selected')).toHaveCount(0);
  });

  await test.step('tooltips go with the item and the tab (PLAY-7)', async () => {
    const tip = page.locator('#tooltip');
    await page.locator('.inv-slot').nth(2).hover();
    await expect(tip).toContainText('Campaign Hat');
    await page.mouse.down();
    await page.mouse.up();
    await advance(page, 2);
    await expect(page.locator('.inv-slot').nth(2).locator('img')).toHaveCount(0);
    await expect(tip).toBeHidden();
    await page.keyboard.press('F2');
    await page.locator('.skill-cell').first().hover();
    await expect(tip).toBeVisible();
    await page.keyboard.press('F3');
    await expect(tip).toBeHidden();
    await page.keyboard.press('Escape');
  });

  await test.step('N explains itself to a waiting binding (PLAY-12)', async () => {
    await page.keyboard.press('Escape');
    await page.getByRole('button', { name: 'Controller settings' }).click();
    await page.locator('[data-bind="key:run"]').click();
    await page.keyboard.press('n');
    await expect(page.locator('.controls-screen .status')).toContainText('N twice sends feedback');
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await expect(page.locator('.world-select')).toHaveCount(0);
  });

  await test.step('a lost graphics context holds the game and says so (EDGE-3)', async () => {
    await page.evaluate(() => {
      const g = window.__game as unknown as Hook;
      const ext = g.renderer.domElement.getContext('webgl2')!.getExtension('WEBGL_lose_context')!;
      Object.assign(window, { __lose: ext });
      ext.loseContext();
    });
    const notice = page.locator('.context-lost');
    await expect(notice).toBeVisible();
    await expect(notice).toContainText('paused');
    const tick = () => page.evaluate(() => (window.__game as unknown as Hook).state.tick);
    const before = await tick();
    await page.waitForTimeout(1500);
    expect(await tick()).toBe(before);
    await page.evaluate(() =>
      (window as unknown as { __lose: WEBGL_lose_context }).__lose.restoreContext(),
    );
    await expect(notice).toBeHidden();
    await expect.poll(tick).toBeGreaterThan(before);
  });

  await test.step('the build window stays closed (PLAY-8)', async () => {
    await page.evaluate(() => {
      const { state } = window.__game as unknown as Hook;
      state.player.unlocks.push('bunker');
      state.player.teleport = { at: state.tick + 1, zone: 'zone_bunker', x: 10, y: 10 } as never;
    });
    await advance(page, 3);
    await page.evaluate(() => {
      const { state } = window.__game as unknown as Hook;
      const spot = state.zone.objects.find((o) => /hotspot/.test(o.defId))!;
      state.player.interface = { kind: 'build', targetId: spot.id };
    });
    const win = page.locator('.build-window');
    await expect(win).toBeVisible();
    await expect(win).toHaveAttribute('role', 'dialog');
    const shownAgain = await page.evaluate(async () => {
      const el = document.querySelector<HTMLElement>('.build-window')!;
      el.querySelector<HTMLElement>('.window-close')!.click();
      let n = 0;
      const until = performance.now() + 1000;
      while (performance.now() < until) {
        await new Promise((r) => requestAnimationFrame(r));
        if (!el.hidden) n++;
      }
      return n;
    });
    expect(shownAgain).toBe(0);
  });
});

test('an older save that can be read again is offered back (SIM-8)', async ({ page, context }) => {
  await playOffline(page, context);
  await advance(page, 5);
  await page.evaluate(() => window.dispatchEvent(new Event('pagehide')));
  const KEY = 'peoples-bitcoin.save';
  // What a rolled-back version leaves: the real save as the backup, a fresh game as the save.
  await page.addInitScript((key) => {
    if (sessionStorage.getItem('swapped')) return;
    const raw = localStorage.getItem(key);
    if (!raw) return;
    sessionStorage.setItem('swapped', '1');
    const old = JSON.parse(raw) as { tick: number };
    localStorage.setItem(`${key}.unreadable`, JSON.stringify({ ...old, tick: 900_000 }));
  }, KEY);
  const enter = async () => {
    await page.locator('.world-select .floor-office').click({ timeout: 90_000 });
    await page.waitForFunction(() => !!window.__game, null, { timeout: 120_000 });
  };
  await page.reload();
  await enter();
  await expect(page.locator('.chat-line', { hasText: 'older save' })).toBeAttached();
  await page.keyboard.press('F10');
  page.once('dialog', (d) => void d.accept());
  await page.getByRole('button', { name: 'Restore older save' }).click();
  await page.waitForFunction(() => !window.__game, null, { timeout: 30_000 });
  await enter();
  const tick = await page.evaluate(() => (window.__game as unknown as Hook).state.tick);
  expect(tick).toBeGreaterThanOrEqual(900_000);
});

test('small windows keep every control in reach, and dialogue readable', async ({
  page,
  context,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await playOffline(page, context);
  await openDialogue(page);
  for (const [width, height] of [
    [390, 844],
    [375, 667],
    [360, 640],
    [320, 568],
    [568, 320],
  ]) {
    await page.setViewportSize({ width, height });
    // EDGE-1: a line of dialogue is most of the screen wide, and holds a sentence.
    const text = page.locator('.dialogue-text');
    await expect
      .poll(async () => (await text.boundingBox())!.width, { message: `${width} wide` })
      .toBeGreaterThan(Math.min(width * 0.5, 180));
    await expect.poll(async () => (await text.innerText()).length).toBeGreaterThan(10);
  }
  await page.evaluate(() => {
    const g = window.__game as unknown as Hook;
    g.queue({ type: 'walk', ...g.state.player.pos });
  });
  await advance(page);
  await expect(page.locator('.dialogue')).toBeHidden();
  for (const [width, height] of [
    [390, 844],
    [360, 640],
    [320, 568],
    [500, 300],
    [568, 320],
    [667, 375],
    [844, 390],
    [1280, 720],
  ]) {
    await page.setViewportSize({ width, height });
    // EDGE-2: the middle of every orb and tab is on screen and not under something else.
    const covered = await page.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>('.orb, .tab-btn')].flatMap((el) => {
        const r = el.getBoundingClientRect();
        const top = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
        const inside =
          r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight;
        return inside && top && el.contains(top) ? [] : [el.title || el.className];
      }),
    );
    expect(covered, `${width}x${height}`).toEqual([]);
  }
});

test('a stalled model download does not keep the player out (EDGE-8)', async ({
  page,
  context,
}) => {
  await guard(context);
  const stalled: (() => Promise<void>)[] = [];
  await context.route(/\.glb(\?|$)/, (route) => {
    // The dev server also serves each model's URL as a script (`?import`): the game needs those.
    if (route.request().resourceType() === 'script') return route.fallback();
    stalled.push(() => route.continue());
  });
  await page.goto('', { waitUntil: 'domcontentloaded' });
  const office = page.locator('.world-select .floor-office');
  await expect(office).toBeEnabled({ timeout: 90_000 });
  await office.click();
  await page.waitForFunction(() => !!window.__game, null, { timeout: 30_000 });
  await expect(page.locator('.loading-models')).toHaveCount(0);
  // The downloads wake up: the placeholders are swapped for the models.
  const view = () => page.evaluate(() => window.__game!.view() === window.__e2eView);
  await page.evaluate(() => (window.__e2eView = window.__game!.view()));
  await context.unroute(/\.glb(\?|$)/);
  await Promise.all(stalled.map((go) => go().catch(() => undefined)));
  await expect.poll(view, { timeout: 60_000 }).toBe(false);
});

test("other players' names stay behind the HUD (PLAY-10)", async ({ page, context }) => {
  await guard(context);
  await page.goto('?net=loopback&bots=1&chat=0');
  await page.waitForFunction(() => !!document.querySelector('.nameplate'), null, {
    timeout: 120_000,
  });
  const behind = await page.evaluate(() => {
    const layer = document.querySelector('.nameplates')!;
    return ['#chatbox', '#sidepanel', '.trade-window'].every(
      (s) =>
        layer.compareDocumentPosition(document.querySelector(s)!) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    );
  });
  expect(behind).toBe(true);
});
