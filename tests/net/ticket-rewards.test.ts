/** Online Ticket rewards on the world host: quest earns, cap room, shop refusals, wallet reads. */
import { describe, expect, it } from 'vitest';
import { NET } from '../../src/config/balance';
import { OP } from '../../src/net/protocol';
import { grantQuestTickets } from '../../src/sim/ledger';
import { walletError } from '../../src/sim/terminal';
import { testWorld } from './helpers';

const TUTORIAL_USD = 669; // round(sqrt(669)) = 26 Tickets

/** Earn replies that follow the hub's whole-or-nothing session cap (200 for this hub session). */
function hubCaps(w: ReturnType<typeof testWorld>): void {
  let used = 0;
  w.io.earnReply = (amount) => {
    if (used + amount > 200)
      return { error: 'session_ticket_cap', sessionCapLeft: 200 - used, capLeft: 200 - used };
    used += amount;
    return {};
  };
}

describe('online quest Ticket rewards', () => {
  it('a quest reward refused by the session cap is paid in the next hub session', () => {
    const w = testWorld();
    w.join('a');
    const view = w.host.viewOf('a')!;
    w.io.earnReply = (_a, reason) => (reason === 'pb_quest' ? { error: 'session_ticket_cap' } : {});
    grantQuestTickets(view, 'quest_tutorial', TUTORIAL_USD, []);
    w.ticks(1);
    expect(view.player.ledger.questEarns[0].status).toBe('capped');

    // The player leaves for the hub and comes back through a new portal visit (a new sid).
    w.io.earnReply = () => ({});
    w.leave('a');
    w.ticks(NET.logoutGraceTicks + 2);
    expect(w.host.viewOf('a')).toBeUndefined();
    w.join('a', 'a', true, 'sid-a-2');
    w.ticks(2);
    const quest = w.io.earns.filter((e) => e.reason === 'pb_quest');
    expect(quest).toHaveLength(2);
    expect(quest[1].key).toBe(quest[0].key);
    expect(quest[1].amount).toBe(26);
    const again = w.host.viewOf('a')!;
    expect(again.player.ledger.questEarns[0].status).toBe('acked');
    expect(again.player.currencies.tickets).toBe(26);
  });

  it('a reconnect inside the logout grace with a new sid also retries a capped reward', () => {
    const w = testWorld();
    w.join('a');
    const view = w.host.viewOf('a')!;
    w.io.earnReply = (_a, reason) => (reason === 'pb_quest' ? { error: 'session_ticket_cap' } : {});
    grantQuestTickets(view, 'quest_tutorial', TUTORIAL_USD, []);
    w.ticks(1);
    w.io.earnReply = () => ({});
    w.leave('a');
    w.ticks(1);
    w.join('a', 'a', true, 'sid-a-2');
    w.ticks(2);
    expect(w.io.earns.filter((e) => e.reason === 'pb_quest')).toHaveLength(2);
    expect(view.player.ledger.questEarns[0].status).toBe('acked');
  });

  it('a capped reward is not resent in the same hub session', () => {
    const w = testWorld();
    w.join('a');
    const view = w.host.viewOf('a')!;
    w.io.earnReply = (_a, reason) => (reason === 'pb_quest' ? { error: 'session_ticket_cap' } : {});
    grantQuestTickets(view, 'quest_tutorial', TUTORIAL_USD, []);
    w.ticks(NET.ticketFlushEveryTicks * 2);
    expect(w.io.earns.filter((e) => e.reason === 'pb_quest')).toHaveLength(1);
    expect(view.player.ledger.questEarns[0].status).toBe('capped');
  });

  it('a reward the hub refuses for good leaves the wallet at the server balance', () => {
    const w = testWorld();
    w.join('a');
    w.io.balances.set('a', 40);
    const view = w.host.viewOf('a')!;
    w.io.earnReply = () => ({ error: 'amount_over_rule' });
    grantQuestTickets(view, 'quest_tutorial', TUTORIAL_USD, []);
    w.ticks(1);
    expect(view.player.ledger.questEarns[0].status).toBe('acked');
    expect(view.player.currencies.tickets).toBe(40);
  });
});

