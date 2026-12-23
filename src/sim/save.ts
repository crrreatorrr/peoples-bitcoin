/**
 * Save format: a versioned, Zod-validated snapshot of the persistent parts of
 * GameState. Transient data (paths, current action, open interfaces, ground
 * items, enemies, NPC positions, the active Sproto) is not saved.
 *
 * A new OPTIONAL field needs no version bump: older code ignores it, and a bump
 * would make worlds still on the older sim refuse the character.
 *
 * To change the format: bump SAVE_VERSION, update the schema to the new
 * version and register a step in MIGRATIONS that upgrades the previous
 * version by one. A step that renames an item must rename it in the pack, the
 * bank, the worn slots and `unknownItems`. A step that takes a quest or a skill
 * out of the game must remove it from the save, or it is kept as unknown.
 *
 * Items this build does not know are never dropped: they wait in
 * `unknownItems` and go back where they were once the id is known. Quests and
 * skills it does not know wait in the state only: the save holds them among the
 * others, by id, so they need no way back.
 */
import { z } from 'zod';
import { ECONOMY, INVENTORY_SIZE, MOVEMENT, SOCIAL, SUMMONING, TELEPORT } from '../config/balance';
import type { Content } from './content';
import { createEconomy } from './economy';
import { fixStyle } from './equipment';
import { buildZoneGrid, isWalkable } from './grid';
import { removeItem } from './inventory';
import {
  createGameState,
  createZoneState,
  emptyEquipment,
  emptyLedger,
  emptySocial,
  maxHp,
  type CombatStyle,
  type GameState,
  type Inventory,
  type InventorySlot,
  type PlayerState,
  type UnknownItem,
} from './state';
import { EQUIP_SLOTS } from './schemas';
import { respawnZoneId, showUnlockedNpcs, takeDeathPile } from './zones';

export const SAVE_VERSION = 7;

/** Said once on entering the game while something waits for a build that knows it (`hasKept`). */
export const KEPT_NOTICE =
  'Some of your items or progress are from another version of the game. They are kept safe, and come back once this version knows them.';

const StackSchema = z.object({ itemId: z.string(), qty: z.number().int().positive() });
/** A place a newer version adds reads as the bank: the item must not cost the whole save. */
const UnknownItemSchema = StackSchema.extend({
  from: z.enum(['pack', 'worn', 'bank']).catch('bank'),
  slot: z.union([z.number().int().nonnegative(), z.string()]).optional().catch(undefined),
});
const STYLES = ['accurate', 'rapid', 'longrange', 'bash', 'block'] as const;

const PocketSchema = z.object({
  remainder: z.number(),
  pending: z.number().nonnegative(),
});
const Remainders = z.object({
  pb_drop: z.number(),
  pb_lobby: z.number(),
  pb_sell: z.number(),
});
const ShopOrderSchema = z.object({
  key: z.string(),
  shopId: z.string(),
  itemId: z.string(),
  packs: z.number().int().positive(),
});
const LedgerSchema = z.object({
  streams: z.object({
    pb_drop: PocketSchema,
    pb_lobby: PocketSchema,
    pb_sell: PocketSchema,
  }),
  offlineRemainder: Remainders,
  batches: z.record(
    z.string(),
    z.object({
      id: z.string(),
      amount: z.number().positive(),
      retryAtInit: z.boolean().optional(),
    }),
  ),
  questEarns: z.array(
    z.object({
      name: z.string(),
      amount: z.number().positive(),
      key: z.string().nullable(),
      status: z.enum(['pending', 'capped', 'acked']),
      cappedSessionId: z.string().nullable().default(null),
      cappedUntil: z.number().optional(),
    }),
  ),
  purchase: ShopOrderSchema.nullable(),
  sale: ShopOrderSchema.extend({ slot: z.number().int().nonnegative() }).nullable(),
  fulfilledKeys: z.array(z.string()),
  exchange: z.object({ id: z.string(), tickets: z.number().positive() }).nullable(),
  appliedReceipts: z.array(z.string()),
  appliedSealIds: z.array(z.string()).default([]),
  relicKey: z.string().nullable(),
  relicTick: z.number().nullable(),
  relicAcked: z.boolean(),
  questReports: z
    .record(z.string(), z.object({ tick: z.number(), acked: z.boolean() }))
    .default({}),
  submittedXp: z.number().nonnegative(),
});

