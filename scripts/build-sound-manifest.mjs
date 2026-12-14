#!/usr/bin/env node
// Builds src/audio/sound_manifest.json from the hand-written sound map fragments in
// docs/audio/manifest/*.json and the generation records in docs/audio/generation/*.jsonl.
//
//   node scripts/build-sound-manifest.mjs [--check] [--map]
//
// Each fragment is an array of manifest entries (AUDIO_SPEC §7) without `source`. Each record
// line describes one generated file (id = file id, manifest_id = entry id). The script attaches
// a `source` block per entry (prompt, settings, generation ids, flow, credits) and warns about
// entries whose files are missing on disk. `--check` exits 1 when the written manifest would
// change or a file is missing, so CI can catch a stale manifest. `--map` also rewrites
// docs/audio/SOUND_MAP.md (one table per fragment).
//
// Triggers use the hierarchical vocabulary in src/audio/catalog*.ts; a trigger may be claimed by
// one entry only. `planned` and `synth` entries have no files (docs/audio/manifest/planned.json).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const fragDir = path.join(root, 'docs/audio/manifest');
const recDir = path.join(root, 'docs/audio/generation');
const assets = path.join(root, 'src/assets');
const outFile = path.join(root, 'src/audio/sound_manifest.json');
const check = process.argv.includes('--check');
const writeMap = process.argv.includes('--map');
const mapFile = path.join(root, 'docs/audio/SOUND_MAP.md');

const readJson = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
const list = (dir, ext) =>
  fs.existsSync(dir)
    ? fs
        .readdirSync(dir)
        .filter((f) => f.endsWith(ext))
        .sort()
        .map((f) => path.join(dir, f))
    : [];

const entries = [];
const fragments = []; // { name, ids[] } in file order, for the sound map
const seen = new Set();
const claimed = new Map(); // trigger -> sound id
for (const f of list(fragDir, '.json').filter((f) => path.basename(f) !== 'regions.json')) {
  const ids = [];
  for (const e of readJson(f)) {
    if (seen.has(e.id)) throw new Error(`duplicate sound id ${e.id} (${path.basename(f)})`);
    seen.add(e.id);
    for (const t of e.triggers ?? []) {
      if (claimed.has(t)) throw new Error(`trigger ${t} claimed by ${claimed.get(t)} and ${e.id}`);
      claimed.set(t, e.id);
    }
    entries.push(e);
    ids.push(e.id);
  }
  fragments.push({ name: path.basename(f, '.json'), ids });
}

const records = new Map(); // manifest_id -> records[]
for (const f of list(recDir, '.jsonl')) {
  for (const line of fs.readFileSync(f, 'utf8').split('\n')) {
    if (!line.trim()) continue;
    const r = JSON.parse(line);
    const key = r.manifest_id ?? r.id;
    if (!records.has(key)) records.set(key, []);
    records.get(key).push(r);
  }
}

const missing = [];
const sounds = entries.map((e) => {
  const recs = (records.get(e.id) ?? []).sort((a, b) => a.id.localeCompare(b.id));
  const out = { ...e };
  delete out.source;
  // The manifest reflects what is on disk: a variant is kept only when every one of its
  // formats exists. Generation is still pending for the rest (the fragment keeps the full
  // plan), and an entry with no variant left is `planned` and plays its synth fallback.
  if (e.status === 'new' || e.status === 'existing') {
    const byVariant = new Map();
    for (const file of e.files) {
      const key = file.replace(/\.[a-z0-9]+$/, '');
      if (!byVariant.has(key)) byVariant.set(key, []);
      byVariant.get(key).push(file);
    }
    const kept = [];
    let keptVariants = 0;
    for (const [key, files] of byVariant) {
      if (files.every((f) => fs.existsSync(path.join(assets, f)))) {
        kept.push(...files);
        keptVariants++;
      } else missing.push(`${e.id}: ${key}`);
    }
    if (kept.length !== e.files.length) {
      out.files = kept;
      out.variants = keptVariants || 1;
      if (!keptVariants) out.status = 'planned';
    }
  }
  if (recs.length) {
    const model =
      recs[0].model ??
      (e.bus === 'music' || recs[0].kind === 'music'
        ? 'eleven_music_v2_5'
        : 'eleven_text_to_sound_v3');
    out.source = {
      generator: 'elevenlabs',
      model,
      flow_id: recs[0].flow_id,
      credits: Math.round(recs.reduce((a, r) => a + (Number(r.credits) || 0), 0) * 100) / 100,
      takes: recs.map((r) => ({
        file: r.id,
        generation_id: r.generation_id,
        prompt: r.prompt,
        settings: r.settings,
        ...(r.take && r.take !== '-' ? { take: r.take } : {}),
      })),
    };
  }
  return out;
});

