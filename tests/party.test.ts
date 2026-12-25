/**
 * Friends and party trips on the real hub SDK, against the mock hub that comes with it: the
 * heartbeat, the way into the party's world, and the trip that waits for an answer.
 */
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  beginHubVisit,
  createHubSdk,
  HubSdkError,
  type HubVisitStart,
  type PartyView,
} from '@metaverse/hub-sdk';
import {
  createMockHub,
  mockArrival,
  type MockHub,
  type MockPage,
  type MockRealtimeServer,
} from '@metaverse/hub-sdk/mock';
import { chooseOnline, type MainMenuOptions, type OnlineSession } from '../src/game/online';
import { joinRefusal } from '../src/game/partyArrival';
import { HUB_GAME_ID, HubBridge } from '../src/hub/bridge';
import { PartyTrips } from '../src/hub/party';
import { HubSocial } from '../src/hub/social';
import { OP } from '../src/net/protocol';
import { SIM_VERSION } from '../src/net/simVersion';
import type { WorldInfo } from '../src/net/transport';
import { fake, fakeDom } from './domFakes';
import { content } from './helpers';

const socket = vi.hoisted(() => ({ open: null as null | (() => unknown) }));

vi.mock('@metaverse/hub-sdk', async (original) => ({
  ...(await original<typeof import('@metaverse/hub-sdk')>()),
  // The mock hub has the sockets: a page has no way to open one here.
  realtimeFromSdk: () => socket.open?.() ?? null,
}));

const WAITING = "Joining your party's world...";
const TRIP_OVER = "Your party's trip is over. Pick a world to play.";

const pass = (ms = 0) => vi.advanceTimersByTimeAsync(ms);

/** The worlds of the server. Each says WELCOME, unless the test wants another answer. */
class Worlds {
  refuse: string | null = null;
  /** The world takes the player in and says nothing. */
  silent = false;
  number = 7;
  readonly inside = new Set<string>();

  constructor(server: MockRealtimeServer) {
    server.registerMatch('pb_world', {
      init: () => ({ state: null }),
      joinAttempt: () => (this.refuse ? { accept: false, reason: this.refuse } : { accept: true }),
      join: (_, who, room) => {
        for (const { userId } of who) this.inside.add(userId);
        if (this.silent) return;
        const welcome = { you: 'p:1', world: this.number, tick: 1, sim: SIM_VERSION, name: 'P' };
        room.broadcast(OP.WELCOME, { ...welcome, needsCharacter: false, canImport: false }, who);
      },
      leave: (_, who) => {
        for (const { userId } of who) this.inside.delete(userId);
      },
    });
    const byHand = server.createMatch('pb_world');
    const list: WorldInfo[] = [
      { world: 1, matchId: byHand, players: 0, max: 50, sim: SIM_VERSION },
    ];
    server.registerRpc('pb.worlds', () => ({ worlds: list }));
  }
}

interface Loaded {
  hub: MockHub;
  page: MockPage;
  visit: HubVisitStart['kind'];
  bridge: HubBridge;
  social: HubSocial;
  party: PartyTrips;
  session: OnlineSession | null | undefined;
}

/** The game loads on `page`, in the order of boot() in src/main.ts. */
async function load(
  hub: MockHub,
  page: MockPage,
  menu: Partial<MainMenuOptions> = {},
  mute = '',
  unread = false,
  muteMs = Infinity,
) {
  const visit = beginHubVisit(HUB_GAME_ID, { hubUrl: 'https://hub.test/', ...page.visit }).kind;
  const bridge = new HubBridge(createHubSdk(page.env));
  const { rpc } = bridge.sdk;
  // A call to `mute` gets no answer for `muteMs`, or for as long as the test runs.
  bridge.sdk.rpc = (id, body) => {
    if (id !== mute) return rpc!(id, body);
    if (muteMs === Infinity) return new Promise(() => {});
    return new Promise((done) => setTimeout(done, muteMs)).then(() => rpc!(id, body)) as never;
  };
  // `init` could not read what the hub has.
  if (unread) bridge.sdk.supports = () => false;
  const social = new HubSocial(bridge);
  const party = new PartyTrips(bridge, social, visit, page.env.session as Storage);
  socket.open = () =>
    bridge.accountId() ? hub.realtime.connect({ userId: bridge.accountId()! }) : null;
  const loaded: Loaded = { hub, page, visit, bridge, social, party, session: undefined };
  const actions = { show: false, settings() {}, hub() {}, controls() {}, party, ...menu };
  void chooseOnline(content(), bridge, () => Date.now(), actions).then(
    (session) => (loaded.session = session),
  );
  await pass();
  return loaded;
}

