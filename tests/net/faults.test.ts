/**
 * Fault injection for online characters (NET-3, NET-4, NET-5, NET-6): lost signals, refused, failed
 * and half-reported saves, dead worlds and failing heartbeats. Whatever breaks, no item and no
 * Ticket may exist twice, and one player's bad save may not hurt anyone else's.
 */
import { describe, expect, it } from 'vitest';
import { NET, TICK_MS, TRADE } from '../../src/config/balance';
import { OP } from '../../src/net/protocol';
import { countItem } from '../../src/sim/inventory';
import type { Inventory } from '../../src/sim/state';
import { fakeIO, testWorld, type FakeIO } from './helpers';

type World = ReturnType<typeof testWorld>;
const ROUNDS = 'item_rounds';
const SCRAP = 'item_scrap_hash';
const STALE_TICKS = NET.onlineRefreshEveryTicks * NET.onlineStaleRefreshes;

const savedBag = (io: FakeIO, uid: string): Inventory =>
  (io.storage.get(uid)?.data as { player: { inventory: Inventory } } | undefined)?.player
    .inventory ?? [];
const stored = (io: FakeIO, uid: string, item = ROUNDS) => countItem(savedBag(io, uid), item);
const storedTotal = (io: FakeIO, item = ROUNDS) =>
  [...io.storage.keys()].reduce((n, uid) => n + stored(io, uid, item), 0);
const bag = (w: World, uid: string) => w.host.viewOf(uid)!.player.inventory;
const give = (w: World, uid: string, itemId: string, qty: number, slot = 0) => {
  bag(w, uid)[slot] = { itemId, qty };
};
const onGround = (w: World, item = ROUNDS) =>
  Object.values(w.host.world.zones)
    .flatMap((z) => z.groundItems)
    .filter((g) => g.itemId === item)
    .reduce((n, g) => n + g.qty, 0);
const reasons = (w: World, uid: string) => w.take(uid, OP.KICK).map((k) => k.body.reason);
const kickSignal = (uid: string) => JSON.stringify({ t: 'kick', uid });
/** Someone else wrote this character: same goods, newer version. */
const outdate = (io: FakeIO, uid: string) =>
  io.storage.set(uid, { data: io.storage.get(uid)!.data, version: `elsewhere-${uid}` });
/** Ticks with the clock moving, as in a real world. */
const run = (io: FakeIO, worlds: World[], n: number) => {
  for (let i = 0; i < n; i++) {
    io.now += TICK_MS;
    for (const w of worlds) w.ticks(1);
  }
};

function twoWorlds() {
  const io = fakeIO();
  const w1 = testWorld({ io, worldNo: 1, matchId: 'm1' });
  const w2 = testWorld({ io, worldNo: 2, matchId: 'm2' });
  const net = { lost: false };
  io.signalHandler = (id, data) =>
    net.lost
      ? null
      : id === 'm1'
        ? w1.host.signal(data)
        : id === 'm2'
          ? w2.host.signal(data)
          : null;
  return { io, w1, w2, net };
}

/** Cheat (1,000 Rounds) and Mule (1 Scrap Hash) in one world, both saved. */
function cheatAndMule(w: World) {
  w.join('cheat', 'Cheat');
  w.join('mule', 'Mule');
  give(w, 'cheat', ROUNDS, 1000);
  give(w, 'mule', SCRAP, 1);
  w.ticks(NET.saveEveryTicks + 2);
  expect(stored(w.io, 'cheat')).toBe(1000);
  expect(stored(w.io, 'mule', SCRAP)).toBe(1);
}

/** Up to the last click: the next `accept` from the mule swaps. */
function readyTrade(w: World) {
  w.send('cheat', OP.TRADE, { op: 'request', to: 'p:mule' });
  w.send('mule', OP.TRADE, { op: 'request', to: 'p:cheat' });
  w.flush();
  w.send('cheat', OP.TRADE, { op: 'offer', slot: 0, qty: 'all' });
  w.send('mule', OP.TRADE, { op: 'offer', slot: 0, qty: 'all' });
  w.ticks(TRADE.acceptLockTicks + 1);
  for (const uid of ['cheat', 'mule', 'cheat']) w.send(uid, OP.TRADE, { op: 'accept' });
}
const lastAccept = (w: World) => w.send('mule', OP.TRADE, { op: 'accept' });

