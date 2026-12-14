/**
 * Applies the director's commands (docs/audio/SOUND_ARCHITECTURE.md §2.9, §2.11). Music tracks
 * are built here directly (exact start offsets for bar-synced layers and the locked p1 → p2
 * swap); stingers, boss one-shots and loops go through the WP1 player; bus ducks and the music
 * low-pass go to the WP1 engine.
 *
 * Every track plays through its own high shelf (the p2 intensity lift), level and fade gains into
 * one `tracks` gain, which carries the music ducks, and then into the engine's music bus.
 * Stingers go to the music bus directly, so a duck under a stinger never ducks the stinger.
 *
 * The adapter is thin on purpose: `MusicSinkDeps` is all it needs from the engine, loader and
 * player, so it works against fakes and against whatever WP1 commits.
 */
import { LOADER, MIX, MUSIC } from './config';
import {
  loopSec,
  STINGER_LENGTH_DEFAULT_SEC,
  STINGER_LENGTH_SEC,
  type DirectorCommand,
  type TrackTable,
} from './director';
import type { BusId, ManifestEntry, ScopeId, SfxGroup, TriggerCall } from './types';

/** Corner frequency of the per-track high shelf (the p2 intensity lift); shared with the engine. */
export const SHELF_HZ = MIX.musicShelfHz;
/** A track replaced by a new play of the same id fades out over this. */
export const REPLACE_FADE_SEC = MUSIC.replaceFadeSec;
/**
 * AUDIO_SPEC §9 stinger duck on the music tracks: −8 dB, 50 ms attack, held for the stinger,
 * 500 ms release. The stinger itself is not under it. It replaces the manifest's per-stinger
 * `duckMusicDb` (−10, the old §4.1 value).
 */
export const STINGER_DUCK = {
  db: MIX.ducks.stingerMusicDb,
  attackSec: MIX.ducks.stingerAttackSec,
  releaseSec: MIX.ducks.stingerReleaseSec,
} as const;
/** Linear segments per equal-power fade (a sin/cos curve; setValueCurveAtTime is not in ParamLike). */
const CURVE_STEPS = 8;

/**
 * Schedules an equal-power fade on `p` from `start` over `dur`: in, 0 → 1 as sin(x·π/2); out,
 * `from` → 0 as from·cos(x·π/2). Two equal-power fades over the same span keep constant power.
 */
export function equalPowerFade(
  p: ParamLike,
  dir: 'in' | 'out',
  start: number,
  dur: number,
  from = 1,
): void {
  for (let i = 1; i <= CURVE_STEPS; i++) {
    const x = i / CURVE_STEPS;
    const v = dir === 'in' ? Math.sin((x * Math.PI) / 2) : from * Math.cos((x * Math.PI) / 2);
    p.linearRampToValueAtTime(i === CURVE_STEPS ? (dir === 'in' ? 1 : 0) : v, start + x * dur);
  }
}

/** The equal-power fade-in level `elapsed` seconds into a `dur` fade. */
const fadeInLevel = (elapsed: number, dur: number): number =>
  dur > 0 ? Math.sin((Math.min(1, Math.max(0, elapsed / dur)) * Math.PI) / 2) : 1;

// ── The few Web Audio shapes the sink uses (a real AudioContext satisfies them) ───────────

export interface ParamLike {
  value: number;
  setValueAtTime(value: number, time: number): unknown;
  setTargetAtTime(value: number, time: number, timeConstant: number): unknown;
  linearRampToValueAtTime(value: number, time: number): unknown;
  cancelScheduledValues(time: number): unknown;
}
export interface NodeLike {
  connect(dest: never): unknown;
  disconnect(): void;
}
export interface GainLike extends NodeLike {
  readonly gain: ParamLike;
}
export interface ShelfLike extends NodeLike {
  type: string;
  readonly frequency: ParamLike;
  readonly gain: ParamLike;
}
export interface BufferLike {
  readonly duration: number;
}
export interface SourceLike extends NodeLike {
  buffer: BufferLike | null;
  loop: boolean;
  loopStart: number;
  loopEnd: number;
  readonly playbackRate: ParamLike;
  start(when?: number, offset?: number): void;
  stop(when?: number): void;
}
export interface MusicContextLike {
  readonly currentTime: number;
  createGain(): GainLike;
  createBiquadFilter(): ShelfLike;
  createBufferSource(): SourceLike;
}

export interface LoopHandle {
  setGain(db: number, rampSec: number): void;
  stop(fadeSec: number): void;
}

export type DuckBus = BusId | `sfx.${SfxGroup}`;

