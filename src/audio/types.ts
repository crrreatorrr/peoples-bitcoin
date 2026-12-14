/**
 * Shared audio types (docs/audio/SOUND_ARCHITECTURE.md §2). Types only: importing this file adds
 * no code to any chunk. Frozen after P0 until WP6 (integration).
 */
import type { Content } from '../sim/content';
import type { GameState } from '../sim/state';
import type { BUSES, CueId, SFX_GROUPS } from './config';

/** The five buses under master. */
export type BusId = (typeof BUSES)[number];
/** Sub-groups of the sfx bus (caps and the final-blow duck). */
export type SfxGroup = (typeof SFX_GROUPS)[number];
/**
 * A manifest `group`. sfx entries use an `SfxGroup`; the sound map also groups music
 * (`menu`, `zone`, `combat`, `boss`, `stinger`), ambience (`bed`, `emitter`), `ui` and
 * `npc_speech`.
 */
export type SoundGroup = SfxGroup | (string & {});

/**
 * Preload scopes (§2.8). The generated sound map uses `boot` for everything fetched on the
 * first gesture or frame (ui + core); `ui`, `menu` and `core` are the finer split the loader may
 * use. Boss scopes use the boss music id (`boss:sludge_mother`, `boss:bureau`, ...).
 */
export type ScopeId =
  'boot' | 'ui' | 'menu' | 'core' | `zone:${string}` | `boss:${string}` | `combat:${string}`;

/** `planned`: no files yet (plays its fallback or nothing). `synth`: fallback only, by design. */
export type SoundStatus = 'planned' | 'synth' | 'new' | 'existing';

/** Tempo metadata on `mus_*` and `stg_*` entries. Stingers have null bars and loop length. */
export interface MusicMeta {
  bpm: number;
  beatsPerBar: number;
  bars: number | null;
  loopSeconds: number | null;
  key?: string;
  trimTo?: number;
  /** False when the loop's tempo drifts: the director crossfades instead of layering. */
  layerSafe?: boolean;
  /** Stingers: seconds from the start to the hit (the downbeat the next track starts on). */
  hitAtSec?: number;
}

/** Per-entry PannerNode settings that override SPATIAL (emitters). */
export interface PannerOverride {
  model: 'HRTF' | 'equalpower';
  refDistance: number;
  maxDistance: number;
  rolloffFactor: number;
}

/** One generated take, as scripts/build-sound-manifest.mjs records it. */
export interface SourceTake {
  file: string;
  generation_id?: string;
  prompt?: string;
  settings?: Record<string, unknown>;
  take?: string;
}

/** Generation record (AUDIO_SPEC §7). Never read at runtime; kept out of the main chunk. */
export interface SoundSource {
  generator: string;
  model?: string;
  flow_id?: string;
  credits?: number;
  prompt?: string;
  settings?: Record<string, unknown>;
  takes?: SourceTake[];
  [extra: string]: unknown;
}

/** One `sound_manifest.json` entry (AUDIO_SPEC §7 plus SOUND_ARCHITECTURE §2.7 and §0.1). */
export interface ManifestEntry {
  id: string;
  bus: BusId;
  group: SoundGroup;
  /** Paths relative to src/assets; `.ogg` and `.m4a` per variant (`_NN` suffix when > 1). */
  files: string[];
  variants: number;
  loop: boolean;
  priority: number;
  maxInstances: number;
  gainDb: number;
  pitchJitter: number;
  /** Positional (PannerNode) when the source is not the local player. */
  spatial?: boolean;
  scope: ScopeId;
  /** Extra scopes that also load this entry (a bed shared by two zones). */
  alsoScopes?: ScopeId[];
  /** Hierarchical trigger names (catalog.ts); each claimed by at most one entry. */
  triggers: string[];
  /** Synth stand-in for the local player's own sounds when the files are missing. */
  fallback?: CueId;
  status: SoundStatus;
  music?: MusicMeta;
  /** Boss enemy defIds a `mus_boss_*` theme serves. */
  bosses?: string[];
  /** NPC ids (with `*` wildcards) a dialogue blip voice serves. */
  npcs?: string[];
  /** How far a stinger ducks the music under it. */
  duckMusicDb?: number;
  /** Bed crossfade length. */
  crossfadeSeconds?: number;
  panner?: PannerOverride;
  notes?: string;
  source?: SoundSource;
}

/** The whole `src/audio/sound_manifest.json`. */
export interface SoundManifest {
  version: 1;
  sounds: ManifestEntry[];
}

/** Where a sound plays: following an entity, or at a fixed tile position (x/z in tiles). */
export type Where = { entityId: string } | { x: number; z: number };

