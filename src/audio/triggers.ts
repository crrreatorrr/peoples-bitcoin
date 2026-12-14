/**
 * SimEvents of one shown tick → timed, positioned trigger calls (docs/audio/SOUND_ARCHITECTURE.md
 * §0 items 7–9, §2.10, Appendix A.1–A.2). Pure: no Web Audio, no DOM, no clock.
 *
 * Timing, from the frame that handled the tick:
 * - launches (shot, cast, cannon) at 0, the muzzle flash; a melee whoosh at
 *   ATTACK_MS × meleeSwingK; a rock leaves the hand at throwReleaseMs;
 * - a melee impact when the animation connects (club 0.55, jab 0.3, lunge 0.5 of ATTACK_MS);
 * - a ranged, magic, rock or cannon impact on arrival: the flight ms `Tracers.fire` returned
 *   (it already includes the rock's release delay); splash hits at `splashDelayMs`;
 * - a death on its killing blow's impact, and the body fall FALL_MS later.
 *
 * Boss telegraphs, adds and resists are boss beats (bossBeats.ts, WP2), not handled here.
 *
 * Who makes a sound decides how it plays: the local player's own sounds are `self` (non-positional,
 * synth fallback allowed, priority 80); everything else is positional at the entity, at priority
 * 60 when it involves the player or their Sproto and 40 otherwise (bosses 90).
 */
import type { Content } from '../sim/content';
import {
  maxHp as playerMaxHp,
  PLAYER_ID,
  SPROTO_ID,
  type AttackStyle,
  type GameState,
  type SimEvent,
} from '../sim/state';
import { TIMING, VOICES } from './config';
import { bodyOf, creatureTrigger, familyOf, sprotoAttackTrigger, vocalRateOf } from './creatures';
import type { AudioSnapshot } from './stateDiff';
import type { TriggerCall } from './types';
import { fireTrigger, swingTrigger } from './weapons';

/** What an entity id is, from the local player's point of view. */
export type EntityKind = 'self' | 'sproto' | 'enemy' | 'other' | 'otherSproto' | 'npc';

/** How a melee attack lands (mirrors `MeleeStrike` in src/render/animate.ts). */
export type MeleeStrike = 'club' | 'jab' | 'lunge';

export interface EnemyInfo {
  defId: string;
  boss: boolean;
  /** Max HP. */
  hp: number;
  /** Combat type: shields block. */
  type: 'melee' | 'gun' | 'shield';
}

/** Everything `combatTriggers` needs to know about the world (§2.10). */
export interface TriggerContext {
  /** The local player (`'player'`, also online: the replica maps it). */
  selfId: string;
  sprotoId: string;
  kindOf(id: string): EntityKind | null;
  enemyDef(id: string): EnemyInfo | null;
  /** The weapon an attacker holds: local equipment, or the 4th field of another's `look`. */
  weaponOf(attackerId: string): string | null;
  sprotoDef(id: string): string | null;
  /** The drawn actor's melee animation (EntityRenderer.meleeStrikeOf); guessed when absent. */
  meleeStrike?(attackerId: string): MeleeStrike | null;
  /** Flight ms of the shot at this target this tick (the map main.ts builds from Tracers.fire). */
  flightMs(targetId: string): number | undefined;
  /** When a shell's splash hits land (main.ts `splashDelay`). */
  splashDelayMs: number;
  maxHp(id: string): number;
}

const P = VOICES.priority;
const STRIKE_K: Readonly<Record<MeleeStrike, number>> = {
  club: TIMING.meleeImpactK,
  jab: TIMING.unarmedImpactK,
  lunge: TIMING.lungeImpactK,
};

/**
 * What an id is in this state: an enemy in the zone, else by its id alone. Shared by the combat
 * (`buildTriggerContext`) and animation (`buildAnimContext`) contexts.
 */
export function entityKindIn(state: GameState, id: string): EntityKind | null {
  for (const e of state.zone.enemies) if (e.id === id) return 'enemy';
  return kindOfId(id);
}

