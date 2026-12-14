/**
 * Animation-synced sound beats (docs/audio/SOUND_ARCHITECTURE.md §2.10): footfalls at the heel
 * strike, pick and hammer strikes on the swing, the renderer's AnimEvents, and their sounds.
 */
import * as THREE from 'three';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { animSounds, buildAnimContext, type AnimSoundContext } from '../src/audio/animSounds';
import { TIMING, VOICES } from '../src/audio/config';
import { buildActor, type ActorModel } from '../src/render/actors';
import {
  ATTACK_MS,
  crossed,
  FALL_MS,
  footfallsBetween,
  GESTURE_BEAT_U,
  GESTURE_HZ,
  HAMMER_HZ,
  HAMMER_STRIKE_U,
  JAB_PEAK_K,
  LUNGE_PEAK_K,
  MELEE_IMPACT_K,
  MELEE_STRIKE_K,
  MELEE_SWING_K,
  meleeStrikeOf,
  STRIDE_RAD_PER_TILE,
  SWING_HZ,
  SWING_STRIKE_U,
  swingRaise,
  THROW_RELEASE_MS,
} from '../src/render/animate';
import { setAnimEventSink, type AnimEvent } from '../src/render/animEvents';
import { EntityRenderer } from '../src/render/entities';
import type { AssetLoader } from '../src/render/loader';
import { PLAYER_ID, type GameState } from '../src/sim/state';
import { content, give, newGame, objectOf } from './helpers';

const PI = Math.PI;

describe('footfallsBetween', () => {
  /** Walks `tiles` tiles in frames of `perFrame` tiles; counts footfalls. */
  const walk = (motion: 'legs' | 'walk' | 'hop' | 'float', tiles: number, perFrame: number) => {
    // Start off any footfall boundary, so the last tile's landing isn't a rounding question.
    let phase = 0.3;
    let falls = 0;
    for (let d = 0; d < tiles - 1e-9; d += perFrame) {
      const next = phase + perFrame * STRIDE_RAD_PER_TILE;
      falls += footfallsBetween(phase, next, motion);
      phase = next;
    }
    return falls;
  };

  it.each(['legs', 'walk', 'hop'] as const)('is one footfall per tile for %s', (motion) => {
    // Walking: one tile per 600 ms tick at 60 fps; running: two.
    expect(walk(motion, 8, 1 / 36)).toBe(8);
    expect(walk(motion, 8, 2 / 36)).toBe(8);
  });

  it('is never for a floater', () => {
    expect(walk('float', 8, 1 / 36)).toBe(0);
  });

  it('strikes the heel at π/2 for legs and lands at π for bodies', () => {
    expect(footfallsBetween(PI / 2 - 0.01, PI / 2 + 0.01, 'legs')).toBe(1);
    expect(footfallsBetween(PI / 2 - 0.01, PI / 2 + 0.01, 'hop')).toBe(0);
    expect(footfallsBetween(PI - 0.01, PI + 0.01, 'walk')).toBe(1);
    expect(footfallsBetween(PI - 0.01, PI + 0.01, 'legs')).toBe(0);
  });
});

