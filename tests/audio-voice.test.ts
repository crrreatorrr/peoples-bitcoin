/**
 * WP4 dialogue voices (docs/audio/SOUND_ARCHITECTURE.md §6 WP4, reconciled in WP_COMMON): blips
 * play the generated `sfx_npc_blip_a..d` sounds through `voice.blip.<timbre>`, at most
 * `BLIP_MAX` (12) per line, with a timbre fixed per NPC id; the President has his own.
 */
import { describe, expect, it } from 'vitest';
import { triggerChain } from '../src/audio/catalog';
import { AudioEngine, type EngineContext } from '../src/audio/engine';
import { parseManifest } from '../src/audio/manifest';
import { SoundPlayer, type PlayerLoader } from '../src/audio/player';
import { defaultAudioSettings } from '../src/audio/settings';
import { UI_TRIGGERS } from '../src/audio/catalog.ui';
import manifestJson from '../src/audio/sound_manifest.json';
import type { ManifestEntry, SoundManifest, TriggerCall } from '../src/audio/types';
import {
  BLIP_MAX,
  BLIP_STALE_MS,
  BlipQueue,
  PLAYER_VOICE,
  TIMBRES,
  timbreFor,
  voiceLine,
  voiceRate,
} from '../src/audio/voiceBlips';
import { FakeAudioBuffer, FakeAudioContext } from './audioFakes';
import { content } from './helpers';

const manifest = manifestJson as unknown as SoundManifest;
const claims = new Map<string, ManifestEntry>();
for (const s of manifest.sounds) for (const t of s.triggers) claims.set(t, s);
const resolve = (trigger: string) =>
  triggerChain(trigger)
    .map((t) => claims.get(t))
    .find(Boolean);

const LONG =
  'Mr. President, the national reserve was supposed to hold gold, but the memo said coin, ' +
  'so now the vault is full of a meme coin and the whole country is watching the chart ' +
  'every single minute of every single day, which is frankly exhausting for everybody.';

describe('voice blips', () => {
  it('play the generated blip sounds, on the voice bus', () => {
    for (const timbre of TIMBRES) {
      const trigger = `voice.blip.${timbre}`;
      expect(UI_TRIGGERS).toContain(trigger);
      const entry = resolve(trigger);
      expect(entry?.id).toMatch(/^sfx_npc_blip_[a-d]$/);
      expect(entry?.bus).toBe('voice');
    }
    const ids = new Set(
      [...content().npcs.keys()].map((id) => resolve(voiceLine(id, 'Hello there.')[0].trigger)!.id),
    );
    expect([...ids].every((id) => /^sfx_npc_blip_[a-d]$/.test(id))).toBe(true);
  });

  it('give each NPC id a fixed timbre and pitch', () => {
    for (const id of content().npcs.keys()) {
      expect(timbreFor(id)).toBe(timbreFor(id));
      expect(voiceRate(id)).toBe(voiceRate(id));
      expect(voiceLine(id, LONG)).toEqual(voiceLine(id, LONG));
      expect(new Set(voiceLine(id, LONG).map((c) => c.trigger))).toEqual(
        new Set([`voice.blip.${timbreFor(id)}`]),
      );
    }
    expect(timbreFor('npc_archmage')).toBe('wizard');
    expect(timbreFor('npc_mr_grey_plus_one')).toBe('grey');
    // Two NPCs with one timbre still sound different.
    expect(timbreFor('npc_spin_doctor')).toBe(timbreFor('npc_fixer'));
    expect(voiceRate('npc_spin_doctor')).not.toBe(voiceRate('npc_fixer'));
  });

  it('keep the President timbre for the player alone', () => {
    expect(timbreFor(PLAYER_VOICE)).toBe('president');
    for (const id of content().npcs.keys()) expect(timbreFor(id)).not.toBe('president');
    for (let i = 0; i < 200; i++) expect(timbreFor(`npc_unknown_${i}`)).not.toBe('president');
    const reply = voiceLine(PLAYER_VOICE, 'I will never sell.');
    expect(reply.length).toBeGreaterThan(0);
    expect(reply.every((c) => c.trigger === 'voice.blip.president')).toBe(true);
  });

  it('follow the text length, at most 12 per line', () => {
    expect(BLIP_MAX).toBeLessThanOrEqual(12);
    expect(voiceLine('npc_treasurer', '')).toEqual([]);
    expect(voiceLine('npc_treasurer', '... !?')).toEqual([]);
    expect(voiceLine('npc_treasurer', 'Hi.').length).toBe(1);
    const short = voiceLine('npc_treasurer', 'The vault is full.').length;
    const medium = voiceLine(
      'npc_treasurer',
      'The vault is full of a coin nobody asked for.',
    ).length;
    expect(medium).toBeGreaterThan(short);
    expect(voiceLine('npc_treasurer', LONG).length).toBe(BLIP_MAX);
    expect(voiceLine('npc_treasurer', LONG + LONG).length).toBe(BLIP_MAX);
  });

  it('stay quiet and spaced: never louder than the sound, in time order', () => {
    for (const id of [...content().npcs.keys(), PLAYER_VOICE]) {
      const calls = voiceLine(id, LONG);
      for (const c of calls) {
        expect(c.gainDb).toBeLessThanOrEqual(0);
        expect(c.gainDb).toBeGreaterThanOrEqual(-6);
        expect(c.rate).toBeGreaterThan(0.6);
        expect(c.rate).toBeLessThan(1.6);
        expect(c.where).toBeUndefined();
      }
      for (let i = 1; i < calls.length; i++)
        expect(calls[i].delayMs! - calls[i - 1].delayMs!).toBeGreaterThanOrEqual(50);
    }
  });

  it('pause at sentence breaks and rise on a question', () => {
    const flat = voiceLine('npc_scout', 'Move out now soldier');
    const broken = voiceLine('npc_scout', 'Move out. Now, soldier');
    expect(broken.at(-1)!.delayMs!).toBeGreaterThan(flat.at(-1)!.delayMs!);
    const statement = voiceLine('npc_scout', 'You are ready');
    const question = voiceLine('npc_scout', 'You are ready?');
    expect(question.at(-1)!.rate!).toBeGreaterThan(statement.at(-1)!.rate!);
  });
});

