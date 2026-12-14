/**
 * Gameplay chat lines → triggers (docs/audio/SOUND_ARCHITECTURE.md §2.10; SOUND_QA §5.3). Some
 * actions are only signalled by a chat `message`: skilling successes, eating and drinking, an
 * empty gun, loot coins, a barricade squeeze, a locked portal, Sproto summons and specials. Pure.
 *
 * Boss beats (a boss calling adds, resisting a weapon, the sludge telegraph) are bossBeats.ts's
 * (WP2): it plays their sounds through the director, so they are deliberately not matched here.
 *
 * Every regex here is pinned by a copy-drift test that runs the real sim and checks the trigger
 * fires (tests/audio-gameplay-messages.test.ts): rewording a sim line fails a test instead of
 * silently muting a sound. Add a rule only together with such a test.
 */
import type { Content } from '../sim/content';
import type { MessageKind, SimEvent } from '../sim/state';
import { VOICES } from './config';
import type { TriggerCall } from './types';

export interface MessageRule {
  trigger: string;
  /** Message kinds the rule listens to. */
  kinds: readonly MessageKind[];
  re: RegExp;
}

/** First match wins. Order matters where lines overlap (eat before drink, soda before drink). */
export const MESSAGE_RULES: readonly MessageRule[] = [
  // Skilling successes (gathering.ts; the text comes from skills.json `message`).
  { trigger: 'skill.mining.success', kinds: ['game'], re: /^You mine some .+\.$/ },
  {
    trigger: 'skill.fundraising.success',
    kinds: ['game'],
    re: /^You work the room and dig up an? .+\.$/,
  },
  {
    trigger: 'skill.lobbying.success',
    kinds: ['game'],
    re: /^You do a favor and get paid [\d.,]+ Tickets?\.$/,
  },
  { trigger: 'skill.lobbying.blackmail', kinds: ['warning'], re: /^Blackmail! / },
  {
    trigger: 'skill.rare',
    kinds: ['levelup'],
    re: /^(You find an? .+ in the .+!|A whale pledges big!)/,
  },
  { trigger: 'skill.spin.success', kinds: ['game'], re: /^You spin it into .+\.$/ },
  { trigger: 'skill.spin.fail', kinds: ['game'], re: /^The story blows up in your face\./ },
  { trigger: 'skill.construction.done', kinds: ['game'], re: /^You build the .+\.$/ },
  // Items (equipment.ts eat, boosts.ts drink; verbs come from items.json).
  { trigger: 'item.eat', kinds: ['game'], re: /^You \w+ the .+\. \(\+\d+ HP\)$/ },
  { trigger: 'item.eat.mint', kinds: ['game'], re: /^You pop the .+\.( \(.+\))?$/ },
  { trigger: 'item.drink.soda', kinds: ['game'], re: /^You drink the [^.]*Soda\.( \(.+\))?$/ },
  { trigger: 'item.drink', kinds: ['game'], re: /^You drink the .+\.( \(.+\))?$/ },
  { trigger: 'item.boost_end', kinds: ['game'], re: /^Your .+ boost has worn off\.$/ },
  // Combat (combat.ts, weakness.ts, enemies.ts).
  {
    trigger: 'combat.dryfire',
    kinds: ['warning'],
    re: /^(Out of ammo!|Out of spare Hash) .*You bash with your .+\.$/,
  },
  { trigger: 'world.loot.coins', kinds: ['game'], re: /^You loot [\d.,]+ Tickets?\.$/ },
  // World (zones.ts). Locked portals and gates are matched against their data text (below).
  { trigger: 'world.gate.pass', kinds: ['game'], re: /^You squeeze through the barricade\.$/ },
  // Sprotos (sprotos.ts). Specials are matched against their data text (below).
  { trigger: 'sproto.summon', kinds: ['game'], re: /^An? .+ reports for duty!$/ },
  { trigger: 'sproto.heal_you', kinds: ['game'], re: /^Your .+ patches you up\.$/ },
];

/** Lines built from content data, matched exactly. */
export interface MessageContext {
  /** `lockedMessage`s of zone portals and gates, plus the sim's defaults. */
  lockedTexts: ReadonlySet<string>;
  /** "<Sproto name>: <special name>!" → special kind (rally, heal, taunt, headshot, suppress). */
  specials: ReadonlyMap<string, string>;
}

/** The sim's fallback lines for a locked portal and a locked gate (zones.ts). */
export const DEFAULT_LOCKED_TEXTS = ["It won't open.", "It won't budge."] as const;

export function messageContextOf(content: Content): MessageContext {
  const lockedTexts = new Set<string>(DEFAULT_LOCKED_TEXTS);
  for (const zone of content.zones.values()) {
    for (const obj of zone.objects) if (obj.lockedMessage) lockedTexts.add(obj.lockedMessage);
  }
  const specials = new Map<string, string>();
  for (const s of content.sprotos.values()) {
    specials.set(`${s.name}: ${s.special.name}!`, s.special.kind);
  }
  return { lockedTexts, specials };
}

/** The trigger one message plays, or null. */
export function messageTrigger(
  e: { kind: MessageKind; text: string },
  mctx?: MessageContext,
): string | null {
  if (e.kind === 'game' && mctx?.lockedTexts.has(e.text)) return 'world.locked';
  if (e.kind === 'levelup') {
    const special = mctx?.specials.get(e.text);
    if (special) return `sproto.special.${special}`;
  }
  for (const rule of MESSAGE_RULES) {
    if (rule.kinds.includes(e.kind) && rule.re.test(e.text)) return rule.trigger;
  }
  return null;
}

/** A tick has a handful of lines at most: a scan beats a Set per tick. */
function alreadyCalled(out: readonly TriggerCall[], trigger: string): boolean {
  for (const c of out) if (c.trigger === trigger) return true;
  return false;
}

/** The pure chat lines → TriggerCall[] mapping for one shown tick. One call per trigger. */
export function messageTriggers(events: readonly SimEvent[], mctx?: MessageContext): TriggerCall[] {
  const out: TriggerCall[] = [];
  for (const e of events) {
    if (e.type !== 'message') continue;
    const trigger = messageTrigger(e, mctx);
    if (!trigger || alreadyCalled(out, trigger)) continue;
    const priority = trigger.startsWith('skill.')
      ? VOICES.priority.skilling
      : VOICES.priority.items;
    out.push({ trigger, delayMs: 0, self: true, priority });
  }
  return out;
}
