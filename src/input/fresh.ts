/**
 * Double taps, on a finger, a mouse, a key or a controller. What has only just come up takes no
 * press for `ASK.freshMs`, so the second half of a double tap never answers a question that the
 * first half opened, nor lands on the game when the first half closed the window.
 */
import { ASK } from './config';

export interface Fresh {
  /** Something else is under the finger now. */
  start(): void;
  /** A press now was meant for what was there before. */
  readonly on: boolean;
}

export function createFresh(now: () => number = () => performance.now()): Fresh {
  let at = -Infinity;
  return {
    start() {
      at = now();
    },
    get on() {
      const passed = now() - at;
      // A clock that was set back says nothing.
      return passed >= 0 && passed < ASK.freshMs;
    },
  };
}

/** Every press inside `root` waits until it is no longer fresh, whichever device made it. */
export function guardPresses(root: HTMLElement, fresh: Fresh): void {
  root.addEventListener(
    'click',
    (e) => {
      if (!fresh.on) return;
      e.preventDefault();
      e.stopImmediatePropagation();
    },
    { capture: true },
  );
}

/**
 * Covers the game, unseen, for as long as a double tap takes. `.world-select` is what the
 * controller and the menu keys take for a menu (gamepad.ts), so they act on nothing behind it
 * either.
 */
export function shieldGame(): void {
  const shield = document.createElement('div');
  shield.className = 'world-select tap-shield';
  document.body.append(shield);
  setTimeout(() => shield.remove(), ASK.freshMs);
}
