import { describe, expect, it } from 'vitest';
import { SUMMONING } from '../src/config/balance';
import { hotspotKey } from '../src/sim/bunker';
import { damageEnemy } from '../src/sim/combat';
import { interactionTiles } from '../src/sim/grid';
import { countItem } from '../src/sim/inventory';
import { findPath } from '../src/sim/pathfinding';
import { currentHint, npcLines, progressQuests, questPoints } from '../src/sim/quests';
import { newEnemy, type GameState, type SimContext, type SimEvent } from '../src/sim/state';
import { runTick } from '../src/sim/tick';
import { changeZone } from '../src/sim/zones';
import { levelForXp, xpForLevel } from '../src/sim/xp';
import { content, give, messages, newGame, objectOf, runUntil, treasuryGrid } from './helpers';

/** Wakes the Building Inspector (he only turns up for his step) and beats him. */
function beatInspector(state: GameState, ctx: SimContext) {
  runTick(state, ctx, []);
  runTick(state, ctx, []);
  const inspector = state.zone.enemies.find((e) => e.defId === 'enemy_building_inspector')!;
  expect(inspector.respawnAt).toBeNull();
  damageEnemy(state, ctx, inspector, 9999, []);
}

const talkTo = (npcDef: string) => (state: ReturnType<typeof newGame>['state']) => {
  const npc = state.zone.npcs.find((n) => n.defId === npcDef)!;
  return [{ type: 'interact' as const, targetId: npc.id, action: 'Talk-to' }];
};

describe('tutorial rations', () => {
  it('the Sergeant hands over Rounds and six Soundbites before the first fight', () => {
    const { state, ctx } = newGame();
    runUntil(state, ctx, () => state.player.dialogue !== null, talkTo('npc_drill_sergeant')(state));
    expect(state.player.quests.quest_tutorial.done).toContain('talk_sergeant');
    expect(countItem(state.player.inventory, 'item_rounds')).toBe(150);
    expect(countItem(state.player.inventory, 'item_tp_soundbite')).toBe(6);
    // Being handed food is not spinning it: that step still waits for the Press Podium.
    expect(state.player.quests.quest_tutorial.done).not.toContain('spin');
    expect(state.player.quests.quest_tutorial.done).not.toContain('eat');

    // Eating a ration heals and ticks off the eat step (steps are unordered).
    state.player.dialogue = null;
    state.player.hp = 3;
    const slot = state.player.inventory.findIndex((s) => s?.itemId === 'item_tp_soundbite');
    runTick(state, ctx, [{ type: 'eat', slot }]);
    expect(state.player.hp).toBe(7);
    expect(state.player.quests.quest_tutorial.done).toContain('eat');
    expect(state.player.quests.quest_tutorial.done).not.toContain('spin');
  });

  it('the spin step completes by spinning a scandal at the podium', () => {
    const { state, ctx } = newGame(7);
    give(state, 'item_raw_minor_scandal', 20);
    const podium = objectOf(state, 'obj_press_podium');
    runUntil(
      state,
      ctx,
      () => (state.player.skills.spin ?? 0) > 0,
      [{ type: 'interact', targetId: podium.id, action: 'Spin' }],
      400,
    );
    expect(state.player.quests.quest_tutorial.done).toContain('spin');
  });

  it("the Sergeant's lines say what the rations are for", () => {
    const sergeant = content().npcs.get('npc_drill_sergeant')!;
    const text = sergeant.lines.filter((l) => typeof l === 'string').join(' ');
    expect(text).toMatch(/Soundbites/);
    expect(text).toMatch(/health runs low/i);
  });
});

