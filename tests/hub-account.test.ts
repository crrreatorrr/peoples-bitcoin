/**
 * Signing in from the game and the end of a hub session (src/hub/account.ts), on doubles of the hub
 * SDK. The same on the real SDK and its mock hub is in hub-account-sdk.test.ts.
 */
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HubSdkError, type HubSdk, type HubSessionState } from '@metaverse/hub-sdk';
import { accountFor, chooseOnline, type MainMenuOptions } from '../src/game/online';
import {
  HubAccount,
  OFFLINE_STAYS,
  sessionEndedText,
  sessionIsOver,
  type Playing,
} from '../src/hub/account';
import { absoluteHubUrl, createGameHub, HubBridge } from '../src/hub/bridge';
import { ExchangeDesk } from '../src/ui/exchangeDesk';
import { hubItemsOpener } from '../src/ui/hubItems';
import { OverlayStack } from '../src/ui/overlay';
import { PauseMenu } from '../src/ui/pausemenu';
import { SIM_VERSION } from '../src/net/simVersion';
import type { WorldInfo } from '../src/net/transport';
import { fake, fakeDom, type FakeEl } from './domFakes';
import { content } from './helpers';

const doubles = vi.hoisted(() => ({
  env: null as { assign(url: string): void } | null,
  words: {
    saved: 'ENDED, SAVED',
    device: 'ENDED, ON THIS DEVICE',
    loaded: 'SIGNED OUT BEFORE',
  },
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

const LIVE: HubSessionState = { status: 'live' };
const ended = (reason: 'expired' | 'superseded' | 'closed' | 'signed_out'): HubSessionState => ({
  status: 'ended',
  reason,
  savesContinue: reason !== 'signed_out',
});
/** What the main menu says when nobody can promise that the character is kept. */
const ENDED_IN_MENU = 'Your hub session has ended. Sign in again to play online.';
/** The player signed out on the hub before this page was loaded. */
const signedOutBefore: HubSessionState = {
  status: 'ended',
  reason: 'signed_out',
  savesContinue: false,
  atLoad: true,
};

/** A hub session of `alice`, or none, on an SDK that can sign in. */
function fakeHub(opts: { state?: HubSessionState; guest?: boolean; hold?: boolean } = {}) {
  let state = opts.state ?? LIVE;
  let answer = () => {};
  const gate = opts.hold ? new Promise<void>((resolve) => (answer = resolve)) : Promise.resolve();
  const listeners = new Set<(state: HubSessionState) => void>();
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
    onSessionState: (listener: (state: HubSessionState) => void) => {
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
    become(next: HubSessionState) {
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
    let changes = 0;
    hub.account.onChange(() => changes++);
    await settle();
    changes = 0;
    hub.account.refused(new Error('match_rejected:world_full'));
    expect([hub.account.label(), changes]).toEqual([null, 0]);
    // A join refused for that reason, or the reason the world gave when it dropped the player.
    hub.account.refused(new Error('session_expired'));
    expect([hub.account.label(), changes]).toEqual(['Sign in', 1]);
  });

  it('says Sign in when the hub does not know the player any more', async () => {
    const hub = fakeHub();
    await hub.bridge.init();
    hub.account.refused(new HubSdkError('unauthorized', 'who?', 401));
    expect(hub.account.label()).toBe('Sign in');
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

describe('what signing in does first', () => {
  /** A game under way, and what happened in it, in order. */
  function playing(how: { online?: boolean; saved?: boolean; takenOver?: boolean }) {
    const hub = fakeHub();
    const log: string[] = [];
    let yes = () => {};
    hub.bridge.sdk.signIn = () => void log.push('sign in');
    hub.account.playing = {
      leaveWorld: how.online ? () => void log.push('leave the world') : null,
      takenOver: () => how.takenOver === true,
      save: () => {
        log.push('save');
        return how.saved === true;
      },
      ask: (run, question) => {
        if (!question) return run();
        log.push(question);
        yes = run;
      },
    };
    hub.account.signIn();
    return { log, yes: () => yes() };
  }

  it('leaves an online world, which keeps the character', () => {
    expect(playing({ online: true }).log).toEqual(['leave the world', 'sign in']);
  });

  it('saves the offline game', () => {
    expect(playing({ saved: true }).log).toEqual(['save', 'sign in']);
  });

  it('asks when the offline game cannot be saved, and goes only after a yes', () => {
    const { log, yes } = playing({ saved: false });
    expect(log).toEqual(['save', 'This game is not being saved. Sign in and lose it?']);
    yes();
    expect(log.at(-1)).toBe('sign in');
  });

  it('neither saves nor asks when another tab has taken the game over', () => {
    expect(playing({ takenOver: true, saved: false }).log).toEqual(['sign in']);
  });

  it('is not there in the test world, which has no account', () => {
    const { bridge } = fakeHub();
    const page = 'https://play.hub.test/peoples-bitcoin/';
    expect(accountFor(bridge, `${page}?net=loopback&bots=3`)).toBeNull();
    expect(accountFor(bridge, `${page}?audiolog=1`)).toBeInstanceOf(HubAccount);
  });
});

describe('Back from the sign-in page', () => {
  /** The browser shows a page again; `persisted`: from its memory, as it was left. */
  function page(hub: ReturnType<typeof fakeHub>) {
    const target = new EventTarget();
    let loads = 0;
    const win = { location: { reload: () => loads++ } };
    hub.account.reloadOnReturn(Object.assign(target, win) as unknown as Window);
    return {
      show: (persisted: boolean) =>
        target.dispatchEvent(Object.assign(new Event('pageshow'), { persisted })),
      loads: () => loads,
    };
  }

  it('loads the page again, so that the SDK sees how this visit began', () => {
    const hub = fakeHub();
    const { show, loads } = page(hub);
    hub.account.signIn();
    show(true);
    expect(loads()).toBe(1);
  });

  it('loads a page of an account again: somebody else may have played in this tab since', async () => {
    const hub = fakeHub();
    await hub.bridge.init();
    const { show, loads } = page(hub);
    show(false);
    expect(loads()).toBe(0);
    show(true);
    expect(loads()).toBe(1);
  });

  it('leaves a page without an account alone that stayed, and one that was loaded anew', () => {
    const stayed = page(fakeHub());
    stayed.show(true);
    expect(stayed.loads()).toBe(0);
    const hub = fakeHub();
    const fresh = page(hub);
    hub.account.signIn();
    fresh.show(false);
    expect(fresh.loads()).toBe(0);
  });
});

describe('the words when a session ends', () => {
  it('says an online character is saved, however the session ended', () => {
    for (const reason of ['expired', 'superseded', 'closed', 'signed_out'] as const)
      expect(sessionEndedText('world', ended(reason)), reason).toBe(doubles.words.saved);
    expect(sessionEndedText('world')).toBe(doubles.words.saved);
  });

  it('never says that a game is kept which this browser does not save', () => {
    for (const reason of ['expired', 'signed_out'] as const) {
      const text = sessionEndedText('unsaved', ended(reason));
      expect(text).toMatch(/^Your hub session has ended\. This game is not being saved\./);
      expect(Object.values(doubles.words)).not.toContain(text);
    }
    // Saved once more at that moment, so the line is about now and not about the last autosave.
    const main = new TextDecoder().decode(readFileSync('src/main.ts'));
    expect(main).toContain("online ? 'world' : frozen || persist() ? 'practice' : 'unsaved'");
  });

  it('does not say that a character is saved when its world is out of reach and the login is gone', () => {
    // As after the deletion of the account: this page cannot tell it from a sign-out.
    const text = sessionEndedText('world', ended('signed_out'), true);
    expect(text).toMatch(/^Your hub session has ended\. This game is not being saved\./);
    // These endings leave the character with the world, connected or not.
    for (const reason of ['expired', 'superseded', 'closed'] as const)
      expect(sessionEndedText('world', ended(reason), true), reason).toBe(doubles.words.saved);
    const main = new TextDecoder().decode(readFileSync('src/main.ts'));
    expect(main).toContain('sessionEndedText(playing, ended, online?.transport.cut)');
    expect(main).toContain("sessionEndedText(reason === 'session_closed' ? 'unsaved' : 'world')");
  });

  it('says practice stays on this device after a hub sign-out only', () => {
    expect(sessionEndedText('practice', ended('expired'))).toBe(doubles.words.saved);
    expect(sessionEndedText('practice', ended('superseded'))).toBe(doubles.words.saved);
    expect(sessionEndedText('practice', ended('closed'))).toBe(doubles.words.saved);
    expect(sessionEndedText('practice', ended('signed_out'))).toBe(doubles.words.device);
  });

  it('says after a sign-out before the page loaded what this page can still promise', () => {
    expect(sessionEndedText('world', signedOutBefore)).toBe(doubles.words.loaded);
    expect(sessionEndedText('practice', signedOutBefore)).toBe(doubles.words.loaded);
    // Any other ending before the load still saves to the account.
    const expired = { ...ended('expired'), atLoad: true } as HubSessionState;
    expect(sessionEndedText('practice', expired)).toBe(doubles.words.saved);
  });

  it('tells the game once per ending, and not of one it started with', async () => {
    const hub = fakeHub();
    await hub.bridge.init();
    const told: HubSessionState[] = [];
    hub.account.onEnded((state) => told.push(state));
    hub.become(ended('expired'));
    hub.become(ended('superseded'));
    expect(told).toEqual([ended('expired')]);
    const late = fakeHub({ state: ended('expired') });
    late.account.onEnded((state) => told.push(state));
    late.become(ended('superseded'));
    expect(told).toHaveLength(1);
  });

  it('tells it at once when a refusal in the world shows it, and not again when the SDK says so', async () => {
    const hub = fakeHub();
    await hub.bridge.init();
    const told: string[] = [];
    hub.account.onEnded((state) => told.push(sessionEndedText('world', state)));
    hub.account.refusedInWorld(new HubSdkError('timeout', 'no answer'));
    expect([told, hub.account.label()]).toEqual([[], null]);
    hub.account.refusedInWorld(new HubSdkError('session_closed', 'over'));
    expect([told, hub.account.label()]).toEqual([[doubles.words.saved], 'Sign in']);
    hub.become(ended('expired'));
    hub.account.refusedInWorld(new HubSdkError('session_closed', 'over'));
    expect(told).toHaveLength(1);
    // The main menu and the kick have a text of their own for it.
    const menu = fakeHub();
    menu.account.onEnded(() => told.push('twice'));
    menu.account.refused(new HubSdkError('session_closed', 'over'));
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
    const out = fakeHub({ state: signedOutBefore });
    await out.bridge.init();
    expect(out.account.greeting('resume', memory())).toBe(doubles.words.loaded);
  });

  it('promises no fresh character: the account may have one from another computer', async () => {
    const { bridge, account } = fakeHub();
    await bridge.init();
    const said = account.greeting('signed_in', memory({ [SAVE]: old }));
    expect(said).toMatch(/^Your offline game stays on this device\./);
    expect(said).not.toMatch(/fresh|new/i);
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
      onEnded: (say) => hub.account.onEnded((state) => say(sessionEndedText('menu', state))),
      refused: (err) => hub.account.refused(err),
      endedText: () => sessionEndedText('menu', hub.bridge.sessionState()),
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
    const hub = fakeHub({ state: signedOutBefore });
    void open(hub);
    await settle();
    expect(hub.bridge.mode).toBe('standalone');
    expect(status()).toBe(doubles.words.loaded);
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
    expect(button('Sign in')).toBeUndefined();
    button('Join world 1')!.fire('click');
    await settle();
    expect(status()).toBe(ENDED_IN_MENU);
    expect(button('Sign in')).toBeTruthy(); // which that sentence tells the player to do
  });

  it('offers no Sign in after a refusal that signing in does not cure', async () => {
    doubles.join = async () => {
      throw new HubSdkError('match_rejected:world_full', 'world_full');
    };
    void open(fakeHub());
    await settle();
    button('Join world 1')!.fire('click');
    await settle();
    expect(status()).toMatch(/full/);
    expect(button('Sign in')).toBeUndefined();
  });

  it('says so when the list of worlds needs a session that is over', async () => {
    doubles.worlds = async () => {
      throw new HubSdkError('session_closed', 'The hub session has ended');
    };
    void open(fakeHub());
    await settle();
    expect(status()).toBe(ENDED_IN_MENU);
    expect(button('Sign in')).toBeTruthy();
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

  it('promises no saved character when the login is gone: the account may be deleted', async () => {
    const hub = fakeHub();
    void open(hub);
    await settle();
    hub.become(ended('signed_out'));
    expect(status()).toBe(ENDED_IN_MENU);
    expect(button('Sign in')).toBeTruthy();
    const main = new TextDecoder().decode(readFileSync('src/main.ts'));
    expect(main).toContain("say(sessionEndedText('menu', ended))");
    expect(main).toContain("endedText: () => sessionEndedText('menu', bridge.sessionState())");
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

describe('Sign in on the Hub items window', () => {
  afterEach(() => vi.restoreAllMocks());

  /** The window as main.ts opens it, over a game under way that nobody is signed in to. */
  async function open(game: Partial<Playing>) {
    fakeDom();
    vi.stubGlobal('HTMLElement', class {});
    const hub = fakeHub({ state: { status: 'none' } });
    Object.assign(hub.bridge.sdk, { getInventory: async () => ({ defs: new Map(), items: [] }) });
    await hub.bridge.init();
    const asked: string[] = [];
    hub.account.playing = {
      leaveWorld: null,
      takenOver: () => false,
      save: () => true,
      ask: (run, question) => (question ? asked.push(question) : run()),
      ...game,
    };
    hubItemsOpener({
      sdk: hub.bridge.sdk,
      overlays: new OverlayStack(),
      content: content(),
      signIn: () => hub.account.signIn(),
    })();
    await settle();
    const buttons = fake(document.body)
      .all()
      .filter((el) => el.tag === 'button');
    buttons.find((b) => b.textContent === 'Sign in' && !b.hidden)!.fire('click');
    return { asked, signIns: hub.signIns };
  }

  it('saves the offline game first, and asks when it cannot be saved', async () => {
    const save = vi.fn(() => true);
    const saved = await open({ save });
    expect(save).toHaveBeenCalledTimes(1);
    expect(saved.signIns).toEqual(['peoples-bitcoin']);
    const lost = await open({ save: () => false });
    expect(lost.asked).toEqual(['This game is not being saved. Sign in and lose it?']);
    expect(lost.signIns).toEqual([]);
  });

  it('leaves an online world first', async () => {
    const leaveWorld = vi.fn();
    expect((await open({ leaveWorld })).signIns).toEqual(['peoples-bitcoin']);
    expect(leaveWorld).toHaveBeenCalledTimes(1);
  });
});

describe('the wiring in main.ts', () => {
  const main = new TextDecoder().decode(readFileSync('src/main.ts'));
  const boot = main.slice(main.indexOf('async function boot()'));

  it('looks at how the visit began before anything reads the address', () => {
    const begin = boot.indexOf('beginHubVisit(');
    expect(begin).toBeGreaterThan(0);
    expect(begin).toBeLessThan(boot.indexOf('location.'));
    expect(begin).toBeLessThan(boot.indexOf('hubVisitStarting('));
    expect(begin).toBeLessThan(boot.indexOf('new HubBridge('));
  });

  it('watches for the way back from the sign-in before the main menu can start one', () => {
    const watch = boot.indexOf('account?.reloadOnReturn(window)');
    expect(watch).toBeGreaterThan(0);
    expect(watch).toBeLessThan(boot.indexOf('chooseOnline('));
  });

  it('leaves for the sign-in through HubAccount alone, which knows the game under way', () => {
    expect(main).not.toMatch(/sdk\.signIn/);
    expect(main.match(/account\.playing = /g)).toHaveLength(1);
    // Whether to ask goes by what really happened to the save.
    expect(main).toMatch(/takenOver: \(\) => frozen,\s+save: persist,/);
  });

  it('gives the Hub items window that same way, and none in the test world', () => {
    // `accountButton` is undefined there, and then the window has no Sign in (hub-items.test.ts).
    const opener = boot.indexOf('hubItemsOpener({');
    expect(boot.slice(opener, boot.indexOf('});', opener))).toMatch(
      /^ {4}signIn: accountButton\?\.run,$/m,
    );
    expect(opener).toBeGreaterThan(boot.indexOf('const accountButton'));
  });

  it('tells the exchange window when the session is over, and which exchange is not confirmed', () => {
    expect(main).toMatch(/onlineExchange\?\.ended\(\),\s+onlineExchange\?\.undecided\(\),\s+\);/);
  });

  it('keeps an undecided exchange in this browser, and asks about it before the window is drawn', () => {
    const made = main.indexOf('new OnlineExchange(');
    expect(main.slice(made, main.indexOf(': null;', made))).toMatch(
      /new OpenExchangeStore\(bridge, browserStorage\(\)\),\s+\(err\) => account\?\.refusedInWorld\(err\),\s+\)/,
    );
    expect(main).toMatch(/ {4}void onlineExchange\?\.resume\(\);\s+exchange\.update\(/);
  });

  it('keeps no second copy of the words for an ended session', () => {
    const copies = ['main.ts', 'ui/hubItems.ts', 'ui/exchange.ts', 'game/onlineExchange.ts'];
    for (const file of copies)
      expect(new TextDecoder().decode(readFileSync(`src/${file}`)), file).not.toMatch(
        /session has ended/i,
      );
  });
});
