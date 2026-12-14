/**
 * The music director (docs/audio/SOUND_ARCHITECTURE.md §2.11, §3, §0.1): a state machine over
 * `menu`, `explore`, `combat`, `boss_intro`, `boss_p1`, `boss_p2`, `victory` and `defeat`, with
 * `low_health` as a modifier. It never touches Web Audio: it reads an injected clock (AudioContext
 * seconds) and emits commands that `musicSink.ts` applies. It knows when it started every track,
 * so bar and beat boundaries are pure arithmetic on each track's own manifest tempo
 * (`music.{bpm,beatsPerBar,bars,loopSeconds}`; there is no house tempo).
 */
import { triggerChain } from './catalog';
import { LOADER, MIX, MUSIC, TIMING } from './config';
import type {
  BossBeat,
  DirectorInput,
  EngagedBoss,
  ManifestEntry,
  MusicCommand,
  MusicState,
  ScopeId,
  SoundManifest,
} from './types';

// ── Tunables (MUSIC in config.ts; the names are kept for the tests) ─────────────────────
export const STINGER_HIT_DEFAULT_SEC = MUSIC.stingerHitDefaultSec;
export const STINGER_LENGTH_SEC: Readonly<Record<string, number>> = MUSIC.stingerLengthSec;
export const STINGER_LENGTH_DEFAULT_SEC = MUSIC.stingerLengthDefaultSec;
/**
 * `sfx_boss_riser` (shared pack, 4.0 s, ends on a hard stop) until the loader reports its
 * decoded length; it is scheduled to END on the p2 bar. TODO(config): MUSIC.riserSec = 4.
 */
export const RISER_SEC = 4;
export const INTENSITY_LIFT = MUSIC.intensityLift;
export const INDOOR_RAMP_SEC = MUSIC.indoorRampSec;
export const FINAL_BLOW_ATTACK_SEC = MUSIC.finalBlowAttackSec;
export const HEARTBEAT_FADE_IN_SEC = MUSIC.heartbeatFadeInSec;
/** Enemy whose final blow holds longer (MUSIC.captainFinalBlowMs) and who flees. */
export const CAPTAIN_DEF_ID = 'enemy_captain_motion';
/** Start fades for tracks that start on a downbeat (avoids a click). */
const DOWNBEAT_FADE_SEC = 0.02;
/** §3.2: explore → combat once the fight signal has held for one tick (not a one-frame blip). */
const COMBAT_ENTER_SEC = TIMING.tickMs / 1000;
/**
 * The indoor flag must hold this long before the low-pass and −3 dB follow it, so a listener
 * jittering on a region edge does not pump the filter. TODO(config): MUSIC.indoorSettleSec.
 */
export const INDOOR_SETTLE_SEC = 0.25;
/** AUDIO_SPEC §9: a transition whose next bar is further than this goes on the next beat. */
export const BEAT_FALLBACK_SEC = MUSIC.quantizeBeatFallbackSec;
/** AUDIO_SPEC §9 final-blow release (attack MUSIC.finalBlowAttackSec, hold MUSIC.finalBlowMs). */
export const FINAL_BLOW_RELEASE_SEC = MUSIC.finalBlowReleaseSec;

const EPS = 1e-6;

// ── Track table ───────────────────────────────────────────────────────────────────────────

export interface TrackInfo {
  id: string;
  bpm: number;
  beatsPerBar: number;
  bars: number | null;
  loopSeconds: number | null;
  /** False: never layer on another track (crossfade instead). */
  layerSafe: boolean;
  /** Stingers: when the hit lands. */
  hitAtSec: number;
  /** Stingers: total length. */
  lengthSec: number;
  /** Has files (and has not failed): a `planned` p2 is not available. */
  available: boolean;
  /**
   * The buffer is decoded (true), not yet (false), or the table cannot tell (null). A p2 theme
   * that is not decoded at the phase change is not swapped in; p1 is lifted until it is.
   */
  decoded: boolean | null;
}

export interface TrackTable {
  /** Trigger → sound id, hierarchically (`music.combat.zone_academy` → `mus_combat_general`). */
  resolve(trigger: string): string | null;
  track(id: string): TrackInfo | null;
  /** Decoded length (s) of any sound id, or null while unknown (the riser's real length). */
  soundLength?(id: string): number | null;
}

export interface TrackTableOptions {
  /** Default: `status` is `new` or `existing` and the entry has files. */
  available?(entry: ManifestEntry): boolean;
  /**
   * Decoded length of a sound (null while it is not decoded). Stingers use it as their length;
   * loops use it as their loop length when the manifest has none, and never loop past it.
   */
  lengthOf?(id: string): number | null;
}

/**
 * The director's view of the manifest's `mus_*` and `stg_*` entries. `track(id)` returns one
 * object per id, refreshed in place on every call (availability and decoded length change at
 * runtime), so a per-frame check allocates nothing and a playing track sees the real loop length.
 */
