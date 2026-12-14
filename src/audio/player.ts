/**
 * Plays sound files (docs/audio/SOUND_ARCHITECTURE.md §2.9).
 *
 * `play(call)`: resolve the trigger → pick a variant (shuffle bag) → admit it through the voice
 * manager → schedule at `now + delayMs` on the entry's bus (and sfx group), through a panner
 * when the call has a `where` and is not the local player's own sound. With no decoded buffer,
 * the local player's own sounds play the entry's synth `fallback`; everything else is silent.
 *
 * `loop(id, where?)` returns a handle for beds and emitters (ambience) that starts as soon as the
 * buffer is decoded. Music tracks are built by WP2's music sink, which needs exact offsets.
 *
 * Variation (§2.5): every one-shot and every loop takes its variant from the shuffle bag. Unless
 * it is music or an ambience bed, a one-shot gets pitch (`pitchJitter`) and gain jitter, and a
 * loop gets pitch jitter only (so two identical emitters do not phase; its level stays the one
 * its owner sets).
 *
 * Nodes: buffer sources are one-shot, but the per-voice gain nodes are pooled (GainPool) and
 * reused once their source has ended and been disconnected.
 */
import { LOADER, SPATIAL, VOICES } from './config';
import type { AudioEngine, EngineContext } from './engine';
import type { SoundIndex } from './manifest';
import type { LoadStatus } from './loader';
import { dbToGain } from './settings';
import type { Sfx } from './sfx';
import { distance2d, setPannerPosition, Spatializer, type SpatialVoice } from './spatial';
import type { BusId, ManifestEntry, TriggerCall, Where } from './types';
import {
  jitter,
  ShuffleBag,
  VoiceManager,
  type Jitter,
  type Voice,
  type VoiceHandle,
} from './voices';

/** A loop waits this long for its buffer before giving up (it can be started again). */
const LOOP_READY_TIMEOUT_MS = LOADER.loopReadyTimeoutMs;

/** Released per-voice gain nodes kept for reuse. */
const GAIN_POOL_MAX = VOICES.gainPoolMax;

/** What the player needs of the loader. */
export interface PlayerLoader {
  status(id: string): LoadStatus;
  hasFiles(id: string): boolean;
  readyVariants(id: string): number[];
  buffer(id: string, variant?: number): AudioBuffer | null;
  markPlaying(id: string, variant: number, delta: 1 | -1): void;
  request(id: string): void;
  whenReady(id: string, timeoutMs?: number): Promise<boolean>;
}

/** What the player needs of the engine. */
export type PlayerEngine = Pick<AudioEngine, 'context' | 'running' | 'input' | 'onContext'>;

export interface SoundPlayerOptions {
  engine: PlayerEngine;
  index: SoundIndex;
  loader: PlayerLoader;
  /** Synth fallback for the local player's own sounds (an engine-mode `Sfx`). */
  sfx?: Pick<Sfx, 'play'> | null;
  /** World position of an entity (render units = tiles), or null when it is not shown. */
  positionOf?: (entityId: string) => { x: number; z: number } | null;
  rand?: () => number;
  /** Milliseconds (voice gaps, UI repeats). */
  clock?: () => number;
  voices?: VoiceManager;
}

export interface LoopOptions {
  /** Added to the entry's gainDb. */
  gainDb?: number;
  fadeInSec?: number;
  /** Seconds into the buffer to start at (wrapped to its length). */
  offsetSec?: number;
  priority?: number;
}

export interface PlayIdOptions {
  /** Plays on this bus instead of the entry's (the settings preview plays on each channel). */
  bus?: BusId;
}

export interface LoopHandle {
  readonly id: string;
  /** Started and not stopped. */
  readonly playing: boolean;
  /** Stopped (by `stop`, a steal, or a load failure). */
  readonly done: boolean;
  /** The gain offset (dB, added to the entry's) ramps to `db`. */
  setGain(db: number, rampSec: number): void;
  /** Moves a positional loop (world tiles). */
  setPosition(x: number, z: number): void;
  stop(fadeSec: number): void;
}

const MIN_GAIN = 0.0001;

