import { expect, test, type Page } from 'playwright/test';
import type { GameState, Intent } from '../src/sim/state';
import { guard } from './netguard';

/**
 * Offline smoke test of the real client in Chromium: boot with no hub and no Nakama, take the
 * "Offline practice" door, talk to an NPC, use the bank, use the Trading Terminal and change
 * zone. It checks the DOM the player sees and the game state behind it, never pixels.
 *
 * World entities are reached through the dev-only `window.__game` hook (`queue` sends the same
 * intent a click on the canvas would) because a canvas click needs screen coordinates; the
 * windows themselves are driven with real keys and clicks. `__game.advance(ms)` steps the game
 * clock so the walks take no wall time.
 */

interface QaGame {
  state: GameState;
  queue(intent: Intent): void;
  advance(ms: number): void;
  view(): unknown;
  /** The audio facade (docs/audio/SOUND_ARCHITECTURE.md §2.15); absent until it is wired in. */
  audio?: { debug(): { state: string; log: readonly string[] } };
}

declare global {
  interface Window {
    __game?: QaGame;
    __e2eView?: unknown;
  }
}

/** One sim tick (src/config/balance.ts TICK_MS) in game-clock milliseconds. */
const TICK = 600;
/** index.html asks Google Fonts for the pixel fonts; that is the one outside request expected. */
const EXPECTED_EXTERNAL = /^https:\/\/fonts\.(googleapis|gstatic)\.com\//;
/**
 * Sound files and the lazy audio runtime (dev: the /src/audio/runtime.ts module; build: the
 * runtime-<hash>.js chunk). None may load before the first click (SOUND_ARCHITECTURE §5.1).
 */
const AUDIO_REQUEST =
  /\.(ogg|m4a)(\?|$)|\/src\/audio\/runtime\.ts(\?|$)|\/runtime-[\w-]+\.js(\?|$)/;

/** Steps the game clock a tick at a time until `done` holds in the page, or fails after `ticks`. */
async function stepUntil(page: Page, done: () => boolean, ticks = 120): Promise<void> {
  for (let i = 0; i <= ticks; i++) {
    if (await page.evaluate(done)) return;
    await page.evaluate((ms) => window.__game!.advance(ms), TICK);
  }
  throw new Error(`still waiting after ${ticks} ticks: ${done.toString()}`);
}

/** Id of the nearest live entity of a definition in the current zone. */
function entityId(page: Page, defId: string): Promise<string> {
  return page.evaluate((def) => {
    const { zone, player } = window.__game!.state;
    const all = [...zone.npcs, ...zone.objects].filter((e) => e.defId === def);
    all.sort(
      (a, b) =>
        Math.hypot(a.x - player.pos.x, a.y - player.pos.y) -
        Math.hypot(b.x - player.pos.x, b.y - player.pos.y),
    );
    if (!all[0]) throw new Error(`no ${def} in ${zone.id}`);
    return all[0].id;
  }, defId);
}

/**
 * Waits for the music director's debug log to show the explore state in a zone. Skipped (with
 * an annotation) while the audio facade is not on `window.__game`.
 */
async function expectExploreLogged(page: Page, zoneId: string): Promise<void> {
  if (!(await page.evaluate(() => !!window.__game?.audio))) {
    test.info().annotations.push({
      type: 'skip',
      description: `window.__game.audio is missing: explore log for ${zoneId} not checked`,
    });
    return;
  }
  const short = zoneId.replace(/^zone_/, '');
  await expect
    .poll(
      async () => {
        await page.evaluate((ms) => window.__game!.advance(ms), TICK);
        return page.evaluate(() => [...window.__game!.audio!.debug().log]);
      },
      { message: `director log has an explore entry for ${zoneId}`, timeout: 30_000 },
    )
    .toContainEqual(expect.stringMatching(new RegExp(`explore.*${short}|${short}.*explore`)));
}

async function interact(page: Page, defId: string, action: string): Promise<void> {
  const targetId = await entityId(page, defId);
  await page.evaluate((intent) => window.__game!.queue(intent), {
    type: 'interact',
    targetId,
    action,
  } as Intent);
}

const chatLines = (page: Page) =>
  page.$$eval('.chat-line', (lines) => lines.map((line) => line.textContent ?? ''));

