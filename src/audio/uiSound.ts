/**
 * The UI sound hook (docs/audio/SOUND_ARCHITECTURE.md §2.2). UI files call `uiSound('ui.tab')`
 * and never import the engine; the audio facade installs the sink. With no sink (tests, or
 * before the facade exists) a call does nothing. A sink that throws never reaches the UI.
 */
import type { UiTrigger } from './catalog.ui';

export interface UiSoundOptions {
  /** Added to the entry's gainDb. */
  gainDb?: number;
  /** For `voice.blip.*`: the speaking NPC, which picks a stable timbre. */
  npcId?: string;
}

export type UiSoundSink = (trigger: UiTrigger, opts?: UiSoundOptions) => void;

let sink: UiSoundSink | null = null;
let calls = 0;

/** Installs (or with null, removes) the function that plays UI sounds. */
export function setUiSoundSink(fn: UiSoundSink | null): void {
  sink = fn;
}

/**
 * Counts `uiSound` calls (and sounds deliberately kept quiet, `markUiSound`). A button compares
 * it before and after its action: if the action made a sound, that sound answers the press and
 * the button's own click is left out (src/ui/menuSound.ts `pressSound`).
 */
export function uiSoundSerial(): number {
  return calls;
}

/** Counts a sound that was answered but deliberately not played (a close quieted by Back). */
export function markUiSound(): void {
  calls++;
}

/** Plays a UI sound if a sink is installed. Never throws. */
export function uiSound(trigger: UiTrigger, opts?: UiSoundOptions): void {
  calls++;
  if (!sink) return;
  try {
    sink(trigger, opts);
  } catch {
    // Audio is never allowed to break the UI.
  }
}
