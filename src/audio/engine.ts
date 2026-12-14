/**
 * The audio engine (docs/audio/SOUND_ARCHITECTURE.md §2.4): one AudioContext, the bus graph,
 * the limiter, ducking, the music low-pass, unlock/resume, `visibilitychange` and the iOS
 * `interrupted` state. Eager and small: the synth fallback (`sfx.ts`) plays into these buses too.
 *
 * ```
 * master gain ─► DynamicsCompressor (limiter) ─► destination
 *   ├─ music    : level ─► duck ─► low-pass ─► high-shelf ─► master
 *   ├─ ambience : level ─► duck ─► master
 *   ├─ sfx      : level ─► duck ─► master   (groups player/enemy/boss/world: one gain each)
 *   ├─ ui       : level ─► master            (never ducked)
 *   └─ voice    : level ─► duck ─► master
 * ```
 *
 * Every level change ramps with `setTargetAtTime`, never a `.value` step. The context is only
 * created by `unlock()` (a user gesture), so the browser never warns about autoplay. Nothing here
 * throws: without Web Audio every call is a no-op.
 */
import { BUSES, MIX, SFX_GROUPS } from './config';
import {
  channelLevel,
  dbToGain,
  levelToGain,
  saveAudioSettings,
  withChannelLevel,
  type AudioChannel,
  type AudioSettings,
  type SettingsStore,
} from './settings';
import type { AudioLike } from './sfx';
import type { BusId, SfxGroup } from './types';

// TODO(config): move to MIX in config.ts (WP6).
/** Music high-shelf corner (Hz) for the boss-p2 "intensity lift" when a p2 theme is missing. */
const MUSIC_SHELF_HZ = 3000;
/** The pause low-pass sweeps down over this (seconds). */
const PAUSE_LOWPASS_SEC = 0.3; // TODO(config)
/** Gestures that unlock (or, after an iOS interruption, resume) the context. */
const UNLOCK_EVENTS = ['pointerdown', 'keydown', 'touchend'] as const;

/** Everything the engine and the lazy runtime use of a BaseAudioContext. Tests pass a fake. */
export interface EngineContext extends AudioLike {
  readonly sampleRate: number;
  readonly listener: AudioListener;
  suspend(): Promise<void>;
  createBufferSource(): AudioBufferSourceNode;
  createPanner(): PannerNode;
  createBiquadFilter(): BiquadFilterNode;
  createDynamicsCompressor(): DynamicsCompressorNode;
  decodeAudioData(data: ArrayBuffer): Promise<AudioBuffer>;
}

/** Just enough of `document`: visibility and gesture listeners. */
export interface EngineDoc {
  readonly hidden: boolean;
  addEventListener(type: string, fn: (e: unknown) => void, opts?: unknown): void;
  removeEventListener(type: string, fn: (e: unknown) => void, opts?: unknown): void;
}

export interface EngineTimers {
  setTimeout(fn: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
}

/** A bus, or one sfx group (`sfx.enemy`) for the final-blow duck. */
export type DuckTarget = BusId | `sfx.${SfxGroup}`;

export interface DuckOptions {
  /** Ducks with the same key on the same target replace each other. Default: a fresh key. */
  key?: string;
  /** Context time the duck starts at (default now). */
  at?: number;
  /** Seconds to reach the ducked level (default MIX.duck.attackSec). */
  attackSec?: number;
  /** Seconds held after the attack; omitted, held until `unduck(target, key)`. */
  holdSec?: number;
  /** Seconds to come back up (default MIX.duck.releaseSec). */
  releaseSec?: number;
}

export interface AudioEngineOptions {
  settings: AudioSettings;
  storage?: SettingsStore | null;
  /** Returns a new context, or null where Web Audio is missing. Called by `unlock()` only. */
  makeContext: () => EngineContext | null;
  /** Registers `visibilitychange` and the gesture unlock listeners here. */
  doc?: EngineDoc | null;
  timers?: EngineTimers;
}

interface Duck {
  key: string;
  gain: number;
  start: number;
  /** Infinity while held. */
  end: number;
  attackSec: number;
  releaseSec: number;
}

/** setTargetAtTime reaches ~95% after three time constants: a ramp "over" `sec`. */
const tauFor = (sec: number) => Math.max(0.001, sec / 3);

const ALL_TARGETS: readonly DuckTarget[] = [
  ...BUSES.filter((b) => b !== 'ui'),
  ...SFX_GROUPS.map((g) => `sfx.${g}` as const),
];

export class AudioEngine {
  private ctx: EngineContext | null = null;
  private settingsNow: AudioSettings;
  private readonly storage: SettingsStore | null;
  private readonly makeContext: () => EngineContext | null;
  private readonly doc: EngineDoc | null;
  private readonly timers: EngineTimers;

