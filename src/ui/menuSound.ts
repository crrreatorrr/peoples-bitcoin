/**
 * Small helpers that keep menu sounds from stacking (docs/audio/SOUND_ARCHITECTURE.md WP4):
 *
 * - A button that opens or closes a menu plays only the menu's open/close sound, not its own
 *   click as well (`menuSoundSerial` tells a button whether a menu sound played during its run).
 * - A Back press plays `ui.back`, and the close it causes stays quiet.
 * - Hover ticks are rate-limited and never repeat on the same element.
 *
 * DOM-free (only `uiSound`), so tests can drive it.
 */
import type { UiTrigger } from '../audio/catalog.ui';
import { UI_SOUNDS } from '../audio/config';
import { uiSound } from '../audio/uiSound';

/** A menu close this soon after a Back press is part of it and plays nothing. */
const BACK_CLOSE_MS = UI_SOUNDS.backCloseMs;
/** At most one hover tick per this many ms. */
const HOVER_GAP_MS = UI_SOUNDS.hoverGapMs;

let serial = 0;
let lastBackAt = -Infinity;

/** Counts menu sounds played (open, close, back); compare before and after a button's action. */
export function menuSoundSerial(): number {
  return serial;
}

/** Plays a menu sound (open, close) and counts it. */
export function playMenuSound(trigger: UiTrigger): void {
  serial++;
  uiSound(trigger);
}

/** A Back press: plays `ui.back` and quiets the menu close it leads to. */
export function playBack(now = performance.now()): void {
  lastBackAt = now;
  playMenuSound('ui.back');
}

/** A Back press played within the last moment (so a second back sound would double it). */
export function backedRecently(now = performance.now()): boolean {
  return now - lastBackAt < BACK_CLOSE_MS;
}

/** Plays the close sound unless a Back press just did. */
export function playMenuClose(trigger: UiTrigger = 'ui.menu_close', now = performance.now()): void {
  if (now - lastBackAt < BACK_CLOSE_MS) {
    serial++;
    return;
  }
  playMenuSound(trigger);
}

/** Rate limit for hover ticks: one per `gapMs`, and never twice in a row for the same target. */
export class HoverGate {
  private last: unknown = null;
  private at = -Infinity;

  constructor(private readonly gapMs: number = HOVER_GAP_MS) {}

  allow(target: unknown, now: number): boolean {
    if (target === this.last || now - this.at < this.gapMs) {
      this.last = target;
      return false;
    }
    this.last = target;
    this.at = now;
    return true;
  }

  /** The pointer left every target: the next entry may tick again. */
  reset(): void {
    this.last = null;
  }
}

const hoverGate = new HoverGate();

/** Plays `ui.hover` for a mouse entering `target`, if the gate allows it. */
export function hoverSound(target: unknown, now = performance.now()): void {
  if (hoverGate.allow(target, now)) uiSound('ui.hover');
}

/**
 * Runs a button's action and then plays `sound`, unless the action opened, closed or backed out
 * of a menu (that sound already answers the press). `'ui.back'` plays first, as a Back press.
 */
export function pressSound(sound: UiTrigger | false, run: () => void): void {
  if (sound === 'ui.back') {
    playBack();
    run();
    return;
  }
  const before = serial;
  run();
  if (sound && serial === before) uiSound(sound);
}