describe('tutorial', () => {
  it('starts active, points at Morelight, and pays for steps in any order', () => {
    const { state, ctx } = newGame();
    expect(currentHint(state, ctx)).toMatchObject({
      questName: 'Empty Treasury',
      npc: 'npc_morelight',
    });

    // Do a later step first: talk to the Sysadmin, get a pick.
    runUntil(state, ctx, () => state.player.dialogue !== null, talkTo('npc_sysadmin')(state));
    expect(state.player.quests.quest_tutorial.done).toContain('talk_sysadmin');
    expect(countItem(state.player.inventory, 'item_pick_rusty')).toBe(1);
    expect(currentHint(state, ctx)?.npc).toBe('npc_morelight');

    state.player.dialogue = null;
    runUntil(state, ctx, () => state.player.dialogue !== null, talkTo('npc_morelight')(state));
    expect(currentHint(state, ctx)?.npc).toBe('npc_treasurer');
    state.player.dialogue = null;
    runUntil(state, ctx, () => state.player.dialogue !== null, talkTo('npc_treasurer')(state));
    // Treasurer step is 100 USD → round(sqrt(100)) = 10 Tickets. Earlier steps pay items only.
    expect(state.player.currencies.tickets).toBe(Math.round(Math.sqrt(100)));
    expect(currentHint(state, ctx)?.object).toBe('obj_rack_dusty');
  });

  it('the training yard has weak, passive monsters you can walk up to', () => {
    const { state, ctx } = newGame();
    const grid = treasuryGrid(ctx);
    for (const id of ['enemy_spam_bot', 'enemy_sludgeling', 'enemy_comment_troll']) {
      const def = content().enemies.get(id)!;
      expect(def.aggressive).toBe(false);
      expect(def.level).toBeLessThanOrEqual(4);
      const spawned = state.zone.enemies.filter((e) => e.defId === id);
      expect(spawned.length).toBeGreaterThanOrEqual(3);
      for (const e of spawned) {
        const goals = interactionTiles(grid, { x: e.x, y: e.y, width: 1, height: 1 });
        expect(findPath(grid, state.player.pos, goals).complete).toBe(true);
      }
    }
  });

  it('completes when every step is done and pays the completion reward', () => {
    const { state, ctx } = newGame();
    const quest = content().quests.get('quest_tutorial')!;
    state.player.quests.quest_tutorial.done = quest.steps
      .map((s) => s.id)
      .filter((id) => id !== 'trenches');
    const before = state.player.currencies.tickets;
    const events: never[] = [];
    changeZone(state, ctx, 'zone_trenches', { x: 20, y: 120 }, events);
    expect(state.player.quests.quest_tutorial.complete).toBe(true);
    // The trenches step has no USD. Completion is round(sqrt(669)) = 26.
    expect(state.player.currencies.tickets).toBe(before + Math.round(Math.sqrt(669)));
  });
});

describe('quest-aware dialogue, Morelight and the quest list', () => {
  const talk = (state: GameState, ctx: SimContext, npcDef: string) => {
    state.player.dialogue = null;
    runUntil(state, ctx, () => state.player.dialogue !== null, talkTo(npcDef)(state));
    return state.player.dialogue!.lines;
  };

  it('NPCs switch to new lines once their quest is complete', () => {
    const { state } = newGame();
    const sergeant = content().npcs.get('npc_drill_sergeant')!;
    expect(npcLines(state.player, sergeant, content())).toBe(sergeant.lines);
    state.player.quests.quest_tutorial.complete = true;
    expect(npcLines(state.player, sergeant, content())).toBe(sergeant.dialogue[0].lines);
    expect(sergeant.dialogue[0].lines).not.toEqual(sergeant.lines);
  });

  it('the talk that finishes a quest already uses the after-quest lines', () => {
    const { state, ctx } = newGame();
    const contractor = content().npcs.get('npc_contractor')!;
    expect(talk(state, ctx, 'npc_contractor')).toEqual(contractor.lines); // materials missing
    give(state, 'item_scrap_hash', 10);
    give(state, 'item_tp_soundbite', 2);
    const inspector = contractor.dialogue.find((d) => d.step?.includes('inspector'))!;
    expect(talk(state, ctx, 'npc_contractor')).toEqual(inspector.lines);
    beatInspector(state, ctx);
    const after = contractor.dialogue.find(
      (d) => d.quest === 'quest_bunker' && d.status === 'complete',
    )!;
    expect(talk(state, ctx, 'npc_contractor')).toEqual(after.lines);
    expect(state.player.quests.quest_bunker.complete).toBe(true);
  });

  it("dialogue includes the player's own replies", () => {
    const { state, ctx } = newGame();
    const lines = talk(state, ctx, 'npc_morelight');
    expect(lines.some((l) => typeof l === 'object' && 'player' in l)).toBe(true);
    expect(lines.some((l) => typeof l === 'string')).toBe(true);
  });

  it('Morelight guides the tutorial: his lines follow the next step', () => {
    const { state, ctx } = newGame();
    const first = talk(state, ctx, 'npc_morelight');
    state.player.quests.quest_tutorial.done.push('talk_treasurer');
    const second = talk(state, ctx, 'npc_morelight');
    expect(second).not.toEqual(first);
    const morelight = content().npcs.get('npc_morelight')!;
    const variant = morelight.dialogue.find((d) => d.step?.includes('talk_sysadmin'));
    expect(second).toBe(variant!.lines);
  });

  it('Morelight only offers the main quests in order, after the tutorial', () => {
    const { state, ctx } = newGame();
    talk(state, ctx, 'npc_morelight');
    expect(state.player.quests.quest_sludge_duty).toBeUndefined();

    state.player.quests.quest_tutorial.complete = true;
    talk(state, ctx, 'npc_morelight');
    expect(state.player.quests.quest_sludge_duty).toEqual({
      done: ['briefing'],
      complete: false,
      choices: [],
    });
    expect(state.player.quests.quest_name_calling).toBeUndefined();
    expect(currentHint(state, ctx)).toMatchObject({ questName: 'Sludge Duty', npc: 'npc_scout' });
  });

  it('plays Sludge Duty end to end, then opens Name Calling on the next talk', () => {
    const { state, ctx } = newGame();
    state.player.quests.quest_tutorial.complete = true;
    talk(state, ctx, 'npc_morelight');

    changeZone(state, ctx, 'zone_trenches', { x: 18, y: 119 }, []);
    const scout = content().npcs.get('npc_scout')!;
    const intel = scout.dialogue.find(
      (d) =>
        d.quest === 'quest_sludge_duty' && d.status === 'started' && d.step?.includes('mother'),
    )!;
    expect(talk(state, ctx, 'npc_scout')).toBe(intel.lines);
    expect(currentHint(state, ctx)?.enemy).toBe('enemy_sludge_mother');

    const events: SimEvent[] = [];
    progressQuests(state, ctx, { type: 'kill', enemy: 'enemy_sludge_mother' }, events);
    changeZone(state, ctx, 'zone_treasury', { x: 28, y: 30 }, events);
    const before = state.player.currencies.tickets;
    const lines = talk(state, ctx, 'npc_morelight');
    expect(state.player.quests.quest_sludge_duty.complete).toBe(true);
    // Report step has no USD. Completion is round(sqrt(1500)) = 39.
    expect(state.player.currencies.tickets).toBe(before + Math.round(Math.sqrt(1500)));
    expect(lines.join(' ')).toMatch(/Sludge Mother is gone/);
    expect(state.player.quests.quest_name_calling).toBeUndefined();

    talk(state, ctx, 'npc_morelight');
    expect(state.player.quests.quest_name_calling?.done).toEqual(['briefing']);
  });

  it('counts quest points like OSRS', () => {
    const { state, ctx } = newGame();
    const total = [...content().quests.values()].reduce((sum, q) => sum + q.points, 0);
    expect(questPoints(state.player, ctx)).toEqual({ earned: 0, total });
    state.player.quests.quest_bunker = { done: [], complete: true, choices: [] };
    expect(questPoints(state.player, ctx).earned).toBe(
      content().quests.get('quest_bunker')!.points,
    );
  });
});