/** Cheat drops the Rounds; Mule picks them up as soon as they may (the loot turns public). */
function dropToMule(w: World, io: FakeIO, worlds = [w]) {
  if (w.host.viewOf('cheat'))
    w.send('cheat', OP.INTENTS, { seq: 1, intents: [{ type: 'dropItem', slot: 0 }] });
  for (let i = 0; i < 130 && w.host.viewOf('mule'); i++) {
    const mule = w.host.viewOf('mule')!;
    if (countItem(mule.player.inventory, ROUNDS) > 0) break;
    const g = mule.zone.groundItems.find((x) => x.itemId === ROUNDS);
    if (g && i % 10 === 0)
      w.send('mule', OP.INTENTS, {
        seq: 2 + i,
        intents: [{ type: 'interact', targetId: g.id, action: 'Take' }],
      });
    run(io, worlds, 1);
  }
}

describe('NET-3: one character, one world, whatever happens to the signal', () => {
  for (const route of ['drop', 'trade'] as const)
    it(`a lost kick signal lets nobody in elsewhere, and nothing is doubled by ${route}`, () => {
      const { io, w1, w2, net } = twoWorlds();
      cheatAndMule(w1);
      net.lost = true;
      // Keeps trying for longer than the stale limit: the first world still refreshes its row.
      for (let i = 0; i < STALE_TICKS + 20; i += 10) {
        expect(w2.join('cheat', 'Cheat')).toEqual({ accept: false, reason: 'already_online' });
        expect(io.online.get('cheat')?.matchId).toBe('m1');
        run(io, [w1, w2], 10);
      }
      if (route === 'drop') dropToMule(w1, io, [w1, w2]);
      else {
        readyTrade(w1);
        lastAccept(w1);
      }
      expect(countItem(bag(w1, 'mule'), ROUNDS)).toBe(1000);
      net.lost = false;
      expect(w2.join('cheat', 'Cheat').accept).toBe(false);
      expect(w2.join('cheat', 'Cheat').accept).toBe(true);
      expect(countItem(bag(w2, 'cheat'), ROUNDS)).toBe(0);
      w1.host.shutdown();
      w2.host.shutdown();
      expect([stored(io, 'cheat'), stored(io, 'mule')]).toEqual([0, 1000]);
    });

  it('a dead world only keeps the account until its row goes stale', () => {
    const { io, w1, w2, net } = twoWorlds();
    w1.join('cheat', 'Cheat');
    run(io, [w1, w2], 60);
    net.lost = true; // world 1 is gone: no loop, no answer
    expect(w2.join('cheat', 'Cheat').reason).toBe('already_online');
    run(io, [w2], STALE_TICKS + 1);
    expect(w2.join('cheat', 'Cheat').accept).toBe(true);
    expect(io.online.get('cheat')?.matchId).toBe('m2');
  });

  it('a heartbeat never overwrites the row of a world that took over: the old copy goes, unsaved', () => {
    const { io, w1 } = twoWorlds();
    cheatAndMule(w1);
    w1.send('cheat', OP.INTENTS, { seq: 1, intents: [{ type: 'dropItem', slot: 0 }] });
    w1.ticks(1);
    expect(onGround(w1)).toBe(1000);
    const row = { world: 2, matchId: 'm2', at: io.now };
    io.online.set('cheat', row);
    const version = io.storage.get('cheat')!.version;
    w1.ticks(NET.onlineRefreshEveryTicks);
    expect(w1.host.viewOf('cheat')).toBeUndefined();
    expect(reasons(w1, 'cheat')).toEqual(['superseded']);
    expect(io.online.get('cheat')).toBe(row);
    expect(io.storage.get('cheat')!.version).toBe(version);
    // The stored copy still has them, so the pile must not stay for the mule.
    expect(onGround(w1)).toBe(0);
    expect(w1.host.viewOf('mule')).toBeDefined();
  });

  it('failing heartbeats: the world lets go before another may take the character', () => {
    const { io, w1, w2, net } = twoWorlds();
    cheatAndMule(w1);
    net.lost = true;
    const claim = io.claimOnline!.bind(io);
    let down = true;
    io.claimOnline = (uid, entry, replace) => {
      if (down && entry.matchId === 'm1') throw new Error('write timeout');
      return claim(uid, entry, replace);
    };
    // World 1 saves nothing more either, so world 2 would load the 1,000 Rounds again.
    const save = io.saveCharacters.bind(io);
    io.saveCharacters = (rows) =>
      down && !w2.host.size() ? { ok: false, error: 'db' } : save(rows);
    dropToMule(w1, io, [w1, w2]);
    let accepted = false;
    for (let i = 0; i < STALE_TICKS + 5 && !accepted; i++) {
      accepted = w2.join('cheat', 'Cheat').accept;
      // Never playable in both.
      if (accepted) expect(w1.host.viewOf('cheat')).toBeUndefined();
      run(io, [w1, w2], 1);
    }
    expect(accepted).toBe(true);
    expect(w1.host.viewOf('cheat')).toBeUndefined();
    down = false;
    run(io, [w1, w2], 60);
    expect(io.online.get('cheat')?.matchId).toBe('m2');
    expect(w2.host.viewOf('cheat')).toBeDefined();
    expect(w1.host.size()).toBeLessThanOrEqual(1); // the kept copy of cheat was given up
  });

  it('a world that was slow, not gone, is asked before its stale row is taken', () => {
    const { io, w1, w2 } = twoWorlds();
    w1.join('cheat', 'Cheat');
    give(w1, 'cheat', ROUNDS, 700);
    io.now += (STALE_TICKS + 10) * TICK_MS; // world 1 stalled
    io.failSaves = true;
    expect(w2.join('cheat', 'Cheat').accept).toBe(false);
    io.failSaves = false;
    // World 1 renewed the row when it answered, so this is a normal hop again: refused once.
    expect(w2.join('cheat', 'Cheat').accept).toBe(false);
    expect(w2.join('cheat', 'Cheat').accept).toBe(true);
    expect(countItem(bag(w2, 'cheat'), ROUNDS)).toBe(700);
    expect(w1.host.size()).toBe(0);
  });

  it('a stall (a sleeping tab, a paused process) with healthy storage drops nobody', () => {
    const io = fakeIO();
    const w = testWorld({ io });
    w.join('a', 'Alice');
    give(w, 'a', ROUNDS, 5);
    w.ticks(3);
    io.now += 3_600_000;
    w.ticks(3);
    expect(w.kicked).toEqual([]);
    expect(countItem(bag(w, 'a'), ROUNDS)).toBe(5);
    expect(io.online.get('a')?.at).toBe(io.now);
  });

  it('a row that vanished is only taken back if the character is still the stored one', () => {
    const { io, w1 } = twoWorlds();
    cheatAndMule(w1);
    // World 2 played the character and logged it out again: a newer save, no row.
    io.online.delete('cheat');
    outdate(io, 'cheat');
    io.online.delete('mule');
    w1.ticks(NET.onlineRefreshEveryTicks);
    expect(w1.host.viewOf('cheat')).toBeUndefined();
    expect(io.online.has('cheat')).toBe(false);
    expect(w1.host.viewOf('mule')).toBeDefined();
    expect(io.online.get('mule')?.matchId).toBe('m1');
  });

  it('works the same on a shell without claimOnline', () => {
    const { io, w1, w2, net } = twoWorlds();
    delete io.claimOnline;
    w1.join('cheat', 'Cheat');
    net.lost = true;
    run(io, [w1, w2], STALE_TICKS + 5);
    expect(w2.join('cheat', 'Cheat').accept).toBe(false);
    net.lost = false;
    w2.join('cheat', 'Cheat');
    expect(w2.join('cheat', 'Cheat').accept).toBe(true);
    const row = io.online.get('cheat');
    expect(row?.matchId).toBe('m2');
    run(io, [w1, w2], 60);
    expect(w1.host.size()).toBe(0);
    expect(w2.host.size()).toBe(1);
  });
});