export function trackTableFromManifest(
  manifest: SoundManifest,
  opts: TrackTableOptions = {},
): TrackTable {
  const claims = new Map<string, ManifestEntry>();
  const byId = new Map<string, ManifestEntry>();
  for (const e of manifest.sounds) {
    byId.set(e.id, e);
    for (const t of e.triggers) claims.set(t, e);
  }
  const available =
    opts.available ??
    ((e: ManifestEntry) => (e.status === 'new' || e.status === 'existing') && e.files.length > 0);
  const cache = new Map<string, TrackInfo>();
  return {
    soundLength(id) {
      const len = opts.lengthOf ? opts.lengthOf(id) : null;
      return len !== null && len > 0 ? len : null;
    },
    resolve(trigger) {
      for (const t of triggerChain(trigger)) {
        const e = claims.get(t);
        if (e) return e.id;
      }
      return null;
    },
    track(id) {
      const e = byId.get(id);
      const m = e?.music;
      if (!e || !m) return null;
      let info = cache.get(id);
      if (!info) {
        info = {
          id,
          bpm: m.bpm,
          beatsPerBar: m.beatsPerBar,
          bars: m.bars,
          loopSeconds: m.loopSeconds,
          layerSafe: m.layerSafe !== false,
          hitAtSec: m.hitAtSec ?? STINGER_HIT_DEFAULT_SEC,
          lengthSec: STINGER_LENGTH_DEFAULT_SEC,
          available: false,
          decoded: null,
        };
        cache.set(id, info);
      }
      const decodedLen = opts.lengthOf ? opts.lengthOf(id) : null;
      const len = decodedLen !== null && decodedLen > 0 ? decodedLen : null;
      // The loop is the manifest's, cut short by a shorter decoded buffer (the sink loops at the
      // same point); with no manifest length the decoded length, then `bars` (see `loopSec`).
      info.loopSeconds =
        m.loopSeconds && len !== null ? Math.min(m.loopSeconds, len) : (m.loopSeconds ?? len);
      info.lengthSec = len ?? STINGER_LENGTH_SEC[id] ?? STINGER_LENGTH_DEFAULT_SEC;
      info.available = available(e);
      info.decoded = opts.lengthOf ? len !== null : null;
      return info;
    },
  };
}

// ── Commands ──────────────────────────────────────────────────────────────────────────────

/**
 * Everything the director emits: `MusicCommand` (types.ts), which includes the per-track gain
 * and shelf and the loop gain the director needed beyond the P0 contract.
 */
export type DirectorCommand =
  | MusicCommand
  /**
   * Load a track now so it is decoded before it is needed (explore after a victory or a defeat:
   * its buffer may have been evicted while the boss played). TODO(types): move into MusicCommand.
   */
  | { kind: 'prefetch'; trackId: string };

/** One director log entry (AUDIO_SPEC §9 `?audiolog=1`): a transition or a modifier change. */
export interface DirectorLogEntry {
  /** AudioContext seconds. */
  t: number;
  from: MusicState;
  /** Equal to `from` for a modifier line (low health, a p2 theme arriving). */
  to: MusicState;
  reason: string;
}

export interface MusicClock {
  /** Seconds on the AudioContext clock (a fake in tests). */
  now(): number;
}

// ── Bar maths ─────────────────────────────────────────────────────────────────────────────

/** A track the director started: its position is `anchorPos + rate × (t − anchorT)` (unwrapped). */
interface Playing {
  info: TrackInfo;
  anchorT: number;
  anchorPos: number;
  rate: number;
}

/** The track has usable tempo data (else transitions crossfade unquantised, AUDIO_SPEC §9). */
export const hasTempo = (t: TrackInfo): boolean => t.bpm > 0 && t.beatsPerBar > 0;
export const barSec = (t: TrackInfo): number => (t.beatsPerBar * 60) / t.bpm;
export const beatSec = (t: TrackInfo): number => 60 / t.bpm;
export const loopSec = (t: TrackInfo): number =>
  t.loopSeconds ?? (t.bars ? t.bars * barSec(t) : Infinity);

const mod = (a: number, n: number) => (Number.isFinite(n) ? ((a % n) + n) % n : a);

/**
 * The first grid position (bar or beat) at or after `pos`, restarting the grid at each loop. A
 * track that has not started yet (`pos ≤ 0`) has its first downbeat next. A grid point in the
 * loop's last partial step (a 60.007 s loop of 2 s bars) is the loop point itself, where the
 * source really restarts.
 */
function gridAtOrAfter(pos: number, loop: number, step: number): number {
  if (pos <= EPS) return 0;
  const k = Number.isFinite(loop) ? Math.floor(pos / loop + EPS) : 0;
  const base = Number.isFinite(loop) ? k * loop : 0;
  const within = pos - base;
  const g = Math.ceil(within / step - EPS) * step;
  return loop - g < step / 2 - EPS ? base + loop : base + g;
}

const posAt = (p: Playing, t: number) => p.anchorPos + p.rate * (t - p.anchorT);
const offsetAt = (p: Playing, t: number) => mod(posAt(p, t), loopSec(p.info));

/** The first bar (or beat) boundary of `p` at least `lead` seconds after `t`, as a time. */
function nextBoundary(p: Playing, t: number, step: number, lead: number): number {
  const g = gridAtOrAfter(posAt(p, t + lead), loopSec(p.info), step);
  return p.anchorT + (g - p.anchorPos) / p.rate;
}

/** `nextBar(t)` (§3.2): at least `MUSIC.quantizeMinLeadSec` ahead; `t` with no tempo data. */
export function nextBarOf(p: Playing, t: number, lead: number = MUSIC.quantizeMinLeadSec): number {
  if (!hasTempo(p.info)) return t;
  return nextBoundary(p, t, barSec(p.info), lead);
}

export function nextBeatOf(p: Playing, t: number): number {
  if (!hasTempo(p.info)) return t;
  return nextBoundary(p, t, beatSec(p.info), MUSIC.quantizeMinLeadSec);
}

/**
 * Where a transition lands (AUDIO_SPEC §9): the next bar at least the minimum lead ahead, or the
 * next beat when that bar is more than `BEAT_FALLBACK_SEC` away; `t` with no tempo data.
 */
export function transitionAt(p: Playing, t: number): number {
  const bar = nextBarOf(p, t);
  return bar - t > BEAT_FALLBACK_SEC ? nextBeatOf(p, t) : bar;
}

