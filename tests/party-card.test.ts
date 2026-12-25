/** The card for a party that goes somewhere else, on the real hub SDK and its mock hub. */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { beginHubVisit, createHubSdk } from '@metaverse/hub-sdk';
import { mockArrival, type MockFailure, type MockHub } from '@metaverse/hub-sdk/mock';
import { fighting, FightWatch } from '../src/game/fight';
import { HUB_GAME_ID, HubBridge } from '../src/hub/bridge';
import { PartyTrips } from '../src/hub/party';
import { HubSocial } from '../src/hub/social';
import { PartyCard } from '../src/ui/partyCard';
import { el, fake, fakeDom, FakeEl } from './domFakes';
import { newGame, objectOf } from './helpers';

const TEXT = 'Your party is going to Sproto Coop Battle.';
const pass = (ms = 0) => vi.advanceTimersByTimeAsync(ms);

/** The fakes have no `parentElement`, and an element of theirs can be in two places. */
Object.defineProperty(FakeEl.prototype, 'parentElement', {
  configurable: true,
  get(this: FakeEl) {
    return this.parent;
  },
});
const { append } = FakeEl.prototype;
FakeEl.prototype.append = function (this: FakeEl, ...els) {
  for (const child of els) if (typeof child !== 'string' && child.parent) child.remove();
  append.apply(this, els);
};

/** Player 2 is in a world, and the hub has told their page about the party. */
async function playing() {
  const { hub, others } = await mockArrival({ game: HUB_GAME_ID, size: 2, state: 'solo' });
  const [page] = others;
  const visit = beginHubVisit(HUB_GAME_ID, { hubUrl: 'https://hub.test/', ...page.visit }).kind;
  const bridge = new HubBridge(createHubSdk(page.env));
  const party = new PartyTrips(bridge, new HubSocial(bridge), visit, null);
  await bridge.init();
  const socket = hub.realtime.connect({ userId: 'player-2' });
  await socket.connect();
  party.begin(socket);
  await pass();
  let busy = false;
  let menuKey: string | null = null;
  const left: string[] = [];
  const card = new PartyCard({
    party,
    leave: () => left.push('left'),
    menuKey: () => menuKey,
  });
  const update = () => card.update(() => busy);
  const root = fake(card.root);
  return {
    hub,
    party,
    card,
    root,
    left,
    update,
    busy: (is: boolean) => ((busy = is), update()),
    key: (name: string | null) => ((menuKey = name), update()),
    /** Where the card is, or nothing. */
    on: () => root.parent,
    press: (label: string) =>
      root
        .all()
        .find((e) => e.tag === 'button' && e.textContent === label)!
        .dispatchEvent({ type: 'click' }),
    async trip(game = 'sproto-coop-battle') {
      await hub.plaza('player-1').rpc('party.travel', { game });
      await pass(60_000);
      update();
    },
  };
}

function open(name: string): FakeEl {
  const menu = el();
  menu.className = `world-select ${name}`;
  document.body.append(menu);
  return fake(menu);
}

const seat = (hub: MockHub) => hub.calls('party.stay').map((call) => call.body);

