/** SIM-8: an unreadable save is never lost, and comes back once it can be read. */
import { beforeEach, describe, expect, it } from 'vitest';
import {
  backupWorthRestoring,
  clearSavedGame,
  loadSavedGame,
  restoreBackup,
  saveGame,
} from '../src/persist';
import { serialize } from '../src/sim/save';
import { content, newGame } from './helpers';

const SAVE = 'peoples-bitcoin.save';
const BACKUP = `${SAVE}.unreadable`;
let map: Map<string, string>;
/** Total characters the fake storage holds before it refuses, like a full localStorage. */
let quota = Infinity;

beforeEach(() => {
  map = new Map();
  quota = Infinity;
  const storage = {
    getItem: (k: string) => map.get(k) ?? null,
    removeItem: (k: string) => void map.delete(k),
    setItem: (k: string, v: string) => {
      const others = [...map].reduce((n, [key, val]) => n + (key === k ? 0 : val.length), 0);
      if (others + v.length > quota) throw new Error('QuotaExceededError');
      map.set(k, v);
    },
  };
  Object.defineProperty(globalThis, 'localStorage', { value: storage, configurable: true });
});

function saved(tick: number): string {
  const { state } = newGame();
  state.tick = tick;
  return JSON.stringify(serialize(state, 1));
}
const broken = (tick: number) => JSON.stringify({ version: 99, tick, pad: 'x'.repeat(5000) });

describe('SIM-8: unreadable saves', () => {
  it('is not overwritten while storage has no room for its copy', () => {
    map.set(SAVE, broken(5000));
    quota = 9000;
    expect(loadSavedGame(content()).status).toBe('unreadable');
    expect(saveGame(newGame().state)).toBe(false);
    expect(map.get(SAVE)).toBe(broken(5000));
    // Room again: the copy is made first, then the new game saves.
    quota = Infinity;
    expect(saveGame(newGame().state)).toBe(true);
    expect(map.get(BACKUP)).toBe(broken(5000));
    expect(loadSavedGame(content()).status).toBe('loaded');
  });

  it('plays on from a readable backup when the save cannot be read, and keeps both', () => {
    map.set(SAVE, broken(50));
    map.set(BACKUP, saved(4000));
    const r = loadSavedGame(content());
    expect(r).toMatchObject({ status: 'loaded', restored: true });
    expect(r.state!.tick).toBe(4000);
    expect(map.get(SAVE)).toBe(saved(4000));
    expect(map.get(BACKUP)).toBe(broken(50));
  });

  it('offers back a backup that got further, and swaps it in', () => {
    map.set(SAVE, saved(10));
    expect(backupWorthRestoring(content())).toBe(false);
    map.set(BACKUP, saved(4000));
    expect(backupWorthRestoring(content())).toBe(true);
    expect(restoreBackup(content())).toBe(true);
    expect(loadSavedGame(content()).state!.tick).toBe(4000);
    expect(map.get(BACKUP)).toBe(saved(10));
    expect(backupWorthRestoring(content())).toBe(false);
  });

  it('does not offer an unreadable backup, and a failed swap changes nothing', () => {
    map.set(SAVE, saved(10));
    map.set(BACKUP, broken(4000));
    expect(backupWorthRestoring(content())).toBe(false);
    expect(restoreBackup(content())).toBe(false);
    map.set(BACKUP, saved(4000));
    quota = 10;
    expect(restoreBackup(content())).toBe(false);
    expect(map.get(SAVE)).toBe(saved(10));
    expect(map.get(BACKUP)).toBe(saved(4000));
  });

  it('starting over does not bring the backup back by itself', () => {
    map.set(SAVE, saved(10));
    map.set(BACKUP, saved(4000));
    clearSavedGame();
    expect(loadSavedGame(content()).status).toBe('none');
    expect(backupWorthRestoring(content())).toBe(true); // still offered
  });
});