/** Kind from the id alone: `player`, `sproto`, `p:<pid>`, `s:<pid>`, `e…`, `n…`. */
export function kindOfId(id: string): EntityKind | null {
  if (id === PLAYER_ID) return 'self';
  if (id === SPROTO_ID) return 'sproto';
  if (id.startsWith('p:')) return 'other';
  if (id.startsWith('s:')) return 'otherSproto';
  if (/^e\d/.test(id)) return 'enemy';
  if (/^n\d/.test(id)) return 'npc';
  return null;
}

type AttackEvent = Extract<SimEvent, { type: 'attack' }>;

/** The melee animation an attacker plays, from the renderer or a guess from what it is. */
function strikeOf(id: string, ctx: TriggerContext): MeleeStrike {
  const drawn = ctx.meleeStrike?.(id);
  if (drawn) return drawn;
  const kind = ctx.kindOf(id);
  if (kind === 'enemy') {
    const def = ctx.enemyDef(id);
    return def && bodyOf(def.defId) !== 'humanoid' ? 'lunge' : 'club';
  }
  // The local player always holds something (the fallback gavel); others may fight with fists.
  if (kind === 'other') return ctx.weaponOf(id) ? 'club' : 'jab';
  return 'club';
}

/** Ms from the tick's frame until this attack's hit lands on its target. */
function landingMs(atk: AttackEvent, ctx: TriggerContext): number {
  if (atk.style === 'melee') return STRIKE_K[strikeOf(atk.attackerId, ctx)] * TIMING.attackMs;
  return ctx.flightMs(atk.targetId) ?? (atk.style === 'rock' ? TIMING.throwReleaseMs : 0);
}

/** The last attack on each target this tick; also whether any of them was explosive. */
function lastAttacks(events: readonly SimEvent[]): {
  byTarget: Map<string, AttackEvent>;
  explosive: boolean;
} {
  const byTarget = new Map<string, AttackEvent>();
  let explosive = false;
  for (const e of events) {
    if (e.type !== 'attack') continue;
    byTarget.set(e.targetId, e);
    if (e.style === 'explosive') explosive = true;
  }
  return { byTarget, explosive };
}

/**
 * When each hit this tick lands, by target id: the same delays the hitsplats use. Deaths use their
 * killing blow's delay; main.ts can use this map to start falls and sludge bursts in sync.
 */
export function hitDelays(events: readonly SimEvent[], ctx: TriggerContext): Map<string, number> {
  return delaysOf(events, ctx, lastAttacks(events));
}

function delaysOf(
  events: readonly SimEvent[],
  ctx: TriggerContext,
  { byTarget: attacks, explosive }: ReturnType<typeof lastAttacks>,
): Map<string, number> {
  const out = new Map<string, number>();
  for (const e of events) {
    const id = e.type === 'hitsplat' ? e.targetId : e.type === 'death' ? e.entityId : null;
    if (id === null || out.has(id)) continue;
    const atk = attacks.get(id);
    if (atk) out.set(id, landingMs(atk, ctx));
    else out.set(id, explosive && ctx.kindOf(id) === 'enemy' ? ctx.splashDelayMs : 0);
  }
  return out;
}

/** True when the id is the local player or their Sproto. */
const isMine = (id: string, ctx: TriggerContext) => id === ctx.selfId || id === ctx.sprotoId;

/** Priority of a sound made by `actorId` in a fight with `otherId`. */
function priorityOf(actorId: string, otherId: string | null, ctx: TriggerContext): number {
  switch (ctx.kindOf(actorId)) {
    case 'self':
      return P.self;
    case 'sproto':
      return P.ownSproto;
    case 'enemy':
      if (ctx.enemyDef(actorId)?.boss) return P.boss;
      return otherId !== null && isMine(otherId, ctx) ? P.engaged : P.unengaged;
    default:
      return otherId !== null && isMine(otherId, ctx) ? P.engaged : P.others;
  }
}

/**
 * A call from the local player (non-positional, fallback allowed) or one placed at an entity,
 * with an optional playbackRate (creature vocals).
 */
function at(
  trigger: string,
  delayMs: number,
  self: boolean,
  entityId: string,
  priority: number,
  rate?: number,
): TriggerCall {
  const call: TriggerCall = self
    ? { trigger, delayMs, self: true, priority }
    : { trigger, delayMs, where: { entityId }, priority };
  if (rate !== undefined) call.rate = rate;
  return call;
}

