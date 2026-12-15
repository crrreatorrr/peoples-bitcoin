/**
 * WP1: the sound manifest (parse, validate, hierarchical resolution) and the loader (URL map,
 * format choice, scopes, fetch queue, decode cache, failure policy).
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LOADER } from '../src/audio/config';
import {
  bundledAudioUrls,
  normaliseAudioKey,
  preferredFormat,
  SoundLoader,
  toUrlMap,
  type FetchResponseLike,
  type LoaderTimers,
} from '../src/audio/loader';
import { manifestProblems, parseManifest, variantFiles } from '../src/audio/manifest';
import manifestJson from '../src/audio/sound_manifest.json';
import type { ManifestEntry } from '../src/audio/types';
import { FakeAudioBuffer, FakeAudioContext } from './audioFakes';

const real = manifestJson as unknown as { version: 1; sounds: ManifestEntry[] };

function entry(over: Partial<ManifestEntry> & Pick<ManifestEntry, 'id'>): ManifestEntry {
  const n = over.variants ?? 1;
  const files =
    n === 1
      ? [`audio/sfx/${over.id}.ogg`, `audio/sfx/${over.id}.m4a`]
      : Array.from({ length: n }, (_, i) => {
          const s = String(i + 1).padStart(2, '0');
          return [`audio/sfx/${over.id}_${s}.ogg`, `audio/sfx/${over.id}_${s}.m4a`];
        }).flat();
  return {
    bus: 'sfx',
    group: 'player',
    files,
    variants: n,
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

const manifest = (sounds: ManifestEntry[]) => ({ version: 1 as const, sounds });

afterEach(() => vi.restoreAllMocks());

describe('sound manifest', () => {
  it('parses the real sound_manifest.json, planned entries included', () => {
    const warn = vi.fn();
    const index = parseManifest(real, warn);
    expect(manifestProblems(real)).toEqual([]);
    expect(warn).not.toHaveBeenCalled();
    expect(index).not.toBeNull();
    expect(index!.entries.length).toBe(real.sounds.length);
    for (const p of index!.entries.filter((e) => e.status === 'planned'))
      expect(index!.variants(p.id)).toEqual([]);
    // Every sound has files now; a real entry turned back into a planned one parses with none.
    const replanned = {
      ...real,
      sounds: real.sounds.map((s) =>
        s.id === 'ui_pending' ? { ...s, status: 'planned' as const, files: [] } : s,
      ),
    };
    const withPlanned = parseManifest(replanned, warn);
    expect(manifestProblems(replanned)).toEqual([]);
    expect(withPlanned!.entries.filter((e) => e.status === 'planned')).toHaveLength(1);
    expect(withPlanned!.variants('ui_pending')).toEqual([]);
    expect(warn).not.toHaveBeenCalled();
    expect(index!.byId.get('sfx_gun_pistol')!.variants).toBe(4);
    expect(index!.variants('sfx_gun_pistol')).toHaveLength(4);
    expect(index!.variants('mus_zone_treasury')).toEqual([
      { ogg: 'audio/music/mus_zone_treasury.ogg', m4a: 'audio/music/mus_zone_treasury.m4a' },
    ]);
    expect(index!.inScope('boot').length).toBeGreaterThan(50);
    // alsoScopes load in their extra zones too.
    expect(index!.inScope('zone:zone_academy').map((e) => e.id)).toContain('sfx_emit_water');
  });

  it('resolves triggers hierarchically, most specific first', () => {
    const index = parseManifest(real)!;
    expect(index.resolve('music.combat.zone_trenches')?.id).toBe('mus_combat_trenches');
    expect(index.resolve('music.combat.zone_academy')?.id).toBe('mus_combat_general');
    expect(index.resolve('combat.fire.gun_campaign_pistol.extra')?.id).toBe('sfx_gun_pistol');
    expect(index.resolve('no.such.trigger')).toBeNull();

    const own = parseManifest(
      manifest([
        entry({ id: 'sfx_cr_generic', triggers: ['creature.attack'] }),
        entry({ id: 'sfx_cr_sludge', triggers: ['creature.attack.sludge'] }),
      ]),
    )!;
    expect(own.resolve('creature.attack.sludge.enemy_sludge_mother')?.id).toBe('sfx_cr_sludge');
    expect(own.resolve('creature.attack.wizard.enemy_x')?.id).toBe('sfx_cr_generic');
    expect(own.resolve('creature')).toBeNull();
  });

  it('rejects duplicate ids, double-claimed triggers and prefix/bus mismatches', () => {
    const warn = vi.fn();
    const a = entry({ id: 'sfx_a' });
    expect(parseManifest(manifest([a, entry({ id: 'sfx_a', triggers: ['x'] })]), warn)).toBeNull();
    expect(parseManifest(manifest([a, entry({ id: 'sfx_b', triggers: ['t.sfx_a'] })]))).toBeNull();
    expect(parseManifest(manifest([entry({ id: 'mus_x', bus: 'sfx' })]))).toBeNull();
    expect(parseManifest(manifest([entry({ id: 'ui_x', bus: 'music' })]))).toBeNull();
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0][0]).toMatch(/duplicate id sfx_a/);
  });

  it('rejects broken shapes: variant/file counts, missing music metadata, bad status files', () => {
    const quiet = () => {};
    const bad = [
      entry({
        id: 'sfx_v',
        variants: 2,
        files: ['audio/sfx/sfx_v_01.ogg', 'audio/sfx/sfx_v_01.m4a'],
      }),
      entry({ id: 'sfx_pair', files: ['audio/sfx/sfx_pair.ogg', 'audio/sfx/sfx_other.m4a'] }),
      entry({ id: 'mus_nometa', bus: 'music' }),
      entry({ id: 'sfx_new', files: [] }),
      entry({ id: 'sfx_fb', fallback: 'kaboom' as never }),
      entry({ id: 'BAD id' }),
      entry({ id: 'sfx_scope', scope: 'nowhere' as never }),
    ];
    for (const b of bad) expect(parseManifest(manifest([b]), quiet), b.id).toBeNull();
    expect(parseManifest({ version: 2, sounds: [] }, quiet)).toBeNull();
    expect(parseManifest(null, quiet)).toBeNull();
    expect(parseManifest('nope', quiet)).toBeNull();
    // planned entries with no files are fine.
    expect(
      parseManifest(manifest([entry({ id: 'sfx_p', status: 'planned', files: [], variants: 3 })])),
    ).not.toBeNull();
  });

  it('groups variant files by their _NN suffix', () => {
    expect(variantFiles(entry({ id: 'sfx_x', variants: 2 }))).toEqual([
      { ogg: 'audio/sfx/sfx_x_01.ogg', m4a: 'audio/sfx/sfx_x_01.m4a' },
      { ogg: 'audio/sfx/sfx_x_02.ogg', m4a: 'audio/sfx/sfx_x_02.m4a' },
    ]);
  });
});

describe('URL map and format', () => {
  it('normalises glob keys to manifest paths', () => {
    expect(normaliseAudioKey('../assets/audio/sfx/x_01.ogg')).toBe('audio/sfx/x_01.ogg');
    expect(normaliseAudioKey('/src/assets/audio/ui/a.m4a')).toBe('audio/ui/a.m4a');
    expect(normaliseAudioKey('./audio/a.ogg')).toBe('audio/a.ogg');
    expect(toUrlMap({ '../assets/audio/ui/a.ogg': '/x/a-123.ogg', junk: 3 })).toEqual({
      'audio/ui/a.ogg': '/x/a-123.ogg',
    });
  });

  it('bundles every file the real manifest lists, as URLs', () => {
    const urls = bundledAudioUrls();
    const index = parseManifest(real)!;
    const missing = index.entries
      .flatMap((e) => e.files)
      .filter((f) => typeof urls[f] !== 'string');
    expect(missing).toEqual([]);
    expect(Object.keys(urls).every((k) => /^audio\/(music|ambience|sfx|ui)\//.test(k))).toBe(true);
  });

  it('picks ogg when Opus plays, else m4a', () => {
    expect(preferredFormat(() => 'probably')).toBe('ogg');
    expect(preferredFormat(() => 'maybe')).toBe('ogg');
    expect(preferredFormat(() => '')).toBe('m4a');
    expect(
      preferredFormat(() => {
        throw new Error('x');
      }),
    ).toBe('m4a');
  });
});

// ---- loader --------------------------------------------------------------------------------

function fakeTimers(): LoaderTimers & { flush(): void; pending: Map<number, () => void> } {
  let next = 1;
  const pending = new Map<number, () => void>();
  return {
    pending,
    setTimeout: (fn) => {
      const id = next++;
      pending.set(id, fn);
      return id;
    },
    clearTimeout: (h) => void pending.delete(h as number),
    flush() {
      for (const [id, fn] of [...pending]) {
        pending.delete(id);
        fn();
      }
    },
  };
}

interface FetchCall {
  url: string;
  resolve(ok?: boolean): void;
  reject(): void;
}

/** A fetch whose responses the test releases one by one. */
function controlledFetch() {
  const calls: FetchCall[] = [];
  const fetch = (url: string) =>
    new Promise<FetchResponseLike>((res, rej) => {
      calls.push({
        url,
        resolve: (ok = true) => res({ ok, arrayBuffer: () => Promise.resolve(new ArrayBuffer(8)) }),
        reject: () => rej(new Error('network')),
      });
    });
  return { calls, fetch };
}

