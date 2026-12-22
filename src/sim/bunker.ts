/**
 * Construction: the player's bunker (unlocked by the Bunker Down quest).
 * Hotspots accept builds that need a Construction level, a toolkit tier and
 * materials. Every build is useful: storage, a home terminal, a med bay, a
 * respawn bed, a summoning circle, and production stations that fill up over
 * time (server farms, an ammo crate).
 */
import { SUMMONING, TERMINAL_SHOP_ID, TICK_MS } from '../config/balance';
import type { Content } from './content';
import { giveItem, giveOrBank } from './ground';
import { bestTool, canAdd, countItem, freeSlotCount, removeItem } from './inventory';
import { progressQuests } from './quests';
import { SALE_HOLD_MESSAGE, spareUnits } from './saleHold';
import type { BuildOption, ObjectDef } from './schemas';
import {
  maxHp,
  type GameState,
  type ObjectInstance,
  type PlayerState,
  type SimContext,
  type SimEvent,
} from './state';
import { grantXp, levelForXp } from './xp';

export const BUNKER_ZONE_ID = 'zone_bunker';

const ACTION_FOR: Record<BuildOption['provides'], string> = {
  bank: 'Open',
  terminal: 'Use',
  heal: 'Rest',
  respawn: 'Sleep',
  recharge: 'Recharge',
  produce: 'Collect',
};

export function hotspotKey(zoneId: string, obj: ObjectInstance): string {
  return `${zoneId}:${obj.id}`;
}

export function builtOption(
  state: GameState,
  def: ObjectDef,
  obj: ObjectInstance,
): BuildOption | null {
  const built = state.player.bunker[hotspotKey(state.zone.id, obj)];
  return def.builds.find((b) => b.id === built) ?? null;
}

export function hotspotActions(state: GameState, def: ObjectDef, obj: ObjectInstance): string[] {
  const built = builtOption(state, def, obj);
  return built ? [ACTION_FOR[built.provides], 'Build'] : ['Build'];
}

/** Why a build can't happen right now, or null if it can. */
export function buildProblem(
  state: GameState,
  ctx: SimContext,
  option: BuildOption,
): string | null {
  const player = state.player;
  const level = levelForXp(player.skills.construction ?? 0);
  if (level < option.levelReq) return `Needs Construction level ${option.levelReq}.`;
  const tool = bestTool(player.inventory, ctx.content, 'construction', level);
  if (!tool || tool.tool!.tier < option.toolTier) return `Needs a tier ${option.toolTier} toolkit.`;
  for (const m of option.materials) {
    if (countItem(player.inventory, m.item) < m.qty) {
      return `Needs ${m.qty} × ${ctx.content.items.get(m.item)?.name ?? m.item}.`;
    }
  }
  // Materials a pending hub sale is waiting for can't be built with.
  if (option.materials.some((m) => spareUnits(player, ctx.content, m.item) < m.qty)) {
    return SALE_HOLD_MESSAGE;
  }
  return null;
}

/**
 * What a production station holds, and how many ticks have counted toward its next batch.
 * A full station has stopped counting.
 */
function production(
  state: GameState,
  key: string,
  p: NonNullable<BuildOption['produce']>,
): { qty: number; progress: number } {
  const collected = state.player.collected;
  // A collect tick ahead of now came from another clock (online, a world's tick restarts at 0
  // on every boot, and offline saves brought online carry their own): start counting again.
  if ((collected[key] ?? state.tick) > state.tick) collected[key] = state.tick;
  const since = state.tick - (collected[key] ?? state.tick);
  const batches = Math.min(Math.floor(since / p.everyTicks), Math.ceil(p.cap / p.qty));
  return { qty: Math.min(p.cap, batches * p.qty), progress: since % p.everyTicks };
}

export function build(
  state: GameState,
  ctx: SimContext,
  obj: ObjectInstance,
  buildId: string,
  events: SimEvent[],
): void {
  const def = ctx.content.objects.get(obj.defId);
  const option = def?.builds.find((b) => b.id === buildId);
  if (!def || !option) return;
  const problem = buildProblem(state, ctx, option);
  if (problem) {
    events.push({ type: 'message', kind: 'game', text: problem });
    return;
  }
  for (const m of option.materials) removeItem(state.player.inventory, m.item, m.qty);
  const key = hotspotKey(state.zone.id, obj);
  // Whatever the old station had made comes with you: rebuilding used to throw it away (SIM-13).
  const old = builtOption(state, def, obj)?.produce;
  const stock = old ? production(state, key, old).qty : 0;
  if (old && stock > 0) {
    giveOrBank(state, ctx, old.item, stock, events);
    const name = ctx.content.items.get(old.item)?.name ?? old.item;
    events.push({ type: 'message', kind: 'game', text: `You collect ${stock} × ${name}.` });
  }
  state.player.bunker[key] = option.id;
  state.player.collected[key] = state.tick;
  events.push({ type: 'message', kind: 'game', text: `You build the ${option.name}.` });
  grantXp(
    state.player,
    'construction',
    ctx.content.skills.get('construction')?.name ?? 'Construction',
    option.xp,
    events,
  );
  progressQuests(state, ctx, { type: 'build' }, events);
}