function launch(e: AttackEvent, ctx: TriggerContext, out: TriggerCall[]): void {
  const kind = ctx.kindOf(e.attackerId);
  const self = kind === 'self';
  const prio = priorityOf(e.attackerId, e.targetId, ctx);
  const swingMs = TIMING.attackMs * TIMING.meleeSwingK;
  const style: AttackStyle = e.style;
  switch (kind) {
    case 'self':
    case 'other': {
      const weapon = ctx.weaponOf(e.attackerId);
      if (style === 'melee') {
        // A jab has no wind-up; a club (or a gun swung as one when out of ammo) whooshes.
        if (strikeOf(e.attackerId, ctx) === 'club') {
          out.push(at(swingTrigger(weapon), swingMs, self, e.attackerId, prio));
        }
      } else if (style === 'rock') {
        out.push(at('combat.throw', TIMING.throwReleaseMs, self, e.attackerId, prio));
      } else {
        const trigger = weapon ? fireTrigger(weapon) : `combat.fire.${style}`;
        out.push(at(trigger, 0, self, e.attackerId, prio));
      }
      break;
    }
    case 'sproto':
    case 'otherSproto': {
      const def = ctx.sprotoDef(e.attackerId);
      const trigger = def ? sprotoAttackTrigger(def) : 'sproto.attack';
      const delay = style === 'rock' ? TIMING.throwReleaseMs : style === 'melee' ? swingMs : 0;
      out.push(at(trigger, delay, false, e.attackerId, prio));
      break;
    }
    case 'enemy': {
      const def = ctx.enemyDef(e.attackerId);
      if (def) {
        out.push(
          at(
            creatureTrigger('attack', def.defId),
            0,
            false,
            e.attackerId,
            prio,
            vocalRateOf(def.defId),
          ),
        );
      }
      if (style !== 'melee') out.push(at(`combat.fire.${style}`, 0, false, e.attackerId, prio));
      break;
    }
    default:
      break;
  }
  if (style === 'explosive') {
    // The shell lands: one boom at the target, however many enemies the splash hits.
    const ms = ctx.flightMs(e.targetId) ?? 0;
    out.push(at('combat.explode', ms, self, e.targetId, prio));
  }
}

/** The hit, block or miss sound of one hitsplat, or null (explosions and splash: none). */
function impactTrigger(
  damage: number,
  style: AttackStyle | null,
  attacker: string | null,
  aKind: EntityKind | null,
  tKind: EntityKind | null,
  tDef: EnemyInfo | null,
  ctx: TriggerContext,
): string | null {
  if (damage > 0) {
    if (style === 'melee') {
      if (aKind === 'enemy') {
        return ctx.enemyDef(attacker!)?.boss ? 'combat.impact.boss' : 'combat.impact.claw';
      }
      return strikeOf(attacker!, ctx) === 'jab' ? 'combat.impact.unarmed' : 'combat.impact.melee';
    }
    if (style === 'gun') return 'combat.impact.shot';
    if (style === 'magic') return 'combat.impact.magic';
    if (style === 'rock') return 'combat.impact.rock';
    // Explosive and splash hits are covered by the explosion; sludge falls by its own beat.
    return null;
  }
  if (style === 'melee') {
    if (tDef?.type === 'shield') return 'combat.block';
    return tKind === 'self' ? 'combat.block.armour' : 'combat.miss.melee';
  }
  if (style === 'gun') return 'combat.miss.shot';
  if (style === 'magic' || style === 'rock') return 'combat.miss';
  return null;
}

