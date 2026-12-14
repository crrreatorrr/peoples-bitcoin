/**
 * Sound file loading (docs/audio/SOUND_ARCHITECTURE.md §2.8): the bundled URL map, the format
 * choice, ref-counted preload scopes, a fetch queue (at most LOADER.maxParallel at once), the
 * decode cache with an LRU memory cap, and unloading.
 *
 * Failure policy (§2.14): a manifest file that is not in the URL map counts as missing and is
 * never fetched (so no 404 reaches the console); a fetch or decode failure retries the other
 * format once, then marks the variant failed. Nothing here rejects or calls `console.error`; at
 * most one DEV `console.warn` per sound id.
 */
import { LOADER } from './config';
import { devWarn, entryScopes, type SoundIndex } from './manifest';
import type { ManifestEntry } from './types';

export type AudioFormat = 'ogg' | 'm4a';
/** Normalised path (`audio/sfx/x_01.ogg`, relative to src/assets) → bundled URL. */
export type UrlMap = Readonly<Record<string, string>>;

/** `../assets/audio/sfx/x_01.ogg` (a glob key) → `audio/sfx/x_01.ogg` (a manifest path). */
export function normaliseAudioKey(key: string): string {
  const i = key.lastIndexOf('assets/');
  return i >= 0 ? key.slice(i + 'assets/'.length) : key.replace(/^(\.{1,2}\/)+/, '');
}

/** Turns a glob result into a URL map with manifest-style keys. */
export function toUrlMap(glob: Record<string, unknown>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(glob))
    if (typeof v === 'string') out[normaliseAudioKey(k)] = v;
  return out;
}

/**
 * Every bundled sound file. `eager` keeps the URLs as plain strings in this (lazy) chunk instead
 * of one tiny JS chunk per file; `?url&no-inline` gives hashed `assets/<name>-<hash>.ogg` files,
 * never base64 inlined into JS.
 */
export function bundledAudioUrls(): UrlMap {
  return toUrlMap(
    import.meta.glob('../assets/audio/**/*.{ogg,m4a}', {
      query: '?url&no-inline',
      import: 'default',
      eager: true,
    }),
  );
}

/** `ogg` (Opus) when the browser says it can play it, else `m4a` (AAC; Safari). */
export function preferredFormat(canPlayType?: (type: string) => string): AudioFormat {
  try {
    const probe =
      canPlayType ??
      (typeof Audio !== 'undefined' ? (t: string) => new Audio().canPlayType(t) : () => '');
    const answer = probe('audio/ogg; codecs="opus"');
    return answer === 'probably' || answer === 'maybe' ? 'ogg' : 'm4a';
  } catch {
    return 'm4a';
  }
}

/** The data-saver hint (`navigator.connection.saveData`). */
export function browserSaveData(): boolean {
  try {
    const nav = globalThis.navigator as unknown as
      { connection?: { saveData?: boolean } } | undefined;
    return nav?.connection?.saveData === true;
  } catch {
    return false;
  }
}

/**
 * What decoding needs of a context. Old Safari only has the callback form and returns undefined;
 * the loader passes both callbacks and also listens to the promise when there is one.
 */
export interface DecodeContext {
  decodeAudioData(
    data: ArrayBuffer,
    success?: (buffer: AudioBuffer) => void,
    error?: (err: unknown) => void,
  ): Promise<AudioBuffer> | void;
}

export interface FetchResponseLike {
  ok: boolean;
  arrayBuffer(): Promise<ArrayBuffer>;
}

