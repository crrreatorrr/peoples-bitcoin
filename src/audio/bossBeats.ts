/**
 * Boss beats (docs/audio/SOUND_ARCHITECTURE.md §3.3, §3.4) detected from this tick's SimEvents:
 * the chat lines the boss mechanics already print and the sludge `telegraph`. No sim changes.
 * Every pattern is pinned by tests/audio-boss-beats.test.ts, which runs the real sim, so a copy
 * edit in src/sim fails a test instead of silently muting a beat.
 *
 * `bossBeats` feeds `MusicDirector.beat` (ducks, loops, rate); `bossBeatCalls` turns the same
 * beats into positional one-shots for the player (pour, sizzle, splat, adds, flip, ...).
 */
import type { Content } from '../sim/content';
import type { SimEvent } from '../sim/state';
import { TIMING } from './config';
import type { BossBeat, EngagedBoss, TriggerCall, Where } from './types';

/** Message patterns, by beat. `speaker` names the def whose mechanic prints the line. */
export const BEAT_PATTERNS = {
  /** `${def.name} calls for backup!` (src/sim/enemies.ts). */
  adds: { kind: 'warning', re: / calls for backup!$/ },
  /** The Wrong-Namer Chief's shout (bossMechanics.ts stepHeckle). */
  heckle_shout: { kind: 'npc', mechanic: 'heckle', re: /^SAY IT WITH ME/ },
  /** answerShout. */
  heckle_answered: { kind: 'game', re: /^You call it by its name/ },
  /** The shout went unanswered. */
  heckled: { kind: 'warning', re: /^You let the wrong name stand/ },
  /** Captain Motion rage-quits (stepFlee). */
  flee: { kind: 'npc', mechanic: 'flee', re: /^That's IT! I quit!/ },
  /** ...and comes back. */
  recover: { kind: 'npc', mechanic: 'flee', re: /^Second wind!/ },
  /** The weakness warning (src/sim/weakness.ts). */
  resist: { kind: 'warning', re: / barely feels .+\. Something else might work better\.$/ },
} as const;

type MessageEvent = Extract<SimEvent, { type: 'message' }>;

/** Detects beats for one client: built once per content (boss names come from content). */
export class BossBeatDetector {
  private readonly speakerOf = new Map<string, string>();
  private readonly resistLines = new Map<string, Set<string>>();

  constructor(content: Content) {
    for (const def of content.enemies.values()) {
      const mechanic = def.boss?.mechanic;
      if (mechanic) this.speakerOf.set(mechanic, def.name);
      if (def.barks?.resist.length) this.resistLines.set(def.id, new Set(def.barks.resist));
    }
  }

  private said(e: MessageEvent, mechanic: 'heckle' | 'flee', re: RegExp): boolean {
    return e.kind === 'npc' && e.speaker === this.speakerOf.get(mechanic) && re.test(e.text);
  }

  /**
   * The beats in one tick's events. `tick` is the tick the events came from (for telegraph land
   * times); `boss` is the engaged boss, whose id the beats carry and whose resist bark counts.
   */
  detect(events: readonly SimEvent[], tick: number, boss: EngagedBoss | null = null): BossBeat[] {
    // Most ticks have no beat: allocate nothing for them.
    if (events.length === 0) return NO_BEATS;
    let out: BossBeat[] | null = null;
    const enemyId = boss?.enemyId;
    const P = BEAT_PATTERNS;
    let resisted = false;
    const push = (b: BossBeat) => (out ??= []).push(enemyId ? { ...b, enemyId } : b);
    for (const e of events) {
      if (e.type === 'telegraph' && e.kind === 'sludge') {
        let sx = 0;
        let sz = 0;
        for (const [x, y] of e.tiles) {
          sx += x + 0.5;
          sz += y + 0.5;
        }
        const n = Math.max(1, e.tiles.length);
        push({
          kind: 'sludge_pour',
          landsInMs: Math.max(0, e.landsAtTick - tick) * TIMING.tickMs,
          x: sx / n,
          z: sz / n,
        });
        continue;
      }
      if (e.type !== 'message') continue;
      if (e.kind === P.adds.kind && P.adds.re.test(e.text)) push({ kind: 'adds' });
      else if (this.said(e, 'heckle', P.heckle_shout.re)) push({ kind: 'heckle_shout' });
      else if (e.kind === P.heckle_answered.kind && P.heckle_answered.re.test(e.text))
        push({ kind: 'heckle_answered' });
      else if (e.kind === P.heckled.kind && P.heckled.re.test(e.text)) push({ kind: 'heckled' });
      else if (this.said(e, 'flee', P.flee.re)) push({ kind: 'flee' });
      else if (this.said(e, 'flee', P.recover.re)) push({ kind: 'recover' });
      else if (!resisted && this.isResist(e, boss)) {
        resisted = true;
        push({ kind: 'resist' });
      }
    }
    return out ?? NO_BEATS;
  }

  private isResist(e: MessageEvent, boss: EngagedBoss | null): boolean {
    if (e.kind === P_RESIST.kind && P_RESIST.re.test(e.text)) return true;
    if (e.kind !== 'npc' || !boss) return false;
    return this.resistLines.get(boss.defId)?.has(e.text) === true;
  }
}

const P_RESIST = BEAT_PATTERNS.resist;
/** The shared result of a tick with no beats (never mutated). */
const NO_BEATS: BossBeat[] = [];

/** Mechanic boss def ids, for the per-boss adds sound. */
const ADDS_TRIGGER: Readonly<Record<string, string>> = {
  enemy_sludge_mother: 'boss.sludge.adds',
  enemy_wrongnamer_chief: 'boss.heckle.adds',
};

/**
 * The one-shots for a tick's beats (§3.4). Positional at the boss or at the marked tiles; the
 * player's own debuff sounds are non-positional. Loops, ducks and rate changes are the
 * director's (`MusicDirector.beat`).
 */
export function bossBeatCalls(beats: readonly BossBeat[], boss: EngagedBoss | null): TriggerCall[] {
  const out: TriggerCall[] = [];
  const add = (trigger: string, where?: Where, delayMs?: number) =>
    out.push({
      trigger,
      ...(where ? { where } : {}),
      ...(delayMs !== undefined ? { delayMs } : {}),
    });
  for (const b of beats) {
    const id = b.enemyId ?? boss?.enemyId;
    const at: Where | undefined = id ? { entityId: id } : undefined;
    const tiles: Where | undefined =
      b.x !== undefined && b.z !== undefined ? { x: b.x, z: b.z } : at;
    switch (b.kind) {
      case 'adds':
        add((boss && ADDS_TRIGGER[boss.defId]) ?? 'boss.adds', at);
        break;
      case 'sludge_pour':
        add('boss.sludge.pour', at);
        add('boss.sludge.sizzle', tiles);
        // The splat lands whether or not it hits (fixes the silent miss, SQ4 §7.4).
        add('boss.sludge.splat', tiles, b.landsInMs ?? 0);
        break;
      case 'heckle_shout':
        add('boss.heckle.shout', at);
        break;
      case 'heckle_answered':
        out.push({ trigger: 'boss.heckle.answered', self: true });
        break;
      case 'heckled':
        add('boss.heckle.heckled', at);
        out.push({ trigger: 'boss.heckle.debuff', self: true });
        break;
      case 'flee':
        add('boss.captain.flip', at);
        add('boss.captain.flee', at);
        break;
      case 'recover':
        add('boss.captain.recover', at);
        break;
      case 'resist':
        add(boss ? `boss.resist.${boss.defId}` : 'boss.resist', at);
        break;
    }
  }
  return out;
}
