#!/usr/bin/env node
// Builds src/audio/sound_manifest.json from the hand-written sound map fragments in
// docs/audio/manifest/*.json and the generation records in docs/audio/generation/*.jsonl.
//
//   node scripts/build-sound-manifest.mjs [--check]
//
// Each fragment is an array of manifest entries (AUDIO_SPEC §7) without `source`. Each record
// line describes one generated file (id = file id, manifest_id = entry id). The script attaches
// a `source` block per entry (prompt, settings, generation ids, flow, credits) and warns about
// entries whose files are missing on disk. `--check` exits 1 when the written manifest would
// change or a file is missing, so CI can catch a stale manifest.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const fragDir = path.join(root, 'docs/audio/manifest');
const recDir = path.join(root, 'docs/audio/generation');
const assets = path.join(root, 'src/assets');
const outFile = path.join(root, 'src/audio/sound_manifest.json');
const check = process.argv.includes('--check');

const readJson = f => JSON.parse(fs.readFileSync(f, 'utf8'));
const list = (dir, ext) =>
  fs.existsSync(dir) ? fs.readdirSync(dir).filter(f => f.endsWith(ext)).sort().map(f => path.join(dir, f)) : [];

const entries = [];
const seen = new Set();
for (const f of list(fragDir, '.json').filter(f => path.basename(f) !== 'regions.json')) {
  for (const e of readJson(f)) {
    if (seen.has(e.id)) throw new Error(`duplicate sound id ${e.id} (${path.basename(f)})`);
    seen.add(e.id);
    entries.push(e);
  }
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
const sounds = entries.map(e => {
  const recs = (records.get(e.id) ?? []).sort((a, b) => a.id.localeCompare(b.id));
  for (const file of e.files) if (!fs.existsSync(path.join(assets, file))) missing.push(`${e.id}: ${file}`);
  const out = { ...e };
  delete out.source;
  if (recs.length) {
    const model = recs[0].model ?? (e.bus === 'music' || recs[0].kind === 'music' ? 'eleven_music_v2_5' : 'eleven_text_to_sound_v3');
    out.source = {
      generator: 'elevenlabs',
      model,
      flow_id: recs[0].flow_id,
      credits: Math.round(recs.reduce((a, r) => a + (Number(r.credits) || 0), 0) * 100) / 100,
      takes: recs.map(r => ({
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
if (check) {
  if (current !== json) {
    console.error('sound_manifest.json is stale: run node scripts/build-sound-manifest.mjs');
    process.exit(1);
  }
  if (missing.length) process.exit(1);
  console.log(`sound manifest ok: ${sounds.length} sounds`);
} else {
  fs.writeFileSync(outFile, json);
  const credits = sounds.reduce((a, s) => a + (s.source?.credits ?? 0), 0);
  console.log(`wrote ${path.relative(root, outFile)}: ${sounds.length} sounds, ${Math.round(credits)} credits recorded`);
}