export interface LoaderTimers {
  setTimeout(fn: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
}

export interface LoaderOptions {
  index: SoundIndex;
  /** Default: `bundledAudioUrls()`. */
  urls?: UrlMap;
  /** The engine's context once it exists. Bytes fetched before then are held. */
  context: () => DecodeContext | null;
  fetch?: (url: string) => Promise<FetchResponseLike>;
  format?: AudioFormat;
  saveData?: boolean;
  timers?: LoaderTimers;
  warn?: (msg: string) => void;
  maxParallel?: number;
  /** Stereo-equivalent seconds. */
  decodedMaxSec?: number;
  zoneGraceMs?: number;
  /**
   * Sound ids whose buffers something holds outside `markPlaying` (the music sink's tracks,
   * playing or about to start). Never evicted. Read only when the cap is exceeded.
   */
  inUse?: () => Iterable<string>;
}

export type LoadStatus = 'missing' | 'idle' | 'loading' | 'ready' | 'failed';

type VState = 'idle' | 'queued' | 'fetching' | 'held' | 'decoding' | 'ready' | 'failed';

interface VariantState {
  readonly entry: EntryState;
  readonly index: number;
  readonly urls: Readonly<Record<AudioFormat, string | null>>;
  state: VState;
  tried: AudioFormat[];
  bytes: ArrayBuffer | null;
  buffer: AudioBuffer | null;
  lastUsed: number;
  playing: number;
  /** Bumped on unload, so late fetch/decode results are dropped. */
  gen: number;
  rank: number;
  seq: number;
}

interface EntryState {
  readonly entry: ManifestEntry;
  readonly variants: VariantState[];
  /** Asked for directly (`request`/`whenReady`): loads even outside acquired scopes. */
  wanted: boolean;
  warned: boolean;
  readonly waiters: Set<(ok: boolean) => void>;
}

/** Decoded memory of one buffer, in stereo-equivalent seconds. */
function costSec(b: AudioBuffer): number {
  return (b.duration * Math.max(1, b.numberOfChannels)) / 2;
}

function scopeKind(scope: string): string {
  const i = scope.indexOf(':');
  return i >= 0 ? scope.slice(0, i) : scope;
}

export class SoundLoader {
  private readonly index: SoundIndex;
  private readonly urls: UrlMap;
  private readonly context: () => DecodeContext | null;
  private readonly fetchFn: ((url: string) => Promise<FetchResponseLike>) | null;
  private readonly format: AudioFormat;
  private readonly saveData: boolean;
  private readonly timers: LoaderTimers;
  private readonly warn: (msg: string) => void;
  private readonly maxParallel: number;
  private readonly decodedMaxSec: number;
  private readonly zoneGraceMs: number;
  private readonly inUse: (() => Iterable<string>) | null;

  private readonly entries = new Map<string, EntryState>();
  private readonly refs = new Map<string, number>();
  private readonly graceTimers = new Map<string, unknown>();
  private queue: VariantState[] = [];
  private inflight = 0;
  private seq = 0;
  private useTick = 0;
  private decoded = 0;

  constructor(opts: LoaderOptions) {
    this.index = opts.index;
    this.urls = opts.urls ?? bundledAudioUrls();
    this.context = opts.context;
    const f = opts.fetch ?? (typeof fetch === 'function' ? fetch.bind(globalThis) : null);
    this.fetchFn = f;
    this.format = opts.format ?? preferredFormat();
    this.saveData = opts.saveData ?? browserSaveData();
    this.timers = opts.timers ?? {
      setTimeout: (fn, ms) => globalThis.setTimeout(fn, ms),
      clearTimeout: (h) => globalThis.clearTimeout(h as ReturnType<typeof setTimeout>),
    };
    this.warn = opts.warn ?? devWarn;
    this.maxParallel = opts.maxParallel ?? LOADER.maxParallel;
    this.decodedMaxSec = opts.decodedMaxSec ?? LOADER.decodedMaxSec;
    this.zoneGraceMs = opts.zoneGraceMs ?? LOADER.zoneGraceMs;
    this.inUse = opts.inUse ?? null;
    for (const entry of this.index.entries) {
      const es: EntryState = {
        entry,
        variants: [],
        wanted: false,
        warned: false,
        waiters: new Set(),
      };
      this.index.variants(entry.id).forEach((files, index) => {
        const urls = {
          ogg: files.ogg ? (this.urls[files.ogg] ?? null) : null,
          m4a: files.m4a ? (this.urls[files.m4a] ?? null) : null,
        };
        es.variants.push({
          entry: es,
          index,
          urls,
          state: urls.ogg || urls.m4a ? 'idle' : 'failed',
          tried: [],
          bytes: null,
          buffer: null,
          lastUsed: 0,
          playing: 0,
          gen: 0,
          rank: 0,
          seq: 0,
        });
      });
      this.entries.set(entry.id, es);
    }
  }

  // ---- scopes --------------------------------------------------------------------------------

  /** Adds a reference to a scope (`boot`, `zone:<id>`, `boss:<id>`, ...) and starts loading it. */
  acquire(scope: string): void {
    const n = (this.refs.get(scope) ?? 0) + 1;
    this.refs.set(scope, n);
    const timer = this.graceTimers.get(scope);
    if (timer !== undefined) {
      this.timers.clearTimeout(timer);
      this.graceTimers.delete(scope);
    }
    if (n === 1) {
      for (const entry of this.index.inScope(scope)) this.enqueueEntry(this.entries.get(entry.id)!);
      this.pump();
    }
  }

