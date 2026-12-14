/**
 * Audio pass (mixer + engine robustness): the limiter values, duck envelopes (times, overlap,
 * keys), the voice-bus sidechain and heavy-impact ducks, voice stealing and bus activity,
 * shuffle bags and jitter, and the context lifecycle (unlock, iOS `interrupted`, hidden tab,
 * rejected or throwing resume/suspend, pause low-pass combined with the director's).
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { MIX, VOICES } from '../src/audio/config';
import { AudioEngine, type EngineContext, type EngineTimers } from '../src/audio/engine';
import { defaultAudioSettings } from '../src/audio/settings';
import type { BusId } from '../src/audio/types';
import { jitter, ShuffleBag, VoiceManager, type VoiceRequest } from '../src/audio/voices';
import {
  FakeAudioContext,
  FakeBiquad,
  FakeCompressor,
  FakeGain,
  fakeDoc,
  seededRand,
} from './audioFakes';

const db = (d: number) => 10 ** (d / 20);

function fakeTimers() {
  let next = 1;
  const pending = new Map<number, { fn: () => void; ms: number }>();
  const timers: EngineTimers = {
    setTimeout: (fn, ms) => {
      const id = next++;
      pending.set(id, { fn, ms });
      return id;
    },
    clearTimeout: (h) => void pending.delete(h as number),
  };
  return {
    timers,
    pending,
    flush() {
      for (const [id, t] of [...pending]) {
        pending.delete(id);
        t.fn();
      }
    },
  };
}

function setup(opts: { state?: string; ctx?: FakeAudioContext } = {}) {
  const ctx = opts.ctx ?? new FakeAudioContext({ state: opts.state });
  const doc = fakeDoc(false);
  const t = fakeTimers();
  let makes = 0;
  const engine = new AudioEngine({
    settings: defaultAudioSettings(),
    makeContext: () => {
      makes++;
      return ctx as unknown as EngineContext;
    },
    doc,
    timers: t.timers,
  });
  return { ctx, doc, engine, t, makes: () => makes };
}

const duckOf = (engine: AudioEngine, bus: BusId) =>
  (engine.bus(bus) as unknown as FakeGain).connections[0] as FakeGain;
const lowpassOf = (engine: AudioEngine) =>
  duckOf(engine, 'music').connections[0] as unknown as FakeBiquad;
const flushMicrotasks = () => new Promise<void>((r) => setTimeout(r, 0));

// Any unhandled rejection during these tests is a failure (a rejected resume must be caught).
const unhandled: unknown[] = [];
const onUnhandled = (e: unknown) => void unhandled.push(e);
/** Node's `process` (Vitest runs in Node; the tsconfig has no Node types). */
const proc = (
  globalThis as unknown as {
    process: {
      on(type: string, fn: (e: unknown) => void): void;
      off(type: string, fn: (e: unknown) => void): void;
    };
  }
).process;
beforeEach(() => {
  unhandled.length = 0;
  proc.on('unhandledRejection', onUnhandled);
});
afterEach(() => {
  proc.off('unhandledRejection', onUnhandled);
});