const Filter = z.enum(['on', 'friends', 'off']);
const NameRef = z.object({ id: z.string(), name: z.string() });
const SocialSchema = z.object({
  friends: z.array(NameRef),
  ignores: z.array(NameRef),
  publicFilter: Filter,
  privateFilter: Filter,
  tradeFilter: Filter,
});

const EconomySchema = z.object({
  priceUsd: z.number().positive(),
  history: z.array(z.number().positive()),
  hopium: z.number(),
  recentBossWins: z.number(),
  recentDumps: z.number(),
});

const SaveSchema = z.object({
  version: z.literal(SAVE_VERSION),
  savedAt: z.number(),
  tick: z.number().int().nonnegative(),
  rngState: z.number().int(),
  zoneId: z.string(),
  player: z.object({
    pos: z.object({ x: z.number().int(), y: z.number().int() }),
    running: z.boolean(),
    runEnergy: z.number(),
    hp: z.number(),
    style: z.enum(STYLES),
    inventory: z.array(StackSchema.nullable()),
    equipment: z.record(z.string(), StackSchema.nullable()),
    bank: z.array(StackSchema),
    /** Items no build that saved this knew. Optional, so older v7 saves still load. */
    unknownItems: z.array(UnknownItemSchema).optional(),
    skills: z.record(z.string(), z.number().nonnegative()),
    currencies: z.object({ tickets: z.number() }),
    ledger: LedgerSchema,
    quests: z.record(
      z.string(),
      z.object({ done: z.array(z.string()), complete: z.boolean(), choices: z.array(z.string()) }),
    ),
    unlocks: z.array(z.string()),
    bunker: z.record(z.string(), z.string()),
    collected: z.record(z.string(), z.number()),
    summoningPoints: z.number(),
    autoRetaliate: z.boolean(),
    /** Online only (0.7.0): friends, ignores and chat filters. Optional, so v7 saves still load. */
    social: SocialSchema.optional(),
    /** Online only: set when an offline save was brought online. */
    importedAt: z.number().optional(),
    /**
     * SIM-9: item recharges, drink boosts and a teleport in progress, in ticks of this save's
     * clock. Optional, so older v7 saves still load; nonsense is dropped, never the whole save.
     */
    cooldowns: z.record(z.string(), z.number()).optional().catch(undefined),
    boosts: z
      .record(z.string(), z.object({ amount: z.number(), until: z.number() }))
      .optional()
      .catch(undefined),
    teleport: z
      .object({ at: z.number(), zone: z.string(), x: z.number().int(), y: z.number().int() })
      .nullable()
      .optional()
      .catch(undefined),
  }),
  economy: EconomySchema,
  objects: z.array(z.object({ id: z.string(), depletedUntil: z.number().int().nullable() })),
});

export type SaveData = z.output<typeof SaveSchema>;

type RawSave = Record<string, unknown> & { version: number };
type RawRecord = Record<string, unknown>;

const asRecord = (v: unknown): RawRecord =>
  typeof v === 'object' && v !== null ? (v as RawRecord) : {};

