/**
 * "You earned The Gavel" (src/hub/gavel.ts), on doubles of what hub SDK 0.17.0 adds, so it runs
 * whichever SDK is vendored. On the real SDK and its mock hub: hub-account-sdk.test.ts.
 */
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { HubSdk, InitResult } from '@metaverse/hub-sdk';
import { HubBridge } from '../src/hub/bridge';
import { GavelNews } from '../src/hub/gavel';

const asked = vi.hoisted(() => ({
  /** What each call to the SDK's `announceEarned` got, and its way to show an item. */
  calls: [] as { items?: string[]; ids?: string[]; show(item: object): void }[],
}));

vi.mock('@metaverse/hub-sdk', async (original) => ({
  ...(await original<object>()),
  announceEarned: async (_: HubSdk, init: { items?: string[] }, show: never, ids?: string[]) => {
    asked.calls.push({ items: init.items, ids, show });
  },
}));

const NEWS = 'peoples-bitcoin.gavelNews@alice';
const DONE = { quest_way_out: { complete: true } };
const OPEN = { quest_way_out: { complete: false } };
const TEXT = 'You earned The Gavel. Use it in Sproto Duel.';

let device: Map<string, string>;
let said: string[];

/** A page of Alice's in an online world. `items`: what `init` listed. */
async function visit(items: string[] | undefined, opts: { session?: boolean } = {}) {
  const sdk = {
    init: async () =>
      ({ playerId: 'alice', relics: [], effects: {}, items }) as unknown as InitResult,
    getSession: () => (opts.session === false ? null : { token: 't' }),
    getInventory: async () => ({}),
  } as unknown as HubSdk;
  const bridge = new HubBridge(sdk);
  await bridge.init();
  const store = {
    getItem: (key: string) => device.get(key) ?? null,
    setItem: (key: string, value: string) => void device.set(key, value),
  };
  return new GavelNews(bridge, store, (text) => said.push(text));
}

/** The hub's inventory lists the item: the SDK shows it. */
const confirm = () => asked.calls.at(-1)!.show({ def: { id: 'pb_gavel' }, text: TEXT });
const later = () => vi.advanceTimersByTime(2_000);

beforeEach(() => {
  vi.useFakeTimers();
  device = new Map();
  said = [];
  asked.calls.length = 0;
});
afterEach(() => vi.useRealTimers());

