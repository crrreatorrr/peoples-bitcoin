/**
 * Copy drift for src/audio/messageTriggers.ts: every chat line a sound listens for is produced by
 * the real sim here, and the trigger must fire. Rewording a sim line (or its data) fails this
 * test instead of silently muting the sound.
 */
import { afterEach, describe, expect, it } from 'vitest';
import {
  MESSAGE_RULES,
  messageContextOf,
  messageTrigger,
  messageTriggers,
} from '../src/audio/messageTriggers';
import type { GameState, SimContext, SimEvent } from '../src/sim/state';
import { runTick } from '../src/sim/tick';
import { changeZone } from '../src/sim/zones';
import { xpForLevel } from '../src/sim/xp';
import { content, give, newGame, objectOf, runUntil } from './helpers';

const mctx = () => messageContextOf(content());
const triggersOf = (events: SimEvent[]) => messageTriggers(events, mctx()).map((c) => c.trigger);
const act = (targetId: string, action: string) => [{ type: 'interact' as const, targetId, action }];

/** Ticks until `trigger` fires from the events; returns the tick's events. */
function until(
  state: GameState,
  ctx: SimContext,
  trigger: string,
  first: Parameters<typeof runTick>[2] = [],
  max = 600,
  each?: (i: number) => Parameters<typeof runTick>[2],
): SimEvent[] {
  for (let i = 0; i < max; i++) {
    const events = runTick(state, ctx, i === 0 ? first : (each?.(i) ?? []));
    if (triggersOf(events).includes(trigger)) return events;
  }
  throw new Error(`${trigger} never fired in ${max} ticks`);
}

const restore: (() => void)[] = [];
afterEach(() => {
  while (restore.length) restore.pop()!();
});

describe('skilling lines', () => {
  it('mining success', () => {
    const { state, ctx } = newGame();
    give(state, 'item_pick_rusty');
    const rack = objectOf(state, 'obj_rack_dusty', 36, 28);
    state.player.pos = { x: 35, y: 28 };
    until(state, ctx, 'skill.mining.success', act(rack.id, 'Mine'));
  });

  it('fundraising success', () => {
    const { state, ctx } = newGame();
    give(state, 'item_donor_list');
    const table = objectOf(state, 'obj_donor_chicken', 3, 24);
    state.player.pos = { x: 3, y: 25 };
    until(state, ctx, 'skill.fundraising.success', act(table.id, 'Work the room'));
  });

  it('lobbying success and the unpaid-favor (blackmail) warning', () => {
    const { state, ctx } = newGame(99);
    give(state, 'item_business_cards');
    const lobbyist = objectOf(state, 'obj_lobbyist_junior', 45, 24);
    const seen = new Set<string>();
    for (let i = 0; i < 4000 && seen.size < 2; i++) {
      state.player.pos = { x: 45, y: 25 };
      const events = runTick(state, ctx, state.player.action ? [] : act(lobbyist.id, 'Do a favor'));
      for (const t of triggersOf(events)) seen.add(t);
      // A blackmailed favor is not also a paid one.
      expect(
        triggersOf(events).filter((t) => t.startsWith('skill.lobbying.')).length,
      ).toBeLessThanOrEqual(1);
    }
    expect(seen).toContain('skill.lobbying.success');
    expect(seen).toContain('skill.lobbying.blackmail');
  });

  it('a rare find', () => {
    const action = content().skills.get('mining')!.actions[0];
    const chance = action.rare!.chance;
    action.rare!.chance = 1;
    restore.push(() => (action.rare!.chance = chance));
    const { state, ctx } = newGame();
    give(state, 'item_pick_rusty');
    const rack = objectOf(state, 'obj_rack_dusty', 36, 28);
    state.player.pos = { x: 35, y: 28 };
    until(state, ctx, 'skill.rare', act(rack.id, 'Mine'));
  });

  it('spin success and failure', () => {
    const { state, ctx } = newGame(7);
    give(state, 'item_raw_minor_scandal', 10);
    const podium = objectOf(state, 'obj_press_podium');
    state.player.pos = { x: podium.x, y: podium.y + 1 };
    const events = runUntil(state, ctx, () => state.player.action === null, act(podium.id, 'Spin'));
    const seen = new Set<string>();
    // One tick at a time, as the client sees them.
    let tick: SimEvent[] = [];
    for (const e of events) {
      tick.push(e);
      if (e.type === 'message') {
        for (const t of triggersOf(tick)) seen.add(t);
        tick = [];
      }
    }
    expect(seen).toContain('skill.spin.success');
    expect(seen).toContain('skill.spin.fail');
  });

  it('a construction build', () => {
    const { state, ctx } = newGame();
    state.player.unlocks.push('bunker');
    changeZone(state, ctx, 'zone_bunker', { x: 10, y: 11 }, []);
    const spot = objectOf(state, 'obj_hotspot_storage');
    state.player.pos = { x: spot.x, y: spot.y + 1 };
    runTick(state, ctx, act(spot.id, 'Build'));
    give(state, 'item_toolkit_basic');
    give(state, 'item_scrap_hash', 5);
    give(state, 'item_concrete_bag', 1);
    const events = runTick(state, ctx, [{ type: 'build', buildId: 'build_locker' }]);
    expect(triggersOf(events)).toContain('skill.construction.done');
  });
});