const snapDown = (x: number, step: number) => Math.floor(x / step + EPS) * step;

/** Two tracks can layer bar-synced only with the same tempo and meter (§0.1 item 3). */
export function canLayer(a: TrackInfo, b: TrackInfo): boolean {
  return a.layerSafe && b.layerSafe && a.bpm === b.bpm && a.beatsPerBar === b.beatsPerBar;
}

// ── The director ──────────────────────────────────────────────────────────────────────────

interface Fight {
  boss: EngagedBoss;
  p1: TrackInfo | null;
  p2: TrackInfo | null;
  /** When the engagement started (the scope wait counts from here). */
  since: number;
  /** p2 is missing: p1 carries the intensity lift. */
  lifted: boolean;
  /** When the engaged id went away (grace). */
  droppedAt: number | null;
  /** The boss's hp fell to phase 2 during the intro. */
  phasePending: boolean;
  /** Engaged again within MUSIC.bossReintroMs: no intro. */
  reintro: boolean;
}

const BOSS_STATES: readonly MusicState[] = ['boss_intro', 'boss_p1', 'boss_p2'];
const LOW_HEALTH_STATES: readonly MusicState[] = [
  'explore',
  'combat',
  'boss_intro',
  'boss_p1',
  'boss_p2',
  'victory',
];

export class MusicDirector {
  private _state: MusicState = 'silent';
  private _lowHealth = false;
  private readonly _log: string[] = [];
  private readonly _entries: DirectorLogEntry[] = [];

  private main: Playing | null = null;
  private layer: Playing | null = null;
  /** Explore position saved when a non-layerable combat track took over. */
  private exploreResume: { id: string; offset: number } | null = null;
  private zoneId: string | null = null;
  private lastCombatAt = -Infinity;
  /** When the current unbroken run of the combat signal began (null: no signal). */
  private combatSince: number | null = null;
  /**
   * Anti-flap: after combat ends, explore → combat waits until the outgoing combat music has
   * faded, so a quick re-aggro never stacks a second copy of the combat track on the first.
   */
  private combatQuietUntil = -Infinity;
  private fight: Fight | null = null;
  /** Enemy instance id → last time it was engaged (re-engagement skips the intro). */
  private readonly lastEngaged = new Map<string, number>();
  private introEndsAt: number | null = null;
  private victoryEndsAt: number | null = null;
  private heckleUntil: number | null = null;
  private fleeUntil: number | null = null;
  private bossScope: ScopeId | null = null;
  // Modifier state already sent to the sink.
  private lowpassHz: number = MIX.lowpass.idleHz;
  private indoorDuck = false;
  /** The settled indoor flag, and the raw flag's last change (INDOOR_SETTLE_SEC). */
  private indoor = false;
  private indoorRaw = false;
  private indoorRawSince = -Infinity;
  private duckCombat = false;
  private duckBoss = false;
  private duckLowHealth = false;

  constructor(
    private readonly tracks: TrackTable,
    private readonly clock: MusicClock,
    private readonly sink: (c: DirectorCommand) => void,
  ) {}

  get state(): MusicState {
    return this._state;
  }
  get lowHealth(): boolean {
    return this._lowHealth;
  }
  /** "t=12.00 explore→boss_intro (sludge_mother)", the last `MUSIC.logLines`. */
  get log(): readonly string[] {
    return this._log;
  }
  /** The same lines as `{ t, from, to, reason }` (AUDIO_SPEC §9 `window.__audioLog`), bounded. */
  get entries(): readonly DirectorLogEntry[] {
    return this._entries;
  }
  /** The main track playing (debug). */
  get track(): string | null {
    return this.main?.info.id ?? null;
  }

  // ── Frame update ──────────────────────────────────────────────────────────────────────

  update(input: DirectorInput): void {
    if (!input.unlocked) return;
    const now = this.clock.now();
    if (input.screen === 'menu') {
      if (this._state !== 'menu') this.enterMenu(now);
      // Clears low health, the indoor low-pass and the ambience ducks.
      this.modifiers(now, input);
      return;
    }
    if (this._state === 'silent' || this._state === 'menu') this.enterGame(now, input);

    if (input.dead && this._state !== 'defeat') this.enterDefeat(now);
    if (this._state === 'defeat') {
      if (input.dead) {
        this.modifiers(now, input);
        return;
      }
      this.respawn(now, input);
    }
    if (input.zoneId !== this.zoneId) this.zoneChange(now, input);

    if (this._state === 'victory' && this.victoryEndsAt !== null && now >= this.victoryEndsAt)
      this.endVictory(now);

    const won = input.bossDefeated;
    if (won && this.fight && won.enemyId === this.fight.boss.enemyId) {
      if (BOSS_STATES.includes(this._state)) this.finalBlow(now, won.delayMs);
      else this.endFight();
    }

    if (BOSS_STATES.includes(this._state)) this.updateBoss(now, input);
    else if (this._state === 'explore' || this._state === 'combat') this.updateField(now, input);
    // After the boss logic, so a new engagement compares against the previous frames.
    if (input.boss) this.lastEngaged.set(input.boss.enemyId, now);

    if (this.heckleUntil !== null && now >= this.heckleUntil) this.endHeckle(now, false);
    if (this.fleeUntil !== null && now >= this.fleeUntil) this.endFlee(now);
    this.modifiers(now, input);
  }

