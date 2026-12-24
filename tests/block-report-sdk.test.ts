/**
 * Block and Report on the real hub SDK, against the mock hub that comes with 0.17.0. The vendored
 * 0.16.1 has no such mock, so these skip themselves until 0.17.0 is vendored; block-report.test.ts
 * covers the same on doubles meanwhile.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import * as sdkModule from '@metaverse/hub-sdk';
import { createHubSdk, HubSdkError, type HubSdkEnv } from '@metaverse/hub-sdk';
import * as mockEntry from '@metaverse/hub-sdk/mock';
import { BlockReport, REPORT_UNANSWERED, type Line, type Sent } from '../src/game/blockReport';
import { sessionEndedText } from '../src/hub/account';
import { HUB_GAME_ID, HubBridge } from '../src/hub/bridge';
import { HubSocial, type ReportReason } from '../src/hub/social';

/** What these tests use of the SDK's mock (createMockHub, 0.17.0). */
interface Friend {
  userId: string;
  state: number;
  place?: { where: string };
}
interface MockHub {
  player(id?: string): { id: string; guest: boolean; befriend(other: string): void };
  enter(game: string, opts?: { player?: string }): Promise<string>;
  page(game: string, opts?: { hash?: string }): { env: HubSdkEnv };
  plaza(playerId?: string): { social: { friends: { list(): Promise<Friend[]> } } };
  fail(rpc: string, how: string | { error: string; [detail: string]: unknown }): void;
  network(state: 'up' | 'offline' | 'lost_answer'): void;
  calls(rpc?: string): readonly { userId: string; body: Record<string, unknown> }[];
  now(): number;
  advance(ms: number): void;
}
const { createMockHub } = mockEntry as unknown as {
  createMockHub?: (options?: object) => MockHub;
};

const BOB = { userId: 'bob', name: 'Bob' };
const BEAT_MS = 45_000;
const HOUR = 3_600_000;
const NOT_SENT = 'The report was not sent.';

it('the vendored SDK and what the game takes from it come together', () => {
  // With 0.16.1 neither is there, and nothing new shows in the game.
  expect('socialFromSdk' in sdkModule).toBe(createMockHub !== undefined);
});

describe.skipIf(!createMockHub)('on the real SDK and its mock hub', () => {
  let hub: MockHub;

  /** The game's page after `init`, and a report window whose answers are kept. */
  async function load(player?: string) {
    const page = hub.page(HUB_GAME_ID, { hash: await hub.enter(HUB_GAME_ID, { player }) });
    const bridge = new HubBridge(createHubSdk(page.env));
    const social = new HubSocial(bridge);
    social.follow();
    await bridge.init();
    await vi.advanceTimersByTimeAsync(0);
    const said: string[] = [];
    let send: (reason: ReportReason) => Promise<Sent> = async () => ({ ok: true });
    const block = new BlockReport({
      social,
      world: 2,
      selfId: () => 'p:me',
      send: () => {},
      say: (text) => said.push(text),
      ask: (_name, yes) => yes(),
      openReport: (_who, _line, run) => (send = run),
    });
    const report = async (line: Line | null = null, who = BOB) => {
      block.report(who, line);
      return send('harassment');
    };
    /** The world does not have Bob, so the page asks the hub. */
    const blockBob = async () => {
      block.block(BOB);
      block.heard({ ch: 'system', text: 'Unable to add Bob - they have left this world.' });
      await vi.advanceTimersByTimeAsync(0);
      block.stop();
    };
    return { bridge, social, said, report, blockBob };
  }

  const seenBy = async (friend: string) =>
    (await hub.plaza(friend).social.friends.list()).map((f) => f.place?.where);

  beforeEach(() => {
    vi.useFakeTimers();
    vi.stubGlobal('localStorage', undefined);
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    hub = createMockHub!({ HubSdkError });
    hub.player('bob');
    hub.player('ann').befriend(hub.player().id);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('friends in the plaza see the player for as long as the session lasts', async () => {
    const { social } = await load();
    expect(social.on).toBe(true);
    expect(await seenBy('ann')).toEqual(['game']);
    const beats = () => hub.calls('social.beat').length;
    const first = beats();
    await vi.advanceTimersByTimeAsync(2 * BEAT_MS);
    expect(beats()).toBe(first + 2);

    hub.advance(6 * HOUR);
    await vi.advanceTimersByTimeAsync(6 * HOUR + 2 * BEAT_MS);
    const last = beats();
    await vi.advanceTimersByTimeAsync(4 * BEAT_MS);
    expect(beats()).toBe(last);
    expect(await seenBy('ann')).toEqual(['offline']);
  });

  it('a player and a guest can report, with the one line and where it was read', async () => {
    for (const guest of [false, true]) {
      const id = guest ? 'visitor' : 'member';
      hub.player(id).guest = guest;
      const { report } = await load(id);
      expect(await report({ text: 'psst', private: true })).toEqual({ ok: true });
      expect(hub.calls('social.report').at(-1)).toMatchObject({
        userId: id,
        body: { userId: 'bob', reason: 'harassment', text: 'psst', channelId: 'world:2' },
      });
    }
  });

  it('a guest can block somebody the world does not have, in every game', async () => {
    hub.player('visitor').guest = true;
    const { said, blockBob } = await load('visitor');
    await blockBob();
    expect(said).toEqual([
      'Bob is blocked in every game. It can take half a minute to count in this world.',
    ]);
    expect(await hub.plaza('visitor').social.friends.list()).toMatchObject([
      { userId: 'bob', state: 3 },
    ]);
  });

  it('is off, and asks for nothing, with the switch off or on an older hub', async () => {
    for (const features of [['identity.v1', 'items.v1'], []]) {
      hub = createMockHub!({ HubSdkError, features });
      const { social } = await load();
      await vi.advanceTimersByTimeAsync(3 * BEAT_MS);
      expect(social.on).toBe(false);
      expect(hub.calls('social.beat')).toEqual([]);
    }
  });

  it('says why the hub refused', async () => {
    const { report } = await load();
    const why = async (how: { error: string; [detail: string]: unknown }) => {
      hub.fail('social.report', how);
      return report();
    };
    expect(await report(null, { userId: hub.player().id, name: 'Me' })).toEqual({
      ok: false,
      why: `${NOT_SENT} You cannot report this player.`,
    });
    expect(await why({ error: 'unsupported' })).toEqual({
      ok: false,
      why: `${NOT_SENT} This is switched off right now.`,
    });
    expect(await why({ error: 'rate_limited', retryAt: Date.now() + 90_000 })).toEqual({
      ok: false,
      why: `${NOT_SENT} Not so fast. Try again in 2 minutes.`,
    });
  });

  it('never says that a report was not sent when nobody can know', async () => {
    const { report } = await load();
    for (const state of ['offline', 'lost_answer'] as const) {
      hub.network(state);
      const answer = report();
      await vi.advanceTimersByTimeAsync(60_000);
      expect(await answer).toEqual({ ok: false, why: REPORT_UNANSWERED });
    }
    expect(hub.calls('social.report').length).toBeGreaterThan(0);
    hub.network('up');
    expect(await report()).toEqual({ ok: true });
  });

  it('tells that the session has ended, for a report and for a block', async () => {
    const { report, said, blockBob } = await load();
    hub.fail('*', 'session_closed');
    const ended = sessionEndedText('world');
    expect(ended).toBeTruthy();
    expect(await report()).toEqual({ ok: false, why: `${NOT_SENT} ${ended}` });
    hub.fail('friends.block', 'session_closed');
    await blockBob();
    expect(said).toEqual([`Bob is not blocked. ${ended}`]);
  });
});
