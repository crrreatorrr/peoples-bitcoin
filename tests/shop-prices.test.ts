import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { createHubSdk, HubSdkError, memoryKeyValue, mintMockTicket } from '@metaverse/hub-sdk';
import csvText from '../tools/pb_shop_prices.csv?raw';
import { giveItem } from '../src/sim/ground';
import { countItem } from '../src/sim/inventory';
import { deserialize, serialize } from '../src/sim/save';
import { runTick } from '../src/sim/tick';
import { content, messages, newGame } from './helpers';

/**
 * A copy of the hub's shop_price seed for this game: metaverse-hub
 * `server/data/pb_shop_prices.csv` (copied from origin/main 69bdddf; that file last
 * changed in 656beb1). The hub repo is not readable from this checkout, so the rows
 * live here. When the hub changes its seed, copy the file over this one again.
 */
const HUB_SHOP_FIXTURE = 'tests/fixtures/hub-pb-shop-prices.csv';
const COFFEE = 'item_blue_sproto_coffee';

interface CsvRow {
  shop_id: string;
  item_id: string;
  pack_size: string;
  pb_price: string;
  ticket_price: string;
  sell_price: string;
}

function gameplayRows(): CsvRow[] {
  const [header, ...lines] = csvText.trim().split(/\n/);
  const cols = header.split(',').map((name) => name.trim());
  return lines.map((line) => {
    const cells = line.split(',').map((cell) => cell.trim());
    const row = Object.fromEntries(cols.map((name, i) => [name, cells[i] ?? '']));
    return row as unknown as CsvRow;
  });
}

