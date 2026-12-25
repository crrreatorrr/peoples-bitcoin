/**
 * One friends list, on the real hub SDK against its mock hub: whether the page offers it, the
 * requests that wait, and what "Add friend" does. The windows: friends-windows.test.ts.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createHubSdk, HubSdkError, type HubFeature } from '@metaverse/hub-sdk';
import { createMockHub, type MockHub } from '@metaverse/hub-sdk/mock';
import { AddFriend, GUEST_HINT, RequestNews } from '../src/game/friends';
import { sessionEndedText } from '../src/hub/account';
import { HUB_GAME_ID, HubBridge } from '../src/hub/bridge';
import { friendRefusal, HubFriends } from '../src/hub/friends';
import { HubSocial } from '../src/hub/social';
import { FRIENDS } from '../src/input/config';
import type { SocialIn } from '../src/net/protocol';
import { withOldNames, type OldNamesHub } from './friendsHub';

const ME = 'player-1';
const BOB = { userId: 'bob', name: 'Bob' };
const HOUR = 3_600_000;
const pass = (ms = 0) => vi.advanceTimersByTimeAsync(ms);

let hub: MockHub;

/** The game's page in a world. `old: false`: a hub from before `pb.friends_move`. */
async function load({ me = ME, old = true, off = false } = {}) {
  const page = hub.page(HUB_GAME_ID, { hash: await hub.enter(HUB_GAME_ID, { player: me }) });
  let names: OldNamesHub | null = null;
  if (old) {
    names = withOldNames(hub, page, me);
    names.off = off;
  }
  const bridge = new HubBridge(createHubSdk(page.env));
  const social = new HubSocial(bridge);
  social.follow();
  await bridge.init();
  const friends = new HubFriends(bridge, social);
  const said: string[] = [];
  const say = (text: string, kind: string) => said.push(kind === 'warning' ? `! ${text}` : text);
  const world: SocialIn[] = [];
  const add = new AddFriend({ friends, send: (op) => world.push(op), say });
  let looking = false;
  new RequestNews(
    friends,
    (text) => said.push(text),
    () => looking,
  );
  friends.look();
  await pass();
  return {
    friends,
    names: names!,
    said,
    world,
    addBob: () => add.add(BOB),
    look: (on: boolean) => (looking = on),
  };
}
const oldWay = { op: 'addFriend', name: 'Bob', id: 'p:bob' };
const listOf = async (id: string) =>
  (await hub.plaza(id).social.friends.list()).map((f) => [f.userId, f.state]);
const asks = (id: string) => hub.plaza(id).social.friends.add({ userId: ME });

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal('localStorage', undefined);
  vi.spyOn(console, 'warn').mockImplementation(() => {});
  hub = createMockHub({ HubSdkError });
  for (const id of ['bob', 'cem', 'dee']) hub.player(id);
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('whether the hub has it', () => {
  it('is on where the hub answers, and nothing is sent by itself', async () => {
    const { friends, names } = await load();
    names.names = [BOB];
    await pass(5 * 60_000);
    expect(friends.on).toBe(true);
    expect(names.calls.every((call) => call.ask === undefined)).toBe(true);
    expect(hub.calls('friends.add')).toEqual([]);
    expect(await listOf('bob')).toEqual([]);
  });

  it('is off on a hub that does not know the call, which is asked once and never again', async () => {
    const { friends, world, addBob, said } = await load({ old: false });
    const rpc = vi.spyOn(friends['bridge'].sdk, 'rpc' as never);
    for (let i = 0; i < 5; i++) {
      await pass(FRIENDS.lookAgainMs);
      friends.look();
    }
    expect(friends.on).toBe(false);
    expect(rpc).not.toHaveBeenCalledWith('pb.friends_move', {}); // `load` has asked
    expect(hub.calls('friends.list')).toEqual([]);
    await addBob();
    expect([world, said]).toEqual([[oldWay], []]);
    expect(hub.calls('friends.add')).toEqual([]);
  });

  it('is off, and asks for nothing, with the switch off or on a hub without friends', async () => {
    for (const features of [['identity.v1', 'items.v1'], []] as HubFeature[][]) {
      hub = createMockHub({ HubSdkError, features });
      const { friends, names, world, addBob } = await load();
      expect([friends.on, names.calls]).toEqual([false, []]);
      await addBob();
      expect(world).toEqual([oldWay]);
    }
  });

  it('looks again after a moment without an answer', async () => {
    const page = await load({ off: true });
    expect(page.friends.on).toBe(false);
    page.names.off = false;
    page.friends.look();
    await pass();
    expect(page.friends.on).toBe(false); // not with every list of the world
    await pass(FRIENDS.lookAgainMs);
    page.friends.look();
    await pass();
    expect(page.friends.on).toBe(true);
  });

  it('goes off when the switch goes off, and Add friend is the old one again', async () => {
    const { friends, names, addBob, world, said } = await load();
    const seen: boolean[] = [];
    friends.onChange(() => seen.push(friends.on));
    names.off = true;
    await expect(friends.oldNames()).rejects.toThrow();
    expect([friends.on, seen]).toEqual([false, [false]]);
    await addBob();
    expect([world, said]).toEqual([[oldWay], []]);
  });

  it('a switch that goes off during Add friend still adds them in the game', async () => {
    const { friends, addBob, world, said } = await load();
    hub.fail('friends.add', { error: 'unsupported' });
    await addBob();
    expect([friends.on, world, said]).toEqual([false, [oldWay], []]);
  });
});