  /** Boss beats from `bossBeats.ts` (ducks, loops and the Captain's rate). */
  beat(b: BossBeat): void {
    const now = this.clock.now();
    const d = MIX.ducks;
    switch (b.kind) {
      case 'heckle_shout':
        this.duck('music', d.heckleMusicDb, 'heckle', now, d.heckleHoldSec);
        this.loop('boss.heckle.clock', true, 0.1);
        this.loop('boss.heckle.chant', true, 0.3);
        this.heckleUntil = now + d.heckleHoldSec;
        break;
      case 'heckle_answered':
      case 'heckled':
        this.endHeckle(now, true);
        break;
      case 'sludge_pour':
        this.duck(
          'music',
          d.heavyImpactMusicDb,
          'splat',
          now + (b.landsInMs ?? 0) / 1000,
          d.heavyImpactHoldSec,
        );
        break;
      case 'flee':
        this.startFlee(now);
        break;
      case 'recover':
        this.endFlee(now);
        break;
      default:
        break;
    }
  }

  /** A stinger outside the director's own (level up, quest): quantised to the next beat. */
  stinger(trigger: string): void {
    const id = this.tracks.resolve(trigger);
    if (!id) return;
    const now = this.clock.now();
    this.sink({
      kind: 'stinger',
      id,
      at: this.main ? nextBeatOf(this.fresh(this.main), now) : now,
    });
  }

  // ── Helpers ───────────────────────────────────────────────────────────────────────────

  private note(now: number, to: MusicState, detail?: string): void {
    const from = this._state;
    this._state = to;
    this.record(
      `t=${now.toFixed(2)} ${from}→${to}${detail ? ` (${detail})` : ''}`,
      now,
      from,
      to,
      detail ?? '',
    );
  }

  /** A modifier line (no state change). */
  private pushLog(now: number, reason: string, line = `t=${now.toFixed(2)} ${reason}`): void {
    this.record(line, now, this._state, this._state, reason);
  }

  private record(line: string, t: number, from: MusicState, to: MusicState, reason: string): void {
    this._log.push(line);
    this._entries.push({ t, from, to, reason });
    const over = this._log.length - MUSIC.logLines;
    if (over > 0) {
      this._log.splice(0, over);
      this._entries.splice(0, over);
    }
  }

  /** A quantised transition time on `p`, from its current info (AUDIO_SPEC §9). */
  private transition(p: Playing, now: number): number {
    return transitionAt(this.fresh(p), now);
  }

  private info(trigger: string): TrackInfo | null {
    const id = this.tracks.resolve(trigger);
    return id ? this.tracks.track(id) : null;
  }

  /** Re-reads a playing track's info (its decoded loop length may have arrived since). */
  private fresh(p: Playing): Playing {
    const info = this.tracks.track(p.info.id);
    if (info) p.info = info;
    return p;
  }

  /** The next bar of a playing track, from its current info. */
  private nextBar(p: Playing, now: number, lead?: number): number {
    return nextBarOf(this.fresh(p), now, lead);
  }

  private play(
    info: TrackInfo,
    at: number,
    offsetSec: number,
    fadeInSec: number,
    role: 'main' | 'layer' = 'main',
  ): Playing {
    this.sink({ kind: 'play', trackId: info.id, role, at, offsetSec, fadeInSec });
    return { info, anchorT: at, anchorPos: offsetSec, rate: 1 };
  }

  private stop(p: Playing | null, at: number, fadeOutSec: number): void {
    if (p) this.sink({ kind: 'stop', trackId: p.info.id, at, fadeOutSec });
  }

  private sting(trigger: string, at: number): TrackInfo | null {
    const info = this.info(trigger);
    if (info) this.sink({ kind: 'stinger', id: info.id, at });
    return info;
  }

  private sfx(trigger: string, at: number): void {
    this.sink({ kind: 'sfx', trigger, at });
  }

  private loop(trigger: string, on: boolean, fadeSec: number, gainDb?: number): void {
    this.sink(
      gainDb === undefined
        ? { kind: 'loop', trigger, on, fadeSec }
        : { kind: 'loop', trigger, on, fadeSec, gainDb },
    );
  }

  private duck(
    bus: Extract<MusicCommand, { kind: 'duck' }>['bus'],
    db: number,
    key: string,
    at: number,
    holdSec?: number,
    attackSec: number = MIX.duck.attackSec,
    releaseSec: number = MIX.duck.releaseSec,
  ): void {
    this.sink(
      holdSec === undefined
        ? { kind: 'duck', bus, db, key, at, attackSec, releaseSec }
        : { kind: 'duck', bus, db, key, at, attackSec, holdSec, releaseSec },
    );
  }

  private unduck(
    bus: Extract<MusicCommand, { kind: 'duck' }>['bus'],
    key: string,
    at: number,
    releaseSec: number = MIX.duck.releaseSec,
  ): void {
    this.sink({ kind: 'unduck', bus, key, at, releaseSec });
  }

  private acquireBoss(musicId: string): void {
    const scope: ScopeId = `boss:${musicId}`;
    if (this.bossScope === scope) return;
    this.releaseBoss();
    this.bossScope = scope;
    this.sink({ kind: 'acquire', scope });
  }

  private releaseBoss(): void {
    if (!this.bossScope) return;
    this.sink({ kind: 'release', scope: this.bossScope });
    this.bossScope = null;
  }

  /** Stops every track the director started. */
  private stopAll(at: number, fadeSec: number): void {
    this.stop(this.main, at, fadeSec);
    this.stop(this.layer, at, fadeSec);
    this.main = null;
    this.layer = null;
    this.exploreResume = null;
  }

  /** Ends a fight without music (zone change, defeat, menu, a kill outside the boss states). */
  private endFight(): void {
    const now = this.clock.now();
    if (this.heckleUntil !== null) this.endHeckle(now, true);
    if (this.fleeUntil !== null) this.endFlee(now);
    // Cut short mid-intro: the −18 dB dip must not sit on the music that follows.
    if (this.introEndsAt !== null)
      this.unduck('music', 'boss_intro', now, MIX.ducks.bossIntroRampSec);
    this.fight = null;
    this.introEndsAt = null;
    this.releaseBoss();
  }

