/**
 * A stand-in for the hub's `pb.friends_move`, which the SDK's mock hub does not have yet. It answers
 * like the server (metaverse-hub docs/contracts/social-travel.md §10.1), on the mock's own accounts,
 * friends, requests and blocks.
 */
import { HubSdkError, type HubSdkEnv } from '@metaverse/hub-sdk';
import type { MockHub, MockPage } from '@metaverse/hub-sdk/mock';

const DAY = 24 * 3_600_000;

export interface OldNamesHub {
  /** The player's old names, as the game has saved them. */
  names: { userId: string; name: string }[];
  left: number;
  /** What the page asked, in order. */
  readonly calls: { ask?: string[] }[];
  /** The next call fails this way, once the hub has done `asks` of its requests. */
  fail: { error: HubSdkError; asks?: number } | null;
  /** The switch `social_friends`. */
  off: boolean;
}

/** Teaches `page` the call. `me` is its player. */
export function withOldNames(hub: MockHub, page: MockPage, me: string): OldNamesHub {
  const asked = new Map<string, number>();
  const state: OldNamesHub = { names: [], left: 50, calls: [], fail: null, off: false };
  const refuse = (code: string, details?: Record<string, unknown>) =>
    new HubSdkError(code, code, undefined, undefined, undefined, undefined, details);

  async function rows() {
    const list = await hub.plaza(me).social.friends.list();
    return new Map(list.map((one) => [one.userId, one.state]));
  }

  async function names() {
    const at = await rows();
    return state.names.map(({ userId, name }) => {
      const now = at.get(userId);
      const retryAt = (asked.get(userId) ?? -Infinity) + DAY;
      const row = (as: string) => ({ userId, name, state: as });
      if (now === 3 || hub.player(userId).guest) return row('no');
      if (now === 0) return row('friends');
      if (now === 1) return row('waits');
      if (now === undefined && retryAt > hub.now()) return { ...row('no'), retryAt };
      return row('ask');
    });
  }

  async function ask(ids: string[], stopAt: number) {
    const answers: Record<string, unknown>[] = [];
    for (const userId of ids.slice(0, stopAt)) {
      const before = (await rows()).get(userId);
      try {
        if (!state.names.some((one) => one.userId === userId)) throw refuse('not_found');
        if (before === undefined && state.left === 0) throw refuse('rate_limited');
        const got = await hub.plaza(me).rpc<{ state: number }>('friends.add', { userId });
        if (before === undefined) {
          state.left--;
          asked.set(userId, hub.now());
        }
        answers.push({ userId, state: got.state === 0 ? 'friends' : 'waits' });
      } catch (err) {
        const { code, retryAt } = err as HubSdkError;
        answers.push({ userId, error: code, ...(retryAt ? { retryAt } : {}) });
      }
    }
    return answers;
  }

  const env = page.env as HubSdkEnv;
  const client = env.client!;
  const { rpc } = client;
  client.rpc = async <T>(id: string, body: object, opts?: Parameters<typeof rpc>[2]) => {
    if (id !== 'pb.friends_move') return rpc.call(client, id, body, opts) as Promise<T>;
    const call = body as { ask?: string[] };
    state.calls.push(call);
    if (state.off) throw refuse('unsupported');
    if (hub.player(me).guest) throw refuse('sign_in_required');
    const { fail } = state;
    state.fail = null;
    if (fail) {
      if (call.ask) await ask(call.ask, fail.asks ?? 0);
      throw fail.error;
    }
    if (!call.ask) return { names: await names(), left: state.left } as T;
    if (call.ask.length < 1 || call.ask.length > 10) throw refuse('bad_json');
    const answers = await ask(call.ask, call.ask.length);
    return { asked: answers, left: state.left } as T;
  };
  return state;
}
