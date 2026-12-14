/**
 * Sound coverage (AUDIO_SPEC §8, docs/audio/SOUND_ARCHITECTURE.md §0.1 and §6 WP5): every manifest
 * entry that claims files has them, every trigger the code can emit lands on a sound (or an
 * explicit ignore list), and every weapon, enemy, surface, zone, region and boss in the content
 * resolves. Byte budgets and file formats are in tests/audio-assets.test.ts.
 */
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  IGNORED_TRIGGERS,
  isKnownTrigger,
  TRIGGER_FAMILIES,
  TRIGGERS,
  triggerChain,
} from '../src/audio/catalog';
import { BUSES, CUES } from '../src/audio/config';
import {
  CREATURE_FAMILIES,
  creatureTrigger,
  ENEMY_FAMILY,
  type CreatureState,
} from '../src/audio/creatures';
import manifestJson from '../src/audio/sound_manifest.json';
import { surfaceOfTerrain } from '../src/audio/surfaces';
import type { ManifestEntry, SoundManifest } from '../src/audio/types';
import {
  fireTrigger,
  swingTrigger,
  WEAPON_FAMILY,
  weaponAction,
  weaponFamily,
} from '../src/audio/weapons';
import { content } from './helpers';

const manifest = manifestJson as unknown as SoundManifest;
const byId = new Map(manifest.sounds.map((s) => [s.id, s]));
const claims = new Map<string, ManifestEntry>();
for (const s of manifest.sounds) for (const t of s.triggers) claims.set(t, s);

/** The entry a trigger resolves to (hierarchical, most specific first), or undefined. */
const resolve = (trigger: string): ManifestEntry | undefined =>
  triggerChain(trigger)
    .map((t) => claims.get(t))
    .find(Boolean);

/** Files in `files` are relative to src/assets. */
const ASSETS = 'src/assets/';
const ID = /^(ui|shop|sfx|amb|mus|stg)_[a-z0-9_]+$/;
/** The bus each id prefix plays on. */
const PREFIX_BUS: Record<string, string> = {
  ui: 'ui',
  shop: 'ui',
  sfx: 'sfx',
  amb: 'ambience',
  mus: 'music',
  stg: 'music',
};
/** Documented exceptions to PREFIX_BUS (§0.1, §2.7, Appendix A.6). */
function busExceptionOk(s: ManifestEntry): boolean {
  if ((s.id === 'stg_level_up' || s.id === 'stg_quest_complete') && s.bus === 'ui') return true;
  if (s.id.startsWith('sfx_emit_') && s.bus === 'ambience') return true;
  if (s.id.startsWith('sfx_npc_blip_') && s.bus === 'voice') return true;
  return false;
}

/** How close bars × beatsPerBar × 60 / bpm must be to loopSeconds. */
const LOOP_TOLERANCE = 0.02;

interface Region {
  zone: string;
  id: string;
  ambience?: string;
  music?: string;
  indoor?: boolean;
}
const regions = JSON.parse(
  new TextDecoder().decode(readFileSync('docs/audio/manifest/regions.json')),
) as Region[];

/** `amb_treasury_lawn` → the bed trigger `amb.bed.treasury_lawn`. */
const bedTrigger = (ambId: string) => `amb.bed.${ambId.replace(/^amb_/, '')}`;
const scopesOf = (s: ManifestEntry) => [s.scope, ...(s.alsoScopes ?? [])];

describe('manifest entries and files', () => {
  it('has 1+ sounds with unique ids', () => {
    expect(manifest.version).toBe(1);
    expect(manifest.sounds.length).toBeGreaterThan(0);
    expect(byId.size).toBe(manifest.sounds.length);
  });

  it('new and existing entries list .ogg + .m4a pairs that exist under src/assets/audio', () => {
    const problems: string[] = [];
    for (const s of manifest.sounds) {
      if (s.status !== 'new' && s.status !== 'existing') continue;
      if (s.files.length === 0) problems.push(`${s.id}: no files`);
      if (s.files.length !== s.variants * 2) problems.push(`${s.id}: ${s.variants} variants`);
      const stems = new Map<string, string[]>();
      for (const f of s.files) {
        if (!f.startsWith('audio/')) problems.push(`${s.id}: ${f} is outside audio/`);
        if (!/\.(ogg|m4a)$/.test(f)) problems.push(`${s.id}: ${f} is not .ogg/.m4a`);
        if (!existsSync(ASSETS + f)) problems.push(`${s.id}: ${f} is missing`);
        const stem = f.replace(/\.(ogg|m4a)$/, '');
        stems.set(stem, [...(stems.get(stem) ?? []), f.slice(stem.length)]);
      }
      for (const [stem, exts] of stems) {
        if (exts.sort().join() !== '.m4a,.ogg') problems.push(`${s.id}: ${stem} has ${exts}`);
      }
    }
    expect(problems).toEqual([]);
  });

  it('planned and synth entries have no files', () => {
    for (const s of manifest.sounds) {
      if (s.status === 'planned' || s.status === 'synth') expect(s.files, s.id).toEqual([]);
    }
  });

  it('ids follow the prefix scheme and play on their prefix bus (or a documented exception)', () => {
    const problems: string[] = [];
    for (const s of manifest.sounds) {
      if (!ID.test(s.id)) problems.push(`${s.id}: bad id`);
      if (!(BUSES as readonly string[]).includes(s.bus)) problems.push(`${s.id}: bus ${s.bus}`);
      const prefix = s.id.split('_')[0];
      if (PREFIX_BUS[prefix] !== s.bus && !busExceptionOk(s))
        problems.push(`${s.id}: on ${s.bus}, expected ${PREFIX_BUS[prefix]}`);
    }
    expect(problems).toEqual([]);
  });

  it('every fallback is a synth CueId', () => {
    const cues = Object.keys(CUES);
    for (const s of manifest.sounds) if (s.fallback) expect(cues, s.id).toContain(s.fallback);
  });
});

