/**
 * The Hub items window: the player's items from the other games, to look at only. What must never
 * go wrong: a list that did not load looking empty, 18+ items without the account's yes, an id
 * shown as a name, and anything of it in the save.
 */
import type { HubSdk } from '@metaverse/hub-sdk';
import * as sdkModule from '@metaverse/hub-sdk';
import * as mockModule from '@metaverse/hub-sdk/mock';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  HubItems,
  itemRows,
  OWN_GAME_WHERE,
  RELIC_WHERE,
  SUMMON_HERE,
  SUMMON_LATER,
  TITLE_WHERE,
  type HubInventory,
  type ItemDef,
} from '../src/hub/items';
import {
  ENTER_FROM_HUB,
  FAILED,
  hubItemsOpener,
  LOADING,
  MATURE_LEFT_OUT,
  OLD_LIST,
  READY,
  SIGN_IN,
  type HubItemsDeps,
} from '../src/ui/hubItems';
import { HUB_ITEMS_LABEL } from '../src/ui/menuOptions';
import { OverlayStack } from '../src/ui/overlay';
import { buildSettingsPanel } from '../src/ui/settings';
import { WorldSelect } from '../src/ui/worldselect';
import { fake, fakeDom, FakeEl } from './domFakes';
import { sessionEndedText } from '../src/hub/account';
import type { SessionState } from '../src/hub/sdkNext';
import { content } from './helpers';

const HERE = 'peoples-bitcoin';
const SUMMON = 'pb_summon_champion_sproto';
const summons = new Set([SUMMON]);

/** The SDK's words for an ended session, which every game shows (0.17.0). */
const ENDED = vi.hoisted(() => ({ saved: 'ENDED, SAVED', device: 'ENDED, ON THIS DEVICE' }));
vi.mock('@metaverse/hub-sdk', async (original) => ({
  ...(await original<typeof import('@metaverse/hub-sdk')>()),
  SESSION_ENDED_TEXT: ENDED,
}));

const def = (row: Partial<ItemDef> & Pick<ItemDef, 'id' | 'name' | 'sort'>): ItemDef => ({
  type: 'wearable',
  sourceGame: 'nobu',
  howTo: '',
  uses: {},
  mature: false,
  status: 'live',
  ...row,
});
const follows = { text: 'Follows you.' };

/** Rows as the hub has them, and made-up ones for the cases it has none of today. */
const CATALOG = [
  def({
    id: SUMMON,
    name: 'Champion Sproto Summon',
    sort: 800,
    sourceGame: 'sproto-fighter',
    howTo: 'Comes with the Tidebreaker Belt.',
  }),
  def({ id: 'pb_summon_nobu', name: 'Nobu Summon', sort: 780, howTo: "Comes with Cone's Tip." }),
  def({
    id: 'pb_gavel',
    name: 'The Gavel',
    sort: 220,
    sourceGame: HERE,
    mature: true,
    howTo: "Finish the quest The Way Out in The People's Bitcoin.",
    uses: { sproto: { text: 'Your staff looks like the Gavel.' } },
  }),
  // Comes with something else and has no use to name: no goal of its own.
  def({ id: 'hpos_skin_golden_sproto', name: 'Golden Sproto', sort: 680, sourceGame: HERE }),
  def({
    id: 'pet_scrapjaw',
    name: 'Scrapjaw',
    type: 'pet',
    sort: 240,
    howTo: 'Beat Scrapjaw in Sproto Open World.',
    uses: { hub: follows, hpos10i: follows, 'sproto-racer': { text: 'Rides in your kart.' } },
  }),
  def({ id: 'test_far', name: 'Far Thing', sort: 250, uses: { 'no-such-game': follows } }),
  def({
    id: 'fighter_duelist_title',
    name: 'Duelist',
    type: 'title',
    sort: 260,
    uses: { hub: { text: 'Shown with your name.' } },
  }),
  def({ id: 'tinubu_crown', name: "Archmage's Crown", type: 'relic', sort: 130 }),
  def({ id: 'duel_staff_nobu', name: 'Nobu Staff', sort: 630 }),
  def({ id: 'test_soon', name: 'Soon', sort: 1, status: 'unreleased', uses: { hub: follows } }),
  def({
    id: 'test_gone',
    name: 'Gone',
    sort: 2,
    status: 'retired',
    sourceGame: HERE,
    uses: { hub: follows },
  }),
];
const PLACES = {
  hub: 'the plaza',
  hpos10i: 'HPOS10I',
  sproto: 'Sproto Duel',
  'sproto-racer': 'Sproto Racer',
};
const EVERYTHING = CATALOG.map((d) => d.id);

