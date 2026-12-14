/**
 * Music, stinger and boss trigger names (docs/audio/SOUND_ARCHITECTURE.md Appendix A.5,
 * reconciled with the generated sound map per §0.1). Owner after P0: WP2.
 *
 * Tracks are keyed by state, then by content id, so a missing specific track falls back to the
 * general one: `music.combat.zone_academy` resolves to `music.combat` (mus_combat_general).
 * Boss names use the enemy def id (`music.boss_p1.enemy_pundit` → mus_boss_showbiz_p1).
 */

export const MUSIC_TRIGGERS = [
  'music.menu',
  'music.combat',
  'music.combat.zone_trenches',

  // Stingers (music bus; stg.level_up and stg.quest_complete carry synth fallbacks).
  'stg.boss_intro',
  'stg.boss_victory',
  'stg.defeat',
  'stg.death',
  'stg.level_up',
  'stg.quest_start',
  'stg.quest_complete',
  'stg.zone_discovered',
  'stg.rare_drop',
  /** First arrival outside (quest_way_out finale). */
  'stg.the_way_out',

  // Shared boss sounds. engage/resist/death/phase also take a def id (families below).
  'boss.engage',
  'boss.resist',
  'boss.death',
  'boss.riser',
  'boss.impact_deep',
  'boss.phase_hit',
  'boss.final_blow',
  'boss.adds',

  // Signature mechanics.
  'boss.sludge.pour',
  'boss.sludge.sizzle',
  'boss.sludge.splat',
  'boss.sludge.adds',
  /** The megaphone shout is the tell (feedback squeal + blat in one sound). */
  'boss.heckle.shout',
  'boss.heckle.chant',
  'boss.heckle.clock',
  'boss.heckle.answered',
  'boss.heckle.heckled',
  'boss.heckle.debuff',
  'boss.heckle.adds',
  'boss.captain.dash',
  'boss.captain.root',
  'boss.captain.whistle',
  'boss.captain.flip',
  'boss.captain.flee',
  'boss.captain.zoom',
  'boss.captain.recover',
] as const;

/** Families: the code appends a zone id or a boss enemy def id. */
export const MUSIC_FAMILIES = [
  /** + zone id (`music.explore.zone_treasury`). */
  'music.explore',
  /** + zone id; falls back to `music.combat`. */
  'music.combat',
  /** + boss enemy def id. */
  'music.boss_p1',
  'music.boss_p2',
  /** + boss enemy def id. */
  'boss.engage',
  'boss.resist',
  'boss.death',
  'boss.phase',
] as const;

export type MusicTrigger = (typeof MUSIC_TRIGGERS)[number];
