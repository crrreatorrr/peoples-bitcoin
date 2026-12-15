/**
 * Audio pass (robustness + integration): the loader's decoded-memory cap when the acquired
 * scopes alone exceed it, the menu music on the first gesture, replay guards in the facade, and
 * the decode paths that must never become unhandled rejections or `console.error`.
 */
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from 'vitest';
import { SoundLoader, type FetchResponseLike } from '../src/audio/loader';
import { parseManifest } from '../src/audio/manifest';
import { createRuntimeWith, HEAVY_IMPACT_TRIGGERS, isHeavyImpact } from '../src/audio/runtime';
import manifestJson from '../src/audio/sound_manifest.json';
import {
  createAudioSystem,
  type AudioAttach,
  type AudioRuntime,
  type CreateRuntime,
  type RuntimeDeps,
} from '../src/audio/system';
import type { ManifestEntry, SoundManifest } from '../src/audio/types';
import type { GameState } from '../src/sim/state';
import { FakeAudioBuffer, FakeAudioContext, fakeDoc, memoryStore } from './audioFakes';
import { content, newGame } from './helpers';

const MANIFEST = manifestJson as unknown as SoundManifest;
const NO_SHOTS = { flight: new Map<string, number>(), splashDelay: 0 };

let errorSpy: MockInstance;
const rejections: unknown[] = [];
const onRejection = (e: unknown) => rejections.push(e);
/** Node's `process` (tests run in Node; the tsconfig has no Node types). */
const nodeProcess = (
  globalThis as unknown as {
    process: {
      on(ev: string, fn: (e: unknown) => void): void;
      off(ev: string, fn: (e: unknown) => void): void;
    };
  }
).process;
beforeEach(() => {
  errorSpy = vi.spyOn(console, 'error');
  rejections.length = 0;
  nodeProcess.on('unhandledRejection', onRejection);
});
afterEach(() => {
  nodeProcess.off('unhandledRejection', onRejection);
  expect(errorSpy).not.toHaveBeenCalled();
  expect(rejections).toEqual([]);
  errorSpy.mockRestore();
});

const flush = () => new Promise((r) => setTimeout(r, 0));

/** Fake "seconds" travel in the byte length: fetch returns `sec * 10` bytes, decode reads them. */
const SEC_SCALE = 10;
function sizedFetch(secondsOf: (url: string) => number) {
  const urls: string[] = [];
  const fetch = (url: string): Promise<FetchResponseLike> => {
    urls.push(url);
    const len = Math.max(1, Math.round(secondsOf(url) * SEC_SCALE));
    return Promise.resolve({ ok: true, arrayBuffer: () => Promise.resolve(new ArrayBuffer(len)) });
  };
  return { urls, fetch };
}
const sizedDecode = (b: ArrayBuffer) => new FakeAudioBuffer(b.byteLength / SEC_SCALE, 2);

function entry(over: Partial<ManifestEntry> & Pick<ManifestEntry, 'id'>): ManifestEntry {
  return {
    bus: 'sfx',
    group: 'player',
    files: [`audio/sfx/${over.id}.ogg`, `audio/sfx/${over.id}.m4a`],
    variants: 1,
    loop: false,
    priority: 50,
    maxInstances: 4,
    gainDb: 0,
    pitchJitter: 0.03,
    scope: 'boot',
    triggers: [`t.${over.id}`],
    status: 'new',
    ...over,
  };
}
const music = (id: string, scope: ManifestEntry['scope']) =>
  entry({
    id,
    scope,
    bus: 'music',
    group: 'zone',
    loop: true,
    music: { bpm: 90, beatsPerBar: 4, bars: 16, loopSeconds: 60 },
  });

