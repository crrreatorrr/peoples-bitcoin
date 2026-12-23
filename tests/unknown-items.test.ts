/**
 * Items this build does not know (a save from a newer version, or an item since taken out) must
 * never be lost: they are kept aside, out of reach, and come back when the id is known again.
 */
import { describe, expect, it } from 'vitest';
import { BANK, INVENTORY_SIZE } from '../src/config/balance';
import type { Content } from '../src/sim/content';
import { buildGrids } from '../src/sim/grid';
import { countItem } from '../src/sim/inventory';
import { deserialize, serialize, type SaveData } from '../src/sim/save';
import type { GameState, Intent } from '../src/sim/state';
import { runTick } from '../src/sim/tick';
import { content, newGame } from './helpers';

const PISTOL = 'gun_campaign_pistol';
const ROUNDS = 'item_rounds';
const HASH = 'item_hash_crystal';
const PICK = 'item_pick_rusty';

/** The same game, one version back: without these items. */
function without(...ids: string[]): Content {
  const now = content();
  return { ...now, items: new Map([...now.items].filter(([id]) => !ids.includes(id))) };
}

/** Saves to JSON and loads it in a build that has `c` as its content. */
function reload(state: GameState | SaveData, c: Content = content()): GameState {
  const save = 'version' in state ? state : serialize(state, 1);
  const loaded = deserialize(JSON.parse(JSON.stringify(save)), c);
  expect(loaded).not.toBeNull();
  return loaded!;
}

/** Every unit of an item the player can reach: pack, worn and bank. */
function reachable(state: GameState, itemId: string): number {
  const p = state.player;
  const worn = Object.values(p.equipment).filter((s) => s !== null);
  return countItem([...p.inventory, ...worn, ...p.bank], itemId);
}

/** Holds a pistol (worn), 120 Rounds (ammo slot), 3 Hash Crystals (pack) and 40 more (bank). */
function owner(): GameState {
  const { state } = newGame();
  const p = state.player;
  p.equipment.weapon = { itemId: PISTOL, qty: 1 };
  p.equipment.ammo = { itemId: ROUNDS, qty: 120 };
  p.style = 'rapid';
  p.inventory[2] = { itemId: PICK, qty: 1 };
  p.inventory[5] = { itemId: HASH, qty: 3 };
  p.bank = [
    { itemId: 'item_scrap_hash', qty: 7 },
    { itemId: HASH, qty: 40 },
  ];
  return state;
}

