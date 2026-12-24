import { describe, expect, it } from 'vitest';
import { HubSdkError, type HubSdk } from '@metaverse/hub-sdk';
import { HubBridge } from '../src/hub/bridge';
import { OnlineExchange } from '../src/game/onlineExchange';
import { newGame } from './helpers';

function setup(answer: (tickets: number, key: string) => Promise<unknown>) {
  const calls: { tickets: number; key: string }[] = [];
  const sdk = {
    exchange: (tickets: number, key: string) => {
      calls.push({ tickets, key });
      return answer(tickets, key);
    },
  } as unknown as HubSdk;
  const bridge = new HubBridge(sdk);
  bridge.mode = 'hub';
  const { state } = newGame();
  state.hubSession.mode = 'hub';
  state.player.currencies.tickets = 120;
  const said: string[] = [];
  let refreshes = 0;
  let n = 0;
  const ex = new OnlineExchange(
    state,
    bridge,
    (t) => said.push(t),
    () => refreshes++,
    () => `key-${++n}`,
  );
  return { ex, calls, said, state, refreshes: () => refreshes };
}

describe('online exchange', () => {
  it('offers steps up to the server wallet and asks the world to re-read it after', async () => {
    const t = setup(async () => ({ verse: 5, balance: 70, receiptId: 'r', verseCapLeft: 45 }));
    expect(t.ex.amounts()).toEqual([10, 20, 30, 40, 50, 60, 70, 80, 90, 100, 110, 120]);
    await t.ex.request(50);
    expect(t.calls).toEqual([{ tickets: 50, key: 'key-1' }]);
    expect(t.state.hubSession.verseCapLeft).toBe(45);
    expect(t.refreshes()).toBe(1);
    expect(t.said.at(-1)).toContain('50 Tickets for 5 Verse');
  });

  it('reuses the key after a lost answer, so a retry cannot pay twice', async () => {
    let fail = true;
    const t = setup(async () => {
      if (fail) throw new HubSdkError('rpc_failed', 'lost');
      return { verse: 1, balance: 110 };
    });
    await t.ex.request(10);
    fail = false;
    await t.ex.request(10);
    expect(t.calls.map((c) => c.key)).toEqual(['key-1', 'key-1']);
  });

  it('keeps the key after an SDK timeout too (the request may have gone through)', async () => {
    let fail = true;
    const t = setup(async () => {
      if (fail) throw new HubSdkError('timeout', 'no answer in 15000 ms');
      return { verse: 1, balance: 110, receiptId: 'r1' };
    });
    await t.ex.request(10);
    expect(t.said.at(-1)).toMatch(/did not answer/);
    fail = false;
    await t.ex.request(10);
    expect(t.calls.map((c) => c.key)).toEqual(['key-1', 'key-1']);
  });

  it('goes by details.queued before the code: a refusal for want of Tickets can be undecided', async () => {
    const none = undefined;
    const t = setup(async () => {
      throw new HubSdkError('insufficient_tickets', 'x', none, none, none, none, { queued: true });
    });
    await t.ex.request(10);
    expect(t.said.at(-1)).toMatch(/^Your exchange of 10 Tickets is not confirmed yet\./);
    await t.ex.request(10);
    expect(t.calls.map((c) => c.key)).toEqual(['key-1', 'key-1']);
  });

  it('announces one receipt once, even if the hub answers it again', async () => {
    const t = setup(async () => ({ verse: 1, balance: 110, receiptId: 'same' }));
    await t.ex.request(10);
    await t.ex.request(10);
    expect(t.said.filter((l) => /You exchange/.test(l))).toHaveLength(1);
  });

  describe('after the hub session has ended', () => {
    const over = (queued?: boolean) =>
      new HubSdkError(
        'session_closed',
        'over',
        undefined,
        undefined,
        undefined,
        undefined,
        queued === undefined ? undefined : { queued },
      );

    it('keeps the key while an earlier send of it has no answer (details.queued)', async () => {
      const answers = [new HubSdkError('timeout', 'lost'), over(true), over(true)];
      const t = setup(async () => {
        throw answers.shift();
      });
      await t.ex.request(10);
      await t.ex.request(10);
      expect(t.said.at(-1)).toMatch(/^Your exchange of 10 Tickets is not confirmed\. It may still/);
      expect(t.said.at(-1)).toMatch(/session has ended/);
      // Another amount does not start either: the open one is asked about first.
      await t.ex.request(50);
      expect(t.said.at(-1)).toMatch(/^Your exchange of 10 Tickets is not confirmed\./);
      expect(t.calls).toEqual([
        { tickets: 10, key: 'key-1' },
        { tickets: 10, key: 'key-1' },
        { tickets: 10, key: 'key-1' },
      ]);
    });

    it('says that nothing was taken, and starts anew, when it was not sent', async () => {
      const t = setup(async () => {
        throw over(false);
      });
      await t.ex.request(10);
      expect(t.said).toHaveLength(1);
      expect(t.said[0]).toMatch(/^No Tickets were exchanged\. Your hub session has ended\./);
      await t.ex.request(10);
      expect(t.calls.map((c) => c.key)).toEqual(['key-1', 'key-2']);
    });

    it('goes by details.queued also when the code alone reads as a lost answer', async () => {
      const t = setup(async () => {
        const none = undefined;
        throw new HubSdkError('rpc_failed', 'over', none, none, none, none, { queued: false });
      });
      await t.ex.request(10);
      await t.ex.request(10);
      expect(t.calls.map((c) => c.key)).toEqual(['key-1', 'key-2']);
    });

    it('keeps a key sent before when the SDK does not say (0.16.1)', async () => {
      const answers = [new HubSdkError('timeout', 'lost'), over(), over()];
      const t = setup(async () => {
        throw answers.shift();
      });
      await t.ex.request(10);
      await t.ex.request(10);
      await t.ex.request(10);
      expect(t.calls.map((c) => c.key)).toEqual(['key-1', 'key-1', 'key-1']);
    });

    it('does not call an earlier try untaken because the last one was (another tab may send it)', async () => {
      const answers = [new HubSdkError('timeout', 'lost'), over(false), over(false)];
      const t = setup(async () => {
        throw answers.shift();
      });
      await t.ex.request(10);
      await t.ex.request(50);
      expect(t.said.at(-1)).toMatch(
        /^Your exchange of 10 Tickets was not confirmed\. Your Tickets/,
      );
      // The other amount did not start behind it; the next press is a new exchange.
      await t.ex.request(50);
      expect(t.said.at(-1)).toMatch(/^No Tickets were exchanged\./);
      expect(t.calls.map((c) => c.key)).toEqual(['key-1', 'key-1', 'key-2']);
    });

    it('announces no exchange when the SDK had no session to send it on', async () => {
      const t = setup(async () => ({ verse: 0, balance: 0, receiptId: 'noop' }));
      await t.ex.request(10);
      expect(t.said.join()).not.toMatch(/You exchange/);
      expect(t.said.at(-1)).toMatch(/^No Tickets were exchanged/);
    });

    it('still waits for an earlier try when a later one was not even sent', async () => {
      const t = setup(async () => {
        if (t.calls.length === 1) throw new HubSdkError('timeout', 'lost');
        return { verse: 0, balance: 0, receiptId: 'noop' };
      });
      await t.ex.request(10);
      await t.ex.request(10);
      expect(t.said.at(-1)).toMatch(/^Your exchange of 10 Tickets is not confirmed\. It may still/);
      await t.ex.request(50);
      expect(t.calls.map((c) => c.key)).toEqual(['key-1', 'key-1', 'key-1']);
    });
  });

  it('is unavailable without a live hub session', async () => {
    const t = setup(async () => ({}));
    t.state.hubSession.mode = 'standalone';
    expect(t.ex.amounts()).toEqual([]);
    await t.ex.request(10);
    expect(t.calls).toEqual([]);
    expect(t.said).toContain('The exchange needs the hub.');
  });
});