  private master: GainNode | null = null;
  private limiter: DynamicsCompressorNode | null = null;
  private readonly levels = new Map<BusId, GainNode>();
  private readonly duckNodes = new Map<DuckTarget, GainNode>();
  private readonly groups = new Map<SfxGroup, GainNode>();
  private lowpass: BiquadFilterNode | null = null;
  private shelf: BiquadFilterNode | null = null;

  private readonly ducks = new Map<DuckTarget, Map<string, Duck>>();
  private duckSerial = 0;
  private lowpassHz: number = MIX.lowpass.idleHz;
  private paused = false;
  private hidden: boolean;
  private suspendTimer: unknown = null;
  /** True when the engine itself suspended the context (hidden tab), so it may resume it. */
  private suspendedByUs = false;

  private readonly changeListeners = new Set<() => void>();
  private readonly contextListeners = new Set<(ctx: EngineContext) => void>();
  private readonly onVisibility = () => this.visibilityChanged();
  private readonly onGesture = () => this.unlock();

  constructor(opts: AudioEngineOptions) {
    this.settingsNow = { ...opts.settings };
    this.storage = opts.storage ?? null;
    this.makeContext = opts.makeContext;
    this.doc = opts.doc ?? null;
    this.timers = opts.timers ?? {
      setTimeout: (fn, ms) => globalThis.setTimeout(fn, ms),
      clearTimeout: (h) => globalThis.clearTimeout(h as ReturnType<typeof setTimeout>),
    };
    this.hidden = this.doc?.hidden ?? false;
    try {
      this.doc?.addEventListener('visibilitychange', this.onVisibility);
      for (const type of UNLOCK_EVENTS) {
        this.doc?.addEventListener(type, this.onGesture, { capture: true, passive: true });
      }
    } catch {
      // No listeners: unlock() still works when called directly.
    }
  }

  // ---- context and lifecycle ----------------------------------------------------------------

  /** The context, once a gesture created it. */
  get context(): EngineContext | null {
    return this.ctx;
  }

  /** The context exists, is running and the tab is visible: sounds can start. */
  get running(): boolean {
    return this.ctx !== null && this.ctx.state === 'running' && !this.hidden;
  }

  /** Something would be heard: running, not muted and the master level above 0. */
  get audible(): boolean {
    return this.running && !this.settingsNow.muted && this.settingsNow.volume > 0;
  }

  /** Context time in seconds (0 before unlock). */
  now(): number {
    return this.ctx?.currentTime ?? 0;
  }

  /**
   * Call from a user gesture: creates the context on the first call and resumes it when it is
   * `suspended` (autoplay policy) or `interrupted` (iOS call or Siri). Safe to call often.
   */
  unlock(): void {
    try {
      if (!this.ctx) {
        const ctx = this.makeContext();
        if (!ctx) return;
        this.ctx = ctx;
        this.build(ctx);
        for (const fn of this.contextListeners) this.safely(() => fn(ctx));
      }
      const state = this.ctx.state;
      if (!this.hidden && (state === 'suspended' || state === 'interrupted')) {
        void this.ctx.resume().catch(() => {});
      }
    } catch {
      this.ctx = null;
      this.master = null;
    }
  }

  /** Runs `fn` once the context exists (now, if it already does). */
  onContext(fn: (ctx: EngineContext) => void): () => void {
    if (this.ctx) this.safely(() => fn(this.ctx!));
    this.contextListeners.add(fn);
    return () => this.contextListeners.delete(fn);
  }

  /** Removes the document listeners. The context is left as it is. */
  dispose(): void {
    try {
      this.doc?.removeEventListener('visibilitychange', this.onVisibility);
      for (const type of UNLOCK_EVENTS) {
        this.doc?.removeEventListener(type, this.onGesture, { capture: true });
      }
    } catch {
      // Nothing to undo.
    }
    if (this.suspendTimer !== null) this.timers.clearTimeout(this.suspendTimer);
    this.suspendTimer = null;
  }