describe('blip queue (one blip per frame, cancelled when the dialogue moves on)', () => {
  const LINE = 'Hello there, young President. How are the finances today?';

  /** The real manifest and voice manager, every sound decoded. */
  function realPlayer() {
    const ctx = new FakeAudioContext();
    const engine = new AudioEngine({
      settings: defaultAudioSettings(),
      makeContext: () => ctx as unknown as EngineContext,
    });
    engine.unlock();
    let now = 0;
    const loader: PlayerLoader = {
      status: () => 'ready',
      hasFiles: () => true,
      readyVariants: () => [0, 1, 2],
      buffer: () => new FakeAudioBuffer(0.15) as unknown as AudioBuffer,
      markPlaying: () => {},
      request: () => {},
      whenReady: () => Promise.resolve(true),
    };
    const player = new SoundPlayer({
      engine,
      index: parseManifest(manifestJson)!,
      loader,
      clock: () => now,
    });
    return { ctx, player, setNow: (ms: number) => (now = ms) };
  }

  it('a whole line scheduled in one tick plays only its first blip (why the queue exists)', () => {
    const { ctx, player } = realPlayer();
    const calls = voiceLine('npc_archmage', LINE);
    expect(calls.length).toBeGreaterThan(4);
    for (const c of calls) player.play(c);
    expect(ctx.made.sources.length).toBe(1);
  });

  it('plays every blip of a line through the real voice manager, one per frame, in order', () => {
    const { ctx, player, setNow } = realPlayer();
    let clock = 1000;
    const queue = new BlipQueue(() => clock);
    const calls = voiceLine('npc_archmage', LINE);
    queue.say(calls);
    expect(queue.pending).toBe(calls.length);
    const played: TriggerCall[] = [];
    for (let t = 1000; t <= 1000 + calls.at(-1)!.delayMs! + 20; t += 16) {
      clock = t;
      setNow(t);
      queue.drain((c) => {
        played.push(c);
        player.play(c);
      });
    }
    expect(played.map((c) => c.rate)).toEqual(calls.map((c) => c.rate));
    expect(played.every((c) => (c.delayMs ?? 0) === 0)).toBe(true);
    expect(ctx.made.sources.length).toBe(calls.length);
    expect(queue.pending).toBe(0);
  });

  it('cancel, or a new line, drops what is left; late blips are skipped, not burst', () => {
    let clock = 0;
    const queue = new BlipQueue(() => clock);
    const heard: TriggerCall[] = [];
    const play = (c: TriggerCall) => heard.push(c);
    const first = voiceLine('npc_treasurer', LINE);
    queue.say(first);
    clock = first[1].delayMs!;
    expect(queue.drain(play)).toBe(2);
    queue.cancel();
    clock = 10_000;
    expect(queue.drain(play)).toBe(0);
    expect(heard.length).toBe(2);

    queue.say(first);
    const reply = voiceLine(PLAYER_VOICE, 'I will never sell.');
    queue.say(reply);
    clock += 10_000;
    heard.length = 0;
    queue.drain(play, clock - 10_000 + reply.at(-1)!.delayMs!);
    expect(new Set(heard.map((c) => c.trigger))).toEqual(new Set(['voice.blip.president']));

    // A stalled frame: everything due long ago is dropped rather than played at once.
    queue.say(first);
    heard.length = 0;
    expect(queue.drain(play, clock + first.at(-1)!.delayMs! + BLIP_STALE_MS + 1)).toBe(0);
    expect(queue.pending).toBe(0);
    // A play that throws never escapes.
    queue.say(first);
    expect(() =>
      queue.drain(() => {
        throw new Error('boom');
      }, clock + first[0].delayMs!),
    ).not.toThrow();
  });
});
