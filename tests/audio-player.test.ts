/**
 * The sound player (src/audio/player.ts): gain-node pooling and cleanup, variation on every play
 * path (shuffle bag and jitter), loop lifecycle edge cases, and the bus override for `playId`.
 */
import { describe, expect, it } from 'vitest';
import { SPATIAL } from '../src/audio/config';
import { AudioEngine, type EngineContext } from '../src/audio/engine';
import { parseManifest } from '../src/audio/manifest';
import { GainPool, SoundPlayer, type PlayerLoader } from '../src/audio/player';
import { defaultAudioSettings } from '../src/audio/settings';
import type { ManifestEntry } from '../src/audio/types';
import {
  FakeAudioBuffer,
  FakeAudioContext,
  type FakeBufferSource,
  type FakeGain,
  fakeDoc,
  seededRand,
} from './audioFakes';

function entry(over: Partial<ManifestEntry> & Pick<ManifestEntry, 'id'>): ManifestEntry {
  const variants = over.variants ?? 1;
  const files: string[] = [];
  for (let v = 1; v <= variants; v++) {
    const name = variants > 1 ? `${over.id}_0${v}` : over.id;
    files.push(`audio/sfx/${name}.ogg`, `audio/sfx/${name}.m4a`);
  }
  return {
    bus: 'sfx',
    group: 'player',
    files,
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

/** A loader where every listed variant is decoded; counts markPlaying per id. */
function fakeLoader(ready: Record<string, number[]>) {
  const playing = new Map<string, number>();
  const loader: PlayerLoader = {
    status: (id) => (ready[id]?.length ? 'ready' : id in ready ? 'idle' : 'missing'),
    hasFiles: (id) => id in ready,
    readyVariants: (id) => ready[id] ?? [],
    buffer: (id, v = 0) =>
      ready[id]?.includes(v) ? (new FakeAudioBuffer(0.5) as unknown as AudioBuffer) : null,
    markPlaying: (id, _v, d) => void playing.set(id, (playing.get(id) ?? 0) + d),
    request: () => {},
    whenReady: (id) => Promise.resolve(!!ready[id]?.length),
  };
  return { loader, playing };
}

const SOUNDS: ManifestEntry[] = [
  entry({ id: 'sfx_gun', triggers: ['combat.fire'] }),
  entry({ id: 'sfx_step', variants: 4, pitchJitter: 0.06, triggers: ['step.grass'] }),
  entry({ id: 'ui_tick', bus: 'ui', group: 'ui', triggers: ['ui.tick'], priority: 70 }),
  entry({
    id: 'stg_level_up',
    bus: 'music',
    group: 'stinger',
    triggers: ['stg.level_up'],
    music: { bpm: 120, beatsPerBar: 4, bars: null, loopSeconds: null },
  }),
  entry({
    id: 'sfx_emit_fire',
    bus: 'ambience',
    group: 'emitter',
    loop: true,
    variants: 2,
    triggers: ['amb.emit.fire'],
  }),
  entry({
    id: 'amb_wind',
    bus: 'ambience',
    group: 'bed',
    loop: true,
    pitchJitter: 0,
    triggers: ['amb.bed.wind'],
  }),
];

function setup(ready: Record<string, number[]>, opts: { unlock?: boolean } = {}) {
  const ctx = new FakeAudioContext();
  const engine = new AudioEngine({
    settings: defaultAudioSettings(),
    makeContext: () => ctx as unknown as EngineContext,
    doc: fakeDoc(false),
  });
  if (opts.unlock !== false) engine.unlock();
  const index = parseManifest({ version: 1, sounds: SOUNDS }, (m) => {
    throw new Error(m);
  })!;
  const { loader, playing } = fakeLoader(ready);
  let now = 0;
  const positions: Record<string, { x: number; z: number }> = { e1: { x: 13, z: 10 } };
  const player = new SoundPlayer({
    engine,
    index,
    loader,
    rand: seededRand(7),
    clock: () => now,
    positionOf: (id) => positions[id] ?? null,
  });
  player.frame({ x: 10, z: 10, yawRad: 0 });
  return {
    ctx,
    engine,
    player,
    playing,
    positions,
    advance: (ms: number) => (now += ms),
    /** Gains made after the engine's own bus graph. */
    gainsMade: () => ctx.made.gains.length,
  };
}

const lastSource = (ctx: FakeAudioContext): FakeBufferSource =>
  ctx.made.sources[ctx.made.sources.length - 1];
const gainOf = (src: FakeBufferSource) => src.connections[0] as FakeGain;

describe('SoundPlayer: node pooling and cleanup', () => {
  it('disconnects every node when a one-shot ends and reuses its gain for the next play', () => {
    const { ctx, player, playing, advance, gainsMade } = setup({ sfx_gun: [0] });
    expect(player.play({ trigger: 'combat.fire', where: { entityId: 'e1' } })).toBe(true);
    const first = lastSource(ctx);
    const gain = gainOf(first);
    const panner = ctx.made.panners[0];
    expect(playing.get('sfx_gun')).toBe(1);
    first.end();
    expect(first.disconnected).toBe(true);
    expect(gain.disconnected).toBe(true);
    expect(panner.disconnected).toBe(true);
    expect(playing.get('sfx_gun')).toBe(0);
    expect(player.voices.count).toBe(0);
    expect(player.gains.size).toBe(1);

    const before = gainsMade();
    advance(100);
    expect(player.play({ trigger: 'combat.fire', self: true })).toBe(true);
    const second = lastSource(ctx);
    expect(gainsMade()).toBe(before);
    expect(gainOf(second)).toBe(gain);
    // Reused clean: old automation cleared, only the new route connected.
    expect(gain.gain.last('cancelScheduledValues')).toBeDefined();
    expect(gain.connections).toHaveLength(1);
    expect(player.gains.size).toBe(0);
  });

  it("a finished voice's stop never touches the gain node another voice now uses", () => {
    const { ctx, player, advance } = setup({ sfx_gun: [0] });
    player.play({ trigger: 'combat.fire', self: true });
    const handle = player.voices.voices()[0].handle;
    const first = lastSource(ctx);
    first.end();
    advance(100);
    player.play({ trigger: 'combat.fire', self: true });
    const gain = gainOf(lastSource(ctx));
    const target = gain.gain.target;
    handle.stop(0.5);
    expect(gain.gain.target).toBe(target);
    expect(lastSource(ctx).stoppedAt).toBeNull();
  });

  it('a source that fails to start is not admitted and leaks nothing', () => {
    const { ctx, player, playing } = setup({ sfx_gun: [0] });
    const make = ctx.createBufferSource.bind(ctx);
    ctx.createBufferSource = () => {
      const src = make();
      src.start = () => {
        throw new Error('InvalidStateError');
      };
      return src;
    };
    expect(player.play({ trigger: 'combat.fire', self: true })).toBe(false);
    expect(player.voices.count).toBe(0);
    expect(playing.get('sfx_gun') ?? 0).toBe(0);
    expect(lastSource(ctx).disconnected).toBe(true);
    expect(player.gains.size).toBe(1);
  });

  it('loops return their gain to the pool when they end', () => {
    const { ctx, player, playing } = setup({ sfx_emit_fire: [0, 1] });
    const loop = player.loop('amb.emit.fire', { x: 12, z: 10 })!;
    const src = lastSource(ctx);
    expect(playing.get('sfx_emit_fire')).toBe(1);
    loop.stop(0.2);
    expect(player.gains.size).toBe(0);
    src.end();
    expect(src.disconnected).toBe(true);
    expect(ctx.made.panners[0].disconnected).toBe(true);
    expect(playing.get('sfx_emit_fire')).toBe(0);
    expect(player.gains.size).toBe(1);
  });

  it('the pool is capped, ignores double releases and empties on a new context', () => {
    const a = new FakeAudioContext() as unknown as EngineContext;
    const b = new FakeAudioContext() as unknown as EngineContext;
    const pool = new GainPool(2);
    const g1 = pool.acquire(a);
    const g2 = pool.acquire(a);
    const g3 = pool.acquire(a);
    pool.release(a, g1);
    pool.release(a, g1);
    pool.release(a, g2);
    pool.release(a, g3);
    expect(pool.size).toBe(2);
    // A node from another context is never handed out.
    const g4 = pool.acquire(b);
    expect([g1, g2, g3]).not.toContain(g4);
    expect(pool.size).toBe(0);
    pool.release(a, g1);
    expect(pool.size).toBe(0);
  });
});

describe('SoundPlayer: variation on every play path', () => {
  it('play, positional play and playId all draw from one shuffle bag and jitter each play', () => {
    const { ctx, player, advance } = setup({ sfx_step: [0, 1, 2, 3] });
    const rates = new Set<number>();
    for (let i = 0; i < 40; i++) {
      advance(100);
      const ok =
        i % 3 === 0
          ? player.play({ trigger: 'step.grass', self: true })
          : i % 3 === 1
            ? player.play({ trigger: 'step.grass', where: { x: 12, z: 10 } })
            : player.playId('sfx_step', { self: true });
      expect(ok).toBe(true);
      const src = lastSource(ctx);
      rates.add(src.playbackRate.value);
      expect(Math.abs(src.playbackRate.value - 1)).toBeLessThanOrEqual(0.06 + 1e-9);
      src.end();
    }
    // Every play got its own pitch.
    expect(rates.size).toBeGreaterThan(30);
  });

  it('never repeats a variant back to back, whichever path plays it', () => {
    const { player, advance } = setup({ sfx_step: [0, 1, 2, 3] });
    const picked: number[] = [];
    const bag = (player as unknown as { bag: { next(id: string, n: number): number } }).bag;
    const next = bag.next.bind(bag);
    bag.next = (id, n) => {
      const v = next(id, n);
      picked.push(v);
      return v;
    };
    for (let i = 0; i < 60; i++) {
      advance(100);
      if (i % 2) player.playId('sfx_step', { self: true });
      else player.play({ trigger: 'step.grass', where: { entityId: 'e1' } });
    }
    expect(picked).toHaveLength(60);
    for (let i = 1; i < picked.length; i++) expect(picked[i]).not.toBe(picked[i - 1]);
  });

  it('music and stingers play exactly as mixed: no pitch or gain jitter', () => {
    const { ctx, player } = setup({ stg_level_up: [0] });
    expect(player.play({ trigger: 'stg.level_up', self: true })).toBe(true);
    const src = lastSource(ctx);
    expect(src.playbackRate.value).toBe(1);
    expect(gainOf(src).gain.value).toBe(1);
  });

  it('loops take their variant from the shuffle bag and emitters get pitch jitter only', () => {
    const { ctx, player } = setup({ sfx_emit_fire: [0, 1], amb_wind: [0] });
    const bufferCalls: number[] = [];
    const p = player as unknown as { loader: PlayerLoader };
    const buffer = p.loader.buffer.bind(p.loader);
    p.loader.buffer = (id, v) => {
      if (id === 'sfx_emit_fire') bufferCalls.push(v ?? 0);
      return buffer(id, v);
    };
    player.loop('amb.emit.fire', { x: 11, z: 10 });
    player.loop('amb.emit.fire', { x: 12, z: 10 });
    expect(new Set(bufferCalls).size).toBe(2);
    for (const src of ctx.made.sources) {
      expect(Math.abs(src.playbackRate.value - 1)).toBeLessThanOrEqual(0.03 + 1e-9);
      expect(src.playbackRate.value).not.toBe(1);
      // The level is the one the owner sets, not jittered.
      expect(gainOf(src).gain.value).toBe(1);
    }
    player.loop('amb.bed.wind');
    expect(lastSource(ctx).playbackRate.value).toBe(1);
  });
});

describe('SoundPlayer: loop lifecycle', () => {
  it('a stopping loop keeps fading out: late setGain and setPosition are ignored', () => {
    const { ctx, player } = setup({ sfx_emit_fire: [0, 1] });
    const loop = player.loop('amb.emit.fire', { x: 12, z: 10 })!;
    const gain = gainOf(lastSource(ctx));
    loop.stop(1);
    expect(gain.gain.target).toBe(0);
    loop.setGain(0, 0.5);
    expect(gain.gain.target).toBe(0);
    const panner = ctx.made.panners[0];
    const events = panner.positionX.events.length;
    loop.setPosition(20, 20);
    expect(panner.positionX.events).toHaveLength(events);
  });

  it('a loop with no context to start on ends instead of hanging', () => {
    const { player } = setup({ sfx_emit_fire: [0, 1] }, { unlock: false });
    const loop = player.loop('amb.emit.fire', { x: 12, z: 10 })!;
    expect(loop.playing).toBe(false);
    expect(loop.done).toBe(true);
    expect(player.loopCount).toBe(0);
  });

  it('loops that follow an entity glide to its new position each frame', () => {
    const { ctx, player, positions } = setup({ sfx_emit_fire: [0, 1] });
    player.loop('amb.emit.fire', { entityId: 'e1' });
    positions.e1 = { x: 16, z: 11 };
    player.frame({ x: 10, z: 10, yawRad: 0 });
    const moved = ctx.made.panners[0].positionX.last('setTargetAtTime');
    expect(moved?.value).toBe(16);
    expect(moved?.timeConstant).toBe(SPATIAL.listenerTauSec);
    // An entity that is gone (or a bad position) leaves the loop where it was.
    delete positions.e1;
    player.frame({ x: 10, z: 10, yawRad: 0 });
    expect(ctx.made.panners[0].positionX.target).toBe(16);
  });
});

describe('SoundPlayer: stop fades', () => {
  it('fade to about −43 dB before the source stops (time constant fadeSec / 5), no click', () => {
    const { ctx, player } = setup({ sfx_gun: [0], sfx_emit_fire: [0, 1] });
    player.play({ trigger: 'combat.fire', self: true });
    const src = lastSource(ctx);
    player.voices.voices()[0].handle.stop(0.5);
    const fade = gainOf(src).gain.last('setTargetAtTime');
    expect(fade?.value).toBe(0);
    expect(fade?.timeConstant).toBeCloseTo(0.1);
    expect(src.stoppedAt).toBeCloseTo(0.5);
    // What is left when the source stops: e^-5, about −43 dB.
    expect(20 * Math.log10(Math.exp(-0.5 / fade!.timeConstant!))).toBeLessThan(-40);

    const loop = player.loop('amb.emit.fire', { x: 12, z: 10 })!;
    const loopSrc = lastSource(ctx);
    loop.stop(1);
    expect(gainOf(loopSrc).gain.last('setTargetAtTime')?.timeConstant).toBeCloseTo(0.2);
  });
});

describe('SoundPlayer: positional calls', () => {
  it('drops a non-self call whose entity has no position instead of centring it', () => {
    const { ctx, player, positions } = setup({ sfx_gun: [0] });
    delete positions.e1;
    expect(player.play({ trigger: 'combat.fire', where: { entityId: 'e1' } })).toBe(false);
    expect(player.play({ trigger: 'combat.fire', where: { x: NaN, z: 3 } })).toBe(false);
    expect(ctx.made.sources).toHaveLength(0);
    expect(player.voices.count).toBe(0);
  });

  it('ends a loop placed at an entity or point it cannot locate instead of centring it', () => {
    const { ctx, player, positions } = setup({ sfx_emit_fire: [0, 1], amb_wind: [0] });
    delete positions.e1;
    const atEntity = player.loop('amb.emit.fire', { entityId: 'e1' })!;
    const atBadPoint = player.loop('amb.emit.fire', { x: NaN, z: 4 })!;
    expect(atEntity.done).toBe(true);
    expect(atBadPoint.done).toBe(true);
    expect(ctx.made.sources).toHaveLength(0);
    // A loop with no `where` (a bed) is non-positional and plays.
    expect(player.loop('amb.bed.wind')!.playing).toBe(true);
  });

  it("still plays the local player's own call, centred, wherever its entity is", () => {
    const { ctx, player, positions } = setup({ sfx_gun: [0] });
    delete positions.e1;
    expect(player.play({ trigger: 'combat.fire', where: { entityId: 'e1' }, self: true })).toBe(
      true,
    );
    expect(ctx.made.panners).toHaveLength(0);
    // And a call with no `where` at all is simply non-positional.
    expect(player.playId('sfx_gun', { delayMs: 50 })).toBe(true);
  });
});

describe('SoundPlayer: playId on another bus', () => {
  it('plays through the voice manager on the given bus instead of building a source by hand', () => {
    const { ctx, engine, player, advance } = setup({ ui_tick: [0] });
    expect(player.playId('ui_tick', {}, { bus: 'music' })).toBe(true);
    expect(gainOf(lastSource(ctx)).connections).toEqual([engine.bus('music')]);
    expect(player.voices.voices()[0].bus).toBe('music');
    advance(100);
    expect(player.playId('ui_tick', {}, { bus: 'sfx' })).toBe(true);
    // The sfx bus itself, not an sfx group.
    expect(gainOf(lastSource(ctx)).connections).toEqual([engine.bus('sfx')]);
  });
});
