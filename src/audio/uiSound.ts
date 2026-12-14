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

/** Installs (or with null, removes) the function that plays UI sounds. */
export function setUiSoundSink(fn: UiSoundSink | null): void {
  sink = fn;
}

/** Plays a UI sound if a sink is installed. Never throws. */
export function uiSound(trigger: UiTrigger, opts?: UiSoundOptions): void {
  if (!sink) return;
  try {
    sink(trigger, opts);
  } catch {
    // Audio is never allowed to break the UI.
  }
}