describe('NET-4: a dropped character never breaks the world loop or a signal', () => {
  /** Alice has unsent Tickets and a save someone else wrote; Bob has unsent Tickets too. */
  function pendingTickets() {
    const w = testWorld();
    for (const [uid, name] of [
      ['a', 'Alice'],
      ['b', 'Bob'],
    ])
      w.join(uid, name);
    w.ticks(NET.saveEveryTicks + 2);
    outdate(w.io, 'a');
    w.host.viewOf('a')!.player.ledger.streams.pb_drop.pending = 5;
    w.host.viewOf('b')!.player.ledger.streams.pb_drop.pending = 7;
    return w;
  }
  const paid = (w: World, uid: string) => {
    const once = new Map(w.io.earns.filter((e) => e.userId === uid).map((e) => [e.key, e.amount]));
    return [...once.values()].reduce((n, v) => n + v, 0);
  };

  it('the periodic flush drops only the stale player', () => {
    const w = pendingTickets();
    w.ticks(NET.ticketFlushEveryTicks + 2);
    expect(reasons(w, 'a')).toEqual(['superseded']);
    expect(w.host.viewOf('b')).toBeDefined();
    expect([paid(w, 'a'), paid(w, 'b')]).toEqual([0, 7]);
  });

  it('a kick signal and a logout of a stale player answer and carry on', () => {
    const w = pendingTickets();
    expect(w.host.signal(kickSignal('a'))).toBe('ok');
    const v = pendingTickets();
    v.leave('a');
    v.ticks(NET.logoutGraceTicks + 1);
    expect([w.host.size(), v.host.size()]).toEqual([1, 1]);
    expect([paid(w, 'a'), paid(v, 'a')]).toEqual([0, 0]);
  });

  it('a save that commits but reports an error keeps the player and pays each Ticket once', () => {
    const w = testWorld();
    w.join('a', 'Alice');
    w.ticks(5);
    const real = w.io.saveCharacters.bind(w.io);
    let n = 0;
    w.io.saveCharacters = (rows) => {
      const r = real(rows);
      return ++n % 2 === 1 ? { ok: false, error: 'timeout after commit' } : r;
    };
    let earned = 0;
    for (let i = 0; i < 400; i++) {
      // Under the fake hub's 200 a session.
      if (i % 3 === 0) {
        w.host.viewOf('a')!.player.ledger.streams.pb_drop.pending += 1;
        earned += 1;
      }
      w.ticks(1);
    }
    expect(w.kicked).toEqual([]);
    w.leave('a');
    w.ticks(NET.logoutGraceTicks + 2);
    expect(paid(w, 'a')).toBe(earned);
    expect(w.io.balances.get('a')).toBe(earned);
  });

  it('a seal already sent is not undone by a later failed save in the same tick', () => {
    const w = testWorld();
    w.join('a', 'Alice');
    w.ticks(1);
    const ledger = w.host.viewOf('a')!.player.ledger;
    ledger.streams.pb_drop.pending = 5;
    // The hub pays, but the answer is lost: only the same key may be sent again.
    const real = w.io.earnTickets.bind(w.io);
    w.io.earnTickets = (...args) => {
      real(...args);
      throw new Error('conn reset');
    };
    while (w.io.earns.length === 0) w.ticks(1);
    // The same tick: a logout with something new to seal, while storage is down.
    ledger.streams.pb_lobby.pending = 3;
    w.io.failSaves = true;
    expect(w.host.signal(kickSignal('a'))).toBe('busy');
    w.io.failSaves = false;
    w.io.earnTickets = real;
    w.ticks(NET.saveRetryTicks + 1);
    w.join('a', 'Alice');
    w.ticks(NET.ticketFlushEveryTicks * 2);
    const drops = new Set(w.io.earns.filter((e) => e.reason === 'pb_drop').map((e) => e.key));
    expect(drops.size).toBe(1);
    expect(paid(w, 'a')).toBe(8);
  });
});

