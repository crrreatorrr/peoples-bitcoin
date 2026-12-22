/** Regression tests for the 2026-12-21 QA findings in the sim. Each name carries its finding ID. */
import { describe, expect, it } from 'vitest';
import { BANK, COMBAT } from '../src/config/balance';
import { rebaseProduction } from '../src/sim/bunker';
import { attackProfile } from '../src/sim/equipment';
import { giveItem, giveOrBank, ownsOnGround } from '../src/sim/ground';
import { countItem } from '../src/sim/inventory';
import { deserialize, deserializePlayer, serialize } from '../src/sim/save';
import { newEnemy, type GameState, type Intent, type SimEvent } from '../src/sim/state';
import { runTick, runWorldTick } from '../src/sim/tick';
import { xpForLevel } from '../src/sim/xp';
import { changeZone } from '../src/sim/zones';
import { content, give, messages, newGame, objectOf } from './helpers';
import { newWorld } from './worldHelpers';

const reload = (state: GameState): GameState =>
  deserialize(JSON.parse(JSON.stringify(serialize(state, 1))), content())!;

const onGround = (state: GameState, itemId: string): number =>
  state.zone.groundItems.reduce((n, g) => n + (g.itemId === itemId ? g.qty : 0), 0);

/** Fills the pack with an unstackable item, leaving `free` slots. */
function fillPack(state: GameState, free: number): void {
  const inv = state.player.inventory;
  for (let i = 0; i < inv.length - free; i++) inv[i] = { itemId: 'item_oak_gavel', qty: 1 };
}

/** One enemy in an otherwise empty Treasury yard, with a player `dy` tiles north of it. */
function duel(enemyId: string, dy: number, hp?: number) {
  const { state, ctx } = newGame(5);
  state.tick = 1000; // past every "tick 0" default
  const enemy = newEnemy('e0', enemyId, 19, 44, content(), false);
  if (hp !== undefined) enemy.hp = hp;
  state.zone.enemies = [enemy];
  state.player.pos = { x: 19, y: 44 - dy };
  state.player.autoRetaliate = false;
  return { state, ctx, enemy };
}

function summon(
  state: GameState,
  ctx: Parameters<typeof runTick>[1],
  contract: string,
  level: number,
) {
  state.player.skills.summoning = xpForLevel(level);
  give(state, contract);
  const slot = state.player.inventory.findIndex((s) => s?.itemId === contract);
  runTick(state, ctx, [{ type: 'summon', slot }]);
  expect(state.player.sproto).not.toBeNull();
}

const attack: Intent[] = [{ type: 'interact', targetId: 'e0', action: 'Attack' }];
const attacksBy = (events: SimEvent[], id: string): number =>
  events.filter((e) => e.type === 'attack' && e.attackerId === id).length;
const xpGained = (events: SimEvent[], skillId: string): number =>
  events.reduce((n, e) => n + (e.type === 'xp' && e.skillId === skillId ? e.amount : 0), 0);

describe('SIM-1: a death is a death', () => {
  it('a Medic does not heal during the fall, and a save then is still the death', () => {
    const { state, ctx } = newGame();
    changeZone(state, ctx, 'zone_trenches', { x: 33, y: 9 }, []);
    state.zone.enemies = [];
    summon(state, ctx, 'contract_medic', 10);
    give(state, 'item_hash_crystal', 7);
    state.player.sproto!.nextHealTick = Infinity; // the blow lands after its turn
    state.player.hp = 0;
    runTick(state, ctx, []);
    state.player.sproto!.nextHealTick = 0;
    expect(state.player.dyingUntil).not.toBeNull();
    while (state.player.dyingUntil !== null) {
      expect(state.player.hp).toBe(0);
      const loaded = reload(state);
      expect(loaded.zone.id).toBe('zone_treasury');
      expect(countItem(loaded.player.inventory, 'item_hash_crystal')).toBe(0);
      runTick(state, ctx, []);
    }
  });

  it('saves the fall as a death even if something raised HP', () => {
    const { state } = newGame();
    state.player.dyingUntil = 4;
    state.player.hp = 3;
    expect(serialize(state, 1).player.hp).toBe(0);
  });
});

