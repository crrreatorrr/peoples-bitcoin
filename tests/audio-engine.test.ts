/**
 * WP1: the audio engine (buses, limiter, levels, ducking, lifecycle), the voice manager and
 * variation, 3D panners and the listener, the engine-mode synth, and the sound player.
 */
import { describe, expect, it } from 'vitest';
import { CUES, MIX, SPATIAL, VARIATION, VOICES } from '../src/audio/config';
import { AudioEngine, type EngineContext, type EngineTimers } from '../src/audio/engine';
import { parseManifest } from '../src/audio/manifest';
import { SoundPlayer, type PlayerLoader } from '../src/audio/player';
import { defaultAudioSettings, levelToGain, type AudioSettings } from '../src/audio/settings';
import { Sfx } from '../src/audio/sfx';
import { forwardFromYaw, Spatializer, syncListener, wantsHrtf } from '../src/audio/spatial';
import type { BusId, ManifestEntry } from '../src/audio/types';
import {
  effectivePriority,
  jitter,
  ShuffleBag,
  VoiceManager,
  type VoiceHandle,
} from '../src/audio/voices';
import {
  FakeAudioBuffer,
  FakeAudioContext,
  FakeBiquad,
  FakeCompressor,
  FakeGain,
  FakeLegacyListener,
  FakeListener,
  fakeDoc,
  seededRand,
} from './audioFakes';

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
    /** Runs every pending timer. */
    flush() {
      for (const [id, t] of [...pending]) {
        pending.delete(id);
        t.fn();
      }
    },
  };
}

function setup(
  opts: {
    state?: string;
    settings?: Partial<AudioSettings>;
    hidden?: boolean;
    legacy?: boolean;
  } = {},
) {
  const ctx = new FakeAudioContext({ state: opts.state, legacyListener: opts.legacy });
  const doc = fakeDoc(opts.hidden ?? false);
  const t = fakeTimers();
  let makes = 0;
  const engine = new AudioEngine({
    settings: { ...defaultAudioSettings(), ...opts.settings },
    makeContext: () => {
      makes++;
      return ctx as unknown as EngineContext;
    },
    doc,
    timers: t.timers,
  });
  return { ctx, doc, engine, t, makes: () => makes };
}

const gainOf = (n: unknown) => (n as FakeGain).gain;
/** The duck gain node after a bus level. */
const duckOf = (engine: AudioEngine, bus: BusId) =>
  (engine.bus(bus) as unknown as FakeGain).connections[0] as FakeGain;