const inventory = (owned: string[], more: Partial<HubInventory> = {}): HubInventory => ({
  defs: new Map(CATALOG.map((d) => [d.id, d])),
  targetNames: PLACES,
  matureOk: true,
  items: owned.map((id) => ({ id })),
  shown: {},
  ...more,
});
/** What the SDK answers without a session: nothing at all. */
const NOTHING = inventory([], { defs: new Map(), targetNames: {}, matureOk: false });

class FakeHub {
  playerId: string | null = 'player';
  /** One answer per call; the last one stays. */
  answers: (HubInventory | { code: string } | Promise<HubInventory>)[] = [];
  asked = 0;
  /** Calls of the SDK's own sign-in, which leaves the page at once. */
  signedIn: string[] = [];
  state: SessionState = { status: 'live' };
  private readonly listeners: ((state: SessionState) => void)[] = [];

  /** How the session stands now, told to whoever listens. */
  become(state: SessionState): void {
    this.state = state;
    if (state.status === 'ended' && !state.savesContinue) this.playerId = null;
    for (const listener of this.listeners) listener(state);
  }

  constructor(...answers: FakeHub['answers']) {
    this.answers = answers;
  }

  sdk(): HubSdk {
    return {
      getSession: () => (this.playerId ? { playerId: this.playerId } : null),
      getInventory: async () => {
        this.asked++;
        const answer = await (this.answers.length > 1 ? this.answers.shift()! : this.answers[0]);
        if ('code' in answer) throw Object.assign(new Error(answer.code), answer);
        return answer;
      },
      signIn: (game: string) => this.signedIn.push(game),
      sessionState: () => this.state,
      onSessionState: (listener: (state: SessionState) => void) => this.listeners.push(listener),
    } as unknown as HubSdk;
  }
}
const ENDED_STATE: SessionState = { status: 'ended', reason: 'expired', savesContinue: true };
/** The vendored 0.16.1: a session, and no shared items. */
const oldSdk = { getSession: () => ({ playerId: 'player' }) } as unknown as HubSdk;

const settle = async () => {
  for (let i = 0; i < 20; i++) await Promise.resolve();
};
const ids = (inv: HubInventory) => itemRows(inv, summons).map((r) => r.id);
const where = (id: string) =>
  itemRows(inventory(EVERYTHING), summons).find((r) => r.id === id)!.where;

describe('reading the list', () => {
  it('is not there with an SDK that has no shared items', () => {
    expect(HubItems.from(oldSdk)).toBeNull();
    expect(HubItems.from(new FakeHub(NOTHING).sdk())).not.toBeNull();
  });

  it.each([
    ['no answer', { code: 'timeout' }, 'failed'],
    ['the hub could not read it', { code: 'inventory_unavailable' }, 'failed'],
    ['an empty catalog', NOTHING, 'failed'],
    ['no items at all, though every account has some', inventory([]), 'failed'],
    ['too many calls', { code: 'rate_limited' }, 'busy'],
    ['the session is over', { code: 'session_closed' }, 'ended'],
    ['an older hub', { code: 'unsupported' }, 'unsupported'],
  ] as const)('%s: says so and keeps the last good list', async (_, answer, problem) => {
    const good = inventory(['pet_scrapjaw']);
    const items = HubItems.from(new FakeHub(good, answer).sdk())!;
    expect(await items.read()).toBeNull();
    expect(items.last).toBe(good);
    expect(await items.read()).toBe(problem);
    expect(items.last).toBe(good);
  });

  it("never shows another player's list", async () => {
    const hub = new FakeHub(inventory(['pet_scrapjaw']), { code: 'timeout' });
    const items = HubItems.from(hub.sdk())!;
    await items.read();
    hub.playerId = 'someone-else';
    expect(items.last).toBeNull();
    expect(await items.read()).toBe('failed');
    hub.playerId = null;
    expect(items.last).toBeNull();
    expect(await items.read()).toBe('signed_out');
    expect(hub.asked).toBe(2);
  });

  it('drops an answer that comes for a player who has left', async () => {
    let answer!: (inv: HubInventory) => void;
    const hub = new FakeHub(new Promise<HubInventory>((resolve) => (answer = resolve)));
    const items = HubItems.from(hub.sdk())!;
    const read = items.read();
    hub.playerId = 'someone-else';
    answer(inventory(['pet_scrapjaw']));
    expect(await read).toBe('failed');
    expect(items.last).toBeNull();
  });
});