  private exploreTrack(zoneId: string | null): TrackInfo | null {
    return zoneId ? this.info(`music.explore.${zoneId}`) : null;
  }

  /** Starts the zone's explore loop from bar 1. */
  private startExplore(at: number, fadeInSec: number): void {
    const info = this.exploreTrack(this.zoneId);
    this.main = info ? this.play(info, at, 0, fadeInSec) : null;
    this.layer = null;
    this.exploreResume = null;
  }

  // ── Screens, zones, defeat ────────────────────────────────────────────────────────────

  private enterMenu(now: number): void {
    this.endFight();
    this.stopAll(now, MUSIC.menuFadeOutSec);
    this.victoryEndsAt = null;
    this.zoneId = null;
    const info = this.info('music.menu');
    if (info) this.main = this.play(info, now, 0, MUSIC.menuFadeInSec);
    this.note(now, 'menu');
  }

  private enterGame(now: number, input: DirectorInput): void {
    const from = this._state;
    this.stopAll(now, MUSIC.menuFadeOutSec);
    this.zoneId = input.zoneId;
    this.startExplore(now, from === 'menu' ? MUSIC.crossfadeSec : DOWNBEAT_FADE_SEC);
    this.note(now, 'explore', input.zoneId ?? undefined);
  }

  /**
   * A new zone: its loop from bar 1, crossfaded on the next bar of the track playing now
   * (AUDIO_SPEC §5), or at the next whole second when nothing is playing. The escape sting is the
   * exception: it hits at once and the loop fades in from silence under it.
   */
  private zoneChange(now: number, input: DirectorInput): void {
    const fromBoss = BOSS_STATES.includes(this._state);
    const fade = fromBoss ? MUSIC.bossDropCrossfadeSec : MUSIC.zoneFadeSec;
    const escape = input.firstVisit && input.zoneId === ESCAPE_ZONE;
    const at = escape ? now : this.main ? this.transition(this.main, now) : Math.ceil(now - EPS);
    this.endFight();
    this.victoryEndsAt = null;
    this.stopAll(at, fade);
    this.zoneId = input.zoneId;
    if (escape) {
      this.sting('stg.the_way_out', now);
      this.startExplore(now, MUSIC.escapeFadeInSec);
    } else {
      this.startExplore(at, fade);
      if (input.firstVisit) this.sting('stg.zone_discovered', at);
    }
    this.note(now, 'explore', `zone ${input.zoneId}${escape ? ', the way out' : ''}`);
  }

  private enterDefeat(now: number): void {
    this.endFight();
    this.victoryEndsAt = null;
    this.stopAll(now, MUSIC.defeatFadeOutSec);
    this.sting('stg.defeat', now);
    this.prefetchExplore();
    this.note(now, 'defeat');
  }

  /** Re-requests the zone's explore loop ahead of its return (victory, defeat). */
  private prefetchExplore(): void {
    const info = this.exploreTrack(this.zoneId);
    if (info) this.sink({ kind: 'prefetch', trackId: info.id });
  }

  private respawn(now: number, input: DirectorInput): void {
    this.zoneId = input.zoneId;
    this.startExplore(now, MUSIC.respawnFadeInSec);
    this.lastCombatAt = -Infinity;
    this.combatSince = null;
    this.combatQuietUntil = -Infinity;
    this.note(now, 'explore', 'respawn');
  }

  // ── Explore and combat ────────────────────────────────────────────────────────────────

  private updateField(now: number, input: DirectorInput): void {
    if (input.combat) {
      this.lastCombatAt = now;
      this.combatSince ??= now;
    } else this.combatSince = null;
    if (input.boss && this.tryEngage(now, input)) return;
    if (this.fight) {
      // Waiting for the boss scope, and the boss let go: end it after the grace.
      this.fight.droppedAt ??= now;
      if (now - this.fight.droppedAt >= MUSIC.bossGraceMs / 1000) this.endFight();
    }
    if (
      this._state === 'explore' &&
      this.combatSince !== null &&
      now - this.combatSince >= COMBAT_ENTER_SEC - EPS &&
      now >= this.combatQuietUntil
    )
      this.enterCombat(now);
    else if (
      this._state === 'combat' &&
      !input.combat &&
      !this.fight &&
      now - this.lastCombatAt >= MUSIC.combatExitMs / 1000
    )
      this.exitCombat(now);
  }

  private enterCombat(now: number): void {
    const combat = this.zoneId ? this.info(`music.combat.${this.zoneId}`) : null;
    const explore = this.main;
    if (explore) this.fresh(explore);
    if (combat && explore && hasTempo(explore.info) && canLayer(explore.info, combat)) {
      // On a bar (or, if that is far, a beat) of explore, at explore's position mod the layer's
      // loop: same tempo and meter, so the layer's bars and beats line up with explore's.
      const at = transitionAt(explore, now);
      const bar = barSec(explore.info);
      const offset = snapDown(mod(offsetAt(explore, at), loopSec(combat)), beatSec(combat));
      this.layer = this.play(combat, at, offset, MUSIC.combatLayerFadeInBars * bar, 'layer');
      this.sink({
        kind: 'gain',
        trackId: explore.info.id,
        db: MUSIC.combatExploreDuckDb,
        at,
        rampSec: bar,
      });
      this.note(now, 'combat', `layer ${combat.id}`);
    } else if (combat) {
      const at = explore ? transitionAt(explore, now) : now;
      if (explore) {
        this.exploreResume = { id: explore.info.id, offset: offsetAt(explore, at) };
        this.stop(explore, at, MUSIC.crossfadeSec);
      }
      this.main = this.play(combat, at, 0, MUSIC.crossfadeSec);
      this.note(now, 'combat', `crossfade ${combat.id}`);
    } else {
      this.note(now, 'combat');
    }
  }