describe('NET-5: a shutdown saves everybody it can', () => {
  function three() {
    const w = testWorld();
    for (const uid of ['a', 'b', 'c']) w.join(uid, `user${uid}`);
    w.ticks(NET.saveEveryTicks + 2);
    for (const uid of ['a', 'b', 'c']) give(w, uid, ROUNDS, 777, 5);
    return w;
  }

  it('one stale character is left out, the others are saved', () => {
    const w = three();
    outdate(w.io, 'a');
    const out = w.host.shutdown();
    expect(['a', 'b', 'c'].map((u) => stored(w.io, u))).toEqual([0, 777, 777]);
    expect(w.io.storage.get('a')!.version).toBe('elsewhere-a');
    expect([...new Set(out.kick)].sort()).toEqual(['a', 'b', 'c']);
    expect(w.io.online.size).toBe(0);
  });

  it('one row storage will not take does not lose the others', () => {
    const w = three();
    const real = w.io.saveCharacters.bind(w.io);
    w.io.saveCharacters = (rows) =>
      rows.some((r) => r.userId === 'b') ? { ok: false, error: 'value too large' } : real(rows);
    w.host.shutdown();
    expect(['a', 'b', 'c'].map((u) => stored(w.io, u))).toEqual([777, 0, 777]);
  });

  it('one character that cannot even be written down does not stop the others', () => {
    const w = three();
    w.host.viewOf('a')!.player.ledger.streams = undefined as never;
    expect(() => w.host.shutdown()).not.toThrow();
    expect(['b', 'c'].map((u) => stored(w.io, u))).toEqual([777, 777]);
  });

  it('a character still waiting for its logout save is saved too', () => {
    const w = three();
    w.io.failSaves = true;
    w.leave('c');
    w.ticks(NET.logoutGraceTicks + 1);
    expect(w.host.viewOf('c')).toBeUndefined();
    w.io.failSaves = false;
    w.host.shutdown();
    expect(stored(w.io, 'c')).toBe(777);
  });
});

