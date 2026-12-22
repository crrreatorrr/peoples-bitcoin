import { describe, expect, it } from 'vitest';
import { OP } from '../../src/net/protocol';
import { NET } from '../../src/config/balance';
import { testWorld } from './helpers';

/** Player text goes into frames built from pre-serialized entities: it must arrive as typed. */
const LINES = ["nice $'", 'win $& big', 'back $` tick', 'money $$$$', 'a "quote" and \\ slash'];

type Frame = { ent: { id: string; oh?: string }[]; self?: { inventory?: unknown[] } } | null;

describe('player text in broadcast frames (NET-1)', () => {
  for (const text of LINES) {
    it(`reaches a neighbour unchanged in a delta: ${text}`, () => {
      const w = testWorld();
      w.join('a', 'Alice');
      w.join('b', 'Bob');
      w.ticks(3);
      w.take('b');
      w.send('a', OP.CHAT, { ch: 'public', text });
      w.ticks(1);
      const frames = w.take('b', OP.DELTA).map((m) => m.body as Frame);
      expect(frames.length).toBeGreaterThan(0);
      expect(frames).not.toContain(null);
      expect(frames.flatMap((f) => f!.ent).find((e) => e.id === 'p:a')?.oh).toBe(text);
    });

    it(`reaches everyone in view in a full snapshot: ${text}`, () => {
      const w = testWorld();
      w.join('a', 'Alice');
      w.join('b', 'Bob');
      w.ticks(NET.keyframeEveryTicks - 1);
      w.take('b');
      w.send('a', OP.CHAT, { ch: 'public', text });
      w.ticks(1);
      const frames = w.take('b', OP.SNAPSHOT).map((m) => m.body as Frame);
      expect(frames).toHaveLength(1);
      expect(frames[0]?.ent.find((e) => e.id === 'p:a')?.oh).toBe(text);
    });
  }

  it('a neighbour that is itself acting (not on the idle path) can read the frame too', () => {
    const w = testWorld();
    w.join('a', 'Alice');
    w.join('b', 'Bob');
    w.ticks(3);
    w.take('b');
    const pos = w.host.viewOf('b')!.player.pos;
    w.send('b', OP.INTENTS, { seq: 1, intents: [{ type: 'walk', x: pos.x + 1, y: pos.y }] });
    w.send('a', OP.CHAT, { ch: 'public', text: "hi $'" });
    w.ticks(1);
    const frames = w.take('b', OP.DELTA).map((m) => m.body as Frame);
    expect(frames).not.toContain(null);
    expect(frames.flatMap((f) => f!.ent).find((e) => e.id === 'p:a')?.oh).toBe("hi $'");
  });
});
