/**
 * WP4 UI sounds (docs/audio/SOUND_ARCHITECTURE.md §6 WP4): the `uiDiff` snapshot (interfaces,
 * bank, quests, wallet, dialogue), the error allow-list with copy-drift checks through the real
 * sim, the online chat mapping, and the DOM-free helpers the UI files use (tabs, menu sounds,
 * hover rate limit, the per-channel settings).
 */
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it } from 'vitest';
import { triggerChain } from '../src/audio/catalog';
import type { UiTrigger } from '../src/audio/catalog.ui';
import manifestJson from '../src/audio/sound_manifest.json';
import type { SoundManifest, TriggerCall } from '../src/audio/types';
import {
  chatTriggers,
  ERROR_ALLOW_LIST,
  errorTrigger,
  UI_DISCONNECT,
  uiDiff,
  uiMessageTriggers,
  uiSnapshot,
  type UiSnapshot,
} from '../src/audio/uiTriggers';
import { setUiSoundSink, uiSound } from '../src/audio/uiSound';
import { BlipQueue } from '../src/audio/voiceBlips';
import { BANK } from '../src/config/balance';
import { exchangeFailSound } from '../src/game/onlineExchange';
import type { ChatOut } from '../src/net/protocol';
import { progressQuests } from '../src/sim/quests';
import type { SimEvent } from '../src/sim/state';
import { runTick } from '../src/sim/tick';
import {
  HoverGate,
  menuSoundSerial,
  playBack,
  playMenuClose,
  playMenuSound,
  pressSound,
} from '../src/ui/menuSound';
import {
  channelLevel,
  nudgeChannel,
  scheduleSoundHint,
  SOUND_HINT_DELAY_MS,
  SOUND_HINT_TEXT,
  soundChannels,
  toggleMute,
  type SoundChannel,
  type SoundControls,
} from '../src/ui/settings';
import { tabSwitchSounds } from '../src/ui/sidepanel';
import { content, give, messages, newGame } from './helpers';

const manifest = manifestJson as unknown as SoundManifest;
const claimed = new Set(manifest.sounds.flatMap((s) => s.triggers));
const resolves = (trigger: string) => triggerChain(trigger).some((t) => claimed.has(t));
const names = (calls: TriggerCall[]) => calls.map((c) => c.trigger);
const text = (bytes: Uint8Array) => new TextDecoder().decode(bytes);

function snap(over: Partial<UiSnapshot> = {}): UiSnapshot {
  return {
    iface: null,
    ifaceKey: '',
    quests: {},
    wallet: 0,
    bankQty: 0,
    invQty: 0,
    invStacks: 0,
    dialogue: null,
    ...over,
  };
}

const say = (text: string, kind: 'game' | 'warning' | 'quest' = 'game'): SimEvent => ({
  type: 'message',
  kind,
  text,
});

describe('uiDiff: interfaces', () => {
  const cases: [UiSnapshot['iface'], string, string, string][] = [
    ['bank', 'bank', 'ui.bank_open', 'ui.bank_close'],
    ['terminal', 'terminal:shop_terminal', 'shop.open', 'shop.close'],
    ['exchange', 'exchange', 'ui.exchange_open', 'shop.close'],
    ['build', 'build:hotspot_1', 'ui.build_open', 'ui.menu_close_small'],
  ];
  for (const [iface, key, open, close] of cases) {
    it(`opens and closes the ${iface}`, () => {
      const shut = snap();
      const up = snap({ iface, ifaceKey: key });
      expect(names(uiDiff(shut, up))).toEqual([open]);
      expect(names(uiDiff(up, up))).toEqual([]);
      expect(names(uiDiff(up, shut))).toEqual([close]);
    });
  }

  it('plays only the new open when one interface replaces another, and nothing on the first tick', () => {
    const bank = snap({ iface: 'bank', ifaceKey: 'bank' });
    const shop = snap({ iface: 'terminal', ifaceKey: 'terminal:shop_terminal' });
    expect(names(uiDiff(bank, shop))).toEqual(['shop.open']);
    expect(uiDiff(null, bank)).toEqual([]);
  });

  it('reads the interface from real game state', () => {
    const { state } = newGame();
    const closed = uiSnapshot(state);
    state.player.interface = { kind: 'terminal', shopId: 'shop_terminal' };
    expect(names(uiDiff(closed, uiSnapshot(state)))).toEqual(['shop.open']);
  });
});