describe('NET-6: a failed logout save is kept and tried again', () => {
  function failedLogout(fault: (io: FakeIO) => void = (io) => (io.failSaves = true)) {
    const two = twoWorlds();
    two.w1.join('a', 'Alice');
    two.w1.ticks(NET.saveEveryTicks + 2);
    give(two.w1, 'a', ROUNDS, 500, 3);
    two.w1.leave('a');
    fault(two.io);
    run(two.io, [two.w1, two.w2], NET.logoutGraceTicks + 1);
    expect(two.w1.host.viewOf('a')).toBeUndefined();
    return two;
  }

  it('is written once storage answers, and stays claimed until then', () => {
    const { io, w1, w2 } = failedLogout();
    run(io, [w1, w2], STALE_TICKS * 2);
    expect(io.online.get('a')?.matchId).toBe('m1');
    expect(w1.host.size()).toBe(1); // so the shell does not close the match as empty
    expect(JSON.parse(w1.host.label()).players).toBe(0);
    expect(w2.join('a', 'Alice')).toEqual({ accept: false, reason: 'already_online' });
    expect(w1.host.signal(kickSignal('a'))).toBe('busy');
    io.failSaves = false;
    run(io, [w1, w2], NET.saveRetryTicks + 1);
    expect(stored(io, 'a')).toBe(500);
    expect(w1.host.size()).toBe(0);
    expect(io.online.has('a')).toBe(false);
    expect(w2.join('a', 'Alice').accept).toBe(true);
    expect(countItem(bag(w2, 'a'), ROUNDS)).toBe(500);
  });

  it('is not a player while it waits: no trade, no ground, no chat', () => {
    const { io, w1 } = failedLogout();
    w1.join('b', 'Bob');
    w1.ticks(2);
    expect(w1.host.world.joinSeq).toEqual(['b']);
    w1.take('b');
    w1.send('b', OP.TRADE, { op: 'request', to: 'p:a' });
    w1.send('b', OP.CHAT, { ch: 'pm', to: 'Alice', text: 'there?' });
    w1.flush();
    expect(w1.take('b', OP.TRADE_OUT)).toHaveLength(0);
    void io;
  });

  it('a rejoin to the same world gets the kept state, once', () => {
    const { io, w1 } = failedLogout();
    expect(w1.join('a', 'Alice').accept).toBe(true);
    expect(countItem(bag(w1, 'a'), ROUNDS)).toBe(500);
    expect(w1.host.size()).toBe(1);
    io.failSaves = false;
    w1.ticks(2);
    expect(stored(io, 'a')).toBe(500);
    give(w1, 'a', ROUNDS, 200, 3);
    w1.leave('a');
    run(io, [w1], NET.logoutGraceTicks + 40);
    expect(stored(io, 'a')).toBe(200); // the kept copy is gone, it never comes back
  });

  it('a kept copy someone else has overtaken is dropped, not written', () => {
    const { io, w1 } = failedLogout();
    outdate(io, 'a');
    io.failSaves = false;
    run(io, [w1], NET.saveRetryTicks + 1);
    expect(io.storage.get('a')!.version).toBe('elsewhere-a');
    expect(w1.host.size()).toBe(0);
  });

  it('a kept copy that was in fact committed is recognized', () => {
    const { io, w1 } = failedLogout((x) => {
      const real = x.saveCharacters.bind(x);
      const load = x.loadCharacters.bind(x);
      let broken = true;
      x.saveCharacters = (rows) => {
        const r = real(rows);
        return broken ? { ok: false, error: 'timeout after commit' } : r;
      };
      x.loadCharacters = (ids) => {
        if (!broken) return load(ids);
        broken = false;
        throw new Error('timeout');
      };
    });
    run(io, [w1], NET.saveRetryTicks + 1);
    expect(stored(io, 'a')).toBe(500);
    expect(w1.host.size()).toBe(0);
    expect(io.online.has('a')).toBe(false);
  });

  it('kept characters are bounded: a world that cannot save stops taking new players', () => {
    const w = testWorld();
    w.io.failSaves = true;
    let refused = 0;
    for (let i = 0; i < NET.maxHeldCharacters + 5; i++) {
      if (!w.join(`u${i}`, `user${i}`).accept) refused++;
      else expect(w.host.signal(kickSignal(`u${i}`))).toBe('busy');
    }
    expect(refused).toBe(5);
    expect(w.host.size()).toBe(NET.maxHeldCharacters);
    expect(w.join('u0', 'user0').accept).toBe(true); // its own kept character
  });
});

