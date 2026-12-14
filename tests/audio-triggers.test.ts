/**
 * WP3 trigger layer (docs/audio/SOUND_ARCHITECTURE.md §2.10): SimEvents → timed, positioned
 * trigger calls; the weapon, creature and surface tables; state diffs.
 */
import { describe, expect, it } from 'vitest';
import { isKnownTrigger, triggerChain } from '../src/audio/catalog';
import { MESSAGE_RULES } from '../src/audio/messageTriggers';
import { TIMING, VOICES } from '../src/audio/config';
import { CREATURE_FAMILIES, ENEMY_FAMILY, familyOf, vocalRateOf } from '../src/audio/creatures';
import manifest from '../src/audio/sound_manifest.json';
import { gameplayDiff, snapshot } from '../src/audio/stateDiff';
import { surfaceAt, surfaceOfTerrain, SURFACES, TERRAIN_SURFACE } from '../src/audio/surfaces';
import {
  buildTriggerContext,
  combatTriggers,
  entityKindIn,
  hitDelays,
  kindOfId,
  type EnemyInfo,
  type MeleeStrike,
  type TriggerContext,
} from '../src/audio/triggers';
import type { TriggerCall } from '../src/audio/types';
import { fireTrigger, swingTrigger, WEAPON_FAMILY, weaponAction } from '../src/audio/weapons';
import { PLAYER_ID, SPROTO_ID, type SimEvent } from '../src/sim/state';
import { runTick } from '../src/sim/tick';
import { content, give, newGame } from './helpers';

const P = VOICES.priority;
const ATTACK = TIMING.attackMs;

/** Every trigger a manifest entry claims. */
const CLAIMED = new Set(
  (manifest as { sounds: { triggers: string[] }[] }).sounds.flatMap((s) => s.triggers),
);
const resolves = (trigger: string) => triggerChain(trigger).some((t) => CLAIMED.has(t));

const ENEMIES: Record<string, EnemyInfo> = {
  e1: { defId: 'enemy_sludgeling', boss: false, hp: 6, type: 'melee' },
  e2: { defId: 'enemy_comment_troll', boss: false, hp: 9, type: 'melee' },
  e3: { defId: 'enemy_sockpuppet', boss: false, hp: 20, type: 'shield' },
  e4: { defId: 'enemy_sludge_mother', boss: true, hp: 80, type: 'melee' },
  e5: { defId: 'enemy_spam_bot', boss: false, hp: 4, type: 'melee' },
};

/** A hand-built context: a pistol, flights per target, and fixed melee animations. */
function ctx(over: Partial<TriggerContext> = {}, flight: Record<string, number> = {}) {
  const strikes: Record<string, MeleeStrike> = {};
  const base: TriggerContext = {
    selfId: PLAYER_ID,
    sprotoId: SPROTO_ID,
    kindOf: (id) => kindOfId(id),
    enemyDef: (id) => ENEMIES[id] ?? null,
    weaponOf: (id) =>
      id === PLAYER_ID ? 'gun_campaign_pistol' : id === 'p:bob' ? 'item_veto_hammer' : null,
    sprotoDef: (id) => (id === SPROTO_ID ? 'sp_champion' : id === 's:bob' ? 'sp_sniper' : null),
    meleeStrike: (id) => strikes[id] ?? null,
    flightMs: (id) => flight[id],
    splashDelayMs: 0,
    maxHp: (id) => (id === PLAYER_ID ? 50 : (ENEMIES[id]?.hp ?? 10)),
  };
  return { ...base, ...over, strikes };
}

const find = (calls: TriggerCall[], trigger: string) => calls.find((c) => c.trigger === trigger);
const all = (calls: TriggerCall[], prefix: string) =>
  calls.filter((c) => c.trigger.startsWith(prefix));