/** One request to play a sound, produced by the pure trigger functions (§2.9). */
export interface TriggerCall {
  /** Dotted name (catalog.ts); resolved hierarchically against the manifest. */
  trigger: string;
  /** From "now" (the frame that handled the tick). */
  delayMs?: number;
  /** Omitted: non-positional. */
  where?: Where;
  /** The local player's own sound: allows the synth fallback; non-positional. */
  self?: boolean;
  /** Overrides the manifest priority (for example others' combat at 40). */
  priority?: number;
  /** Added to the entry's gainDb (heavy hurt +3, others' footsteps −10). */
  gainDb?: number;
  /** playbackRate multiplier before jitter (for example per-defId creature pitch). */
  rate?: number;
}

/** Music director states (§3.2). `low_health` is a modifier flag, not a state. */
export type MusicState =
  | 'silent'
  | 'menu'
  | 'explore'
  | 'combat'
  | 'boss_intro'
  | 'boss_p1'
  | 'boss_p2'
  | 'victory'
  | 'defeat';

/** The boss the player is fighting (§3.3). */
export interface EngagedBoss {
  /** Enemy instance id. */
  enemyId: string;
  /** Enemy def id (`enemy_sludge_mother`). */
  defId: string;
  /** Boss music id, the `boss:<id>` scope (`sludge_mother`, `bureau`, ...). */
  musicId: string;
  /** hp / def.hp, 0..1. */
  hpShare: number;
  /** The boss's level, used to pick one when several are engaged. */
  level: number;
}

/** What the director sees each frame (built by the pure `musicInput`, §3.3). */
export interface DirectorInput {
  screen: 'menu' | 'game';
  /** The context exists and is running. */
  unlocked: boolean;
  zoneId: string | null;
  /** The listener is in an `indoor` region (music low-pass). */
  indoor: boolean;
  /** First arrival in a zone this session. */
  firstVisit: boolean;
  /** Non-boss fight signal, before hysteresis. */
  combat: boolean;
  boss: EngagedBoss | null;
  /** The engaged boss's `boss:` scope has decoded. */
  bossReady: boolean;
  /** The engaged boss died this tick; `delayMs` is the killing blow's flight delay. */
  bossDefeated: { enemyId: string; delayMs: number } | null;
  /** Player hp / max hp, 0..1. */
  hpShare: number;
  /** The player is dying or dead (`dyingUntil !== null`). */
  dead: boolean;
}

/** Commands the director emits; `musicSink.ts` applies them. Times are AudioContext seconds. */
export type MusicCommand =
  | {
      kind: 'play';
      trackId: string;
      /** `main` is the explore/boss track; `layer` is a bar-synced combat layer. */
      role: 'main' | 'layer';
      at: number;
      offsetSec: number;
      fadeInSec: number;
      gainDb?: number;
    }
  | { kind: 'stop'; trackId: string; at: number; fadeOutSec: number }
  | { kind: 'stinger'; id: string; at: number }
  | { kind: 'sfx'; trigger: string; at: number }
  | { kind: 'loop'; trigger: string; on: boolean; fadeSec: number; gainDb?: number }
  /**
   * Load a track now so it is decoded before it is needed (explore after a victory or a defeat:
   * its buffer may have been evicted while the boss played).
   */
  | { kind: 'prefetch'; trackId: string }
  /** Per-track level (the −3 dB explore duck under a combat layer, the p2 intensity lift). */
  | { kind: 'gain'; trackId: string; db: number; at: number; rampSec: number }
  /** Per-track high shelf (the intensity lift while a p2 theme is missing). */
  | { kind: 'shelf'; trackId: string; db: number; at: number; rampSec: number }
  | {
      kind: 'duck';
      bus: BusId | `sfx.${SfxGroup}`;
      db: number;
      key: string;
      at: number;
      attackSec: number;
      /** Omitted: held until an `unduck` with the same key. */
      holdSec?: number;
      releaseSec: number;
    }
  | { kind: 'unduck'; bus: BusId | `sfx.${SfxGroup}`; key: string; at: number; releaseSec: number }
  | { kind: 'lowpass'; hz: number; at: number; rampSec: number }
  | { kind: 'rate'; trackId: string; rate: number; at: number; rampSec: number }
  | { kind: 'acquire' | 'release'; scope: ScopeId };

/** Boss beats detected from messages and telegraphs (`bossBeats.ts`, §3.3). */
export type BossBeatKind =
  | 'adds'
  | 'sludge_pour'
  | 'heckle_shout'
  | 'heckle_answered'
  | 'heckled'
  | 'flee'
  | 'recover'
  | 'resist';

export interface BossBeat {
  kind: BossBeatKind;
  /** The boss instance, when known. */
  enemyId?: string;
  /** Delay to the beat's landing (sludge splat), ms from now. */
  landsInMs?: number;
  /** Marked tiles' centre (sludge). */
  x?: number;
  z?: number;
}

/** What the audio system reads from the running game (§2.15). */
export interface AudioWorld {
  state: GameState;
  content: Content;
  positionOf(id: string): { x: number; y: number; z: number } | null;
  listener(): { x: number; z: number; yawRad: number };
}
