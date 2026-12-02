import { describe, expect, it } from 'vitest';
import { SaveWatch } from '../src/persist';

describe('a failing offline save', () => {
  it('tells the player once when saving stops working, and once when it works again', () => {
    const said: [string, string | undefined][] = [];
    const watch = new SaveWatch((text, kind) => said.push([text, kind]));
    watch.note(true);
    expect(said).toEqual([]);
    watch.note(false);
    watch.note(false);
    expect(said).toHaveLength(1);
    expect(said[0][0]).toMatch(/could not be saved/);
    expect(said[0][1]).toBe('warning');
    watch.note(true);
    expect(said).toHaveLength(2);
    expect(said[1][0]).toMatch(/saved again/);
    watch.note(true);
    expect(said).toHaveLength(2);
  });
});