describe('combat timing', () => {
  it('fires a gun at 0 and lands the shot on arrival', () => {
    const c = ctx({}, { e2: 310 });
    const calls = combatTriggers(
      [
        { type: 'attack', attackerId: PLAYER_ID, targetId: 'e2', style: 'gun' },
        { type: 'hitsplat', targetId: 'e2', damage: 3 },
      ],
      c,
    );
    expect(find(calls, 'combat.fire.gun_campaign_pistol')).toMatchObject({
      delayMs: 0,
      self: true,
      priority: P.self,
    });
    expect(find(calls, 'combat.impact.shot')).toMatchObject({ delayMs: 310, self: true });
    expect(find(calls, 'creature.hurt.goblin.enemy_comment_troll')).toMatchObject({
      delayMs: 310,
      where: { entityId: 'e2' },
    });
  });

  it('swings a club at 182 ms and lands it at 286 ms', () => {
    const c = ctx({ weaponOf: () => 'item_iron_gavel' });
    const calls = combatTriggers(
      [
        { type: 'attack', attackerId: PLAYER_ID, targetId: 'e2', style: 'melee' },
        { type: 'hitsplat', targetId: 'e2', damage: 2 },
      ],
      c,
    );
    expect(find(calls, 'combat.swing.item_iron_gavel')!.delayMs).toBeCloseTo(182);
    expect(find(calls, 'combat.impact.melee')!.delayMs).toBeCloseTo(286);
    expect(ATTACK * TIMING.meleeSwingK).toBeCloseTo(182);
  });

  it('lands an unarmed jab at 156 ms and a blob lunge at 260 ms', () => {
    const c = ctx();
    c.strikes['p:amy'] = 'jab';
    const jab = combatTriggers(
      [
        { type: 'attack', attackerId: 'p:amy', targetId: 'e2', style: 'melee' },
        { type: 'hitsplat', targetId: 'e2', damage: 1 },
      ],
      c,
    );
    expect(find(jab, 'combat.impact.unarmed')!.delayMs).toBeCloseTo(156);
    // No wind-up whoosh for a jab.
    expect(all(jab, 'combat.swing')).toHaveLength(0);

    // A sludgeling is a blob: with no renderer it still lunges.
    const lunge = combatTriggers(
      [
        { type: 'attack', attackerId: 'e1', targetId: PLAYER_ID, style: 'melee' },
        { type: 'hitsplat', targetId: PLAYER_ID, damage: 1 },
      ],
      ctx({ meleeStrike: undefined }),
    );
    expect(find(lunge, 'combat.impact.claw')!.delayMs).toBeCloseTo(260);
    expect(find(lunge, 'combat.hurt.player')!.delayMs).toBeCloseTo(260);
    expect(find(lunge, 'creature.attack.sludge.enemy_sludgeling')).toMatchObject({ delayMs: 0 });
  });

  it('throws a rock at 208 ms and lands it at the flight time (which includes the release)', () => {
    const c = ctx({}, { e2: 208 + 250 });
    const calls = combatTriggers(
      [
        { type: 'attack', attackerId: SPROTO_ID, targetId: 'e2', style: 'rock' },
        { type: 'hitsplat', targetId: 'e2', damage: 4 },
      ],
      c,
    );
    expect(find(calls, 'sproto.attack.sp_champion')).toMatchObject({
      delayMs: TIMING.throwReleaseMs,
      where: { entityId: SPROTO_ID },
      priority: P.ownSproto,
    });
    expect(find(calls, 'combat.impact.rock')!.delayMs).toBe(458);
  });

  it('booms a shell on arrival and lands splash hits at splashDelay', () => {
    const c = ctx({ weaponOf: () => 'gun_hash_cannon', splashDelayMs: 420 }, { e2: 420 });
    const events: SimEvent[] = [
      { type: 'attack', attackerId: PLAYER_ID, targetId: 'e2', style: 'explosive' },
      { type: 'hitsplat', targetId: 'e1', damage: 2 },
      { type: 'hitsplat', targetId: 'e2', damage: 9 },
    ];
    const calls = combatTriggers(events, c);
    expect(find(calls, 'combat.fire.gun_hash_cannon')!.delayMs).toBe(0);
    expect(all(calls, 'combat.explode')).toHaveLength(1);
    expect(find(calls, 'combat.explode')!.delayMs).toBe(420);
    expect(find(calls, 'creature.hurt.sludge.enemy_sludgeling')!.delayMs).toBe(420);
    expect(hitDelays(events, c).get('e1')).toBe(420);
  });

  it('poofs a kill on its killing blow and drops the body 450 ms later', () => {
    const c = ctx({ weaponOf: () => 'item_gavel' });
    const calls = combatTriggers(
      [
        { type: 'attack', attackerId: PLAYER_ID, targetId: 'e2', style: 'melee' },
        { type: 'hitsplat', targetId: 'e2', damage: 9 },
        { type: 'death', entityId: 'e2' },
      ],
      c,
    );
    const hit = ATTACK * TIMING.meleeImpactK;
    expect(find(calls, 'combat.poof')!.delayMs).toBeCloseTo(hit);
    expect(find(calls, 'creature.death.goblin.enemy_comment_troll')!.delayMs).toBeCloseTo(hit);
    expect(find(calls, 'combat.bodyfall')!.delayMs).toBeCloseTo(hit + TIMING.fallMs);
    // The killing blow gets the death vocal, not a hurt one.
    expect(all(calls, 'creature.hurt')).toHaveLength(0);

    const blob = combatTriggers(
      [
        { type: 'attack', attackerId: PLAYER_ID, targetId: 'e1', style: 'gun' },
        { type: 'death', entityId: 'e1' },
      ],
      ctx({}, { e1: 300 }),
    );
    expect(find(blob, 'combat.splat_settle')!.delayMs).toBe(300 + TIMING.fallMs);
  });

  it('plays the player death at once and the fall after FALL_MS', () => {
    const calls = combatTriggers([{ type: 'death', entityId: PLAYER_ID }], ctx());
    expect(find(calls, 'combat.death.player')).toMatchObject({ delayMs: 0, self: true });
    expect(find(calls, 'combat.bodyfall')).toMatchObject({ delayMs: TIMING.fallMs, self: true });
  });
});

