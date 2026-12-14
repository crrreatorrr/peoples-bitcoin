/**
 * Dialogue "voices": gibberish blips, never words (docs/audio/SOUND_ARCHITECTURE.md §0 item 6,
 * WP4). Each line shown in the dialogue box becomes a short run of the generated
 * `sfx_npc_blip_a..d` sounds (voice bus), played through the `voice.blip.<timbre>` triggers.
 *
 * - The timbre comes from the speaker: a table of NPC def ids, otherwise a hash of the id, so an
 *   NPC always sounds the same. The player character (the satirical President) has a timbre of
 *   its own, `president`, that no NPC gets.
 * - Each NPC also gets a small fixed pitch offset (hashed from its id), so two NPCs that share a
 *   timbre still differ.
 * - The number of blips follows the text (about one per two syllables), never more than
 *   `BLIP_MAX` per line. Sentence breaks add a pause; a question ends on a rising blip.
 * - Everything is deterministic: the same speaker and text give the same calls.
 *
 * Pure: no engine, no DOM. `uiTriggers.ts` calls `voiceLine` when the dialogue line changes;
 * `BlipQueue` releases the line one blip per frame and is cancelled when the dialogue moves on.
 */
import { VOICE_BLIPS } from './config';
import type { TriggerCall } from './types';

/** The timbres the manifest knows (`voice.blip.<timbre>` triggers, catalog.ui.ts). */
export const TIMBRES = [
  'authority_m',
  'authority_f',
  'nervous',
  'wizard',
  'soldier',
  'grey',
  'president',
] as const;
export type Timbre = (typeof TIMBRES)[number];

/** The speaker id `uiTriggers.ts` uses for the player's own replies (the President). */
export const PLAYER_VOICE = 'player';

interface TimbreProfile {
  /** playbackRate before the per-NPC offset. */
  rate: number;
  /** Milliseconds between blips. */
  gapMs: number;
  /** Added to the manifest entry's gainDb (≤ 0). */
  gainDb: number;
  /** Per-blip pitch inflection, ± this fraction. */
  inflection: number;
}

// Tunables live in VOICE_BLIPS (config.ts).
/** Most blips one dialogue line makes. */
export const BLIP_MAX = VOICE_BLIPS.max;
const BLIP_SYLLABLES = VOICE_BLIPS.syllables;
const BLIP_START_MS = VOICE_BLIPS.startMs;
const BLIP_COMMA_MS = VOICE_BLIPS.commaMs;
const BLIP_STOP_MS = VOICE_BLIPS.stopMs;
const BLIP_GAP_JITTER = VOICE_BLIPS.gapJitter;
const BLIP_NPC_RATE_SPREAD = VOICE_BLIPS.npcRateSpread;
const BLIP_GAIN_JITTER_DB = VOICE_BLIPS.gainJitterDb;
const BLIP_QUESTION_RISE = VOICE_BLIPS.questionRise;
const TIMBRE_PROFILES: Record<Timbre, TimbreProfile> = {
  authority_m: { rate: 0.92, gapMs: 105, gainDb: -2, inflection: 0.05 },
  authority_f: { rate: 1.12, gapMs: 95, gainDb: -2, inflection: 0.06 },
  nervous: { rate: 1.22, gapMs: 78, gainDb: -3, inflection: 0.09 },
  wizard: { rate: 0.86, gapMs: 120, gainDb: -2, inflection: 0.07 },
  soldier: { rate: 0.98, gapMs: 88, gainDb: -1, inflection: 0.03 },
  grey: { rate: 0.8, gapMs: 135, gainDb: -3, inflection: 0.02 },
  // The President: lower, slower and evenly paced; never shared with an NPC.
  president: { rate: 0.84, gapMs: 118, gainDb: -2, inflection: 0.04 },
};
/** NPC def ids (exact, or a prefix ending in `*`) → timbre. Others hash to a non-President one. */
const NPC_TIMBRES: readonly [string, Timbre][] = [
  ['npc_morelight*', 'authority_m'],
  ['npc_treasurer', 'nervous'],
  ['npc_sysadmin', 'grey'],
  ['npc_party_planner', 'authority_f'],
  ['npc_spin_doctor', 'authority_m'],
  ['npc_fixer', 'authority_m'],
  ['npc_drill_sergeant', 'soldier'],
  ['npc_sproto_handler', 'authority_m'],
  ['npc_contractor', 'authority_m'],
  ['npc_scout', 'soldier'],
  ['npc_reporter', 'authority_f'],
  ['npc_archmage', 'wizard'],
  ['npc_staffwright', 'wizard'],
  ['npc_student*', 'nervous'],
  ['npc_professor', 'authority_m'],
  ['npc_captain_seated', 'soldier'],
  ['npc_hatchery_dev', 'nervous'],
  ['npc_mr_grey*', 'grey'],
];