describe('music metadata', () => {
  const music = manifest.sounds.filter((s) => s.id.startsWith('mus_'));

  it('every mus_ and stg_ entry has bpm and meter; every mus_ loop has bars and length', () => {
    for (const s of manifest.sounds.filter((s) => /^(mus|stg)_/.test(s.id))) {
      expect(s.music?.bpm, s.id).toBeGreaterThan(0);
      expect(s.music?.beatsPerBar, s.id).toBeGreaterThan(0);
    }
    for (const s of music) {
      expect(s.loop, s.id).toBe(true);
      expect(s.music?.bars, s.id).toBeGreaterThan(0);
      expect(s.music?.loopSeconds, s.id).toBeGreaterThan(0);
    }
  });

  it('bars × beatsPerBar × 60 / bpm matches loopSeconds within 2%', () => {
    const off: string[] = [];
    for (const s of manifest.sounds) {
      const m = s.music;
      if (!m || m.bars == null || m.loopSeconds == null) continue;
      const expected = (m.bars * m.beatsPerBar * 60) / m.bpm;
      const err = Math.abs(expected - m.loopSeconds) / m.loopSeconds;
      if (err > LOOP_TOLERANCE)
        off.push(`${s.id}: ${expected.toFixed(3)} s from the grid, ${m.loopSeconds} s stored`);
    }
    expect(off).toEqual([]);
  });

  it("each boss's p1 and p2 share bpm and beatsPerBar (lengths may differ, §0.1.4)", () => {
    const p1s = music.filter((s) => /^mus_boss_\w+_p1$/.test(s.id));
    expect(p1s.length).toBeGreaterThan(0);
    for (const p1 of p1s) {
      const p2 = byId.get(p1.id.replace(/_p1$/, '_p2'));
      expect(p2, `${p1.id} has no p2 entry`).toBeDefined();
      expect(p2!.music?.bpm, p2!.id).toBe(p1.music?.bpm);
      expect(p2!.music?.beatsPerBar, p2!.id).toBe(p1.music?.beatsPerBar);
      expect(p2!.scope, p2!.id).toBe(p1.scope);
      expect([...(p2!.bosses ?? [])].sort(), p2!.id).toEqual([...(p1.bosses ?? [])].sort());
    }
  });
});

describe('trigger catalogue', () => {
  it('every catalogue name resolves to a sound or is explicitly ignored', () => {
    const ignored = new Set(IGNORED_TRIGGERS);
    expect(TRIGGERS.filter((t) => !ignored.has(t) && !resolve(t))).toEqual([]);
  });

  it('ignored names are catalogue names that no sound claims', () => {
    for (const t of IGNORED_TRIGGERS) {
      expect(TRIGGERS, t).toContain(t);
      expect(claims.has(t), t).toBe(false);
    }
  });

  it('every family prefix has at least one sound under it', () => {
    const names = [...claims.keys()];
    expect(
      TRIGGER_FAMILIES.filter((f) => !names.some((t) => t === f || t.startsWith(`${f}.`))),
    ).toEqual([]);
  });

  it('the manifest uses only catalogue names', () => {
    expect([...claims.keys()].filter((t) => !isKnownTrigger(t))).toEqual([]);
  });
});