describe('online cap room', () => {
  it('a paid quest reward shrinks the room the next stream batch is sized to', () => {
    const w = testWorld();
    w.join('a');
    const view = w.host.viewOf('a')!;
    hubCaps(w);
    grantQuestTickets(view, 'quest_tutorial', TUTORIAL_USD, []);
    w.ticks(1);
    expect(view.player.ledger.questEarns[0].status).toBe('acked');
    view.player.ledger.streams.pb_drop.pending = 500;
    w.ticks(NET.ticketFlushEveryTicks + 1);
    const drops = w.io.earns.filter((e) => e.reason === 'pb_drop');
    expect(drops[0]?.amount).toBe(174);
    expect(view.player.ledger.batches.pb_drop).toBeUndefined();
    expect(w.io.balances.get('a')).toBe(200);
  });

  it('a capped quest reward is sent before stream batches in the next session', () => {
    const w = testWorld();
    w.join('a');
    const view = w.host.viewOf('a')!;
    w.io.earnReply = (_a, reason) => (reason === 'pb_quest' ? { error: 'session_ticket_cap' } : {});
    grantQuestTickets(view, 'quest_tutorial', TUTORIAL_USD, []);
    w.ticks(1);
    w.leave('a');
    w.ticks(NET.logoutGraceTicks + 2);
    // Plenty of stream Tickets wait too; the one-off reward must not lose the room to them.
    const saved = w.io.storage.get('a')!.data as {
      player: { ledger: { streams: Record<string, { pending: number }> } };
    };
    saved.player.ledger.streams.pb_drop.pending = 1000;
    hubCaps(w);
    w.join('a', 'a', true, 'sid-a-2');
    w.ticks(NET.ticketFlushEveryTicks + 2);
    const again = w.host.viewOf('a')!;
    expect(again.player.ledger.questEarns[0].status).toBe('acked');
    const drops = w.io.earns.filter((e) => e.reason === 'pb_drop');
    expect(drops.at(-1)?.amount).toBe(174);
    expect(w.io.balances.get('a')).toBe(200);
  });
});

describe('online shop refusals', () => {
  it("the hub's insufficient_tickets reads as not enough Tickets", () => {
    expect(walletError('insufficient_tickets')).toBe("You don't have enough Tickets.");
  });

  it('a buy the player cannot afford says so, not that the Terminal is offline', () => {
    const w = testWorld();
    w.join('a');
    w.io.balances.set('a', 0);
    const view = w.host.viewOf('a')!;
    view.player.interface = { kind: 'terminal', shopId: 'shop_terminal' };
    w.take('a');
    w.send('a', OP.INTENTS, { seq: 1, intents: [{ type: 'buy', itemId: 'item_rounds', qty: 1 }] });
    w.ticks(1);
    const text = JSON.stringify(w.take('a'));
    expect(text).toContain("You don't have enough Tickets.");
    expect(text).not.toContain('The Terminal is offline');
  });
});

describe('online wallet refresh after an exchange', () => {
  it('a refresh asked for too soon is done once the limit allows, not dropped', () => {
    const w = testWorld();
    w.join('a');
    const view = w.host.viewOf('a')!;
    w.io.balances.set('a', 300);
    w.send('a', OP.WALLET, {});
    w.ticks(1);
    expect(view.player.currencies.tickets).toBe(300);
    // A second exchange answers a moment later; the hub now holds less.
    w.io.balances.set('a', 200);
    w.send('a', OP.WALLET, {});
    w.ticks(NET.walletRefreshMinTicks + 1);
    expect(view.player.currencies.tickets).toBe(200);
  });
});

describe('online earn and shop keys', () => {
  /** The same hub session in a restarted (or another) world: its tick starts again at 0. */
  function twoWorlds() {
    const first = testWorld({ matchId: 'match-1' });
    const second = testWorld({ matchId: 'match-2', io: first.io });
    return { first, second, io: first.io };
  }

  it('a stream batch in another world does not reuse an earlier batch key', () => {
    const { first, second, io } = twoWorlds();
    first.join('a');
    first.host.viewOf('a')!.player.ledger.streams.pb_drop.pending = 12;
    first.ticks(NET.ticketFlushEveryTicks + 1);
    first.leave('a');
    first.ticks(NET.logoutGraceTicks + 2);
    second.join('a');
    second.host.viewOf('a')!.player.ledger.streams.pb_drop.pending = 12;
    second.ticks(NET.ticketFlushEveryTicks + 1);
    const keys = io.earns.filter((e) => e.reason === 'pb_drop').map((e) => e.key);
    expect(keys).toHaveLength(2);
    expect(keys[0]).toMatch(/^pbw:sid-a:/);
    expect(keys[0].length).toBeLessThanOrEqual(80);
    expect(keys[1]).not.toBe(keys[0]);
  });

  it('a shop buy in another world does not reuse an earlier buy key', () => {
    const { first, second, io } = twoWorlds();
    io.balances.set('a', 500);
    const buy = (w: ReturnType<typeof testWorld>) => {
      w.join('a');
      w.host.viewOf('a')!.player.interface = { kind: 'terminal', shopId: 'shop_terminal' };
      w.send('a', OP.INTENTS, {
        seq: 1,
        intents: [{ type: 'buy', itemId: 'item_rounds', qty: 1 }],
      });
      w.ticks(1);
    };
    buy(first);
    first.leave('a');
    first.ticks(NET.logoutGraceTicks + 2);
    // The second world has not ticked yet, so this buy lands on the same tick as the first.
    buy(second);
    expect(io.spends).toHaveLength(2);
    expect(io.spends[0].key.length).toBeLessThanOrEqual(80);
    expect(io.spends[1].key).not.toBe(io.spends[0].key);
  });
});