describe('item lines', () => {
  const use = (itemId: string, type: 'eat' | 'drink') => {
    const { state, ctx } = newGame();
    state.player.hp = 3;
    give(state, itemId);
    const slot = state.player.inventory.findIndex((s) => s?.itemId === itemId);
    return { state, ctx, events: runTick(state, ctx, [{ type, slot }]) };
  };

  it('eat', () => {
    expect(triggersOf(use('item_tp_soundbite', 'eat').events)).toEqual(['item.eat']);
  });

  it('drink, a soda, and popping a mint', () => {
    expect(triggersOf(use('item_protein_shake', 'drink').events)).toEqual(['item.drink']);
    expect(triggersOf(use('item_focus_soda', 'drink').events)).toEqual(['item.drink.soda']);
    expect(triggersOf(use('item_hopium_soda', 'drink').events)).toEqual(['item.drink.soda']);
    expect(triggersOf(use('item_networking_mints', 'drink').events)).toEqual(['item.eat.mint']);
  });

  it('a boost wearing off', () => {
    const { state, ctx } = use('item_protein_shake', 'drink');
    until(state, ctx, 'item.boost_end', [], 400);
  });
});

describe('combat lines', () => {
  function fight(gun: string, rounds: number, seed = 5) {
    const { state, ctx } = newGame(seed);
    state.player.equipment.weapon = { itemId: gun, qty: 1 };
    if (rounds > 0) state.player.equipment.ammo = { itemId: 'item_rounds', qty: rounds };
    const enemy = state.zone.enemies.find((e) => e.defId === 'enemy_sludgeling')!;
    state.player.pos = { x: enemy.x + 1, y: enemy.y };
    return { state, ctx, enemy };
  }

  it('out of ammo (a dry fire)', () => {
    const { state, ctx, enemy } = fight('gun_campaign_pistol', 0);
    until(state, ctx, 'combat.dryfire', act(enemy.id, 'Attack'), 30);
  });

  it('loot coins', () => {
    const { state, ctx, enemy } = fight('gun_campaign_pistol', 200);
    state.player.skills.shooting = xpForLevel(60);
    enemy.hp = 1;
    until(state, ctx, 'world.loot.coins', act(enemy.id, 'Attack'), 200, () => {
      enemy.hp = Math.min(enemy.hp, 1);
      return [];
    });
  });

  it('leaves boss beats (resist, calling for backup) to bossBeats.ts', () => {
    const { state, ctx } = newGame(21);
    state.player.quests.quest_sludge_duty = {
      done: ['briefing', 'scout'],
      complete: false,
      choices: [],
    };
    changeZone(state, ctx, 'zone_trenches', { x: 20, y: 89 }, []);
    const mother = state.zone.enemies.find((e) => e.defId === 'enemy_sludge_mother')!;
    state.player.skills.shooting = xpForLevel(70);
    state.player.skills.defense = xpForLevel(70);
    state.player.skills.hitpoints = xpForLevel(99);
    state.player.equipment.weapon = { itemId: 'gun_campaign_pistol', qty: 1 };
    state.player.equipment.ammo = { itemId: 'item_rounds', qty: 1000 };
    const lines: string[] = [];
    for (let i = 0; i < 2000 && lines.length < 2; i++) {
      state.player.hp = 99;
      const events = runTick(state, ctx, i === 0 ? act(mother.id, 'Attack') : []);
      for (const e of events) {
        if (e.type !== 'message' || e.kind !== 'warning') continue;
        if (!/barely feels|calls for backup/.test(e.text)) continue;
        lines.push(e.text);
        // Played once, by the director's boss beats, never doubled here.
        expect(messageTrigger(e, mctx())).toBeNull();
      }
    }
    expect(lines.some((l) => l.includes('barely feels'))).toBe(true);
    expect(lines.some((l) => l.includes('calls for backup'))).toBe(true);
  });
});

