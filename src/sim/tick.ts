/**
 * The tick loop. One call = one 600 ms game tick. Order (DESIGN.md §3):
 * inputs → movement → actions (skilling, interacting, the player's attacks) →
 * Sproto AI → enemies → death → NPCs → regen/timers → autosave.
 */
import { answerShout } from './bossMechanics';
import {
  AUTOSAVE_EVERY_TICKS,
  CHAT,
  COMBAT,
  MOVEMENT,
  PROCESSING,
  SUMMONING,
  TERMINAL_SHOP_ID,
} from '../config/balance';
import { deposit, depositAll, withdraw } from './bank';
import { build, builtOption, hotspotActions, useStation } from './bunker';
import {
  approachEnemy,
  drainMailbox,
  fightingSomeoneElse,
  holdIfInReach,
  tickPlayerAttack,
} from './combat';
import { stepEnemies } from './enemies';
import { drink, expireBoosts } from './boosts';
import { eat, equipFromInventory, setStyle, unequip } from './equipment';
import { tickGathering, tickProcessing } from './gathering';
import { interactionTiles, isCardinallyAdjacent, type Footprint } from './grid';
import { despawnGroundItems, dropToGround, giveItem, ownsOnGround, takeGroundItem } from './ground';
import { countItem, swapSlots } from './inventory';
import { stepNpcs } from './npcs';
import { findPath } from './pathfinding';
import { metFlag, npcLines, progressQuests } from './quests';
import { SALE_HOLD_MESSAGE, saleBlocks } from './saleHold';
import { dismiss, stepSproto, summonFromInventory, summonRelic, useSpecial } from './sprotos';
import {
  findEntity,
  gridOf,
  maxHp,
  viewFor,
  type EntityRef,
  type GameState,
  type Intent,
  type PlayerState,
  type SimContext,
  type SimEvent,
  type Tile,
  type WorldState,
} from './state';
import { startTeleport, tickTeleport } from './teleport';
import { buy, sell } from './terminal';
import { useItemOn } from './uses';
import { handleDeath, passGate, startDying, usePortal } from './zones';

/** One tick of a single player's game (a world of one, or this player's slice of a bigger one). */
export function runTick(state: GameState, ctx: SimContext, intents: readonly Intent[]): SimEvent[] {
  return runWorldTick(state.world, ctx, { [state.pid]: intents })[state.pid] ?? [];
}

/**
 * One 600 ms tick of a whole world. Order: each player (join order) handles
 * intents, moves, acts, lands teleports and runs their Sproto; then each zone
 * instance with players steps its enemies; then deaths; then each zone's NPCs,
 * respawns and despawns; then each player's timers. Returns each pid's events.
 * Zones nobody is in sleep; their timers compare against the tick, so they
 * catch up when someone arrives.
 */
export function runWorldTick(
  world: WorldState,
  ctx: SimContext,
  intents: Readonly<Record<string, readonly Intent[]>>,
): Record<string, SimEvent[]> {
  world.tick++;
  const out: Record<string, SimEvent[]> = {};
  const views = world.joinSeq.map((pid) => viewFor(world, pid));
  for (const v of views) out[v.pid] = [];
  const eventsOf = (pid: string): SimEvent[] => (out[pid] ??= []);
  const collect = (): void => {
    for (const v of views) {
      const box = drainMailbox(v);
      if (box.length > 0) out[v.pid].push(...box);
    }
  };

  for (const state of views) {
    const events = out[state.pid];
    const player = state.player;
    if (player.dyingUntil === null && player.teleport === null) {
      for (const intent of intents[state.pid] ?? []) applyIntent(state, ctx, intent, events);
      holdAttacker(state, ctx);
      stepMovement(state);
      stepActions(state, ctx, events);
    } else {
      player.stepsThisTick = [{ ...player.pos }];
    }
    tickTeleport(state, ctx, events);
    stepSproto(state, ctx, events);
    collect();
  }
  for (const group of zoneGroups(world, views)) stepEnemies(group, ctx, eventsOf);
  collect();
  for (const state of views) {
    const events = out[state.pid];
    const player = state.player;
    if (player.hp <= 0 && player.dyingUntil === null) startDying(state, events);
    if (player.dyingUntil !== null && state.tick >= player.dyingUntil)
      handleDeath(state, ctx, events);
  }
  for (const group of zoneGroups(world, views)) {
    stepNpcs(group, ctx);
    stepZoneTimers(group[0]);
  }
  for (const state of views) {
    const events = out[state.pid];
    stepTimers(state, ctx, events);
    if (state.tick % AUTOSAVE_EVERY_TICKS === 0) events.push({ type: 'autosave' });
  }
  collect();
  return out;
}