describe('trades under save faults: goods are conserved, live and stored', () => {
  function traders() {
    const w = testWorld();
    cheatAndMule(w);
    readyTrade(w);
    return w;
  }
  const goods = (w: World, uid: string) => [
    countItem(bag(w, uid), ROUNDS),
    countItem(bag(w, uid), SCRAP),
  ];
  const storedGoods = (io: FakeIO, uid: string) => [stored(io, uid), stored(io, uid, SCRAP)];

  for (const [stale, other, own] of [
    ['cheat', 'mule', [0, 1]],
    ['mule', 'cheat', [1000, 0]],
  ] as const)
    it(`${stale} is stale: ${other} keeps exactly what they had`, () => {
      const w = traders();
      outdate(w.io, stale);
      expect(() => lastAccept(w)).not.toThrow();
      expect(w.host.viewOf(stale)).toBeUndefined();
      expect(goods(w, other)).toEqual(own);
      w.ticks(1);
      expect(storedGoods(w.io, other)).toEqual(own);
      w.host.shutdown();
      expect(storedGoods(w.io, other)).toEqual(own);
      expect([storedTotal(w.io), storedTotal(w.io, SCRAP)]).toEqual([1000, 1]);
    });

  it('a swap that commits but reports an error stands', () => {
    const w = traders();
    const real = w.io.saveCharacters.bind(w.io);
    w.io.saveCharacters = (rows) => {
      real(rows);
      w.io.saveCharacters = real;
      return { ok: false, error: 'timeout after commit' };
    };
    lastAccept(w);
    expect([goods(w, 'cheat'), goods(w, 'mule')]).toEqual([
      [0, 1],
      [1000, 0],
    ]);
    w.host.shutdown();
    expect([stored(w.io, 'cheat'), stored(w.io, 'mule')]).toEqual([0, 1000]);
  });

  for (const committed of [true, false])
    it(`an unknown outcome (${committed ? 'committed' : 'not committed'}): nothing moves until both are saved`, () => {
      const w = traders();
      const real = w.io.saveCharacters.bind(w.io);
      const load = w.io.loadCharacters.bind(w.io);
      let first = committed;
      let down = true;
      w.io.saveCharacters = (rows) => {
        if (!down) return real(rows);
        if (first) real(rows);
        first = false;
        throw new Error('timeout');
      };
      w.io.loadCharacters = (ids) => {
        if (down) throw new Error('timeout');
        return load(ids);
      };
      lastAccept(w);
      expect(goods(w, 'cheat')).toEqual([1000, 0]);
      // Stored may already say otherwise, so these Rounds must not reach the ground yet.
      w.send('cheat', OP.INTENTS, { seq: 1, intents: [{ type: 'dropItem', slot: 0 }] });
      w.ticks(3);
      expect(onGround(w)).toBe(0);
      expect(storedTotal(w.io)).toBe(1000);
      // Every write from here on holds both of them.
      const together: number[] = [];
      down = false;
      w.io.saveCharacters = (rows) => {
        together.push(rows.length);
        return real(rows);
      };
      w.ticks(1);
      expect(together.every((n) => n === 2)).toBe(true);
      expect([storedGoods(w.io, 'cheat'), storedGoods(w.io, 'mule')]).toEqual([
        [1000, 0],
        [0, 1],
      ]);
      w.send('cheat', OP.INTENTS, { seq: 2, intents: [{ type: 'dropItem', slot: 0 }] });
      w.ticks(1);
      expect(onGround(w)).toBe(1000);
    });
});
