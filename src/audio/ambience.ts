/**
 * The ambience manager (docs/audio/SOUND_ARCHITECTURE.md §2.12): one bed per zone region with
 * crossfades, positional world emitters (nearest 8), idle creature vocals and the Trenches'
 * distant shells. It also reports whether the listener is `indoor`; the director turns that into
 * the music low-pass and −3 dB (§0.1 item 5), so the low-pass has one owner next to low health.
 *
 * Side effects go through `AmbienceDeps` (the WP1 player's `loop`/`play`), so tests use fakes.
 * Ambience ducks (combat, boss, low health) come from the director, not from here.
 */
import type { Content } from '../sim/content';
import type { GameState } from '../sim/state';
import { AMBIENCE } from './config';
import { emitterSources, pickEmitters, type EmitterSource } from './emitters';
import { bedTrigger, regionAt, type Region } from './regions';
import type { TriggerCall, Where } from './types';

// TODO(config): move to AMBIENCE in config.ts (WP6).
/** Emitters are re-picked at most this often (ms). */
export const EMITTER_SCAN_MS = 250;
/** A stopped emitter fades out over this (s); a started one fades in over the other. */
export const EMITTER_FADE_OUT_SEC = 1;
export const EMITTER_FADE_IN_SEC = 0.8;
/** An idle vocal counts against the cap of `AMBIENCE.maxIdleVocals` for this long (ms). */
export const IDLE_VOCAL_HOLD_MS = 2000;
/** Distant shells play this much below the bed (dB). */
export const SHELL_GAIN_DB = -6;
/** The zone the distant shells belong to. */
export const SHELL_ZONE = 'zone_trenches';

/** A running loop (WP1 `player.loop`). */
export interface LoopHandle {
  setGain(db: number, rampSec: number): void;
  setPosition?(x: number, z: number): void;
  stop(fadeSec: number): void;
}

export interface AmbienceDeps {
  /** Starts a loop; null when it cannot play (missing file, no context). */
  loop(
    trigger: string,
    opts: { where?: Where; gainDb?: number; fadeInSec: number },
  ): LoopHandle | null;
  /** A one-shot. */
  play(call: TriggerCall): boolean;
  /** Enemy def id → creature vocal family (WP3 `creatures.ts`), or null for none. */
  familyOf(defId: string): string | null;
  /** [0, 1); injectable for tests. */
  rand?: () => number;
}

export interface AmbienceFrame {
  state: GameState;
  content: Content;
  /** The listener (the player) in tile units, a tile's centre at tile + 0.5. */
  listener: { x: number; z: number };
  nowMs: number;
}

interface Bed {
  bed: string;
  gainDb: number;
  handle: LoopHandle | null;
}

interface ActiveEmitter {
  source: EmitterSource;
  handle: LoopHandle | null;
}

export class AmbienceManager {
  private zoneId: string | null = null;
  private current: Region | null = null;
  private bed: Bed | null = null;
  private readonly emitters = new Map<string, ActiveEmitter>();
  private lastScanMs = -Infinity;
  /** Enemy instance id → when its next idle vocal is due (ms). */
  private readonly vocalAt = new Map<string, number>();
  /** End times (ms) of idle vocals still counted against the cap. */
  private vocalsUntil: number[] = [];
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
      this.vocalsUntil = [];
      this.lastScanMs = -Infinity;
      this.nextShellMs = null;
      this.zoneId = zoneId;
      this.current = null;
    }
    this.updateBed(zoneId, f.listener, zoneChanged);
    if (f.nowMs - this.lastScanMs >= EMITTER_SCAN_MS) {
      this.lastScanMs = f.nowMs;
      this.updateEmitters(f);
    }
    this.updateIdleVocals(f);
    this.updateShells(zoneId, f.nowMs);
  }

  /** Stops everything (screen change to the menu). */
  stop(fadeSec = AMBIENCE.zoneCrossfadeSec): void {
    this.bed?.handle?.stop(fadeSec);
    this.bed = null;
    this.stopEmitters(fadeSec);
    this.zoneId = null;
    this.current = null;
    this.vocalAt.clear();
    this.vocalsUntil = [];
    this.nextShellMs = null;
  }

  private updateBed(zoneId: string, l: { x: number; z: number }, zoneChanged: boolean): void {
    const region = regionAt(zoneId, l.x, l.z, this.current);
    this.current = region;
    const want = region ? { bed: region.bed, gainDb: region.gainDb ?? 0 } : null;
    const fade = zoneChanged ? AMBIENCE.zoneCrossfadeSec : AMBIENCE.regionCrossfadeSec;
    if (this.bed && want && this.bed.bed === want.bed) {
      if (this.bed.gainDb !== want.gainDb) {
        this.bed.handle?.setGain(want.gainDb, fade);
        this.bed.gainDb = want.gainDb;
      }
      return;
    }
    this.bed?.handle?.stop(fade);
    this.bed = null;
    if (!want) return;
    const handle = this.deps.loop(bedTrigger(want.bed), { gainDb: want.gainDb, fadeInSec: fade });
    this.bed = { ...want, handle };
  }

  private updateEmitters(f: AmbienceFrame): void {
    const sources = emitterSources(f.state, f.content);
    const keep = pickEmitters(sources, f.listener.x, f.listener.z, new Set(this.emitters.keys()));
    const wanted = new Map(keep.map((s) => [s.key, s]));
    for (const [key, a] of this.emitters) {
      const s = wanted.get(key);
      if (s && s.trigger === a.source.trigger) continue;
      a.handle?.stop(EMITTER_FADE_OUT_SEC);
      this.emitters.delete(key);
    }
    for (const s of keep) {
      if (this.emitters.has(s.key)) continue;
      const handle = this.deps.loop(s.trigger, {
        where: { x: s.x, z: s.z },
        fadeInSec: EMITTER_FADE_IN_SEC,
      });
      this.emitters.set(s.key, { source: s, handle });
    }
  }

  private stopEmitters(fadeSec = EMITTER_FADE_OUT_SEC): void {
    for (const a of this.emitters.values()) a.handle?.stop(fadeSec);
    this.emitters.clear();
  }

  private idleDelayMs(): number {
    const { idleVocalMinMs: lo, idleVocalMaxMs: hi } = AMBIENCE;
    return lo + this.rand() * (hi - lo);
  }

  private updateIdleVocals(f: AmbienceFrame): void {
    const now = f.nowMs;
    this.vocalsUntil = this.vocalsUntil.filter((t) => t > now);
    const seen = new Set<string>();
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
      if (this.vocalsUntil.length >= AMBIENCE.maxIdleVocals) continue;
      if (this.deps.play({ trigger: `creature.idle.${family}`, where: { entityId: e.id } }))
        this.vocalsUntil.push(now + IDLE_VOCAL_HOLD_MS);
    }
    for (const id of this.vocalAt.keys()) if (!seen.has(id)) this.vocalAt.delete(id);
  }

  private updateShells(zoneId: string, now: number): void {
    if (zoneId !== SHELL_ZONE) return;
    const { shellMinMs: lo, shellMaxMs: hi } = AMBIENCE;
    if (this.nextShellMs === null) {
      this.nextShellMs = now + lo + this.rand() * (hi - lo);
      return;
    }
    if (now < this.nextShellMs) return;
    this.nextShellMs = now + lo + this.rand() * (hi - lo);
    this.deps.play({ trigger: 'amb.oneshot.shell_distant', gainDb: SHELL_GAIN_DB });
  }
}