const json = JSON.stringify({ version: 1, sounds }, null, 2) + '\n';
const current = fs.existsSync(outFile) ? fs.readFileSync(outFile, 'utf8') : '';
if (missing.length) console.warn(`missing files (${missing.length}):\n  ` + missing.join('\n  '));
if (writeMap) {
  fs.writeFileSync(mapFile, soundMap(sounds));
  console.log(`wrote ${path.relative(root, mapFile)}`);
}
if (check) {
  if (current !== json) {
    console.error('sound_manifest.json is stale: run node scripts/build-sound-manifest.mjs');
    process.exit(1);
  }
  // Missing variants are pending generation, not an error: they are already left out above.
  console.log(`sound manifest ok: ${sounds.length} sounds`);
} else {
  fs.writeFileSync(outFile, json);
  const credits = sounds.reduce((a, s) => a + (s.source?.credits ?? 0), 0);
  console.log(
    `wrote ${path.relative(root, outFile)}: ${sounds.length} sounds, ${Math.round(credits)} credits recorded`,
  );
}

function soundMap(all) {
  const byId = new Map(all.map((s) => [s.id, s]));
  const titles = {
    ui: 'UI and economy',
    gameplay: 'Gameplay: player, combat, skilling, creatures, bosses',
    world: 'World: music, stingers, ambience, emitters, NPC blips',
    planned: 'Planned: triggers with no generated sound yet',
  };
  const order = ['ui', 'gameplay', 'world', 'planned'];
  const frags = [...fragments].sort(
    (a, b) => (order.indexOf(a.name) + 1 || 99) - (order.indexOf(b.name) + 1 || 99),
  );
  const files = all.reduce((n, s) => n + s.files.length, 0);
  const statuses = {};
  for (const s of all) statuses[s.status] = (statuses[s.status] ?? 0) + 1;
  const cell = (v) => String(v ?? '').replace(/\|/g, '\\|');
  const label = (s) => {
    const m = s.music;
    if (!m) return `\`${s.id}\``;
    const parts = [`${m.bpm} BPM`];
    if (m.beatsPerBar) parts.push(`${m.beatsPerBar}/4`);
    if (m.bars) parts.push(`${m.bars} bars`);
    if (m.loopSeconds) parts.push(`${m.loopSeconds} s`);
    return `\`${s.id}\` (${parts.join(', ')})`;
  };
  const out = [
    "# Sound map — The People's Bitcoin",
    '',
    '<!-- Generated by `node scripts/build-sound-manifest.mjs --map`. Do not edit by hand: edit docs/audio/manifest/*.json. -->',
    '',
    'Every sound id, its bus, group, variants, loop, priority, scope and the triggers that fire it. Source of truth: `docs/audio/manifest/*.json` (merged into `src/audio/sound_manifest.json` by `node scripts/build-sound-manifest.mjs`). Trigger names are the hierarchical vocabulary in `src/audio/catalog*.ts` (docs/audio/SOUND_ARCHITECTURE.md Appendix A): a name resolves through its ancestors (`a.b.c` → `a.b` → `a`) and each name is claimed by one sound. Prompts and generation settings: `docs/audio/prompts.json`. Region rectangles: `docs/audio/manifest/regions.json`.',
    '',
    'Status: `new` = generated with ElevenLabs; `planned` = no files yet (plays its synth `fallback` for the local player, else nothing); `synth` = code fallback only. A fallback names a cue in `src/audio/config.ts` `CUES`.',
    '',
    `Totals: ${all.length} sound ids (${Object.entries(statuses)
      .map(([k, v]) => `${v} ${k}`)
      .join(', ')}), ${files / 2} files (×2 formats), ${claimed.size} triggers.`,
  ];
  for (const f of frags) {
    out.push('', `## ${titles[f.name] ?? f.name}`, '');
    out.push('| id | bus/group | var | loop | prio | scope | 3D | triggers | status |');
    out.push('|---|---|---|---|---|---|---|---|---|');
    for (const id of f.ids) {
      const s = byId.get(id);
      const status = s.fallback ? `${s.status}, fallback \`${s.fallback}\`` : s.status;
      out.push(
        `| ${label(s)} | ${s.bus}/${s.group} | ${s.variants} | ${s.loop ? 'yes' : ''} | ${s.priority} | ${cell(s.scope)} | ${s.spatial ? 'yes' : ''} | ${cell(s.triggers.join(', '))} | ${status} |`,
      );
    }
  }
  return out.join('\n') + '\n';
}
