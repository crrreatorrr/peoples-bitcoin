/**
 * PB-ON-002: a hub wallet sale or buy commits on the server at once, but the
 * bag change lived only in memory until the next periodic save. A world that
 * died in between kept the item and the Tickets (a repeatable dupe), or took
 * the Tickets for an item that was never saved. The host now saves the
 * character in the same tick as the trade.
 */
import { describe, expect, it } from 'vitest';
import { OP } from '../../src/net/protocol';
import { testWorld } from './helpers';

interface SavedRow {
  player: {
    inventory: ({ itemId: string; qty: number } | null)[];
    currencies: { tickets: number };
  };
}

const saved = (w: ReturnType<typeof testWorld>, uid: string) =>
  w.io.storage.get(uid)?.data as SavedRow | undefined;

const count = (row: SavedRow | undefined, itemId: string) =>
  (row?.player.inventory ?? []).reduce((n, s) => n + (s?.itemId === itemId ? s.qty : 0), 0);

/** One player at the Terminal whose stored character holds a Rusty Pick and no Tickets. */
function atTerminal() {
  const w = testWorld();
  w.join('a');
  const view = w.host.viewOf('a')!;
  view.player.inventory[0] = { itemId: 'item_pick_rusty', qty: 1 };
  view.player.interface = { kind: 'terminal', shopId: 'shop_terminal' };
  // The last periodic save, before the trade.
  w.host.shutdown();
  const w2 = testWorld({ io: w.io });
  w2.join('a');
  const v2 = w2.host.viewOf('a')!;
  v2.player.interface = { kind: 'terminal', shopId: 'shop_terminal' };
  expect(count(saved(w2, 'a'), 'item_pick_rusty')).toBe(1);
  return { w: w2, view: v2 };
}

describe('hub wallet trades save the character at once', () => {
  it('a sale is in the stored character the tick it is paid', () => {
    const { w } = atTerminal();
    w.send('a', OP.INTENTS, { seq: 1, intents: [{ type: 'sell', slot: 0, qty: 1 }] });
    w.ticks(1);
    // The hub paid; the world dies here, before any periodic save or shutdown.
    expect(w.io.balances.get('a')).toBe(1);
    const row = saved(w, 'a');
    expect(count(row, 'item_pick_rusty')).toBe(0);
    expect(row?.player.currencies.tickets).toBe(1);
  });

  it('a buy is in the stored character the tick it is paid for', () => {
    const { w } = atTerminal();
    w.io.balances.set('a', 500);
    w.send('a', OP.INTENTS, { seq: 1, intents: [{ type: 'buy', itemId: 'item_rounds', qty: 1 }] });
    w.ticks(1);
    expect(w.io.spends).toHaveLength(1);
    const row = saved(w, 'a');
    expect(count(row, 'item_rounds')).toBeGreaterThan(0);
    expect(row?.player.currencies.tickets).toBe(490);
  });

  it('a save that fails after a trade is tried again next tick', () => {
    const { w } = atTerminal();
    w.io.failSaves = true;
    w.send('a', OP.INTENTS, { seq: 1, intents: [{ type: 'sell', slot: 0, qty: 1 }] });
    w.ticks(1);
    expect(count(saved(w, 'a'), 'item_pick_rusty')).toBe(1);
    w.io.failSaves = false;
    w.ticks(1);
    expect(count(saved(w, 'a'), 'item_pick_rusty')).toBe(0);
  });

  it('a refused trade does not save', () => {
    const { w } = atTerminal();
    const before = w.io.storage.get('a')!.version;
    w.io.balances.set('a', 0);
    w.send('a', OP.INTENTS, { seq: 1, intents: [{ type: 'buy', itemId: 'item_rounds', qty: 1 }] });
    w.ticks(1);
    expect(w.io.storage.get('a')!.version).toBe(before);
  });
});
