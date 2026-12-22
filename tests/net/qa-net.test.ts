/** Regressions for the online QA findings NET-7 to NET-21 (NET-3 to NET-6: faults.test.ts). */
import { describe, expect, it } from 'vitest';
import { CHAT_NET, NET, TICK_MS, TRADE } from '../../src/config/balance';
import { OP, PROTOCOL_VERSION } from '../../src/net/protocol';
import { SIM_VERSION } from '../../src/net/simVersion';
import type { EconomyResult } from '../../src/server/host';
import { countItem } from '../../src/sim/inventory';
import { fakeIO, testWorld, type FakeIO } from './helpers';

type World = ReturnType<typeof testWorld>;
const PICK = 'item_pick_rusty';
const ROUNDS = 'item_rounds';

const chat = (w: World, uid: string) => w.take(uid, OP.CHAT_OUT).map((m) => m.body);
const texts = (w: World, uid: string) => chat(w, uid).map((b) => String(b.text));
const view = (w: World, uid: string) => w.host.viewOf(uid)!;
const has = (w: World, uid: string, item: string) => countItem(view(w, uid).player.inventory, item);
const storedPlayer = (io: FakeIO, uid: string) =>
  (
    io.storage.get(uid)!.data as {
      player: { inventory: ({ itemId: string; qty: number } | null)[] };
    }
  ).player;
const kickSignal = (uid: string) => JSON.stringify({ t: 'kick', uid });

function twoWorlds() {
  const io = fakeIO();
  const w1 = testWorld({ io, worldNo: 1, matchId: 'm1' });
  const w2 = testWorld({ io, worldNo: 2, matchId: 'm2' });
  io.signalHandler = (id, data) =>
    id === 'm1' ? w1.host.signal(data) : id === 'm2' ? w2.host.signal(data) : null;
  return { io, w1, w2 };
}

