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
import { AmbienceManager } from './ambience';
import { animSounds, buildAnimContext, type AnimSoundContext } from './animSounds';
import { BossBeatDetector, bossBeatCalls } from './bossBeats';
import { LOADER } from './config';
import { familyOf } from './creatures';
import { MusicDirector, trackTableFromManifest, type DirectorCommand } from './director';
import type { AudioEngine } from './engine';
import { parseManifest, type SoundIndex } from './manifest';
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
  AudioRuntime,
  CreateRuntime,
  RuntimeDeps,
  ShotTiming,
  SoundCounts,
} from './system';
import { buildTriggerContext, combatTriggers, hitDelays } from './triggers';
import type { ScopeId, SoundManifest, TriggerCall } from './types';
import { chatTriggers, uiDiff, uiSnapshot, type UiSnapshot } from './uiTriggers';
import type { UiSoundOptions } from './uiSound';

/** Boss preload scans run at most this often (ms). */
const BOSS_SCAN_MS = 500;
/** A portal interaction counts for the zone change it causes within this long (ms). */
const PORTAL_INTENT_MS = 30000;
/** The volume preview sound. */
const PREVIEW_ID = 'ui_volume_tick';
/** Menu music: the director is updated this often while no game frame runs (ms). */
const MENU_PUMP_MS = 250;

/** Portal object def → `world.portal.<kind>` (sfx_portal_*), by what the def is. */
export function portalKind(defId: string): string | null {
  if (/hatch/.test(defId)) return 'hatch';
  if (/chamber/.test(defId)) return 'chamber';
  if (/ferry|boat/.test(defId)) return 'boat';
  if (/trail|road/.test(defId)) return 'trail';
  if (/ladder|trench/.test(defId)) return 'ladder';
  return null;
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
  private readonly bossScopes = new Set<ScopeId>();
  private lastBossScan = -Infinity;
  private tickedThisFrame = false;
  private portal: { kind: string; at: number } | null = null;
  private menuPump: unknown = null;

  constructor(
    deps: RuntimeDeps,
    readonly index: SoundIndex,
    opts: RuntimeOptions,
  ) {
    this.engine = deps.engine;
    this.sfx = deps.sfx;
    this.warn = deps.warn;
    this.manifest = { version: 1, sounds: [...index.entries] };
    this.setTimer = opts.setInterval ?? ((fn, ms) => globalThis.setInterval(fn, ms));
    this.clearTimer =
      opts.clearInterval ?? ((h) => globalThis.clearInterval(h as ReturnType<typeof setInterval>));
    const engine = this.engine;
    this.loader = new SoundLoader({
      index,
      context: () => engine.context,
      warn: (m) => this.warn(m),
      ...opts.loaderOptions,
    });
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
        this.player.loop(trigger, o.where, { gainDb: o.gainDb, fadeInSec: o.fadeInSec }),
      play: (call) => this.player.play(call),
      familyOf: (defId) => familyOf(defId),
    });
    // Boot sounds (UI, the player's own combat and movement, the title and combat music).
    this.loader.acquire('boot');
  }

  // ── Screens and world ─────────────────────────────────────────────────────────────────

  screen(s: 'menu' | 'game'): void {
    this.screenNow = s;
    if (s === 'menu') {
      this.ambience.stop();
      this.menuFrame();
      if (this.menuPump === null)
        this.menuPump = this.setTimer(() => this.menuFrame(), MENU_PUMP_MS);
    } else {
      this.stopMenuPump();
    }
  }

  private stopMenuPump(): void {
    if (this.menuPump !== null) this.clearTimer(this.menuPump);
    this.menuPump = null;
  }

  /** The director on the menu screen (no game frames run there). */
  private menuFrame(): void {
    if (this.screenNow !== 'menu') return;
    this.director.update({
      screen: 'menu',
      unlocked: this.engine.running,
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

  tick(events: readonly SimEvent[], _now: number, shots: ShotTiming): void {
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
    step('ui diff', () => calls.push(...uiDiff(this.prevUi, nextUi, events)));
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
    this.player.play(c);
  }

  // ── Per frame ─────────────────────────────────────────────────────────────────────────

  frame(now: number): void {
    const w = this.world;
    if (!w || this.screenNow !== 'game') return;
    const l = w.listener();
    this.player.frame(l);
    if (this.started) {
      this.syncZoneScope();
      if (now - this.lastBossScan >= BOSS_SCAN_MS) {
        this.lastBossScan = now;
        this.preloadBosses(w.state, w.content, l);
      }
    }
    this.ambience.update({ state: w.state, content: w.content, listener: l, nowMs: now });
    if (!this.tickedThisFrame) this.updateDirector([]);
    this.tickedThisFrame = false;
  }

  /** `zone:<id>` follows the player's zone (the loader keeps a left zone for a grace period). */
  private syncZoneScope(): void {
    const id = this.world?.state.zone.id;
    if (!id) return;
    const scope: ScopeId = `zone:${id}`;
    if (scope === this.zoneScope) return;
    this.loader.acquire(scope);
    if (this.zoneScope) this.loader.release(this.zoneScope);
    this.zoneScope = scope;
  }

  /** A live boss within LOADER.bossPreloadTiles preloads its `boss:` scope. */
  private preloadBosses(state: GameState, content: Content, l: { x: number; z: number }): void {
    const want = new Set<ScopeId>();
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
    const bus = channel === 'master' ? 'ui' : channel;
    const ctx = this.engine.context;
    const dest = this.engine.bus(bus);
    const buf = this.loader.buffer(PREVIEW_ID, 0);
    if (!ctx || !dest || !buf || !this.engine.running) {
      this.loader.request(PREVIEW_ID);
      this.sfx.play('purchase', bus);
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
