/**
 * One online world: up to NET.maxPlayersPerWorld players running the shared
 * sim, server-authoritative. The Nakama `pb_world` match wraps this (in
 * metaverse-hub); tests and `?net=loopback` drive it directly. Pure: all I/O
 * goes through `HostIO`, which is synchronous like Nakama's runtime.
 *
 * Clients only send intents, chat, trade and social operations. Each is
 * validated (protocol.ts), capped, and applied on the next 600 ms sim tick.
 */
import { NET, SOCIAL, START_ZONE_ID } from '../config/balance';
import type { Content } from '../sim/content';
import { loadContent } from '../sim/content';
import { buildGrids, type Grid } from '../sim/grid';
import { formatNumber } from '../sim/format';
import {
  ackStreamBatch,
  dropStreamBatch,
  openStreamBatch,
  setTicketBalance,
  undoStreamBatch,
} from '../sim/ledger';
import { deserializePlayer, serialize } from '../sim/save';
import {
  addPlayerToWorld,
  createPlayer,
  createWorldState,
  freshHubSession,
  removePlayerFromWorld,
  STREAM_REASONS,
  type GameState,
  type Intent,
  type SimContext,
  type SimEvent,
  type WalletPort,
  type WalletResult,
  type WorldState,
} from '../sim/state';
import { runWorldTick } from '../sim/tick';
import { rebaseProduction } from '../sim/bunker';
import { handleDeath } from '../sim/zones';
import {
  ChatInSchema,
  decode,
  encode,
  HelloSchema,
  parseIntent,
  IntentsSchema,
  OP,
  PingSchema,
  PROTOCOL_VERSION,
  SocialInSchema,
  TradeInSchema,
  type ChatOut,
  type Delta,
  type HubInfo,
  type KickReason,
  type Snapshot,
  type SocialIn,
  type SocialOut,
  type TradeOut,
  type Welcome,
} from '../net/protocol';
import { SIM_VERSION } from '../net/simVersion';
import {
  eventEntities,
  isAreaEvent,
  newAoi,
  objectChanges,
  seesEntity,
  selfPatch,
  visibleTo,
  zoneChanges,
  zoneEntities,
  type AoiState,
  type CachedEntity,
} from './aoi';
import {
  deliverPm,
  handleChat,
  newChatCounters,
  type ChatCounters,
  type ChatEnv,
  type ChatMember,
} from './chat';
import { checkText, cleanText, reservedName } from './chatfilter';
import { TradeBook, type TradeEnv } from './trade';
import { questEarnWireKey, uuidv5 } from './uuid';

export const GAME_ID = 'peoples-bitcoin';

/** Even an idle player's cold keys (bag, bank, skills) are compared this often. */
const COLD_CHECK_EVERY = 10;

export interface Presence {
  userId: string;
  sessionId: string;
  username: string;
}

/** The hub session a player joined with (from Nakama `ctx.vars`). */
export interface Who {
  userId: string;
  sid: string;
}

/** A hub economy SQL result: `{ error }` on failure, otherwise `{ balance, ... }`. */
export type EconomyResult = Record<string, unknown>;

export interface OnlineEntry {
  world: number;
  matchId: string;
  at: number;
  /** The player's private filter, so friends lists respect it from any world. */
  pf?: 'on' | 'friends' | 'off';
  /** Friend ids, only when pf is 'friends'. */
  fr?: string[];
}

export interface HostIO {
  nowMs(): number;
  loadCharacters(userIds: string[]): Record<string, { data: unknown; version: string } | null>;
  /** One write for all rows (a transaction). `conflicts` lists user ids whose version was stale. */
  saveCharacters(rows: { userId: string; data: unknown; version?: string }[]): {
    ok: boolean;
    versions?: Record<string, string>;
    conflicts?: string[];
    error?: string;
  };
  loadWorld(): unknown;
  saveWorld(data: unknown): void;
  earnTickets(who: Who, amount: number, reason: string, key: string): EconomyResult;
  spendTickets(who: Who, shopId: string, itemId: string, packs: number, key: string): EconomyResult;
  sellItem(who: Who, shopId: string, itemId: string, packs: number, key: string): EconomyResult;
  ticketBalance(who: Who): EconomyResult;
  readOnline(userIds: string[]): Record<string, OnlineEntry | null>;
  writeOnline(userId: string, entry: OnlineEntry | null): void;
  /**
   * Atomic claim of the user's online row (one world per account, PB-004): writes `entry` if
   * there is no row, or if `replace` accepts the row found and it is still unchanged at write time
   * (compare-and-set). `holder` is the row found (null if none or unknown). A shell without it
   * falls back to read-then-check, which two worlds can both pass at once.
   */
  claimOnline?(
    userId: string,
    entry: OnlineEntry,
    replace: (current: OnlineEntry) => boolean,
  ): { ok: boolean; holder: OnlineEntry | null };
  /** Sends `data` to another world's match signal handler; returns its reply. */
  signalWorld(matchId: string, data: string): string | null;
  /** Account lookup by username (case-insensitive). */
  resolveUsername(name: string): { userId: string; username: string } | null;
  log(level: 'info' | 'warn' | 'error', msg: string): void;
  // ── Optional hub calls. A shell without them keeps working: the world skips the feature. ──
  /**
   * The player's hub profile: relic ids (or hub item ids) owned and active relic effects
   * (e.g. `{ summon: 'tidebreaker_belt' }`), as `init` gives a client. Null if unknown.
   */
  loadProfile?(who: Who): HubProfile | null;
  /** Relic ids only, for a shell that has no `loadProfile`. Null if unknown. */
  getRelics?(who: Who): string[] | null;
  /**
   * A hub game event, e.g. `reportEvent(who, 'pb.quest_complete', { questId, tick }, key)`.
   * `key` is idempotent per player. `{ error }` on failure; `{ granted }` may name a relic.
   */
  reportEvent?(
    who: Who,
    eventId: string,
    data: Record<string, unknown>,
    key: string,
  ): EconomyResult;
  /** A leaderboard score, e.g. `submitScore(who, 'pb_total_xp', totalXp, {})`. `{ error }` on failure. */
  submitScore?(
    who: Who,
    boardId: string,
    value: number,
    meta: Record<string, unknown>,
  ): EconomyResult;
}

/** What `HostIO.loadProfile` returns. */
export interface HubProfile {
  relics?: string[];
  effects?: Record<string, number | boolean | string>;
}

/** The hub event a finished tutorial reports; the hub grants its relic. */
export const RELIC_EVENT = 'pb.quest_complete';
export const RELIC_QUEST = 'quest_tutorial';
/**
 * Every quest the hub rewards on `pb.quest_complete {questId}`: the tutorial's genesis_shard
 * relic, pet_moon_sproto, pet_sproto_pup and hub_v_coin (metaverse-hub item_grant.ts RULES and
 * migration 0035). The world is the only sender once trust_pb_server_economy is on.
 */
export const HUB_QUESTS: readonly string[] = [
  RELIC_QUEST,
  'quest_moonward',
  'quest_hatchery',
  'quest_way_out',
];
/** The hub leaderboard for total XP. */
export const XP_BOARD = 'pb_total_xp';

/** Whole XP over every skill, as the hub board counts it. */
function totalXp(view: GameState): number {
  let sum = 0;
  for (const xp of Object.values(view.player.skills)) sum += xp;
  return Math.floor(sum);
}

export interface Outbound {
  op: number;
  data: string;
  /** User ids; null = everyone in the world. */
  to: string[] | null;
}

export interface LoopResult {
  messages: Outbound[];
  /** User ids the shell must kick from the match after sending `messages`. */
  kick: string[];
  /** Set when the match label should change. */
  label?: string;
}

