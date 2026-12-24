/**
 * The player's shared hub items, for the Hub items window (src/ui/hubItems.ts). To look at only:
 * nothing is worn in this game, so nothing here reaches the simulation, an intent or a save. The
 * list is asked for when the window opens and kept in memory, for the account it belongs to.
 *
 * A read that failed is never an empty list: the last good copy stays, and the window says so. An
 * empty catalog is a failed read (the SDK's answer without a session), and so is an account that
 * owns nothing: every account has the hub's starter items.
 *
 * Needs hub SDK 0.17.0. The vendored 0.16.1 has no `getInventory`: `HubItems.from` is then null,
 * and no menu offers the window.
 */
import { GAME_TITLE } from '../config/branding';
import { errorCode, HUB_GAME_ID } from './bridge';
import type { HubSdkNext } from './sdkNext';

/** One row of the hub's catalog, as far as the window reads it. It holds the 18+ rows too. */
export interface ItemDef {
  id: string;
  name: string;
  type: string;
  sourceGame: string | null;
  howTo: string;
  /** Place (a game id, or `hub` for the plaza) to what the item does there. */
  uses: Readonly<Partial<Record<string, { text: string }>>>;
  /** 18+: shown only when the account has said yes. */
  mature: boolean;
  status: string;
  sort: number;
}

export interface HubInventory {
  defs: ReadonlyMap<string, ItemDef>;
  /** The places' names as players read them. This game is not in it (it is 18+). */
  targetNames: Readonly<Record<string, string>>;
  matureOk: boolean;
  items: readonly { id: string }[];
  /** Slot to item id. Only the title counts here: it is worn with the player's name everywhere. */
  shown: Readonly<Record<string, string>>;
}

type ItemsSdk = HubSdkNext & { getInventory(): Promise<HubInventory> };

/** Why a read gave no list. `over`: it did, but the session has ended and the player should know. */
export type ReadProblem = 'signed_out' | 'ended' | 'over' | 'unsupported' | 'busy' | 'failed';

const PROBLEMS: Readonly<Record<string, ReadProblem>> = {
  session_closed: 'ended',
  unauthorized: 'ended',
  no_session: 'ended',
  unsupported: 'unsupported',
  rate_limited: 'busy',
};

export class HubItems {
  private copy: { owner: string; inventory: HubInventory } | null = null;

  private constructor(private readonly sdk: ItemsSdk) {}

  /** Null when this SDK knows nothing of shared items. */
  static from(sdk: HubSdkNext): HubItems | null {
    const has = typeof (sdk as Partial<ItemsSdk>).getInventory === 'function';
    return has ? new HubItems(sdk as ItemsSdk) : null;
  }

  /** The last list that did load, if it is this account's. */
  get last(): HubInventory | null {
    return this.copy && this.copy.owner === this.owner() ? this.copy.inventory : null;
  }

  /** Asks the hub. Null or `over`: `last` is new. Otherwise it is what it was. Never rejects. */
  async read(): Promise<ReadProblem | null> {
    const owner = this.owner();
    if (!owner) return 'signed_out';
    let problem: ReadProblem | null = 'failed';
    try {
      const inventory = await this.sdk.getInventory();
      const loaded = inventory?.defs?.size > 0 && inventory.items?.length > 0;
      // An answer for a player who has left since is nobody's list.
      if (loaded && this.owner() === owner) {
        this.copy = { owner, inventory };
        problem = null;
      }
    } catch (err) {
      problem = PROBLEMS[errorCode(err)] ?? 'failed';
    }
    if (!this.owner()) return 'signed_out';
    // An ended session can still read, as it can still save.
    if (this.sdk.sessionState?.().status !== 'ended') return problem;
    return problem ? 'ended' : 'over';
  }

  private owner(): string | null {
    return this.sdk.getSession?.()?.playerId || null;
  }
}

/** Where a row stands: usable in this game, earned in this game, or neither. */
export type ItemGroup = 'here' | 'earned' | 'other';

export interface ItemRow {
  id: string;
  name: string;
  group: ItemGroup;
  owned: boolean;
  /** The title worn with the player's name. */
  worn: boolean;
  /** No longer given: only its owners see it. */
  retired: boolean;
  /** Where it works, in one line. */
  where: string;
  /** What it does at each place, and how to get it. */
  details: string[];
}

