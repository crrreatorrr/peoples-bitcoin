/** musicInput (docs/audio/SOUND_ARCHITECTURE.md §3.3): boss, phase, combat and health from client state. */
import { describe, expect, it } from 'vitest';
import { MUSIC } from '../src/audio/config';
import {
  BOSS_MUSIC,
  BOSS_MUSIC_IDS,
  engagedBoss,
  musicInput,
  newMusicMemory,
  type MusicFrame,
} from '../src/audio/musicContext';
import manifestJson from '../src/audio/sound_manifest.json';
import type { SoundManifest } from '../src/audio/types';
import { newEnemy, type GameState, type SimEvent } from '../src/sim/state';
import { changeZone } from '../src/sim/zones';
import { content, newGame } from './helpers';
import { newWorld } from './worldHelpers';

const manifest = manifestJson as unknown as SoundManifest;

function frame(events: SimEvent[] = [], ready = true): MusicFrame {
  return {
    screen: 'game',
    unlocked: true,
    indoor: false,
    events,
    scopeReady: () => ready,
    flightMs: () => 240,
  };
}

/** The Trenches with no enemies, and a helper that adds one. */
function trenches() {
  const { state, ctx } = newGame(3);
  changeZone(state, ctx, 'zone_trenches', { x: 20, y: 91 }, []);
  state.zone.enemies = [];
  let n = 900;
  const add = (defId: string, target: string | null = 'player') => {
    const e = newEnemy(`e${n++}`, defId, 20, 87, content(), false);
    e.target = target;
    state.zone.enemies.push(e);
    return e;
  };
  return { state, ctx, add };
}

describe('BOSS_MUSIC', () => {
  it('maps every def.boss enemy in content to one of the eight boss themes', () => {
    const bosses = [...content().enemies.values()].filter((e) => e.boss).map((e) => e.id);
    expect(bosses.length).toBeGreaterThan(0);
    for (const id of bosses) expect(BOSS_MUSIC_IDS, id).toContain(BOSS_MUSIC[id]);
    expect(Object.keys(BOSS_MUSIC).sort()).toEqual([...bosses].sort());
  });

  it('agrees with the manifest: each theme lists its bosses and its scope is boss:<id>', () => {
    for (const [defId, musicId] of Object.entries(BOSS_MUSIC)) {
      const p1 = manifest.sounds.find((s) => s.id === `mus_boss_${musicId}_p1`);
      const p2 = manifest.sounds.find((s) => s.id === `mus_boss_${musicId}_p2`);
      expect(p1?.bosses, defId).toContain(defId);
      expect(p2?.bosses, defId).toContain(defId);
      expect(p1?.scope).toBe(`boss:${musicId}`);
    }
  });
});

describe('engaged boss', () => {
  it("is engaged when it targets the player or the player's Sproto", () => {
    const { state, add } = trenches();
    const boss = add('enemy_sludge_mother');
    expect(engagedBoss(state, content())).toMatchObject({
      enemyId: boss.id,
      defId: 'enemy_sludge_mother',
      musicId: 'sludge_mother',
      hpShare: 1,
      level: 25,
    });
    boss.target = 'sproto';
    expect(engagedBoss(state, content())?.enemyId).toBe(boss.id);
    boss.target = null;
    expect(engagedBoss(state, content())).toBeNull();
  });

  it('is not engaged when dead or waiting to respawn', () => {
    const { state, add } = trenches();
    const boss = add('enemy_sludge_mother');
    boss.respawnAt = state.tick + 10;
    expect(engagedBoss(state, content())).toBeNull();
    boss.respawnAt = null;
    boss.hp = 0;
    expect(engagedBoss(state, content())).toBeNull();
  });

  it('the highest-level boss wins', () => {
    const { state, add } = trenches();
    add('enemy_sludge_mother');
    const chief = add('enemy_wrongnamer_chief');
    add('enemy_building_inspector');
    expect(engagedBoss(state, content())?.enemyId).toBe(chief.id);
  });

  it('online: targets are the player entity ids, so only the owner sees their boss', () => {
    const { views, ctx } = newWorld(['a', 'b'], 9);
    for (const v of Object.values(views)) changeZone(v, ctx, 'zone_trenches', { x: 20, y: 91 }, []);
    const zone = views.a.zone;
    zone.enemies = [];
    const mother = newEnemy('e900', 'enemy_sludge_mother', 20, 87, content(), false);
    mother.owner = 'a';
    mother.target = views.a.selfId;
    zone.enemies.push(mother);
    expect(engagedBoss(views.a, content())?.enemyId).toBe('e900');
    expect(engagedBoss(views.b, content())).toBeNull();
  });

  it('phase 2 starts at exactly half HP', () => {
    const { state, add } = trenches();
    const boss = add('enemy_sludge_mother');
    const def = content().enemies.get('enemy_sludge_mother')!;
    boss.hp = def.hp * MUSIC.phaseShare + 1;
    expect(engagedBoss(state, content())!.hpShare).toBeGreaterThan(MUSIC.phaseShare);
    boss.hp = def.hp * MUSIC.phaseShare;
    expect(engagedBoss(state, content())!.hpShare).toBe(MUSIC.phaseShare);
  });
});

