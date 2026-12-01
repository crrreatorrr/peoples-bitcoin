/** HubTransport over a stubbed hub-sdk realtime socket. */
import { describe, expect, it } from 'vitest';
import type { HubRealtime } from '@metaverse/hub-sdk';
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