function impact(
  e: Extract<SimEvent, { type: 'hitsplat' }>,
  atk: AttackEvent | undefined,
  delayMs: number,
  dying: boolean,
  ctx: TriggerContext,
  out: TriggerCall[],
): void {
  const target = e.targetId;
  const tKind = ctx.kindOf(target);
  const attacker = atk?.attackerId ?? null;
  const aKind = attacker ? ctx.kindOf(attacker) : null;
  const style = atk?.style ?? null;
  // The local player's sounds: hits they land, and anything landing on them.
  const self = aKind === 'self' || tKind === 'self';
  const prio = self
    ? P.self
    : attacker
      ? priorityOf(attacker, target, ctx)
      : priorityOf(target, null, ctx);
  const tDef = tKind === 'enemy' ? ctx.enemyDef(target) : null;
  const struck = impactTrigger(e.damage, style, attacker, aKind, tKind, tDef, ctx);
  if (struck) out.push(at(struck, delayMs, self, target, prio));
  if (e.damage <= 0) return;

  // Reactions on the target.
  switch (tKind) {
    case 'self': {
      const heavy = e.damage >= TIMING.heavyHurtShare * Math.max(1, ctx.maxHp(target));
      out.push({
        trigger: heavy ? 'combat.hurt.player.heavy' : 'combat.hurt.player',
        delayMs,
        self: true,
        priority: P.self,
        ...(heavy ? { gainDb: TIMING.heavyHurtDb } : {}),
      });
      break;
    }
    case 'enemy': {
      if (!tDef) break;
      const vocalPrio = tDef.boss ? P.boss : attacker && isMine(attacker, ctx) ? P.engaged : prio;
      if (familyOf(tDef.defId) === 'sludge') {
        out.push(at('combat.impact.sludge', delayMs, false, target, vocalPrio));
      }
      // A killing blow gets the death vocal instead.
      if (!dying) {
        out.push(
          at(
            creatureTrigger('hurt', tDef.defId),
            delayMs,
            false,
            target,
            vocalPrio,
            vocalRateOf(tDef.defId),
          ),
        );
      }
      break;
    }
    case 'other':
      out.push(at('combat.hurt.other', delayMs, false, target, P.others));
      break;
    case 'sproto':
      out.push(at('sproto.hurt', delayMs, false, target, P.ownSproto));
      break;
    case 'otherSproto':
      out.push(at('sproto.hurt', delayMs, false, target, P.others));
      break;
    default:
      break;
  }
}

function death(
  id: string,
  delayMs: number,
  killer: string | null,
  ctx: TriggerContext,
  out: TriggerCall[],
): void {
  const fallMs = delayMs + TIMING.fallMs;
  switch (ctx.kindOf(id)) {
    case 'self':
      out.push({ trigger: 'combat.death.player', delayMs: 0, self: true, priority: P.self });
      out.push({
        trigger: 'combat.bodyfall',
        delayMs: TIMING.fallMs,
        self: true,
        priority: P.self,
      });
      break;
    case 'enemy': {
      const def = ctx.enemyDef(id);
      const prio = def?.boss
        ? P.boss
        : killer !== null && isMine(killer, ctx)
          ? P.engaged
          : P.unengaged;
      out.push(at('combat.poof', delayMs, false, id, prio));
      if (!def) break;
      out.push(
        at(creatureTrigger('death', def.defId), delayMs, false, id, prio, vocalRateOf(def.defId)),
      );
      const body = bodyOf(def.defId);
      if (body === 'humanoid') out.push(at('combat.bodyfall', fallMs, false, id, prio));
      else if (body === 'blob') out.push(at('combat.splat_settle', fallMs, false, id, prio));
      break;
    }
    case 'sproto':
      out.push(at('sproto.ko', delayMs, false, id, P.ownSproto));
      break;
    case 'otherSproto':
      out.push(at('sproto.ko', delayMs, false, id, P.others));
      break;
    case 'other':
      out.push(at('combat.bodyfall', fallMs, false, id, P.others));
      break;
    default:
      break;
  }
}

