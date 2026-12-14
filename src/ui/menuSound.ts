/**
 * Small helpers that keep menu sounds from stacking (docs/audio/SOUND_ARCHITECTURE.md WP4):
 *
 * - A button whose action makes any UI sound (a menu opening or closing, a toggle, a warning)
 *   plays only that sound, not its own click as well (`pressSound`, via `uiSoundSerial`).
 * - A Back press plays `ui.back`, and the close it causes stays quiet.
 * - One press that closes two menus at once (the desk's "More settings" closes the desk and the
 *   game menu) plays one close, not two.
 * - Hover ticks are rate-limited and never repeat on the same element.
 *
 * DOM-free (only `uiSound`), so tests can drive it.
 */
import type { UiTrigger } from '../audio/catalog.ui';
import { UI_SOUNDS } from '../audio/config';
import { markUiSound, uiSound, uiSoundSerial } from '../audio/uiSound';

/** A menu close this soon after a Back press is part of it and plays nothing. */
const BACK_CLOSE_MS = UI_SOUNDS.backCloseMs;
/** At most one hover tick per this many ms. */
const HOVER_GAP_MS = UI_SOUNDS.hoverGapMs;
/** The same menu sound again within this many ms is part of the same press and stays quiet. */
const SAME_PRESS_MS = 60; // TODO(config): UI_SOUNDS.samePressMs

let serial = 0;
let lastBackAt = -Infinity;
let lastMenu: UiTrigger | null = null;
let lastMenuAt = -Infinity;

/** Counts menu sounds played (open, close, back); compare before and after a button's action. */
export function menuSoundSerial(): number {
  return serial;
}

/** Plays a menu sound (open, close) and counts it; the same one twice in one press plays once. */
export function playMenuSound(trigger: UiTrigger, now = performance.now()): void {
  serial++;
  if (trigger === lastMenu && now >= lastMenuAt && now - lastMenuAt < SAME_PRESS_MS) {
    markUiSound();
    return;
  }
  lastMenu = trigger;
  lastMenuAt = now;
  uiSound(trigger);
}

/** A Back press: plays `ui.back` and quiets the menu close it leads to. */
export function playBack(now = performance.now()): void {
  lastBackAt = now;
  playMenuSound('ui.back', now);
}

/** A Back press played within the last moment (so a second back sound would double it). */
export function backedRecently(now = performance.now()): boolean {
  return now - lastBackAt < BACK_CLOSE_MS;
}

/** Plays the close sound unless a Back press just did. */
export function playMenuClose(trigger: UiTrigger = 'ui.menu_close', now = performance.now()): void {
  if (now - lastBackAt < BACK_CLOSE_MS) {
    serial++;
    markUiSound();
    return;
  }
  playMenuSound(trigger, now);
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
 * Runs a button's action and then plays `sound`, unless the action made a UI sound of its own
 * (a menu opening or closing, a Back, a toggle, an error): that sound already answers the press.
 * `'ui.back'` plays first, as a Back press.
 */
export function pressSound(sound: UiTrigger | false, run: () => void): void {
  if (sound === 'ui.back') {
    playBack();
    run();
    return;
  }
  const before = uiSoundSerial();
  run();
  if (sound && uiSoundSerial() === before) uiSound(sound);
}
