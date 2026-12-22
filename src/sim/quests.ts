/**
 * Quests and the tutorial. Game systems report what happened (talked to an NPC,
 * obtained an item, killed an enemy...) and matching steps complete. Tutorial
 * steps can be done in any order (hints only, never locked); quest steps go in
 * order. Rewards are paid per step and on completion.
 */
import { grantQuestTickets } from './ledger';
import { giveOrBank, ownsOnGround } from './ground';
import { countItem, removeItem } from './inventory';
import { SALE_HOLD_MESSAGE, spareUnits } from './saleHold';
import type { Content } from './content';
import type { DialogueLine, ItemDef, NpcDef, QuestDef, QuestTrigger, Reward } from './schemas';
import type { EquipSlot, GameState, PlayerState, SimContext, SimEvent } from './state';
import { grantXp, levelForXp } from './xp';

export type QuestEvent =
  | { type: 'talk'; npc: string }
  | { type: 'obtain'; item: string }
  | { type: 'xp'; skill: string }
  | { type: 'sell' }
  | { type: 'buy'; item: string }
  | { type: 'equip'; slot: EquipSlot }
  | { type: 'kill'; enemy: string }
  | { type: 'eat' }
  | { type: 'summon' }
  | { type: 'deposit' }
  | { type: 'enterZone'; zone: string }
  | { type: 'build' }
  | { type: 'use'; item: string; target: string }
  | { type: 'choice'; id: string };

export interface QuestHint {
  questName: string;
  text: string;
  npc?: string;
  object?: string;
  enemy?: string;
}

export function progressQuests(
  state: GameState,
  ctx: SimContext,
  ev: QuestEvent,
  events: SimEvent[],
): void {
  const player = state.player;
  if (ev.type === 'talk') {
    for (const q of ctx.content.quests.values()) {
      const ready = q.requires.every((id) => player.quests[id]?.complete);
      if (q.startNpc === ev.npc && !player.quests[q.id] && ready) {
        player.quests[q.id] = { done: [], complete: false, choices: [] };
        events.push({ type: 'message', kind: 'quest', text: `Quest started: ${q.name}` });
      }
    }
    reissueLostItems(state, ctx, ev.npc, events);
  }

  for (const [questId, progress] of Object.entries(player.quests)) {
    const quest = ctx.content.quests.get(questId);
    if (!quest || progress.complete) continue;
    let advanced = true;
    let talked = false;
    while (advanced) {
      advanced = false;
      for (const step of openSteps(quest, progress.done)) {
        // A talk that finishes a talk step stops there, or the hand-in (or gear check) after it
        // would go through before its briefing was ever shown (CON-2).
        if (talked && (step.trigger.type === 'deliver' || step.trigger.type === 'equip')) continue;
        if (!matches(step.trigger, ev, state, quest.ordered)) continue;
        if (step.trigger.type === 'deliver') {
          // Units a pending hub sale is waiting for can't be handed in.
          if (step.trigger.items.some((s) => spareUnits(player, ctx.content, s.item) < s.qty)) {
            events.push({ type: 'message', kind: 'game', text: SALE_HOLD_MESSAGE });
            continue;
          }
          for (const s of step.trigger.items) removeItem(player.inventory, s.item, s.qty);
        }
        progress.done.push(step.id);
        talked ||= step.trigger.type === 'talk';
        events.push({ type: 'message', kind: 'quest', text: `Done: ${step.text}` });
        grantReward(state, ctx, step.reward, events, questId, step.id);
        if (ev.type === 'choice') {
          progress.choices.push(ev.id);
          grantReward(state, ctx, step.choiceRewards[ev.id], events, questId, step.id, ev.id);
        }
        advanced = quest.ordered; // the next ordered step may match the same event
        break;
      }
    }
    // A step reward (giveOrBank → progressQuests) can already have finished this quest.
    if (!progress.complete && progress.done.length === quest.steps.length) {
      progress.complete = true;
      grantReward(state, ctx, quest.reward, events, questId);
      events.push({ type: 'message', kind: 'quest', text: quest.completeMessage });
      events.push({ type: 'questComplete', questId, tick: state.tick });
    }
  }
}

/**
 * OSRS-style reclaim: talking to whoever gave you a quest item (worth nothing,
 * so it can't be bought back) hands you another if your next step needs it
 * and you've lost it.
 */