describe('crossed', () => {
  /** Strikes over `seconds` at 60 fps; returns their times. */
  const strikes = (hz: number, at: number, seconds: number) => {
    const out: number[] = [];
    for (let f = 1; f <= seconds * 60; f++) {
      if (crossed((f - 1) / 60, f / 60, hz, at)) out.push(f / 60);
    }
    return out;
  };

  it('fires once per pick swing, as the pick comes down at u = 0.78', () => {
    const times = strikes(SWING_HZ, SWING_STRIKE_U, 10);
    expect(times.length).toBe(11);
    for (let i = 1; i < times.length; i++) {
      expect(times[i] - times[i - 1]).toBeCloseTo(1 / SWING_HZ, 1);
    }
    // At the strike the pick has just finished coming down.
    const u = (times[0] * SWING_HZ) % 1;
    expect(u).toBeGreaterThanOrEqual(SWING_STRIKE_U);
    expect(swingRaise(u)).toBe(0);
    expect(swingRaise(SWING_STRIKE_U - 0.05)).toBeGreaterThan(0);
  });

  it('fires once per hammer blow at 0.75', () => {
    const times = strikes(HAMMER_HZ, HAMMER_STRIKE_U, 10);
    expect(times.length).toBe(18);
    for (let i = 1; i < times.length; i++) {
      expect(times[i] - times[i - 1]).toBeCloseTo(1 / HAMMER_HZ, 1);
    }
  });

  it('never fires twice in one frame or on a still clock', () => {
    expect(crossed(5, 5, SWING_HZ, SWING_STRIKE_U)).toBe(false);
    expect(crossed(5.2, 5.1, SWING_HZ, SWING_STRIKE_U)).toBe(false);
  });
});

describe('timing constants', () => {
  it('match the audio TIMING mirror', () => {
    expect(ATTACK_MS).toBe(TIMING.attackMs);
    expect(MELEE_SWING_K).toBe(TIMING.meleeSwingK);
    expect(MELEE_IMPACT_K).toBe(TIMING.meleeImpactK);
    expect(JAB_PEAK_K).toBe(TIMING.unarmedImpactK);
    expect(LUNGE_PEAK_K).toBe(TIMING.lungeImpactK);
    expect(FALL_MS).toBe(TIMING.fallMs);
    expect(THROW_RELEASE_MS).toBeCloseTo(TIMING.throwReleaseMs);
    expect(SWING_HZ).toBe(TIMING.swingHz);
    expect(SWING_STRIKE_U).toBe(TIMING.swingStrikeU);
    expect(HAMMER_HZ).toBe(TIMING.hammerHz);
    expect(HAMMER_STRIKE_U).toBe(TIMING.hammerStrikeU);
    // The gesture beat is the top of sin(t × 2.3).
    expect(Math.sin(2 * PI * GESTURE_BEAT_U)).toBeCloseTo(1);
    expect(GESTURE_HZ * 2 * PI).toBeCloseTo(2.3);
  });

  it('pick the melee animation from the actor', () => {
    const humanoid = buildActor({ placeholder: 'humanoid', color: '#777', scale: 1 })!;
    expect(meleeStrikeOf({ ...humanoid, right: null })).toBe('jab');
    expect(meleeStrikeOf({ ...humanoid, right: 'melee' })).toBe('club');
    expect(meleeStrikeOf({ joints: null, right: null })).toBe('lunge');
    expect(MELEE_STRIKE_K.club * ATTACK_MS).toBeCloseTo(286);
  });
});

// ── The renderer ────────────────────────────────────────────────────────────

/** HpBar draws on a canvas: a do-nothing one is enough here (tests run in node). */
const fakeCanvas = () => ({
  width: 0,
  height: 0,
  getContext: () => new Proxy({}, { get: () => () => undefined }),
});
let hadDocument = false;
beforeAll(() => {
  hadDocument = 'document' in globalThis;
  if (!hadDocument) {
    (globalThis as { document?: unknown }).document = { createElement: fakeCanvas };
  }
});
afterAll(() => {
  if (!hadDocument) delete (globalThis as { document?: unknown }).document;
});

const assets = {
  create: () => new THREE.Group(),
  actor: (): ActorModel => buildActor({ placeholder: 'humanoid', color: '#777', scale: 1 })!,
  iconTexture: () => new THREE.Texture(),
} as unknown as AssetLoader;

function renderer(state: GameState) {
  const events: AnimEvent[] = [];
  setAnimEventSink((e) => events.push(e));
  const r = new EntityRenderer(new THREE.Scene(), assets, content(), state);
  return { r, events };
}
afterEach(() => setAnimEventSink(null));