describe('combat sounds', () => {
  it('makes heavy hurt (≥ 20% of max HP) louder, on the heavy variant', () => {
    const hurt = (damage: number) =>
      combatTriggers(
        [
          { type: 'attack', attackerId: 'e2', targetId: PLAYER_ID, style: 'melee' },
          { type: 'hitsplat', targetId: PLAYER_ID, damage },
        ],
        ctx(),
      );
    expect(find(hurt(9), 'combat.hurt.player')!.gainDb).toBeUndefined();
    expect(find(hurt(10), 'combat.hurt.player.heavy')).toMatchObject({
      gainDb: TIMING.heavyHurtDb,
      self: true,
    });
  });

  it('places others’ and enemies’ combat at the entity, at 40 or 60 when it involves you', () => {
    const c = ctx({}, { e5: 200 });
    const calls = combatTriggers(
      [
        { type: 'attack', attackerId: 'p:bob', targetId: 'e5', style: 'melee' },
        { type: 'hitsplat', targetId: 'e5', damage: 1 },
        { type: 'attack', attackerId: 'e2', targetId: PLAYER_ID, style: 'melee' },
        { type: 'attack', attackerId: 'e3', targetId: 'p:bob', style: 'melee' },
      ],
      c,
    );
    const swing = find(calls, 'combat.swing.item_veto_hammer')!;
    expect(swing.where).toEqual({ entityId: 'p:bob' });
    expect(swing.self).toBeUndefined();
    expect(swing.priority).toBe(P.others);
    expect(find(calls, 'combat.impact.melee')).toMatchObject({
      where: { entityId: 'e5' },
      priority: P.others,
    });
    expect(find(calls, 'creature.attack.goblin.enemy_comment_troll')).toMatchObject({
      where: { entityId: 'e2' },
      priority: P.engaged,
    });
    expect(find(calls, 'creature.attack.puppet.enemy_sockpuppet')).toMatchObject({
      where: { entityId: 'e3' },
      priority: P.unengaged,
    });
    // Every call that is not the local player's own is positional.
    for (const call of calls) expect(call.self === true || call.where !== undefined).toBe(true);
  });

  it('blocks on shields, clanks your armour, whiffs and ricochets on a 0', () => {
    const zero = (attackerId: string, targetId: string, style: 'melee' | 'gun') =>
      combatTriggers(
        [
          { type: 'attack', attackerId, targetId, style },
          { type: 'hitsplat', targetId, damage: 0 },
        ],
        ctx({ weaponOf: () => 'item_gavel' }, { e2: 200 }),
      ).map((c) => c.trigger);
    expect(zero(PLAYER_ID, 'e3', 'melee')).toContain('combat.block');
    expect(zero('e2', PLAYER_ID, 'melee')).toContain('combat.block.armour');
    expect(zero(PLAYER_ID, 'e2', 'melee')).toContain('combat.miss.melee');
    expect(zero(PLAYER_ID, 'e2', 'gun')).toContain('combat.miss.shot');
  });

  it('layers a sludge splat on hits to sludge and lets a boss hit like a boss', () => {
    const calls = combatTriggers(
      [
        { type: 'attack', attackerId: 'e4', targetId: PLAYER_ID, style: 'melee' },
        { type: 'hitsplat', targetId: PLAYER_ID, damage: 3 },
        { type: 'attack', attackerId: PLAYER_ID, targetId: 'e4', style: 'gun' },
        { type: 'hitsplat', targetId: 'e4', damage: 3 },
      ],
      ctx({}, { e4: 150 }),
    );
    expect(find(calls, 'combat.impact.boss')).toBeDefined();
    expect(find(calls, 'creature.attack.sludge.enemy_sludge_mother')).toMatchObject({
      priority: P.boss,
      rate: vocalRateOf('enemy_sludge_mother'),
    });
    expect(find(calls, 'combat.impact.sludge')).toMatchObject({ delayMs: 150, priority: P.boss });
  });

  it('casts the teleport and stings a level-up once; boss beats are left to bossBeats', () => {
    const calls = combatTriggers(
      [
        { type: 'teleport' },
        { type: 'telegraph', kind: 'sludge', tiles: [[10, 4]], landsAtTick: 103 },
        { type: 'levelUp', skillId: 'melee', level: 5 },
        { type: 'levelUp', skillId: 'hitpoints', level: 6 },
      ],
      ctx(),
    );
    expect(find(calls, 'world.teleport.cast')).toMatchObject({ delayMs: 0, self: true });
    expect(all(calls, 'boss.')).toHaveLength(0);
    expect(all(calls, 'stg.level_up')).toHaveLength(1);
  });

  it('knocks out Sprotos and makes others’ deaths positional', () => {
    const calls = combatTriggers(
      [
        { type: 'death', entityId: SPROTO_ID },
        { type: 'death', entityId: 'p:bob' },
      ],
      ctx(),
    );
    expect(find(calls, 'sproto.ko')).toMatchObject({ where: { entityId: SPROTO_ID } });
    expect(find(calls, 'combat.bodyfall')).toMatchObject({
      where: { entityId: 'p:bob' },
      delayMs: TIMING.fallMs,
    });
  });
});

