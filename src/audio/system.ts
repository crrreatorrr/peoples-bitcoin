/**
 * The audio facade `main.ts` talks to (docs/audio/SOUND_ARCHITECTURE.md §2.15). Eager and small:
 * it owns the engine (one AudioContext, the bus graph) and the synth `Sfx`, and it loads the lazy
 * runtime (`runtime.ts`: manifest, loader, player, director, ambience, trigger maps) with a dynamic
 * `import()` after the first gesture, so the main chunk barely grows and no sound file is fetched
 * before the player clicks.
 *
 * Until the runtime is ready (or when it fails to load, or the manifest is invalid) the facade
 * plays the legacy path: `cuesFor(events)` → synth cues, exactly as before the overhaul, so the
 * game is never silent. Every entry point is wrapped: nothing thrown inside audio reaches the game
 * loop, and nothing here ever calls `console.error` (the offline e2e smoke test fails on it).
 */
import type { ChatOut } from '../net/protocol';
import type { Intent, SimEvent } from '../sim/state';
import type { SoundChannel, SoundControls } from '../ui/settings';
import { AUDIO } from './config';
import { cuesFor } from './cues';
import { AudioEngine, type EngineContext, type EngineDoc } from './engine';
import { loadAudioSettings, type SettingsStore } from './settings';
import { Sfx } from './sfx';
import type { MeleeStrike, OtherActor } from './triggers';
import type { AudioWorld, BusId, MusicState } from './types';
import { setUiSoundSink, type UiSoundOptions } from './uiSound';

/** Shot timing of the tick being shown (main.ts builds both from `Tracers.fire`). */
export interface ShotTiming {
  /** Target id → flight ms of the shot that hits it this tick. */
  flight: ReadonlyMap<string, number>;
  /** When a shell's splash hits land (ms). */
  splashDelay: number;
}

/** What `attach` needs: the §2.15 `AudioWorld` plus the online extras the triggers use. */
export interface AudioAttach extends AudioWorld {
  /** Online: other players and their Sprotos (`Replica.others`); undefined offline. */
  others?(): ReadonlyMap<string, OtherActor> | undefined;
  /** The drawn melee animation per attacker (`EntityRenderer.meleeStrikeOf`). */
  meleeStrike?(id: string): MeleeStrike | null;
  /** Online: the server's id for the local player (`Replica.selfId`), for own chat lines. */
  selfId?(): string | undefined;
}

/** Loaded, pending and failed sound counts (`planned` = no files yet). */
export interface SoundCounts {
  total: number;
  loaded: number;
  pending: number;
  idle: number;
  failed: number;
  planned: number;
}

/** `window.__game.audio.debug()` in DEV (and the e2e smoke test). */
export interface AudioDebug {
  /** `idle` before the first gesture, `loading` while the runtime chunk loads. */
  runtime: 'idle' | 'loading' | 'ready' | 'synth-only';
  /** The AudioContext state (`none` before the first gesture). */
  context: string;
  screen: 'menu' | 'game';
  paused: boolean;
  /** Director state; `silent` before the runtime. */
  state: MusicState;
  lowHealth: boolean;
  /** The director's main track and every music track playing or waiting for its buffer. */
  track: string | null;
  tracks: string[];
  /** The director's log ("t=12.00 explore→boss_intro (sludge_mother)"), newest last. */
  log: readonly string[];
  /** Loader scopes with a reference (`boot`, `zone:zone_treasury`, `boss:sludge_mother`). */
  scopes: string[];
  /** Voices playing (one-shots and loops) and live loops (beds, emitters). */
  voices: number;
  loops: number;
  sounds: SoundCounts;
  /** Decoded memory, stereo-equivalent seconds. */
  decodedSec: number;
  region: string | null;
  indoor: boolean;
  emitters: string[];
  /** The facade's own recent warnings (caught exceptions), newest last. */
  errors: readonly string[];
}

