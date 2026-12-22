/**
 * UI sounds that come from game state rather than a DOM handler (docs/audio/SOUND_ARCHITECTURE.md
 * §2.2, §2.15, WP4). All pure:
 *
 * - `uiSnapshot(state)` captures what the UI sounds compare, once per shown tick.
 * - `uiDiff(prev, next, events)` → `TriggerCall[]`: interface open/close (bank, terminal,
 *   exchange, build), bank deposit/withdraw, quest start vs step, a whole-Ticket wallet gain,
 *   dialogue voice blips, plus `uiMessageTriggers(events)`.
 * - `uiMessageTriggers(events)`: shop buy/sell and the error allow-list (`ui.error`,
 *   `ui.error_soft`, `shop.denied`). Every pattern is pinned by a copy-drift test that runs the
 *   real sim (tests/audio-ui.test.ts).
 * - `chatTriggers(c)`: the online chat channel (PMs, trade notices, friends logging in and out).
 *
 * The DOM side (buttons, tabs, menus, dialogue clicks) calls `uiSound()` itself (uiSound.ts).
 */
import type { ChatOut } from '../net/protocol';
import type { GameState, OpenInterface, SimEvent } from '../sim/state';
import type { UiTrigger } from './catalog.ui';
import { UI_SOUNDS } from './config';
import type { TriggerCall } from './types';
import { PLAYER_VOICE, voiceLine, type BlipQueue } from './voiceBlips';

const WALLET_BIG_TICKETS = UI_SOUNDS.walletBigTickets;
const QUEST_SYNC_COUNT = UI_SOUNDS.questSyncCount;
const DEPOSIT_ALL_STACKS = UI_SOUNDS.depositAllStacks;

/** `main.ts` plays this when the world kicks the player (`kicked`), via `audio.ui()`. */
export const UI_DISCONNECT: UiTrigger = 'ui.disconnect';

export interface UiDialogueSnap {
  /** `npcId:lines:line`, the same key DialogueBox uses. */
  key: string;
  /** NPC def id, or `PLAYER_VOICE` for the player's own reply. */
  speaker: string;
  /** The spoken text; null for a "Select an Option" menu. */
  text: string | null;
}

export interface UiSnapshot {
  iface: OpenInterface['kind'] | null;
  /** Kind plus shop or build target, so switching shops reads as close + open. */
  ifaceKey: string;
  /** Quest id → completed step count and completion. */
  quests: Record<string, { done: number; complete: boolean }>;
  /** Whole Tickets in the wallet. */
  wallet: number;
  bankQty: number;
  invQty: number;
  invStacks: number;
  dialogue: UiDialogueSnap | null;
}

export function uiSnapshot(state: GameState): UiSnapshot {
  const p = state.player;
  const iface = p.interface;
  const quests: UiSnapshot['quests'] = {};
  for (const [id, q] of Object.entries(p.quests))
    quests[id] = { done: q.done.length, complete: q.complete };
  let invQty = 0;
  let invStacks = 0;
  for (const s of p.inventory) {
    if (!s) continue;
    invQty += s.qty;
    invStacks++;
  }
  return {
    iface: iface?.kind ?? null,
    ifaceKey: !iface
      ? ''
      : iface.kind === 'terminal'
        ? `terminal:${iface.shopId}`
        : iface.kind === 'build'
          ? `build:${iface.targetId}`
          : iface.kind,
    quests,
    wallet: Math.floor(p.currencies.tickets),
    bankQty: p.bank.reduce((n, s) => n + s.qty, 0),
    invQty,
    invStacks,
    dialogue: dialogueSnap(state),
  };
}

function dialogueSnap(state: GameState): UiDialogueSnap | null {
  const d = state.player.dialogue;
  const line = d?.lines[d.line];
  if (!d || line === undefined) return null;
  const key = `${d.npcId}:${d.lines.length}:${d.line}`;
  const npcDef = state.zone.npcs.find((n) => n.id === d.npcId)?.defId ?? d.npcId;
  if (typeof line === 'string') return { key, speaker: npcDef, text: line };
  if ('options' in line) return { key, speaker: npcDef, text: null };
  return { key, speaker: PLAYER_VOICE, text: line.player };
}