describe('the rows', () => {
  it('has what works here and what is earned here for everyone, the rest for its owner', () => {
    expect(ids(inventory([]))).toEqual(['pb_gavel', SUMMON]);
    expect(itemRows(inventory([]), summons).every((r) => !r.owned)).toBe(true);
    expect(ids(inventory(['pet_scrapjaw', 'hpos_skin_golden_sproto']))).toEqual([
      'pb_gavel',
      'pet_scrapjaw',
      'hpos_skin_golden_sproto',
      SUMMON,
    ]);
  });

  it('leaves out 18+ items unless the account said yes', () => {
    const no = inventory(EVERYTHING, { matureOk: false });
    expect(ids(no)).not.toContain('pb_gavel');
    expect(ids(inventory(EVERYTHING))).toContain('pb_gavel');
    // Anything but a clear yes is a no.
    const unknown = inventory(EVERYTHING, { matureOk: undefined });
    expect(ids(unknown)).not.toContain('pb_gavel');
  });

  it('leaves out what is not out yet, and ids the catalog does not have', () => {
    const shown = ids(inventory([...EVERYTHING, 'test_unknown']));
    for (const id of ['test_soon', 'test_unknown']) expect(shown).not.toContain(id);
    expect(shown).toContain('pet_scrapjaw');
  });

  it('has an item that is no longer given for its owner alone, marked as retired', () => {
    expect(ids(inventory([]))).not.toContain('test_gone');
    const rows = itemRows(inventory(['test_gone', 'pet_scrapjaw']), summons);
    expect(rows.filter((r) => r.retired).map((r) => r.id)).toEqual(['test_gone']);
  });

  it("marks the summons from the game's own list", () => {
    const rows = itemRows(inventory([SUMMON]), summons);
    expect(rows.find((r) => r.id === SUMMON)).toMatchObject({
      group: 'here',
      owned: true,
      where: SUMMON_HERE,
    });
    expect(where('pb_summon_nobu')).toBe(SUMMON_LATER);
  });

  it('says where each item works, by the names the hub gives', () => {
    expect(where('pet_scrapjaw')).toBe('Works in the plaza, HPOS10I and Sproto Racer.');
    expect(where('fighter_duelist_title')).toBe(TITLE_WHERE);
    expect(where('tinubu_crown')).toBe(RELIC_WHERE);
    expect(where('duel_staff_nobu')).toBe('Works in Sproto Duel.');
    // A place without a name is not shown by its id.
    expect(where('test_far')).toBe(OWN_GAME_WHERE);
    const pet = itemRows(inventory(['pet_scrapjaw']), summons).find((r) => r.id === 'pet_scrapjaw');
    expect(pet!.details).toEqual([
      'The plaza: Follows you.',
      'HPOS10I: Follows you.',
      'Sproto Racer: Rides in your kart.',
      'Beat Scrapjaw in Sproto Open World.',
    ]);
  });

  it("uses this game's own title for a use here: the hub leaves an 18+ game's name out", () => {
    const row = def({ id: 'test_here', name: 'Here', sort: 5, uses: { [HERE]: follows } });
    const inv = inventory([], { defs: new Map([[row.id, row]]) });
    expect(itemRows(inv, summons)[0]).toMatchObject({
      group: 'here',
      where: "Works in The People's Bitcoin.",
    });
  });

  it("the game's list is the relic Sprotos of its own content", () => {
    const own = [...content().sprotos.values()].flatMap((s) => (s.relic ? [s.relic.hubItem] : []));
    expect(own).toEqual([SUMMON]);
  });
});

