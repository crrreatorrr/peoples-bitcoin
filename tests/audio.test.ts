import { describe, expect, it } from 'vitest';
import { AUDIO, CUES, MIX, type CueId } from '../src/audio/config';
import { cuesFor } from '../src/audio/cues';
import { AudioEngine, type EngineContext } from '../src/audio/engine';
import { defaultAudioSettings, loadAudioSettings, type SettingsStore } from '../src/audio/settings';
import * as sfxModule from '../src/audio/sfx';
import { Sfx } from '../src/audio/sfx';
import type { SimEvent } from '../src/sim/state';
import { FakeAudioContext, type FakeGain, type FakeNode, memoryStore } from './audioFakes';

/** An engine over a fake context (created on unlock, as in the browser). */
function fakeEngine(opts: { state?: string; store?: SettingsStore | null } = {}) {
  const fake = new FakeAudioContext({ state: opts.state ?? 'running' });
  const store = opts.store ?? null;
  const engine = new AudioEngine({
    settings: loadAudioSettings(store),
    storage: store,
    makeContext: () => fake as unknown as EngineContext,
  });
  return { engine, fake, made: fake.made };
}

/** The level the master gain is heading for (gains ramp, so `.value` is not the answer). */
const masterTarget = (engine: AudioEngine) =>
  (engine.bus('master') as unknown as FakeGain).gain.target;

describe('sound cues from sim events', () => {
  const attack: SimEvent = { type: 'attack', attackerId: 'player', targetId: 'e1', style: 'gun' };

  it("maps the player's hits, misses and wounds", () => {
    expect(cuesFor([attack, { type: 'hitsplat', targetId: 'e1', damage: 3 }])).toEqual(['hit']);
    expect(cuesFor([attack, { type: 'hitsplat', targetId: 'e1', damage: 0 }])).toEqual(['miss']);
    expect(cuesFor([{ type: 'hitsplat', targetId: 'player', damage: 2 }])).toEqual(['hurt']);
    expect(cuesFor([{ type: 'hitsplat', targetId: 'player', damage: 0 }])).toEqual([]);
  });

  // The legacy synth path stays quiet for others. The runtime plays their fights positionally
  // (tests/audio-triggers.test.ts): the intended behaviour change, noted in DECISIONS.md.
  it("the legacy synth path stays quiet for other players' and Sprotos' fights", () => {
    expect(
      cuesFor([
        { type: 'attack', attackerId: 'p:someone', targetId: 'e2', style: 'melee' },
        { type: 'hitsplat', targetId: 'e2', damage: 5 },
        { type: 'attack', attackerId: 'sproto', targetId: 'e3', style: 'gun' },
        { type: 'hitsplat', targetId: 'e3', damage: 1 },
        { type: 'death', entityId: 'e2' },
      ]),
    ).toEqual([]);
  });

  it('maps level-ups, quests, mining, shopping and death, once each per tick', () => {
    const cues = cuesFor([
      { type: 'xp', skillId: 'mining', amount: 10 },
      { type: 'xp', skillId: 'mining', amount: 10 },
      { type: 'xp', skillId: 'spin', amount: 10 },
      { type: 'levelUp', skillId: 'mining', level: 2 },
      { type: 'questComplete', questId: 'quest_tutorial', tick: 1 },
      { type: 'message', kind: 'game', text: 'You buy 1 × Campaign Pistol for 2 Tickets.' },
      { type: 'message', kind: 'game', text: 'You sell 1 × Scrap Hash for 0.28 Tickets.' },
      { type: 'message', kind: 'game', text: 'Not enough Tickets.' },
      { type: 'death', entityId: 'player' },
    ]);
    expect(cues).toEqual(['mine', 'levelUp', 'questComplete', 'purchase', 'death']);
  });

  it('every cue is a short, quiet set of notes', () => {
    for (const [id, notes] of Object.entries(CUES)) {
      expect(notes.length, id).toBeGreaterThan(0);
      for (const n of notes) {
        expect(n.gain).toBeLessThanOrEqual(0.25);
        expect(n.at + n.dur).toBeLessThanOrEqual(1.2);
        expect(n.freq).toBeGreaterThan(20);
      }
    }
  });
});

