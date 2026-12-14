/**
 * The ambience manager (docs/audio/SOUND_ARCHITECTURE.md §2.12): one bed per zone region with
 * crossfades, positional world emitters (nearest 8), idle creature vocals and the Trenches'
 * distant shells. It also reports whether the listener is `indoor`; the director turns that into
 * the music low-pass and −3 dB (§0.1 item 5), so the low-pass has one owner next to low health.
 *
 * Side effects go through `AmbienceDeps` (the WP1 player's `loop`/`play`), so tests use fakes.
 * Ambience ducks (combat, boss, low health) come from the director, not from here.
 *
 * `update` runs every frame and does not allocate once warm: the emitter scan reuses its source
 * and pick arrays, and the bed, region and idle-vocal bookkeeping reuse their fields.
 */
import type { Content } from '../sim/content';
import type { GameState } from '../sim/state';
import { AMBIENCE, SPATIAL } from './config';
import {
  emitterSources,
  pickEmitters,
  terrainTiles,
  type EmitterCapOf,
  type EmitterSource,
} from './emitters';
import { bedTrigger, regionAt, type Region } from './regions';
import type { TriggerCall, Where } from './types';

// Tunables live in AMBIENCE (config.ts); the names are kept for the tests.
export const EMITTER_SCAN_MS = AMBIENCE.emitterScanMs;
export const EMITTER_FADE_OUT_SEC = AMBIENCE.emitterFadeOutSec;
export const EMITTER_FADE_IN_SEC = AMBIENCE.emitterFadeInSec;
export const IDLE_VOCAL_HOLD_MS = AMBIENCE.idleVocalHoldMs;
export const SHELL_GAIN_DB = AMBIENCE.shellGainDb;
/** The zone the distant shells belong to. */
export const SHELL_ZONE = 'zone_trenches';
/** Shells land on this terrain (sfx_emit_crater_thump: "from a random crater tile"). */
export const SHELL_TERRAIN = 'crater';
/** Shells land at least this far away (tiles), and inside SPATIAL.cullTiles. // TODO(config) */
export const SHELL_MIN_TILES = 15;
/** A bed or emitter loop that died (stolen, load timeout) is started again after this. // TODO(config) */
export const LOOP_RETRY_MS = 10_000;
/** Emitter loops start at a random offset up to this (s; wrapped to the buffer), so two racks never phase. // TODO(config) */
export const EMITTER_OFFSET_SPAN_SEC = 60;

/** A running loop (WP1 `player.loop`). */
export interface LoopHandle {
  setGain(db: number, rampSec: number): void;
  setPosition?(x: number, z: number): void;
  stop(fadeSec: number): void;
  /** Stopped by someone else (a steal, a load failure): the manager starts it again. */
  readonly done?: boolean;
}

export interface AmbienceLoopOptions {
  where?: Where;
  gainDb?: number;
  fadeInSec: number;
  /** Seconds into the loop to start at (emitters: random, so copies of a loop never phase). */
  offsetSec?: number;
}

export interface AmbienceDeps {
  /** Starts a loop; null when it cannot play (missing file, no context). */
  loop(trigger: string, opts: AmbienceLoopOptions): LoopHandle | null;
  /** A one-shot. */
  play(call: TriggerCall): boolean;
  /** Enemy def id → creature vocal family (WP3 `creatures.ts`), or null for none. */
  familyOf(defId: string): string | null;
  /**
   * The sound a loop trigger plays and its `maxInstances`, so no more placements of one sound
   * start than may play (else the voice manager steals the nearest for the farthest).
   */
  capOf?: EmitterCapOf;
  /** [0, 1); injectable for tests. */
  rand?: () => number;
}

export interface AmbienceFrame {
  state: GameState;
  content: Content;
  /** The listener (the player) in tile units, a tile's centre at tile + 0.5. */
  listener: { x: number; z: number };
  nowMs: number;
  /** A boss fight is on: decoration one-shots (distant shells) hold off. */
  bossFight?: boolean;
}

interface Bed {
  bed: string;
  gainDb: number;
  handle: LoopHandle | null;
  startedMs: number;
}

/** An emitter that is sounding. Fields are copied: the scan's source objects are reused. */
interface ActiveEmitter {
  trigger: string;
  x: number;
  z: number;
  handle: LoopHandle | null;
  startedMs: number;
}