/** The lazy half (`runtime.ts`). Every method may throw: the facade catches. */
export interface AudioRuntime {
  screen(s: 'menu' | 'game'): void;
  attach(world: AudioAttach): void;
  startWorld(): void;
  intent(i: Intent): void;
  tick(events: readonly SimEvent[], now: number, shots: ShotTiming): void;
  frame(now: number): void;
  ui(trigger: string, opts?: UiSoundOptions): void;
  chat(c: ChatOut, selfId?: string): void;
  preview(channel: SoundChannel): void;
  debug(): Omit<AudioDebug, 'runtime' | 'context' | 'screen' | 'paused' | 'errors'>;
}

/** One `?audiolog=1` entry (`window.__audioLog`): a music transition or modifier change. */
export interface AudioLogEntry {
  /** AudioContext seconds. */
  t: number;
  from: string;
  to: string;
  reason: string;
}

/** What the runtime gets from the facade. */
export interface RuntimeDeps {
  engine: AudioEngine;
  sfx: Sfx;
  warn: (msg: string) => void;
  /** With `?audiolog=1`: the runtime appends director transitions here. */
  log?: AudioLogEntry[] | null;
}

/** The part of a `Gamepad` the unlock poll reads. */
export interface PadLike {
  readonly buttons: ArrayLike<{ readonly pressed: boolean }>;
}

/** `createRuntime` from `runtime.ts`; null when the manifest is invalid (synth only). */
export type CreateRuntime = (deps: RuntimeDeps) => AudioRuntime | null;

export interface AudioSystemOptions {
  storage: SettingsStore | null;
  makeContext: () => EngineContext | null;
  doc?: EngineDoc | null;
  /** Loads the runtime chunk. Default: `import('./runtime')`. Tests inject a fake. */
  loadRuntime?: () => Promise<CreateRuntime>;
  /** Default: a DEV-only `console.warn` (never `console.error`). */
  warn?: (msg: string) => void;
  /** `?audiolog=1`: keep a structured music log in `window.__audioLog` (any build). */
  log?: boolean;
  /** Default: `navigator.getGamepads()`. Tests inject pads. */
  getGamepads?: () => ArrayLike<PadLike | null> | null;
}

export interface AudioSystem {
  /** For ExchangeSettings and the Settings tab. */
  readonly controls: SoundControls;
  /** From a gesture: creates/resumes the context and starts loading the runtime. */
  unlock(): void;
  /** Menu music on world select; `game` once the world is attached. */
  screen(s: 'menu' | 'game'): void;
  /** After the ZoneView exists; installs the animation sink. */
  attach(world: AudioAttach): void;
  /** After the first game frame: loads the boot and zone scopes. */
  startWorld(): void;
  /** Remembers the last interact target (portal sounds on the zone change it causes). */
  intent(i: Intent): void;
  /** Once per shown tick, after its visuals. */
  tick(events: readonly SimEvent[], now: number, shots: ShotTiming): void;
  /** Every drawn frame: listener, ambience, emitters, director clock. */
  frame(now: number): void;
  setPaused(paused: boolean): void;
  /** main.ts-only beats (low HP, kick). */
  ui(trigger: string, opts?: UiSoundOptions): void;
  /** The online chat channel (PM in, trade, friends). */
  chat(c: ChatOut, selfId?: string): void;
  /**
   * Call every frame: until the sound runs, a controller button press (a new press, not a held
   * one) tries to unlock it. Browsers may not count it as a gesture: then nothing happens and the
   * next click or key does it. Cheap, and a no-op once the context runs.
   */
  pollGamepads(): void;
  debug(): AudioDebug;
  /**
   * The AudioContext's state: `none` before the first gesture, then `suspended`, `running`,
   * `interrupted` (iOS) or `closed`. Cheap; for the controller sound hint (ui/settings.ts).
   */
  contextState(): string;
  /** Resolves when the runtime has loaded (true) or failed / is synth-only (false). Tests, QA. */
  ready(): Promise<boolean>;
}

