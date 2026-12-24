/**
 * Exchanges the hub refused or never answered, on the vendored hub SDK itself with a small stand-in for the hub. The SDK keeps such an exchange for some refusals and sends it
 * again by itself at the next visit. So the game may neither start a second one, now or on that visit,
 * nor say that nothing was taken.
 */
import { createHubSdk, HubSdkError, type HubSdkEnv } from '@metaverse/hub-sdk';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { OnlineExchange } from '../src/game/onlineExchange';
import { HUB_GAME_ID, HubBridge } from '../src/hub/bridge';
import { OpenExchangeStore } from '../src/hub/openExchange';
import { newGame } from './helpers';

const HOUR = 3_600_000;
/** The parts of a login token, as the SDK reads them: JSON in the URL form of base64. */
const base64 = (value: object) =>
  btoa(JSON.stringify(value)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unbase64 = (text: string) => JSON.parse(atob(text.replace(/-/g, '+').replace(/_/g, '/')));

/** One player with 100 Tickets. As the hub: a key counts once, and only the newest session is open. */
class FakeHub {
  private static count = 0;
  readonly player = `player-${++FakeHub.count}`;
  tickets = 100;
  /** What today's limit still allows. */
  verseLeft = 50;
  now = 1_800_000_000_000;
  /** The next exchanges fail with these, and nothing is taken. */
  readonly refusals: Error[] = [];
  /** The next exchanges are taken, but these come in place of their answers. */
  readonly lostAnswers: Error[] = [];
  /** The keys of all exchanges that reached the hub. */
  readonly keys: string[] = [];
  private open = '';
  private sessions = 0;
  private readonly answers = new Map<string, unknown>();
  private readonly store = new Map<string, string>();
  /** The browser's storage: the SDK's and the game's. */
  readonly storage = {
    getItem: (key: string) => this.store.get(key) ?? null,
    setItem: (key: string, value: string) => void this.store.set(key, value),
    removeItem: (key: string) => void this.store.delete(key),
  };

  /** The player enters a game from the hub, which ends the session before it. */
  enter(game: string) {
    this.open = `00000000-0000-4000-8000-${String(++this.sessions).padStart(12, '0')}`;
    const exp = Math.floor(this.now / 1000) + 7200;
    const vars = { scope: 'game', game, sid: this.open, ranked: '1' };
    const token = `h.${base64({ uid: this.player, sub: this.player, exp, vrs: vars })}.s`;
    return { token, refreshToken: `refresh-${this.open}`, userId: this.player, vars };
  }

  /** This game's page loads, coming from the hub. */
  async visit(): Promise<HubBridge> {
    let hash = `#t=ticket-${this.sessions + 1}`;
    const env = {
      client: {
        authenticateCustom: async () => this.enter(HUB_GAME_ID),
        sessionRefresh: async () => {
          throw new HubSdkError('auth_failed', 'refused', 401);
        },
        rpc: async (id: string, body: { key: string; tickets: number }, { token = '' }) => {
          const from = unbase64(token.split('.')[1]);
          // The SDK also delivers what another player left in this browser: not this wallet's.
          return from.uid === this.player ? this.answer(id, body, from.vrs.sid) : {};
        },
      },
      session: this.storage,
      local: this.storage,
      now: () => this.now,
      readHash: () => hash,
      writeHash: (next: string) => void (hash = next),
      assign() {},
    };
    const bridge = new HubBridge(createHubSdk(env as unknown as HubSdkEnv));
    await bridge.init();
    expect(bridge.mode).toBe('hub');
    return bridge;
  }

  private answer(id: string, body: { key: string; tickets: number }, session: string): unknown {
    const closed = () => new HubSdkError('session_closed', 'The session is over');
    if (id === 'profile.get') {
      if (session !== this.open) throw closed();
      return { playerId: this.player, relics: [], ticketsCapLeft: 100 };
    }
    if (id !== 'tickets.exchange') return {};
    this.keys.push(body.key);
    const refusal = this.refusals.shift();
    if (refusal) throw refusal;
    if (this.answers.has(body.key)) return this.answers.get(body.key);
    if (session !== this.open) throw closed();
    this.tickets -= body.tickets;
    const verse = body.tickets / 10;
    this.verseLeft -= verse;
    const { tickets: balance, verseLeft: verseCapLeft } = this;
    const answer = { receiptId: `r-${body.key}`, verse, balance, verseCapLeft };
    this.answers.set(body.key, answer);
    const lost = this.lostAnswers.shift();
    if (lost) throw lost;
    return answer;
  }
}

/** The player in a world, whose wallet is read from the hub. `storage`: null when it is blocked. */
function play(bridge: HubBridge, hub: FakeHub, storage: typeof hub.storage | null = hub.storage) {
  const { state } = newGame();
  state.hubSession.mode = 'hub';
  const { currencies } = state.player;
  const refresh = () => void (currencies.tickets = hub.tickets);
  refresh();
  const said: string[] = [];
  const say = (text: string) => void said.push(text);
  const open = new OpenExchangeStore(bridge, storage);
  const over = () => {}; // hub-account-sdk.test.ts has what the player hears of the end
  return { exchange: new OnlineExchange(state, bridge, say, refresh, open, over), said, state };
}

describe('an exchange the SDK may send again by itself', () => {
  let hub: FakeHub;
  beforeEach(() => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    hub = new FakeHub();
  });

  it.each([
    ['another game was opened', (hub: FakeHub) => void hub.enter('sproto')],
    ['the login has run out', (hub: FakeHub) => void (hub.now += 3 * HOUR)],
  ])('is not called untaken and then taken, after %s', async (_, end) => {
    const { exchange, said } = play(await hub.visit(), hub);
    end(hub);
    await exchange.request(50);
    await exchange.request(50);
    expect(hub.tickets).toBe(100);
    expect(said).toHaveLength(2);
    // Whether the SDK sends it at the next visit or drops it, both lines were true.
    await hub.visit();
    const untaken = said.filter((line) => line.startsWith('No Tickets were exchanged.'));
    expect(untaken).toHaveLength(hub.tickets === 100 ? 2 : 0);
    expect(hub.tickets).toBeGreaterThanOrEqual(50);
  });

  it.each([
    ['too many calls', new HubSdkError('rate_limited', 'x')],
    ['maintenance', new HubSdkError('maintenance', 'x')],
    ['HTTP 503', new HubSdkError('rpc_failed', 'x', 503)],
    ['HTTP 500 with a code of its own', new HubSdkError('internal', 'x', 500)],
    ['HTTP 404 from a hub that is being replaced', new HubSdkError('not_found', 'x', 404)],
    ['no answer in time', new HubSdkError('timeout', 'x')],
    ['a lost connection', new TypeError('Failed to fetch')],
  ])('is made once when the player presses again, after %s', async (_, refusal) => {
    const { exchange, said } = play(await hub.visit(), hub);
    hub.refusals.push(refusal);
    await exchange.request(50);
    expect(said.at(-1)).toMatch(/not confirmed|did not answer/);
    await exchange.request(50);
    expect(said.at(-1)).toBe('You exchange 50 Tickets for 5 Verse.');
    await hub.visit();
    expect(hub.tickets).toBe(50);
  });

  it('comes before another amount', async () => {
    const { exchange, said } = play(await hub.visit(), hub);
    hub.refusals.push(new HubSdkError('rate_limited', 'x'));
    await exchange.request(50);
    await exchange.request(20);
    expect(said.at(-1)).toMatch(/^Your earlier exchange went through: 50 Tickets/);
    await hub.visit();
    expect(hub.tickets).toBe(50);
  });

  it('is over with a refusal that decides: the next one is a new one', async () => {
    const { exchange, said } = play(await hub.visit(), hub);
    hub.refusals.push(new HubSdkError('verse_cap', 'x'));
    await exchange.request(50);
    expect(said.at(-1)).toBe('The exchange limit for today is reached.');
    await exchange.request(20);
    await hub.visit();
    expect(hub.tickets).toBe(80);
  });
});

