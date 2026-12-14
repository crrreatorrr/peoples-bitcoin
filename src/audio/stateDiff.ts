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
import { AUDIO_DIFF, VOICES } from './config';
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

const GROUND_RADIUS = AUDIO_DIFF.groundRadiusTiles;
const PICKUP_RADIUS = AUDIO_DIFF.pickupRadiusTiles;

/** Head, body, legs and boots that clank (metal) rather than rustle (cloth). */
const METAL_ARMOUR = /diamond|flak|kevlar|steel|hard_hat|combat_boots|gauntlet/;

/** Tiles between two tile positions, OSRS-style (Chebyshev: diagonals count as one). */
function tilesApart(ax: number, ay: number, bx: number, by: number): number {
  return Math.max(Math.abs(ax - bx), Math.abs(ay - by));
}

export function snapshot(state: GameState): AudioSnapshot {
  const p = state.player;
  const inventory: Record<string, number> = {};
  for (const slot of p.inventory) {
    if (slot) inventory[slot.itemId] = (inventory[slot.itemId] ?? 0) + slot.qty;
  }
  const equipment: Partial<Record<EquipSlot, string | null>> = {};
  const worn = p.equipment as Partial<Record<EquipSlot, { itemId: string } | null>>;
  for (const slot in worn) {
    equipment[slot as EquipSlot] = worn[slot as EquipSlot]?.itemId ?? null;
  }
  const ground: Record<string, SnapGroundItem> = {};
  for (const g of state.zone.groundItems) {
    if (tilesApart(g.x, g.y, p.pos.x, p.pos.y) > GROUND_RADIUS) continue;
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
function equipTrigger(slot: EquipSlot, itemId: string, content: Content): string {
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

  // Equipment: a swap plays the new item's sound; an empty slot the unequip. Slots in either
  // snapshot (prev's first, then next's new ones), each once.
  let unequipped = false;
  for (const slot in prev.equipment) {
    unequipped = equipChange(slot as EquipSlot, prev, next, content, out) || unequipped;
  }
  for (const slot in next.equipment) {
    if (slot in prev.equipment) continue;
    unequipped = equipChange(slot as EquipSlot, prev, next, content, out) || unequipped;
  }
  if (unequipped) out.push(own('item.unequip'));

  // Pickup and drop, only within one zone and while alive (a death pile is not a drop).
  if (sameZone && !next.dying && !prev.dying) {
    let picked = false;
    let dropped = false;
    for (const itemId in next.inventory) {
      if (picked) break;
      if (next.inventory[itemId] > (prev.inventory[itemId] ?? 0)) {
        picked = pickedUp(itemId, prev, next);
      }
    }
    for (const itemId in prev.inventory) {
      if (dropped) break;
      if ((next.inventory[itemId] ?? 0) < prev.inventory[itemId]) {
        dropped = droppedHere(itemId, prev, next);
      }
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
    let ko = false;
    for (const e of events) if (e.type === 'death' && e.entityId === SPROTO_ID) ko = true;
    if (!ko) out.push(own('sproto.dismiss'));
  }
  return out;
}

/** Pushes the equip sound for a changed slot; true when the slot was emptied (an unequip). */
function equipChange(
  slot: EquipSlot,
  prev: AudioSnapshot,
  next: AudioSnapshot,
  content: Content,
  out: TriggerCall[],
): boolean {
  const before = prev.equipment[slot] ?? null;
  const after = next.equipment[slot] ?? null;
  if (before === after) return false;
  if (after) {
    out.push(own(equipTrigger(slot, after, content)));
    return false;
  }
  return slot !== 'ammo'; // the last round fired is not an unequip
}

/** A ground item of this kind near the player went away (or shrank) while the count rose. */
function pickedUp(itemId: string, prev: AudioSnapshot, next: AudioSnapshot): boolean {
  for (const id in prev.ground) {
    const g = prev.ground[id];
    if (g.itemId !== itemId) continue;
    if (tilesApart(g.x, g.y, prev.pos.x, prev.pos.y) > PICKUP_RADIUS) continue;
    const now = next.ground[id];
    if (!now || now.qty < g.qty) return true;
  }
  return false;
}

/** A ground item of this kind appeared (or grew) on the player's tile while the count fell. */
function droppedHere(itemId: string, prev: AudioSnapshot, next: AudioSnapshot): boolean {
  for (const id in next.ground) {
    const g = next.ground[id];
    if (g.itemId !== itemId || g.x !== next.pos.x || g.y !== next.pos.y) continue;
    const before = prev.ground[id];
    if (!before || before.qty < g.qty) return true;
  }
  return false;
}
