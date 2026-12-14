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
 */
import { SPATIAL, VOICES } from './config';
import type { AudioEngine, EngineContext } from './engine';
import type { SoundIndex } from './manifest';
import type { LoadStatus } from './loader';
import { dbToGain } from './settings';
import type { Sfx } from './sfx';
import { distance2d, setPannerPosition, Spatializer, type SpatialVoice } from './spatial';
import type { ManifestEntry, TriggerCall, Where } from './types';
import { jitter, ShuffleBag, VoiceManager, type Voice, type VoiceHandle } from './voices';

// TODO(config): move to LOADER in config.ts (WP6).
/** A loop waits this long for its buffer before giving up (it can be started again). */
const LOOP_READY_TIMEOUT_MS = 60000;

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
  private listenerPos: { x: number; z: number } | null = null;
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
      listener: () => this.listenerPos,
      forget: (l) => this.loops.delete(l),
    };
  }

  /** Each frame: places the listener and moves loops that follow an entity. */
  frame(listener: { x: number; z: number; yawRad: number } | null): void {
    try {
      if (listener) {
        this.listenerPos = { x: listener.x, z: listener.z };
        this.spatializer()?.setListener(listener.x, listener.z, listener.yawRad);
      }
      for (const loop of this.loops) loop.follow();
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

  /** Plays a sound by id (bypassing trigger resolution). */
  playId(id: string, call: Omit<TriggerCall, 'trigger'> = {}): boolean {
    try {
      const entry = this.index.byId.get(id);
      return entry ? this.playEntry(entry, { ...call, trigger: id }) : false;
    } catch {
      return false;
    }
  }

  private playEntry(entry: ManifestEntry, call: TriggerCall): boolean {
    const ctx = this.engine.context;
    if (!ctx || !this.engine.running) return false;
    const variant = this.pickVariant(entry);
    if (variant === null) {
      if (this.loader.status(entry.id) === 'idle') this.loader.request(entry.id);
      return this.fallback(entry, call);
    }
    const pos = call.self ? null : this.resolveWhere(call.where);
    const positional = pos !== null && entry.spatial !== false;
    const distance =
      positional && this.listenerPos
        ? distance2d(pos.x, pos.z, this.listenerPos.x, this.listenerPos.z)
        : positional
          ? 0
          : null;
    let priority = call.priority ?? entry.priority;
    if (entry.bus === 'ui') {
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
        bus: entry.bus,
        group: entry.group,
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
    variant: number,
    call: TriggerCall,
    pos: { x: number; z: number } | null,
    distance: number | null,
    priority: number,
    onEnd: () => void,
  ): VoiceHandle | null {
    const buffer = this.loader.buffer(entry.id, variant);
    const dest = this.engine.input(entry.bus, entry.group);
    if (!buffer || !dest) return null;
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    const noJitter = entry.bus === 'music' || entry.group === 'bed';
    const j = noJitter
      ? { rate: 1, gainDb: entry.gainDb }
      : jitter(this.rand, entry.pitchJitter, entry.gainDb);
    src.playbackRate.value = j.rate * (call.rate ?? 1);
    const gain = ctx.createGain();
    gain.gain.value = dbToGain(j.gainDb + (call.gainDb ?? 0));
    src.connect(gain);
    let sv: SpatialVoice | null = null;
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
    const when = ctx.currentTime + Math.max(0, call.delayMs ?? 0) / 1000;
    src.start(when);
    this.loader.markPlaying(entry.id, variant, 1);
    let ended = false;
    const cleanup = () => {
      if (ended) return;
      ended = true;
      this.loader.markPlaying(entry.id, variant, -1);
      sv?.release();
      try {
        src.disconnect();
        gain.disconnect();
        sv?.node.disconnect();
      } catch {
        // Already disconnected.
      }
      onEnd();
    };
    src.onended = cleanup;
    return {
      stop: (fadeSec) => {
        try {
          const t = ctx.currentTime;
          gain.gain.cancelScheduledValues(t);
          gain.gain.setTargetAtTime(0, t, Math.max(0.001, fadeSec / 3));
          src.stop(Math.max(t, when) + fadeSec);
        } catch {
          cleanup();
        }
      },
    };
  }

  private fallback(entry: ManifestEntry, call: TriggerCall): boolean {
    if (!call.self || !entry.fallback || !this.sfx) return false;
    return this.sfx.play(entry.fallback, entry.bus, {
      delaySec: Math.max(0, call.delayMs ?? 0) / 1000,
      dest: this.engine.input(entry.bus, entry.group),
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
  listener(): { x: number; z: number } | null;
  forget(l: LoopVoice): void;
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
    const { engine, loader, voices, spatializer, resolveWhere, listener } = this.deps;
    const ctx = engine.context;
    if (this.done || !ctx) return;
    const ready = loader.readyVariants(this.entry.id);
    if (ready.length === 0) return;
    this.variant = ready[0];
    const pos = resolveWhere(this.where);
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
        const gain = ctx.createGain();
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
        src.start(t, offset);
        loader.markPlaying(this.entry.id, this.variant, 1);
        this.src = src;
        this.gain = gain;
        this.playing = true;
        src.onended = () => this.finish();
        return { stop: (f) => this.stop(f) };
      },
    );
    if (!this.voice) this.finish();
  }

  /** Re-positions a loop that follows an entity. */
  follow(): void {
    if (!this.playing || !this.sv || !this.where || !('entityId' in this.where)) return;
    const { resolveWhere, engine } = this.deps;
    const p = resolveWhere(this.where);
    const ctx = engine.context;
    if (p && ctx) setPannerPosition(this.sv.node, p.x, p.z, ctx.currentTime);
  }

  setGain(db: number, rampSec: number): void {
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
        this.gain.gain.setTargetAtTime(0, t, Math.max(0.001, fadeSec / 3));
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
    const { loader, voices, forget } = this.deps;
    if (this.src) {
      loader.markPlaying(this.entry.id, this.variant, -1);
      try {
        this.src.disconnect();
        this.gain?.disconnect();
        this.sv?.node.disconnect();
      } catch {
        // Already gone.
      }
      this.src = null;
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