describe('requests that wait', () => {
  it('are read at the start and when the hub has news, and told in the chat once', async () => {
    await asks('bob');
    const { friends, said } = await load();
    expect(friends.requests).toEqual([{ userId: 'bob', name: 'bob' }]);
    expect(said).toEqual(['A friend request waits for you under Friends & Settings.']);
    await asks('cem');
    await asks('dee');
    await pass(2 * 60_000);
    expect(friends.requests.map((r) => r.userId).sort()).toEqual(['bob', 'cem', 'dee']);
    expect(said.slice(1)).toEqual(['3 friend requests wait for you under Friends & Settings.']);
    await pass(10 * 60_000);
    expect(said).toHaveLength(2);
  });

  it('are not told while the player looks at them', async () => {
    const { said, look } = await load();
    look(true);
    await asks('bob');
    await pass(2 * 60_000);
    expect(said).toEqual([]);
  });

  it('are read at most every 30 s while nobody looks', async () => {
    const { friends } = await load();
    const reads = () => hub.calls('friends.list').filter((c) => c.userId === ME).length;
    const before = reads();
    for (let i = 0; i < 10; i++) {
      friends.soon();
      await pass(3000);
    }
    expect(reads() - before).toBeLessThanOrEqual(2);
  });

  it('news that came while the window was open is read after it closed', async () => {
    const { friends, said, look } = await load();
    const list = vi.spyOn(friends['social'].client!.friends, 'list');
    look(true);
    friends.watch(true);
    await friends.read();
    friends.soon(); // the hub told of a change, and the read is planned
    const before = list.mock.calls.length;
    await asks('bob');
    friends.watch(false);
    look(false);
    await pass(FRIENDS.readEveryMs);
    expect(list.mock.calls.length).toBe(before + 1);
    expect(said).toEqual(['A friend request waits for you under Friends & Settings.']);
  });

  it('a planned read that fails while the window is open is tried again', async () => {
    const { friends } = await load();
    const list = vi.spyOn(friends['social'].client!.friends, 'list');
    friends.watch(true);
    list.mockRejectedValueOnce(new HubSdkError('timeout', 'x'));
    friends.soon();
    await pass(FRIENDS.readOpenMs);
    expect(list).toHaveBeenCalledTimes(1);
    await pass(FRIENDS.readOpenMs);
    expect(list).toHaveBeenCalledTimes(2);
  });

  it('a read that failed in the window is made up for after it closed', async () => {
    const { friends } = await load();
    const list = vi.spyOn(friends['social'].client!.friends, 'list');
    friends.watch(true);
    list.mockRejectedValueOnce(new HubSdkError('timeout', 'x'));
    await expect(friends.read()).rejects.toThrow();
    friends.watch(false);
    await pass(FRIENDS.readEveryMs);
    expect(list).toHaveBeenCalledTimes(2);
    // It closed before the read had failed.
    friends.watch(true);
    let fail: (err: unknown) => void = () => {};
    list.mockReturnValueOnce(new Promise((_, no) => (fail = no)));
    const read = friends.read();
    friends.watch(false);
    fail(new HubSdkError('timeout', 'x'));
    await expect(read).rejects.toThrow();
    await pass(FRIENDS.readEveryMs);
    expect(list).toHaveBeenCalledTimes(4);
    // And nothing more once it is read.
    friends.watch(true);
    friends.watch(false);
    await pass(FRIENDS.readEveryMs);
    expect(list).toHaveBeenCalledTimes(4);
  });

  it('Accept makes friends on both sides', async () => {
    await asks('bob');
    const { friends } = await load();
    expect(await friends.answer('bob', true)).toBe('friends');
    expect(friends.requests).toEqual([]);
    expect(await listOf(ME)).toEqual([['bob', 0]]);
    expect(await listOf('bob')).toEqual([[ME, 0]]);
  });

  it('Decline ends the request, and nothing else', async () => {
    await asks('bob');
    await asks('cem');
    const { friends, said } = await load();
    expect(await friends.answer('bob', false)).toBe('declined');
    expect(said).toHaveLength(1); // the one that is left is no news
    expect(friends.requests.map((r) => r.userId)).toEqual(['cem']);
    expect(await listOf(ME)).toEqual([['cem', 2]]);
    expect(await listOf('bob')).toEqual([]);
  });

  it('a list that was asked for before the answer does not bring the request back', async () => {
    await asks('bob');
    const { friends } = await load();
    let late: () => void = () => {};
    const list = vi.spyOn(friends['social'].client!.friends, 'list');
    list.mockReturnValueOnce(
      new Promise((done) => {
        late = () => done([{ userId: 'bob', username: 'bob', online: false, state: 2 }]);
      }),
    );
    const reading = friends.read();
    await friends.answer('bob', true);
    late();
    await reading;
    expect(friends.requests).toEqual([]);
  });

  it('a request taken back looks the same as one a block has ended', async () => {
    for (const end of ['remove', 'block'] as const) {
      hub.reset();
      hub.player('bob');
      await asks('bob');
      const { friends } = await load();
      await hub.plaza('bob').social.friends[end](ME);
      expect(await friends.answer('bob', true)).toBe('gone');
    }
  });

  it('are not asked for by a guest', async () => {
    hub.player('visitor').guest = true;
    const { friends } = await load({ me: 'visitor' });
    await pass(5 * 60_000);
    expect([friends.on, friends.guest]).toEqual([true, true]);
    expect(hub.calls('friends.list').filter((c) => c.userId === 'visitor')).toEqual([]);
  });
});