const screen = (name: string) =>
  fake(document.body)
    .querySelectorAll('.world-select')
    .find((el) => el.classList.contains(name));
const waiting = () => screen('party-wait')?.querySelector('.status')?.textContent;
const status = () => screen('main-menu')?.querySelector('.floor-status')?.textContent;
const press = (text: string) => {
  const button = fake(document.body)
    .all()
    .find((el) => el.tag === 'button' && el.textContent === text && !el.hidden && !el.disabled);
  if (!button) throw new Error(`no button "${text}"`);
  button.dispatchEvent({ type: 'click' });
};

/** An empty page: what a load starts with. */
function freshPage() {
  fakeDom();
  Object.assign(window, { location: { search: '', href: 'https://play.hub.test/pb/' } });
}

beforeEach(() => {
  vi.useFakeTimers();
  freshPage();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

async function arrive(state: 'ready' | 'wait' | 'solo' | 'ended' = 'ready', size = 2) {
  const trip = await mockArrival({ game: HUB_GAME_ID, size, state });
  return { ...trip, worlds: new Worlds(trip.hub.realtime) };
}

/** How the places on the trip stand, as the party sees it. */
const seats = async (hub: MockHub) =>
  (await hub.plaza('player-2').rpc<{ party: PartyView }>('party.get')).party.travel?.seats.map(
    (seat) => seat.state,
  );

describe('coming with the party', () => {
  it('goes straight into the world of the party, and the hub hears both versions', async () => {
    const { hub, page, worlds } = await arrive();
    const { session } = await load(hub, page);
    expect(session?.world).toBe(7);
    expect(session?.driver.welcome?.world).toBe(7);
    expect(worlds.inside).toContain('player-1');
    expect(screen('main-menu')).toBeUndefined();
    expect(waiting()).toBeUndefined();
    // The mock hub takes any version, so this is what keeps them right.
    expect(hub.calls('party.arrival').map((call) => call.body)).toEqual([
      { versions: { proto: '1', sim: SIM_VERSION } },
    ]);
    await pass(3_000);
    expect(hub.calls('party.arrived').at(-1)?.body).toMatchObject({ ok: true });
  });

  it('brings two pages into one world', async () => {
    const { hub, page, others, worlds } = await arrive();
    const first = await load(hub, page);
    const second = await load(hub, others[0]);
    expect([first.session?.world, second.session?.world]).toEqual([7, 7]);
    expect(worlds.inside).toEqual(new Set(['player-1', 'player-2']));
  });

  it('waits on a screen of its own while the world is made', async () => {
    const { hub, page } = await arrive('wait');
    const loaded = await load(hub, page);
    expect(waiting()).toBe(WAITING);
    expect(screen('main-menu')).toBeUndefined();
    hub.advance(11_000);
    await pass(5_000);
    expect(loaded.session?.world).toBe(7);
    expect(waiting()).toBeUndefined();
  });

  it('shows world select without a word when the hub knows no trip', async () => {
    const hub = createMockHub();
    new Worlds(hub.realtime);
    const loaded = await load(hub, hub.page(HUB_GAME_ID, { hash: await hub.enter(HUB_GAME_ID) }));
    expect(loaded.visit).toBe('portal');
    expect(status()).toBe('');
    press('Join world 1');
    await pass();
    expect(loaded.session?.world).toBe(1);
  });

  it('shows world select without a word when everybody plays alone', async () => {
    const { hub, page } = await arrive('solo');
    await load(hub, page);
    expect(status()).toBe('');
  });

  it('says that the trip is over, above the worlds', async () => {
    const { hub, page } = await arrive('ended');
    await load(hub, page, { greeting: () => 'Hello.' });
    expect(status()).toBe(`${TRIP_OVER} Hello.`);
    expect(waiting()).toBeUndefined();
  });

  it('says nothing to somebody who is not in the party any more', async () => {
    const { hub, page } = await arrive();
    await hub.plaza('player-1').rpc('party.leave');
    await load(hub, page);
    expect(hub.calls('party.arrival')).toHaveLength(1);
    expect(status()).toBe('');
  });

  it.each([
    ['world_full', "Your party's world is full. Pick another one."],
    ['sim_mismatch', 'Your party plays another version of the game. Reload the page to update.'],
    ['not_there_yet', "You could not get into your party's world. Pick a world to play."],
  ])('has words for the refusal %s, and never the code', async (reason, words) => {
    const { hub, page, worlds } = await arrive();
    worlds.refuse = reason;
    const loaded = await load(hub, page);
    await pass(3_000);
    expect(status()).toBe(words);
    expect(loaded.session).toBeUndefined();
    const code = reason === 'sim_mismatch' ? 'version_mismatch' : reason;
    expect(hub.calls('party.arrived').at(-1)?.body).toMatchObject({ ok: false, code });
  });

  it('waits for the old world to let go, and says so in the end when it does not', async () => {
    const { hub, page, worlds } = await arrive();
    worlds.refuse = 'already_online';
    const first = await load(hub, page);
    await pass(6_000);
    expect(waiting()).toMatch(/last world/);
    worlds.refuse = null;
    await pass(2_000);
    expect(first.session?.world).toBe(7);

    worlds.refuse = 'already_online';
    freshPage();
    await load(hub, page.reload());
    await pass(30_000);
    expect(status()).toBe('You are still logged in on another world. Try again in a moment.');
  });

  it('gets in after a connection that broke while it joined', async () => {
    const { hub, page, worlds } = await arrive();
    worlds.silent = true;
    const loaded = await load(hub, page);
    expect(worlds.inside).toContain('player-1');
    expect(loaded.session).toBeUndefined();
    hub.realtime.drop('player-1');
    worlds.silent = false;
    await pass(30_000);
    expect(loaded.session?.world).toBe(7);
  });

  it('asks the hub again when the world is gone', async () => {
    const { hub, page, worlds } = await arrive();
    worlds.refuse = 'shutdown';
    const loaded = await load(hub, page);
    const asked = hub.calls('party.arrival').length;
    worlds.refuse = null;
    await pass(5_000);
    expect(hub.calls('party.arrival').length).toBeGreaterThan(asked);
    expect(loaded.session?.world).toBe(7);
  });
});

describe('playing without the party', () => {
  it('ends the wait at a press, and the party sees that the player stays', async () => {
    const { hub, page, worlds } = await arrive('wait');
    const loaded = await load(hub, page);
    press('Play alone'); // meant for the page before this one
    await pass(500);
    expect(waiting()).toBe(WAITING);
    press('Play alone');
    await pass();
    expect(waiting()).toBeUndefined();
    expect(status()).toBe('');
    expect(screen('tap-shield')).toBeDefined(); // the second half of a double tap lands there
    hub.advance(11_000);
    await pass(40_000);
    expect(worlds.inside.size).toBe(0);
    expect(loaded.session).toBeUndefined();
    expect(hub.calls('party.stay')).toHaveLength(1);
    press('Join world 1');
    await pass();
    expect(loaded.session?.world).toBe(1);
  });

  it('leaves a world that lets the player in just then', async () => {
    const { hub, page, worlds } = await arrive();
    worlds.silent = true;
    const loaded = await load(hub, page);
    await pass(500);
    expect(worlds.inside).toContain('player-1');
    press('Play alone');
    await pass(20_000);
    expect(worlds.inside.size).toBe(0);
    expect(loaded.session).toBeUndefined();
    expect(status()).toBe('');
  });

  it('does not ask again in this session once a world was picked by hand', async () => {
    const { hub, page } = await arrive('solo');
    const loaded = await load(hub, page);
    press('Join world 1');
    await pass();
    expect(loaded.session?.world).toBe(1);
    const asked = hub.calls('party.arrival').length;
    freshPage();
    const again = await load(hub, page.reload());
    expect(again.visit).toBe('resume');
    expect(hub.calls('party.arrival')).toHaveLength(asked);
    expect(status()).toBe('');
  });

  it.each([
    ['Join world 1', 1],
    ['Offline practice', undefined],
  ])('declines nothing when everybody plays alone anyway: %s', async (label, world) => {
    const { hub, page } = await arrive('solo');
    const loaded = await load(hub, page);
    press(label);
    await pass(5_000);
    expect(loaded.session?.world).toBe(world);
    expect(loaded.session).not.toBeUndefined(); // null is offline
    expect(hub.calls('party.stay')).toEqual([]);
    expect(await seats(hub)).toEqual(['entered', 'entered']);
  });

  it.each([
    ['solo' as const, 0, 'entered'],
    ['ready' as const, 1, 'declined'],
  ])('hears of a trip (%s) after a world was picked by hand', async (state, stays, seat) => {
    const { hub, page } = await arrive(state);
    const loaded = await load(hub, page, {}, 'party.arrival', false, 3_000);
    await pass(1_500);
    press('Join world 1');
    await pass(5_000);
    expect(loaded.session?.world).toBe(1);
    expect(hub.calls('party.arrival')).toHaveLength(1);
    expect(hub.calls('party.stay')).toHaveLength(stays);
    expect((await seats(hub))?.[0]).toBe(seat);
  });

  it('asks again on the next trip from the plaza', async () => {
    const { hub, page } = await arrive();
    const { party } = await load(hub, page, { show: true });
    party.goOwnWay();
    const next = (visit: HubVisitStart['kind']) => {
      const bridge = new HubBridge(createHubSdk(page.env));
      const store = page.env.session as Storage;
      return new PartyTrips(bridge, new HubSocial(bridge), visit, store);
    };
    expect(next('resume').ownWay).toBe(true);
    expect(next('portal').ownWay).toBe(false);
  });

  it('shows world select to a player who asked for the main menu, also after a reload', async () => {
    const { hub, page, worlds } = await arrive();
    await load(hub, page, { show: true });
    expect(status()).toBe('');
    freshPage();
    await load(hub, page.reload());
    expect(status()).toBe('');
    expect(hub.calls('party.arrival')).toEqual([]);
    expect(worlds.inside.size).toBe(0);
  });

  it('leads a reload into the world of the party again, as long as nobody chose otherwise', async () => {
    const { hub, page } = await arrive();
    const first = await load(hub, page);
    expect(first.session).toMatchObject({ world: 7, withParty: true });
    freshPage();
    const again = await load(hub, page.reload());
    expect(again.visit).toBe('resume');
    expect(again.session).toMatchObject({ world: 7, withParty: true });
  });
});

describe('without friends and parties', () => {
  /** Timers that the page would have to wait for before world select. */
  const atOnce = async (hub: MockHub, page: MockPage) => {
    const loaded = await load(hub, page);
    expect(status()).not.toBeUndefined();
    expect(waiting()).toBeUndefined();
    return loaded;
  };

  it('a hub with the switches off shows world select at once, and nothing of parties', async () => {
    const hub = createMockHub({ features: ['identity.v1', 'items.v1'] });
    new Worlds(hub.realtime);
    await atOnce(hub, hub.page(HUB_GAME_ID, { hash: await hub.enter(HUB_GAME_ID) }));
    await pass(60_000);
    expect(status()).toBe('');
    expect(hub.calls('social.beat')).toEqual([]);
  });

  it('nobody waits there for an answer about a trip', async () => {
    const hub = createMockHub({ features: ['identity.v1'] });
    new Worlds(hub.realtime);
    const page = hub.page(HUB_GAME_ID, { hash: await hub.enter(HUB_GAME_ID) });
    await load(hub, page, {}, 'party.arrival');
    expect(status()).toBe('');
    press('Join world 1');
  });

  it('where the hub has parties, world select waits a second for that answer, and no longer', async () => {
    const hub = createMockHub();
    new Worlds(hub.realtime);
    const page = hub.page(HUB_GAME_ID, { hash: await hub.enter(HUB_GAME_ID) });
    await load(hub, page, {}, 'party.arrival');
    expect(status()).toBeUndefined();
    await pass(1_000);
    expect(status()).toBe('');
    press('Join world 1'); // the worlds were asked for meanwhile
  });

  it('a hub from before friends does too', async () => {
    const hub = createMockHub({ features: [] });
    new Worlds(hub.realtime);
    await atOnce(hub, hub.page(HUB_GAME_ID, { hash: await hub.enter(HUB_GAME_ID) }));
    await pass(60_000);
    expect(status()).toBe('');
  });

  it('a guest is no friend of anybody', async () => {
    const hub = createMockHub({ player: { guest: true } });
    new Worlds(hub.realtime);
    const { party } = await atOnce(
      hub,
      hub.page(HUB_GAME_ID, { hash: await hub.enter(HUB_GAME_ID) }),
    );
    expect(party.social).toBeNull();
    await pass(60_000);
    expect(hub.calls().filter(({ rpc }) => /^(party|social|friends)\./.test(rpc))).toEqual([]);
  });

  it('a page opened on its own asks the hub nothing', async () => {
    const hub = createMockHub();
    const { party } = await atOnce(hub, hub.page(HUB_GAME_ID));
    expect(party.social).toBeNull();
    expect(status()).toBe('Standalone play · Offline practice');
    expect(hub.calls()).toEqual([]);
  });
});

describe('friends in the plaza', () => {
  it('see the game the player is in', async () => {
    const hub = createMockHub();
    new Worlds(hub.realtime);
    hub.player().befriend('friend');
    hub.player('friend').matureOk = true; // the hub names a game for adults only to them
    await load(hub, hub.page(HUB_GAME_ID, { hash: await hub.enter(HUB_GAME_ID) }));
    const beats = () => hub.calls('social.beat').length;
    expect(beats()).toBeGreaterThan(0);
    const before = beats();
    await pass(180_000);
    expect(beats()).toBeGreaterThan(before);
    const friends = await hub.plaza('friend').social.friends.list();
    expect(friends).toMatchObject([{ place: { where: 'game', game: HUB_GAME_ID } }]);
  });

  it('one client serves friends, blocks and the party, so there is one heartbeat', async () => {
    const { hub, page } = await arrive();
    const { social, party } = await load(hub, page);
    expect(party.social).not.toBeNull();
    expect(party.social).toBe(social.client);
    const beats = () => hub.calls('social.beat').length;
    const before = beats();
    await pass(90_000);
    expect(beats()).toBe(before + 2);
  });

  it('see a player whom a trip led here, also when the page could not read what the hub has', async () => {
    const { hub, page } = await arrive();
    const { session, social } = await load(hub, page, {}, '', true);
    expect(session?.world).toBe(7);
    expect(social.on).toBe(true);
    const before = hub.calls('social.beat').length;
    await pass(90_000);
    expect(hub.calls('social.beat').length).toBe(before + 2);
  });
});

describe('the wiring in main.ts', () => {
  const main = new TextDecoder().decode(readFileSync('src/main.ts'));

  it('knows a party only where the page can have a hub session', () => {
    expect(main).toMatch(/const social = account \? new HubSocial\(bridge\) : null;/);
    expect(main).toMatch(/const party = social \? new PartyTrips\(bridge, social, /);
    expect(main).toMatch(/^ {4}party,$/m);
  });

  it('goes along with the party by the one way out of the game, which saves', () => {
    expect(main).toMatch(
      /leaveForParty = \(\) => pauseMenu\.leaveVia\(\(\) => leaveFor\('hub'\)\);/,
    );
  });

  it('offers the way back after a lost connection, and the main menu means the worlds', () => {
    const kick = main.slice(main.indexOf('worldGone.show(reason, {'));
    expect(kick).toMatch(
      /if \(party\) requestMainMenu\(sessionStore\(\)\);\s+location\.reload\(\);/,
    );
    expect(kick).toMatch(
      /back:\s+session\?\.withParty && bridge\.sessionState\(\)\.status === 'live'\s+\? \(\) => location\.reload\(\)/,
    );
  });

  it('keeps the card away from a question or a report window over the world', () => {
    const busy = main.slice(main.indexOf('const busyForParty = () =>'));
    expect(busy.slice(0, busy.indexOf(';'))).toMatch(/^ {4}overlays\.isOpen \|\|$/m);
  });

  it('draws the card with every frame, also behind the game menu', () => {
    expect(main).toMatch(/partyCard\?\.update\(busyForParty, .+\);\s+return step\(/);
  });

  it('watches for a fight with every frame, whatever else keeps the card away', () => {
    expect(main).toMatch(
      /partyCard\?\.update\(busyForParty, fight\.check\(state, performance\.now\(\)\)\);/,
    );
  });
});

describe('what a world refuses with', () => {
  it.each([
    [new HubSdkError('match_rejected:world_full', 'world_full'), 'world_full'],
    [new Error('match_rejected:already_online'), 'already_online'],
    [new Error('match_rejected:shutdown'), 'match_ended'],
    [new Error('match_rejected:match_over'), 'match_ended'],
    [new HubSdkError('match_not_found', 'gone'), 'match_ended'],
    [new Error('match_rejected:sim_mismatch'), 'version_mismatch'],
    [new Error('match_rejected:connection_lost'), 'rt_disconnected'],
    [new Error('timeout'), 'timeout'],
    [new Error('Something broke here.'), 'join_failed'],
  ])('%s', (cause, code) => {
    const err = joinRefusal(new Error(cause.message, { cause }));
    expect(err).toBeInstanceOf(HubSdkError);
    expect(err.code).toBe(code);
  });
});