describe('uiDiff: bank', () => {
  it('deposits, deposits all and withdraws through the real sim', () => {
    const { state, ctx } = newGame();
    state.player.quests = {}; // the tutorial's steps would add ui.quest_step
    state.player.interface = { kind: 'bank' };
    give(state, 'item_scrap_hash', 3);
    give(state, 'item_warm_hash', 2);
    const slot = state.player.inventory.findIndex((s) => s?.itemId === 'item_scrap_hash');

    let before = uiSnapshot(state);
    let events = runTick(state, ctx, [{ type: 'deposit', slot, qty: 1 }]);
    expect(names(uiDiff(before, uiSnapshot(state), events))).toEqual(['ui.bank_deposit']);

    before = uiSnapshot(state);
    events = runTick(state, ctx, [{ type: 'depositAll' }]);
    expect(names(uiDiff(before, uiSnapshot(state), events))).toEqual(['ui.bank_deposit_all']);

    before = uiSnapshot(state);
    events = runTick(state, ctx, [{ type: 'withdraw', index: 0, qty: 1 }]);
    expect(names(uiDiff(before, uiSnapshot(state), events))).toEqual(['ui.bank_withdraw']);
  });
});

describe('uiDiff: quests', () => {
  it('a new quest is a start (the stinger), not a step', () => {
    const { state, ctx } = newGame();
    const quest = [...ctx.content.quests.values()].find(
      (q) => q.startNpc && q.requires.length === 0,
    )!;
    state.player.quests = {};
    const before = uiSnapshot(state);
    const events: SimEvent[] = [];
    progressQuests(state, ctx, { type: 'talk', npc: quest.startNpc! }, events);
    expect(messages(events)).toContain(`Quest started: ${quest.name}`);
    expect(names(uiDiff(before, uiSnapshot(state), events))).toContain('stg.quest_start');
    expect(names(uiDiff(before, uiSnapshot(state), events))).not.toContain('ui.quest_step');
  });

  it('more steps done is a step; completion is left to the questComplete stinger', () => {
    const a = snap({ quests: { q1: { done: 1, complete: false } } });
    const b = snap({ quests: { q1: { done: 2, complete: false } } });
    const done = snap({ quests: { q1: { done: 3, complete: true } } });
    expect(names(uiDiff(a, b))).toEqual(['ui.quest_step']);
    expect(names(uiDiff(b, b))).toEqual([]);
    expect(names(uiDiff(b, done))).toEqual([]);
  });

  it('a whole quest list appearing at once (an online sync) is silent', () => {
    const quests = { a: { done: 0, complete: false }, b: { done: 2, complete: false } };
    const synced = snap({ quests: { ...quests, c: { done: 5, complete: true } } });
    expect(names(uiDiff(snap(), synced))).toEqual([]);
  });
});

describe('uiDiff: wallet', () => {
  const paid = [say('You lobby the senator. (0.40 Tickets)')];

  it('chimes only on a whole-Ticket gain that this tick explains', () => {
    expect(names(uiDiff(snap({ wallet: 5 }), snap({ wallet: 6 }), paid))).toEqual([
      'ui.wallet_gain',
    ]);
    // Same whole number (the snapshot floors fractions) or a loss: nothing.
    expect(names(uiDiff(snap({ wallet: 5 }), snap({ wallet: 5 }), paid))).toEqual([]);
    expect(names(uiDiff(snap({ wallet: 6 }), snap({ wallet: 5 }), paid))).toEqual([]);
    // A balance sync with nothing to explain it: nothing.
    expect(names(uiDiff(snap({ wallet: 0 }), snap({ wallet: 900 })))).toEqual([]);
    // A quest reward, big.
    const reward: SimEvent[] = [{ type: 'questEarn', name: 'q', amount: 250 }];
    expect(names(uiDiff(snap({ wallet: 0 }), snap({ wallet: 250 }), reward))).toEqual([
      'ui.wallet_gain.big',
    ]);
  });

  it('floors fractional balances', () => {
    const { state } = newGame();
    state.player.currencies.tickets = 5.9;
    expect(uiSnapshot(state).wallet).toBe(5);
  });

  it('a sale plays shop.sell, not the wallet chime; loot is left to the loot sound', () => {
    const { state, ctx } = newGame();
    state.player.quests = {};
    state.player.interface = { kind: 'terminal', shopId: 'shop_terminal' };
    give(state, 'item_scrap_hash', 5);
    const slot = state.player.inventory.findIndex((s) => s?.itemId === 'item_scrap_hash');
    const before = uiSnapshot(state);
    const events = runTick(state, ctx, [{ type: 'sell', slot, qty: 'all' }]);
    expect(uiSnapshot(state).wallet).toBeGreaterThan(before.wallet);
    expect(names(uiDiff(before, uiSnapshot(state), events))).toEqual(['shop.sell']);
    const loot = [say('You loot 12 Tickets.')];
    expect(names(uiDiff(snap({ wallet: 0 }), snap({ wallet: 12 }), loot))).toEqual([]);
  });
});

