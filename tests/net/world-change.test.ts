/** Joining a world while the last one still holds the character (the client side of NET-20). */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NET, TICK_MS } from '../../src/config/balance';
import { join } from '../../src/game/online';
import type { Transport } from '../../src/net/transport';
import { content } from '../helpers';

/** Refuses with already_online for `heldMs`, then with world_full: the client was still asking. */
function transport(heldMs: number) {
  const start = Date.now();
  const asked: number[] = [];
  const none = () => () => {};
  const t: Transport = {
    kind: 'hub',
    listWorlds: () => Promise.resolve([]),
    join: () => {
      const at = Date.now() - start;
      asked.push(at);
      const code = at < heldMs ? 'already_online' : 'world_full';
      return Promise.reject(new Error(`match_rejected:${code}`));
    },
    send: () => true,
    onMessage: none,
    onClose: none,
    onRejoin: none,
    leave: () => Promise.resolve(),
  };
  return { t, asked };
}

async function outcome(heldMs: number) {
  const { t, asked } = transport(heldMs);
  let waits = 0;
  const result = join(
    content(),
    t,
    'm2',
    () => Date.now(),
    () => waits++,
  ).then(
    () => 'joined',
    (err: Error) => err.message,
  );
  await vi.advanceTimersByTimeAsync(120_000);
  return { result: await result, asked, waits };
}

describe('changing worlds', () => {
  beforeEach(() => void vi.useFakeTimers());
  afterEach(() => void vi.useRealTimers());

  it('outlasts the time a fight keeps the character in the old world', async () => {
    const { result, waits } = await outcome(NET.logoutGraceTicks * TICK_MS + 1000);
    expect(result).toBe('match_rejected:world_full');
    expect(waits).toBeGreaterThan(0); // and the player is told why it takes a while
  });

  it('says so in the end when the old world never lets go', async () => {
    const { result, asked } = await outcome(Infinity);
    expect(result).toBe('match_rejected:already_online');
    expect(asked.at(-1)).toBeLessThan(20_000);
  });

  it('is quick, with no message, when the old world lets go at once', async () => {
    const { asked, waits } = await outcome(1000);
    expect(asked.at(-1)).toBeLessThan(2000);
    expect(waits).toBe(0);
  });

  it('stops asking when it is called off', async () => {
    const { t, asked } = transport(Infinity);
    const off = new AbortController();
    const result = join(content(), t, 'm2', () => Date.now(), undefined, off.signal);
    const ended = expect(result).rejects.toThrow('stopped');
    await vi.advanceTimersByTimeAsync(2000);
    off.abort();
    await ended;
    const before = asked.length;
    await vi.advanceTimersByTimeAsync(20_000);
    expect(asked).toHaveLength(before);
  });

  it('called off while the world lets the player in, it leaves that world before it ends', async () => {
    const { t } = transport(0);
    const seen: string[] = [];
    let letIn = () => {};
    t.join = () =>
      new Promise((resolve) => {
        letIn = () => (seen.push('in'), resolve());
      });
    t.leave = async () => void seen.push('left');
    const off = new AbortController();
    const result = join(content(), t, 'm2', () => Date.now(), undefined, off.signal);
    const ended = result.catch(() => seen.push('ended'));
    off.abort();
    await vi.advanceTimersByTimeAsync(1000);
    letIn();
    await ended;
    expect(seen).toEqual(['in', 'left', 'ended']);
  });
});
