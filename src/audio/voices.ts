/**
 * The voice manager and per-play variation (docs/audio/SOUND_ARCHITECTURE.md §2.5, §4.2, §4.3).
 *
 * Admission order: distance cull, same-id gap, per-sound `maxInstances`, group cap, bus cap,
 * global cap. When a pool is full its lowest-priority voice (the oldest of those) whose
 * priority is ≤ the new one is stolen (AUDIO_SPEC §9): faded out over VOICES.stealFadeSec, never
 * hard-stopped, and only once the new sound has started. With none, the new sound is dropped. A drop returns null and is not an error.
 * Per-bus live counts feed `onBusActive` (the engine's voice-bus sidechain duck). Pure
 * bookkeeping: no Web Audio here.
 */
import { SPATIAL, VARIATION, VOICES } from './config';
import type { BusId } from './types';

export interface VoiceRequest {
  /** Sound id (the per-sound pool). */
  id: string;
  bus: BusId;
  /** Manifest group; only the sfx groups in VOICES.groupCaps have a cap. */
  group?: string;
  priority: number;
  /** Per-sound cap (the manifest's `maxInstances`). */
  maxInstances: number;
  /** The emitting entity (or `self`), for the same-id gap. Default: one shared source. */
  source?: string;
  /** Tiles from the listener; omitted for non-positional sounds. */
  distance?: number | null;
  /** A creature vocal: at most VOICES.creatureVocalCap of the enemy group. */
  creatureVocal?: boolean;
}

/** What the caller started; `stop` must fade out and end the source. */
export interface VoiceHandle {
  stop(fadeSec: number): void;
}

export interface Voice {
  readonly serial: number;
  readonly id: string;
  readonly bus: BusId;
  readonly group: string | undefined;
  /** Effective priority (after the distance penalty). */
  readonly priority: number;
  /** Clock ms when it started. */
  readonly startedAt: number;
  readonly creatureVocal: boolean;
  readonly handle: VoiceHandle;
}

export type DropReason = 'cull' | 'gap' | 'full';

export interface VoiceCaps {
  global: number;
  bus: Partial<Record<BusId, number>>;
  group: Record<string, number>;
  creatureVocal: number;
}

export const DEFAULT_CAPS: VoiceCaps = {
  global: VOICES.globalCap,
  bus: VOICES.busCaps,
  group: VOICES.groupCaps,
  creatureVocal: VOICES.creatureVocalCap,
};

/** Priority after the distance penalty, or null when the sound is too far to start. */
export function effectivePriority(
  priority: number,
  distance: number | null | undefined,
): number | null {
  if (distance === null || distance === undefined) return priority;
  if (distance > SPATIAL.cullTiles) return null;
  return distance > VOICES.farTiles ? priority - VOICES.farPenalty : priority;
}

/** Called when a bus goes from silent to playing (`true`) or back (`false`). */
export type BusActivityListener = (bus: BusId, active: boolean) => void;

// The admission pools, checked in this order (numbers, not closures: start() runs per play).
const POOL_SOUND = 0;
const POOL_CREATURE = 1;
const POOL_GROUP = 2;
const POOL_BUS = 3;
const POOL_GLOBAL = 4;
type Pool = 0 | 1 | 2 | 3 | 4;

export class VoiceManager {
  private readonly active: Voice[] = [];
  private readonly lastStart = new Map<string, number>();
  private readonly busCounts = new Map<BusId, number>();
  private readonly busListeners = new Set<BusActivityListener>();
  /** Scratch for one admission (reused, so start() allocates only the voice it registers). */
  private readonly steals: Voice[] = [];
  private serial = 0;
  /** The last drop's reason (tests and the debug overlay). */
  lastDrop: DropReason | null = null;

  constructor(
    private readonly now: () => number,
    private readonly caps: VoiceCaps = DEFAULT_CAPS,
  ) {}

  /** Live voices. */
  get count(): number {
    return this.active.length;
  }

  voices(): readonly Voice[] {
    return this.active;
  }

  /** Live voices on one bus. */
  busCount(bus: BusId): number {
    return this.busCounts.get(bus) ?? 0;
  }

  /**
   * Hears a bus start or stop sounding (the engine's voice-bus sidechain duck uses it). A
   * listener must not start or stop voices itself. Returns an unsubscribe.
   */
  onBusActive(fn: BusActivityListener): () => void {
    this.busListeners.add(fn);
    return () => this.busListeners.delete(fn);
  }

  /**
   * Admits a sound. `start` builds and starts it (null when it could not); the voices it steals
   * are faded out once it has started (a failed start steals nothing). Returns the registered
   * voice, or null when the sound was dropped.
   */
  start(req: VoiceRequest, start: () => VoiceHandle | null): Voice | null {
    this.lastDrop = null;
    const priority = effectivePriority(req.priority, req.distance);
    if (priority === null) return this.drop('cull');
    const now = this.now();
    const gapKey = req.source ? `${req.id}|${req.source}` : req.id;
    const last = this.lastStart.get(gapKey);
    if (last !== undefined && now - last < VOICES.minGapMs) return this.drop('gap');

    const steals = this.steals;
    steals.length = 0;
    const groupCap = req.bus === 'sfx' && req.group ? this.caps.group[req.group] : undefined;
    const busCap = this.caps.bus[req.bus];
    const admitted =
      this.admit(POOL_SOUND, req, req.maxInstances, priority) &&
      (!req.creatureVocal || this.admit(POOL_CREATURE, req, this.caps.creatureVocal, priority)) &&
      (groupCap === undefined || this.admit(POOL_GROUP, req, groupCap, priority)) &&
      (busCap === undefined || this.admit(POOL_BUS, req, busCap, priority)) &&
      this.admit(POOL_GLOBAL, req, this.caps.global, priority);
    if (!admitted) {
      steals.length = 0;
      return this.drop('full');
    }

    let handle: VoiceHandle | null;
    try {
      handle = start();
    } catch {
      handle = null;
    }
    if (!handle) {
      steals.length = 0;
      return this.drop('full');
    }
    for (let i = 0; i < steals.length; i++) this.stopVoice(steals[i], VOICES.stealFadeSec);
    steals.length = 0;
    this.lastStart.set(gapKey, now);
    if (this.lastStart.size > 512) this.pruneGaps(now);
    const voice: Voice = {
      serial: ++this.serial,
      id: req.id,
      bus: req.bus,
      group: req.group,
      priority,
      startedAt: now,
      creatureVocal: req.creatureVocal === true,
      handle,
    };
    this.active.push(voice);
    this.countBus(voice.bus, 1);
    return voice;
  }