/**
 * A stop fade of `fadeSec` uses time constant fadeSec / STOP_FADE_TAUS, so the gain is about
 * −43 dB when the source stops at the end of it (with /3 it was −26 dB: an audible click).
 */
const STOP_FADE_TAUS = VOICES.stopFadeTaus;

/** Music and ambience beds play exactly as mixed: no pitch or gain jitter (§2.5). */
function jitters(entry: ManifestEntry, bus: BusId = entry.bus): boolean {
  return bus !== 'music' && entry.group !== 'bed';
}

/**
 * Per-voice gain nodes for reuse. A node goes back only after its source has ended and every
 * connection is cut; it comes out with its automation cleared. The pool empties when the
 * context changes (nodes belong to one context).
 */
export class GainPool {
  private ctx: EngineContext | null = null;
  private readonly free: GainNode[] = [];

  constructor(private readonly max: number = GAIN_POOL_MAX) {}

  /** Nodes waiting for reuse (tests, debug). */
  get size(): number {
    return this.free.length;
  }

  acquire(ctx: EngineContext): GainNode {
    if (ctx !== this.ctx) {
      this.ctx = ctx;
      this.free.length = 0;
    }
    const g = this.free.pop();
    if (!g) return ctx.createGain();
    try {
      g.gain.cancelScheduledValues(0);
    } catch {
      return ctx.createGain();
    }
    return g;
  }

  /** Disconnects `g` and keeps it for reuse (unless the pool is full or the context changed). */
  release(ctx: EngineContext | null, g: GainNode): void {
    try {
      g.disconnect();
    } catch {
      // Already disconnected.
    }
    if (ctx !== null && ctx === this.ctx && this.free.length < this.max && !this.free.includes(g)) {
      this.free.push(g);
    }
  }
}

/** `frame` re-positions every loop with this (no closure per frame). */
const followLoop = (l: LoopVoice): void => l.follow();

export class SoundPlayer {
  private readonly engine: PlayerEngine;
  private readonly index: SoundIndex;
  private readonly loader: PlayerLoader;
  private readonly sfx: Pick<Sfx, 'play'> | null;
  private readonly positionOf: (id: string) => { x: number; z: number } | null;
  private readonly rand: () => number;
  private readonly clock: () => number;
  readonly voices: VoiceManager;
  private readonly bag: ShuffleBag;
  private spatial: Spatializer | null = null;
  private spatialCtx: EngineContext | null = null;
  /** The listener on the ground plane; updated in place each frame. */
  private listenerPos: { x: number; z: number } | null = null;
  readonly gains = new GainPool();
  /** Reused by every jitter() call (play must not allocate for it). */
  private readonly jit: Jitter = { rate: 1, gainDb: 0 };
  private readonly lastUi = new Map<string, number>();
  private readonly loops = new Set<LoopVoice>();
  private readonly loopDeps: LoopDeps;

  constructor(opts: SoundPlayerOptions) {
    this.engine = opts.engine;
    this.index = opts.index;
    this.loader = opts.loader;
    this.sfx = opts.sfx ?? null;
    this.positionOf = opts.positionOf ?? (() => null);
    this.rand = opts.rand ?? Math.random;
    this.clock = opts.clock ?? (() => performance.now());
    this.voices = opts.voices ?? new VoiceManager(this.clock);
    this.bag = new ShuffleBag(this.rand);
    this.loopDeps = {
      engine: this.engine,
      loader: this.loader,
      voices: this.voices,
      spatializer: () => this.spatializer(),
      resolveWhere: (w) => this.resolveWhere(w),
      positionOf: this.positionOf,
      listener: () => this.listenerPos,
      forget: (l) => this.loops.delete(l),
      pickVariant: (e) => this.pickVariant(e),
      loopRate: (e) => (jitters(e) ? jitter(this.rand, e.pitchJitter, 0, 0, this.jit).rate : 1),
      gains: this.gains,
    };
  }

