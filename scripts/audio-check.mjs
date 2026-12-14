#!/usr/bin/env node
// Loudness, peak, leading-silence and loop-seam checks for every bundled sound
// (docs/audio/SOUND_ARCHITECTURE.md §5). Runs `process-audio.mjs --check` from the audio-overhaul
// toolkit over src/assets/audio, with each file's kind and loop flag taken from the sound
// manifest. Needs ffmpeg, so it runs outside CI:
//
//   npm run audio:check [-- --all] [-- <path filter>]
//
// --all     also checks the .m4a twins (default: .ogg only; both come from the same master).
// filter    only files whose path contains this text (for example `music/` or `sfx_gun`).
// PROCESS_AUDIO=<path> overrides the toolkit script (default ~/games/audio-overhaul/scripts/process-audio.mjs).
//
// Prints one line per file and a summary; exits 1 if any file fails.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const audioDir = path.join(root, 'src/assets/audio');
const manifest = JSON.parse(
  fs.readFileSync(path.join(root, 'src/audio/sound_manifest.json'), 'utf8'),
);
const tool =
  process.env.PROCESS_AUDIO ||
  path.join(os.homedir(), 'games/audio-overhaul/scripts/process-audio.mjs');
const args = process.argv.slice(2);
const all = args.includes('--all');
const filter = args.find((a) => !a.startsWith('--')) ?? '';

if (!fs.existsSync(tool)) {
  console.error(`audio:check: ${tool} not found (set PROCESS_AUDIO to process-audio.mjs).`);
  process.exit(1);
}
if (spawnSync('ffmpeg', ['-version'], { stdio: 'ignore' }).status !== 0) {
  console.error('audio:check: ffmpeg is not installed.');
  process.exit(1);
}

/** Manifest path (relative to src/assets) → entry. */
const byFile = new Map();
for (const s of manifest.sounds) for (const f of s.files) byFile.set(f, s);

/**
 * Shared-pack boss sounds on the sfx bus that the pack itself classes as stingers (a riser
 * builds from near-silence; audio-overhaul/shared-pack/README.md).
 */
const SFX_STINGERS = new Set(['sfx_boss_riser', 'sfx_boss_phase_hit', 'sfx_boss_intro']);

/** process-audio kinds: music | stinger | ambience | sfx | ui. */
function kindOf(entry, rel) {
  if (entry) {
    if (entry.id.startsWith('stg_') || SFX_STINGERS.has(entry.id)) return 'stinger';
    if (entry.bus === 'music') return 'music';
    if (entry.id.startsWith('amb_')) return 'ambience';
    if (entry.bus === 'ui') return 'ui';
    return 'sfx';
  }
  const folder = rel.split('/')[1];
  return folder === 'music'
    ? 'music'
    : folder === 'ambience'
      ? 'ambience'
      : folder === 'ui'
        ? 'ui'
        : 'sfx';
}

function walk(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => {
    const p = path.join(dir, d.name);
    return d.isDirectory() ? walk(p) : [p];
  });
}

const files = walk(audioDir)
  .filter((f) => f.endsWith('.ogg') || (all && f.endsWith('.m4a')))
  .map((f) => path.relative(path.join(root, 'src/assets'), f).split(path.sep).join('/'))
  .filter((rel) => rel.includes(filter))
  .sort();

let failed = 0;
let unlisted = 0;
for (const rel of files) {
  const entry = byFile.get(rel);
  if (!entry) unlisted++;
  const kind = kindOf(entry, rel);
  const argv = [tool, '--check', path.join(root, 'src/assets', rel), '--kind', kind];
  if (entry?.loop) argv.push('--loop');
  const r = spawnSync(process.execPath, argv, { encoding: 'utf8', maxBuffer: 16 << 20 });
  let result = null;
  try {
    result = JSON.parse(r.stdout);
  } catch {
    // Reported below.
  }
  const ok = r.status === 0 && result?.ok === true;
  if (!ok) failed++;
  const problems = result?.problems?.join('; ') || (result ? '' : (r.stderr || 'no output').trim());
  const where = entry ? '' : ' (not in the manifest)';
  console.log(
    `${ok ? 'ok  ' : 'FAIL'} ${rel} [${kind}${entry?.loop ? ', loop' : ''}]${where}${problems ? ` — ${problems}` : ''}`,
  );
}
console.log(
  `\naudio:check: ${files.length} files, ${failed} failed${unlisted ? `, ${unlisted} not in the manifest` : ''}.`,
);
process.exit(failed > 0 ? 1 : 0);
