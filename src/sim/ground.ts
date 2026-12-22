/**
 * Items on the ground: drops, loot and death piles. "Take" picks them up and
 * they despawn after a while. Stackable items merge into one pile per tile.
 * Ground items are not saved, like OSRS items vanishing on logout.
 */
import { GROUND_ITEMS } from '../config/balance';
import { bankItem } from './bank';
import { addItem, addUpTo, canAdd, removeSlot } from './inventory';
import { progressQuests } from './quests';
import { LOOT } from '../config/balance';
import {
  PLAYER_ID,
  type GameState,
  type GroundItem,
  type SimContext,
  type SimEvent,
  type ZoneState,
} from './state';

/**
 * Online, what a player drops or loots is theirs for LOOT.privateTicks, then
 * anyone's. Untradeables (value 0) never turn public. Offline: no owner.
 */
export function privacyFor(
  state: GameState,
  ctx: SimContext,
  itemId: string,
  ownerPid = state.pid,
): { owner: string; publicAt?: number } | undefined {
  if (ownerPid === PLAYER_ID) return undefined;
  const tradeable = (ctx.content.items.get(itemId)?.value ?? 0) > 0;
  return tradeable
    ? { owner: ownerPid, publicAt: state.tick + LOOT.privateTicks }
    : { owner: ownerPid };
}

export function spawnGroundItem(
  zone: ZoneState,
  itemId: string,
  qty: number,
  x: number,
  y: number,
  despawnTick: number,
  stackable: boolean,
  privacy?: { owner: string; publicAt?: number },
): void {
  const pile = stackable
    ? zone.groundItems.find(
        (g) =>
          g.itemId === itemId &&
          g.x === x &&
          g.y === y &&
          g.owner === privacy?.owner &&
          g.publicAt === privacy?.publicAt,
      )
    : undefined;
  if (pile) {
    pile.qty += qty;
    pile.despawnTick = Math.max(pile.despawnTick, despawnTick);
    return;
  }
  const piles = stackable ? 1 : qty;
  for (let i = 0; i < piles; i++) {
    zone.groundItems.push({
      id: `g${zone.nextGroundItemId++}`,
      itemId,
      qty: stackable ? qty : 1,
      x,
      y,
      despawnTick,
      ...(privacy ? { owner: privacy.owner } : {}),
      ...(privacy?.publicAt !== undefined ? { publicAt: privacy.publicAt } : {}),
    });
  }
}

export function dropToGround(state: GameState, ctx: SimContext, slot: number): void {
  const player = state.player;
  const dropped = removeSlot(player.inventory, slot);
  if (!dropped) return;
  const stackable = ctx.content.items.get(dropped.itemId)?.stackable ?? false;
  spawnGroundItem(
    state.zone,
    dropped.itemId,
    dropped.qty,
    player.pos.x,
    player.pos.y,
    state.tick + GROUND_ITEMS.despawnTicks,
    stackable,
    privacyFor(state, ctx, dropped.itemId),
  );
}

/** Puts items in the inventory; what doesn't fit goes on the ground under the player. */
export function giveItem(
  state: GameState,
  ctx: SimContext,
  itemId: string,
  qty: number,
  events: SimEvent[],
): void {
  const item = ctx.content.items.get(itemId);
  if (!item) return;
  const rest = qty - addUpTo(state.player.inventory, item, qty);
  if (rest > 0) {
    const { x, y } = state.player.pos;
    spawnGroundItem(
      state.zone,
      itemId,
      rest,
      x,
      y,
      state.tick + GROUND_ITEMS.despawnTicks,
      item.stackable,
      privacyFor(state, ctx, itemId),
    );
    events.push({
      type: 'message',
      kind: 'warning',
      text: `Your inventory is full, so the ${rest < qty ? 'rest of the ' : ''}${item.name} lands at your feet.`,
    });
  }
  if (rest < qty) progressQuests(state, ctx, { type: 'obtain', item: itemId }, events);
}

/**
 * For things nobody hands out twice (quest rewards): what doesn't fit in the pack goes to the
 * bank, not to the ground, where it would expire and be lost on an offline reload (SIM-2, CON-3).
 * Only a bank with no slot left drops it at the player's feet.
 */
export function giveOrBank(
  state: GameState,
  ctx: SimContext,
  itemId: string,
  qty: number,
  events: SimEvent[],
): void {
  const item = ctx.content.items.get(itemId);
  if (!item) return;
  const rest = qty - addUpTo(state.player.inventory, item, qty);
  if (rest > 0) {
    if (bankItem(state.player, itemId, rest)) {
      events.push({
        type: 'message',
        kind: 'warning',
        text: `Your inventory is full, so the ${rest < qty ? 'rest of the ' : ''}${item.name} goes to your bank.`,
      });
    } else {
      giveItem(state, ctx, itemId, rest, events);
      if (rest === qty) return; // all on the ground: picking it up counts, as for any drop
    }
  }
  // In the bank counts as obtained too: a withdrawal doesn't tick quest steps.
  progressQuests(state, ctx, { type: 'obtain', item: itemId }, events);
}

/**
 * True if the player has this item lying on the ground: dropped, looted or in their death pile,
 * in any zone. Other players' piles never count, nor do expired ones in a zone nobody is in.
 */
export function ownsOnGround(state: GameState, itemId: string): boolean {
  const owner = state.pid === PLAYER_ID ? undefined : state.pid;
  return Object.values(state.world.zones).some((zone) =>
    zone.groundItems.some(
      (g) => g.itemId === itemId && g.owner === owner && state.tick < g.despawnTick,
    ),
  );
}

export function takeGroundItem(
  state: GameState,
  ctx: SimContext,
  ground: GroundItem,
  events: SimEvent[],
): void {
  const zone = state.zone;
  const item = ctx.content.items.get(ground.itemId);
  if (item) {
    if (!canAdd(state.player.inventory, item, item.stackable ? 1 : ground.qty)) {
      events.push({
        type: 'message',
        kind: 'game',
        text: "You don't have enough inventory space to hold that.",
      });
      return;
    }
    addItem(state.player.inventory, item, ground.qty);
    progressQuests(state, ctx, { type: 'obtain', item: ground.itemId }, events);
  }
  zone.groundItems = zone.groundItems.filter((g) => g !== ground);
}

export function despawnGroundItems(state: GameState): void {
  const zone = state.zone;
  if (zone.groundItems.some((g) => state.tick >= g.despawnTick)) {
    zone.groundItems = zone.groundItems.filter((g) => state.tick < g.despawnTick);
  }
}
