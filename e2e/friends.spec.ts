import { devices, expect, test, type Page } from 'playwright/test';
import { guard } from './netguard';

/**
 * The windows of the hub's friends (src/ui/bringFriends.ts), with a stand-in for the hub. Here is only
 * what needs a real layout or a real focus; the rest is in tests/friends-windows.test.ts.
 */
interface Shown {
  open(): void;
}
/** The page's own modules. Their types need Vite's, which these tests do without. */
interface Ui {
  FriendRequests: new (deps: object) => Shown & { load(): Promise<void> };
  BringFriends: new (deps: object) => Shown;
  OverlayStack: new () => object;
}
interface FriendRequest {
  userId: string;
  name: string;
}
interface Stand {
  requests: FriendRequest[];
  answers: string[];
  /** What the hub makes of the next answer: a result, or a code to refuse with. */
  next: 'friends' | 'declined' | 'gone' | 'friends_full' | 'session_closed';
  /** The hub does not answer the next read. */
  silent: boolean;
  changed(): void;
  open(): void;
  retry(): void;
}
declare global {
  interface Window {
    __stand: Stand;
  }
}

const { userAgent } = devices['Pixel 7'];
const SIZES = [
  { width: 320, height: 568, phone: true },
  { width: 568, height: 320, phone: true },
  { width: 1280, height: 720, phone: false },
];

async function start(page: Page): Promise<void> {
  await guard(page.context());
  await page.goto('');
  await expect(page.locator('.world-select .floor-office')).toBeEnabled({ timeout: 90_000 });
  await page.evaluate(async () => {
    const at = '/play/peoples-bitcoin/src/ui/';
    const ui = (await import(at + 'bringFriends.ts')) as Ui;
    const { OverlayStack } = (await import(at + 'overlay.ts')) as Ui;
    const listeners: (() => void)[] = [];
    const refuse = (code: string) => Object.assign(new Error(code), { code });
    const stand: Stand = {
      requests: [
        'Ann',
        'Bob the Builder',
        'Cem',
        'MMMMMMMMMMMMMMM',
        'Eve',
        'Fox',
        'Gus',
        'Hal',
      ].map((name) => ({ userId: name, name })),
      answers: [],
      next: 'friends',
      silent: false,
      changed: () => listeners.forEach((run) => run()),
      open: () => window.open(),
      retry: () => {},
    };
    let signedOut = false;
    const window_ = new ui.FriendRequests({
      overlays: new OverlayStack(),
      account: { label: () => (signedOut ? 'Sign in' : null), onChange: () => {}, run: () => {} },
      refused: () => (signedOut = true),
      friends: {
        guest: false,
        get requests() {
          return stand.requests;
        },
        onChange: (run: () => void) => void listeners.push(run),
        watch: () => {},
        read: async () => {
          if (stand.silent) throw refuse('timeout');
        },
        answer: async (userId: string) => {
          const { next } = stand;
          stand.answers.push(userId);
          if (next === 'friends_full' || next === 'session_closed') throw refuse(next);
          stand.requests = stand.requests.filter((one) => one.userId !== userId);
          stand.changed();
          return next;
        },
      },
    });
    stand.open = () => window_.open();
    stand.retry = () => void window_.load();
    window.__stand = stand;
  });
}

