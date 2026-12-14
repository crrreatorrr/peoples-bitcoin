/**
 * Before/after diffs of the client's state across one shown tick → gameplay triggers for actions
 * the sim signals with no event (docs/audio/SOUND_ARCHITECTURE.md §2.10; SOUND_QA §5.4): equip and
 * unequip, pickup and drop, respawn, teleport arrival, Sproto appear and dismiss. Pure.
 *
 * Coins are not diffed here: loot coins come from the "You loot N Tickets." line
 * (messageTriggers.ts) and wallet changes are UI sounds (uiTriggers.ts, WP4).
 */
import type { Content } from '../sim/content';
import type { EquipSlot } from '../sim/schemas';
import { SPROTO_ID, type GameState, type SimEvent } from '../sim/state';
import { VOICES } from './config';
import type { TriggerCall } from './types';
import { equipWeaponKind } from './weapons';

/** A ground item near the player, as remembered between ticks. */
export interface SnapGroundItem {
  itemId: string;
  qty: number;
  x: number;
  y: number;
}

/** The little the audio layer remembers about the state after each shown tick. */
export interface AudioSnapshot {
  zoneId: string;
  pos: { x: number; y: number };
  /** Equipped item id per slot (null when empty). */
  equipment: Partial<Record<EquipSlot, string | null>>;
  /** Inventory item id → total count. */
  inventory: Record<string, number>;
  dying: boolean;
  teleporting: boolean;
  /** The Sproto's def id, or null with none out. */
  sproto: string | null;
  /** Ground items within GROUND_RADIUS tiles of the player, by id. */
  ground: Record<string, SnapGroundItem>;
  /** Enemy id → def id (deaths of adds, which leave the state the tick they die). */
  enemies: Record<string, string>;
}

/** Ground items this close to the player (Chebyshev tiles) are tracked. */
const GROUND_RADIUS = 2; // TODO(config): AUDIO_DIFF.groundRadiusTiles
/** A pickup takes the item from this close (the player stands on or next to it). */
const PICKUP_RADIUS = 1; // TODO(config): AUDIO_DIFF.pickupRadiusTiles

/** Head, body, legs and boots that clank (metal) rather than rustle (cloth). */
const METAL_ARMOUR = /diamond|flak|kevlar|steel|hard_hat|combat_boots|gauntlet/;

export function snapshot(state: GameState): AudioSnapshot {
  const p = state.player;
  const inventory: Record<string, number> = {};
  for (const slot of p.inventory) {
    if (slot) inventory[slot.itemId] = (inventory[slot.itemId] ?? 0) + slot.qty;
  }
  const equipment: Partial<Record<EquipSlot, string | null>> = {};
  for (const [slot, item] of Object.entries(p.equipment) as [
    EquipSlot,
    { itemId: string } | null,
  ][]) {
    equipment[slot] = item?.itemId ?? null;
  }
  const ground: Record<string, SnapGroundItem> = {};
  for (const g of state.zone.groundItems) {
    if (Math.max(Math.abs(g.x - p.pos.x), Math.abs(g.y - p.pos.y)) > GROUND_RADIUS) continue;
    ground[g.id] = { itemId: g.itemId, qty: g.qty, x: g.x, y: g.y };
  }
  const enemies: Record<string, string> = {};
  for (const e of state.zone.enemies) enemies[e.id] = e.defId;
  return {
    zoneId: state.zone.id,
    pos: { x: p.pos.x, y: p.pos.y },
    equipment,
    inventory,
    dying: p.dyingUntil !== null,
    teleporting: p.teleport !== null,
    sproto: p.sproto?.defId ?? null,
    ground,
    enemies,
  };
}

const P = VOICES.priority;
const own = (trigger: string): TriggerCall => ({
  trigger,
  delayMs: 0,
  self: true,
  priority: P.items,
});

/** The equip sound for an item going into a slot. */
export function equipTrigger(slot: EquipSlot, itemId: string, content: Content): string {
  if (slot === 'weapon')
    return `item.equip.weapon.${equipWeaponKind(itemId, content.items.get(itemId))}`;
  if (slot === 'ammo') return 'item.reload';
  return `item.equip.armour.${METAL_ARMOUR.test(itemId) ? 'metal' : 'cloth'}`;
}

/**
 * The triggers for what changed between two snapshots. `events` are the tick's SimEvents (a
 * Sproto KO is not a dismiss). The first snapshot (prev null) says nothing.
 */
export function gameplayDiff(
  prev: AudioSnapshot | null,
  next: AudioSnapshot,
  content: Content,
  events: readonly SimEvent[] = [],
): TriggerCall[] {
  if (!prev) return [];
  const out: TriggerCall[] = [];
  const sameZone = prev.zoneId === next.zoneId;

  // Equipment: a swap plays the new item's sound; an empty slot the unequip.
  const slots = new Set([...Object.keys(prev.equipment), ...Object.keys(next.equipment)]);
  let unequipped = false;
  for (const slot of slots as Set<EquipSlot>) {
    const before = prev.equipment[slot] ?? null;
    const after = next.equipment[slot] ?? null;
    if (before === after) continue;
    if (after) out.push(own(equipTrigger(slot, after, content)));
    else if (slot !== 'ammo') unequipped = true; // the last round fired is not an unequip
  }
  if (unequipped) out.push(own('item.unequip'));

  // Pickup and drop, only within one zone and while alive (a death pile is not a drop).
  if (sameZone && !next.dying && !prev.dying) {
    let picked = false;
    let dropped = false;
    for (const [itemId, count] of Object.entries(next.inventory)) {
      if (count <= (prev.inventory[itemId] ?? 0)) continue;
      picked ||= Object.entries(prev.ground).some(([id, g]) => {
        if (g.itemId !== itemId) return false;
        if (Math.max(Math.abs(g.x - prev.pos.x), Math.abs(g.y - prev.pos.y)) > PICKUP_RADIUS) {
          return false;
        }
        const now = next.ground[id];
        return !now || now.qty < g.qty;
      });
    }
    for (const [itemId, count] of Object.entries(prev.inventory)) {
      if ((next.inventory[itemId] ?? 0) >= count) continue;
      dropped ||= Object.entries(next.ground).some(([id, g]) => {
        if (g.itemId !== itemId || g.x !== next.pos.x || g.y !== next.pos.y) return false;
        const before = prev.ground[id];
        return !before || before.qty < g.qty;
      });
    }
    if (picked) out.push(own('item.pickup'));
    if (dropped) out.push(own('item.drop'));
  }

  if (prev.dying && !next.dying) out.push(own('world.respawn'));
  if (prev.teleporting && !next.teleporting && !next.dying) {
    out.push(own('world.teleport.arrive'));
  }

  // The Sproto: appears when summoned, leaves when dismissed or its tour ends (not on a KO).
  if (!prev.sproto && next.sproto) {
    out.push({
      trigger: 'sproto.appear',
      delayMs: 0,
      where: { entityId: SPROTO_ID },
      priority: P.ownSproto,
    });
  } else if (prev.sproto && !next.sproto) {
    const ko = events.some((e) => e.type === 'death' && e.entityId === SPROTO_ID);
    if (!ko) out.push(own('sproto.dismiss'));
  }
  return out;
}
