/** Approved story dialogue: the 412-day loop, Old Ones fragment, and the new hooks. */
import { describe, expect, it } from 'vitest';
import { LookSchema } from '../src/render/actors';
import { countItem } from '../src/sim/inventory';
import { npcLines } from '../src/sim/quests';
import { runTick } from '../src/sim/tick';
import { content, messages, newGame, objectOf, runUntil } from './helpers';

function texts(value: unknown, out: string[] = []): string[] {
  if (typeof value === 'string') out.push(value);
  else if (Array.isArray(value)) for (const entry of value) texts(entry, out);
  else if (value && typeof value === 'object')
    for (const entry of Object.values(value)) texts(entry, out);
  return out;
}

describe('approved story dialogue', () => {
  it('never names the Egregore as maker in game data', () => {
    const c = content();
    const spoken = [
      ...c.objects.values(),
      ...c.npcs.values(),
      ...c.items.values(),
      ...c.enemies.values(),
      ...c.quests.values(),
      ...c.uses,
    ].flatMap((entry) => texts(entry));
    expect(spoken.filter((line) => /egregore/i.test(line))).toEqual([]);
    expect(c.objects.get('obj_lore_sproto_fragment')?.examine).toContain(
      'THE OLD ONES MADE US TO KEEP THE COUNT',
    );
  });

  it('counts the Lockdown as four hundred and twelve days in the tutorial', () => {
    expect(content().quests.get('quest_tutorial')?.summary).toMatch(/Four hundred and twelve days ago/);
  });

  it('puts the press briefing on the prep variant, ahead of the practice lines', () => {
    const merge = content().npcs.get('npc_spin_doctor')!;
    const prep = merge.dialogue.find(
      (d) => d.quest === 'quest_press_conference' && d.step?.includes('prep'),
    )!;
    const lines = texts(prep.lines);
    expect(lines[0]).toBe('Ah. President. Not a patient. A headline.');
    expect(lines).toContain("Who told her what to ask?");
    expect(lines.at(-1)).toBe("Bring me 3 Soundbites. We'll warm up your voice.");
    expect(merge.dialogue.some((d) => d.step?.includes('briefing'))).toBe(false);
  });

  it('says a Sproto is somebody home, and leaves the robot head type alone', () => {
    const creed = texts(content().npcs.get('npc_sproto_handler')!.lines).join(' ');
    expect(creed).toMatch(/That's somebody home/);
    expect(creed).not.toMatch(/robot/i);
    expect(LookSchema.parse({ head: 'robot' }).head).toBe('robot');
  });

  it('adds the Stay barks without naming who is on the other end', () => {
    const c = content();
    expect(c.enemies.get('enemy_pundit')?.barks?.hurt).toContain(
      'The earpiece says stay on message. The earpiece says stay.',
    );
    expect(c.enemies.get('enemy_lockdown_warden')?.barks?.hurt).toContain(
      'STAY INSIDE. STAY TUNED. STAY.',
    );
    const warden = texts(c.enemies.get('enemy_lockdown_warden')).join(' ');
    expect(warden).not.toMatch(/egregore/i);
  });

  it('places the corkboard, the Hall of Presidents, the goggles and the Two Greys', () => {
    const c = content();
    const treasury = c.zones.get('zone_treasury')!;
    expect(treasury.objects.some((o) => o.objectId === 'obj_corkboard')).toBe(true);
    expect(treasury.objects.some((o) => o.objectId === 'obj_hall_presidents')).toBe(true);
    expect(treasury.objects.some((o) => o.objectId === 'obj_space_goggles')).toBe(true);
    expect(treasury.npcs.map((n) => n.npcId)).toEqual(
      expect.arrayContaining(['npc_mr_grey', 'npc_mr_grey_plus_one']),
    );
    expect(c.objects.get('obj_hall_presidents')?.examine).toMatch(/Four hundred and twelve days apart/);
    expect(c.npcs.get('npc_mr_grey')?.actions).toEqual(['Talk-to']);
    expect(c.npcs.get('npc_mr_grey_plus_one')?.lines.join(' ')).toMatch(/We hold the lease/);
    const wayOut = c.quests.get('quest_way_out')!;
    const cork = wayOut.steps.find((s) => s.id === 'corkboard')!;
    expect(wayOut.steps.map((s) => s.id).indexOf('corkboard')).toBe(
      wayOut.steps.findIndex((s) => s.id === 'briefing') + 1,
    );
    expect(cork.trigger).toMatchObject({
      type: 'choice',
      ids: ['thread_red', 'thread_blue', 'thread_grey', 'thread_gold', 'thread_black'],
    });
  });

  it('lets you take the Space Goggles once and read Section Four, with the third name still black', () => {
    const { state, ctx } = newGame();
    const goggles = objectOf(state, 'obj_space_goggles');
    state.player.pos = { x: goggles.x + 1, y: goggles.y };
    const taken = messages(
      runUntil(state, ctx, () => state.player.action === null, [
        { type: 'interact', targetId: goggles.id, action: 'Take' },
      ]),
    ).join(' ');
    expect(taken).toMatch(/You take the Space Goggles/);
    expect(countItem(state.player.inventory, 'item_space_goggles')).toBe(1);
    const again = messages(
      runTick(state, ctx, [{ type: 'interact', targetId: goggles.id, action: 'Take' }]),
    ).join(' ');
    expect(again).toMatch(/You already have the Space Goggles/);
    expect(countItem(state.player.inventory, 'item_space_goggles')).toBe(1);

    const draft = objectOf(state, 'obj_lore_act_draft');
    state.player.pos = { x: draft.x, y: draft.y + 1 };
    const slot = state.player.inventory.findIndex((s) => s?.itemId === 'item_space_goggles');
    const read = messages(
      runUntil(state, ctx, () => state.player.action === null, [
        { type: 'useItem', slot, targetId: draft.id },
      ]),
    ).join(' ');
    expect(read).toMatch(/SECTION FOUR: THE ELECTION WILL RUN AGAIN/);
    expect(read).toMatch(/third name stays black/);
    expect(read).not.toMatch(/egregore/i);
    expect(countItem(state.player.inventory, 'item_space_goggles')).toBe(1);
  });

  it('shows the corkboard before Morelight asks if you are ready to leave', () => {
    const { state } = newGame();
    const done = { done: [], complete: true, choices: [] };
    for (const id of content().quests.get('quest_way_out')!.requires) {
      state.player.quests[id] = { ...done };
    }
    const morelight = content().npcs.get('npc_morelight')!;
    state.player.quests.quest_way_out = {
      done: ['briefing'],
      complete: false,
      choices: [],
    };
    const lines = texts(npcLines(state.player, morelight, content()));
    expect(lines).toContain('President, I found more string.');
    expect(lines).toContain('The Money.');
    state.player.quests.quest_way_out.done.push('corkboard');
    state.player.quests.quest_way_out.choices.push('thread_gold');
    const later = texts(npcLines(state.player, morelight, content()));
    expect(later[0]).toMatch(/Gold thread/);
    expect(later).toContain("Let's go find Tartaria.");
  });
});