describe('uiDiff: dialogue voices', () => {
  const line = (key: string, speaker: string, text: string | null) =>
    snap({ dialogue: { key, speaker, text } });

  it('voices each new spoken line once, and never a "Select an Option" menu', () => {
    const a = line('n1:3:0', 'npc_treasurer', 'Mr. President, the reserve holds a meme coin.');
    const calls = uiDiff(snap(), a);
    expect(calls.length).toBeGreaterThan(0);
    expect(new Set(names(calls))).toEqual(new Set(['voice.blip.nervous']));
    expect(uiDiff(a, a)).toEqual([]);
    expect(uiDiff(a, line('n1:3:1', 'npc_treasurer', null))).toEqual([]);
    const reply = uiDiff(a, line('n1:3:2', 'player', 'I will never sell.'));
    expect(new Set(names(reply))).toEqual(new Set(['voice.blip.president']));
  });

  it('with a queue: a line goes to the queue, and closing, a menu or the next line cancels it', () => {
    const queue = new BlipQueue(() => 0);
    const a = line('n1:3:0', 'npc_treasurer', 'Mr. President, the reserve holds a meme coin.');
    expect(uiDiff(snap(), a, [], queue)).toEqual([]);
    const full = queue.pending;
    expect(full).toBeGreaterThan(1);
    // The same line next tick changes nothing.
    uiDiff(a, a, [], queue);
    expect(queue.pending).toBe(full);
    // The box closes: the rest of the line stops.
    uiDiff(a, snap(), [], queue);
    expect(queue.pending).toBe(0);
    // A "Select an Option" menu after a line silences it too.
    uiDiff(snap(), a, [], queue);
    uiDiff(a, line('n1:3:1', 'npc_treasurer', null), [], queue);
    expect(queue.pending).toBe(0);
    // The next line replaces the last one.
    uiDiff(snap(), a, [], queue);
    uiDiff(a, line('n1:3:2', 'player', 'No.'), [], queue);
    expect(queue.pending).toBe(1);
  });

  it('reads the speaker and text from real dialogue state', () => {
    const { state } = newGame();
    const npc = state.zone.npcs[0];
    state.player.dialogue = { npcId: npc.id, line: 0, lines: ['Hello there, welcome.'] };
    const s = uiSnapshot(state);
    expect(s.dialogue).toEqual({
      key: `${npc.id}:1:0`,
      speaker: npc.defId,
      text: 'Hello there, welcome.',
    });
    state.player.dialogue.lines = [{ player: 'Thanks.' }];
    expect(uiSnapshot(state).dialogue?.speaker).toBe('player');
  });
});