describe('SIM-2: what does not fit is not thrown away', () => {
  it('giveItem fills the free slots and drops only the rest', () => {
    const { state, ctx } = newGame();
    fillPack(state, 9);
    const events: SimEvent[] = [];
    giveItem(state, ctx, 'item_tp_mic_drop', 10, events);
    const held = countItem(state.player.inventory, 'item_tp_mic_drop');
    expect(held + onGround(state, 'item_tp_mic_drop')).toBe(10);
    expect(held).toBe(9);
    expect(messages(events).join()).toMatch(/the rest of the .+ lands at your feet\./);
  });

  it('giveOrBank sends the rest to the bank, and to the ground only if the bank is full', () => {
    const { state, ctx } = newGame();
    fillPack(state, 9);
    giveOrBank(state, ctx, 'item_tp_mic_drop', 10, []);
    expect(countItem(state.player.inventory, 'item_tp_mic_drop')).toBe(9);
    expect(countItem(state.player.bank, 'item_tp_mic_drop')).toBe(1);
    expect(state.zone.groundItems).toEqual([]);

    state.player.bank = Array.from({ length: BANK.slots }, () => ({
      itemId: 'item_rounds',
      qty: 1,
    }));
    giveOrBank(state, ctx, 'item_tp_mic_drop', 2, []);
    expect(state.player.bank).toHaveLength(BANK.slots);
    expect(onGround(state, 'item_tp_mic_drop')).toBe(2);
  });

  function farm(free: number, build = 'build_server_farm_1') {
    const { state, ctx } = newGame();
    changeZone(state, ctx, 'zone_bunker', content().zones.get('zone_bunker')!.spawn, []);
    const def = [...content().objects.values()].find((o) => o.builds.some((b) => b.id === build))!;
    const obj = objectOf(state, def.id);
    const key = `zone_bunker:${obj.id}`;
    state.tick = 5000;
    state.player.bunker[key] = build;
    state.player.collected[key] = 0;
    fillPack(state, free);
    const { x, y } = obj;
    const spots = [
      [x - 1, y],
      [x + (def.width ?? 1), y],
      [x, y - 1],
      [x, y + (def.height ?? 1)],
    ];
    const walk = ctx.grids.get('zone_bunker')!;
    const [px, py] = spots.find(([a, b]) => !walk.blocked[b * walk.width + a])!;
    state.player.pos = { x: px, y: py };
    const collect = () =>
      messages(runTick(state, ctx, [{ type: 'interact', targetId: obj.id, action: 'Collect' }]));
    return { state, ctx, obj, key, def, collect };
  }
  const farmId = () =>
    [...content().objects.values()]
      .flatMap((o) => o.builds)
      .find((b) => b.produce?.item === 'item_scrap_hash')!.id;

  it('a farm keeps what does not fit, for later', () => {
    const { state, collect } = farm(20, farmId());
    expect(collect().join()).toMatch(/You collect 20 .* 8 more won't fit/);
    expect(countItem(state.player.inventory, 'item_scrap_hash')).toBe(20);
    expect(state.zone.groundItems).toEqual([]);
    expect(collect().join()).toMatch(/enough inventory space/);
    state.player.inventory.fill(null);
    collect();
    expect(countItem(state.player.inventory, 'item_scrap_hash')).toBe(8);
  });

  it('SIM-13: rebuilding a farm hands over its stock', () => {
    const { state, ctx, obj, def } = farm(28, farmId());
    const option = def.builds.find((b) => b.id === farmId())!;
    state.player.skills.construction = xpForLevel(99);
    give(state, 'item_toolkit_basic');
    const kit = [...content().items.values()]
      .filter((i) => i.tool?.skill === 'construction')
      .sort((a, b) => b.tool!.tier - a.tool!.tier)[0];
    state.player.inventory[0] = { itemId: kit.id, qty: 1 };
    for (const m of option.materials) give(state, m.item, m.qty);
    const total = () =>
      countItem(state.player.inventory, 'item_scrap_hash') +
      countItem(state.player.bank, 'item_scrap_hash') +
      onGround(state, 'item_scrap_hash');
    const before = total();
    const used = option.materials.find((m) => m.item === 'item_scrap_hash')?.qty ?? 0;
    state.player.interface = { kind: 'build', targetId: obj.id };
    const said = messages(runTick(state, ctx, [{ type: 'build', buildId: option.id }]));
    expect(said.join()).toContain('You build');
    expect(total()).toBe(before - used + 28);
    expect(onGround(state, 'item_scrap_hash')).toBe(0);
  });
});

describe('SIM-3: a Sproto comes back', () => {
  it('drops its target when the player leaves, and stays near', () => {
    const { state, ctx, enemy } = duel('enemy_comment_troll', 3, 1e6);
    summon(state, ctx, 'contract_recruit', 1);
    runTick(state, ctx, attack);
    for (let i = 0; i < 5; i++) runTick(state, ctx, []);
    expect(state.player.sproto!.target).toBe('e0');
    enemy.target = null;
    state.player.action = null;
    state.player.pos = { x: 27, y: 24 };
    for (let i = 0; i < 30; i++) {
      runTick(state, ctx, []);
      expect(state.player.sproto!.target).toBeNull();
    }
  });

  it('turns to whoever attacks the player before finishing an old fight', () => {
    const { state, ctx } = duel('enemy_comment_troll', 3, 1e6);
    const other = newEnemy('e1', 'enemy_comment_troll', 21, 41, content(), false);
    state.zone.enemies.push(other);
    summon(state, ctx, 'contract_recruit', 1);
    state.player.sproto!.target = 'e0';
    other.target = state.selfId;
    other.lastCombatTick = state.tick;
    runTick(state, ctx, []);
    expect(state.player.sproto!.target).toBe('e1');
  });
});

describe('SIM-4, SIM-5: whatever is hit fights back', () => {
  it('SIM-4: an enemy a Sproto hits first attacks the Sproto', () => {
    const { state, ctx, enemy } = duel('enemy_comment_troll', 9, 1e6);
    summon(state, ctx, 'contract_recruit', 1);
    state.player.sproto!.target = 'e0';
    const events: SimEvent[] = [];
    for (let i = 0; i < 60 && state.player.sproto; i++) events.push(...runTick(state, ctx, []));
    expect(attacksBy(events, state.sprotoId)).toBeGreaterThan(0);
    expect(attacksBy(events, enemy.id)).toBeGreaterThan(0);
  });

  it('SIM-5: a splash victim comes after the player', () => {
    const { state, ctx, enemy } = duel('enemy_comment_troll', 4, 1);
    const victim = newEnemy('e1', 'enemy_comment_troll', 20, 44, content(), false);
    victim.hp = 1e6;
    state.zone.enemies.push(victim);
    state.player.skills.shooting = xpForLevel(99);
    state.player.skills.hitpoints = xpForLevel(99);
    state.player.hp = 99;
    state.player.equipment.weapon = { itemId: 'gun_hash_cannon', qty: 1 };
    give(state, 'item_scrap_hash', 27);
    const events = runTick(state, ctx, attack);
    for (let i = 0; i < 80; i++) {
      events.push(...runTick(state, ctx, []));
      if (enemy.respawnAt !== null) state.zone.enemies = [victim];
    }
    expect(victim.hp).toBeLessThan(1e6);
    expect(attacksBy(events, 'e1')).toBeGreaterThan(0);
  });

  it('SIM-4: hitting an enemy whose other fight went quiet does not lock the hitter out', () => {
    const { world, ctx, views } = newWorld(['a', 'b']);
    world.tick = 1000;
    const enemy = newEnemy('e0', 'enemy_comment_troll', 19, 44, content(), false);
    enemy.hp = 1e6;
    views.a.zone.enemies = [enemy];
    views.a.player.pos = { x: 19, y: 41 };
    views.b.player.pos = { x: 27, y: 24 };
    summonOnline(views.a);
    enemy.target = views.b.selfId;
    enemy.lastCombatTick = world.tick - COMBAT.singleWayTicks - 1;
    views.a.player.sproto!.target = 'e0';
    runWorldTick(world, ctx, {});
    expect(enemy.target).toBe(views.a.sprotoId);
    const out = runWorldTick(world, ctx, { a: attack });
    expect(messages(out.a)).not.toContain('Someone else is fighting that.');
  });

  function summonOnline(view: GameState): void {
    const { x, y } = view.player.pos;
    view.player.sproto = {
      defId: 'sp_recruit',
      x: x + 1,
      y,
      from: { x: x + 1, y },
      hp: 12,
      expiresAt: view.tick + 1000,
      nextAttackTick: 0,
      target: null,
      nextHealTick: 0,
      headshot: false,
    };
  }
});

describe('SIM-6: Rally', () => {
  /** The highest hit seen over many shots at a huge enemy. */
  function topHit(level: number, rally: boolean): number {
    const { state, ctx, enemy } = duel('enemy_comment_troll', 3, 1e7);
    state.player.skills.shooting = xpForLevel(level);
    state.player.equipment.weapon = { itemId: 'gun_campaign_pistol', qty: 1 };
    state.player.equipment.ammo = { itemId: 'item_rounds', qty: 1e6 };
    state.player.style = 'accurate';
    if (rally) state.player.rally = { untilTick: Infinity, pct: 0.05 };
    let top = 0;
    for (let i = 0; i < 1500; i++) {
      state.player.hp = 10;
      for (const e of runTick(state, ctx, i ? [] : attack))
        if (e.type === 'hitsplat' && e.targetId === enemy.id) top = Math.max(top, e.damage);
    }
    return top;
  }

  it('raises the max hit by 1 where 5% would round to nothing', () => {
    expect(topHit(1, true)).toBe(topHit(1, false) + 1);
  });
});

describe('SIM-7: XP is for damage dealt', () => {
  it('pays 4 per point really dealt, not for overkill', () => {
    const { state, ctx } = duel('enemy_comment_troll', 3, 1);
    state.player.skills.shooting = xpForLevel(99);
    state.player.equipment.weapon = { itemId: 'gun_flippening_railgun', qty: 1 };
    state.player.equipment.ammo = { itemId: 'item_rounds', qty: 1000 };
    state.player.style = 'accurate';
    const events = runTick(state, ctx, attack);
    for (let i = 0; i < 200 && state.zone.enemies[0].respawnAt === null; i++)
      events.push(...runTick(state, ctx, []));
    expect(state.zone.enemies[0].respawnAt).not.toBeNull();
    expect(xpGained(events, 'shooting')).toBe(COMBAT.xpPerDamage);
    expect(xpGained(events, 'hitpoints')).toBeCloseTo(COMBAT.hpXpPerDamage);
  });

  it('a Sproto earns Summoning XP the same way', () => {
    const { state, ctx, enemy } = duel('enemy_comment_troll', 3, 1);
    summon(state, ctx, 'contract_heavy', 45);
    state.player.sproto!.target = 'e0';
    state.player.sproto!.headshot = true; // a sure hit, far over its 1 HP
    const events: SimEvent[] = [];
    for (let i = 0; i < 200 && enemy.respawnAt === null; i++)
      events.push(...runTick(state, ctx, []));
    expect(enemy.respawnAt).not.toBeNull();
    expect(xpGained(events, 'summoning')).toBe(1);
  });
});

describe('SIM-9: a reload keeps recharges, boosts and a teleport in progress', () => {
  const slotOf = (state: GameState, id: string) =>
    state.player.inventory.findIndex((s) => s?.itemId === id);
  const teleports = () => [...content().items.values()].filter((i) => i.teleport);

  it('keeps a recharge and a drink boost', () => {
    const { state, ctx } = newGame();
    const reusable = teleports().find((i) => i.teleport!.reusable)!;
    state.player.unlocks.push(reusable.teleport!.requires ?? 'x');
    give(state, reusable.id);
    runTick(state, ctx, [{ type: 'teleport', slot: slotOf(state, reusable.id) }]);
    const drinkable = [...content().items.values()].find((i) => i.drink?.boost)!;
    state.player.boosts[drinkable.drink!.boost!.skills[0]] = { amount: 3, until: 200 };
    const loaded = reload(state);
    expect(loaded.player.cooldowns).toEqual(state.player.cooldowns);
    expect(loaded.player.cooldowns[reusable.id]).toBeGreaterThan(loaded.tick);
    expect(loaded.player.boosts).toEqual(state.player.boosts);
  });

  it('finishes a torn ticket’s trip exactly once, with the ticket gone', () => {
    const { state, ctx } = newGame();
    const ticket = teleports().find(
      (i) => !i.teleport!.reusable && !i.teleport!.requires && i.teleport!.zone !== state.zone.id,
    )!;
    give(state, ticket.id, 2);
    runTick(state, ctx, [{ type: 'teleport', slot: slotOf(state, ticket.id) }]);
    const loaded = reload(state);
    expect(countItem(loaded.player.inventory, ticket.id)).toBe(1);
    for (let i = 0; i < 5; i++) runTick(loaded, ctx, []);
    expect(loaded.zone.id).toBe(ticket.teleport!.zone);
    expect(reload(loaded).player.teleport).toBeNull();
    expect(countItem(loaded.player.inventory, ticket.id)).toBe(1);
  });

  it('loads a v7 save without the new fields, and one with nonsense in them', () => {
    const { state } = newGame();
    const old = JSON.parse(JSON.stringify(serialize(state, 1)));
    delete old.player.cooldowns;
    delete old.player.boosts;
    delete old.player.teleport;
    expect(deserialize(old, content())!.player).toMatchObject({
      cooldowns: {},
      boosts: {},
      teleport: null,
    });
    old.player.cooldowns = 'x';
    old.player.boosts = { shooting: 4 };
    old.player.teleport = { at: 'soon', zone: 'zone_atlantis' };
    expect(deserialize(old, content())!.player).toMatchObject({
      cooldowns: {},
      boosts: {},
      teleport: null,
    });
  });

  it('moves them onto another world’s clock', () => {
    const { state } = newGame();
    state.tick = 9000;
    state.player.cooldowns = { item_teleprompter: 9400 };
    state.player.boosts = { shooting: { amount: 3, until: 9100 } };
    state.player.teleport = { at: 9002, zone: 'zone_trenches', x: 20, y: 65 };
    const { player, savedTick } = deserializePlayer(
      JSON.parse(JSON.stringify(serialize(state, 0))),
      content(),
    )!;
    const cooldowns = { ...player.cooldowns };
    for (const id of Object.keys(cooldowns)) expect(cooldowns[id]).toBe(9400);
    player.cooldowns = { any: 9400 };
    rebaseProduction(player, savedTick, 0, 50, 60_000); // a world at tick 50, 100 ticks later
    expect(player.cooldowns.any).toBe(350);
    expect(player.boosts.shooting.until).toBe(150);
    expect(player.teleport!.at).toBe(52);
  });
});

describe('SIM-11: specials with nothing to act on cost nothing', () => {
  it.each([
    ['contract_medic', 10],
    ['contract_grunt', 20],
    ['contract_heavy', 45],
  ] as const)('%s', (contract, level) => {
    const { state, ctx } = newGame();
    state.zone.enemies = [];
    summon(state, ctx, contract, level);
    state.player.hp = 10; // full
    const events = runTick(state, ctx, [{ type: 'special' }]);
    expect(state.player.summoning.points).toBe(100);
    expect(messages(events)).toHaveLength(1);
    expect(events.some((e) => e.type === 'message' && e.kind === 'levelup')).toBe(false);
  });

  it('a second Headshot waits for the first', () => {
    const { state, ctx } = newGame();
    state.zone.enemies = [];
    summon(state, ctx, 'contract_sniper', 30);
    runTick(state, ctx, [{ type: 'special' }]);
    expect(state.player.sproto!.headshot).toBe(true);
    state.player.summoning.points = 100;
    runTick(state, ctx, [{ type: 'special' }]);
    expect(state.player.summoning.points).toBe(100);
  });
});

describe('SIM-12: Rapid on a gun that already fires every tick', () => {
  it('is no worse than Accurate', () => {
    const damage = (style: 'accurate' | 'rapid') => {
      const { state, ctx, enemy } = duel('enemy_comment_troll', 3, 1e7);
      state.player.skills.shooting = xpForLevel(75);
      state.player.equipment.weapon = { itemId: 'gun_diamond_minigun', qty: 1 };
      state.player.equipment.ammo = { itemId: 'item_rounds', qty: 1e6 };
      state.player.style = style;
      expect(attackProfile(state.player, ctx).speed).toBe(1);
      for (let i = 0; i < 500; i++) {
        state.player.hp = 10;
        runTick(state, ctx, i ? [] : attack);
      }
      return 1e7 - enemy.hp;
    };
    expect(damage('rapid')).toBe(damage('accurate'));
  });
});

describe('SIM-14, SIM-15', () => {
  it('SIM-14: a new character has a style that fits the gavel', () => {
    expect(newGame().state.player.style).toBe('bash');
  });

  it('SIM-15: a v5 save with both crystals loads as one stack, nothing lost', () => {
    const save = JSON.parse(JSON.stringify(serialize(newGame().state, 1)));
    save.version = 5;
    const both = [
      { itemId: 'item_btc_shard', qty: 3 },
      { itemId: 'item_hash_crystal', qty: 2 },
    ];
    save.player.bank = both;
    save.player.inventory = [...both, ...save.player.inventory.slice(2)];
    const loaded = deserialize(save, content())!;
    expect(loaded.player.bank).toEqual([{ itemId: 'item_hash_crystal', qty: 5 }]);
    expect(loaded.player.inventory.filter(Boolean)).toEqual([
      { itemId: 'item_hash_crystal', qty: 5 },
    ]);
  });

  it('SIM-8: one bad field that holds nothing does not cost the character', () => {
    const { state } = newGame();
    give(state, 'item_scrap_hash', 2);
    const save = JSON.parse(JSON.stringify(serialize(state, 1)));
    save.player.inventory[5] = { itemId: 'item_rounds', qty: 0 };
    save.player.bank = [{ itemId: 'item_rounds', qty: 0 }];
    save.player.skills.mining = -5;
    delete save.economy;
    const loaded = deserialize(save, content())!;
    expect(countItem(loaded.player.inventory, 'item_scrap_hash')).toBe(2);
    expect(loaded.player.inventory[5]).toBeNull();
    expect(loaded.player.bank).toEqual([]);
    expect(loaded.player.skills.mining).toBeGreaterThanOrEqual(0);
  });
});

describe('NET-12, CON-9: whose item is on the ground', () => {
  it('NET-12: one player’s dropped goggles do not stop another taking theirs', () => {
    const { world, ctx, views } = newWorld(['a', 'b']);
    const obj = objectOf(views.a, 'obj_space_goggles');
    const take: Intent[] = [{ type: 'interact', targetId: obj.id, action: 'Take' }];
    const grid = ctx.grids.get(views.a.zone.id)!;
    const spot = [
      [-1, 0],
      [1, 0],
      [0, 1],
      [0, -1],
    ]
      .map(([dx, dy]) => ({ x: obj.x + dx, y: obj.y + dy }))
      .find((t) => !grid.blocked[t.y * grid.width + t.x])!;
    views.a.player.pos = { ...spot };
    views.b.player.pos = { ...spot };
    const held = (pid: string) => countItem(views[pid].player.inventory, 'item_space_goggles');
    runWorldTick(world, ctx, { a: take });
    expect(held('a')).toBe(1);
    const slot = views.a.player.inventory.findIndex((s) => s?.itemId === 'item_space_goggles');
    runWorldTick(world, ctx, { a: [{ type: 'dropItem', slot }] });
    runWorldTick(world, ctx, { a: take, b: take });
    expect(held('b')).toBe(1);
    expect(held('a')).toBe(0); // their own pair is still on the ground
  });

  it('CON-9: ownsOnGround sees your own drop in any zone until it expires', () => {
    const { state, ctx } = newGame();
    give(state, 'item_oak_gavel');
    expect(ownsOnGround(state, 'item_oak_gavel')).toBe(false);
    const slot = state.player.inventory.findIndex((s) => s?.itemId === 'item_oak_gavel');
    runTick(state, ctx, [{ type: 'dropItem', slot }]);
    changeZone(state, ctx, 'zone_trenches', { x: 20, y: 65 }, []);
    expect(ownsOnGround(state, 'item_oak_gavel')).toBe(true);
    state.tick += 1000; // nobody is there to sweep it up
    expect(ownsOnGround(state, 'item_oak_gavel')).toBe(false);
  });
});

describe('offline chat length (NET-17)', () => {
  it('cuts a long line on a whole character, never through an emoji', () => {
    const { state, ctx } = newGame();
    runTick(state, ctx, [{ type: 'chat', text: `${'a'.repeat(79)}😀` }]);
    expect(state.player.overhead?.text).toBe('a'.repeat(79));
  });
});