/** Each entry upgrades a save from version N to N + 1. */
const MIGRATIONS: Record<number, (save: RawSave) => RawSave> = {
  // v2 added the bank.
  1: (save) => ({ ...save, version: 2, player: { ...asRecord(save.player), bank: [] } }),
  // v3: skill revamp (Command → Summoning), hitpoints, equipment, quests, bunker.
  2: (save) => {
    const player = asRecord(save.player);
    const skills = { ...asRecord(player.skills) };
    if (typeof skills.command === 'number') skills.summoning = skills.command;
    // Gone for good, not from a newer version: these must not wait as unknown skills.
    for (const id of ['command', 'policy', 'press_dodging', 'painting', 'gunsmithing'])
      delete skills[id];
    return {
      ...save,
      version: 3,
      player: {
        ...player,
        skills,
        // Any number above max HP loads as full HP. Not 0: a saved HP of 0 or less is a death.
        hp: Number.MAX_SAFE_INTEGER,
        style: 'accurate',
        equipment: {},
        quests: {},
        unlocks: [],
        bunker: {},
        collected: {},
        summoningPoints: SUMMONING.pointsMax,
      },
    };
  },
  // v4 added the Auto Retaliate setting.
  3: (save) => ({ ...save, version: 4, player: { ...asRecord(save.player), autoRetaliate: true } }),
  // v5 records quest dialogue choices (neck/hands/feet slots just start empty).
  4: (save) => {
    const player = asRecord(save.player);
    const quests = Object.fromEntries(
      Object.entries(asRecord(player.quests)).map(([id, q]) => [
        id,
        { ...asRecord(q), choices: [] },
      ]),
    );
    return { ...save, version: 5, player: { ...player, quests } };
  },
  // v6: $BITCOIN is the only currency. The BTC wallet goes; BTC Shards become Hash Crystals.
  5: (save) => {
    const player = asRecord(save.player);
    const rename = (s: unknown) => {
      const stack = asRecord(s);
      return stack.itemId === 'item_btc_shard' ? { ...stack, itemId: 'item_hash_crystal' } : s;
    };
    const list = (v: unknown) => (Array.isArray(v) ? v.map((s) => (s ? rename(s) : s)) : v);
    const { bitcoin } = asRecord(player.currencies);
    return {
      ...save,
      version: 6,
      player: {
        ...player,
        inventory: list(player.inventory),
        bank: list(player.bank),
        currencies: { bitcoin: typeof bitcoin === 'number' ? bitcoin : 0 },
      },
    };
  },
  // v7: the bitcoin wallet becomes Tickets, display only. emptyLedger() has no
  // pending earn, so this amount is never passed to earnTickets. A hub session
  // replaces it from getTicketBalance in HubClient.start.
  6: (save) => {
    const player = asRecord(save.player);
    const currencies = asRecord(player.currencies);
    const raw = typeof currencies.bitcoin === 'number' ? currencies.bitcoin : currencies.tickets;
    const tickets =
      typeof raw === 'number' && Number.isFinite(raw) ? Math.max(0, Math.floor(raw)) : 0;
    return {
      ...save,
      version: 7,
      player: { ...player, currencies: { tickets }, ledger: emptyLedger() },
    };
  },
};

/** Whether anything of this player's waits for a build that knows it. */
export function hasKept(p: PlayerState): boolean {
  const progress = { ...p.unknownQuests, ...p.unknownSkills };
  return p.unknownItems.length > 0 || Object.keys(progress).length > 0;
}