describe('Add friend on a player', () => {
  it('sends a request in the hub and nothing to the world', async () => {
    const { addBob, said, world } = await load();
    await addBob();
    expect(said).toEqual(['Your friend request to Bob waits for an answer.']);
    expect(world).toEqual([]);
    expect(await listOf('bob')).toEqual([[ME, 2]]);
  });

  it('makes friends of somebody who has asked', async () => {
    await asks('bob');
    const { addBob, said } = await load();
    await addBob();
    expect(said.at(-1)).toBe('You and Bob are friends.');
  });

  it('says the same when Bob has blocked the player', async () => {
    await hub.plaza('bob').social.friends.block(ME);
    const { addBob, said } = await load();
    await addBob();
    await addBob();
    expect(new Set(said)).toEqual(new Set(['Your friend request to Bob waits for an answer.']));
  });

  it('a guest adds them in the game as before, and hears of the account once', async () => {
    hub.player('visitor').guest = true;
    const { addBob, said, world } = await load({ me: 'visitor' });
    await addBob();
    await addBob();
    expect(world).toEqual([oldWay, oldWay]);
    expect(said).toEqual([GUEST_HINT]);
    expect(hub.calls('friends.add')).toEqual([]);
  });

  it('adds a guest in this game as before, and says that it is for this game only', async () => {
    hub.player('bob').guest = true;
    const { addBob, said, world } = await load();
    await addBob();
    expect(world).toEqual([oldWay]);
    expect(said).toEqual(['Bob has no hub account, so you add them in this game only.']);
  });

  it('sends one request however often it is pressed, and says when the hub is slow', async () => {
    const { friends, addBob, said, world } = await load();
    let answer: (now: 'waits') => void = () => {};
    const add = vi.spyOn(friends, 'add');
    add.mockImplementation(() => new Promise((done) => (answer = done)));
    const slow = 'Asking the hub about Bob. This takes a moment.';
    const first = addBob();
    await pass(FRIENDS.slowMs - 1);
    expect(said).toEqual([]);
    await pass(1);
    expect(said).toEqual([slow]);
    await addBob();
    await addBob();
    expect([add.mock.calls.length, said]).toEqual([1, [slow]]);
    answer('waits');
    await first;
    const waits = 'Your friend request to Bob waits for an answer.';
    expect(said).toEqual([slow, waits]);
    // An impatient second press hears it at once; a quick answer says nothing of a wait.
    const second = addBob();
    await addBob();
    expect([add.mock.calls.length, said.at(-1)]).toEqual([2, slow]);
    answer('waits');
    await second;
    await pass(60_000);
    expect(said).toEqual([slow, waits, slow, waits]);
    expect(world).toEqual([]);
  });

  it('says why not', async () => {
    const { addBob, said } = await load();
    const why = async (error: string, more = {}) => {
      hub.fail('friends.add', { error, ...more });
      await addBob();
      return said.at(-1);
    };
    const no = '! Bob was not asked.';
    expect(await why('muted')).toBe(`${no} You cannot send friend requests right now.`);
    expect(await why('blocked_by_you')).toBe(
      `${no} You have blocked them. Unblock them in the plaza first.`,
    );
    expect(await why('rate_limited', { retryAt: Date.now() + 5 * HOUR })).toBe(
      `${no} Not so fast. Try again in 5 hours.`,
    );
    expect(await why('session_closed')).toBe(`${no} ${sessionEndedText('world')}`);
    hub.network('lost_answer');
    const lost = addBob();
    await pass(60_000);
    await lost;
    expect(said.at(-1)).toBe(
      '! The hub did not answer, so Bob may not have been asked. Try again in a moment.',
    );
  });

  it('has words for every refusal of the hub', () => {
    const codes = 'not_found self muted blocked_by_you friends_full requests_full rate_limited';
    const texts = codes.split(' ').map((code) => friendRefusal({ code }));
    expect(new Set(texts).size).toBe(7);
    for (const text of texts) expect(text).not.toMatch(/_|did not work/);
  });
});