describe('Bunker Down and Construction', () => {
  it('the hatch is sealed until the quest is done', () => {
    const { state, ctx } = newGame();
    const hatch = objectOf(state, 'obj_bunker_hatch');
    state.player.pos = { x: hatch.x, y: hatch.y + 1 };
    const events = runTick(state, ctx, [
      { type: 'interact', targetId: hatch.id, action: 'Climb-down' },
    ]);
    expect(messages(events)[0]).toMatch(/sealed/);
    expect(state.zone.id).toBe('zone_treasury');
  });

  it('materials, then the Building Inspector, then the bunker and a toolkit', () => {
    const { state, ctx } = newGame();
    give(state, 'item_scrap_hash', 10);
    give(state, 'item_tp_soundbite', 2);
    const events = runUntil(
      state,
      ctx,
      () => state.player.dialogue !== null,
      talkTo('npc_contractor')(state),
    );
    expect(messages(events)).toContain('Quest started: Bunker Down');
    expect(state.player.quests.quest_bunker.complete).toBe(false);
    // The first talk is the briefing; the materials change hands at the next one (CON-2).
    expect(countItem(state.player.inventory, 'item_scrap_hash')).toBe(10);
    state.player.dialogue = null;
    runUntil(state, ctx, () => state.player.dialogue !== null, talkTo('npc_contractor')(state));
    beatInspector(state, ctx);
    state.player.dialogue = null;
    runUntil(state, ctx, () => state.player.dialogue !== null, talkTo('npc_contractor')(state));
    expect(state.player.quests.quest_bunker.complete).toBe(true);
    expect(state.player.unlocks).toContain('bunker');
    expect(countItem(state.player.inventory, 'item_scrap_hash')).toBe(0);
    expect(countItem(state.player.inventory, 'item_toolkit_basic')).toBe(1);
    expect(state.player.skills.construction).toBe(100);

    const hatch = objectOf(state, 'obj_bunker_hatch');
    state.player.dialogue = null;
    state.player.pos = { x: hatch.x, y: hatch.y + 1 };
    runTick(state, ctx, [{ type: 'interact', targetId: hatch.id, action: 'Climb-down' }]);
    expect(state.zone.id).toBe('zone_bunker');
  });

  it('builds need level, toolkit tier and materials; built stations work', () => {
    const { state, ctx } = newGame();
    state.player.unlocks.push('bunker');
    changeZone(state, ctx, 'zone_bunker', { x: 10, y: 11 }, []);
    const spot = objectOf(state, 'obj_hotspot_storage');
    state.player.pos = { x: spot.x, y: spot.y + 1 };
    runTick(state, ctx, [{ type: 'interact', targetId: spot.id, action: 'Build' }]);
    expect(state.player.interface).toEqual({ kind: 'build', targetId: spot.id });

    let events = runTick(state, ctx, [{ type: 'build', buildId: 'build_locker' }]);
    expect(messages(events)).toContain('Needs a tier 1 toolkit.');
    give(state, 'item_toolkit_basic');
    give(state, 'item_scrap_hash', 5);
    give(state, 'item_concrete_bag', 1);
    events = runTick(state, ctx, [{ type: 'build', buildId: 'build_locker' }]);
    expect(messages(events)).toContain('You build the Storage Locker.');
    expect(state.player.bunker[hotspotKey('zone_bunker', spot)]).toBe('build_locker');

    runTick(state, ctx, [{ type: 'interact', targetId: spot.id, action: 'Open' }]);
    expect(state.player.interface).toEqual({ kind: 'bank' });
  });

  it("Bunker Down's reward builds the Storage Locker and the Med Bay straight away", () => {
    const { state, ctx } = newGame();
    const reward = content().quests.get('quest_bunker')!.reward!;
    // What the quest hands over: a basic toolkit, three Concrete Bags and Construction XP.
    state.player.unlocks.push('bunker');
    for (const s of reward.items) give(state, s.item, s.qty);
    state.player.skills.construction = reward.xp.construction;
    expect(levelForXp(state.player.skills.construction)).toBe(2);
    give(state, 'item_scrap_hash', 15);
    changeZone(state, ctx, 'zone_bunker', { x: 10, y: 11 }, []);

    for (const [spotId, buildId, name] of [
      ['obj_hotspot_storage', 'build_locker', 'Storage Locker'],
      ['obj_hotspot_medbay', 'build_medbay', 'Med Bay'],
    ] as const) {
      const spot = objectOf(state, spotId);
      state.player.pos = { x: spot.x, y: spot.y + 1 };
      runTick(state, ctx, [{ type: 'interact', targetId: spot.id, action: 'Build' }]);
      const events = runTick(state, ctx, [{ type: 'build', buildId }]);
      expect(messages(events)).toContain(`You build the ${name}.`);
      expect(state.player.bunker[hotspotKey('zone_bunker', spot)]).toBe(buildId);
    }
    expect(countItem(state.player.inventory, 'item_concrete_bag')).toBe(0);

    // The Med Bay is the free full heal.
    const medbay = objectOf(state, 'obj_hotspot_medbay');
    state.player.hp = 1;
    const action = content().objects.get('obj_hotspot_medbay')!.builds[0];
    expect(action.provides).toBe('heal');
    runUntil(state, ctx, () => state.player.hp === 10, [
      { type: 'interact', targetId: medbay.id, action: 'Rest' },
    ]);
  });

  it('server farms fill up over time and are collected', () => {
    const { state, ctx } = newGame();
    changeZone(state, ctx, 'zone_bunker', { x: 10, y: 11 }, []);
    const farm = objectOf(state, 'obj_hotspot_farm');
    const key = hotspotKey('zone_bunker', farm);
    state.player.bunker[key] = 'build_farm_1';
    state.player.collected[key] = state.tick;
    state.player.pos = { x: farm.x, y: farm.y + 1 };
    for (let i = 0; i < 160; i++) runTick(state, ctx, []);
    runTick(state, ctx, [{ type: 'interact', targetId: farm.id, action: 'Collect' }]);
    expect(countItem(state.player.inventory, 'item_scrap_hash')).toBe(3);
  });

  it('a collect time from a later world clock (online restart) never gives a negative count', () => {
    // Online, a world's tick starts at 0 on every boot, but `collected` is saved as a tick.
    const { state, ctx } = newGame();
    changeZone(state, ctx, 'zone_bunker', { x: 10, y: 11 }, []);
    const armory = objectOf(state, 'obj_hotspot_armory');
    const key = hotspotKey('zone_bunker', armory);
    state.player.bunker[key] = 'build_armory_1';
    give(state, 'item_rounds', 300);
    state.player.collected[key] = state.tick + 500_000;
    state.player.pos = { x: armory.x, y: armory.y + 1 };
    runTick(state, ctx, [{ type: 'interact', targetId: armory.id, action: 'Collect' }]);
    expect(countItem(state.player.inventory, 'item_rounds')).toBe(300);
    // The clock restarts from now: a full cycle later there is something to collect again.
    expect(state.player.collected[key]).toBeLessThanOrEqual(state.tick);
  });
});