const ERROR_LINES = 20;

function browserGamepads(): ArrayLike<PadLike | null> | null {
  const nav = globalThis.navigator as unknown as
    { getGamepads?: () => ArrayLike<PadLike | null> } | undefined;
  return nav?.getGamepads ? nav.getGamepads() : null;
}

function defaultWarn(msg: string): void {
  if (import.meta.env?.DEV) console.warn(`[audio] ${msg}`);
}

const BUS_OF: Readonly<Record<SoundChannel, BusId>> = {
  master: 'ui',
  music: 'music',
  ambience: 'ambience',
  sfx: 'sfx',
  voice: 'voice',
};

export function createAudioSystem(opts: AudioSystemOptions): AudioSystem {
  const warnOut = opts.warn ?? defaultWarn;
  const errors: string[] = [];
  const warned = new Set<string>();
  const warn = (msg: string) => {
    errors.push(msg);
    if (errors.length > ERROR_LINES) errors.shift();
    if (warned.has(msg)) return;
    warned.add(msg);
    try {
      warnOut(msg);
    } catch {
      // A warning must never throw.
    }
  };
  /** Runs `fn`, reporting (once per message) instead of throwing. */
  const guard = <T>(where: string, fn: () => T, fallback: T): T => {
    try {
      return fn();
    } catch (e) {
      warn(`${where} failed: ${e instanceof Error ? e.message : String(e)}`);
      return fallback;
    }
  };

  const engine = new AudioEngine({
    settings: loadAudioSettings(opts.storage),
    storage: opts.storage,
    makeContext: opts.makeContext,
    doc: opts.doc ?? null,
  });
  const sfx = new Sfx(engine);
  const loadRuntime =
    opts.loadRuntime ?? (() => import('./runtime').then((m) => m.createRuntime as CreateRuntime));
  const getGamepads = opts.getGamepads ?? browserGamepads;
  let padDown = false;
  let log: AudioLogEntry[] | null = null;
  if (opts.log) {
    log = [];
    try {
      (globalThis as unknown as { __audioLog?: AudioLogEntry[] }).__audioLog = log;
    } catch {
      // No global: the log is still in debug().
    }
  }

  let runtime: AudioRuntime | null = null;
  let status: AudioDebug['runtime'] = 'idle';
  let screenNow: 'menu' | 'game' = 'menu';
  let screenSet = false;
  let world: AudioAttach | null = null;
  let started = false;
  let readyPromise: Promise<boolean> | null = null;

  const start = (): Promise<boolean> => {
    if (readyPromise) return readyPromise;
    status = 'loading';
    readyPromise = loadRuntime()
      .then((create) => {
        const rt = create({ engine, sfx, warn, log });
        if (!rt) {
          status = 'synth-only';
          return false;
        }
        // Replay what happened while the chunk loaded. Each step is guarded on its own: one
        // failing replay must not throw the whole runtime away.
        const w = world;
        if (w) guard('attach', () => rt.attach(w), undefined);
        if (started) guard('startWorld', () => rt.startWorld(), undefined);
        if (screenSet) guard('screen', () => rt.screen(screenNow), undefined);
        runtime = rt;
        status = 'ready';
        return true;
      })
      .catch((e: unknown) => {
        status = 'synth-only';
        runtime = null;
        warn(
          `audio runtime unavailable, synth only: ${e instanceof Error ? e.message : String(e)}`,
        );
        return false;
      });
    return readyPromise;
  };
  // The context only exists after a gesture (the engine's own listeners or `unlock()`); the
  // runtime chunk and every sound file wait for it.
  engine.onContext(() => void start());

  const ui = (trigger: string, o?: UiSoundOptions) => {
    if (runtime) guard('ui', () => runtime!.ui(trigger, o), undefined);
  };
  // UI files call `uiSound()` (uiSound.ts); the facade plays them.
  setUiSoundSink((trigger, o) => ui(trigger, o));

  const controls: SoundControls = {
    get volume() {
      return engine.volume;
    },
    get muted() {
      return engine.muted;
    },
    step: AUDIO.volumeStep,
    setVolume: (v) => guard('setVolume', () => engine.setVolume(v), undefined),
    setMuted: (m) => guard('setMuted', () => engine.setMuted(m), undefined),
    onChange: (listener) => guard('onChange', () => void engine.onChange(listener), undefined),
    preview: (channel) =>
      guard(
        'preview',
        () => {
          engine.unlock();
          const ch = channel ?? 'master';
          if (runtime) runtime.preview(ch);
          else sfx.play('purchase', BUS_OF[ch]);
        },
        undefined,
      ),
    level: (channel) => guard('level', () => engine.level(channel), 1),
    setLevel: (channel, level) =>
      guard('setLevel', () => engine.setLevel(channel, level), undefined),
  };

  return {
    controls,
    unlock() {
      guard('unlock', () => engine.unlock(), undefined);
    },
    screen(s) {
      screenNow = s;
      screenSet = true;
      if (runtime) guard('screen', () => runtime!.screen(s), undefined);
    },
    attach(w) {
      world = w;
      if (runtime) guard('attach', () => runtime!.attach(w), undefined);
    },
    startWorld() {
      started = true;
      if (runtime) guard('startWorld', () => runtime!.startWorld(), undefined);
    },
    intent(i) {
      if (runtime) guard('intent', () => runtime!.intent(i), undefined);
    },
    tick(events, now, shots) {
      if (runtime) {
        guard('tick', () => runtime!.tick(events, now, shots), undefined);
        return;
      }
      // Legacy path: the synth cues for the local player's own events.
      guard(
        'tick (synth)',
        () => {
          for (const cue of cuesFor(events)) sfx.play(cue);
        },
        undefined,
      );
    },
    frame(now) {
      if (runtime) guard('frame', () => runtime!.frame(now), undefined);
    },
    setPaused(paused) {
      guard('setPaused', () => engine.setPaused(paused), undefined);
    },
    ui,
    chat(c, selfId) {
      if (runtime) guard('chat', () => runtime!.chat(c, selfId), undefined);
    },
    pollGamepads() {
      if (engine.running) {
        padDown = false;
        return;
      }
      guard(
        'pollGamepads',
        () => {
          const pads = getGamepads();
          let down = false;
          if (pads) {
            for (let i = 0; i < pads.length && !down; i++) {
              const b = pads[i]?.buttons;
              if (!b) continue;
              for (let j = 0; j < b.length; j++) {
                if (b[j]?.pressed) {
                  down = true;
                  break;
                }
              }
            }
          }
          // A new press only: resume() is not retried every frame while a button is held.
          if (down && !padDown) engine.unlock();
          padDown = down;
        },
        undefined,
      );
    },
    debug() {
      const base = {
        runtime: status,
        context: engine.context?.state ?? 'none',
        screen: screenNow,
        paused: engine.isPaused,
        errors: [...errors],
      };
      const empty = {
        state: 'silent' as MusicState,
        lowHealth: false,
        track: null,
        tracks: [],
        log: [],
        scopes: [],
        voices: 0,
        loops: 0,
        sounds: { total: 0, loaded: 0, pending: 0, idle: 0, failed: 0, planned: 0 },
        decodedSec: 0,
        region: null,
        indoor: false,
        emitters: [],
      };
      const rt = runtime ? guard('debug', () => runtime!.debug(), empty) : empty;
      return { ...base, ...rt };
    },
    contextState() {
      return guard('contextState', () => engine.context?.state ?? 'none', 'none');
    },
    ready() {
      return readyPromise ?? Promise.resolve(false);
    },
  };
}

/** The browser's AudioContext for the engine, re-exported for main.ts. */
export { browserEngineContext } from './engine';