function reissueLostItems(
  state: GameState,
  ctx: SimContext,
  npcId: string,
  events: SimEvent[],
): void {
  const player = state.player;
  for (const [questId, progress] of Object.entries(player.quests)) {
    const quest = ctx.content.quests.get(questId);
    if (!quest || progress.complete) continue;
    const step = nextStep(quest, progress.done);
    const t = step?.trigger;
    // An 'obtain' step can depend on a quest item too: the Coolant Canister only comes from
    // using the Empty Canister on the fountain, so losing the empty one would end the quest.
    const needed =
      t?.type === 'use'
        ? [t.item]
        : t?.type === 'deliver'
          ? t.items.map((s) => s.item)
          : t?.type === 'obtain'
            ? ctx.content.uses
                .filter(
                  (u) =>
                    u.quest?.quest === questId &&
                    u.quest.step === step!.id &&
                    u.give.some((g) => g.item === t.item),
                )
                .map((u) => u.item)
            : [];
    for (const itemId of needed) {
      if (giverOf(ctx.content, quest, itemId) !== npcId) continue;
      reissue(state, ctx, npcId, itemId, events);
    }
    lendStarterItems(state, ctx, quest, progress.done, npcId, events);
  }
  // A finished quest's kept reward (a tool, a staff, a teleport) that nothing else hands out:
  // without this, a dropped Overclocked Pick or Chamber Key would be gone for good.
  for (const [questId, progress] of Object.entries(player.quests)) {
    const quest = ctx.content.quests.get(questId);
    if (!quest || !progress.complete || quest.startNpc !== npcId) continue;
    for (const s of quest.reward?.items ?? []) {
      if (keptRewards(ctx.content).has(s.item)) reissue(state, ctx, npcId, s.item, events);
    }
  }
}

/** Hands over one `itemId` if it is a quest item (worth nothing) the player no longer has. */
function reissue(
  state: GameState,
  ctx: SimContext,
  npcId: string,
  itemId: string,
  events: SimEvent[],
): void {
  const player = state.player;
  const def = ctx.content.items.get(itemId);
  if (!def || def.value > 0) return;
  const owned =
    countItem(player.inventory, itemId) +
    countItem(player.bank, itemId) +
    Object.values(player.equipment).filter((s) => s?.itemId === itemId).length;
  if (owned > 0) return;
  if (ownsOnGround(state, itemId)) {
    events.push({
      type: 'message',
      kind: 'game',
      text: `Your ${def.name} is still on the ground where you left it.`,
    });
    return;
  }
  giveOrBank(state, ctx, itemId, 1, events);
  const name = ctx.content.npcs.get(npcId)?.name ?? 'Someone';
  events.push({
    type: 'message',
    kind: 'quest',
    text: `${name} hands you another ${def.name}. Try not to lose this one.`,
  });
}

/**
 * A starter tool lost to a death costs more than a new President has (CON-4). While the step that
 * needs it is open, the tutor who gave it lends a plain copy. The copy is worth 0, so it can't be
 * sold or traded, stays with you when you die, and only one can be out at a time.
 */
function lendStarterItems(
  state: GameState,
  ctx: SimContext,
  quest: QuestDef,
  done: string[],
  npcId: string,
  events: SimEvent[],
): void {
  const player = state.player;
  // The first talk hands over the real thing; loans are only for after that.
  const met = quest.steps.some(
    (s) => done.includes(s.id) && s.trigger.type === 'talk' && s.trigger.npc === npcId,
  );
  if (!met) return;
  const held = [...player.inventory, ...player.bank, ...Object.values(player.equipment)];
  for (const { loan } of openSteps(quest, done)) {
    const lent = loan?.npc === npcId ? ctx.content.items.get(loan.item) : undefined;
    if (!lent || ownsOnGround(state, lent.id)) continue;
    const covered = held.some((s) => {
      const def = s && ctx.content.items.get(s.itemId);
      return def ? doesTheJobOf(player, ctx.content, def, lent) : false;
    });
    if (covered) continue;
    giveOrBank(state, ctx, lent.id, 1, events);
    const name = ctx.content.npcs.get(npcId)?.name ?? 'Someone';
    events.push({
      type: 'message',
      kind: 'quest',
      text: `${name} lends you the ${lent.name}. The Terminal won't buy it. Don't ask how we know.`,
    });
  }
}

