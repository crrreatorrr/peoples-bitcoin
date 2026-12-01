/**
 * Ticks that arrive in one frame (an online backlog snapped after a hidden tab, or offline
 * catch-up) are already in the past. Only the last one plays its sounds and effects; the
 * earlier ones keep what lasts: chat lines, zone changes and autosaves. Without this, a tab
 * hidden for a minute replayed every hitsplat, shot, burst and sound of that minute at once.
 */
import type { SimEvent } from '../sim/state';

const LASTING: ReadonlySet<SimEvent['type']> = new Set<SimEvent['type']>([
  'message',
  'zoneChanged',
  'autosave',
]);

/** Each tick's events as the frame should handle them, oldest first. */
export function eventsToShow(ticks: readonly SimEvent[][]): SimEvent[][] {
  return ticks.map((events, i) =>
    i === ticks.length - 1 ? events : events.filter((e) => LASTING.has(e.type)),
  );
}