describe('content coverage', () => {
  it('every weapon in items.json resolves to a fire or swing sound', () => {
    const weapons = [...content().items.values()].filter((i) => i.weapon);
    expect(weapons.length).toBeGreaterThan(10);
    for (const item of weapons) {
      const family = WEAPON_FAMILY[item.id];
      expect(family, item.id).toBeDefined();
      const action = weaponAction(family);
      expect(action).toBe(item.weapon!.type === 'melee' ? 'swing' : 'fire');
      const trigger = action === 'fire' ? fireTrigger(item.id) : swingTrigger(item.id);
      expect(resolves(trigger), trigger).toBe(true);
    }
    expect(resolves(swingTrigger(null))).toBe(true);
  });

  it('every enemy def maps to a creature family that has sounds', () => {
    const families = new Set<string>(CREATURE_FAMILIES);
    for (const def of content().enemies.values()) {
      expect(ENEMY_FAMILY[def.id], def.id).toBeDefined();
      const family = familyOf(def.id);
      expect(families.has(family)).toBe(true);
      expect(resolves(`creature.hurt.${family}.${def.id}`), def.id).toBe(true);
      expect(resolves(`creature.death.${family}.${def.id}`), def.id).toBe(true);
    }
    // Every family in the table has manifest sounds.
    for (const family of CREATURE_FAMILIES) {
      expect(CLAIMED.has(`creature.hurt.${family}`), family).toBe(true);
    }
  });

  it('every walkable terrain id maps to a surface with footsteps', () => {
    for (const t of content().terrain.values()) {
      if (!t.walkable) continue;
      expect(TERRAIN_SURFACE[t.id], t.id).toBeDefined();
      for (const zone of content().zones.keys()) {
        expect(SURFACES).toContain(surfaceOfTerrain(t.id, zone));
      }
    }
    for (const s of SURFACES) expect(CLAIMED.has(`step.${s}`), s).toBe(true);
    expect(surfaceOfTerrain('floor', 'zone_ranch')).toBe('wood');
    expect(surfaceOfTerrain('floor', 'zone_treasury')).toBe('stone');
  });

  it('reads the surface under a position from the zone legend', () => {
    const { state } = newGame();
    const zone = content().zones.get(state.zone.id)!;
    const y = zone.tiles.findIndex((row) => row.includes(','));
    const x = zone.tiles[y].indexOf(',');
    expect(surfaceAt(content(), zone.id, state.zone.objects, x + 0.5, y + 0.5)).toBe('dirt');
    expect(surfaceAt(content(), 'zone_academy', [], -5, -5)).toBe('stone');
  });
});