const PLAZA = 'hub';
export const SUMMON_HERE = 'Works here: summon it from the Summoning tab, in online worlds only.';
export const SUMMON_LATER = 'Does nothing in this game yet.';
export const TITLE_WHERE = 'Titles are chosen in the plaza.';
export const RELIC_WHERE = 'A Relic. It unlocks other items.';
export const OWN_GAME_WHERE = 'Chosen in the game it is for.';

/**
 * The looks that came with the Relics before there were shared items: each game still keeps the
 * choice itself, so the catalog lists no use for them. Their ids start with the game they are for.
 */
const OLDER_LOOKS: readonly [prefix: string, game: string][] = [
  ['duel_', 'sproto'],
  ['hpos_', 'hpos10i'],
  ['nobu_', 'nobu'],
];
const SUMMON_PREFIX = 'pb_summon_';

/**
 * The window's rows, in the hub's order: what works here and what is earned here, whether or not
 * the player has it, then everything else the player owns. `summons` is this game's own list of hub
 * items that unlock a Sproto; the catalog does not have that use.
 *
 * Left out: 18+ items unless the account said yes (the window then says so: `leavesOutMature`),
 * items that are not out yet, those no longer given unless the player owns them, and ids the
 * catalog does not have (an id is never shown as a name).
 */
export function itemRows(inventory: HubInventory, summons: ReadonlySet<string>): ItemRow[] {
  const owned = new Set(inventory.items.map((item) => item.id));
  const rows: ItemRow[] = [];
  for (const def of [...inventory.defs.values()].sort((a, b) => a.sort - b.sort)) {
    const mine = owned.has(def.id);
    const retired = def.status === 'retired';
    if (def.status !== 'live' && !(retired && mine)) continue;
    if (def.mature && inventory.matureOk !== true) continue;
    const group = groupOf(def, summons);
    // What only comes with something else, and has no use to name, is no goal of its own.
    const goal = def.type === 'relic' || Object.keys(def.uses).length > 0;
    if (!mine && (group === 'other' || (group === 'earned' && !goal))) continue;
    rows.push({
      id: def.id,
      name: def.name,
      group,
      owned: mine,
      worn: mine && inventory.shown?.title === def.id,
      retired,
      where: whereOf(def, inventory.targetNames, summons),
      details: [...usesOf(def, inventory.targetNames), def.howTo].filter(Boolean),
    });
  }
  return rows;
}

/** Whether the window would have more rows for an account that said yes to 18+. */
export function leavesOutMature(inventory: HubInventory, summons: ReadonlySet<string>): boolean {
  const all = itemRows({ ...inventory, matureOk: true }, summons);
  return all.length > itemRows(inventory, summons).length;
}

function groupOf(def: ItemDef, summons: ReadonlySet<string>): ItemGroup {
  if (summons.has(def.id) || def.uses[HUB_GAME_ID]) return 'here';
  return def.sourceGame === HUB_GAME_ID ? 'earned' : 'other';
}

function whereOf(
  def: ItemDef,
  names: HubInventory['targetNames'],
  summons: ReadonlySet<string>,
): string {
  if (summons.has(def.id)) return SUMMON_HERE;
  if (def.type === 'title') return TITLE_WHERE;
  const places = Object.keys(def.uses).flatMap((target) => placeName(target, names) ?? []);
  if (places.length) return `Works in ${listed(places)}.`;
  if (def.type === 'relic') return RELIC_WHERE;
  if (def.id.startsWith(SUMMON_PREFIX)) return SUMMON_LATER;
  const game = OLDER_LOOKS.find(([prefix]) => def.id.startsWith(prefix))?.[1];
  const name = game && placeName(game, names);
  return name ? `Works in ${name}.` : OWN_GAME_WHERE;
}

function usesOf(def: ItemDef, names: HubInventory['targetNames']): string[] {
  return Object.entries(def.uses).flatMap(([target, use]) => {
    const place = placeName(target, names);
    if (!place || !use?.text) return [];
    return `${target === PLAZA ? place[0].toUpperCase() + place.slice(1) : place}: ${use.text}`;
  });
}

/** Null for a place the hub gives no name for: its id is not for players. */
function placeName(target: string, names: HubInventory['targetNames']): string | null {
  return target === HUB_GAME_ID ? GAME_TITLE : names?.[target] || null;
}

function listed(names: string[]): string {
  return names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
}