describe('musicInput', () => {
  it('reports the boss, its scope readiness, and its defeat with the flight delay', () => {
    const { state, add } = trenches();
    const mem = newMusicMemory();
    const boss = add('enemy_sludge_mother');
    let input = musicInput(state, content(), mem, frame([], false));
    expect(input.boss?.enemyId).toBe(boss.id);
    expect(input.bossReady).toBe(false);
    input = musicInput(state, content(), mem, frame());
    expect(input.bossReady).toBe(true);
    // The death tick: no longer engaged, but the death event names the engaged id.
    boss.respawnAt = state.tick + 50;
    boss.target = null;
    input = musicInput(state, content(), mem, frame([{ type: 'death', entityId: boss.id }]));
    expect(input.boss).toBeNull();
    expect(input.bossDefeated).toEqual({ enemyId: boss.id, delayMs: 240 });
    // Nothing the tick after.
    expect(musicInput(state, content(), mem, frame()).bossDefeated).toBeNull();
  });

  it('falls back to the "is defeated!" line when no death event is seen', () => {
    const { state, add } = trenches();
    const mem = newMusicMemory();
    const boss = add('enemy_sludge_mother');
    musicInput(state, content(), mem, frame());
    boss.target = null;
    const input = musicInput(
      state,
      content(),
      mem,
      frame([
        {
          type: 'message',
          kind: 'levelup',
          text: 'Sludge Mother is defeated! The way forward is open.',
        },
      ]),
    );
    expect(input.bossDefeated?.enemyId).toBe(boss.id);
  });

  it('combat: a non-boss enemy on you, your own Attack, or a recent attack involving you', () => {
    const { state, add } = trenches();
    const mem = newMusicMemory();
    expect(musicInput(state, content(), mem, frame()).combat).toBe(false);
    const rat = add('enemy_sludgeling');
    expect(musicInput(state, content(), mem, frame()).combat).toBe(true);
    rat.target = null;
    expect(musicInput(state, content(), mem, frame()).combat).toBe(false);
    state.player.action = { targetId: rat.id, action: 'Attack', nextAttemptTick: null };
    expect(musicInput(state, content(), mem, frame()).combat).toBe(true);
    state.player.action = null;
    // A boss on you is boss music, not combat.
    add('enemy_sludge_mother');
    expect(musicInput(state, content(), mem, frame()).combat).toBe(false);
  });

  it('combat hysteresis: an attack involving you counts for 4 ticks', () => {
    const { state } = trenches();
    const mem = newMusicMemory();
    const hit: SimEvent[] = [
      { type: 'attack', attackerId: 'e1', targetId: 'player', style: 'melee' },
    ];
    expect(musicInput(state, content(), mem, frame(hit)).combat).toBe(true);
    state.tick += MUSIC.combatRecentTicks;
    expect(musicInput(state, content(), mem, frame()).combat).toBe(true);
    state.tick += 1;
    expect(musicInput(state, content(), mem, frame()).combat).toBe(false);
    // Someone else's fight does not count; a hitsplat on your Sproto does.
    const other: SimEvent[] = [
      { type: 'attack', attackerId: 'e1', targetId: 'p:zed', style: 'gun' },
    ];
    expect(musicInput(state, content(), mem, frame(other)).combat).toBe(false);
    expect(
      musicInput(
        state,
        content(),
        mem,
        frame([{ type: 'hitsplat', targetId: 'sproto', damage: 2 }]),
      ).combat,
    ).toBe(true);
  });

  it('health share, death and first visits', () => {
    const { state, ctx } = trenches();
    const mem = newMusicMemory();
    let input = musicInput(state, content(), mem, frame());
    expect(input.hpShare).toBe(1);
    expect(input.dead).toBe(false);
    expect(input.firstVisit).toBe(true);
    expect(musicInput(state, content(), mem, frame()).firstVisit).toBe(false);
    state.player.hp = Math.floor(state.player.hp / 4);
    expect(musicInput(state, content(), mem, frame()).hpShare).toBeLessThanOrEqual(0.25);
    state.player.dyingUntil = state.tick + 5;
    expect(musicInput(state, content(), mem, frame()).dead).toBe(true);
    changeZone(state as GameState, ctx, 'zone_treasury', { x: 27, y: 30 }, []);
    input = musicInput(state, content(), mem, frame());
    expect(input.zoneId).toBe('zone_treasury');
    expect(input.firstVisit).toBe(true);
    changeZone(state, ctx, 'zone_trenches', { x: 20, y: 91 }, []);
    expect(musicInput(state, content(), mem, frame()).firstVisit).toBe(false);
  });
});