describe('through the real sim', () => {
  it('a real shot from the player becomes a launch and a timed impact', () => {
    const { state, ctx: sim } = newGame(5);
    state.player.equipment.weapon = { itemId: 'gun_campaign_pistol', qty: 1 };
    state.player.equipment.ammo = { itemId: 'item_rounds', qty: 50 };
    const enemy = state.zone.enemies.find((e) => e.defId === 'enemy_sludgeling')!;
    state.player.pos = { x: enemy.x + 2, y: enemy.y };
    let events: SimEvent[] = [];
    for (let i = 0; i < 20 && !events.some((e) => e.type === 'attack'); i++) {
      events = runTick(
        state,
        sim,
        i === 0 ? [{ type: 'interact', targetId: enemy.id, action: 'Attack' }] : [],
      );
    }
    const prev = snapshot(state);
    const c = buildTriggerContext(
      { state, content: content(), prev },
      new Map([[enemy.id, 230]]),
      0,
    );
    const calls = combatTriggers(events, c);
    expect(find(calls, 'combat.fire.gun_campaign_pistol')).toMatchObject({ delayMs: 0 });
    const impact = calls.find(
      (x) => x.trigger === 'combat.impact.shot' || x.trigger === 'combat.miss.shot',
    );
    expect(impact!.delayMs).toBe(230);
    expect(c.kindOf(enemy.id)).toBe('enemy');
    expect(c.enemyDef(enemy.id)!.defId).toBe('enemy_sludgeling');
  });
});

describe('state diffs', () => {
  it('equips, swaps, unequips and reloads', () => {
    const { state } = newGame();
    const c = content();
    const before = snapshot(state);
    state.player.equipment.weapon = { itemId: 'staff_hopium', qty: 1 };
    state.player.equipment.body = { itemId: 'item_flak_vest', qty: 1 };
    state.player.equipment.ammo = { itemId: 'item_coom', qty: 20 };
    const after = snapshot(state);
    expect(gameplayDiff(before, after, c).map((t) => t.trigger)).toEqual([
      'item.equip.weapon.staff',
      'item.equip.armour.metal',
      'item.reload',
    ]);
    state.player.equipment.weapon = { itemId: 'item_veto_hammer', qty: 1 };
    state.player.equipment.body = null;
    state.player.equipment.ammo = null;
    const last = gameplayDiff(after, snapshot(state), c).map((t) => t.trigger);
    expect(last).toEqual(['item.equip.weapon.melee', 'item.unequip']);
    expect(gameplayDiff(null, after, c)).toEqual([]);
  });

  it('hears a drop and a pickup through the real sim', () => {
    const { state, ctx: sim } = newGame();
    give(state, 'item_raw_minor_scandal', 1);
    const slot = state.player.inventory.findIndex((s) => s?.itemId === 'item_raw_minor_scandal');
    let prev = snapshot(state);
    runTick(state, sim, [{ type: 'dropItem', slot }]);
    let next = snapshot(state);
    expect(gameplayDiff(prev, next, content()).map((t) => t.trigger)).toEqual(['item.drop']);
    const pile = state.zone.groundItems.find((g) => g.itemId === 'item_raw_minor_scandal')!;
    prev = next;
    for (let i = 0; i < 5 && state.zone.groundItems.includes(pile); i++) {
      runTick(state, sim, i === 0 ? [{ type: 'interact', targetId: pile.id, action: 'Take' }] : []);
    }
    next = snapshot(state);
    expect(gameplayDiff(prev, next, content()).map((t) => t.trigger)).toContain('item.pickup');
  });

  it('respawns, arrives from a teleport, and tells a dismiss from a knock-out', () => {
    const { state } = newGame();
    const c = content();
    const base = snapshot(state);
    const dying = { ...base, dying: true };
    expect(gameplayDiff(dying, base, c).map((t) => t.trigger)).toEqual(['world.respawn']);
    const away = { ...base, teleporting: true };
    expect(gameplayDiff(away, base, c).map((t) => t.trigger)).toEqual(['world.teleport.arrive']);
    const out = { ...base, sproto: 'sp_recruit' };
    expect(gameplayDiff(base, out, c)[0]).toMatchObject({
      trigger: 'sproto.appear',
      where: { entityId: SPROTO_ID },
    });
    expect(gameplayDiff(out, base, c).map((t) => t.trigger)).toEqual(['sproto.dismiss']);
    expect(gameplayDiff(out, base, c, [{ type: 'death', entityId: SPROTO_ID }])).toEqual([]);
  });

  it('remembers removed adds so their death still has a family', () => {
    const { state } = newGame();
    const prev = { ...snapshot(state), enemies: { e999: 'enemy_sludgeling' } };
    const c = buildTriggerContext({ state, content: content(), prev }, new Map(), 0);
    const calls = combatTriggers([{ type: 'death', entityId: 'e999' }], c);
    expect(calls.map((x) => x.trigger)).toContain('creature.death.sludge.enemy_sludgeling');
  });
});