/** What the sink needs from the WP1 engine, loader and player. */
export interface MusicSinkDeps {
  /** The engine's AudioContext, or null before unlock / without Web Audio. */
  ctx(): MusicContextLike | null;
  /** The input of the engine's music bus (after level and duck, before the low-pass). */
  musicBus(): NodeLike | null;
  /** A decoded buffer for a sound id (variant 1), or null if it is not decoded (yet). */
  buffer(id: string): BufferLike | null;
  /** Resolves when the id is decoded; false on timeout, failure or a `planned` entry. */
  whenReady(id: string, timeoutMs: number): Promise<boolean>;
  acquire(scope: ScopeId): void;
  release(scope: ScopeId): void;
  duck(
    bus: DuckBus,
    db: number,
    opts: { key: string; attackSec: number; holdSec?: number; releaseSec: number },
  ): void;
  unduck(bus: DuckBus, key: string, releaseSec: number): void;
  setMusicLowpass(hz: number, rampSec: number): void;
  /** WP1 `player.play`. */
  play(call: TriggerCall): boolean;
  /** WP1 `player.loop`. */
  loop(trigger: string, opts: { gainDb?: number; fadeInSec: number }): LoopHandle | null;
  /** Manifest entry by sound id. */
  entry(id: string): ManifestEntry | null;
  /** Runs `fn` after `ms` (default `setTimeout`); for duck/low-pass commands in the future. */
  later?(fn: () => void, ms: number): void;
}

export const dbToGain = (db: number): number => Math.pow(10, db / 20);
const mod = (a: number, n: number) => (n > 0 && Number.isFinite(n) ? ((a % n) + n) % n : a);

interface Track {
  id: string;
  source: SourceLike | null;
  shelf: ShelfLike;
  level: GainLike;
  fade: GainLike;
  stopped: boolean;
  rate: number;
  /** When it starts and how long its fade-in lasts (a stop must not let the fade-in resume). */
  startAt: number;
  fadeInSec: number;
}

interface DuckSpan {
  db: number;
  start: number;
  end: number | null;
  attackSec: number;
  releaseSec: number;
}

export class MusicSink {
  private readonly tracks = new Map<string, Track>();
  /** Stopped tracks → when their fade-out ends. */
  private readonly fading = new Map<string, number>();
  private readonly loops = new Map<string, LoopHandle | null>();
  private readonly ducks = new Map<string, DuckSpan>();
  private tracksGain: GainLike | null = null;
  /** `<sound id>@<ms>` of recent one-shots, so two triggers of one sound at once play once. */
  private readonly recentSfx = new Map<string, number>();

  constructor(
    private readonly deps: MusicSinkDeps,
    private readonly table: TrackTable,
  ) {}

  /**
   * Track ids the sink holds: playing, waiting for their buffer, or still fading out. The loader
   * never evicts these (its `inUse`); a stopped track is let go once its fade has ended, so the
   * explore and combat loops left behind by a boss fight become evictable.
   */
  get playing(): string[] {
    const now = this.now();
    const out = [...this.tracks.keys()];
    for (const [id, end] of this.fading) {
      if (end <= now) this.fading.delete(id);
      else if (!this.tracks.has(id)) out.push(id);
    }
    return out;
  }

