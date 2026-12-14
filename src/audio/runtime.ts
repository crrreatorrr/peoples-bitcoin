/**
 * The lazy audio runtime (docs/audio/SOUND_ARCHITECTURE.md §2.2, §2.3, §2.15). `system.ts` loads
 * this chunk with a dynamic `import()` after the first gesture and hands it the engine. It wires:
 *
 * - WP1: the manifest index, the loader (scopes, decode cache) and the player (voices, 3D);
 * - WP2: the music director with its sink, the music context, boss beats and the ambience manager;
 * - WP3: combat triggers, message triggers, the gameplay state diff and animation beats;
 * - WP4: UI state diffs, the online chat channel and dialogue voice blips.
 *
 * Per shown tick: combat → message → gameplay diff → UI diff calls, boss beats → director, the
 * music input → director, then the calls play (`stg.*` through the director, quantised to the
 * beat). Per frame: listener, scopes, ambience, and the director clock.
 */
import manifestJson from './sound_manifest.json';
import type { ChatOut } from '../net/protocol';
import type { Content } from '../sim/content';
import type { GameState, Intent, SimEvent } from '../sim/state';
import { setAnimEventSink } from '../render/animEvents';
import type { SoundChannel } from '../ui/settings';
import { AmbienceManager, type AmbienceFrame } from './ambience';
import { animSounds, buildAnimContext, type AnimSoundContext } from './animSounds';
import { BossBeatDetector, bossBeatCalls } from './bossBeats';
import { LOADER, MIX, MUSIC } from './config';
import { familyOf } from './creatures';
import { MusicDirector, trackTableFromManifest, type DirectorCommand } from './director';
import type { AudioEngine } from './engine';
import { devWarn, parseManifest, type SoundIndex } from './manifest';
import { messageContextOf, messageTriggers, type MessageContext } from './messageTriggers';
import {
  BOSS_MUSIC,
  bossScope,
  engagedBoss,
  musicInput,
  newMusicMemory,
  type MusicMemory,
} from './musicContext';
import { MusicSink, type MusicContextLike, type MusicSinkDeps } from './musicSink';
import { SoundPlayer } from './player';
import { SoundLoader, type LoaderOptions, type LoadStatus } from './loader';
import { dbToGain } from './settings';
import type { Sfx } from './sfx';
import { gameplayDiff, snapshot, type AudioSnapshot } from './stateDiff';
import type {
  AudioAttach,
  AudioLogEntry,
  AudioRuntime,
  CreateRuntime,
  RuntimeDeps,
  ShotTiming,
  SoundCounts,
} from './system';
import { buildTriggerContext, combatTriggers, hitDelays } from './triggers';
import type { ScopeId, SoundManifest, TriggerCall } from './types';
import { chatTriggers, uiDiff, uiSnapshot, type UiSnapshot } from './uiTriggers';
import { BlipQueue } from './voiceBlips';
import type { UiSoundOptions } from './uiSound';

/** Boss preload scans run at most this often (ms). */
const BOSS_SCAN_MS = 500;
/** A portal interaction counts for the zone change it causes within this long (ms). */
const PORTAL_INTENT_MS = 30000;
/** The volume preview sound. */
const PREVIEW_ID = 'ui_volume_tick';
/** The Voices channel previews with an NPC voice blip, not the UI tick. */
const PREVIEW_VOICE_ID = 'sfx_npc_blip_a';
/** Menu music: the director is updated this often while no game frame runs (ms). */
const MENU_PUMP_MS = 250;
/** The trigger of the menu (title) track. */
const MENU_TRIGGER = 'music.menu';
const DIALOGUE_DUCK_KEY = 'dialogue';
/** Heavy-impact triggers (MIX.ducks.heavyImpactTriggers): the music dips for a moment. */
export const HEAVY_IMPACT_TRIGGERS: readonly string[] = MIX.ducks.heavyImpactTriggers;