describe('AudioEngine', () => {
  it('builds the bus graph with a limiter before the destination', () => {
    const { ctx, engine } = setup();
    expect(engine.bus('master')).toBeNull();
    engine.unlock();
    const master = engine.bus('master') as unknown as FakeGain;
    const limiter = engine.limiterNode as unknown as FakeCompressor;
    expect(ctx.made.compressors).toEqual([limiter]);
    expect(master.connections).toEqual([limiter]);
    expect(limiter.connections).toEqual([ctx.destination]);
    expect(limiter.threshold.value).toBe(-6);
    expect(limiter.ratio.value).toBe(8);
    expect(limiter.knee.value).toBe(MIX.limiter.kneeDb);
    expect(limiter.attack.value).toBeLessThanOrEqual(0.005);
    expect(limiter.release.value).toBe(MIX.limiter.releaseSec);

    // ui goes straight to master; the others pass a duck gain first.
    expect((engine.bus('ui') as unknown as FakeGain).connections).toEqual([master]);
    for (const bus of ['ambience', 'sfx', 'voice'] as const) {
      expect(duckOf(engine, bus).connections, bus).toEqual([master]);
    }
    // music: level → duck → low-pass → high-shelf → master
    const lp = duckOf(engine, 'music').connections[0] as FakeBiquad;
    expect(lp.type).toBe('lowpass');
    expect(lp.frequency.value).toBe(MIX.lowpass.idleHz);
    const shelf = lp.connections[0] as FakeBiquad;
    expect(shelf.type).toBe('highshelf');
    expect(shelf.connections).toEqual([master]);
    // sfx groups feed the sfx bus level
    for (const g of ['player', 'enemy', 'boss', 'world'] as const) {
      expect((engine.group(g) as unknown as FakeGain).connections).toEqual([engine.bus('sfx')]);
    }
    expect(engine.input('sfx', 'enemy')).toBe(engine.group('enemy'));
    expect(engine.input('sfx', 'emitter')).toBe(engine.bus('sfx'));
    expect(engine.input('ui')).toBe(engine.bus('ui'));
  });

  it('applies levels on a squared curve with setTargetAtTime ramps; ui follows sfx, voice has its own', () => {
    const { ctx, engine } = setup({
      settings: { volume: 0.5, music: 0.6, ambience: 0.7, sfx: 0.9, voice: 0.9 },
    });
    engine.unlock();
    expect(gainOf(engine.bus('master')).target).toBeCloseTo(0.25);
    expect(gainOf(engine.bus('music')).target).toBeCloseTo(0.36);
    expect(gainOf(engine.bus('ambience')).target).toBeCloseTo(0.49);
    expect(gainOf(engine.bus('sfx')).target).toBeCloseTo(0.81);
    expect(gainOf(engine.bus('ui')).target).toBeCloseTo(0.81);
    expect(gainOf(engine.bus('voice')).target).toBeCloseTo(0.81);

    ctx.advance(1);
    engine.setVolume(0.8);
    const ev = gainOf(engine.bus('master')).last('setTargetAtTime')!;
    expect(ev.value).toBeCloseTo(levelToGain(0.8));
    expect(ev.time).toBe(1);
    expect(ev.timeConstant).toBe(MIX.volumeRampSec);
    // Never a `.value` step after the first build.
    expect(gainOf(engine.bus('master')).value).toBeCloseTo(0.25);

    engine.setLevel('sfx', 0.5);
    expect(gainOf(engine.bus('ui')).target).toBeCloseTo(0.25);
    expect(gainOf(engine.bus('voice')).target).toBeCloseTo(0.81);
    expect(engine.level('sfx')).toBe(0.5);
    engine.setLevel('voice', 0.5);
    expect(gainOf(engine.bus('voice')).target).toBeCloseTo(0.25);
  });

  it('mute ramps master to 0 and back; levels clamp', () => {
    const { engine } = setup();
    engine.unlock();
    engine.setMuted(true);
    expect(gainOf(engine.bus('master')).target).toBe(0);
    expect(engine.audible).toBe(false);
    engine.setMuted(false);
    expect(gainOf(engine.bus('master')).target).toBeCloseTo(0.25);
    engine.setVolume(7);
    expect(engine.volume).toBe(1);
    engine.setLevel('music', -1);
    expect(engine.level('music')).toBe(0);
  });

  it('creates the context once on unlock and resumes it when suspended or interrupted', () => {
    const { ctx, engine, makes } = setup({ state: 'suspended' });
    let heard = 0;
    engine.onContext(() => heard++);
    expect(engine.context).toBeNull();
    expect(engine.running).toBe(false);
    engine.unlock();
    engine.unlock();
    expect(makes()).toBe(1);
    expect(heard).toBe(1);
    expect(ctx.resumes).toBe(1);
    expect(engine.running).toBe(true);
    ctx.state = 'interrupted';
    expect(engine.running).toBe(false);
    engine.unlock();
    expect(ctx.resumes).toBe(2);
    // A listener added later hears about the existing context at once.
    engine.onContext(() => heard++);
    expect(heard).toBe(2);
  });

  it('unlocks from gesture listeners on the document, and survives no Web Audio', () => {
    const { ctx, doc, engine } = setup({ state: 'suspended' });
    expect(doc.listenerCount('pointerdown')).toBe(1);
    expect(doc.listenerCount('keydown')).toBe(1);
    doc.dispatch('pointerdown');
    expect(engine.context).toBe(ctx);
    expect(ctx.resumes).toBe(1);
    engine.dispose();
    expect(doc.listenerCount('pointerdown')).toBe(0);
    expect(doc.listenerCount('visibilitychange')).toBe(0);

    const none = new AudioEngine({ settings: defaultAudioSettings(), makeContext: () => null });
    expect(() => {
      none.unlock();
      none.setVolume(0.2);
      none.duck('music', -6);
      none.setPaused(true);
      none.setMusicLowpass(1200);
    }).not.toThrow();
    expect(none.running).toBe(false);
    expect(none.bus('sfx')).toBeNull();
  });

  it('hidden tab ramps master to 0 then suspends; visible resumes and ramps back', () => {
    const { ctx, doc, engine, t } = setup();
    engine.unlock();
    const master = gainOf(engine.bus('master'));
    doc.setHidden(true);
    expect(master.target).toBe(0);
    expect(master.last('setTargetAtTime')!.timeConstant).toBeCloseTo(MIX.hiddenRampSec / 3);
    expect(ctx.suspends).toBe(0);
    expect([...t.pending.values()][0].ms).toBe(MIX.hiddenRampSec * 1000);
    expect(engine.running).toBe(false);
    t.flush();
    expect(ctx.suspends).toBe(1);
    expect(ctx.state).toBe('suspended');

    doc.setHidden(false);
    expect(ctx.resumes).toBe(1);
    expect(ctx.state).toBe('running');
    expect(master.target).toBeCloseTo(0.25);
    expect(master.last('setTargetAtTime')!.timeConstant).toBeCloseTo(MIX.visibleRampSec / 3);
    expect(engine.running).toBe(true);
  });

  it('a quick hide and show cancels the pending suspend', () => {
    const { ctx, doc, engine, t } = setup();
    engine.unlock();
    doc.setHidden(true);
    doc.setHidden(false);
    expect(t.pending.size).toBe(0);
    t.flush();
    expect(ctx.suspends).toBe(0);
    expect(gainOf(engine.bus('master')).target).toBeCloseTo(0.25);
  });

  it('combines ducks by minimum, not by stacking, and replaces by key', () => {
    const { ctx, engine } = setup();
    engine.unlock();
    const duck = duckOf(engine, 'music');
    engine.duck('music', -3, { key: 'dialogue' });
    expect(duck.gain.target).toBeCloseTo(10 ** (-3 / 20));
    engine.duck('music', -10, { key: 'stinger' });
    expect(duck.gain.target).toBeCloseTo(10 ** (-10 / 20)); // min, not -13 dB
    expect(engine.duckGainAt('music')).toBeCloseTo(10 ** (-10 / 20));
    // Same key replaces.
    engine.duck('music', -4, { key: 'stinger' });
    expect(engine.duckGainAt('music')).toBeCloseTo(10 ** (-4 / 20));
    expect(engine.duckKeys('music').sort()).toEqual(['dialogue', 'stinger']);
    engine.unduck('music', 'stinger');
    expect(duck.gain.target).toBeCloseTo(10 ** (-3 / 20));
    engine.unduck('music', 'dialogue');
    expect(duck.gain.target).toBe(1);
    const last = duck.gain.last('setTargetAtTime')!;
    expect(last.timeConstant).toBeCloseTo(MIX.duck.releaseSec / 3);

    // A held duck schedules its own release, back to the remaining minimum.
    ctx.advance(2);
    engine.duck('music', -6, { key: 'long' });
    engine.duck('music', -30, { key: 'final', holdSec: 0.25, attackSec: 0.03 });
    const evs = duck.gain.events.filter((e) => e.method === 'setTargetAtTime');
    const tail = evs.slice(-2);
    expect(tail[0]).toMatchObject({ time: 2 });
    expect(tail[0].value).toBeCloseTo(10 ** (-30 / 20));
    expect(tail[1].time).toBeCloseTo(2 + 0.03 + 0.25);
    expect(tail[1].value).toBeCloseTo(10 ** (-6 / 20));
    ctx.advance(1);
    expect(engine.duckKeys('music')).toEqual(['long']);
  });

  it('never ducks ui; ducks sfx groups on their own node', () => {
    const { engine } = setup();
    engine.unlock();
    engine.duck('ui' as never, -20);
    expect(gainOf(engine.bus('ui')).target).toBeCloseTo(0.81);
    engine.duck('sfx.enemy', -12, { key: 'final' });
    expect(gainOf(engine.group('enemy')).target).toBeCloseTo(10 ** (-12 / 20));
    expect(gainOf(engine.group('player')).target).toBe(1);
  });

  it('pause ducks music and ambience and closes the music low-pass; unpause restores both', () => {
    const { engine } = setup();
    engine.unlock();
    const lp = duckOf(engine, 'music').connections[0] as FakeBiquad;
    engine.setMusicLowpass(MIX.lowpass.lowHealthHz, 0.4);
    expect(lp.frequency.target).toBe(MIX.lowpass.lowHealthHz);
    engine.setPaused(true);
    expect(engine.isPaused).toBe(true);
    expect(duckOf(engine, 'music').gain.target).toBeCloseTo(10 ** (MIX.ducks.pauseMusicDb / 20));
    expect(duckOf(engine, 'ambience').gain.target).toBeCloseTo(
      10 ** (MIX.ducks.pauseAmbienceDb / 20),
    );
    expect(lp.frequency.target).toBe(MIX.lowpass.pauseHz);
    engine.setPaused(false);
    expect(duckOf(engine, 'music').gain.target).toBe(1);
    expect(duckOf(engine, 'ambience').gain.target).toBe(1);
    expect(lp.frequency.target).toBe(MIX.lowpass.lowHealthHz);
  });

  it('applies ducks and a pause requested before the context existed', () => {
    const { engine } = setup();
    engine.setPaused(true);
    engine.unlock();
    expect(duckOf(engine, 'music').gain.target).toBeCloseTo(10 ** (MIX.ducks.pauseMusicDb / 20));
  });
});