const OPEN: Record<OpenInterface['kind'], UiTrigger> = {
  bank: 'ui.bank_open',
  terminal: 'shop.open',
  exchange: 'ui.exchange_open',
  build: 'ui.build_open',
};
const CLOSE: Record<OpenInterface['kind'], UiTrigger> = {
  bank: 'ui.bank_close',
  terminal: 'shop.close',
  exchange: 'shop.close',
  build: 'ui.menu_close_small',
};

const ui = (trigger: string, extra?: Omit<TriggerCall, 'trigger'>): TriggerCall => ({
  trigger,
  self: true,
  ...extra,
});

/**
 * The UI sounds between two snapshots, plus `uiMessageTriggers(events)`. `prev` null (the first
 * tick, or after the audio system restarts) gives only the message sounds.
 *
 * Dialogue voices: with a `voice` queue, a new spoken line goes to the queue (which plays it one
 * blip per frame) and a closed box, a "Select an Option" menu or a new line cancels what is left
 * of the last one. Without it, the line's blips are returned with their delays.
 */
export function uiDiff(
  prev: UiSnapshot | null,
  next: UiSnapshot,
  events: readonly SimEvent[] = [],
  voice?: BlipQueue,
): TriggerCall[] {
  const calls = uiMessageTriggers(events);
  if (!prev) return calls;

  // Interfaces: a switch from one to another plays only the new one's open.
  if (prev.ifaceKey !== next.ifaceKey) {
    if (next.iface) calls.push(ui(OPEN[next.iface]));
    else if (prev.iface) calls.push(ui(CLOSE[prev.iface]));
  } else if (next.iface === 'bank') {
    if (next.bankQty > prev.bankQty) {
      const emptied = prev.invStacks - next.invStacks;
      calls.push(ui(emptied >= DEPOSIT_ALL_STACKS ? 'ui.bank_deposit_all' : 'ui.bank_deposit'));
    } else if (next.bankQty < prev.bankQty) {
      calls.push(ui('ui.bank_withdraw'));
    }
  }

  // Quests: a new entry is a start (the stinger); more steps done on an open quest is a step.
  // Completion is `stg.quest_complete`, from the questComplete event (triggers.ts).
  const started = Object.keys(next.quests).filter((id) => !prev.quests[id]);
  if (started.length > 0 && started.length < QUEST_SYNC_COUNT) {
    calls.push(ui('stg.quest_start'));
  } else if (started.length === 0) {
    const stepped = Object.entries(next.quests).some(([id, q]) => {
      const before = prev.quests[id];
      return before && q.done > before.done && !q.complete;
    });
    if (stepped) calls.push(ui('ui.quest_step'));
  }

  // Wallet: a whole-Ticket gain that something this tick explains (a reward, a paid favor).
  // Sales, loot and exchanges have their own sounds; an unexplained jump is a balance sync.
  const gain = next.wallet - prev.wallet;
  if (gain > 0 && walletGainExplained(events)) {
    calls.push(ui(gain >= WALLET_BIG_TICKETS ? 'ui.wallet_gain.big' : 'ui.wallet_gain'));
  }

  // Dialogue: each new spoken line gets its gibberish voice; leaving a line silences the rest.
  const line = next.dialogue;
  if (line?.key !== prev.dialogue?.key) {
    voice?.cancel();
    if (line?.text) {
      const blips = voiceLine(line.speaker, line.text);
      if (voice) voice.say(blips);
      else calls.push(...blips);
    }
  }
  return calls;
}

const BUY = /^You buy .+ for .+\.$/;
const SELL = /^You sell .+ for .+\.$/;
const LOOT_TICKETS = /^You loot [\d,]+ Tickets?\.$/;
const EXCHANGE = /^You exchange [\d,]+ Tickets for /;

function walletGainExplained(events: readonly SimEvent[]): boolean {
  let explained = false;
  for (const e of events) {
    if (e.type === 'questEarn') explained = true;
    if (e.type !== 'message') continue;
    if (SELL.test(e.text) || LOOT_TICKETS.test(e.text) || EXCHANGE.test(e.text)) return false;
    if (/\bTickets?\b/.test(e.text)) explained = true;
  }
  return explained;
}

/**
 * Game messages that mean "no": exact texts or patterns → trigger. Order matters (first match).
 * Each entry is reproduced through the real sim in tests/audio-ui.test.ts (copy drift).
 */