describe('world lines', () => {
  it('squeezing through an open barricade', () => {
    const { state, ctx } = newGame();
    state.player.unlocks.push('boss:enemy_sludge_mother');
    changeZone(state, ctx, 'zone_trenches', { x: 20, y: 84 }, []);
    const gate = state.zone.objects.find((o) => o.defId === 'obj_barricade' && o.y === 83)!;
    const events = runTick(state, ctx, act(gate.id, 'Pass'));
    expect(triggersOf(events)).toEqual(['world.gate.pass']);
  });

  it('a locked barricade and a locked portal', () => {
    const { state, ctx } = newGame();
    changeZone(state, ctx, 'zone_trenches', { x: 20, y: 46 }, []);
    const gate = state.zone.objects.find((o) => o.defId === 'obj_barricade' && o.y === 45)!;
    expect(triggersOf(runTick(state, ctx, act(gate.id, 'Pass')))).toEqual(['world.locked']);

    const home = newGame();
    const hatch = objectOf(home.state, 'obj_bunker_hatch');
    home.state.player.pos = { x: hatch.x, y: hatch.y + 1 };
    until(home.state, home.ctx, 'world.locked', act(hatch.id, 'Climb-down'), 30);
  });
});

describe('Sproto lines', () => {
  it('a summon, a special, and a medic patching you up', () => {
    const { state, ctx } = newGame();
    state.player.skills.summoning = xpForLevel(30);
    give(state, 'contract_medic');
    expect(triggersOf(runTick(state, ctx, [{ type: 'summon', slot: 0 }]))).toContain(
      'sproto.summon',
    );
    state.player.summoning.points = 100;
    state.player.hp = 9; // Patch Up is refused at full health (SIM-11)
    expect(triggersOf(runTick(state, ctx, [{ type: 'special' }]))).toContain('sproto.special.heal');
    until(state, ctx, 'sproto.heal_you', [], 200, () => {
      state.player.hp = 2;
      return [];
    });
  });

  it('every special name in content maps to its kind', () => {
    for (const s of content().sprotos.values()) {
      expect(
        messageTrigger({ kind: 'levelup', text: `${s.name}: ${s.special.name}!` }, mctx()),
      ).toBe(`sproto.special.${s.special.kind}`);
    }
  });
});

describe('the rules themselves', () => {
  it('ignore NPC and public chat that happens to match', () => {
    expect(messageTrigger({ kind: 'npc', text: 'You mine some Scrap Hash.' })).toBeNull();
    expect(messageTrigger({ kind: 'public', text: 'You loot 3 Tickets.' })).toBeNull();
  });

  it('play one call per trigger per tick', () => {
    const line = { type: 'message' as const, kind: 'game' as const, text: 'You loot 1 Ticket.' };
    expect(messageTriggers([line, line], mctx())).toHaveLength(1);
  });

  it('keep the first-seen order when several triggers repeat in one tick', () => {
    const m = (text: string) => ({ type: 'message' as const, kind: 'game' as const, text });
    const loot = m('You loot 1 Ticket.');
    const mine = m('You mine some Scrap Hash.');
    const calls = messageTriggers([loot, mine, loot, m('Nothing here.'), mine], mctx());
    expect(calls.map((c) => c.trigger)).toEqual(['world.loot.coins', 'skill.mining.success']);
    expect(messageTriggers([], mctx())).toEqual([]);
  });

  it('every rule is a known gameplay or boss trigger', () => {
    for (const rule of MESSAGE_RULES) {
      expect(rule.trigger).toMatch(/^(skill|item|combat|world|sproto)\./);
    }
  });
});