/** Whether the player can use `def` for what `lent` is for: the same skill's tool, or any contract. */
function doesTheJobOf(player: PlayerState, content: Content, def: ItemDef, lent: ItemDef): boolean {
  const level = (skill: string) => levelForXp(player.skills[skill] ?? 0);
  if (lent.summon) {
    const sproto = def.summon && content.sprotos.get(def.summon.sproto);
    return sproto !== undefined && level('summoning') >= sproto.levelReq;
  }
  return (
    def.tool !== undefined &&
    def.tool.skill === lent.tool?.skill &&
    def.requires.every((r) => level(r.skill) >= r.level)
  );
}

const keptRewardCache = new WeakMap<Content, Set<string>>();

/**
 * Quest-completion rewards worth nothing (untradeable) that are meant to be kept: no step takes
 * them, nothing uses them up, and no shop, drop, recipe or use hands them out.
 */
function keptRewards(content: Content): Set<string> {
  let kept = keptRewardCache.get(content);
  if (kept) return kept;
  const elsewhere = JSON.stringify([
    [...content.shops.values()],
    [...content.drops.values()],
    content.ticketPrices,
    [...content.recipesBySkill.values()],
    [...content.gatherByObject.values()],
    content.uses.map((u) => [u.item, u.give]),
  ]);
  const taken = new Set<string>();
  for (const q of content.quests.values()) {
    for (const st of q.steps) {
      const t = st.trigger;
      if (t.type === 'deliver') for (const i of t.items) taken.add(i.item);
      if (t.type === 'use') taken.add(t.item);
    }
  }
  kept = new Set<string>();
  for (const q of content.quests.values()) {
    for (const { item } of q.reward?.items ?? []) {
      const def = content.items.get(item);
      if (!def || def.value > 0 || def.stackable || taken.has(item)) continue;
      if (elsewhere.includes(`"${item}"`)) continue;
      kept.add(item);
    }
  }
  keptRewardCache.set(content, kept);
  return kept;
}

/** Who hands out `itemId`: the NPC of the step that rewards it, or the quest giver for a quest reward or an earlier 'obtain' step of `quest`. */
function giverOf(content: Content, quest: QuestDef, itemId: string): string | undefined {
  const has = (r: Reward | undefined) => r?.items.some((s) => s.item === itemId) ?? false;
  for (const q of content.quests.values()) {
    if (has(q.reward)) return q.startNpc;
    for (const s of q.steps) {
      if (has(s.reward) || Object.values(s.choiceRewards).some(has)) {
        return s.trigger.type === 'talk' || s.trigger.type === 'deliver'
          ? s.trigger.npc
          : q.startNpc;
      }
    }
  }
  return quest.steps.some((s) => s.trigger.type === 'obtain' && s.trigger.item === itemId)
    ? quest.startNpc
    : undefined;
}

/** An NPC's lines for the player's quest progress: the first matching variant, else the defaults (or `repeat`, once met). */
export function npcLines(player: PlayerState, npc: NpcDef, content: Content): DialogueLine[] {
  const variant = npc.dialogue.find((d) => {
    const progress = player.quests[d.quest];
    if (d.choice && !progress?.choices.includes(d.choice)) return false;
    if (d.status === 'complete') return progress?.complete === true;
    if (!progress || progress.complete) return false;
    const quest = content.quests.get(d.quest);
    return (
      !d.step || (quest !== undefined && d.step.includes(nextStep(quest, progress.done)?.id ?? ''))
    );
  });
  if (variant) return variant.lines;
  return npc.repeat && player.unlocks.includes(metFlag(npc.id)) ? npc.repeat : npc.lines;
}

/** Set the first time you talk to an NPC, so its `repeat` lines take over. */
export function metFlag(npcId: string): string {
  return `met:${npcId}`;
}

/** Items the active quests' next steps will take (deliveries, and items used on something), by id. */
export function questItemsNeeded(player: PlayerState, content: Content): Map<string, number> {
  const needed = new Map<string, number>();
  const add = (item: string, qty: number) => needed.set(item, (needed.get(item) ?? 0) + qty);
  for (const [questId, progress] of Object.entries(player.quests)) {
    const quest = content.quests.get(questId);
    if (!quest || progress.complete) continue;
    const step = nextStep(quest, progress.done);
    const t = step?.trigger;
    if (t?.type === 'deliver') for (const s of t.items) add(s.item, s.qty);
    if (t?.type === 'use') {
      const use = content.uses.find(
        (u) => u.item === t.item && u.target === t.target && u.quest?.step === step!.id,
      );
      add(t.item, use?.consume ?? 1);
    }
  }
  return needed;
}

