/**
 * Signing in from the game and the end of a hub session (src/hub/account.ts), on doubles of what
 * hub SDK 0.17.0 adds, so it runs whichever SDK is vendored. The same on the real SDK and its mock
 * hub is in hub-account-sdk.test.ts, which waits for 0.17.0.
 */
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HubSdkError, type HubSdk } from '@metaverse/hub-sdk';
import { chooseOnline, type MainMenuOptions } from '../src/game/online';
import { HubAccount, OFFLINE_STAYS, sessionEndedText, sessionIsOver } from '../src/hub/account';
import { absoluteHubUrl, createGameHub, HubBridge } from '../src/hub/bridge';
import type { SessionState } from '../src/hub/sdkNext';
import { ExchangeDesk } from '../src/ui/exchangeDesk';
import { OverlayStack } from '../src/ui/overlay';
import { PauseMenu } from '../src/ui/pausemenu';
import { SIM_VERSION } from '../src/net/simVersion';
import type { WorldInfo } from '../src/net/transport';
import { fake, fakeDom, type FakeEl } from './domFakes';
import { content } from './helpers';

const doubles = vi.hoisted(() => ({
  env: null as { assign(url: string): void } | null,
  words: { saved: 'ENDED, SAVED', device: 'ENDED, ON THIS DEVICE' },
  worlds: async (): Promise<unknown[]> => [],
  join: async (): Promise<void> => undefined,
}));

vi.mock('@metaverse/hub-sdk', async (original) => {
  const sdk = await original<typeof import('@metaverse/hub-sdk')>();
  return {
    ...sdk,
    createHubSdk: (env: never) => {
      doubles.env = env;
      return sdk.createHubSdk(env);
    },
    realtimeFromSdk: () => ({}),
    beginHubVisit: () => ({ kind: 'none' }),
    SESSION_ENDED_TEXT: doubles.words,
  };
});

vi.mock('../src/net/hubTransport', () => ({
  HubTransport: class {
    readonly kind = 'hub';
    listWorlds = () => doubles.worlds();
    join = () => doubles.join();
    leave = async () => undefined;
    send() {}
    onMessage = () => () => undefined;
    onClose = () => () => undefined;
    onRejoin = () => () => undefined;
  },
}));

const LIVE: SessionState = { status: 'live' };
const ended = (reason: 'expired' | 'superseded' | 'closed' | 'signed_out'): SessionState => ({
  status: 'ended',
  reason,
  savesContinue: reason !== 'signed_out',
});

/** A hub session of `alice`, or none, on an SDK that can sign in. */
function fakeHub(opts: { state?: SessionState; guest?: boolean; hold?: boolean } = {}) {
  let state = opts.state ?? LIVE;
  let answer = () => {};
  const gate = opts.hold ? new Promise<void>((resolve) => (answer = resolve)) : Promise.resolve();
  const listeners = new Set<(state: SessionState) => void>();
  const signIns: string[] = [];
  const sdk = {
    init: async () => {
      await gate;
      const account = { name: opts.guest ? null : 'Alice', guest: opts.guest === true };
      return { playerId: 'alice', relics: [], effects: {}, account };
    },
    // As in the SDK: every ending but a sign-out keeps the session, and it goes on answering.
    getSession: () =>
      state.status === 'none' || (state.status === 'ended' && state.reason === 'signed_out')
        ? null
        : { token: 't', playerId: 'alice' },
    sessionState: () => state,
    onSessionState: (listener: (state: SessionState) => void) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    signIn: (game: string) => signIns.push(game),
  } as unknown as HubSdk;
  const bridge = new HubBridge(sdk);
  return {
    bridge,
    account: new HubAccount(bridge),
    signIns,
    answer: () => answer(),
    become(next: SessionState) {
      state = next;
      for (const listener of listeners) listener(next);
    },
  };
}

const settle = async () => {
  for (let i = 0; i < 10; i++) await new Promise((resolve) => setTimeout(resolve, 0));
};

function memory(entries: Record<string, string> = {}) {
  const data = new Map(Object.entries(entries));
  return {
    data,
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
  };
}

afterEach(() => vi.unstubAllGlobals());

