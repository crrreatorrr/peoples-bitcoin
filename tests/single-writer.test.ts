/**
 * The offline writer lock (src/hub/singleWriter.ts, PB-014): a lock dated in the future (the clock
 * moved back, or a ghost from another clock) must not lock every tab out, and a locked tab can
 * take the game back.
 */
import { beforeEach, describe, expect, it } from 'vitest';
import { claimWriter, takeOverWriter } from '../src/hub/singleWriter';

const LOCK_KEY = 'peoples-bitcoin.writer';
const HOUR_MS = 3_600_000;

function memoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear: () => map.clear(),
    getItem: (key) => map.get(key) ?? null,
    key: (index) => [...map.keys()][index] ?? null,
    removeItem: (key) => void map.delete(key),
    setItem: (key, value) => void map.set(key, String(value)),
  };
}

beforeEach(() => {
  const local = memoryStorage();
  Object.defineProperty(globalThis, 'localStorage', { value: local, configurable: true });
  Object.defineProperty(globalThis, 'window', {
    value: { localStorage: local, addEventListener() {}, removeEventListener() {} },
    configurable: true,
  });
});

async function settle(): Promise<void> {
  for (let i = 0; i < 10; i++) await new Promise((resolve) => setTimeout(resolve, 0));
}

const lock = () =>
  JSON.parse(localStorage.getItem(LOCK_KEY) ?? 'null') as { id: string; at: number };

describe('writer lock dated in the future (PB-014)', () => {
  it('a new tab takes it over instead of freezing, and so does a reload', async () => {
    localStorage.setItem(LOCK_KEY, JSON.stringify({ id: 'ghost', at: Date.now() + HOUR_MS }));
    const lost: string[] = [];
    claimWriter(() => lost.push('first'));
    await settle();
    expect(lost).toEqual([]);
    expect(lock().id).not.toBe('ghost');

    claimWriter(() => lost.push('reload')); // the page reloaded
    await settle();
    expect(lost).toEqual(['first']);
  });

  it('a newer tab still wins over a live one', async () => {
    const lost: string[] = [];
    claimWriter(() => lost.push('a'));
    claimWriter(() => lost.push('b'));
    await settle();
    expect(lost).toEqual(['a']);
  });
});

describe('Play here instead (PB-014)', () => {
  it('takes the lock from the live tab, which stops', async () => {
    const lost: string[] = [];
    claimWriter(() => lost.push('old'));
    claimWriter(() => lost.push('new'));
    await settle();
    expect(lost).toEqual(['old']);
    const before = lock();

    takeOverWriter();
    await settle();
    expect(lost).toEqual(['old', 'new']);
    expect(lock().id).not.toBe(before.id);
    expect(lock().at).toBeGreaterThan(before.at);
  });
});
