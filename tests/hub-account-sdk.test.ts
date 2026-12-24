/**
 * Signing in, the end of a session and The Gavel on the real hub SDK, against the mock hub that
 * comes with it. hub-account.test.ts and gavel.test.ts have the cases that need doubles.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  beginHubVisit,
  createHubSdk,
  HubSdkError,
  hubVisitStarting,
  SESSION_ENDED_TEXT,
  type HubVisitStart,
} from '@metaverse/hub-sdk';
import { createMockHub, type MockHub, type MockPage } from '@metaverse/hub-sdk/mock';
import { OnlineExchange } from '../src/game/onlineExchange';
import { HubAccount, OFFLINE_STAYS, sessionEndedText } from '../src/hub/account';
import { HUB_GAME_ID, HubBridge } from '../src/hub/bridge';
import { GavelNews } from '../src/hub/gavel';
import { OpenExchangeStore } from '../src/hub/openExchange';
import { resolveSaveOwner, type SaveOwner } from '../src/hub/saveOwner';
import { loadSavedGame, saveGame } from '../src/persist';
import { hubLevel } from '../src/render/quality';
import { content, give, newGame } from './helpers';

const HUB = 'https://hub.test/';
const PLAZA = `${HUB}#from=${HUB_GAME_ID}`;
const SAVE = 'peoples-bitcoin.save';
const HOUR = 3_600_000;

const flush = async () => {
  for (let i = 0; i < 40; i++) await Promise.resolve();
};

function memoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear: () => map.clear(),
    getItem: (key) => map.get(key) ?? null,
    key: (index) => [...map.keys()][index] ?? null,
    removeItem: (key) => void map.delete(key),
    setItem: (key, value) => void map.set(key, String(value)),
  };
}

describe('on the real SDK and its mock hub', () => {
  let hub: MockHub;

  interface Loaded {
    page: MockPage;
    visit: HubVisitStart['kind'];
    /** The hub's graphics level, as main.ts reads it from the address. */
    level: ReturnType<typeof hubLevel>;
    bridge: HubBridge;
    account: HubAccount;
    /** What the main menu says first. */
    greeting: string | undefined;
    owner: SaveOwner;
  }

  /** The game loads on `page`, in the order of boot() in src/main.ts. */
  async function load(page: MockPage): Promise<Loaded> {
    const visit = beginHubVisit(HUB_GAME_ID, { hubUrl: HUB, ...page.visit }).kind;
    const { hash } = page.visit.location!;
    const starting = hubVisitStarting(HUB_GAME_ID, hash, page.env.session as Storage);
    const level = hubLevel(hash);
    const bridge = new HubBridge(createHubSdk(page.env));
    const account = new HubAccount(bridge);
    await bridge.init();
    await flush();
    const greeting = account.greeting(visit, localStorage);
    const owner = await resolveSaveOwner(bridge, starting, 1_000);
    return { page, visit, level, bridge, account, greeting, owner };
  }

  const enter = async (player?: string) =>
    load(hub.page(HUB_GAME_ID, { hash: await hub.enter(HUB_GAME_ID, { player }) }));

  /** Presses the button, and the hub's page answers. In Low the hub adds `g=low` to the way back. */
  async function signIn(
    from: Loaded,
    opts: { player?: string; cancel?: boolean; low?: boolean } = {},
  ): Promise<Loaded> {
    from.account.signIn();
    await flush();
    const back = await hub.signIn(from.page.left()!, opts);
    return load(from.page.reload(back + (opts.low ? '&g=low' : '')));
  }

  /** An offline game on this device: one Concrete Bag, 100 ticks played. */
  function playOffline(): string {
    const { state } = newGame();
    give(state, 'item_concrete_bag', 1);
    state.tick = 100;
    expect(saveGame(state, { kind: 'device' })).toBe(true);
    return localStorage.getItem(SAVE)!;
  }

  beforeEach(() => {
    hub = createMockHub({ HubSdkError });
    vi.stubGlobal('localStorage', memoryStorage());
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.spyOn(console, 'info').mockImplementation(() => {});
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  describe('a sign-in', () => {
    it('comes back to the same address and graphics, with nothing of it left there', async () => {
      const search = '?audiolog=1&act=4';
      const start = await load(hub.page(HUB_GAME_ID, { search, hash: '#mine' }));
      expect(start.visit).toBe('none');
      expect(start.account.label()).toBe('Sign in');
      const back = await signIn(start, { low: true });
      expect(back.visit).toBe('signed_in');
      expect(back.bridge.mode).toBe('hub');
      expect(back.account.label()).toBeNull();
      expect(back.level).toBe('low');
      expect(back.page.address()).toBe(`/peoples-bitcoin/${search}#g=low&mine`);
    });

    it('comes back to the same address when the player presses Back', async () => {
      const search = '?audiolog=1';
      const start = await load(hub.page(HUB_GAME_ID, { search, hash: '#mine' }));
      const back = await signIn(start, { cancel: true, low: true });
      expect(back.visit).toBe('cancelled');
      expect(back.bridge.mode).toBe('standalone');
      expect(back.account.label()).toBe('Sign in');
      expect(back.greeting).toBeUndefined();
      expect(back.owner).toEqual({ kind: 'device' });
      expect(back.level).toBe('low');
      expect(back.page.address()).toBe(`/peoples-bitcoin/${search}#g=low&mine`);
    });

    it('leaves the exit to the plaza as it was', async () => {
      vi.stubGlobal('window', { location: { href: 'https://play.hub.test/', assign() {} } });
      const back = await signIn(await load(hub.page(HUB_GAME_ID)));
      back.bridge.exit('exit_to_hub');
      await vi.waitFor(() => expect(back.page.left()).toBe(PLAZA));
    });

    it('leaves the offline save byte for byte as it was, and starts none from it', async () => {
      const before = playOffline();
      const back = await signIn(await load(hub.page(HUB_GAME_ID)), { player: 'alice' });
      expect(back.owner).toEqual({ kind: 'account', playerId: 'alice' });
      expect(loadSavedGame(content(), back.owner).status).toBe('none');
      // Practice of the account goes to its own slot.
      const { state } = newGame();
      state.tick = 7;
      expect(saveGame(state, back.owner)).toBe(true);
      expect(localStorage.getItem(SAVE)).toBe(before);
      expect(localStorage.getItem(`${SAVE}@alice`)).not.toBe(before);
    });

    it('says once per account that the offline game stays', async () => {
      playOffline();
      const first = await signIn(await load(hub.page(HUB_GAME_ID)), { player: 'alice' });
      expect(first.greeting).toBe(OFFLINE_STAYS);
      expect((await load(first.page.reload())).greeting).toBeUndefined();
      const again = await signIn(await load(hub.page(HUB_GAME_ID)), { player: 'alice' });
      expect(again.visit).toBe('signed_in');
      expect(again.greeting).toBeUndefined();
      const other = await signIn(await load(hub.page(HUB_GAME_ID)), { player: 'bob' });
      expect(other.greeting).toBe(OFFLINE_STAYS);
    });

    it('says it to nobody who comes from the plaza, nor to a guest who makes an account', async () => {
      playOffline();
      hub.player('gina').guest = true;
      const guest = await enter('gina');
      expect(guest.visit).toBe('portal');
      expect(guest.greeting).toBeUndefined();
      expect(guest.account.label()).toBe('Create account');
      hub.player('gina').guest = false; // The hub keeps the player id (account.claim).
      const made = await signIn(guest, { player: 'gina' });
      expect(made.visit).toBe('signed_in');
      expect(made.greeting).toBeUndefined();
      expect(made.account.label()).toBeNull();
    });
  });

  describe('the end of a session', () => {
    /** Asks the hub for something: that is when the SDK learns of an ending. */
    const ask = async ({ bridge }: Loaded) => {
      await bridge.sdk.getTicketBalance().catch(() => undefined);
      await bridge.exchange(100, `ask-${Math.random()}`).catch(() => undefined);
      await flush();
    };

    async function endedBy(how: () => Promise<unknown> | void) {
      const at = await enter('alice');
      const said: [string, string, string][] = [];
      at.account.onEnded((state) => {
        const reason = state.status === 'ended' ? state.reason : '';
        said.push([reason, sessionEndedText('world', state), sessionEndedText('practice', state)]);
      });
      expect(at.account.label()).toBeNull();
      await how();
      await ask(at);
      await ask(at);
      expect(at.account.label()).toBe('Sign in');
      return { at, said };
    }

    it('is told once when the lease runs out', async () => {
      const { said } = await endedBy(() => hub.advance(7 * HOUR));
      expect(said).toEqual([['expired', SESSION_ENDED_TEXT.saved, SESSION_ENDED_TEXT.saved]]);
    });

    it('is told once when another game was opened', async () => {
      const { said } = await endedBy(() => hub.enter('sproto', { player: 'alice' }));
      expect(said).toEqual([['superseded', SESSION_ENDED_TEXT.saved, SESSION_ENDED_TEXT.saved]]);
    });

    it('is told in the main menu when the player had signed out on the hub', async () => {
      playOffline();
      const at = await enter('alice');
      await hub.plaza('alice').rpc('account.sign_out');
      hub.advance(3 * HOUR); // Past the access token, so that the page has to ask for a new one.
      const reloaded = await load(at.page.reload());
      expect(reloaded.bridge.sessionState()).toMatchObject({ reason: 'signed_out' });
      const { loaded } = SESSION_ENDED_TEXT;
      expect(reloaded.greeting).toBe(loaded);
      expect(reloaded.account.label()).toBe('Sign in');
      const state = reloaded.bridge.sessionState();
      expect(sessionEndedText('practice', state)).toBe(loaded);
      // The next load starts over, as without a hub.
      const later = await load(reloaded.page.reload());
      expect(later.greeting).toBeUndefined();
      expect(later.owner).toEqual({ kind: 'device' });
    });

    it('keeps practice on this device after a sign-out on the open page', async () => {
      const { said } = await endedBy(async () => {
        await hub.plaza('alice').rpc('account.sign_out');
        hub.advance(3 * HOUR);
      });
      expect(said).toEqual([['signed_out', SESSION_ENDED_TEXT.saved, SESSION_ENDED_TEXT.device]]);
    });

    it('is told in the main menu after a reload, and a new sign-in ends it', async () => {
      const { at } = await endedBy(() => hub.advance(7 * HOUR));
      const reloaded = await load(at.page.reload());
      expect(reloaded.greeting).toBe(SESSION_ENDED_TEXT.saved);
      const back = await signIn(reloaded, { player: 'alice' });
      expect(back.greeting).toBeUndefined();
      expect(back.account.label()).toBeNull();
    });
  });

  describe('an exchange whose answer was lost', () => {
    /** Tickets and Verse of Alice, who starts with 1,000 and 0. */
    const wallet = () => [hub.player('alice').tickets[HUB_GAME_ID], hub.player('alice').verse];

    async function open(from?: Loaded) {
      const at = from ?? (await enter('alice'));
      if (!from) hub.player('alice').tickets[HUB_GAME_ID] = 1_000;
      const { state } = newGame();
      state.hubSession.mode = 'hub';
      state.player.currencies.tickets = 1_000;
      const said: string[] = [];
      const sent = vi.spyOn(at.bridge, 'exchange');
      const say = (text: string) => said.push(text);
      // As main.ts: the end of the session is a chat line of its own.
      at.account.onEnded((ended) => say(sessionEndedText('world', ended)));
      const over = (err: unknown) => at.account.refusedInWorld(err);
      const store = new OpenExchangeStore(at.bridge, localStorage);
      const exchange = new OnlineExchange(state, at.bridge, say, () => {}, store, over);
      return { at, exchange, said, keys: () => new Set(sent.mock.calls.map(([, key]) => key)) };
    }

    it('keeps its key when the session ends, and is taken once in the next one', async () => {
      const { exchange, said, keys } = await open();
      hub.fail('tickets.exchange', 'offline');
      await exchange.request(100);
      expect(said).toEqual(['The exchange did not answer. Try again.']);
      hub.advance(7 * HOUR);
      // The same amount, and another: both ask about the open one first.
      for (const amount of [100, 50]) {
        await exchange.request(amount);
        await flush();
        expect(said.at(-1)).toBe('Your exchange of 100 Tickets is not confirmed.');
      }
      expect(keys().size).toBe(1);
      expect(wallet()).toEqual([1_000, 0]);
      for (let visit = 0; visit < 2; visit++) {
        const next = await open(await enter('alice'));
        await vi.waitFor(() => expect(wallet()).toEqual([900, 10]));
        await next.exchange.resume();
        expect(next.said).toEqual(
          visit ? [] : ['Your earlier exchange went through: 100 Tickets for 10 Verse.'],
        );
      }
    });

    it('is not made a second time after a sign-in, when the player tries again as told', async () => {
      const { at, exchange, said } = await open();
      hub.fail('tickets.exchange', { error: 'rate_limited' });
      await exchange.request(100);
      expect(said.at(-1)).toMatch(/Try again later in this browser: it is never taken twice\.$/);
      const next = await open(await signIn(at, { player: 'alice' }));
      await next.exchange.request(100);
      expect(next.said).toEqual([
        'Your earlier exchange went through: 100 Tickets for 10 Verse. Choose again to exchange more.',
      ]);
      expect(wallet()).toEqual([900, 10]);
    });

    it('is taken once when the hub had done it, also across the end of the session', async () => {
      const { exchange, said, keys } = await open();
      hub.fail('tickets.exchange', 'lost_answer');
      await exchange.request(100);
      expect(wallet()).toEqual([900, 10]);
      hub.advance(7 * HOUR);
      await exchange.request(100);
      expect(said.at(-1)).toBe('You exchange 100 Tickets for 10 Verse.');
      expect(keys().size).toBe(1);
      await enter('alice');
      await flush();
      expect(wallet()).toEqual([900, 10]);
    });

    // The SDK reports the first two after the refusal, and a sign-out before it.
    it.each([
      ['ran out', () => hub.advance(7 * HOUR)],
      ['went to another game', () => hub.enter('sproto', { player: 'alice' })],
      [
        'was signed out',
        async () => {
          await hub.plaza('alice').rpc('account.sign_out');
          hub.advance(3 * HOUR);
        },
      ],
    ])('says once that the session %s, and its own news last', async (_, end) => {
      const { at, exchange, said } = await open();
      hub.fail('tickets.exchange', 'offline');
      await exchange.request(100);
      said.length = 0;
      await end();
      await exchange.request(100);
      await flush();
      expect(at.bridge.sessionState().status).toBe('ended');
      expect(said).toEqual([
        SESSION_ENDED_TEXT.saved,
        'An unconfirmed exchange may still go through on your next visit in this browser, but never twice.',
        // Alone in the last line: a phone's closed chat has room for no more than that.
        'Your exchange of 100 Tickets is not confirmed.',
      ]);
      // Asked again after the end, there is only the news of the exchange.
      await exchange.request(100);
      await flush();
      expect(said).toHaveLength(5);
      expect(said.filter((line) => line.includes(SESSION_ENDED_TEXT.saved))).toHaveLength(1);
    });

    it('takes nothing when the session had ended before the first try', async () => {
      const at = await enter('alice');
      hub.player('alice').tickets[HUB_GAME_ID] = 1_000;
      hub.advance(7 * HOUR);
      const refused = await at.bridge.exchange(100, 'first').catch((err: unknown) => err);
      expect(refused).toMatchObject({ code: 'session_closed', details: { queued: false } });
      await enter('alice');
      await flush();
      expect(wallet()).toEqual([1_000, 0]);
    });
  });

  describe('The Gavel', () => {
    const OPEN = { quest_way_out: { complete: false } };
    const DONE = { quest_way_out: { complete: true } };
    let said: string[];
    const news = ({ bridge }: Loaded) =>
      new GavelNews(bridge, localStorage, (text) => said.push(text));
    const wait = async (ms: number) => {
      await vi.advanceTimersByTimeAsync(ms);
      await flush();
    };

    beforeEach(() => {
      said = [];
    });

    it('is announced once, when the hub has it, also with a late grant', async () => {
      const at = await enter('alice');
      expect(at.bridge.profile?.items?.length).toBeGreaterThan(0);
      vi.useFakeTimers();
      const gavel = news(at);
      gavel.tick(OPEN);
      gavel.tick(DONE);
      await wait(3_000);
      expect(said).toEqual([]); // Not granted yet, so nothing is claimed.
      hub.player('alice').give('pb_gavel');
      await wait(10_000);
      expect(said).toHaveLength(1);
      expect(said[0]).toMatch(/The Gavel/);
      gavel.reconnected();
      await wait(10_000);
      expect(said).toHaveLength(1);
    });

    it('is announced after a reload when the page closed first, and never again', async () => {
      const at = await enter('alice');
      vi.useFakeTimers();
      const first = news(at);
      first.tick(OPEN);
      first.tick(DONE);
      vi.clearAllTimers();
      vi.useRealTimers();
      hub.player('alice').give('pb_gavel');
      for (let visit = 0; visit < 3; visit++) {
        const next = await load(at.page.reload());
        expect(next.bridge.profile?.items).toContain('pb_gavel');
        vi.useFakeTimers();
        news(next).tick(DONE);
        await wait(10_000);
        vi.useRealTimers();
        expect(said).toHaveLength(1);
      }
    });

    it('works for a guest', async () => {
      hub.player('gina').guest = true;
      const at = await enter('gina');
      vi.useFakeTimers();
      const gavel = news(at);
      gavel.tick(OPEN);
      hub.player('gina').give('pb_gavel');
      gavel.tick(DONE);
      await wait(10_000);
      expect(said).toHaveLength(1);
    });

    it('sends the hub nothing but questions', async () => {
      const at = await enter('alice');
      const before = hub.calls().length;
      vi.useFakeTimers();
      const gavel = news(at);
      gavel.tick(OPEN);
      hub.player('alice').give('pb_gavel');
      gavel.tick(DONE);
      await wait(10_000);
      expect(said).toHaveLength(1);
      const sent = hub.calls().slice(before);
      expect([...new Set(sent.map(({ rpc }) => rpc))]).toEqual(['inventory.get']);
    });
  });
});