/** Seconds per sound id, from a `/a/<id>.ogg` URL. */
function loaderWith(sounds: ManifestEntry[], seconds: Record<string, number>, cap: number) {
  const index = parseManifest({ version: 1, sounds })!;
  const urls: Record<string, string> = {};
  for (const e of sounds) for (const f of e.files) urls[f] = `/a/${f.split('/').pop()}`;
  const idOf = (url: string) => url.slice(3).replace(/\.(ogg|m4a)$/, '');
  const f = sizedFetch((url) => seconds[idOf(url)] ?? 1);
  const ctx = new FakeAudioContext({ decode: sizedDecode });
  const inUse = new Set<string>();
  const loader = new SoundLoader({
    index,
    urls,
    context: () => ctx as unknown as AudioContext,
    fetch: f.fetch,
    format: 'ogg',
    saveData: false,
    warn: () => {},
    decodedMaxSec: cap,
    inUse: () => inUse,
  });
  return { loader, fetched: f.urls, inUse, ctx };
}

async function settle(loader: SoundLoader): Promise<void> {
  for (let i = 0; i < 200; i++) {
    await flush();
    const s = loader.stats();
    if (s.inflight === 0 && s.queued === 0) return;
  }
}

describe('loader: the decoded-memory cap with acquired scopes over it', () => {
  // The playtest bug: boot (≈229 s: title + combat music + ~150 sfx) and zone:treasury (≈178 s)
  // are both acquired; the old eviction skipped acquired scopes, so decodedSec reached 406.
  const sounds = [
    music('mus_title', 'boot'),
    music('mus_combat_general', 'boot'),
    entry({ id: 'sfx_hit', scope: 'boot' }),
    entry({ id: 'sfx_step', scope: 'boot' }),
    music('mus_zone_a', 'zone:a'),
    entry({ id: 'amb_a', scope: 'zone:a', bus: 'ambience', group: 'bed', loop: true }),
    entry({ id: 'sfx_cr_a', scope: 'zone:a' }),
  ];
  const seconds = { mus_title: 60, mus_combat_general: 46, mus_zone_a: 64, amb_a: 30 };

  it('evicts idle music and bed loops of acquired scopes, LRU first, down to the cap', async () => {
    const { loader, inUse } = loaderWith(sounds, seconds, 150);
    loader.acquire('boot');
    await settle(loader);
    // The menu played the title; then the zone music starts and is in use.
    loader.buffer('mus_title');
    loader.acquire('zone:a');
    inUse.add('mus_zone_a');
    await settle(loader);
    expect(loader.stats().decodedSec).toBeLessThanOrEqual(150);
    // In use and one-shots stay; the least recently used idle loop went first.
    expect(loader.ready('mus_zone_a')).toBe(true);
    for (const id of ['sfx_hit', 'sfx_step', 'sfx_cr_a']) expect(loader.ready(id), id).toBe(true);
    expect(loader.ready('mus_combat_general')).toBe(false);
    expect(loader.ready('mus_title')).toBe(false);
  });

  it('never evicts a playing or in-use buffer, even if that leaves it over the cap', async () => {
    const { loader, inUse } = loaderWith(sounds, seconds, 50);
    loader.acquire('boot');
    loader.acquire('zone:a');
    inUse.add('mus_title');
    inUse.add('mus_zone_a');
    // The bed's voice holds it (player.loop marks it playing when its source starts).
    loader.markPlaying('amb_a', 0, 1);
    await settle(loader);
    loader.request('mus_combat_general');
    await settle(loader);
    expect(loader.ready('mus_title')).toBe(true);
    expect(loader.ready('mus_zone_a')).toBe(true);
    expect(loader.ready('amb_a')).toBe(true);
    // Over the cap with nothing evictable: it stops, it does not loop or refetch.
    expect(loader.stats().decodedSec).toBeGreaterThan(50);
  });

  it('an evicted loop comes back through whenReady, once, and is not evicted under its waiter', async () => {
    const { loader, fetched } = loaderWith(sounds, seconds, 100);
    loader.acquire('boot');
    loader.acquire('zone:a');
    await settle(loader);
    expect(loader.ready('mus_title')).toBe(false);
    const before = fetched.length;
    // The only candidate after it decodes is itself: it must survive for its waiter.
    let had: unknown = null;
    const ok = await loader.whenReady('mus_title', 5000).then((r) => {
      had = loader.buffer('mus_title');
      return r;
    });
    expect(ok).toBe(true);
    expect(had).not.toBeNull();
    await settle(loader);
    expect(fetched.length - before).toBe(1);
  });

  it('a released zone is evicted before any acquired loop', async () => {
    const { loader } = loaderWith(sounds, seconds, 150);
    loader.acquire('zone:a');
    await settle(loader);
    loader.release('zone:a');
    loader.acquire('boot');
    await settle(loader);
    // 203 s decoded: the released zone's 95 s are enough, so boot's music stays.
    expect(loader.stats().decodedSec).toBeLessThanOrEqual(150);
    expect(loader.ready('mus_title')).toBe(true);
    expect(loader.ready('mus_combat_general')).toBe(true);
  });
});

