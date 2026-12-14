/**
 * P0 audio contracts: the trigger catalogue, the sound manifest's trigger vocabulary, and the
 * render/UI sound hooks. The full coverage and asset QA tests come with WP5.
 */
import { afterEach, describe, expect, it } from 'vitest';
import { isKnownTrigger, TRIGGER_FAMILIES, TRIGGERS, triggerChain } from '../src/audio/catalog';
import { BUSES, CUES } from '../src/audio/config';
import manifestJson from '../src/audio/sound_manifest.json';
import type { ManifestEntry, SoundManifest } from '../src/audio/types';
import { setUiSoundSink, uiSound } from '../src/audio/uiSound';
import { emitAnim, setAnimEventSink, type AnimEvent } from '../src/render/animEvents';
import { content } from './helpers';

const manifest = manifestJson as unknown as SoundManifest;
const claims = new Map<string, ManifestEntry>();
for (const s of manifest.sounds) for (const t of s.triggers) claims.set(t, s);

/** The entry a trigger resolves to (hierarchical, most specific first). */
const resolve = (trigger: string) =>
  triggerChain(trigger)
    .map((t) => claims.get(t))
    .find(Boolean);

describe('trigger catalogue and manifest', () => {
  it('resolves names through their ancestors', () => {
    expect(triggerChain('creature.attack.sludge.enemy_x')).toEqual([
      'creature.attack.sludge.enemy_x',
      'creature.attack.sludge',
      'creature.attack',
      'creature',
    ]);
    expect(resolve('music.combat.zone_academy')?.id).toBe('mus_combat_general');
    expect(resolve('music.combat.zone_trenches')?.id).toBe('mus_combat_trenches');
    expect(resolve('amb.emit.obj_rack_dusty.depleted')?.id).toBe('sfx_emit_server_rack_overheated');
  });

  it('has unique sound ids and each trigger claimed once', () => {
    const ids = manifest.sounds.map((s) => s.id);
    expect(new Set(ids).size).toBe(ids.length);
    const all = manifest.sounds.flatMap((s) => s.triggers);
    expect(new Set(all).size).toBe(all.length);
  });

  it('uses only catalogue names in the manifest', () => {
    const unknown = manifest.sounds.flatMap((s) => s.triggers).filter((t) => !isKnownTrigger(t));
    expect(unknown).toEqual([]);
  });

  it('gives every catalogue name and family a sound', () => {
    expect(TRIGGERS.filter((t) => !resolve(t))).toEqual([]);
    const families = TRIGGER_FAMILIES.filter(
      (f) => ![...claims.keys()].some((t) => t === f || t.startsWith(`${f}.`)),
    );
    expect(families).toEqual([]);
  });

  it('keeps the manifest shape: buses, fallbacks, statuses, music metadata', () => {
    for (const s of manifest.sounds) {
      expect(BUSES, s.id).toContain(s.bus);
      expect(s.id, s.id).toMatch(/^(ui|shop|sfx|amb|mus|stg)_[a-z0-9_]+$/);
      expect(s.triggers.length, s.id).toBeGreaterThan(0);
      expect(s.scope, s.id).toMatch(/^(boot|ui|menu|core|(zone|boss|combat):[a-z0-9_]+)$/);
      if (s.fallback) expect(Object.keys(CUES), s.id).toContain(s.fallback);
      if (s.status === 'planned' || s.status === 'synth') expect(s.files, s.id).toEqual([]);
      else expect(s.files.length, s.id).toBe(s.variants * 2);
      if (/^(mus|stg)_/.test(s.id)) {
        expect(s.music?.bpm, s.id).toBeGreaterThan(0);
        expect(s.music?.beatsPerBar, s.id).toBeGreaterThan(0);
      }
    }
  });

  it('covers every boss, zone, weapon and Sproto in content', () => {
    const c = content();
    for (const e of c.enemies.values()) {
      if (!e.boss) continue;
      expect(resolve(`music.boss_p1.${e.id}`)?.id, e.id).toMatch(/^mus_boss_\w+_p1$/);
      expect(resolve(`music.boss_p2.${e.id}`)?.id, e.id).toMatch(/^mus_boss_\w+_p2$/);
    }
    for (const z of c.zones.keys())
      expect(resolve(`music.explore.${z}`)?.id, z).toMatch(/^mus_zone_/);
    for (const item of c.items.values()) {
      if (!item.weapon) continue;
      const t = item.weapon.type === 'gun' ? 'combat.fire' : 'combat.swing';
      // Every weapon is named explicitly, so none silently falls back to the root sound.
      expect(claims.has(`${t}.${item.id}`), item.id).toBe(true);
    }
    for (const s of c.sprotos.keys()) expect(resolve(`sproto.attack.${s}`), s).toBeTruthy();
  });

  it('keeps the legacy synth fallbacks on the sounds that replace them', () => {
    expect(claims.get('combat.impact.shot')?.fallback).toBe('hit');
    expect(claims.get('combat.miss.melee')?.fallback).toBe('miss');
    expect(claims.get('combat.hurt.player')?.fallback).toBe('hurt');
    expect(claims.get('combat.death.player')?.fallback).toBe('death');
    expect(claims.get('skill.mining.success')?.fallback).toBe('mine');
    expect(claims.get('stg.level_up')?.fallback).toBe('levelUp');
    expect(claims.get('stg.quest_complete')?.fallback).toBe('questComplete');
    expect(claims.get('shop.buy')?.fallback).toBe('purchase');
    expect(claims.get('shop.sell')?.fallback).toBe('purchase');
  });
});

describe('sound hooks', () => {
  afterEach(() => {
    setUiSoundSink(null);
    setAnimEventSink(null);
  });

  it('uiSound is a no-op without a sink and never throws', () => {
    expect(() => uiSound('ui.click')).not.toThrow();
    const heard: string[] = [];
    setUiSoundSink((t) => heard.push(t));
    uiSound('ui.tab');
    expect(heard).toEqual(['ui.tab']);
    setUiSoundSink(() => {
      throw new Error('broken');
    });
    expect(() => uiSound('ui.tab')).not.toThrow();
  });

  it('emitAnim is a no-op without a sink and never throws', () => {
    const e: AnimEvent = { kind: 'snap', id: 'player', x: 1.5, z: 2.5 };
    expect(() => emitAnim(e)).not.toThrow();
    const seen: AnimEvent[] = [];
    setAnimEventSink((a) => seen.push(a));
    emitAnim(e);
    expect(seen).toEqual([e]);
    setAnimEventSink(() => {
      throw new Error('broken');
    });
    expect(() => emitAnim(e)).not.toThrow();
  });
});
