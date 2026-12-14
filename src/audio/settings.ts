/**
 * Sound settings (docs/audio/SOUND_ARCHITECTURE.md §2.13): a master level, mute, and per-bus
 * levels for music, ambience, effects and voices, kept in localStorage under the old key.
 *
 * The stored JSON keeps the old top-level `volume` (the master level) and `muted`, so a save
 * from before the audio overhaul loads with the new levels at their defaults, and an older
 * client reading a new save still finds what it knows and ignores the rest. Fields this version
 * does not know are kept when it saves.
 */
import { AUDIO, MIX } from './config';

/** The user-adjustable channels; the same names as `SoundChannel` in src/ui/settings.ts. */
export type AudioChannel = 'master' | 'music' | 'ambience' | 'sfx' | 'voice';

export const AUDIO_CHANNELS: readonly AudioChannel[] = [
  'master',
  'music',
  'ambience',
  'sfx',
  'voice',
];

export interface AudioSettings {
  /** The master level, 0..1. Named `volume` for compatibility with old saves. */
  volume: number;
  muted: boolean;
  /** Bus levels, 0..1. `ui` follows `sfx`; `voice` (NPC voice blips) has its own (AUDIO_SPEC §4). */
  music: number;
  ambience: number;
  sfx: number;
  voice: number;
}

/** What `Storage` offers that the settings need. */
export type SettingsStore = Pick<Storage, 'getItem' | 'setItem'>;

const clamp01 = (n: number) => Math.min(1, Math.max(0, n));
/** Levels are stored to two decimals so repeated ±10% steps never drift. */
const round2 = (n: number) => Math.round(clamp01(n) * 100) / 100;

export function defaultAudioSettings(): AudioSettings {
  return {
    volume: AUDIO.defaultVolume,
    muted: false,
    music: MIX.defaults.music,
    ambience: MIX.defaults.ambience,
    sfx: MIX.defaults.sfx,
    voice: MIX.defaults.voice,
  };
}

function readLevel(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? clamp01(value) : fallback;
}

function readRaw(storage: SettingsStore | null): Record<string, unknown> | null {
  try {
    const raw = storage?.getItem(AUDIO.storageKey);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

/** Loads the settings; anything missing, invalid or unreadable takes its default. Never throws. */
export function loadAudioSettings(storage: SettingsStore | null): AudioSettings {
  const d = defaultAudioSettings();
  const raw = readRaw(storage);
  if (!raw) return d;
  return {
    volume: readLevel(raw.volume, d.volume),
    muted: raw.muted === true,
    music: readLevel(raw.music, d.music),
    ambience: readLevel(raw.ambience, d.ambience),
    sfx: readLevel(raw.sfx, d.sfx),
    // Voices followed Effects before they had a level of their own: a save without one keeps that.
    voice: readLevel(raw.voice, readLevel(raw.sfx, d.voice)),
  };
}

/**
 * Saves the given fields over what is stored (unknown fields are kept). Storage that is blocked
 * or full is ignored: the setting then lasts for this visit. Never throws.
 */
export function saveAudioSettings(
  storage: SettingsStore | null,
  settings: Partial<AudioSettings>,
): void {
  try {
    if (!storage) return;
    const merged = { ...(readRaw(storage) ?? {}), ...settings };
    storage.setItem(AUDIO.storageKey, JSON.stringify(merged));
  } catch {
    // Storage blocked: the setting lasts for this visit.
  }
}

/** One channel's level, 0..1 (`master` is `volume`). */
export function channelLevel(settings: AudioSettings, channel: AudioChannel): number {
  return channel === 'master' ? settings.volume : settings[channel];
}

/** A copy with one channel set, clamped to 0..1 and rounded to two decimals. */
export function withChannelLevel(
  settings: AudioSettings,
  channel: AudioChannel,
  level: number,
): AudioSettings {
  const v = Number.isFinite(level) ? round2(level) : channelLevel(settings, channel);
  return channel === 'master' ? { ...settings, volume: v } : { ...settings, [channel]: v };
}

/** The perceptual curve: gain = level ** MIX.levelCurve (level² by default). */
export function levelToGain(level: number): number {
  return clamp01(level) ** MIX.levelCurve;
}

/** Decibels to a linear gain. */
export function dbToGain(db: number): number {
  return 10 ** (db / 20);
}