  private visibilityChanged(): void {
    const hidden = this.doc?.hidden ?? false;
    if (hidden === this.hidden) return;
    this.hidden = hidden;
    const ctx = this.ctx;
    if (!ctx || !this.master) return;
    try {
      const t = ctx.currentTime;
      if (hidden) {
        this.retarget(this.master.gain, 0, t, tauFor(MIX.hiddenRampSec));
        if (this.suspendTimer !== null) this.timers.clearTimeout(this.suspendTimer);
        this.suspendTimer = this.timers.setTimeout(() => {
          this.suspendTimer = null;
          if (!this.hidden || !this.ctx || this.ctx.state !== 'running') return;
          this.suspendedByUs = true;
          void this.ctx.suspend().catch(() => {});
        }, MIX.hiddenRampSec * 1000);
      } else {
        if (this.suspendTimer !== null) this.timers.clearTimeout(this.suspendTimer);
        this.suspendTimer = null;
        if (ctx.state === 'suspended' || ctx.state === 'interrupted') {
          // Only after an earlier gesture: the context was running before it was hidden, or iOS
          // interrupted it. A context that never ran stays for the next gesture's unlock().
          if (this.suspendedByUs || ctx.state === 'interrupted') {
            void ctx.resume().catch(() => {});
          }
        }
        this.suspendedByUs = false;
        this.retarget(this.master.gain, this.masterGain(), t, tauFor(MIX.visibleRampSec));
      }
    } catch {
      // Visibility handling is best effort.
    }
  }

  // ---- graph ---------------------------------------------------------------------------------

  private build(ctx: EngineContext): void {
    const t = ctx.currentTime;
    const master = ctx.createGain();
    const limiter = ctx.createDynamicsCompressor();
    const l = MIX.limiter;
    limiter.threshold.value = l.thresholdDb;
    limiter.knee.value = l.kneeDb;
    limiter.ratio.value = l.ratio;
    limiter.attack.value = l.attackSec;
    limiter.release.value = l.releaseSec;
    master.connect(limiter);
    limiter.connect(ctx.destination as AudioNode);
    this.initGain(master, this.masterGain(), t);
    this.master = master;
    this.limiter = limiter;

    for (const bus of BUSES) {
      const level = ctx.createGain();
      this.initGain(level, this.busGain(bus), t);
      this.levels.set(bus, level);
      if (bus === 'ui') {
        level.connect(master);
        continue;
      }
      const duck = ctx.createGain();
      duck.gain.value = 1;
      level.connect(duck);
      this.duckNodes.set(bus, duck);
      if (bus === 'music') {
        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = this.clampHz(this.lowpassHz);
        const shelf = ctx.createBiquadFilter();
        shelf.type = 'highshelf';
        shelf.frequency.value = MUSIC_SHELF_HZ;
        shelf.gain.value = 0;
        duck.connect(lp);
        lp.connect(shelf);
        shelf.connect(master);
        this.lowpass = lp;
        this.shelf = shelf;
      } else {
        duck.connect(master);
      }
    }
    const sfx = this.levels.get('sfx')!;
    for (const g of SFX_GROUPS) {
      const node = ctx.createGain();
      node.gain.value = 1;
      node.connect(sfx);
      this.groups.set(g, node);
      this.duckNodes.set(`sfx.${g}`, node);
    }
    // Ducks or a pause requested before the context existed.
    for (const target of ALL_TARGETS) this.planDucks(target, 0.001);
    this.applyLowpass(0.001);
  }

  private initGain(node: GainNode, value: number, t: number): void {
    node.gain.value = value;
    node.gain.setTargetAtTime(value, t, MIX.volumeRampSec);
  }

  /**
   * The node a source on this bus connects to (the bus level gain). `master` gives the master
   * gain. Null before unlock or without Web Audio.
   */
  bus(id: BusId | 'master'): GainNode | null {
    if (id === 'master') return this.master;
    return this.levels.get(id) ?? null;
  }

  /** The node for one sfx group (it feeds the sfx bus). */
  group(g: SfxGroup): GainNode | null {
    return this.groups.get(g) ?? null;
  }

  /** Where a sound on `bus` (and sfx `group`, when it is one) connects. */
  input(bus: BusId, group?: string): GainNode | null {
    if (bus === 'sfx' && group && (SFX_GROUPS as readonly string[]).includes(group)) {
      return this.group(group as SfxGroup);
    }
    return this.bus(bus);
  }