describe('Sfx on the engine', () => {
  it('is silent until the engine unlocks, then plays one oscillator per note into the bus', () => {
    const { ctx, engine } = setup();
    const sfx = new Sfx(engine);
    expect(sfx.play('hit')).toBe(false);
    engine.unlock();
    expect(sfx.play('levelUp', 'ui')).toBe(true);
    expect(ctx.made.oscillators).toBe(CUES.levelUp.length);
    expect(ctx.made.started).toBe(CUES.levelUp.length);
    const noteGain = ctx.made.oscillatorNodes[0].connections[0] as FakeGain;
    expect(noteGain.connections).toEqual([engine.bus('ui')]);
  });

  it('keeps the same-cue gap, respects mute and delegates settings to the engine', () => {
    const { engine } = setup();
    let now = 1000;
    const sfx = new Sfx(engine, () => now);
    sfx.unlock();
    expect(engine.context).not.toBeNull();
    expect(sfx.play('hit')).toBe(true);
    expect(sfx.play('hit')).toBe(false);
    now += 70;
    expect(sfx.play('hit')).toBe(true);
    sfx.setMuted(true);
    expect(engine.muted).toBe(true);
    now += 100;
    expect(sfx.play('hit')).toBe(false);
    sfx.setMuted(false);
    sfx.setVolume(0.3);
    expect(engine.volume).toBe(0.3);
    expect(sfx.volume).toBe(0.3);
  });
});