export function serialize(state: GameState, now: number): SaveData {
  const p = state.player;
  return {
    version: SAVE_VERSION,
    savedAt: now,
    tick: state.tick,
    rngState: state.rng.s,
    zoneId: state.zone.id,
    player: {
      pos: { ...p.pos },
      running: p.running,
      runEnergy: p.runEnergy,
      // Mid-fall always saves as the death it is, whatever healed the player since (SIM-1).
      hp: p.dyingUntil === null ? p.hp : 0,
      style: p.style,
      inventory: p.inventory.map((s) => (s ? { ...s } : null)),
      equipment: Object.fromEntries(
        EQUIP_SLOTS.map((k) => [k, p.equipment[k] ? { ...p.equipment[k] } : null]),
      ),
      bank: p.bank.map((s) => ({ ...s })),
      unknownItems: p.unknownItems.map((s) => ({ ...s })),
      skills: { ...p.unknownSkills, ...p.skills },
      currencies: { tickets: p.currencies.tickets },
      ledger: {
        streams: {
          pb_drop: { ...p.ledger.streams.pb_drop },
          pb_lobby: { ...p.ledger.streams.pb_lobby },
          pb_sell: { ...p.ledger.streams.pb_sell },
        },
        offlineRemainder: { ...p.ledger.offlineRemainder },
        batches: { ...p.ledger.batches },
        questEarns: p.ledger.questEarns.map((row) => ({
          ...row,
          cappedSessionId: row.cappedSessionId,
        })),
        purchase: p.ledger.purchase ? { ...p.ledger.purchase } : null,
        sale: p.ledger.sale ? { ...p.ledger.sale } : null,
        fulfilledKeys: [...p.ledger.fulfilledKeys],
        exchange: p.ledger.exchange ? { ...p.ledger.exchange } : null,
        appliedReceipts: [...p.ledger.appliedReceipts],
        appliedSealIds: [...p.ledger.appliedSealIds],
        relicKey: p.ledger.relicKey,
        relicTick: p.ledger.relicTick,
        relicAcked: p.ledger.relicAcked,
        questReports: Object.fromEntries(
          Object.entries(p.ledger.questReports).map(([id, r]) => [id, { ...r }]),
        ),
        submittedXp: p.ledger.submittedXp,
      },
      quests: Object.fromEntries(
        Object.entries({ ...p.unknownQuests, ...p.quests }).map(([id, q]) => [
          id,
          { done: [...q.done], complete: q.complete, choices: [...q.choices] },
        ]),
      ),
      unlocks: [...p.unlocks],
      bunker: { ...p.bunker },
      collected: { ...p.collected },
      summoningPoints: p.summoning.points,
      autoRetaliate: p.autoRetaliate,
      social: {
        ...p.social,
        friends: p.social.friends.map((f) => ({ ...f })),
        ignores: p.social.ignores.map((f) => ({ ...f })),
      },
      cooldowns: { ...p.cooldowns },
      boosts: Object.fromEntries(Object.entries(p.boosts).map(([id, b]) => [id, { ...b }])),
      teleport: p.teleport ? { ...p.teleport } : null,
    },
    economy: { ...state.economy, history: [...state.economy.history] },
    objects: state.zone.objects.map((o) => ({ id: o.id, depletedUntil: o.depletedUntil })),
  };
}

/** Upgrades any older save to SAVE_VERSION. Returns null if it can't. */
export function migrate(raw: unknown): unknown {
  if (typeof raw !== 'object' || raw === null) return null;
  let save = raw as RawSave;
  if (typeof save.version !== 'number') return null;
  while (save.version < SAVE_VERSION) {
    const step = MIGRATIONS[save.version];
    if (!step) return null;
    save = step(save);
  }
  return save.version === SAVE_VERSION ? save : null;
}

/**
 * Fixes the bad fields that hold nothing of the player's, so one of them can't cost the whole
 * character (SIM-8): an empty stack, XP below zero, a missing or broken market. Anything else
 * wrong still makes the save unreadable, and an unreadable save is kept, not guessed at.
 */
function repair(migrated: unknown): unknown {
  if (migrated === null) return null;
  const save = asRecord(migrated);
  const player = asRecord(save.player);
  const isEmpty = (s: unknown) => asRecord(s).qty === 0;
  const skills = Object.entries(asRecord(player.skills));
  return {
    ...save,
    economy: EconomySchema.safeParse(save.economy).success ? save.economy : createEconomy(),
    player: {
      ...player,
      inventory: Array.isArray(player.inventory)
        ? player.inventory.map((s: unknown) => (isEmpty(s) ? null : s))
        : player.inventory,
      bank: Array.isArray(player.bank)
        ? player.bank.filter((s: unknown) => !isEmpty(s))
        : player.bank,
      unknownItems: Array.isArray(player.unknownItems)
        ? player.unknownItems.filter((s: unknown) => !isEmpty(s))
        : player.unknownItems,
      equipment: Object.fromEntries(
        Object.entries(asRecord(player.equipment)).map(([k, s]) => [k, isEmpty(s) ? null : s]),
      ),
      skills: Object.fromEntries(skills.filter(([, xp]) => !(typeof xp === 'number' && xp < 0))),
    },
  };
}