/** Players grouped by zone instance, in join order of each zone's first player. */
function zoneGroups(world: WorldState, views: readonly GameState[]): GameState[][] {
  const groups = new Map<string, GameState[]>();
  for (const v of views) {
    const key = world.playerZone[v.pid];
    const group = groups.get(key);
    if (group) group.push(v);
    else groups.set(key, [v]);
  }
  return [...groups.values()];
}

/** Moving or starting a new action closes open interfaces, as in OSRS. */
function interrupt(player: PlayerState): void {
  player.action = null;
  player.dialogue = null;
  player.interface = null;
}

function applyIntent(state: GameState, ctx: SimContext, intent: Intent, events: SimEvent[]): void {
  const player = state.player;
  const ui = player.interface;
  switch (intent.type) {
    case 'walk':
      interrupt(player);
      player.path = findPath(gridOf(state, ctx), player.pos, [{ x: intent.x, y: intent.y }]).path;
      break;
    case 'interact': {
      const entity = findEntity(state, intent.targetId);
      if (!entity || !entityActions(state, ctx, entity).includes(intent.action)) break;
      if (entity.kind === 'enemy' && fightingSomeoneElse(state, ctx, entity.instance)) {
        events.push({ type: 'message', kind: 'game', text: 'Someone else is fighting that.' });
        break;
      }
      interrupt(player);
      player.action = { targetId: intent.targetId, action: intent.action, nextAttemptTick: null };
      if (entity.kind === 'enemy') approachEnemy(state, ctx, entity.instance);
      else {
        const goals = interactionGoals(state, ctx, entity);
        player.path = findPath(gridOf(state, ctx), player.pos, goals).path;
      }
      break;
    }
    case 'toggleRun':
      if (!player.running && player.runEnergy < MOVEMENT.runEnergyToEnable) {
        events.push({
          type: 'message',
          kind: 'game',
          text: 'You have no Motion left. Rest a moment.',
        });
        break;
      }
      player.running = !player.running;
      break;
    case 'toggleRetaliate':
      player.autoRetaliate = !player.autoRetaliate;
      break;
    case 'dropItem':
      if (!slotHeld(state, ctx, intent.slot, 'stack', events))
        dropToGround(state, ctx, intent.slot);
      break;
    case 'moveItem':
      if (saleLocked(state, intent.from, events) || saleLocked(state, intent.to, events)) break;
      swapSlots(player.inventory, intent.from, intent.to);
      break;
    case 'equip':
      if (!slotHeld(state, ctx, intent.slot, 'stack', events))
        equipFromInventory(state, ctx, intent.slot, events);
      break;
    case 'unequip':
      unequip(state, ctx, intent.slot, events);
      break;
    case 'eat':
      if (!slotHeld(state, ctx, intent.slot, 1, events)) eat(state, ctx, intent.slot, events);
      break;
    case 'drink':
      if (!slotHeld(state, ctx, intent.slot, 1, events)) drink(state, ctx, intent.slot, events);
      break;
    case 'teleport':
      startTeleport(state, ctx, intent.slot, events); // checks the sale hold itself
      break;
    case 'useItem': {
      const item = player.inventory[intent.slot];
      const target = findEntity(state, intent.targetId);
      if (!item || !target || (target.kind !== 'object' && target.kind !== 'npc')) {
        if (item)
          events.push({ type: 'message', kind: 'game', text: 'Nothing interesting happens.' });
        break;
      }
      interrupt(player);
      player.action = {
        targetId: intent.targetId,
        action: 'Use',
        nextAttemptTick: null,
        itemId: item.itemId,
      };
      player.path = findPath(
        gridOf(state, ctx),
        player.pos,
        interactionGoals(state, ctx, target),
      ).path;
      break;
    }
    case 'chooseOption':
      chooseOption(state, ctx, intent.index, events);
      break;
    case 'summon':
      if (!slotHeld(state, ctx, intent.slot, 1, events))
        summonFromInventory(state, ctx, intent.slot, events);
      break;
    case 'summonRelic':
      summonRelic(state, ctx, intent.sprotoId, events);
      break;
    case 'dismiss':
      dismiss(state);
      break;
    case 'special':
      useSpecial(state, ctx, events);
      break;
    case 'setStyle':
      setStyle(player, ctx, intent.style);
      break;
    case 'chat':
      sayPublic(state, intent.text, events);
      break;
    case 'continueDialogue':
      advanceDialogue(state);
      break;
    case 'deposit':
      // Only a deposit that put something in the bank counts for quests.
      if (ui?.kind === 'bank' && deposit(player, ctx.content, intent.slot, intent.qty, events) > 0)
        progressQuests(state, ctx, { type: 'deposit' }, events);
      break;
    case 'depositAll':
      if (ui?.kind === 'bank' && depositAll(player, ctx.content, events) > 0)
        progressQuests(state, ctx, { type: 'deposit' }, events);
      break;
    case 'withdraw':
      if (ui?.kind === 'bank') {
        withdraw(player, ctx.content, intent.index, intent.qty, events, intent.itemId);
      }
      break;
    case 'buy':
      if (ui?.kind === 'terminal') buy(state, ctx, intent.itemId, intent.qty, events);
      break;
    case 'sell':
      if (ui?.kind === 'terminal') sell(state, ctx, intent.slot, intent.qty, events);
      break;
    case 'build': {
      const target = ui?.kind === 'build' ? findEntity(state, ui.targetId) : null;
      if (target?.kind === 'object') build(state, ctx, target.instance, intent.buildId, events);
      break;
    }
    case 'closeInterface':
      player.interface = null;
      break;
  }
}