describe('NET-13: a hub sale or buy without an answer', () => {
  /** A hub that answers a repeated key with the first answer, and can lose answers. */
  function shop(tickets = 0) {
    const w = testWorld();
    const io = w.io;
    const done = new Map<string, EconomyResult>();
    const hub = { paid: 0, spent: 0, lose: false, down: false, refuse: null as string | null };
    const call = (key: string, run: () => EconomyResult): EconomyResult => {
      if (hub.down) throw new Error('no connection');
      if (hub.refuse) return { error: hub.refuse };
      const answer = done.get(key) ?? run();
      done.set(key, answer);
      if (hub.lose) throw new Error('connection reset');
      return answer;
    };
    const add = (n: number) => {
      io.balances.set('a', (io.balances.get('a') ?? 0) + n);
      return { balance: io.balances.get('a')! };
    };
    io.sellItem = (_who, _shop, _item, packs, key) =>
      call(key, () => ((hub.paid += packs), { ...add(packs), credited: packs }));
    io.spendTickets = (_who, _shop, _item, packs, key) =>
      call(key, () => ((hub.spent += 10 * packs), add(-10 * packs)));
    io.balances.set('a', tickets);
    w.join('a');
    view(w, 'a').player.interface = { kind: 'terminal', shopId: 'shop_terminal' };
    view(w, 'a').player.inventory[0] = { itemId: PICK, qty: 1 };
    let seq = 0;
    const act = (intent: unknown) => {
      w.send('a', OP.INTENTS, { seq: ++seq, intents: [intent] });
      w.ticks(1);
    };
    return { w, io, hub, act };
  }
  const sell = { type: 'sell', slot: 0, qty: 1 };
  const buy = { type: 'buy', itemId: ROUNDS, qty: 1 };

  it('a paid sale whose answer was lost is paid once, and the item goes', () => {
    const { w, io, hub, act } = shop();
    hub.lose = true;
    act(sell);
    expect(hub.paid).toBe(1);
    expect(has(w, 'a', PICK)).toBe(1);
    // Neither a second sale nor a drop may use the item meanwhile.
    act(sell);
    act({ type: 'dropItem', slot: 0 });
    expect([hub.paid, has(w, 'a', PICK)]).toEqual([1, 1]);
    hub.lose = false;
    w.ticks(NET.orderRetryTicks + 1);
    expect([hub.paid, has(w, 'a', PICK)]).toEqual([1, 0]);
    expect(view(w, 'a').player.currencies.tickets).toBe(1);
    expect(countItem(storedPlayer(io, 'a').inventory, PICK)).toBe(0);
    // The shop works again.
    view(w, 'a').player.inventory[0] = { itemId: PICK, qty: 1 };
    act(sell);
    expect([hub.paid, has(w, 'a', PICK)]).toEqual([2, 0]);
  });

  it('a sale the hub never got goes through on the retry; one it refuses gives the item back', () => {
    for (const refuse of [null, 'daily_ticket_cap']) {
      const { w, hub, act } = shop();
      hub.down = true;
      act(sell);
      hub.down = false;
      hub.refuse = refuse;
      w.ticks(NET.orderRetryTicks + 1);
      expect([hub.paid, has(w, 'a', PICK)]).toEqual(refuse ? [0, 1] : [1, 0]);
      expect(view(w, 'a').player.ledger.sale).toBeNull();
    }
  });

  it('a paid buy whose answer was lost still arrives, once', () => {
    const { w, hub, act } = shop(100);
    hub.lose = true;
    act(buy);
    expect([hub.spent, has(w, 'a', ROUNDS)]).toEqual([10, 0]);
    hub.lose = false;
    w.ticks(NET.orderRetryTicks + 1);
    const got = has(w, 'a', ROUNDS);
    expect(got).toBeGreaterThan(0);
    w.ticks(NET.orderRetryTicks * 3);
    expect([hub.spent, has(w, 'a', ROUNDS)]).toEqual([10, got]);
    expect(view(w, 'a').player.currencies.tickets).toBe(90);
  });

  it('the open order survives a logout, a crash and another world', () => {
    const { w, io, hub, act } = shop();
    hub.lose = true;
    act(sell); // saved in the same tick; world 1 dies here
    expect(countItem(storedPlayer(io, 'a').inventory, PICK)).toBe(1);
    expect(w.host.size()).toBe(1);
    io.online.clear();
    hub.lose = false;
    const next = testWorld({ io, worldNo: 2, matchId: 'm2' });
    next.join('a', 'a', true, 'sid-new');
    next.ticks(1);
    expect([hub.paid, has(next, 'a', PICK)]).toEqual([1, 0]);
  });

  it('a closed hub session keeps the order for the next one', () => {
    const { w, hub, act } = shop();
    hub.lose = true;
    act(sell);
    hub.lose = false;
    hub.refuse = 'session_closed';
    w.ticks(NET.orderRetryTicks + 1);
    expect(w.kicked).toEqual(['a']);
    hub.refuse = null;
    w.join('a', 'a', true, 'sid-new');
    w.ticks(1);
    expect([hub.paid, has(w, 'a', PICK)]).toEqual([1, 0]);
  });
});