/** Uses a built station: opens the bank or terminal, heals, recharges, or collects production. */
export function useStation(
  state: GameState,
  ctx: SimContext,
  obj: ObjectInstance,
  option: BuildOption,
  events: SimEvent[],
): void {
  const player = state.player;
  const say = (text: string) => events.push({ type: 'message', kind: 'game', text });
  switch (option.provides) {
    case 'bank':
      player.interface = { kind: 'bank' };
      break;
    case 'terminal':
      player.interface = { kind: 'terminal', shopId: TERMINAL_SHOP_ID };
      break;
    case 'heal':
      player.hp = maxHp(player);
      say('You rest in the med bay. Fully healed.');
      break;
    case 'respawn':
      say('You test the bed. If you fall in battle, you will wake up here.');
      break;
    case 'recharge':
      player.summoning.points = SUMMONING.pointsMax;
      say('The circle hums. Your Summoning points are full.');
      break;
    case 'produce': {
      const p = option.produce!;
      const key = hotspotKey(state.zone.id, obj);
      const { qty, progress } = production(state, key, p);
      if (qty === 0) {
        say(`Nothing to collect yet. Check back in ${p.everyTicks - progress} ticks.`);
        return;
      }
      // Only what fits comes out; the rest stays in the station (SIM-2). Unstackable products
      // come one per batch, so whole batches stay behind.
      const item = ctx.content.items.get(p.item);
      const taken = item?.stackable
        ? canAdd(player.inventory, item)
          ? qty
          : 0
        : Math.min(qty, freeSlotCount(player.inventory));
      if (taken === 0) {
        say("You don't have enough inventory space to hold that.");
        return;
      }
      const left = qty - taken;
      player.collected[key] = state.tick - Math.ceil(left / p.qty) * p.everyTicks;
      giveItem(state, ctx, p.item, taken, events);
      say(
        `You collect ${taken} × ${item?.name ?? p.item}.${left > 0 ? ` ${left} more won't fit.` : ''}`,
      );
      break;
    }
  }
}

/** True if a respawn bed is built anywhere in the bunker (`bunker` is PlayerState.bunker). */
export function hasRespawnBed(bunker: Record<string, string>, content: Content): boolean {
  const zone = content.zones.get(BUNKER_ZONE_ID);
  if (!zone) return false;
  return zone.objects.some((o, i) => {
    const built = bunker[`${BUNKER_ZONE_ID}:o${i}`];
    return content.objects
      .get(o.objectId)
      ?.builds.some((b) => b.id === built && b.provides === 'respawn');
  });
}

/**
 * Re-bases production timers (`collected`, ticks of the clock that saved them) on another clock.
 * Online, every world counts its own ticks, so a character moving to a world with a later tick
 * would find all of the gap elapsed (PB-005). Keeps the ticks that had passed at save time, plus
 * the wall time since the save (`savedAtMs`), never less than zero.
 *
 * The other saved ticks move the same way: item recharges count the time away too, while drink
 * boosts and a teleport in progress go on with what they had left (SIM-9).
 */
export function rebaseProduction(
  player: PlayerState,
  savedTick: number,
  savedAtMs: number,
  nowTick: number,
  nowMs: number,
): void {
  const away = Math.max(0, Math.floor((nowMs - savedAtMs) / TICK_MS));
  for (const [key, at] of Object.entries(player.collected)) {
    player.collected[key] = nowTick - (Math.max(0, savedTick - at) + away);
  }
  for (const [itemId, ready] of Object.entries(player.cooldowns)) {
    player.cooldowns[itemId] = nowTick + Math.max(0, ready - savedTick - away);
  }
  for (const boost of Object.values(player.boosts)) boost.until += nowTick - savedTick;
  if (player.teleport) player.teleport.at += nowTick - savedTick;
}
