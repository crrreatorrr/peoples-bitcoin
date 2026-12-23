/**
 * An online character with items a world does not know (that world still runs an older sim, or an
 * item was taken out): the world must save them back, never lose, show, trade or sell them.
 */
import { describe, expect, it } from 'vitest';
import { OP } from '../../src/net/protocol';
import type { Content } from '../../src/sim/content';
import { KEPT_NOTICE } from '../../src/sim/save';
import { content } from '../helpers';
import { testWorld } from './helpers';

const HASH = 'item_hash_crystal';
const PISTOL = 'gun_campaign_pistol';
const PICK = 'item_pick_rusty';

function without(...ids: string[]): Content {
  const now = content();
  return { ...now, items: new Map([...now.items].filter(([id]) => !ids.includes(id))) };
}

/** A stored character with a pistol worn, a pick, 3 Hash Crystals in the pack and 40 in the bank. */
function stored() {
  const w = testWorld();
  w.join('a');
  const p = w.host.viewOf('a')!.player;
  p.inventory[0] = { itemId: PICK, qty: 1 };
  p.inventory[4] = { itemId: HASH, qty: 3 };
  p.bank = [{ itemId: HASH, qty: 40 }];
  p.equipment.weapon = { itemId: PISTOL, qty: 1 };
  w.host.shutdown();
  return w.io;
}

const chat = (w: ReturnType<typeof testWorld>, uid: string) =>
  w.peek(uid, OP.CHAT_OUT).map((m) => String(m.body.text));