/** 32-bit FNV-1a. */
export function hash32(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** A small seeded generator (mulberry32) returning [0, 1). */
function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The speaker's timbre: the player is the President; NPCs by table, else by hash. */
export function timbreFor(speakerId: string): Timbre {
  if (speakerId === PLAYER_VOICE) return 'president';
  for (const [pattern, timbre] of NPC_TIMBRES) {
    const match = pattern.endsWith('*')
      ? speakerId.startsWith(pattern.slice(0, -1))
      : speakerId === pattern;
    if (match) return timbre;
  }
  const npcTimbres = TIMBRES.filter((t) => t !== 'president');
  return npcTimbres[hash32(speakerId) % npcTimbres.length];
}

/** The speaker's fixed playbackRate: the timbre's, nudged by a per-id offset. */
export function voiceRate(speakerId: string): number {
  const base = TIMBRE_PROFILES[timbreFor(speakerId)].rate;
  if (speakerId === PLAYER_VOICE) return base;
  const unit = (hash32(`rate:${speakerId}`) % 1000) / 999; // 0..1
  return base * (1 + (unit * 2 - 1) * BLIP_NPC_RATE_SPREAD);
}

/** Syllables in a word, roughly: vowel groups, at least one for a word with letters. */
function syllables(word: string): number {
  const letters = word.toLowerCase().replace(/[^a-z]/g, '');
  if (!letters) return /\d/.test(word) ? 1 : 0;
  const groups = letters.replace(/e$/, '').match(/[aeiouy]+/g)?.length ?? 0;
  return Math.max(1, groups);
}

/**
 * The blips for one line of dialogue: `voice.blip.<timbre>` calls with delays, rates and gains.
 * Empty for a line with no letters or digits.
 */
export function voiceLine(speakerId: string, text: string, startMs = BLIP_START_MS): TriggerCall[] {
  const timbre = timbreFor(speakerId);
  const profile = TIMBRE_PROFILES[timbre];
  const trigger = `voice.blip.${timbre}`;
  const rate = voiceRate(speakerId);
  const rand = seeded(hash32(`${speakerId}|${text}`));
  const words = text.split(/\s+/).filter(Boolean);
  const calls: TriggerCall[] = [];
  let at = startMs;
  let owed = 0;
  for (const word of words) {
    owed += syllables(word);
    while (owed > 0 && calls.length < BLIP_MAX) {
      owed -= BLIP_SYLLABLES;
      const pitch = 1 + (rand() * 2 - 1) * profile.inflection;
      const gain = profile.gainDb + (rand() * 2 - 1) * BLIP_GAIN_JITTER_DB;
      calls.push({
        trigger,
        delayMs: Math.round(at),
        rate: round3(rate * pitch),
        gainDb: round3(Math.min(0, gain)),
      });
      at += profile.gapMs * (1 + (rand() * 2 - 1) * BLIP_GAP_JITTER);
    }
    if (/[.!?]["')\]]*$/.test(word)) at += BLIP_STOP_MS;
    else if (/[,;:]["')\]]*$/.test(word)) at += BLIP_COMMA_MS;
  }
  const last = calls.at(-1);
  if (last && /\?["')\]]*$/.test(text.trim())) {
    last.rate = round3((last.rate ?? 1) * (1 + BLIP_QUESTION_RISE));
  }
  return calls;
}

function round3(n: number): number {
  return Math.round(n * 1000) / 1000;
}

/** A blip this late (a stalled frame, a hidden tab) is skipped rather than played in a burst. */
export const BLIP_STALE_MS = 200; // TODO(config): VOICE_BLIPS.staleMs

/**
 * Feeds one dialogue line's blips to the player as each falls due.
 *
 * A line's blips all share one sound id, and the voice manager drops a second start of the same
 * id within `VOICES.sameIdGapMs` (and the blip entries have `maxInstances: 1`), so scheduling
 * the whole line in one tick plays only its first blip. The runtime instead calls `say()` when
 * the line appears (through `uiDiff`) and `drain()` once per frame; each blip then starts on
 * its own frame with no delay. A new line, a "Select an Option" menu or the box closing cancels
 * what is left (`uiDiff` does both).
 */
export class BlipQueue {
  private readonly calls: TriggerCall[] = [];
  private readonly dueAt: number[] = [];
  private next = 0;

  /** `clock`: milliseconds, the same clock the runtime passes to `drain`. */
  constructor(private readonly clock: () => number = () => performance.now()) {}

  /** Starts voicing a line (calls from `voiceLine`), replacing any line still being voiced. */
  say(calls: readonly TriggerCall[]): void {
    this.cancel();
    const now = this.clock();
    for (const c of calls) {
      this.dueAt.push(now + Math.max(0, c.delayMs ?? 0));
      this.calls.push({ ...c, delayMs: 0 });
    }
  }

  /** Drops the blips not yet played (dialogue closed or moved on). */
  cancel(): void {
    this.calls.length = 0;
    this.dueAt.length = 0;
    this.next = 0;
  }

  /** Blips still to play. */
  get pending(): number {
    return this.calls.length - this.next;
  }

  /**
   * Plays, in order, every blip due by `now`; blips more than `BLIP_STALE_MS` late are skipped.
   * Call once per frame. Allocates nothing; a `play` that throws is ignored. Returns how many
   * were played.
   */
  drain(play: (call: TriggerCall) => void, now: number = this.clock()): number {
    let played = 0;
    while (this.next < this.calls.length && this.dueAt[this.next] <= now) {
      const i = this.next++;
      if (now - this.dueAt[i] > BLIP_STALE_MS) continue;
      try {
        play(this.calls[i]);
      } catch {
        // A blip is best effort.
      }
      played++;
    }
    if (this.next > 0 && this.next >= this.calls.length) this.cancel();
    return played;
  }
}