/**
 * Rebuilds a GameState from saved data. Returns null for unreadable saves.
 * Unknown items, quests and skills are kept aside; new skills start at their
 * start level; a position that is no longer walkable falls back to the zone spawn.
 */
export function deserialize(raw: unknown, content: Content): GameState | null {
  const parsed = SaveSchema.safeParse(repair(migrate(raw)));
  if (!parsed.success) return null;
  const save = parsed.data;
  if (!content.zones.has(save.zoneId)) return null;
  // HP 0 or less: the save was taken during the death fall (an autosave, a closed page, a world
  // that kicked or shut down). Load the outcome of that death, not a free escape (PB-003).
  const died = save.player.hp <= 0;
  const zoneId = died ? respawnZoneId(save.player.bunker, content) : save.zoneId;
  const zone = content.zones.get(zoneId)!;

  const state = createGameState(content, zoneId, save.rngState);
  state.tick = save.tick;
  state.zone = createZoneState(zone, content);

  const p = state.player;
  const known = (s: InventorySlot | null | undefined) =>
    s && content.items.has(s.itemId) ? { ...s } : null;
  if (died) p.pos = { ...zone.spawn };
  else if (isWalkable(buildZoneGrid(zone, content), save.player.pos.x, save.player.pos.y)) {
    p.pos = { ...save.player.pos };
  }
  p.stepsThisTick = [{ ...p.pos }];
  p.running = save.player.running;
  p.runEnergy = clamp(save.player.runEnergy, 0, MOVEMENT.runEnergyMax);
  p.inventory = restoreInventory(save.player.inventory, content);
  p.equipment = emptyEquipment();
  for (const slot of EQUIP_SLOTS) p.equipment[slot] = known(save.player.equipment[slot]);
  p.bank = mergeStacks(save.player.bank.filter((s) => content.items.has(s.itemId)));
  for (const [skillId, xp] of Object.entries(save.player.skills)) {
    (content.skills.has(skillId) ? p.skills : p.unknownSkills)[skillId] = xp;
  }
  p.hp = save.player.hp > 0 ? Math.min(save.player.hp, maxHp(p)) : maxHp(p);
  p.style = save.player.style as CombatStyle;
  p.currencies = { tickets: save.player.currencies.tickets, bitcoin: 0 };
  const savedLedger = save.player.ledger;
  p.ledger = {
    streams: {
      pb_drop: { ...savedLedger.streams.pb_drop },
      pb_lobby: { ...savedLedger.streams.pb_lobby },
      pb_sell: { ...savedLedger.streams.pb_sell },
    },
    offlineRemainder: { ...savedLedger.offlineRemainder },
    batches: { ...savedLedger.batches },
    questEarns: savedLedger.questEarns.map((row) => ({
      ...row,
      cappedSessionId: row.cappedSessionId ?? null,
    })),
    purchase: savedLedger.purchase ? { ...savedLedger.purchase } : null,
    sale: savedLedger.sale ? { ...savedLedger.sale } : null,
    fulfilledKeys: [...savedLedger.fulfilledKeys],
    exchange: savedLedger.exchange ? { ...savedLedger.exchange } : null,
    appliedReceipts: [...savedLedger.appliedReceipts],
    appliedSealIds: [...savedLedger.appliedSealIds],
    relicKey: savedLedger.relicKey,
    relicTick: savedLedger.relicTick,
    relicAcked: savedLedger.relicAcked,
    questReports: Object.fromEntries(
      Object.entries(savedLedger.questReports).map(([id, r]) => [id, { ...r }]),
    ),
    submittedXp: savedLedger.submittedXp,
  };
  for (const [id, q] of Object.entries(save.player.quests)) {
    const quests = content.quests.has(id) ? p.quests : p.unknownQuests;
    quests[id] = { done: [...q.done], complete: q.complete, choices: [...q.choices] };
  }
  p.unlocks = [...save.player.unlocks];
  p.bunker = { ...save.player.bunker };
  p.collected = { ...save.player.collected };
  p.summoning.points = clamp(save.player.summoningPoints, 0, SUMMONING.pointsMax);
  if (died) {
    // The pile would lie where you fell, but zones are not saved: it is lost, as on a reload.
    takeDeathPile(p, content);
    p.runEnergy = MOVEMENT.runEnergyMax;
  }
  // After the death pile: what was out of reach when you fell is not part of it.
  returnItems(p, [...(save.player.unknownItems ?? []), ...misfits(save, content)], content);
  if (p.equipment.weapon?.itemId !== save.player.equipment.weapon?.itemId) fixStyle(p, content);
  const waiting = new Set(p.unknownItems.map((s) => s.itemId));
  for (const [itemId, ready] of Object.entries(save.player.cooldowns ?? {})) {
    if (content.items.has(itemId) || waiting.has(itemId)) p.cooldowns[itemId] = ready;
  }
  for (const [skillId, boost] of Object.entries(save.player.boosts ?? {})) {
    if (content.skills.has(skillId)) p.boosts[skillId] = { ...boost };
  }
  // A torn ticket is already gone from the pack, so its trip goes on where it was (SIM-9). The
  // player can't act until it lands, so never wait longer than a teleport takes.
  const trip = save.player.teleport;
  if (trip && !died && content.zones.has(trip.zone)) {
    p.teleport = { ...trip, at: Math.min(trip.at, save.tick + TELEPORT.delayTicks) };
  }
  p.autoRetaliate = save.player.autoRetaliate;
  const social = save.player.social;
  p.social = social
    ? {
        ...social,
        friends: social.friends.slice(0, SOCIAL.maxFriends).map((f) => ({ ...f })),
        ignores: social.ignores.slice(0, SOCIAL.maxIgnores).map((f) => ({ ...f })),
      }
    : emptySocial();

  state.economy = {
    ...save.economy,
    hopium: clamp(save.economy.hopium, 0, 100),
    history: save.economy.history.slice(-ECONOMY.historyLength),
  };
  if (state.economy.history.length === 0) state.economy.history = [state.economy.priceUsd];

  // Object ids are per zone: a death that moved you leaves the saved zone's timers behind.
  const savedObjects = new Map(died ? [] : save.objects.map((o) => [o.id, o.depletedUntil]));
  for (const obj of state.zone.objects) obj.depletedUntil = savedObjects.get(obj.id) ?? null;
  showUnlockedNpcs(state, content);

  return state;
}