/** An attacker whose target has come into reach stays put instead of finishing a stale path. */
function holdAttacker(state: GameState, ctx: SimContext): void {
  const action = state.player.action;
  if (action?.action !== 'Attack' || state.player.path.length === 0) return;
  const entity = findEntity(state, action.targetId);
  if (entity?.kind === 'enemy') holdIfInReach(state, ctx, entity.instance);
}

function stepMovement(state: GameState): void {
  const player = state.player;
  player.stepsThisTick = [{ ...player.pos }];
  const running = player.running && player.path.length > 1;
  const steps = running ? MOVEMENT.runTilesPerTick : MOVEMENT.walkTilesPerTick;
  for (let i = 0; i < steps && player.path.length > 0; i++) {
    const next = player.path.shift()!;
    player.pos = { ...next };
    player.stepsThisTick.push({ ...next });
  }
  if (running) {
    player.runEnergy = Math.max(0, player.runEnergy - MOVEMENT.runDrainPerTick);
    if (player.runEnergy === 0) player.running = false;
  } else {
    player.runEnergy = Math.min(MOVEMENT.runEnergyMax, player.runEnergy + MOVEMENT.runRegenPerTick);
  }
}

function stepActions(state: GameState, ctx: SimContext, events: SimEvent[]): void {
  const player = state.player;
  const action = player.action;
  if (!action) return;
  const entity = findEntity(state, action.targetId);
  if (!entity) {
    player.action = null;
    return;
  }
  // Attacks re-plan their own approach every tick, since targets move.
  if (entity.kind === 'enemy') {
    tickPlayerAttack(state, ctx, entity.instance, events);
    return;
  }
  if (player.path.length > 0) return;
  if (!inInteractionRange(ctx, player.pos, entity)) {
    events.push({ type: 'message', kind: 'game', text: "I can't reach that!" });
    player.action = null;
    return;
  }

  if (action.action === 'Use' && action.itemId) {
    player.action = null;
    useItemOn(state, ctx, action.itemId, entity, events);
    return;
  }
  if (entity.kind === 'npc') {
    player.action = null;
    const npcDef = ctx.content.npcs.get(entity.instance.defId);
    // Quests advance first, so an NPC who just finished one already talks about it.
    progressQuests(state, ctx, { type: 'talk', npc: entity.instance.defId }, events);
    const lines = npcDef ? npcLines(player, npcDef, ctx.content) : [];
    if (lines.length > 0) player.dialogue = { npcId: entity.instance.id, line: 0, lines };
    const met = metFlag(entity.instance.defId);
    if (npcDef?.repeat && !player.unlocks.includes(met)) player.unlocks.push(met);
    return;
  }
  if (entity.kind === 'ground') {
    player.action = null;
    takeGroundItem(state, ctx, entity.instance, events);
    return;
  }

  const obj = entity.instance;
  const def = ctx.content.objects.get(obj.defId)!;
  if (def.role === 'gather') {
    const node = ctx.content.gatherByObject.get(obj.defId);
    if (node) tickGathering(state, ctx, obj, node, events);
    else player.action = null;
    return;
  }
  if (def.role === 'station' && def.skill) {
    tickProcessing(state, ctx, def.skill, PROCESSING.intervalTicks, events);
    return;
  }
  player.action = null;
  if (action.action === 'Exchange' && obj.defId === 'obj_terminal') {
    player.interface = { kind: 'exchange' };
    return;
  }
  switch (def.role) {
    case 'bank':
      player.interface = { kind: 'bank' };
      break;
    case 'terminal':
      player.interface = { kind: 'terminal', shopId: def.shop ?? TERMINAL_SHOP_ID };
      break;
    case 'portal':
      usePortal(state, ctx, obj, events);
      break;
    case 'gate':
      passGate(state, ctx, obj, events);
      break;
    case 'hotspot': {
      const built = builtOption(state, def, obj);
      if (action.action === 'Build' || !built)
        player.interface = { kind: 'build', targetId: obj.id };
      else useStation(state, ctx, obj, built, events);
      break;
    }
    default:
      if (def.pickup && action.action === 'Take') {
        takePickup(state, ctx, def.pickup, events);
        break;
      }
      events.push({ type: 'message', kind: 'game', text: 'Nothing interesting happens.' });
  }
}

