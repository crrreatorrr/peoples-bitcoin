/**
 * Synthesised sound effects (Web Audio oscillators): the `CUES` table played as a few notes.
 * Nothing to load and nothing to license. It is the fallback for the local player's own sounds
 * while sound files are missing or still loading (docs/audio/SOUND_ARCHITECTURE.md §2.14).
 *
 * `new Sfx(engine, clock?)` plays into the engine's buses (`play(cue, bus)`); the engine owns the
 * context, the settings and unlock. (The pre-overhaul standalone constructor, with its own
 * context and master gain, is gone: everything plays through the engine's buses.)
 *
 * Browsers keep audio suspended until the first click or key press; cues before it are dropped.
 */
import { AUDIO, CUES, type CueId, type Note } from './config';
import type { AudioEngine } from './engine';
import type { BusId } from './types';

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

export class Sfx {
  private readonly lastPlayed = new Map<CueId, number>();

  constructor(
    private readonly engine: AudioEngine,
    private readonly clock: () => number = () => Date.now(),
  ) {}

  get volume(): number {
    return this.engine.volume;
  }

  get muted(): boolean {
    return this.engine.muted;
  }

  /** Call from a click or key press: creates or resumes the audio context. */
  unlock(): void {
    this.engine.unlock();
  }

  setVolume(volume: number): void {
    this.engine.setVolume(volume);
  }

  setMuted(muted: boolean): void {
    this.engine.setMuted(muted);
  }

  /**
   * Plays a cue now (or after `delaySec`) on `bus`. Returns whether anything was scheduled. The
   * same cue never plays twice within AUDIO.minGapMs.
   */
  play(cue: CueId, bus: BusId = 'sfx', opts: SfxPlayOptions = {}): boolean {
    const ctx: AudioLike | null = this.engine.context;
    const dest = opts.dest ?? this.engine.bus(bus);
    if (!this.engine.audible || !ctx || !dest || ctx.state !== 'running') return false;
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