  /**
   * Drops a reference. At zero, queued fetches for the scope stop; a `zone:` scope keeps its
   * buffers for LOADER.zoneGraceMs (back-and-forth trips), then unloads them; other scopes'
   * buffers stay until the LRU cap needs the memory.
   */
  release(scope: string): void {
    const n = Math.max(0, (this.refs.get(scope) ?? 0) - 1);
    if (n > 0) {
      this.refs.set(scope, n);
      return;
    }
    if (!this.refs.has(scope)) return;
    this.refs.delete(scope);
    this.queue = this.queue.filter((v) => {
      if (v.entry.wanted || this.acquired(v.entry.entry)) return true;
      v.state = 'idle';
      return false;
    });
    if (scopeKind(scope) === 'zone') {
      const timer = this.timers.setTimeout(() => {
        this.graceTimers.delete(scope);
        if ((this.refs.get(scope) ?? 0) > 0) return;
        for (const entry of this.index.inScope(scope)) {
          const es = this.entries.get(entry.id)!;
          if (!this.acquired(entry)) this.unloadEntry(es);
        }
      }, this.zoneGraceMs);
      this.graceTimers.set(scope, timer);
    }
    this.evict();
  }

  /** Scopes with a reference, for the debug overlay. */
  scopes(): string[] {
    return [...this.refs.keys()];
  }

  private acquired(entry: ManifestEntry): boolean {
    return entryScopes(entry).some((s) => (this.refs.get(s) ?? 0) > 0);
  }

  // ---- queries -------------------------------------------------------------------------------

  status(id: string): LoadStatus {
    const es = this.entries.get(id);
    if (!es || !this.available(es)) return 'missing';
    if (es.variants.some((v) => v.state === 'ready')) return 'ready';
    if (es.variants.every((v) => v.state === 'failed')) return 'failed';
    if (es.variants.some((v) => v.state !== 'idle' && v.state !== 'failed')) return 'loading';
    return 'idle';
  }

  /** At least one variant is decoded. */
  ready(id: string): boolean {
    return this.status(id) === 'ready';
  }

  /** Has files in the bundle (it may still fail to load). */
  hasFiles(id: string): boolean {
    const es = this.entries.get(id);
    return !!es && this.available(es);
  }

  /** Decoded variant indexes. */
  readyVariants(id: string): number[] {
    const es = this.entries.get(id);
    return es ? es.variants.filter((v) => v.state === 'ready').map((v) => v.index) : [];
  }

  /** A decoded buffer, or null. Counts as a use for the LRU. */
  buffer(id: string, variant = 0): AudioBuffer | null {
    const v = this.entries.get(id)?.variants[variant];
    if (!v || v.state !== 'ready' || !v.buffer) return null;
    v.lastUsed = ++this.useTick;
    return v.buffer;
  }

  /** A source started (+1) or ended (−1) on this buffer: playing buffers are never evicted. */
  markPlaying(id: string, variant: number, delta: 1 | -1): void {
    const v = this.entries.get(id)?.variants[variant];
    if (v) v.playing = Math.max(0, v.playing + delta);
  }

  /** The data saver skips this id: it never loads (music, beds, the menu scope). */
  skips(id: string): boolean {
    const es = this.entries.get(id);
    return !!es && this.skipped(es.entry);
  }

  /** Loads an entry now (ahead of scopes), without waiting. */
  request(id: string): void {
    const es = this.entries.get(id);
    if (!es || !this.available(es) || this.skipped(es.entry)) return;
    es.wanted = true;
    this.enqueueEntry(es, -1);
    this.pump();
  }

  /**
   * Resolves true once a variant of `id` is decoded, false when it is missing, fails, is skipped
   * by the data saver, or `timeoutMs` passes. Never rejects. Starts the load if needed.
   */
  whenReady(id: string, timeoutMs: number = LOADER.bossReadyTimeoutMs): Promise<boolean> {
    const es = this.entries.get(id);
    const status = this.status(id);
    if (status === 'ready') return Promise.resolve(true);
    if (!es || status === 'missing' || status === 'failed' || this.skipped(es.entry)) {
      return Promise.resolve(false);
    }
    return new Promise<boolean>((resolve) => {
      let timer: unknown = null;
      const done = (ok: boolean) => {
        if (!es.waiters.delete(done)) return;
        if (timer !== null) this.timers.clearTimeout(timer);
        resolve(ok);
      };
      es.waiters.add(done);
      timer = this.timers.setTimeout(() => done(false), timeoutMs);
      this.request(id);
    });
  }