describe('error allow-list (copy drift through the real sim)', () => {
  it('not enough Tickets → shop.denied', () => {
    const { state, ctx } = newGame();
    state.player.interface = { kind: 'terminal', shopId: 'shop_terminal' };
    state.player.currencies.tickets = 0;
    const events = runTick(state, ctx, [{ type: 'buy', itemId: 'item_rounds', qty: 1 }]);
    expect(names(uiMessageTriggers(events))).toEqual(['shop.denied']);
  });

  it('a purchase → shop.buy', () => {
    const { state, ctx } = newGame();
    state.player.interface = { kind: 'terminal', shopId: 'shop_terminal' };
    state.player.currencies.tickets = 100;
    const events = runTick(state, ctx, [{ type: 'buy', itemId: 'item_rounds', qty: 1 }]);
    expect(names(uiMessageTriggers(events))).toEqual(['shop.buy']);
  });

  it('a full bank, and no room to withdraw → ui.error', () => {
    const { state, ctx } = newGame();
    state.player.interface = { kind: 'bank' };
    state.player.bank = Array.from({ length: BANK.slots }, (_, i) => ({
      itemId: `filler_${i}`,
      qty: 1,
    }));
    give(state, 'item_scrap_hash', 1);
    const slot = state.player.inventory.findIndex((s) => s?.itemId === 'item_scrap_hash');
    let events = runTick(state, ctx, [{ type: 'deposit', slot, qty: 1 }]);
    expect(messages(events)).toContain('Your bank is full.');
    expect(names(uiMessageTriggers(events))).toEqual(['ui.error']);

    state.player.bank = [{ itemId: 'item_scrap_hash', qty: 5 }];
    state.player.inventory.fill({ itemId: 'item_warm_hash', qty: 1 });
    events = runTick(state, ctx, [{ type: 'withdraw', index: 0, qty: 1 }]);
    expect(messages(events)).toContain("You don't have enough inventory space.");
    expect(names(uiMessageTriggers(events))).toEqual(['ui.error']);
  });

  it('a level requirement and a full inventory on unequip → ui.error', () => {
    const { state, ctx } = newGame();
    const gated = [...content().items.values()].find(
      (i) => i.equip && i.requires.some((r) => r.level > 1),
    )!;
    give(state, gated.id, 1);
    const slot = state.player.inventory.findIndex((s) => s?.itemId === gated.id);
    let events = runTick(state, ctx, [{ type: 'equip', slot }]);
    expect(messages(events).some((t) => /^You need a .+ level of \d+/.test(t))).toBe(true);
    expect(names(uiMessageTriggers(events))).toEqual(['ui.error']);

    const worn = Object.entries(state.player.equipment).find(([, s]) => s !== null);
    if (worn) {
      state.player.inventory.fill({ itemId: 'item_warm_hash', qty: 1 });
      events = runTick(state, ctx, [{ type: 'unequip', slot: worn[0] as never }]);
      expect(messages(events)).toContain('You need a free inventory slot.');
      expect(names(uiMessageTriggers(events))).toEqual(['ui.error']);
    }
  });

  it("I can't reach that! → ui.error", () => {
    const { state, ctx } = newGame();
    const npc = state.zone.npcs[0];
    state.player.pos = { x: npc.x + 12, y: npc.y + 12 };
    state.player.path = [];
    state.player.action = { targetId: npc.id, action: 'Talk-to', nextAttemptTick: null };
    const events = runTick(state, ctx, []);
    expect(messages(events)).toContain("I can't reach that!");
    expect(names(uiMessageTriggers(events))).toEqual(['ui.error']);
  });

  it('plays at most one refusal per tick and ignores other chat kinds', () => {
    const events = [
      say("I can't reach that!"),
      say('Not enough Tickets.'),
      say('Your bank is full.'),
    ];
    expect(names(uiMessageTriggers(events))).toEqual(['ui.error']);
    expect(uiMessageTriggers([say('Not enough Tickets.', 'quest')])).toEqual([]);
    expect(errorTrigger('Nothing interesting happens.')).toBeNull();
  });

  it('only uses triggers that resolve to a sound', () => {
    for (const [, trigger] of ERROR_ALLOW_LIST) expect(resolves(trigger)).toBe(true);
    expect(resolves(UI_DISCONNECT)).toBe(true);
  });
});