/** Draws frames at 60 fps for `ms`, moving `t` from 0 to 1 over each 600 ms tick. */
function frames(r: EntityRenderer, state: GameState, from: number, ms: number) {
  for (let now = from; now < from + ms; now += 1000 / 60) {
    r.update(state, ((now - from) % 600) / 600, 1 / 60, now);
  }
}

describe('EntityRenderer beats', () => {
  it('reports a snap on a teleport-sized move', () => {
    const { state } = newGame();
    const { r, events } = renderer(state);
    frames(r, state, 0, 100);
    events.length = 0;
    const p = state.player;
    p.pos = { x: p.pos.x + 6, y: p.pos.y };
    p.stepsThisTick = [{ ...p.pos }];
    r.update(state, 0, 1 / 60, 200);
    const snap = events.find((e) => e.kind === 'snap' && e.id === PLAYER_ID);
    expect(snap).toMatchObject({ x: p.pos.x + 0.5, z: p.pos.y + 0.5 });
    expect(events.some((e) => e.kind === 'step' && e.id === PLAYER_ID)).toBe(false);
  });

  it('reports one footfall per tile walked', () => {
    const { state } = newGame();
    const { r, events } = renderer(state);
    r.update(state, 1, 1 / 60, 0);
    events.length = 0;
    const p = state.player;
    let now = 16;
    for (let i = 0; i < 4; i++) {
      const from = { ...p.pos };
      p.pos = { x: p.pos.x + 1, y: p.pos.y };
      p.stepsThisTick = [from, { ...p.pos }];
      frames(r, state, now, 600);
      now += 600;
    }
    const steps = events.filter((e) => e.kind === 'step' && e.id === PLAYER_ID);
    expect(steps.length).toBe(4);
    expect(steps[0]).toMatchObject({ motion: 'legs', running: false });
  });

  it('reports pick strikes while mining, about one per 909 ms', () => {
    const { state, ctx } = newGame();
    give(state, 'item_pick_rusty');
    const rack = objectOf(state, 'obj_rack_dusty', 36, 28);
    state.player.pos = { x: 35, y: 28 };
    state.player.stepsThisTick = [{ ...state.player.pos }];
    state.player.action = { targetId: rack.id, action: 'Mine', nextAttemptTick: 3 };
    void ctx;
    const { r, events } = renderer(state);
    frames(r, state, 0, 5000);
    const strikes = events.filter((e) => e.kind === 'workStrike');
    expect(strikes.length).toBeGreaterThanOrEqual(5);
    expect(strikes.length).toBeLessThanOrEqual(6);
    expect(strikes[0]).toMatchObject({ anim: 'swing', skillId: 'mining' });
  });

  it('reports gesture beats and the loop for fundraising', () => {
    const { state } = newGame();
    give(state, 'item_donor_list');
    const table = objectOf(state, 'obj_donor_chicken', 3, 24);
    state.player.pos = { x: 3, y: 25 };
    state.player.stepsThisTick = [{ ...state.player.pos }];
    state.player.action = { targetId: table.id, action: 'Work the room', nextAttemptTick: 3 };
    const { r, events } = renderer(state);
    frames(r, state, 0, 6000);
    expect(events.find((e) => e.kind === 'workLoop')).toEqual({
      kind: 'workLoop',
      skillId: 'fundraising',
    });
    const beats = events.filter((e) => e.kind === 'workStrike');
    expect(beats.length).toBeGreaterThanOrEqual(2);
    expect(beats[0]).toMatchObject({ anim: 'gesture', skillId: 'fundraising' });
    state.player.action = null;
    frames(r, state, 6000, 100);
    expect(events.at(-1)).toEqual({ kind: 'workLoop', skillId: null });
  });

  it('reports node depletion, new ground items and enemy respawns, but not on zone build', () => {
    const { state } = newGame();
    state.zone.groundItems.push({
      id: 'g900',
      itemId: 'item_scrap_hash',
      qty: 1,
      x: 3,
      y: 3,
      despawnTick: 9999,
    });
    const { r, events } = renderer(state);
    r.update(state, 1, 1 / 60, 0);
    expect(events.some((e) => e.kind === 'groundItem' || e.kind === 'objectState')).toBe(false);

    const rack = objectOf(state, 'obj_rack_dusty', 36, 28);
    rack.depletedUntil = 50;
    state.zone.groundItems.push({
      id: 'g901',
      itemId: 'item_scrap_hash',
      qty: 1,
      x: 4,
      y: 5,
      despawnTick: 9999,
    });
    const enemy = state.zone.enemies[0];
    enemy.respawnAt = 40;
    r.update(state, 1, 1 / 60, 16);
    enemy.respawnAt = null;
    r.update(state, 1, 1 / 60, 32);
    expect(events).toContainEqual({
      kind: 'objectState',
      id: rack.id,
      defId: 'obj_rack_dusty',
      depleted: true,
    });
    expect(events).toContainEqual({ kind: 'groundItem', id: 'g901', x: 4.5, z: 5.5 });
    // A death needs markDeath before the respawn branch sees it.
    r.markDeath(enemy.id, 0);
    enemy.respawnAt = 40;
    r.update(state, 1, 1 / 60, 48);
    enemy.respawnAt = null;
    r.update(state, 1, 1 / 60, 64);
    expect(events.find((e) => e.kind === 'enemyRespawn')).toMatchObject({
      id: enemy.id,
      defId: enemy.defId,
      x: enemy.x + 0.5,
      z: enemy.y + 0.5,
    });
  });

  it('reports the melee animation per attacker', () => {
    const { state } = newGame();
    const { r } = renderer(state);
    expect(r.meleeStrikeOf(PLAYER_ID)).toBe('jab');
    expect(r.meleeStrikeOf('nobody')).toBeNull();
  });
});