export const ERROR_ALLOW_LIST: readonly [string | RegExp, UiTrigger][] = [
  // Not enough Tickets, or the shop refuses the deal.
  ['Not enough Tickets.', 'shop.denied'],
  ["You don't have enough Tickets.", 'shop.denied'],
  ["You've hit today's Ticket limit.", 'shop.denied'],
  [/^You need a full pack of \d+\.$/, 'shop.denied'],
  ['Worth 0 Tickets', 'shop.denied'],
  // Hard refusals.
  ["I can't reach that!", 'ui.error'],
  ['Your bank is full.', 'ui.error'],
  ["You don't have enough inventory space.", 'ui.error'],
  ['You need a free inventory slot.', 'ui.error'],
  [/^You need an? .+ level of \d+/, 'ui.error'],
  [/^You need a higher .+ level/, 'ui.error'],
  // Soft refusals.
  [/^Your inventory is full, so the .+ (lands at your feet|goes to your bank)\.$/, 'ui.error_soft'],
  ['That item is waiting on a sale.', 'ui.error_soft'],
  ['Someone else is fighting that.', 'ui.error_soft'],
  ['The Terminal is offline. Try again in a moment.', 'ui.error_soft'],
];

/** The allow-listed trigger for one message text, or null. */
export function errorTrigger(text: string): UiTrigger | null {
  for (const [pattern, trigger] of ERROR_ALLOW_LIST) {
    if (typeof pattern === 'string' ? text === pattern : pattern.test(text)) return trigger;
  }
  return null;
}

/** Shop buy/sell and at most one refusal sound per tick, from the player's own messages. */
export function uiMessageTriggers(events: readonly SimEvent[]): TriggerCall[] {
  const calls: TriggerCall[] = [];
  let shop: TriggerCall | null = null;
  let error: TriggerCall | null = null;
  for (const e of events) {
    if (e.type !== 'message' || (e.kind !== 'game' && e.kind !== 'warning')) continue;
    if (!shop && BUY.test(e.text)) shop = ui('shop.buy');
    else if (!shop && SELL.test(e.text)) shop = ui('shop.sell');
    else if (!error) {
      const t = errorTrigger(e.text);
      if (t) error = ui(t);
    }
  }
  if (shop) calls.push(shop);
  if (error) calls.push(error);
  return calls;
}

/** Trade notices (server/trade.ts) → trigger. */
const TRADE_NOTICES: readonly [string | RegExp, UiTrigger][] = [
  [/ wishes to trade with you\.$/, 'ui.trade_request'],
  ['Accepted trade.', 'ui.trade_complete'],
  ['Other player declined trade.', 'ui.trade_declined'],
  ['Other player has modified their offer.', 'ui.trade_modified'],
  ['Sending trade offer...', 'ui.pending'],
  [/^You don't have enough inventory space for this trade\.$/, 'ui.error_soft'],
  [/^Other player doesn't have enough inventory space for this trade\.$/, 'ui.error_soft'],
  ["You can't trade that item.", 'ui.error_soft'],
  ["You're already trading.", 'ui.error_soft'],
  ['Other player is busy at the moment.', 'ui.error_soft'],
  ['That player is too far away.', 'ui.error_soft'],
  ['That item is waiting on a sale.', 'ui.error_soft'],
];

/** Friend notices (server/host.ts) → trigger. */
const SYSTEM_NOTICES: readonly [RegExp, UiTrigger][] = [
  [/ has logged in\.$/, 'ui.friend_login'],
  [/ has logged out\.$/, 'ui.friend_logout'],
];

function match(text: string, table: readonly [string | RegExp, UiTrigger][]): UiTrigger | null {
  for (const [pattern, trigger] of table) {
    if (typeof pattern === 'string' ? text === pattern : pattern.test(text)) return trigger;
  }
  return null;
}

/**
 * One online chat line → its sound. Others' public chat is silent (a busy world would chatter);
 * your own public line (`id` = your entity id) plays the send click.
 */
export function chatTriggers(c: ChatOut, selfId?: string): TriggerCall[] {
  let t: UiTrigger | null = null;
  switch (c.ch) {
    case 'pm_in':
      t = 'ui.chat_pm_in';
      break;
    case 'pm_out':
      t = 'ui.chat_pm_send';
      break;
    case 'public':
      t = selfId !== undefined && c.id === selfId ? 'ui.chat_send' : null;
      break;
    case 'trade':
      t = match(c.text, TRADE_NOTICES);
      break;
    case 'system':
      t = match(c.text, SYSTEM_NOTICES);
      break;
  }
  return t ? [ui(t)] : [];
}