function restoreInventory(saved: (InventorySlot | null)[], content: Content): Inventory {
  const first = new Map<string, InventorySlot>();
  return Array.from({ length: INVENTORY_SIZE }, (_, i) => {
    const slot = saved[i];
    const def = slot && content.items.get(slot.itemId);
    if (!slot || !def) return null;
    const stack = def.stackable ? first.get(slot.itemId) : undefined;
    if (stack) {
      stack.qty += slot.qty;
      return null;
    }
    const kept = { ...slot };
    first.set(slot.itemId, kept);
    return kept;
  });
}

/** What the pack, worn slots and bank above could not take: unknown items, or unknown slots. */
function misfits(save: SaveData, content: Content): UnknownItem[] {
  const { inventory, equipment, bank } = save.player;
  const fits = (s: InventorySlot, slotExists: boolean) => slotExists && content.items.has(s.itemId);
  const worn: readonly string[] = EQUIP_SLOTS;
  return [
    ...inventory.flatMap((s, slot) =>
      s && !fits(s, slot < INVENTORY_SIZE) ? [{ ...s, from: 'pack' as const, slot }] : [],
    ),
    ...Object.entries(equipment).flatMap(([slot, s]) =>
      s && !fits(s, worn.includes(slot)) ? [{ ...s, from: 'worn' as const, slot }] : [],
    ),
    ...bank.flatMap((s) => (fits(s, true) ? [] : [{ ...s, from: 'bank' as const }])),
  ];
}