describe('VoiceManager', () => {
  const handle = (log: string[], name: string): VoiceHandle => ({
    stop: () => log.push(`stop ${name}`),
  });

  it('caps each sound, stealing the oldest voice at ≤ priority', () => {
    let now = 0;
    const vm = new VoiceManager(() => now);
    const log: string[] = [];
    const req = { id: 'a', bus: 'sfx' as const, group: 'player', priority: 50, maxInstances: 2 };
    expect(vm.start({ ...req, source: '1' }, () => handle(log, '1'))).not.toBeNull();
    now += 100;
    expect(vm.start({ ...req, source: '2' }, () => handle(log, '2'))).not.toBeNull();
    now += 100;
    const third = vm.start({ ...req, source: '3' }, () => handle(log, '3'));
    expect(third).not.toBeNull();
    expect(log).toEqual(['stop 1']);
    expect(vm.voices().map((v) => v.id + v.startedAt)).toEqual(['a100', 'a200']);
    // A lower priority cannot steal: dropped.
    now += 100;
    expect(vm.start({ ...req, priority: 10, source: '4' }, () => handle(log, '4'))).toBeNull();
    expect(vm.lastDrop).toBe('full');
  });

  it('enforces group, bus and global caps', () => {
    let now = 0;
    const tick = () => (now += 50);
    const caps = { global: 6, bus: { sfx: 4, ui: 3 }, group: { enemy: 2 }, creatureVocal: 1 };
    const vm = new VoiceManager(() => now, caps);
    const log: string[] = [];
    const start = (id: string, extra: object = {}) => {
      tick();
      return vm.start(
        { id, bus: 'sfx', group: 'enemy', priority: 50, maxInstances: 9, ...extra },
        () => handle(log, id),
      );
    };
    start('e1');
    start('e2');
    start('e3'); // group cap 2: steals e1
    expect(log).toEqual(['stop e1']);
    start('w1', { group: 'world' });
    start('w2', { group: 'world' });
    start('w3', { group: 'world' }); // bus cap 4: steals the oldest sfx (e2)
    expect(log).toEqual(['stop e1', 'stop e2']);
    expect(vm.count).toBe(4);
    for (const u of ['u1', 'u2']) {
      tick();
      vm.start({ id: u, bus: 'ui', priority: 70, maxInstances: 2 }, () => handle(log, u));
    }
    expect(vm.count).toBe(6);
    tick();
    vm.start({ id: 'm1', bus: 'music', priority: 100, maxInstances: 1 }, () => handle(log, 'm1'));
    // global cap 6: the oldest of all (e3) goes
    expect(log.at(-1)).toBe('stop e3');
    expect(vm.count).toBe(6);
    // creature vocal sub-cap of 1
    const c1 = start('c1', { creatureVocal: true, priority: 95 });
    const c2 = start('c2', { creatureVocal: true, priority: 95 });
    expect(c1 && c2).toBeTruthy();
    expect(
      vm
        .voices()
        .filter((v) => v.creatureVocal)
        .map((v) => v.id),
    ).toEqual(['c2']);
  });

  it('drops the same id from the same source inside the gap, but not from another source', () => {
    let now = 0;
    const vm = new VoiceManager(() => now);
    const req = { id: 'step', bus: 'sfx' as const, priority: 30, maxInstances: 6 };
    const h = () => ({ stop() {} });
    expect(vm.start({ ...req, source: 'p1' }, h)).not.toBeNull();
    expect(vm.start({ ...req, source: 'p1' }, h)).toBeNull();
    expect(vm.lastDrop).toBe('gap');
    expect(vm.start({ ...req, source: 'p2' }, h)).not.toBeNull();
    now += VOICES.minGapMs;
    expect(vm.start({ ...req, source: 'p1' }, h)).not.toBeNull();
  });

  it('culls far sounds and lowers the priority of distant ones', () => {
    const vm = new VoiceManager(() => 0);
    const h = () => ({ stop() {} });
    expect(
      vm.start(
        { id: 'x', bus: 'sfx', priority: 60, maxInstances: 4, distance: SPATIAL.cullTiles + 1 },
        h,
      ),
    ).toBeNull();
    expect(vm.lastDrop).toBe('cull');
    expect(effectivePriority(60, null)).toBe(60);
    expect(effectivePriority(60, VOICES.farTiles)).toBe(60);
    expect(effectivePriority(60, VOICES.farTiles + 0.5)).toBe(60 - VOICES.farPenalty);
    const far = vm.start({ id: 'y', bus: 'sfx', priority: 60, maxInstances: 4, distance: 15 }, h);
    expect(far!.priority).toBe(50);
  });

  it('ended voices leave the pools; a failing start drops', () => {
    const vm = new VoiceManager(() => 0);
    const v = vm.start({ id: 'a', bus: 'ui', priority: 1, maxInstances: 1 }, () => ({ stop() {} }));
    vm.ended(v!);
    expect(vm.count).toBe(0);
    expect(
      vm.start({ id: 'b', bus: 'ui', priority: 1, maxInstances: 1 }, () => {
        throw new Error('no');
      }),
    ).toBeNull();
  });
});