for (const { width, height, phone } of SIZES)
  test(`friend requests: no row moves by an answer, ${width}x${height}`, async ({ browser }) => {
    const context = await browser.newContext({
      viewport: { width, height },
      ...(phone ? { userAgent, isMobile: true, hasTouch: true } : {}),
    });
    const page = await context.newPage();
    await start(page);
    await page.evaluate(() => window.__stand.open());
    const rows = page.locator('.request-row');
    await expect(rows).toHaveCount(8);
    const places = () =>
      rows.evaluateAll((all) =>
        all.map((e) => {
          const { top, height: tall } = e.getBoundingClientRect();
          return [Math.round(top), Math.round(tall)];
        }),
      );
    let before: number[][] = [];
    const status = page.locator('.friends-window .status');
    const answer = async (name: string, button: string, next: Stand['next'], shows: string) => {
      await page.waitForTimeout(450); // src/input/config.ts ASK.freshMs
      await page.evaluate((what) => (window.__stand.next = what), next);
      const press = page.getByRole('button', { name: `${button}: ${name}` });
      await press.scrollIntoViewIfNeeded();
      before = await places();
      await press.click();
      await expect(page.locator('.friends-window')).toContainText(shows);
      expect(await places(), `${button} → ${next}`).toEqual(before);
      // Nothing that is said is cut off.
      expect(await status.evaluate((e) => e.scrollHeight - e.clientHeight)).toBeLessThanOrEqual(1);
    };
    await answer('Ann', 'Accept', 'friends', 'You are friends now.');
    await answer('Bob the Builder', 'Decline', 'declined', 'Declined.');
    await answer('Cem', 'Accept', 'gone', 'say yes');
    await answer('MMMMMMMMMMMMMMM', 'Accept', 'friends_full', 'list in the hub is full');
    // Taken back, or ended by a block, while the window is open.
    await page.evaluate(() => {
      window.__stand.requests = window.__stand.requests.filter((one) => one.name !== 'Eve');
      window.__stand.changed();
    });
    expect(await places()).toEqual(before);
    await answer('MMMMMMMMMMMMMMM', 'Accept', 'session_closed', 'Sign in again');
    await expect(
      page.locator('.friends-window').getByRole('button', { name: 'Sign in' }),
    ).toBeVisible();
    await page.evaluate(() => {
      window.__stand.silent = true;
      window.__stand.retry();
    });
    await expect(page.getByRole('button', { name: 'Try again' })).toBeVisible();
    expect(await places(), 'with every button in the head').toEqual(before);
    await context.close();
  });

test('friend requests: a tap on the next person answers the next person', async ({ browser }) => {
  const context = await browser.newContext({
    viewport: { width: 320, height: 568 },
    userAgent,
    isMobile: true,
    hasTouch: true,
  });
  const page = await context.newPage();
  await start(page);
  await page.evaluate(() => window.__stand.open());
  await page.waitForTimeout(450);
  const at = async (name: string) => {
    const box = (await page.getByRole('button', { name }).boundingBox())!;
    return [box.x + box.width / 2, box.y + box.height / 2] as const;
  };
  await page.touchscreen.tap(...(await at('Accept: Ann')));
  await page.waitForTimeout(450);
  const cem = await at('Decline: Cem');
  await page.evaluate(() => (window.__stand.next = 'declined'));
  await page.touchscreen.tap(...(await at('Decline: Bob')));
  await page.waitForTimeout(450);
  await page.touchscreen.tap(...cem);
  await expect
    .poll(() => page.evaluate(() => window.__stand.answers))
    .toEqual(['Ann', 'Bob the Builder', 'Cem']);
  await context.close();
});

for (const nowhere of [false, true])
  test(`Bring your friends takes no focus from the feedback window${nowhere ? ', nor behind it' : ''}`, async ({
    page,
  }) => {
    await guard(page.context());
    await page.goto('');
    await page.locator('.world-select .floor-office').click({ timeout: 90_000 });
    await page.waitForFunction(() => !!window.__game, null, { timeout: 120_000 });
    await page.evaluate(async () => {
      const at = '/play/peoples-bitcoin/src/ui/';
      const ui = (await import(at + 'bringFriends.ts')) as Ui;
      const { OverlayStack } = (await import(at + 'overlay.ts')) as Ui;
      let answer: (names: object) => void = () => {};
      const bring = new ui.BringFriends({
        overlays: new OverlayStack(),
        refused: () => {},
        say: () => {},
        friends: {
          guest: false,
          requests: [],
          oldNames: () => new Promise((done) => (answer = done)),
          ask: () => Promise.reject(new Error('nobody was asked')),
        },
      });
      window.__stand = {
        open: () => bring.open(),
        changed: () => answer({ names: [{ userId: 'a', name: 'Ann', state: 'ask' }], left: 50 }),
      } as Stand;
      bring.open();
    });
    const feedback = () =>
      page.evaluate(() =>
        (window.__game as unknown as { feedback: { open(): void } }).feedback.open(),
      );
    const holder = () =>
      page.evaluate(() => {
        const at = document.activeElement;
        return at?.shadowRoot ? 'feedback' : (at?.className ?? '');
      });
    await feedback();
    await expect.poll(holder).toBe('feedback');
    if (nowhere) await page.evaluate(() => (document.activeElement as HTMLElement).blur());
    await page.evaluate(() => window.__stand.changed());
    await expect(page.locator('.friend-row')).toHaveCount(1);
    expect(await holder()).toBe(nowhere ? '' : 'feedback');
    if (!nowhere) await page.keyboard.type('a b');
    await expect(page.locator('.friend-row')).toHaveAttribute('aria-pressed', 'false');
  });
