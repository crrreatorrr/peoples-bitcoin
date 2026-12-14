/**
 * What the music director sees (docs/audio/SOUND_ARCHITECTURE.md §3.3), computed purely from
 * client state and this tick's events, so it works the same offline and in the online replica:
 * boss engagement and phase, the non-boss combat signal, player health and death, first visits.
 *
 * `musicInput` keeps a little memory between calls (`MusicMemory`): the last self-involving
 * attack, the zones visited and the last engaged boss (its death tick no longer shows it engaged).
 */
import type { Content } from '../sim/content';
import { maxHp, type GameState, type SimEvent } from '../sim/state';
import { MUSIC } from './config';
import type { DirectorInput, EngagedBoss, ScopeId } from './types';

/** The eight boss music ids: the `boss:<id>` scopes and `mus_boss_<id>_{p1,p2}` themes. */
export const BOSS_MUSIC_IDS = [
  'sludge_mother',
  'wrongnamer_chief',
  'captain_motion',
  'bureau',
  'showbiz',
  'rogue_process',
  'rugmancer',
  'grizz',
] as const;
export type BossMusicId = (typeof BOSS_MUSIC_IDS)[number];

/** Every `def.boss` enemy → its boss music (§0.1 item 1). A test checks it covers content. */
export const BOSS_MUSIC: Readonly<Record<string, BossMusicId>> = {
  enemy_sludge_mother: 'sludge_mother',
  enemy_wrongnamer_chief: 'wrongnamer_chief',
  enemy_captain_motion: 'captain_motion',
  enemy_building_inspector: 'bureau',
  enemy_corporate_raider: 'bureau',
  enemy_lockdown_warden: 'bureau',
  enemy_extractor: 'bureau',
  enemy_pundit: 'showbiz',
  enemy_gatecrasher: 'showbiz',
  enemy_rogue_process: 'rogue_process',
  enemy_rugmancer: 'rugmancer',
  enemy_grizz: 'grizz',
};

/** The preload scope of a boss music id. */
export function bossScope(musicId: string): ScopeId {
  return `boss:${musicId}`;
}

export interface MusicMemory {
  /** Last tick an attack or hitsplat involved the player or their Sproto. */
  lastSelfCombatTick: number;
  /** Zones arrived in this session. */
  visited: Set<string>;
  lastZone: string | null;
  /** The boss engaged on the previous call (its death tick shows it dead and untargeted). */
  lastBoss: EngagedBoss | null;
  /** The input object `musicInput` fills in place every frame (no per-frame allocation). */
  out?: DirectorInput;
}

export function newMusicMemory(): MusicMemory {
  return { lastSelfCombatTick: -Infinity, visited: new Set(), lastZone: null, lastBoss: null };
}

/** The enemy targets the player or their Sproto. */
const targetsMine = (target: string | null, state: GameState): boolean =>
  target !== null && (target === state.selfId || target === state.sprotoId);

/** Per-frame inputs that do not come from the game state. */
export interface MusicFrame {
  screen: 'menu' | 'game';
  /** The AudioContext exists and is running. */
  unlocked: boolean;
  /** From the ambience manager's region. */
  indoor: boolean;
  /** This tick's events (empty on frames without a new tick). */
  events: readonly SimEvent[];
  /** Whether a loader scope has decoded (the boss scope gates the intro). */
  scopeReady(scope: ScopeId): boolean;
  /** Flight time (ms) of the shot that hit `targetId` this tick (main.ts's flight map). */
  flightMs?(targetId: string): number | undefined;
}

/**
 * The boss fighting the player: a live boss enemy targeting the player or their Sproto. With
 * several, the highest def level wins (ties: the lower instance id).
 */