  /** Each frame: places the listener and moves loops that follow an entity. */
  frame(listener: { x: number; z: number; yawRad: number } | null): void {
    try {
      if (listener) {
        if (this.listenerPos) {
          this.listenerPos.x = listener.x;
          this.listenerPos.z = listener.z;
        } else this.listenerPos = { x: listener.x, z: listener.z };
        this.spatializer()?.setListener(listener.x, listener.z, listener.yawRad);
      }
      if (this.loops.size > 0) this.loops.forEach(followLoop);
    } catch {
      // Positions catch up next frame.
    }
  }

  /** Plays one trigger. Returns whether a file or the synth fallback was scheduled. */
  play(call: TriggerCall): boolean {
    try {
      const entry = this.index.resolve(call.trigger);
      return entry ? this.playEntry(entry, call) : false;
    } catch {
      return false;
    }
  }

  /**
   * Plays a sound by id (bypassing trigger resolution), optionally on another bus. Use this
   * instead of building sources outside the player: it keeps the voice limits and variation.
   */
  playId(id: string, call: Omit<TriggerCall, 'trigger'> = {}, opts: PlayIdOptions = {}): boolean {
    try {
      const entry = this.index.byId.get(id);
      return entry ? this.playEntry(entry, { ...call, trigger: id }, opts.bus) : false;
    } catch {
      return false;
    }
  }

  private playEntry(entry: ManifestEntry, call: TriggerCall, busOverride?: BusId): boolean {
    const ctx = this.engine.context;
    if (!ctx || !this.engine.running) return false;
    const bus = busOverride ?? entry.bus;
    // A bus override plays on the bus itself, not on the entry's sfx group.
    const group = busOverride === undefined ? entry.group : undefined;
    // Placed at an entity (or point) we cannot locate: a despawned or undrawn source must not
    // sound as if it were at the listener. The local player's own sounds stay non-positional.
    const pos = call.self ? null : this.resolveWhere(call.where);
    if (!call.self && call.where && pos === null) return false;
    const variant = this.pickVariant(entry);
    if (variant === null) {
      if (this.loader.status(entry.id) === 'idle') this.loader.request(entry.id);
      return this.fallback(entry, call, bus, group);
    }
    const positional = pos !== null && entry.spatial !== false;
    const distance =
      positional && this.listenerPos
        ? distance2d(pos.x, pos.z, this.listenerPos.x, this.listenerPos.z)
        : positional
          ? 0
          : null;
    let priority = call.priority ?? entry.priority;
    if (bus === 'ui') {
      const now = this.clock();
      const last = this.lastUi.get(entry.id);
      this.lastUi.set(entry.id, now);
      if (last !== undefined && now - last < VOICES.uiRepeatMs) {
        priority = Math.min(priority, VOICES.priority.uiRepeat);
      }
    }
    const source = call.self
      ? 'self'
      : call.where && 'entityId' in call.where
        ? call.where.entityId
        : pos
          ? `${Math.round(pos.x)},${Math.round(pos.z)}`
          : '';
    let voiceRef: Voice | null = null;
    const voice = this.voices.start(
      {
        id: entry.id,
        bus,
        group,
        priority,
        maxInstances: entry.maxInstances,
        source,
        distance,
        creatureVocal: entry.id.startsWith('sfx_cr_'),
      },
      () =>
        this.startOneShot(
          ctx,
          entry,
          bus,
          group,
          variant,
          call,
          pos && positional ? pos : null,
          distance,
          priority,
          () => {
            if (voiceRef) this.voices.ended(voiceRef);
          },
        ),
    );
    voiceRef = voice;
    return voice !== null;
  }

