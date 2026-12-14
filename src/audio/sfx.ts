/**
 * Synthesised sound effects (Web Audio oscillators): the `CUES` table played as a few notes.
 * Nothing to load and nothing to license. It is the fallback for the local player's own sounds
 * while sound files are missing or still loading (docs/audio/SOUND_ARCHITECTURE.md §2.14).
 *
 * Two ways to build one:
 * - `new Sfx(engine, clock?)`: plays into the engine's buses (`play(cue, bus)`). The engine owns
 *   the context, the settings and unlock. This is the audio-overhaul path.
 * - `new Sfx(settings, storage, makeContext, clock?)`: **deprecated**, the pre-overhaul player
 *   with its own context and a linear master gain. Kept so `src/main.ts` and
 *   `tests/audio.test.ts` work unchanged until WP5/WP6 move them to the engine.
 *
 * Browsers keep audio suspended until the first click or key press; cues before it are dropped.
 */
import { AUDIO, CUES, type CueId, type Note } from './config';
import type { AudioEngine } from './engine';
import {
  loadAudioSettings as loadSettings,
  saveAudioSettings,
  type SettingsStore,
} from './settings';
import type { BusId } from './types';

/** The pre-overhaul settings shape (master volume and mute). */
export interface AudioSettings {
  /** 0..1 */
  volume: number;
  muted: boolean;
}

type Store = SettingsStore;

const clamp01 = (n: number) => Math.min(1, Math.max(0, n));

/**
 * @deprecated Use `loadAudioSettings` from `./settings` (per-bus levels). This one returns only
 * `{ volume, muted }`, for the deprecated `Sfx` constructor.
 */
export function loadAudioSettings(storage: Store | null): AudioSettings {
  const s = loadSettings(storage);
  return { volume: s.volume, muted: s.muted };
}

export { saveAudioSettings };

/** The little of AudioContext the synth uses, so tests can pass a fake. */
export interface AudioLike {
  readonly currentTime: number;
  readonly state: string;
  readonly destination: unknown;
  resume(): Promise<void>;
  createOscillator(): OscillatorNode;
  createGain(): GainNode;
}

export interface SfxPlayOptions {
  /** Seconds from now. */
  delaySec?: number;
  /** Plays into this node instead of the bus (an sfx group, say). */
  dest?: AudioNode | null;
}

function isEngine(x: unknown): x is AudioEngine {
  return typeof x === 'object' && x !== null && 'onContext' in x && 'input' in x;
}

export class Sfx {
  private readonly engine: AudioEngine | null;
  private readonly clock: () => number;
  private readonly lastPlayed = new Map<CueId, number>();
  // Deprecated standalone mode.
  private legacy: {
    settings: AudioSettings;
    storage: Store | null;
    makeContext: () => AudioLike | null;
    ctx: AudioLike | null;
    master: GainNode | null;
  } | null = null;

  constructor(engine: AudioEngine, clock?: () => number);
  /** @deprecated Pass an `AudioEngine` instead. */
  constructor(
    settings: AudioSettings,
    storage: Store | null,
    makeContext: () => AudioLike | null,
    clock?: () => number,
  );
  constructor(
    a: AudioEngine | AudioSettings,
    b?: Store | null | (() => number),
    c?: () => AudioLike | null,
    d?: () => number,
  ) {
    if (isEngine(a)) {
      this.engine = a;
      this.clock = typeof b === 'function' ? b : () => Date.now();
    } else {
      this.engine = null;
      this.clock = d ?? (() => Date.now());
      this.legacy = {
        settings: { volume: a.volume, muted: a.muted },
        storage: (b as Store | null | undefined) ?? null,
        makeContext: c ?? (() => null),
        ctx: null,
        master: null,
      };
    }
  }

  get volume(): number {
    return this.engine ? this.engine.volume : this.legacy!.settings.volume;
  }

  get muted(): boolean {
    return this.engine ? this.engine.muted : this.legacy!.settings.muted;
  }

