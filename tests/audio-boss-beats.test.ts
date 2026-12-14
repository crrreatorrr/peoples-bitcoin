/**
 * Boss beats copy drift (docs/audio/SOUND_ARCHITECTURE.md §3.3): run the real boss mechanics
 * (as tests/boss-mechanics.test.ts does) and check every beat is detected from the events they
 * produce. A copy edit in src/sim that breaks a pattern fails here.
 */
import { describe, expect, it } from 'vitest';
import { BossBeatDetector, bossBeatCalls, BEAT_PATTERNS } from '../src/audio/bossBeats';
import { TIMING } from '../src/audio/config';
import { engagedBoss } from '../src/audio/musicContext';
import type { BossBeat } from '../src/audio/types';
import { BOSSES } from '../src/config/balance';
import { damageAfterWeakness } from '../src/sim/weakness';
import {
  newEnemy,
  type GameState,
  type Intent,
  type SimContext,
  type SimEvent,
} from '../src/sim/state';
import { runTick } from '../src/sim/tick';
import { changeZone } from '../src/sim/zones';
import { xpForLevel } from '../src/sim/xp';
import { content, newGame } from './helpers';

const SPAWN = {
  enemy_sludge_mother: { x: 20, y: 87 },
  enemy_wrongnamer_chief: { x: 20, y: 49 },
  enemy_captain_motion: { x: 20, y: 15 },
} as const;
type BossId = keyof typeof SPAWN;

/** The boss alone at its real spawn, targeting a sturdy player four tiles south. */
function arena(bossId: BossId, seed = 5) {
  const { state, ctx } = newGame(seed);
  const at = SPAWN[bossId];
  changeZone(state, ctx, 'zone_trenches', { x: at.x, y: at.y + 4 }, []);
  state.zone.enemies = [];
  const boss = newEnemy('e900', bossId, at.x, at.y, content(), false);
  boss.target = 'player';
  state.zone.enemies.push(boss);
  state.player.skills.hitpoints = xpForLevel(99);
  state.player.hp = 99;
  state.player.autoRetaliate = false;
  return { state, ctx, boss, def: content().enemies.get(bossId)! };
}

const detector = new BossBeatDetector(content());

/** Runs ticks and collects the beats each tick's events produce. */
function beatsFor(state: GameState, ctx: SimContext, ticks: number, intents: Intent[] = []) {
  const beats: BossBeat[] = [];
  const events: SimEvent[] = [];
  for (let i = 0; i < ticks; i++) {
    const boss = engagedBoss(state, content());
    const ev = runTick(state, ctx, i === 0 ? intents : []);
    events.push(...ev);
    beats.push(...detector.detect(ev, state.tick, boss));
  }
  return { beats, events };
}
const kinds = (b: BossBeat[]) => b.map((x) => x.kind);

