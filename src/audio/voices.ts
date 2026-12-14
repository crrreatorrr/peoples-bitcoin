/**
 * The voice manager and per-play variation (docs/audio/SOUND_ARCHITECTURE.md §2.5, §4.2, §4.3).
 *
 * Admission order: distance cull, same-id gap, per-sound `maxInstances`, group cap, bus cap,
 * global cap. When a pool is full the oldest voice in it whose priority is ≤ the new one is
 * stolen (faded out over VOICES.stealFadeSec); with none, the new sound is dropped. A drop
 * returns null and is not an error. Pure bookkeeping: no Web Audio here.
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

export class VoiceManager {
  private readonly active: Voice[] = [];
  private readonly lastStart = new Map<string, number>();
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

  /**
   * Admits a sound. `start` builds and starts it (null when it could not); stolen voices are
   * stopped first. Returns the registered voice, or null when the sound was dropped.
   */
  start(req: VoiceRequest, start: () => VoiceHandle | null): Voice | null {
    this.lastDrop = null;
    const priority = effectivePriority(req.priority, req.distance);
    if (priority === null) return this.drop('cull');
    const now = this.now();
    const gapKey = `${req.id}|${req.source ?? ''}`;
    const last = this.lastStart.get(gapKey);
    if (last !== undefined && now - last < VOICES.sameIdGapMs) return this.drop('gap');

    const steals: Voice[] = [];
    const pools: { cap: number; member: (v: Voice) => boolean }[] = [
      { cap: req.maxInstances, member: (v) => v.id === req.id },
    ];
    const groupCap = req.bus === 'sfx' && req.group ? this.caps.group[req.group] : undefined;
    if (req.creatureVocal) {
      pools.push({ cap: this.caps.creatureVocal, member: (v) => v.creatureVocal });
    }
    if (groupCap !== undefined) {
      pools.push({ cap: groupCap, member: (v) => v.bus === 'sfx' && v.group === req.group });
    }
    const busCap = this.caps.bus[req.bus];
    if (busCap !== undefined) pools.push({ cap: busCap, member: (v) => v.bus === req.bus });
    pools.push({ cap: this.caps.global, member: () => true });

    for (const pool of pools) {
      const members = this.active.filter((v) => pool.member(v) && !steals.includes(v));
      if (members.length < pool.cap) continue;
      // `active` is in start order, so the first eligible one is the oldest.
      const victim = members.find((v) => v.priority <= priority);
      if (!victim) return this.drop('full');
      steals.push(victim);
    }

    for (const v of steals) this.stopVoice(v, VOICES.stealFadeSec);
    let handle: VoiceHandle | null;
    try {
      handle = start();
    } catch {
      handle = null;
    }
    if (!handle) return this.drop('full');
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
    return voice;
  }

  /** The source ended by itself: forget it. */
  ended(voice: Voice): void {
    const i = this.active.indexOf(voice);
    if (i >= 0) this.active.splice(i, 1);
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

  private drop(reason: DropReason): null {
    this.lastDrop = reason;
    return null;
  }

  private pruneGaps(now: number): void {
    for (const [k, t] of this.lastStart)
      if (now - t >= VOICES.sameIdGapMs) this.lastStart.delete(k);
  }
}

/**
 * Round-robin without repeats: a shuffled bag of variant numbers per id. A new bag never starts
 * with the variant the last bag ended on, so the same variant never plays twice in a row.
 */
export class ShuffleBag {
  private readonly bags = new Map<string, { order: number[]; last: number }>();

  constructor(private readonly rand: () => number = Math.random) {}

  /** The next variant index, 0..n-1. */
  next(id: string, n: number): number {
    if (n <= 1) return 0;
    let bag = this.bags.get(id);
    if (!bag || bag.order.length === 0 || bag.order.some((v) => v >= n)) {
      const last = bag?.last ?? -1;
      const order = Array.from({ length: n }, (_, i) => i);
      for (let i = n - 1; i > 0; i--) {
        const j = Math.floor(this.rand() * (i + 1));
        [order[i], order[j]] = [order[j], order[i]];
      }
      // `order` is popped from the end: its last element plays first.
      if (order[n - 1] === last) {
        const j = Math.floor(this.rand() * (n - 1));
        [order[n - 1], order[j]] = [order[j], order[n - 1]];
      }
      bag = { order, last };
      this.bags.set(id, bag);
    }
    const v = bag.order.pop()!;
    bag.last = v;
    return v;
  }
}

/** Per-play pitch and gain jitter: rate = 1 ± pitchJitter, gain = gainDb ± gainJitterDb. */
export function jitter(
  rand: () => number,
  pitchJitter: number,
  gainDb: number,
  gainJitterDb: number = VARIATION.gainJitterDb,
): { rate: number; gainDb: number } {
  const r = 1 + (rand() * 2 - 1) * pitchJitter;
  const g = gainDb + (rand() * 2 - 1) * gainJitterDb;
  return { rate: r, gainDb: g };
}