/** Puts each item this build knows back in the player's hands; the rest go on waiting. */
function returnItems(p: PlayerState, items: UnknownItem[], content: Content): void {
  p.unknownItems = items.filter((s) => !content.items.has(s.itemId));
  const known = items.filter((s) => content.items.has(s.itemId));
  // Pack items first: a worn one that no longer fits must not take their slots.
  for (const from of ['pack', 'worn', 'bank'] as const)
    for (const item of known) if (item.from === from) putBack(p, item, content);
}

/**
 * Removes the units a settled sale paid for: from the pack, where the sale held them, or from
 * where they went if the item was unknown meanwhile (still waiting, or the bank: `putBack`).
 */
export function takeSold(p: PlayerState, itemId: string, qty: number): void {
  let left = qty - removeItem(p.inventory, itemId, qty);
  const take = (from: InventorySlot[]) => {
    for (const s of from) {
      if (s.itemId !== itemId) continue;
      const n = Math.min(s.qty, left);
      s.qty -= n;
      left -= n;
    }
  };
  const waiting = (from: UnknownItem['from']) => p.unknownItems.filter((s) => s.from === from);
  take(waiting('pack'));
  take(p.bank);
  take(waiting('bank')); // `putBack` sent it there, and then the item was unknown again
  p.unknownItems = p.unknownItems.filter((s) => s.qty > 0);
  p.bank = p.bank.filter((s) => s.qty > 0);
}

/** Where it was; else the pack; else the bank, even a full one, so it is never stuck or lost. */
function putBack(p: PlayerState, item: UnknownItem, content: Content): void {
  const { itemId, qty, from, slot } = item;
  const def = content.items.get(itemId)!;
  const worn = from === 'worn' ? EQUIP_SLOTS.find((s) => s === slot) : undefined;
  if (worn && def.equip?.slot === worn && !p.equipment[worn]) {
    p.equipment[worn] = { itemId, qty };
    return;
  }
  const stack = def.stackable ? p.inventory.find((s) => s?.itemId === itemId) : undefined;
  if (from !== 'bank' && stack) {
    stack.qty += qty;
    return;
  }
  const own = typeof slot === 'number' && p.inventory[slot] === null;
  const free = own ? (slot as number) : p.inventory.indexOf(null);
  if (from !== 'bank' && free >= 0) p.inventory[free] = { itemId, qty };
  else p.bank = mergeStacks([...p.bank, { itemId, qty }]);
}

/** One bank stack per item: renaming an item in a migration can leave two (SIM-15). */
function mergeStacks(saved: InventorySlot[]): InventorySlot[] {
  const out: InventorySlot[] = [];
  for (const s of saved) {
    const stack = out.find((o) => o.itemId === s.itemId);
    if (stack) stack.qty += s.qty;
    else out.push({ ...s });
  }
  return out;
}

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

/**
 * One online character: the player, the zone they were in, and the tick and time of the save
 * (`savedTick` is on the clock of the world that saved it; `savedAt` is null if unknown).
 * Null if unreadable.
 */
export function deserializePlayer(
  raw: unknown,
  content: Content,
): { player: PlayerState; zoneId: string; savedTick: number; savedAt: number | null } | null {
  const state = deserialize(raw, content);
  if (!state) return null;
  const savedAt = (raw as { savedAt?: unknown }).savedAt;
  return {
    player: state.player,
    zoneId: state.zone.id,
    savedTick: state.tick,
    savedAt: typeof savedAt === 'number' && Number.isFinite(savedAt) ? savedAt : null,
  };
}