describe('NET-7: names longer than a nameplate, and Citizens', () => {
  function harassed() {
    const w = testWorld();
    w.io.users.set('other', 'harasser_lon');
    w.join('v', 'Victim');
    w.join('h', 'harasser_long_name');
    w.join('s', 'staff_1'); // reserved: shows as a Citizen
    for (const u of ['v', 'h', 's']) w.take(u);
    return w;
  }
  const plate = (w: World, uid: string) => view(w, uid).player.displayName!;

  it('Ignore on the player in view ignores that player, never a namesake', () => {
    const w = harassed();
    for (const uid of ['h', 's'])
      w.send('v', OP.SOCIAL, { op: 'addIgnore', name: plate(w, uid), id: `p:${uid}` });
    w.flush();
    const ignores = view(w, 'v').player.social.ignores;
    expect(ignores.map((i) => i.id)).toEqual(['h', 's']);
    // A name the nameplate hides stays hidden in the list.
    expect(ignores.map((i) => i.name)).toEqual(['harasser_long_name', plate(w, 's')]);
    w.take('v');
    w.send('h', OP.CHAT, { ch: 'public', text: 'hello victim' });
    w.flush();
    expect(texts(w, 'v')).not.toContain('hello victim');
  });

  it('a nameplate alone finds the player who shows it', () => {
    const w = harassed();
    w.send('v', OP.SOCIAL, { op: 'addIgnore', name: plate(w, 's') });
    w.flush();
    expect(view(w, 'v').player.social.ignores.map((i) => i.id)).toEqual(['s']);
  });

  it('a player who is gone is not swapped for a namesake', () => {
    const w = harassed();
    w.send('v', OP.SOCIAL, { op: 'addIgnore', name: 'harasser_lon', id: 'p:gone' });
    w.flush();
    expect(view(w, 'v').player.social.ignores).toEqual([]);
  });

  it('private messages reach a long name here and in another world, and can be answered', () => {
    const { w1, w2 } = twoWorlds();
    w1.join('a', 'Alice');
    w1.join('l', 'long_name_player_one');
    w2.join('m', 'another_long_name');
    for (const [w, uid] of [
      [w1, 'a'],
      [w1, 'l'],
      [w2, 'm'],
    ] as const)
      w.take(uid);
    w1.send('a', OP.CHAT, { ch: 'pm', to: 'long_name_player_one', text: 'hi there' });
    w1.send('l', OP.CHAT, { ch: 'pm', to: 'another_long_name', text: 'over there?' });
    w1.flush();
    w2.flush();
    expect(texts(w1, 'l')).toContain('hi there');
    expect(texts(w2, 'm')).toContain('over there?');
    w2.send('m', OP.CHAT, { ch: 'reply', text: 'yes, here' });
    w2.flush();
    w1.flush();
    expect(texts(w1, 'l')).toContain('yes, here');
  });

  it('does not tell anyone a hidden username', () => {
    const w = harassed();
    w.send('v', OP.CHAT, { ch: 'pm', to: 'staff_1', text: 'is it you' });
    w.flush();
    expect(texts(w, 's')).not.toContain('is it you');
  });
});

describe('NET-8: a nameplate belongs to the account with that username', () => {
  const name = (w: World, uid: string) => view(w, uid).player.displayName;

  it('a longer username does not get it, whoever comes first', () => {
    const w = testWorld();
    w.io.users.set('real', 'whalesatoshi');
    w.join('fake', 'whalesatoshi_2');
    expect(name(w, 'fake')).toMatch(/^Citizen \d{4}$/);
    w.join('real', 'whalesatoshi');
    expect(name(w, 'real')).toBe('whalesatoshi');
  });

  it('gives it back when the owner was not known yet', () => {
    const w = testWorld();
    w.join('fake', 'whalesatoshi_2');
    expect(name(w, 'fake')).toBe('whalesatoshi');
    w.join('real', 'whalesatoshi');
    expect([name(w, 'real'), name(w, 'fake')]).toEqual([
      'whalesatoshi',
      expect.stringMatching(/^Citizen \d{4}$/),
    ]);
  });
});

describe('NET-9: flood strikes', () => {
  const clicks = (w: World, n: number) => {
    for (let i = 0; i < n; i++) w.send('a', OP.PING, { t: i });
  };

  it('clicks delivered together after a stall do not kick', () => {
    const w = testWorld();
    w.join('a');
    clicks(w, 30);
    w.ticks(1);
    expect(w.kicked).toEqual([]);
  });

  it('strikes wear off, but a steady flood is still kicked', () => {
    const w = testWorld();
    w.join('a');
    for (let burst = 0; burst < 8; burst++) {
      clicks(w, 11);
      w.ticks(NET.strikeDecayTicks);
    }
    expect(w.kicked).toEqual([]);
    for (let i = 0; i < NET.floodStrikesToKick; i++) {
      clicks(w, 11);
      w.flush();
    }
    expect(w.kicked).toEqual(['a']);
  });
});