describe('online characters with items the world does not know', () => {
  it('gets every item back in a world that knows them', () => {
    const io = stored();
    const old = testWorld({ io, content: without(HASH, PISTOL), matchId: 'm2' });
    old.join('a');
    const p = old.host.viewOf('a')!.player;
    expect(p.inventory[4]).toBeNull();
    expect(p.equipment.weapon).toBeNull();
    old.ticks(5);
    old.host.shutdown();

    const now = testWorld({ io, matchId: 'm3' });
    now.join('a');
    const back = now.host.viewOf('a')!.player;
    expect(back.inventory[4]).toEqual({ itemId: HASH, qty: 3 });
    expect(back.bank).toEqual([{ itemId: HASH, qty: 40 }]);
    expect(back.equipment.weapon).toEqual({ itemId: PISTOL, qty: 1 });
  });

  it('keeps quests and skills it does not know too, and tells the client nothing but that', () => {
    const io = stored();
    const save = io.storage.get('a')!.data as {
      player: { quests: Record<string, unknown>; skills: Record<string, number> };
    };
    const quest = { done: ['one', 'two'], complete: true, choices: ['left_door'] };
    save.player.quests.quest_from_the_future = quest;
    save.player.skills.diplomacy = 54_321;
    const w = testWorld({ io, matchId: 'm2' });
    w.join('a');
    w.ticks(3);
    expect(chat(w, 'a').filter((t) => t === KEPT_NOTICE)).toHaveLength(1);
    expect(JSON.stringify(w.take('a'))).not.toMatch(/quest_from_the_future|diplomacy/);
    w.host.shutdown();
    const after = io.storage.get('a')!.data as typeof save;
    expect(after.player.quests.quest_from_the_future).toEqual(quest);
    expect(after.player.skills.diplomacy).toBe(54_321);
  });

  it('says so once, and never sends the items themselves to the client', () => {
    const io = stored();
    const old = testWorld({ io, content: without(HASH), matchId: 'm2' });
    old.join('a');
    old.ticks(3);
    expect(chat(old, 'a').filter((t) => t === KEPT_NOTICE)).toHaveLength(1);
    expect(JSON.stringify(old.take('a'))).not.toContain(HASH);
    const now = testWorld({ io: stored() });
    now.join('a');
    now.ticks(3);
    expect(chat(now, 'a')).not.toContain(KEPT_NOTICE);
  });

  it('cannot be offered in a trade', () => {
    const io = stored();
    const old = testWorld({ io, content: without(HASH), matchId: 'm2' });
    old.join('a');
    old.join('b');
    old.send('a', OP.TRADE, { op: 'request', to: 'p:b' });
    old.ticks(1);
    old.send('b', OP.TRADE, { op: 'request', to: 'p:a' });
    old.ticks(1);
    old.send('a', OP.TRADE, { op: 'offer', slot: 4, qty: 'all' });
    old.send('a', OP.TRADE, { op: 'offer', slot: 0, qty: 'all' });
    old.ticks(1);
    expect(old.host.viewOf('a')!.player.unknownItems).toHaveLength(2);
    const offers = old.peek('b', OP.TRADE_OUT).map((m) => JSON.stringify(m.body.theirs ?? []));
    expect(offers.at(-1)).toContain('Rusty');
    expect(offers.join()).not.toContain(HASH);
  });

  /** The stored character sold two Hash Crystals from the pack, and the hub has not answered. */
  function selling() {
    const io = stored();
    const save = io.storage.get('a')!.data as { player: { ledger: { sale: unknown } } };
    const sale = { key: 'k1', shopId: 'shop_terminal', itemId: HASH, packs: 2, slot: 4 };
    save.player.ledger.sale = sale;
    return io;
  }

  it('a sale the hub had not answered takes its units when it settles', () => {
    const io = selling();
    const old = testWorld({ io, content: without(HASH), matchId: 'm2' });
    old.join('a');
    old.ticks(2);
    expect(io.balances.get('a')).toBe(2); // the hub paid for two
    expect(chat(old, 'a').filter((t) => t.includes('sale went through'))).toHaveLength(1);
    expect(chat(old, 'a').join()).not.toContain(HASH); // no raw id on screen
    old.host.shutdown();
    const now = testWorld({ io, matchId: 'm3' });
    now.join('a');
    const p = now.host.viewOf('a')!.player;
    // Sold from the pack first, as when the item is known.
    expect(p.inventory[4]).toEqual({ itemId: HASH, qty: 1 });
    expect(p.bank).toEqual([{ itemId: HASH, qty: 40 }]);
  });

  it('that sale also takes its units from the bank, where a full pack sent them', () => {
    const io = selling();
    const answer = io.sellItem;
    io.sellItem = () => {
      throw new Error('the hub is down');
    };
    const old = testWorld({ io, content: without(HASH), matchId: 'm2' });
    old.join('a');
    const bag = old.host.viewOf('a')!.player.inventory;
    for (let i = 0; i < bag.length; i++) bag[i] ??= { itemId: PICK, qty: 1 };
    old.host.shutdown();
    io.sellItem = answer;

    const now = testWorld({ io, matchId: 'm3' });
    now.join('a');
    now.ticks(2);
    expect(io.balances.get('a')).toBe(2);
    const p = now.host.viewOf('a')!.player;
    expect(p.ledger.sale).toBeNull();
    expect(p.bank).toEqual([{ itemId: HASH, qty: 41 }]); // 43, less the two that were paid for
  });

  it('and from what waits for the bank: old world, full pack in a new one, old world again', () => {
    const io = selling();
    const answer = io.sellItem;
    io.sellItem = () => {
      throw new Error('the hub is down');
    };
    const old = testWorld({ io, content: without(HASH), matchId: 'm2' });
    old.join('a');
    const bag = old.host.viewOf('a')!.player.inventory;
    for (let i = 0; i < bag.length; i++) bag[i] ??= { itemId: PICK, qty: 1 };
    old.host.shutdown();
    const now = testWorld({ io, matchId: 'm3' });
    now.join('a');
    expect(now.host.viewOf('a')!.player.bank).toEqual([{ itemId: HASH, qty: 43 }]);
    now.host.shutdown();
    io.sellItem = answer;

    const again = testWorld({ io, content: without(HASH), matchId: 'm4' });
    again.join('a');
    again.ticks(2);
    expect(io.balances.get('a')).toBe(2);
    const p = again.host.viewOf('a')!.player;
    expect(p.ledger.sale).toBeNull();
    expect(p.unknownItems).toEqual([{ itemId: HASH, qty: 41, from: 'bank' }]);
    again.host.shutdown();
    const last = testWorld({ io, matchId: 'm5' });
    last.join('a');
    expect(last.host.viewOf('a')!.player.bank).toEqual([{ itemId: HASH, qty: 41 }]);
  });
});
