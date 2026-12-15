/**
 * The audio facade and the lazy runtime (docs/audio/SOUND_ARCHITECTURE.md §2.14, §2.15, WP6):
 * the legacy synth path before the runtime loads, the runtime path after, exceptions never
 * escaping `tick`/`frame`/`ui`, and `planned` sounds (no files yet) falling back silently.
 */
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import { CUES } from '../src/audio/config';
import { createRuntimeWith, portalKind, soundCounts } from '../src/audio/runtime';
import manifestJson from '../src/audio/sound_manifest.json';
import {
  createAudioSystem,
  type AudioAttach,
  type AudioRuntime,
  type CreateRuntime,
  type RuntimeDeps,
} from '../src/audio/system';
import type { SoundManifest } from '../src/audio/types';
import { uiSound } from '../src/audio/uiSound';
import { emitAnim } from '../src/render/animEvents';
import type { GameState, SimEvent } from '../src/sim/state';
import { FakeAudioContext, fakeDoc, memoryStore } from './audioFakes';
import { content, newGame } from './helpers';

const MANIFEST = manifestJson as unknown as SoundManifest;
const NO_SHOTS = { flight: new Map<string, number>(), splashDelay: 0 };
const LEVEL_UP: SimEvent[] = [{ type: 'levelUp', skillId: 'mining', level: 2 }];

let errorSpy: MockInstance;
beforeEach(() => {
  errorSpy = vi.spyOn(console, 'error');
});
afterEach(() => {
  expect(errorSpy).not.toHaveBeenCalled();
  errorSpy.mockRestore();
});

/** A facade over a fake context; `runtime` decides what the lazy import yields. */
function system(runtime: () => Promise<CreateRuntime>) {
  const ctx = new FakeAudioContext();
  const warnings: string[] = [];
  const audio = createAudioSystem({
    storage: memoryStore(),
    makeContext: () => ctx as never,
    doc: fakeDoc() as never,
    loadRuntime: runtime,
    warn: (m) => warnings.push(m),
  });
  return { audio, ctx, warnings };
}

/** Every manifest file "bundled" at a fake URL whose fetch never settles (status: loading). */
function pendingLoader(manifest: SoundManifest = MANIFEST) {
  const urls: Record<string, string> = {};
  for (const s of manifest.sounds) for (const f of s.files) urls[f] = `fake:${f}`;
  return { urls, fetch: () => new Promise<never>(() => undefined) };
}

/** The real runtime with fake files and no menu timer (over `manifest` when given). */
const realRuntime =
  (
    onCreate?: (deps: RuntimeDeps) => void,
    manifest?: SoundManifest,
  ): (() => Promise<CreateRuntime>) =>
  () =>
    Promise.resolve((deps: RuntimeDeps) => {
      onCreate?.(deps);
      return createRuntimeWith(deps, {
        ...(manifest ? { manifest } : {}),
        loaderOptions: pendingLoader(manifest),
        setInterval: () => 0,
        clearInterval: () => undefined,
      });
    });

function world(state: GameState, extra: Partial<AudioAttach> = {}): AudioAttach {
  return {
    state,
    content: content(),
    positionOf: () => null,
    listener: () => ({ x: state.player.pos.x + 0.5, z: state.player.pos.y + 0.5, yawRad: 0 }),
    ...extra,
  };
}