describe('variation', () => {
  it('a shuffle bag never repeats a variant back to back across 1,000 plays', () => {
    for (const n of [2, 3, 4, 6]) {
      const bag = new ShuffleBag(seededRand(n));
      const counts = new Array(n).fill(0);
      let last = -1;
      for (let i = 0; i < 1000; i++) {
        const v = bag.next('id', n);
        expect(v).not.toBe(last);
        expect(v).toBeGreaterThanOrEqual(0);
        expect(v).toBeLessThan(n);
        counts[v]++;
        last = v;
      }
      // Round robin: each variant within one bag of an even share.
      for (const c of counts) expect(Math.abs(c - 1000 / n)).toBeLessThanOrEqual(1);
    }
    expect(new ShuffleBag(seededRand()).next('one', 1)).toBe(0);
  });

  it('jitters pitch within ±pitchJitter and gain within ±1.5 dB', () => {
    const rand = seededRand(7);
    let minR = Infinity;
    let maxR = -Infinity;
    let minG = Infinity;
    let maxG = -Infinity;
    for (let i = 0; i < 2000; i++) {
      const j = jitter(rand, 0.06, -4);
      minR = Math.min(minR, j.rate);
      maxR = Math.max(maxR, j.rate);
      minG = Math.min(minG, j.gainDb);
      maxG = Math.max(maxG, j.gainDb);
    }
    expect(minR).toBeGreaterThanOrEqual(0.94);
    expect(maxR).toBeLessThanOrEqual(1.06);
    expect(maxR - minR).toBeGreaterThan(0.1);
    expect(minG).toBeGreaterThanOrEqual(-4 - VARIATION.gainJitterDb);
    expect(maxG).toBeLessThanOrEqual(-4 + VARIATION.gainJitterDb);
    expect(maxG - minG).toBeGreaterThan(2.5);
  });
});