describe('where the SDK sends the page', () => {
  const HERE = 'https://play.hub.test/peoples-bitcoin/?audiolog=1';
  let left: string[];
  beforeEach(() => {
    left = [];
    vi.stubGlobal('window', {
      location: { href: HERE, assign: (url: string) => left.push(url) },
    });
    createGameHub();
  });

  it('goes to the address it is given, so signing in does not open the plaza', () => {
    doubles.env!.assign('/hub/#signin=peoples-bitcoin&state=abc');
    expect(left).toEqual(['https://play.hub.test/hub/#signin=peoples-bitcoin&state=abc']);
  });

  it('still leaves for the plaza on exit, at the address the game itself uses', () => {
    doubles.env!.assign('/hub/#from=peoples-bitcoin');
    expect(left).toEqual([absoluteHubUrl()]);
    expect(left).toEqual(['https://play.hub.test/hub/#from=peoples-bitcoin']);
  });
});

describe('the account button', () => {
  it('says Sign in without a session, and nothing once a player is signed in', async () => {
    const none = fakeHub({ state: { status: 'none' } });
    await none.bridge.init();
    expect(none.account.label()).toBe('Sign in');
    const live = fakeHub();
    await live.bridge.init();
    expect(live.account.label()).toBeNull();
  });

  it('says Create account to a guest', async () => {
    const guest = fakeHub({ guest: true });
    await guest.bridge.init();
    expect(guest.account.label()).toBe('Create account');
  });

  it('says Sign in after every ending, although the session may still answer', async () => {
    for (const reason of ['expired', 'superseded', 'closed', 'signed_out'] as const) {
      const hub = fakeHub();
      await hub.bridge.init();
      hub.become(ended(reason));
      expect(hub.account.label(), reason).toBe('Sign in');
    }
  });

  it('says Sign in when the world ended the session before the SDK knows', async () => {
    const hub = fakeHub();
    await hub.bridge.init();
    expect(hub.account.label(true)).toBe('Sign in');
  });

  it('is not there with an SDK that cannot sign in', async () => {
    const hub = fakeHub({ state: { status: 'none' } });
    delete hub.bridge.sdk.signIn;
    await hub.bridge.init();
    expect(hub.account.label()).toBeNull();
    expect(hub.account.label(true)).toBeNull();
  });

  it('hears of a slow answer and of an ending', async () => {
    const hub = fakeHub({ hold: true });
    void hub.bridge.init();
    let changes = 0;
    hub.account.onChange(() => changes++);
    await settle();
    expect(changes).toBe(0);
    hub.answer();
    await settle();
    expect(changes).toBe(1);
    hub.become(ended('expired'));
    expect(changes).toBe(2);
  });

  it('signs in as this game', () => {
    const hub = fakeHub();
    hub.account.signIn();
    expect(hub.signIns).toEqual(['peoples-bitcoin']);
  });
});

describe('the words when a session ends', () => {
  it('says an online character is saved, however the session ended', () => {
    for (const reason of ['expired', 'superseded', 'closed', 'signed_out'] as const)
      expect(sessionEndedText('world', ended(reason)), reason).toBe(doubles.words.saved);
    expect(sessionEndedText('world')).toBe(doubles.words.saved);
  });

  it('says practice stays on this device after a hub sign-out only', () => {
    expect(sessionEndedText('practice', ended('expired'))).toBe(doubles.words.saved);
    expect(sessionEndedText('practice', ended('superseded'))).toBe(doubles.words.saved);
    expect(sessionEndedText('practice', ended('closed'))).toBe(doubles.words.saved);
    expect(sessionEndedText('practice', ended('signed_out'))).toBe(doubles.words.device);
  });

  it('tells the game once per ending, and not of one it started with', async () => {
    const hub = fakeHub();
    await hub.bridge.init();
    const told: SessionState[] = [];
    hub.account.onEnded((state) => told.push(state));
    hub.become(ended('expired'));
    hub.become(ended('superseded'));
    expect(told).toEqual([ended('expired')]);
    const late = fakeHub({ state: ended('expired') });
    late.account.onEnded((state) => told.push(state));
    late.become(ended('superseded'));
    expect(told).toHaveLength(1);
  });

  it('knows a refusal that means the session is over', () => {
    for (const code of ['session_closed', 'match_rejected:not_game_session', 'no_session'])
      expect(sessionIsOver(new HubSdkError(code, 'words for a person')), code).toBe(true);
    // join() rethrows with the message, and the refusal as its cause.
    const cause = new HubSdkError('no_session', 'No hub session');
    expect(sessionIsOver(new Error('No hub session', { cause }))).toBe(true);
    expect(sessionIsOver(new HubSdkError('world_full', 'full'))).toBe(false);
    expect(sessionIsOver(new HubSdkError('timeout', 'no answer'))).toBe(false);
    expect(sessionIsOver(undefined)).toBe(false);
  });
});