describe('mixer: limiter and duck envelopes', () => {
  it('applies every MIX.limiter value to the compressor', () => {
    const { engine } = setup();
    engine.unlock();
    const l = engine.limiterNode as unknown as FakeCompressor;
    expect(l.threshold.value).toBe(MIX.limiter.thresholdDb);
    expect(l.knee.value).toBe(MIX.limiter.kneeDb);
    expect(l.ratio.value).toBe(MIX.limiter.ratio);
    expect(l.attack.value).toBe(MIX.limiter.attackSec);
    expect(l.release.value).toBe(MIX.limiter.releaseSec);
  });

  it('ducks attack over 30 ms and release over 300 ms, with setTargetAtTime only', () => {
    const { ctx, engine } = setup();
    engine.unlock();
    const p = duckOf(engine, 'music').gain;
    ctx.advance(1);
    engine.duck('music', -6, { key: 'a' });
    expect(p.last('setTargetAtTime')).toMatchObject({ time: 1 });
    expect(p.last('setTargetAtTime')!.timeConstant).toBeCloseTo(MIX.duck.attackSec / 3);
    ctx.advance(0.5);
    engine.unduck('music', 'a');
    expect(p.last('setTargetAtTime')!.value).toBe(1);
    expect(p.last('setTargetAtTime')!.timeConstant).toBeCloseTo(MIX.duck.releaseSec / 3);
    // Overlapping ducks never step `.value` or use ramps that a cancel would cut in half.
    const methods = new Set(p.events.map((e) => e.method));
    expect([...methods].sort()).toEqual(['cancelScheduledValues', 'setTargetAtTime']);
    expect(p.value).toBe(1);
  });

  it('heavy impacts duck music −4 dB for 250 ms; a burst extends one duck instead of stacking', () => {
    const { ctx, engine } = setup();
    engine.unlock();
    const p = duckOf(engine, 'music').gain;
    ctx.advance(1);
    engine.heavyImpact();
    expect(engine.duckGainAt('music')).toBeCloseTo(db(MIX.ducks.heavyImpactMusicDb));
    const release = p.events.filter((e) => e.method === 'setTargetAtTime').at(-1)!;
    expect(release.time).toBeCloseTo(1 + MIX.duck.attackSec + MIX.ducks.heavyImpactHoldSec);
    expect(release.value).toBe(1);
    expect(release.timeConstant).toBeCloseTo(MIX.duck.releaseSec / 3);
    ctx.advance(0.1);
    engine.heavyImpact();
    engine.heavyImpact();
    expect(engine.duckKeys('music')).toEqual(['heavy_impact']);
    expect(engine.duckGainAt('music')).toBeCloseTo(db(MIX.ducks.heavyImpactMusicDb)); // not −8 dB
    expect(engine.duckGainAt('music', 1.1 + 0.03 + 0.25 - 0.01)).toBeLessThan(1);
    expect(engine.duckGainAt('music', 1.1 + 0.03 + 0.25 + 0.01)).toBe(1);
    // A future impact (projectile lands later) starts then.
    engine.heavyImpact(5);
    expect(engine.duckGainAt('music', 4.9)).toBe(1);
    expect(engine.duckGainAt('music', 5.1)).toBeCloseTo(db(MIX.ducks.heavyImpactMusicDb));
  });

  it('a held duck under a short one comes back to the held level, never to 1', () => {
    const { ctx, engine } = setup();
    engine.unlock();
    engine.duck('music', -10, { key: 'pause-like' });
    engine.heavyImpact();
    expect(engine.duckGainAt('music')).toBeCloseTo(db(-10)); // min(−10, −4)
    engine.duck('music', -30, { key: 'final', holdSec: 0.25 });
    expect(engine.duckGainAt('music')).toBeCloseTo(db(-30));
    ctx.advance(1);
    expect(engine.duckGainAt('music')).toBeCloseTo(db(-10));
    expect(engine.duckKeys('music')).toEqual(['pause-like']);
  });

  it('a scheduled unduck never extends a duck past its own end', () => {
    const { ctx, engine } = setup();
    engine.unlock();
    engine.duck('music', -6, { key: 'k', holdSec: 0.2 });
    engine.unduck('music', 'k', undefined, 5);
    ctx.advance(0.5);
    expect(engine.duckGainAt('music')).toBe(1);
    expect(engine.duckKeys('music')).toEqual([]);
  });

  it('the voice-bus sidechain ducks music −6 dB and holds through gaps between blips', () => {
    const { ctx, engine } = setup();
    engine.unlock();
    const voices = new VoiceManager(() => ctx.currentTime * 1000);
    voices.onBusActive((bus, active) => {
      if (bus === 'voice') engine.setVoiceActive(active);
    });
    const blip = (n: number) =>
      voices.start(
        { id: `blip${n}`, bus: 'voice', group: 'npc_speech', priority: 50, maxInstances: 4 },
        () => ({ stop: () => {} }),
      )!;
    const a = blip(1);
    const b = blip(2);
    expect(engine.duckGainAt('music')).toBeCloseTo(db(-6));
    expect(duckOf(engine, 'music').gain.last('setTargetAtTime')!.timeConstant).toBeCloseTo(
      MIX.duck.attackSec / 3,
    );
    voices.ended(a);
    expect(engine.duckKeys('music')).toEqual(['voice']); // one voice still on the bus
    voices.ended(b);
    // Released after a short hang, not at once.
    expect(engine.duckGainAt('music')).toBeCloseTo(db(-6));
    expect(engine.duckGainAt('music', ctx.currentTime + 0.3)).toBe(1);
    // The next blip inside the hang keeps the duck down (no pump).
    ctx.advance(0.1);
    blip(3);
    expect(engine.duckGainAt('music', ctx.currentTime + 0.3)).toBeCloseTo(db(-6));
  });
});