export class AmbienceManager {
  private zoneId: string | null = null;
  private current: Region | null = null;
  private bed: Bed | null = null;
  private readonly emitters = new Map<string, ActiveEmitter>();
  private lastScanMs = -Infinity;
  /** Reused by the emitter scan. */
  private readonly sources: EmitterSource[] = [];
  private readonly picks: EmitterSource[] = [];
  /** Loop triggers that returned no handle (no files): they never take an emitter slot. */
  private readonly silent = new Set<string>();
  /** Enemy instance id → when its next idle vocal is due (ms). */
  private readonly vocalAt = new Map<string, number>();
  private readonly seen = new Set<string>();
  /** End times (ms) of idle vocals still counted against the cap. */
  private readonly vocalsUntil: number[] = [];
  private nextShellMs: number | null = null;
  private readonly rand: () => number;

  constructor(private readonly deps: AmbienceDeps) {
    this.rand = deps.rand ?? Math.random;
  }

  /** The listener's region, if any. */
  get region(): Region | null {
    return this.current;
  }

  /** The listener is in an indoor region (feeds `DirectorInput.indoor`). */
  get indoor(): boolean {
    return this.current?.indoor === true;
  }

  /** The keys of the emitters sounding now (debug and tests). */
  get activeEmitters(): string[] {
    return [...this.emitters.keys()];
  }

  /** Idle vocal timers (debug and tests). */
  get idleTimers(): ReadonlyMap<string, number> {
    return this.vocalAt;
  }

  update(f: AmbienceFrame): void {
    const zoneId = f.state.zone.id;
    const zoneChanged = zoneId !== this.zoneId;
    if (zoneChanged) {
      this.stopEmitters();
      this.vocalAt.clear();
      this.vocalsUntil.length = 0;
      this.lastScanMs = -Infinity;
      this.nextShellMs = null;
      this.zoneId = zoneId;
      this.current = null;
    }
    this.updateBed(zoneId, f.listener, zoneChanged, f.nowMs);
    if (f.nowMs - this.lastScanMs >= EMITTER_SCAN_MS) {
      this.lastScanMs = f.nowMs;
      this.updateEmitters(f);
    }
    this.updateIdleVocals(f);
    this.updateShells(f);
  }

  /** Stops everything (screen change to the menu). */
  stop(fadeSec = AMBIENCE.zoneCrossfadeSec): void {
    this.bed?.handle?.stop(fadeSec);
    this.bed = null;
    this.stopEmitters(fadeSec);
    this.zoneId = null;
    this.current = null;
    this.vocalAt.clear();
    this.vocalsUntil.length = 0;
    this.nextShellMs = null;
  }

  private updateBed(
    zoneId: string,
    l: { x: number; z: number },
    zoneChanged: boolean,
    now: number,
  ): void {
    const region = regionAt(zoneId, l.x, l.z, this.current);
    this.current = region;
    const fade = zoneChanged ? AMBIENCE.zoneCrossfadeSec : AMBIENCE.regionCrossfadeSec;
    const bed = this.bed;
    if (bed && region && bed.bed === region.bed) {
      const gainDb = region.gainDb ?? 0;
      if (bed.handle?.done && now - bed.startedMs >= LOOP_RETRY_MS) {
        // Stolen or timed out while loading: start it again (quietly fading in).
        bed.handle = this.deps.loop(bedTrigger(bed.bed), { gainDb, fadeInSec: fade });
        bed.gainDb = gainDb;
        bed.startedMs = now;
        return;
      }
      if (bed.gainDb !== gainDb) {
        bed.handle?.setGain(gainDb, fade);
        bed.gainDb = gainDb;
      }
      return;
    }
    bed?.handle?.stop(fade);
    this.bed = null;
    if (!region) return;
    const gainDb = region.gainDb ?? 0;
    const handle = this.deps.loop(bedTrigger(region.bed), { gainDb, fadeInSec: fade });
    this.bed = { bed: region.bed, gainDb, handle, startedMs: now };
  }

  private updateEmitters(f: AmbienceFrame): void {
    const now = f.nowMs;
    const sources = emitterSources(f.state, f.content, this.sources);
    const keep = pickEmitters(sources, f.listener.x, f.listener.z, this.emitters, undefined, {
      out: this.picks,
      capOf: this.deps.capOf,
      skip: this.silent,
    });
    // Stop what is no longer picked, changed loop (depleted swap), or died and is due a retry.
    for (const [key, a] of this.emitters) {
      let s: EmitterSource | null = null;
      for (let i = 0; i < keep.length; i++)
        if (keep[i].key === key) {
          s = keep[i];
          break;
        }
      const dead = a.handle?.done === true && now - a.startedMs >= LOOP_RETRY_MS;
      if (s && s.trigger === a.trigger && !dead) {
        if (s.x !== a.x || s.z !== a.z) {
          // The source moved: the loop follows it.
          a.x = s.x;
          a.z = s.z;
          a.handle?.setPosition?.(s.x, s.z);
        }
        continue;
      }
      a.handle?.stop(EMITTER_FADE_OUT_SEC);
      this.emitters.delete(key);
    }
    for (let i = 0; i < keep.length; i++) {
      const s = keep[i];
      if (this.emitters.has(s.key)) continue;
      const handle = this.deps.loop(s.trigger, {
        where: { x: s.x, z: s.z },
        fadeInSec: EMITTER_FADE_IN_SEC,
        offsetSec: this.rand() * EMITTER_OFFSET_SPAN_SEC,
      });
      if (!handle) {
        // No files (a planned sound): it never takes a slot from one that can play.
        this.silent.add(s.trigger);
        continue;
      }
      this.emitters.set(s.key, { trigger: s.trigger, x: s.x, z: s.z, handle, startedMs: now });
    }
  }