/** True while the quest is under way and its next step is `step`. */
export function atStep(
  player: PlayerState,
  content: Content,
  questId: string,
  step: string,
): boolean {
  const progress = player.quests[questId];
  const quest = content.quests.get(questId);
  if (!progress || progress.complete || !quest) return false;
  return nextStep(quest, progress.done)?.id === step;
}

/** The step the hint points at: the first one not done. */
export function nextStep(quest: QuestDef, done: string[]): QuestDef['steps'][number] | undefined {
  return openSteps(quest, done)[0];
}

/** Quest points earned and available, for the quest list. */
export function questPoints(
  player: PlayerState,
  ctx: SimContext,
): { earned: number; total: number } {
  let earned = 0;
  let total = 0;
  for (const q of ctx.content.quests.values()) {
    total += q.points;
    if (player.quests[q.id]?.complete) earned += q.points;
  }
  return { earned, total };
}

/** The next thing to do: the tutorial first, then any active quest. */
export function currentHint(state: GameState, ctx: SimContext): QuestHint | null {
  const active = Object.entries(state.player.quests)
    .filter(([, p]) => !p.complete)
    .map(([id, p]) => ({ quest: ctx.content.quests.get(id), done: p.done }))
    .filter((q): q is { quest: QuestDef; done: string[] } => q.quest !== undefined)
    .sort((a, b) => Number(b.quest.autoStart) - Number(a.quest.autoStart));
  for (const { quest, done } of active) {
    const step = nextStep(quest, done);
    if (step) return { questName: quest.name, text: step.text, ...step.hint };
  }
  return null;
}

function openSteps(quest: QuestDef, done: string[]): QuestDef['steps'] {
  const open = quest.steps.filter((s) => !done.includes(s.id));
  return quest.ordered ? open.slice(0, 1) : open;
}

function matches(t: QuestTrigger, ev: QuestEvent, state: GameState, ordered: boolean): boolean {
  const player = state.player;
  const here = (zone: string | undefined) => !zone || state.zone.id === zone;
  switch (t.type) {
    case 'talk':
      return ev.type === 'talk' && ev.npc === t.npc;
    case 'deliver':
      return (
        ev.type === 'talk' &&
        ev.npc === t.npc &&
        t.items.every((s) => countItem(player.inventory, s.item) >= s.qty)
      );
    case 'obtain':
      return ev.type === 'obtain' && ev.item === t.item;
    case 'xp':
      return ev.type === 'xp' && ev.skill === t.skill;
    case 'buy':
      return ev.type === 'buy' && (!t.item || ev.item === t.item);
    case 'equip':
      if (t.wear) {
        // Gear already on when the step opens counts at the next thing you do (CON-6). Not for
        // 'obtain': the reward that opened the step fires it, before the briefing is shown. Not in
        // unordered quests: an event ticks off one step there, and this must not use it up.
        const now = ev.type === 'equip' || (ordered && ev.type !== 'obtain');
        const worn = Object.values(player.equipment).map((s) => s?.itemId);
        return now && t.wear.every((id) => worn.includes(id));
      }
      return ev.type === 'equip' && (!t.slot || ev.slot === t.slot);
    case 'kill':
      return ev.type === 'kill' && (!t.enemy || ev.enemy === t.enemy) && here(t.zone);
    case 'sell':
    case 'summon':
      return ev.type === t.type && here(t.zone);
    case 'enterZone':
      return ev.type === 'enterZone' && ev.zone === t.zone;
    case 'use':
      return ev.type === 'use' && ev.item === t.item && ev.target === t.target;
    case 'choice':
      return ev.type === 'choice' && t.ids.includes(ev.id);
    default:
      return ev.type === t.type;
  }
}

export function grantReward(
  state: GameState,
  ctx: SimContext,
  reward: Reward | undefined,
  events: SimEvent[],
  questId?: string,
  stepId?: string,
  choiceId?: string,
): void {
  if (!reward) return;
  if (reward.unlock && !state.player.unlocks.includes(reward.unlock)) {
    state.player.unlocks.push(reward.unlock);
  }
  // Nobody hands most rewards out twice, so what doesn't fit goes to the bank (CON-3).
  for (const s of reward.items) giveOrBank(state, ctx, s.item, s.qty, events);
  if (reward.usd > 0 && questId)
    grantQuestTickets(state, questId, reward.usd, events, stepId, choiceId);
  for (const [skillId, xp] of Object.entries(reward.xp)) {
    grantXp(state.player, skillId, ctx.content.skills.get(skillId)?.name ?? skillId, xp, events);
  }
}