describe('loader: decode paths', () => {
  it('works with the callback-only decodeAudioData (old Safari) and never rejects', async () => {
    const index = parseManifest({
      version: 1,
      sounds: [entry({ id: 'sfx_a' }), entry({ id: 'sfx_b' })],
    })!;
    const ctx = {
      decodeAudioData(
        b: ArrayBuffer,
        ok?: (buf: AudioBuffer) => void,
        bad?: (e: unknown) => void,
      ): void {
        if (b.byteLength === 10) ok?.(new FakeAudioBuffer(1) as unknown as AudioBuffer);
        else bad?.(new Error('bad data'));
      },
    };
    const warn = vi.fn();
    const loader = new SoundLoader({
      index,
      urls: {
        'audio/sfx/sfx_a.ogg': '/a',
        'audio/sfx/sfx_b.ogg': '/b',
        'audio/sfx/sfx_b.m4a': '/b2',
      },
      context: () => ctx,
      fetch: (url) =>
        Promise.resolve({
          ok: true,
          arrayBuffer: () => Promise.resolve(new ArrayBuffer(url === '/a' ? 10 : 3)),
        }),
      format: 'ogg',
      saveData: false,
      warn,
    });
    loader.acquire('boot');
    await settle(loader);
    expect(loader.ready('sfx_a')).toBe(true);
    expect(loader.status('sfx_b')).toBe('failed');
    expect(warn).toHaveBeenCalledTimes(1);
  });

  it('a 404, then an aborted fetch on a zone change, settle quietly with no retry storm', async () => {
    const index = parseManifest({
      version: 1,
      sounds: [entry({ id: 'sfx_a', scope: 'zone:a' }), entry({ id: 'sfx_b', scope: 'zone:b' })],
    })!;
    const urls: Record<string, string> = {};
    for (const e of index.entries) for (const f of e.files) urls[f] = `/${f}`;
    const calls: string[] = [];
    let abort: ((e: unknown) => void) | null = null;
    const loader = new SoundLoader({
      index,
      urls,
      context: () => new FakeAudioContext() as unknown as AudioContext,
      fetch: (url) => {
        calls.push(url);
        if (url.includes('sfx_a'))
          return Promise.resolve({
            ok: false,
            arrayBuffer: () => Promise.reject(new Error('404')),
          });
        return new Promise((_r, rej) => (abort = rej));
      },
      format: 'ogg',
      saveData: false,
      warn: () => {},
    });
    loader.acquire('zone:a');
    await settle(loader);
    expect(loader.status('sfx_a')).toBe('failed');
    expect(calls.filter((u) => u.includes('sfx_a'))).toHaveLength(2); // ogg, then m4a once
    loader.acquire('zone:b');
    loader.release('zone:b');
    abort!(new DOMException('aborted', 'AbortError'));
    await flush();
    // Playing a failed id again never refetches.
    loader.request('sfx_a');
    expect(await loader.whenReady('sfx_a', 10)).toBe(false);
    expect(calls.filter((u) => u.includes('sfx_a'))).toHaveLength(2);
  });
});

// ── The facade and the real runtime ──────────────────────────────────────────────────────

function world(state: GameState): AudioAttach {
  return {
    state,
    content: content(),
    positionOf: () => null,
    listener: () => ({ x: state.player.pos.x + 0.5, z: state.player.pos.y + 0.5, yawRad: 0 }),
  };
}