describe('the window', () => {
  let stored: string[];

  beforeEach(() => {
    fakeDom();
    vi.stubGlobal('HTMLElement', FakeEl);
    vi.stubGlobal('HTMLInputElement', class {});
    vi.stubGlobal('HTMLTextAreaElement', class {});
    vi.spyOn(FakeEl.prototype, 'focus').mockImplementation(function (this: FakeEl) {
      fake(document).activeElement = this;
    });
    FakeEl.prototype.scrollIntoView = () => {};
    stored = [];
    const store = { getItem: () => null, setItem: (k: string) => stored.push(k), removeItem() {} };
    vi.stubGlobal('localStorage', store);
    vi.stubGlobal('sessionStorage', store);
    vi.stubGlobal('location', { href: 'http://localhost/play/peoples-bitcoin/' });
  });
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  const setup = (hub: FakeHub, more: Partial<HubItemsDeps> = {}) => {
    const overlays = new OverlayStack();
    const open = hubItemsOpener({ sdk: hub.sdk(), overlays, content: content(), ...more })!;
    const root = () => fake(document.body).querySelector('.hub-items')!;
    const all = (tag: string) =>
      root()
        .all()
        .filter((e) => e.tag === tag);
    const button = (label: string) =>
      all('button').find((b) => b.textContent === label && !b.hidden);
    return {
      open,
      overlays,
      root,
      button,
      status: () => root().querySelector('.status')!.textContent,
      names: () =>
        root()
          .querySelectorAll('.item-name')
          .map((e) => e.textContent),
      row: (name: string) =>
        root()
          .querySelectorAll('.item-row')
          .find((b) => b.textContent.startsWith(name))!,
      headings: () => all('h3').map((e) => e.textContent),
      focused: () => fake(document.activeElement),
    };
  };

  it('is not offered with an SDK that has no shared items', () => {
    const overlays = new OverlayStack();
    expect(hubItemsOpener({ sdk: oldSdk, overlays, content: content() })).toBeUndefined();
  });

  it('shows the list in three groups, and what an item does when it is chosen', async () => {
    const w = setup(new FakeHub(inventory(['pet_scrapjaw'])));
    w.open();
    expect(w.status()).toBe(LOADING);
    await settle();
    expect(w.status()).toBe(READY);
    expect(w.headings()).toEqual(['Works in this game', 'Earned in this game', 'Your other items']);
    expect(w.names()).toEqual(['Champion Sproto Summon', 'The Gavel', 'Scrapjaw']);
    expect(w.row('The Gavel').textContent).toContain('Not yours yet');
    expect(w.row('Scrapjaw').textContent).not.toContain('Not yours yet');

    const more = () => w.row('Scrapjaw').parent!.querySelector('.item-more')!;
    expect(more().hidden).toBe(true);
    w.row('Scrapjaw').fire('click');
    expect(more().hidden).toBe(false);
    expect(more().textContent).toContain('Sproto Racer: Rides in your kart.');
    expect(w.row('Scrapjaw')['aria-expanded']).toBe('true');
    w.row('Scrapjaw').fire('click');
    expect(more().hidden).toBe(true);
  });

  it('a first read that fails is no empty list: it says so and tries again', async () => {
    const hub = new FakeHub({ code: 'offline' }, NOTHING, inventory(['pet_scrapjaw']));
    const w = setup(hub);
    w.open();
    await settle();
    for (let i = 0; i < 2; i++) {
      expect(w.names()).toEqual([]);
      expect(w.status()).toContain(FAILED);
      expect(w.focused().textContent).toBe('Try again');
      w.button('Try again')!.fire('click');
      expect(w.status()).toBe(LOADING);
      await settle();
    }
    expect(w.names()).toContain('Scrapjaw');
    expect(w.button('Try again')).toBeUndefined();
    // The pressed button is gone: the first row has the focus, not nothing.
    expect(w.focused()).toBe(w.row('Champion'));
  });

  it('keeps the last list after a failed read, also when it is opened again', async () => {
    const w = setup(new FakeHub(inventory(['pet_scrapjaw']), { code: 'inventory_unavailable' }));
    w.open();
    await settle();
    w.button('Back')!.fire('click');
    expect(w.overlays.isOpen).toBe(false);
    w.open();
    expect(w.names()).toContain('Scrapjaw'); // at once, before the hub answers
    expect(w.focused()).toBe(w.row('Champion'));
    await settle();
    expect(w.names()).toContain('Scrapjaw');
    expect(w.status()).toContain(OLD_LIST);
    expect(w.button('Try again')).toBeDefined();
  });

  it('an answer leaves the open row and the focus where they are', async () => {
    const hub = new FakeHub(inventory(['pet_scrapjaw']));
    const w = setup(hub);
    w.open();
    await settle();
    w.button('Back')!.fire('click');
    hub.answers = [
      inventory(['pet_scrapjaw', 'fighter_duelist_title'], {
        shown: { title: 'fighter_duelist_title' },
      }),
    ];
    w.open();
    w.row('Scrapjaw').fire('click');
    w.row('Scrapjaw').focus();
    await settle();
    expect(w.row('Duelist').textContent).toContain('Worn');
    expect(w.focused()).toBe(w.row('Scrapjaw'));
    expect(w.row('Scrapjaw')['aria-expanded']).toBe('true');
  });

  it('without a session it offers the way to sign in that the page gave it, and no list', async () => {
    const hub = new FakeHub(NOTHING);
    hub.playerId = null;
    const signIn = vi.fn();
    const w = setup(hub, { signIn });
    w.open();
    await settle();
    expect(w.status()).toBe(SIGN_IN);
    expect(w.names()).toEqual([]);
    expect(w.button('Try again')).toBeUndefined();
    w.button('Sign in')!.fire('click');
    expect(signIn).toHaveBeenCalledTimes(1);
    expect(hub.signedIn).toEqual([]);
  });

  it('never signs in by itself: the SDK would leave at once, with a game that is not saved', async () => {
    const hub = new FakeHub(NOTHING);
    hub.playerId = null;
    const w = setup(hub);
    w.open();
    await settle();
    expect(w.button('Sign in')).toBeUndefined();
    expect(w.status()).toBe(ENTER_FROM_HUB);
  });

  it('a session that is over keeps the list and offers Sign in', async () => {
    const hub = new FakeHub(inventory(['pet_scrapjaw']), { code: 'session_closed' });
    const w = setup(hub, { signIn() {} });
    w.open();
    await settle();
    w.button('Back')!.fire('click');
    w.open();
    await settle();
    expect(w.names()).toContain('Scrapjaw');
    expect(w.status()).toBe(`${ENDED.saved} ${OLD_LIST}`);
    expect(ENDED.saved).toBe(sessionEndedText('world'));
    expect(w.button('Sign in')).toBeDefined();
  });

  it('notices by itself that the session ends, and offers Sign in beside a list that still loads', async () => {
    const hub = new FakeHub(inventory(['pet_scrapjaw']));
    const w = setup(hub, { signIn() {} });
    w.open();
    await settle();
    expect(w.button('Sign in')).toBeUndefined();
    w.row('Scrapjaw').focus();
    hub.become(ENDED_STATE);
    await settle();
    expect(w.status()).toBe(ENDED.saved);
    expect(w.names()).toContain('Scrapjaw');
    expect(w.focused()).toBe(w.row('Scrapjaw'));
    expect(w.button('Sign in')).toBeDefined();
    expect(w.button('Try again')).toBeUndefined();
  });

  it("takes the list away when the player signs out elsewhere: it is that account's", async () => {
    const hub = new FakeHub(inventory(['pet_scrapjaw']));
    const w = setup(hub, { signIn() {} });
    w.open();
    await settle();
    hub.become({ status: 'ended', reason: 'signed_out', savesContinue: false });
    await settle();
    expect(w.names()).toEqual([]);
    expect(w.status()).toBe(SIGN_IN);
    expect(w.focused().textContent).toBe('Sign in');
  });

  it('gets the list when a slow hub signs the player in, and asks nothing while it is closed', async () => {
    const hub = new FakeHub(inventory(['pet_scrapjaw']));
    hub.playerId = null;
    const w = setup(hub, { signIn() {} });
    w.open();
    await settle();
    expect(w.status()).toBe(SIGN_IN);
    hub.playerId = 'player';
    hub.become({ status: 'live' });
    await settle();
    expect(w.status()).toBe(READY);
    expect(w.names()).toContain('Scrapjaw');
    w.button('Back')!.fire('click');
    hub.become(ENDED_STATE);
    await settle();
    expect(hub.asked).toBe(1);
  });

  it('marks what is no longer given', async () => {
    const w = setup(new FakeHub(inventory(['test_gone', 'pet_scrapjaw'])));
    w.open();
    await settle();
    expect(w.row('Gone').textContent).toContain('Retired');
    expect(w.row('Scrapjaw').textContent).not.toContain('Retired');
  });

  it('says so when 18+ items are left out, and how to see them', async () => {
    const said = async (inv: HubInventory) => {
      const w = setup(new FakeHub(inv));
      w.open();
      await settle();
      const text = w.root().querySelector('.menu-scroll')!.textContent;
      w.button('Back')!.fire('click');
      return text;
    };
    const owner = await said(inventory(EVERYTHING, { matureOk: false }));
    expect(owner).toContain(MATURE_LEFT_OUT);
    expect(owner).not.toContain('Gavel');
    expect(await said(inventory(EVERYTHING))).not.toContain(MATURE_LEFT_OUT);
    // Nothing is missing when the hub has no 18+ item to list.
    const none = CATALOG.filter((d) => !d.mature).map((d) => [d.id, d] as const);
    const plain = inventory(['pet_scrapjaw'], { defs: new Map(none), matureOk: false });
    expect(await said(plain)).not.toContain(MATURE_LEFT_OUT);
  });

  it('holds the offline game while it is up, once', () => {
    const calls: string[] = [];
    const w = setup(new FakeHub(inventory([])));
    const pause = () => {
      calls.push('hold');
      return () => calls.push('go on');
    };
    w.open(pause);
    w.open(pause);
    expect(calls).toEqual(['hold']);
    w.button('Back')!.fire('click');
    expect(calls).toEqual(['hold', 'go on']);
  });

  it('writes nothing in the browser, and closed it keeps no rows', async () => {
    const w = setup(new FakeHub(inventory(EVERYTHING)));
    w.open();
    await settle();
    const root = w.root();
    expect(root.querySelectorAll('.item-row').length).toBeGreaterThan(5);
    w.button('Back')!.fire('click');
    expect(root.querySelectorAll('.item-row')).toEqual([]);
    expect(stored).toEqual([]);
  });

  it('no id is anywhere in the window, nor the old name of the Crown', async () => {
    const w = setup(new FakeHub(inventory([...EVERYTHING, 'test_unknown'])));
    w.open();
    await settle();
    expect(w.names()).toContain("Archmage's Crown");
    for (const e of w.root().all()) {
      const said = [e.textContent, e.title, e.className, e.ariaLabel, ...Object.values(e.dataset)];
      for (const id of [...EVERYTHING, 'test_unknown', 'no-such-game', 'tinubu'])
        expect(said.join(' ').toLowerCase()).not.toContain(id);
    }
  });

  describe('where it is opened', () => {
    const labels = (root: FakeEl) =>
      root
        .all()
        .filter((e) => e.tag === 'button')
        .map((e) => e.textContent);

    it.each([true, false])('world select, when there are shared items (%s)', async (has) => {
      let opened = 0;
      const noop = () => {};
      const floor = new WorldSelect(null, 'sim', {
        hub: noop,
        controls: noop,
        settings: noop,
        hubItems: has ? () => opened++ : undefined,
      });
      void floor.choose();
      const root = fake(document.body).querySelector('.world-select')!;
      expect(labels(root).includes(HUB_ITEMS_LABEL)).toBe(has);
      const button = root.all().find((e) => e.textContent === HUB_ITEMS_LABEL);
      button?.fire('click');
      expect(opened).toBe(has ? 1 : 0);
    });

    it.each([true, false])('the Settings tab, when there are shared items (%s)', (has) => {
      let opened = 0;
      const noop = () => {};
      const tab = fake(
        buildSettingsPanel(noop, noop, noop, false, noop, undefined, {
          openDesk: noop,
          mainMenu: noop,
          controls: noop,
          hubItems: has ? () => opened++ : undefined,
        }),
      );
      expect(labels(tab).includes(HUB_ITEMS_LABEL)).toBe(has);
      tab
        .all()
        .find((e) => e.textContent === HUB_ITEMS_LABEL)
        ?.fire('click');
      expect(opened).toBe(has ? 1 : 0);
    });
  });
});