/** `trigger` is one of HEAVY_IMPACT_TRIGGERS or a child of one. */
export function isHeavyImpact(trigger: string): boolean {
  for (const t of HEAVY_IMPACT_TRIGGERS) {
    if (
      trigger === t ||
      (trigger.length > t.length && trigger.startsWith(t) && trigger[t.length] === '.')
    )
      return true;
  }
  return false;
}

/** Portal object def → `world.portal.<kind>` (sfx_portal_*), by what the def is. */
export function portalKind(defId: string): string | null {
  if (/hatch/.test(defId)) return 'hatch';
  if (/chamber/.test(defId)) return 'chamber';
  if (/ferry|boat/.test(defId)) return 'boat';
  if (/trail|road/.test(defId)) return 'trail';
  if (/ladder|trench/.test(defId)) return 'ladder';
  return null;
}

const LOG_TRANSITION = /^t=(-?[\d.]+) (\S+)→(\S+)(?: \((.*)\))?$/;
const LOG_NOTE = /^t=(-?[\d.]+) (.*)$/;

/** A director log line → an `?audiolog=1` entry. */
export function parseLogLine(line: string, state: string): AudioLogEntry {
  const m = LOG_TRANSITION.exec(line);
  if (m) return { t: Number(m[1]), from: m[2], to: m[3], reason: m[4] ?? '' };
  const n = LOG_NOTE.exec(line);
  if (n) return { t: Number(n[1]), from: state, to: state, reason: n[2] };
  return { t: 0, from: state, to: state, reason: line };
}

/** Sound counts by loader status (`missing` = planned or no files in the bundle). */
export function soundCounts(index: SoundIndex, status: (id: string) => LoadStatus): SoundCounts {
  const out: SoundCounts = { total: 0, loaded: 0, pending: 0, idle: 0, failed: 0, planned: 0 };
  for (const e of index.entries) {
    out.total++;
    const s = status(e.id);
    if (s === 'ready') out.loaded++;
    else if (s === 'loading') out.pending++;
    else if (s === 'failed') out.failed++;
    else if (s === 'idle') out.idle++;
    else out.planned++;
  }
  return out;
}

export interface RuntimeOptions {
  /** Default: the bundled `sound_manifest.json`. */
  manifest?: unknown;
  /** Overrides for the `SoundLoader` (tests: URL map, fetch, timers). */
  loaderOptions?: Partial<Omit<LoaderOptions, 'index' | 'context'>>;
  /** Menu pump timers (tests). */
  setInterval?: (fn: () => void, ms: number) => unknown;
  clearInterval?: (h: unknown) => void;
}

class Runtime implements AudioRuntime {
  private readonly engine: AudioEngine;
  private readonly sfx: Sfx;
  private readonly warn: (msg: string) => void;
  private readonly manifest: SoundManifest;
  private readonly loader: SoundLoader;
  readonly player: SoundPlayer;
  readonly director: MusicDirector;
  private readonly sink: MusicSink;
  private readonly ambience: AmbienceManager;
  private readonly memory: MusicMemory = newMusicMemory();
  private readonly setTimer: (fn: () => void, ms: number) => unknown;
  private readonly clearTimer: (h: unknown) => void;