/** The real runtime over the real manifest with sized fake files; `hold` ids never arrive. */
function realSystem(opts: { hold?: string[]; decodedMaxSec?: number } = {}) {
  const ctx = new FakeAudioContext({ decode: sizedDecode });
  const fetched: string[] = [];
  const urls: Record<string, string> = {};
  const idOfUrl = new Map<string, string>();
  for (const s of MANIFEST.sounds)
    for (const f of s.files) {
      urls[f] = `fake:${f}`;
      idOfUrl.set(`fake:${f}`, s.id);
    }
  const secondsOf = (id: string) => (id.startsWith('mus_') ? 60 : id.startsWith('amb_') ? 30 : 0.2);
  const fetch = (url: string): Promise<FetchResponseLike> => {
    fetched.push(url);
    const id = idOfUrl.get(url) ?? '';
    if (opts.hold?.includes(id)) return new Promise(() => undefined);
    const len = Math.round(secondsOf(id) * SEC_SCALE);
    return Promise.resolve({ ok: true, arrayBuffer: () => Promise.resolve(new ArrayBuffer(len)) });
  };
  const load = (): Promise<CreateRuntime> =>
    Promise.resolve((deps: RuntimeDeps) =>
      createRuntimeWith(deps, {
        loaderOptions: {
          urls,
          fetch,
          format: 'ogg',
          saveData: false,
          decodedMaxSec: opts.decodedMaxSec,
        },
        setInterval: () => 0,
        clearInterval: () => undefined,
      }),
    );
  const audio = createAudioSystem({
    storage: memoryStore(),
    makeContext: () => ctx as never,
    doc: fakeDoc() as never,
    loadRuntime: load,
    warn: () => {},
  });
  return { audio, ctx, fetched };
}

async function drain(audio: ReturnType<typeof createAudioSystem>): Promise<void> {
  for (let i = 0; i < 400; i++) {
    await flush();
    if (audio.debug().sounds.pending === 0) return;
  }
}

describe('menu music on the first gesture', () => {
  it('the title is fetched first, plays on the menu, and crossfades to the zone music', async () => {
    const { audio, fetched } = realSystem();
    const { state } = newGame();
    audio.screen('menu');
    // The first gesture (often the "Play offline" click itself).
    audio.unlock();
    expect(await audio.ready()).toBe(true);
    // Boot's first fetches start as the runtime is built; the title takes the next free slot,
    // ahead of the ~150 other boot sounds.
    expect(fetched.findIndex((u) => /mus_title\.ogg$/.test(u))).toBe(4);
    await drain(audio);
    // The menu screen's pump (a timer in the browser) runs the director.
    audio.screen('menu');
    expect(audio.debug().state).toBe('menu');
    expect(audio.debug().tracks).toContain('mus_title');

    // The world loads and starts: the director leaves the menu for the zone music.
    audio.attach(world(state));
    audio.screen('game');
    audio.startWorld();
    audio.tick([], 0, NO_SHOTS);
    audio.frame(16);
    const d = audio.debug();
    expect(d.state).toBe('explore');
    expect(d.log.join('\n')).toMatch(/menu[\s\S]*explore/);
    expect(d.tracks).not.toContain('mus_title');
  });

  it('a world that starts before the title arrives goes straight to explore', async () => {
    const { audio } = realSystem({ hold: ['mus_title'] });
    const { state } = newGame();
    audio.screen('menu');
    audio.unlock();
    await audio.ready();
    await flush();
    audio.screen('menu');
    expect(audio.debug().state).toBe('silent');
    audio.attach(world(state));
    audio.screen('game');
    audio.startWorld();
    audio.frame(16);
    expect(audio.debug().state).toBe('explore');
    expect(audio.debug().log.join('\n')).not.toMatch(/menu/);
  });
});

describe('the real runtime keeps decoded memory under the cap', () => {
  it('boot + start zone fully loaded stay under LOADER.decodedMaxSec, the playing track kept', async () => {
    const cap = 200;
    const { audio } = realSystem({ decodedMaxSec: cap });
    const { state } = newGame();
    audio.attach(world(state));
    audio.screen('game');
    audio.startWorld();
    audio.unlock();
    await audio.ready();
    audio.frame(16);
    await drain(audio);
    audio.frame(32);
    await drain(audio);
    const d = audio.debug();
    expect(d.decodedSec).toBeLessThanOrEqual(cap);
    expect(d.state).toBe('explore');
    expect(d.track).not.toBeNull();
    expect(d.tracks).toContain(d.track);
  });
});