// ── With the hub's own mock ────────────────────────────────────────────────
// Hub SDK 0.17.0 brings it. Until that is vendored these skip themselves.
interface MockHub {
  player(): { give(id: string): void; matureOk: boolean };
  enter(game: string): Promise<string>;
  page(game: string, at: { hash: string }): { env: Parameters<typeof sdkModule.createHubSdk>[0] };
  fail(rpc: string, how: string): void;
  advance(ms: number): void;
}
const createMockHub = (mockModule as { createMockHub?: () => MockHub }).createMockHub;

describe.skipIf(!createMockHub)('against the mock hub (needs hub SDK 0.17.0)', () => {
  const RELICS = [
    'hpos10i_core',
    'genesis_shard',
    'cones_tip',
    'tinubu_crown',
    'tidebreaker_belt',
    'breakwater_coin',
    'marina_anchor',
  ];
  const visit = async (matureOk: boolean) => {
    const hub = createMockHub!();
    hub.player().matureOk = matureOk;
    for (const id of [...RELICS, 'pb_gavel', 'fighter_duelist_title']) hub.player().give(id);
    const page = hub.page(HERE, { hash: await hub.enter(HERE) });
    const sdk = sdkModule.createHubSdk(page.env);
    await sdk.init(HERE);
    return { hub, sdk, items: HubItems.from(sdk)! };
  };

  it('names every item and place, and never an id', async () => {
    const { items } = await visit(true);
    expect(await items.read()).toBeNull();
    const rows = itemRows(items.last!, summons);
    expect(rows.length).toBeGreaterThan(30);
    expect(rows.find((r) => r.id === SUMMON)).toMatchObject({ group: 'here', owned: true });
    expect(rows.find((r) => r.id === 'pb_gavel')).toMatchObject({ group: 'earned', owned: true });
    for (const row of rows) {
      const said = [row.name, row.where, ...row.details].join(' ');
      expect(said).not.toMatch(/tinubu|undefined|_/i);
      expect(row.where).not.toBe(OWN_GAME_WHERE);
    }
  });

  it('hides the 18+ items of an account that has not said yes', async () => {
    const { items } = await visit(false);
    expect(await items.read()).toBeNull();
    const rows = itemRows(items.last!, summons);
    expect(rows.length).toBeGreaterThan(20);
    for (const row of rows) expect(items.last!.defs.get(row.id)!.mature).toBe(false);
  });

  it('a read that fails keeps the list', async () => {
    const { hub, items } = await visit(true);
    await items.read();
    const before = items.last;
    hub.fail('inventory.get', 'timeout');
    expect(await items.read()).toBe('failed');
    expect(items.last).toBe(before);
    hub.fail('inventory.get', 'session_closed');
    expect(await items.read()).toBe('ended');
    expect(items.last).toBe(before);
  });

  it('a session that ran out still reads the list, and says that it has ended', async () => {
    const { hub, sdk, items } = await visit(true);
    await items.read();
    const before = items.last;
    hub.advance(7 * 3_600_000);
    await sdk.getTicketBalance().catch(() => undefined);
    await sdk.exchange(10, 'after-the-end').catch(() => undefined);
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(await items.read()).toBe('over');
    expect(items.last).not.toBe(before);
    expect(items.last!.items.length).toBe(before!.items.length);
  });

  it('shows a retired Relic and what came with it to their owner', async () => {
    const { hub, items } = await visit(true);
    const retired = async () => {
      expect(await items.read()).toBeNull();
      return itemRows(items.last!, summons).flatMap((r) => (r.retired ? [r.name] : []));
    };
    expect(await retired()).toEqual([]);
    hub.player().give('dragon_scale');
    expect(await retired()).toEqual(['Dragon Scale', 'Soldier Pet', 'Shooter Staff']);
  });
});