describe('fix-all: hub refusals', () => {
  it('a shop buy answered session_closed sends the player back to the hub', () => {
    const w = testWorld();
    w.join('a');
    w.io.spendTickets = (who, _s, itemId, packs, key) => {
      w.io.spends.push({ userId: who.userId, itemId, packs, key });
      return { error: 'session_closed' };
    };
    const view = w.host.viewOf('a')!;
    view.player.interface = { kind: 'terminal', shopId: 'shop_terminal' };
    w.send('a', OP.INTENTS, { seq: 1, intents: [{ type: 'buy', itemId: 'item_rounds', qty: 1 }] });
    w.ticks(1);
    expect(w.take('a', OP.KICK).some((k) => k.body.reason === 'session_expired')).toBe(true);
  });

  it('a daily-cap refusal is retried after UTC midnight, in the same hub session', () => {
    const w = testWorld();
    w.join('a');
    const view = w.host.viewOf('a')!;
    w.io.earnReply = (_a, reason) => (reason === 'pb_quest' ? { error: 'daily_ticket_cap' } : {});
    grantQuestTickets(view, 'quest_tutorial', TUTORIAL_USD, []);
    w.ticks(1);
    expect(view.player.ledger.questEarns[0].status).toBe('capped');
    w.ticks(NET.ticketFlushEveryTicks * 2);
    expect(w.io.earns.filter((e) => e.reason === 'pb_quest')).toHaveLength(1);
    w.io.earnReply = () => ({});
    const day = 86_400_000;
    w.io.now = (Math.floor(w.io.now / day) + 1) * day + 1000;
    w.ticks(NET.ticketFlushEveryTicks + 1);
    expect(w.io.earns.filter((e) => e.reason === 'pb_quest')).toHaveLength(2);
    expect(view.player.ledger.questEarns[0].status).toBe('acked');
  });

  it('tells the player when the hub caps a quest reward it already announced', () => {
    const w = testWorld();
    w.join('a');
    w.take('a');
    const view = w.host.viewOf('a')!;
    w.io.earnReply = (_a, reason) => (reason === 'pb_quest' ? { error: 'session_ticket_cap' } : {});
    grantQuestTickets(view, 'quest_tutorial', TUTORIAL_USD, []);
    w.ticks(1);
    const lines = w.take('a', OP.CHAT_OUT).map((m) => String(m.body.text));
    expect(lines.join(' ')).toMatch(/limit.*26 Tickets.*later/i);
  });

  it.each(['unknown_reason', 'bad_amount'])(
    'a stream batch refused with %s is not resent every flush in the same session',
    (code) => {
      const w = testWorld();
      w.join('a');
      w.host.viewOf('a')!.player.ledger.streams.pb_sell.pending = 3;
      w.io.earnReply = () => ({ error: code });
      w.ticks(NET.ticketFlushEveryTicks * 4 + 1);
      expect(w.io.earns.filter((e) => e.reason === 'pb_sell')).toHaveLength(1);
      // Still owed: a later hub session tries again with the same key.
      expect(w.host.viewOf('a')!.player.ledger.batches.pb_sell?.amount).toBe(3);
    },
  );

  it.each(['unknown_reason', 'bad_amount'])(
    'a quest reward refused with %s waits for the next hub session',
    (code) => {
      const w = testWorld();
      w.join('a');
      const view = w.host.viewOf('a')!;
      w.io.earnReply = () => ({ error: code });
      grantQuestTickets(view, 'quest_tutorial', TUTORIAL_USD, []);
      w.ticks(NET.ticketFlushEveryTicks * 4 + 1);
      expect(w.io.earns.filter((e) => e.reason === 'pb_quest')).toHaveLength(1);
      expect(view.player.ledger.questEarns[0].status).toBe('capped');
    },
  );
});