describe('content-derived triggers', () => {
  const c = content();

  it('every weapon fires or swings a sound; unarmed swings too', () => {
    const missing: string[] = [];
    for (const item of c.items.values()) {
      if (!item.weapon) continue;
      // Staffs are `gun` type (they fire COOM); explosives are guns that fire Hash.
      const family = weaponFamily(item.id, item);
      if (!family || !WEAPON_FAMILY[item.id]) missing.push(`${item.id}: no weapon family`);
      const t =
        family && weaponAction(family) === 'swing' ? swingTrigger(item.id) : fireTrigger(item.id);
      if (!resolve(t)) missing.push(t);
    }
    if (!resolve(swingTrigger(null))) missing.push(swingTrigger(null));
    expect(missing).toEqual([]);
  });

  it('every Sproto attacks with a sound', () => {
    for (const id of c.sprotos.keys()) expect(resolve(`sproto.attack.${id}`), id).toBeDefined();
  });

  it('every creature family has a full set of vocals (a family that attacks also idles)', () => {
    const families = new Map<string, Set<string>>();
    for (const t of claims.keys()) {
      const m = /^creature\.(attack|hurt|aggro|idle|death)\.([a-z0-9_]+)$/.exec(t);
      if (m) families.set(m[2], (families.get(m[2]) ?? new Set()).add(m[1]));
    }
    expect([...families.keys()].sort()).toEqual([...CREATURE_FAMILIES].sort());
    for (const [family, states] of families) {
      expect(states.has('hurt') && states.has('death'), family).toBe(true);
      if (states.has('attack'))
        expect([...states].sort(), family).toEqual(['aggro', 'attack', 'death', 'hurt', 'idle']);
    }
  });

  it('every enemy def has a family, and its vocals resolve for every state it can be in', () => {
    const missing: string[] = [];
    for (const def of c.enemies.values()) {
      if (!ENEMY_FAMILY[def.id]) missing.push(`${def.id}: no family`);
      // Everything can be hurt and killed; only something that hits back attacks, aggroes, idles.
      const states: CreatureState[] =
        def.damage > 0 ? ['attack', 'hurt', 'aggro', 'idle', 'death'] : ['hurt', 'death'];
      for (const state of states) {
        const t = creatureTrigger(state, def.id);
        if (!resolve(t)?.id.startsWith('sfx_cr_')) missing.push(t);
      }
    }
    expect(missing).toEqual([]);
  });

  it('every walkable terrain, in every zone, has its own footstep surface', () => {
    const missing: string[] = [];
    for (const zoneId of c.zones.keys()) {
      for (const t of c.terrain.values()) {
        if (!t.walkable) continue;
        // Claimed directly: a terrain must not fall through to the bare `step` root.
        const surface = surfaceOfTerrain(t.id, zoneId);
        if (!claims.has(`step.${surface}`)) missing.push(`${zoneId} ${t.id} -> step.${surface}`);
      }
    }
    expect(missing).toEqual([]);
    for (const s of ['blob', 'heavy']) expect(claims.has(`step.${s}`), s).toBe(true);
  });

  it('every zone has explore music, a combat track and at least one ambience bed', () => {
    for (const zoneId of c.zones.keys()) {
      expect(resolve(`music.explore.${zoneId}`)?.id, zoneId).toMatch(/^mus_zone_/);
      expect(resolve(`music.combat.${zoneId}`)?.id, zoneId).toMatch(/^mus_combat_/);
      const beds = manifest.sounds.filter(
        (s) => s.id.startsWith('amb_') && scopesOf(s).includes(`zone:${zoneId}`),
      );
      expect(beds.length, zoneId).toBeGreaterThan(0);
    }
  });

  it("every region's bed and music exist and load with the region's zone", () => {
    expect(regions.length).toBeGreaterThan(0);
    for (const r of regions) {
      expect(c.zones.has(r.zone), r.id).toBe(true);
      if (r.ambience) {
        const bed = resolve(bedTrigger(r.ambience));
        expect(bed?.id, r.id).toBe(r.ambience);
        expect(scopesOf(bed!), r.id).toContain(`zone:${r.zone}`);
      }
      if (r.music) expect(byId.get(r.music)?.id, r.id).toMatch(/^mus_/);
    }
  });

  it('every emitter names a real object or build', () => {
    const things = new Set<string>(c.objects.keys());
    for (const o of c.objects.values()) for (const b of o.builds) things.add(b.id);
    const unknown: string[] = [];
    for (const t of claims.keys()) {
      const m = /^amb\.emit\.([a-z0-9_]+)(\.(depleted|powered))?$/.exec(t);
      // `amb.emit.water` is a terrain emitter, not an object.
      if (m && m[1] !== 'water' && !things.has(m[1])) unknown.push(t);
    }
    expect(unknown).toEqual([]);
  });

  it('every boss has p1 and p2 themes in one boss: scope, and engage/resist/death sounds', () => {
    const bosses = [...c.enemies.values()].filter((e) => e.boss);
    expect(bosses.length).toBeGreaterThan(0);
    for (const def of bosses) {
      const p1 = resolve(`music.boss_p1.${def.id}`);
      const p2 = resolve(`music.boss_p2.${def.id}`);
      expect(p1?.id, def.id).toMatch(/^mus_boss_\w+_p1$/);
      expect(p2?.id, def.id).toBe(p1?.id.replace(/_p1$/, '_p2'));
      expect(p1!.scope, def.id).toMatch(/^boss:[a-z0-9_]+$/);
      expect(p1!.bosses, def.id).toContain(def.id);
      for (const t of ['boss.engage', 'boss.resist', 'boss.death'])
        expect(resolve(`${t}.${def.id}`), `${t}.${def.id}`).toBeDefined();
    }
    // Every boss: scope belongs to a real boss.
    const scopes = new Set(bosses.map((d) => resolve(`music.boss_p1.${d.id}`)!.scope as string));
    for (const s of manifest.sounds) {
      for (const sc of scopesOf(s))
        if (sc.startsWith('boss:')) expect(scopes, `${s.id} ${sc}`).toContain(sc);
    }
  });
});