/** The pure SimEvents → TriggerCall[] mapping for one shown tick (§2.10). */
export function combatTriggers(events: readonly SimEvent[], ctx: TriggerContext): TriggerCall[] {
  const out: TriggerCall[] = [];
  if (events.length === 0) return out;
  const last = lastAttacks(events);
  const attacks = last.byTarget;
  const delays = delaysOf(events, ctx, last);
  const dying = new Set<string>();
  for (const e of events) if (e.type === 'death') dying.add(e.entityId);
  let levelUp = false;
  let questDone = false;
  for (const e of events) {
    switch (e.type) {
      case 'attack':
        launch(e, ctx, out);
        break;
      case 'hitsplat':
        impact(
          e,
          attacks.get(e.targetId),
          delays.get(e.targetId) ?? 0,
          dying.has(e.targetId),
          ctx,
          out,
        );
        break;
      case 'death':
        death(
          e.entityId,
          delays.get(e.entityId) ?? 0,
          attacks.get(e.entityId)?.attackerId ?? null,
          ctx,
          out,
        );
        break;
      case 'teleport':
        out.push({ trigger: 'world.teleport.cast', delayMs: 0, self: true, priority: P.self });
        break;
      case 'levelUp':
        levelUp = true;
        break;
      case 'questComplete':
        questDone = true;
        break;
      default:
        break;
    }
  }
  // One stinger per tick, however many skills levelled (the quest one wins).
  if (questDone) out.push({ trigger: 'stg.quest_complete', delayMs: 0, self: true });
  else if (levelUp) out.push({ trigger: 'stg.level_up', delayMs: 0, self: true });
  return out;
}

/** Another player or their Sproto as the replica holds them (`RemoteActor`). */
export interface OtherActor {
  kind: 'p' | 's';
  defId: string;
  /** head|body|legs|weapon item ids. */
  look: string;
  maxHp: number;
}

export interface TriggerWorld {
  state: GameState;
  content: Content;
  /** Online: other players and their Sprotos by entity id (`Replica.others`). */
  others?: ReadonlyMap<string, OtherActor>;
  /** The renderer's melee animation per attacker (`EntityRenderer.meleeStrikeOf`). */
  meleeStrike?(id: string): MeleeStrike | null;
  /** The snapshot from before this tick: finds adds that were removed when they died. */
  prev?: AudioSnapshot | null;
}

/** The def id of an enemy in the zone, or null. */
export function enemyDefIdIn(state: GameState, id: string): string | null {
  for (const e of state.zone.enemies) if (e.id === id) return e.defId;
  return null;
}

/** EnemyInfo per def, built once per content (it is read many times a tick). */
const ENEMY_INFO = new WeakMap<Content, Map<string, EnemyInfo | null>>();

function enemyInfo(content: Content, defId: string): EnemyInfo | null {
  let byDef = ENEMY_INFO.get(content);
  if (!byDef) {
    byDef = new Map();
    ENEMY_INFO.set(content, byDef);
  }
  let info = byDef.get(defId);
  if (info === undefined) {
    const def = content.enemies.get(defId);
    info = def ? { defId: def.id, boss: def.boss !== undefined, hp: def.hp, type: def.type } : null;
    byDef.set(defId, info);
  }
  return info;
}

/** Builds the TriggerContext for one tick from the client's state (offline or replica). */
export function buildTriggerContext(
  world: TriggerWorld,
  flight: ReadonlyMap<string, number>,
  splashDelayMs: number,
): TriggerContext {
  const { state, content, others } = world;
  const enemyDef = (id: string): EnemyInfo | null => {
    const defId = enemyDefIdIn(state, id) ?? world.prev?.enemies[id] ?? null;
    return defId ? enemyInfo(content, defId) : null;
  };
  return {
    selfId: PLAYER_ID,
    sprotoId: SPROTO_ID,
    kindOf: (id) => entityKindIn(state, id),
    enemyDef,
    weaponOf: (id) => {
      if (id === PLAYER_ID) return state.player.equipment.weapon?.itemId ?? null;
      const o = others?.get(id);
      return o?.kind === 'p' ? o.look.split('|')[3] || null : null;
    },
    sprotoDef: (id) =>
      id === SPROTO_ID ? (state.player.sproto?.defId ?? null) : (others?.get(id)?.defId ?? null),
    meleeStrike: world.meleeStrike,
    flightMs: (id) => flight.get(id),
    splashDelayMs,
    maxHp: (id) => {
      if (id === PLAYER_ID) return playerMaxHp(state.player);
      if (id === SPROTO_ID) {
        const defId = state.player.sproto?.defId;
        return (defId && content.sprotos.get(defId)?.hp) || 1;
      }
      return enemyDef(id)?.hp ?? others?.get(id)?.maxHp ?? 1;
    },
  };
}