  /** The limiter, for tests and the debug overlay. */
  get limiterNode(): DynamicsCompressorNode | null {
    return this.limiter;
  }

  // ---- levels --------------------------------------------------------------------------------

  get settings(): Readonly<AudioSettings> {
    return this.settingsNow;
  }

  /** The master level, 0..1 (an alias kept for the old `SoundControls.volume`). */
  get volume(): number {
    return this.settingsNow.volume;
  }

  get muted(): boolean {
    return this.settingsNow.muted;
  }

  level(channel: AudioChannel): number {
    return channelLevel(this.settingsNow, channel);
  }

  setLevel(channel: AudioChannel, level: number): void {
    this.update(withChannelLevel(this.settingsNow, channel, level));
  }

  setVolume(volume: number): void {
    this.setLevel('master', volume);
  }

  setMuted(muted: boolean): void {
    this.update({ ...this.settingsNow, muted });
  }

  /** Called after every settings change (any channel or mute). Returns an unsubscribe. */
  onChange(fn: () => void): () => void {
    this.changeListeners.add(fn);
    return () => this.changeListeners.delete(fn);
  }

  private update(next: AudioSettings): void {
    this.settingsNow = next;
    this.applyLevels();
    saveAudioSettings(this.storage, next);
    for (const fn of this.changeListeners) this.safely(fn);
  }

  private masterGain(): number {
    if (this.settingsNow.muted || this.hidden) return 0;
    return levelToGain(this.settingsNow.volume);
  }

  private busGain(bus: BusId): number {
    const channel: AudioChannel =
      bus === 'music' ? 'music' : bus === 'ambience' ? 'ambience' : 'sfx';
    return levelToGain(channelLevel(this.settingsNow, channel));
  }

  private applyLevels(): void {
    const ctx = this.ctx;
    if (!ctx || !this.master) return;
    try {
      const t = ctx.currentTime;
      this.retarget(this.master.gain, this.masterGain(), t, MIX.volumeRampSec);
      for (const [bus, node] of this.levels) {
        this.retarget(node.gain, this.busGain(bus), t, MIX.volumeRampSec);
      }
    } catch {
      // A param that refuses automation keeps its last value.
    }
  }

  private retarget(param: AudioParam, value: number, t: number, tau: number): void {
    param.cancelScheduledValues(t);
    param.setTargetAtTime(value, t, tau);
  }

  // ---- ducking -------------------------------------------------------------------------------

  /**
   * Lowers `target` by `db` (negative). Active ducks on one target combine by their minimum
   * gain, never by stacking; a duck with the same `key` replaces the earlier one. The `ui` bus
   * is never ducked. Returns the key, for `unduck`.
   */
  duck(target: DuckTarget, db: number, opts: DuckOptions = {}): string {
    const key = opts.key ?? `duck${++this.duckSerial}`;
    if (target === ('ui' as DuckTarget) || !ALL_TARGETS.includes(target)) return key;
    const start = opts.at ?? this.now();
    const attackSec = opts.attackSec ?? MIX.duck.attackSec;
    const releaseSec = opts.releaseSec ?? MIX.duck.releaseSec;
    const end = opts.holdSec === undefined ? Infinity : start + attackSec + opts.holdSec;
    let set = this.ducks.get(target);
    if (!set) this.ducks.set(target, (set = new Map()));
    set.set(key, { key, gain: dbToGain(Math.min(0, db)), start, end, attackSec, releaseSec });
    this.planDucks(target, tauFor(attackSec));
    return key;
  }

  /** Ends the duck with this key on `target` (a no-op when there is none). */
  unduck(target: DuckTarget, key: string, releaseSec?: number, at?: number): void {
    const set = this.ducks.get(target);
    const d = set?.get(key);
    if (!set || !d) return;
    set.delete(key);
    if (at !== undefined && at > this.now()) {
      // A scheduled release: keep it as a duck that ends then.
      set.set(key, { ...d, end: at, releaseSec: releaseSec ?? d.releaseSec });
      this.planDucks(target, tauFor(d.attackSec));
      return;
    }
    this.planDucks(target, tauFor(releaseSec ?? d.releaseSec));
  }

  /** Active duck keys on a target (for tests and the debug overlay). */
  duckKeys(target: DuckTarget): string[] {
    this.prune(target, this.now());
    return [...(this.ducks.get(target)?.keys() ?? [])];
  }