test('offline: boot, talk, bank, terminal, zone change', async ({ page, context }) => {
  const blocked = await guard(context);
  const errors: string[] = [];
  let clicked = false;
  const audioBeforeClick: string[] = [];
  page.on('request', (req) => {
    if (!clicked && AUDIO_REQUEST.test(req.url())) audioBeforeClick.push(req.url());
  });
  page.on('pageerror', (err) => errors.push(`pageerror: ${err.message}`));
  page.on('console', (msg) => {
    if (msg.type() === 'error' && !/ERR_BLOCKED_BY_CLIENT|ERR_NAME_NOT_RESOLVED/.test(msg.text()))
      errors.push(`console.error: ${msg.text()}`);
  });

  await test.step('boot to the Exchange floor and take the offline door', async () => {
    await page.goto('');
    const office = page.locator('.world-select .floor-office');
    await expect(office).toBeEnabled({ timeout: 90_000 });
    await expect(page.locator('.world-select .floor-join')).toHaveText('Play offline');
    expect(audioBeforeClick, 'sound or audio runtime requested before the first click').toEqual([]);
    clicked = true;
    await office.click();
    await page.waitForFunction(() => !!window.__game, null, { timeout: 120_000 });
    await expect(page.locator('.world-select')).toHaveCount(0);
    const start = await page.evaluate(() => {
      const { zone, player } = window.__game!.state;
      return { zone: zone.id, interface: player.interface, dialogue: player.dialogue };
    });
    expect(start).toEqual({ zone: 'zone_treasury', interface: null, dialogue: null });
    await expect(page.locator('canvas').first()).toBeVisible();
    await expectExploreLogged(page, 'zone_treasury');
  });

  await test.step('talk to Morelight and read the dialogue to the end', async () => {
    await interact(page, 'npc_morelight', 'Talk-to');
    await stepUntil(page, () => window.__game!.state.player.dialogue !== null);
    const dialogue = page.locator('.dialogue');
    await expect(dialogue).toBeVisible();
    await expect(dialogue.locator('.dialogue-speaker')).toHaveText('Morelight');
    await expect(dialogue.locator('.dialogue-text')).not.toBeEmpty();

    let presses = 0;
    for (; presses < 200; presses++) {
      const ui = await page.evaluate(() => {
        const el = document.querySelector<HTMLElement>('.dialogue');
        if (!window.__game!.state.player.dialogue && (!el || el.hidden)) return 'closed';
        if (!el || el.hidden || el.classList.contains('waiting')) return 'waiting';
        return el.classList.contains('choosing') ? 'choosing' : 'line';
      });
      if (ui === 'closed') break;
      if (ui === 'waiting') await page.evaluate((ms) => window.__game!.advance(ms), TICK);
      else await page.keyboard.press(ui === 'choosing' ? '1' : 'Space');
    }
    expect(presses, 'dialogue never closed').toBeLessThan(200);
    expect(presses).toBeGreaterThan(0);
    await expect(dialogue).toBeHidden();
    expect(await chatLines(page)).toContainEqual(expect.stringContaining('Talk to Morelight'));
  });

  await test.step('open the bank and close it with its close button', async () => {
    await interact(page, 'obj_bank_booth', 'Bank');
    await stepUntil(page, () => window.__game!.state.player.interface?.kind === 'bank');
    const bank = page.locator('.bank');
    await expect(bank).toBeVisible();
    await expect(bank.locator('.bank-count')).not.toBeEmpty();
    await expect(bank.locator('.deposit-all')).toBeVisible();
    await bank.locator('.window-close').click();
    await stepUntil(page, () => window.__game!.state.player.interface === null, 3);
    await expect(bank).toBeHidden();
  });

  await test.step('open the Trading Terminal and close it with Escape', async () => {
    await interact(page, 'obj_terminal', 'Use');
    await stepUntil(page, () => window.__game!.state.player.interface?.kind === 'terminal');
    expect(await page.evaluate(() => window.__game!.state.player.interface)).toEqual({
      kind: 'terminal',
      shopId: 'shop_terminal',
    });
    const terminal = page.locator('.terminal-window:not(.exchange-window)');
    await expect(terminal).toBeVisible();
    expect(await terminal.locator('.terminal-item:visible').count()).toBeGreaterThan(3);
    await expect(terminal.locator('.terminal-footer')).not.toBeEmpty();
    await page.keyboard.press('Escape');
    await stepUntil(page, () => window.__game!.state.player.interface === null, 3);
    await expect(terminal).toBeHidden();
  });

  await test.step('enter the Trenches: the zone and its view change', async () => {
    await page.evaluate(() => (window.__e2eView = window.__game!.view()));
    await interact(page, 'obj_trench_entrance', 'Enter');
    await stepUntil(page, () => window.__game!.state.zone.id === 'zone_trenches');
    expect(await page.evaluate(() => window.__game!.view() !== window.__e2eView)).toBe(true);
    expect(await chatLines(page)).toContainEqual(expect.stringContaining('Enter the Trenches'));
    await expect(page.locator('.minimap').first()).toBeVisible();
    await expectExploreLogged(page, 'zone_trenches');
  });

  const unexpected = blocked.filter((url) => !EXPECTED_EXTERNAL.test(url));
  expect(unexpected, 'requests the offline client must not make').toEqual([]);
  expect(errors).toEqual([]);
});