describe('online chat (ChatOut) → sounds', () => {
  const trade = (text: string): ChatOut => ({ ch: 'trade', from: '', text });
  const system = (text: string): ChatOut => ({ ch: 'system', text });

  it('maps PMs, trade notices and friends', () => {
    expect(names(chatTriggers({ ch: 'pm_in', from: 'Ann', text: 'hi' }))).toEqual([
      'ui.chat_pm_in',
    ]);
    expect(names(chatTriggers({ ch: 'pm_out', to: 'Ann', text: 'hi' }))).toEqual([
      'ui.chat_pm_send',
    ]);
    expect(names(chatTriggers(trade('Ann wishes to trade with you.')))).toEqual([
      'ui.trade_request',
    ]);
    expect(names(chatTriggers(trade('Accepted trade.')))).toEqual(['ui.trade_complete']);
    expect(names(chatTriggers(trade('Other player declined trade.')))).toEqual([
      'ui.trade_declined',
    ]);
    expect(names(chatTriggers(trade('Other player has modified their offer.')))).toEqual([
      'ui.trade_modified',
    ]);
    expect(names(chatTriggers(system('Ann has logged in.')))).toEqual(['ui.friend_login']);
    expect(names(chatTriggers(system('Ann has logged out.')))).toEqual(['ui.friend_logout']);
  });

  it("is silent for others' public chat and plays a click for your own", () => {
    const line: ChatOut = { ch: 'public', from: 'Ann', text: 'gm', id: 'p7' };
    expect(chatTriggers(line, 'p1')).toEqual([]);
    expect(names(chatTriggers(line, 'p7'))).toEqual(['ui.chat_send']);
    expect(chatTriggers(system('Welcome to world 3.'))).toEqual([]);
  });

  it('matches the server copy (copy drift)', () => {
    const trades = text(readFileSync('src/server/trade.ts'));
    for (const text of [
      'wishes to trade with you.',
      "'Accepted trade.'",
      "'Other player declined trade.'",
      "'Other player has modified their offer.'",
      "'Sending trade offer...'",
    ])
      expect(trades).toContain(text);
    const host = text(readFileSync('src/server/host.ts'));
    expect(host).toContain('has logged in.');
    expect(host).toContain('has logged out.');
  });
});

describe('UI helpers', () => {
  const heard: string[] = [];
  const listen = () => {
    heard.length = 0;
    setUiSoundSink((t) => heard.push(t));
  };
  afterEach(() => setUiSoundSink(null));

  it('a side tab clicks on a change, not on the first select or the open tab', () => {
    expect(tabSwitchSounds('', 'combat')).toBe(false);
    expect(tabSwitchSounds('combat', 'combat')).toBe(false);
    expect(tabSwitchSounds('combat', 'inventory')).toBe(true);
  });

  it('rate-limits hover ticks and never repeats one on the same element', () => {
    const gate = new HoverGate(100);
    const a = {};
    const b = {};
    expect(gate.allow(a, 0)).toBe(true);
    expect(gate.allow(a, 500)).toBe(false); // same element again
    expect(gate.allow(b, 520)).toBe(true);
    expect(gate.allow(a, 560)).toBe(false); // too soon after b
    expect(gate.allow(b, 700)).toBe(true);
    gate.reset();
    expect(gate.allow(b, 900)).toBe(true);
  });

  it('a button that opens a menu plays the menu sound only; Back quiets the close it causes', () => {
    listen();
    pressSound('ui.button', () => playMenuSound('ui.menu_open'));
    expect(heard).toEqual(['ui.menu_open']);
    listen();
    pressSound('ui.button', () => {});
    expect(heard).toEqual(['ui.button']);
    listen();
    pressSound('ui.back', () => playMenuClose());
    expect(heard).toEqual(['ui.back']);
    listen();
    const serial = menuSoundSerial();
    playBack(0);
    playMenuClose('ui.menu_close', 1000);
    expect(heard).toEqual(['ui.back', 'ui.menu_close']);
    expect(menuSoundSerial()).toBe(serial + 2);
    listen();
    pressSound(false, () => {});
    expect(heard).toEqual([]);
  });

  it('a press whose action makes any sound of its own skips the button click', () => {
    listen();
    pressSound('ui.click', () => uiSound('ui.select')); // a context-menu "Use"
    expect(heard).toEqual(['ui.select']);
    listen();
    pressSound('ui.button', () => uiSound('ui.toggle_off'));
    expect(heard).toEqual(['ui.toggle_off']);
    listen();
    // A close quieted by a recent Back still answers the press.
    playBack(5000);
    heard.length = 0;
    pressSound('ui.button', () => playMenuClose('ui.menu_close', 5100));
    expect(heard).toEqual([]);
  });

  it('one press that closes two menus plays one close; separate presses play both', () => {
    listen();
    playMenuClose('ui.menu_close', 20_000);
    playMenuClose('ui.menu_close', 20_001);
    expect(heard).toEqual(['ui.menu_close']);
    playMenuClose('ui.menu_close', 20_500);
    playMenuSound('ui.menu_open', 20_501);
    expect(heard).toEqual(['ui.menu_close', 'ui.menu_close', 'ui.menu_open']);
  });

  it('online exchange failures pick denied, soft or hard error sounds', () => {
    expect(exchangeFailSound('insufficient_tickets')).toBe('shop.denied');
    expect(exchangeFailSound('verse_daily_cap')).toBe('shop.denied');
    expect(exchangeFailSound('timeout')).toBe('ui.error_soft');
    expect(exchangeFailSound('boom')).toBe('ui.error');
  });
});

