import { describe, expect, it } from 'vitest';
import { AUDIO, MIX } from '../src/audio/config';
import { AudioEngine, type EngineContext } from '../src/audio/engine';
import {
  channelLevel,
  defaultAudioSettings,
  levelToGain,
  loadAudioSettings,
  saveAudioSettings,
  withChannelLevel,
} from '../src/audio/settings';
import { FakeAudioContext, FakeGain, memoryStore } from './audioFakes';

const defaults = {
  volume: AUDIO.defaultVolume,
  muted: false,
  music: MIX.defaults.music,
  ambience: MIX.defaults.ambience,
  sfx: MIX.defaults.sfx,
  voice: MIX.defaults.voice,
};

describe('audio settings', () => {
  it('defaults every field on first run', () => {
    expect(defaultAudioSettings()).toEqual(defaults);
    expect(loadAudioSettings(memoryStore())).toEqual(defaults);
    expect(loadAudioSettings(null)).toEqual(defaults);
  });

  it('loads a pre-overhaul save with the new levels at their defaults', () => {
    const store = memoryStore({ [AUDIO.storageKey]: '{"volume":0.4,"muted":true}' });
    expect(loadAudioSettings(store)).toEqual({ ...defaults, volume: 0.4, muted: true });
  });

  it('saves the old top-level fields, so older clients still read volume and mute', () => {
    const store = memoryStore();
    saveAudioSettings(store, { ...defaults, volume: 0.3, music: 0.2 });
    const raw = JSON.parse(store.map.get(AUDIO.storageKey)!);
    expect(raw).toEqual({ ...defaults, volume: 0.3, music: 0.2 });
    expect(typeof raw.volume).toBe('number');
    expect(raw.muted).toBe(false);
    expect(loadAudioSettings(store)).toEqual({ ...defaults, volume: 0.3, music: 0.2 });
  });

  it('keeps fields it does not know when saving', () => {
    const store = memoryStore({ [AUDIO.storageKey]: '{"volume":0.4,"future":"x"}' });
    saveAudioSettings(store, { muted: true });
    expect(JSON.parse(store.map.get(AUDIO.storageKey)!)).toEqual({
      volume: 0.4,
      future: 'x',
      muted: true,
    });
  });

  it('clamps, rejects bad values and survives broken storage and bad JSON', () => {
    const odd = memoryStore({
      [AUDIO.storageKey]: '{"volume":7,"music":-1,"ambience":"loud","sfx":null,"muted":"yes"}',
    });
    expect(loadAudioSettings(odd)).toEqual({ ...defaults, volume: 1, music: 0 });
    for (const raw of ['{nope', '[1,2]', '"0.5"', 'null']) {
      expect(loadAudioSettings(memoryStore({ [AUDIO.storageKey]: raw })), raw).toEqual(defaults);
    }
    const broken = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('blocked');
      },
    };
    expect(loadAudioSettings(broken)).toEqual(defaults);
    expect(() => saveAudioSettings(broken, defaults)).not.toThrow();
  });

  it('gives voices their own level; an older save without one starts it at the Effects level', () => {
    const store = memoryStore();
    store.setItem(AUDIO.storageKey, JSON.stringify({ volume: 0.8, muted: false, sfx: 0.4 }));
    expect(loadAudioSettings(store).voice).toBe(0.4);
    store.setItem(AUDIO.storageKey, JSON.stringify({ volume: 0.8, sfx: 0.4, voice: 0.25 }));
    expect(loadAudioSettings(store).voice).toBe(0.25);
    expect(loadAudioSettings(null).voice).toBe(MIX.defaults.voice);
    expect(withChannelLevel(defaults, 'voice', 0.5)).toEqual({ ...defaults, voice: 0.5 });
    expect(channelLevel({ ...defaults, voice: 0.3 }, 'voice')).toBe(0.3);
  });

  it('sets one channel at a time, clamped and rounded to two decimals', () => {
    const s = withChannelLevel(defaults, 'music', 0.333333);
    expect(s.music).toBe(0.33);
    expect(withChannelLevel(defaults, 'master', 7).volume).toBe(1);
    expect(withChannelLevel(defaults, 'sfx', -2).sfx).toBe(0);
    expect(withChannelLevel(defaults, 'ambience', Number.NaN).ambience).toBe(defaults.ambience);
    expect(channelLevel(s, 'master')).toBe(defaults.volume);
    expect(channelLevel(s, 'music')).toBe(0.33);
  });

  it('uses a squared perceptual curve', () => {
    expect(levelToGain(0.5)).toBeCloseTo(0.25);
    expect(levelToGain(1)).toBe(1);
    expect(levelToGain(0)).toBe(0);
  });

  it('the engine persists every channel change and mute', () => {
    const store = memoryStore({ [AUDIO.storageKey]: '{"volume":0.4,"muted":true}' });
    const ctx = new FakeAudioContext();
    const engine = new AudioEngine({
      settings: loadAudioSettings(store),
      storage: store,
      makeContext: () => ctx as unknown as EngineContext,
    });
    let changes = 0;
    engine.onChange(() => changes++);
    engine.unlock();
    engine.setMuted(false);
    engine.setLevel('music', 0.25);
    engine.setLevel('ambience', 0.5);
    engine.setLevel('sfx', 0.75);
    engine.setLevel('voice', 0.5);
    engine.setVolume(0.3);
    expect(changes).toBe(6);
    expect(loadAudioSettings(store)).toEqual({
      volume: 0.3,
      muted: false,
      music: 0.25,
      ambience: 0.5,
      sfx: 0.75,
      voice: 0.5,
    });
    const music = engine.bus('music') as unknown as FakeGain;
    expect(music.gain.target).toBeCloseTo(0.0625);
    // Voices follow their own level now, not Effects; the ui bus still follows Effects.
    expect((engine.bus('voice') as unknown as FakeGain).gain.target).toBeCloseTo(0.25);
    expect((engine.bus('ui') as unknown as FakeGain).gain.target).toBeCloseTo(0.5625);
  });
});
