/**
 * Exchanges the hub refused or never answered, on the vendored hub SDK itself (whichever version)
 * with a small stand-in for the hub. The SDK keeps such an exchange for some refusals and sends it
 * again by itself at the next visit. So the game may neither start a second one meanwhile, nor say
 * that nothing was taken.
 */
import { createHubSdk, HubSdkError, type HubSdkEnv } from '@metaverse/hub-sdk';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { OnlineExchange } from '../src/game/onlineExchange';
import { HUB_GAME_ID, HubBridge } from '../src/hub/bridge';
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
  now = 1_800_000_000_000;
  /** The next exchanges fail with these, and nothing is taken. */
  readonly refusals: Error[] = [];
  private open = '';
  private sessions = 0;
  private readonly answers = new Map<string, unknown>();
  private readonly store = new Map<string, string>();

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
    const kept = {
      getItem: (key: string) => this.store.get(key) ?? null,
      setItem: (key: string, value: string) => void this.store.set(key, value),
      removeItem: (key: string) => void this.store.delete(key),
    };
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
      session: kept,
      local: kept,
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
    const refusal = this.refusals.shift();
    if (refusal) throw refusal;
    if (this.answers.has(body.key)) return this.answers.get(body.key);
    if (session !== this.open) throw closed();
    this.tickets -= body.tickets;
    const answer = { receiptId: `r-${body.key}`, verse: body.tickets / 10, balance: this.tickets };
    this.answers.set(body.key, answer);
    return answer;
  }
}

function play(bridge: HubBridge) {
  const { state } = newGame();
  state.hubSession.mode = 'hub';
  state.player.currencies.tickets = 100;
  const said: string[] = [];
  const say = (text: string) => void said.push(text);
  return { exchange: new OnlineExchange(state, bridge, say, () => {}), said };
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
    const { exchange, said } = play(await hub.visit());
    end(hub);
    await exchange.request(50);
    await exchange.request(50);
    expect(hub.tickets).toBe(100);
    expect(said).toHaveLength(2);
    // SDK 0.16.1 sends it at the next visit, 0.17.0 drops it. Either way both lines were true.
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
    const { exchange, said } = play(await hub.visit());
    hub.refusals.push(refusal);
    await exchange.request(50);
    expect(said.at(-1)).toMatch(/not confirmed|did not answer/);
    await exchange.request(50);
    expect(said.at(-1)).toBe('You exchange 50 Tickets for 5 Verse.');
    await hub.visit();
    expect(hub.tickets).toBe(50);
  });

  it('comes before another amount', async () => {
    const { exchange, said } = play(await hub.visit());
    hub.refusals.push(new HubSdkError('rate_limited', 'x'));
    await exchange.request(50);
    await exchange.request(20);
    expect(said.at(-1)).toMatch(/^Your earlier exchange went through: 50 Tickets/);
    await hub.visit();
    expect(hub.tickets).toBe(50);
  });

  it('is over with a refusal that decides: the next one is a new one', async () => {
    const { exchange, said } = play(await hub.visit());
    hub.refusals.push(new HubSdkError('verse_cap', 'x'));
    await exchange.request(50);
    expect(said.at(-1)).toBe('The exchange limit for today is reached.');
    await exchange.request(20);
    await hub.visit();
    expect(hub.tickets).toBe(80);
  });
});