describe('items this build does not know', () => {
  it('come back where they were after a trip through a build without them', () => {
    const before = owner();
    const older = reload(before, without(PISTOL, ROUNDS, HASH));
    const back = reload(older);
    expect(back.player.inventory).toEqual(before.player.inventory);
    expect(back.player.equipment).toEqual(before.player.equipment);
    expect(back.player.bank).toEqual(before.player.bank);
    expect(back.player.unknownItems).toEqual([]);
  });

  it('survive many saves in the older build, once each', () => {
    const old = without(PISTOL, ROUNDS, HASH);
    let state = reload(owner(), old);
    for (let i = 0; i < 4; i++) state = reload(state, old);
    const back = reload(state);
    expect(reachable(back, PISTOL)).toBe(1);
    expect(reachable(back, ROUNDS)).toBe(120);
    expect(reachable(back, HASH)).toBe(43);
    // Known again and saved: a second load must not hand them out twice.
    expect(reachable(reload(back), HASH)).toBe(43);
  });

  it('come back one version at a time, as each id becomes known', () => {
    const state = reload(owner(), without(PISTOL, HASH));
    const next = reload(state, without(HASH));
    expect(reachable(next, PISTOL)).toBe(1);
    expect(reachable(next, HASH)).toBe(0);
    expect(reachable(reload(next), HASH)).toBe(43);
  });

  it('are out of reach meanwhile: no slot shows them and no intent moves them', () => {
    const old = without(PISTOL, ROUNDS, HASH);
    const state = reload(owner(), old);
    const p = state.player;
    expect(p.inventory[5]).toBeNull();
    expect(p.equipment.weapon).toBeNull();
    expect(p.equipment.ammo).toBeNull();
    expect(p.bank).toEqual([{ itemId: 'item_scrap_hash', qty: 7 }]);

    expect(p.unknownItems.map((s) => s.qty).sort((a, b) => a - b)).toEqual([1, 3, 40, 120]);
    const kept = JSON.stringify(p.unknownItems);
    const ctx = { content: old, grids: buildGrids(old) };
    const tries: Intent[] = [
      { type: 'dropItem', slot: 5 },
      { type: 'equip', slot: 5 },
      { type: 'eat', slot: 5 },
      { type: 'moveItem', from: 5, to: 6 },
      { type: 'unequip', slot: 'weapon' },
      { type: 'useItem', slot: 5, targetId: 'o1' },
    ];
    for (const intent of tries) runTick(state, ctx, [intent]);
    p.interface = { kind: 'bank' };
    runTick(state, ctx, [{ type: 'deposit', slot: 5, qty: 'all' }]);
    p.interface = { kind: 'bank' };
    runTick(state, ctx, [{ type: 'withdraw', index: 1, qty: 'all', itemId: HASH }]);
    p.interface = { kind: 'terminal', shopId: 'shop_terminal' };
    runTick(state, ctx, [{ type: 'sell', slot: 5, qty: 'all' }]);
    expect(JSON.stringify(p.unknownItems)).toBe(kept);
    expect(state.zone.groundItems).toEqual([]);
    for (const id of [PISTOL, ROUNDS, HASH]) expect(reachable(state, id)).toBe(0);
  });

  it('take the next free slot when theirs was filled, and join a stack in the pack', () => {
    const old = without(PISTOL, ROUNDS, HASH);
    const state = reload(owner(), old);
    state.player.inventory[5] = { itemId: PICK, qty: 1 };
    state.player.equipment.weapon = { itemId: 'item_gavel', qty: 1 };
    const save = serialize(state, 1);
    // A newer build's pack already holds the same stackable.
    save.player.inventory[0] = { itemId: ROUNDS, qty: 10 };
    save.player.equipment.ammo = { itemId: 'item_coom', qty: 5 };
    const back = reload(save);
    expect(back.player.inventory[5]).toEqual({ itemId: PICK, qty: 1 });
    expect(back.player.equipment.weapon!.itemId).toBe('item_gavel');
    expect(back.player.inventory[0]).toEqual({ itemId: ROUNDS, qty: 130 });
    expect(reachable(back, HASH)).toBe(43);
    expect(reachable(back, PISTOL)).toBe(1);
  });

  it('go to the bank when the pack is full, even a full bank', () => {
    const state = reload(owner(), without(PISTOL, HASH));
    const save = serialize(state, 1);
    save.player.inventory = Array.from({ length: INVENTORY_SIZE }, () => ({
      itemId: PICK,
      qty: 1,
    }));
    save.player.equipment.weapon = { itemId: 'item_gavel', qty: 1 };
    save.player.bank = [...content().items.keys()]
      .filter((id) => id !== PISTOL && id !== HASH)
      .slice(0, BANK.slots)
      .map((itemId) => ({ itemId, qty: 1 }));
    const back = reload(save);
    expect(back.player.bank).toContainEqual({ itemId: PISTOL, qty: 1 });
    expect(back.player.bank).toContainEqual({ itemId: HASH, qty: 43 });
    expect(back.player.unknownItems).toEqual([]);
  });

  it('are not part of a death: neither while unknown nor as they come back', () => {
    const save = serialize(reload(owner(), without(PISTOL, ROUNDS, HASH)), 1);
    save.player.hp = 0; // saved mid-fall
    expect(reachable(reload(save), HASH)).toBe(43);
    const older = reload(save, without(HASH));
    expect(reachable(reload(older), HASH)).toBe(43);
  });

  it('keep the recharge of an item that is waiting', () => {
    const state = owner();
    state.player.cooldowns = { [HASH]: 900, item_never_held: 900 };
    const older = reload(state, without(HASH));
    const back = reload(older);
    expect(back.player.cooldowns).toEqual({ [HASH]: 900 });
  });

  it('keeps items in a worn slot or pack slot this build does not have', () => {
    const save = serialize(owner(), 1);
    save.player.equipment.ring = { itemId: PICK, qty: 1 };
    save.player.equipment.cape = { itemId: 'item_from_the_future', qty: 1 };
    save.player.inventory[INVENTORY_SIZE + 3] = { itemId: 'item_from_the_future', qty: 2 };
    save.player.inventory[INVENTORY_SIZE + 1] = { itemId: PICK, qty: 1 };
    for (let i = INVENTORY_SIZE; i < save.player.inventory.length; i++)
      save.player.inventory[i] ??= null;
    const loaded = reload(save);
    expect(loaded.player.inventory).toHaveLength(INVENTORY_SIZE);
    expect(reachable(loaded, PICK)).toBe(3);
    const again = serialize(loaded, 2);
    expect(again.player.unknownItems!.reduce((n, s) => n + s.qty, 0)).toBe(3);
  });

  it('leave a combat style that suits the weapon in hand, going and coming back', () => {
    const older = reload(owner(), without(PISTOL)); // held a gun on Rapid
    expect(older.player.style).toBe('bash');
    older.player.style = 'block';
    expect(reload(older).player.style).toBe('accurate');
    // Nothing changed hands: the style stays.
    expect(reload(owner()).player.style).toBe('rapid');
  });

  it('are kept when a newer version stored them from a place this build does not have', () => {
    const save = JSON.parse(JSON.stringify(serialize(owner(), 1)));
    save.player.unknownItems = [
      { itemId: 'item_from_the_future', qty: 2, from: 'backpack', slot: { row: 1 } },
      { itemId: HASH, qty: 5, from: 'backpack' },
    ];
    const loaded = reload(save);
    expect(loaded.player.unknownItems).toMatchObject([{ itemId: 'item_from_the_future', qty: 2 }]);
    expect(reachable(loaded, HASH)).toBe(48);
  });

  it('loads saves from before, and drops only an empty stack', () => {
    const save = serialize(owner(), 1);
    delete save.player.unknownItems;
    expect(reload(save).player.unknownItems).toEqual([]);
    save.player.unknownItems = [{ itemId: HASH, qty: 0, from: 'bank' }];
    expect(reachable(reload(save), HASH)).toBe(43);
  });
});