describe('the old names', () => {
  it('are listed as the hub has them, and only those chosen are asked', async () => {
    const { friends, names } = await load();
    names.names = [BOB, { userId: 'cem', name: 'Cem' }, { userId: 'dee', name: 'Dee' }];
    expect(await friends.ask(['cem'])).toEqual({
      asked: [{ userId: 'cem', state: 'waits' }],
      left: 49,
    });
    expect(await friends.oldNames()).toEqual({
      names: [
        { userId: 'bob', name: 'Bob', state: 'ask' },
        { userId: 'cem', name: 'Cem', state: 'waits' },
        { userId: 'dee', name: 'Dee', state: 'ask' },
      ],
      left: 49,
    });
    expect(await listOf('bob')).toEqual([]);
  });

  it('survive an answer that is not what the contract says', async () => {
    const { friends } = await load();
    const rpc = vi.spyOn(friends['bridge'].sdk, 'rpc' as never) as ReturnType<typeof vi.fn>;
    for (const odd of [null, {}, { names: 'x', left: 'y' }, { names: [null, { userId: 3 }] }]) {
      rpc.mockResolvedValueOnce(odd);
      expect(await friends.oldNames()).toEqual({ names: [], left: 0 });
    }
    rpc.mockResolvedValueOnce({ names: [{ userId: 'a', name: 'A', state: 'later' }], left: 2 });
    expect((await friends.oldNames()).names[0].state).toBe('no');
  });
});