describe('spatial', () => {
  it('chooses HRTF for bosses and close important voices, equalpower otherwise, capped', () => {
    expect(wantsHrtf({ boss: true, distance: 15, priority: 10 })).toBe(true);
    expect(wantsHrtf({ distance: SPATIAL.hrtfTiles, priority: SPATIAL.hrtfMinPriority })).toBe(
      true,
    );
    expect(wantsHrtf({ distance: SPATIAL.hrtfTiles + 1, priority: 90 })).toBe(false);
    expect(wantsHrtf({ distance: 2, priority: SPATIAL.hrtfMinPriority - 1 })).toBe(false);

    const ctx = new FakeAudioContext();
    const sp = new Spatializer(ctx as unknown as EngineContext, 2);
    const a = sp.createPanner({ x: 1, z: 1, distance: 1, priority: 90 });
    const b = sp.createPanner({ x: 1, z: 1, distance: 1, priority: 90, boss: true });
    const c = sp.createPanner({ x: 1, z: 1, distance: 1, priority: 90, boss: true });
    expect([a.hrtf, b.hrtf, c.hrtf]).toEqual([true, true, false]);
    expect([a, b, c].map((p) => p.node.panningModel)).toEqual(['HRTF', 'HRTF', 'equalpower']);
    expect(sp.hrtfCount).toBe(2);
    a.release();
    a.release();
    expect(sp.hrtfCount).toBe(1);
    const d = sp.createPanner({ x: 1, z: 1, distance: 9, priority: 90 });
    expect(d.hrtf).toBe(false);
    const p = ctx.made.panners[0];
    expect(p.distanceModel).toBe('inverse');
    expect(p.refDistance).toBe(SPATIAL.refDistance);
    expect(p.maxDistance).toBe(SPATIAL.maxDistance);
    expect(p.rolloffFactor).toBe(SPATIAL.rolloffFactor);
    expect(p.positionX.target).toBe(1);
    // Manifest overrides (emitters).
    const e = sp.createPanner({
      x: 0,
      z: 0,
      distance: 1,
      priority: 90,
      override: { model: 'equalpower', refDistance: 1.5, maxDistance: 10, rolloffFactor: 1.2 },
    });
    expect(e.hrtf).toBe(false);
    expect(e.node.refDistance).toBe(1.5);
    expect(e.node.maxDistance).toBe(10);
  });

  it('places the listener with AudioParams, or with setPosition on old browsers', () => {
    const modern = new FakeListener();
    syncListener(modern as unknown as AudioListener, 10.5, 4.5, 0, 2);
    expect(modern.positionX.target).toBe(10.5);
    expect(modern.positionY.target).toBe(SPATIAL.listenerY);
    expect(modern.positionZ.target).toBe(4.5);
    expect(modern.positionX.last('setTargetAtTime')!.timeConstant).toBe(SPATIAL.listenerTauSec);
    expect(modern.forwardX.target).toBeCloseTo(0);
    expect(modern.forwardZ.target).toBeCloseTo(-1); // yaw 0 faces north (−z)
    expect(modern.upY.target).toBe(1);
    expect(modern.legacyPositions).toEqual([]);

    const old = new FakeLegacyListener();
    syncListener(old as unknown as AudioListener, 3, 7, Math.PI / 2, 0);
    expect(old.legacyPositions).toEqual([[3, SPATIAL.listenerY, 7]]);
    const [fx, fy, fz, ux, uy, uz] = old.legacyOrientations[0];
    expect([fx, fy, fz, ux, uy, uz].map((n) => Math.round(n * 1000) / 1000)).toEqual([
      -1, 0, -0, 0, 1, 0,
    ]);
    expect(forwardFromYaw(Math.PI).z).toBeCloseTo(1);
  });
});