describe('Sfx on the AudioEngine', () => {
  it('is silent until unlocked, then schedules one oscillator per note into the bus', () => {
    const { engine, made } = fakeEngine();
    const sfx = new Sfx(engine);
    expect(sfx.play('hit')).toBe(false);
    expect(made.oscillators).toBe(0);
    engine.unlock();
    expect(sfx.play('levelUp', 'ui')).toBe(true);
    expect(made.oscillators).toBe(CUES.levelUp.length);
    expect(made.started).toBe(CUES.levelUp.length);
    const ui = engine.bus('ui');
    expect(ui).not.toBeNull();
    for (const osc of made.oscillatorNodes) {
      const [noteGain] = osc.connections as FakeNode[];
      expect(noteGain.connections).toContain(ui);
    }
  });

  it('resumes a suspended or interrupted context once on unlock', () => {
    for (const state of ['suspended', 'interrupted']) {
      const { engine, fake } = fakeEngine({ state });
      const sfx = new Sfx(engine);
      engine.unlock();
      expect(fake.resumes, state).toBe(1);
      expect(sfx.play('hit'), state).toBe(true);
    }
  });

  it('does not repeat one cue inside the minimum gap', () => {
    const { engine } = fakeEngine();
    let now = 1000;
    const sfx = new Sfx(engine, () => now);
    engine.unlock();
    expect(sfx.play('hit')).toBe(true);
    expect(sfx.play('hit')).toBe(false);
    expect(sfx.play('miss')).toBe(true);
    now += AUDIO.minGapMs;
    expect(sfx.play('hit')).toBe(true);
  });

  it('mute and volume ramp the master, clamp and are remembered with the bus levels', () => {
    const store = memoryStore();
    const { engine } = fakeEngine({ store });
    const sfx = new Sfx(engine);
    expect(engine.volume).toBe(AUDIO.defaultVolume);
    expect(engine.muted).toBe(false);
    engine.unlock();
    expect(masterTarget(engine)).toBeCloseTo(AUDIO.defaultVolume ** MIX.levelCurve);
    engine.setMuted(true);
    expect(masterTarget(engine)).toBe(0);
    expect(sfx.play('hit')).toBe(false);
    engine.setMuted(false);
    engine.setVolume(7);
    expect(engine.volume).toBe(1);
    engine.setVolume(-1);
    expect(engine.volume).toBe(0);
    expect(sfx.play('hit')).toBe(false);
    engine.setVolume(0.3);
    expect(masterTarget(engine)).toBeCloseTo(0.3 ** MIX.levelCurve);
    expect(loadAudioSettings(store)).toEqual({
      volume: 0.3,
      muted: false,
      music: MIX.defaults.music,
      ambience: MIX.defaults.ambience,
      sfx: MIX.defaults.sfx,
      voice: MIX.defaults.voice,
    });
  });

  it('loads a pre-overhaul save with the new levels at their defaults, and keeps its keys', () => {
    const store = memoryStore({ [AUDIO.storageKey]: '{"volume":0.4,"muted":true}' });
    expect(loadAudioSettings(store)).toEqual({
      ...defaultAudioSettings(),
      volume: 0.4,
      muted: true,
    });
    const { engine } = fakeEngine({ store });
    engine.setLevel('music', 0.2);
    const saved = JSON.parse(store.getItem(AUDIO.storageKey)!) as Record<string, unknown>;
    expect(saved).toMatchObject({ volume: 0.4, muted: true, music: 0.2 });
  });

  it('works without Web Audio and with broken storage or a bad save', () => {
    const engine = new AudioEngine({ settings: defaultAudioSettings(), makeContext: () => null });
    const sfx = new Sfx(engine);
    engine.unlock();
    expect(sfx.play('death' satisfies CueId)).toBe(false);
    const broken = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('blocked');
      },
    };
    expect(loadAudioSettings(broken)).toEqual(defaultAudioSettings());
    expect(() =>
      new AudioEngine({
        settings: loadAudioSettings(broken),
        storage: broken,
        makeContext: () => null,
      }).setVolume(0.2),
    ).not.toThrow();
    expect(loadAudioSettings({ getItem: () => '{"volume":"loud"}', setItem() {} })).toEqual(
      defaultAudioSettings(),
    );
    expect(loadAudioSettings({ getItem: () => 'not json', setItem() {} })).toEqual(
      defaultAudioSettings(),
    );
  });
});

describe('the synth module', () => {
  it('only plays through the engine: the deprecated standalone API is gone', () => {
    // No own AudioContext factory, no two-field settings loader, no standalone constructor.
    expect(Object.keys(sfxModule).sort()).toEqual(['Sfx']);
    const { engine } = fakeEngine();
    expect(() => new Sfx(engine)).not.toThrow();
  });
});