export interface HostOptions {
  worldNo: number;
  matchId: string;
  seed: number;
  io: HostIO;
  content?: Content;
  /** Optional phase timing (the hub's dev bench RPC reads it). */
  profile?: Record<string, number>;
}

interface Session {
  uid: string;
  name: string;
  sid: string;
  presence: Presence | null;
  view: GameState;
  version: string | undefined;
  helloed: boolean;
  intents: Intent[];
  ack: number;
  strikes: number;
  messagesThisLoop: number;
  aoi: AoiState;
  needSnapshot: boolean;
  chat: ChatCounters;
  /** Tick at which a disconnected player is logged out. */
  graceUntil: number | null;
  /** Friends' last known world, for login/logout notices. */
  friendWorlds: Map<string, number | null>;
  /** The hub session closed: no more earns from this world. */
  expired: boolean;
  /** Where this player stood when the last delta was built (idle fast path). */
  lastPos: { x: number; y: number } | null;
  shopSeq: number;
  /** Stream batch ids the hub refused for a reason a resend in this session can't fix. */
  parked: Set<string>;
  /** The hub profile was read (so WELCOME and OP.HUB_OUT carry it). */
  hubInfo: HubInfo | null;
  /** Last tick this player asked for a wallet refresh (OP.WALLET). */
  walletAt: number;
  /** An OP.WALLET came inside the rate limit and is still to be done. */
  walletWanted: boolean;
  /**
   * Join order. Periodic saves, Ticket flushes and online rows run for the players whose slot
   * lines up with the tick, so a full world spreads its storage writes over the interval
   * instead of writing all 100 characters in one tick.
   */
  slot: number;
}

let cachedContent: Content | null = null;
let cachedGrids: Map<string, Grid> | null = null;

/**
 * Earn refusals that a resend in the same hub session cannot fix (the hub does not know the
 * reason, or refuses the amount's shape). The amount stays owed and goes again next session.
 */
const PARK_CODES: ReadonlySet<string> = new Set(['unknown_reason', 'bad_amount']);

const DAY_MS = 86_400_000;

/** The next 00:00 UTC after `nowMs`, when the hub's daily Ticket cap resets. */
function nextUtcMidnight(nowMs: number): number {
  return (Math.floor(nowMs / DAY_MS) + 1) * DAY_MS;
}

/** The shape of a fallback nameplate; no username may show as one. */
const FALLBACK_NAME = /^citizen \d{4}$/i;

/** "Citizen ####" from the user id; `probe` steps to the next number when one is taken. */
function citizenName(uid: string, probe: number): string {
  let h = 0;
  for (let i = 0; i < uid.length; i++) h = (h * 31 + uid.charCodeAt(i)) >>> 0;
  return `Citizen ${((h + probe) % 9000) + 1000}`;
}

/** Content and grids are built on first use, never at bundle load (Contract C12). */
function sharedContent(given?: Content): { content: Content; grids: Map<string, Grid> } {
  if (given) return { content: given, grids: buildGrids(given) };
  cachedContent ??= loadContent();
  cachedGrids ??= buildGrids(cachedContent);
  return { content: cachedContent, grids: cachedGrids };
}

export interface WorldHost {
  readonly world: WorldState;
  joinAttempt(
    p: Presence,
    vars: Record<string, string> | null,
  ): { accept: boolean; reason?: string };
  join(presences: Presence[]): void;
  leave(presences: Presence[]): void;
  message(sender: Presence, op: number, data: string): void;
  loop(): LoopResult;
  signal(data: string): string;
  shutdown(): LoopResult;
  label(): string;
  size(): number;
  /** The live view for a user (tests). */
  viewOf(uid: string): GameState | undefined;
}

/**
 * Puts pre-serialized entities into an encoded frame. A replacer function, not a string: entities
 * carry player text, and `$'`, `` $` `` and `$&` in a replacement string are patterns.
 */
function withEntities(frame: string, texts: string[]): string {
  return frame.replace('"ent":[]', () => `"ent":[${texts.join(',')}]`);
}

