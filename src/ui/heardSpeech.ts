/**
 * Whose words float over their head. The world shows everyone in view what a player says, but sends
 * the public chat line only to those who may hear it, not to somebody who ignores the speaker or
 * whose Public filter hides them. So another player's words show only when their line came too.
 *
 * A line comes right before the first picture (snapshot or delta) with its words, and the words stay
 * for a fixed number of pictures. It counts for those only: the same words said again later need a
 * line of their own. Pure.
 */
import { CHAT, NET } from '../config/balance';
import type { ChatOut } from '../net/protocol';

/** `tick`: the newest picture that had arrived when the line came. */
interface Heard {
  id: string;
  text: string;
  tick: number;
}

/** The picture on screen may be this many ticks behind the newest one (net/playout.ts). */
const KEEP_TICKS = CHAT.overheadTicks + NET.snapAfterTicks;

export class HeardSpeech {
  private lines: Heard[] = [];

  /** A chat line came, after the picture of `tick` and before the next one. */
  hear(line: ChatOut, tick: number): void {
    if (line.ch !== 'public') return;
    // Forgetting here and not when drawing: a hidden tab draws nothing and still gets chat.
    this.lines = this.lines.filter((l) => tick - l.tick < KEEP_TICKS);
    this.lines.push({ id: line.id, text: line.text, tick });
  }

  /** What to show over player `id`, whose words in the picture of `tick` are `words`. */
  above(id: string, words: string | null, tick: number): string | null {
    const heard = this.lines.some(
      (l) =>
        l.id === id &&
        l.text === words &&
        // From the next picture until the server takes the words down (untilTick in server/chat.ts).
        tick > l.tick &&
        tick < l.tick + CHAT.overheadTicks,
    );
    return heard ? words : null;
  }

  /** Lines kept. */
  get size(): number {
    return this.lines.length;
  }
}