const flush = () => new Promise((r) => setTimeout(r, 0));

function urlsFor(entries: readonly ManifestEntry[], skip: string[] = []): Record<string, string> {
  const out: Record<string, string> = {};
  for (const e of entries) {
    for (const f of e.files) if (!skip.includes(f)) out[f] = `/assets/${f.split('/').pop()}`;
  }
  return out;
}

function loaderSetup(
  sounds: ManifestEntry[],
  opts: {
    skip?: string[];
    format?: 'ogg' | 'm4a';
    ctx?: FakeAudioContext | null;
    saveData?: boolean;
    decodedMaxSec?: number;
  } = {},
) {
  const index = parseManifest(manifest(sounds))!;
  const f = controlledFetch();
  const timers = fakeTimers();
  const warn = vi.fn();
  let ctx: FakeAudioContext | null = opts.ctx === undefined ? new FakeAudioContext() : opts.ctx;
  const loader = new SoundLoader({
    index,
    urls: urlsFor(sounds, opts.skip),
    context: () => ctx as unknown as AudioContext | null,
    fetch: f.fetch,
    format: opts.format ?? 'ogg',
    saveData: opts.saveData ?? false,
    timers,
    warn,
    decodedMaxSec: opts.decodedMaxSec,
  });
  return {
    loader,
    calls: f.calls,
    timers,
    warn,
    setCtx: (c: FakeAudioContext) => (ctx = c),
  };
}

