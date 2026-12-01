import { describe, expect, it } from 'vitest';
import { eventsToShow } from '../src/game/backlog';
import type { SimEvent } from '../src/sim/state';

const tick = (n: number): SimEvent[] => [
  { type: 'hitsplat', targetId: 'e1', damage: n },
  { type: 'attack', attackerId: 'player', targetId: 'e1', style: 'gun' },
  { type: 'levelUp', skillId: 'shooting', level: n },
  { type: 'message', kind: 'game', text: `line ${n}` },
];

describe('a backlog of ticks in one frame', () => {
  it('plays only the newest tick’s effects and keeps every chat line', () => {
    const shown = eventsToShow([tick(1), tick(2), [{ type: 'zoneChanged', zoneId: 'z' }], tick(3)]);
    expect(shown.flat().filter((e) => e.type === 'hitsplat')).toHaveLength(1);
    expect(shown.flat().filter((e) => e.type === 'levelUp')).toHaveLength(1);
    expect(shown.flat().flatMap((e) => (e.type === 'message' ? [e.text] : []))).toEqual([
      'line 1',
      'line 2',
      'line 3',
    ]);
    expect(shown[2]).toEqual([{ type: 'zoneChanged', zoneId: 'z' }]);
    expect(shown[3]).toEqual(tick(3));
  });

  it('leaves a single tick alone', () => {
    expect(eventsToShow([tick(1)])).toEqual([tick(1)]);
  });
});
