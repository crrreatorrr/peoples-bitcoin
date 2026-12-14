/**
 * Weapon item → launch sound family (docs/audio/SOUND_ARCHITECTURE.md Appendix A.1). Guns, staffs
 * and cannons fire (`combat.fire.<weaponId>`); melee weapons swing (`combat.swing.<weaponId>`).
 * The manifest claims the per-weapon names; the family roots (`combat.fire.gun`,
 * `combat.fire.magic`, `combat.fire.explosive`, `combat.swing`) catch anything new.
 */
import type { ItemDef } from '../sim/schemas';

export type WeaponFamily =
  | 'pistol'
  | 'shotgun'
  | 'smg'
  | 'rifle'
  | 'blaster'
  | 'minigun'
  | 'railgun'
  | 'ballot'
  | 'cannon'
  | 'staff'
  | 'swing_light'
  | 'swing_heavy';

/** Every weapon in items.json (tests/audio-triggers.test.ts checks the list is complete). */
export const WEAPON_FAMILY: Readonly<Record<string, WeaponFamily>> = {
  gun_campaign_pistol: 'pistol',
  gun_confetti_shotgun: 'shotgun',
  gun_press_pass_smg: 'smg',
  gun_treasury_rifle: 'rifle',
  gun_gremlin_blaster: 'blaster',
  gun_diamond_minigun: 'minigun',
  gun_flippening_railgun: 'railgun',
  gun_ballot_blaster: 'ballot',
  gun_hash_cannon: 'cannon',
  gun_golden_veto: 'cannon',
  staff_apprentice: 'staff',
  staff_hopium: 'staff',
  staff_moonward: 'staff',
  staff_archmage: 'staff',
  item_gavel: 'swing_light',
  item_oak_gavel: 'swing_light',
  item_iron_gavel: 'swing_light',
  item_gavel_of_order: 'swing_light',
  item_veto_hammer: 'swing_heavy',
  item_filibuster_mace: 'swing_heavy',
  item_briefcase_bludgeon: 'swing_heavy',
};

/** How a weapon is used: fired (projectile) or swung. */
export type WeaponAction = 'fire' | 'swing';

export function weaponAction(family: WeaponFamily): WeaponAction {
  return family === 'swing_light' || family === 'swing_heavy' ? 'swing' : 'fire';
}

/** A weapon's family from the table, or from its stats when it is new. */
export function weaponFamily(weaponId: string, def?: ItemDef): WeaponFamily | null {
  const known = WEAPON_FAMILY[weaponId];
  if (known) return known;
  const w = def?.weapon;
  if (!w) return null;
  if (w.type === 'melee') return w.speed >= 5 ? 'swing_heavy' : 'swing_light';
  if (w.ammo === 'hash') return 'cannon';
  if (w.ammo === 'coom') return 'staff';
  return 'pistol';
}

/** The trigger for firing a weapon: `combat.fire.<weaponId>`. */
export function fireTrigger(weaponId: string): string {
  return `combat.fire.${weaponId}`;
}

/** The trigger for swinging a weapon: `combat.swing.<weaponId>` (or `.unarmed`). */
export function swingTrigger(weaponId: string | null): string {
  return `combat.swing.${weaponId ?? 'unarmed'}`;
}

/** The equip sound kind for a weapon: `item.equip.weapon.(gun|melee|staff)`. */
export function equipWeaponKind(weaponId: string, def?: ItemDef): 'gun' | 'melee' | 'staff' {
  const family = weaponFamily(weaponId, def);
  if (family === 'staff') return 'staff';
  if (family && weaponAction(family) === 'swing') return 'melee';
  return family ? 'gun' : 'melee';
}