  private startOneShot(
    ctx: EngineContext,
    entry: ManifestEntry,
    bus: BusId,
    group: string | undefined,
    variant: number,
    call: TriggerCall,
    pos: { x: number; z: number } | null,
    distance: number | null,
    priority: number,
    onEnd: () => void,
  ): VoiceHandle | null {
    const buffer = this.loader.buffer(entry.id, variant);
    const dest = this.engine.input(bus, group);
    if (!buffer || !dest) return null;
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const j = this.jit;
    if (jitters(entry, bus)) {
      jitter(this.rand, entry.pitchJitter, entry.gainDb, undefined, j);
    } else {
      j.rate = 1;
      j.gainDb = entry.gainDb;
    }
    src.playbackRate.value = j.rate * (call.rate ?? 1);
    const gain = this.gains.acquire(ctx);
    gain.gain.value = dbToGain(j.gainDb + (call.gainDb ?? 0));
    let sv: SpatialVoice | null = null;
    let ended = false;
    let started = false;
    const cleanup = () => {
      if (ended) return;
      ended = true;
      if (started) this.loader.markPlaying(entry.id, variant, -1);
      sv?.release();
      try {
        src.disconnect();
        sv?.node.disconnect();
      } catch {
        // Already disconnected.
      }
      this.gains.release(ctx, gain);
      if (started) onEnd();
    };
    try {
      src.connect(gain);
      if (pos) {
        sv =
          this.spatializer()?.createPanner({
            x: pos.x,
            z: pos.z,
            distance: distance ?? 0,
            priority,
            boss: entry.group === 'boss',
            override: entry.panner,
          }) ?? null;
      }
      if (sv) {
        gain.connect(sv.node);
        sv.node.connect(dest);
      } else {
        gain.connect(dest);
      }
    } catch {
      cleanup();
      return null;
    }
    const when = ctx.currentTime + Math.max(0, call.delayMs ?? 0) / 1000;
    src.onended = cleanup;
    try {
      src.start(when);
    } catch {
      // Nothing started: free the nodes now, the voice is not admitted.
      cleanup();
      return null;
    }
    started = true;
    this.loader.markPlaying(entry.id, variant, 1);
    return {
      stop: (fadeSec) => {
        // Ended: its gain node may already serve another voice.
        if (ended) return;
        try {
          const t = ctx.currentTime;
          gain.gain.cancelScheduledValues(t);
          gain.gain.setTargetAtTime(0, t, Math.max(0.001, fadeSec / STOP_FADE_TAUS));
          src.stop(Math.max(t, when) + fadeSec);
        } catch {
          cleanup();
        }
      },
    };
  }

  private fallback(
    entry: ManifestEntry,
    call: TriggerCall,
    bus: BusId,
    group: string | undefined,
  ): boolean {
    if (!call.self || !entry.fallback || !this.sfx) return false;
    return this.sfx.play(entry.fallback, bus, {
      delaySec: Math.max(0, call.delayMs ?? 0) / 1000,
      dest: this.engine.input(bus, group),
    });
  }

  /** The next variant from the shuffle bag, or the next decoded one after it; null if none is. */
  private pickVariant(entry: ManifestEntry): number | null {
    const ready = this.loader.readyVariants(entry.id);
    if (ready.length === 0) return null;
    const n = this.index.variants(entry.id).length;
    const want = this.bag.next(entry.id, n);
    if (ready.includes(want)) return want;
    for (let k = 1; k < n; k++) {
      const v = (want + k) % n;
      if (ready.includes(v)) return v;
    }
    return ready[0];
  }

  private resolveWhere(where: Where | undefined): { x: number; z: number } | null {
    if (!where) return null;
    if ('entityId' in where) {
      const p = this.positionOf(where.entityId);
      return p ? { x: p.x, z: p.z } : null;
    }
    return Number.isFinite(where.x) && Number.isFinite(where.z) ? { x: where.x, z: where.z } : null;
  }

  private spatializer(): Spatializer | null {
    const ctx = this.engine.context;
    if (!ctx) return null;
    if (!this.spatial || this.spatialCtx !== ctx) {
      this.spatial = new Spatializer(ctx);
      this.spatialCtx = ctx;
    }
    return this.spatial;
  }

  // ---- loops ---------------------------------------------------------------------------------

  /**
   * Starts a looping sound (by id, or by trigger) as soon as its buffer is decoded. Null when
   * the entry does not exist or has no files (planned): callers simply have no loop.
   */
  loop(idOrTrigger: string, where?: Where, opts: LoopOptions = {}): LoopHandle | null {
    try {
      const entry = this.index.byId.get(idOrTrigger) ?? this.index.resolve(idOrTrigger);
      if (!entry || !this.loader.hasFiles(entry.id)) return null;
      const loop = new LoopVoice(this.loopDeps, entry, where, opts);
      this.loops.add(loop);
      loop.begin();
      return loop;
    } catch {
      return null;
    }
  }