  /** Bytes fetched before the context existed are decoded now. Call when the engine unlocks. */
  contextReady(): void {
    for (const es of this.entries.values()) {
      for (const v of es.variants) if (v.state === 'held') this.decode(v);
    }
  }

  /** Debug and test numbers. */
  stats(): { decodedSec: number; inflight: number; queued: number; held: number } {
    let held = 0;
    for (const es of this.entries.values())
      for (const v of es.variants) if (v.state === 'held') held++;
    return { decodedSec: this.decoded, inflight: this.inflight, queued: this.queue.length, held };
  }

  // ---- queue, fetch, decode ------------------------------------------------------------------

  private available(es: EntryState): boolean {
    return es.variants.some((v) => v.urls.ogg !== null || v.urls.m4a !== null);
  }

  /** The data saver skips music and ambience beds (`mus_*`, `amb_*`) and the menu scope. */
  private skipped(entry: ManifestEntry): boolean {
    return (
      this.saveData &&
      (entry.id.startsWith('mus_') || entry.id.startsWith('amb_') || entry.scope === 'menu')
    );
  }

  private rankOf(es: EntryState): number {
    const order = LOADER.scopeOrder as readonly string[];
    let best = Infinity;
    for (const s of entryScopes(es.entry)) {
      if ((this.refs.get(s) ?? 0) === 0) continue;
      const k = order.indexOf(scopeKind(s));
      best = Math.min(best, (k < 0 ? order.length : k) * 10);
    }
    if (!Number.isFinite(best)) best = order.length * 10;
    // Inside a scope, beds and sfx before music.
    return best + (es.entry.bus === 'music' ? 1 : 0);
  }

  private enqueueEntry(es: EntryState, rank?: number): void {
    if (this.skipped(es.entry)) return;
    const r = rank ?? this.rankOf(es);
    for (const v of es.variants) {
      if (v.state === 'queued') {
        v.rank = Math.min(v.rank, r);
        continue;
      }
      if (v.state !== 'idle') continue;
      v.state = 'queued';
      v.tried = [];
      v.rank = r;
      v.seq = ++this.seq;
      this.queue.push(v);
    }
  }

  private pump(): void {
    while (this.inflight < this.maxParallel && this.queue.length > 0) {
      let best = 0;
      for (let i = 1; i < this.queue.length; i++) {
        const a = this.queue[i];
        const b = this.queue[best];
        if (a.rank < b.rank || (a.rank === b.rank && a.seq < b.seq)) best = i;
      }
      const [v] = this.queue.splice(best, 1);
      void this.fetchVariant(v);
    }
  }

  private nextFormat(v: VariantState): AudioFormat | null {
    const order: AudioFormat[] = this.format === 'ogg' ? ['ogg', 'm4a'] : ['m4a', 'ogg'];
    return order.find((f) => v.urls[f] !== null && !v.tried.includes(f)) ?? null;
  }

  private async fetchVariant(v: VariantState): Promise<void> {
    const fmt = this.nextFormat(v);
    if (!fmt || !this.fetchFn) {
      this.failed(v);
      return;
    }
    v.tried.push(fmt);
    v.state = 'fetching';
    const gen = v.gen;
    this.inflight++;
    try {
      const res = await this.fetchFn(v.urls[fmt]!);
      if (!res.ok) throw new Error('http');
      const bytes = await res.arrayBuffer();
      if (v.gen !== gen || v.state !== 'fetching') return;
      v.bytes = bytes;
      v.state = 'held';
      this.decode(v);
    } catch {
      if (v.gen === gen && v.state === 'fetching') this.retryOrFail(v);
    } finally {
      this.inflight--;
      this.pump();
    }
  }

