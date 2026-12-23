/**
 * Quests and skills this build does not know (a save from a newer version) must never be lost:
 * a forgotten quest could be finished again for a second reward, and XP would be gone for good.
 */
import { describe, expect, it } from 'vitest';
import type { Content } from '../src/sim/content';
import { buildGrids } from '../src/sim/grid';
import { progressQuests } from '../src/sim/quests';
import { deserialize, hasKept, serialize, type SaveData } from '../src/sim/save';
import type { GameState, SimEvent } from '../src/sim/state';
import { runTick } from '../src/sim/tick';
import { content, newGame } from './helpers';

const DONE = 'quest_bunker';
const HALF = 'quest_moonward';
const SKILL = 'lobbying';

/** The same game, one version back: without these quests and skills. */
function without(...ids: string[]): Content {
  const now = content();
  const rest = <T>(all: ReadonlyMap<string, T>) =>
    new Map([...all].filter(([id]) => !ids.includes(id)));
  return { ...now, quests: rest(now.quests), skills: rest(now.skills) };
}

/** Saves to JSON and loads it in a build that has `c` as its content. */
function reload(state: GameState | SaveData, c: Content = content()): GameState {
  const save = 'version' in state ? state : serialize(state, 1);
  const loaded = deserialize(JSON.parse(JSON.stringify(save)), c);
  expect(loaded).not.toBeNull();
  return loaded!;
}

/** One quest finished, one half way with a choice made, and some XP. */
function player(): GameState {
  const { state } = newGame();
  const p = state.player;
  const steps = (id: string) =>
    content()
      .quests.get(id)!
      .steps.map((s) => s.id);
  p.quests[DONE] = { done: steps(DONE), complete: true, choices: [] };
  p.quests[HALF] = { done: steps(HALF).slice(0, 2), complete: false, choices: ['left_door'] };
  p.skills[SKILL] = 54_321;
  p.skills.melee = 1_000;
  return state;
}

describe('quests and skills this build does not know', () => {
  it('come back as they were after a trip through a build without them', () => {
    const before = player();
    const old = without(DONE, HALF, SKILL);
    let state = reload(before, old);
    for (let i = 0; i < 3; i++) state = reload(state, old);
    const back = reload(state);
    expect(back.player.quests).toEqual(before.player.quests);
    expect(back.player.skills).toEqual(before.player.skills);
    expect(hasKept(back.player)).toBe(false);
  });

  it('a finished quest pays its reward once, whatever builds the save went through', () => {
    const back = reload(reload(player(), without(DONE)));
    const quest = content().quests.get(DONE)!;
    const ctx = { content: content(), grids: buildGrids(content()) };
    const events: SimEvent[] = [];
    progressQuests(back, ctx, { type: 'talk', npc: quest.startNpc! }, events);
    expect(back.player.quests[DONE].complete).toBe(true);
    expect(events.map((e) => JSON.stringify(e)).join()).not.toContain('Quest started');
  });

  it('are out of the way meanwhile, and what is earned there counts', () => {
    const old = without(DONE, HALF, SKILL);
    const state = reload(player(), old);
    const p = state.player;
    for (const id of [DONE, HALF]) expect(p.quests[id]).toBeUndefined();
    expect(p.skills[SKILL]).toBeUndefined();
    expect(hasKept(p)).toBe(true);
    runTick(state, { content: old, grids: buildGrids(old) }, []);
    p.skills.melee += 500;
    const back = reload(state);
    expect(back.player.skills.melee).toBe(1_500);
    expect(back.player.skills[SKILL]).toBe(54_321);
  });

  it('come back one version at a time, as each id becomes known', () => {
    const next = reload(reload(player(), without(DONE, HALF, SKILL)), without(HALF));
    expect(next.player.quests[DONE].complete).toBe(true);
    expect(next.player.skills[SKILL]).toBe(54_321);
    expect(next.player.quests[HALF]).toBeUndefined();
    expect(reload(next).player.quests[HALF].choices).toEqual(['left_door']);
  });

  it('skills the game itself retired stay gone', () => {
    // A version 2 save, from before the skill revamp.
    const save = JSON.parse(JSON.stringify(serialize(player(), 1)));
    const retired = { command: 900, policy: 5, press_dodging: 5, painting: 5, gunsmithing: 5 };
    const v2 = {
      ...save,
      version: 2,
      player: {
        ...save.player,
        skills: { shooting: 300, ...retired },
        currencies: { bitcoin: 0, btc: 0 },
      },
    };
    const loaded = reload(v2 as SaveData);
    expect(loaded.player.skills.summoning).toBe(900);
    expect(loaded.player.skills.shooting).toBe(300);
    expect(hasKept(loaded.player)).toBe(false);
    for (const id of Object.keys(retired))
      expect(serialize(loaded, 2).player.skills[id]).toBeUndefined();
  });

  it('a build that knows everything keeps nothing aside', () => {
    const state = reload(player());
    expect(hasKept(state.player)).toBe(false);
    expect(serialize(state, 1).player.quests).toEqual(player().player.quests);
  });
});
