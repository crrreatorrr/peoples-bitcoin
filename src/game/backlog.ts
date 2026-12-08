/**
 * Ticks that arrive in one frame (an online backlog snapped after a hidden tab, or offline
 * catch-up) are already in the past. Only the last one plays its sounds and effects; the
 * earlier ones keep what lasts: chat lines, zone changes and autosaves, each skill's newest
 * level-up (its banner) and boss telegraphs that have not landed yet. Without this, a tab
 * hidden for a minute replayed every hitsplat, shot, burst and sound of that minute at once.
 */
import type { SimEvent } from '../sim/state';

const LASTING: ReadonlySet<SimEvent['type']> = new Set<SimEvent['type']>([
  'message',
  'zoneChanged',
  'autosave',
]);

/**
 * Each tick's events as the frame should handle them, oldest first. `tick`: the newest tick
 * (an earlier tick's telegraph is kept only while it still lands after it).
 */
export function eventsToShow(ticks: readonly SimEvent[][], tick = -Infinity): SimEvent[][] {
  const last = ticks.length - 1;
  /** Skills whose level-up a later tick in the backlog shows. */
  const later = new Set<string>();
  const shown = new Array<SimEvent[]>(ticks.length);
  for (let i = last; i >= 0; i--) {
    const events = ticks[i];
    shown[i] =
      i === last
        ? events
        : events.filter(
            (e) =>
              LASTING.has(e.type) ||
              (e.type === 'levelUp' && !later.has(e.skillId)) ||
              (e.type === 'telegraph' && e.landsAtTick > tick),
          );
    for (const e of events) if (e.type === 'levelUp') later.add(e.skillId);
  }
  return shown;
}