  /** The gain the ducks on `target` combine to at context time `t` (1 when none). */
  duckGainAt(target: DuckTarget, t = this.now()): number {
    let g = 1;
    for (const d of this.ducks.get(target)?.values() ?? []) {
      if (d.start <= t && t < d.end) g = Math.min(g, d.gain);
    }
    return g;
  }

  private prune(target: DuckTarget, t: number): void {
    const set = this.ducks.get(target);
    if (!set) return;
    for (const [k, d] of set) if (d.end <= t) set.delete(k);
  }

  /**
   * Re-plans the target's duck envelope from now: the combined gain now, then one
   * setTargetAtTime at every future start or end, using that duck's attack or release.
   */
  private planDucks(target: DuckTarget, tauNow: number): void {
    const ctx = this.ctx;
    const node = this.duckNodes.get(target);
    if (!ctx || !node) return;
    try {
      const t = ctx.currentTime;
      this.prune(target, t);
      const param = node.gain;
      param.cancelScheduledValues(t);
      param.setTargetAtTime(this.duckGainAt(target, t), t, tauNow);
      const marks: { time: number; tau: number }[] = [];
      for (const d of this.ducks.get(target)?.values() ?? []) {
        if (d.start > t) marks.push({ time: d.start, tau: tauFor(d.attackSec) });
        if (Number.isFinite(d.end) && d.end > t)
          marks.push({ time: d.end, tau: tauFor(d.releaseSec) });
      }
      marks.sort((a, b) => a.time - b.time);
      for (const m of marks) param.setTargetAtTime(this.duckGainAt(target, m.time), m.time, m.tau);
    } catch {
      // Ducking is best effort.
    }
  }

  // ---- music filter and pause ----------------------------------------------------------------

  /**
   * Sets the music low-pass cutoff (MIX.lowpass.idleHz = open). While paused the cutoff is at
   * most MIX.lowpass.pauseHz; the requested value comes back on resume.
   */
  setMusicLowpass(hz: number, rampSec: number = MIX.duck.releaseSec): void {
    this.lowpassHz = Math.max(20, hz);
    this.applyLowpass(tauFor(rampSec));
  }

  /** Music high-shelf gain in dB (0 = flat): the boss-p2 intensity lift when p2 is missing. */
  setMusicShelf(db: number, rampSec = 1): void {
    const ctx = this.ctx;
    if (!ctx || !this.shelf) return;
    try {
      this.retarget(this.shelf.gain, db, ctx.currentTime, tauFor(rampSec));
    } catch {
      // Best effort.
    }
  }

  private clampHz(hz: number): number {
    const nyquist = (this.ctx?.sampleRate ?? 48000) / 2;
    return Math.min(hz, nyquist);
  }

  private applyLowpass(tau: number): void {
    const ctx = this.ctx;
    if (!ctx || !this.lowpass) return;
    const hz = this.paused ? Math.min(this.lowpassHz, MIX.lowpass.pauseHz) : this.lowpassHz;
    try {
      this.retarget(this.lowpass.frequency, this.clampHz(hz), ctx.currentTime, tau);
    } catch {
      // Best effort.
    }
  }

  get isPaused(): boolean {
    return this.paused;
  }

  /** Offline pause or tab lock: music and ambience −10 dB and the music low-pass at 800 Hz. */
  setPaused(paused: boolean): void {
    if (paused === this.paused) return;
    this.paused = paused;
    if (paused) {
      this.duck('music', MIX.ducks.pauseMusicDb, { key: 'pause' });
      this.duck('ambience', MIX.ducks.pauseAmbienceDb, { key: 'pause' });
    } else {
      this.unduck('music', 'pause');
      this.unduck('ambience', 'pause');
    }
    this.applyLowpass(tauFor(paused ? PAUSE_LOWPASS_SEC : MIX.duck.releaseSec));
  }

  private safely(fn: () => void): void {
    try {
      fn();
    } catch {
      // A listener's failure never reaches the engine.
    }
  }
}

/** The browser's AudioContext, or null where there is none (old browsers, tests). */
export function browserEngineContext(): EngineContext | null {
  try {
    const w = globalThis as unknown as {
      AudioContext?: new () => EngineContext;
      webkitAudioContext?: new () => EngineContext;
    };
    const Ctor = w.AudioContext ?? w.webkitAudioContext;
    return Ctor ? new Ctor() : null;
  } catch {
    return null;
  }
}