  private exitCombat(now: number): void {
    const main = this.main;
    if (this.layer && main) {
      const at = this.transition(main, now);
      const bar = hasTempo(main.info) ? barSec(main.info) : MUSIC.crossfadeSec;
      this.combatQuietUntil = at + bar;
      this.stop(this.layer, at, MUSIC.combatLayerFadeOutBars * bar);
      this.sink({
        kind: 'gain',
        trackId: main.info.id,
        db: 0,
        at,
        rampSec: MUSIC.combatLayerFadeOutBars * bar,
      });
      this.layer = null;
    } else if (this.exploreResume && main) {
      const explore = this.tracks.track(this.exploreResume.id);
      const at = this.transition(main, now);
      this.combatQuietUntil = at + MUSIC.crossfadeSec;
      this.stop(main, at, MUSIC.crossfadeSec);
      this.main = explore
        ? this.play(
            explore,
            at,
            hasTempo(explore) ? snapDown(this.exploreResume.offset, barSec(explore)) : 0,
            MUSIC.crossfadeSec,
          )
        : null;
      this.exploreResume = null;
    } else if (!main) {
      this.startExplore(now, MUSIC.crossfadeSec);
    }
    this.note(now, 'explore', 'combat over');
  }

  // ── Bosses ────────────────────────────────────────────────────────────────────────────

  /** Engagement from explore/combat. Returns true once the fight has taken over the music. */
  private tryEngage(now: number, input: DirectorInput): boolean {
    const boss = input.boss!;
    if (!this.fight || this.fight.boss.enemyId !== boss.enemyId) {
      const last = this.lastEngaged.get(boss.enemyId);
      // Bounded: only engagements recent enough to skip an intro are worth keeping.
      for (const [id, t] of this.lastEngaged)
        if (now - t >= MUSIC.bossReintroMs / 1000) this.lastEngaged.delete(id);
      this.fight = {
        boss,
        p1: this.info(`music.boss_p1.${boss.defId}`),
        p2: this.info(`music.boss_p2.${boss.defId}`),
        since: now,
        lifted: false,
        droppedAt: null,
        phasePending: false,
        reintro: last !== undefined && now - last < MUSIC.bossReintroMs / 1000,
      };
      this.acquireBoss(boss.musicId);
    }
    const fight = this.fight;
    fight.boss = boss;
    fight.droppedAt = null;
    const waited = now - fight.since >= LOADER.bossReadyTimeoutMs / 1000;
    if (!input.bossReady && !waited) {
      // Hold combat while the boss scope decodes.
      if (this._state === 'explore') this.enterCombat(now);
      return true;
    }
    const phase2 = boss.hpShare <= MUSIC.phaseShare;
    if (fight.reintro || phase2) this.enterPhaseDirect(now, phase2 ? 2 : 1);
    else this.enterIntro(now);
    return true;
  }

  private enterIntro(now: number): void {
    const fight = this.fight!;
    const sting = this.info('stg.boss_intro');
    const hit = now + (sting?.hitAtSec ?? STINGER_HIT_DEFAULT_SEC);
    const d = MIX.ducks;
    this.duck(
      'music',
      d.bossIntroMusicDb,
      'boss_intro',
      now,
      hit - now,
      d.bossIntroRampSec,
      d.bossIntroRampSec,
    );
    this.sting('stg.boss_intro', now);
    this.sfx(`boss.engage.${fight.boss.defId}`, now);
    this.sfx('boss.impact_deep', now);
    // A p1 theme with no files (or a failed decode) keeps the current music under the dip
    // rather than leaving the fight silent.
    if (fight.p1?.available) {
      this.stop(this.main, hit, d.bossIntroRampSec);
      this.stop(this.layer, hit, d.bossIntroRampSec);
      this.layer = null;
      this.exploreResume = null;
      this.main = this.play(fight.p1, hit, 0, DOWNBEAT_FADE_SEC);
    }
    this.introEndsAt = now + (sting?.lengthSec ?? STINGER_LENGTH_DEFAULT_SEC);
    this.note(
      now,
      'boss_intro',
      `${fight.boss.musicId}${fight.p1?.available ? '' : ', p1 missing'}`,
    );
  }

  /** No intro (re-engagement, or already past half): crossfade on the next bar. */
  private enterPhaseDirect(now: number, phase: 1 | 2): void {
    const fight = this.fight!;
    const cur = this.main;
    const at = cur ? this.transition(cur, now) : now;
    const useP2 = phase === 2 && p2Ready(fight.p2);
    const track = useP2 ? fight.p2 : fight.p1;
    if (track?.available) {
      this.stop(cur, at, MUSIC.crossfadeSec);
      this.stop(this.layer, at, MUSIC.crossfadeSec);
      this.layer = null;
      this.exploreResume = null;
      this.main = this.play(track, at, 0, MUSIC.crossfadeSec);
    }
    if (phase === 2 && !useP2 && this.main) this.lift(this.main, at);
    this.note(now, phase === 2 ? 'boss_p2' : 'boss_p1', `${fight.boss.musicId}, no intro`);
  }

  private riserSec(): number {
    const id = this.tracks.resolve('boss.riser');
    const len = id ? (this.tracks.soundLength?.(id) ?? null) : null;
    return len ?? RISER_SEC;
  }

