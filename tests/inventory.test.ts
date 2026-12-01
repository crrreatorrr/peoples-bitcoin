import { describe, expect, it } from 'vitest';
import { INVENTORY_SIZE } from '../src/config/balance';
import {
  addItem,
  canAdd,
  countItem,
  createInventory,
  freeSlotCount,
  removeSlot,
} from '../src/sim/inventory';
import type { ItemDef } from '../src/sim/schemas';
import { equipFromInventory } from '../src/sim/equipment';
import { give, newGame } from './helpers';

const ore: ItemDef = {
  id: 'ore',
  name: 'Ore',
  examine: '',
  stackable: false,
  model: 'm',
  value: 0,
  requires: [],
};
const coins: ItemDef = {
  id: 'coins',
  name: 'Coins',
  examine: '',
  stackable: true,
  model: 'm',
  value: 0,
  requires: [],
};

describe('inventory', () => {
  it('starts empty with 28 slots', () => {
    const inv = createInventory();
    expect(inv).toHaveLength(INVENTORY_SIZE);
    expect(freeSlotCount(inv)).toBe(INVENTORY_SIZE);
  });

  it('puts non-stackables in separate slots', () => {
    const inv = createInventory();
    addItem(inv, ore);
    addItem(inv, ore);
    expect(inv[0]).toEqual({ itemId: 'ore', qty: 1 });
    expect(inv[1]).toEqual({ itemId: 'ore', qty: 1 });
    expect(countItem(inv, 'ore')).toBe(2);
  });

  it('merges stackables into one slot', () => {
    const inv = createInventory();
    addItem(inv, coins, 10);
    addItem(inv, coins, 59);
    expect(inv[0]).toEqual({ itemId: 'coins', qty: 69 });
    expect(freeSlotCount(inv)).toBe(INVENTORY_SIZE - 1);
  });

  it('rejects items when full, but still stacks onto an existing stack', () => {
    const inv = createInventory(2);
    addItem(inv, coins, 1);
    addItem(inv, ore);
    expect(canAdd(inv, ore)).toBe(false);
    expect(addItem(inv, ore)).toBe(false);
    expect(addItem(inv, coins, 5)).toBe(true);
    expect(countItem(inv, 'coins')).toBe(6);
  });

  it('adds nothing if a multi-quantity non-stackable add does not fit', () => {
    const inv = createInventory(2);
    expect(addItem(inv, ore, 3)).toBe(false);
    expect(freeSlotCount(inv)).toBe(2);
  });

  it('removes a slot and ignores out-of-range slots', () => {
    const inv = createInventory();
    addItem(inv, ore);
    expect(removeSlot(inv, 0)).toEqual({ itemId: 'ore', qty: 1 });
    expect(inv[0]).toBeNull();
    expect(removeSlot(inv, 99)).toBeNull();
    expect(inv).toHaveLength(INVENTORY_SIZE);
  });
});

describe('equipping over a stackable item', () => {
  it('the swapped-out stack joins the stack already in the pack', () => {
    const { state, ctx } = newGame();
    state.player.equipment.ammo = { itemId: 'item_rounds', qty: 100 };
    give(state, 'item_rounds', 50);
    give(state, 'item_coom', 20);
    const slot = state.player.inventory.findIndex((s) => s?.itemId === 'item_coom');
    equipFromInventory(state, ctx, slot, []);
    expect(state.player.equipment.ammo).toEqual({ itemId: 'item_coom', qty: 20 });
    const rounds = state.player.inventory.filter((s) => s?.itemId === 'item_rounds');
    expect(rounds).toEqual([{ itemId: 'item_rounds', qty: 150 }]);
    expect(state.player.inventory[slot]).toBeNull();
  });
});