describe('trades: NET-10, NET-15, NET-18', () => {
  function pair() {
    const w = testWorld();
    w.join('a', 'Alice');
    w.join('b', 'Bob');
    w.ticks(2);
    return w;
  }
  const open = (w: World) => {
    w.send('a', OP.TRADE, { op: 'request', to: 'p:b' });
    w.send('b', OP.TRADE, { op: 'request', to: 'p:a' });
    w.flush();
  };

  it('NET-10: repeated requests do not fill the chat of the other player', () => {
    const w = pair();
    w.take('b');
    for (let i = 0; i < 15; i++) {
      for (let k = 0; k < 7; k++) w.send('a', OP.TRADE, { op: 'request', to: 'p:b' });
      w.send('a', OP.TRADE, { op: 'decline' });
      w.flush();
    }
    expect(texts(w, 'b').filter((t) => t.includes('wishes to trade'))).toHaveLength(1);
    // A repeat still counts: the other player can accept it.
    w.send('a', OP.TRADE, { op: 'request', to: 'p:b' });
    w.send('b', OP.TRADE, { op: 'request', to: 'p:a' });
    w.flush();
    expect(w.take('a', OP.TRADE_OUT).at(-1)!.body.stage).toBe('offer');
    w.send('a', OP.TRADE, { op: 'decline' });
    w.ticks(TRADE.requestCooldownTicks);
    w.take('b');
    w.send('a', OP.TRADE, { op: 'request', to: 'p:b' });
    w.flush();
    expect(texts(w, 'b').some((t) => t.includes('wishes to trade'))).toBe(true);
  });

  it('NET-15: traded goods and a refreshed balance show on the next tick', () => {
    // Every offset to the periodic check of the rarely changing keys.
    for (let offset = 0; offset < 10; offset++) {
      const w = pair();
      view(w, 'a').player.inventory[0] = { itemId: ROUNDS, qty: 5 };
      w.ticks(12 + offset);
      open(w);
      w.send('a', OP.TRADE, { op: 'offer', slot: 0, qty: 'all' });
      w.ticks(TRADE.acceptLockTicks + 1);
      for (const uid of ['a', 'b', 'a', 'b']) w.send(uid, OP.TRADE, { op: 'accept' });
      expect(has(w, 'b', ROUNDS)).toBe(5);
      w.take('b');
      w.ticks(1);
      const self = (uid: string) =>
        w
          .take(uid)
          .flatMap((m) => ('self' in m.body ? [m.body.self as Record<string, unknown>] : []));
      expect(self('b').some((s) => 'inventory' in s)).toBe(true);
      w.ticks(5);
      w.take('a');
      w.io.balances.set('a', 77);
      w.send('a', OP.WALLET, {});
      w.ticks(1);
      expect(self('a').some((s) => 'currencies' in s)).toBe(true);
    }
  });

  it('NET-18: walking out of range closes the trade', () => {
    const w = pair();
    open(w);
    w.take('a');
    const pos = view(w, 'b').player.pos;
    pos.x += pos.x > 25 ? -(TRADE.requestRange + 1) : TRADE.requestRange + 1;
    w.ticks(1);
    expect(w.take('a', OP.TRADE_OUT).at(-1)!.body).toMatchObject({
      stage: 'closed',
      reason: 'interrupted',
    });
  });
});

describe('NET-16: a mute outlives a logout', () => {
  it('in the next world, for the time that was left', () => {
    const { io, w1, w2 } = twoWorlds();
    w1.join('a', 'Alice');
    w1.ticks(2);
    for (let i = 0; i < CHAT_NET.strikesToMute; i++)
      w1.send('a', OP.CHAT, { ch: 'public', text: `see www.site${i}.com` });
    w1.flush();
    expect(texts(w1, 'a').some((t) => t.includes('muted'))).toBe(true);
    w2.join('a', 'Alice');
    expect(w2.join('a', 'Alice').accept).toBe(true);
    const heard = () => {
      w2.take('a');
      w2.send('a', OP.CHAT, { ch: 'public', text: 'can you hear me' });
      w2.flush();
      return chat(w2, 'a').some((b) => b.ch === 'public');
    };
    expect(heard()).toBe(false);
    for (let i = 0; i <= CHAT_NET.muteStrikeTicks; i++) {
      io.now += TICK_MS;
      w2.ticks(1);
    }
    expect(heard()).toBe(true);
  });
});

