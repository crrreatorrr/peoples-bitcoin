/** A save taken during the 4-tick death fall must not escape the death (PB-003). */
import { describe, expect, it } from 'vitest';
import { START_ZONE_ID } from '../src/config/balance';
import { countItem } from '../src/sim/inventory';
import { deserialize, serialize } from '../src/sim/save';
import { maxHp } from '../src/sim/state';
import { runTick } from '../src/sim/tick';
import { changeZone } from '../src/sim/zones';
import { content, give, newGame } from './helpers';

const roundTrip = (data: unknown) => JSON.parse(JSON.stringify(data));

function fallen() {
  const { state, ctx } = newGame(7);
  changeZone(state, ctx, 'zone_trenches', { x: 20, y: 110 }, []);
  give(state, 'item_scrap_hash', 2);
  give(state, 'item_pick_rusty');
  give(state, 'item_gavel'); // untradeable: kept on death
  state.player.hp = 0;
  runTick(state, ctx, []);
  expect(state.player.dyingUntil).not.toBeNull();
  return { state, ctx };
}

describe('saving during the death fall', () => {
  it('loads as the death outcome: tradeables gone, respawn point, full HP', () => {
    const { state } = fallen();
    const loaded = deserialize(roundTrip(serialize(state, 1)), content())!;
    expect(loaded).not.toBeNull();
    expect(loaded.player.dyingUntil).toBeNull();
    expect(loaded.zone.id).toBe(START_ZONE_ID);
    expect(loaded.player.pos).toEqual(content().zones.get(START_ZONE_ID)!.spawn);
    expect(loaded.player.hp).toBe(maxHp(loaded.player));
    expect(countItem(loaded.player.inventory, 'item_scrap_hash')).toBe(0);
    expect(countItem(loaded.player.inventory, 'item_pick_rusty')).toBe(0);
    expect(countItem(loaded.player.inventory, 'item_gavel')).toBe(1);
  });

  it('matches the normal death for the pack and the respawn point', () => {
    const { state, ctx } = fallen();
    const saved = roundTrip(serialize(state, 1));
    for (let i = 0; i < 10 && state.player.dyingUntil !== null; i++) runTick(state, ctx, []);
    const loaded = deserialize(saved, content())!;
    expect(loaded.zone.id).toBe(state.zone.id);
    expect(loaded.player.pos).toEqual(state.player.pos);
    expect(loaded.player.inventory).toEqual(state.player.inventory);
  });

  it('a living character still loads where it stood, with its HP', () => {
    const { state, ctx } = newGame(7);
    changeZone(state, ctx, 'zone_trenches', { x: 20, y: 110 }, []);
    give(state, 'item_scrap_hash', 2);
    state.player.hp = 3;
    const loaded = deserialize(roundTrip(serialize(state, 1)), content())!;
    expect(loaded.zone.id).toBe('zone_trenches');
    expect(loaded.player.pos).toEqual({ x: 20, y: 110 });
    expect(loaded.player.hp).toBe(3);
    expect(countItem(loaded.player.inventory, 'item_scrap_hash')).toBe(2);
  });
});