describe('The Gavel', () => {
  it('is announced after The Way Out, once the hub confirms it and not before', async () => {
    const news = await visit(['starter']);
    news.tick(OPEN);
    news.tick(DONE);
    news.tick(DONE);
    expect(asked.calls).toEqual([]);
    later();
    expect(asked.calls).toMatchObject([{ items: ['starter'], ids: ['pb_gavel'] }]);
    expect(said).toEqual([]);
    confirm();
    expect(said).toEqual([TEXT]);
    for (let i = 0; i < 5; i++) news.tick(DONE);
    news.reconnected();
    later();
    confirm();
    expect(asked.calls).toHaveLength(1);
    expect(said).toEqual([TEXT]);
  });

  it('is never announced for another quest, or while this one is open', async () => {
    const news = await visit(['starter']);
    news.tick({ quest_tutorial: { complete: true } });
    news.tick(OPEN);
    later();
    expect(asked.calls).toEqual([]);
    expect(device.size).toBe(0);
  });

  it('is announced on the next visit when the page closed too early', async () => {
    const first = await visit(['starter']);
    first.tick(OPEN);
    first.tick(DONE);
    expect(device.get(NEWS)).toBe('waiting');
    vi.clearAllTimers(); // the page is gone

    const next = await visit(['starter', 'pb_gavel']);
    next.tick(DONE);
    later();
    // The SDK passes over what `items` lists, so the item it is about is left out.
    expect(asked.calls).toMatchObject([{ items: ['starter'], ids: ['pb_gavel'] }]);
    confirm();
    expect(said).toEqual([TEXT]);
    expect(device.get(NEWS)).toBe('said');

    const third = await visit(['starter', 'pb_gavel']);
    third.tick(DONE);
    later();
    expect(asked.calls).toHaveLength(1);
  });

  it('is announced to a player who had finished the quest before the hub had the item', async () => {
    const news = await visit(['starter']);
    news.tick(DONE);
    later();
    confirm();
    expect(said).toEqual([TEXT]);
  });

  it('is no news to a player who owns it already', async () => {
    const news = await visit(['starter', 'pb_gavel']);
    news.tick(DONE);
    later();
    expect(asked.calls).toEqual([]);
    expect(device.size).toBe(0);
  });

  it('is no news either when an owner finishes the quest again', async () => {
    const news = await visit(['starter', 'pb_gavel']);
    news.tick(OPEN);
    news.tick(DONE);
    later();
    expect(asked.calls).toEqual([]);
    expect(device.size).toBe(0);
  });

  it('claims nothing on an unread list: an old item would look new', async () => {
    for (const items of [undefined, []]) {
      const news = await visit(items);
      news.tick(DONE);
      later();
    }
    expect(asked.calls).toEqual([]);
    expect(device.size).toBe(0);
  });

  it('is still announced on an unread list to a player who finishes the quest now', async () => {
    const news = await visit([]);
    news.tick(OPEN);
    news.tick(DONE);
    later();
    confirm();
    expect(said).toEqual([TEXT]);
  });

  it('is looked for again after a reconnect, and announced once', async () => {
    const news = await visit(['starter']);
    news.tick(OPEN);
    news.tick(DONE);
    later();
    news.reconnected();
    later();
    expect(asked.calls).toHaveLength(2);
    asked.calls[0].show({ text: TEXT });
    asked.calls[1].show({ text: TEXT });
    expect(said).toEqual([TEXT]);
  });

  it('is left alone without a hub session, and with an SDK that cannot tell', async () => {
    const standalone = await visit(['starter'], { session: false });
    standalone.tick(OPEN);
    standalone.tick(DONE);
    const sdk = {
      init: async () => ({ playerId: 'alice', relics: [], effects: {}, items: ['starter'] }),
      getSession: () => ({ token: 't' }),
    } as unknown as HubSdk;
    const bridge = new HubBridge(sdk);
    await bridge.init();
    const old = new GavelNews(bridge, null, (text) => said.push(text));
    old.tick(OPEN);
    old.tick(DONE);
    later();
    expect(asked.calls).toEqual([]);
    expect(device.size).toBe(0);
  });

  it('works for the visit when storage is blocked', async () => {
    const news = await visit(['starter']);
    const blocked = () => {
      throw new Error('blocked');
    };
    const bridge = (news as unknown as { bridge: HubBridge }).bridge;
    const here = new GavelNews(bridge, { getItem: blocked, setItem: blocked }, (t) => said.push(t));
    here.tick(OPEN);
    here.tick(DONE);
    later();
    confirm();
    confirm();
    expect(said).toEqual([TEXT]);
  });
});

/** Rewards come from the world server alone (DECISIONS.md): a page that sent them could be faked. */
describe('the page itself', () => {
  function sources(dir: string): string[] {
    return readdirSync(dir).flatMap((name) => {
      const path = `${dir}/${name}`;
      if (statSync(path).isDirectory()) return sources(path);
      return /\.(ts|js)$/.test(name) ? [path] : [];
    });
  }

  it('never earns, reports an event or reports a goal', () => {
    // src/server is the world's own code; in a page only the test world runs it, on a made-up hub.
    const files = sources('src').filter((path) => !path.startsWith('src/server/'));
    expect(files).toContain('src/main.ts');
    const reward = /\.(earnTickets|reportEvent|reportGoal)\b|\breportGoal\b/;
    const senders = files.filter((path) =>
      reward.test(new TextDecoder().decode(readFileSync(path))),
    );
    expect(senders).toEqual([]);
  });
});
