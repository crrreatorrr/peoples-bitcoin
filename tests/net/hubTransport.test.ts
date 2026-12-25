/** HubTransport over a stubbed hub-sdk realtime socket. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  HubSdkError,
  type HubRealtime,
  type HubSdk,
  type HubSessionState,
} from '@metaverse/hub-sdk';
import { HubTransport } from '../../src/net/hubTransport';

describe('HubTransport', () => {
  it('a failed socket connect is retried on the next call (world select Refresh)', async () => {
    let connects = 0;
    const rt = {
      connect: () =>
        ++connects === 1 ? Promise.reject(new Error('socket_down')) : Promise.resolve(),
      rpc: () => Promise.resolve({ worlds: [{ world: 1, matchId: 'm1', players: 0 }] }),
    } as unknown as HubRealtime;
    const transport = new HubTransport(rt);
    await expect(transport.listWorlds()).rejects.toThrow('socket_down');
    await expect(transport.listWorlds()).resolves.toHaveLength(1);
    expect(connects).toBe(2);
  });
});

/** The socket of a world drops, and the SDK tries again for ever (its `reconnecting`). */
describe('a world that does not come back', () => {
  type State = 'open' | 'reconnecting' | 'closed';
  const GONE: HubSessionState = { status: 'ended', reason: 'signed_out', savesContinue: false };

  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  /** In a world, on a hub whose answer about the session is `answer`. */
  async function inWorld(answer: () => Promise<HubSessionState>) {
    let state: HubSessionState = { status: 'live' };
    const onState = new Set<(state: State) => void>();
    const onSession = new Set<(state: HubSessionState) => void>();
    const asked: string[] = [];
    const socket = (next: State) => onState.forEach((cb) => cb(next));
    const rt = {
      connect: async () => undefined,
      disconnect: vi.fn(() => socket('closed')),
      onState: (cb: (state: State) => void) => onState.add(cb),
      joinMatch: async () => ({
        send: () => true,
        leave: async () => undefined,
        onMessage: () => () => undefined,
        onRejoin: () => () => undefined,
        onClose: () => () => undefined,
      }),
    };
    /** As the SDK does it: the state changes, whoever listens hears it, and then the call is answered. */
    const become = (next: HubSessionState) => {
      if (next.status === state.status) return;
      state = next;
      onSession.forEach((cb) => cb(next));
    };
    const sdk = {
      rpc: async (id: string) => {
        asked.push(id);
        become(await answer());
        if (state.status === 'ended' && !state.savesContinue)
          throw new HubSdkError('session_closed', 'over');
        return {};
      },
      sessionState: () => state,
      onSessionState: (cb: (state: HubSessionState) => void) => onSession.add(cb),
    };
    const transport = new HubTransport(rt as unknown as HubRealtime, sdk as unknown as HubSdk);
    const closed: [reason: string, cut: boolean][] = [];
    transport.onClose((reason) => closed.push([reason, transport.cut]));
    await transport.join('m1');
    return { transport, rt, socket, become, asked, closed };
  }

  it('says within seconds that the session is over, once, and stops trying', async () => {
    const at = await inWorld(async () => GONE);
    at.socket('reconnecting');
    await vi.advanceTimersByTimeAsync(5_000);
    expect(at.asked).toEqual(['profile.get']);
    expect(at.closed).toEqual([['session_closed', true]]);
    expect(at.rt.disconnect).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(120_000);
    expect(at.asked).toHaveLength(1);
    expect(at.closed).toHaveLength(1);
  });

  it('asks nothing when the socket is back at once, as after any short drop', async () => {
    const at = await inWorld(async () => GONE);
    at.socket('reconnecting');
    expect(at.transport.cut).toBe(true);
    await vi.advanceTimersByTimeAsync(1_000);
    at.socket('open');
    expect(at.transport.cut).toBe(false);
    await vi.advanceTimersByTimeAsync(120_000);
    expect(at.asked).toEqual([]);
    expect(at.closed).toEqual([]);
  });

  it('goes on trying while the hub is away or the session lives, and asks seldom', async () => {
    let answer = async (): Promise<HubSessionState> => {
      throw new HubSdkError('timeout', 'no answer');
    };
    const at = await inWorld(() => answer());
    at.socket('reconnecting');
    await vi.advanceTimersByTimeAsync(30_000);
    answer = async () => ({ status: 'live' });
    await vi.advanceTimersByTimeAsync(30_000);
    // The world keeps its players' progress after these endings, and the way back may still work.
    answer = async () => ({ status: 'ended', reason: 'expired', savesContinue: true });
    await vi.advanceTimersByTimeAsync(30_000);
    expect(at.closed).toEqual([]);
    expect(at.rt.disconnect).not.toHaveBeenCalled();
    expect(at.asked.length).toBeGreaterThanOrEqual(6);
    expect(at.asked.length).toBeLessThanOrEqual(10);
  });

  it('hears it from the SDK too, which asks when the player returns to the tab', async () => {
    const at = await inWorld(() => new Promise(() => undefined));
    at.socket('reconnecting');
    at.become(GONE);
    expect(at.closed).toEqual([['session_closed', true]]);
  });

  it('ends at once when the player had signed out and the world goes later', async () => {
    const at = await inWorld(async () => GONE);
    at.become(GONE);
    expect(at.closed).toEqual([]); // Play goes on: the world still has the character.
    at.socket('reconnecting');
    expect(at.closed).toEqual([['session_closed', true]]);
    expect(at.asked).toEqual([]);
  });

  it('asks nothing once the player has left the world', async () => {
    const at = await inWorld(async () => GONE);
    at.socket('reconnecting');
    await at.transport.leave();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(at.asked).toEqual([]);
    expect(at.closed).toEqual([]);
  });
});