describe('Gameplay v3 shop prices', () => {
  it('matches pb_shop_prices.csv row for row', () => {
    const rows = gameplayRows();
    expect(rows).toHaveLength(99);
    const prices = content().ticketPrices;
    expect(prices).toHaveLength(rows.length);
    rows.forEach((row, i) => {
      expect(prices[i], `${row.shop_id}:${row.item_id}`).toEqual({
        shopId: row.shop_id,
        itemId: row.item_id,
        packSize: Number(row.pack_size),
        price: Number(row.ticket_price),
        sellPrice: Number(row.sell_price),
      });
    });
  });

  it('prices Hopium Soda at 4 Tickets with nothing paid on a sale', () => {
    for (const shopId of ['shop_terminal', 'shop_staffwright'] as const) {
      expect(
        content().ticketPrices.find(
          (row) => row.shopId === shopId && row.itemId === 'item_hopium_soda',
        ),
      ).toEqual({ shopId, itemId: 'item_hopium_soda', packSize: 1, price: 4, sellPrice: 0 });
      expect(
        content()
          .shops.get(shopId)!
          .stock.find((line) => line.item === 'item_hopium_soda')?.priceUsd,
      ).toBe(1.69);
    }

    const { state, ctx } = newGame();
    state.player.interface = { kind: 'terminal', shopId: 'shop_terminal' };
    state.player.currencies.tickets = 4;
    runTick(state, ctx, [{ type: 'buy', itemId: 'item_hopium_soda', qty: 1 }]);
    expect(countItem(state.player.inventory, 'item_hopium_soda')).toBe(1);
    expect(state.player.currencies.tickets).toBe(0);
    const events = runTick(state, ctx, [{ type: 'sell', slot: 0, qty: 1 }]);
    expect(messages(events)).toContain('Worth 0 Tickets');
    expect(countItem(state.player.inventory, 'item_hopium_soda')).toBe(1);
    expect(state.player.currencies.tickets).toBe(0);
  });

  it("Coffee is held back: no item, no row, can't buy", () => {
    expect(content().items.has(COFFEE)).toBe(false);
    expect(content().ticketPrices.some((row) => row.itemId === COFFEE)).toBe(false);
    for (const shop of content().shops.values()) {
      expect(
        shop.stock.some((line) => line.item === COFFEE),
        shop.id,
      ).toBe(false);
    }
    for (const file of [
      'src/data/items.json',
      'src/data/shop_prices.tickets.json',
      'src/data/shops.json',
      'src/data/droptables.json',
      'src/data/quests.json',
      'tools/pb_shop_prices.csv',
    ]) {
      const text = new TextDecoder().decode(readFileSync(file));
      expect(text.includes(COFFEE), file).toBe(false);
    }

    const { state, ctx } = newGame();
    state.player.interface = { kind: 'terminal', shopId: 'shop_terminal' };
    state.player.currencies.tickets = 100;
    runTick(state, ctx, [{ type: 'buy', itemId: COFFEE, qty: 1 }]);
    expect(state.player.currencies.tickets).toBe(100);
    expect(countItem(state.player.inventory, COFFEE)).toBe(0);
    expect(state.zone.groundItems.some((pile) => pile.itemId === COFFEE)).toBe(false);

    state.player.inventory[0] = { itemId: COFFEE, qty: 1 };
    runTick(state, ctx, [{ type: 'sell', slot: 0, qty: 1 }]);
    expect(state.player.currencies.tickets).toBe(100);
    expect(countItem(state.player.inventory, COFFEE)).toBe(1);
    expect(state.player.ledger.offlineRemainder.pb_sell).toBe(0);

    giveItem(state, ctx, COFFEE, 1, []);
    expect(countItem(state.player.inventory, COFFEE)).toBe(1);
    expect(state.zone.groundItems.some((pile) => pile.itemId === COFFEE)).toBe(false);
  });

  it('drops Coffee from a save and does not grant its value', () => {
    const { state } = newGame();
    state.player.currencies.tickets = 40;
    const saved = serialize(state, 1);
    saved.player.inventory[0] = { itemId: COFFEE, qty: 4 };
    saved.player.bank = [{ itemId: COFFEE, qty: 2 }];
    saved.player.equipment.weapon = { itemId: COFFEE, qty: 1 };
    saved.player.ledger.purchase = {
      key: '018f3b2e-7c4a-7b11-8d2e-6a5b4c3d2e1f',
      shopId: 'shop_terminal',
      itemId: COFFEE,
      packs: 1,
    };

    const loaded = deserialize(saved, content());
    expect(loaded).not.toBeNull();
    expect(countItem(loaded!.player.inventory, COFFEE)).toBe(0);
    expect(loaded!.player.bank.some((stack) => stack.itemId === COFFEE)).toBe(false);
    expect(loaded!.player.equipment.weapon).toBeNull();
    expect(loaded!.player.currencies.tickets).toBe(40);
    expect(loaded!.player.ledger.offlineRemainder.pb_sell).toBe(0);
    // Load does not grant the item. A pending shop order is kept and not paid here.
    expect(loaded!.player.ledger.purchase).toMatchObject({ itemId: COFFEE, packs: 1 });
  });

  it('leaves earning and buying to the world server: the hub refuses both from the page', async () => {
    const missing = 'item_not_on_the_price_table';
    expect(content().ticketPrices.some((row) => row.itemId === missing)).toBe(false);
    expect(gameplayRows().some((row) => row.item_id === missing)).toBe(false);

    const now = 1_700_000_000_000;
    const ticket = await mintMockTicket({
      game: 'peoples-bitcoin',
      playerId: 'qa-no-row',
      now,
      jti: 'qa-no-row-jti',
    });
    const sdk = createHubSdk({
      useMock: true,
      local: memoryKeyValue(),
      session: memoryKeyValue(),
      now: () => now,
      serverNow: () => now,
      readHash: () => `#t=${ticket}`,
      writeHash: () => {},
    });
    await sdk.init('peoples-bitcoin');
    const key = (n: number) => `018f3b2e-7c4a-7b11-8d2e-6a5b4c3d2e1${n}`;
    const refusal = (call: Promise<unknown>) => call.then(() => null).catch((err: unknown) => err);
    const earned = await refusal(sdk.earnTickets(20, 'pb_quest', key(0)));
    expect(earned).toBeInstanceOf(HubSdkError);
    expect(earned).toMatchObject({ code: 'server_reason' });
    // With a price or without one.
    for (const [n, item] of [missing, 'item_hopium_soda'].entries()) {
      const bought = await refusal(sdk.spendTickets('shop_terminal', item, 1, key(n + 1)));
      expect(bought).toBeInstanceOf(HubSdkError);
      expect(bought, item).toMatchObject({ code: 'server_only' });
    }
    expect((await sdk.getTicketBalance()).balance).toBe(0);
  });

  it('matches client shop stock to the hub shop_price seed both ways', () => {
    const server = new Set(hubShopRows(readHubShopFixture()).keys());
    const client = new Set<string>();
    for (const shop of content().shops.values()) {
      for (const line of shop.stock) client.add(`${shop.id}:${line.item}`);
    }
    const stockWithoutServerRow = [...client].filter((key) => !server.has(key)).sort();
    const serverRowNotStocked = [...server].filter((key) => !client.has(key)).sort();
    expect(stockWithoutServerRow, 'client stock with no hub shop_price row').toEqual([]);
    expect(serverRowNotStocked, 'hub shop_price row missing from client stock').toEqual([]);
  });

  it('charges and pays the hub shop_price seed price for every row', () => {
    const server = hubShopRows(readHubShopFixture());
    const client = new Map(
      content().ticketPrices.map((row) => [`${row.shopId}:${row.itemId}`, row]),
    );
    expect(server.size).toBe(client.size);
    for (const [key, hub] of server) {
      const row = client.get(key);
      expect(row, `${key} has no game price row`).toBeDefined();
      expect(
        { packSize: row!.packSize, price: row!.price, sellPrice: row!.sellPrice },
        key,
      ).toEqual(hub);
    }
  });
});