describe('the facade replays guarded', () => {
  it('a runtime whose replayed attach throws is still used', async () => {
    const calls: string[] = [];
    const fake: AudioRuntime = {
      screen: (s) => calls.push(`screen:${s}`),
      attach: () => {
        throw new Error('attach boom');
      },
      startWorld: () => calls.push('startWorld'),
      intent: () => undefined,
      tick: () => calls.push('tick'),
      frame: () => undefined,
      ui: () => undefined,
      chat: () => undefined,
      preview: () => undefined,
      debug: () => {
        throw new Error('n/a');
      },
    };
    const ctx = new FakeAudioContext();
    const warnings: string[] = [];
    const audio = createAudioSystem({
      storage: memoryStore(),
      makeContext: () => ctx as never,
      doc: fakeDoc() as never,
      loadRuntime: () => Promise.resolve(() => fake),
      warn: (m) => warnings.push(m),
    });
    const { state } = newGame();
    audio.attach(world(state));
    audio.startWorld();
    audio.screen('game');
    audio.unlock();
    expect(await audio.ready()).toBe(true);
    expect(audio.debug().runtime).toBe('ready');
    audio.tick([], 0, NO_SHOTS);
    expect(calls).toEqual(['startWorld', 'screen:game', 'tick']);
    expect(warnings.join()).toMatch(/attach boom/);
    expect(ctx.made.oscillators).toBe(0);
  });

  it('settings reads never throw into the UI', () => {
    const audio = createAudioSystem({
      storage: memoryStore(),
      makeContext: () => null,
      doc: null,
      loadRuntime: () => new Promise(() => undefined),
      warn: () => {},
    });
    expect(() => audio.controls.level?.('music')).not.toThrow();
    expect(() => audio.controls.onChange(() => undefined)).not.toThrow();
  });
});

// ── Runtime wiring from the other areas: blips, ducks, previews, the log, the pad unlock ──────

type RuntimeOf = NonNullable<ReturnType<typeof createRuntimeWith>>;

/** The real runtime (fake files that never arrive) with its instance and deps captured. */
async function captured(opts: { log?: boolean; manifest?: SoundManifest } = {}) {
  const ctx = new FakeAudioContext();
  const urls: Record<string, string> = {};
  for (const s of (opts.manifest ?? MANIFEST).sounds)
    for (const f of s.files) urls[f] = `fake:${f}`;
  let rt: RuntimeOf | null = null;
  let deps: RuntimeDeps | null = null;
  const audio = createAudioSystem({
    storage: memoryStore(),
    makeContext: () => ctx as never,
    doc: fakeDoc() as never,
    log: opts.log,
    loadRuntime: () =>
      Promise.resolve((d: RuntimeDeps) => {
        deps = d;
        rt = createRuntimeWith(d, {
          ...(opts.manifest ? { manifest: opts.manifest } : {}),
          loaderOptions: { urls, fetch: () => new Promise<never>(() => undefined) },
          setInterval: () => 0,
          clearInterval: () => undefined,
        });
        return rt;
      }),
    warn: () => {},
  });
  const { state } = newGame();
  audio.attach(world(state));
  audio.screen('game');
  audio.unlock();
  await audio.ready();
  return { audio, ctx, state, rt: rt! as RuntimeOf, deps: deps! as RuntimeDeps };
}