  private world: AudioAttach | null = null;
  private content: Content | null = null;
  private detector: BossBeatDetector | null = null;
  private messages: MessageContext | null = null;
  private animCtx: AnimSoundContext | null = null;
  private prev: AudioSnapshot | null = null;
  private prevUi: UiSnapshot | null = null;
  private screenNow: 'menu' | 'game' = 'menu';
  private started = false;
  private zoneScope: ScopeId | null = null;
  /** The zone id `zoneScope` was made for (compared per frame without building a string). */
  private zoneScopeOf: string | null = null;
  private readonly bossScopes = new Set<ScopeId>();
  private readonly bossWant = new Set<ScopeId>();
  /** The menu track's sound id (`mus_title`), or null without one. */
  private readonly menuTrackId: string | null;
  private lastBossScan = -Infinity;
  private tickedThisFrame = false;
  private portal: { kind: string; at: number } | null = null;
  private menuPump: unknown = null;
  /** Dialogue voice blips, one per frame as each falls due (voiceBlips.ts). */
  private readonly blips: BlipQueue;
  /** The game clock (ms) of the last tick or frame: the blip queue's clock. */
  private clockMs = 0;
  /** Bound once: `frame` drains blips through it without a per-frame closure. */
  private readonly playBlip = (c: TriggerCall): void => void this.player.play(c);
  /** `?audiolog=1` entries (shared with `window.__audioLog`), or null. */
  private readonly log: AudioLogEntry[] | null;
  /** The newest director log line already copied into `log`. */
  private logSeen: string | null = null;
  /** Sound ids already reported as missing (DEV). */
  private readonly missingNoted = new Set<string>();
  /** The dialogue music duck is on. */
  private dialogueDucked = false;
  /** Reused every frame for `ambience.update`. */
  private readonly ambFrame: AmbienceFrame = {
    state: null as unknown as GameState,
    content: null as unknown as Content,
    listener: { x: 0, z: 0 },
    nowMs: 0,
    bossFight: false,
  };

  constructor(
    deps: RuntimeDeps,
    readonly index: SoundIndex,
    opts: RuntimeOptions,
  ) {
    this.engine = deps.engine;
    this.sfx = deps.sfx;
    this.warn = deps.warn;
    this.log = deps.log ?? null;
    this.manifest = { version: 1, sounds: [...index.entries] };
    this.setTimer = opts.setInterval ?? ((fn, ms) => globalThis.setInterval(fn, ms));
    this.clearTimer =
      opts.clearInterval ?? ((h) => globalThis.clearInterval(h as ReturnType<typeof setInterval>));
    const engine = this.engine;
    this.loader = new SoundLoader({
      index,
      context: () => engine.context,
      warn: (m) => this.warn(m),
      // The music sink plays its tracks outside the player: never evict one of them.
      inUse: () => (this.sink ? this.sink.playing : []),
      ...opts.loaderOptions,
    });
    this.menuTrackId = index.resolve(MENU_TRIGGER)?.id ?? null;
    this.blips = new BlipQueue(() => this.clockMs);
    engine.onContext(() => this.loader.contextReady());
    this.player = new SoundPlayer({
      engine,
      index,
      loader: this.loader,
      sfx: this.sfx,
      positionOf: (id) => {
        const p = this.world?.positionOf(id);
        return p ? { x: p.x, z: p.z } : null;
      },
    });

    const loader = this.loader;
    const table = trackTableFromManifest(this.manifest, {
      // A `planned` p2 has no files; once a build ships it, the director switches to it.
      available: (e) => loader.hasFiles(e.id) && loader.status(e.id) !== 'failed',
      lengthOf: (id) => (loader.ready(id) ? (loader.buffer(id)?.duration ?? null) : null),
    });
    const sinkDeps: MusicSinkDeps = {
      ctx: () => engine.context as unknown as MusicContextLike | null,
      musicBus: () => engine.bus('music'),
      buffer: (id) => loader.buffer(id, 0),
      whenReady: (id, ms) => loader.whenReady(id, ms),
      acquire: (scope) => loader.acquire(scope),
      release: (scope) => loader.release(scope),
      duck: (bus, db, o) => void engine.duck(bus, db, o),
      unduck: (bus, key, releaseSec) => engine.unduck(bus, key, releaseSec),
      setMusicLowpass: (hz, rampSec) => engine.setMusicLowpass(hz, rampSec),
      play: (call) => this.player.play(call),
      loop: (trigger, o) =>
        this.player.loop(trigger, undefined, { gainDb: o.gainDb, fadeInSec: o.fadeInSec }),
      entry: (id) => index.byId.get(id) ?? null,
    };
    this.sink = new MusicSink(sinkDeps, table);
    this.director = new MusicDirector(table, { now: () => engine.now() }, (c: DirectorCommand) => {
      try {
        this.sink.apply(c);
      } catch (e) {
        this.warn(`music command ${c.kind} failed: ${String(e)}`);
      }
    });
    this.ambience = new AmbienceManager({
      loop: (trigger, o) =>
        this.player.loop(trigger, o.where, {
          gainDb: o.gainDb,
          fadeInSec: o.fadeInSec,
          offsetSec: o.offsetSec,
        }),
      play: (call) => this.player.play(call),
      familyOf: (defId) => familyOf(defId),
      // Bound once; called when emitters are (re)placed, not per frame.
      capOf: (t) => {
        const e = index.byId.get(t) ?? index.resolve(t);
        return e ? { sound: e.id, max: e.maxInstances } : null;
      },
    });
    // Music −6 dB while anything plays on the voice bus (the engine holds it 250 ms after).
    this.player.voices.onBusActive((b, active) => {
      if (b === 'voice') engine.setVoiceActive(active);
    });
    // Boot sounds (UI, the player's own combat and movement, the title and combat music).
    this.loader.acquire('boot');
  }