  private lift(p: Playing, at: number): void {
    const L = INTENSITY_LIFT;
    this.sink({ kind: 'shelf', trackId: p.info.id, db: L.shelfDb, at, rampSec: L.rampSec });
    this.sink({ kind: 'gain', trackId: p.info.id, db: L.gainDb, at, rampSec: L.rampSec });
    this.fight!.lifted = true;
  }

  private updateBoss(now: number, input: DirectorInput): void {
    const fight = this.fight;
    if (!fight) return;
    if (input.boss && input.boss.enemyId === fight.boss.enemyId) {
      fight.boss = input.boss;
      fight.droppedAt = null;
    } else {
      fight.droppedAt ??= now;
      if (now - fight.droppedAt >= MUSIC.bossGraceMs / 1000) {
        this.bossDrop(now);
        return;
      }
    }
    const phase2 = fight.boss.hpShare <= MUSIC.phaseShare;
    if (this._state === 'boss_intro') {
      if (phase2) fight.phasePending = true;
      if (this.introEndsAt !== null && now >= this.introEndsAt) {
        this.introEndsAt = null;
        this.note(now, 'boss_p1', fight.boss.musicId);
      }
    }
    if (this._state === 'boss_p1' && (phase2 || fight.phasePending)) this.phaseChange(now);
    else if (this._state === 'boss_p2' && fight.lifted && fight.p2) {
      // The p2 theme has arrived since (shipped, or decoded late): switch on the next bar.
      const p2 = this.tracks.track(fight.p2.id);
      if (p2 && p2Ready(p2)) this.upgradeToP2(now, p2);
    }
  }

  /** p1 → p2: a riser ending on a p1 bar, then p2 at the same loop offset (§3.2, §0.1 item 4). */
  private phaseChange(now: number): void {
    const fight = this.fight!;
    const p1 = this.main;
    if (!p1) {
      this.note(now, 'boss_p2', fight.boss.musicId);
      return;
    }
    // The riser ends exactly on the p2 bar (its decoded length when known), then the phase hit.
    const riser = this.riserSec();
    const bar = this.nextBar(p1, now, Math.max(MUSIC.quantizeMinLeadSec, riser));
    this.sfx('boss.riser', bar - riser);
    this.sfx('boss.phase_hit', bar);
    this.sfx(`boss.phase.${fight.boss.defId}`, bar);
    this.duck('music', MUSIC.phaseHeavyDuckDb, 'impact', bar, MUSIC.phaseHeavyDuckSec);
    const p2 = fight.p2 && this.tracks.track(fight.p2.id);
    const ready = p2Ready(p2);
    if (ready) this.swapToP2(p1, p2!, bar);
    else this.lift(p1, bar);
    this.note(now, 'boss_p2', `${fight.boss.musicId}${ready ? '' : ', p2 missing: p1 lifted'}`);
  }

  /**
   * p1 → p2 on a p1 bar: p2 carries p1's play offset modulo p2's own loop length (they share
   * tempo and meter, not length), snapped down to a p2 bar, with an equal-power crossfade.
   */
  private swapToP2(p1: Playing, p2: TrackInfo, at: number): void {
    this.fresh(p1);
    const pos = mod(offsetAt(p1, at), loopSec(p2));
    const offset = hasTempo(p2) ? snapDown(pos, barSec(p2)) : pos;
    this.stop(p1, at, MUSIC.phaseP1FadeSec);
    const next = this.play(p2, at, offset, MUSIC.phaseP2FadeInSec);
    if (p1.rate !== 1) {
      this.sink({ kind: 'rate', trackId: p2.id, rate: p1.rate, at, rampSec: 0 });
      next.rate = p1.rate;
    }
    this.main = next;
    this.fight!.lifted = false;
    this.fight!.p2 = p2;
  }

  private upgradeToP2(now: number, p2: TrackInfo): void {
    const p1 = this.main;
    if (!p1) return;
    const at = this.nextBar(p1, now);
    this.swapToP2(p1, p2, at);
    this.pushLog(now, `boss_p2: ${p2.id} arrived, replaces the lifted p1`);
  }

  private bossDrop(now: number): void {
    this.endFight();
    this.stopAll(now, MUSIC.bossDropCrossfadeSec);
    this.startExplore(now, MUSIC.bossDropCrossfadeSec);
    this.note(now, 'explore', 'boss dropped');
  }

  /** The killing blow: near-silence, then the death sound and the victory stinger. */
  private finalBlow(now: number, delayMs: number): void {
    const fight = this.fight!;
    const d = MIX.ducks;
    const hit = now + Math.max(0, delayMs) / 1000;
    const hold =
      (fight.boss.defId === CAPTAIN_DEF_ID ? MUSIC.captainFinalBlowMs : MUSIC.finalBlowMs) / 1000;
    const a = FINAL_BLOW_ATTACK_SEC;
    const r = FINAL_BLOW_RELEASE_SEC;
    this.duck('music', d.finalBlowMusicDb, 'final_blow', hit, hold, a, r);
    this.duck('ambience', d.finalBlowAmbienceDb, 'final_blow', hit, hold, a, r);
    this.duck('sfx.enemy', d.finalBlowSfxDb, 'final_blow', hit, hold, a, r);
    this.duck('sfx.world', d.finalBlowSfxDb, 'final_blow', hit, hold, a, r);
    this.sfx('boss.final_blow', hit);
    this.stop(this.main, hit, MUSIC.bossMusicFadeOutSec);
    this.stop(this.layer, hit, MUSIC.bossMusicFadeOutSec);
    this.main = null;
    this.layer = null;
    const after = hit + hold;
    this.sfx(`boss.death.${fight.boss.defId}`, after);
    const sting = this.sting('stg.boss_victory', after);
    this.victoryEndsAt =
      after + (sting?.lengthSec ?? STINGER_LENGTH_DEFAULT_SEC) + MUSIC.victoryHoldSec;
    this.lastEngaged.delete(fight.boss.enemyId);
    const musicId = fight.boss.musicId;
    this.endFight();
    this.prefetchExplore();
    this.note(now, 'victory', musicId);
  }

