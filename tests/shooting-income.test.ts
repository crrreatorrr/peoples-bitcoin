/**
 * Owner decision (2026-12-22, QA finding CON-8): Shooting earns more than its Rounds cost, from
 * the first pistol on. The price is the hub's, so the weak enemies pay in Rounds instead.
 */
import { describe, expect, it } from 'vitest';
import { maxHp, newEnemy } from '../src/sim/state';
import { runTick } from '../src/sim/tick';
import { xpForLevel } from '../src/sim/xp';
import { content, newGame } from './helpers';

const HOUR = 6000; // ticks of 600 ms
const START = 100_000;
const PRICE = content().ticketPrices.find(
  (r) => r.shopId === 'shop_terminal' && r.itemId === 'item_rounds',
)!;

/** Tickets an hour of rapid fire leaves: coin, less the Rounds the drops did not give back. */
function hourOfShooting(gun: string, level: number, enemyId: string, seed: number): number {
  const { state, ctx } = newGame(seed);
  const xp = xpForLevel(level);
  state.tick = 1000;
  state.player.pos = { x: 19, y: 42 };
  state.player.style = 'rapid';
  state.player.equipment.weapon = { itemId: gun, qty: 1 };
  state.player.equipment.ammo = { itemId: 'item_rounds', qty: START };
  state.zone.enemies = [17, 19, 21].map((x, i) =>
    newEnemy(`e${i}`, enemyId, x, 44, content(), false),
  );
  const tickets = state.player.currencies.tickets;
  let looted = 0;
  for (let i = 0; i < HOUR; i++) {
    const target = state.player.action
      ? undefined
      : state.zone.enemies.find((e) => e.respawnAt === null);
    runTick(
      state,
      ctx,
      target ? [{ type: 'interact', targetId: target.id, action: 'Attack' }] : [],
    );
    state.player.hp = maxHp(state.player);
    state.player.skills.shooting = xp; // stay at this level for the whole hour
    // Pick everything up at once: drops on one tile merge, so counting piles would miss some.
    for (const g of state.zone.groundItems) if (g.itemId === 'item_rounds') looted += g.qty;
    state.zone.groundItems = [];
  }
  const used = START - state.player.equipment.ammo!.qty;
  expect(used).toBeGreaterThan(1000); // it really was an hour of shooting
  const short = used - looted;
  const perRound = (short > 0 ? PRICE.price : PRICE.sellPrice) / PRICE.packSize;
  return state.player.currencies.tickets - tickets - short * perRound;
}

describe('CON-8: Shooting pays for its Rounds', () => {
  it.each([
    ['gun_campaign_pistol', 1, 'enemy_spam_bot'],
    ['gun_campaign_pistol', 1, 'enemy_sludgeling'],
    ['gun_campaign_pistol', 5, 'enemy_comment_troll'],
    ['gun_campaign_pistol', 10, 'enemy_heckler'],
    ['gun_confetti_shotgun', 15, 'enemy_heckler'],
    ['gun_confetti_shotgun', 15, 'enemy_sockpuppet'],
    ['gun_press_pass_smg', 30, 'enemy_paper_hands'],
    ['gun_treasury_rifle', 45, 'enemy_sludge_brute'],
  ])('%s at level %i on %s', (gun, level, enemy) => {
    const runs = [1, 2, 3].map((seed) => hourOfShooting(gun, level, enemy, seed));
    const mean = runs.reduce((a, b) => a + b, 0) / runs.length;
    expect(mean).toBeGreaterThan(0);
  });
});