describe('mixer: pause, low-pass and the context lifecycle', () => {
  it('the pause low-pass takes the lower of 800 Hz and the director cutoff, and restores it', () => {
    const { engine } = setup();
    engine.unlock();
    const lp = lowpassOf(engine);
    engine.setMusicLowpass(MIX.lowpass.indoorHz, 0.5);
    engine.setPaused(true);
    expect(lp.frequency.target).toBe(MIX.lowpass.pauseHz);
    engine.setMusicLowpass(500, 0.4); // director goes lower while paused: it wins
    expect(lp.frequency.target).toBe(500);
    engine.setMusicLowpass(MIX.lowpass.lowHealthHz, 0.4); // higher than pause: pause wins
    expect(lp.frequency.target).toBe(MIX.lowpass.pauseHz);
    engine.setPaused(false);
    expect(lp.frequency.target).toBe(MIX.lowpass.lowHealthHz);
    expect(lp.frequency.last('setTargetAtTime')!.timeConstant).toBeCloseTo(MIX.duck.releaseSec / 3);
  });

  it('pause survives a hide and show; showing resumes the context the pause menu needs', () => {
    const { ctx, doc, engine, t } = setup();
    engine.unlock();
    engine.setPaused(true);
    doc.setHidden(true);
    t.flush();
    expect(ctx.state).toBe('suspended');
    doc.setHidden(false);
    expect(ctx.state).toBe('running');
    expect(duckOf(engine, 'music').gain.target).toBeCloseTo(db(MIX.ducks.pauseMusicDb));
    expect(lowpassOf(engine).frequency.target).toBe(MIX.lowpass.pauseHz);
  });

  it('touchend and pointerup unlock too (touch and pen activation)', () => {
    const { ctx, doc, engine } = setup({ state: 'suspended' });
    expect(doc.listenerCount('touchend')).toBe(1);
    expect(doc.listenerCount('pointerup')).toBe(1);
    doc.dispatch('touchend');
    expect(engine.context).toBe(ctx);
    expect(ctx.resumes).toBe(1);
    engine.dispose();
    expect(doc.listenerCount('touchend')).toBe(0);
    expect(doc.listenerCount('pointerup')).toBe(0);
  });

  it('a rejected resume is caught, keeps the context, and the next gesture retries', async () => {
    const ctx = new FakeAudioContext({ state: 'suspended' });
    let allow = false;
    ctx.resume = () => {
      ctx.resumes++;
      if (!allow) return Promise.reject(new Error('NotAllowedError'));
      ctx.state = 'running';
      return Promise.resolve();
    };
    const { doc, engine, makes } = setup({ ctx });
    doc.dispatch('pointerdown');
    await flushMicrotasks();
    expect(unhandled).toEqual([]);
    expect(engine.context).toBe(ctx);
    expect(engine.running).toBe(false);
    // Never ran: showing the tab does not try to resume without a gesture.
    doc.setHidden(true);
    doc.setHidden(false);
    expect(ctx.resumes).toBe(1);
    allow = true;
    doc.dispatch('keydown');
    await flushMicrotasks();
    expect(makes()).toBe(1);
    expect(ctx.resumes).toBe(2);
    expect(engine.running).toBe(true);
    expect(unhandled).toEqual([]);
  });

  it('a resume that throws or returns nothing (old WebKit) never drops or re-creates the context', async () => {
    const ctx = new FakeAudioContext({ state: 'suspended' });
    let mode: 'throw' | 'undefined' = 'throw';
    (ctx as unknown as { resume: () => unknown }).resume = () => {
      ctx.resumes++;
      if (mode === 'throw') throw new Error('InvalidStateError');
      ctx.state = 'running';
      return undefined;
    };
    const { engine, makes } = setup({ ctx });
    let heard = 0;
    engine.onContext(() => heard++);
    expect(() => engine.unlock()).not.toThrow();
    expect(engine.context).toBe(ctx);
    expect(engine.bus('master')).not.toBeNull();
    mode = 'undefined';
    engine.unlock();
    expect(makes()).toBe(1);
    expect(heard).toBe(1);
    expect(engine.running).toBe(true);
    await flushMicrotasks();
    expect(unhandled).toEqual([]);
  });

  it('a suspend that throws or rejects inside the hide timer never escapes', async () => {
    const { ctx, doc, engine, t } = setup();
    engine.unlock();
    ctx.suspend = () => {
      ctx.suspends++;
      throw new Error('boom');
    };
    doc.setHidden(true);
    expect(() => t.flush()).not.toThrow();
    doc.setHidden(false);
    ctx.suspend = () => {
      ctx.suspends++;
      return Promise.reject(new Error('closed'));
    };
    doc.setHidden(true);
    t.flush();
    await flushMicrotasks();
    expect(ctx.suspends).toBe(2);
    expect(unhandled).toEqual([]);
  });

  it('iOS interrupted: a touch resumes it while visible; showing the tab resumes it once it had run', () => {
    const { ctx, doc, engine } = setup();
    engine.unlock();
    ctx.state = 'interrupted';
    expect(engine.running).toBe(false);
    doc.dispatch('touchend');
    expect(ctx.resumes).toBe(1);
    expect(engine.running).toBe(true);

    doc.setHidden(true);
    ctx.state = 'interrupted'; // a call came in while the tab was hidden
    doc.dispatch('touchend'); // hidden: no resume
    expect(ctx.resumes).toBe(1);
    doc.setHidden(false);
    expect(ctx.resumes).toBe(2);
    expect(engine.running).toBe(true);
  });

  it('a failed build closes the half-made context and the next gesture builds a fresh one', () => {
    const broken = new FakeAudioContext();
    broken.createDynamicsCompressor = () => {
      throw new Error('no compressor');
    };
    const good = new FakeAudioContext();
    const made = [broken, good];
    const engine = new AudioEngine({
      settings: defaultAudioSettings(),
      makeContext: () => made.shift() as unknown as EngineContext,
    });
    let heard = 0;
    engine.onContext(() => heard++);
    engine.unlock();
    expect(engine.context).toBeNull();
    expect(broken.closed).toBe(true);
    expect(heard).toBe(0);
    engine.unlock();
    expect(engine.context).toBe(good);
    expect(heard).toBe(1);
  });
});