describe('boss beats from the real sim', () => {
  it('Sludge Mother: the pour, with its land time and the marked tiles centre', () => {
    const { state, ctx, boss, def } = arena('enemy_sludge_mother');
    boss.hp = Math.floor(def.hp * BOSSES.sludge.belowHpShare);
    const { beats } = beatsFor(state, ctx, 1);
    const pour = beats.find((b) => b.kind === 'sludge_pour');
    expect(pour).toBeDefined();
    expect(pour!.enemyId).toBe(boss.id);
    expect(pour!.landsInMs).toBe(BOSSES.sludge.landAfterTicks * TIMING.tickMs);
    expect(pour!.x).toBeCloseTo(state.player.pos.x + 0.5, 0);
    expect(pour!.z).toBeCloseTo(state.player.pos.y + 0.5, 0);
    const calls = bossBeatCalls([pour!], engagedBoss(state, content()));
    expect(calls.map((c) => c.trigger)).toEqual([
      'boss.sludge.pour',
      'boss.sludge.sizzle',
      'boss.sludge.splat',
    ]);
    expect(calls[0].where).toEqual({ entityId: boss.id });
    expect(calls[2]).toMatchObject({ delayMs: pour!.landsInMs, where: { x: pour!.x, z: pour!.z } });
  });

  it('adds: "calls for backup!"', () => {
    const { state, ctx } = arena('enemy_sludge_mother');
    const { beats } = beatsFor(state, ctx, 30);
    expect(kinds(beats)).toContain('adds');
    const boss = engagedBoss(state, content());
    expect(bossBeatCalls([{ kind: 'adds' }], boss)[0].trigger).toBe('boss.sludge.adds');
  });

  it('Wrong-Namer Chief: the shout, then the answer', () => {
    const { state, ctx } = arena('enemy_wrongnamer_chief');
    const before = beatsFor(state, ctx, BOSSES.heckle.everyTicks);
    expect(kinds(before.beats)).not.toContain('heckle_shout');
    const shout = beatsFor(state, ctx, 1);
    expect(kinds(shout.beats)).toContain('heckle_shout');
    const said = beatsFor(state, ctx, 1, [{ type: 'chat', text: "It's $BITCOIN!" }]);
    expect(kinds(said.beats)).toContain('heckle_answered');
    const rest = beatsFor(state, ctx, BOSSES.heckle.answerTicks);
    expect(kinds(rest.beats)).not.toContain('heckled');
  });

  it('Wrong-Namer Chief: an unanswered shout heckles you', () => {
    const { state, ctx } = arena('enemy_wrongnamer_chief');
    beatsFor(state, ctx, BOSSES.heckle.everyTicks);
    expect(kinds(beatsFor(state, ctx, 1).beats)).toContain('heckle_shout');
    const { beats } = beatsFor(state, ctx, BOSSES.heckle.answerTicks);
    expect(kinds(beats)).toContain('heckled');
    const calls = bossBeatCalls(
      beats.filter((b) => b.kind === 'heckled'),
      engagedBoss(state, content()),
    );
    expect(calls.map((c) => c.trigger)).toEqual(['boss.heckle.heckled', 'boss.heckle.debuff']);
    expect(calls[1].self).toBe(true);
  });

  it('Captain Motion: flee at 10%, recover after the run', () => {
    const { state, ctx, boss, def } = arena('enemy_captain_motion');
    boss.hp = Math.floor(def.hp * BOSSES.flee.atHpShare);
    const first = beatsFor(state, ctx, 1);
    expect(kinds(first.beats)).toEqual(['flee']);
    const run = beatsFor(state, ctx, BOSSES.flee.ticks);
    expect(kinds(run.beats)).toEqual(['recover']);
    expect(bossBeatCalls(first.beats, null).map((c) => c.trigger)).toEqual([
      'boss.captain.flip',
      'boss.captain.flee',
    ]);
  });

  it('resist: the weakness warning, once per tick even with the bark', () => {
    const { state, ctx, boss } = arena('enemy_sludge_mother');
    const events: SimEvent[] = [];
    const pistol = content().items.get('gun_campaign_pistol')!;
    damageAfterWeakness(state, ctx, boss, pistol, 'gun', 10, events);
    expect(events.some((e) => e.type === 'message' && BEAT_PATTERNS.resist.re.test(e.text))).toBe(
      true,
    );
    const engaged = engagedBoss(state, content());
    const beats = detector.detect(events, state.tick, engaged);
    expect(kinds(beats)).toEqual(['resist']);
    expect(bossBeatCalls(beats, engaged)[0].trigger).toBe('boss.resist.enemy_sludge_mother');
    // The resist bark alone (an online client may only see the npc line) also counts.
    const bark = events.filter((e) => e.type === 'message' && e.kind === 'npc');
    expect(bark).toHaveLength(1);
    expect(kinds(detector.detect(bark, state.tick, engaged))).toEqual(['resist']);
  });

  it('ignores ordinary chat and other speakers saying the same words', () => {
    const fake: SimEvent[] = [
      { type: 'message', kind: 'public', text: 'SAY IT WITH ME: hello' },
      { type: 'message', kind: 'npc', speaker: 'A Heckler', text: "That's IT! I quit!" },
    ];
    expect(detector.detect(fake, 0)).toEqual([]);
  });
});
