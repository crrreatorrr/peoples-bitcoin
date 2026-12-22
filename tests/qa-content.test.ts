/** Regression tests for the content QA findings (CON-*): quests, tutors, the Chief's shout, text. */
import { describe, expect, it } from 'vitest';
import { BANK, INVENTORY_SIZE } from '../src/config/balance';
import { namesTheCoin, stepBossMechanic } from '../src/sim/bossMechanics';
import { countItem } from '../src/sim/inventory';
import { grantReward, nextStep, progressQuests, type QuestEvent } from '../src/sim/quests';
import { deserialize, serialize } from '../src/sim/save';
import { newEnemy, type GameState, type SimContext, type SimEvent } from '../src/sim/state';
import { runTick } from '../src/sim/tick';
import { changeZone, handleDeath } from '../src/sim/zones';
import { newWorld } from './worldHelpers';
import { content, give, messages, newGame } from './helpers';

const quest = (id: string) => content().quests.get(id)!;
const event = (state: GameState, ctx: SimContext, ev: QuestEvent) => {
  const events: SimEvent[] = [];
  progressQuests(state, ctx, ev, events);
  return messages(events);
};
const talk = (state: GameState, ctx: SimContext, npc: string) =>
  event(state, ctx, { type: 'talk', npc });
/** Puts a quest at `step`, with everything it requires finished. */
function at(id: string, step: string) {
  const g = newGame();
  const q = quest(id);
  for (const r of ['quest_tutorial', ...q.requires])
    g.state.player.quests[r] = { done: [], complete: true, choices: [] };
  g.state.player.quests[id] = {
    done: q.steps
      .slice(
        0,
        q.steps.findIndex((s) => s.id === step),
      )
      .map((s) => s.id),
    complete: false,
    choices: [],
  };
  const open = () => nextStep(q, g.state.player.quests[id].done)?.id;
  return { ...g, open };
}
const reload = (state: GameState) =>
  deserialize(JSON.parse(JSON.stringify(serialize(state, 1))), content())!;
const fillPack = (state: GameState) => give(state, 'item_oak_gavel', INVENTORY_SIZE);
const equip = (state: GameState, ctx: SimContext, itemId: string) =>
  runTick(state, ctx, [
    { type: 'equip', slot: state.player.inventory.findIndex((s) => s?.itemId === itemId) },
  ]);

describe('CON-1: the Chief takes every name the story teaches', () => {
  it.each(["It's Tickets!", 'TICKETS', 'not TRICKETS', '$BITCOIN', "It's not $BITCON."])(
    'accepts %s',
    (line) => expect(namesTheCoin(line)).toBe(true),
  );
  it.each(['TRICKETS', "it's all trickets", '$BITCON', 'hello'])('refuses %s', (line) =>
    expect(namesTheCoin(line)).toBe(false),
  );
});

describe('CON-2: the first talk shows the briefing, even with the materials in hand', () => {
  it.each([
    ['quest_press_conference', 'prep'],
    ['quest_bunker', 'materials'],
    ['quest_hatchery', 'materials'],
  ])('%s', (id, step) => {
    const { state, ctx } = newGame();
    const q = quest(id);
    for (const r of ['quest_tutorial', ...q.requires])
      state.player.quests[r] = { done: [], complete: true, choices: [] };
    const t = q.steps.find((s) => s.id === step)!.trigger;
    if (t.type !== 'deliver') throw new Error('not a hand-in');
    for (const s of t.items) give(state, s.item, s.qty);
    talk(state, ctx, q.startNpc!);
    expect(nextStep(q, state.player.quests[id].done)?.id).toBe(step);
    for (const s of t.items) expect(countItem(state.player.inventory, s.item)).toBe(s.qty);
    talk(state, ctx, q.startNpc!);
    expect(state.player.quests[id].done).toContain(step);
    for (const s of t.items) expect(countItem(state.player.inventory, s.item)).toBe(0);
  });
});

describe('CON-3: rewards that do not fit go to the bank', () => {
  const owned = (state: GameState, item: string) =>
    countItem(state.player.inventory, item) + countItem(state.player.bank, item);

  it.each([...content().quests.values()].filter((q) => q.reward?.items.length).map((q) => q.id))(
    '%s: nothing lost, nothing twice, across a save',
    (id) => {
      const q = quest(id);
      const { state, ctx } = newGame();
      fillPack(state);
      const events: SimEvent[] = [];
      grantReward(state, ctx, q.reward, events, id);
      state.player.quests[id] = { done: q.steps.map((s) => s.id), complete: true, choices: [] };
      expect(state.zone.groundItems).toEqual([]);
      expect(messages(events).some((m) => /goes to your bank/.test(m))).toBe(true);
      const again = reload(state);
      if (q.startNpc) talk(again, ctx, q.startNpc);
      for (const s of q.reward!.items) expect(owned(again, s.item), s.item).toBe(s.qty);
    },
  );

  it('online, the reward is in that player bank and nobody else has it', () => {
    const { ctx, views } = newWorld(['a', 'b'], 3);
    fillPack(views.a);
    grantReward(views.a, ctx, quest('quest_bunker').reward, [], 'quest_bunker');
    expect(owned(views.a, 'item_concrete_bag')).toBe(3);
    expect(owned(views.b, 'item_concrete_bag')).toBe(0);
    expect(views.a.zone.groundItems).toEqual([]);
  });

  it('the bank has a slot for every item there is', () => {
    expect(content().items.size).toBeLessThanOrEqual(BANK.slots);
  });
});