  /** The source ended by itself: forget it. */
  ended(voice: Voice): void {
    const i = this.active.indexOf(voice);
    if (i < 0) return;
    this.active.splice(i, 1);
    this.countBus(voice.bus, -1);
  }

  /** Stops and forgets one voice. */
  stopVoice(voice: Voice, fadeSec: number): void {
    this.ended(voice);
    try {
      voice.handle.stop(fadeSec);
    } catch {
      // Already stopped.
    }
  }

  /** Stops everything (zone teardown, tests). */
  stopAll(fadeSec = VOICES.stealFadeSec): void {
    for (const v of [...this.active]) this.stopVoice(v, fadeSec);
  }

  /**
   * One pool's check. Under its cap: admitted. Full: the member with the lowest priority, the
   * oldest of those (`active` is in start order), at ≤ the new priority and not already marked,
   * is marked to steal; none: dropped. Nothing is stopped here (start() does, once accepted).
   */
  private admit(pool: Pool, req: VoiceRequest, cap: number, priority: number): boolean {
    let count = 0;
    let victim: Voice | null = null;
    for (let i = 0; i < this.active.length; i++) {
      const v = this.active[i];
      if (!inPool(pool, v, req) || this.steals.includes(v)) continue;
      count++;
      if (v.priority <= priority && (victim === null || v.priority < victim.priority)) victim = v;
    }
    if (count < cap) return true;
    if (victim === null) return false;
    this.steals.push(victim);
    return true;
  }

  private countBus(bus: BusId, delta: 1 | -1): void {
    const before = this.busCounts.get(bus) ?? 0;
    const after = Math.max(0, before + delta);
    this.busCounts.set(bus, after);
    if ((before === 0) === (after === 0)) return;
    for (const fn of this.busListeners) {
      try {
        fn(bus, after > 0);
      } catch {
        // A listener's failure never reaches the voice pool.
      }
    }
  }

  private drop(reason: DropReason): null {
    this.lastDrop = reason;
    return null;
  }

  private pruneGaps(now: number): void {
    for (const [k, t] of this.lastStart) if (now - t >= VOICES.minGapMs) this.lastStart.delete(k);
  }
}

function inPool(pool: Pool, v: Voice, req: VoiceRequest): boolean {
  switch (pool) {
    case POOL_SOUND:
      return v.id === req.id;
    case POOL_CREATURE:
      return v.creatureVocal;
    case POOL_GROUP:
      return v.bus === 'sfx' && v.group === req.group;
    case POOL_BUS:
      return v.bus === req.bus;
    default:
      return true;
  }
}

interface Bag {
  /** Shuffled variants; the next one is `order[left - 1]`. Refilled in place. */
  readonly order: number[];
  left: number;
  n: number;
  last: number;
}

/**
 * Round-robin without repeats: a shuffled bag of variant numbers per id. A new bag never starts
 * with the variant the last bag ended on, so the same variant never plays twice in a row.
 */
export class ShuffleBag {
  private readonly bags = new Map<string, Bag>();

  constructor(private readonly rand: () => number = Math.random) {}

  /** The next variant index, 0..n-1. */
  next(id: string, n: number): number {
    if (n <= 1) return 0;
    let bag = this.bags.get(id);
    if (!bag) {
      bag = { order: [], left: 0, n, last: -1 };
      this.bags.set(id, bag);
    }
    if (bag.left === 0 || bag.n !== n) this.refill(bag, n);
    const v = bag.order[--bag.left];
    bag.last = v;
    return v;
  }

  private refill(bag: Bag, n: number): void {
    const order = bag.order;
    order.length = n;
    for (let i = 0; i < n; i++) order[i] = i;
    for (let i = n - 1; i > 0; i--) {
      const j = Math.floor(this.rand() * (i + 1));
      const tmp = order[i];
      order[i] = order[j];
      order[j] = tmp;
    }
    // The bag plays from the end: its last element plays first, and must not repeat `last`.
    if (order[n - 1] === bag.last) {
      const j = Math.floor(this.rand() * (n - 1));
      order[n - 1] = order[j];
      order[j] = bag.last;
    }
    bag.n = n;
    bag.left = n;
  }
}

/** One play's variation. */
export interface Jitter {
  rate: number;
  gainDb: number;
}

/**
 * Per-play pitch and gain jitter: rate = 1 ± pitchJitter, gain = gainDb ± gainJitterDb, both
 * uniform. Pass `out` to reuse an object instead of allocating one per play.
 */
export function jitter(
  rand: () => number,
  pitchJitter: number,
  gainDb: number,
  gainJitterDb: number = VARIATION.gainJitterDb,
  out: Jitter = { rate: 1, gainDb: 0 },
): Jitter {
  out.rate = 1 + (rand() * 2 - 1) * pitchJitter;
  out.gainDb = gainDb + (rand() * 2 - 1) * gainJitterDb;
  return out;
}
