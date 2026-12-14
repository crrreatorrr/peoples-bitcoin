/**
 * Enemy def → creature vocal family (docs/audio/SOUND_ARCHITECTURE.md Appendix A.2; SOUND_QA §4.6).
 * The families are the manifest's `sfx_cr_<family>_<state>` sets. Every enemy def in content must
 * map (tests/audio-triggers.test.ts). Client-only data.
 */

/** The 13 vocal families with `sfx_cr_*` sounds in the manifest. */
export const CREATURE_FAMILIES = [
  'sludge',
  'robot',
  'goblin',
  'shouter',
  'puppet',
  'wraith',
  'bear',
  'thug',
  'golem',
  'phone',
  'wizard',
  'bureau',
  'dummy',
] as const;
export type CreatureFamily = (typeof CREATURE_FAMILIES)[number];

/** Vocal states, the third part of `creature.<state>.<family>`. */
export type CreatureState = 'attack' | 'hurt' | 'aggro' | 'idle' | 'death';

/** Enemy def id → family. */
export const ENEMY_FAMILY: Readonly<Record<string, CreatureFamily>> = {
  enemy_spam_bot: 'robot',
  enemy_comment_troll: 'goblin',
  enemy_sludgeling: 'sludge',
  enemy_heckler: 'shouter',
  enemy_sockpuppet: 'puppet',
  enemy_paper_hands: 'goblin',
  enemy_fud_wraith: 'wraith',
  enemy_sludge_brute: 'sludge',
  enemy_bear_raider: 'bear',
  enemy_rug_puller: 'thug',
  enemy_dump_golem: 'golem',
  enemy_margin_caller: 'phone',
  enemy_sludge_mother: 'sludge',
  enemy_wrongnamer_chief: 'shouter',
  enemy_captain_motion: 'thug',
  enemy_rogue_process: 'robot',
  enemy_party_crasher: 'thug',
  enemy_apprentice: 'wizard',
  enemy_battlemage: 'wizard',
  enemy_rugmancer: 'wizard',
  enemy_sergeant_sandbag: 'dummy',
  enemy_building_inspector: 'bureau',
  enemy_gatecrasher: 'thug',
  enemy_corporate_raider: 'bureau',
  enemy_pundit: 'shouter',
  enemy_lockdown_warden: 'golem',
  enemy_grizz: 'bear',
  enemy_extractor: 'bureau',
};

/** A def added to content before it gets a family still makes a sound. */
export const DEFAULT_FAMILY: CreatureFamily = 'thug';

/** Per-def playbackRate on the family's vocals (a small sludge squeaks, its mother rumbles). */
export const ENEMY_VOCAL_RATE: Readonly<Record<string, number>> = {
  enemy_sludgeling: 1.3,
  enemy_sludge_brute: 0.8,
  enemy_sludge_mother: 0.65,
  enemy_spam_bot: 1.15,
  enemy_rogue_process: 0.8,
  enemy_grizz: 0.85,
  enemy_rugmancer: 0.85,
  enemy_lockdown_warden: 0.85,
};

/** How a body hits the ground: humanoids thud, blobs splat, floaters make no fall sound. */
export type BodyKind = 'humanoid' | 'blob' | 'float';

const FAMILY_BODY: Readonly<Record<CreatureFamily, BodyKind>> = {
  sludge: 'blob',
  robot: 'humanoid',
  goblin: 'humanoid',
  shouter: 'humanoid',
  puppet: 'blob',
  wraith: 'float',
  bear: 'humanoid',
  thug: 'humanoid',
  golem: 'humanoid',
  phone: 'humanoid',
  wizard: 'humanoid',
  bureau: 'humanoid',
  dummy: 'humanoid',
};

/** Families whose footsteps use the heavy stomp instead of the surface. */
export const HEAVY_FAMILIES: ReadonlySet<CreatureFamily> = new Set<CreatureFamily>([
  'golem',
  'bear',
]);

export function familyOf(defId: string): CreatureFamily {
  return ENEMY_FAMILY[defId] ?? DEFAULT_FAMILY;
}

export function vocalRateOf(defId: string): number {
  return ENEMY_VOCAL_RATE[defId] ?? 1;
}

export function bodyOf(defId: string): BodyKind {
  return FAMILY_BODY[familyOf(defId)];
}

/** `creature.<state>.<family>.<defId>`: resolves to the family sound unless a def has its own. */
export function creatureTrigger(state: CreatureState, defId: string): string {
  return `creature.${state}.${familyOf(defId)}.${defId}`;
}

/** Sproto def → `sproto.attack.<defId>` (the manifest picks the gun, sniper, melee or rock). */
export function sprotoAttackTrigger(defId: string): string {
  return `sproto.attack.${defId}`;
}