beforeEach(() => {
  vi.useFakeTimers();
  fakeDom();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('the party card', () => {
  it('is not there without a trip', async () => {
    const game = await playing();
    await pass(60_000);
    game.update();
    expect(game.on()).toBeNull();
  });

  it('names the game, and does not take the focus', async () => {
    const game = await playing();
    const focus = vi.spyOn(FakeEl.prototype, 'focus');
    await game.trip();
    expect(game.on()).toBe(fake(document.body));
    expect(game.root.textContent).toContain(TEXT);
    expect(focus).not.toHaveBeenCalled();
    // Nor does a click: the next key still belongs to the world.
    expect(game.root.dispatchEvent({ type: 'mousedown' })).toBe(false);
    focus.mockRestore();
  });

  it("is there at once, by the news on the world's socket", async () => {
    const game = await playing();
    await game.hub.plaza('player-1').rpc('party.travel', { game: 'sproto-coop-battle' });
    await pass(2_000); // the next heartbeat is far off
    game.update();
    expect(game.on()).toBe(fake(document.body));
  });

  it('Go leaves by the way of the game, once', async () => {
    const game = await playing();
    await game.trip();
    await pass(500);
    game.press('Go');
    expect(game.left).toEqual(['left']);
    game.update();
    expect(game.on()).toBeNull();
    expect(seat(game.hub)).toEqual([]);
  });

  it('Stay here tells the party, and the card is gone', async () => {
    const game = await playing();
    await game.trip();
    await pass(500);
    game.press('Stay here');
    game.update();
    expect(game.on()).toBeNull();
    await pass(60_000);
    game.update();
    expect(game.on()).toBeNull();
    expect(game.left).toEqual([]);
    expect(seat(game.hub)).toHaveLength(1);
  });

  it('comes back for the next trip', async () => {
    const game = await playing();
    await game.trip();
    await pass(500);
    game.press('Stay here');
    await pass();
    await game.trip('sproto');
    expect(game.root.textContent).toContain('Your party is going to Sproto Duel.');
  });

  it.each([
    ['timeout' as MockFailure, 'That did not work. Try again in a moment.'],
    [{ error: 'unsupported' }, 'This is switched off right now.'],
  ])('comes back when the hub did not hear it (%j)', async (how, words) => {
    const game = await playing();
    await game.trip();
    await pass(500);
    game.hub.fail('party.stay', how, 9);
    game.press('Stay here');
    await pass(60_000);
    game.update();
    expect(game.on()).toBe(fake(document.body));
    expect(game.root.textContent).toContain(words);
  });

  it('is content when the trip was over anyway', async () => {
    const game = await playing();
    await game.trip();
    await pass(500);
    game.hub.fail('party.stay', { error: 'travel_closed' });
    game.press('Stay here');
    await pass(1_000);
    game.update();
    expect(game.on()).toBeNull();
  });

  it('ignores a press that was meant for what was there before', async () => {
    const game = await playing();
    await game.trip();
    game.press('Go');
    game.press('Stay here');
    await pass();
    expect(game.left).toEqual([]);
    expect(seat(game.hub)).toEqual([]);
  });

  it('covers what it lay on for as long as a double tap takes', async () => {
    const game = await playing();
    await game.trip();
    await pass(500);
    game.press('Stay here');
    const shield = () => fake(document.body).querySelector('.tap-shield');
    expect(shield()).not.toBeNull();
    await pass(400);
    expect(shield()).toBeNull();
  });

  it('waits while the player is busy, except in the game menu', async () => {
    const game = await playing();
    game.busy(true);
    await game.trip();
    expect(game.on()).toBeNull();
    const menu = open('pause-menu');
    const first = el('button');
    menu.append(fake(first));
    game.update();
    // After the menu's own buttons: they keep the focus and the ring.
    expect(menu.children).toEqual([fake(first), game.root]);
    menu.remove();
    game.update();
    expect(game.on()).toBeNull();
    game.busy(false);
    expect(game.on()).toBe(fake(document.body));
  });

  it('says how keys and a controller reach it, over the world only', async () => {
    const game = await playing();
    await game.trip();
    game.key('Esc');
    expect(game.root.textContent).toContain('Also in the menu (Esc).');
    open('pause-menu');
    game.update();
    expect(game.root.textContent).not.toContain('Also in the menu');
  });

  it('goes when the trip is over', async () => {
    const game = await playing();
    await game.trip();
    game.hub.advance(10 * 60_000); // nobody goes any more
    await pass(60_000);
    game.update();
    expect(game.on()).toBeNull();
  });
});

describe('the main menu, which draws no frames', () => {
  it('hears of a trip, and of the end of the session', async () => {
    const game = await playing();
    const seen: (string | undefined)[] = [];
    game.party.onChange(() => seen.push(game.party.trip?.text));
    await game.trip();
    expect(seen.at(-1)).toBe(TEXT);
    await game.hub.enter(HUB_GAME_ID, { player: 'player-2', confirm: true });
    await pass(60_000);
    expect(seen.at(-1)).toBeUndefined();
  });
});

describe('a hub session that is over', () => {
  it('ends the heartbeat, and the card with it', async () => {
    const game = await playing();
    await game.trip();
    // The same player opens the game again somewhere else.
    await game.hub.enter(HUB_GAME_ID, { player: 'player-2', confirm: true });
    await pass(60_000);
    game.update();
    expect(game.on()).toBeNull();
    const beats = game.hub.calls('social.beat').length;
    await pass(300_000);
    expect(game.hub.calls('social.beat')).toHaveLength(beats);
  });
});

describe('a fight', () => {
  it('is an attack by the player or on them, and a moment after it', () => {
    const { state } = newGame();
    expect(fighting(state)).toBe(false);
    const { id } = objectOf(state, state.zone.objects[0].defId);
    state.player.action = { targetId: id, action: 'Chop', nextAttemptTick: null };
    expect(fighting(state)).toBe(false);
    state.player.action = { targetId: 'e', action: 'Attack', nextAttemptTick: null };
    const watch = new FightWatch();
    expect(watch.check(state, 1_000)).toBe(true);
    state.player.action = null;
    expect(watch.check(state, 2_000)).toBe(true);
    expect(watch.check(state, 5_000)).toBe(false);
  });

  it('keeps away a card whose trip begins between two enemies', async () => {
    const game = await playing();
    const { state } = newGame();
    const watch = new FightWatch();
    const frame = () => game.card.update(() => false, watch.check(state, performance.now()));
    state.player.action = { targetId: 'e', action: 'Attack', nextAttemptTick: null };
    frame();
    state.player.action = null;
    await pass(100);
    await game.hub.plaza('player-1').rpc('party.travel', { game: 'sproto-coop-battle' });
    await pass(1_000);
    expect(game.party.trip).not.toBeNull();
    frame();
    expect(game.on()).toBeNull();
    await pass(3_000);
    frame();
    expect(game.on()).toBe(fake(document.body));
  });

  it('is an enemy that has the player as its target', () => {
    const { state } = newGame();
    const enemy = { respawnAt: null, target: 'player' } as (typeof state.zone.enemies)[number];
    state.zone.enemies = [enemy];
    expect(fighting(state)).toBe(true);
    enemy.target = 'p:somebody';
    expect(fighting(state)).toBe(false);
  });
});