  /** Call from a click or key press: creates or resumes the audio context. */
  unlock(): void {
    if (this.engine) {
      this.engine.unlock();
      return;
    }
    const l = this.legacy!;
    try {
      if (!l.ctx) {
        l.ctx = l.makeContext();
        if (!l.ctx) return;
        l.master = l.ctx.createGain();
        l.master.gain.value = this.legacyLevel();
        l.master.connect(l.ctx.destination as AudioNode);
      }
      if (l.ctx.state === 'suspended') void l.ctx.resume().catch(() => {});
    } catch {
      l.ctx = null;
      l.master = null;
    }
  }

  setVolume(volume: number): void {
    if (this.engine) {
      this.engine.setVolume(volume);
      return;
    }
    const l = this.legacy!;
    l.settings = { ...l.settings, volume: Math.round(clamp01(volume) * 100) / 100 };
    this.legacyApply();
  }

  setMuted(muted: boolean): void {
    if (this.engine) {
      this.engine.setMuted(muted);
      return;
    }
    const l = this.legacy!;
    l.settings = { ...l.settings, muted };
    this.legacyApply();
  }

  /**
   * Plays a cue now (or after `delaySec`) on `bus` (engine mode; the deprecated mode has one
   * master). Returns whether anything was scheduled. The same cue never plays twice within
   * AUDIO.minGapMs.
   */
  play(cue: CueId, bus: BusId = 'sfx', opts: SfxPlayOptions = {}): boolean {
    let ctx: AudioLike | null;
    let dest: AudioNode | null;
    if (this.engine) {
      ctx = this.engine.context;
      dest = opts.dest ?? this.engine.bus(bus);
      if (!this.engine.audible) return false;
    } else {
      const l = this.legacy!;
      ctx = l.ctx;
      dest = l.master;
      if (this.legacyLevel() === 0) return false;
    }
    if (!ctx || !dest || ctx.state !== 'running') return false;
    const now = this.clock();
    if (now - (this.lastPlayed.get(cue) ?? -Infinity) < AUDIO.minGapMs) return false;
    this.lastPlayed.set(cue, now);
    try {
      const at = ctx.currentTime + Math.max(0, opts.delaySec ?? 0);
      for (const note of CUES[cue] as readonly Note[]) scheduleNote(ctx, dest, note, at);
    } catch {
      return false;
    }
    return true;
  }

  private legacyLevel(): number {
    const s = this.legacy!.settings;
    return s.muted ? 0 : s.volume;
  }

  private legacyApply(): void {
    const l = this.legacy!;
    if (l.master) l.master.gain.value = this.legacyLevel();
    saveAudioSettings(l.storage, l.settings);
  }
}

/** Schedules one synth note into `dest`, starting `at` (context seconds) + note.at. */
function scheduleNote(ctx: AudioLike, dest: AudioNode, note: Note, at: number): void {
  const start = at + note.at;
  const end = start + note.dur;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = note.wave;
  osc.frequency.setValueAtTime(note.freq, start);
  if (note.to) osc.frequency.exponentialRampToValueAtTime(note.to, end);
  // A fast attack and a fade to silence, so notes never click.
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(note.gain, start + Math.min(0.01, note.dur / 4));
  gain.gain.exponentialRampToValueAtTime(0.0001, end);
  osc.connect(gain);
  gain.connect(dest);
  osc.start(start);
  osc.stop(end + 0.02);
  // Free the nodes once the note has rung out.
  osc.onended = () => {
    try {
      osc.disconnect();
      gain.disconnect();
    } catch {
      // Already gone.
    }
  };
}

/** The browser's AudioContext, or null where there is none (old browsers, tests). */
export function browserAudioContext(): AudioLike | null {
  const w = globalThis as unknown as {
    AudioContext?: new () => AudioLike;
    webkitAudioContext?: new () => AudioLike;
  };
  const Ctor = w.AudioContext ?? w.webkitAudioContext;
  return Ctor ? new Ctor() : null;
}
