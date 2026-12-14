/**
 * Gameplay trigger names (docs/audio/SOUND_ARCHITECTURE.md Appendix A.1–A.4, reconciled with the
 * generated sound map per §0.1). Owner after P0: WP3. A new name goes here, and WP6 adds its
 * `planned` manifest entry.
 *
 * Names are hierarchical: `creature.attack.sludge.enemy_sludge_mother` resolves through
 * `creature.attack.sludge`, then `creature.attack`; the first entry that claims a name wins.
 */

/** Names the code emits verbatim. */
export const GAMEPLAY_TRIGGERS = [
  // A.1 combat. `combat.fire.<weaponId>` and `combat.swing.<weaponId>` are families (below);
  // the roots resolve any weapon. Attackers without a weapon id (enemies) fire by style.
  'combat.fire',
  'combat.fire.gun',
  'combat.fire.magic',
  'combat.fire.explosive',
  'combat.swing',
  'combat.throw',
  'combat.impact.melee',
  /** Unarmed hit (k = 0.3). */
  'combat.impact.unarmed',
  /** A creature's melee hit (claw/bite), on anyone. */
  'combat.impact.claw',
  /** A boss's melee hit. */
  'combat.impact.boss',
  'combat.impact.shot',
  'combat.impact.magic',
  'combat.impact.rock',
  /** Layers on top of an impact: a hit on a sludge-family target, and a big hit. */
  'combat.impact.sludge',
  'combat.impact.crit',
  'combat.explode',
  'combat.miss',
  'combat.miss.melee',
  'combat.miss.shot',
  /** An enemy's shield block; `.armour` is the local player's armour taking a 0. */
  'combat.block',
  'combat.block.armour',
  'combat.hurt.player',
  /** Damage ≥ TIMING.heavyHurtShare of max HP. */
  'combat.hurt.player.heavy',
  /** Another player hurt (positional). */
  'combat.hurt.other',
  'combat.death.player',
  'combat.bodyfall',
  'combat.splat_settle',
  'combat.poof',
  'combat.dryfire',
  'combat.resist',
  'world.loot.coins',
  'world.loot.drop',

  // A.2 creatures (families below) and Sprotos.
  'creature.respawn',
  'sproto.attack',
  'sproto.hurt',
  'sproto.ko',
  /** The contract is signed (summon intent / "reports for duty"). */
  'sproto.summon',
  /** The Sproto entity appears in the world. */
  'sproto.appear',
  'sproto.dismiss',
  'sproto.special.rally',
  'sproto.special.heal',
  'sproto.special.taunt',
  'sproto.special.headshot',
  'sproto.special.suppress',
  'sproto.heal_you',

  // A.3 movement. `step.<surface>` (and `step.<surface>.<defId>`) is a family; `blob` and
  // `heavy` are pseudo-surfaces picked by gait (hop landings) and by heavy families.
  'step',
  'step.grass',
  'step.dirt',
  'step.stone',
  'step.carpet',
  'step.mud',
  'step.wood',
  'step.concrete',
  'step.blob',
  'step.heavy',
  'world.teleport.cast',
  'world.teleport.arrive',
  'world.portal.ladder',
  'world.portal.hatch',
  'world.portal.boat',
  'world.portal.trail',
  'world.portal.chamber',
  'world.gate.pass',
  'world.locked',
  'world.respawn',

  // A.3 skilling. Gesture skills (fundraising, lobbying, spin) play a `.work` tick per gesture
  // beat (AnimEvent workStrike anim 'gesture'), not a held loop: the sound map generated ticks.
  'skill.mining.strike',
  'skill.mining.success',
  'skill.rare',
  'skill.fundraising.work',
  'skill.fundraising.success',
  'skill.lobbying.work',
  'skill.lobbying.success',
  'skill.lobbying.blackmail',
  'skill.spin.work',
  'skill.spin.success',
  'skill.spin.fail',
  'skill.construction.strike',
  'skill.construction.start',
  'skill.construction.done',
  'skill.node.deplete.rack',
  'skill.node.deplete.table',
  'skill.node.deplete.lobbyist',
  'skill.node.respawn',

  // A.3 items.
  'item.eat',
  'item.eat.mint',
  'item.drink',
  'item.drink.soda',
  'item.heal',
  'item.boost_end',
  'item.reload',
  'item.equip',
  'item.equip.weapon',
  'item.equip.weapon.gun',
  'item.equip.weapon.melee',
  'item.equip.weapon.staff',
  'item.equip.armour',
  'item.equip.armour.cloth',
  'item.equip.armour.metal',
  'item.unequip',
  'item.pickup',
  'item.drop',
  'low_health.heartbeat',

  // A.4 ambience. Beds and emitters are families (below).
  'amb.emit.water',
  'amb.oneshot.shell_distant',
] as const;

/**
 * Families: the code appends a content id. `<prefix>.<id>` always resolves through the prefix's
 * ancestors, so a specific sound can be added later with no code change.
 */
export const GAMEPLAY_FAMILIES = [
  /** + weapon item id (`combat.fire.gun_campaign_pistol`). */
  'combat.fire',
  /** + weapon item id, or `unarmed`. */
  'combat.swing',
  /** + family [+ enemy defId] (`creature.attack.sludge.enemy_sludgeling`). */
  'creature.attack',
  'creature.hurt',
  'creature.aggro',
  'creature.idle',
  'creature.death',
  /** + Sproto def id (`sproto.attack.sp_sniper`). */
  'sproto.attack',
  /** + surface [+ enemy defId] (`step.grass.enemy_captain_motion`). */
  'step',
  /** + bed id: the ambience id without `amb_` (`amb.bed.treasury_lawn`). */
  'amb.bed',
  /** + object or build def id [+ `.depleted` | `.powered`] (`amb.emit.obj_rack_dusty.depleted`). */
  'amb.emit',
] as const;

export type GameplayTrigger = (typeof GAMEPLAY_TRIGGERS)[number];
