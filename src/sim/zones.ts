/**
 * Moving between zones (portals), boss gates, and death/respawn.
 */
import { DEATH, MOVEMENT, START_ZONE_ID } from '../config/balance';
import { BUNKER_ZONE_ID, hasRespawnBed } from './bunker';
import { isWalkable } from './grid';
import { spawnGroundItem } from './ground';
import { progressQuests } from './quests';
import { saleHeldUnits } from './saleHold';
import {
  createZoneState,
  gridOf,
  hasUnlock,
  maxHp,
  npcInstance,
  PLAYER_ID,
  zoneKeyFor,
  type GameState,
  type ObjectInstance,
  type SimContext,
  type SimEvent,
  type Tile,
} from './state';
import type { Content } from './content';
import { besidePlayer } from './sprotos';

/** The zone-file placement an object instance came from. */
export function placementOf(state: GameState, ctx: SimContext, obj: ObjectInstance) {
  return ctx.content.zones.get(state.zone.id)?.objects[Number(obj.id.slice(1))];
}

export function changeZone(
  state: GameState,
  ctx: SimContext,
  zoneId: string,
  at: Tile,
  events: SimEvent[],
): void {
  const player = state.player;
  if (zoneId !== state.zone.id) {
    const def = ctx.content.zones.get(zoneId);
    if (!def) return;
    // Enemies left behind forget you.
    forgetPlayer(state);
    const world = state.world;
    const key = zoneKeyFor(zoneId, state.pid);
    world.zones[key] ??= createZoneState(def, ctx.content);
    world.playerZone[state.pid] = key;
    events.push({ type: 'zoneChanged', zoneId });
  }
  player.pos = { x: at.x, y: at.y };
  player.stepsThisTick = [{ x: at.x, y: at.y }];
  player.path = [];
  player.action = null;
  player.interface = null;
  player.dialogue = null;
  if (player.sproto) {
    const spot = besidePlayer(state, ctx);
    Object.assign(player.sproto, spot, { from: { ...spot }, target: null });
  }
  showUnlockedNpcs(state, ctx.content);
  progressQuests(state, ctx, { type: 'enterZone', zone: zoneId }, events);
}

/** Enemies in the player's zone that were fighting the player or their Sproto drop the fight. */
export function forgetPlayer(state: GameState): void {
  for (const e of state.zone.enemies) {
    if (e.target === state.selfId || e.target === state.sprotoId) e.target = null;
  }
}

/** Adds the zone's NPCs whose `requires` the player now has; they turn up the next time you arrive. */
export function showUnlockedNpcs(state: GameState, content: Content): void {
  const def = content.zones.get(state.zone.id);
  if (!def) return;
  def.npcs.forEach((n, i) => {
    if (!n.requires || !hasUnlock(state.player, n.requires)) return;
    if (state.zone.npcs.some((npc) => npc.id === `n${i}`)) return;
    state.zone.npcs.push(npcInstance(def, i));
  });
}

function locked(state: GameState, requires: string | undefined): boolean {
  return requires !== undefined && !hasUnlock(state.player, requires);
}

export function usePortal(
  state: GameState,
  ctx: SimContext,
  obj: ObjectInstance,
  events: SimEvent[],
): void {
  const placement = placementOf(state, ctx, obj);
  if (!placement?.to) return;
  if (locked(state, placement.requires)) {
    events.push({
      type: 'message',
      kind: 'game',
      text: placement.lockedMessage ?? "It won't open.",
    });
    return;
  }
  changeZone(state, ctx, placement.to.zone, placement.to, events);
}

/** Gates sit in a wall; passing puts you on the opposite side. */
export function passGate(
  state: GameState,
  ctx: SimContext,
  obj: ObjectInstance,
  events: SimEvent[],
): void {
  const placement = placementOf(state, ctx, obj);
  if (locked(state, placement?.requires)) {
    events.push({
      type: 'message',
      kind: 'game',
      text: placement?.lockedMessage ?? "It won't budge.",
    });
    return;
  }
  const player = state.player;
  const dest = { x: 2 * obj.x - player.pos.x, y: 2 * obj.y - player.pos.y };
  if (!isWalkable(gridOf(state, ctx), dest.x, dest.y)) return;
  player.stepsThisTick = [{ ...player.pos }, { x: obj.x, y: obj.y }, dest];
  player.pos = dest;
  player.path = [];
  player.action = null;
  events.push({ type: 'message', kind: 'game', text: 'You squeeze through the barricade.' });
}

/** At 0 HP the player falls; enemies lose interest while the death plays out (OSRS). */
export function startDying(state: GameState, events: SimEvent[]): void {
  const player = state.player;
  player.dyingUntil = state.tick + DEATH.respawnDelayTicks;
  // A teleport still charging is lost with you: landing it mid-fall dropped the pile at the
  // destination instead of where you fell.
  player.teleport = null;
  player.path = [];
  player.action = null;
  player.interface = null;
  player.dialogue = null;
  forgetPlayer(state);
  events.push({ type: 'death', entityId: state.selfId });
  events.push({ type: 'message', kind: 'warning', text: 'Oh dear, you are dead!' });
}

/** After the fall: drop the inventory where you fell, then wake up in the bunker bed or the Treasury. */
export function handleDeath(state: GameState, ctx: SimContext, events: SimEvent[]): void {
  const player = state.player;
  player.dyingUntil = null;
  events.push({
    type: 'message',
    kind: 'warning',
    text: 'The Secret Service drags you back to safety.',
  });
  if (DEATH.dropInventory) {
    const until = state.tick + DEATH.pileDespawnTicks;
    // Units a pending hub sale is waiting for stay with you too, or the pile would sell twice.
    const sale = player.ledger.sale;
    let held = sale ? saleHeldUnits(player, ctx.content, sale.itemId) : 0;
    player.inventory.forEach((s, i) => {
      if (!s) return;
      const def = ctx.content.items.get(s.itemId);
      if (def?.value === 0) return; // untradeables (quest items) stay with you, as in OSRS
      const keep = s.itemId === sale?.itemId ? Math.min(s.qty, held) : 0;
      held -= keep;
      if (keep === s.qty) return;
      const stackable = def?.stackable ?? false;
      // Online, a death pile is only ever yours.
      const owner = state.pid === PLAYER_ID ? undefined : { owner: state.pid };
      spawnGroundItem(
        state.zone,
        s.itemId,
        s.qty - keep,
        player.pos.x,
        player.pos.y,
        until,
        stackable,
        owner,
      );
      if (keep > 0) s.qty = keep;
      else player.inventory[i] = null;
    });
    // Offline, zones are not saved: the pile does not survive leaving or reloading the page.
    const offline = state.pid === PLAYER_ID;
    events.push({
      type: 'message',
      kind: 'warning',
      text: offline
        ? 'Your inventory was left where you fell. Hurry back for it: it is lost if you leave or reload the page.'
        : 'Your inventory was left where you fell. Hurry back for it!',
    });
  }
  forgetPlayer(state);
  player.sproto = null;
  player.hp = maxHp(player);
  player.runEnergy = MOVEMENT.runEnergyMax;
  const home = hasRespawnBed(state, ctx) ? BUNKER_ZONE_ID : START_ZONE_ID;
  const spawn = ctx.content.zones.get(home)!.spawn;
  changeZone(state, ctx, home, spawn, events);
}