describe('CON-4: a tutorial death does not cost the starter tools', () => {
  const TUTORS = [
    ['npc_sysadmin', 'item_pick_rusty', 'item_loaner_pick', 'mine'],
    ['npc_party_planner', 'item_donor_list', 'item_loaner_donor_list', 'fundraise'],
    ['npc_fixer', 'item_business_cards', 'item_loaner_cards', 'lobby'],
    ['npc_sproto_handler', 'contract_recruit', 'contract_loaner_recruit', 'summon'],
  ] as const;

  it.each(TUTORS)('%s lends one after a death and a reload', (npc, real, loaner) => {
    const { state, ctx } = newGame();
    talk(state, ctx, npc);
    expect(countItem(state.player.inventory, real)).toBe(1);
    talk(state, ctx, npc);
    expect(countItem(state.player.inventory, loaner)).toBe(0); // still has the real one
    handleDeath(state, ctx, []);
    const back = reload(state);
    expect(countItem(back.player.inventory, real)).toBe(0);
    expect(talk(back, ctx, npc).some((m) => /lends you the Loaner/.test(m))).toBe(true);
    talk(back, ctx, npc);
    expect(countItem(back.player.inventory, loaner)).toBe(1);
    handleDeath(back, ctx, []);
    expect(countItem(back.player.inventory, loaner)).toBe(1);
  });

  it.each(TUTORS)('%s: no farming', (npc, real, loaner, step) => {
    expect(content().items.get(loaner)!.value).toBe(0);
    expect(content().ticketPrices.some((r) => r.itemId === loaner)).toBe(false);
    const { state, ctx } = newGame();
    const p = state.player;
    talk(state, ctx, npc);
    p.inventory.fill(null);
    talk(state, ctx, npc);
    const slot = p.inventory.findIndex((s) => s?.itemId === loaner);
    p.interface = { kind: 'terminal', shopId: 'shop_terminal' };
    const before = p.currencies.tickets;
    runTick(state, ctx, [{ type: 'sell', slot, qty: 1 }]);
    expect(p.currencies.tickets).toBe(before);
    // Dropped, it is still theirs: no second one.
    runTick(state, ctx, [{ type: 'dropItem', slot }]);
    talk(state, ctx, npc);
    expect(countItem(p.inventory, loaner)).toBe(0);
    // Banked, no second one either; and none once the step is done.
    p.bank.push({ itemId: loaner, qty: 1 });
    state.zone.groundItems = [];
    talk(state, ctx, npc);
    expect(countItem(p.inventory, loaner)).toBe(0);
    p.bank = [];
    p.quests.quest_tutorial.done.push(step);
    talk(state, ctx, npc);
    expect(countItem(p.inventory, loaner)).toBe(0);
    expect(countItem(p.inventory, real)).toBe(0);
  });

  it('a lent contract summons and finishes the step', () => {
    const { state, ctx } = newGame();
    give(state, 'contract_loaner_recruit');
    runTick(state, ctx, [{ type: 'summon', slot: 0 }]);
    expect(state.player.sproto?.defId).toBe('sp_recruit');
    expect(state.player.quests.quest_tutorial.done).toContain('summon');
  });

  it('CON-9: a dropped quest reward is not handed out again while it lies there', () => {
    const { state, ctx } = newGame();
    state.player.quests.quest_tutorial.complete = true;
    state.player.quests.quest_server_meltdown = { done: [], complete: true, choices: [] };
    give(state, 'item_pick_overclocked');
    runTick(state, ctx, [{ type: 'dropItem', slot: 0 }]);
    expect(talk(state, ctx, 'npc_sysadmin').join()).toMatch(/still on the ground/);
    expect(countItem(state.player.inventory, 'item_pick_overclocked')).toBe(0);
  });
});