/** A scenery Take: one copy, if it is not already in the pack, the bank, worn, or on the ground. */
function holdsItem(state: GameState, itemId: string): boolean {
  const player = state.player;
  if (countItem(player.inventory, itemId) > 0 || countItem(player.bank, itemId) > 0) return true;
  if (Object.values(player.equipment).some((slot) => slot?.itemId === itemId)) return true;
  return ownsOnGround(state, itemId);
}

function takePickup(
  state: GameState,
  ctx: SimContext,
  pickup: { item: string; message: string },
  events: SimEvent[],
): void {
  const name = ctx.content.items.get(pickup.item)?.name ?? 'that';
  if (holdsItem(state, pickup.item)) {
    events.push({ type: 'message', kind: 'game', text: `You already have the ${name}.` });
    return;
  }
  giveItem(state, ctx, pickup.item, 1, events);
  events.push({ type: 'message', kind: 'game', text: pickup.message });
}

/**
 * Out of combat: nothing has attacked the player, and the player's own attack timer (set by
 * every attack, and pushed back by eating) has been clear, for COMBAT.idleAfterTicks.
 */
export function isIdle(state: GameState): boolean {
  const player = state.player;
  const quietSince = Math.max(player.lastHitBy?.tick ?? -Infinity, player.nextAttackTick);
  return state.tick - quietSince >= COMBAT.idleAfterTicks;
}

function stepTimers(state: GameState, ctx: SimContext, events: SimEvent[]): void {
  expireBoosts(state, ctx, events);
  const player = state.player;
  if (player.overhead && state.tick >= player.overhead.untilTick) player.overhead = null;
  const regenEvery = isIdle(state) ? COMBAT.hpRegenIdleEveryTicks : COMBAT.hpRegenEveryTicks;
  if (state.tick % regenEvery === 0 && player.dyingUntil === null)
    player.hp = Math.min(maxHp(player), player.hp + 1);
  player.summoning.points = Math.min(
    SUMMONING.pointsMax,
    player.summoning.points + SUMMONING.pointsRegenPerTick,
  );
}

/** Object respawns and ground-item despawns in one zone instance. */
function stepZoneTimers(state: GameState): void {
  for (const obj of state.zone.objects) {
    if (obj.depletedUntil !== null && state.tick >= obj.depletedUntil) obj.depletedUntil = null;
  }
  despawnGroundItems(state);
}

/**
 * A pending hub sale keeps the sold stack in its slot, so its units are taken from where they were
 * sold. Anything else in that slot moves freely (`takeUnits` also finds a moved stack).
 */