  private stopEmitters(fadeSec: number = EMITTER_FADE_OUT_SEC): void {
    for (const a of this.emitters.values()) a.handle?.stop(fadeSec);
    this.emitters.clear();
  }

  private idleDelayMs(): number {
    const { idleVocalMinMs: lo, idleVocalMaxMs: hi } = AMBIENCE;
    return lo + this.rand() * (hi - lo);
  }

  private updateIdleVocals(f: AmbienceFrame): void {
    const now = f.nowMs;
    // Drop finished vocals in place.
    const until = this.vocalsUntil;
    let n = 0;
    for (let i = 0; i < until.length; i++) if (until[i] > now) until[n++] = until[i];
    until.length = n;
    const seen = this.seen;
    seen.clear();
    for (const e of f.state.zone.enemies) {
      if (e.respawnAt !== null || e.hp <= 0 || e.target !== null) continue;
      const d = Math.hypot(e.x + 0.5 - f.listener.x, e.y + 0.5 - f.listener.z);
      if (d > AMBIENCE.idleVocalTiles) continue;
      const family = this.deps.familyOf(e.defId);
      if (!family) continue;
      seen.add(e.id);
      const due = this.vocalAt.get(e.id);
      if (due === undefined) {
        this.vocalAt.set(e.id, now + this.idleDelayMs());
        continue;
      }
      if (now < due) continue;
      this.vocalAt.set(e.id, now + this.idleDelayMs());
      if (until.length >= AMBIENCE.maxIdleVocals) continue;
      if (this.deps.play({ trigger: `creature.idle.${family}`, where: { entityId: e.id } }))
        until.push(now + IDLE_VOCAL_HOLD_MS);
    }
    for (const id of this.vocalAt.keys()) if (!seen.has(id)) this.vocalAt.delete(id);
  }

  private updateShells(f: AmbienceFrame): void {
    if (f.state.zone.id !== SHELL_ZONE) return;
    const now = f.nowMs;
    const { shellMinMs: lo, shellMaxMs: hi } = AMBIENCE;
    if (this.nextShellMs === null) {
      this.nextShellMs = now + lo + this.rand() * (hi - lo);
      return;
    }
    if (now < this.nextShellMs) return;
    this.nextShellMs = now + lo + this.rand() * (hi - lo);
    // Silent during boss fights (the boss owns the low end).
    if (f.bossFight) return;
    this.deps.play({
      trigger: 'amb.oneshot.shell_distant',
      gainDb: SHELL_GAIN_DB,
      where: this.shellWhere(f),
    });
  }

  /**
   * Where a distant shell lands: a random crater tile SHELL_MIN_TILES or more away but inside
   * the voice cull radius; with none in that band, a random bearing at a distance inside it.
   */
  private shellWhere(f: AmbienceFrame): Where {
    const { x: lx, z: lz } = f.listener;
    const far = SPATIAL.cullTiles - 1;
    const craters = terrainTiles(f.content, SHELL_ZONE, SHELL_TERRAIN);
    let count = 0;
    for (const c of craters) {
      const d = Math.hypot(c.x - lx, c.z - lz);
      if (d >= SHELL_MIN_TILES && d <= far) count++;
    }
    if (count > 0) {
      let k = Math.min(count - 1, Math.floor(this.rand() * count));
      for (const c of craters) {
        const d = Math.hypot(c.x - lx, c.z - lz);
        if (d < SHELL_MIN_TILES || d > far) continue;
        if (k-- === 0) return { x: c.x, z: c.z };
      }
    }
    const angle = this.rand() * Math.PI * 2;
    const dist = SHELL_MIN_TILES + this.rand() * Math.max(0, far - SHELL_MIN_TILES);
    return { x: lx + Math.cos(angle) * dist, z: lz + Math.sin(angle) * dist };
  }
}