export function createWorldHost(opts: HostOptions): WorldHost {
  const { io, worldNo, matchId } = opts;
  const prof = opts.profile;
  const timed = <T>(label: string, run: () => T): T => {
    if (!prof) return run();
    const t0 = io.nowMs();
    const out = run();
    prof[label] = (prof[label] ?? 0) + io.nowMs() - t0;
    return out;
  };
  const { content, grids } = sharedContent(opts.content);
  const world = createWorldState(opts.seed >>> 0);
  const sessions = new Map<string, Session>();
  /**
   * Accepted joins not yet joined: the hub sid and the loop of the accept. They hold a place in
   * the world (PB-010) until join, a kick signal or NET.pendingJoinLoops.
   */
  const pending = new Map<string, { sid: string; loop: number }>();
  /** Joined players plus accepted joins still to arrive. */
  const occupancy = () => {
    let n = sessions.size;
    for (const uid of pending.keys()) if (!sessions.has(uid)) n += 1;
    return n;
  };
  let nextSlot = 0;
  /** This player's turn for a job that runs every `every` ticks (see Session.slot). */
  const due = (s: Session, every: number) => (world.tick + s.slot) % every === 0;
  const trades = new TradeBook();
  let outbox: Outbound[] = [];
  let kicks: string[] = [];
  let loops = 0;
  let lastLabel = '';
  /** Per zone instance: each entity's text at the last tick, to find what changed. */
  const zoneTexts = new Map<string, Map<string, string>>();

  /**
   * Earn and shop keys must be unique per real event, but a hub session (sid) outlives a world:
   * the player can hop worlds, and a restarted world counts ticks from 0 again. A short tag of
   * this match's id keeps a fresh key from repeating an earlier world's (the hub would answer
   * the old event, or refuse a different amount as idempotency_mismatch). Keys stay under the
   * hub's 80 characters. A sealed batch keeps the id it was sealed with.
   */
  const matchTag = (() => {
    let h = 0x811c9dc5;
    for (let i = 0; i < matchId.length; i++) h = Math.imul(h ^ matchId.charCodeAt(i), 0x01000193);
    return (h >>> 0).toString(36);
  })();
  const batchKey = (s: Session, reason: string) =>
    `pbw:${s.sid}:${matchTag}:${reason}:${world.tick}`;

  const savedEconomy = io.loadWorld();
  if (savedEconomy && typeof savedEconomy === 'object') {
    const e = savedEconomy as Record<string, unknown>;
    if (typeof e.hopium === 'number') world.economy.hopium = Math.min(100, Math.max(0, e.hopium));
    if (typeof e.recentBossWins === 'number') world.economy.recentBossWins = e.recentBossWins;
  }

  const send = (uid: string | null, op: number, body: unknown) => {
    outbox.push({ op, data: encode(body), to: uid === null ? null : [uid] });
  };
  const kick = (s: Session, reason: KickReason) => {
    send(s.uid, OP.KICK, { reason });
    kicks.push(s.uid);
    io.log('warn', `kick ${s.uid} ${reason}`);
  };
  const who = (s: Session): Who => ({ userId: s.uid, sid: s.sid });
  const live = () => [...sessions.values()];
  const byName = (name: string) => {
    const n = name.toLowerCase();
    return live().find((s) => s.name.toLowerCase() === n);
  };

  const wallet: WalletPort = {
    spend: (pid, shopId, itemId, packs) => shopCall(pid, 'buy', shopId, itemId, packs),
    sell: (pid, shopId, itemId, packs) => shopCall(pid, 'sell', shopId, itemId, packs),
  };
  const ctx: SimContext = { content, grids, wallet };
  /**
   * Players whose hub wallet sale or buy went through this tick. The hub has already committed it,
   * so the character is saved right after the sim tick, not at the next periodic save: a world that
   * dies in between must not keep both the item and the Tickets (PB-ON-002).
   */
  const shopSaves = new Set<string>();

  function shopCall(
    pid: string,
    kind: 'buy' | 'sell',
    shopId: string,
    itemId: string,
    packs: number,
  ): WalletResult {
    const s = sessions.get(pid);
    if (!s) return { ok: false, error: 'no_session' };
    const key = `pbw:${s.sid}:${matchTag}:${kind}:${world.tick}:${s.shopSeq++}`;
    try {
      const r =
        kind === 'buy'
          ? io.spendTickets(who(s), shopId, itemId, packs, key)
          : io.sellItem(who(s), shopId, itemId, packs, key);
      if (typeof r.error === 'string') {
        io.log('warn', `${kind} ${s.uid} ${itemId}x${packs}: ${r.error}`);
        // The hub session is over: send the player back, as an earn answered this way does.
        if (r.error === 'session_closed') expire(s);
        return { ok: false, error: r.error };
      }
      const balance = typeof r.balance === 'number' ? r.balance : s.view.player.currencies.tickets;
      s.view.hubSession.serverBalance = balance;
      if (kind === 'sell' && typeof r.credited === 'number') useRoom(s, r.credited);
      shopSaves.add(s.uid);
      return { ok: true, balance };
    } catch (err) {
      io.log('error', `${kind} ${s.uid}: ${String(err)}`);
      return { ok: false, error: 'rpc_failed' };
    }
  }

  // ── Persistence ────────────────────────────────────────────────────────────
  function saveRows(list: Session[]): boolean {
    if (list.length === 0) return true;
    const rows = list.map((s) => ({
      userId: s.uid,
      data: serialize(s.view, io.nowMs()),
      version: s.version,
    }));
    let result: ReturnType<HostIO['saveCharacters']>;
    try {
      result = io.saveCharacters(rows);
    } catch (err) {
      io.log('error', `save failed: ${String(err)}`);
      return false;
    }
    if (result.ok) {
      for (const s of list) {
        const v = result.versions?.[s.uid];
        if (v !== undefined) s.version = v;
      }
      return true;
    }
    // Someone else wrote this character: this world's copy is stale. Never overwrite it.
    for (const uid of result.conflicts ?? []) {
      const s = sessions.get(uid);
      if (s) {
        kick(s, 'superseded');
        dropSession(s, false);
      }
    }
    io.log('warn', `save refused: ${result.error ?? 'conflict'}`);
    return false;
  }

  function dropSession(s: Session, save: boolean): void {
    trades.cancelFor(tradeEnv(), s.uid, 'left');
    // Leaving during the death fall (a kick, a logout): the death happens here first, so the pile
    // stays on this world's ground and the save is the respawn (PB-003, PB-ON-005).
    if (save && s.view.player.dyingUntil !== null) handleDeath(s.view, ctx, []);
    if (save) {
      flushTickets(s);
      submitXp(s);
      saveRows([s]);
    }
    try {
      io.writeOnline(s.uid, null);
    } catch (err) {
      io.log('warn', `writeOnline: ${String(err)}`);
    }
    removePlayerFromWorld(world, s.uid);
    sessions.delete(s.uid);
  }

  // ── Tickets: exactly-once stream batches and quest earns ───────────────────
  function applyCaps(s: Session, r: EconomyResult): void {
    if (typeof r.sessionCapLeft === 'number') s.view.hubSession.sessionCapLeft = r.sessionCapLeft;
    if (typeof r.dailyCapLeft === 'number') s.view.hubSession.dailyCapLeft = r.dailyCapLeft;
  }

  /**
   * The hub answers a paid earn or sale with the balance only, not the room left, so the room the
   * next stream batch is sized to is taken down here. The hub never pays part of an amount.
   */
  function useRoom(s: Session, amount: number): void {
    const hub = s.view.hubSession;
    if (typeof hub.sessionCapLeft === 'number')
      hub.sessionCapLeft = Math.max(0, hub.sessionCapLeft - amount);
    if (typeof hub.dailyCapLeft === 'number')
      hub.dailyCapLeft = Math.max(0, hub.dailyCapLeft - amount);
  }

  function refreshBalance(s: Session): number | null {
    try {
      const r = io.ticketBalance(who(s));
      applyCaps(s, r);
      if (typeof r.balance === 'number') {
        setTicketBalance(s.view, r.balance);
        return r.balance;
      }
    } catch (err) {
      io.log('warn', `balance ${s.uid}: ${String(err)}`);
    }
    return null;
  }

  /** Seals batches into the save first, so a retry after a crash reuses the same key and amount. */
  function flushTickets(only?: Session | Session[]): void {
    const given = only === undefined ? live() : Array.isArray(only) ? only : [only];
    const list = given.filter((s) => !s.expired && s.sid !== '');
    // Quest rewards first: each is one whole earn, while stream batches are sized to the room left.
    for (const s of list) sendQuestEarns(s);
    const sealed: Session[] = [];
    for (const s of list) {
      if (s.expired) continue;
      let any = false;
      for (const reason of STREAM_REASONS) {
        if (openStreamBatch(s.view, reason, batchKey(s, reason))) any = true;
      }
      if (any) sealed.push(s);
    }
    if (sealed.length > 0 && !saveRows(sealed)) {
      for (const s of sealed) {
        for (const reason of STREAM_REASONS) {
          const b = s.view.player.ledger.batches[reason];
          if (b && b.id === batchKey(s, reason)) undoStreamBatch(s.view, reason, b.id);
        }
      }
    }
    for (const s of list) {
      if (!sessions.has(s.uid)) continue;
      for (const reason of STREAM_REASONS) {
        const batch = s.view.player.ledger.batches[reason];
        if (batch) sendBatch(s, reason, batch.id, batch.amount);
      }
      reportQuests(s, world.tick);
    }
  }

  function sendBatch(
    s: Session,
    reason: (typeof STREAM_REASONS)[number],
    id: string,
    amount: number,
  ) {
    if (s.expired || s.parked.has(id)) return;
    let r: EconomyResult;
    try {
      r = io.earnTickets(who(s), amount, reason, id);
    } catch (err) {
      io.log('warn', `earn ${s.uid} ${reason}: ${String(err)}`);
      return; // keep the seal; resend later with the same key
    }
    applyCaps(s, r);
    const code = typeof r.error === 'string' ? r.error : null;
    if (code === null) {
      if (s.view.player.ledger.batches[reason]?.id === id) useRoom(s, amount);
      ackStreamBatch(s.view, reason, id, typeof r.balance === 'number' ? r.balance : null);
      return;
    }
    if (code === 'session_closed') {
      expire(s);
      return;
    }
    if (code === 'session_ticket_cap') s.view.hubSession.sessionCapLeft = 0;
    if (code === 'daily_ticket_cap') s.view.hubSession.dailyCapLeft = 0;
    if (code.endsWith('_cap')) return; // keep it sealed; resent when there is room
    if (code === 'idempotency_mismatch' || code === 'amount_over_rule') {
      dropStreamBatch(s.view, reason, id, refreshBalance(s));
      io.log('warn', `earn ${s.uid} ${reason} dropped: ${code}`);
      return;
    }
    if (PARK_CODES.has(code)) {
      // Resending the same request in this session gets the same answer: keep it sealed (still
      // owed, same key) and try again in the next hub session, without a request every flush.
      s.parked.add(id);
      io.log('warn', `earn ${s.uid} ${reason} parked: ${code}`);
    }
  }

  /** The 6 h lease ended or the player entered another portal: amounts stay pending in the save. */
  function expire(s: Session): void {
    if (s.expired) return;
    s.expired = true;
    kick(s, 'session_expired');
  }

  /**
   * A reward the session or daily cap refused is resent once the player is back with another hub
   * session (TICKETS.questCap: "a rejection retries next session").
   */
  function reopenCappedQuests(s: Session): void {
    const now = io.nowMs();
    for (const row of s.view.player.ledger.questEarns) {
      if (row.status !== 'capped') continue;
      // A daily-cap refusal also reopens when the hub's day (UTC) turns over.
      const dayOver = row.cappedUntil !== undefined && now >= row.cappedUntil;
      if (row.cappedSessionId !== s.sid || dayOver) {
        row.status = 'pending';
        delete row.cappedUntil;
      }
    }
  }

  function sendQuestEarns(s: Session): void {
    if (s.expired) return;
    reopenCappedQuests(s);
    for (const row of s.view.player.ledger.questEarns) {
      if (row.status !== 'pending') continue;
      row.key ??= questEarnWireKey(row.name);
      let r: EconomyResult;
      try {
        r = io.earnTickets(who(s), row.amount, 'pb_quest', row.key);
      } catch (err) {
        io.log('warn', `quest earn ${s.uid}: ${String(err)}`);
        return;
      }
      const code = typeof r.error === 'string' ? r.error : null;
      if (code === null) {
        row.status = 'acked';
        useRoom(s, row.amount);
        if (typeof r.balance === 'number') setTicketBalance(s.view, r.balance);
      } else if (code === 'idempotency_mismatch' || code === 'amount_over_rule') {
        // Never paid here: the wallet showed the reward, so read the real balance back.
        row.status = 'acked';
        refreshBalance(s);
      } else if (code === 'session_closed') {
        expire(s);
        return;
      } else if (code.endsWith('_cap') || PARK_CODES.has(code)) {
        row.status = 'capped';
        row.cappedSessionId = s.sid;
        if (code === 'daily_ticket_cap') row.cappedUntil = nextUtcMidnight(io.nowMs());
        if (code.endsWith('_cap')) {
          // "You receive N Tickets." showed when the reward was earned; say it is paid later.
          send(s.uid, OP.CHAT_OUT, {
            ch: 'system',
            text: `The hub's Ticket limit is reached: your ${formatNumber(row.amount)} Tickets from this reward will be paid later.`,
          });
        } else io.log('warn', `quest earn ${s.uid} parked: ${code}`);
      }
    }
  }

  // ── Hub profile, the tutorial relic and the XP leaderboard ─────────────────
  /** Reads relics and effects from the hub, if the shell can. Relic Sprotos check these (sim). */
  function loadHubProfile(s: Session): void {
    let profile: HubProfile | null = null;
    try {
      if (io.loadProfile) profile = io.loadProfile(who(s));
      else if (io.getRelics) {
        const relics = io.getRelics(who(s));
        profile = relics ? { relics } : null;
      } else return;
    } catch (err) {
      io.log('warn', `profile ${s.uid}: ${String(err)}`);
    }
    const relics = (profile?.relics ?? []).filter((r) => typeof r === 'string').slice(0, 64);
    const effects: Record<string, number | boolean | string> = {};
    for (const [k, v] of Object.entries(profile?.effects ?? {})) {
      if (typeof v === 'number' || typeof v === 'boolean' || typeof v === 'string') effects[k] = v;
    }
    s.view.hubSession.relics = relics;
    s.view.hubSession.effects = effects;
    s.hubInfo = { relics: [...relics], effects: { ...effects } };
  }

  /** Reports every finished hub-rewarded quest not yet acked (on join, flush and completion). */
  function reportQuests(s: Session, tick: number): void {
    for (const questId of HUB_QUESTS) {
      if (s.view.player.quests[questId]?.complete) reportQuest(s, questId, tick);
    }
  }

  /** Reports a finished quest once per character (the hub grants its reward). Saved as acked. */
  function reportQuest(s: Session, questId: string, tick: number): void {
    if (!io.reportEvent || s.expired || s.sid === '') return;
    const ledger = s.view.player.ledger;
    // One key per character and quest, so a retry from any world is the same event. The
    // tutorial keeps the key and ledger fields it had before the other quests were reported.
    let key: string;
    let sentTick: number;
    if (questId === RELIC_QUEST) {
      if (ledger.relicAcked) return;
      key = ledger.relicKey ??= uuidv5(`${RELIC_EVENT}:${s.uid}`);
      sentTick = ledger.relicTick ??= tick;
    } else {
      const row = (ledger.questReports[questId] ??= { tick, acked: false });
      if (row.acked) return;
      key = uuidv5(`${RELIC_EVENT}:${s.uid}:${questId}`);
      sentTick = row.tick;
    }
    let r: EconomyResult;
    try {
      r = io.reportEvent(who(s), RELIC_EVENT, { questId, tick: sentTick }, key);
    } catch (err) {
      io.log('warn', `quest event ${s.uid} ${questId}: ${String(err)}`);
      return; // retried on the next join or ticket flush
    }
    const code = typeof r.error === 'string' ? r.error : null;
    if (code === 'session_closed') return expire(s);
    if (code !== null && code !== 'idempotency_mismatch') {
      io.log('warn', `quest event ${s.uid} ${questId}: ${code}`);
      return;
    }
    if (questId === RELIC_QUEST) ledger.relicAcked = true;
    else ledger.questReports[questId]!.acked = true;
    const granted = typeof r.granted === 'string' ? r.granted : null;
    if (granted && !s.view.hubSession.relics.includes(granted)) {
      s.view.hubSession.relics = [...s.view.hubSession.relics, granted];
      s.hubInfo = {
        relics: [...s.view.hubSession.relics],
        effects: { ...s.view.hubSession.effects },
      };
      send(s.uid, OP.HUB_OUT, s.hubInfo);
    }
  }

  /** Posts total XP to the hub board when it has grown since the last accepted post. */
  function submitXp(s: Session): void {
    if (!io.submitScore || s.expired || s.sid === '') return;
    const ledger = s.view.player.ledger;
    const xp = totalXp(s.view);
    if (xp <= ledger.submittedXp) return;
    let r: EconomyResult;
    try {
      r = io.submitScore(who(s), XP_BOARD, xp, {});
    } catch (err) {
      io.log('warn', `score ${s.uid}: ${String(err)}`);
      return;
    }
    const code = typeof r.error === 'string' ? r.error : null;
    if (code === 'session_closed') return expire(s);
    if (code !== null) {
      io.log('warn', `score ${s.uid}: ${code}`);
      return;
    }
    ledger.submittedXp = xp;
  }

  /**
   * OP.WALLET: the client exchanged Tickets on the hub; re-read the balance (rate-limited). One
   * asked for too soon is kept and done on the first tick the limit allows, so the last exchange
   * always shows.
   */
  function onWallet(s: Session): void {
    if (world.tick - s.walletAt < NET.walletRefreshMinTicks) {
      s.walletWanted = true;
      return;
    }
    s.walletWanted = false;
    s.walletAt = world.tick;
    refreshBalance(s);
  }

  // ── Chat, trade and social environments ────────────────────────────────────
  const member = (s: Session): ChatMember => ({
    uid: s.uid,
    name: s.name,
    view: s.view,
    chat: s.chat,
  });

  function chatEnv(): ChatEnv {
    return {
      tick: world.tick,
      worldNo,
      content,
      byName: (name) => {
        const s = byName(name);
        return s ? member(s) : undefined;
      },
      hearers: (speaker) =>
        live()
          .filter(
            (s) =>
              s.uid !== speaker.uid &&
              s.view.zone === speaker.view.zone &&
              Math.max(
                Math.abs(s.view.player.pos.x - speaker.view.player.pos.x),
                Math.abs(s.view.player.pos.y - speaker.view.player.pos.y),
              ) <= NET.aoiRadius,
          )
          .map(member),
      send: (uid, out: ChatOut) => send(uid, OP.CHAT_OUT, out),
      remotePm: (from, toName, text, quick) => {
        const target = safeResolveUsername(toName);
        // A PM goes by nameplate: never to an account that shows another name (a Citizen).
        if (
          !target ||
          baseName(target.username, target.userId).toLowerCase() !== toName.toLowerCase()
        )
          return 'offline';
        const entry = safeReadOnline([target.userId])[target.userId];
        if (!entry || !fresh(entry) || entry.matchId === matchId) return 'offline';
        const reply = safeSignal(
          entry.matchId,
          encode({
            t: 'pm',
            from: from.uid,
            fromName: from.name,
            fromWorld: worldNo,
            to: target.userId,
            text,
            quick,
          }),
        );
        return reply === 'ok' ? 'sent' : 'offline';
      },
      log: (level, msg) => io.log(level, msg),
    };
  }

  function tradeEnv(): TradeEnv {
    return {
      tick: world.tick,
      content,
      member: (uid) => {
        const s = sessions.get(uid);
        return s && s.presence ? { uid: s.uid, name: s.name, view: s.view } : undefined;
      },
      send: (uid, out: TradeOut) => send(uid, OP.TRADE_OUT, out),
      notice: (uid, text) =>
        send(uid, OP.CHAT_OUT, { ch: 'trade', from: '', text } satisfies ChatOut),
      persistPair: (a, b) => {
        const sa = sessions.get(a);
        const sb = sessions.get(b);
        return !!sa && !!sb && saveRows([sa, sb]);
      },
      log: (level, msg) => io.log(level, msg),
    };
  }

  const fresh = (e: OnlineEntry) =>
    io.nowMs() - e.at <= NET.onlineRefreshEveryTicks * NET.onlineStaleRefreshes * 600;

  function onlineEntry(s: Session): OnlineEntry {
    const social = s.view.player.social;
    const entry: OnlineEntry = {
      world: worldNo,
      matchId,
      at: io.nowMs(),
      pf: social.privateFilter,
    };
    if (social.privateFilter === 'friends') entry.fr = social.friends.map((f) => f.id);
    return entry;
  }

  /** Where each friend is, as this player may see it (their private filter applies). */
  function friendStatus(s: Session, entries: Record<string, OnlineEntry | null>): SocialOut {
    const social = s.view.player.social;
    const friends = social.friends.map((f) => {
      const local = sessions.get(f.id);
      let world: number | null = null;
      const e = local ? onlineEntry(local) : entries[f.id];
      if (e && (local || fresh(e))) {
        const visible =
          e.pf === 'on' ||
          e.pf === undefined ||
          (e.pf === 'friends' && (e.fr ?? []).includes(s.uid));
        world = visible ? e.world : null;
      }
      return { name: f.name, world };
    });
    return {
      friends,
      ignores: social.ignores.map((i) => i.name),
      filters: {
        public: social.publicFilter,
        private: social.privateFilter,
        trade: social.tradeFilter,
      },
    };
  }

  function pushSocial(s: Session, entries?: Record<string, OnlineEntry | null>): void {
    const ids = s.view.player.social.friends.map((f) => f.id);
    const rows = entries ?? safeReadOnline(ids);
    const out = friendStatus(s, rows);
    for (const [i, f] of out.friends.entries()) {
      const id = s.view.player.social.friends[i].id;
      const before = s.friendWorlds.get(id);
      if (before !== undefined && before !== f.world) {
        if (before === null)
          send(s.uid, OP.CHAT_OUT, { ch: 'system', text: `${f.name} has logged in.` });
        else if (f.world === null)
          send(s.uid, OP.CHAT_OUT, { ch: 'system', text: `${f.name} has logged out.` });
      }
      s.friendWorlds.set(id, f.world);
    }
    send(s.uid, OP.SOCIAL_OUT, out);
  }

  // Hub storage and user lookups can throw (a database blip). An error out of the match loop would
  // end the world for everyone, so these calls fail soft like safeReadOnline.
  function safeResolveUsername(name: string): { userId: string; username: string } | null {
    try {
      return io.resolveUsername(name);
    } catch (err) {
      io.log('warn', `resolveUsername: ${String(err)}`);
      return null;
    }
  }

  function safeSignal(target: string, data: string): string | null {
    try {
      return io.signalWorld(target, data);
    } catch (err) {
      io.log('warn', `signalWorld: ${String(err)}`);
      return null;
    }
  }

  function safeReadOnline(ids: string[]): Record<string, OnlineEntry | null> {
    if (ids.length === 0) return {};
    try {
      return io.readOnline(ids);
    } catch (err) {
      io.log('warn', `readOnline: ${String(err)}`);
      return {};
    }
  }

  function handleSocial(s: Session, msg: SocialIn): void {
    const social = s.view.player.social;
    const note = (text: string) => send(s.uid, OP.CHAT_OUT, { ch: 'system', text });
    if (msg.op === 'filters') {
      social.publicFilter = msg.public;
      social.privateFilter = msg.private;
      social.tradeFilter = msg.trade;
      writeOnlineSafe(s);
      pushSocial(s);
      return;
    }
    const name = cleanText(msg.name, SOCIAL.nameMaxLength * 2);
    const isFriendOp = msg.op === 'addFriend' || msg.op === 'delFriend';
    const list = isFriendOp ? social.friends : social.ignores;
    if (msg.op === 'delFriend' || msg.op === 'delIgnore') {
      const i = list.findIndex((f) => f.name.toLowerCase() === name.toLowerCase());
      if (i >= 0) list.splice(i, 1);
      pushSocial(s);
      return;
    }
    const max = isFriendOp ? SOCIAL.maxFriends : SOCIAL.maxIgnores;
    if (list.length >= max) return note(`Your ${isFriendOp ? 'friends' : 'ignore'} list is full.`);
    const found = safeResolveUsername(name);
    if (!found) return note(`Unable to add ${name} - unknown player.`);
    if (found.userId === s.uid) return note("You can't add yourself.");
    if (list.some((f) => f.id === found.userId))
      return note(`${found.username} is already on your list.`);
    const other = isFriendOp ? social.ignores : social.friends;
    const j = other.findIndex((f) => f.id === found.userId);
    if (j >= 0) other.splice(j, 1);
    list.push({ id: found.userId, name: found.username });
    pushSocial(s);
  }

  /**
   * Claims this account's online row for this world. A row of this world, or one too old to be
   * live, may be replaced; another live world's row is returned as the holder.
   */
  function claimOnline(uid: string): { ok: boolean; holder: OnlineEntry | null } {
    const replace = (e: OnlineEntry) => e.matchId === matchId || !fresh(e);
    if (!io.claimOnline) {
      const entry = safeReadOnline([uid])[uid];
      return entry && !replace(entry) ? { ok: false, holder: entry } : { ok: true, holder: entry };
    }
    try {
      return io.claimOnline(uid, { world: worldNo, matchId, at: io.nowMs() }, replace);
    } catch (err) {
      // Fail closed: the client retries already_online.
      io.log('warn', `claimOnline: ${String(err)}`);
      return { ok: false, holder: null };
    }
  }

  function writeOnlineSafe(s: Session): void {
    try {
      io.writeOnline(s.uid, onlineEntry(s));
    } catch (err) {
      io.log('warn', `writeOnline: ${String(err)}`);
    }
  }

  // ── Messages ───────────────────────────────────────────────────────────────
  function strike(s: Session, why: string): void {
    s.strikes += 1;
    io.log('warn', `strike ${s.uid} ${why} (${s.strikes})`);
    if (s.strikes >= NET.floodStrikesToKick) kick(s, 'flood');
  }

  function welcome(s: Session): void {
    const body: Welcome = {
      you: s.view.selfId,
      world: worldNo,
      tick: world.tick,
      sim: SIM_VERSION,
      name: s.name,
      needsCharacter: false,
      canImport: NET.allowSaveImport,
      ...(s.hubInfo ? { hub: s.hubInfo } : {}),
    };
    send(s.uid, OP.WELCOME, body);
  }

  /**
   * The nameplate for a username, as any world would show it: the cleaned username, or
   * "Citizen ####" (from the user id) for a reserved, unusable or fallback-shaped one.
   */
  function baseName(username: string, uid: string): string {
    const base = cleanText(username, SOCIAL.nameMaxLength).replace(/[^A-Za-z0-9 _-]/g, '');
    if (base && !reservedName(base) && !FALLBACK_NAME.test(base) && checkText(base).ok) return base;
    // A reserved or unusable name gets a neutral one (never "President <name>").
    return citizenName(uid, 0);
  }

  /** `baseName`, unless another player in this world already shows it: then a free Citizen. */
  function displayName(username: string, uid: string): string {
    const taken = (name: string) =>
      live().some((s) => s.uid !== uid && s.name.toLowerCase() === name.toLowerCase());
    const base = baseName(username, uid);
    if (!taken(base)) return base;
    for (let i = 1; ; i++) {
      const name = citizenName(uid, i);
      if (!taken(name)) return name;
    }
  }

  /** Kicks a presence that has no session (its character could not be loaded, or another world took it). */
  function refuseJoin(uid: string, reason: KickReason = 'load_failed'): void {
    send(uid, OP.KICK, { reason });
    kicks.push(uid);
    io.log('warn', `kick ${uid} ${reason}`);
  }

  function joinOne(p: Presence): void {
    const existing = sessions.get(p.userId);
    if (existing) {
      // A reconnect (or a second tab): the newest connection wins. No KICK here: sends go by user
      // id, which the shell already maps to the new presence, so it would hit the winner. The old
      // connection's messages are ignored from now on (see `message`).
      existing.presence = p;
      existing.graceUntil = null;
      existing.helloed = false;
      existing.aoi = newAoi();
      // The reconnect may bring a new hub session (sid set in joinAttempt): read its room.
      refreshBalance(existing);
      existing.parked.clear();
      reopenCappedQuests(existing);
      welcome(existing);
      pending.delete(p.userId);
      return;
    }
    const claim = pending.get(p.userId);
    pending.delete(p.userId);
    // No accepted join to match: another world's kick signal revoked it after the accept.
    if (!claim) return refuseJoin(p.userId, 'already_online');
    const sid = claim.sid;
    let loaded: { data: unknown; version: string } | null;
    try {
      loaded = io.loadCharacters([p.userId])[p.userId] ?? null;
    } catch (err) {
      io.log('error', `load ${p.userId}: ${String(err)}`);
      refuseJoin(p.userId);
      return;
    }
    const restored = loaded ? deserializePlayer(loaded.data, content) : null;
    if (loaded && !restored) {
      // A save this world can't read (a newer sim, a removed zone): a fresh character here would
      // overwrite it at the next save, so keep the player out and leave the row alone.
      io.log('error', `character ${p.userId} unreadable; join refused`);
      refuseJoin(p.userId);
      return;
    }
    const player = restored?.player ?? createPlayer(content, START_ZONE_ID);
    // Bunker timers came from the saving world's clock: move them onto this one (PB-005).
    if (restored) {
      const now = io.nowMs();
      rebaseProduction(player, restored.savedTick, restored.savedAt ?? now, world.tick, now);
    }
    const zoneId = restored && content.zones.has(restored.zoneId) ? restored.zoneId : START_ZONE_ID;
    const name = displayName(p.username, p.userId);
    player.displayName = name;
    const view = addPlayerToWorld(world, content, p.userId, player, zoneId);
    view.hubSession = { ...freshHubSession(), mode: 'hub', reachable: true };
    const s: Session = {
      uid: p.userId,
      name,
      sid,
      presence: p,
      view,
      version: loaded?.version,
      helloed: false,
      intents: [],
      ack: 0,
      strikes: 0,
      messagesThisLoop: 0,
      aoi: newAoi(),
      needSnapshot: true,
      chat: newChatCounters(),
      graceUntil: null,
      friendWorlds: new Map(),
      expired: false,
      lastPos: null,
      shopSeq: 0,
      parked: new Set(),
      hubInfo: null,
      walletAt: -Infinity,
      walletWanted: false,
      slot: nextSlot++,
    };
    sessions.set(s.uid, s);
    refreshBalance(s);
    reopenCappedQuests(s);
    loadHubProfile(s);
    writeOnlineSafe(s);
    welcome(s);
    reportQuests(s, world.tick);
    io.log('info', `join ${s.uid} as ${name} (world ${worldNo}, ${sessions.size} online)`);
  }

  function onHello(s: Session, body: unknown): void {
    const hello = HelloSchema.safeParse(body);
    if (!hello.success) return strike(s, 'bad hello');
    if (hello.data.proto !== PROTOCOL_VERSION || hello.data.sim !== SIM_VERSION) {
      kick(s, 'sim_mismatch');
      return;
    }
    s.helloed = true;
    s.needSnapshot = true;
    pushSocial(s);
  }

  function onIntents(s: Session, body: unknown): void {
    const parsed = IntentsSchema.safeParse(body);
    if (!parsed.success) return strike(s, 'bad intents');
    s.ack = Math.max(s.ack, parsed.data.seq);
    let bad = false;
    for (const raw of parsed.data.intents) {
      const intent = parseIntent(raw);
      if (!intent.success) {
        bad = true;
        continue;
      }
      if (s.intents.length >= NET.maxIntentsPerTick) {
        bad = true;
        break;
      }
      s.intents.push(intent.data as Intent);
    }
    if (bad) strike(s, 'malformed or too many intents');
  }

  function onTrade(s: Session, body: unknown): void {
    const parsed = TradeInSchema.safeParse(body);
    if (!parsed.success) return strike(s, 'bad trade');
    const env = tradeEnv();
    const me = env.member(s.uid);
    if (!me) return;
    const m = parsed.data;
    if (m.op === 'request') {
      const uid = m.to.startsWith('p:') ? m.to.slice(2) : m.to;
      trades.request(env, me, uid);
    } else if (m.op === 'offer') trades.offer(env, me, m.slot, m.qty);
    else if (m.op === 'remove') trades.remove(env, me, m.index, m.qty);
    else if (m.op === 'accept') trades.accept(env, me);
    else trades.decline(env, s.uid);
  }

  // ── The 600 ms sim tick and what it sends ──────────────────────────────────
  function simTick(): void {
    const intents: Record<string, Intent[]> = {};
    const tEnv = tradeEnv();
    for (const s of sessions.values()) {
      if (s.intents.length === 0) continue;
      // Doing anything else closes the trade window (RuneScape).
      if (trades.inTrade(s.uid)) trades.decline(tEnv, s.uid);
      intents[s.uid] = s.intents;
      s.intents = [];
    }
    const events = timed('sim', () => runWorldTick(world, ctx, intents));
    if (shopSaves.size > 0) {
      const traded = [...shopSaves].flatMap((uid) => sessions.get(uid) ?? []);
      shopSaves.clear();
      // A failed save is tried again next tick (a refused one has dropped the session).
      if (!saveRows(traded)) for (const s of traded) if (sessions.has(s.uid)) shopSaves.add(s.uid);
    }
    const acted = new Set(Object.keys(intents));
    trades.tick(tradeEnv());
    for (const [uid, list] of Object.entries(events)) {
      const s = sessions.get(uid);
      if (!s) continue;
      let levelled = false;
      for (const e of list) {
        if (e.type === 'questComplete' && HUB_QUESTS.includes(e.questId))
          reportQuest(s, e.questId, e.tick);
        else if (e.type === 'levelUp') levelled = true;
      }
      if (levelled) submitXp(s);
    }

    for (const s of live()) {
      if (s.graceUntil !== null && world.tick >= s.graceUntil) {
        io.log('info', `logout ${s.uid}`);
        dropSession(s, true);
      }
    }
    for (const s of live()) if (s.walletWanted && !s.expired) onWallet(s);
    const flushing = live().filter((s) => due(s, NET.ticketFlushEveryTicks));
    if (flushing.length > 0) flushTickets(flushing);
    for (const s of live())
      if (!due(s, NET.ticketFlushEveryTicks))
        if (s.view.player.ledger.questEarns.some((r) => r.status === 'pending')) sendQuestEarns(s);
    const saving = live().filter((s) => due(s, NET.saveEveryTicks));
    if (saving.length > 0) {
      for (const s of saving) submitXp(s);
      saveRows(saving);
    }
    for (const s of live()) if (due(s, NET.onlineRefreshEveryTicks)) writeOnlineSafe(s);
    if (world.tick % NET.onlineRefreshEveryTicks === 0) {
      const all = live();
      const ids = [...new Set(all.flatMap((s) => s.view.player.social.friends.map((f) => f.id)))];
      const rows = safeReadOnline(ids);
      for (const s of all) if (s.presence && s.helloed) pushSocial(s, rows);
    }
    if (world.tick % NET.worldSaveEveryTicks === 0) {
      try {
        io.saveWorld({
          hopium: world.economy.hopium,
          recentBossWins: world.economy.recentBossWins,
        });
      } catch (err) {
        io.log('warn', `saveWorld: ${String(err)}`);
      }
    }
    timed('broadcast', () => broadcastTick(events, acted));
  }

  function broadcastTick(events: Record<string, SimEvent[]>, acted: Set<string>): void {
    const keyframe = world.tick % NET.keyframeEveryTicks === 0;
    const byZone = new Map<string, GameState[]>();
    for (const pid of world.joinSeq) {
      const key = world.playerZone[pid];
      const list = byZone.get(key);
      const view = sessions.get(pid)?.view;
      if (!view) continue;
      if (list) list.push(view);
      else byZone.set(key, [view]);
    }
    const cache = new Map<string, CachedEntity[]>();
    const changes = new Map<string, { changed: CachedEntity[]; removed: string[] }>();
    timed('entities', () => {
      for (const [key, views] of byZone) {
        const list = zoneEntities(views[0].zone, views, content);
        cache.set(key, list);
        const diff = zoneChanges(list, zoneTexts.get(key), world.tick, views[0].zone);
        zoneTexts.set(key, diff.now);
        changes.set(key, diff);
      }
      for (const key of zoneTexts.keys()) if (!byZone.has(key)) zoneTexts.delete(key);
    });
    // Area events by zone, from every player's list.
    const area = new Map<string, { from: string; e: SimEvent }[]>();
    for (const [pid, list] of Object.entries(events)) {
      const key = world.playerZone[pid];
      if (key === undefined) continue;
      for (const e of list) {
        if (!isAreaEvent(e)) continue;
        const bucket = area.get(key);
        if (bucket) bucket.push({ from: pid, e });
        else area.set(key, [{ from: pid, e }]);
      }
    }

    for (const s of sessions.values()) {
      if (!s.presence || !s.helloed) continue;
      const key = world.playerZone[s.uid];
      const view = s.view;
      const own = (events[s.uid] ?? []).filter((e) => e.type !== 'zoneChanged');
      if (s.aoi.zoneKey !== key) s.needSnapshot = true;
      const full = s.needSnapshot || keyframe;
      const pos = view.player.pos;
      // Idle fast path: this player didn't move or act, so only entities that changed this
      // tick can change what it sees. A busy world is mostly idle players.
      const idle =
        !full &&
        own.length === 0 &&
        !acted.has(s.uid) &&
        s.lastPos !== null &&
        s.lastPos.x === pos.x &&
        s.lastPos.y === pos.y;
      s.lastPos = { x: pos.x, y: pos.y };
      if (idle) {
        const diff = changes.get(key)!;
        const texts: string[] = [];
        const del: string[] = [];
        timed('visible', () => {
          for (const e of diff.changed) {
            const id = e.wire.id;
            const last = s.aoi.lastSent.get(id);
            if (!seesEntity(view, e, last !== undefined)) {
              if (last) {
                s.aoi.lastSent.delete(id);
                del.push(id);
              }
              continue;
            }
            if (last && last.dyn === e.dyn && last.stat === e.stat) continue;
            texts.push(last && last.stat === e.stat ? e.dyn : e.text);
            s.aoi.lastSent.set(id, { stat: e.stat, dyn: e.dyn });
          }
          for (const id of diff.removed) {
            if (s.aoi.lastSent.delete(id)) del.push(id);
          }
        });
        const others = (area.get(key) ?? [])
          .filter(
            (a) => a.from !== s.uid && eventEntities(a.e).some((id) => s.aoi.lastSent.has(id)),
          )
          .map((a) => a.e);
        const delta: Delta = { tick: world.tick, ack: s.ack, ent: [], del, ev: others };
        const p = view.player;
        const busy =
          p.action !== null ||
          p.interface !== null ||
          p.dialogue !== null ||
          world.tick % COLD_CHECK_EVERY === 0;
        const self = timed('self', () => selfPatch(p, s.aoi, false, busy));
        if (self) delta.self = self;
        const obj = objectChanges(view.zone, s.aoi, false);
        if (obj.length > 0) delta.obj = obj;
        const body = timed('encode', () =>
          texts.length > 0 ? withEntities(encode(delta), texts) : encode(delta),
        );
        outbox.push({ op: OP.DELTA, data: body, to: [s.uid] });
        continue;
      }

      const visible = timed('visible', () => visibleTo(view, cache.get(key) ?? [], s.aoi.lastSent));
      const tick = world.tick;
      // Area events about something this player sees (or itself, or its Sproto). The id set is
      // built only on ticks with area events in this zone.
      const areaList = area.get(key);
      let others: SimEvent[] = [];
      if (areaList) {
        const seen = new Set<string>();
        for (const e of visible) seen.add(e.wire.id);
        seen.add(view.selfId);
        seen.add(view.sprotoId);
        others = areaList
          .filter((a) => a.from !== s.uid && eventEntities(a.e).some((id) => seen.has(id)))
          .map((a) => a.e);
      }
      const ev = [...own, ...others];
      const lastSent = s.aoi.lastSent;
      if (full) {
        lastSent.clear();
        s.aoi.lastSelf.clear();
        for (const e of visible) lastSent.set(e.wire.id, { stat: e.stat, dyn: e.dyn, at: tick });
        const snap: Snapshot & { ev: SimEvent[]; ack: number } = {
          tick: world.tick,
          zone: view.zone.id,
          self: selfPatch(view.player, s.aoi, true) ?? {},
          ent: [],
          obj: objectChanges(view.zone, s.aoi, true) as [string, number][],
          economy: world.economy,
          ev,
          ack: s.ack,
        };
        s.aoi.zoneKey = key;
        s.needSnapshot = false;
        // Entities go in pre-serialized, so each one is stringified once per tick, not per player.
        const body = withEntities(
          encode(snap),
          visible.map((e) => e.text),
        );
        outbox.push({ op: OP.SNAPSHOT, data: body, to: [s.uid] });
        continue;
      }
      // Stamp what is visible this tick; whatever keeps an older stamp has left view.
      const texts: string[] = [];
      for (const e of visible) {
        const last = lastSent.get(e.wire.id);
        if (!last) {
          texts.push(e.text);
          lastSent.set(e.wire.id, { stat: e.stat, dyn: e.dyn, at: tick });
          continue;
        }
        last.at = tick;
        if (last.dyn === e.dyn && last.stat === e.stat) continue;
        // Unchanged static parts: send only the moving parts.
        texts.push(last.stat === e.stat ? e.dyn : e.text);
        last.stat = e.stat;
        last.dyn = e.dyn;
      }
      const del: string[] = [];
      for (const [id, last] of lastSent) {
        if (last.at !== tick) {
          del.push(id);
          lastSent.delete(id);
        }
      }
      const delta: Delta = { tick: world.tick, ack: s.ack, ent: [], del, ev };
      // Cold keys (bag, bank, skills...) only change when something happens to this player.
      const p = view.player;
      const busy =
        own.length > 0 ||
        acted.has(s.uid) ||
        p.action !== null ||
        p.interface !== null ||
        p.dialogue !== null ||
        world.tick % COLD_CHECK_EVERY === 0;
      const self = timed('self', () => selfPatch(p, s.aoi, false, busy));
      if (self) delta.self = self;
      const obj = objectChanges(view.zone, s.aoi, false);
      if (obj.length > 0) delta.obj = obj;
      const body = texts.length > 0 ? withEntities(encode(delta), texts) : encode(delta);
      outbox.push({ op: OP.DELTA, data: body, to: [s.uid] });
    }
  }

  function takeLoop(): LoopResult {
    const result: LoopResult = { messages: outbox, kick: kicks };
    outbox = [];
    kicks = [];
    for (const uid of result.kick) {
      const s = sessions.get(uid);
      if (s) dropSession(s, true);
    }
    const label = host.label();
    if (label !== lastLabel) {
      lastLabel = label;
      result.label = label;
    }
    return result;
  }

  const host: WorldHost = {
    world,
    joinAttempt(p, vars) {
      if (!vars || vars.game !== GAME_ID || vars.scope !== 'game')
        return { accept: false, reason: 'not_game_session' };
      if (!vars.sid) return { accept: false, reason: 'no_session' };
      const existing = sessions.get(p.userId);
      if (!existing && !pending.has(p.userId) && occupancy() >= NET.maxPlayersPerWorld)
        return { accept: false, reason: 'world_full' };
      if (!existing) {
        const claim = claimOnline(p.userId);
        if (!claim.ok) {
          if (claim.holder) {
            // One world per account: ask the other world to log them out, then the client retries.
            safeSignal(claim.holder.matchId, encode({ t: 'kick', uid: p.userId }));
            try {
              io.writeOnline(p.userId, null);
            } catch (err) {
              io.log('warn', `writeOnline: ${String(err)}`);
            }
          }
          // No holder: another world claimed the row between our read and write. Leave it.
          return { accept: false, reason: 'already_online' };
        }
      }
      pending.set(p.userId, { sid: vars.sid, loop: loops });
      if (existing) existing.sid = vars.sid;
      return { accept: true };
    },
    join(presences) {
      for (const p of presences) joinOne(p);
    },
    leave(presences) {
      for (const p of presences) {
        const s = sessions.get(p.userId);
        if (!s || !s.presence || s.presence.sessionId !== p.sessionId) continue;
        s.presence = null;
        s.helloed = false;
        s.graceUntil = world.tick + NET.logoutGraceTicks;
        trades.cancelFor(tradeEnv(), s.uid, 'left');
      }
    },
    message(sender, op, data) {
      const s = sessions.get(sender.userId);
      if (!s || !s.presence || s.presence.sessionId !== sender.sessionId) return;
      s.messagesThisLoop += 1;
      if (s.messagesThisLoop > NET.maxMessagesPerLoop) return strike(s, 'flood');
      if (data.length > NET.maxMessageBytes) return strike(s, 'oversized');
      const body = decode(data);
      if (body === null) return strike(s, 'not json');
      if (op === OP.HELLO) return onHello(s, body);
      if (!s.helloed) return;
      switch (op) {
        case OP.INTENTS:
          return onIntents(s, body);
        case OP.CHAT: {
          const parsed = ChatInSchema.safeParse(body);
          if (!parsed.success) return strike(s, 'bad chat');
          return handleChat(chatEnv(), member(s), parsed.data);
        }
        case OP.TRADE:
          return onTrade(s, body);
        case OP.SOCIAL: {
          const parsed = SocialInSchema.safeParse(body);
          if (!parsed.success) return strike(s, 'bad social');
          return handleSocial(s, parsed.data);
        }
        case OP.WALLET:
          return onWallet(s);
        case OP.PING: {
          const parsed = PingSchema.safeParse(body);
          if (parsed.success) send(s.uid, OP.PONG, { t: parsed.data.t, serverTick: world.tick });
          return;
        }
        default:
          return strike(s, `unknown op ${op}`);
      }
    },
    loop() {
      loops += 1;
      for (const [uid, at] of pending)
        if (loops - at.loop > NET.pendingJoinLoops && !sessions.has(uid)) pending.delete(uid);
      for (const s of sessions.values()) s.messagesThisLoop = 0;
      if (loops % NET.loopsPerTick === 0) simTick();
      return takeLoop();
    },
    signal(data) {
      const body = decode(data) as Record<string, unknown> | null;
      if (!body || typeof body !== 'object') return 'bad';
      if (body.t === 'kick' && typeof body.uid === 'string') {
        // An accepted join still to arrive is revoked too, or it would come in after the other
        // world's retry and both would hold the character.
        pending.delete(body.uid);
        const s = sessions.get(body.uid);
        if (s) {
          kick(s, 'already_online');
          dropSession(s, true);
        }
        return 'ok';
      }
      if (body.t === 'pm' && typeof body.to === 'string' && typeof body.text === 'string') {
        const s = sessions.get(body.to);
        if (!s || !s.presence) return 'offline';
        const ok = deliverPm(
          chatEnv(),
          { uid: String(body.from), name: String(body.fromName), world: Number(body.fromWorld) },
          member(s),
          cleanText(body.text, 200),
          body.quick === true,
        );
        return ok ? 'ok' : 'offline';
      }
      return 'unknown';
    },
    shutdown() {
      flushTickets();
      saveRows(live());
      for (const s of live()) {
        send(s.uid, OP.KICK, { reason: 'shutdown' });
        try {
          io.writeOnline(s.uid, null);
        } catch {
          // shutting down anyway
        }
      }
      try {
        io.saveWorld({
          hopium: world.economy.hopium,
          recentBossWins: world.economy.recentBossWins,
        });
      } catch {
        // shutting down anyway
      }
      const result: LoopResult = { messages: outbox, kick: [...sessions.keys()] };
      outbox = [];
      return result;
    },
    label() {
      return JSON.stringify({
        game: GAME_ID,
        kind: 'pb_world',
        world: worldNo,
        players: sessions.size,
        max: NET.maxPlayersPerWorld,
        open: occupancy() < NET.maxPlayersPerWorld,
        sim: SIM_VERSION,
      });
    },
    size: () => sessions.size,
    viewOf: (uid) => sessions.get(uid)?.view,
  };
  lastLabel = host.label();
  return host;
}