describe('mixer: voice limits and stealing', () => {
  const req = (over: Partial<VoiceRequest> = {}): VoiceRequest => ({
    id: 'sfx_mine_strike',
    bus: 'sfx',
    group: 'player',
    priority: 50,
    maxInstances: 2,
    source: 'self',
    ...over,
  });

  it('fades stolen voices over stealFadeSec, and only once the new sound has started', () => {
    let ms = 0;
    const vm = new VoiceManager(() => ms);
    const fades: number[] = [];
    const ok = () => ({ stop: (f: number) => void fades.push(f) });
    vm.start(req(), ok);
    ms += 100;
    vm.start(req(), ok);
    ms += 100;
    // Full per-sound pool, but the new sound fails to start: nothing is stolen.
    expect(vm.start(req(), () => null)).toBeNull();
    expect(vm.lastDrop).toBe('full');
    expect(fades).toEqual([]);
    expect(vm.count).toBe(2);
    ms += 100;
    expect(vm.start(req(), ok)).not.toBeNull();
    expect(fades).toEqual([VOICES.stealFadeSec]);
    expect(VOICES.stealFadeSec).toBeGreaterThanOrEqual(0.01);
    expect(VOICES.stealFadeSec).toBeLessThanOrEqual(0.02);
    expect(vm.count).toBe(2);
  });

  it('rapid repeats of one skilling sound neither stack past its cap nor retrigger inside the gap', () => {
    let ms = 0;
    const vm = new VoiceManager(() => ms);
    let started = 0;
    let stopped = 0;
    for (let i = 0; i < 40; i++) {
      vm.start(req(), () => {
        started++;
        return { stop: () => void stopped++ };
      });
      ms += 10; // every 10 ms: only one in four clears the 40 ms gap
    }
    expect(started).toBe(10);
    expect(vm.count).toBe(2);
    expect(stopped).toBe(8);
  });

  it('steals across pools at most one victim each, and never a higher priority', () => {
    let ms = 0;
    const vm = new VoiceManager(() => ms, {
      global: 3,
      bus: { sfx: 3 },
      group: { player: 2 },
      creatureVocal: 6,
    });
    const ok = () => ({ stop: () => {} });
    vm.start(req({ id: 'a', priority: 90 }), ok);
    ms += 50;
    vm.start(req({ id: 'b', priority: 40 }), ok);
    ms += 50;
    vm.start(req({ id: 'c', group: 'world', priority: 30 }), ok);
    ms += 50;
    // player group full (a, b): steals b (a outranks); bus and global then have room.
    const v = vm.start(req({ id: 'd', priority: 50 }), ok);
    expect(v).not.toBeNull();
    expect(vm.voices().map((x) => x.id)).toEqual(['a', 'c', 'd']);
    ms += 50;
    // Nothing at ≤ 20 in the player group: dropped.
    expect(vm.start(req({ id: 'e', priority: 20 }), ok)).toBeNull();
    expect(vm.lastDrop).toBe('full');
  });

  it('reports a bus going active and idle once per transition', () => {
    let ms = 0;
    const vm = new VoiceManager(() => ms);
    const log: string[] = [];
    vm.onBusActive((bus, active) => log.push(`${bus}:${active}`));
    const ok = () => ({ stop: () => {} });
    const a = vm.start(req({ id: 'x', bus: 'voice', group: 'npc_speech' }), ok)!;
    ms += 50;
    const b = vm.start(req({ id: 'y', bus: 'voice', group: 'npc_speech' }), ok)!;
    expect(vm.busCount('voice')).toBe(2);
    vm.ended(a);
    vm.ended(a); // twice is harmless
    vm.stopVoice(b, 0.01);
    expect(vm.busCount('voice')).toBe(0);
    expect(log).toEqual(['voice:true', 'voice:false']);
  });
});