describe('CON-5: steps only tick off for what they ask', () => {
  it('tutorial: the pistol and the Rounds, in either order, and not a gavel', () => {
    for (const order of [
      ['gun_campaign_pistol', 'item_rounds'],
      ['item_rounds', 'gun_campaign_pistol'],
    ]) {
      const { state, ctx } = newGame();
      const done = () => state.player.quests.quest_tutorial.done.includes('equip');
      give(state, 'item_oak_gavel');
      equip(state, ctx, 'item_oak_gavel');
      expect(done()).toBe(false);
      give(state, order[0]);
      give(state, order[1], order[1] === 'item_rounds' ? 50 : 1);
      equip(state, ctx, order[0]);
      expect(done()).toBe(false);
      equip(state, ctx, order[1]);
      expect(done()).toBe(true);
    }
  });

  it('tutorial: worn gear does not use up another step’s event', () => {
    const { state, ctx } = newGame();
    state.player.equipment.weapon = { itemId: 'gun_campaign_pistol', qty: 1 };
    state.player.equipment.ammo = { itemId: 'item_rounds', qty: 5 };
    event(state, ctx, { type: 'kill', enemy: 'enemy_sludgeling' });
    expect(state.player.quests.quest_tutorial.done).toEqual(['kill']);
  });

  it('Moonward: the Apprentice Staff with COOM', () => {
    const { state, ctx, open } = at('quest_moonward', 'wield');
    give(state, 'item_oak_gavel');
    give(state, 'staff_apprentice');
    give(state, 'item_coom', 20);
    equip(state, ctx, 'item_oak_gavel');
    equip(state, ctx, 'staff_apprentice');
    expect(open()).toBe('wield');
    equip(state, ctx, 'item_coom');
    expect(open()).toBe('duel');
  });

  it.each([
    ['quest_hatchery', 'pair', { type: 'sell' }, 'zone_hatchery'],
    ['quest_hatchery', 'rugs', { type: 'kill', enemy: 'enemy_rug_puller' }, 'zone_hatchery'],
    ['quest_sproto_ranch', 'summon', { type: 'summon' }, 'zone_ranch'],
  ] as [string, string, QuestEvent, string][])('%s %s: only there', (id, step, ev, zone) => {
    const { state, ctx, open } = at(id, step);
    event(state, ctx, ev);
    expect(open()).toBe(step);
    changeZone(state, ctx, zone, content().zones.get(zone)!.spawn, []);
    event(state, ctx, ev);
    expect(open()).not.toBe(step);
  });
});

describe('CON-6: a staff already worn', () => {
  const wear = (state: GameState) => {
    state.player.equipment.weapon = { itemId: 'staff_apprentice', qty: 1 };
    state.player.equipment.ammo = { itemId: 'item_coom', qty: 10 };
  };

  it('counts at the next talk, and the briefing is still shown first', () => {
    const { state, ctx, open } = at('quest_moonward', 'briefing');
    wear(state);
    talk(state, ctx, 'npc_archmage');
    expect(open()).toBe('wield');
    talk(state, ctx, 'npc_archmage');
    expect(open()).toBe('duel');
  });

  it('an old save waiting at the step moves on, and a won duel counts at once', () => {
    const { state, ctx, open } = at('quest_moonward', 'wield');
    wear(state);
    const back = reload(state);
    event(back, ctx, { type: 'kill', enemy: 'enemy_apprentice' });
    expect(back.player.quests.quest_moonward.done).toContain('duel');
    expect(open()).toBe('wield'); // the original is untouched
  });

  it('adding COOM to a worn staff is enough', () => {
    const { state, ctx, open } = at('quest_moonward', 'wield');
    state.player.equipment.weapon = { itemId: 'staff_apprentice', qty: 1 };
    give(state, 'item_coom', 5);
    equip(state, ctx, 'item_coom');
    expect(open()).toBe('duel');
  });
});

describe('text', () => {
  const all = JSON.stringify([
    [...content().quests.values()],
    [...content().npcs.values()],
    [...content().enemies.values()],
    [...content().objects.values()],
    [...content().items.values()],
  ]);

  it('CON-10: American spelling', () => {
    expect(all).not.toMatch(/unravell|duell|colour|honour|defence|travell|centre\b/i);
  });

  it('CON-11: the tutorial does not claim to teach every skill', () => {
    expect(quest('quest_tutorial').completeMessage).not.toMatch(/every skill/);
  });

  it('CON-12: Opal leaves the drive with the player, who installs it later', () => {
    expect(all).not.toMatch(/Drive is Morelight's/);
  });

  it('CON-7: offline, the Chief does not offer quick-chat', () => {
    const { state, ctx } = newGame();
    const def = content().enemies.get('enemy_wrongnamer_chief')!;
    const chief = newEnemy('e900', def.id, 20, 20, content(), false);
    chief.nextMechanicTick = state.tick;
    const events: SimEvent[] = [];
    stepBossMechanic(state, ctx, chief, def, events);
    const line = messages(events).find((m) => /shouts the wrong name/.test(m))!;
    expect(line).toMatch(/\$BITCOIN.*Tickets/);
    expect(line).not.toMatch(/quick-chat/i);
  });
});
