/**
 * Mouse wording for a finger: "Right-click to buy" becomes "Long-press to buy", "Click" becomes
 * "Tap", and a key hint like "(F2)" goes. NPC lines, hints and info text are written once, for
 * the mouse, and pass through here on their way to the screen. Only the instruction is reworded:
 * things that click ("the cell clicks into place") still do.
 */
import { isTouch } from '../input/touchMode';

/** The finger wording of a text, whatever the player is using. */
export function touchWords(text: string): string {
  return text
    .replace(/\b(right-|left-)?click\b/gi, (found, side = '') => {
      const word = /^right/i.test(side) ? 'long-press' : 'tap';
      return /^[A-Z]/.test(found) ? word[0].toUpperCase() + word.slice(1) : word;
    })
    .replace(/ \((Esc|F\d+)\)/g, '');
}

/** The text as the player should read it now: for a finger, or as written. */
export function words(text: string): string {
  return isTouch() ? touchWords(text) : text;
}