  /** Stops every one-shot and loop (zone teardown, tests). */
  stopAll(fadeSec = VOICES.stealFadeSec): void {
    for (const loop of [...this.loops]) loop.stop(fadeSec);
    this.voices.stopAll(fadeSec);
  }

  /** Live loops (debug). */
  get loopCount(): number {
    return this.loops.size;
  }
}

/** What a loop needs of its player. */
interface LoopDeps {
  engine: PlayerEngine;
  loader: PlayerLoader;
  voices: VoiceManager;
  spatializer(): Spatializer | null;
  resolveWhere(w: Where | undefined): { x: number; z: number } | null;
  /** The entity's position as given (not copied): `follow` reads it straight away. */
  positionOf(entityId: string): { x: number; z: number } | null;
  listener(): { x: number; z: number } | null;
  forget(l: LoopVoice): void;
  /** The shuffle bag's next decoded variant, or null with none decoded. */
  pickVariant(entry: ManifestEntry): number | null;
  /** The playbackRate for one start (pitch jitter; 1 for music and beds). */
  loopRate(entry: ManifestEntry): number;
  gains: GainPool;
}

class LoopVoice implements LoopHandle {
  playing = false;
  done = false;
  private offsetDb = 0;
  private gain: GainNode | null = null;
  private src: AudioBufferSourceNode | null = null;
  private sv: SpatialVoice | null = null;
  private voice: Voice | null = null;
  private variant = 0;
  /** markPlaying(+1) was called for the current source. */
  private marked = false;

  constructor(
    private readonly deps: LoopDeps,
    private readonly entry: ManifestEntry,
    private readonly where: Where | undefined,
    private readonly opts: LoopOptions,
  ) {
    this.offsetDb = opts.gainDb ?? 0;
  }

  get id(): string {
    return this.entry.id;
  }

  begin(): void {
    const { loader } = this.deps;
    if (loader.readyVariants(this.entry.id).length > 0) {
      this.start();
      return;
    }
    void loader
      .whenReady(this.entry.id, LOOP_READY_TIMEOUT_MS)
      .then((ok) => {
        if (this.done) return;
        if (ok) this.start();
        else this.finish();
      })
      .catch(() => this.finish());
  }

  private start(): void {
    const { engine, loader, voices, spatializer, resolveWhere, listener, gains } = this.deps;
    if (this.done) return;
    const ctx = engine.context;
    const variant = ctx ? this.deps.pickVariant(this.entry) : null;
    if (!ctx || variant === null) {
      // Nothing to start on: end the handle (callers may start the loop again) rather than
      // leaving it neither playing nor done.
      this.finish();
      return;
    }
    this.variant = variant;
    const pos = resolveWhere(this.where);
    if (this.where && pos === null && this.entry.spatial !== false) {
      // Placed at an entity (or point) we cannot locate, like one-shots: a despawned or undrawn
      // source must not loop as if it were at the listener. Callers may start it again later.
      this.finish();
      return;
    }
    const positional = pos !== null && this.entry.spatial !== false;
    const lp = listener();
    const distance = positional ? (lp ? distance2d(pos.x, pos.z, lp.x, lp.z) : 0) : null;
    const priority = this.opts.priority ?? this.entry.priority;
    this.voice = voices.start(
      {
        id: this.entry.id,
        bus: this.entry.bus,
        group: this.entry.group,
        priority,
        // Each emitter instance is its own loop.
        maxInstances: Math.max(this.entry.maxInstances, 1),
        source:
          this.where && 'entityId' in this.where ? this.where.entityId : `${pos?.x},${pos?.z}`,
        // Emitters start inside their own radius; never cull a loop by distance.
        distance: distance === null ? null : Math.min(distance, SPATIAL.cullTiles),
      },
      () => {
        const buffer = loader.buffer(this.entry.id, this.variant);
        const dest = engine.input(this.entry.bus, this.entry.group);
        if (!buffer || !dest) return null;
        const src = ctx.createBufferSource();
        src.buffer = buffer;
        src.loop = true;
        src.playbackRate.value = this.deps.loopRate(this.entry);
        const gain = gains.acquire(ctx);
        const t = ctx.currentTime;
        const target = dbToGain(this.entry.gainDb + this.offsetDb);
        const fade = this.opts.fadeInSec ?? 0;
        if (fade > 0) {
          gain.gain.value = MIN_GAIN;
          gain.gain.setValueAtTime(MIN_GAIN, t);
          gain.gain.setTargetAtTime(target, t, fade / 3);
        } else {
          gain.gain.value = target;
        }
        this.src = src;
        this.gain = gain;
        src.connect(gain);
        if (positional && pos) {
          this.sv =
            spatializer()?.createPanner({
              x: pos.x,
              z: pos.z,
              distance: distance ?? 0,
              priority,
              boss: this.entry.group === 'boss',
              override: this.entry.panner,
            }) ?? null;
        }
        if (this.sv) {
          gain.connect(this.sv.node);
          this.sv.node.connect(dest);
        } else {
          gain.connect(dest);
        }
        const len = buffer.duration > 0 ? buffer.duration : 1;
        const offset = (((this.opts.offsetSec ?? 0) % len) + len) % len;
        src.onended = () => this.finish();
        src.start(t, offset);
        loader.markPlaying(this.entry.id, this.variant, 1);
        this.marked = true;
        this.playing = true;
        return { stop: (f) => this.stop(f) };
      },
    );
    if (!this.voice) this.finish();
  }