  apply(c: DirectorCommand): void {
    switch (c.kind) {
      case 'play':
        this.startTrack(c.trackId, c.at, c.offsetSec, c.fadeInSec, c.gainDb ?? 0);
        break;
      case 'stop': {
        const t = this.tracks.get(c.trackId);
        if (t) this.stopTrack(t, c.at, c.fadeOutSec);
        break;
      }
      case 'gain':
        this.param(this.tracks.get(c.trackId)?.level.gain, dbToGain(c.db), c.at, c.rampSec);
        break;
      case 'shelf':
        this.param(this.tracks.get(c.trackId)?.shelf.gain, c.db, c.at, c.rampSec);
        break;
      case 'rate': {
        const t = this.tracks.get(c.trackId);
        if (!t) break;
        t.rate = c.rate;
        this.param(t.source?.playbackRate, c.rate, c.at, c.rampSec);
        break;
      }
      case 'stinger':
        this.stinger(c.id, c.at);
        break;
      case 'sfx':
        this.sfx(c.trigger, c.at);
        break;
      case 'loop':
        this.loop(c.trigger, c.on, c.fadeSec, c.gainDb);
        break;
      case 'duck':
        if (c.bus === 'music') {
          this.ducks.set(c.key, {
            db: c.db,
            start: c.at,
            end: c.holdSec === undefined ? null : c.at + c.holdSec,
            attackSec: c.attackSec,
            releaseSec: c.releaseSec,
          });
          this.applyDucks();
        } else {
          const { bus, db, key, attackSec, holdSec, releaseSec } = c;
          const opts =
            holdSec === undefined
              ? { key, attackSec, releaseSec }
              : { key, attackSec, holdSec, releaseSec };
          this.at(c.at, () => this.deps.duck(bus, db, opts));
        }
        break;
      case 'unduck':
        if (c.bus === 'music') {
          const d = this.ducks.get(c.key);
          if (d) {
            d.end = d.end === null ? c.at : Math.min(d.end, c.at);
            d.releaseSec = c.releaseSec;
            this.applyDucks();
          }
        } else {
          const { bus, key, releaseSec } = c;
          this.at(c.at, () => this.deps.unduck(bus, key, releaseSec));
        }
        break;
      case 'lowpass':
        this.at(c.at, () => this.deps.setMusicLowpass(c.hz, c.rampSec));
        break;
      case 'acquire':
        this.deps.acquire(c.scope);
        break;
      case 'release':
        this.deps.release(c.scope);
        break;
      case 'prefetch':
        // `whenReady` starts the load; nothing waits on the answer.
        this.deps.whenReady(c.trackId, LOADER.bossReadyTimeoutMs).catch(() => undefined);
        break;
    }
  }

  private now(): number {
    return this.deps.ctx()?.currentTime ?? 0;
  }

  /** Runs `fn` at AudioContext time `t` (now if it is not in the future). */
  private at(t: number, fn: () => void): void {
    const ms = (t - this.now()) * 1000;
    if (ms <= 5) fn();
    else (this.deps.later ?? ((f, d) => void setTimeout(f, d)))(fn, ms);
  }

  private param(p: ParamLike | undefined, value: number, at: number, rampSec: number): void {
    if (!p) return;
    if (rampSec <= 0) p.setValueAtTime(value, at);
    else p.setTargetAtTime(value, at, rampSec / 3);
  }

  private bus(): GainLike | null {
    if (this.tracksGain) return this.tracksGain;
    const ctx = this.deps.ctx();
    const bus = this.deps.musicBus();
    if (!ctx || !bus) return null;
    this.tracksGain = ctx.createGain();
    this.tracksGain.connect(bus as never);
    return this.tracksGain;
  }

  private startTrack(id: string, at: number, offset: number, fadeIn: number, gainDb: number): void {
    const ctx = this.deps.ctx();
    const out = this.bus();
    if (!ctx || !out) return;
    const old = this.tracks.get(id);
    if (old) this.stopTrack(old, at, REPLACE_FADE_SEC);

    const shelf = ctx.createBiquadFilter();
    shelf.type = 'highshelf';
    shelf.frequency.value = SHELF_HZ;
    shelf.gain.value = 0;
    const level = ctx.createGain();
    level.gain.value = dbToGain(gainDb);
    const fade = ctx.createGain();
    shelf.connect(level as never);
    level.connect(fade as never);
    fade.connect(out as never);
    if (fadeIn > 0) {
      fade.gain.setValueAtTime(0, at);
      equalPowerFade(fade.gain, 'in', at, fadeIn);
    } else {
      fade.gain.setValueAtTime(1, at);
    }
    const t: Track = {
      id,
      source: null,
      shelf,
      level,
      fade,
      stopped: false,
      rate: 1,
      startAt: at,
      fadeInSec: Math.max(0, fadeIn),
    };
    this.tracks.set(id, t);

    const begin = (when: number, off: number) => {
      const buf = this.deps.buffer(id);
      if (!buf || t.stopped) return;
      // The director's loop length (manifest `loopSeconds`, else bars), never past the buffer:
      // the same point the director's bar maths wraps at.
      const info = this.table.track(id);
      const loopLen = info ? loopSec(info) : Infinity;
      const src = ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      src.loopStart = 0;
      src.loopEnd = loopLen > 0 && loopLen < buf.duration ? loopLen : buf.duration;
      src.playbackRate.value = t.rate;
      src.connect(shelf as never);
      src.start(when, mod(off, src.loopEnd));
      t.source = src;
    };
    if (this.deps.buffer(id)) {
      begin(at, offset);
      return;
    }
    // Not decoded yet: start late but on the same grid, as if it had started at `at`.
    this.deps
      .whenReady(id, LOADER.bossReadyTimeoutMs)
      .then((ok) => {
        if (!ok || t.stopped) return;
        const when = Math.max(this.now(), at);
        begin(when, offset + (when - at) * t.rate);
      })
      .catch(() => undefined);
  }

