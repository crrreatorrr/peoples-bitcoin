/**
 * Render animation beats (`AnimEvent`, src/render/animEvents.ts) → trigger calls
 * (docs/audio/SOUND_ARCHITECTURE.md §0 item 8, §2.10). Pure.
 *
 * - Footsteps play at the heel strike, on the surface under the foot: the local player's
 *   non-positional at TIMING.selfStepDb, everyone else's positional at TIMING.otherStepDb and only
 *   within TIMING.otherStepTiles of the listener.
 * - Skilling strikes play on the animation's strike (pick, hammer) or gesture beat, never on the
 *   sim's success roll; the manifest entries carry the gentle gains, variants and pitch jitter.
 */
import type { AnimEvent } from '../render/animEvents';
import type { Content } from '../sim/content';
import { PLAYER_ID, type GameState } from '../sim/state';
import { TIMING, VOICES } from './config';
import { familyOf, HEAVY_FAMILIES } from './creatures';
import { surfaceAt, type Surface } from './surfaces';
import { kindOfId, type EntityKind } from './triggers';
import type { TriggerCall } from './types';

export interface AnimSoundContext {
  selfId: string;
  kindOf(id: string): EntityKind | null;
  enemyDefId(id: string): string | null;
  surfaceAt(x: number, z: number): Surface;
  /** Where the listener (the local player) is, in tiles; null before the world is drawn. */
  listener(): { x: number; z: number } | null;
  /** The gathering skill of an object def (`mining` for racks), or null. */
  gatherSkillOf(objectDefId: string): string | null;
}

/** New ground items (a kill's loot) thud only this close to the listener. */
const GROUND_THUD_TILES = 8; // TODO(config): TIMING.groundThudTiles
/** Closer than this to the listener, a new ground item is the player's own drop (stateDiff). */
const OWN_TILE = 0.75; // TODO(config): TIMING.ownTileTiles

/** Node kind by gathering skill: `skill.node.deplete.<kind>`. */
const NODE_KIND: Readonly<Record<string, string>> = {
  mining: 'rack',
  fundraising: 'table',
  lobbying: 'lobbyist',
};

const P = VOICES.priority;

function near(ctx: AnimSoundContext, x: number, z: number, tiles: number): boolean {
  const l = ctx.listener();
  return l === null || Math.hypot(l.x - x, l.z - z) <= tiles;
}

function step(e: Extract<AnimEvent, { kind: 'step' }>, ctx: AnimSoundContext): TriggerCall[] {
  const kind = ctx.kindOf(e.id);
  let trigger: string;
  const defId = kind === 'enemy' ? ctx.enemyDefId(e.id) : null;
  if (e.motion === 'hop') trigger = 'step.blob';
  else if (defId && HEAVY_FAMILIES.has(familyOf(defId))) trigger = 'step.heavy';
  else {
    const surface = ctx.surfaceAt(e.x, e.z);
    trigger = defId ? `step.${surface}.${defId}` : `step.${surface}`;
  }
  if (e.id === ctx.selfId) {
    return [{ trigger, delayMs: 0, self: true, priority: P.items, gainDb: TIMING.selfStepDb }];
  }
  if (!near(ctx, e.x, e.z, TIMING.otherStepTiles)) return [];
  return [
    {
      trigger,
      delayMs: 0,
      where: { x: e.x, z: e.z },
      priority: P.othersFootsteps,
      gainDb: TIMING.otherStepDb,
    },
  ];
}

/** The pure AnimEvent → TriggerCall[] mapping. */
export function animSounds(e: AnimEvent, ctx: AnimSoundContext): TriggerCall[] {
  switch (e.kind) {
    case 'step':
      return step(e, ctx);
    case 'workStrike': {
      const trigger =
        e.anim === 'gesture' ? `skill.${e.skillId}.work` : `skill.${e.skillId}.strike`;
      return [{ trigger, delayMs: 0, self: true, priority: P.skilling }];
    }
    case 'workLoop':
      // The sound map generated per-beat ticks, not held loops: gestures play on workStrike.
      return [];
    case 'snap': {
      // The local player's teleport and respawn come from the state diff; others arrive here.
      const kind = ctx.kindOf(e.id);
      if (kind !== 'other' && kind !== 'otherSproto') return [];
      return [
        {
          trigger: 'world.teleport.arrive',
          delayMs: 0,
          where: { x: e.x, z: e.z },
          priority: P.worldOneShot,
        },
      ];
    }
    case 'objectState': {
      const skill = ctx.gatherSkillOf(e.defId);
      const node = skill ? NODE_KIND[skill] : undefined;
      if (!node) return [];
      return [
        {
          trigger: e.depleted ? `skill.node.deplete.${node}` : 'skill.node.respawn',
          delayMs: 0,
          where: { entityId: e.id },
          priority: P.worldOneShot,
        },
      ];
    }
    case 'groundItem': {
      const l = ctx.listener();
      const d = l ? Math.hypot(l.x - e.x, l.z - e.z) : 0;
      if (l && (d > GROUND_THUD_TILES || d < OWN_TILE)) return [];
      return [
        {
          trigger: 'world.loot.drop',
          delayMs: 0,
          where: { x: e.x, z: e.z },
          priority: P.worldOneShot,
        },
      ];
    }
    case 'enemyRespawn':
      return [
        {
          trigger: 'creature.respawn',
          delayMs: 0,
          where: { x: e.x, z: e.z },
          priority: P.worldOneShot,
        },
      ];
    default:
      return [];
  }
}

/** Builds the context from the client's state; `listener` is the drawn player position. */
export function buildAnimContext(
  state: GameState,
  content: Content,
  listener: () => { x: number; z: number } | null,
): AnimSoundContext {
  return {
    selfId: PLAYER_ID,
    kindOf: (id) =>
      state.zone.enemies.some((e) => e.id === id) ? 'enemy' : (kindOfId(id) ?? null),
    enemyDefId: (id) => state.zone.enemies.find((e) => e.id === id)?.defId ?? null,
    surfaceAt: (x, z) => surfaceAt(content, state.zone.id, state.zone.objects, x, z),
    listener,
    gatherSkillOf: (defId) => content.gatherByObject.get(defId)?.skillId ?? null,
  };
}