describe('audio system: before the runtime', () => {
  it('plays the legacy cuesFor synth path and fetches nothing before a gesture', async () => {
    const load = vi.fn(() => new Promise<CreateRuntime>(() => undefined));
    const { audio, ctx } = system(load);
    // No gesture yet: no context, no runtime import, and a tick is silent but safe.
    audio.tick(LEVEL_UP, 0, NO_SHOTS);
    expect(load).not.toHaveBeenCalled();
    expect(audio.debug()).toMatchObject({ runtime: 'idle', context: 'none', state: 'silent' });

    audio.unlock();
    expect(load).toHaveBeenCalledTimes(1);
    expect(audio.debug().runtime).toBe('loading');
    audio.tick(LEVEL_UP, 0, NO_SHOTS);
    expect(ctx.made.oscillators).toBe(CUES.levelUp.length);
    // A second unlock does not import twice.
    audio.unlock();
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('stays on the synth path when the runtime fails to load or the manifest is invalid', async () => {
    const failed = system(() => Promise.reject(new Error('chunk 404')));
    failed.audio.unlock();
    expect(await failed.audio.ready()).toBe(false);
    expect(failed.audio.debug().runtime).toBe('synth-only');
    failed.audio.tick(LEVEL_UP, 0, NO_SHOTS);
    expect(failed.ctx.made.oscillators).toBe(CUES.levelUp.length);
    expect(failed.warnings.join()).toMatch(/chunk 404/);

    const invalid = system(() =>
      Promise.resolve((deps: RuntimeDeps) => createRuntimeWith(deps, { manifest: { bad: 1 } })),
    );
    invalid.audio.unlock();
    expect(await invalid.audio.ready()).toBe(false);
    invalid.audio.tick(LEVEL_UP, 0, NO_SHOTS);
    expect(invalid.ctx.made.oscillators).toBe(CUES.levelUp.length);
  });

  it('settings controls drive the engine and preview on the synth until the runtime is there', () => {
    const { audio, ctx } = system(() => new Promise(() => undefined));
    audio.controls.setVolume(0.8);
    audio.controls.setLevel?.('music', 0.3);
    expect(audio.controls.volume).toBe(0.8);
    expect(audio.controls.level?.('music')).toBe(0.3);
    audio.controls.preview('music');
    expect(ctx.made.oscillators).toBe(CUES.purchase.length);
  });
});

describe('audio system: the runtime path', () => {
  it('routes ticks, frames, UI and chat to the runtime, not to cuesFor', async () => {
    const calls: string[] = [];
    const fake: AudioRuntime = {
      screen: (s) => calls.push(`screen:${s}`),
      attach: () => calls.push('attach'),
      startWorld: () => calls.push('startWorld'),
      intent: () => calls.push('intent'),
      tick: () => calls.push('tick'),
      frame: () => calls.push('frame'),
      ui: (t) => calls.push(`ui:${t}`),
      chat: () => calls.push('chat'),
      preview: () => calls.push('preview'),
      debug: () => {
        throw new Error('not needed');
      },
    };
    const { audio, ctx } = system(() => Promise.resolve(() => fake));
    const { state } = newGame();
    // Called before the chunk arrives: replayed once it does, world first and screen last.
    audio.screen('game');
    audio.attach(world(state));
    audio.startWorld();
    audio.unlock();
    expect(await audio.ready()).toBe(true);
    expect(calls).toEqual(['attach', 'startWorld', 'screen:game']);
    calls.length = 0;

    audio.tick(LEVEL_UP, 0, NO_SHOTS);
    audio.frame(16);
    audio.ui('ui.hp_low');
    uiSound('ui.click');
    audio.chat({ ch: 'system', text: 'Bob has logged in.' });
    audio.intent({ type: 'walk', x: 1, y: 1 });
    expect(calls).toEqual(['tick', 'frame', 'ui:ui.hp_low', 'ui:ui.click', 'chat', 'intent']);
    expect(ctx.made.oscillators).toBe(0);
    // A runtime whose debug throws still gives a debug object.
    expect(audio.debug()).toMatchObject({ runtime: 'ready', state: 'silent', log: [] });
  });

  it('the real runtime: explore logged per zone, scopes, debug counts, planned sounds', async () => {
    const { audio } = system(realRuntime());
    const { state } = newGame();
    audio.screen('menu');
    audio.unlock();
    expect(await audio.ready()).toBe(true);
    // The title track's fetch never settles here: the director waits for it on the menu instead
    // of entering `menu` with nothing to play (tests/audio-robustness.test.ts covers the rest).
    expect(audio.debug().state).toBe('silent');

    audio.attach(world(state));
    audio.screen('game');
    audio.startWorld();
    audio.tick([], 0, NO_SHOTS);
    audio.frame(16);
    const d = audio.debug();
    expect(d.state).toBe('explore');
    expect(d.log.some((l) => /explore.*treasury|treasury.*explore/.test(l))).toBe(true);
    expect(d.scopes).toEqual(expect.arrayContaining(['boot', 'zone:zone_treasury']));
    expect(d.region).not.toBeNull();
    const planned = MANIFEST.sounds.filter((s) => s.files.length === 0).length;
    expect(d.sounds.total).toBe(MANIFEST.sounds.length);
    expect(d.sounds.planned).toBe(planned);
    expect(d.sounds.loaded + d.sounds.pending + d.sounds.idle + d.sounds.failed).toBe(
      MANIFEST.sounds.length - planned,
    );
    expect(d.sounds.pending).toBeGreaterThan(0);
    expect(d.voices).toBeGreaterThanOrEqual(0);
  });

  it('planned and unknown ids fall back silently (or to their synth cue for own sounds)', async () => {
    // Every shipped sound has files now, so turn a real one (no synth fallback) back into planned.
    const plannedEntry = { ...MANIFEST.sounds.find((s) => s.id === 'ui_pending')! };
    expect(plannedEntry.fallback).toBeUndefined();
    Object.assign(plannedEntry, { status: 'planned', files: [] });
    const manifest = {
      ...MANIFEST,
      sounds: MANIFEST.sounds.map((s) => (s.id === plannedEntry.id ? plannedEntry : s)),
    };
    let deps: RuntimeDeps | null = null;
    const { audio, ctx, warnings } = system(realRuntime((d) => (deps = d), manifest));
    const { state } = newGame();
    audio.attach(world(state));
    audio.screen('game');
    audio.unlock();
    await audio.ready();
    audio.ui(plannedEntry.triggers[0]);
    audio.ui('ui.no_such_sound');
    emitAnim({ kind: 'step', id: 'e999', x: 3.5, z: 3.5, running: false, motion: 'legs' });
    expect(ctx.made.oscillators).toBe(0);
    // Own sounds without a decoded file play their synth fallback (the level-up stinger).
    audio.tick(LEVEL_UP, 0, NO_SHOTS);
    expect(ctx.made.oscillators).toBe(CUES.levelUp.length);
    expect(deps).not.toBeNull();
    expect(warnings).toEqual([]);
  });
});

describe('audio system: exceptions never escape', () => {
  it('a runtime that throws everywhere is caught at the facade', async () => {
    const boom = () => {
      throw new Error('boom');
    };
    const fake: AudioRuntime = {
      screen: boom,
      attach: boom,
      startWorld: boom,
      intent: boom,
      tick: boom,
      frame: boom,
      ui: boom,
      chat: boom,
      preview: boom,
      debug: boom,
    };
    const { audio, warnings } = system(() => Promise.resolve(() => fake));
    audio.unlock();
    await audio.ready();
    const { state } = newGame();
    expect(() => {
      audio.screen('game');
      audio.attach(world(state));
      audio.startWorld();
      audio.intent({ type: 'walk', x: 1, y: 1 });
      audio.tick(LEVEL_UP, 0, NO_SHOTS);
      audio.frame(0);
      audio.ui('ui.click');
      uiSound('ui.click');
      audio.chat({ ch: 'system', text: 'x' });
      audio.controls.preview('sfx');
      audio.setPaused(true);
      audio.debug();
    }).not.toThrow();
    expect(warnings.length).toBeGreaterThan(0);
    expect(audio.debug().errors.at(-1)).toMatch(/boom/);
  });

  it('the real runtime survives a world whose callbacks throw', async () => {
    const { audio } = system(realRuntime());
    const { state } = newGame();
    audio.unlock();
    await audio.ready();
    audio.attach(
      world(state, {
        listener: () => {
          throw new Error('no view');
        },
        positionOf: () => {
          throw new Error('no view');
        },
        meleeStrike: () => {
          throw new Error('no view');
        },
      }),
    );
    audio.screen('game');
    const hits: SimEvent[] = [
      { type: 'attack', attackerId: 'player', targetId: 'e1', style: 'melee' } as SimEvent,
      { type: 'hitsplat', targetId: 'e1', damage: 3 } as SimEvent,
    ];
    expect(() => {
      audio.tick(hits, 0, NO_SHOTS);
      audio.frame(16);
      emitAnim({ kind: 'groundItem', id: 'g1', x: 1.5, z: 1.5 });
    }).not.toThrow();
  });
});

describe('runtime helpers', () => {
  it('maps every portal object to a portal sound', () => {
    const portals = [...content().objects.values()].filter((d) => d.role === 'portal');
    expect(portals.length).toBeGreaterThan(0);
    for (const d of portals) expect(portalKind(d.id), d.id).not.toBeNull();
    for (const d of portals) {
      const trigger = `world.portal.${portalKind(d.id)}`;
      expect(
        MANIFEST.sounds.some((s) => s.triggers.includes(trigger)),
        trigger,
      ).toBe(true);
    }
  });

  it('counts sounds by loader status', () => {
    const index = { entries: MANIFEST.sounds.slice(0, 5) } as never;
    const statuses = ['ready', 'loading', 'failed', 'idle', 'missing'] as const;
    let i = 0;
    expect(soundCounts(index, () => statuses[i++])).toEqual({
      total: 5,
      loaded: 1,
      pending: 1,
      failed: 1,
      idle: 1,
      planned: 1,
    });
  });
});
