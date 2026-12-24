import { afterEach, describe, expect, it, vi } from 'vitest';
import { HubSdkError, type HubSdk } from '@metaverse/hub-sdk';
import { HubBridge } from '../src/hub/bridge';
import { OnlineExchange } from '../src/game/onlineExchange';
import { sessionEndedText } from '../src/hub/account';
import { OpenExchangeStore } from '../src/hub/openExchange';
import type { SessionState } from '../src/hub/sdkNext';
import { ExchangeWindow } from '../src/ui/exchange';
import { fake, fakeDom } from './domFakes';
import { newGame } from './helpers';

function setup(answer: (tickets: number, key: string) => Promise<unknown>) {
  const calls: { tickets: number; key: string }[] = [];
  let session: SessionState = { status: 'live' };
  const sdk = {
    sessionState: () => session,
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
    new OpenExchangeStore(bridge, null),
    () => `key-${++n}`,
  );
  const become = (next: SessionState) => (session = next);
  return { ex, calls, said, state, become, refreshes: () => refreshes };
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

describe('the exchange window when the hub session ends while it is open', () => {
  const ENDED: SessionState = { status: 'ended', reason: 'expired', savesContinue: true };
  afterEach(() => vi.unstubAllGlobals());

  /** The window, drawn as main.ts draws it in every frame. */
  function open(t: ReturnType<typeof setup>) {
    fakeDom();
    const w = new ExchangeWindow(
      document.createElement('div'),
      (tickets) => void t.ex.request(tickets),
      () => {},
    );
    const left = () => t.state.hubSession.verseCapLeft;
    return () => {
      const { tickets } = t.state.player.currencies;
      const { ex } = t;
      w.update(true, tickets, ex.amounts(), ex.isPending(), left(), ex.available(), ex.ended());
      return {
        status: fake(w.el).querySelector('.exchange-status')!.textContent,
        amounts: fake(w.el)
          .querySelector('.exchange-amounts')!
          .children.map((b) => b.textContent),
      };
    };
  }

  it('says so and offers no amount: the hub takes no new exchange', () => {
    const t = setup(async () => ({}));
    const draw = open(t);
    expect(draw().amounts).toHaveLength(12);
    expect(draw().status).toMatch(/^Choose an amount\./);
    t.become(ENDED);
    expect(draw()).toEqual({ status: sessionEndedText('world', ENDED), amounts: [] });
  });

  it('can still ask about one that is not confirmed, and about no other', async () => {
    const t = setup(async () => {
      throw new HubSdkError('timeout', 'lost');
    });
    const draw = open(t);
    const all = draw().amounts;
    await t.ex.request(50);
    expect(draw().amounts).toEqual(all); // its button is one of them
    t.become(ENDED);
    expect(draw().amounts).toEqual(['50']);
    await t.ex.request(50);
    expect(t.calls.map((c) => c.key)).toEqual(['key-1', 'key-1']);
  });

  it('asks about one that the hub did take: more than the Tickets that are left', async () => {
    const answers = [new HubSdkError('timeout', 'lost'), { verse: 8, balance: 40, receiptId: 'r' }];
    const t = setup(async () => {
      const answer = answers.shift();
      if (answer instanceof Error) throw answer;
      return answer;
    });
    const draw = open(t);
    await t.ex.request(80);
    t.state.player.currencies.tickets = 40; // the world has read the wallet again
    // Its button stays among the amounts that the wallet still covers, and after the end alone.
    expect(draw().amounts).toEqual(['10', '20', '30', '40', '80']);
    t.become(ENDED);
    expect(draw().amounts).toEqual(['80']);
    await t.ex.request(80);
    expect(t.calls.map((c) => c.key)).toEqual(['key-1', 'key-1']);
    expect(t.said.at(-1)).toBe('You exchange 80 Tickets for 8 Verse.');
    expect(draw().amounts).toEqual([]);
  });
});