describe('what the main menu says first', () => {
  const SAVE = 'peoples-bitcoin.save';
  const old = '{"v":1,"the":"old game"}';

  it('says once per account that the offline game stays, and leaves its save as it is', async () => {
    const { bridge, account } = fakeHub();
    await bridge.init();
    const store = memory({ [SAVE]: old });
    expect(account.greeting('signed_in', store)).toBe(OFFLINE_STAYS);
    expect(account.greeting('signed_in', store)).toBeUndefined();
    expect(store.data.get(SAVE)).toBe(old);
    expect(store.data.has(`${SAVE}@alice`)).toBe(false);
  });

  it('says nothing without an offline game, without a sign-in, or without a session', async () => {
    const hub = fakeHub();
    await hub.bridge.init();
    expect(hub.account.greeting('signed_in', memory())).toBeUndefined();
    expect(hub.account.greeting('portal', memory({ [SAVE]: old }))).toBeUndefined();
    expect(hub.account.greeting('signed_in', null)).toBeUndefined();
    const failed = fakeHub({ state: { status: 'none' } });
    await failed.bridge.init();
    expect(failed.account.greeting('signed_in', memory({ [SAVE]: old }))).toBeUndefined();
  });

  it('says nothing to an account that has played here before: its character is not fresh', async () => {
    const { bridge, account } = fakeHub();
    await bridge.init();
    const portal = memory({ [SAVE]: old });
    account.greeting('portal', portal);
    expect(account.greeting('signed_in', portal)).toBeUndefined();
    const practised = memory({ [SAVE]: old, [`${SAVE}@alice`]: '{}' });
    expect(account.greeting('signed_in', practised)).toBeUndefined();
  });

  it('says that the session had ended before the page loaded', async () => {
    const { bridge, account } = fakeHub({ state: ended('expired') });
    await bridge.init();
    expect(account.greeting('resume', memory())).toBe(doubles.words.saved);
  });

  it('survives blocked storage', async () => {
    const { bridge, account } = fakeHub();
    await bridge.init();
    const blocked = () => {
      throw new Error('blocked');
    };
    expect(account.greeting('signed_in', { getItem: blocked, setItem: blocked })).toBeUndefined();
  });
});