  private decode(v: VariantState): void {
    let ctx: DecodeContext | null;
    try {
      ctx = this.context();
    } catch {
      ctx = null;
    }
    if (!ctx || !v.bytes) return;
    const bytes = v.bytes;
    v.bytes = null;
    v.state = 'decoding';
    const gen = v.gen;
    const ok = (buf: AudioBuffer) => {
      if (v.gen !== gen || v.state !== 'decoding') return;
      v.buffer = buf;
      v.state = 'ready';
      v.lastUsed = ++this.useTick;
      this.decoded += costSec(buf);
      this.settle(v.entry, true);
      // Never the buffer just decoded: its waiters have not run yet.
      this.evict(v);
    };
    const bad = () => {
      if (v.gen === gen && v.state === 'decoding') this.retryOrFail(v);
    };
    // Both forms: the callbacks (old Safari) and the promise. The state check makes the second
    // answer a no-op; a throw inside `ok` never becomes an unhandled rejection.
    const okSafe = (buf: AudioBuffer) => {
      try {
        ok(buf);
      } catch {
        // Best effort: the buffer stays ready.
      }
    };
    try {
      const p = ctx.decodeAudioData(bytes, okSafe, bad);
      if (p && typeof (p as Promise<AudioBuffer>).then === 'function')
        (p as Promise<AudioBuffer>).then(okSafe, bad);
    } catch {
      bad();
    }
  }

  /** The other format once, then failed. */
  private retryOrFail(v: VariantState): void {
    if (this.nextFormat(v)) {
      v.state = 'queued';
      v.seq = ++this.seq;
      this.queue.push(v);
      this.pump();
      return;
    }
    this.failed(v);
  }

  private failed(v: VariantState): void {
    v.state = 'failed';
    v.bytes = null;
    const es = v.entry;
    if (es.variants.every((x) => x.state === 'failed')) {
      if (!es.warned) {
        es.warned = true;
        this.warn(`sound ${es.entry.id} failed to load; it plays its fallback or nothing`);
      }
      this.settle(es, false);
    }
  }

  private settle(es: EntryState, ok: boolean): void {
    for (const fn of [...es.waiters]) fn(ok);
  }

  // ---- memory --------------------------------------------------------------------------------

  private unloadVariant(v: VariantState): void {
    if (v.state === 'failed') return;
    if (v.state === 'ready' && v.buffer)
      this.decoded = Math.max(0, this.decoded - costSec(v.buffer));
    if (v.state === 'queued') this.queue = this.queue.filter((x) => x !== v);
    v.gen++;
    v.buffer = null;
    v.bytes = null;
    v.state = 'idle';
  }

  private unloadEntry(es: EntryState): void {
    es.wanted = false;
    for (const v of es.variants) if (v.playing === 0) this.unloadVariant(v);
  }

  /**
   * Over the cap (LOADER.decodedMaxSec), drops least-recently-used buffers that are not playing,
   * not in use (`inUse`) and not `keep`:
   *
   * 1. first those whose scopes are all released;
   * 2. then, when the acquired scopes alone exceed the cap (`boot` ≈ 230 s with the title and
   *    combat music, plus a zone's ≈ 180 s), the long loops of acquired scopes on the music and
   *    ambience buses (`mus_*`, `amb_*`, emitter loops). Whoever plays them next gets them back
   *    through `whenReady` (the music sink, `player.loop`) from the HTTP cache (§2.8, §3.4).
   *
   * One-shots of acquired scopes are never evicted: they would play their fallback once.
   */
  private evict(keep?: VariantState): void {
    if (this.decoded <= this.decodedMaxSec) return;
    const held = this.heldIds();
    while (this.decoded > this.decodedMaxSec) {
      const victim = this.lruVictim(false, held, keep) ?? this.lruVictim(true, held, keep);
      if (!victim) return;
      victim.entry.wanted = false;
      this.unloadVariant(victim);
    }
  }

  /** `inUse` as a set; null without one or when it throws. */
  private heldIds(): Set<string> | null {
    try {
      return this.inUse ? new Set(this.inUse()) : null;
    } catch {
      return null;
    }
  }

  private lruVictim(
    acquiredLoops: boolean,
    held: Set<string> | null,
    keep: VariantState | undefined,
  ): VariantState | null {
    let victim: VariantState | null = null;
    for (const es of this.entries.values()) {
      const e = es.entry;
      if (held?.has(e.id)) continue;
      if (acquiredLoops) {
        if (!e.loop || (e.bus !== 'music' && e.bus !== 'ambience')) continue;
        if (!this.acquired(e)) continue;
      } else if (this.acquired(e)) continue;
      for (const v of es.variants) {
        if (v === keep || v.state !== 'ready' || v.playing > 0) continue;
        if (!victim || v.lastUsed < victim.lastUsed) victim = v;
      }
    }
    return victim;
  }
}