// ---- SoundPlayer --------------------------------------------------------------------------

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

function fakeLoader(ready: Record<string, number[]>): PlayerLoader & { requested: string[] } {
  const requested: string[] = [];
  return {
    requested,
    status: (id) => (ready[id]?.length ? 'ready' : id in ready ? 'idle' : 'missing'),
    hasFiles: (id) => id in ready,
    readyVariants: (id) => ready[id] ?? [],
    buffer: (id, v = 0) =>
      ready[id]?.includes(v) ? (new FakeAudioBuffer(0.5) as unknown as AudioBuffer) : null,
    markPlaying: () => {},
    request: (id) => void requested.push(id),
    whenReady: (id) => Promise.resolve(!!ready[id]?.length),
  };
}

function playerSetup(ready: Record<string, number[]>) {
  const { ctx, engine } = setup();
  engine.unlock();
  const index = parseManifest({
    version: 1,
    sounds: [
      entry({ id: 'sfx_gun', triggers: ['combat.fire', 'combat.fire.gun'] }),
      entry({ id: 'sfx_hit', fallback: 'hit', triggers: ['combat.impact'] }),
      entry({ id: 'sfx_boss_slam', group: 'boss', triggers: ['boss.slam'], priority: 90 }),
      entry({
        id: 'ui_click',
        bus: 'ui',
        group: 'ui',
        files: ['audio/ui/ui_click.ogg', 'audio/ui/ui_click.m4a'],
        triggers: ['ui.click'],
        priority: 70,
      }),
      entry({
        id: 'sfx_emit_fire',
        bus: 'ambience',
        group: 'emitter',
        loop: true,
        triggers: ['amb.emit.fire'],
      }),
    ],
  })!;
  const loader = fakeLoader(ready);
  const sfx = new Sfx(engine);
  let now = 0;
  const positions: Record<string, { x: number; z: number }> = { e1: { x: 13, z: 10 } };
  const player = new SoundPlayer({
    engine,
    index,
    loader,
    sfx,
    rand: seededRand(3),
    clock: () => now,
    positionOf: (id) => positions[id] ?? null,
  });
  player.frame({ x: 10, z: 10, yawRad: 0 });
  return { ctx, engine, player, loader, advance: (ms: number) => (now += ms), positions };
}