function readHubShopFixture(): string {
  try {
    return new TextDecoder().decode(readFileSync(HUB_SHOP_FIXTURE));
  } catch {
    throw new Error(
      `Missing ${HUB_SHOP_FIXTURE}. Copy it from metaverse-hub server/data/pb_shop_prices.csv.`,
    );
  }
}

interface HubPrice {
  packSize: number;
  price: number;
  sellPrice: number;
}

/** This game's rows of the hub seed, keyed `shop_id:item_id`. */
function hubShopRows(text: string): Map<string, HubPrice> {
  const [header, ...lines] = text.trim().split(/\r?\n/);
  const cols = header.split(',').map((name) => name.trim());
  const col = (name: string) => {
    const i = cols.indexOf(name);
    if (i < 0) throw new Error(`${HUB_SHOP_FIXTURE} needs a ${name} column`);
    return i;
  };
  const [game, shop, item, pack, ticket, sell] = [
    'game',
    'shop_id',
    'item_id',
    'pack_size',
    'ticket_price',
    'sell_price',
  ].map(col);
  const rows = new Map<string, HubPrice>();
  for (const line of lines) {
    if (!line.trim()) continue;
    const cells = line.split(',').map((cell) => cell.trim());
    if (cells[game] !== 'peoples-bitcoin') continue;
    const key = `${cells[shop]}:${cells[item]}`;
    if (rows.has(key)) throw new Error(`${HUB_SHOP_FIXTURE} repeats ${key}`);
    rows.set(key, {
      packSize: Number(cells[pack]),
      price: Number(cells[ticket]),
      sellPrice: Number(cells[sell]),
    });
  }
  return rows;
}

describe('a bad pack count', () => {
  it.each([NaN, Infinity, -Infinity, 0, -2, 0.5])(
    'buys nothing and spends nothing for %s',
    (qty) => {
      for (const itemId of ['item_hopium_soda', 'item_rounds']) {
        const { state, ctx } = newGame();
        state.player.interface = { kind: 'terminal', shopId: 'shop_terminal' };
        state.player.currencies.tickets = 100;
        const before = JSON.stringify(state.player.inventory);
        runTick(state, ctx, [{ type: 'buy', itemId, qty }]);
        expect(state.player.currencies.tickets, itemId).toBe(100);
        expect(JSON.stringify(state.player.inventory), itemId).toBe(before);
      }
    },
  );
});