// ── AnimEvent → sound ───────────────────────────────────────────────────────

function animCtx(over: Partial<AnimSoundContext> = {}): AnimSoundContext {
  return {
    selfId: PLAYER_ID,
    kindOf: (id) =>
      id === PLAYER_ID
        ? 'self'
        : id.startsWith('e')
          ? 'enemy'
          : id.startsWith('p:')
            ? 'other'
            : null,
    enemyDefId: (id) =>
      ({ e1: 'enemy_sludgeling', e2: 'enemy_dump_golem', e3: 'enemy_heckler' })[id] ?? null,
    surfaceAt: () => 'grass',
    listener: () => ({ x: 0, z: 0 }),
    gatherSkillOf: (defId) => (defId === 'obj_rack_dusty' ? 'mining' : null),
    ...over,
  };
}

describe('animSounds', () => {
  const step = (id: string, x = 1, motion: 'legs' | 'walk' | 'hop' = 'legs'): AnimEvent => ({
    kind: 'step',
    id,
    x,
    z: 0,
    running: false,
    motion,
  });

  it('plays your steps quietly and others’ positionally within 10 tiles', () => {
    const [mine] = animSounds(step(PLAYER_ID), animCtx());
    expect(mine).toMatchObject({ trigger: 'step.grass', self: true, gainDb: TIMING.selfStepDb });
    const [theirs] = animSounds(step('p:bob', 4), animCtx());
    expect(theirs).toMatchObject({
      trigger: 'step.grass',
      where: { x: 4, z: 0 },
      gainDb: TIMING.otherStepDb,
      priority: VOICES.priority.othersFootsteps,
    });
    expect(animSounds(step('p:bob', 11), animCtx())).toEqual([]);
  });

  it('gives blobs a squelch, heavy families a stomp and enemies their def', () => {
    expect(animSounds(step('e1', 1, 'hop'), animCtx())[0].trigger).toBe('step.blob');
    expect(animSounds(step('e2'), animCtx())[0].trigger).toBe('step.heavy');
    expect(animSounds(step('e3'), animCtx())[0].trigger).toBe('step.grass.enemy_heckler');
  });

  it('strikes on the animation and ticks gestures, gently, as your own sound', () => {
    const strike = (anim: 'swing' | 'hammer' | 'gesture', skillId: string) =>
      animSounds({ kind: 'workStrike', anim, skillId, x: 0, z: 0 }, animCtx())[0];
    expect(strike('swing', 'mining')).toMatchObject({
      trigger: 'skill.mining.strike',
      self: true,
      priority: VOICES.priority.skilling,
    });
    expect(strike('hammer', 'construction').trigger).toBe('skill.construction.strike');
    expect(strike('gesture', 'lobbying').trigger).toBe('skill.lobbying.work');
    expect(animSounds({ kind: 'workLoop', skillId: 'spin' }, animCtx())).toEqual([]);
  });

  it('maps node, loot, respawn and others’ teleport beats', () => {
    const c = animCtx();
    expect(
      animSounds({ kind: 'objectState', id: 'o1', defId: 'obj_rack_dusty', depleted: true }, c),
    ).toMatchObject([{ trigger: 'skill.node.deplete.rack', where: { entityId: 'o1' } }]);
    expect(
      animSounds({ kind: 'objectState', id: 'o1', defId: 'obj_rack_dusty', depleted: false }, c)[0]
        .trigger,
    ).toBe('skill.node.respawn');
    expect(animSounds({ kind: 'groundItem', id: 'g1', x: 3, z: 0 }, c)[0].trigger).toBe(
      'world.loot.drop',
    );
    // Your own drop lands on your tile: the state diff plays that one.
    expect(animSounds({ kind: 'groundItem', id: 'g1', x: 0.2, z: 0 }, c)).toEqual([]);
    expect(
      animSounds({ kind: 'enemyRespawn', id: 'e1', defId: 'enemy_sludgeling', x: 2, z: 2 }, c)[0]
        .trigger,
    ).toBe('creature.respawn');
    expect(animSounds({ kind: 'snap', id: 'p:bob', x: 2, z: 2 }, c)[0].trigger).toBe(
      'world.teleport.arrive',
    );
    expect(animSounds({ kind: 'snap', id: PLAYER_ID, x: 2, z: 2 }, c)).toEqual([]);
  });

  it('reads the real surface and node skill from the state', () => {
    const { state } = newGame();
    const c = buildAnimContext(state, content(), () => null);
    const zone = content().zones.get(state.zone.id)!;
    const y = zone.tiles.findIndex((row) => row.includes('='));
    const x = zone.tiles[y].indexOf('=');
    expect(
      animSounds(step(PLAYER_ID, x + 0.5), { ...c, surfaceAt: (sx) => c.surfaceAt(sx, y + 0.5) })[0]
        .trigger,
    ).toBe('step.carpet');
    expect(c.gatherSkillOf('obj_lobbyist_junior')).toBe('lobbying');
  });

  it('silent beats share one frozen empty result; the context knows enemies from the state', () => {
    const quiet = animSounds({ kind: 'workLoop', skillId: 'spin' }, animCtx());
    expect(quiet).toBe(animSounds({ kind: 'workLoop', skillId: null }, animCtx()));
    expect(Object.isFrozen(quiet)).toBe(true);
    const { state } = newGame();
    const c = buildAnimContext(state, content(), () => null);
    const enemy = state.zone.enemies[0];
    expect(c.kindOf(enemy.id)).toBe('enemy');
    expect(c.enemyDefId(enemy.id)).toBe(enemy.defId);
    expect(c.kindOf(PLAYER_ID)).toBe('self');
    expect(c.kindOf('p:bob')).toBe('other');
    expect(c.enemyDefId('e_nobody')).toBeNull();
  });
});
