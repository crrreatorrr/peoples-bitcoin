/**
 * The server bundle in a context that behaves like Nakama's goja runtime for
 * locale APIs: there is no `Intl`, and `Number.prototype.toLocaleString(arg)`
 * is `toString(arg as radix)`, so `n.toLocaleString('en-US')` throws a
 * RangeError (goja builtin_number.go). A throw there used to end the whole
 * world match (PB-001 / SRV-001). This drives every Ticket text path a player
 * can reach (quick-chat, kill loot, a Terminal sale and buy, a quest reward)
 * through the bundle and checks the text is the en-US text.
 */
import vm from 'node:vm';
import { beforeAll, describe, expect, it } from 'vitest';
// @ts-expect-error -- plain .mjs build script without types
import { buildSimBundle } from '../../scripts/build-sim-bundle.mjs';
import { fakeIO, type FakeIO } from './helpers';

/** Runs first in the context: goja's locale behaviour, as far as the sim can reach it. */
const GOJA_LOCALE = `
(function () {
  var numToString = Number.prototype.toString;
  function radixOf(arg) {
    var r = Math.trunc(Number(arg)) || 0;
    if (r < 2 || r > 36) throw new RangeError('toString() radix argument must be between 2 and 36');
    return r;
  }
  Object.defineProperty(Number.prototype, 'toLocaleString', {
    configurable: true, writable: true,
    value: function toLocaleString(arg) {
      return arg === undefined ? numToString.call(this) : numToString.call(this, radixOf(arg));
    },
  });
  ['toLocaleString', 'toLocaleDateString', 'toLocaleTimeString'].forEach(function (name) {
    var plain = name === 'toLocaleDateString' ? Date.prototype.toDateString
      : name === 'toLocaleTimeString' ? Date.prototype.toTimeString : Date.prototype.toString;
    Object.defineProperty(Date.prototype, name, {
      configurable: true, writable: true,
      value: function () {
        if (arguments.length > 0) throw new RangeError('goja: ' + name + ' takes no locale');
        return plain.call(this);
      },
    });
  });
  delete globalThis.Intl;
})();
`;

interface BundleHost {
  joinAttempt(p: unknown, v: unknown): { accept: boolean };
  join(p: unknown[]): void;
  message(p: unknown, op: number, d: string): void;
  loop(): { messages: { op: number; data: string }[]; kick: string[] };
  size(): number;
  viewOf(uid: string): any; // eslint-disable-line @typescript-eslint/no-explicit-any
  world: any; // eslint-disable-line @typescript-eslint/no-explicit-any
}

let code = '';
let version = '';

beforeAll(async () => {
  ({ code, version } = (await buildSimBundle({})) as { code: string; version: string });
}, 60_000);

function gojaContext(): ReturnType<typeof vm.createContext> {
  const context = vm.createContext({});
  vm.runInContext(GOJA_LOCALE, context);
  vm.runInContext(code, context);
  return context;
}

/** A world from the bundle, one player 'a' joined and greeted, and a log of every text sent. */
function bundleWorld(io: FakeIO = fakeIO()) {
  const context = gojaContext();
  const PbSim = vm.runInContext('PbSim', context) as {
    createWorldHost(o: unknown): BundleHost;
    constants(): { PROTOCOL_VERSION: number; OP: Record<string, number> };
  };
  const { OP, PROTOCOL_VERSION } = PbSim.constants();
  const host = PbSim.createWorldHost({ worldNo: 1, matchId: 'm', seed: 1, io });
  const a = { userId: 'a', sessionId: 'sa', username: 'alice' };
  expect(host.joinAttempt(a, { scope: 'game', game: 'peoples-bitcoin', sid: 'sida' }).accept).toBe(
    true,
  );
  host.join([a]);
  host.message(a, OP.HELLO, JSON.stringify({ proto: PROTOCOL_VERSION, sim: version }));
  const sent: string[] = [];
  const loops = (n: number) => {
    for (let i = 0; i < n; i++) for (const m of host.loop().messages) sent.push(m.data);
  };
  loops(6);
  const view = host.viewOf('a');
  /** Loops (at most `max`) until some text sent since the call matches. */
  const until = (re: RegExp, max = 300) => {
    const from = sent.length;
    for (let i = 0; i < max; i++) {
      loops(1);
      const hit = sent.slice(from).find((d) => re.test(d));
      if (hit) return hit;
    }
    return null;
  };
  let seq = 0;
  const intents = (list: unknown[]) =>
    host.message(a, OP.INTENTS, JSON.stringify({ seq: ++seq, intents: list }));
  const zone = () => host.world.zones[host.world.playerZone.a];
  return { context, host, io, OP, a, view, sent, loops, until, intents, zone };
}

describe('server bundle under goja locale rules', () => {
  it('the emulation throws like goja does', () => {
    const context = gojaContext();
    expect(vm.runInContext('typeof Intl', context)).toBe('undefined');
    expect(vm.runInContext('(1234).toLocaleString()', context)).toBe('1234');
    expect(() => vm.runInContext("(1234).toLocaleString('en-US')", context)).toThrow(/radix/);
  });

  it('quick-chat "tickets" sends the grouped balance', () => {
    const w = bundleWorld();
    w.view.player.currencies.tickets = 12345;
    w.host.message(w.a, w.OP.CHAT, JSON.stringify({ ch: 'quick', phrase: 'tickets' }));
    expect(w.until(/I have 12,345 Tickets\./, 6)).not.toBeNull();
    expect(w.host.size()).toBe(1);
  });

  it('a kill pays loot text', () => {
    const w = bundleWorld();
    for (const k of Object.keys(w.view.player.skills)) w.view.player.skills[k] = 13_034_431;
    w.view.player.hp = 99;
    const enemy = w
      .zone()
      .enemies.find(
        (e: { defId: string; respawnAt: number | null }) =>
          e.defId === 'enemy_sludgeling' && e.respawnAt === null,
      );
    expect(enemy).toBeDefined();
    w.intents([{ type: 'interact', targetId: enemy.id, action: 'Attack' }]);
    expect(w.until(/You loot (\d+(\.\d\d)?|less than 0\.01) Tickets?\./)).not.toBeNull();
  });

  it('a Terminal sale and buy through the hub wallet', () => {
    const w = bundleWorld();
    w.io.balances.set('a', 500);
    w.view.player.inventory[0] = { itemId: 'item_pick_rusty', qty: 1 };
    w.view.player.interface = { kind: 'terminal', shopId: 'shop_terminal' };
    w.intents([{ type: 'sell', slot: 0, qty: 1 }]);
    expect(w.until(/You sell 1 × [^"]+ for \d+ Tickets?\./, 6)).not.toBeNull();
    expect(w.view.player.inventory[0]).toBeNull();
    w.intents([{ type: 'buy', itemId: 'item_rounds', qty: 1 }]);
    expect(w.until(/You buy [\d,]+ × [^"]+ for \d+ Tickets?\./, 6)).not.toBeNull();
    expect(w.io.spends).toHaveLength(1);
  });

  it('a quest Ticket reward', () => {
    const w = bundleWorld();
    const treasurer = w.zone().npcs.find((n: { defId: string }) => n.defId === 'npc_treasurer');
    expect(treasurer).toBeDefined();
    w.intents([{ type: 'interact', targetId: treasurer.id, action: 'Talk-to' }]);
    expect(w.until(/You receive 10 Tickets\./)).not.toBeNull();
    expect(w.host.size()).toBe(1);
  });
});
