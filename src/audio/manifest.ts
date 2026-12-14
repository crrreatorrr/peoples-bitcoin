/**
 * The sound manifest, parsed and indexed (docs/audio/SOUND_ARCHITECTURE.md §2.7, §0.1).
 *
 * `parseManifest(raw)` never throws: an invalid manifest returns null and the game stays on the
 * synth fallback (one DEV `console.warn`). Besides the zod shape it checks unique ids, that each
 * trigger is claimed once, that the id prefix matches the bus, that every variant has an `.ogg`
 * and an `.m4a`, that `new`/`existing` entries have files and `planned`/`synth` ones have none,
 * and that `mus_*`/`stg_*` entries carry tempo metadata.
 *
 * Trigger resolution is hierarchical: `creature.attack.sludge.enemy_x` tries itself, then
 * `creature.attack.sludge`, `creature.attack`, `creature`; the first claimed name wins.
 */
import { z } from 'zod';
import { triggerChain } from './catalog';
import { BUSES, CUES } from './config';
import type { BusId, ManifestEntry, ScopeId, SoundManifest } from './types';

/** Which buses each id prefix may use (emitters and NPC blips are `sfx_` ids on other buses). */
const PREFIX_BUSES: Record<string, readonly BusId[]> = {
  ui: ['ui'],
  shop: ['ui'],
  sfx: ['sfx', 'ambience', 'voice'],
  amb: ['ambience'],
  mus: ['music'],
  stg: ['music', 'ui'],
};

const ID_RE = /^(ui|shop|sfx|amb|mus|stg)_[a-z0-9_]+$/;
const SCOPE_RE = /^(boot|ui|menu|core|(zone|boss|combat):[a-z0-9_]+)$/;
const FILE_RE = /^audio\/(music|ambience|sfx|ui)\/[a-z0-9_]+\.(ogg|m4a)$/;

const scope = z.string().regex(SCOPE_RE) as unknown as z.ZodType<ScopeId>;

const musicSchema = z.object({
  bpm: z.number().positive(),
  beatsPerBar: z.number().int().positive(),
  bars: z.number().positive().nullable(),
  loopSeconds: z.number().positive().nullable(),
  key: z.string().optional(),
  trimTo: z.number().optional(),
  layerSafe: z.boolean().optional(),
  hitAtSec: z.number().nonnegative().optional(),
});

const entrySchema = z.object({
  id: z.string().regex(ID_RE),
  bus: z.enum(BUSES),
  group: z.string().min(1),
  files: z.array(z.string().regex(FILE_RE)),
  variants: z.number().int().min(1),
  loop: z.boolean(),
  priority: z.number(),
  maxInstances: z.number().int().min(1),
  gainDb: z.number(),
  pitchJitter: z.number().min(0).max(0.5),
  spatial: z.boolean().optional(),
  scope,
  alsoScopes: z.array(scope).optional(),
  triggers: z.array(z.string().min(1)).min(1),
  fallback: z.enum(Object.keys(CUES) as [keyof typeof CUES, ...(keyof typeof CUES)[]]).optional(),
  status: z.enum(['planned', 'synth', 'new', 'existing']),
  music: musicSchema.optional(),
  bosses: z.array(z.string()).optional(),
  npcs: z.array(z.string()).optional(),
  duckMusicDb: z.number().optional(),
  crossfadeSeconds: z.number().nonnegative().optional(),
  panner: z
    .object({
      model: z.enum(['HRTF', 'equalpower']),
      refDistance: z.number().positive(),
      maxDistance: z.number().positive(),
      rolloffFactor: z.number().nonnegative(),
    })
    .optional(),
  notes: z.string().optional(),
  // Generation records are never read at runtime; accept anything and drop them.
  source: z.unknown().optional(),
});

const manifestSchema = z.object({
  version: z.literal(1),
  sounds: z.array(entrySchema),
});

/** One variant's two files (paths relative to src/assets). */
export interface VariantFiles {
  ogg: string | null;
  m4a: string | null;
}

/**
 * The files of each variant, in order (`_01`, `_02`, ...; a single variant may have no suffix).
 * Planned entries have none.
 */
export function variantFiles(entry: Pick<ManifestEntry, 'files'>): VariantFiles[] {
  const byStem = new Map<string, VariantFiles>();
  for (const f of entry.files) {
    const dot = f.lastIndexOf('.');
    const stem = f.slice(0, dot);
    const ext = f.slice(dot + 1);
    let v = byStem.get(stem);
    if (!v) byStem.set(stem, (v = { ogg: null, m4a: null }));
    if (ext === 'ogg') v.ogg = f;
    else if (ext === 'm4a') v.m4a = f;
  }
  return [...byStem.keys()].sort().map((k) => byStem.get(k)!);
}