export function engagedBoss(state: GameState, content: Content): EngagedBoss | null {
  let best: EngagedBoss | null = null;
  for (const e of state.zone.enemies) {
    if (e.respawnAt !== null || e.hp <= 0 || !targetsMine(e.target, state)) continue;
    const def = content.enemies.get(e.defId);
    if (!def?.boss) continue;
    const musicId = BOSS_MUSIC[def.id];
    if (!musicId) continue;
    const cand: EngagedBoss = {
      enemyId: e.id,
      defId: def.id,
      musicId,
      hpShare: Math.max(0, Math.min(1, e.hp / def.hp)),
      level: def.level,
    };
    if (!best || cand.level > best.level || (cand.level === best.level && e.id < best.enemyId))
      best = cand;
  }
  return best;
}

/** Whether this tick's events show the player or their Sproto in a fight. */
function selfCombatEvent(events: readonly SimEvent[], self: string, sproto: string): boolean {
  for (const e of events) {
    if (e.type === 'attack') {
      if (e.attackerId === self || e.targetId === self) return true;
      if (e.attackerId === sproto || e.targetId === sproto) return true;
    } else if (e.type === 'hitsplat' && (e.targetId === self || e.targetId === sproto)) {
      return true;
    }
  }
  return false;
}

/** The non-boss fight signal (§3.3), before the director's exit hysteresis. */
function combatSignal(state: GameState, content: Content, memory: MusicMemory): boolean {
  for (const e of state.zone.enemies) {
    if (e.respawnAt !== null || e.hp <= 0 || !targetsMine(e.target, state)) continue;
    if (!content.enemies.get(e.defId)?.boss) return true;
  }
  if (state.player.action?.action === 'Attack') return true;
  return state.tick - memory.lastSelfCombatTick <= MUSIC.combatRecentTicks;
}

/** The engaged boss died this tick: its `death` event, or the "is defeated!" line as a backup. */
function bossDefeat(
  content: Content,
  boss: EngagedBoss | null,
  frame: MusicFrame,
): DirectorInput['bossDefeated'] {
  if (!boss) return null;
  const name = content.enemies.get(boss.defId)?.name;
  for (const e of frame.events) {
    const died =
      (e.type === 'death' && e.entityId === boss.enemyId) ||
      (e.type === 'message' &&
        e.kind === 'levelup' &&
        name !== undefined &&
        e.text.startsWith(`${name} is defeated!`));
    if (died) {
      const delayMs = frame.flightMs?.(boss.enemyId) ?? 0;
      return { enemyId: boss.enemyId, delayMs };
    }
  }
  return null;
}

/**
 * Builds the director's input for this frame and updates `memory`. The returned object is
 * `memory.out`, refilled by the next call: read it before calling again.
 */
export function musicInput(
  state: GameState,
  content: Content,
  memory: MusicMemory,
  frame: MusicFrame,
): DirectorInput {
  if (selfCombatEvent(frame.events, state.selfId, state.sprotoId))
    memory.lastSelfCombatTick = state.tick;

  const zoneId = state.zone.id;
  const firstVisit = zoneId !== memory.lastZone && !memory.visited.has(zoneId);
  memory.visited.add(zoneId);
  memory.lastZone = zoneId;

  const boss = engagedBoss(state, content);
  const bossDefeated = bossDefeat(content, boss ?? memory.lastBoss, frame);
  memory.lastBoss = boss;

  const p = state.player;
  const max = Math.max(1, maxHp(p));
  const out = (memory.out ??= {
    screen: 'game',
    unlocked: false,
    zoneId: null,
    indoor: false,
    firstVisit: false,
    combat: false,
    boss: null,
    bossReady: false,
    bossDefeated: null,
    hpShare: 1,
    dead: false,
  });
  out.screen = frame.screen;
  out.unlocked = frame.unlocked;
  out.zoneId = zoneId;
  out.indoor = frame.indoor;
  out.firstVisit = firstVisit;
  out.combat = combatSignal(state, content, memory);
  out.boss = boss;
  out.bossReady = boss ? frame.scopeReady(bossScope(boss.musicId)) : false;
  out.bossDefeated = bossDefeated;
  out.hpShare = Math.max(0, Math.min(1, p.hp / max));
  out.dead = p.dyingUntil !== null || p.hp <= 0;
  return out;
}