  // ── Screens and world ─────────────────────────────────────────────────────────────────

  screen(s: 'menu' | 'game'): void {
    this.screenNow = s;
    if (s === 'menu') {
      this.ambience.stop();
      this.blips.cancel();
      this.setDialogueDuck(false);
      // The title track jumps the queue: the first gesture is often the click that leaves the
      // menu, and the world loads for a while after it.
      if (this.menuTrackId) this.loader.request(this.menuTrackId);
      this.menuFrame();
      if (this.menuPump === null)
        this.menuPump = this.setTimer(() => this.menuFrame(), MENU_PUMP_MS);
    } else {
      this.stopMenuPump();
    }
  }

  /** The menu track is decoded, or never will be. */
  private menuTrackSettled(): boolean {
    const id = this.menuTrackId;
    if (!id) return true;
    const s = this.loader.status(id);
    return s === 'ready' || s === 'missing' || s === 'failed' || this.loader.skips(id);
  }

  private stopMenuPump(): void {
    if (this.menuPump !== null) this.clearTimer(this.menuPump);
    this.menuPump = null;
  }

  /**
   * The director on the menu screen (no game frames run there). It enters `menu` only once the
   * title track is decoded (or will never be: missing, failed, data saver), so the track starts
   * at once with its fade-in instead of waiting on the sink's boss-ready timeout and then giving
   * up. If the world starts first, the director goes straight to the zone music.
   */
  private menuFrame(): void {
    if (this.screenNow !== 'menu') return;
    this.director.update({
      screen: 'menu',
      unlocked: this.engine.running && this.menuTrackSettled(),
      zoneId: null,
      indoor: false,
      firstVisit: false,
      combat: false,
      boss: null,
      bossReady: false,
      bossDefeated: null,
      hpShare: 1,
      dead: false,
    });
    this.syncLog();
  }

  /**
   * Copies new director log lines into the `?audiolog=1` log as `{ t, from, to, reason }`.
   * Transitions ("t=12.00 explore→combat (detail)") keep from/to; other lines ("low_health on")
   * are entries with from = to = the current state. Only runs with the flag.
   */
  private syncLog(): void {
    const out = this.log;
    if (!out) return;
    const lines = this.director.log;
    const n = lines.length;
    if (n === 0 || lines[n - 1] === this.logSeen) return;
    let start = 0;
    if (this.logSeen !== null) {
      const i = lines.lastIndexOf(this.logSeen);
      start = i >= 0 ? i + 1 : 0;
    }
    for (let i = start; i < n; i++) out.push(parseLogLine(lines[i], this.director.state));
    if (out.length > MUSIC.audioLogMax) out.splice(0, out.length - MUSIC.audioLogMax);
    this.logSeen = lines[n - 1];
  }