describe('runtime: dialogue voice blips and the dialogue duck', () => {
  it('voices a line one blip per frame, ducks music while open, and stops on close', async () => {
    const { audio, state, rt, deps } = await captured();
    const played: string[] = [];
    const real = rt.player.play.bind(rt.player);
    rt.player.play = (c) => {
      played.push(c.trigger);
      return real(c);
    };
    audio.tick([], 0, NO_SHOTS);
    const npc = state.zone.npcs[0];
    state.player.dialogue = { npcId: npc.id, line: 0, lines: ['Hello there, how are you today?'] };
    audio.tick([], 1000, NO_SHOTS);
    expect(deps.engine.duckKeys('music')).toContain('dialogue');
    // Nothing voiced inside the tick: the frames drain the queue.
    expect(played.filter((t) => t.startsWith('voice.blip'))).toHaveLength(0);
    for (let t = 1000; t <= 1400; t += 16) audio.frame(t);
    const first = played.filter((t) => t.startsWith('voice.blip')).length;
    expect(first).toBeGreaterThan(1);

    state.player.dialogue = null;
    audio.tick([], 1416, NO_SHOTS);
    for (let t = 1416; t <= 4000; t += 16) audio.frame(t);
    expect(played.filter((t) => t.startsWith('voice.blip'))).toHaveLength(first);
    expect(deps.engine.duckKeys('music')).not.toContain('dialogue');
  });

  it('the menu screen cancels pending blips and the dialogue duck', async () => {
    const { audio, state, rt, deps } = await captured();
    let blips = 0;
    rt.player.play = (c) => (c.trigger.startsWith('voice.blip') && blips++, false);
    audio.tick([], 0, NO_SHOTS);
    state.player.dialogue = {
      npcId: state.zone.npcs[0].id,
      line: 0,
      lines: ['A long line to voice for a while.'],
    };
    audio.tick([], 100, NO_SHOTS);
    audio.screen('menu');
    expect(deps.engine.duckKeys('music')).not.toContain('dialogue');
    audio.screen('game');
    for (let t = 100; t <= 2000; t += 16) audio.frame(t);
    expect(blips).toBe(0);
  });
});

describe('runtime: heavy impacts and the voice sidechain', () => {
  it('knows the heavy triggers and their children only', () => {
    expect(isHeavyImpact('combat.explode')).toBe(true);
    expect(isHeavyImpact('combat.death.player')).toBe(true);
    expect(isHeavyImpact('boss.death.enemy_sludge_mother')).toBe(true);
    expect(isHeavyImpact('combat.exploded')).toBe(false);
    expect(isHeavyImpact('combat.death')).toBe(false);
    expect(isHeavyImpact('creature.death.sludge')).toBe(false);
  });

  it('a heavy impact that plays dips the music; one that does not play does not', async () => {
    const { rt, deps } = await captured();
    const heavy = vi.spyOn(deps.engine, 'heavyImpact');
    const play = (rt as unknown as { play(c: { trigger: string; delayMs?: number }): void }).play;
    rt.player.play = () => false;
    play.call(rt, { trigger: 'combat.explode' });
    expect(heavy).not.toHaveBeenCalled();
    rt.player.play = () => true;
    play.call(rt, { trigger: 'combat.explode', delayMs: 500 });
    play.call(rt, { trigger: 'combat.fire.gun_campaign_pistol' });
    expect(heavy).toHaveBeenCalledTimes(1);
    expect(heavy.mock.calls[0][0]).toBeCloseTo(deps.engine.now() + 0.5);
  });

  it('voice-bus activity drives the engine sidechain', async () => {
    const { rt, deps } = await captured();
    const side = vi.spyOn(deps.engine, 'setVoiceActive');
    const listeners = (
      rt.player.voices as unknown as { busListeners: Set<(b: string, a: boolean) => void> }
    ).busListeners;
    for (const fn of listeners) fn('sfx', true);
    expect(side).not.toHaveBeenCalled();
    for (const fn of listeners) fn('voice', true);
    for (const fn of listeners) fn('voice', false);
    expect(side.mock.calls).toEqual([[true], [false]]);
  });

  it('every heavy trigger is a real trigger in the manifest', () => {
    const claimed = new Set(MANIFEST.sounds.flatMap((x) => x.triggers));
    for (const t of HEAVY_IMPACT_TRIGGERS) expect(claimed.has(t), t).toBe(true);
  });

  it('a missing (planned) sound warns once per id in DEV, never console.error', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    // Every shipped sound has files now, so turn a real one back into a planned one.
    const planned = { ...MANIFEST.sounds.find((x) => x.id === 'sfx_node_ready')! };
    Object.assign(planned, { status: 'planned', files: [] });
    const manifest = {
      ...MANIFEST,
      sounds: MANIFEST.sounds.map((x) => (x.id === planned.id ? planned : x)),
    };
    const { rt } = await captured({ manifest });
    const play = (rt as unknown as { play(c: { trigger: string }): void }).play;
    play.call(rt, { trigger: planned.triggers[0] });
    play.call(rt, { trigger: planned.triggers[0] });
    const mine = warn.mock.calls.filter((c) => String(c[0]).includes(planned.id));
    expect(mine).toHaveLength(import.meta.env.DEV ? 1 : 0);
    warn.mockRestore();
  });
});