describe('vocabulary', () => {
  it('every trigger the combat layer emits is catalogued and resolves to a sound', () => {
    const events: SimEvent[] = [];
    const ids = [PLAYER_ID, SPROTO_ID, 'p:bob', 's:bob', ...Object.keys(ENEMIES)];
    const styles = ['melee', 'gun', 'magic', 'rock', 'explosive'] as const;
    for (const a of ids) {
      for (const t of ids) {
        for (const style of styles) {
          events.push({ type: 'attack', attackerId: a, targetId: t, style });
        }
      }
    }
    for (const t of ids) {
      events.push({ type: 'hitsplat', targetId: t, damage: 0 });
      events.push({ type: 'hitsplat', targetId: t, damage: 40 });
      events.push({ type: 'death', entityId: t });
    }
    events.push({ type: 'teleport' }, { type: 'levelUp', skillId: 'melee', level: 2 });
    const triggers = new Set(combatTriggers(events, ctx()).map((c) => c.trigger));
    for (const rule of MESSAGE_RULES) triggers.add(rule.trigger);
    expect(triggers.size).toBeGreaterThan(30);
    for (const t of triggers) {
      expect(isKnownTrigger(t), t).toBe(true);
      expect(resolves(t), t).toBe(true);
    }
  });
});

describe('trigger helpers', () => {
  it('calls carry a rate only for creature vocals, and no events make no calls', () => {
    const calls = combatTriggers(
      [
        { type: 'attack', attackerId: PLAYER_ID, targetId: 'e1', style: 'gun' },
        { type: 'hitsplat', targetId: 'e1', damage: 2 },
      ],
      ctx(),
    );
    for (const c of calls) {
      expect('rate' in c, c.trigger).toBe(c.trigger.startsWith('creature.'));
    }
    expect(find(calls, 'creature.hurt.sludge.enemy_sludgeling')!.rate).toBe(
      vocalRateOf('enemy_sludgeling'),
    );
    expect(combatTriggers([], ctx())).toEqual([]);
  });

  it('the real context shares one EnemyInfo per def and knows kinds from the state', () => {
    const { state } = newGame();
    const enemy = state.zone.enemies[0];
    const a = buildTriggerContext({ state, content: content() }, new Map(), 0);
    const b = buildTriggerContext({ state, content: content() }, new Map(), 0);
    expect(a.enemyDef(enemy.id)).toBe(b.enemyDef(enemy.id));
    expect(a.enemyDef(enemy.id)!.defId).toBe(enemy.defId);
    expect(a.enemyDef('e_nobody')).toBeNull();
    expect(entityKindIn(state, enemy.id)).toBe('enemy');
    expect(entityKindIn(state, SPROTO_ID)).toBe('sproto');
    expect(entityKindIn(state, 'nobody')).toBeNull();
  });

  it('a slot that only the newer snapshot has still sounds its equip', () => {
    const { state } = newGame();
    const before = snapshot(state);
    const after = snapshot(state);
    delete before.equipment.weapon;
    after.equipment.weapon = 'staff_hopium';
    expect(gameplayDiff(before, after, content()).map((t) => t.trigger)).toEqual([
      'item.equip.weapon.staff',
    ]);
    // And one that only the older has, emptied, is an unequip.
    const gone = snapshot(state);
    delete gone.equipment.body;
    const worn = { ...snapshot(state), equipment: { ...gone.equipment, body: 'item_flak_vest' } };
    expect(gameplayDiff(worn, gone, content()).map((t) => t.trigger)).toEqual(['item.unequip']);
  });
});