  attach(world: AudioAttach): void {
    this.world = world;
    const { state, content } = world;
    if (this.content !== content) {
      this.content = content;
      this.detector = new BossBeatDetector(content);
      this.messages = messageContextOf(content);
    }
    this.animCtx = buildAnimContext(state, content, () => {
      const l = this.world?.listener();
      return l ? { x: l.x, z: l.z } : null;
    });
    this.prev = null;
    this.prevUi = null;
    // A new world (or a re-attach after a rebuild): nothing of the old dialogue is voiced.
    this.blips.cancel();
    this.setDialogueDuck(false);
    setAnimEventSink((e) => {
      if (!this.animCtx || this.screenNow !== 'game') return;
      try {
        for (const c of animSounds(e, this.animCtx)) this.play(c);
      } catch (err) {
        this.warn(`anim sound failed: ${String(err)}`);
      }
    });
  }

  startWorld(): void {
    this.started = true;
    this.syncZoneScope();
  }

  intent(i: Intent): void {
    if (i.type === 'walk' || i.type === 'teleport') {
      this.portal = null;
      return;
    }
    if (i.type !== 'interact' || !this.world || !this.content) return;
    const obj = this.world.state.zone.objects.find((o) => o.id === i.targetId);
    const def = obj ? this.content.objects.get(obj.defId) : undefined;
    const kind = def?.role === 'portal' ? portalKind(def.id) : null;
    this.portal = kind ? { kind, at: performance.now() } : null;
  }

  // ── Per tick ──────────────────────────────────────────────────────────────────────────

  tick(events: readonly SimEvent[], now: number, shots: ShotTiming): void {
    this.clockMs = now;
    const w = this.world;
    if (!w || !this.content) return;
    const { state, content } = w;
    const next = snapshot(state);
    const nextUi = uiSnapshot(state);
    const calls: TriggerCall[] = [];
    const step = (what: string, fn: () => void) => {
      try {
        fn();
      } catch (e) {
        this.warn(`${what} failed: ${e instanceof Error ? e.message : String(e)}`);
      }
    };
    const tctx = buildTriggerContext(
      {
        state,
        content,
        others: w.others?.(),
        meleeStrike: w.meleeStrike ? (id) => w.meleeStrike!(id) : undefined,
        prev: this.prev,
      },
      shots.flight,
      shots.splashDelay,
    );
    step('combat triggers', () => calls.push(...combatTriggers(events, tctx)));
    step('message triggers', () => calls.push(...messageTriggers(events, this.messages!)));
    step('gameplay diff', () => calls.push(...gameplayDiff(this.prev, next, content, events)));
    step('ui diff', () => calls.push(...uiDiff(this.prevUi, nextUi, events, this.blips)));
    step('dialogue duck', () => this.setDialogueDuck(nextUi.dialogue !== null));
    step('portal', () => {
      if (!events.some((e) => e.type === 'zoneChanged')) return;
      const p = this.portal;
      this.portal = null;
      if (p && performance.now() - p.at <= PORTAL_INTENT_MS)
        calls.push({ trigger: `world.portal.${p.kind}`, delayMs: 0, self: true });
    });
    step('boss beats', () => {
      const boss = engagedBoss(state, content);
      const beats = this.detector!.detect(events, state.tick, boss);
      for (const b of beats) this.director.beat(b);
      calls.push(...bossBeatCalls(beats, boss));
    });
    step('music', () => {
      const delays = hitDelays(events, tctx);
      this.updateDirector(events, (id) => delays.get(id) ?? shots.flight.get(id));
    });
    this.tickedThisFrame = true;
    for (const c of calls) step(`play ${c.trigger}`, () => this.play(c));
    this.prev = next;
    this.prevUi = nextUi;
    this.syncLog();
  }