describe('mixer: variation', () => {
  it('shuffle bags never repeat the last variant across a refill, for 2–6 variants and many seeds', () => {
    for (let n = 2; n <= 6; n++) {
      for (let seed = 1; seed <= 25; seed++) {
        const bag = new ShuffleBag(seededRand(seed));
        let prev = -1;
        const seen = new Set<number>();
        for (let i = 0; i < n * 30; i++) {
          const v = bag.next('id', n);
          expect(v).not.toBe(prev);
          expect(v).toBeGreaterThanOrEqual(0);
          expect(v).toBeLessThan(n);
          seen.add(v);
          prev = v;
        }
        expect(seen.size).toBe(n);
      }
    }
  });

  it('every bag holds each variant exactly once', () => {
    const bag = new ShuffleBag(seededRand(7));
    for (let round = 0; round < 20; round++) {
      const got = Array.from({ length: 4 }, () => bag.next('k', 4)).sort();
      expect(got).toEqual([0, 1, 2, 3]);
    }
    // A change in variant count starts a fresh bag in range.
    expect(bag.next('k', 2)).toBeLessThan(2);
  });

  it('jitter stays within ±6% for footsteps/impacts and reuses `out`', () => {
    const rand = seededRand(3);
    const out = { rate: 0, gainDb: 0 };
    for (let i = 0; i < 2000; i++) {
      const j = jitter(rand, 0.06, -3, 1.5, out);
      expect(j).toBe(out);
      expect(Math.abs(j.rate - 1)).toBeLessThanOrEqual(0.06);
      expect(Math.abs(j.gainDb + 3)).toBeLessThanOrEqual(1.5);
    }
    expect(jitter(() => 1, 0.03, 0).rate).toBeCloseTo(1.03);
    expect(jitter(() => 0, 0.03, 0).rate).toBeCloseTo(0.97);
  });
});