describe('per-channel sound settings', () => {
  function fakeControls(perChannel = true) {
    const levels: Record<SoundChannel, number> = {
      master: 0.5,
      music: 0.6,
      ambience: 0.7,
      sfx: 0.9,
      voice: 0.9,
    };
    const previews: (SoundChannel | undefined)[] = [];
    const c: SoundControls & { previews: typeof previews; isMuted: boolean } = {
      previews,
      isMuted: false,
      get volume() {
        return levels.master;
      },
      get muted() {
        return this.isMuted;
      },
      step: 0.1,
      setVolume: (v) => (levels.master = v),
      setMuted(m) {
        this.isMuted = m;
      },
      onChange: () => {},
      preview: (ch) => previews.push(ch),
      ...(perChannel
        ? {
            level: (ch: SoundChannel) => levels[ch],
            setLevel: (ch: SoundChannel, v: number) => (levels[ch] = v),
          }
        : {}),
    };
    return c;
  }
  afterEach(() => setUiSoundSink(null));

  it('offers four channels with the overhaul controls, master only without', () => {
    expect(soundChannels(fakeControls())).toEqual(['master', 'music', 'sfx', 'voice', 'ambience']);
    expect(soundChannels(fakeControls(false))).toEqual(['master']);
  });

  it('steps a channel, clamps it, unmutes and previews that channel', () => {
    const c = fakeControls();
    c.setMuted(true);
    expect(nudgeChannel(c, 'music', 1)).toBe(true);
    expect(channelLevel(c, 'music')).toBe(0.7);
    expect(c.muted).toBe(false);
    expect(c.previews).toEqual(['music']);
    expect(nudgeChannel(c, 'sfx', 1)).toBe(true);
    expect(nudgeChannel(c, 'sfx', 1)).toBe(false); // already at 100%
    expect(channelLevel(c, 'sfx')).toBe(1);
    expect(nudgeChannel(c, 'master', -1)).toBe(true);
    expect(c.volume).toBe(0.4);
    expect(c.previews).toEqual(['music', 'sfx', 'master']);
  });

  it('a controller player whose sound never started gets a one-time hint after 5 s', () => {
    const run = (state: string, pad: boolean) => {
      const shown: string[] = [];
      let timer: { fn: () => void; ms: number } | null = null;
      scheduleSoundHint({
        contextState: () => state,
        padConnected: () => pad,
        show: (t) => shown.push(t),
        setTimer: (fn, ms) => (timer = { fn, ms }),
      });
      expect(timer!.ms).toBe(SOUND_HINT_DELAY_MS);
      expect(shown).toEqual([]);
      timer!.fn();
      return shown;
    };
    expect(SOUND_HINT_DELAY_MS).toBe(5000);
    expect(run('suspended', true)).toEqual([SOUND_HINT_TEXT]);
    expect(run('none', true)).toEqual([SOUND_HINT_TEXT]);
    expect(run('running', true)).toEqual([]);
    expect(run('suspended', false)).toEqual([]);
    expect(() =>
      scheduleSoundHint({
        contextState: () => {
          throw new Error('x');
        },
        padConnected: () => true,
        show: () => {},
        setTimer: (fn) => fn(),
      }),
    ).not.toThrow();
  });

  it('mute plays toggle_off before muting and toggle_on after unmuting', () => {
    const c = fakeControls();
    const heard: [UiTrigger, boolean][] = [];
    setUiSoundSink((t) => heard.push([t, c.muted]));
    toggleMute(c);
    toggleMute(c);
    expect(heard).toEqual([
      ['ui.toggle_off', false],
      ['ui.toggle_on', false],
    ]);
  });
});