describe('an exchange that is not decided when the page loads again', () => {
  let hub: FakeHub;
  beforeEach(() => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    hub = new FakeHub();
  });

  const EARLIER = 'Your earlier exchange went through: 50 Tickets for 5 Verse.';
  const NOT_YET =
    'Your exchange of 50 Tickets is not confirmed yet. Try again later in this browser: it is never taken twice.';

  describe.each([
    ['too many calls', new HubSdkError('rate_limited', 'x'), NOT_YET],
    ['maintenance', new HubSdkError('maintenance', 'x'), NOT_YET],
    [
      'HTTP 503',
      new HubSdkError('rpc_failed', 'x', 503),
      'The exchange did not answer. Try again.',
    ],
  ])('after %s', (_, refusal, told) => {
    it('is not made a second time by the press that the player was told to try', async () => {
      const before = play(await hub.visit(), hub);
      hub.refusals.push(refusal);
      await before.exchange.request(50);
      expect(before.said).toEqual([told]);
      const { exchange, said } = play(await hub.visit(), hub);
      expect(hub.tickets).toBe(50); // the SDK has made it while the page loaded
      await exchange.request(50);
      expect(said).toEqual([`${EARLIER} Choose again to exchange more.`]);
      expect(hub.tickets).toBe(50);
      // Now it is settled, and the player may exchange more.
      await exchange.request(20);
      expect(said.at(-1)).toBe('You exchange 20 Tickets for 2 Verse.');
      await hub.visit();
      expect(hub.tickets).toBe(30);
    });

    it('is not made a second time while the hub still refuses on that visit', async () => {
      const before = play(await hub.visit(), hub);
      hub.refusals.push(refusal);
      await before.exchange.request(50);
      hub.refusals.push(refusal, refusal); // the SDK's own try, and the one of the page
      const { exchange, said } = play(await hub.visit(), hub);
      await exchange.resume();
      expect(said).toEqual([NOT_YET]);
      expect(hub.tickets).toBe(100);
      await exchange.request(50);
      await hub.visit();
      expect(hub.tickets).toBe(50);
      expect(new Set(hub.keys).size).toBe(1);
    });
  });

  it('is told once in the world, without a press', async () => {
    const before = play(await hub.visit(), hub);
    hub.lostAnswers.push(new TypeError('Failed to fetch'));
    await before.exchange.request(50);
    const { exchange, said, state } = play(await hub.visit(), hub);
    // Not before the world knows the account.
    state.hubSession.mode = 'standalone';
    await exchange.resume();
    expect(said).toEqual([]);
    state.hubSession.mode = 'hub';
    await Promise.all([exchange.resume(), exchange.resume()]); // as main.ts, in every frame
    await exchange.resume();
    expect(said).toEqual([EARLIER]);
    expect(hub.tickets).toBe(50);
    // That answer can be from another day, so what it says of the limit is not for today.
    expect(state.hubSession.verseCapLeft).toBeNull();
    await exchange.request(10);
    expect(state.hubSession.verseCapLeft).toBe(44);
    // And not on the visit after that.
    const sent = hub.keys.length;
    const later = play(await hub.visit(), hub);
    await later.exchange.resume();
    expect(later.said).toEqual([]);
    expect(hub.keys).toHaveLength(sent);
  });

  it('says so when it was refused for good, and starts nothing', async () => {
    const before = play(await hub.visit(), hub);
    hub.refusals.push(new HubSdkError('rate_limited', 'x'));
    await before.exchange.request(50);
    hub.refusals.push(new HubSdkError('verse_cap', 'x'), new HubSdkError('verse_cap', 'x'));
    const { exchange, said } = play(await hub.visit(), hub);
    await exchange.resume();
    expect(said).toEqual(['Your earlier exchange of 50 Tickets did not go through.']);
    await exchange.request(20);
    await hub.visit();
    expect(hub.tickets).toBe(80);
  });

  it('is asked about too when the page closed before any answer', async () => {
    const before = play(await hub.visit(), hub);
    hub.lostAnswers.push(new TypeError('Failed to fetch'));
    void before.exchange.request(50);
    await vi.waitFor(() => expect(hub.tickets).toBe(50));
    const { exchange, said } = play(await hub.visit(), hub);
    await exchange.resume();
    expect(said).toEqual([EARLIER]);
  });

  it('leaves nothing behind once it is decided', async () => {
    const before = play(await hub.visit(), hub);
    await before.exchange.request(50);
    hub.refusals.push(new HubSdkError('verse_cap', 'x'));
    await before.exchange.request(20);
    const sent = hub.keys.length;
    const { exchange, said } = play(await hub.visit(), hub);
    const read = vi.spyOn(hub.storage, 'getItem');
    await exchange.resume();
    expect(said).toEqual([]);
    expect(hub.keys).toHaveLength(sent);
    // Once is enough: this runs in every frame.
    expect(read).toHaveBeenCalledTimes(1);
    await exchange.resume();
    expect(read).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['blocks its storage', () => null],
    [
      'has no room left',
      (storage: FakeHub['storage']) => ({
        ...storage,
        setItem: () => {
          throw new DOMException('full', 'QuotaExceededError');
        },
      }),
    ],
  ])('is not promised to be taken only once by a browser that %s', async (_, storageOf) => {
    const { exchange, said } = play(await hub.visit(), hub, storageOf(hub.storage));
    hub.refusals.push(new HubSdkError('rate_limited', 'x'), new HubSdkError('session_closed', 'x'));
    await exchange.request(50);
    expect(said).toEqual([
      'Your exchange of 50 Tickets is not confirmed yet. Try again before you leave this page.',
    ]);
    await exchange.request(50);
    expect(said.slice(1)).toEqual([
      'An unconfirmed exchange may still go through on your next visit.',
      'Your exchange of 50 Tickets is not confirmed.',
    ]);
    expect(said.join()).not.toMatch(/never|twice/);
  });

  it('settles the one that another tab left open before it starts its own', async () => {
    const bridge = await hub.visit();
    const [one, two] = [play(bridge, hub), play(bridge, hub)];
    await two.exchange.resume(); // nothing yet
    hub.refusals.push(new HubSdkError('rate_limited', 'x'));
    await one.exchange.request(50);
    await two.exchange.request(20);
    expect(two.said).toEqual([`${EARLIER} Choose again to exchange more.`]);
    expect(hub.tickets).toBe(50);
    // The second tab has one of its own now. The first settles the old one and leaves that alone.
    hub.refusals.push(new HubSdkError('rate_limited', 'x'));
    await two.exchange.request(20);
    await one.exchange.request(50);
    expect(hub.tickets).toBe(50);
    const { exchange, said } = play(await hub.visit(), hub);
    await exchange.resume();
    expect(said).toEqual(['Your earlier exchange went through: 20 Tickets for 2 Verse.']);
    expect(hub.tickets).toBe(30);
  });

  it('is not shown to the next account in this browser', async () => {
    const before = play(await hub.visit(), hub);
    hub.refusals.push(new HubSdkError('rate_limited', 'x'));
    await before.exchange.request(50);
    const other = new FakeHub();
    const { exchange, said } = play(await other.visit(), other, hub.storage);
    await exchange.resume();
    await exchange.request(20);
    expect(said).toEqual(['You exchange 20 Tickets for 2 Verse.']);
  });

  it('starts nothing from what it cannot read', async () => {
    const bridge = await hub.visit();
    const key = `peoples-bitcoin.openExchange@${hub.player}`;
    for (const kept of [
      '',
      '{',
      '7',
      '{"tickets":50}',
      '{"key":"k","tickets":55}',
      '{"key":"k"}',
    ]) {
      hub.storage.setItem(key, kept);
      const { exchange, said } = play(bridge, hub);
      await exchange.resume();
      expect([said, hub.keys], kept).toEqual([[], []]);
    }
  });
});

describe('an exchange that was taken while its answer was lost', () => {
  beforeEach(() => void vi.spyOn(console, 'warn').mockImplementation(() => {}));

  it.each([60, 100])('can be asked about when it took %i of 100 Tickets', async (amount) => {
    for (const ended of [false, true]) {
      const hub = new FakeHub();
      const bridge = await hub.visit();
      const { exchange, said, state } = play(bridge, hub);
      hub.lostAnswers.push(new TypeError('Failed to fetch'));
      await exchange.request(amount);
      expect(state.player.currencies.tickets).toBe(100 - amount);
      if (ended) hub.enter('sproto');
      expect(exchange.amounts().at(-1)).toBe(amount);
      await exchange.request(amount);
      expect(said.at(-1)).toBe(`You exchange ${amount} Tickets for ${amount / 10} Verse.`);
      expect(hub.tickets).toBe(100 - amount);
      expect(exchange.amounts()).not.toContain(amount);
    }
  });
});
