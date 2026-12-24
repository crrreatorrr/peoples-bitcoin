/** QA findings in the offline driver, shop text, exchange, test world and loading. */
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { HubSdkError, type HubSdk } from '@metaverse/hub-sdk';
import { TICK_MS } from '../src/config/balance';
import { LocalDriver } from '../src/game/driver';
import { OfflineShop } from '../src/game/offlineShop';
import { OnlineExchange } from '../src/game/onlineExchange';
import { HubBridge } from '../src/hub/bridge';
import { OpenExchangeStore } from '../src/hub/openExchange';
import { memoryIO } from '../src/net/loopbackTransport';
import { watchContextLoss } from '../src/render/contextLoss';
import { loadZoneModels } from '../src/render/zoneAssets';
import type { Intent } from '../src/sim/state';
import { content, newGame } from './helpers';

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('a tick that throws (EDGE-9)', () => {
  const boom = () =>
    new Proxy({ type: 'moveItem' } as unknown as Intent, {
      get(t, k) {
        if (k === 'from') throw new Error('injected');
        return Reflect.get(t, k) as unknown;
      },
    });

  it('does not repeat actions that already ran, and keeps the ones it had not reached', () => {
    const { state, ctx } = newGame();
    state.player.interface = { kind: 'terminal', shopId: 'shop_terminal' };
    state.player.currencies.tickets = 1000;
    const rounds = () =>
      state.player.inventory.reduce((n, s) => n + (s?.itemId === 'item_rounds' ? s.qty : 0), 0);
    const before = rounds();
    const driver = new LocalDriver(state, ctx, 0);
    const running = state.player.running;
    driver.queue({ type: 'buy', itemId: 'item_rounds', qty: 1 });
    driver.queue(boom());
    driver.queue({ type: 'toggleRun' });
    driver.advance(TICK_MS);
    expect(driver.takeFailure()?.error).toBeInstanceOf(Error);
    expect(state.player.running).toBe(running);
    const paid = 1000 - state.player.currencies.tickets;
    expect(paid).toBeGreaterThan(0);
    const bought = rounds() - before;
    for (let i = 2; i <= 4; i++) {
      driver.advance(TICK_MS * i);
      expect(driver.takeFailure()).toBeNull();
    }
    expect(1000 - state.player.currencies.tickets).toBe(paid);
    expect(rounds() - before).toBe(bought);
    expect(state.player.running).toBe(!running); // once, not lost
  });

  it('knows when every queued action has been through a tick (PLAY-3)', () => {
    const { state, ctx } = newGame();
    const driver = new LocalDriver(state, ctx, 0);
    expect(driver.settled()).toBe(true);
    driver.queue({ type: 'toggleRun' });
    expect(driver.settled()).toBe(false);
    driver.advance(TICK_MS);
    expect(driver.settled()).toBe(true);
  });
});

describe('Value of goods worth under a Ticket (SIM-10)', () => {
  it('says the fraction the sale will say, not "Worth 0"', () => {
    const { state, ctx } = newGame();
    const said: string[] = [];
    const shop = new OfflineShop(
      state,
      ctx,
      (t) => said.push(t),
      () => undefined,
      () => true,
      {} as HubBridge,
    );
    shop.describeValue('item_scrap_hash');
    expect(said).toEqual(['The Terminal will pay 0.28 Tickets for a Scrap Hash.']);
    const worthless = [...ctx.content.items.values()].find(
      (i) => i.value === 0 && !ctx.content.ticketPrices.some((r) => r.itemId === i.id),
    )!;
    shop.describeValue(worthless.id);
    expect(said[1]).toBe('Worth 0 Tickets');
  });
});

describe('a lost exchange answer, then another amount (NET-14)', () => {
  const setup = (answers: (string | object)[]) => {
    const calls: { tickets: number; key: string }[] = [];
    const sdk = {
      exchange: async (tickets: number, key: string) => {
        calls.push({ tickets, key });
        const a = answers.shift();
        if (a === 'offline') throw new TypeError('Failed to fetch'); // as the SDK passes it on
        if (typeof a === 'string') throw new HubSdkError(a as 'timeout', a);
        return a;
      },
    } as unknown as HubSdk;
    const bridge = new HubBridge(sdk);
    bridge.mode = 'hub';
    const { state } = newGame();
    state.hubSession.mode = 'hub';
    state.player.currencies.tickets = 120;
    const said: string[] = [];
    let n = 0;
    const ex = new OnlineExchange(
      state,
      bridge,
      (t) => said.push(t),
      () => undefined,
      new OpenExchangeStore(bridge, null),
      () => undefined,
      () => `key-${++n}`,
    );
    return { ex, calls, said };
  };

  it('settles the first with its own key and does not exchange the second as well', async () => {
    const t = setup(['timeout', { verse: 1, balance: 110, receiptId: 'r1' }, { verse: 2 }]);
    await t.ex.request(10);
    await t.ex.request(20);
    expect(t.calls).toEqual([
      { tickets: 10, key: 'key-1' },
      { tickets: 10, key: 'key-1' },
    ]);
    expect(t.said.at(-1)).toMatch(/earlier exchange.*10 Tickets for 1 Verse/);
    await t.ex.request(20);
    expect(t.calls[2]).toEqual({ tickets: 20, key: 'key-2' });
  });

  it('keeps waiting on the first while it stays unanswered', async () => {
    const t = setup(['timeout', 'offline', { verse: 1 }]);
    await t.ex.request(10);
    await t.ex.request(20);
    await t.ex.request(30);
    expect(t.calls.map((c) => c.key)).toEqual(['key-1', 'key-1', 'key-1']);
  });

  it('goes on to the new amount when the hub refuses the first', async () => {
    const t = setup(['timeout', 'insufficient_tickets', { verse: 2, balance: 100 }]);
    await t.ex.request(10);
    await t.ex.request(20);
    expect(t.calls.at(-1)).toEqual({ tickets: 20, key: 'key-2' });
    expect(t.said.at(-1)).toMatch(/20 Tickets for 2 Verse/);
  });
});