  private updateDirector(
    events: readonly SimEvent[],
    flightMs?: (id: string) => number | undefined,
  ): void {
    const w = this.world;
    if (!w) return;
    const loader = this.loader;
    const input = musicInput(w.state, w.content, this.memory, {
      screen: this.screenNow,
      unlocked: this.engine.running,
      indoor: this.ambience.indoor,
      events,
      scopeReady: (scope) =>
        this.index
          .inScope(scope)
          .every(
            (e) => !loader.hasFiles(e.id) || loader.ready(e.id) || loader.status(e.id) === 'failed',
          ),
      flightMs,
    });
    this.director.update(input);
  }

  /** Plays one call: stingers go through the director (beat-quantised, ducking the music). */
  private play(c: TriggerCall): void {
    if (c.trigger.startsWith('stg.')) {
      if (c.delayMs && c.delayMs > 0) {
        const t = c.trigger;
        setTimeout(() => {
          try {
            this.director.stinger(t);
          } catch {
            // A late stinger is best effort.
          }
        }, c.delayMs);
      } else this.director.stinger(c.trigger);
      return;
    }
    if (this.player.play(c)) {
      if (isHeavyImpact(c.trigger))
        this.engine.heavyImpact(this.engine.now() + Math.max(0, c.delayMs ?? 0) / 1000);
      return;
    }
    this.noteMissing(c.trigger);
  }

  /**
   * A call that resolved to a sound with no files (`planned`) or whose files failed: one DEV
   * `console.warn` per sound id, never in production (the loader warns for the failure itself).
   */
  private noteMissing(trigger: string): void {
    const e = this.index.resolve(trigger);
    if (!e || this.missingNoted.has(e.id)) return;
    if (this.loader.hasFiles(e.id) && this.loader.status(e.id) !== 'failed') return;
    this.missingNoted.add(e.id);
    devWarn(`sound ${e.id} (${trigger}) has no file yet; it plays its fallback or nothing`);
  }

  /** The −3 dB music duck while the dialogue box is open; keyed, so on/off is idempotent. */
  private setDialogueDuck(on: boolean): void {
    if (on === this.dialogueDucked) return;
    this.dialogueDucked = on;
    if (on) this.engine.duck('music', MIX.ducks.dialogueMusicDb, { key: DIALOGUE_DUCK_KEY });
    else this.engine.unduck('music', DIALOGUE_DUCK_KEY);
  }

  // ── Per frame ─────────────────────────────────────────────────────────────────────────

  frame(now: number): void {
    this.clockMs = now;
    const w = this.world;
    if (!w || this.screenNow !== 'game') return;
    this.blips.drain(this.playBlip, now);
    const l = w.listener();
    this.player.frame(l);
    if (this.started) {
      this.syncZoneScope();
      if (now - this.lastBossScan >= BOSS_SCAN_MS) {
        this.lastBossScan = now;
        this.preloadBosses(w.state, w.content, l);
      }
    }
    const f = this.ambFrame;
    f.state = w.state;
    f.content = w.content;
    f.listener.x = l.x;
    f.listener.z = l.z;
    f.nowMs = now;
    f.bossFight = this.director.state.startsWith('boss_');
    this.ambience.update(f);
    if (!this.tickedThisFrame) this.updateDirector([]);
    this.tickedThisFrame = false;
    this.syncLog();
  }

  /** `zone:<id>` follows the player's zone (the loader keeps a left zone for a grace period). */
  private syncZoneScope(): void {
    const id = this.world?.state.zone.id;
    if (!id || id === this.zoneScopeOf) return;
    const scope: ScopeId = `zone:${id}`;
    this.loader.acquire(scope);
    if (this.zoneScope) this.loader.release(this.zoneScope);
    this.zoneScope = scope;
    this.zoneScopeOf = id;
  }