describe('runtime: the master preview', () => {
  it('goes to the master gain, so it is heard with Effects at 0', async () => {
    const { audio, ctx, deps } = await captured();
    audio.controls.setLevel?.('sfx', 0);
    const master = deps.engine.bus('master');
    const toMaster = () =>
      ctx.made.gains.filter((g) => g.connections.includes(master as unknown)).length;
    const before = toMaster();
    audio.controls.preview('master');
    expect(ctx.made.oscillators).toBeGreaterThan(0);
    expect(toMaster()).toBeGreaterThan(before);
  });
});

describe('?audiolog=1', () => {
  it('fills window.__audioLog with the flag, and only with it', async () => {
    const g = globalThis as unknown as { __audioLog?: unknown[] };
    delete g.__audioLog;
    const off = await captured();
    off.audio.tick([], 0, NO_SHOTS);
    off.audio.frame(16);
    expect(g.__audioLog).toBeUndefined();

    const on = await captured({ log: true });
    on.audio.startWorld();
    on.audio.tick([], 0, NO_SHOTS);
    on.audio.frame(16);
    on.audio.frame(32);
    const log = g.__audioLog as unknown as { from: string; to: string }[];
    expect(log.some((e) => e.to === 'explore')).toBe(true);
    // No duplicates from repeated frames.
    expect(log.filter((e) => e.to === 'explore')).toHaveLength(1);
    // Copies of the director's structured entries, not shared objects.
    const first = log[0] as unknown as { t: number; reason: string };
    expect(typeof first.t).toBe('number');
    expect(typeof first.reason).toBe('string');
    delete g.__audioLog;
  });
});

describe('controller unlock poll', () => {
  it('a new pad press unlocks; a held button does not retry; nothing once running', () => {
    const ctx = new FakeAudioContext({ state: 'suspended' });
    let made = 0;
    const pad = { buttons: [{ pressed: false }, { pressed: false }] };
    const audio = createAudioSystem({
      storage: memoryStore(),
      makeContext: () => (made++, ctx as never),
      doc: null,
      loadRuntime: () => new Promise(() => undefined),
      warn: () => {},
      getGamepads: () => [null, pad],
    });
    audio.pollGamepads();
    expect(made).toBe(0);
    pad.buttons[1].pressed = true;
    // Browsers may not resume from a pad press: the context stays suspended here.
    ctx.resume = () => Promise.reject(new Error('not allowed'));
    audio.pollGamepads();
    expect(made).toBe(1);
    expect(audio.contextState()).toBe('suspended');
    const unlock = vi.spyOn(audio, 'unlock');
    audio.pollGamepads(); // held: no retry
    pad.buttons[1].pressed = false;
    audio.pollGamepads();
    ctx.state = 'running';
    pad.buttons[0].pressed = true;
    audio.pollGamepads();
    expect(unlock).not.toHaveBeenCalled();
    expect(audio.contextState()).toBe('running');
  });

  it('a throwing Gamepad API is ignored', () => {
    const audio = createAudioSystem({
      storage: memoryStore(),
      makeContext: () => null,
      doc: null,
      loadRuntime: () => new Promise(() => undefined),
      warn: () => {},
      getGamepads: () => {
        throw new Error('policy');
      },
    });
    expect(() => audio.pollGamepads()).not.toThrow();
  });
});
