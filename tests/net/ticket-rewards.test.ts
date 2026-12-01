/** Online Ticket rewards on the world host: quest earns, cap room, shop refusals, wallet reads. */
import { describe, expect, it } from 'vitest';
import { OP } from '../../src/net/protocol';
import { walletError } from '../../src/sim/terminal';
import { testWorld } from './helpers';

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