  /** A live boss within LOADER.bossPreloadTiles preloads its `boss:` scope. */
  private preloadBosses(state: GameState, content: Content, l: { x: number; z: number }): void {
    const want = this.bossWant;
    want.clear();
    for (const e of state.zone.enemies) {
      if (e.respawnAt !== null || e.hp <= 0) continue;
      const music = BOSS_MUSIC[e.defId];
      if (!music || !content.enemies.get(e.defId)?.boss) continue;
      if (Math.hypot(e.x + 0.5 - l.x, e.y + 0.5 - l.z) <= LOADER.bossPreloadTiles)
        want.add(bossScope(music));
    }
    for (const s of want) if (!this.bossScopes.has(s)) this.loader.acquire(s);
    for (const s of this.bossScopes) if (!want.has(s)) this.loader.release(s);
    this.bossScopes.clear();
    for (const s of want) this.bossScopes.add(s);
  }

  // ── UI, chat, settings ────────────────────────────────────────────────────────────────

  ui(trigger: string, opts?: UiSoundOptions): void {
    this.player.play({ trigger, ...(opts?.gainDb !== undefined ? { gainDb: opts.gainDb } : {}) });
  }

  chat(c: ChatOut, selfId?: string): void {
    for (const call of chatTriggers(c, selfId ?? this.world?.selfId?.())) this.player.play(call);
  }

  /** `ui.volume_tick` on the channel's bus (master: the ui bus), or a synth blip until loaded. */
  preview(channel: SoundChannel): void {
    // A channel previews on its own bus through the player (voice limits, variation). Master has
    // no bus of its own: the ui bus follows the Effects level, so a master preview there would be
    // silent with Effects at 0. It goes straight into the master gain instead (one short click).
    const bus = channel === 'master' ? 'ui' : channel;
    if (channel === 'voice' && this.player.playId(PREVIEW_VOICE_ID, { self: true })) return;
    if (channel !== 'master') {
      if (this.player.playId(PREVIEW_ID, { self: true }, { bus })) return;
      this.loader.request(PREVIEW_ID);
      this.sfx.play('purchase', bus);
      return;
    }
    const ctx = this.engine.context;
    const dest = this.engine.bus('master');
    const buf = this.loader.buffer(PREVIEW_ID, 0);
    if (!ctx || !dest || !buf || !this.engine.running) {
      this.loader.request(PREVIEW_ID);
      this.sfx.play('purchase', bus, { dest });
      return;
    }
    const src = ctx.createBufferSource();
    const gain = ctx.createGain();
    src.buffer = buf;
    gain.gain.value = dbToGain(this.index.byId.get(PREVIEW_ID)?.gainDb ?? 0);
    src.connect(gain);
    gain.connect(dest);
    src.onended = () => {
      try {
        src.disconnect();
        gain.disconnect();
      } catch {
        // Already gone.
      }
    };
    src.start();
  }

  debug(): ReturnType<AudioRuntime['debug']> {
    const stats = this.loader.stats();
    return {
      state: this.director.state,
      lowHealth: this.director.lowHealth,
      track: this.director.track,
      tracks: this.sink.playing,
      log: [...this.director.log],
      scopes: this.loader.scopes(),
      voices: this.player.voices.count,
      loops: this.player.loopCount,
      sounds: soundCounts(this.index, (id) => this.loader.status(id)),
      decodedSec: Math.round(stats.decodedSec * 10) / 10,
      region: this.ambience.region?.id ?? null,
      indoor: this.ambience.indoor,
      emitters: this.ambience.activeEmitters,
    };
  }
}

/** Builds the runtime; null when the manifest is invalid (the facade stays on the synth path). */
export function createRuntimeWith(deps: RuntimeDeps, opts: RuntimeOptions = {}): Runtime | null {
  const index = parseManifest(opts.manifest ?? manifestJson, deps.warn);
  if (!index) return null;
  return new Runtime(deps, index, opts);
}

export const createRuntime: CreateRuntime = (deps) => createRuntimeWith(deps);

export type { Runtime };