describe('the main menu', () => {
  const world: WorldInfo = { world: 1, matchId: 'm1', players: 0, max: 50, sim: SIM_VERSION };
  const button = (text: string) =>
    fake(document.body)
      .all()
      .find((el) => el.tag === 'button' && el.textContent === text && !el.hidden);
  const status = () => fake(document.body).querySelector('.floor-status')!.textContent;

  beforeEach(() => {
    fakeDom();
    Object.assign(window, { location: { search: '', href: 'https://play.hub.test/pb/' } });
    doubles.worlds = async () => [world];
    doubles.join = async () => undefined;
  });

  /** As boot() in src/main.ts opens it. */
  function open(hub: ReturnType<typeof fakeHub>, store = memory()) {
    const menu: MainMenuOptions = {
      show: false,
      settings() {},
      hub() {},
      controls() {},
      account: {
        label: () => hub.account.label(),
        onChange: (listener) => hub.account.onChange(listener),
        run: () => hub.account.signIn(),
      },
      greeting: () => hub.account.greeting('signed_in', store),
      onEnded: (say) => hub.account.onEnded(() => say(sessionEndedText('world'))),
    };
    return chooseOnline(content(), hub.bridge, () => 0, menu);
  }

  it('offers Sign in without a session, and plays offline as before', async () => {
    const hub = fakeHub({ state: { status: 'none' } });
    const chosen = open(hub);
    await settle();
    expect(status()).toBe('Standalone play · Offline practice');
    button('Sign in')!.fire('click');
    expect(hub.signIns).toEqual(['peoples-bitcoin']);
    button('Play offline')!.fire('click');
    expect(await chosen).toBeNull();
  });

  it('says without a session that it had ended: signed out on the hub meanwhile', async () => {
    const hub = fakeHub({ state: ended('signed_out') });
    void open(hub);
    await settle();
    expect(hub.bridge.mode).toBe('standalone');
    expect(status()).toBe(doubles.words.saved);
    expect(button('Sign in')).toBeTruthy();
  });

  it('says that the offline game stays, above the worlds', async () => {
    void open(fakeHub(), memory({ 'peoples-bitcoin.save': '{}' }));
    await settle();
    expect(status()).toBe(OFFLINE_STAYS);
    expect(button('Join world 1')).toBeTruthy();
    expect(button('Sign in')).toBeUndefined();
  });

  it('says so when the world refuses an ended session', async () => {
    doubles.join = async () => {
      throw new HubSdkError('match_rejected:not_game_session', 'not_game_session');
    };
    void open(fakeHub());
    await settle();
    button('Join world 1')!.fire('click');
    await settle();
    expect(status()).toBe(doubles.words.saved);
  });

  it('says so when the list of worlds needs a session that is over', async () => {
    doubles.worlds = async () => {
      throw new HubSdkError('session_closed', 'The hub session has ended');
    };
    void open(fakeHub());
    await settle();
    expect(status()).toBe(doubles.words.saved);
  });

  it('keeps that sentence when the worlds cannot be listed: it comes only once', async () => {
    doubles.worlds = async () => {
      throw new Error('offline');
    };
    void open(fakeHub(), memory({ 'peoples-bitcoin.save': '{}' }));
    await settle();
    expect(status()).toBe(`${OFFLINE_STAYS} Worlds are unavailable (offline).`);
  });

  it('says once that the session has ended when the list says so as well', async () => {
    doubles.worlds = async () => {
      throw new HubSdkError('session_closed', 'The hub session has ended');
    };
    void open(fakeHub({ state: ended('expired') }));
    await settle();
    expect(status()).toBe(doubles.words.saved);
  });

  it('says so when the session ends while it is open, and offers Sign in', async () => {
    const hub = fakeHub();
    void open(hub);
    await settle();
    expect(button('Sign in')).toBeUndefined();
    hub.become(ended('expired'));
    expect(status()).toBe(doubles.words.saved);
    expect(button('Sign in')).toBeTruthy();
  });
});

describe('leaving a game that is not being saved', () => {
  /** The pause menu's pages, without the art. */
  function pauseMenu() {
    fakeDom();
    vi.stubGlobal('HTMLElement', class {});
    const pages: { title: string; note: string; buttons: FakeEl[] }[] = [];
    vi.spyOn(ExchangeDesk.prototype, 'page').mockImplementation(
      (title, _seal, buttons, _tools, note = '') => {
        pages.push({ title, note, buttons: buttons.map(fake) });
      },
    );
    const menu = new PauseMenu({
      overlays: new OverlayStack(),
      world: null,
      leaveWarning: null,
      pause: () => () => undefined,
      settings() {},
      hub() {},
      controls() {},
    });
    return { menu, pages };
  }
  afterEach(() => vi.restoreAllMocks());

  it('asks before signing in, and only then', () => {
    const { menu, pages } = pauseMenu();
    let left = 0;
    menu.leaveVia(() => left++, null);
    expect(left).toBe(1);
    expect(pages).toEqual([]);
    menu.leaveVia(() => left++, 'Not saved.');
    expect(left).toBe(1);
    const page = pages.at(-1)!;
    expect(page.note).toBe('Not saved.');
    page.buttons.find((b) => b.textContent === 'Leave')!.fire('click');
    expect(left).toBe(2);
  });
});

describe('the wiring in main.ts', () => {
  const main = new TextDecoder().decode(readFileSync('src/main.ts'));
  const boot = main.slice(main.indexOf('async function boot()'));

  it('looks at how the visit began before anything reads the address', () => {
    const begin = boot.indexOf('beginVisit(');
    expect(begin).toBeGreaterThan(0);
    expect(begin).toBeLessThan(boot.indexOf('location.'));
    expect(begin).toBeLessThan(boot.indexOf('hubVisitStarting('));
    expect(begin).toBeLessThan(boot.indexOf('new HubBridge('));
  });

  it('keeps no second copy of the words for an ended session', () => {
    expect(main).not.toMatch(/session has ended/i);
  });
});