function saleLocked(state: GameState, slot: number, events: SimEvent[]): boolean {
  const sale = state.player.ledger.sale;
  if (!sale || sale.slot !== slot || state.player.inventory[slot]?.itemId !== sale.itemId)
    return false;
  events.push({ type: 'message', kind: 'game', text: SALE_HOLD_MESSAGE });
  return true;
}

/**
 * True, with a message, when taking `qty` units (or the whole stack) from
 * `slot` would leave fewer of that item than a pending hub sale needs. Any slot
 * of the item counts, not only the one that was sold (src/sim/saleHold.ts).
 */
function slotHeld(
  state: GameState,
  ctx: SimContext,
  slot: number,
  qty: number | 'stack',
  events: SimEvent[],
): boolean {
  const stack = state.player.inventory[slot];
  if (!stack) return false;
  const n = qty === 'stack' ? stack.qty : qty;
  return saleBlocks(state.player, ctx.content, stack.itemId, n, events);
}

function sayPublic(state: GameState, text: string, events: SimEvent[]): void {
  let clean = '';
  for (const ch of text.replace(/\s+/g, ' ').trim()) {
    if (clean.length + ch.length > CHAT.maxLength) break;
    clean += ch; // whole characters: a cut emoji would show as a broken one
  }
  if (!clean) return;
  const player = state.player;
  player.overhead = { text: clean, untilTick: state.tick + CHAT.overheadTicks };
  events.push({ type: 'message', kind: 'public', speaker: player.name, text: clean });
  answerShout(state, clean, events);
}

function advanceDialogue(state: GameState): void {
  const dialogue = state.player.dialogue;
  if (!dialogue) return;
  const line = dialogue.lines[dialogue.line];
  if (typeof line === 'object' && 'options' in line) return; // waiting for a choice
  dialogue.line++;
  if (dialogue.line >= dialogue.lines.length) state.player.dialogue = null;
}

/**
 * OSRS "Select an Option": the player says the option, then its own lines play
 * before the rest of the conversation. A choice can move a quest along.
 */
function chooseOption(state: GameState, ctx: SimContext, index: number, events: SimEvent[]): void {
  const dialogue = state.player.dialogue;
  const line = dialogue?.lines[dialogue.line];
  if (!dialogue || typeof line !== 'object' || !('options' in line)) return;
  const option = line.options[index];
  if (!option) return;
  dialogue.lines = [
    { player: option.text },
    ...option.lines,
    ...dialogue.lines.slice(dialogue.line + 1),
  ];
  dialogue.line = 0;
  if (option.choice) progressQuests(state, ctx, { type: 'choice', id: option.choice }, events);
}

export function entityActions(state: GameState, ctx: SimContext, entity: EntityRef): string[] {
  switch (entity.kind) {
    case 'ground':
      return ['Take'];
    case 'enemy':
      return ['Attack'];
    case 'npc':
      return ctx.content.npcs.get(entity.instance.defId)?.actions ?? [];
    case 'object': {
      const def = ctx.content.objects.get(entity.instance.defId);
      if (!def) return [];
      return def.role === 'hotspot' ? hotspotActions(state, def, entity.instance) : def.actions;
    }
  }
}

export function footprintOf(ctx: SimContext, entity: EntityRef): Footprint {
  const { x, y } = entity.instance;
  if (entity.kind !== 'object') return { x, y, width: 1, height: 1 };
  const def = ctx.content.objects.get(entity.instance.defId);
  return { x, y, width: def?.width ?? 1, height: def?.height ?? 1 };
}

/** Tiles the player can use the entity from: on the tile for ground items, beside it otherwise. */
function interactionGoals(state: GameState, ctx: SimContext, entity: EntityRef): Tile[] {
  if (entity.kind === 'ground') return [{ x: entity.instance.x, y: entity.instance.y }];
  return interactionTiles(gridOf(state, ctx), footprintOf(ctx, entity));
}

function inInteractionRange(ctx: SimContext, pos: Tile, entity: EntityRef): boolean {
  if (entity.kind === 'ground') return pos.x === entity.instance.x && pos.y === entity.instance.y;
  return isCardinallyAdjacent(pos, footprintOf(ctx, entity));
}