/** The scopes that load an entry. */
export function entryScopes(entry: Pick<ManifestEntry, 'scope' | 'alsoScopes'>): ScopeId[] {
  return [entry.scope, ...(entry.alsoScopes ?? [])];
}

/** The parsed manifest with lookups. */
export interface SoundIndex {
  readonly entries: readonly ManifestEntry[];
  /** By sound id. */
  readonly byId: ReadonlyMap<string, ManifestEntry>;
  /** Exact trigger claims. */
  readonly byTrigger: ReadonlyMap<string, ManifestEntry>;
  /** Hierarchical resolution; null when nothing on the chain is claimed. */
  resolve(trigger: string): ManifestEntry | null;
  /** The entries a scope loads (its own and `alsoScopes`). */
  inScope(scope: string): readonly ManifestEntry[];
  /** Each entry's variant files, cached. */
  variants(id: string): readonly VariantFiles[];
}

/** Why a manifest was rejected (for the warning and for tests). */
export function manifestProblems(raw: unknown): string[] {
  const parsed = manifestSchema.safeParse(raw);
  if (!parsed.success) {
    return parsed.error.issues.slice(0, 5).map((i) => `${i.path.join('.')}: ${i.message}`);
  }
  const problems: string[] = [];
  const ids = new Set<string>();
  const claims = new Map<string, string>();
  for (const s of parsed.data.sounds) {
    if (ids.has(s.id)) problems.push(`duplicate id ${s.id}`);
    ids.add(s.id);
    for (const t of s.triggers) {
      const other = claims.get(t);
      if (other) problems.push(`trigger ${t} claimed by ${other} and ${s.id}`);
      else claims.set(t, s.id);
    }
    const prefix = s.id.slice(0, s.id.indexOf('_'));
    if (!PREFIX_BUSES[prefix]?.includes(s.bus))
      problems.push(`${s.id}: prefix does not fit bus ${s.bus}`);
    const hasFiles = s.files.length > 0;
    if (s.status === 'new' || s.status === 'existing') {
      if (!hasFiles) problems.push(`${s.id}: status ${s.status} without files`);
    }
    if (hasFiles) {
      const vs = variantFiles(s);
      if (s.files.length !== s.variants * 2 || vs.length !== s.variants) {
        problems.push(`${s.id}: ${s.variants} variants but ${s.files.length} files`);
      } else if (vs.some((v) => !v.ogg || !v.m4a)) {
        problems.push(`${s.id}: a variant lacks its .ogg or .m4a`);
      }
    }
    if (/^(mus|stg)_/.test(s.id) && !s.music) problems.push(`${s.id}: no music metadata`);
  }
  return problems;
}

/** Parses and indexes the manifest. Never throws; null when it is invalid. */
export function parseManifest(
  raw: unknown,
  warn: (msg: string) => void = devWarn,
): SoundIndex | null {
  try {
    const problems = manifestProblems(raw);
    if (problems.length > 0) {
      warn(`sound manifest rejected, synth only: ${problems.slice(0, 5).join('; ')}`);
      return null;
    }
    const data = manifestSchema.parse(raw) as unknown as SoundManifest;
    return buildIndex(data.sounds);
  } catch (e) {
    warn(`sound manifest rejected, synth only: ${String(e)}`);
    return null;
  }
}

function buildIndex(entries: ManifestEntry[]): SoundIndex {
  const byId = new Map<string, ManifestEntry>();
  const byTrigger = new Map<string, ManifestEntry>();
  const byScope = new Map<string, ManifestEntry[]>();
  const variantCache = new Map<string, VariantFiles[]>();
  for (const e of entries) {
    byId.set(e.id, e);
    for (const t of e.triggers) byTrigger.set(t, e);
    for (const s of entryScopes(e)) {
      let list = byScope.get(s);
      if (!list) byScope.set(s, (list = []));
      list.push(e);
    }
    variantCache.set(e.id, variantFiles(e));
  }
  const resolved = new Map<string, ManifestEntry | null>();
  return {
    entries,
    byId,
    byTrigger,
    resolve(trigger) {
      const hit = resolved.get(trigger);
      if (hit !== undefined) return hit;
      let found: ManifestEntry | null = null;
      for (const name of triggerChain(trigger)) {
        const e = byTrigger.get(name);
        if (e) {
          found = e;
          break;
        }
      }
      if (resolved.size < 4096) resolved.set(trigger, found);
      return found;
    },
    inScope: (scope) => byScope.get(scope) ?? [],
    variants: (id) => variantCache.get(id) ?? [],
  };
}

const warned = new Set<string>();
/** One `console.warn` per message, in DEV builds only. */
export function devWarn(msg: string): void {
  if (!import.meta.env?.DEV || warned.has(msg)) return;
  warned.add(msg);
  console.warn(`[audio] ${msg}`);
}