describe('SoundLoader', () => {
  it('loads a scope, ogg first, and reports ready', async () => {
    const { loader, calls } = loaderSetup([entry({ id: 'sfx_a', variants: 2 })]);
    expect(loader.status('sfx_a')).toBe('idle');
    loader.acquire('boot');
    expect(calls.map((c) => c.url)).toEqual(['/assets/sfx_a_01.ogg', '/assets/sfx_a_02.ogg']);
    expect(loader.status('sfx_a')).toBe('loading');
    calls[0].resolve();
    await flush();
    expect(loader.ready('sfx_a')).toBe(true);
    expect(loader.readyVariants('sfx_a')).toEqual([0]);
    expect(loader.buffer('sfx_a', 0)).toBeInstanceOf(FakeAudioBuffer);
    expect(loader.buffer('sfx_a', 1)).toBeNull();
  });

  it('uses m4a where Opus does not play', () => {
    const { loader, calls } = loaderSetup([entry({ id: 'sfx_a' })], { format: 'm4a' });
    loader.acquire('boot');
    expect(calls[0].url).toBe('/assets/sfx_a.m4a');
  });

  it('retries the other format once, then fails quietly with one DEV warning', async () => {
    const error = vi.spyOn(console, 'error');
    const { loader, calls, warn } = loaderSetup([entry({ id: 'sfx_a' })]);
    loader.acquire('boot');
    calls[0].reject();
    await flush();
    expect(calls.map((c) => c.url)).toEqual(['/assets/sfx_a.ogg', '/assets/sfx_a.m4a']);
    calls[1].resolve(false); // HTTP error
    await flush();
    expect(loader.status('sfx_a')).toBe('failed');
    expect(warn).toHaveBeenCalledTimes(1);
    expect(await loader.whenReady('sfx_a', 10)).toBe(false);
    expect(error).not.toHaveBeenCalled();
  });

  it('a decode failure retries the other format too', async () => {
    let decodes = 0;
    const ctx = new FakeAudioContext({
      decode: () => (++decodes === 1 ? new Error('bad data') : new FakeAudioBuffer(1)),
    });
    const error = vi.spyOn(console, 'error');
    const { loader, calls } = loaderSetup([entry({ id: 'sfx_a' })], { ctx });
    loader.acquire('boot');
    calls[0].resolve();
    await flush();
    expect(calls[1].url).toBe('/assets/sfx_a.m4a');
    calls[1].resolve();
    await flush();
    expect(loader.ready('sfx_a')).toBe(true);
    expect(error).not.toHaveBeenCalled();
  });

  it('never fetches a file that is not bundled, nor a planned entry', async () => {
    const { loader, calls } = loaderSetup(
      [
        entry({ id: 'sfx_gone' }),
        entry({ id: 'sfx_half' }),
        entry({ id: 'sfx_plan', status: 'planned', files: [] }),
      ],
      { skip: ['audio/sfx/sfx_gone.ogg', 'audio/sfx/sfx_gone.m4a', 'audio/sfx/sfx_half.ogg'] },
    );
    loader.acquire('boot');
    expect(calls.map((c) => c.url)).toEqual(['/assets/sfx_half.m4a']);
    expect(loader.status('sfx_gone')).toBe('missing');
    expect(loader.status('sfx_plan')).toBe('missing');
    expect(loader.hasFiles('sfx_gone')).toBe(false);
    expect(await loader.whenReady('sfx_gone')).toBe(false);
    expect(await loader.whenReady('sfx_plan')).toBe(false);
  });

  it('runs at most four fetches at once, ui/boot before zones, music last in a scope', async () => {
    const sounds = [
      entry({
        id: 'mus_zone_a',
        bus: 'music',
        group: 'zone',
        scope: 'zone:a',
        music: { bpm: 100, beatsPerBar: 4, bars: 8, loopSeconds: 20 },
      }),
      entry({ id: 'sfx_z1', scope: 'zone:a' }),
      entry({ id: 'sfx_z2', scope: 'zone:a' }),
      ...['b1', 'b2', 'b3', 'b4', 'b5'].map((id) => entry({ id: `sfx_${id}` })),
    ];
    const { loader, calls } = loaderSetup(sounds);
    loader.acquire('boot');
    loader.acquire('zone:a');
    expect(calls).toHaveLength(LOADER.maxParallel);
    expect(loader.stats().inflight).toBe(4);
    expect(loader.stats().queued).toBe(4);
    const started = () => calls.map((c) => c.url.replace('/assets/', '').replace('.ogg', ''));
    expect(started()).toEqual(['sfx_b1', 'sfx_b2', 'sfx_b3', 'sfx_b4']);
    for (let i = 0; i < 20 && calls.some((c) => !(c as { done?: boolean }).done); i++) {
      for (const c of calls) {
        if ((c as { done?: boolean }).done) continue;
        (c as { done?: boolean }).done = true;
        c.resolve();
      }
      await flush();
      expect(loader.stats().inflight).toBeLessThanOrEqual(4);
    }
    // The rest of boot, then the zone's sfx, then its music (listed first in the manifest).
    expect(started()).toEqual([
      'sfx_b1',
      'sfx_b2',
      'sfx_b3',
      'sfx_b4',
      'sfx_b5',
      'sfx_z1',
      'sfx_z2',
      'mus_zone_a',
    ]);
  });

  it('holds fetched bytes until the context exists, then decodes them', async () => {
    const { loader, calls, setCtx } = loaderSetup([entry({ id: 'sfx_a' })], { ctx: null });
    loader.acquire('boot');
    calls[0].resolve();
    await flush();
    expect(loader.stats().held).toBe(1);
    expect(loader.ready('sfx_a')).toBe(false);
    const ctx = new FakeAudioContext();
    setCtx(ctx);
    loader.contextReady();
    await flush();
    expect(ctx.made.decodes).toBe(1);
    expect(loader.ready('sfx_a')).toBe(true);
  });

  it('ref-counts scopes and unloads a released zone after the grace period', async () => {
    const { loader, calls, timers } = loaderSetup([entry({ id: 'sfx_z', scope: 'zone:a' })]);
    loader.acquire('zone:a');
    loader.acquire('zone:a');
    calls[0].resolve();
    await flush();
    expect(loader.ready('sfx_z')).toBe(true);
    loader.release('zone:a');
    expect(timers.pending.size).toBe(0);
    expect(loader.scopes()).toEqual(['zone:a']);
    loader.release('zone:a');
    expect(loader.scopes()).toEqual([]);
    expect(timers.pending.size).toBe(1);
    // Back within the grace period: nothing is dropped or refetched.
    loader.acquire('zone:a');
    expect(timers.pending.size).toBe(0);
    expect(calls).toHaveLength(1);
    loader.release('zone:a');
    timers.flush();
    expect(loader.ready('sfx_z')).toBe(false);
    expect(loader.status('sfx_z')).toBe('idle');
    expect(loader.stats().decodedSec).toBe(0);
    loader.acquire('zone:a');
    expect(calls).toHaveLength(2);
  });

  it('keeps a zone sound playing through its unload', async () => {
    const { loader, calls, timers } = loaderSetup([entry({ id: 'sfx_z', scope: 'zone:a' })]);
    loader.acquire('zone:a');
    calls[0].resolve();
    await flush();
    loader.markPlaying('sfx_z', 0, 1);
    loader.release('zone:a');
    timers.flush();
    expect(loader.ready('sfx_z')).toBe(true);
  });

  it('evicts least-recently-used buffers over the cap, sparing playing and acquired ones', async () => {
    // Each fake buffer is 1 s stereo = 1 stereo-second; cap 2.
    const sounds = ['a', 'b', 'c', 'd'].map((id) =>
      entry({ id: `sfx_${id}`, scope: `boss:${id}` }),
    );
    const { loader, calls } = loaderSetup(sounds, { decodedMaxSec: 2 });
    const load = async (id: string) => {
      loader.acquire(`boss:${id}`);
      calls.at(-1)!.resolve();
      await flush();
      loader.release(`boss:${id}`);
    };
    await load('a');
    await load('b');
    loader.markPlaying('sfx_a', 0, 1);
    loader.buffer('sfx_b'); // b used more recently than a, but a is playing
    loader.acquire('boss:c');
    calls.at(-1)!.resolve();
    await flush();
    // Over the cap: a is playing and c is acquired, so b goes.
    expect(['sfx_a', 'sfx_b', 'sfx_c'].map((id) => loader.ready(id))).toEqual([true, false, true]);
    loader.markPlaying('sfx_a', 0, -1);
    await load('d');
    // c and d are still acquired; a is the only one left to evict.
    expect(loader.ready('sfx_a')).toBe(false);
    expect(loader.stats().decodedSec).toBeLessThanOrEqual(2);
  });

  it('stops queued fetches for a released scope', () => {
    const sounds = ['a', 'b', 'c', 'd', 'e', 'f'].map((id) =>
      entry({ id: `sfx_${id}`, scope: 'zone:x' }),
    );
    const { loader, calls } = loaderSetup(sounds);
    loader.acquire('zone:x');
    expect(loader.stats().queued).toBe(2);
    loader.release('zone:x');
    expect(loader.stats().queued).toBe(0);
    expect(calls).toHaveLength(4);
  });

  it('whenReady loads on demand, ahead of the queue, and times out to false', async () => {
    const sounds = ['a', 'b', 'c', 'd', 'e'].map((id) =>
      entry({ id: `sfx_${id}`, scope: 'zone:x' }),
    );
    sounds.push(entry({ id: 'sfx_boss', scope: 'boss:x' }));
    const { loader, calls, timers } = loaderSetup(sounds);
    loader.acquire('zone:x');
    const p = loader.whenReady('sfx_boss', 5000);
    calls[0].resolve();
    await flush();
    expect(calls[4].url).toBe('/assets/sfx_boss.ogg');
    calls[4].resolve();
    expect(await p).toBe(true);
    const late = loader.whenReady('sfx_e', 5000);
    timers.flush();
    expect(await late).toBe(false);
  });

  it('the data saver skips music and beds but still loads sfx', () => {
    const sounds = [
      entry({
        id: 'mus_x',
        bus: 'music',
        group: 'zone',
        music: { bpm: 90, beatsPerBar: 4, bars: 8, loopSeconds: 20 },
      }),
      entry({ id: 'amb_x', bus: 'ambience', group: 'bed' }),
      entry({ id: 'sfx_x' }),
    ];
    const { loader, calls } = loaderSetup(sounds, { saveData: true });
    loader.acquire('boot');
    expect(calls.map((c) => c.url)).toEqual(['/assets/sfx_x.ogg']);
    loader.request('mus_x');
    expect(calls).toHaveLength(1);
  });

  it('never calls console.error and never rejects across failure paths', async () => {
    const error = vi.spyOn(console, 'error');
    const index = parseManifest(manifest([entry({ id: 'sfx_a' }), entry({ id: 'sfx_b' })]))!;
    const loader = new SoundLoader({
      index,
      urls: urlsFor(index.entries),
      context: () => {
        throw new Error('no context');
      },
      fetch: () => Promise.reject(new Error('offline')),
      format: 'ogg',
      saveData: false,
      warn: () => {},
    });
    loader.acquire('boot');
    expect(await loader.whenReady('sfx_a', 50)).toBe(false);
    await flush();
    expect(loader.status('sfx_b')).toBe('failed');
    const noFetch = new SoundLoader({
      index,
      urls: urlsFor(index.entries),
      context: () => null,
      fetch: () => {
        throw new Error('sync');
      },
      warn: () => {},
      format: 'ogg',
      saveData: false,
    });
    noFetch.acquire('boot');
    await flush();
    expect(noFetch.status('sfx_a')).toBe('failed');
    expect(error).not.toHaveBeenCalled();
  });
});