describe('NET-19: social messages have a limit of their own', () => {
  function counted() {
    const w = testWorld();
    w.join('a', 'Alice');
    w.join('dave', 'Dave');
    w.send('a', OP.SOCIAL, { op: 'addFriend', name: 'Dave' });
    w.ticks(20);
    const n = { reads: 0, writes: 0, lookups: 0 };
    const { readOnline, claimOnline, writeOnline, resolveUsername } = w.io;
    w.io.readOnline = (ids) => (n.reads++, readOnline(ids));
    w.io.claimOnline = (...args) => (n.writes++, claimOnline!(...args));
    w.io.writeOnline = (...args) => (n.writes++, writeOnline(...args));
    w.io.resolveUsername = (name) => (n.lookups++, resolveUsername(name));
    return { w, n };
  }

  it('filters apply at once, but reach storage about once a second', () => {
    const { w, n } = counted();
    for (let i = 0; i < 25; i++) {
      for (let k = 0; k < 6; k++)
        w.send('a', OP.SOCIAL, {
          op: 'filters',
          public: 'on',
          private: k % 2 ? 'on' : 'off',
          trade: 'on',
        });
      w.flush();
    }
    const most = NET.socialBurst + 25 / NET.socialRefillLoops + 1;
    expect(n.writes).toBeLessThanOrEqual(most);
    expect(n.reads).toBeLessThanOrEqual(most);
    w.send('a', OP.SOCIAL, { op: 'filters', public: 'on', private: 'off', trade: 'on' });
    expect(view(w, 'a').player.social.privateFilter).toBe('off');
    w.ticks(5);
    expect(w.io.online.get('a')!.pf).toBe('off'); // the last one always arrives
  });

  it('so do HELLO and name lookups', () => {
    const { w, n } = counted();
    for (let i = 0; i < 25; i++) {
      for (let k = 0; k < 4; k++) {
        w.send('a', OP.HELLO, { proto: PROTOCOL_VERSION, sim: SIM_VERSION });
        w.send('a', OP.SOCIAL, { op: 'addFriend', name: `nobody${i}${k}` });
      }
      w.flush();
    }
    expect(n.reads + n.lookups).toBeLessThanOrEqual(
      NET.socialBurst + 25 / NET.socialRefillLoops + 1,
    );
  });
});

describe('NET-20: changing worlds is no way out of a fight', () => {
  function fighting() {
    const two = twoWorlds();
    two.w1.join('a', 'Alice');
    two.w1.ticks(1);
    const v = view(two.w1, 'a');
    const e = v.zone.enemies.find((x) => x.respawnAt === null)!;
    e.target = v.selfId;
    e.lastCombatTick = two.w1.host.world.tick;
    return two;
  }

  it('the character stays for the logout grace, and can then leave', () => {
    const { w1, w2 } = fighting();
    expect(w2.join('a', 'Alice').accept).toBe(false);
    expect(w1.host.viewOf('a')).toBeDefined();
    // Asking again and again does not hold them longer than a lost connection would.
    for (let i = 0; i < NET.logoutGraceTicks - 1; i++) {
      const e = view(w1, 'a').zone.enemies.find((x) => x.target === view(w1, 'a').selfId);
      if (e) e.lastCombatTick = w1.host.world.tick;
      if (i % 3 === 0 && e) expect(w2.join('a', 'Alice').accept).toBe(false);
      w1.ticks(1);
      if (!w1.host.viewOf('a')) break;
    }
    w1.ticks(2);
    expect(w1.host.viewOf('a')).toBeUndefined();
    expect(w1.kicked).toEqual(['a']);
    expect(w2.join('a', 'Alice').accept).toBe(true);
  });

  it('coming back to the same world meanwhile just continues', () => {
    const { w1 } = fighting();
    expect(w1.host.signal(kickSignal('a'))).toBe('busy');
    expect(w1.join('a', 'Alice').accept).toBe(true);
    w1.ticks(NET.logoutGraceTicks + 2);
    expect(w1.host.viewOf('a')).toBeDefined();
    expect(w1.kicked).toEqual([]);
  });

  it('out of a fight the hop is as quick as before', () => {
    const { w1, w2 } = twoWorlds();
    w1.join('a', 'Alice');
    expect(w2.join('a', 'Alice').accept).toBe(false);
    expect(w2.join('a', 'Alice').accept).toBe(true);
  });
});

describe('NET-21: a join that never says HELLO', () => {
  it('does not keep a place in the world', () => {
    const w = testWorld();
    w.join('a', 'Alice', false);
    w.join('b', 'Bob');
    for (let i = 0; i <= NET.helloLoops + 1; i++) w.flush();
    expect(w.kicked).toEqual(['a']);
    expect(w.host.size()).toBe(1);
  });
});
