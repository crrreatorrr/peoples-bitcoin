/**
 * The trigger vocabulary (docs/audio/SOUND_ARCHITECTURE.md §2.2, §2.7, Appendix A). Every sound
 * request names a dotted, hierarchical trigger; the manifest maps triggers to sound ids.
 *
 * Top-level prefixes: combat, creature, sproto, step, world, skill, item, low_health, amb
 * (gameplay); music, stg, boss (music); ui, shop, voice (UI). Frozen after P0 until WP6.
 */
import { GAMEPLAY_FAMILIES, GAMEPLAY_TRIGGERS } from './catalog.gameplay';
import { MUSIC_FAMILIES, MUSIC_TRIGGERS } from './catalog.music';
import { UI_FAMILIES, UI_TRIGGERS } from './catalog.ui';

/** Every name the code emits verbatim. */
export const TRIGGERS: readonly string[] = [
  ...GAMEPLAY_TRIGGERS,
  ...UI_TRIGGERS,
  ...MUSIC_TRIGGERS,
];

/** Prefixes the code extends with a content id (`combat.fire.<weaponId>`). */
export const TRIGGER_FAMILIES: readonly string[] = [
  ...GAMEPLAY_FAMILIES,
  ...UI_FAMILIES,
  ...MUSIC_FAMILIES,
];

/** Names the code may emit that deliberately have no sound (the coverage test skips them). */
export const IGNORED_TRIGGERS: readonly string[] = [];

/**
 * The names a trigger resolves through, most specific first:
 * `a.b.c` → [`a.b.c`, `a.b`, `a`]. The first one a manifest entry claims wins.
 */
export function triggerChain(trigger: string): string[] {
  const parts = trigger.split('.');
  const out: string[] = [];
  for (let n = parts.length; n > 0; n--) out.push(parts.slice(0, n).join('.'));
  return out;
}

/** True for a catalogue name, or a family prefix extended by at least one segment. */
export function isKnownTrigger(trigger: string): boolean {
  if (TRIGGERS.includes(trigger) || IGNORED_TRIGGERS.includes(trigger)) return true;
  return TRIGGER_FAMILIES.some((f) => trigger.startsWith(`${f}.`));
}