describe('SoundPlayer', () => {
  it('resolves hierarchically and schedules a buffer source on the group bus', () => {
    const { ctx, engine, player } = playerSetup({ sfx_gun: [0] });
    expect(player.play({ trigger: 'combat.fire.gun.gun_campaign_pistol', delayMs: 250 })).toBe(
      true,
    );
    const src = ctx.made.sources[0];
    expect(src.startedAt).toBeCloseTo(0.25);
    expect(src.playbackRate.value).toBeGreaterThanOrEqual(0.97);
    expect(src.playbackRate.value).toBeLessThanOrEqual(1.03);
    const g = src.connections[0] as FakeGain;
    expect(g.connections).toEqual([engine.group('player')]);
    expect(player.play({ trigger: 'nothing.here' })).toBe(false);
  });

  it('pans positional calls through a PannerNode, but never the local player', () => {
    const { ctx, engine, player } = playerSetup({ sfx_gun: [0], sfx_boss_slam: [0] });
    expect(player.play({ trigger: 'combat.fire', where: { entityId: 'e1' } })).toBe(true);
    expect(ctx.made.panners).toHaveLength(1);
    expect(ctx.made.panners[0].positionX.target).toBe(13);
    expect(ctx.made.panners[0].connections).toEqual([engine.group('player')]);
    expect(player.play({ trigger: 'combat.fire', where: { entityId: 'e1' }, self: true })).toBe(
      true,
    );
    expect(ctx.made.panners).toHaveLength(1);
    // Boss sounds use HRTF.
    player.play({ trigger: 'boss.slam', where: { x: 25, z: 10 } });
    expect(ctx.made.panners[1].panningModel).toBe('HRTF');
    // Beyond the cull distance nothing starts.
    expect(player.play({ trigger: 'boss.slam', where: { x: 40, z: 10 } })).toBe(false);
  });

  it('plays the synth fallback only for the local player, and asks the loader for the file', () => {
    const { ctx, engine, player, loader } = playerSetup({ sfx_hit: [] });
    expect(player.play({ trigger: 'combat.impact', where: { entityId: 'e1' } })).toBe(false);
    expect(ctx.made.oscillators).toBe(0);
    expect(player.play({ trigger: 'combat.impact', self: true })).toBe(true);
    expect(ctx.made.oscillators).toBe(CUES.hit.length);
    const noteGain = ctx.made.oscillatorNodes[0].connections[0] as FakeGain;
    expect(noteGain.connections).toEqual([engine.group('player')]);
    expect(loader.requested).toContain('sfx_hit');
  });

  it('returns false while the context is suspended or the tab hidden', () => {
    const { ctx, player } = playerSetup({ sfx_gun: [0] });
    ctx.state = 'suspended';
    expect(player.play({ trigger: 'combat.fire', self: true })).toBe(false);
  });

  it('plays repeated UI presses at the repeat priority', () => {
    const { player, advance } = playerSetup({ ui_click: [0] });
    player.play({ trigger: 'ui.click' });
    advance(100);
    player.play({ trigger: 'ui.click' });
    expect(player.voices.voices().map((v) => v.priority)).toEqual([70, VOICES.priority.uiRepeat]);
  });

  it('loops follow their position, fade, and leave the voice pool when stopped', async () => {
    const { ctx, player, positions } = playerSetup({ sfx_emit_fire: [0] });
    const loop = player.loop('amb.emit.fire', { entityId: 'e1' }, { fadeInSec: 1 })!;
    expect(loop.playing).toBe(true);
    const src = ctx.made.sources[0];
    expect(src.loop).toBe(true);
    const gain = src.connections[0] as FakeGain;
    expect(gain.gain.target).toBe(1);
    positions.e1 = { x: 15, z: 12 };
    player.frame({ x: 10, z: 10, yawRad: 0 });
    expect(ctx.made.panners[0].positionX.target).toBe(15);
    loop.setGain(-6, 0.5);
    expect(gain.gain.target).toBeCloseTo(10 ** (-6 / 20));
    expect(player.voices.count).toBe(1);
    loop.stop(0.5);
    expect(gain.gain.target).toBe(0);
    expect(src.stoppedAt).toBeCloseTo(0.5);
    expect(player.voices.count).toBe(0);
    expect(player.loopCount).toBe(0);
    // A planned (file-less) entry gives no loop.
    expect(player.loop('amb.nothing')).toBeNull();
  });
});