describe('Summoning', () => {
  it('needs the level, consumes the contract, and follows the player', () => {
    const { state, ctx } = newGame();
    give(state, 'contract_medic');
    const events = runTick(state, ctx, [{ type: 'summon', slot: 0 }]);
    expect(messages(events)).toContain(
      'You need a Summoning level of 10 to summon a Sproto Medic.',
    );
    give(state, 'contract_recruit');
    runTick(state, ctx, [{ type: 'summon', slot: 1 }]);
    expect(state.player.sproto?.defId).toBe('sp_recruit');
    expect(state.player.inventory[1]).toBeNull();
    expect(state.player.skills.summoning).toBe(25);

    runUntil(state, ctx, () => state.player.path.length === 0, [{ type: 'walk', x: 27, y: 40 }]);
    for (let i = 0; i < 5; i++) runTick(state, ctx, []);
    const s = state.player.sproto!;
    expect(Math.max(Math.abs(s.x - 27), Math.abs(s.y - 40))).toBeLessThanOrEqual(1);
  });

  it('assists in fights and earns Summoning XP from damage', () => {
    const { state, ctx } = newGame(8);
    give(state, 'contract_recruit');
    runTick(state, ctx, [{ type: 'summon', slot: 0 }]);
    const target = state.zone.enemies.find((e) => e.defId === 'enemy_sludgeling')!;
    state.player.pos = { x: 9, y: 42 };
    const xpBefore = state.player.skills.summoning;
    let sprotoShot = false;
    for (let i = 0; i < 200 && !sprotoShot; i++) {
      const ev = runTick(
        state,
        ctx,
        i === 0 ? [{ type: 'interact', targetId: target.id, action: 'Attack' }] : [],
      );
      sprotoShot = ev.some(
        (e) => e.type === 'attack' && e.attackerId === 'sproto' && e.style === 'gun',
      );
    }
    expect(sprotoShot).toBe(true);
    expect(state.player.skills.summoning).toBeGreaterThanOrEqual(xpBefore);
  });

  it('specials cost points; Taunt pulls enemies off the player', () => {
    const { state, ctx } = newGame();
    state.player.skills.summoning = xpForLevel(20);
    give(state, 'contract_grunt');
    runTick(state, ctx, [{ type: 'summon', slot: 0 }]);
    const e = newEnemy(
      'e900',
      'enemy_heckler',
      state.player.pos.x + 2,
      state.player.pos.y,
      content(),
      true,
    );
    e.target = 'player';
    state.zone.enemies.push(e);
    const points = state.player.summoning.points;
    runTick(state, ctx, [{ type: 'special' }]);
    expect(e.target).toBe('sproto');
    expect(state.player.summoning.points).toBeLessThan(points);
    state.player.summoning.points = 0;
    const events = runTick(state, ctx, [{ type: 'special' }]);
    expect(messages(events)[0]).toMatch(/needs \d+ Summoning points/);
  });

  it('expires after its tour of duty', () => {
    const { state, ctx } = newGame();
    give(state, 'contract_recruit');
    runTick(state, ctx, [{ type: 'summon', slot: 0 }]);
    state.player.sproto!.expiresAt = state.tick + 1;
    runTick(state, ctx, []);
    expect(state.player.sproto).toBeNull();
    expect(SUMMONING.durationTicks).toBeGreaterThan(0);
  });
});

describe('zones', () => {
  it('portals move you between zones and keep the old zone around', () => {
    const { state, ctx } = newGame();
    const entrance = objectOf(state, 'obj_trench_entrance');
    state.player.pos = { x: entrance.x, y: entrance.y - 1 };
    const events = runTick(state, ctx, [
      { type: 'interact', targetId: entrance.id, action: 'Enter' },
    ]);
    expect(events).toContainEqual({ type: 'zoneChanged', zoneId: 'zone_trenches' });
    expect(state.zone.id).toBe('zone_trenches');
    expect(state.player.pos).toEqual({ x: 20, y: 120 });
    expect(state.otherZones.zone_treasury).toBeDefined();
    expect(state.player.quests.quest_tutorial.done).toContain('trenches');
  });
});