  /** Re-positions a loop that follows an entity. */
  follow(): void {
    if (!this.playing || !this.sv || !this.where || !('entityId' in this.where)) return;
    const p = this.deps.positionOf(this.where.entityId);
    const ctx = this.deps.engine.context;
    if (p && ctx && Number.isFinite(p.x) && Number.isFinite(p.z)) {
      // Glide like the listener, so per-frame steps do not zipper.
      setPannerPosition(this.sv.node, p.x, p.z, ctx.currentTime, SPATIAL.listenerTauSec);
    }
  }

  setGain(db: number, rampSec: number): void {
    // A stopping loop keeps fading out: a late ramp must not bring it back.
    if (this.done) return;
    this.offsetDb = db;
    const ctx = this.deps.engine.context;
    if (!this.gain || !ctx) return;
    try {
      const t = ctx.currentTime;
      this.gain.gain.cancelScheduledValues(t);
      this.gain.gain.setTargetAtTime(
        dbToGain(this.entry.gainDb + db),
        t,
        Math.max(0.001, rampSec / 3),
      );
    } catch {
      // Keeps its level.
    }
  }

  setPosition(x: number, z: number): void {
    if (this.done) return;
    const ctx = this.deps.engine.context;
    if (this.sv && ctx) setPannerPosition(this.sv.node, x, z, ctx.currentTime);
  }

  stop(fadeSec: number): void {
    if (this.done) return;
    const { engine, voices } = this.deps;
    const ctx = engine.context;
    if (this.voice) {
      const v = this.voice;
      this.voice = null;
      voices.ended(v);
    }
    if (this.src && this.gain && ctx) {
      try {
        const t = ctx.currentTime;
        this.gain.gain.cancelScheduledValues(t);
        this.gain.gain.setTargetAtTime(0, t, Math.max(0.001, fadeSec / STOP_FADE_TAUS));
        this.src.stop(t + Math.max(0, fadeSec));
      } catch {
        this.finish();
      }
      this.playing = false;
      this.done = true;
      this.deps.forget(this);
      return;
    }
    this.finish();
  }

  private finish(): void {
    const { loader, voices, forget, gains, engine } = this.deps;
    if (this.src) {
      if (this.marked) loader.markPlaying(this.entry.id, this.variant, -1);
      this.marked = false;
      try {
        this.src.onended = null;
        this.src.disconnect();
        this.sv?.node.disconnect();
      } catch {
        // Already gone.
      }
      this.src = null;
    }
    if (this.gain) {
      gains.release(engine.context, this.gain);
      this.gain = null;
    }
    this.sv?.release();
    this.sv = null;
    if (this.voice) {
      voices.ended(this.voice);
      this.voice = null;
    }
    this.playing = false;
    this.done = true;
    forget(this);
  }
}