describe('the practice world shop (PLAY-11)', () => {
  it('charges and pays the prices the Terminal shows', () => {
    const c = content();
    const io = memoryIO(1000, c);
    const who = { userId: 'u' } as Parameters<typeof io.spendTickets>[0];
    const price = (id: string) =>
      c.ticketPrices.find((r) => r.shopId === 'shop_terminal' && r.itemId === id)!;
    const rounds = price('item_rounds');
    expect(io.spendTickets(who, 'shop_terminal', 'item_rounds', 2, 'k')).toEqual({
      balance: 1000 - rounds.price * 2,
    });
    const sold = c.ticketPrices.find((r) => r.shopId === 'shop_terminal' && r.sellPrice > 1)!;
    expect(io.sellItem(who, 'shop_terminal', sold.itemId, 1, 'k')).toEqual({
      balance: 1000 - rounds.price * 2 + sold.sellPrice,
    });
  });
});

describe('a stalled model download (EDGE-8)', () => {
  it('stops waiting after the limit', async () => {
    vi.useFakeTimers();
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const done = vi.fn();
    void loadZoneModels({ ensure: () => new Promise(() => {}) }, ['a'], 5000).then(done);
    await vi.advanceTimersByTimeAsync(4999);
    expect(done).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(done).toHaveBeenCalledWith(false);
  });

  it('a download that fails after the limit is not an unhandled rejection', async () => {
    vi.useFakeTimers();
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    let fail: (e: Error) => void = () => {};
    const loader = { ensure: () => new Promise<void>((_, r) => (fail = r)) };
    const done = loadZoneModels(loader, ['a'], 5000);
    await vi.advanceTimersByTimeAsync(5000);
    await done;
    fail(new Error('reset'));
    await vi.advanceTimersByTimeAsync(0); // vitest fails the run on an unhandled rejection
  });

  it('a load in time leaves no timer behind', async () => {
    vi.useFakeTimers();
    const ready = { ensure: () => Promise.resolve() };
    await expect(loadZoneModels(ready, ['a'], 5000)).resolves.toBe(true);
    expect(vi.getTimerCount()).toBe(0);
  });
});

describe('lost graphics context (EDGE-3)', () => {
  it('pauses and says so once, then resumes once', () => {
    const canvas = new EventTarget();
    const release = vi.fn();
    const hold = vi.fn(() => release);
    const show = vi.fn();
    const restored = vi.fn();
    watchContextLoss(canvas, { hold, show, restored });
    canvas.dispatchEvent(new Event('webglcontextlost'));
    canvas.dispatchEvent(new Event('webglcontextlost'));
    expect(hold).toHaveBeenCalledTimes(1);
    expect(show.mock.calls).toEqual([[true]]);
    canvas.dispatchEvent(new Event('webglcontextrestored'));
    canvas.dispatchEvent(new Event('webglcontextrestored'));
    expect(release).toHaveBeenCalledTimes(1);
    expect(show.mock.calls).toEqual([[true], [false]]);
    expect(restored).toHaveBeenCalledTimes(1);
  });

  it('online there is nothing to hold: the message still shows', () => {
    const canvas = new EventTarget();
    const show = vi.fn();
    watchContextLoss(canvas, { hold: () => null, show, restored: () => undefined });
    canvas.dispatchEvent(new Event('webglcontextlost'));
    canvas.dispatchEvent(new Event('webglcontextrestored'));
    expect(show.mock.calls).toEqual([[true], [false]]);
  });
});

describe('wiring in main.ts', () => {
  const main = new TextDecoder().decode(readFileSync('src/main.ts'));

  it("other players' names go under the panels (PLAY-10)", () => {
    expect(main).toMatch(/hudRoot\.prepend\(nameplateLayer\)/);
  });

  it('the feedback shortcut leaves N alone while a binding waits for its key (PLAY-12)', () => {
    expect(main).toMatch(/createFeedback\(bridge\.sdk, \(\) => !pad\?\.capturing\)/);
  });
});
