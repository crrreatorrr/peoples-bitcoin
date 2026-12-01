import { describe, expect, it, vi } from 'vitest';
import { LoopbackTransport } from '../../src/net/loopbackTransport';
import { OP, PROTOCOL_VERSION } from '../../src/net/protocol';
import { SIM_VERSION } from '../../src/net/simVersion';
import { content } from '../helpers';

/** Runs the loopback for `loops` host loops and counts the chat lines we receive. */
async function chatLines(chat: boolean | undefined, loops: number): Promise<number> {
  const transport = new LoopbackTransport({ content: content(), bots: 8, chat, autoLoop: false });
  let lines = 0;
  transport.onMessage((op) => {
    if (op === OP.CHAT_OUT) lines++;
  });
  await transport.join();
  for (let i = 0; i < loops; i++) transport.pump();
  await transport.leave();
  return lines;
}

describe('loopback bots', () => {
  it('quick-chat by default', async () => {
    expect(await chatLines(undefined, 1500)).toBeGreaterThan(0);
  });

  it('never chat with chat: false', async () => {
    expect(await chatLines(false, 1500)).toBe(0);
  });
});

it('delivers the welcome when a world selection retries after leaving a failed attempt', async () => {
  vi.useFakeTimers();
  const transport = new LoopbackTransport({ content: content() });
  try {
    await transport.leave();
    const received: number[] = [];
    transport.onMessage((op) => received.push(op));
    await transport.join();
    transport.send(OP.HELLO, { proto: PROTOCOL_VERSION, sim: SIM_VERSION });
    await vi.advanceTimersByTimeAsync(1000);
    expect(received).toContain(OP.WELCOME);
  } finally {
    await transport.leave();
    vi.useRealTimers();
  }
});