  private stopTrack(t: Track, at: number, fadeSec: number): void {
    if (this.tracks.get(t.id) === t) this.tracks.delete(t.id);
    t.stopped = true;
    const g = t.fade.gain;
    // Drop the rest of a fade-in still scheduled after `at`: left in place, its ramp end would
    // pull the gain back up after the fade-out began (a death during a crossfade).
    g.cancelScheduledValues(at);
    let end: number;
    if (at <= t.startAt + 1e-6) {
      // Stopped before it started (a quantised start that never came): it never sounds.
      g.setValueAtTime(0, at);
      end = at;
    } else {
      // Equal-power out from the level the (equal-power) fade-in had reached.
      const fade = Math.max(0.01, fadeSec);
      const level = fadeInLevel(at - t.startAt, t.fadeInSec);
      g.linearRampToValueAtTime(level, at);
      equalPowerFade(g, 'out', at, fade, level);
      end = at + fade + 0.05;
    }
    t.source?.stop(end);
    this.fading.set(t.id, Math.max(this.fading.get(t.id) ?? 0, end));
    this.at(end + 0.1, () => {
      t.source?.disconnect();
      t.shelf.disconnect();
      t.level.disconnect();
      t.fade.disconnect();
    });
  }

  private stinger(id: string, at: number): void {
    const entry = this.deps.entry(id);
    const trigger = entry?.triggers[0];
    if (!trigger) return;
    const delayMs = Math.max(0, (at - this.now()) * 1000);
    // `self`: the local player's stinger, so a missing file plays its synth fallback.
    this.deps.play({ trigger, delayMs, self: true });
    const length =
      this.deps.buffer(id)?.duration ?? STINGER_LENGTH_SEC[id] ?? STINGER_LENGTH_DEFAULT_SEC;
    this.ducks.set(`stinger:${id}`, {
      db: STINGER_DUCK.db,
      start: at,
      end: at + length,
      attackSec: STINGER_DUCK.attackSec,
      releaseSec: STINGER_DUCK.releaseSec,
    });
    this.applyDucks();
  }

  private sfx(trigger: string, at: number): void {
    const now = this.now();
    for (const [k, t] of this.recentSfx) if (t < now - 1) this.recentSfx.delete(k);
    const id = this.table.resolve(trigger) ?? trigger;
    const key = `${id}@${Math.round(at * 1000)}`;
    if (this.recentSfx.has(key)) return;
    this.recentSfx.set(key, at);
    this.deps.play({ trigger, delayMs: Math.max(0, (at - now) * 1000) });
  }

  private loop(trigger: string, on: boolean, fadeSec: number, gainDb?: number): void {
    if (on) {
      if (this.loops.has(trigger)) return;
      this.loops.set(trigger, this.deps.loop(trigger, { gainDb, fadeInSec: fadeSec }));
    } else {
      if (!this.loops.has(trigger)) return;
      this.loops.get(trigger)?.stop(fadeSec);
      this.loops.delete(trigger);
    }
  }

  /** The combined music duck (minimum over active spans) as automation on the tracks gain. */
  private applyDucks(): void {
    const g = this.bus()?.gain;
    if (!g) return;
    const now = this.now();
    for (const [k, d] of this.ducks)
      if (d.end !== null && d.end + d.releaseSec < now) this.ducks.delete(k);
    const spans = [...this.ducks.values()];
    const level = (t: number) => {
      let db = 0;
      for (const d of spans)
        if (d.start <= t && (d.end === null || t < d.end)) db = Math.min(db, d.db);
      return db;
    };
    const times = new Set<number>([now]);
    for (const d of spans) {
      if (d.start > now) times.add(d.start);
      if (d.end !== null && d.end > now) times.add(d.end);
    }
    g.cancelScheduledValues(now);
    let prev = level(now - 1e-6);
    for (const t of [...times].sort((a, b) => a - b)) {
      const db = level(t);
      const down = db < prev;
      const starting = spans.filter((d) => d.start === t).map((d) => d.attackSec);
      const ending = spans.filter((d) => d.end === t).map((d) => d.releaseSec);
      const tc = down
        ? starting.length
          ? Math.min(...starting)
          : MIX.duck.attackSec
        : ending.length
          ? Math.max(...ending)
          : MIX.duck.releaseSec;
      g.setTargetAtTime(dbToGain(db), t, Math.max(0.001, tc / 3));
      prev = db;
    }
  }
}