  private endVictory(now: number): void {
    this.victoryEndsAt = null;
    this.startExplore(now, MUSIC.victoryFadeInSec);
    this.lastCombatAt = -Infinity;
    this.note(now, 'explore', 'after victory');
  }

  private endHeckle(now: number, unduck: boolean): void {
    if (this.heckleUntil === null) return;
    this.heckleUntil = null;
    if (unduck) this.unduck('music', 'heckle', now);
    this.loop('boss.heckle.clock', false, 0.1);
    this.loop('boss.heckle.chant', false, 0.5);
  }

  /** Captain Motion's rage-quit run: the track speeds up over a bar. */
  private startFlee(now: number): void {
    if (this.fleeUntil !== null || !BOSS_STATES.includes(this._state)) return;
    this.fleeUntil = now + (MUSIC.captainFleeTimeoutTicks * TIMING.tickMs) / 1000;
    this.loop('boss.captain.zoom', true, 0.2);
    this.setRate(now, MUSIC.captainFleeRate);
  }

  private endFlee(now: number): void {
    if (this.fleeUntil === null) return;
    this.fleeUntil = null;
    this.loop('boss.captain.zoom', false, 0.3);
    this.setRate(now, 1);
  }

  /** A rate ramp over `captainFleeRampBars`; the bar maths treats it as a switch mid-ramp. */
  private setRate(now: number, rate: number): void {
    const p = this.main;
    if (!p) return;
    const ramp = MUSIC.captainFleeRampBars * barSec(p.info);
    this.sink({ kind: 'rate', trackId: p.info.id, rate, at: now, rampSec: ramp });
    const mid = now + ramp / 2;
    p.anchorPos = posAt(p, mid);
    p.anchorT = mid;
    p.rate = rate;
  }

  // ── Modifiers: low health, indoor, ambience ducks ─────────────────────────────────────

  private modifiers(now: number, input: DirectorInput): void {
    const lp = MIX.lowpass;
    const allowed = LOW_HEALTH_STATES.includes(this._state);
    // AUDIO_SPEC §9: on below `lowHealthEnter`, off above `lowHealthExit` (or dead).
    if (!this._lowHealth && allowed && !input.dead && input.hpShare < MUSIC.lowHealthEnter) {
      this._lowHealth = true;
      this.loop('low_health.heartbeat', true, HEARTBEAT_FADE_IN_SEC, MUSIC.heartbeatDb);
      this.pushLog(now, 'low_health on');
    } else if (this._lowHealth && (input.dead || !allowed || input.hpShare > MUSIC.lowHealthExit)) {
      this._lowHealth = false;
      this.loop('low_health.heartbeat', false, MUSIC.heartbeatFadeOutSec);
      this.pushLog(now, 'low_health off');
    }

    // The indoor flag settles before the filter follows it (a jittery region edge).
    if (input.indoor !== this.indoorRaw) {
      this.indoorRaw = input.indoor;
      this.indoorRawSince = now;
    }
    if (this.indoor !== this.indoorRaw && now - this.indoorRawSince >= INDOOR_SETTLE_SEC - EPS)
      this.indoor = this.indoorRaw;
    const indoor = this.indoor && this._state !== 'menu';
    const hz = this._lowHealth ? lp.lowHealthHz : indoor ? lp.indoorHz : lp.idleHz;
    if (hz !== this.lowpassHz) {
      const rampSec =
        hz === lp.lowHealthHz
          ? lp.lowHealthOnSec
          : this.lowpassHz === lp.lowHealthHz
            ? lp.lowHealthOffSec
            : INDOOR_RAMP_SEC;
      this.sink({ kind: 'lowpass', hz, at: now, rampSec });
      this.lowpassHz = hz;
    }
    if (indoor !== this.indoorDuck) {
      this.indoorDuck = indoor;
      if (indoor) this.duck('music', lp.indoorMusicDb, 'indoor', now, undefined, INDOOR_RAMP_SEC);
      else this.unduck('music', 'indoor', now, INDOOR_RAMP_SEC);
    }

    // Ambience ducks follow the state (no per-frame allocation: three fixed keys).
    const d = MIX.ducks;
    const combat = this._state === 'combat';
    const boss = BOSS_STATES.includes(this._state);
    if (combat !== this.duckCombat) {
      this.duckCombat = combat;
      this.ambienceDuck('combat', combat, d.combatAmbienceDb, now);
    }
    if (boss !== this.duckBoss) {
      this.duckBoss = boss;
      this.ambienceDuck('boss', boss, d.bossAmbienceDb, now);
    }
    if (this._lowHealth !== this.duckLowHealth) {
      this.duckLowHealth = this._lowHealth;
      this.ambienceDuck('low_health', this._lowHealth, d.lowHealthAmbienceDb, now);
    }
  }

  private ambienceDuck(key: string, on: boolean, db: number, now: number): void {
    if (on) this.duck('ambience', db, key, now);
    else this.unduck('ambience', key, now);
  }
}

/** A p2 theme that can be swapped in now: it has files, and is decoded (or the table can't tell). */
function p2Ready(p2: TrackInfo | null | undefined): boolean {
  return p2?.available === true && p2.decoded !== false;
}

/** First arrival here plays `stg.the_way_out` and fades the loop in from silence (§3.4). */
export const ESCAPE_ZONE = 'zone_outside';
